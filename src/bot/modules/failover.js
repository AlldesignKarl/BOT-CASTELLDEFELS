/**
 * Relevo: si Vercel para la web (límite del plan gratis), Discord sigue mandando allí los comandos y botones y nadie contesta.
 * El bot 24 h quita entonces la «Interactions Endpoint URL» de la aplicación, con lo que Discord se los manda a él,
 * y la vuelve a poner cuando la web funciona otra vez. Se mira después de cada aviso a la web (link.js).
 * Si la web está fuera de Vercel, los comandos son siempre de este bot (link.ownsCommands) y no se devuelven.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const config = require('../../config');
const link = require('./link');

const KEY = 'failover:endpoint';
const RETRY_MS = 5 * 60_000;

let settled = false; // los comandos son de este bot para siempre: ya está apuntado
let taken = false; // ya atiende los comandos este proceso
let looked = false; // ya se ha mirado si quedó un relevo a medias (el bot se reinició)
let retryAt = 0;
let busy = false;

const read = async (client) => (await client.rest.get(Routes.currentApplication())).interactions_endpoint_url || null;

async function setEndpoint(client, url) {
  await client.rest.patch(Routes.currentApplication(), { body: { interactions_endpoint_url: url } });
  const now = await read(client);
  if ((now || null) !== (url || null)) throw new Error('Discord no ha guardado el cambio');
}

/** ¿Esa dirección está parada por Vercel? Se pregunta a la propia dirección antes de quitarla. */
async function stopped(url) {
  const r = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10_000) }).catch(() => null);
  return !!r && link.isStopped(r);
}

/** La web está fuera de Vercel: los comandos se quedan en este bot y no queda nada que devolver. */
async function settle(client) {
  const cur = await read(client);
  if (cur) {
    if (!/\/interactions\/?$/.test(cur)) return;
    await setEndpoint(client, null);
    console.log('[relevo] La web ya no está en Vercel: los comandos y botones los atiende este bot');
  }
  await db.kvDel(KEY);
  taken = true;
  settled = true;
}

async function takeOver(client) {
  const cur = await read(client);
  if (cur) {
    if (!/\/interactions\/?$/.test(cur) || !(await stopped(cur))) return false;
    await db.kvSet(KEY, { url: cur, at: Date.now() });
    await setEndpoint(client, null);
    console.log('[relevo] Vercel ha parado la web: los comandos y botones los atiende ahora este bot');
  }
  for (const gid of client.guilds.cache.keys()) config.invalidate(gid);
  taken = true;
  return true;
}

async function giveBack(client) {
  const saved = await db.kvGet(KEY);
  if (saved?.url && !(await read(client))) {
    await setEndpoint(client, saved.url); // Discord comprueba que la dirección contesta antes de guardarla
    console.log('[relevo] La web vuelve a funcionar: los comandos y botones vuelven a Vercel');
  }
  if (saved) await db.kvDel(KEY);
  taken = false;
  looked = true;
}

/** Nunca lanza errores. */
async function check(client) {
  if (busy || Date.now() < retryAt) return;
  if (!link.ownsCommands()) settled = false;
  const go = link.paused() ? !taken && takeOver : link.lastOk() && (link.ownsCommands() ? !settled && settle : (taken || !looked) && giveBack);
  if (!go) return;
  busy = true;
  try { await go(client); } catch (err) {
    retryAt = Date.now() + RETRY_MS;
    console.error('[relevo]', err?.message || err);
  } finally { busy = false; }
}

module.exports = { check, KEY, active: () => taken };
