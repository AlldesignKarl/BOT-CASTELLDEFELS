/**
 * Instalación del bot 24 horas en un servidor propio sin copiar claves a mano.
 *
 * El creador del bot (solo él) pide un código en el panel. El servidor nuevo lo cambia UNA vez por la configuración
 * que necesita. El código caduca, se guarda cifrado (solo su huella) y al usarlo deja de valer.
 */
const crypto = require('crypto');
const db = require('../../database');

const KEY = 'companion:pair';
const LAST = 'companion:install';
const TTL = 3 * 3_600_000;
const DAY = 86_400_000;
const hash = (code) => crypto.createHash('sha256').update(String(code || '')).digest('hex');
// Solo lo que usa el bot. Nunca el secreto de OAuth2, la clave de sesiones ni la del aviso de cada minuto.
const WANTED = ['DISCORD_TOKEN', 'CLIENT_ID', 'DATABASE_URL', 'BOT_OWNER_IDS', 'BOT_STATUS', 'BRAND_NAME',
  'GEMINI_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'AI_PROVIDER', 'AI_MODEL', 'AI_BASE_URL', 'MISTRAL_MODEL', 'MISTRAL_BASE_URL'];

async function create(by) {
  const code = crypto.randomBytes(32).toString('base64url');
  await db.kvSet(KEY, { hash: hash(code), by, at: Date.now() }, TTL);
  await db.kvDel(LAST);
  return { code, expires: Date.now() + TTL };
}
const cancel = () => db.kvDel(KEY);

const quote = (v) => `"${String(v).replace(/[\r\n]+/g, '').replace(/[\\"$`]/g, '\\$&')}"`;

/** Cambia el código por el archivo de configuración. null si no vale. */
async function claim(code, { base, ip } = {}) {
  if (!/^[\w-]{40,50}$/.test(String(code || ''))) return null;
  const p = await db.kvGet(KEY);
  if (!p || p.hash !== hash(code)) return null;
  // Aunque lleguen dos a la vez, solo lo consigue uno
  const r = await db.run('DELETE FROM kv WHERE k = ? AND v LIKE ?', KEY, `%${p.hash}%`);
  if (!r.changes) return null;
  await db.kvSet(LAST, { hash: p.hash, at: Date.now(), ip: ip || null, step: 'código aceptado' }, 30 * DAY);
  const env = Object.fromEntries(WANTED.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  if (!env.DATABASE_URL && process.env.POSTGRES_URL) env.DATABASE_URL = process.env.POSTGRES_URL;
  env.DASHBOARD_URL = base;
  return `${Object.entries(env).map(([k, v]) => `${k}=${quote(v)}`).join('\n')}\n`;
}

/** El instalador cuenta por dónde va (para verlo en el panel sin entrar en el servidor). */
async function report(code, { step, error } = {}) {
  const l = await db.kvGet(LAST);
  if (!l || l.hash !== hash(code) || Date.now() - l.at > DAY) return false;
  await db.kvSet(LAST, { ...l, step: String(step || '').slice(0, 80), error: error ? String(error).slice(0, 400) : null, stepAt: Date.now() }, 30 * DAY);
  return true;
}

async function status() {
  const [p, l] = await Promise.all([db.kvGet(KEY), db.kvGet(LAST)]);
  return { pending: p ? { at: p.at, expires: p.at + TTL } : null, install: l ? { at: l.at, ip: l.ip, step: l.step, error: l.error || null, stepAt: l.stepAt || l.at } : null };
}

/** El «index.js» que se sube a un hosting de bots (Wispbyte, FadeHost…). Descarga el arranque del panel y lo ejecuta. */
const hostFile = (code, base) => `// ASTRIX encendido 24 horas. No enseñes este archivo a nadie: el código vale una sola vez.
const url = '${base}';
const code = '${code}';
const fs = require('fs');
(async () => {
  try {
    let r = await fetch(url + '/arranque.js').catch(() => null);
    if (!r || !r.ok) r = await fetch('https://raw.githubusercontent.com/alldesignkarl/bot-castelldefels/HEAD/src/web/public/arranque.js');
    if (!r.ok) throw new Error('Respuesta ' + r.status);
    fs.writeFileSync('./arranque.js', await r.text());
  } catch (e) {
    if (!fs.existsSync('./arranque.js')) { console.log('No se puede conectar con el panel:', e.message); process.exit(1); }
  }
  await require('./arranque.js')({ url, code });
})();
`;

/** Lo que se ejecuta como root (o se pega en «Initialization script») en un servidor Linux propio. */
const script = (code, base) => `#!/bin/bash
# Instala ASTRIX encendido 24 horas. El código solo vale una vez.
export ASTRIX_URL='${base}' ASTRIX_CODE='${code}'
for i in $(seq 1 30); do curl -fsSL "$ASTRIX_URL/instalar.sh" -o /root/instalar.sh && break; sleep 10; done
bash /root/instalar.sh
`;

module.exports = { create, cancel, claim, report, status, script, hostFile };
