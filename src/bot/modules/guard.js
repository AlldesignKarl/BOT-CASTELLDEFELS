/**
 * Seguridad del servidor (módulo «security» del panel).
 *
 * - Antinuke: si alguien que no es de confianza borra canales o roles, banea/expulsa, crea canales o webhooks
 *   en masa, se le quitan los roles (o se le expulsa/banea), se deshacen sus baneos y se avisa.
 * - Bots: un bot añadido por alguien que no es de confianza se expulsa.
 * - Administrador: si alguien que no es de confianza da un rol con Administrador o se lo pone a un rol, se deshace.
 * - Antirraid: muchas entradas seguidas → cierre unos minutos (expulsar/aislar a quien entra) y aviso.
 *   También edad mínima de la cuenta.
 * - Permisos peligrosos: si alguien que no es de confianza da roles con permisos para destrozar el servidor
 *   (Gestionar servidor, roles o webhooks) o se los pone a un rol (o a @everyone, más los de banear,
 *   expulsar, mencionar a todos y gestionar canales), se deshace.
 * - Ajustes del servidor: si alguien que no es de confianza cambia el nombre, el icono, el nivel de
 *   verificación, el filtro de contenido o las notificaciones, se deja como estaba.
 * - Suplantación: quien entra (o se cambia el apodo) con el nombre del dueño, del staff, del bot o con
 *   palabras como «admin» o «moderador» se renombra (o se aísla/expulsa) y se avisa.
 * - Comandos: límite de comandos por persona.
 *
 * Todo sale del registro de auditoría (que ya lee modWatch cada minuto) y de las entradas (memberWatch o la
 * pieza 24/7). La base de datos solo se toca cuando pasa algo.
 */
const { Routes, PermissionFlagsBits } = require('discord.js');
const db = require('../../database');
const { isStaff } = require('../utils/permissions');
const { BLACK, terminal, dress } = require('../utils/secStyle');
const secActions = require('./secActions');
const emojis = require('../utils/emojis');
const { securityAttachment } = require('../utils/securityCard');

const FRESH_MS = 15 * 60_000; // solo se reacciona a lo que ha pasado hace menos de 15 min
const ADMIN = 0x8n;
const KINDS = {
  12: 'channelDelete',
  32: 'roleDelete',
  20: 'bans', // expulsión
  21: 'bans', // purga de miembros
  22: 'bans', // baneo
  10: 'channelCreate',
  50: 'webhooks',
  30: 'roleCreate',
  13: 'perms', // permisos de un canal
  14: 'perms',
  15: 'perms',
  25: 'strip', // quitarle a alguien un rol del staff
  24: 'timeouts', // aislar a alguien
  11: 'renames', // cambiar el nombre a un canal…
  31: 'renames', // …o a un rol
  62: 'emojis',
  92: 'emojis', // stickers
  141: 'automod',
  142: 'automod',
};
/** Estas acciones son de todos los días: solo cuentan cuando hacen daño. */
const HARMFUL = {
  24: (e) => (e.changes || []).some((c) => c.key === 'communication_disabled_until' && c.new_value),
  11: (e) => renamed(e),
  31: (e) => renamed(e),
  141: (e) => (e.changes || []).some((c) => c.key === 'enabled' && c.new_value === false),
  13: (e) => permsHarm(e),
  14: (e) => permsHarm(e),
  15: (e) => permsHarm(e),
  25: (e) => (e.changes || []).some((c) => c.key === '$remove' && c.new_value?.length), // y además, que sea un rol con poder (`strips`)
};
const renamed = (e) => (e.changes || []).find((c) => c.key === 'name' && c.old_value && c.new_value) || null;
const kindOf = (e) => (HARMFUL[e.action_type] && !HARMFUL[e.action_type](e) ? null : KINDS[e.action_type] || null);
const KIND_LABEL = {
  channelDelete: 'canales borrados',
  roleDelete: 'roles borrados',
  bans: 'baneos/expulsiones',
  channelCreate: 'canales creados',
  webhooks: 'webhooks creados',
  timeouts: 'personas aisladas',
  renames: 'canales o roles renombrados',
  emojis: 'emojis o stickers borrados',
  automod: 'reglas de AutoMod quitadas',
  roleCreate: 'roles creados',
  perms: 'canales abiertos o escondidos',
  strip: 'roles del staff quitados',
};
const THRESHOLD_KEY = {
  channelDelete: 'nukeChannelDelete',
  roleDelete: 'nukeRoleDelete',
  bans: 'nukeBans',
  channelCreate: 'nukeChannelCreate',
  webhooks: 'nukeWebhooks',
  timeouts: 'nukeTimeouts',
  renames: 'nukeRenames',
  emojis: 'nukeEmojis',
  automod: 'nukeAutomod',
  roleCreate: 'nukeRoleCreate',
  perms: 'nukePerms',
  strip: 'nukeStrip',
};
/**
 * Daños que se suman entre sí aunque ninguno llegue a su límite: 3 canales y 3 roles borrados cuentan como un ataque.
 * Crear canales o roles, renombrar y tocar permisos no entran: es lo que hace quien está montando su servidor.
 */
const COMBO = ['channelDelete', 'roleDelete', 'bans', 'webhooks', 'emojis', 'automod', 'strip'];
const COMBO_NEED = { normal: 1.5, strict: 1 };
/** Lo que se le vigila a una persona de confianza: no se le hace nada, solo se avisa. */
const TRUST_ACTIONS = new Set([12, 32, 20, 21, 22]);

// Permisos peligrosos: con ellos se puede destrozar el servidor
const P = PermissionFlagsBits;
const PERM_NAMES = [
  [P.Administrator, 'Administrador'], [P.ManageGuild, 'Gestionar servidor'], [P.ManageRoles, 'Gestionar roles'],
  [P.ManageWebhooks, 'Gestionar webhooks'], [P.ManageChannels, 'Gestionar canales'], [P.BanMembers, 'Banear'],
  [P.KickMembers, 'Expulsar'], [P.MentionEveryone, 'Mencionar @everyone'],
];
/** Los que no se pueden dar ni poner a un rol sin ser de confianza. */
const DANGER_ROLE = P.ManageGuild | P.ManageRoles | P.ManageWebhooks;
/** Los que nunca debería tener @everyone. */
const DANGER_EVERYONE = P.Administrator | DANGER_ROLE | P.ManageChannels | P.BanMembers | P.KickMembers | P.MentionEveryone;
/** Los que hacen que un rol sea del staff. */
const POWER = DANGER_ROLE | P.Administrator | P.ManageChannels | P.BanMembers | P.KickMembers | P.ModerateMembers | P.ManageMessages;
const permList = (bits) => PERM_NAMES.filter(([b]) => (bits & b) === b).map(([, n]) => n);

/**
 * Lo que lleva hecho una persona (`counts`), ¿pasa algún límite? Devuelve los tipos de daño que lo pasan (vacío = no).
 * No toca nada: lo usan el antinuke y el simulacro de ataque (drill.js), para que los dos decidan igual.
 */
function judge(s, counts, { canDelete = false } = {}) {
  const limit = (k) => s[THRESHOLD_KEY[k]] || Infinity;
  const over = Object.keys(counts).filter((k) => counts[k] >= limit(k) && !(canDelete && k === 'channelDelete' && counts[k] < (s.channelRolesMax || 30)));
  const need = COMBO_NEED[s.nukeCombo];
  if (over.length || !need) return over;
  // Varios daños a la vez, cada uno por debajo de su límite: se suman
  const parts = COMBO.filter((k) => counts[k] && !(canDelete && k === 'channelDelete'));
  return parts.length > 1 && parts.reduce((n, k) => n + counts[k] / limit(k), 0) >= need ? parts : [];
}

/** Entradas ({ id, t }, por orden) que caen en algún tramo de `raidSeconds` con `raidJoins` o más. También lo usa el simulacro. */
function raidWindow(kept, s) {
  const inRaid = new Set();
  let peak = 0;
  for (let i = 0, j = 0; j < kept.length; j++) {
    while (kept[j].t - kept[i].t > s.raidSeconds * 1000) i++;
    if (j - i + 1 >= s.raidJoins) {
      peak = Math.max(peak, j - i + 1);
      for (let k = j; k >= i && !inRaid.has(kept[k].id); k--) inRaid.add(kept[k].id);
    }
  }
  return { inRaid, peak };
}

const big = (v) => { try { return BigInt(v); } catch { return 0n; } };
/**
 * ¿Este cambio de permisos de un canal hace daño? Solo si se lo enseña a todos, le da poder a @everyone o se lo esconde a un rol.
 * Meter a una persona en su ticket o cerrar un canal para que nadie escriba es lo normal.
 */
function permsHarm(e) {
  if (String(e.options?.type) !== '0') return false;
  const c = (k) => { const x = (e.changes || []).find((y) => y.key === k); return x ? { was: big(x.old_value ?? 0), now: big(x.new_value ?? 0) } : { was: 0n, now: 0n }; };
  const allow = c('allow'); const deny = c('deny');
  if (e.options.id === e.guild_id && ((allow.now & ~allow.was) & (P.ViewChannel | DANGER_EVERYONE) || (deny.was & ~deny.now) & P.ViewChannel)) return true;
  return !!((deny.now & ~deny.was) & P.ViewChannel);
}
const snowflakeTime = (id) => { try { return Number((BigInt(id) >> 22n) + 1420070400000n); } catch { return Date.now(); } };
const reasonText = (t) => `ASTRIX · Seguridad: ${t}`.slice(0, 500);

function on(cfg) {
  return !!cfg?.security?.enabled;
}

/** ⭐ ASTRIX Premium (lo usan el escudo y la IA). La seguridad en sí es gratis para todos. */
async function premiumOk(gid) {
  return require('./premium').isPremium(gid).catch(() => false);
}

/** ¿Es de confianza? El dueño, el propio bot y la lista de confianza. */
function trusted(cfg, uid, { ownerId, botId }) {
  if (!uid) return true;
  if (uid === ownerId || uid === botId) return true;
  return (cfg.security?.trustedUsers || []).includes(uid);
}

/**
 * ¿Tiene un rol que puede borrar canales? Solo cambia el límite de canales borrados: el resto del antinuke le vigila igual.
 * Si Discord no contesta, o es un bot, vale el límite normal.
 */
async function canDeleteChannels(client, gid, cfg, uid) {
  const roles = cfg.security?.channelRoles || [];
  if (!roles.length) return false;
  const m = await client.rest.get(Routes.guildMember(gid, uid)).catch(() => null);
  return !!m && !m.user?.bot && (m.roles || []).some((r) => r !== gid && roles.includes(r));
}

