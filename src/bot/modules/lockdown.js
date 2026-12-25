/**
 * Cierre de emergencia: nadie (menos el staff) puede escribir en un canal o en todo el servidor.
 * Se guardan los permisos que había y al desbloquear se dejan exactamente como estaban.
 * Se cierran @everyone y los roles que tenían permiso propio para escribir (p. ej. «Verificado»);
 * los roles del staff reciben permiso para escribir mientras dure el cierre.
 */
const { Routes, PermissionFlagsBits } = require('discord.js');
const db = require('../../database');
const { loadConfig } = require('../../config');

const SEND = PermissionFlagsBits.SendMessages | PermissionFlagsBits.SendMessagesInThreads | PermissionFlagsBits.CreatePublicThreads
  | PermissionFlagsBits.CreatePrivateThreads | PermissionFlagsBits.AddReactions;
// Con el servidor cerrado tampoco se tocan canales, categorías, sus permisos ni webhooks
const FREEZE = PermissionFlagsBits.ManageChannels | PermissionFlagsBits.ManageRoles | PermissionFlagsBits.ManageWebhooks;
const LOCKABLE = new Set([0, 2, 5, 13, 15, 16]); // texto, voz, anuncios, escenario, foros, multimedia
const key = (gid) => `lockdown:${gid}`;
const B = (v) => BigInt(v || 0);

async function getState(gid) {
  return (await db.kvGet(key(gid)).catch(() => null)) || { channels: {} };
}
async function saveState(gid, st) {
  if (!Object.keys(st.channels).length && !st.guild && !(st.roles || []).length) return db.kvDel(key(gid)).catch(() => {});
  return db.kvSet(key(gid), st).catch(() => {});
}

function staffRoleIds(cfg) {
  return [...new Set([...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])])];
}

/** ¿El cierre también es para el staff? (por defecto sí: solo escriben el dueño y quien tenga Administrador) */
const staffToo = (cfg) => cfg.security?.lockdownStaff !== false;

/** Cierra un canal (devuelve false si ya estaba cerrado o no se puede). */
async function lockOne(client, gid, ch, cfg, st, reason, keep = new Set()) {
  if (st.channels[ch.id]) return false;
  const all = staffToo(cfg);
  const staff = all ? [] : staffRoleIds(cfg);
  const overwrites = ch.permission_overwrites || [];
  const saved = [];
  const targets = new Map();
  const everyone = overwrites.find((o) => o.id === gid) || { id: gid, type: 0, allow: '0', deny: '0', missing: true };
  targets.set(gid, everyone);
  for (const o of overwrites) {
    if (o.id === gid || keep.has(o.id) || !(B(o.allow) & PermissionFlagsBits.SendMessages)) continue;
    // Roles normales siempre; con el cierre para todos, también los roles del staff y las personas sueltas
    if (all || (o.type === 0 && !staff.includes(o.id))) targets.set(o.id, o);
  }
  for (const [id, o] of targets) {
    saved.push({ id, type: o.type, allow: String(o.allow || '0'), deny: String(o.deny || '0'), existed: !o.missing });
    await client.rest.put(Routes.channelPermission(ch.id, id), { body: { type: o.type, allow: String(B(o.allow) & ~SEND), deny: String(B(o.deny) | SEND) }, reason });
  }
  for (const id of staff.slice(0, 10)) {
    const o = overwrites.find((x) => x.id === id);
    saved.push({ id, type: 0, allow: String(o?.allow || '0'), deny: String(o?.deny || '0'), existed: !!o });
    await client.rest.put(Routes.channelPermission(ch.id, id), { body: { type: 0, allow: String(B(o?.allow) | PermissionFlagsBits.SendMessages), deny: String(B(o?.deny) & ~PermissionFlagsBits.SendMessages) }, reason }).catch(() => {});
  }
  st.channels[ch.id] = saved;
  return true;
}

