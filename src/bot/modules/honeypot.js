/**
 * Canal trampa (honeypot): un canal señuelo en el que nadie debe escribir.
 * Los bots de raid y las cuentas robadas escriben en todos los canales que ven; en cuanto alguien escribe
 * aquí, se borra su mensaje y se le banea (o expulsa / aísla). Solo se libran el dueño y los administradores
 * (a ellos se les borra el mensaje igualmente).
 *
 * Lo revisan el vigía de cada minuto (modWatch) y, entre minuto y minuto, trapWatch cada pocos segundos.
 * En una revisión sin novedades no se toca la base de datos: el cursor va en memoria y solo se guarda
 * cuando hay mensajes nuevos. Con novedades, lo primero es borrar y sancionar; avisos y registros van después.
 */
const { Routes, PermissionFlagsBits, ChannelType } = require('discord.js');
const db = require('../../database');
const brand = require('../../brand');
const { securityAttachment } = require('../utils/securityCard');
const emojis = require('../utils/emojis');
const { BLACK, terminal, plain, dress } = require('../utils/secStyle');

const ACTION_TEXT = {
  ban: { short: 'BANEO AUTOMÁTICO', long: 'el **baneo automático**', done: '⛔ Baneado' },
  softban: { short: 'EXPULSIÓN AUTOMÁTICA', long: 'la **expulsión automática** y el borrado de tus mensajes', done: '🧹 Expulsado y mensajes borrados (softban)' },
  kick: { short: 'EXPULSIÓN AUTOMÁTICA', long: 'la **expulsión automática**', done: '👢 Expulsado' },
  timeout: { short: 'AISLAMIENTO AUTOMÁTICO', long: 'el **aislamiento automático** de tu cuenta durante 7 días', done: '🔇 Aislado 7 días' },
};
const STAFF_PERMS = PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageMessages
  | PermissionFlagsBits.BanMembers | PermissionFlagsBits.KickMembers | PermissionFlagsBits.ModerateMembers;
const TIMEOUT_MS = 7 * 86_400_000;
const MASS_FROM = 8; // desde tantas personas a la vez se trata como un ataque en masa
const NOTE_MS = 5 * 60_000; // lo que dura el aviso del bot en el canal trampa
const DM_WAIT_MS = 800; // lo que se espera al privado antes de banear (después del baneo ya no le llegaría)
const LOCK_WAIT_MS = 1500; // si la base de datos está dormida, no se retrasa la sanción por ella

const cursors = new Map(); // guildId → { channel, last }
const big = (id) => { try { return BigInt(id || 0); } catch { return 0n; } };
const kvKey = (gid) => `hp:cursor:${gid}`;
const errText = (err) => (err?.code === 50013 || err?.status === 403 ? 'el bot no tiene permiso (sube su rol por encima)' : String(err?.message || err).slice(0, 90));

/** Foto de perfil de un usuario de Discord (o la de por defecto). */
function avatarUrl(user) {
  if (!user?.id) return null;
  if (user.avatar) return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${String(user.avatar).startsWith('a_') ? 'gif' : 'png'}?size=128`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((big(user.id) >> 22n) % 6n)}.png`;
}

