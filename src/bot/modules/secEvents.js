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

async function list(gid) {
  return (await db.kvGet(key(gid)).catch(() => null))?.list || [];
}

module.exports = { push, list, clean };