/** Botón del panel: pone «Gestionar canales» a los roles elegidos que no lo tengan. */
async function grantChannelRoles(guild) {
  const cfg = require('../../config').getConfig(guild.id);
  const ids = (cfg.security?.channelRoles || []).filter((id) => id !== guild.id && guild.roles.cache.has(id));
  if (!ids.length) throw new Error('Elige antes los roles en «Roles que pueden borrar canales» y guarda.');
  if (await require('./freeze').lockedAt(guild.id)) throw new Error('El servidor está cerrado por seguridad. Ábrelo antes de cambiar permisos.');
  const { botCanManageRole } = require('../utils/permissions');
  const given = [];
  const had = [];
  const failed = [];
  for (const id of ids) {
    const role = guild.roles.cache.get(id);
    if (role.permissions.has(PermissionFlagsBits.ManageChannels)) { had.push(role.name); continue; }
    if (!botCanManageRole(guild, id)) { failed.push(role.name); continue; }
    try {
      await role.setPermissions(role.permissions.add(PermissionFlagsBits.ManageChannels), 'ASTRIX · Roles que pueden borrar canales');
      given.push(role.name);
    } catch { failed.push(role.name); }
  }
  if (failed.length && !given.length && !had.length) throw new Error(`No puedo cambiar ${failed.map((n) => `@${n}`).join(', ')}: en Discord, sube el rol de ASTRIX por encima.`);
  const list = (a) => a.map((n) => `@${n}`).join(', ');
  return [given.length ? `Ya pueden borrar canales: ${list(given)}.` : null, had.length ? `Ya tenían el permiso: ${list(had)}.` : null, failed.length ? `No he podido con ${list(failed)}: sube el rol de ASTRIX por encima.` : null].filter(Boolean).join(' ');
}

/** ¿Hace falta leer el registro de auditoría por la seguridad? */
function wantsAudit(cfg) {
  const s = cfg?.security;
  return !!(s?.enabled && (s.antinuke || s.blockBots || s.adminGuard || s.dangerPerms || s.serverGuard || s.impersonation || s.lockdownFreeze !== false));
}

/** ¿Hace falta vigilar las entradas? */
function wantsJoins(cfg) {
  const s = cfg?.security;
  return !!(s?.enabled && (s.antiraid || s.minAccountAge > 0 || s.impersonation || (s.blacklist && s.blacklist !== 'off')));
}

/** Canal de alertas: el suyo o, si no hay, el de moderación de los registros, el de automoderación… */
function alertChannel(cfg) {
  return cfg.security?.alertChannel || cfg.logs?.modChannel || cfg.automod?.alertChannel || cfg.logs?.channel || cfg.general?.logChannel || null;
}

/**
 * Aviso en el canal de alertas, con el estilo de ASTRIX Security: barra negra, cabecera de terminal,
 * emojis 3D y un banner (`kind`, de securityCard) abajo.
 */
async function alert(client, cfg, { gid = null, title, lines, fields, kind = null, head = null, thumb = null, uid = null, acts = null, rows = null }) {
  if (gid) await require('./secEvents').push(gid, { title, kind });
  const ch = alertChannel(cfg);
  if (!ch) return false;
  const roles = (cfg.security?.alertRoles || []).slice(0, 5);
  const banner = kind ? await securityAttachment(kind).catch(() => null) : null;
  const description = [head ? terminal(head) : null, ...(lines || []).filter(Boolean)].filter(Boolean).join('\n').slice(0, 4000);
  const embed = {
    title, description, color: BLACK, fields,
    thumbnail: thumb ? { url: thumb } : undefined,
    timestamp: new Date().toISOString(), footer: { text: 'ASTRIX Security · Protección del servidor' },
  };
  const files = dress(cfg, embed, banner);
  try {
    await emojis.ensure(client);
    emojis.swap(embed);
    await client.rest.post(Routes.channelMessages(ch), {
      body: {
        content: roles.length ? roles.map((r) => `<@&${r}>`).join(' ') : undefined,
        embeds: [embed],
        components: rows || secActions.buttons(cfg, uid, acts),
        allowed_mentions: { parse: [], roles },
      },
      files,
    });
    return true;
  } catch (err) {
    console.error('[seguridad] aviso', err?.message || err);
    return false;
  }
}

/** Cabecera de terminal típica: [amenaza, quién, resultado]. */
const head = (threat, who, result, ok = true) => [
  ['rojo', `▌ ASTRIX SECURITY ▸ ${threat}`],
  who ? ['amarillo', `▌ ORIGEN ▸ ${who}`] : null,
  ['gris', `▌ ${new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}`],
  result ? [ok ? 'verde' : 'rojo', `▌ RESPUESTA ▸ ${result}`] : null,
];

const errText = (err) => (err?.code === 50013 || err?.status === 403 ? 'sin permiso (sube el rol del bot por encima)' : String(err?.message || err).slice(0, 80));

// ───────────────────────── Antinuke, bots y administrador (registro de auditoría) ─────────────────────────

/** Le aplica a alguien el castigo del antinuke. */
async function neutralize(client, guild, cfg, uid, why) {
  const action = cfg.security.nukeAction;
  const reason = { reason: reasonText(why) };
  try {
    if (action === 'ban') {
      await client.rest.put(Routes.guildBan(guild.id, uid), { body: { delete_message_seconds: 0 }, ...reason });
      return { ok: true, text: '⛔ Baneado' };
    }
    if (action === 'kick') {
      await client.rest.delete(Routes.guildMember(guild.id, uid), reason);
      return { ok: true, text: '👢 Expulsado' };
    }
    // Quitar todos los roles (los de bots/integraciones no se pueden quitar: se dejan)
    const raw = await client.rest.get(Routes.guildMember(guild.id, uid));
    // El rol propio de un bot (el que suele llevar «Administrador») no se puede quitar: a un bot se le expulsa
    if (raw.user?.bot) {
      await client.rest.delete(Routes.guildMember(guild.id, uid), reason);
      return { ok: true, kicked: true, text: '👢 Bot expulsado (a los bots no se les puede quitar su rol)' };
    }
    const keep = (raw.roles || []).filter((r) => guild.roles.cache.get(r)?.managed);
    const removed = (raw.roles || []).length - keep.length;
    await client.rest.patch(Routes.guildMember(guild.id, uid), { body: { roles: keep }, ...reason });
    await Promise.resolve(secActions.saveRoles(guild.id, uid, (raw.roles || []).filter((r) => !keep.includes(r)))).catch(() => {});
    return { ok: true, text: `🧹 Le he quitado ${removed} rol(es)` };
  } catch (err) {
    if (err?.status === 404 && action !== 'ban') return { ok: true, kicked: true, text: '👢 Ya no está en el servidor' };
    return { ok: false, text: `❌ No he podido castigarle: ${errText(err)}` };
  }
}

/** Privado para quien entra con una cuenta demasiado nueva (texto editable en el panel). */
const AGE_DM = '🔐 Tu cuenta de Discord es demasiado nueva para entrar en **{servidor}** (mínimo {dias} día(s)). Vuelve a intentarlo más adelante.';
function ageDm(cfg, name) {
  const vars = { servidor: cfg.general?.serverName || name || 'este servidor', dias: cfg.security.minAccountAge };
  return (String(cfg.security.ageDmText || '').trim() || AGE_DM).replace(/\{(servidor|dias)\}/gi, (_m, k) => vars[k.toLowerCase()]).slice(0, 1900);
}

/** Lo que ha hecho alguien hace poco, según el registro de auditoría (del primer cambio al último). */
async function doneBy(client, gid, uid, types, since) {
  const out = [];
  for (const type of types) {
    const r = await client.rest.get(Routes.guildAuditLog(gid), { query: new URLSearchParams({ limit: '100', user_id: uid, action_type: String(type) }) });
    out.push(...(r.audit_log_entries || []).filter((e) => e.user_id === uid && e.action_type === type && snowflakeTime(e.id) > since));
  }
  return out.sort((a, b) => (big(a.id) < big(b.id) ? -1 : 1));
}

/** Deja los permisos de los canales como estaban y le devuelve al staff los roles que le ha quitado el atacante. */
async function undoAccess(client, guild, uid, windowMs, powerful) {
  const freeze = require('./freeze');
  await new Promise((r) => setTimeout(r, Number(process.env.NUKE_SETTLE_MS || 4000)));
  const since = Date.now() - windowMs - 60_000;
  const perms = (await doneBy(client, guild.id, uid, [13, 14, 15], since)).filter((e) => String(e.options?.type) === '0');
  for (const x of freeze.edits(perms)) await freeze.undo(client, x).catch(() => {}); // el canal ya no está
  const back = new Map();
  const gave = new Set(); // roles que dio él mismo durante el ataque: esos no se devuelven
  for (const e of await doneBy(client, guild.id, uid, [25], since)) {
    if (e.target_id === uid) continue;
    for (const c of e.changes || []) {
      for (const r of c.new_value || []) {
        const k = `${e.target_id}:${r.id}`;
        if (c.key === '$add' && !back.has(k)) gave.add(k);
        if (c.key === '$remove' && !gave.has(k) && powerful(r)) back.set(k, [e.target_id, r.id]);
      }
    }
  }
  for (const [who, role] of back.values()) await client.rest.put(Routes.guildMemberRole(guild.id, who, role), { reason: reasonText(`se devuelve el rol que le ha quitado el atacante (${uid})`) }).catch(() => {});
}

/** Una persona de confianza destrozando el servidor: no se le toca (manda el dueño), pero el dueño se entera al momento. */
async function watchTrusted(client, guild, cfg, uid, evs, now) {
  const s = cfg.security;
  const windowMs = s.nukeMinutes * 60_000;
  const key = `guard:trust:${guild.id}:${uid}`;
  const all = [...((await db.kvGet(key).catch(() => null))?.events || []), ...evs].filter((x) => now - x.t < windowMs).slice(-300);
  await db.kvSet(key, { events: all }, windowMs + 60_000).catch(() => {});
  const counts = {};
  for (const x of all) counts[x.kind] = (counts[x.kind] || 0) + x.n;
  if (!Object.keys(counts).some((k) => counts[k] >= Math.max(10, 3 * s[THRESHOLD_KEY[k]]))) return null;
  if (!(await db.lock(`guard:trustalert:${guild.id}:${uid}`, 60 * 60_000))) return null;
  const summary = Object.entries(counts).map(([k, v]) => `${v} ${KIND_LABEL[k]}`).join(', ');
  const lines = [
    `<@${uid}> ha hecho **${summary}** en menos de ${s.nukeMinutes} min.`, '',
    '➜ 🤝 Es de confianza, así que **no le he hecho nada**.',
    '💡 Si no es normal, puede que le hayan robado la cuenta: quítale sus roles y sácale de «Personas de confianza».',
  ];
  await alert(client, cfg, { gid: guild.id, title: '⚠️ Muchos cambios de una persona de confianza', kind: 'perm', head: head('ACTIVIDAD FUERA DE LO NORMAL', `ID ${uid}`, 'SOLO AVISO'), lines });
  if (guild.ownerId) {
    await client.rest.post(Routes.userChannels(), { body: { recipient_id: guild.ownerId } })
      .then((ch) => client.rest.post(Routes.channelMessages(ch.id), { body: { allowed_mentions: { parse: [] }, embeds: [{ color: 0xF43F5E, title: `⚠️ Mira lo que pasa en ${guild.name}`.slice(0, 250), description: lines.join('\n') }] } }))
      .catch(() => {}); // con los privados cerrados no llega
  }
  return counts;
}

