/**
 * Imágenes ya abiertas (cada una ocupa varios MB) y turno para dibujar.
 * El bot 24 h tiene poca memoria: guarda pocas, las suelta tras 2 min sin usarse y dibuja de una en una.
 * En Vercel cada función dura poco y tiene memoria de sobra: se guardan más.
 */
const SMALL = !process.env.VERCEL;
const IDLE_MS = 2 * 60_000;

function bitmapCache(max = 25, small = 4) {
  const m = new Map();
  let timer = null;
  return {
    has: (k) => m.has(k),
    get(k) {
      const v = m.get(k);
      m.delete(k);
      m.set(k, v); // la última usada, la última en salir
      return v;
    },
    set(k, v) {
      m.set(k, v);
      while (m.size > (SMALL ? small : max)) m.delete(m.keys().next().value);
      if (!SMALL) return;
      clearTimeout(timer);
      timer = setTimeout(() => m.clear(), IDLE_MS);
      timer.unref?.();
    },
  };
}

/**
 * Los lienzos ocupan memoria fuera de JavaScript, y Node no la cuenta: sin ayuda, no los suelta hasta mucho después.
 * `minor` tarda 1-2 ms y se lleva los que se acaban de usar.
 */
let gc = null;
function sweep(minor = true) {
  if (!SMALL) return;
  try {
    if (!gc) {
      require('v8').setFlagsFromString('--expose-gc');
      gc = require('vm').runInNewContext('gc');
    }
    gc(minor ? { type: 'minor' } : undefined);
  } catch { /* sin limpieza a mano: ya la hará Node */ }
}

/** Cola: cada cosa espera a que termine la anterior y suelta su memoria (solo en el bot 24 h). */
function queue() {
  let turn = Promise.resolve();
  return (fn) => {
    if (!SMALL) return fn();
    const p = turn.then(fn);
    turn = p.catch(() => {}).then(() => { sweep(); return new Promise((r) => { setImmediate(r); }); });
    return p;
  };
}
const inTurn = queue(); // dibujar tarjetas
const sendInTurn = queue(); // privados con la animación (1,5 MB cada uno)

/** Cada minuto en el bot 24 h: si la memoria ha subido mucho, se limpia a fondo (unos 50 ms). */
function tidy(limitMb = 190) {
  if (process.memoryUsage.rss() > limitMb * 1048576) sweep(false);
}

module.exports = { bitmapCache, inTurn, sendInTurn, tidy };
