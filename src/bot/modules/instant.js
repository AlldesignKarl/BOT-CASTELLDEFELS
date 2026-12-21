/**
 * Pieza 24/7 (conexión directa con Discord): cada mensaje nuevo se revisa AL INSTANTE.
 * En Vercel lo mismo se hace en la revisión de cada minuto (modWatch).
 *  - Canal trampa: borrar y sancionar.
 *  - Escudo antirraid: estafas, cuentas hackeadas, archivos peligrosos…
 *  - Moderación con IA.
 */
const { PermissionFlagsBits: P } = require('discord.js');

const MOD_BITS = P.Administrator | P.ManageGuild | P.ManageMessages | P.BanMembers | P.KickMembers | P.ModerateMembers;

async function onMessage(client, msg, cfg) {
  const gid = msg.guildId;
  if (cfg.honeypot?.enabled && cfg.honeypot.channel === msg.channelId) {
    return require('./honeypot').poll(client, gid, cfg, { getGuild: (id) => client.guilds.fetch(id) });
  }
  if (!msg.author || msg.author.bot && !msg.webhookId) return null;
  const premium = await require('./premium').isPremium(gid).catch(() => false);
  if (!premium) return null;
  const shieldOn = !!cfg.shield?.enabled;
  const aiOn = !!(cfg.ai?.enabled && cfg.ai.moderation) && require('./ai').hasKey();
  if (!shieldOn && !aiOn) return null;

  const raw = require('./aiMod').fromGateway(msg);
  const staffRoles = new Set([...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])]);
  const opts = {
    now: Date.now(),
    memberRoles: async (uid) => (uid === msg.author.id && msg.member ? [...msg.member.roles.cache.keys()] : null),
    isExemptUser: (uid) => {
      if (uid === msg.guild?.ownerId || (cfg.security?.trustedUsers || []).includes(uid)) return true;
      const member = uid === msg.author.id ? msg.member : null;
      if (!member) return false;
      if (member.roles.cache.some((r) => staffRoles.has(r.id))) return true;
      return (member.permissions?.bitfield ?? 0n) & MOD_BITS ? true : false;
    },
  };
  const out = {};
  if (shieldOn) out.shield = await require('./shield').scan(client, gid, cfg, [raw], opts).catch((e) => ({ error: e.message }));
  if (aiOn) out.ai = await require('./aiMod').scan(client, gid, cfg, [raw], opts).catch((e) => ({ error: e.message }));
  return out;
}

module.exports = { onMessage };