/** Quita de cada canal y categoría los permisos propios para editarlos (st.frozen guarda cómo estaban antes del cierre). */
async function freezeChannels(client, gid, channels, st, why, keep, mask) {
  if (!mask) return;
  st.frozen = st.frozen || {};
  const todo = [];
  for (const c of channels) {
    for (const o of c.permission_overwrites || []) if (!keep.has(o.id) && (B(o.allow) & mask)) todo.push([c, o]);
  }
  for (let i = 0; i < todo.length; i += 8) {
    await Promise.all(todo.slice(i, i + 8).map(async ([c, o]) => {
      const before = (st.channels[c.id] || []).find((x) => x.id === o.id) || o; // si el canal ya estaba cerrado, lo de antes de cerrarlo
      const allow = String(B(o.allow) & ~mask);
      try {
        await client.rest.put(Routes.channelPermission(c.id, o.id), { body: { type: o.type, allow, deny: String(o.deny || '0') }, reason: why });
        (st.frozen[c.id] = st.frozen[c.id] || []).push({ id: o.id, type: o.type, allow: String(before.allow || '0'), deny: String(before.deny || '0'), existed: true });
        o.allow = allow;
      } catch { /* sin permiso en ese canal: lo que se toque se deshace (freeze.js) */ }
    }));
    await saveState(gid, st);
  }
}

/** Canales recién creados con el servidor ya cerrado (copia de seguridad): también se cierran. */
async function lockNew(client, gid, channels) {
  const st = await getState(gid);
  if (!st.guild || !channels.length) return 0;
  const cfg = await loadConfig(gid, 60_000);
  const keep = await botIds(client, gid);
  if (st.mask) await freezeChannels(client, gid, channels, st, 'Cierre de emergencia (canal recuperado)', keep, B(st.mask));
  return (await lockByChannels(client, gid, channels.filter((c) => LOCKABLE.has(c.type)), cfg, st, 'Cierre de emergencia (canal recuperado)', keep)).locked;
}

async function unlockOne(client, chId, saved, reason) {
  for (const o of saved) {
    if (o.existed) await client.rest.put(Routes.channelPermission(chId, o.id), { body: { type: o.type, allow: o.allow, deny: o.deny }, reason }).catch(() => {});
    else await client.rest.delete(Routes.channelPermission(chId, o.id), { reason }).catch(() => {});
  }
}

async function lockChannel(client, gid, channelId, { reason = 'Cierre de emergencia', by } = {}) {
  const cfg = await loadConfig(gid, 60_000);
  const st = await getState(gid);
  const ch = await client.rest.get(Routes.channel(channelId));
  if (!LOCKABLE.has(ch.type)) throw new Error('Ese canal no se puede cerrar.');
  const done = await lockOne(client, gid, ch, cfg, st, `${reason}${by ? ` · por ${by}` : ''}`.slice(0, 400), await botIds(client, gid));
  if (!done) throw new Error('Ese canal ya está cerrado.');
  st.at = st.at || Date.now();
  await saveState(gid, st);
  return true;
}

async function unlockChannel(client, gid, channelId, { reason = 'Fin del cierre' } = {}) {
  const st = await getState(gid);
  const saved = st.channels[channelId];
  if (!saved) throw new Error('Ese canal no está cerrado por el bot.');
  await unlockOne(client, channelId, saved, reason);
  delete st.channels[channelId];
  if (st.guild && !Object.keys(st.channels).length && !(st.roles || []).length && !Object.keys(st.frozen || {}).length) st.guild = null;
  await saveState(gid, st);
  return true;
}

/** Canal público donde todos ven el aviso: el del sistema o el primer canal de texto que ve @everyone. */
function publicChannel(guild, channels, gid) {
  const visible = (c) => c && c.type === 0 && !(c.permission_overwrites || []).some((o) => o.id === gid && (B(o.deny) & PermissionFlagsBits.ViewChannel));
  const sys = channels.find((c) => c.id === guild?.system_channel_id);
  if (visible(sys)) return sys.id;
  return [...channels].sort((a, b) => (a.position || 0) - (b.position || 0)).find(visible)?.id || null;
}

