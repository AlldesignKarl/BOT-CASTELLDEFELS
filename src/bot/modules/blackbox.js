/**
 * Caja negra: los ataques de verdad que ha parado ASTRIX en un servidor, segundo a segundo, para volver a verlos en el panel.
 * Solo se escribe cuando hay un ataque (nunca en una revisión normal) y se guardan los 12 últimos durante 90 días.
 */
const db = require('../../database');

const MAX = 12;
const KEEP = 90 * 86_400_000;
const EVENTS = 60;
const keyOf = (gid) => `sec:box:${gid}`;

/** Si son muchos, junta los seguidos del mismo tipo: menos líneas y las mismas cuentas. */
function thin(l, step) {
  if (step === 1) return l;
  const out = [];
  for (let i = 0; i < l.length; i += step) {
    const sum = new Map();
    for (const x of l.slice(i, i + step)) { const y = sum.get(x.kind); if (y) y.n += x.n || 1; else sum.set(x.kind, { ...x, n: x.n || 1 }); }
    out.push(...sum.values());
  }
  return out;
}

/**
 * `events`: [{ t, kind, n }] con la hora de cada golpe. `end`: hora en la que ASTRIX actuó.
 * type: nuke · raid · spam · hook
 */
async function push(gid, { type, uid = null, name = null, bot = false, events = [], end = Date.now(), ok = true, done = null, total = null }) {
  if (!gid || !events.length) return;
  try {
    const l = [...events].sort((a, b) => a.t - b.t);
    const t0 = Math.min(l[0].t, end);
    const step = Math.max(1, Math.ceil(l.length / EVENTS));
    const box = {
      id: `${t0.toString(36)}${Math.random().toString(36).slice(2, 5)}`, t: t0, type, uid, name: name ? String(name).slice(0, 60) : null, bot: !!bot, ok: !!ok,
      done: done ? String(done).slice(0, 80) : null, ms: Math.max(0, end - t0), total: total || l.reduce((n, x) => n + (x.n || 1), 0),
      line: thin(l, step).map((x) => [x.t - t0, x.kind || type, x.n || 1]),
    };
    const list = (await db.kvGet(keyOf(gid)).catch(() => null))?.list || [];
    await db.kvSet(keyOf(gid), { list: [box, ...list].slice(0, MAX) }, KEEP);
  } catch (err) { console.error('[caja negra]', err?.message || err); }
}

const list = async (gid) => (await db.kvGet(keyOf(gid)).catch(() => null))?.list || [];

/** Nombre de una cuenta sin preguntar a Discord si ya se conoce. */
async function nameOf(client, uid) {
  const u = client.users?.cache?.get?.(uid);
  if (u) return u.globalName || u.username;
  return (await require('./blacklist').whoIs(client, uid).catch(() => null))?.name || null;
}

module.exports = { push, list, nameOf };