/** Si el atacante es un bot: borra los canales y webhooks que acaba de crear (los típicos «raided-by…»). */
async function cleanBotMess(client, gid, cfg, uid, windowMs) {
  const user = client.users?.cache?.get(uid) || await client.rest.get(Routes.user(uid)).catch(() => null);
  if (!user?.bot) return null;
  await new Promise((r) => setTimeout(r, Number(process.env.NUKE_SETTLE_MS || 4000)));
  const since = Date.now() - windowMs - 60_000;
  const made = await doneBy(client, gid, uid, [10], since).then((l) => new Set(l.map((e) => e.target_id)));
  const madeRoles = await doneBy(client, gid, uid, [30], since).then((l) => new Set(l.map((e) => e.target_id)));
  const why = { reason: reasonText(`creado por un bot atacante (${uid})`) };
  let channels = 0;
  let roles = 0;
  let hooks = 0;
  for (const w of await client.rest.get(Routes.guildWebhooks(gid)).catch(() => [])) {
    if (w.user?.id === uid && snowflakeTime(w.id) > since) await client.rest.delete(Routes.webhook(w.id), why).then(() => { hooks++; }).catch(() => {});
  }
  // Borrar muchos canales seguidos también puede parecerle un ataque a otro bot de seguridad
  const left = made.size + madeRoles.size;
  const stop = left ? await require('./botOrder').blocked(client, gid, left) : null;
  if (!stop) for (const id of made) await client.rest.delete(Routes.channel(id), why).then(() => { channels++; }).catch(() => {});
  if (!stop) for (const id of madeRoles) await client.rest.delete(Routes.guildRole(gid, id), why).then(() => { roles++; }).catch(() => {});
  if (!channels && !roles && !hooks && !stop) return null;
  await alert(client, cfg, {
    gid,
    title: '🧹 Basura del ataque borrada',
    head: head('LIMPIEZA TRAS EL ATAQUE', null, `${channels} CANALES · ${roles} ROLES · ${hooks} WEBHOOKS`),
    lines: [`He borrado **${channels} canal(es)**, **${roles} rol(es)** y **${hooks} webhook(s)** que había creado el bot <@${uid}>.`, stop ? `🛑 **Quedan ${left} canales o roles por borrar.** ${stop}` : null],
  });
  return { channels, roles, hooks };
}

/** Devuelve los nombres de canales y roles que ha cambiado el atacante. */
async function undoRenames(client, gid, list) {
  for (const x of list.slice(0, 100)) {
    const route = x.role ? Routes.guildRole(gid, x.id) : Routes.channel(x.id);
    await client.rest.patch(route, { body: { name: x.old }, reason: reasonText('se devuelve el nombre que tenía antes del ataque') }).catch(() => {});
  }
}

