/**
 * Pieza 24/7 (conexión directa con Discord): cada mensaje nuevo se revisa AL INSTANTE.
 * En Vercel lo mismo se hace en la revisión de cada minuto (modWatch).
 *  - Canal trampa: borrar y sancionar.
 *  - Escudo antirraid: estafas, cuentas hackeadas, archivos peligrosos…
 *  - Automoderación (automodLive.js): insultos, enlaces, menciones, spam y flood.
 *  - Moderación con IA.
 */
const { PermissionFlagsBits: P } = require('discord.js');

const MOD_BITS = P.Administrator | P.ManageGuild | P.ManageMessages | P.BanMembers | P.KickMembers | P.ModerateMembers;

/**
 * Canal trampa: una sola pasada a la vez por servidor. Si escriben muchos de golpe, la pasada en curso se los lleva a
 * todos (el propio aviso ya dice cuál es el último mensaje, así que no se pregunta a Discord por el canal).
 */
const trapping = new Map(); // servidor → { last, busy }
async function trap(client, gid, id, cfg) {
  const s = trapping.get(gid) || { last: '0', busy: false };
  trapping.set(gid, s);
  if (BigInt(id) > BigInt(s.last)) s.last = id;
  if (s.busy) return null;
  s.busy = true;
  const out = [];
  try {
    for (let done = '0'; done !== s.last;) {
      done = s.last;
      // Solo se espera a borrar y sancionar; los avisos y registros siguen por su cuenta
      await new Promise((acted) => {
        out.push(require('./honeypot').poll(client, gid, cfg, { getGuild: (g) => client.guilds.fetch(g), ch: { id: cfg.honeypot.channel, last_message_id: done }, onActed: acted })
          .catch((e) => console.error('[canal trampa]', e?.message || e)).finally(acted));
      });
    }
  } finally { s.busy = false; }
  return (await Promise.all(out)).at(-1);
}

async function onMessage(client, msg, cfg) {
  const gid = msg.guildId;
  require('./origin').note(msg);
  if (cfg.botIntel?.enabled) require('./botIntel').note(msg);
  if (cfg.honeypot?.enabled && cfg.honeypot.channel === msg.channelId) {
    return trap(client, gid, msg.id, cfg);
  }
  // Raid con un bot (de dentro o traído como «app externa»): gratis para todos
  const raid = await require('./botRaid').onMessage(client, msg, cfg).catch((e) => { console.error('[raid con bots]', e?.message || e); return null; });
  if (raid) return { raid };
  if (!msg.author || msg.author.bot && !msg.webhookId) return null;
  const leak = await require('./leakGuard').onMessage(client, msg, cfg).catch((e) => { console.error('[claves]', e?.message || e); return null; });
  if (leak) return { leak };
  // Con sus propios ojos: funciona aunque en Discord no haya ninguna regla de AutoMod
  const auto = await require('./automodLive').onMessage(client, msg, cfg).catch((e) => { console.error('[automoderación]', e?.message || e); return null; });
  const premium = await require('./premium').isPremium(gid).catch(() => false);
  if (!premium) return auto ? { auto } : null;
  const shieldOn = !!cfg.shield?.enabled;
  const aiOn = !auto && !!(cfg.ai?.enabled && cfg.ai.moderation) && require('./ai').hasKey();
  if (!shieldOn && !aiOn) return auto ? { auto } : null;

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
  const out = auto ? { auto } : {};
  if (shieldOn) out.shield = await require('./shield').scan(client, gid, cfg, [raw], opts).catch((e) => ({ error: e.message }));
  if (aiOn) out.ai = await require('./aiMod').scan(client, gid, cfg, [raw], opts).catch((e) => ({ error: e.message }));
  return out;
}

module.exports = { onMessage };
