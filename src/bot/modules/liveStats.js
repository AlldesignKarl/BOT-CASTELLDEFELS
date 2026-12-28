/**
 * Cifras públicas de la portada (servidores, usuarios, raids frenados…). Todas son reales:
 *  - servidores, usuarios, canales, ping y tiempo activo los manda el bot 24 h en su aviso de cada minuto,
 *  - raids y bots maliciosos se apuntan aquí en el momento de frenarlos, y solo si se han frenado de verdad.
 * La base de datos se lee como mucho cada 30 min (tiene que poder dormir); lo que no se sabe sale como null.
 */
const db = require('../../database');

const RAIDS = 'stats:raids';
const BOT = 'stats:bot:';
const SAME_RAID = 10 * 60_000; // un raid da varios avisos seguidos: cuenta una vez
const DB_MS = 30 * 60_000;
const LIST_MS = 10 * 60_000;
const ALIVE_MS = 150_000;
const isId = (v) => /^\d{16,21}$/.test(String(v || ''));

/** ASTRIX ha frenado un raid o un nuke en `gid`. `botId`: el bot que atacaba, si era un bot. Nunca lanza errores. */
async function stopped(gid, { botId = null } = {}) {
  try {
    if (gid && await db.lock(`stats:raid:${gid}`, SAME_RAID)) {
      await db.run("INSERT INTO kv (k, v, expires) VALUES (?, '1', NULL) ON CONFLICT (k) DO UPDATE SET v = CAST(CAST(kv.v AS BIGINT) + 1 AS TEXT)", RAIDS);
    }
    if (isId(botId)) await db.kvSet(BOT + botId, 1);
  } catch (err) { console.error('[cifras]', err?.message || err); }
}

/** Lo que el bot 24 h añade a su aviso. */
function gateway(client) {
  let users = 0;
  let chans = 0;
  for (const g of client.guilds.cache.values()) {
    users += g.memberCount || 0;
    chans += g.channels.cache.filter((c) => !c.isThread?.()).size;
  }
  return { users, chans };
}

const shared = () => require('@vercel/functions').getCache({ namespace: 'astrix-cifras' });
let mem = null; // { at, blacklist, raids, bots }
async function fromDb() {
  const fresh = (x) => x && Date.now() - x.at < DB_MS;
  if (fresh(mem)) return mem;
  if (process.env.VERCEL) {
    const s = await shared().get('db').catch(() => null);
    if (fresh(s)) { mem = s; return s; }
  }
  try {
    const [black, raids, rows] = await Promise.all([
      require('./blacklist').all(), db.kvGet(RAIDS), db.all(`SELECT k FROM kv WHERE k LIKE '${BOT}%'`),
    ]);
    const on = [...black.values()].filter((e) => e.status === 'on');
    const bots = new Set([...rows.map((r) => r.k.slice(BOT.length)), ...on.filter((e) => e.bot).map((e) => e.id)]);
    // Ataques frenados antes de que existiera el contador: los que constan en la lista negra
    const known = [...black.values()].flatMap((e) => e.ev || []).filter((x) => x.weight !== 'report' && (x.out === 'ban' || x.out === 'out')).length;
    mem = { at: Date.now(), blacklist: on.length, raids: Math.max(Number(raids) || 0, known), bots: bots.size };
    if (process.env.VERCEL) await shared().set('db', mem, { ttl: 86_400 }).catch(() => {});
  } catch (err) {
    console.error('[cifras]', err?.message || err);
  }
  return mem;
}

let list = null; // { at, servers, users }: solo si el bot 24 h no lo dice
async function fromDiscord() {
  if (list && Date.now() - list.at < LIST_MS) return list;
  try {
    const gs = await require('../../discord/client').listBotGuilds();
    list = { at: Date.now(), servers: gs.length, users: gs.reduce((n, g) => n + (g.approximate_member_count || 0), 0) };
  } catch (err) { console.error('[cifras]', err?.message || err); }
  return list;
}

/** Todo junto, para la portada. */
async function read() {
  const [st, d] = await Promise.all([require('./link').state().catch(() => null), fromDb()]);
  const i = st?.info || {};
  const on = !!st && !st.stop && Date.now() - st.at < ALIVE_MS;
  const live = on && Number.isFinite(i.users);
  const l = live ? null : await fromDiscord();
  return {
    on: on && !i.off,
    servers: live ? i.guilds : l?.servers ?? null,
    users: live ? i.users : l?.users ?? null,
    channels: Number.isFinite(i.chans) ? i.chans : null,
    blacklist: d?.blacklist ?? null,
    raids: d?.raids ?? null,
    bots: d?.bots ?? null,
    ping: on && i.ping > 0 ? i.ping : null,
    since: on && Number.isFinite(i.up) ? st.at - i.up * 1000 : null,
  };
}

module.exports = { stopped, gateway, read, _reset() { mem = null; list = null; } };