/** Mensaje de aviso que se fija en el canal trampa. */
async function warningPayload(serverName, cfg) {
  const h = cfg.honeypot;
  const act = ACTION_TEXT[h.action] || ACTION_TEXT.ban;
  const own = /^https?:\/\//.test(h.image || '') ? h.image : null;
  const anim = !own && h.imageStyle === 'astrix' ? require('./welcome').animationImage() : null;
  const banner = own || anim || h.imageStyle === 'ninguna' ? null : await securityAttachment('trap', { accent: /^#[0-9a-f]{6}$/i.test(h.color || '') ? h.color : undefined });
  const logo = cfg.general.logoUrl;
  const fill = (t) => String(t ?? '').replace(/\{(servidor|sancion)\}/gi, (_m, k) => (k.toLowerCase() === 'servidor' ? serverName : act.long));
  const embed = {
    title: fill(h.title).trim().slice(0, 256) || undefined,
    description: [
      h.terminal === false ? null : terminal([
        ['rojo', '█▓▒░ ⚠ ALERTA DE SEGURIDAD ⚠ ░▒▓█'],
        ['amarillo', '▶ CANAL VIGILADO 24/7 · NO ESCRIBAS AQUÍ'],
        ['blanco', `▶ RESPUESTA: ${act.short}`],
      ]),
      fill(h.text).trim(),
    ].filter(Boolean).join('\n').slice(0, 4000) || undefined,
    color: BLACK,
    fields: h.showInfo === false ? [] : [
      {
        name: '🎯 ¿Para qué sirve?',
        value: '🤖 **Caza bots de raid** y programas de spam\n🔓 **Detecta cuentas robadas** antes de que hagan daño\n⚡ **Actúa sola**, al instante y sin descanso',
      },
      {
        name: '🚨 Aviso importante',
        value: '❌ **No escribas nada:** ni mensajes, ni emojis, ni comandos\n🧪 **No hagas pruebas:** todo se trata como un ataque\n'
          + `🔨 **Sanción:** escribir aquí supone ${act.long}`,
      },
      { name: '📡 Sensor', value: '`🟢 ACTIVO`', inline: true },
      { name: '⏱️ Vigilancia', value: '`24/7`', inline: true },
      { name: '⚡ Respuesta', value: `\`${act.short}\``, inline: true },
    ],
    footer: { text: `🛡️ ${brand.name} Security · Canal trampa activo` },
  };
  if (logo) embed.thumbnail = { url: logo };
  const image = own || anim?.url || banner?.url;
  if (image) embed.image = { url: image };
  const file = banner?.file || anim?.file;
  return { embeds: [embed], files: file ? [file] : [], allowedMentions: { parse: [] } };
}

/** Publica (y fija) el aviso en el canal trampa. */
async function publishWarning(guild, cfg, channelId = cfg.honeypot.channel) {
  if (!channelId) throw new Error('Primero elige el canal trampa (o pulsa «Crear el canal trampa»).');
  const ch = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
  if (!ch?.isTextBased?.()) throw new Error('No encuentro el canal trampa o el bot no puede verlo.');
  await emojis.ensure(guild.client);
  const msg = await ch.send(emojis.swapPayload(await warningPayload(cfg.general.serverName || guild.name, cfg)));
  await msg.pin().catch(() => {});
  // El aviso del propio bot no cuenta: el cursor empieza después de él
  cursors.set(guild.id, { channel: ch.id, last: msg.id });
  await db.kvSet(kvKey(guild.id), { channel: ch.id, last: msg.id }).catch(() => {});
  return ch;
}

/** Lo ve y puede escribir todo el mundo: si no, no caza a nadie. */
const openTo = (gid) => ([{ id: gid, type: 0, allow: String(PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.ReadMessageHistory), deny: String(PermissionFlagsBits.AddReactions | PermissionFlagsBits.CreatePublicThreads | PermissionFlagsBits.CreatePrivateThreads) }]);

/** Crea el canal trampa arriba del todo, visible y con permiso para escribir para todos (si no, no caza a nadie). */
async function createChannel(guild, cfg) {
  const created = await guild.client.rest.post(Routes.guildChannels(guild.id), {
    body: {
      name: '🍯・𝗛𝗢𝗡𝗘𝗬𝗣𝗢𝗧', // el mismo que en las plantillas
      type: ChannelType.GuildText,
      position: 0,
      topic: '⛔ Canal trampa: NO escribas aquí. Quien escriba será sancionado automáticamente.',
      permission_overwrites: openTo(guild.id),
    },
    reason: 'Canal trampa (honeypot)',
  });
  return created;
}

/**
 * ¿Se le deja sin sanción? Solo al dueño, al propio bot, a los administradores (rol con «Administrador»)
 * y a los roles que se hayan puesto a mano como exentos. Su mensaje se borra igualmente.
 */
function isExempt(cfg, uid, roles, { ownerId, botId, guildRoles, guildId }) {
  const h = cfg.honeypot;
  if (uid === ownerId || uid === botId) return true;
  if (!roles) return false;
  if ((h.exemptRoles || []).some((r) => roles.includes(r))) return true;
  if (h.exemptStaff !== false && guildRoles) {
    const perms = (r) => { const role = guildRoles.get(r); return role ? BigInt(role.permissions?.bitfield ?? role.permissions ?? 0) : 0n; };
    // @everyone también cuenta (su id es el del servidor)
    if ([...roles, guildId].some((r) => r && (perms(r) & PermissionFlagsBits.Administrator))) return true;
  }
  return false;
}

/** Roles del servidor con sus permisos (de la caché o, si no hay, directamente de Discord). */
async function rolesMap(client, gid, guild) {
  if (guild?.roles?.cache?.size) return guild.roles.cache;
  const list = await client.rest.get(Routes.guildRoles(gid)).catch(() => []);
  return new Map((list || []).map((r) => [r.id, r]));
}

/** Borra mensajes del canal trampa: en bloque si son recientes, uno a uno si no. Devuelve cuántos. */
async function wipe(client, channelId, ids) {
  let n = 0;
  const fresh = ids.filter((id) => Date.now() - Number((big(id) >> 22n) + 1420070400000n) < 13 * 86_400_000);
  const old = ids.filter((id) => !fresh.includes(id));
  for (let i = 0; i < fresh.length; i += 100) {
    const part = fresh.slice(i, i + 100);
    try {
      if (part.length >= 2) await client.rest.post(Routes.channelBulkDelete(channelId), { body: { messages: part }, reason: 'Canal trampa' });
      else await client.rest.delete(Routes.channelMessage(channelId, part[0]), { reason: 'Canal trampa' });
      n += part.length;
    } catch {
      for (const id of part) await client.rest.delete(Routes.channelMessage(channelId, id), { reason: 'Canal trampa' }).then(() => { n += 1; }).catch(() => {});
    }
  }
  for (const id of old) await client.rest.delete(Routes.channelMessage(channelId, id), { reason: 'Canal trampa' }).then(() => { n += 1; }).catch(() => {});
  return n;
}

async function sendDm(client, uid, payload) {
  try {
    const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
    await client.rest.post(Routes.channelMessages(ch.id), { body: payload });
    return true;
  } catch {
    return false;
  }
}

/** Espera a `p` como mucho `ms`; si tarda más o falla, sigue con `fallback`. */
function within(p, ms, fallback) {
  let t;
  return Promise.race([Promise.resolve(p).catch(() => fallback), new Promise((r) => { t = setTimeout(() => r(fallback), ms); })]).finally(() => clearTimeout(t));
}

const sentAt = (id) => Number((big(id) >> 22n) + 1420070400000n);

/** Dueño y roles del servidor en una sola petición (para saber quién es administrador antes de sancionar). */
async function authority(client, gid, getGuild) {
  const raw = await client.rest.get(Routes.guild(gid)).catch(() => null);
  if (raw?.owner_id && raw.roles?.length) return { ownerId: raw.owner_id, guildRoles: new Map(raw.roles.map((r) => [r.id, r])), name: raw.name };
  const guild = getGuild ? await getGuild(gid).catch(() => null) : null;
  return { ownerId: guild?.ownerId || raw?.owner_id || null, guildRoles: await rolesMap(client, gid, guild), name: guild?.name || raw?.name };
}

/** Guarda el cursor. Otra función puede haber dejado avisos en el canal: se juntan para borrarlos luego. */
async function saveCursor(gid, st, now) {
  const saved = await db.kvGet(kvKey(gid)).catch(() => null);
  if (saved?.channel === st.channel) {
    const mine = new Set((st.notes || []).map((x) => x.id));
    const others = (saved.notes || []).filter((x) => !mine.has(x.id) && now - x.at <= NOTE_MS);
    if (others.length) st.notes = [...others, ...(st.notes || [])].slice(-20);
    if (big(saved.last) > big(st.last)) st.last = saved.last;
  }
  await db.kvSet(kvKey(gid), st).catch(() => {});
}

/** Aplica la sanción configurada. */
async function punish(client, gid, cfg, uid, serverName) {
  const h = cfg.honeypot;
  const reason = { reason: 'Canal trampa: escribió en el canal señuelo (posible bot de raid o cuenta robada)' };
  const delSecs = Math.min(604800, Math.max(0, Number(h.deleteHours) || 0) * 3600);
  if (h.dmUser) {
    const fill = (t) => String(t ?? '').replace(/\{(servidor|sancion)\}/gi, (_m, k) => (k.toLowerCase() === 'servidor' ? serverName : (ACTION_TEXT[h.action] || ACTION_TEXT.ban).long));
    // La animación solo por enlace: subir el archivo retrasaría la sanción
    const anim = h.dmAnimation === false ? null : require('./welcome').animationImage();
    await within(sendDm(client, uid, { embeds: [{
      title: fill(h.dmTitle).trim().slice(0, 256) || undefined,
      description: fill(h.dmText).trim().slice(0, 4000) || 'Has escrito en el canal trampa.',
      color: 0xED4245,
      image: anim && !anim.file ? { url: anim.url } : undefined,
    }] }), DM_WAIT_MS, false);
  }
  try {
    if (h.action === 'kick') await client.rest.delete(Routes.guildMember(gid, uid), reason);
    else if (h.action === 'timeout') await client.rest.patch(Routes.guildMember(gid, uid), { body: { communication_disabled_until: new Date(Date.now() + TIMEOUT_MS).toISOString() }, ...reason });
    else {
      await client.rest.put(Routes.guildBan(gid, uid), { body: { delete_message_seconds: h.action === 'softban' ? Math.max(delSecs, 3600) : delSecs }, ...reason });
      if (h.action === 'softban') await client.rest.delete(Routes.guildBan(gid, uid), { reason: 'Canal trampa: softban (solo para borrar sus mensajes)' }).catch(() => {});
    }
    return { ok: true, text: (ACTION_TEXT[h.action] || ACTION_TEXT.ban).done };
  } catch (err) {
    return { ok: false, text: `❌ No se le ha podido sancionar: ${errText(err)}` };
  }
}

async function alert(client, cfg, embed, banner = null, gid = null, { uid = null, acts = null } = {}) {
  if (gid) await require('./secEvents').push(gid, { title: embed.title, kind: 'trap', level: /administrador|no recibe sanci/i.test(embed.title || '') ? 'info' : null });
  const ch = cfg.honeypot.logChannel || require('./guard').alertChannel(cfg);
  if (!ch) return false;
  const roles = (cfg.security?.alertRoles || []).slice(0, 5);
  const files = dress(cfg, embed, banner);
  await emojis.ensure(client);
  emojis.swap(embed);
  return client.rest.post(Routes.channelMessages(ch), {
    body: { content: roles.length ? roles.map((r) => `<@&${r}>`).join(' ') : undefined, embeds: [embed], components: require('./secActions').buttons(cfg, uid, acts), allowed_mentions: { parse: [], roles } },
    files,
  }).then(() => true).catch(() => false);
}

/** Aviso corto en el propio canal trampa, para que se vea qué ha pasado (se borra solo a los pocos minutos). */
async function notice(client, gid, channelId, st, user, res, now, custom = null) {
  const name = user?.global_name || user?.username;
  const embed = custom ? { ...custom } : res.ok
    ? { title: `⛔ ${name} ha caído en la trampa`, description: `<@${user.id}> ha escrito aquí y ha recibido la sanción automática: **${plain(res.text)}**.\nSu mensaje se ha borrado.` }
    : res.exempt
      ? { title: `🛡️ ${name} no recibe sanción`, description: `${plain(res.text)}.\nCualquier otra persona habría sido **baneada** al instante.` }
      : { title: `⚠️ No se ha podido sancionar a ${name}`, description: `Su mensaje se ha borrado, pero: ${plain(res.text)}.` };
  embed.color = BLACK;
  if (user) embed.thumbnail = { url: avatarUrl(user) };
  embed.footer = { text: `🛡️ ${brand.name} Security · este aviso se borra solo en unos minutos` };
  try {
    const m = await client.rest.post(Routes.channelMessages(channelId), { body: { embeds: [embed], allowed_mentions: { parse: [] } } });
    if (m?.id) {
      st.notes = [...(st.notes || []), { id: m.id, at: now }].slice(-20);
      // El cursor no salta hasta el aviso: alguien ha podido escribir justo antes
      await db.kvSet(kvKey(gid), st).catch(() => {});
    }
  } catch { /* sin permiso para escribir: queda la alerta y el registro */ }
}

/** Ataque en masa: se banea de golpe (hasta 200 por petición), sin privados y sin preguntar por cada persona. */
async function punishMany(client, gid, cfg, byUser, auth, botId) {
  const h = cfg.honeypot;
  const cached = client.httpMode ? null : client.guilds.cache.get(gid)?.members.cache;
  const rolesOf = async (uid) => {
    const m = cached?.get(uid);
    if (m) return [...m.roles.cache.keys()];
    return require('./memberWatch').rolesOf(gid, uid) || (await client.rest.get(Routes.guildMember(gid, uid)).catch(() => null))?.roles || null;
  };
  const out = [];
  const guilty = [];
  await Promise.all([...byUser].map(async ([uid, { user, msgs: list }]) => {
    const roles = await rolesOf(uid);
    if (isExempt(cfg, uid, roles, { ownerId: auth.ownerId, botId, guildRoles: auth.guildRoles, guildId: gid })) {
      out.push({ uid, user, list, res: { ok: false, exempt: true, text: uid === auth.ownerId ? '👑 Es el dueño: mensaje borrado, sin sanción' : '🛡️ Es administrador: mensaje borrado, sin sanción' } });
    } else {
      // El cerrojo solo decide quién lo cuenta después: el baneo no espera a la base de datos
      guilty.push({ uid, user, list, gone: !roles, free: within(db.lock(`hp:${gid}:${uid}`, 10 * 60_000), LOCK_WAIT_MS, true) });
    }
  }));
  const banned = new Set();
  // A quien no se sabe qué roles tiene no se le banea aquí: podría ser un administrador
  const sure = guilty.filter((x) => !x.gone).map((x) => x.uid);
  if (sure.length && (!h.action || h.action === 'ban')) {
    const secs = Math.min(604800, Math.max(0, Number(h.deleteHours) || 0) * 3600);
    // Si el bot no puede usarlo (necesita «Gestionar servidor»), se banea de uno en uno
    const r = await client.rest.post(Routes.guildBulkBan(gid), {
      body: { user_ids: sure, delete_message_seconds: secs }, reason: 'Canal trampa: ataque en masa',
    }).catch(() => null);
    for (const id of r?.banned_users || []) banned.add(String(id));
  }
  const quiet = { ...cfg, honeypot: { ...h, dmUser: false } };
  await Promise.all(guilty.map(async (x) => {
    if (!banned.has(x.uid) && !(await x.free)) return; // ya se está sancionando en otra revisión
    const res = banned.has(x.uid) ? { ok: true, text: ACTION_TEXT.ban.done }
      : x.gone ? { ok: false, text: '🚪 Ya se había ido del servidor' } : await punish(client, gid, quiet, x.uid, '');
    if (res.ok) res.secs = Math.max(0, (Date.now() - Math.min(...x.list.map((m) => sentAt(m.id)))) / 1000);
    if (await x.free) out.push({ uid: x.uid, user: x.user, list: x.list, res });
  }));
  return out;
}

/** Un solo aviso para todo el ataque (uno por persona bloquearía al bot durante minutos). */
async function announceMany(client, gid, cfg, st, all, { getGuild, now }) {
  const h = cfg.honeypot;
  const ok = all.filter((x) => x.res.ok);
  const exempt = all.filter((x) => x.res.exempt).length;
  const failed = all.length - ok.length - exempt;
  if (!ok.length && !failed) return { punished: 0, results: all.map(({ uid, res }) => ({ uid, ...res })), mass: true };
  const why = all.find((x) => !x.res.ok && !x.res.exempt)?.res.text;
  const results = all.map(({ uid, res }) => ({ uid, ...res }));
  const secs = ok.length ? Math.max(...ok.map((x) => x.res.secs || 0)) : 0;
  const act = ACTION_TEXT[h.action] || ACTION_TEXT.ban;
  const count = `${ok.length} ${ok.length === 1 ? 'persona' : 'personas'}`;
  for (const x of ok.slice(0, 10)) {
    await require('./brain').signal(client, gid, cfg, { kind: 'trap', actor: x.uid, banned: !h.action || h.action === 'ban', detail: 'ataque en masa en el canal trampa' }, { now }).catch(() => null);
  }
  const guild = getGuild ? await getGuild(gid).catch(() => null) : null;
  await require('./moderation').recordMany(client, gid, cfg, {
    users: ok.map((x) => x.uid), guild, kind: h.action || 'ban', durationMs: h.action === 'timeout' ? TIMEOUT_MS : 0,
    reason: 'Escribir en el canal trampa durante un ataque en masa',
  });
  const extra = [exempt ? `🛡️ Sin sanción por ser administradores: **${exempt}**` : null, failed ? `⚠️ Sin poder sancionar: **${failed}** (${plain(why)})` : null].filter(Boolean);
  const names = ok.slice(0, 15).map((x) => `<@${x.uid}>`).join(' ') + (ok.length > 15 ? ` y ${ok.length - 15} más` : '');
  await notice(client, gid, h.channel, st, null, null, now, {
    title: `⛔ Ataque en masa frenado: ${count}`, description: [`${plain(act.done)}. Sus mensajes se han borrado.`, ...extra].join('\n'),
  });
  await alert(client, cfg, {
    title: '🍯 CANAL TRAMPA ACTIVADO ・ ataque en masa',
    description: [terminal([
      ['rojo', '█▓▒░ ATAQUE EN MASA · CANAL TRAMPA ░▒▓█'],
      ['amarillo', `▶ INTRUSOS: ${all.length - exempt}`],
      ['verde', `▶ ESTADO: ${ok.length} NEUTRALIZADOS EN ${Math.max(1, Math.round(secs))} S`],
    ]), names || null, ...extra].filter(Boolean).join('\n').slice(0, 4000),
    fields: [
      { name: '📍 Canal', value: `<#${h.channel}>`, inline: true },
      { name: '⚖️ Medida', value: act.done, inline: true },
    ],
    color: BLACK,
    timestamp: new Date(now).toISOString(),
    footer: { text: `🛡️ ${brand.name} Security · Canal trampa` },
  }, await securityAttachment('trapHit'), gid);
  const logs = require('./logs');
  await logs.send(client, gid, [{ cat: 'moderation', embed: logs.card({
    color: 0xED4245, title: `🍯 Canal trampa · ataque en masa: ${count}`, lines: [`⚖️ ${act.done} · 📍 <#${h.channel}>`, names || null, ...extra], who: brand.name, at: now,
  }) }], cfg).catch(() => {});
  if (ok.length) await require('./liveStats').stopped(gid);
  return { punished: ok.length, results, mass: true };
}

/**
 * Una página de mensajes nuevos (hasta 100): los borra y sanciona a quien los ha escrito.
 * Devuelve { news, wiped, judged, mass } o { error }.
 */
async function sweepPage(client, gid, cfg, st, { getGuild, now, knownBot }) {
  const h = cfg.honeypot;
  let msgs = [];
  try {
    msgs = await client.rest.get(Routes.channelMessages(h.channel), { query: new URLSearchParams({ limit: '100', after: st.last }) });
  } catch (err) {
    return { error: 'no puedo leer el canal' };
  }
  // Si otra revisión ha leído lo mismo mientras tanto, ya se encarga ella
  msgs = msgs.filter((x) => big(x.id) > big(st.last));
  if (!msgs.length) return { news: 0, wiped: 0, judged: [] };
  const last = msgs.reduce((m, x) => (big(x.id) > big(m) ? x.id : m), st.last);
  st.last = last;
  // Se guarda a la vez que se actúa: la base de datos (que puede estar dormida) no retrasa el baneo
  const saving = saveCursor(gid, st, now);

  // Todo lo que se escriba en el canal trampa se borra (persona, bot o webhook), menos lo del propio ASTRIX
  const botId = client.user?.id || knownBot || (await client.rest.get(Routes.user('@me')).catch(() => null))?.id || null;
  const look = require('./channelLook');
  const toWipe = [];
  const hooks = [];
  const byUser = new Map();
  for (const m of msgs) {
    if (!m.author || m.pinned || m.author.id === botId) continue;
    if (m.webhook_id) { hooks.push(m); continue; } // un webhook no se puede banear: se borra su mensaje y ya
    toWipe.push(m.id);
    // Quién lo ha escrito: en un comando (/…) de otro bot, quien lo usó; los avisos del sistema
    // (por ejemplo «X se ha unido») se borran pero no cuentan como escribir
    const type = m.type ?? 0;
    const who = [20, 23].includes(type) ? (m.interaction_metadata?.user || m.interaction?.user) : ([0, 19].includes(type) ? m.author : null);
    if (!who?.id || who.id === botId) continue;
    if (!byUser.has(who.id)) byUser.set(who.id, { user: who, msgs: [] });
    byUser.get(who.id).msgs.push(m);
  }
  const wiping = Promise.all([
    toWipe.length ? wipe(client, h.channel, toWipe) : 0,
    (async () => {
      const ids = [];
      for (const m of hooks) if (!(await look.isOwnWebhook(h.channel, m.webhook_id).catch(() => false))) ids.push(m.id);
      return ids.length ? wipe(client, h.channel, ids) : 0;
    })(),
  ]).then(([a, b]) => a + b);
  if (!byUser.size) {
    const wiped = await wiping;
    await saving;
    return { news: msgs.length, wiped, judged: [] };
  }

  // Lo primero: sancionar a todos a la vez, mientras se borran los mensajes
  const authP = authority(client, gid, getGuild);
  if (byUser.size >= MASS_FROM) {
    const judged = await punishMany(client, gid, cfg, byUser, await authP, botId);
    const wiped = await wiping;
    await saving;
    return { news: msgs.length, wiped, judged, mass: true };
  }
  const judged = await Promise.all([...byUser].map(async ([uid, { user, msgs: list }]) => {
    // El cerrojo evita avisos repetidos si dos revisiones coinciden
    const free = (key, ms) => within(db.lock(key, ms), LOCK_WAIT_MS, true);
    const freeP = free(`hp:${gid}:${uid}`, 10 * 60_000);
    const [auth, member] = await Promise.all([authP, client.rest.get(Routes.guildMember(gid, uid)).catch(() => null)]);
    let res;
    if (isExempt(cfg, uid, member?.roles || null, { ownerId: auth.ownerId, botId, guildRoles: auth.guildRoles, guildId: gid })) {
      if (!(await free(`hp:x:${gid}:${uid}`, 60_000))) return null; // ya avisado hace nada
      res = { ok: false, exempt: true, text: uid === auth.ownerId ? '👑 Es el dueño: mensaje borrado, sin sanción' : '🛡️ Es administrador: mensaje borrado, sin sanción' };
    } else {
      if (!(await freeP)) return null; // ya se está sancionando
      // El baneo (y el softban) borra también lo que haya escrito en el resto del servidor
      res = member ? await punish(client, gid, cfg, uid, cfg.general.serverName || auth.name || 'el servidor') : { ok: false, text: '🚪 Ya se había ido del servidor' };
      if (res.ok) res.secs = Math.max(0, (Date.now() - Math.min(...list.map((m) => sentAt(m.id)))) / 1000);
    }
    return { uid, user, list, res };
  }));
  const wiped = await wiping;
  await saving;
  return { news: msgs.length, wiped, judged: judged.filter(Boolean) };
}

/**
 * Una revisión. Devuelve un resumen (para el panel y las pruebas).
 * `getGuild` carga el servidor solo si hay alguien que sancionar. `ch` es el canal, si ya se ha pedido.
 */
async function poll(client, gid, cfg, { getGuild, now = Date.now(), ch = null, botId: knownBot = null, onActed = null } = {}) {
  const h = cfg.honeypot;
  if (!h?.enabled || !h.channel) return { skipped: 'desactivado' };
  try {
    if (ch?.id !== h.channel) ch = await client.rest.get(Routes.channel(h.channel));
  } catch (err) {
    return { skipped: 'sin acceso al canal' };
  }
  let st = cursors.get(gid);
  if (!st || st.channel !== h.channel) {
    // Tras un reinicio se recupera el último cursor guardado (así no se escapa nadie que escribiera mientras tanto)
    const saved = await db.kvGet(kvKey(gid)).catch(() => null);
    st = saved?.channel === h.channel ? saved : { channel: h.channel, last: ch.last_message_id || '0' };
    cursors.set(gid, st);
    if (!saved || saved.channel !== h.channel) {
      await db.kvSet(kvKey(gid), st).catch(() => {});
      return { baseline: true };
    }
  }
  // Los avisos que el bot deja en el canal trampa se borran solos a los pocos minutos
  if (st.notes?.length && st.notes.some((x) => now - x.at > NOTE_MS)) {
    const old = st.notes.filter((x) => now - x.at > NOTE_MS);
    st.notes = st.notes.filter((x) => now - x.at <= NOTE_MS);
    await wipe(client, h.channel, old.map((x) => x.id));
    await db.kvSet(kvKey(gid), st).catch(() => {});
  }
  if (!ch.last_message_id || big(ch.last_message_id) <= big(st.last)) return { news: 0 };

  // De 100 en 100 hasta ponerse al día (en Vercel, lo que no dé tiempo sigue en la próxima mirada)
  const all = [];
  let news = 0;
  let wiped = 0;
  let mass = false;
  const started = Date.now();
  try {
    for (;;) {
      const r = await sweepPage(client, gid, cfg, st, { getGuild, now, knownBot });
      if (r.error) { if (!news) return { skipped: r.error }; break; }
      news += r.news;
      wiped += r.wiped;
      all.push(...r.judged);
      mass ||= !!r.mass;
      if (r.news < 100 || Date.now() - started > (client.httpMode ? 25_000 : 10 * 60_000)) break;
    }
  } finally { onActed?.(); }
  if (!all.length) return { news, punished: 0, wiped };
  if (mass) return { news, wiped, ...(await announceMany(client, gid, cfg, st, all, { getGuild, now })) };

  // Después: avisos, registros e historial
  const guild = getGuild ? await getGuild(gid).catch(() => null) : null;
  const results = [];
  for (const { uid, user, list, res } of all) {
    results.push({ uid, ...res });
    await notice(client, gid, h.channel, st, user, res, now);
    if (res.ok) {
      await require('./brain').signal(client, gid, cfg, { kind: 'trap', actor: uid, banned: !h.action || h.action === 'ban', detail: 'escribió en el canal trampa' }, { now }).catch(() => null);
      await require('./moderation').recordAuto(client, gid, cfg, {
        userId: uid, userName: user.global_name || user.username, avatar: avatarUrl(user), guild,
        kind: h.action === 'timeout' ? 'timeout' : h.action, durationMs: h.action === 'timeout' ? TIMEOUT_MS : 0,
        reason: 'Escribir en el canal trampa (protección contra bots de raid y cuentas robadas)',
      });
    }
    const preview = String(list[0]?.content || '').replace(/`/g, "'").slice(0, 300);
    const created = Math.floor(Number((big(uid) >> 22n) + 1420070400000n) / 1000);
    const young = Date.now() / 1000 - created < 30 * 86400;
    await alert(client, cfg, {
      author: { name: `${user.global_name || user.username} · ${res.exempt ? 'ha escrito en el canal trampa' : 'ha caído en la trampa'}`, icon_url: avatarUrl(user) },
      title: res.exempt ? '🍯 CANAL TRAMPA ・ ha escrito un administrador' : '🍯 CANAL TRAMPA ACTIVADO ・ intruso cazado',
      description: [
        terminal([
          ['rojo', '█▓▒░ INTRUSIÓN DETECTADA · CANAL TRAMPA ░▒▓█'],
          ['amarillo', `▶ INTRUSO: ${user.username}`],
          res.ok ? ['verde', `▶ ESTADO: NEUTRALIZADO · ${plain(res.text).toUpperCase()}`]
            : res.exempt ? ['amarillo', `▶ ESTADO: SIN SANCIÓN · ${plain(res.text).toUpperCase()}`] : ['rojo', `▶ ESTADO: ${plain(res.text).toUpperCase()}`],
        ]),
        preview ? `💬 **Lo que escribió:**\n> ${preview.replace(/\n/g, '\n> ')}` : (list[0]?.attachments?.length ? '💬 **Lo que mandó:** 📎 un archivo adjunto' : null),
      ].filter((x) => x !== null).join('\n').slice(0, 4000),
      thumbnail: { url: avatarUrl(user) },
      fields: [
        { name: '👤 Usuario', value: `<@${uid}>\n\`${user.username}\``, inline: true },
        { name: '🆔 ID', value: `\`${uid}\``, inline: true },
        { name: '📍 Canal', value: `<#${h.channel}>`, inline: true },
        { name: '📅 Cuenta creada', value: `<t:${created}:R>${young ? '\n⚠️ **Cuenta nueva**' : ''}`, inline: true },
        { name: '💥 Mensajes', value: `\`${list.length}\` borrado(s)`, inline: true },
        { name: '⚖️ Medida', value: `${res.text}${res.secs !== undefined && res.secs < 3600 ? `\n⏱️ en ${res.secs < 10 ? res.secs.toFixed(1).replace('.', ',') : Math.round(res.secs)} s` : ''}`, inline: true },
      ],
      color: BLACK,
      timestamp: new Date(now).toISOString(),
      footer: { text: `🛡️ ${brand.name} Security · Canal trampa` },
    }, await securityAttachment('trapHit'), gid, res.exempt ? {} : { uid, acts: !res.ok ? ['ban', 'kick', 'mute'] : (h.action || 'ban') === 'ban' ? ['unban'] : h.action === 'timeout' ? ['ban', 'unmute'] : ['ban'] });
    await require('./logs').send(client, gid, [{ cat: 'moderation', embed: require('./logs').card({
      color: res.ok ? 0xED4245 : 0xF5C518,
      title: `🍯 Canal trampa · ${plain(res.text)}`,
      lines: [`👤 <@${uid}> (\`${user.username}\`)`, `📍 <#${h.channel}> · 💥 ${list.length} mensaje(s) borrado(s)`, preview ? `💬 ${preview.slice(0, 200)}` : null],
      target: user.username, who: brand.name, at: now,
    }) }], cfg).catch(() => {});
  }
  return { news, punished: results.filter((r) => r.ok).length, wiped, results };
}

function forget(gid) {
  if (gid) cursors.delete(gid); else cursors.clear();
}

/** Por dónde va la revisión de un servidor (para trapWatch). */
const cursorOf = (gid) => cursors.get(gid) || null;
/** Punto de partida que manda la otra función: así no hace falta leerlo de la base de datos. */
function prime(gid, channel, last) {
  const st = cursors.get(gid);
  if (st?.channel === channel) return;
  cursors.set(gid, { channel, last: last || '0' });
}

module.exports = { openTo, poll, cursorOf, prime, warningPayload, publishWarning, createChannel, isExempt, forget, ACTION_TEXT };