/** Recupera con la copia de seguridad los canales y roles que ha borrado el atacante, y avisa. */
async function recoverNuke(client, gid, cfg, uid, windowMs) {
  const backup = require('./backup');
  // Un momento, para que entren también los últimos borrados que ya iban en camino
  await new Promise((r) => setTimeout(r, Number(process.env.NUKE_SETTLE_MS || 4000)));
  const since = Date.now() - windowMs - 60_000;
  const gone = new Set();
  for (const type of [12, 32]) {
    const r = await client.rest.get(Routes.guildAuditLog(gid), { query: new URLSearchParams({ limit: '100', user_id: uid, action_type: String(type) }) });
    for (const e of r.audit_log_entries || []) if (e.user_id === uid && e.action_type === type && snowflakeTime(e.id) > since) gone.add(e.target_id);
  }
  if (!gone.size) return null;
  const stop = await require('./botOrder').blocked(client, gid, gone.size);
  if (stop) {
    await alert(client, cfg, {
      gid, title: '🛑 No he recuperado lo borrado', head: head('RECUPERACIÓN EN ESPERA', null, 'HAY BOTS QUE PODRÍAN BANEAR A ASTRIX', false),
      lines: [`Faltan **${gone.size}** canales o roles, pero crear tantos seguidos podría hacer que baneen a ASTRIX.`, '', stop, '', '♻️ Después, recupéralos en Panel → Seguridad → «Copia de seguridad» → «Ver y recuperar».'],
    });
    return null;
  }
  const sum = { roles: 0, channels: 0, failed: [], noPerms: [] };
  let last;
  // Discord frena la creación de muchos canales seguidos: por tandas (lo ya creado no se repite)
  for (let i = 0; i < (process.env.VERCEL ? 1 : 10); i++) {
    try {
      last = await backup.restoreDeleted(client, gid, gone, { ms: process.env.VERCEL ? 20_000 : 60_000 });
    } catch (err) {
      // Con el servidor cerrado, freeze.js puede estar recuperando a la vez: se espera el turno
      if (!/Ya se está recuperando/.test(err?.message || '')) throw err;
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    sum.roles += last.roles; sum.channels += last.channels; sum.failed = last.failed; sum.noPerms.push(...last.noPerms);
    if (!last.left) break;
  }
  if (!last) return null;
  const made = sum.roles + sum.channels;
  if (!made && !last.unknown && !last.failed.length && !last.left) return sum; // ya estaba todo de vuelta
  const list = (await backup.list(gid))[0];
  await alert(client, cfg, {
    gid,
    title: made ? '♻️ Canales y roles recuperados' : '♻️ No he podido recuperar lo borrado',
    kind: made ? 'restored' : null,
    head: head('RECUPERACIÓN TRAS EL ATAQUE', null, made ? `${sum.channels} CANALES · ${sum.roles} ROLES` : 'NADA RECUPERADO', !!made),
    lines: [
      made ? `He vuelto a crear **${sum.channels} canal(es)** y **${sum.roles} rol(es)** con sus permisos.` : null,
      last.unknown ? `⚠️ **${last.unknown}** canales o roles no estaban en ninguna copia${list ? '' : ' (todavía no hay copias de este servidor)'}.` : null,
      sum.noPerms.length ? `⚠️ Roles creados sin permisos, porque el bot no los tiene: ${sum.noPerms.slice(0, 10).join(', ')}` : null,
      sum.failed.length ? `❌ Sin poder: ${sum.failed.slice(0, 5).join(' · ')}` : null,
      last.left ? `⏳ Quedan ${last.left}: sigue en Panel → Seguridad → «Copia de seguridad».` : null,
      made ? '💬 Los mensajes de esos canales no se pueden recuperar (Discord los borra), y los roles hay que volver a darlos.' : null,
    ],
  });
  return sum;
}

/**
 * Revisa las entradas nuevas del registro de auditoría (ya reclamadas: cada una llega una sola vez).
 * `getGuild` carga el servidor (para saber el dueño y los roles) solo si hace falta.
 */
async function onAuditEntries(client, gid, cfg, entries, { getGuild, now = Date.now() } = {}) {
  if (!wantsAudit(cfg) || !entries?.length) return [];
  const s = cfg.security;
  const botId = client.user?.id;
  const fresh = entries.filter((e) => e.user_id && e.user_id !== botId && now - snowflakeTime(e.id) < FRESH_MS).map((e) => ({ ...e, guild_id: gid }));
  const relevant = fresh.filter((e) => (s.antinuke && kindOf(e))
    || (s.blockBots && e.action_type === 28)
    || ((s.adminGuard || s.dangerPerms) && [25, 30, 31].includes(e.action_type))
    || (s.serverGuard && e.action_type === 1)
    || (s.impersonation && e.action_type === 24 && (e.changes || []).some((c) => c.key === 'nick' && c.new_value)));
  if (!relevant.length) return [];
  const guild = await getGuild(gid);
  if (!guild) return [];
  const who = { ownerId: guild.ownerId, botId };
  const out = [];
  const nukeEvents = new Map(); // uid → [{ kind, t, target, n }]
  const trustEvents = new Map(); // lo mismo, de personas de confianza
  const powerful = (r) => { const x = guild.roles.cache.get(r.id); return !!x && !x.managed && !!(big(x.permissions?.bitfield ?? 0n) & POWER); };
  const strips = (e) => (e.changes || []).some((c) => c.key === '$remove' && (c.new_value || []).some(powerful));
  const tell = []; // avisos: después de frenar a todos
  // Lo que no se puede dar sin ser de confianza (a una persona o a un rol) y lo que no puede tener @everyone
  const grantMask = (s.adminGuard ? ADMIN : 0n) | (s.dangerPerms ? DANGER_ROLE : 0n);
  const everyoneMask = (s.adminGuard ? ADMIN : 0n) | (s.dangerPerms ? DANGER_EVERYONE : 0n);

  for (const e of relevant) {
    const uid = e.user_id;
    // El dueño borrando los canales de la prueba en directo: de eso se ocupa liveTest.js
    if (e.action_type === 12 && require('./liveTest').isTest(e) && trusted(cfg, uid, who)) continue;
    // 🎭 Apodo que suplanta al staff: da igual quién lo ponga (salvo alguien de confianza)
    const nickEdit = e.action_type === 24 && s.impersonation && (e.changes || []).some((c) => c.key === 'nick' && c.new_value);
    if (nickEdit) {
      if (trusted(cfg, uid, who) && uid !== e.target_id) continue;
      const nick = (e.changes || []).find((c) => c.key === 'nick')?.new_value;
      const r = await checkImpersonation(client, gid, cfg, { id: e.target_id, nick }, { guild, ownerId: guild.ownerId, source: 'apodo' }).catch((err) => { console.error('[seguridad] suplantación', err?.message || err); return null; });
      if (r) out.push({ type: 'impersonation', uid: e.target_id, res: r });
      if (!kindOf(e)) continue;
    }
    const t = snowflakeTime(e.id);
    if (trusted(cfg, uid, who)) {
      if (s.antinuke && s.trustedWatch !== false && uid !== guild.ownerId && TRUST_ACTIONS.has(e.action_type)) {
        trustEvents.set(uid, [...(trustEvents.get(uid) || []), { kind: kindOf(e), t, n: e.action_type === 21 ? Math.max(1, Number(e.options?.members_removed) || 1) : 1 }]);
      }
      continue;
    }

    // 🤖 Bot añadido por alguien que no es de confianza → fuera
    if (e.action_type === 28 && s.blockBots && e.target_id && e.target_id !== botId) {
      let res;
      let ok = true;
      try {
        await client.rest.delete(Routes.guildMember(gid, e.target_id), { reason: reasonText(`bot añadido por ${uid}, que no es de confianza`) });
        res = '👢 Bot expulsado';
      } catch (err) {
        ok = err?.status === 404;
        res = ok ? 'El bot ya no estaba' : `❌ No he podido expulsarlo: ${errText(err)}`;
      }
      // Con el blindaje, quien mete el bot también se queda sin poder hacer daño
      const adder = ['roles', 'ban'].includes(s.blockBotsAdder) && await db.lock(`guard:adder:${gid}:${uid}`, 5 * 60_000)
        ? await neutralize(client, guild, { ...cfg, security: { ...s, nukeAction: s.blockBotsAdder } }, uid, `ha metido un bot no autorizado (${e.target_id})`) : null;
      await alert(client, cfg, {
      gid,
        title: '🤖 Bot no autorizado',
        kind: 'botBlocked',
        uid,
        acts: adder?.ok ? (s.blockBotsAdder === 'ban' ? ['unban', 'trust'] : ['ban', 'roles', 'trust']) : ['ban', 'mute', 'trust'],
        head: head('BOT NO AUTORIZADO', `ID ${uid}`, ok ? 'BOT EXPULSADO' : 'NO SE HA PODIDO EXPULSAR', ok),
        lines: [
          `➜ 👤 **Quién lo ha añadido:** <@${uid}>`,
          `➜ 🤖 **Bot:** <@${e.target_id}>`,
          `➜ ⚡ **Resultado:** ${res}`,
          adder ? `➜ 👮 **A quien lo ha metido:** ${adder.text}` : null,
          '',
          '💡 Si era de fiar, añade a esa persona a «Personas de confianza» y vuelve a invitarlo.',
        ],
      });
      if (res.startsWith('👢')) await require('./history').botOut(client, gid, e.target_id, 'Bot no autorizado');
      out.push({ type: 'bot', uid, target: e.target_id, res });
      continue;
    }

    // 👑 Rol con permisos peligrosos dado por alguien que no es de confianza → se quita
    if (e.action_type === 25 && grantMask) {
      const added = (e.changes || []).find((c) => c.key === '$add')?.new_value || [];
      const bad = added.map((r) => ({ r, perms: big(guild.roles.cache.get(r.id)?.permissions?.bitfield ?? 0n) & grantMask }))
        .filter((x) => x.perms && !guild.roles.cache.get(x.r.id)?.managed);
      if (bad.length) {
        const results = [];
        let allOk = true;
        for (const { r } of bad) {
          try {
            await client.rest.delete(Routes.guildMemberRole(gid, e.target_id, r.id), { reason: reasonText(`rol con permisos peligrosos dado por ${uid}, que no es de confianza`) });
            results.push(`✅ Quitado @${r.name}`);
          } catch (err) {
            allOk = false;
            results.push(`❌ @${r.name}: ${errText(err)}`);
          }
        }
        const names = permList(bad.reduce((a, x) => a | x.perms, 0n));
        const admin = names.includes('Administrador');
        await alert(client, cfg, {
        gid,
          title: admin ? '👑 Administrador dado sin permiso' : '👑 Permisos peligrosos dados sin permiso',
          kind: 'perm',
          uid,
          acts: ['ban', 'mute', 'trust'],
          head: head(admin ? 'ADMINISTRADOR SIN AUTORIZACIÓN' : 'ESCALADA DE PERMISOS', `ID ${uid}`, allOk ? 'ROL RETIRADO' : 'NO SE HA PODIDO DESHACER', allOk),
          lines: [
            `<@${uid}> le ha dado a <@${e.target_id}> un rol con **${names.join(', ')}**.`,
            '',
            `➜ ⚡ **Resultado:** ${results.join(' · ')}`,
            '💡 Dar roles de moderación normales sí se puede. Quien tenga que repartir estos roles, ponlo en «Personas de confianza».',
          ],
        });
        out.push({ type: admin ? 'admin-grant' : 'perm-grant', uid, target: e.target_id, res: results });
        continue;
      }
    }

    // 👑 Permisos peligrosos puestos a un rol (o a @everyone) → se quitan
    const perm = (e.action_type === 30 || e.action_type === 31) && (s.adminGuard || s.dangerPerms) && (e.changes || []).find((c) => c.key === 'permissions');
    const nowP = perm ? big(perm.new_value) : 0n;
    const isEveryone = e.target_id === gid;
    const added = nowP & ~(e.action_type === 31 && perm ? big(perm.old_value) : 0n) & (isEveryone ? everyoneMask : grantMask);
    if (added) {
      const role = guild.roles.cache.get(e.target_id);
      const names = permList(added);
      let res;
      let ok = true;
      try {
        await client.rest.patch(Routes.guildRole(gid, e.target_id), { body: { permissions: String(nowP & ~added) }, reason: reasonText(`permisos peligrosos (${names.join(', ')}) puestos por ${uid}, que no es de confianza`) });
        res = `✅ Le he quitado ${names.length > 1 ? 'esos permisos' : 'ese permiso'} al rol`;
      } catch (err) {
        ok = false;
        res = `❌ No he podido quitarlo: ${errText(err)}`;
      }
      const admin = names.includes('Administrador');
      const roleTxt = isEveryone ? '@everyone' : role ? `<@&${role.id}>` : `\`${e.target_id}\``;
      await alert(client, cfg, {
      gid,
        title: admin && !isEveryone ? '👑 Administrador puesto a un rol sin permiso' : '👑 Permisos peligrosos puestos a un rol',
        kind: 'perm',
        uid,
        acts: ['ban', 'mute', 'trust'],
        head: head(isEveryone ? 'PERMISOS PELIGROSOS EN @EVERYONE' : 'PERMISOS PELIGROSOS EN UN ROL', `ID ${uid}`, ok ? 'PERMISOS RETIRADOS' : 'NO SE HA PODIDO DESHACER', ok),
        lines: [
          `<@${uid}> le ha puesto **${names.join(', ')}** al rol ${roleTxt}.`,
          '',
          `➜ ⚡ **Resultado:** ${res}`,
          isEveryone ? '⚠️ Con eso, **cualquiera** del servidor habría podido usarlos.' : null,
        ],
      });
      out.push({ type: admin ? 'admin-role' : 'perm-role', uid, target: e.target_id, res });
    }

    // ⚙️ Ajustes del servidor cambiados por alguien que no es de confianza → se dejan como estaban
    if (e.action_type === 1 && s.serverGuard) {
      const r = await restoreServer(client, gid, e).catch((err) => ({ ok: false, restored: [], failed: [errText(err)] }));
      if (!r.restored.length && !r.failed.length) continue;
      await alert(client, cfg, {
      gid,
        title: '⚙️ Ajustes del servidor cambiados sin permiso',
        kind: 'serverGuard',
        uid,
        acts: ['ban', 'mute', 'trust'],
        head: head('CAMBIO EN EL SERVIDOR SIN AUTORIZACIÓN', `ID ${uid}`, r.failed.length ? 'RESTAURADO EN PARTE' : 'TODO RESTAURADO', !r.failed.length),
        lines: [
          `<@${uid}> ha cambiado los ajustes del servidor.`,
          '',
          r.restored.length ? `➜ ✅ **Restaurado:** ${r.restored.join(', ')}` : null,
          r.failed.length ? `➜ ❌ **Sin poder:** ${r.failed.join(', ')}` : null,
          '💡 Si el cambio era bueno, que lo haga el dueño o alguien de «Personas de confianza».',
        ],
      });
      out.push({ type: 'server', uid, res: r });
      continue;
    }

    // 💣 Acciones destructivas: se cuentan
    const kind = s.antinuke && kindOf(e);
    if (!kind || (kind === 'strip' && !strips(e))) continue;
    if (kind === 'automod') out.push({ type: 'automod-off', uid });
    const n = e.action_type === 21 ? Math.max(1, Number(e.options?.members_removed) || 1) : 1;
    if (!nukeEvents.has(uid)) nukeEvents.set(uid, []);
    nukeEvents.get(uid).push({ kind, t, n, target: e.action_type === 22 ? e.target_id : null, ...(kind === 'renames' ? { id: e.target_id, role: e.action_type === 31, old: String(renamed(e).old_value).slice(0, 100) } : {}) });
  }

  // Se suma a lo que ya llevaba (puede venir de revisiones anteriores) y se mira si pasa algún límite
  const windowMs = s.nukeMinutes * 60_000;
  for (const [uid, evs] of nukeEvents) {
    const key = `guard:nuke:${gid}:${uid}`;
    const prev = (await db.kvGet(key).catch(() => null))?.events || [];
    const all = [...prev, ...evs].filter((x) => now - x.t < windowMs).slice(-300);
    await db.kvSet(key, { events: all }, windowMs + 60_000).catch(() => {});
    const counts = {};
    for (const x of all) counts[x.kind] = (counts[x.kind] || 0) + x.n;
    let over = judge(s, counts);
    // Los roles que pueden borrar canales tienen su propio límite (por si a alguien le roban la cuenta)
    if (over.includes('channelDelete') && await canDeleteChannels(client, gid, cfg, uid)) over = judge(s, counts, { canDelete: true });
    if (!over.length) continue;
    // Una sola reacción por persona aunque haya dos instancias o siga haciendo cosas
    if (!(await db.lock(`guard:act:${gid}:${uid}`, 30 * 60_000))) continue;
    const summary = Object.entries(counts).map(([k, v]) => `${v} ${KIND_LABEL[k]}`).join(', ');
    const res = await neutralize(client, guild, cfg, uid, `antinuke (${summary} en ${s.nukeMinutes} min)`);
    const acted = Date.now();
    // Si no se ha podido, se vuelve a intentar al minuto (y no a la media hora)
    if (!res.ok) await db.kvDel(`guard:act:${gid}:${uid}`).then(() => db.lock(`guard:act:${gid}:${uid}`, 60_000)).catch(() => {});
    const lines = [
      `<@${uid}> ha hecho **${summary}** en menos de ${s.nukeMinutes} min.`,
      '',
      `➜ ⚡ **Resultado:** ${res.text}`,
    ];
    if (s.nukeUndoBans) {
      const banned = [...new Set(all.filter((x) => x.target).map((x) => x.target))].slice(0, 50);
      let undone = 0;
      for (const target of banned) {
        try {
          await client.rest.delete(Routes.guildBan(gid, target), { reason: reasonText(`se deshace un baneo del antinuke (${uid})`) });
          undone++;
        } catch { /* ya no estaba baneado */ }
      }
      if (banned.length) lines.push(`➜ 🔓 **Baneos deshechos:** ${undone} de ${banned.length}`);
    }
    const wrecked = !!(counts.channelDelete || counts.roleDelete);
    if (wrecked) lines.push(s.nukeRestore !== false ? '♻️ Voy a recuperar los canales y roles borrados con la copia de seguridad.' : '♻️ Recupera lo borrado en Panel → Seguridad → «Copia de seguridad».');
    if (!res.ok) lines.push('👉 El rol del bot tiene que estar **por encima** de los roles de esa persona (Ajustes del servidor → Roles: arrastra el rol del bot arriba del todo).');
    const names = new Map(); // el primer nombre que tenía cada canal o rol antes de que lo cambiara
    for (const x of [...all].sort((a, b) => a.t - b.t)) if (x.kind === 'renames' && !names.has(x.id)) names.set(x.id, x);
    if (over.includes('renames')) lines.push('✏️ Voy a devolver los nombres que ha cambiado.');
    if (counts.perms) lines.push('🔒 Voy a dejar los permisos de los canales como estaban.');
    if (counts.strip) lines.push('🎖️ Voy a devolver al staff los roles que les ha quitado.');
    const o = { names: over.includes('renames') ? [...names.values()] : [], type: 'nuke', uid, counts, res, wrecked, messy: !!(counts.channelCreate || counts.webhooks || counts.roleCreate), undo: !!(counts.perms || counts.strip), t0: Math.min(...all.map((x) => x.t)), hits: all.map((x) => ({ t: x.t, kind: x.kind, n: x.n })), acted, said: relevant.filter((e) => e.user_id === uid && e.reason).at(-1)?.reason };
    out.push(o);
    tell.push(async () => {
      o.bot = !!(client.users?.cache?.get(uid)?.bot ?? (await require('./blacklist').whoIs(client, uid).catch(() => null))?.bot);
      if (o.bot) {
        o.origin = await require('./origin').trace(client, gid, uid, o);
        lines.splice(3, 0, ...require('./origin').lines(o.origin));
      }
      await alert(client, cfg, {
        gid,
        title: '🚨 Antinuke: alguien está destrozando el servidor',
        kind: 'nuke',
        uid,
        acts: !res.ok ? ['ban', 'kick', 'mute'] : s.nukeAction === 'ban' ? ['unban', 'trust'] : (res.kicked || s.nukeAction === 'kick') ? ['ban', 'trust'] : ['ban', 'roles', 'trust'],
        head: head('INTENTO DE NUKE', `ID ${uid}`, res.ok ? 'ATACANTE NEUTRALIZADO' : 'NO SE HA PODIDO FRENAR', res.ok),
        lines,
      });
    });
  }
  for (const f of tell) await f();
  // La caja negra: el ataque golpe a golpe, para volver a verlo en el panel
  for (const o of out.filter((x) => x.hits)) {
    const box = require('./blackbox');
    await box.push(gid, { type: 'nuke', uid: o.uid, name: await box.nameOf(client, o.uid), bot: o.bot, events: o.hits, end: o.acted, ok: o.res.ok, done: o.res.text });
    delete o.hits;
  }
  for (const [uid, evs] of trustEvents) await watchTrusted(client, guild, cfg, uid, evs, now).catch((e) => console.error('[seguridad] confianza', e?.message || e));
  // Se lo cuenta al cerebro de seguridad (decide si es un ataque grave y hay que cerrar el servidor)
  const KIND = { nuke: 'nuke', bot: 'bot', 'admin-grant': 'admin', 'perm-grant': 'admin', 'admin-role': 'admin', 'perm-role': 'admin' };
  for (const o of out) {
    if (!KIND[o.type]) continue;
    await require('./brain').signal(client, gid, cfg, { kind: KIND[o.type], actor: o.uid, banned: o.type === 'nuke' && o.res?.ok && cfg.security.nukeAction === 'ban', detail: o.type === 'nuke' ? Object.entries(o.counts || {}).map(([k, v]) => `${v} ${KIND_LABEL[k]}`).join(', ') : o.type }, { now })
      .catch((e) => console.error('[cerebro]', e?.message || e));
  }
  for (const o of out.filter((x) => x.type === 'nuke' && x.res?.ok)) {
    if (o.bot) await require('./history').botOut(client, gid, o.uid, 'Ataque al servidor');
    await require('./liveStats').stopped(gid, { botId: o.bot ? o.uid : null });
  }
  // Lo aprenden los demás servidores (aparte: no retrasa la respuesta a otro atacante)
  for (const o of out) {
    const bl = require('./blacklist');
    const weight = o.type === 'nuke' && bl.weigh(o.counts);
    if (!weight) continue;
    const what = ['channelDelete', 'roleDelete', 'bans'].filter((k) => o.counts[k]).map((k) => `${o.counts[k]} ${KIND_LABEL[k]}`).join(', ');
    const job = bl.evidence(client, { gid, gname: guild.name, ownerId: guild.ownerId, cfg, uid: o.uid, weight, origin: o.origin, what: `Ataque al servidor: ${what}` }).catch((e) => console.error('[lista negra]', e?.message || e));
    if (process.env.VERCEL) await job;
  }
  if (s.nukeClean !== false) {
    for (const o of out.filter((x) => x.messy && x.res.ok)) {
      const job = cleanBotMess(client, gid, cfg, o.uid, windowMs).catch((e) => console.error('[seguridad] limpieza', e?.message || e));
      if (process.env.VERCEL) await job;
    }
  }
  for (const o of out.filter((x) => x.undo && x.res?.ok)) {
    const job = undoAccess(client, guild, o.uid, windowMs, powerful).catch((e) => console.error('[seguridad] permisos', e?.message || e));
    if (process.env.VERCEL) await job;
  }
  for (const o of out.filter((x) => x.names?.length)) {
    const job = undoRenames(client, gid, o.names).catch((e) => console.error('[seguridad] nombres', e?.message || e));
    if (process.env.VERCEL) await job;
  }
  // Le han quitado a AutoMod las reglas de ASTRIX: se vuelven a poner
  if (cfg.automod?.enabled && out.some((o) => o.type === 'automod-off') && await db.lock(`guard:rules:${gid}`, 60_000)) {
    await require('./automod').syncRules(client, gid).catch((e) => console.error('[seguridad] reglas', e?.message || e));
  }
  // Lo último: volver a crear lo borrado. En el bot 24 h va aparte, para no retrasar la respuesta a otro atacante
  if (s.nukeRestore !== false) {
    for (const o of out.filter((x) => x.wrecked)) {
      const job = recoverNuke(client, gid, cfg, o.uid, windowMs).catch((e) => console.error('[seguridad] recuperación', e?.message || e));
      if (process.env.VERCEL) await job;
    }
  }
  return out;
}

// ───────────────────────── Ajustes del servidor ─────────────────────────

const VERIF = ['Ninguna', 'Baja', 'Media', 'Alta', 'Muy alta'];
const FILTER = ['Desactivado', 'Miembros sin roles', 'Todos'];
const SERVER_KEYS = {
  name: { label: 'Nombre', body: (v) => ({ name: v }) },
  icon_hash: { label: 'Icono', body: null }, // se descarga el anterior
  verification_level: { label: 'Nivel de verificación', body: (v) => ({ verification_level: v }) },
  explicit_content_filter: { label: 'Filtro de contenido', body: (v) => ({ explicit_content_filter: v }) },
  default_message_notifications: { label: 'Notificaciones', body: (v) => ({ default_message_notifications: v }) },
  system_channel_id: { label: 'Canal del sistema', body: (v) => ({ system_channel_id: v ?? null }) },
  rules_channel_id: { label: 'Canal de normas', body: (v) => ({ rules_channel_id: v ?? null }) },
  public_updates_channel_id: { label: 'Canal de avisos de la comunidad', body: (v) => ({ public_updates_channel_id: v ?? null }) },
};

/** Descarga el icono anterior del servidor (Discord lo sigue sirviendo por su código). */
async function oldIcon(gid, hash) {
  if (!hash) return null;
  const ext = String(hash).startsWith('a_') ? 'gif' : 'png';
  const base = process.env.DISCORD_CDN_URL || 'https://cdn.discordapp.com';
  const r = await fetch(`${base}/icons/${gid}/${hash}.${ext}?size=1024`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`icono anterior no disponible (${r.status})`);
  const buf = Buffer.from(await r.arrayBuffer());
  return `data:image/${ext};base64,${buf.toString('base64')}`;
}

/** Deja los ajustes como estaban antes de la entrada de auditoría. */
async function restoreServer(client, gid, entry) {
  const body = {};
  const restored = [];
  const failed = [];
  for (const c of entry.changes || []) {
    const def = SERVER_KEYS[c.key];
    if (!def) continue;
    if (c.key === 'icon_hash') {
      try {
        body.icon = await oldIcon(gid, c.old_value);
        restored.push(def.label);
      } catch (err) {
        failed.push(`${def.label} (${String(err?.message || err).slice(0, 60)})`);
      }
      continue;
    }
    if (c.key === 'name' && !c.old_value) continue;
    Object.assign(body, def.body(c.old_value));
    const extra = c.key === 'verification_level' ? ` (${VERIF[c.old_value] || c.old_value})` : c.key === 'explicit_content_filter' ? ` (${FILTER[c.old_value] || c.old_value})` : c.key === 'name' ? ` («${c.old_value}»)` : '';
    restored.push(def.label + extra);
  }
  if (!Object.keys(body).length) return { ok: !failed.length, restored: [], failed };
  try {
    await client.rest.patch(Routes.guild(gid), { body, reason: reasonText(`se deshace un cambio en los ajustes hecho por ${entry.user_id}, que no es de confianza`) });
  } catch (err) {
    return { ok: false, restored: [], failed: [...restored, ...failed].map((x) => `${x}: ${errText(err)}`).slice(0, 6) };
  }
  return { ok: !failed.length, restored, failed };
}

// ───────────────────────── Suplantación de identidad ─────────────────────────

// Letras que se parecen (cirílico, griego, números…): «Аdmіn» o «4dm1n» cuentan como «admin»
const LOOKALIKE = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ɡ: 'g', ӏ: 'i', к: 'k', м: 'm', т: 't', в: 'b', н: 'h',
  ο: 'o', α: 'a', ν: 'v', τ: 't', ι: 'i', κ: 'k', ρ: 'p', ε: 'e', υ: 'u', χ: 'x',
  0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', l: 'i',
};
/** Nombre «limpio» para comparar: sin tildes, letras raras, números que imitan letras, ni letras repetidas. */
function normName(s) {
  return [...String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()]
    .map((c) => LOOKALIKE[c] ?? c).join('')
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
}
// Palabras que solo puede llevar el staff (ya «limpias»)
const STAFF_WORDS = ['admin', 'moderador', 'moderacion', 'staf', 'soporte', 'fundador', 'fundacion', 'owner', 'dueno', 'discord', 'astrix', 'security', 'sistema'].map(normName);

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** ¿Se parece este nombre a alguno protegido? Devuelve el motivo o null. */
function impersonates(name, { people = [], words = [] } = {}) {
  const n = normName(name);
  if (n.length < 3) return null;
  for (const w of words) if (w.length >= 4 && n.includes(w)) return { why: 'palabra', match: w };
  for (const p of people) {
    for (const pn of p.names) {
      const q = normName(pn);
      if (q.length < 4) continue;
      const dist = q.length >= 9 ? 2 : q.length >= 5 ? 1 : 0;
      if (n === q || (dist && lev(n, q) <= dist) || (q.length >= 6 && n.includes(q))) return { why: 'persona', match: pn, id: p.id };
    }
  }
  return null;
}

