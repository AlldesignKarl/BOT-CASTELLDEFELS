/**
 * Canal trampa entre minuto y minuto.
 *
 * En Vercel el bot no está siempre conectado: el aviso externo lo despierta una vez por minuto y, si alguien
 * escribía justo después, tardaba casi un minuto en caer. Mantener la función encendida gastaría el plan gratuito
 * en unos días, así que cada minuto se dejan unos mensajes con retraso en la cola de Vercel: cada uno despierta un
 * instante a api/trap.js, que mira si hay algo nuevo en los canales trampa y se vuelve a dormir.
 *
 *  - Mirar es una petición a Discord por canal, sin base de datos y sin cargar el resto del bot.
 *  - Solo si hay algo nuevo se carga el bot y actúa `honeypot.poll`, igual que en la revisión de cada minuto.
 *  - Si la cola falla no pasa nada: sigue la revisión de cada minuto.
 */
const TOPIC = 'canal-trampa';
const EVERY_S = 15;
const AHEAD_S = 75; // el aviso de «cada minuto» a veces llega tarde: se deja cubierto un poco más
const RETENTION_S = 120;
const STATS_KV = 'trap:stats';
const STATS_EVERY_MS = 60 * 60_000;

let covered = 0; // hasta cuándo hay miradas programadas
let status = { at: null, ok: null, error: null };
const main = { runs: 0, cpu: 0, first: null, savedAt: 0 }; // gasto de la revisión de cada minuto
const MINUTE_KV = 'cron:cpu';
let sender = null; // solo para pruebas

/**
 * Deja programadas las próximas miradas. `ids` son los servidores con canal trampa.
 * Van a horas fijas (cada 15 s del reloj) y con clave: si dos copias del bot programan lo mismo, sale una sola vez.
 */
async function schedule(ids, botId, { now = Date.now() } = {}) {
  if (!sender && !process.env.VERCEL) return { skipped: 'solo en Vercel' };
  const honeypot = require('./honeypot');
  const targets = [];
  for (const gid of ids) {
    const st = honeypot.cursorOf(gid);
    if (st?.channel) targets.push({ g: gid, c: st.channel, l: st.last || '0' });
  }
  if (!targets.length) return { skipped: 'ningún canal trampa' };
  const step = EVERY_S * 1000;
  const messages = [];
  for (let at = Math.ceil(Math.max(now + 4000, covered + 1) / step) * step; at <= now + AHEAD_S * 1000; at += step) {
    messages.push({ payload: { b: botId || null, t: targets, at }, delaySeconds: Math.round((at - now) / 1000), retentionSeconds: RETENTION_S, idempotencyKey: `${TOPIC}:${at / step}` });
  }
  if (!messages.length) return { skipped: 'ya programado' };
  covered = messages[messages.length - 1].payload.at;
  try {
    if (!sender) {
      const { QueueClient } = require('@vercel/queue');
      const q = new QueueClient();
      sender = (list) => q.sendBatch(TOPIC, list);
    }
    const res = await sender(messages);
    const bad = (res || []).find((r) => r.status === 'failed');
    status = { at: now, ok: !bad, error: bad ? String(bad.error?.message || bad.error || 'rechazado').slice(0, 160) : null };
  } catch (err) {
    status = { at: now, ok: false, error: String(err?.message || err).slice(0, 160) };
  }
  if (!status.ok) covered = 0; // se vuelve a intentar en el próximo aviso
  if (!status.ok) console.error('[canal trampa] cola', status.error);
  return { sent: messages.length, targets: targets.length, ...status };
}

const seen = new Map(); // canal → último mensaje revisado por esta función
const newer = (a, b) => { try { return BigInt(a || 0) > BigInt(b || 0); } catch { return false; } };
const apiBase = () => `${(process.env.DISCORD_API_URL || 'https://discord.com/api').replace(/\/+$/, '')}/v10`;

const run = { ticks: 0, hits: 0, late: 0, cpu0: null, savedAt: 0, savedTicks: 0 };

