/** Acceso a servidores y miembros que funciona igual con conexión permanente (gateway) y en Vercel (REST). */
const { loadConfig } = require('../../config');

/** Devuelve el servidor (cargándolo por REST si hace falta) y deja su configuración lista. */
async function fetchGuild(client, guildId) {
  const guild = client.hydrateGuild ? await client.hydrateGuild(guildId) : client.guilds.cache.get(guildId);
  if (!guild) return null;
  await loadConfig(guild.id, 5000);
  return guild;
}

/** Carga todos los miembros del servidor en la caché. */
async function fetchAllMembers(guild) {
  if (guild.client.fetchAllMembers) return guild.client.fetchAllMembers(guild);
  return guild.members.fetch();
}

module.exports = { fetchGuild, fetchAllMembers };
