const { AttachmentBuilder, ButtonStyle } = require('discord.js');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars, chunkText, reply } = require('../utils/embeds');
const { getTextChannel, button, linkButton, row } = require('../utils/helpers');
const { botCanManageRole } = require('../utils/permissions');
const { withBanner } = require('../utils/premium');

/** Mensajes de la normativa (se divide en varios si es muy larga). */
function rulesMessages(guild, { attachment } = {}) {
  const cfg = getConfig(guild.id);
  const c = cfg.rules;
  const vars = userVars(null, guild, cfg);
  const chunks = chunkText(fill(c.content, vars), 4000);
  const messages = chunks.map((text, i) => {
    const first = i === 0;
    const last = i === chunks.length - 1;
    const embed = makeEmbed(cfg, {
      title: first ? fill(c.title, vars) : undefined,
      description: text,
      color: c.color,
      image: last ? c.image : null,
      thumbnail: first ? guild.iconURL({ size: 256 }) : null,
      footer: last ? undefined : false,
      timestamp: last ? undefined : false,
    });
    return { embeds: [embed] };
  });
  const last = messages[messages.length - 1];
  const buttons = [];
  if (c.fileUrl) buttons.push(linkButton(c.fileUrl, c.fileLabel || 'Ver normativa (PDF)', '📄'));
  if (c.acceptButton && c.acceptRole) buttons.push(button('rules:accept', 'He leído y acepto la normativa', ButtonStyle.Success, '✅'));
  if (buttons.length) last.components = [row(...buttons)];
  if (attachment) last.files = [new AttachmentBuilder(attachment.url, { name: attachment.name })];
  return messages;
}

async function publishRules(guild, channelId, opts = {}) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, channelId || cfg.rules.channel);
  if (!channel) throw new Error('No hay canal de normativa configurado o el bot no puede verlo.');
  const msgs = rulesMessages(guild, opts);
  if (msgs.length) msgs[0] = await withBanner(guild, msgs[0], { kind: 'rules', subtitle: 'Léela antes de empezar a rolear' });
  for (const msg of msgs) await channel.send(msg);
  return channel;
}

async function handle(interaction, action) {
  if (action !== 'accept') return null;
  const cfg = getConfig(interaction.guildId);
  const roleId = cfg.rules.acceptRole;
  if (!roleId) return reply.error(interaction, 'No hay rol configurado para aceptar la normativa.');
  if (interaction.member.roles.cache.has(roleId)) return reply.info(interaction, 'Ya habías aceptado la normativa. 👍');
  if (!botCanManageRole(interaction.guild, roleId)) return reply.error(interaction, 'No puedo dar ese rol. Avisa al staff (mi rol debe estar por encima).');
  await interaction.member.roles.add(roleId, 'Aceptó la normativa');
  return reply.success(interaction, '¡Gracias por aceptar la normativa! Ya tienes acceso. 🎉');
}

module.exports = { rulesMessages, publishRules, components: { rules: handle } };
