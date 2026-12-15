const {
  AttachmentBuilder, ButtonStyle, MessageFlags, ContainerBuilder, TextDisplayBuilder, SeparatorSpacingSize,
} = require('discord.js');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars, chunkText, reply, toColor, truncate } = require('../utils/embeds');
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
  if (c.glossaryButton && c.glossary?.length) buttons.push(button('rules:glossary', (c.glossaryLabel || 'Conceptos de rol').slice(0, 80), ButtonStyle.Secondary, '📖'));
  if (buttons.length) last.components = [row(...buttons)];
  if (attachment) last.files = [new AttachmentBuilder(attachment.url, { name: attachment.name })];
  return messages;
}

/**
 * Conceptos de rol (MG, PG, BD…) con su significado y lo que no hay que hacer.
 * Diseño moderno de Discord; si no cabe en un mensaje (4000 caracteres), se reparte en varios.
 */
function glossaryMessages(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.rules;
  const vars = userVars(null, guild, cfg);
  const items = (c.glossary || []).filter((g) => g.term || g.name);
  if (!items.length) return [];
  const head = `## ${fill(c.glossaryTitle || '📖 Conceptos de rol', vars)}${c.glossaryIntro ? `\n${fill(c.glossaryIntro, vars)}` : ''}`;
  const blocks = items.map((g) => {
    const title = `### ${g.term}${g.name ? ` · ${g.name}` : ''}`;
    const body = [g.meaning, g.rule ? `> ❌ **No lo hagas:** ${g.rule}` : ''].filter(Boolean).join('\n');
    return truncate(`${title}\n${body}`, 900);
  });
  const LIMIT = 3700;
  const pages = [];
  let cur = [head];
  let len = head.length;
  for (const b of blocks) {
    if (len + b.length > LIMIT && cur.length) {
      pages.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(b);
    len += b.length;
  }
  if (cur.length) pages.push(cur);
  const color = toColor(c.color, 0xF59E0B);
  return pages.map((page, i) => {
    const box = new ContainerBuilder().setAccentColor(color);
    page.forEach((text, j) => {
      if (j > 0) box.addSeparatorComponents((sep) => sep.setDivider(j === 1 && i === 0).setSpacing(SeparatorSpacingSize.Small));
      box.addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
    });
    if (i === pages.length - 1) {
      box.addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(SeparatorSpacingSize.Small));
      box.addTextDisplayComponents(new TextDisplayBuilder().setContent('-# Si tienes dudas sobre algún concepto, abre un ticket y el staff te lo explica.'));
    }
    return { flags: MessageFlags.IsComponentsV2, components: [box], allowedMentions: { parse: [] } };
  });
}

async function publishRules(guild, channelId, opts = {}) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, channelId || cfg.rules.channel);
  if (!channel) throw new Error('No hay canal de normativa configurado o el bot no puede verlo.');
  const msgs = rulesMessages(guild, opts);
  if (msgs.length) msgs[0] = await withBanner(guild, msgs[0], { kind: 'rules', subtitle: 'Léela antes de empezar a rolear' });
  for (const msg of msgs) await channel.send(msg);
  if (cfg.rules.glossaryInChannel) for (const msg of glossaryMessages(guild)) await channel.send(msg);
  return channel;
}

async function handle(interaction, action) {
  if (action === 'glossary') {
    // Solo lo ve quien pulsa el botón
    const pages = glossaryMessages(interaction.guild);
    if (!pages.length) return reply.info(interaction, 'Todavía no hay conceptos de rol configurados.');
    const eph = (m) => ({ ...m, flags: m.flags | MessageFlags.Ephemeral });
    await interaction.reply(eph(pages[0]));
    for (const page of pages.slice(1)) await interaction.followUp(eph(page));
    return null;
  }
  if (action !== 'accept') return null;
  const cfg = getConfig(interaction.guildId);
  const roleId = cfg.rules.acceptRole;
  if (!roleId) return reply.error(interaction, 'No hay rol configurado para aceptar la normativa.');
  if (interaction.member.roles.cache.has(roleId)) return reply.info(interaction, 'Ya habías aceptado la normativa. 👍');
  if (!botCanManageRole(interaction.guild, roleId)) return reply.error(interaction, 'No puedo dar ese rol. Avisa al staff (mi rol debe estar por encima).');
  await interaction.member.roles.add(roleId, 'Aceptó la normativa');
  return reply.success(interaction, '¡Gracias por aceptar la normativa! Ya tienes acceso. 🎉');
}

module.exports = { rulesMessages, glossaryMessages, publishRules, components: { rules: handle } };