/** Imagen propia del aviso de cierre (assets/lockdown-cierre.jpg), si está. */
let closeImg;
function closeImage() {
  if (closeImg === undefined) {
    try {
      const data = require('fs').readFileSync(require('path').join(__dirname, '../../../assets/lockdown-cierre.jpg'));
      const name = 'astrix-cierre-inminente.jpg';
      closeImg = { name, url: `attachment://${name}`, rest: { name, data }, file: { attachment: data, name } };
    } catch { closeImg = null; }
  }
  return closeImg;
}

/** Cambia {servidor}, {motivo} y {por} en los textos del aviso. */
const fillVars = (text, v) => String(text || '').replace(/\{(servidor|server|motivo|por)\}/gi, (_, k) => ({ servidor: v.serverName, server: v.serverName, motivo: v.reason, por: v.who })[k.toLowerCase()] || '');

/**
 * El aviso público de cierre o apertura, con los textos que se hayan puesto en el panel
 * (Seguridad → Aviso de cierre). `preview` lo marca como vista previa.
 */
async function noticePayload(client, cfg, kind, { reason, who = 'ASTRIX', serverName = 'el servidor', preview = false } = {}) {
  const locked = kind === 'locked';
  const sec = cfg.security || {};
  const all = staffToo(cfg);
  const v = { serverName: serverName || 'el servidor', reason: reason || 'Cierre de emergencia', who };
  const { securityAttachment } = require('../utils/securityCard');
  const { BLACK, terminal } = require('../utils/secStyle');
  const emojis = require('../utils/emojis');
  const banner = sec.lockdownBanner === false ? null : locked && closeImage() ? closeImage() : await securityAttachment(kind, locked
    ? { title: 'SERVIDOR CERRADO', sub: all ? 'Nadie puede escribir hasta nuevo aviso' : 'Solo el staff puede escribir por ahora' }
    : { title: 'SERVIDOR ABIERTO', sub: 'Ya podéis volver a escribir con normalidad' }).catch(() => null);
  const title = fillVars(locked ? (sec.lockdownTitle || '🚨 SERVIDOR CERRADO ・ cierre de emergencia') : (sec.lockdownOpenTitle || '🔓 SERVIDOR ABIERTO ・ vuelta a la normalidad'), v);
  const text = fillVars(locked ? (sec.lockdownText ?? '🚧 **El servidor está cerrado temporalmente por seguridad.**\n⏳ Se abrirá en cuanto todo esté bajo control.')
    : (sec.lockdownOpenText ?? '✅ **Ya podéis volver a escribir con normalidad.**\n💙 Gracias por vuestra paciencia.'), v);
  const embed = {
    author: preview ? { name: '👁️ VISTA PREVIA · así se verá el aviso (el servidor NO está cerrado)' } : undefined,
    title: title.slice(0, 256),
    description: [locked
      ? terminal([['rojo', '█▓▒░ CIERRE DE EMERGENCIA ░▒▓█'], ['amarillo', all ? '▶ NADIE PUEDE ESCRIBIR' : '▶ SOLO EL STAFF PUEDE ESCRIBIR']])
      : terminal([['verde', '█▓▒░ SERVIDOR REABIERTO ░▒▓█'], ['blanco', '▶ TODO BAJO CONTROL']]), text].filter(Boolean).join('\n').slice(0, 4000),
    color: BLACK,
    fields: [
      ...(locked ? [{ name: '📝 Motivo', value: String(v.reason).slice(0, 1024), inline: true }] : []),
      { name: '👮 Por', value: String(who).slice(0, 100), inline: true },
      { name: '🛡️ Estado', value: locked ? '`🔴 CERRADO`' : '`🟢 ABIERTO`', inline: true },
    ],
    image: banner ? { url: banner.url } : undefined,
    timestamp: new Date().toISOString(),
    footer: { text: 'ASTRIX Security · Cierre de emergencia' },
  };
  await emojis.ensure(client).catch(() => {});
  emojis.swap(embed);
  const ping = !preview && ['here', 'everyone'].includes(sec.lockdownPing) ? sec.lockdownPing : null;
  return { embed, banner, content: ping ? `@${ping}` : undefined, mentions: { parse: ping ? ['everyone'] : [] } };
}