const displayNames = (u) => [u?.global_name, u?.username].filter(Boolean);
const STAFF_ROLE_KEYS = ['staffRoles', 'adminRoles', 'fundacionRoles'];
const staffRolesOf = (cfg) => STAFF_ROLE_KEYS.flatMap((k) => cfg.general?.[k] || []);

/**
 * Bot 24 h: solo el dueño, los de confianza y el staff (lo que necesita la antisuplantación). Se recorre la lista de
 * miembros sin copiarla y se guarda 30 s, para que un raid no la recorra una vez por cada cuenta que entra.
 */
const staffMemo = new Map();
function staffMembers(guild, cfg, now = Date.now()) {
  const hit = staffMemo.get(guild.id);
  if (hit && now - hit.at < 30_000) return hit.map;
  const roles = staffRolesOf(cfg);
  const ids = new Set([guild.ownerId, ...(cfg.security?.trustedUsers || [])]);
  const map = new Map();
  for (const x of guild.members.cache.values()) {
    if (x.user.bot || !(ids.has(x.id) || roles.some((r) => x._roles.includes(r)))) continue;
    map.set(x.id, { user: { id: x.id, bot: false, username: x.user.username, global_name: x.user.globalName }, nick: x.nickname, roles: [...x._roles] });
  }
  staffMemo.set(guild.id, { at: now, map });
  return map;
}

