/**
 * Enlace entre la web (en Vercel o en su propio hosting) y el bot encendido 24 horas (en un hosting de bots como Wispbyte o en un servidor propio).
 *
 *  - Cada minuto el bot 24 h avisa a Vercel («sigo aquí») con una firma sacada del token, que tienen los dos.
 *  - Mientras avise, Vercel no hace sus revisiones de cada minuto. Si deja de avisar, Vercel las retoma solo.
 *  - En la respuesta, Vercel le dice qué servidores han cambiado su configuración en el panel.
 *
 * El aviso se guarda en la caché de Vercel y no en la base de datos: si se escribiera cada minuto, la gratuita
 * no dormiría nunca y se acabarían sus horas del mes.
 *
 * Si Vercel tiene la web parada (límite del plan gratis), el bot 24 h lo sabe por paused(): ver failover.js.
 * Fuera de Vercel la web es un solo proceso: esa caché es su memoria, y en la respuesta dice que los comandos
 * los atiende el bot 24 h (ownsCommands).
 */
const crypto = require('crypto');
const db = require('../../database');
const host = require('../../host');

const HEARTBEAT_KEY = 'companion:heartbeat'; // copia en la base de datos, de vez en cuando
const STATE = 'estado';
const CHANGES = 'cambios';
const ALIVE_MS = 150_000;
const DB_CHECK_MS = 10 * 60_000;
const DB_BEAT_MS = 30 * 60_000;
const HOUR = 3_600_000;

let self = false; // ¿este proceso es el bot 24 h?
let lastSeen = 0; // Vercel: última vez que avisó
let heard = 0; // última vez que avisó a esta copia (0 si dijo que se apagaba)
let dbSeen = { at: 0, beat: 0 };
const BOOT = `${Date.now()}`; // cambia al reiniciarse la web: con ella se pierde la lista de cambios
const out = { okAt: 0, since: 0, shared: null, dbAt: 0, error: null, stops: 0, boot: null, commands: false };
const STOPPED = /^DEPLOYMENT_(DISABLED|PAUSED)$/; // lo que contesta Vercel cuando ha parado la web

const cache = () => require('@vercel/functions').getCache({ namespace: 'astrix-24h' });
const key = () => crypto.createHmac('sha256', String(process.env.DISCORD_TOKEN || '')).update('astrix-24h').digest();
const sign = (text) => crypto.createHmac('sha256', key()).update(text).digest('hex');
const equal = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ───────────────────────── En Vercel ─────────────────────────
/** Recibe el aviso del bot 24 h. `text` es el cuerpo tal cual (va firmado). null si la firma no vale. */
async function receive(text, signature, place = null) {
  if (!process.env.DISCORD_TOKEN || !equal(signature, sign(text))) return null;
  let b;
  try { b = JSON.parse(text); } catch { return null; }
  const now = Date.now();
  if (!(Math.abs(now - Number(b.at)) < 2 * 60_000)) return { ok: false, error: 'reloj', now };
  const before = await cache().get(STATE).catch(() => null);
  const running = before && !before.stop && now - before.at < ALIVE_MS;
  const state = { at: now, stop: !!b.stop, since: running ? before.since : now, info: b.info || null, place: place || null };
  await cache().set(STATE, state, { ttl: 7 * 86_400 }).catch(() => {});
  lastSeen = now;
  heard = b.stop ? 0 : now;
  const power = require('./power');
  await power.newer(b.info?.pw);
  const [back, changes] = await Promise.all([cache().get(STATE).catch(() => null), cache().get(CHANGES).catch(() => null)]);
  const since = Number(b.since) || 0;
  return { ok: true, now, shared: back?.at === now, power: await power.get(), ...(host.web ? { boot: BOOT, commands: true } : {}), changes: Object.entries(changes || {}).filter(([, t]) => t > since - 5000).map(([gid]) => gid) };
}

/** ¿Está encendido el bot 24 h? Una lectura de la caché; la base de datos, solo si la caché no sabe nada y como mucho cada 10 min. */
async function alive() {
  if (self) return true;
  const s = await state();
  if (s) return !s.stop && Date.now() - s.at < ALIVE_MS;
  if (host.web && !heard && process.uptime() < 150) return true; // recién encendida: se espera a su primer aviso antes de hacer su trabajo
  if (heard && Date.now() - heard < ALIVE_MS) return true; // la caché no funciona, pero ha avisado a esta misma copia
  // Si nunca ha habido bot 24 h, se mira una vez por hora: la base de datos tiene que poder dormir
  const age = Date.now() - dbSeen.beat;
  if (Date.now() - dbSeen.at > (age < 3 * 60_000 ? 60_000 : age < HOUR ? DB_CHECK_MS : HOUR)) dbSeen = { at: Date.now(), beat: Number(await db.kvGet(HEARTBEAT_KEY).catch(() => 0)) || 0 };
  if (dbSeen.beat) lastSeen = Math.max(lastSeen, dbSeen.beat);
  return Date.now() - dbSeen.beat < 3 * 60_000;
}
async function state() {
  const s = await cache().get(STATE).catch(() => null);
  if (s?.at) lastSeen = Math.max(lastSeen, s.at);
  return s;
}

