/**
 * Últimos avisos de seguridad de cada servidor (para el «Centro de seguridad» del panel).
 * Se guardan los 30 más recientes en la base de datos, solo cuando pasa algo (nunca en una revisión normal).
 */
const db = require('../../database');

const MAX = 30;
const key = (gid) => `sec:events:${gid}`;
const HIGH = /\braid\b|nuke|trampa|amenaza alta|bot no autorizado|administrador|cerrado/i;
const LOW = /baja|sospechos|cuentas demasiado nuevas/i;

/** Quita emojis y adornos del título del aviso. */
const clean = (t) => String(t || '').replace(/[^\p{L}\p{N}«»():,.@'·/ -]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s·-]+|[\s·-]+$/g, '').slice(0, 120);

async function push(gid, { title, kind = null, detail = null, level = null, t = Date.now() } = {}) {
  if (!gid || !title) return;
  try {
    const list = (await db.kvGet(key(gid)).catch(() => null))?.list || [];
    const text = clean(title);
    const lv = level || (HIGH.test(text) ? 'high' : LOW.test(text) ? 'low' : 'medium');
    list.unshift({ t, title: text, kind, detail: detail ? clean(detail).slice(0, 160) : null, level: lv });
    await db.kvSet(key(gid), { list: list.slice(0, MAX) }, 30 * 86_400_000);
  } catch (err) {
    console.error('[seguridad] registro de avisos', err?.message || err);
  }
}

/**
 * Lo que de verdad es una amenaza. No cuentan como amenaza:
 * - un cierre hecho a mano (panel o /bloqueo): solo es un aviso de lo que se hizo;
 * - un administrador que escribe en el canal trampa (no se le sanciona, suele ser una prueba).
 * Así también se corrigen los avisos guardados antes de este cambio.
 */
const AUTO_LOCK = /escudo|cerebro|antirraid|antinuke|autom[aá]tic/i;
function normalize(e) {
  if (!e || e.level !== 'high') return e;
  if (e.kind === 'locked' && !AUTO_LOCK.test(e.title)) return { ...e, level: 'info' };
  if (e.kind === 'trap' && /administrador|no recibe sanci/i.test(e.title)) return { ...e, level: 'info' };
  return e;
}

async function list(gid) {
  return ((await db.kvGet(key(gid)).catch(() => null))?.list || []).map(normalize);
}

/** Borra un aviso (por su hora y título) o, sin `one`, todos. Devuelve cuántos quedan. */
async function remove(gid, one = null) {
  const cur = (await db.kvGet(key(gid)).catch(() => null))?.list || [];
  const left = one ? cur.filter((e) => !(e.t === Number(one.t) && (!one.title || e.title === one.title))) : [];
  if (left.length) await db.kvSet(key(gid), { list: left }, 30 * 86_400_000);
  else await db.kvDel(key(gid)).catch(() => {});
  return { removed: cur.length - left.length, left: left.length };
}

module.exports = { push, list, remove, clean };