/** Crea el canal de avisos de cierre: lo ve todo el mundo, solo escribe el bot. */
async function createNoticeChannel(client, gid) {
  const botId = client.user?.id || (await client.rest.get(Routes.user('@me'))).id;
  const P = PermissionFlagsBits;
  return client.rest.post(Routes.guildChannels(gid), {
    body: {
      name: '🚨・avisos-cierre', type: 0, position: 0,
      topic: '🚨 Aquí avisa ASTRIX cuando el servidor se cierra por seguridad y cuando se vuelve a abrir.',
      permission_overwrites: [
        { id: gid, type: 0, allow: String(P.ViewChannel | P.ReadMessageHistory), deny: String(P.SendMessages | P.AddReactions | P.CreatePublicThreads | P.CreatePrivateThreads | P.SendMessagesInThreads) },
        { id: botId, type: 1, allow: String(P.ViewChannel | P.SendMessages | P.EmbedLinks | P.AttachFiles | P.ReadMessageHistory | P.MentionEveryone), deny: '0' },
      ],
    },
    reason: 'Canal de avisos de cierre de emergencia',
  });
}

/** Manda una vista previa del aviso de cierre al canal elegido. */
async function sendPreview(client, gid, cfg, { by } = {}) {
  const [guild, list] = await Promise.all([client.rest.get(Routes.guild(gid)).catch(() => null), client.rest.get(Routes.guildChannels(gid)).catch(() => [])]);
  const sec = cfg.security || {};
  const ch = sec.lockdownChannel && list.some((c) => c.id === sec.lockdownChannel) ? sec.lockdownChannel : publicChannel(guild, list, gid);
  if (!ch) throw new Error('No encuentro ningún canal donde publicar. Elige el canal del aviso o pulsa «Crear el canal de avisos de cierre».');
  const who = by ? (/^\d{16,21}$/.test(String(by)) ? `<@${by}>` : String(by)) : 'ASTRIX';
  const { embed, banner } = await noticePayload(client, cfg, 'locked', { reason: 'Ejemplo de motivo', who, serverName: cfg.general?.serverName || guild?.name, preview: true });
  await client.rest.post(Routes.channelMessages(ch), { body: { embeds: [embed], allowed_mentions: { parse: [] } }, files: banner ? [banner.rest] : undefined });
  return list.find((c) => c.id === ch);
}

/**
 * Avisa del cierre o la apertura: mensaje grande en un canal público (para que se vea en Discord),
 * aviso al staff en el canal de alertas y entrada en los registros de ASTRIX.
 */