/**
 * Nombres protegidos: el dueño, las personas de confianza y el staff (con roles de staff del panel), y el bot.
 * Con la lista de miembros (`allMembers`) se recalcula y se guarda; si no, se usa la guardada.
 */
async function protectedPeople(client, gid, cfg, { ownerId, allMembers } = {}) {
  const key = `guard:names:${gid}`;
  const staffRoles = new Set(staffRolesOf(cfg));
  const ids = new Set([ownerId, ...(cfg.security?.trustedUsers || [])].filter(Boolean));
  let people = null;
  if (allMembers?.size) {
    people = [];
    for (const m of allMembers.values()) {
      const u = m.user || {};
      if (!u.id || u.bot) continue;
      if (!ids.has(u.id) && !(m.roles || []).some((r) => staffRoles.has(r))) continue;
      people.push({ id: u.id, names: [...displayNames(u), m.nick].filter(Boolean) });
    }
    const saved = await db.kvGet(key).catch(() => null);
    if (JSON.stringify(saved?.people) !== JSON.stringify(people)) await db.kvSet(key, { people }, 3 * 86_400_000).catch(() => {});
  } else {
    people = (await db.kvGet(key).catch(() => null))?.people || null;
    if (!people) {
      people = [];
      for (const id of [...ids].slice(0, 10)) {
        const u = await client.rest.get(Routes.user(id)).catch(() => null);
        if (u) people.push({ id, names: displayNames(u) });
      }
      await db.kvSet(key, { people }, 6 * 3_600_000).catch(() => {});
    }
  }
  const botNames = [client.user?.username, client.user?.globalName, cfg.botProfile?.nick].filter(Boolean);
  if (botNames.length) people.push({ id: client.user?.id || 'bot', names: botNames });
  return people;
}

/**
 * Mira si un miembro se hace pasar por el staff. `m` = { id, user?, nick?, roles? }.
 * Devuelve el resultado (y avisa) o null si no pasa nada.
 */
