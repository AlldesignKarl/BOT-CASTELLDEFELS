/**
 * Cliente de Discord "sin conexión permanente" (modo Vercel).
 *
 * En Vercel no hay un proceso encendido 24/7 conectado al gateway de Discord, así que
 * creamos un cliente de discord.js que solo usa la API REST y rellenamos su caché
 * (servidor, canales, roles, el propio bot...) bajo demanda, en cada petición.
 * Así todo el código del bot (que usa guild.channels.cache, member.roles, etc.) funciona igual.
 */
const {
  Client, Routes, Partials, ClientUser, ClientApplication, DefaultRestOptions,
} = require('discord.js');
const { Agent } = require('undici');

const GUILD_TTL = 30_000; // datos del servidor reutilizados durante 30 s en una instancia caliente
const MEMBERS_TTL = 60_000;

/**
 * Las lecturas reutilizan la conexión con Discord de una revisión a la siguiente (abrirla gasta CPU del plan).
 * Solo las lecturas: si la conexión guardada ya estaba cerrada, se repiten sin peligro. Lo que cambia algo
 * (mensajes, baneos...) va por la vía normal, para que nunca se pierda ni salga dos veces.
 */
let readAgent = null;
async function makeRequest(url, init) {
  const send = DefaultRestOptions.makeRequest;
  if (init.method !== 'GET' || init.dispatcher) return send(url, init);
  readAgent ||= new Agent({ keepAliveTimeout: 90_000, keepAliveMaxTimeout: 90_000 });
  try {
    return await send(url, { ...init, dispatcher: readAgent });
  } catch (err) {
    if (init.signal?.aborted) throw err;
    return send(url, init);
  }
}

let client = null;
let userPromise = null;
const guildLoads = new Map(); // guildId -> { at, promise }
const memberLoads = new Map(); // guildId -> { at, promise }

function token() {
  const t = process.env.DISCORD_TOKEN;
  if (!t) throw new Error('Falta DISCORD_TOKEN en las variables de entorno.');
  return t;
}

/** Devuelve el cliente REST (lo crea la primera vez). */
function getRestClient() {
  if (client) return client;
  const restOptions = { makeRequest };
  if (process.env.DISCORD_API_URL) restOptions.api = process.env.DISCORD_API_URL; // solo para pruebas
  client = new Client({
    intents: [],
    partials: [Partials.GuildMember, Partials.User, Partials.Channel, Partials.Message],
    allowedMentions: { parse: ['users', 'roles'], repliedUser: false },
    rest: restOptions,
  });
  client.token = token();
  client.rest.setToken(client.token);
  client.httpMode = true;
  client.hydrateGuild = (id, opts) => hydrateGuild(id, opts);
  client.fetchAllMembers = (guild) => fetchAllMembers(guild);
  require('../bot/modules/power').guard(client);
  require('../bot/modules/channelLook').install(client);
  require('../bot/utils/emojis').install(client);
  return client;
}

/** Carga el usuario del bot (client.user) y la aplicación. */
async function ensureUser() {
  const c = getRestClient();
  if (c.user) return c.user;
  if (!userPromise) {
    userPromise = (async () => {
      const raw = await c.rest.get(Routes.user('@me'));
      c.user = new ClientUser(c, raw);
      c.users.cache.set(c.user.id, c.user);
      // El ID de la aplicación es siempre el del propio bot del DISCORD_TOKEN (así los comandos se registran en el bot correcto)
      c.application = new ClientApplication(c, { id: raw.id });
      return c.user;
    })().catch((err) => {
      userPromise = null;
      throw err;
    });
  }
  return userPromise;
}

/**
 * Carga un servidor con sus canales, roles y el miembro del bot.
 * Devuelve null si el bot no está en ese servidor.
 */
