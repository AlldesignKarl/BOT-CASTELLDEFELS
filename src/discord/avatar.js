/**
 * Foto de perfil del bot en Discord.
 *
 * Si existe assets/discord-avatar.png, el propio bot se la pone (PATCH /users/@me) la primera vez
 * que arranca con esa imagen: al abrir el panel o en la revisión de cada minuto. Se aplica una sola vez
 * por imagen (se guarda su huella), así que si luego alguien cambia la foto a mano en Discord, no se pisa
 * hasta que se suba otra imagen distinta.
 *
 * Discord limita mucho los cambios de foto: si responde "demasiado rápido", se espera y se reintenta más tarde.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Routes } = require('discord.js');
const db = require('../database');

const FILE = path.join(__dirname, '..', '..', 'assets', 'discord-avatar.png');
const KEY = 'bot:discordAvatar';
const WAIT_KEY = 'bot:discordAvatar:wait';

const state = { done: null, running: null, waitUntil: 0, last: null };

let cached = null;
function image() {
  if (cached !== null) return cached;
  if (!fs.existsSync(FILE)) { cached = false; return cached; }
  const buf = fs.readFileSync(FILE);
  cached = { buf, hash: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) };
  return cached;
}

function errorText(err) {
  const code = err?.code ?? err?.rawError?.code;
  const msg = String(err?.rawError?.errors ? JSON.stringify(err.rawError.errors) : err?.message || err);
  if (err?.name === 'AbortError' || /aborted/i.test(msg)) return 'Discord no ha respondido a tiempo';
  if (err?.status === 429 || /too fast|rate limit/i.test(msg)) return 'Discord no deja cambiar la foto tan seguido';
  if (code === 50035) return `Discord no ha aceptado la imagen (${msg.slice(0, 160)})`;
  return msg.slice(0, 200);
}

/** Pone la foto de assets/discord-avatar.png al bot si aún no se ha puesto. No lanza errores. */
async function syncBotAvatar(client) {
  const img = image();
  if (!img) return { skipped: 'sin-imagen' };
  if (state.done === img.hash) return { ok: true, already: true };
  if (Date.now() < state.waitUntil) return { ok: false, waiting: true, last: state.last };
  if (state.running) return state.running;
  state.running = (async () => {
    try {
      const saved = await db.kvGet(KEY);
      if (saved?.hash === img.hash) { state.done = img.hash; return { ok: true, already: true }; }
      const wait = await db.kvGet(WAIT_KEY);
      if (wait?.until > Date.now()) { state.waitUntil = wait.until; state.last = wait.error; return { ok: false, waiting: true, last: wait.error }; }
      // Solo una instancia lo intenta a la vez
      if (!(await db.lock('bot:discordAvatar:try', 120_000))) { state.waitUntil = Date.now() + 120_000; return { ok: false, busy: true }; }
      try {
        const raw = await client.rest.patch(Routes.user('@me'), {
          body: { avatar: `data:image/png;base64,${img.buf.toString('base64')}` },
          signal: AbortSignal.timeout(15_000), // si Discord nos hace esperar por límite, no colgamos la función
        });
        try { if (client.user && raw) client.user._patch(raw); } catch { /* solo caché */ }
        await db.kvSet(KEY, { hash: img.hash, avatar: raw?.avatar || null, at: Date.now() });
        await db.kvDel(WAIT_KEY).catch(() => {});
        state.done = img.hash;
        state.last = null;
        console.log('[foto del bot] puesta en Discord');
        return { ok: true, changed: true, avatar: raw?.avatar || null };
      } catch (err) {
        const error = errorText(err);
        const slow = /tan seguido|a tiempo/.test(error);
        const until = Date.now() + (slow ? 60 : 30) * 60_000;
        state.waitUntil = until;
        state.last = error;
        await db.kvSet(WAIT_KEY, { until, error }, until - Date.now()).catch(() => {});
        console.error('[foto del bot]', error);
        return { ok: false, error };
      } finally {
        await db.kvDel('bot:discordAvatar:try').catch(() => {});
      }
    } catch (err) {
      // Base de datos no disponible: se reintenta en unos minutos
      state.waitUntil = Date.now() + 5 * 60_000;
      return { ok: false, error: String(err?.message || err).slice(0, 200) };
    }
  })().finally(() => { state.running = null; });
  return state.running;
}

module.exports = { syncBotAvatar, _state: state, _reset() { Object.assign(state, { done: null, running: null, waitUntil: 0, last: null }); cached = null; } };