/** Una mirada rápida (la llama api/trap.js con cada mensaje de la cola). Nunca lanza: un fallo no debe repetir el mensaje. */
async function look(msg) {
  const out = {};
  if (!run.cpu0) run.cpu0 = process.cpuUsage();
  run.ticks += 1;
  if (msg?.at) run.late += Math.max(0, Date.now() - msg.at);
  await Promise.all((msg?.t || []).map(async ({ g, c, l }) => {
    try {
      if (!seen.has(c) || newer(l, seen.get(c))) seen.set(c, l);
      const ask = () => fetch(`${apiBase()}/channels/${c}`, { headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}` }, signal: AbortSignal.timeout(6000) });
      const r = await ask().catch(ask); // si la conexión guardada ya estaba cerrada, se abre otra
      if (!r.ok) { await r.body?.cancel(); out[g] = { skipped: r.status }; return; }
      const ch = await r.json();
      if (!newer(ch.last_message_id, seen.get(c))) { out[g] = { news: 0 }; return; }
      run.hits += 1;
      out[g] = await act(g, c, l, ch, msg.b);
      seen.set(c, require('./honeypot').cursorOf(g)?.last || ch.last_message_id);
    } catch (err) {
      console.error('[canal trampa] mirada', g, err?.message || err);
      out[g] = { skipped: 'error' };
    }
  }));
  await saveStats().catch(() => {});
  return out;
}

/** Hay algo nuevo: ahora sí se carga el bot, con la configuración recién leída. */
async function act(gid, channel, last, ch, botId) {
  const discord = require('../../discord/client');
  const honeypot = require('./honeypot');
  const cfg = await require('../../config').loadConfig(gid, 0);
  if (!cfg.honeypot?.enabled || cfg.honeypot.channel !== channel) return { skipped: 'ha cambiado' };
  honeypot.prime(gid, channel, last);
  return honeypot.poll(discord.getRestClient(), gid, cfg, { getGuild: (id) => discord.hydrateGuild(id), ch, botId });
}

/**
 * Lo que gasta de verdad cada mirada, para vigilar que cabe en el plan gratuito. Se guarda a las pocas miradas de
 * arrancar y luego una vez por hora. `cpuMsPerLook` es la media desde la última vez: sin contar el arranque.
 */
async function saveStats() {
  const early = run.ticks === 4 || run.ticks === 16 || run.ticks === 40;
  if (!early && (run.ticks < 40 || Date.now() - run.savedAt < STATS_EVERY_MS)) return;
  const n = run.ticks - run.savedTicks;
  const cpu = process.cpuUsage(run.cpu0);
  const stats = { at: Date.now(), ticks: run.ticks, hits: run.hits, cpuMsPerLook: Math.round((cpu.user + cpu.system) / 100 / n) / 10, lateMs: Math.round(run.late / n) };
  await require('../../database').kvSet(STATS_KV, stats);
  Object.assign(run, { savedAt: Date.now(), savedTicks: run.ticks, late: 0, cpu0: process.cpuUsage() });
}

/** Para /api/health: ¿funciona la cola? ¿cuánto gasta cada mirada? */
async function report() {
  const looks = await require('../../database').kvGet(STATS_KV).catch(() => null);
  const minute = await require('../../database').kvGet(MINUTE_KV).catch(() => null);
  return { minuteCpu: minute, everySeconds: EVERY_S, queue: status.at ? { ok: status.ok, at: new Date(status.at).toISOString(), error: status.error || undefined } : null, looks: looks ? { ...looks, at: new Date(looks.at).toISOString() } : null };
}

/** Apunta la CPU de una revisión de cada minuto (la primera de cada copia va aparte: lleva el arranque). */
async function minuteDone(before) {
  const d = process.cpuUsage(before);
  const ms = Math.round((d.user + d.system) / 1000);
  if (main.first === null) { main.first = { ms, bootMs: Math.round((before.user + before.system) / 1000) }; return; }
  main.runs += 1;
  main.cpu += ms;
  if (![4, 12].includes(main.runs) && (main.runs < 12 || Date.now() - main.savedAt < STATS_EVERY_MS)) return;
  main.savedAt = Date.now();
  await require('../../database').kvSet(MINUTE_KV, { at: new Date().toISOString(), runs: main.runs, avgMs: Math.round(main.cpu / main.runs), first: main.first });
}

function _reset(fake = null) {
  sender = fake; covered = 0; seen.clear(); status = { at: null, ok: null, error: null };
  Object.assign(run, { ticks: 0, hits: 0, late: 0, cpu0: null, savedAt: 0, savedTicks: 0 });
}

module.exports = { schedule, look, report, minuteDone, TOPIC, EVERY_S, _reset };
