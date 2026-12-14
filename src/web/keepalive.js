/** Mantiene viva la función de Vercel hasta que termine `promise` (después de haber respondido). */
let waitUntil = null;
if (process.env.VERCEL) {
  try {
    ({ waitUntil } = require('@vercel/functions'));
  } catch { /* no disponible */ }
}

module.exports = function keepAlive(promise) {
  const p = Promise.resolve(promise).catch((err) => console.error('[segundo plano]', err?.message || err));
  if (waitUntil) waitUntil(p);
  return p;
};
