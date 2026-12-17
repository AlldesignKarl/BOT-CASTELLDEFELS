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

const BOT_NAME = (process.env.BRAND_NAME || 'ASTRIX').slice(0, 32);

/**
 * Pone la foto de assets/discord-avatar.png y el nombre de la marca (ASTRIX) al bot si aún no se han
 * puesto. No lanza errores.
 */
async function syncBotAvatar(client) {
  const file = image();
  if (!file) return { skipped: 'sin-imagen' };
  const img = { ...file, hash: crypto.createHash('sha256').update(`${file.hash}|${BOT_NAME}`).digest('hex').slice(0, 16) };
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
        const avatar = `data:image/png;base64,${img.buf.toString('base64')}`;
        let raw;
        let nameError = null;
        try {
          raw = await client.rest.patch(Routes.user('@me'), {
            body: { avatar, username: BOT_NAME },
            signal: AbortSignal.timeout(15_000), // si Discord nos hace esperar por límite, no colgamos la función
          });
        } catch (err) {
          // Si lo que no acepta es el nombre (p. ej. demasiados bots con ese nombre), se pone al menos la foto
          if (!/username/i.test(JSON.stringify(err?.rawError?.errors || {}))) throw err;
          nameError = errorText(err);
          raw = await client.rest.patch(Routes.user('@me'), { body: { avatar }, signal: AbortSignal.timeout(15_000) });
        }
        if (nameError) console.error('[foto del bot] el nombre no se ha podido cambiar:', nameError);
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

// ───────── Perfil de la aplicación: icono (el que sale en la lista de comandos) y descripción ─────────
/** Texto de «Acerca de mí» del bot. Se puede cambiar con la variable BOT_DESCRIPTION. */
const BRAND = require('../brand');
const DESCRIPTION = (process.env.BOT_DESCRIPTION || `⭐ ${BRAND.name} · ${BRAND.tagline}\n✨ Creada por ${BRAND.creator}`).replace(/\\n/g, '\n').slice(0, 400);
const APP_KEY = 'bot:appProfile';
const APP_WAIT_KEY = 'bot:appProfile:wait';
const appState = { done: null, running: null, waitUntil: 0, last: null };

function appWanted() {
  const img = image();
  return { img, hash: crypto.createHash('sha256').update(`${img ? img.hash : '-'}|${DESCRIPTION}`).digest('hex').slice(0, 16) };
}

/**
 * Pone el logo como icono de la aplicación y la descripción («Creada por Lafu»). Una sola vez por cada
 * combinación de imagen + texto. No lanza errores. Con force se intenta aunque ya conste como hecho.
 */
async function syncAppProfile(client, { force = false } = {}) {
  const { img, hash } = appWanted();
  if (!force && appState.done === hash) return { ok: true, already: true };
  if (!force && Date.now() < appState.waitUntil) return { ok: false, waiting: true, last: appState.last };
  if (appState.running) return appState.running;
  appState.running = (async () => {
    try {
      if (!force) {
        const saved = await db.kvGet(APP_KEY);
        if (saved?.hash === hash) { appState.done = hash; return { ok: true, already: true }; }
        const wait = await db.kvGet(APP_WAIT_KEY);
        if (wait?.until > Date.now()) { appState.waitUntil = wait.until; appState.last = wait.error; return { ok: false, waiting: true, last: wait.error }; }
      }
      if (!(await db.lock('bot:appProfile:try', 120_000))) { appState.waitUntil = Date.now() + 120_000; return { ok: false, busy: true }; }
      try {
        const body = { description: DESCRIPTION };
        if (img) body.icon = `data:image/png;base64,${img.buf.toString('base64')}`;
        const raw = await client.rest.patch(Routes.currentApplication(), { body, signal: AbortSignal.timeout(15_000) });
        await db.kvSet(APP_KEY, { hash, icon: raw?.icon || null, at: Date.now() });
        await db.kvDel(APP_WAIT_KEY).catch(() => {});
        appState.done = hash;
        appState.last = null;
        appState.waitUntil = 0;
        console.log('[perfil del bot] icono y descripción puestos en Discord');
        return { ok: true, changed: true, icon: raw?.icon || null, description: raw?.description ?? DESCRIPTION };
      } catch (err) {
        const error = errorText(err).replace('cambiar la foto', 'cambiar el perfil');
        const slow = /tan seguido|a tiempo/.test(error);
        const until = Date.now() + (slow ? 60 : 30) * 60_000;
        appState.waitUntil = until;
        appState.last = error;
        await db.kvSet(APP_WAIT_KEY, { until, error }, until - Date.now()).catch(() => {});
        console.error('[perfil del bot]', error);
        return { ok: false, error };
      } finally {
        await db.kvDel('bot:appProfile:try').catch(() => {});
      }
    } catch (err) {
      appState.waitUntil = Date.now() + 5 * 60_000;
      return { ok: false, error: String(err?.message || err).slice(0, 200) };
    }
  })().finally(() => { appState.running = null; });
  return appState.running;
}

module.exports = { syncBotAvatar, syncAppProfile, DESCRIPTION, _appState: appState, _state: state, _reset() { Object.assign(state, { done: null, running: null, waitUntil: 0, last: null }); Object.assign(appState, { done: null, running: null, waitUntil: 0, last: null }); cached = null; } };