async function checkImpersonation(client, gid, cfg, m, { ownerId, allMembers, source = 'entrada' } = {}) {
  const s = cfg.security;
  if (!s?.impersonation || !m?.id || m.id === ownerId || m.id === client.user?.id) return null;
  if ((s.trustedUsers || []).includes(m.id)) return null;
  let raw = m;
  if (!raw.user || !raw.roles) raw = { ...(await client.rest.get(Routes.guildMember(gid, m.id)).catch(() => ({}))), ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) };
  if (raw.user?.bot) return null;
  const staffRoles = new Set(staffRolesOf(cfg));
  if ((raw.roles || []).some((r) => staffRoles.has(r))) return null;
  const people = (await protectedPeople(client, gid, cfg, { ownerId, allMembers })).filter((p) => p.id !== m.id);
  const words = [...STAFF_WORDS, ...(s.protectedNames || []).map(normName).filter((w) => w.length >= 4)];
  const names = [...new Set([raw.nick, ...displayNames(raw.user)].filter(Boolean))];
  let hit = null;
  let bad = null;
  for (const n of names) {
    hit = impersonates(n, { people, words });
    if (hit) { bad = n; break; }
  }
  if (!hit) return null;
  if (!(await db.lock(`guard:imp:${gid}:${m.id}:${normName(bad)}`, 12 * 3_600_000))) return null;

  const action = s.impersonationAction || 'rename';
  const reason = reasonText(`suplantación («${bad}» se parece a ${hit.why === 'persona' ? `«${hit.match}»` : 'un nombre del staff'})`);
  let res;
  let ok = true;
  try {
    if (action === 'kick') {
      await client.rest.delete(Routes.guildMember(gid, m.id), { reason });
      res = '👢 Expulsado';
    } else if (action === 'timeout') {
      await client.rest.patch(Routes.guildMember(gid, m.id), { body: { communication_disabled_until: new Date(Date.now() + 86_400_000).toISOString(), nick: 'Nombre no permitido' }, reason });
      res = '🔇 Aislado 24 h y renombrado';
    } else if (action === 'rename') {
      // Si solo el apodo es el problema, se le quita; si es su nombre de Discord, se le pone uno neutro
      const userBad = displayNames(raw.user).some((n) => impersonates(n, { people, words }));
      await client.rest.patch(Routes.guildMember(gid, m.id), { body: { nick: userBad ? 'Nombre no permitido' : null }, reason });
      res = userBad ? '🏷️ Renombrado a «Nombre no permitido»' : '🏷️ Apodo quitado';
    } else {
      res = '📣 Solo aviso';
    }
  } catch (err) {
    ok = false;
    res = `❌ No he podido actuar: ${errText(err)}`;
  }
  if (ok && action !== 'alert') {
    try {
      const dm = await client.rest.post(Routes.userChannels(), { body: { recipient_id: m.id } });
      await client.rest.post(Routes.channelMessages(dm.id), { body: { content: `🎭 Tu nombre (**${bad.slice(0, 60)}**) se parece al de alguien del staff o del bot, y eso no está permitido en este servidor. ${action === 'kick' ? 'Se te ha expulsado: cámbiatelo antes de volver.' : 'Se te ha cambiado el nombre en el servidor.'}`, allowed_mentions: { parse: [] } } });
    } catch { /* privados cerrados */ }
  }
  const avatar = raw.user?.avatar ? `https://cdn.discordapp.com/avatars/${m.id}/${raw.user.avatar}.png?size=256` : null;
  await alert(client, cfg, {
      gid,
    title: '🎭 Suplantación de identidad',
    kind: 'impostor',
    uid: m.id,
    acts: ok && action === 'kick' ? ['ban'] : ok && action === 'timeout' ? ['unmute', 'kick', 'ban'] : ['mute', 'kick', 'ban'],
    thumb: avatar,
    head: head('SUPLANTACIÓN DE IDENTIDAD', `ID ${m.id}`, ok ? plainRes(res) : 'NO SE HA PODIDO ACTUAR', ok),
    lines: [
      `➜ 👤 **Usuario:** <@${m.id}>`,
      `➜ 🏷️ **Nombre:** \`${bad.replace(/`/g, "'").slice(0, 80)}\` (${source === 'apodo' ? 'apodo nuevo' : 'al entrar'})`,
      `➜ 🎭 **Se hace pasar por:** ${hit.why === 'persona' ? (/^\d+$/.test(hit.id || '') ? `<@${hit.id}>` : `\`${hit.match}\``) : `el staff (contiene «${hit.match}»)`}`,
      `➜ ⚡ **Resultado:** ${res}`,
    ],
  });
  return { ok, res, name: bad, match: hit.match };
}
const plainRes = (t) => String(t).replace(/^[^\p{L}]+/u, '').toUpperCase();

// ───────────────────────── Antirraid y edad de la cuenta (entradas) ─────────────────────────

/**
 * Revisa a quien acaba de entrar. `members` son datos de Discord ({ user, joined_at }).
 * Devuelve el conjunto de IDs que se han expulsado (para no darles la bienvenida).
 */
async function onJoins(client, gid, cfg, members, { now = Date.now(), ownerId = null, allMembers = null, deadline = Date.now() + 30_000 } = {}) {
  const removed = new Set();
  if (!wantsJoins(cfg)) return removed;
  const s = cfg.security;
  if (!members?.length) {
    // Nadie nuevo, pero puede quedar gente de un raid por echar
    if (s.antiraid) await drainRaid(client, gid, cfg, { now, deadline });
    return removed;
  }
  // ⛔ Lista negra global: también los bots, y lo primero
  const banned = await require('./blacklist').onJoins(client, gid, cfg, members, { ownerId }).catch((e) => { console.error('[lista negra]', e?.message || e); return new Set(); });
  for (const id of banned) removed.add(id);
  const humans = members.filter((m) => m?.user?.id && !m.user.bot && !banned.has(m.user.id));
  if (!humans.length) return removed;
  const results = [];

  // 🧒 Cuentas demasiado nuevas
  if (s.minAccountAge > 0) {
    for (const m of humans) {
      const ageDays = (now - snowflakeTime(m.user.id)) / 86_400_000;
      if (ageDays >= s.minAccountAge) continue;
      if (!(await db.lock(`guard:age:${gid}:${m.user.id}:${m.joined_at || ''}`, 86_400_000))) continue;
      try {
        const dm = await client.rest.post(Routes.userChannels(), { body: { recipient_id: m.user.id } });
        await client.rest.post(Routes.channelMessages(dm.id), { body: { content: ageDm(cfg, client.guilds?.cache?.get(gid)?.name) } });
      } catch { /* privados cerrados */ }
      try {
        await client.rest.delete(Routes.guildMember(gid, m.user.id), { reason: reasonText(`cuenta con menos de ${s.minAccountAge} día(s)`) });
        removed.add(m.user.id);
        results.push(`👢 <@${m.user.id}> (cuenta de ${Math.max(0, Math.floor(ageDays))} día(s))`);
      } catch (err) {
        results.push(`❌ <@${m.user.id}>: ${errText(err)}`);
      }
    }
    if (results.length) {
      await alert(client, cfg, {
      gid,
        title: '🧒 Cuentas demasiado nuevas',
        kind: 'newAccount',
        head: head('CUENTAS DEMASIADO NUEVAS', `${results.length} cuenta(s)`, `MÍNIMO ${s.minAccountAge} DÍA(S)`),
        lines: [`➜ ⏳ **Mínimo:** ${s.minAccountAge} día(s) de antigüedad`, '', ...results.slice(0, 25)],
      });
    }
  }

  if (s.antiraid) await raidCheck(client, gid, cfg, humans, removed, now, deadline);

  // 🎭 Suplantación: nombres del dueño, del staff, del bot o con «admin», «moderador»…
  if (s.impersonation) {
    const left = humans.filter((m) => !removed.has(m.user.id)).slice(0, 300);
    if (left.length) {
      const owner = ownerId || (await client.rest.get(Routes.guild(gid)).catch(() => null))?.owner_id || null;
      for (const m of left) {
        const r = await checkImpersonation(client, gid, cfg, { id: m.user.id, user: m.user, nick: m.nick || null, roles: m.roles || [] }, { ownerId: owner, allMembers, source: 'entrada' })
          .catch((err) => { console.error('[seguridad] suplantación', err?.message || err); return null; });
        if (r?.ok && (cfg.security.impersonationAction === 'kick')) removed.add(m.user.id);
      }
    }
  }
  return removed;
}

const raidQKey = (gid) => `guard:raidq:${gid}`;
const raidOutKey = (gid) => `guard:raidout:${gid}`;
const movingKey = (gid) => `guard:moving:${gid}`;
const YOUNG_MS = 7 * 86_400_000;

/** Cuentas expulsadas (o por expulsar) por el antirraid en la última hora: ni bienvenida ni despedida. */
async function raidOut(gid) {
  return new Set((await db.kvGet(raidOutKey(gid)).catch(() => null))?.ids || []);
}
/** ¿Quedan cuentas de un raid por echar? */
async function raidPending(gid) {
  return ((await db.kvGet(raidQKey(gid)).catch(() => null))?.list || []).length;
}

/** Modo mudanza: hasta cuándo se permiten entradas masivas (null = apagado). */
async function movingUntil(gid, now = Date.now()) {
  const m = await db.kvGet(movingKey(gid)).catch(() => null);
  return m?.until > now ? m.until : null;
}
async function setMoving(gid, hours, by) {
  if (!hours) { await db.kvDel(movingKey(gid)); return null; }
  const until = Date.now() + Math.min(72, hours) * 3_600_000;
  await db.kvSet(movingKey(gid), { until, by }, until - Date.now());
  // Si justo había un cierre por raid, se levanta y se deja de echar a gente
  await db.kvDel(`guard:lockdown:${gid}`);
  // …y quien estaba a punto de salir pasa a la cola de bienvenida (con sus roles)
  const saved = (await db.kvGet(raidQKey(gid)).catch(() => null))?.list || [];
  if (saved.length) await require('./memberWatch').queueAdd(gid, saved.map((x) => ({ id: x.id, j: '' })));
  await db.kvDel(raidQKey(gid));
  await db.kvDel(raidOutKey(gid));
  await db.kvDel(`guard:joins:${gid}`);
  return until;
}

/** Echa (o aísla) a las cuentas del raid que quedan en cola, hasta `deadline`. */
async function drainRaid(client, gid, cfg, { now, deadline, max = Infinity }) {
  const s = cfg.security;
  let list = (await db.kvGet(raidQKey(gid)).catch(() => null))?.list || [];
  const out = { done: 0, failed: [] };
  if (!list.length || s.raidAction === 'alert') return out;
  const finished = new Set();
  for (const x of list) {
    if (out.done + out.failed.length >= max || Date.now() > deadline) break;
    finished.add(`${x.id}:${x.t}`);
    if (!(await db.lock(`guard:raidhit:${gid}:${x.id}:${x.t}`, 60 * 60_000))) continue;
    try {
      if (s.raidAction === 'timeout') {
        await client.rest.patch(Routes.guildMember(gid, x.id), { body: { communication_disabled_until: new Date(now + 3_600_000).toISOString() }, reason: reasonText('antirraid') });
      } else {
        await client.rest.delete(Routes.guildMember(gid, x.id), { reason: reasonText('antirraid') });
      }
      out.done++;
    } catch (err) {
      if (err?.status !== 404) out.failed.push(errText(err));
    }
  }
  list = ((await db.kvGet(raidQKey(gid)).catch(() => null))?.list || []).filter((x) => !finished.has(`${x.id}:${x.t}`));
  if (list.length) await db.kvSet(raidQKey(gid), { list }, 30 * 60_000); else await db.kvDel(raidQKey(gid));
  return out;
}

/** Parte fija de un nombre: «raider_01», «raider-02»… → «raider». Vacío si es muy corta para fiarse. */
function namePattern(u) {
  const p = String(u?.username || '').toLowerCase().replace(/[\d_.\s-]+/g, '');
  return p.length >= 4 ? p.slice(0, 24) : '';
}

const CLONES = 5; // cuentas
const CLONE_AGE_MS = 30 * 86_400_000;
/**
 * Raid lento: pocas entradas (no llega al límite), pero son cuentas recientes hechas en serie: el mismo nombre con otro
 * número, o creadas casi a la vez. Solo se actúa sobre esas cuentas; la puerta sigue abierta para los demás.
 */
function findClones(list, now) {
  const young = list.filter((x) => now - x.t < 10 * 60_000 && now - snowflakeTime(x.id) < CLONE_AGE_MS);
  if (young.length < CLONES) return null;
  const by = new Map();
  for (const x of young) if (x.p) by.set(x.p, [...(by.get(x.p) || []), x]);
  const same = [...by.values()].sort((a, b) => b.length - a.length)[0];
  if (same?.length >= CLONES) return { group: same, key: same[0].p, why: `se llaman casi igual («${same[0].p}…»)` };
  const born = [...young].sort((a, b) => snowflakeTime(a.id) - snowflakeTime(b.id));
  for (let i = 0; i + CLONES <= born.length; i++) {
    const from = snowflakeTime(born[i].id);
    const group = born.filter((x) => snowflakeTime(x.id) >= from && snowflakeTime(x.id) - from < 3_600_000);
    if (group.length >= CLONES) return { group, key: String(from), why: 'se crearon todas en la misma hora' };
  }
  return null;
}

async function clonesCheck(client, gid, cfg, kept, fresh, removed, now, deadline) {
  const hit = findClones(kept, now);
  if (!hit || !hit.group.some((x) => fresh.some((f) => f.id === x.id))) return;
  const s = cfg.security;
  const act = s.raidAction !== 'alert';
  const first = await db.lock(`guard:clones:${gid}:${hit.key}`, 30 * 60_000);
  let done = { done: 0, failed: [] };
  if (act) {
    const list = (await db.kvGet(raidQKey(gid)).catch(() => null))?.list || [];
    const have = new Set(list.map((x) => `${x.id}:${x.t}`));
    await db.kvSet(raidQKey(gid), { list: [...list, ...hit.group.filter((x) => !have.has(`${x.id}:${x.t}`)).map(({ id, t }) => ({ id, t }))] }, 30 * 60_000);
    if (s.raidAction !== 'timeout') {
      const outs = await raidOut(gid);
      for (const x of hit.group) { removed.add(x.id); outs.add(x.id); }
      await db.kvSet(raidOutKey(gid), { ids: [...outs].slice(-3000) }, 60 * 60_000).catch(() => {});
    }
    done = await drainRaid(client, gid, cfg, { now, deadline });
  }
  if (!first) return;
  const verb = s.raidAction === 'kick' ? 'expulsadas' : s.raidAction === 'timeout' ? 'aisladas 1 h' : null;
  await alert(client, cfg, {
    gid,
    title: '👯 Raid lento: cuentas hechas en serie',
    kind: 'raid',
    head: head('CUENTAS CLONADAS', `${hit.group.length} cuentas en 10 min`, verb ? verb.toUpperCase() : 'SOLO AVISO', !!verb),
    lines: [
      `Han entrado **${hit.group.length} cuentas nuevas** que ${hit.why}.`,
      '',
      verb ? `➜ ⚡ **Resultado:** ${done.done} ${verb}${done.failed.length ? ` · ${done.failed.length} sin poder (${done.failed[0]})` : ''}. Si entra otra igual, también.` : null,
      `➜ 👥 **Cuentas:** ${hit.group.slice(-20).map((x) => `<@${x.id}>`).join(' ')}`,
      '➜ 🚪 La puerta sigue abierta para los demás.',
    ],
  });
  if (done.done) await require('./liveStats').stopped(gid);
}

/** Antirraid: muchas entradas seguidas → cierre unos minutos. Añade a `removed` a quien se expulsa. */
async function raidCheck(client, gid, cfg, humans, removed, now, deadline = Date.now() + 30_000) {
  const s = cfg.security;
  let rest = humans.filter((m) => !removed.has(m.user.id));
  // Modo mudanza: solo cuentan como raid las cuentas recién creadas
  if (await movingUntil(gid, now)) rest = rest.filter((m) => now - snowflakeTime(m.user.id) < YOUNG_MS);
  // Se guardan las entradas recientes (de esta y de revisiones anteriores) para ver si hay un raid
  const key = `guard:joins:${gid}`;
  const windowMs = s.raidSeconds * 1000;
  const byId = new Map(((await db.kvGet(key).catch(() => null))?.list || []).map((x) => [x.id, x]));
  const fresh = rest.map((m) => ({ id: m.user.id, t: Date.parse(m.joined_at || '') || now, p: namePattern(m.user) }));
  for (const x of fresh) if (!(byId.get(x.id)?.t >= x.t)) byId.set(x.id, x); // si vuelve a entrar, cuenta otra vez
  const kept = [...byId.values()].filter((x) => now - x.t < Math.max(windowMs, 10 * 60_000)).sort((a, b) => a.t - b.t).slice(-2000);
  if (fresh.length) await db.kvSet(key, { list: kept }, 15 * 60_000).catch(() => {});

  const { inRaid, peak } = raidWindow(kept, s);
  const raidGroup = inRaid.size ? kept.filter((x) => inRaid.has(x.id)) : null;
  const lockKey = `guard:lockdown:${gid}`;
  let lock = await db.kvGet(lockKey).catch(() => null);
  let started = false;
  if (raidGroup && fresh.length && !(lock?.until > now)) {
    lock = { until: now + s.lockdownMinutes * 60_000, at: now };
    await db.kvSet(lockKey, lock, s.lockdownMinutes * 60_000).catch(() => {});
    // Una sola alerta por raid aunque haya dos instancias a la vez (se identifica por la primera cuenta)
    started = await db.lock(`guard:raidalert:${gid}:${raidGroup[0].id}`, 30 * 60_000);
  }

  const act = s.raidAction !== 'alert';
  if (s.raidClones !== false && fresh.length && !raidGroup && !(lock?.until > now)) await clonesCheck(client, gid, cfg, kept, fresh, removed, now, deadline);
  if (act && lock?.until > now) {
    // Cierre activo: a quien ha entrado en el raid y a quien entra ahora, sin dejarse a nadie
    const list = (await db.kvGet(raidQKey(gid)).catch(() => null))?.list || [];
    const have = new Set(list.map((x) => `${x.id}:${x.t}`));
    const add = [...(raidGroup || []), ...fresh].filter((x) => !have.has(`${x.id}:${x.t}`) && have.add(`${x.id}:${x.t}`));
    if (add.length) await db.kvSet(raidQKey(gid), { list: [...list, ...add] }, 30 * 60_000);
    if (s.raidAction !== 'timeout') {
      const outs = await raidOut(gid);
      for (const x of add) { removed.add(x.id); outs.add(x.id); }
      await db.kvSet(raidOutKey(gid), { ids: [...outs].slice(-3000) }, 60 * 60_000).catch(() => {});
    }
  }
  // Primero unas pocas y la alerta enseguida; después, el resto
  const first = await drainRaid(client, gid, cfg, { now, deadline, max: started ? 15 : Infinity });
  const acted = Date.now();
  if (started) {
    await require('./brain').signal(client, gid, cfg, { kind: 'raid', accounts: raidGroup.map((x) => x.id), detail: `${peak} cuentas en ${s.raidSeconds} s` }, { now })
      .catch((e) => console.error('[cerebro]', e?.message || e));
    const verb = s.raidAction === 'kick' ? 'expulsado' : s.raidAction === 'timeout' ? 'aislado 1 h' : null;
    const left = await raidPending(gid);
    await alert(client, cfg, {
      gid,
      title: '🚪 Raid detectado',
      kind: 'raid',
      head: head('RAID DE CUENTAS', `${peak} cuentas en ${s.raidSeconds} s`, verb ? `CIERRE ${s.lockdownMinutes} MIN · ${verb.toUpperCase()}` : 'SOLO AVISO', !!verb),
      lines: [
        `Han entrado **${raidGroup.length} cuentas** muy seguidas (${peak} en ${s.raidSeconds} s).`,
        '',
        `➜ 🔒 **Cierre:** ${s.lockdownMinutes} min · ${verb ? `a quien entre se le ${verb === 'expulsado' ? 'expulsa' : 'aísla 1 h'}` : 'solo aviso'}`,
        verb ? `➜ ⚡ **Por ahora:** ${first.done} ${verb}${left ? ` · quedan ${left}, sigo con ellas` : ''}${first.failed.length ? ` · ${first.failed.length} sin poder (${first.failed[0]})` : ''}` : null,
        `➜ 👥 **Cuentas:** ${raidGroup.slice(-20).map((x) => `<@${x.id}>`).join(' ')}${raidGroup.length > 20 ? ` y ${raidGroup.length - 20} más` : ''}`,
        '',
        '➜ 🚚 **¿Es gente vuestra?** Panel → Seguridad → «Modo mudanza».',
      ],
    });
    if (first.done) await require('./liveStats').stopped(gid);
    await require('./blackbox').push(gid, { type: 'raid', events: raidGroup.map((x) => ({ t: x.t })), end: acted, ok: !!verb && first.done > 0, done: verb, total: raidGroup.length });
    await drainRaid(client, gid, cfg, { now, deadline });
  } else if (first.done || first.failed.length) {
    console.log(`[seguridad] cierre por raid en ${gid}: ${first.done} más`);
  }
}

/** ¿Hay un cierre por raid ahora mismo? (para el panel) */
async function lockdownStatus(gid) {
  const lock = await db.kvGet(`guard:lockdown:${gid}`).catch(() => null);
  return lock?.until > Date.now() ? lock.until : null;
}

// ───────────────────────── Límite de comandos ─────────────────────────

const cmdHits = new Map(); // gid:uid → [tiempos]
/** true si puede usar el comando; false si va demasiado rápido. */
function commandAllowed(interaction, cfg, now = Date.now()) {
  const s = cfg?.security;
  if (!s?.enabled || !s.cmdLimit || !interaction.guildId) return true;
  const uid = interaction.user?.id;
  if (!uid || uid === interaction.guild?.ownerId || (s.trustedUsers || []).includes(uid)) return true;
  if (interaction.member && isStaff(interaction.member, cfg)) return true;
  const k = `${interaction.guildId}:${uid}`;
  const win = s.cmdSeconds * 1000;
  const list = (cmdHits.get(k) || []).filter((t) => now - t < win);
  if (list.length >= s.cmdMax) {
    cmdHits.set(k, list);
    return false;
  }
  list.push(now);
  cmdHits.set(k, list);
  if (cmdHits.size > 5000) for (const [key, v] of cmdHits) if (!v.length || now - v[v.length - 1] > 300_000) cmdHits.delete(key);
  return true;
}

// ───────────────────────── Niveles de protección (un clic) ─────────────────────────

const LEVEL_ON = Object.fromEntries(['antinuke', 'antiraid', 'blockBots', 'adminGuard', 'dangerPerms', 'serverGuard', 'impersonation', 'brain', 'cmdLimit',
  'nukeUndoBans', 'nukeRestore', 'nukeClean', 'botSpam', 'backups', 'raidClones', 'leakGuard', 'selfGuard', 'trustedWatch'].map((k) => [k, true]));
/** Solo cambian límites y castigos: canales, roles, personas de confianza, textos y estilo se quedan como estén. */
const LEVELS = {
  suave: {
    ...LEVEL_ON, nukeMinutes: 5, nukeChannelDelete: 8, nukeRoleDelete: 8, nukeBans: 15, nukeChannelCreate: 20, nukeWebhooks: 10, nukeTimeouts: 25, nukeRenames: 25, nukeEmojis: 20, nukeAutomod: 5, nukeAction: 'roles',
    nukeRoleCreate: 30, nukePerms: 50, nukeStrip: 10, nukeCombo: 'normal', blockBotsAdder: 'none', botSpamStrict: false,
    raidJoins: 20, raidSeconds: 60, raidAction: 'timeout', lockdownMinutes: 5, minAccountAge: 0, impersonationAction: 'alert', brainSensitivity: 'baja',
  },
  equilibrado: {
    ...LEVEL_ON, nukeMinutes: 5, nukeChannelDelete: 4, nukeRoleDelete: 4, nukeBans: 8, nukeChannelCreate: 10, nukeWebhooks: 5, nukeTimeouts: 15, nukeRenames: 15, nukeEmojis: 10, nukeAutomod: 3, nukeAction: 'roles',
    nukeRoleCreate: 15, nukePerms: 30, nukeStrip: 5, nukeCombo: 'normal', blockBotsAdder: 'none', botSpamStrict: false,
    raidJoins: 10, raidSeconds: 60, raidAction: 'kick', lockdownMinutes: 10, minAccountAge: 0, impersonationAction: 'rename', brainSensitivity: 'normal',
  },
  maximo: {
    ...LEVEL_ON, nukeMinutes: 10, nukeChannelDelete: 2, nukeRoleDelete: 2, nukeBans: 4, nukeChannelCreate: 6, nukeWebhooks: 3, nukeTimeouts: 8, nukeRenames: 8, nukeEmojis: 5, nukeAutomod: 2, nukeAction: 'ban',
    nukeRoleCreate: 8, nukePerms: 15, nukeStrip: 4, nukeCombo: 'normal', blockBotsAdder: 'none', botSpamStrict: false,
    raidJoins: 6, raidSeconds: 60, raidAction: 'kick', lockdownMinutes: 30, minAccountAge: 7, impersonationAction: 'timeout', brainSensitivity: 'alta',
  },
  // Lo más duro que hay. Enciende además lo de `extras` (automoderación, canal trampa…)
  blindaje: {
    ...LEVEL_ON, nukeMinutes: 15, nukeChannelDelete: 2, nukeRoleDelete: 2, nukeBans: 3, nukeChannelCreate: 5, nukeWebhooks: 2, nukeTimeouts: 5, nukeRenames: 5, nukeEmojis: 3, nukeAutomod: 1, nukeAction: 'ban',
    nukeRoleCreate: 5, nukePerms: 10, nukeStrip: 3, nukeCombo: 'strict', blockBotsAdder: 'roles', botSpamStrict: true,
    raidJoins: 5, raidSeconds: 60, raidAction: 'kick', lockdownMinutes: 60, minAccountAge: 14, impersonationAction: 'timeout', brainSensitivity: 'alta', blacklist: 'ban', lockdownFreeze: true,
  },
};
/** Con «Blindaje total», las protecciones gratis de otros módulos. El escudo es de Premium: solo si lo tiene. */
async function extras(guild) {
  const { getConfig, setModule } = require('../../config');
  const cfg = getConfig(guild.id);
  if (await premiumOk(guild.id)) return { shield: true, honeypot: await trapOn(guild.id, cfg), done: await require('./shield').maxMode(guild, { security: false }) };
  await setModule(guild.id, 'automod', { ...cfg.automod, enabled: true, insults: true, presetSlurs: true, spam: true, flood: true, floodDelete: true, mentionRaid: true, mentionLimit: Math.min(cfg.automod.mentionLimit || 6, 6), invites: true, punish: true });
  await require('./automod').syncRules?.(guild.client, guild.id).catch(() => null);
  return { shield: false, honeypot: await trapOn(guild.id, cfg) };
}
async function trapOn(gid, cfg) {
  if (!cfg.honeypot?.channel) return false;
  if (!cfg.honeypot.enabled) await require('../../config').setModule(gid, 'honeypot', { ...cfg.honeypot, enabled: true });
  return true;
}
/** Bots con poder que no son de confianza: con los niveles duros, si se pasan, se van (el de tickets, por ejemplo). */
async function riskyBots(client, gid, cfg) {
  const list = await client.rest.get(Routes.guildRoles(gid));
  const roles = new Map(list.map((r) => [r.id, big(r.permissions)]));
  const me = client.user?.id || process.env.CLIENT_ID;
  return (await require('./botOrder').botsOf(client, gid, list))
    .filter((m) => m.user.id !== me && !(cfg.security?.trustedUsers || []).includes(m.user.id) && (m.roles || []).reduce((a, r) => a | (roles.get(r) || 0n), roles.get(gid) || 0n) & (POWER & ~P.ManageMessages))
    .map((m) => ({ id: m.user.id, name: String(m.user.global_name || m.user.username || m.user.id).slice(0, 60) })).slice(0, 25);
}
/** Nivel que tiene puesto ahora (null = a su gusto). */
const levelOf = (s) => Object.keys(LEVELS).find((k) => Object.entries(LEVELS[k]).every(([f, v]) => s?.[f] === v)) || null;

// ───────────────────────── Panel web ─────────────────────────

/** ¿Puede esta persona cambiar la sección de seguridad? */
function canEditSecurity(cfg, uid, ownerId) {
  return uid === ownerId || (cfg.security?.trustedUsers || []).includes(uid);
}

/** Con «Panel solo para el dueño», ¿puede entrar? */
function panelAllowed(cfg, uid, ownerId) {
  if (!cfg.security?.panelOwnerOnly) return true;
  return canEditSecurity(cfg, uid, ownerId);
}

module.exports = {
  judge, raidWindow, kindOf, KIND_LABEL, POWER, STAFF_WORDS, canDeleteChannels, grantChannelRoles, neutralize, alert, head, errText, LEVELS, levelOf, extras, riskyBots, TRUST_ACTIONS, on, premiumOk, trusted, wantsAudit, wantsJoins, alertChannel, onAuditEntries, onJoins, lockdownStatus, raidOut, raidPending, movingUntil, setMoving,
  staffMembers, checkImpersonation, impersonates, normName, permList, DANGER_EVERYONE, DANGER_ROLE,
  commandAllowed, canEditSecurity, panelAllowed, _cmdHits: cmdHits,
};
