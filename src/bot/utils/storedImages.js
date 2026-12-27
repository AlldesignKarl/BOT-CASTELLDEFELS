/**
 * Imágenes guardadas por el bot (las que se suben desde el panel y las cabeceras generadas).
 * Se sirven desde la propia web del bot con un enlace fijo: los enlaces de imágenes de Discord
 * caducan al cabo de un día, estos no.
 */
const crypto = require('crypto');
const db = require('../../database');

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = {
  png: { mime: 'image/png', magic: (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47 },
  jpg: { mime: 'image/jpeg', magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  gif: { mime: 'image/gif', magic: (b) => b.length > 6 && /^GIF8[79]a$/.test(b.toString('latin1', 0, 6)) },
  webp: { mime: 'image/webp', magic: (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
};

/** Tipo real del archivo según sus primeros bytes (no se fía del nombre ni de lo que diga el navegador). */
function sniff(buf) {
  for (const [ext, t] of Object.entries(TYPES)) if (t.magic(buf)) return ext;
  return null;
}

/** Dirección pública de la web (solo si Discord puede llegar a ella). Con la web parada no hay: las imágenes van adjuntas. `always`: la dirección aunque esté parada. */
function publicBase({ always = false } = {}) {
  if (!always && require('../modules/link').paused()) return null;
  if (process.env.DASHBOARD_URL) return process.env.DASHBOARD_URL.replace(/\/+$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return null;
}

/** Guarda una imagen y devuelve { file, ext, url }. La misma imagen se guarda una sola vez. */
async function storeImage(guildId, buf) {
  if (!/^\d{16,21}$/.test(String(guildId))) throw new Error('Servidor no válido');
  if (!Buffer.isBuffer(buf) || !buf.length) throw new Error('La imagen está vacía');
  if (buf.length > MAX_BYTES) throw new Error('La imagen pesa demasiado (máximo 3 MB)');
  const ext = sniff(buf);
  if (!ext) throw new Error('Formato no admitido: usa PNG, JPG, GIF o WEBP');
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24);
  const key = `img:${guildId}:${hash}`;
  if (!(await db.kvGet(key))) await db.kvSet(key, { e: ext, d: buf.toString('base64') });
  const file = `${hash}.${ext}`;
  const base = publicBase();
  return { file, ext, url: base ? `${base}/img/${guildId}/${file}` : null };
}

/** Lee una imagen guardada: { buf, mime } o null. */
async function loadImage(guildId, file) {
  const m = /^([a-f0-9]{24})\.(png|jpg|gif|webp)$/.exec(String(file));
  if (!m || !/^\d{16,21}$/.test(String(guildId))) return null;
  const row = await db.kvGet(`img:${guildId}:${m[1]}`);
  if (!row || row.e !== m[2]) return null;
  return { buf: Buffer.from(row.d, 'base64'), mime: TYPES[row.e].mime };
}

module.exports = { storeImage, loadImage, sniff, publicBase, MAX_BYTES };