/** Un servidor ha cambiado algo en el panel: el bot 24 h lo sabrá en su próximo aviso. */
async function changed(guildId) {
  if (!host.remote) return;
  if (process.env.ASTRIX_FRONT && process.send) process.send({ changed: guildId }); // en el mismo servidor: al momento
  const now = Date.now();
  const all = (await cache().get(CHANGES).catch(() => null)) || {};
  const keep = Object.fromEntries(Object.entries(all).filter(([, t]) => now - t < HOUR));
  await cache().set(CHANGES, { ...keep, [guildId]: now }, { ttl: 2 * 3600 }).catch(() => {});
}

/** ¿Funciona la caché compartida? (para /api/health) */
async function cacheOk() {
  const t = Date.now();
  await cache().set('prueba', t, { ttl: 300 }).catch(() => {});
  return (await cache().get('prueba').catch(() => null)) === t;
}

// ───────────────────────── En el bot 24 h ─────────────────────────
let near = null; // la web, si está en este mismo servidor (together.js)
let wake = null;
const local = (url) => { near = url; if (url) wake?.(); }; // al encenderse, se la avisa sin esperar al minuto
const onLocal = (fn) => { wake = fn; };
/** El panel ha cambiado algo de un servidor: se olvida lo que había en memoria. */
function apply(gid) {
  require('../../config').invalidate(gid);
  require('./premium').drop(gid);
  require('./roleNames').stale(gid);
}
const panel = () => { if (near) return near; const u = String(process.env.DASHBOARD_URL || '').replace(/\/+$/, ''); return /^https:\/\//.test(u) || process.env.ASTRIX_TEST_PANEL ? u : null; };

/** Avisa a Vercel. Nunca lanza errores. */
async function beat(info = {}, { stop = false } = {}) {
  self = true;
  const now = Date.now();
  const url = panel();
  if (url) {
    try {
      const text = JSON.stringify({ at: now, stop, since: out.since, info });
      const r = await fetch(`${url}/api/companion/beat`, {
        method: 'POST', body: text, headers: { 'Content-Type': 'text/plain', 'X-Astrix-Signature': sign(text) }, signal: AbortSignal.timeout(stop ? 4000 : 15_000),
      });
      const d = await r.json().catch(() => null);
      out.stops = isStopped(r) ? out.stops + 1 : 0;
      if (!r.ok || !d?.ok) throw new Error(d?.error || `el panel responde ${r.status}`);
      // La web se ha reiniciado: puede haberse perdido algún cambio, así que se vuelve a leer todo
      const lost = (d.boot || null) !== out.boot;
      Object.assign(out, { okAt: now, since: d.now, shared: !!d.shared, error: null, boot: d.boot || null, commands: !!d.commands });
      require('./power').absorb(d.power);
      for (const gid of lost ? require('../../config').cached() : d.changes || []) apply(gid);
    } catch (err) {
      if (out.error !== err.message) console.error('[enlace con el panel]', err.message);
      out.error = err.message;
    }
  }
  // Copia en la base de datos: cada media hora si el panel se entera por la caché; si no, cada minuto
  if (stop) await db.kvDel(HEARTBEAT_KEY).catch(() => {});
  else if ((!paused() && (!linked() || !out.shared)) || now - out.dbAt > DB_BEAT_MS) {
    out.dbAt = now;
    await db.kvSet(HEARTBEAT_KEY, now, 40 * 60_000).catch(() => {});
  }
  return out;
}
const isStopped = (res) => STOPPED.test(res.headers.get('x-vercel-error') || '');
/** ¿Tiene Vercel la web parada? Con dos avisos seguidos: nadie puede usar el panel ni cambiar nada en él. */
const paused = () => self && out.stops >= 2;
/** ¿Se entera este proceso de los cambios del panel? */
const linked = () => self && Date.now() - out.okAt < 3 * 60_000 && !!out.shared;
/** ¿Vale lo que hay en memoria durante mucho rato? Con el enlace, o con el panel parado (nadie puede cambiar nada en él). */
const quiet = () => linked() || paused();
/** Cuánto vale la configuración en memoria: con el enlace, 1 hora (los cambios llegan solos), y con el panel parado también (no hay cambios); si no, unos segundos. */
const cfgTtl = () => (quiet() ? HOUR : 5000);

/** ¿Dice la web que los comandos los atiende el bot 24 h? */
const ownsCommands = () => self && out.commands;

module.exports = {
  HEARTBEAT_KEY, local, onLocal, apply, ownsCommands, receive, alive, state, changed, cacheOk, beat, linked, quiet, paused, isStopped, cfgTtl, sign,
  isSelf: () => self,
  seenAt: () => lastSeen,
  okAt: () => out.okAt,
  lastOk: () => !!out.okAt && !out.error,
  _reset() { self = false; near = null; lastSeen = 0; heard = 0; dbSeen = { at: 0, beat: 0 }; Object.assign(out, { okAt: 0, since: 0, shared: null, dbAt: 0, error: null, stops: 0, boot: null, commands: false }); },
};