async function announce(client, gid, cfg, kind, { reason, by, result = {}, channels = null, staffAlert = true } = {}) {
  const locked = kind === 'locked';
  const who = by ? (/^\d{16,21}$/.test(String(by)) ? `<@${by}>` : String(by)) : 'ASTRIX';
  const all = staffToo(cfg);
  const out = { public: null, alert: false, log: 0 };
  try {
    const [guild, list] = await Promise.all([
      client.rest.get(Routes.guild(gid)).catch(() => null),
      channels ? Promise.resolve(channels) : client.rest.get(Routes.guildChannels(gid)).catch(() => []),
    ]);
    const sec = cfg.security || {};
    const own = sec.lockdownChannel && list.some((c) => c.id === sec.lockdownChannel) ? sec.lockdownChannel : null;
    const ch = own || publicChannel(guild, list, gid);
    if (ch) {
      const { embed, banner, content, mentions } = await noticePayload(client, cfg, kind, { reason, who, serverName: cfg.general?.serverName || guild?.name });
      await client.rest.post(Routes.channelMessages(ch), { body: { content, embeds: [embed], allowed_mentions: mentions }, files: banner ? [banner.rest] : undefined })
        .then(() => { out.public = ch; }).catch(() => {});
    }
  } catch { /* el aviso público es extra: el cierre ya está hecho */ }
  // Aviso al staff (canal de alertas de seguridad)
  if (staffAlert) {
    const guard = require('./guard');
    out.alert = await guard.alert(client, cfg, {
      title: locked ? '🚨 CIERRE DE EMERGENCIA ・ servidor cerrado' : '🔓 Servidor abierto de nuevo',
      kind,
      head: locked ? [['rojo', '█▓▒░ CIERRE DE EMERGENCIA ░▒▓█'], ['amarillo', `▶ POR: ${String(by || 'ASTRIX').slice(0, 40).toUpperCase()}`], ['rojo', all ? '▶ NADIE PUEDE ESCRIBIR (NI EL STAFF)' : '▶ SOLO EL STAFF PUEDE ESCRIBIR']]
        : [['verde', '█▓▒░ SERVIDOR REABIERTO ░▒▓█'], ['blanco', `▶ POR: ${String(by || 'ASTRIX').slice(0, 40).toUpperCase()}`]],
      lines: locked
        ? [`📝 **Motivo:** ${reason || 'Cierre de emergencia'}`, `🔒 **Canales cerrados:** ${result.locked ?? '—'}${result.failed ? ` · ⚠️ ${result.failed} sin permiso` : ''}`,
          result.check?.open?.length ? `⚠️ **Aún pueden escribir:** ${result.check.open.map((o) => `${o.role} (${o.channels})`).join(', ').slice(0, 900)} → sube el rol del bot arriba del todo` : '✅ **Comprobado:** ningún rol normal puede escribir.',
          cfg.security?.lockdownFreeze === false ? null : '🧊 **Canales congelados:** nadie puede crear, editar ni borrar canales o categorías. Si lo hace alguien con Administrador, lo deshago al momento.',
          `👑 Pueden escribir siempre (Administrador): dueño${result.check?.admins?.length ? `, ${result.check.admins.join(', ').slice(0, 300)}` : ''}.`]
        : ['✅ Todos los canales y roles vuelven a tener los permisos de antes.'],
    }).catch(() => false);
  }
  // Registros de ASTRIX
  const logs = require('./logs');
  out.log = await logs.send(client, gid, [{
    cat: 'moderation',
    embed: logs.card({
      color: locked ? 0xEF4444 : 0x22C55E,
      title: locked ? '🚨 Cierre de emergencia · servidor cerrado' : '🔓 Fin del cierre · servidor abierto',
      lines: locked
        ? [`**Motivo:** ${reason || 'Cierre de emergencia'}`, `**Canales cerrados:** ${result.locked ?? '—'}${result.roles ? ` · **roles:** ${result.roles}` : ''}${result.failed ? ` · ⚠️ ${result.failed} sin permiso` : ''}`, all ? 'Nadie puede escribir, tampoco el staff (salvo dueño y Administrador).' : 'Solo el staff puede escribir.']
        : [`**Roles restaurados:** ${result.roles ?? 0} · **canales restaurados:** ${result.unlocked ?? 0}`],
      who,
    }),
  }], cfg).catch(() => 0);
  return out;
}

/**
 * Comprueba de verdad, con los permisos que hay ahora en Discord, quién puede seguir escribiendo.
 * Devuelve { open: [{ role, channels }], admins: [nombres] }: roles que aún escriben en algún canal
 * y roles con Administrador (Discord no deja bloquearlos).
 */
