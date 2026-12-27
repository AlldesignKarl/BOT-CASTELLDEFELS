/* Cálculo de la comprobación de seguridad, en un hilo aparte para no congelar la página (ver src/web/check.js) */
'use strict';
const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
{
  // Constantes de SHA-256: decimales de las raíces de los primeros primos
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (n < 8) H0[n] = frac(Math.sqrt(c));
    K[n++] = frac(Math.cbrt(c));
  }
}
const W = new Uint32Array(64);
/** Primeros 32 bits del SHA-256 de un texto ASCII. */
function first32(text) {
  const len = text.length;
  const blocks = ((len + 8) >> 6) + 1;
  const S = H0.slice();
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < 16; i++) {
      let w = 0;
      for (let j = 0; j < 4; j++) {
        const p = b * 64 + i * 4 + j;
        w = (w << 8) | (p < len ? text.charCodeAt(p) : p === len ? 0x80 : 0);
      }
      W[i] = w;
    }
    if (b === blocks - 1) W[15] = len * 8;
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15];
      const y = W[i - 2];
      W[i] = W[i - 16] + W[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
    }
    let [a, bb, c, d, e, f, g, hh] = S;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    S[0] += a; S[1] += bb; S[2] += c; S[3] += d; S[4] += e; S[5] += f; S[6] += g; S[7] += hh;
  }
  return S[0];
}
if (typeof module === 'object') module.exports = { first32 };
else {
  onmessage = ({ data: { c, parts, bits } }) => {
    const s = [];
    for (let i = 0; i < parts; i++) {
      let n = 0;
      while (first32(`${c}.${i}.${n}`) >>> (32 - bits)) n++;
      s.push(n);
      postMessage({ done: i + 1 });
    }
    postMessage({ s });
  };
}
