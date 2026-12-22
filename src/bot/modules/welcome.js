const { AttachmentBuilder } = require('discord.js');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars } = require('../utils/embeds');
const { getTextChannel, dm, sendLog } = require('../utils/helpers');
const { memberCard } = require('../utils/premium');
const { botCanManageRole } = require('../utils/permissions');
const moderation = require('./moderation');

/** Construye el mensaje de bienvenida o despedida para un miembro. kind: 'welcome' | 'goodbye' */
async function buildMemberMessage(member, kind) {
  const cfg = getConfig(member.guild.id);
  const c = cfg[kind];
  const user = member.user || member;
  const vars = userVars(member.user ? member : user, member.guild, cfg);
  const files = [];
  let image = c.image || null;

  if (c.mode !== 'embed' && !c.image) {
    const buf = await memberCard({
      kind,
      avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
      title: fill(c.cardTitle, vars),
      name: vars['user.name'],
      subtitle: fill(c.cardSubtitle, vars),
      background: c.cardBackground,
      style: c.cardStyle,
      accent: c.color,
      serverName: vars.server || member.guild.name,
      serverIcon: member.guild.iconURL?.({ extension: 'png', size: 256 }),
      memberCount: member.guild.memberCount,
      date: vars.date,
      userId: user.id,
    }).catch((e) => { console.error('[tarjeta]', e?.message || e); return null; });
    if (buf) {
      const name = kind === 'welcome' ? 'bienvenida.jpg' : 'despedida.jpg';
      files.push(new AttachmentBuilder(buf, { name }));
      image = `attachment://${name}`;
    }
  }

  const content = kind === 'welcome' && c.mention ? `<@${user.id}>` : undefined;

  if (c.mode === 'card' && files.length) {
    return { content, files, allowedMentions: { users: [user.id] } };
  }
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: fill(c.message, vars),
    color: c.color,
    image,
    thumbnail: c.thumbnail ? user.displayAvatarURL({ extension: 'png', size: 256 }) : null,
  });
  return { content, embeds: [embed], files, allowedMentions: { users: [user.id] } };
}

async function onMemberJoin(member) {
  const cfg = getConfig(member.guild.id);

  // 1) Blacklist: si está en la lista negra se aplica la acción y no se da la bienvenida
  const blocked = await moderation.enforceBlacklistOnJoin(member).catch((e) => {
    console.error('[blacklist]', e?.message);
    return false;
  });
  if (blocked) return;

  // 2) Rol de no verificado + roles automáticos
  const roles = [...cfg.welcome.autoRoles];
  if (cfg.verification.enabled && cfg.verification.unverifiedRole) roles.push(cfg.verification.unverifiedRole);
  const valid = roles.filter((r) => botCanManageRole(member.guild, r));
  if (valid.length) await member.roles.add(valid, 'Roles automáticos de entrada').catch((e) => console.error('[autoroles]', e?.message));

  // 3) Mensaje de bienvenida
  if (cfg.welcome.enabled && cfg.welcome.channel) {
    const channel = await getTextChannel(member.guild, cfg.welcome.channel);
    if (channel) await channel.send(await buildMemberMessage(member, 'welcome')).catch((e) => console.error('[bienvenida]', e?.message));
  }

  // 4) Mensaje privado
  if (cfg.welcome.enabled && cfg.welcome.dmEnabled && cfg.welcome.dmMessage) {
    const vars = userVars(member, member.guild, cfg);
    await dm(member.user, { embeds: [makeEmbed(cfg, { title: fill(cfg.welcome.title, vars), description: fill(cfg.welcome.dmMessage, vars), color: cfg.welcome.color })] });
  }
}

async function onMemberLeave(member) {
  const cfg = getConfig(member.guild.id);
  if (!cfg.goodbye.enabled || !cfg.goodbye.channel) return;
  if (!member.user) return;
  // Si el usuario está en la blacklist no se despide
  if (await moderation.isBlacklisted(member.guild.id, member.id)) return;
  const channel = await getTextChannel(member.guild, cfg.goodbye.channel);
  if (channel) await channel.send(await buildMemberMessage(member, 'goodbye')).catch((e) => console.error('[despedida]', e?.message));
}

/** Envía una prueba de bienvenida/despedida al canal configurado. */
async function sendTest(guild, member, kind) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, cfg[kind].channel);
  if (!channel) throw new Error(`No hay canal de ${kind === 'welcome' ? 'bienvenida' : 'despedida'} configurado o el bot no puede verlo.`);
  const payload = await buildMemberMessage(member, kind);
  await channel.send({ ...payload, content: `🧪 **Prueba** ${payload.content || ''}`.trim() });
  return channel;
}

module.exports = { buildMemberMessage, onMemberJoin, onMemberLeave, sendTest, sendLog };