async function verify(client, gid, cfg, keep = new Set()) {
  const [channels, roles] = await Promise.all([client.rest.get(Routes.guildChannels(gid)), client.rest.get(Routes.guildRoles(gid))]);
  const ev = roles.find((r) => r.id === gid);
  const staff = new Set(staffToo(cfg) ? [] : staffRoleIds(cfg));
  const skip = new Set([cfg.shield?.alertChannel, cfg.security?.alertChannel, cfg.logs?.channel, cfg.logs?.modChannel, cfg.general?.logChannel, cfg.honeypot?.channel, cfg.security?.lockdownChannel].filter(Boolean));
  const list = channels.filter((c) => LOCKABLE.has(c.type) && !skip.has(c.id));
  const open = [];
  const admins = [];
  for (const r of roles) {
    if (r.managed || keep.has(r.id) || staff.has(r.id)) continue;
    const base = B(ev?.permissions) | B(r.permissions);
    if (base & PermissionFlagsBits.Administrator) { admins.push(r.name); continue; }
    let n = 0;
    for (const c of list) {
      const ow = c.permission_overwrites || [];
      let p = base;
      const e = ow.find((o) => o.id === gid);
      if (e) p = (p & ~B(e.deny)) | B(e.allow);
      const o = r.id === gid ? null : ow.find((x) => x.id === r.id);
      if (o) p = (p & ~B(o.deny)) | B(o.allow);
      if ((p & PermissionFlagsBits.ViewChannel) && (p & PermissionFlagsBits.SendMessages)) n++;
    }
    if (n) open.push({ role: r.id === gid ? '@everyone' : r.name, channels: n });
  }
  return { open, admins };
}

/** Cierre por canales, uno a uno (lento: solo si el bot no puede tocar los roles). */
/** El bot y su rol propio: nunca se les quita el permiso de escribir (tiene que avisar del cierre). */
async function botIds(client, gid) {
  const id = client.user?.id || (await client.rest.get(Routes.user('@me')).catch(() => null))?.id || client.application?.id;
  const keep = new Set(id ? [id] : []);
  const roles = await client.rest.get(Routes.guildRoles(gid)).catch(() => []);
  for (const r of roles) if (r.managed && r.tags?.bot_id === id) keep.add(r.id);
  return keep;
}

async function lockByChannels(client, gid, list, cfg, st, why, keep) {
  let locked = 0;
  let failed = 0;
  for (let i = 0; i < list.length; i += 8) {
    await Promise.all(list.slice(i, i + 8).map((c) => lockOne(client, gid, c, cfg, st, why, keep).then((ok) => { if (ok) locked++; }).catch(() => { failed++; })));
    await saveState(gid, st); // se guarda sobre la marcha: si algo se corta, se puede abrir igualmente
  }
  return { locked, failed };
}

/**
 * Cierra todo el servidor en segundos: en vez de tocar canal por canal, se quita el permiso de escribir
 * a @everyone y a los roles que no son del staff (unas pocas llamadas a Discord). Solo se tocan a mano
 * los canales que dan permiso de escribir a propósito a @everyone o a un rol normal.
 */
async function lockGuild(client, gid, opts = {}) {
  const res = await doLock(client, gid, opts);
  const cfg = await loadConfig(gid, 60_000);
  res.notice = await announce(client, gid, cfg, 'locked', { reason: opts.reason || 'Cierre de emergencia del servidor', by: opts.by, result: res, staffAlert: opts.staffAlert !== false });
  return res;
}