async function hydrateGuild(guildId, { force = false } = {}) {
  const c = getRestClient();
  await ensureUser();
  const hit = guildLoads.get(guildId);
  if (!force && hit && Date.now() - hit.at < GUILD_TTL) return hit.promise;
  const promise = (async () => {
    // Las tres peticiones a la vez (antes iban en dos tandas: cada tanda es un viaje a Discord)
    const channelsP = c.rest.get(Routes.guildChannels(guildId));
    const meP = c.rest.get(Routes.guildMember(guildId, c.user.id)).catch(() => null);
    channelsP.catch(() => {}); // si el servidor no existe, este error se ignora
    let raw;
    try {
      raw = await c.rest.get(Routes.guild(guildId), { query: new URLSearchParams({ with_counts: 'true' }) });
    } catch (err) {
      if ([403, 404].includes(err.status) || [10004, 50001].includes(err.code)) return null;
      throw err;
    }
    const [channels, me] = await Promise.all([channelsP, meP]);
    raw.member_count = raw.approximate_member_count ?? raw.member_count;
    const guild = c.guilds._add(raw);
    require('../bot/utils/guildNames').set(guild.id, guild.name);
    // Sustituye los canales en caché por los actuales
    const ids = new Set(channels.map((ch) => ch.id));
    for (const ch of [...guild.channels.cache.values()]) {
      if (!ids.has(ch.id)) {
        guild.channels.cache.delete(ch.id);
        c.channels.cache.delete(ch.id);
      }
    }
    for (const ch of channels) c.channels._add({ ...ch, guild_id: guildId }, guild, { cache: true });
    // Roles borrados
    const roleIds = new Set(raw.roles.map((r) => r.id));
    for (const id of [...guild.roles.cache.keys()]) if (!roleIds.has(id)) guild.roles.cache.delete(id);
    if (me) guild.members._add(me);
    return guild;
  })();
  guildLoads.set(guildId, { at: Date.now(), promise });
  // Si falla o el bot aún no está en el servidor, no se guarda: así al invitarlo aparece al momento
  promise.then((g) => { if (!g) guildLoads.delete(guildId); }, () => guildLoads.delete(guildId));
  if (guildLoads.size > 200) guildLoads.delete(guildLoads.keys().next().value);
  return promise;
}

/** Carga todos los miembros por REST (necesita el intent "Server Members" activado en el portal). */
async function fetchAllMembers(guild) {
  const c = guild.client;
  const hit = memberLoads.get(guild.id);
  if (hit && Date.now() - hit.at < MEMBERS_TTL) return hit.promise;
  const promise = (async () => {
    let after = '0';
    const seen = new Set();
    for (let page = 0; page < 50; page++) {
      const list = await c.rest.get(Routes.guildMembers(guild.id), { query: new URLSearchParams({ limit: '1000', after }) });
      for (const m of list) {
        guild.members._add(m);
        seen.add(m.user.id);
      }
      if (list.length < 1000) break;
      after = list[list.length - 1].user.id;
    }
    // Quita de la caché a quien ya no está
    for (const id of [...guild.members.cache.keys()]) if (!seen.has(id)) guild.members.cache.delete(id);
    return guild.members.cache;
  })();
  memberLoads.set(guild.id, { at: Date.now(), promise });
  promise.catch(() => memberLoads.delete(guild.id));
  return promise;
}

/** Lista los servidores en los que está el bot (id, nombre, icono). */
async function listBotGuilds() {
  const c = getRestClient();
  const out = [];
  let after = '0';
  for (let i = 0; i < 10; i++) {
    const page = await c.rest.get(Routes.userGuilds(), { query: new URLSearchParams({ limit: '200', after, with_counts: 'true' }) });
    out.push(...page);
    if (page.length < 200) break;
    after = page[page.length - 1].id;
  }
  return out;
}

/** Datos de la aplicación del bot según Discord (ID, clave pública, URLs configuradas...). Caché 30 s. */
let appCache = { at: 0, promise: null };
function appInfo({ force = false } = {}) {
  if (!force && appCache.promise && Date.now() - appCache.at < 30_000) return appCache.promise;
  const c = getRestClient();
  const promise = c.rest.get(Routes.currentApplication());
  appCache = { at: Date.now(), promise };
  promise.catch(() => { appCache = { at: 0, promise: null }; });
  return promise;
}

/** Olvida los datos en caché de un servidor (p. ej. tras guardar cambios). */
function invalidateGuild(guildId) {
  guildLoads.delete(guildId);
}

const botId = () => getRestClient().user?.id || null;
module.exports = { getRestClient, ensureUser, hydrateGuild, fetchAllMembers, listBotGuilds, invalidateGuild, appInfo, botId };
