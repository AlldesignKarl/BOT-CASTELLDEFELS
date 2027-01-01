/**
 * Antes de crear o borrar muchos canales o roles seguidos: ¿puede otro bot banear a ASTRIX por ello?
 *
 * Los bots de seguridad lo toman por un ataque. Discord solo les deja banear a quien tenga el rol más bajo que el
 * suyo, así que ASTRIX no hace nada hasta estar por encima de todos los que pueden banear o expulsar.
 * Con los que tienen lista negra global no basta: aunque aquí no puedan, lo banearían en los demás servidores.
 */
const { Routes, PermissionFlagsBits: P } = require('discord.js');

const CAN = P.Administrator | P.BanMembers | P.KickMembers;
/** Bots que banean en todos sus servidores a la vez. */
const GLOBAL_IDS = new Set(['1340359954615504936']); // XN PROTECT
const GLOBAL_NAMES = /\bxn\W*protect\b/i;
const PAGES = 10; // hasta 10.000 miembros se miran todos; por encima, solo los bots
const FREE = 2; // arreglos sueltos que no parecen un ataque
const WINDOW = 5 * 60_000;

const big = (v) => { try { return BigInt(v || 0); } catch { return 0n; } };
const memo = new Map(); // servidor → { at, value }
const spent = new Map(); // servidor → [hora de cada arreglo automático]

/** Los bots del servidor, con sus roles. */
async function botsOf(client, gid, roles) {
  const out = new Map();
  let whole = false;
  try {
    for (let after = '0', i = 0; i < PAGES && !whole; i++) {
      const l = await client.rest.get(Routes.guildMembers(gid), { query: new URLSearchParams({ limit: '1000', after }) });
      for (const m of l) if (m.user?.bot) out.set(m.user.id, m);
      whole = l.length < 1000;
      after = l.at(-1)?.user.id;
    }
  } catch { /* sin la lista de miembros: por sus roles e integraciones */ }
  if (whole) return [...out.values()];
  const ids = new Set(roles.filter((r) => r.tags?.bot_id).map((r) => r.tags.bot_id));
  for (const x of await client.rest.get(Routes.guildIntegrations(gid)).catch(() => [])) if (x.application?.bot?.id) ids.add(x.application.bot.id);
  for (const id of ids) {
    if (out.has(id)) continue;
    const m = await client.rest.get(Routes.guildMember(gid, id)).catch((err) => { if (err?.status === 404) return null; throw err; });
    if (m) out.set(id, m);
  }
  return [...out.values()];
}

/** { ok, admin, above, global, below }: si ASTRIX es Administrador, y nombres de los bots que mandan más, de los que tienen lista global y del resto. */
async function look(client, gid, { fresh = true } = {}) {
  const m = memo.get(gid);
  if (!fresh && m && Date.now() - m.at < 30_000) return m.value;
  const roles = await client.rest.get(Routes.guildRoles(gid));
  const me = client.user?.id || (await client.rest.get(Routes.user('@me'))).id;
  const byId = new Map(roles.map((r) => [r.id, r]));
  const rank = (x) => {
    const own = (x.roles || []).map((id) => byId.get(id)).filter(Boolean);
    return { top: Math.max(0, ...own.map((r) => r.position)), bits: own.reduce((a, r) => a | big(r.permissions), big(byId.get(gid)?.permissions)) };
  };
  const mine = rank(await client.rest.get(Routes.guildMember(gid, me)));
  const value = { ok: true, above: [], global: [], below: [] };
  for (const b of await botsOf(client, gid, roles)) {
    if (b.user.id === me) continue;
    const name = String(b.user.global_name || b.user.username || b.user.id).slice(0, 60);
    if (GLOBAL_IDS.has(b.user.id) || GLOBAL_NAMES.test(name)) { value.global.push(name); continue; }
    const r = rank(b);
    if (r.bits & CAN) value[r.top >= mine.top ? 'above' : 'below'].push(name);
  }
  value.admin = !!(mine.bits & P.Administrator);
  value.ok = !value.above.length && !value.global.length;
  memo.set(gid, { at: Date.now(), value });
  return value;
}

/** Lo mismo para el panel: si no se puede comprobar, cuenta como que no. */
const view = (client, gid) => look(client, gid).catch(() => ({ ok: false, above: [], global: [], below: [], error: true }));

function text(g) {
  return [
    g.above.length ? `Estos bots están por encima de ASTRIX y podrían banearlo: ${g.above.join(', ')}. En Ajustes del servidor → Roles, sube el rol de ASTRIX por encima de todos.` : null,
    g.global.length ? `${g.global.join(', ')} tiene lista negra global: aunque ASTRIX esté por encima, puede banearlo en los demás servidores. Quítalo del servidor antes.` : null,
  ].filter(Boolean).join(' ');
}

/** Corta si no es seguro. `fresh: false` en las tandas siguientes, para no preguntar cada 5 segundos. */
async function ensure(client, gid, { fresh = true } = {}) {
  let g;
  try { g = await look(client, gid, { fresh }); } catch { throw Object.assign(new Error('No he podido comprobar qué bots hay en el servidor, así que no toco nada. Prueba otra vez.'), { gate: true }); }
  if (!g.ok) throw Object.assign(new Error(`No hago nada todavía. ${text(g)}`), { gate: g });
}

/**
 * Para lo que ASTRIX arregla solo tras un ataque: uno o dos cambios sueltos sí; muchos, solo si es seguro.
 * Devuelve null si puede, o el motivo.
 */
async function blocked(client, gid, n) {
  const now = Date.now();
  const list = (spent.get(gid) || []).filter((t) => now - t < WINDOW);
  if (list.length + n > FREE) {
    const why = await ensure(client, gid, { fresh: false }).then(() => null, (err) => err.message);
    if (why) return why;
  }
  spent.set(gid, [...list, ...Array(Math.min(n, FREE + 1)).fill(now)].slice(-20));
  return null;
}

module.exports = { botsOf, look, view, text, ensure, blocked, _reset() { memo.clear(); spent.clear(); } };