async function doLock(client, gid, { reason = 'Cierre de emergencia del servidor', by } = {}) {
  const cfg = await loadConfig(gid, 60_000);
  const st = await getState(gid);
  if (st.guild) throw new Error('El servidor ya está cerrado. Para abrirlo: /desbloqueo servidor o el botón «Abrir el servidor».');
  // En la web (Vercel) el cliente puede no saber todavía quién es: se pregunta a Discord
  const botId = client.user?.id || (await client.rest.get(Routes.user('@me')).catch(() => null))?.id || client.application?.id;
  const [channels, roles, me] = await Promise.all([
    client.rest.get(Routes.guildChannels(gid)),
    client.rest.get(Routes.guildRoles(gid)),
    botId ? client.rest.get(Routes.guildMember(gid, botId)).catch(() => null) : null,
  ]);
  const skip = new Set([cfg.shield?.alertChannel, cfg.security?.alertChannel, cfg.logs?.channel, cfg.logs?.modChannel, cfg.general?.logChannel, cfg.honeypot?.channel, cfg.security?.lockdownChannel].filter(Boolean));
  const list = channels.filter((c) => LOCKABLE.has(c.type) && !skip.has(c.id)).slice(0, 200);
  const why = `${reason}${by ? ` · ${by}` : ''}`.slice(0, 400);
  const all = staffToo(cfg);
  const staff = new Set(all ? [] : staffRoleIds(cfg));
  const keep = new Set([botId, ...roles.filter((r) => r.managed && r.tags?.bot_id === botId).map((r) => r.id)].filter(Boolean));
  const byId = new Map(roles.map((r) => [r.id, r]));
  const botTop = Math.max(0, ...((me?.roles || []).map((id) => byId.get(id)?.position || 0)));
  const ADMIN = PermissionFlagsBits.Administrator;
  // Congelar canales: solo se quita lo que el bot tiene por sus propios roles, para poder devolverlo al abrir
  const mine = new Set(me?.roles || []);
  const own = (me?.roles || []).reduce((a, id) => a | B(byId.get(id)?.permissions), 0n);
  const mask = cfg.security?.lockdownFreeze === false ? 0n : own & ADMIN ? FREEZE : FREEZE & own;
  // 1) Roles: @everyone y los roles normales pierden el permiso de escribir; el staff lo gana si no lo tenía
  const edits = [];
  let rolesFailed = 0;
  for (const r of roles) {
    const perms = B(r.permissions);
    if (r.managed || (perms & ADMIN)) continue;
    const editable = r.id === gid || r.position < botTop;
    if (keep.has(r.id)) continue;
    let after = mine.has(r.id) ? perms : perms & ~mask;
    if (staff.has(r.id)) after |= PermissionFlagsBits.SendMessages;
    else after &= ~SEND;
    if (after === perms) continue;
    if (editable) edits.push({ id: r.id, before: String(r.permissions), after: String(after) });
    else if (!staff.has(r.id) && (perms & SEND)) rolesFailed++;
  }
  st.roles = [];
  st.guild = { at: Date.now(), reason, by: by || null, mode: 'roles' };
  st.mask = String(mask);
  st.at = st.at || Date.now();
  let roleMode = true;
  // @everyone primero: si Discord no deja (sin «Gestionar roles»), se hace a la antigua, canal por canal
  const ev = edits.find((e) => e.id === gid);
  if (ev) {
    try {
      await client.rest.patch(Routes.guildRole(gid, gid), { body: { permissions: ev.after }, reason: why });
      st.roles.push({ id: gid, permissions: ev.before });
    } catch {
      roleMode = false;
    }
  }
  if (roleMode) {
    await saveState(gid, st);
    const rest = edits.filter((e) => e.id !== gid);
    for (let i = 0; i < rest.length; i += 5) {
      await Promise.all(rest.slice(i, i + 5).map((e) => client.rest.patch(Routes.guildRole(gid, e.id), { body: { permissions: e.after }, reason: why })
        .then(() => { st.roles.push({ id: e.id, permissions: e.before }); }).catch(() => { rolesFailed++; })));
    }
    await saveState(gid, st);
    await freezeChannels(client, gid, channels, st, why, keep, mask);
    // 2) Canales que dan permiso de escribir a propósito a @everyone o a un rol normal: esos sí se cierran a mano
    // Si algún rol no se ha podido tocar (está por encima del bot), se cierran todos los canales:
    // el «no escribir» de @everyone en el canal gana a los permisos de los roles
    const open = rolesFailed ? list : list.filter((c) => (c.permission_overwrites || []).some((o) => !keep.has(o.id) && (B(o.allow) & PermissionFlagsBits.SendMessages)
      && (all || (o.type === 0 && !staff.has(o.id)))));
    const r = await lockByChannels(client, gid, open, cfg, st, why, keep);
    await saveState(gid, st);
    await require('./secEvents').push(gid, { title: `Servidor cerrado · ${reason}`, kind: 'locked', level: (by && by === botId) || /escudo|cerebro|antirraid|antinuke/i.test(reason) ? 'high' : 'info' });
    const check = await verify(client, gid, cfg, keep).catch(() => null);
    return { locked: list.length, failed: r.failed, rolesFailed, total: list.length, roles: st.roles.length, channels: r.locked, fast: true, staffToo: all, check };
  }
  st.guild.mode = 'channels';
  await freezeChannels(client, gid, channels, st, why, keep, mask);
  const r = await lockByChannels(client, gid, list, cfg, st, why, keep);
  await saveState(gid, st);
  await require('./secEvents').push(gid, { title: `Servidor cerrado · ${reason}`, kind: 'locked', level: (by && by === botId) || /escudo|cerebro|antirraid|antinuke/i.test(reason) ? 'high' : 'info' });
  const check = await verify(client, gid, cfg, keep).catch(() => null);
  return { locked: r.locked, failed: r.failed, rolesFailed, total: list.length, roles: 0, channels: r.locked, fast: false, staffToo: all, check };
}

async function unlockGuild(client, gid, opts = {}) {
  const res = await doUnlock(client, gid, opts);
  const cfg = await loadConfig(gid, 60_000);
  res.notice = await announce(client, gid, cfg, 'unlocked', { by: opts.by, result: res, staffAlert: opts.staffAlert !== false });
  return res;
}

async function doUnlock(client, gid, { reason = 'Fin del cierre de emergencia' } = {}) {
  const st = await getState(gid);
  const ids = Object.keys(st.channels);
  const roles = st.roles || [];
  if (!ids.length && !roles.length && !st.guild) throw new Error('El servidor no está cerrado.');
  // Primero los roles (es lo que de verdad abre el servidor), luego los canales tocados a mano
  for (let i = 0; i < roles.length; i += 5) {
    await Promise.all(roles.slice(i, i + 5).map((r) => client.rest.patch(Routes.guildRole(gid, r.id), { body: { permissions: r.permissions }, reason }).catch(() => {})));
  }
  for (let i = 0; i < ids.length; i += 8) {
    await Promise.all(ids.slice(i, i + 8).map((id) => unlockOne(client, id, st.channels[id], reason)));
  }
  const frozen = Object.entries(st.frozen || {});
  for (let i = 0; i < frozen.length; i += 8) {
    await Promise.all(frozen.slice(i, i + 8).map(([id, saved]) => unlockOne(client, id, saved, reason)));
  }
  await db.kvDel(key(gid)).catch(() => {});
  await require('./secEvents').push(gid, { title: 'Servidor abierto de nuevo', kind: 'unlocked', level: 'ok' });
  return { unlocked: ids.length, roles: roles.length };
}

async function status(gid) {
  const st = await getState(gid);
  return { frozen: !!st.guild && B(st.mask) > 0n, guild: st.guild || null, channels: Object.keys(st.channels), roles: (st.roles || []).map((r) => r.id) };
}

module.exports = { lockNew, noticePayload, createNoticeChannel, sendPreview, verify, staffToo, lockChannel, unlockChannel, lockGuild, unlockGuild, status, SEND };
