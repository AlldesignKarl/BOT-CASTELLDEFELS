/** Sistema de tickets: categorías, prioridad, reclamación, Fundación restringida y transcripciones. */
const {
  ButtonStyle, ChannelType, PermissionFlagsBits, StringSelectMenuBuilder, AttachmentBuilder, MessageFlags,
} = require('discord.js');
const db = require('../../database');
const { getConfig, nextCounter, slugify } = require('../../config');
const { PRIORITIES } = require('../../config/schema');
const { makeEmbed, fill, userVars, reply, truncate } = require('../utils/embeds');
const { getTextChannel, dm, sendLog, button, row, buildModal, getModalValue, safeEmoji } = require('../utils/helpers');
const { hasAnyRole, isOwner, hasAdminPerm } = require('../utils/permissions');
const { createTranscript } = require('../utils/transcript');
const { formatDuration, ts } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');

const STAFF_PERMS = [
  PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AddReactions,
];
const prio = (key) => PRIORITIES.find((p) => p.value === key) || PRIORITIES[1];

function getCategory(cfg, key) {
  return cfg.tickets.categories.find((c) => c.key === key) || null;
}

/** Roles que pueden VER una categoría. */
function viewRolesFor(cfg, cat, guild) {
  const g = cfg.general;
  let roles;
  if (cat.access === 'fundacion') roles = [...g.fundacionRoles];
  else if (cat.access === 'custom') roles = [...g.fundacionRoles, ...cat.viewRoles];
  else roles = [...g.fundacionRoles, ...g.adminRoles, ...g.staffRoles, ...cat.viewRoles];
  return [...new Set(roles)].filter((r) => guild.roles.cache.has(r));
}

/** Roles que pueden RECLAMAR una categoría. */
function claimRolesFor(cfg, cat, guild) {
  if (cat.access === 'fundacion') return cfg.general.fundacionRoles.filter((r) => guild.roles.cache.has(r));
  if (cat.claimRoles.length) return [...new Set([...cfg.general.fundacionRoles, ...cat.claimRoles])].filter((r) => guild.roles.cache.has(r));
  return viewRolesFor(cfg, cat, guild);
}

function isTicketStaff(member, cfg, cat) {
  if (isOwner(member)) return true;
  const roles = viewRolesFor(cfg, cat, member.guild);
  if (roles.length) return hasAnyRole(member, roles);
  return hasAdminPerm(member);
}

function canClaim(member, cfg, cat) {
  if (isOwner(member)) return true;
  const roles = claimRolesFor(cfg, cat, member.guild);
  if (roles.length) return hasAnyRole(member, roles);
  return hasAdminPerm(member);
}

async function getTicketByChannel(channelId) {
  return (await db.get("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", channelId)) || null;
}

async function getTicket(id) {
  return (await db.get('SELECT * FROM tickets WHERE id = ?', id)) || null;
}

function channelName(cfg, cat, number, priority) {
  const base = `${slugify(cat.name) || cat.key}-${String(number).padStart(4, '0')}`;
  return cfg.tickets.priorityInName ? `${prio(priority).emoji}・${base}` : base;
}

// ───────────────────────── PANEL ─────────────────────────
function panelPayload(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.tickets;
  const vars = userVars(null, guild, cfg);
  const cats = c.categories.slice(0, 25);
  const embed = makeEmbed(cfg, {
    title: fill(c.panelTitle, vars),
    description: `${fill(c.panelDescription, vars)}\n\n${cats.map((cat) => `${cat.emoji || '🎫'} **${cat.name}**${cat.description ? ` — ${cat.description}` : ''}`).join('\n')}`,
    color: c.panelColor,
    image: c.panelImage,
    thumbnail: guild.iconURL({ size: 256 }),
  });
  let components = [];
  if (!cats.length) components = [];
  else if (c.panelStyle === 'buttons') {
    const buttons = cats.map((cat) => button(`ticket:openbtn:${cat.key}`, cat.name.slice(0, 80), ButtonStyle.Secondary, safeEmoji(cat.emoji)));
    for (let i = 0; i < buttons.length; i += 5) components.push(row(...buttons.slice(i, i + 5)));
  } else {
    const select = new StringSelectMenuBuilder()
      .setCustomId('ticket:open')
      .setPlaceholder('📂 Selecciona la categoría de tu ticket')
      .addOptions(cats.map((cat) => {
        const opt = { label: cat.name.slice(0, 100), value: cat.key, description: (cat.description || 'Abrir un ticket').slice(0, 100) };
        const em = safeEmoji(cat.emoji);
        if (em) opt.emoji = em;
        return opt;
      }));
    components = [row(select)];
  }
  return { embeds: [embed], components };
}

async function publishPanel(guild, channelId) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, channelId || cfg.tickets.panelChannel);
  if (!channel) throw new Error('No hay canal del panel de tickets configurado o el bot no puede verlo.');
  await channel.send(await withBanner(guild, panelPayload(guild), { kind: 'tickets', subtitle: 'Elige una categoría y abre tu ticket' }));
  return channel;
}

// ───────────────────────── MENSAJE DE CONTROL ─────────────────────────
function controlPayload(cfg, ticket, guild) {
  const cat = getCategory(cfg, ticket.category) || { name: ticket.category, emoji: '🎫', claimable: true, welcomeMessage: '' };
  const p = prio(ticket.priority);
  const vars = { ...userVars(null, guild, cfg), user: `<@${ticket.user_id}>`, category: cat.name };
  const embed = makeEmbed(cfg, {
    title: `${cat.emoji || '🎫'} Ticket de ${cat.name} · #${String(ticket.number).padStart(4, '0')}`,
    description: fill(cat.welcomeMessage, vars),
    color: cfg.tickets.panelColor,
    fields: [
      { name: '👤 Usuario', value: `<@${ticket.user_id}>`, inline: true },
      { name: '📂 Categoría', value: `${cat.emoji || ''} ${cat.name}`, inline: true },
      { name: '🚦 Prioridad', value: `${p.emoji} ${p.label}`, inline: true },
      { name: '🙋 Estado', value: !cat.claimable ? '🔒 No reclamable' : ticket.claimed_by ? `✅ Reclamado por <@${ticket.claimed_by}>` : '⏳ Sin reclamar', inline: true },
      { name: '📅 Abierto', value: ts(ticket.created_at, 'R'), inline: true },
      ...(cat.access === 'fundacion' ? [{ name: '👑 Acceso', value: 'Solo Fundación', inline: true }] : []),
      ...(ticket.reason ? [{ name: '📝 Motivo', value: truncate(ticket.reason, 1024) }] : []),
    ],
  });
  const buttons = [];
  if (cat.claimable) {
    buttons.push(ticket.claimed_by
      ? button('ticket:unclaim', 'Liberar', ButtonStyle.Secondary, '↩️')
      : button('ticket:claim', 'Reclamar', ButtonStyle.Success, '🙋'));
  }
  buttons.push(button('ticket:close', 'Cerrar', ButtonStyle.Danger, '🔒'));
  const select = new StringSelectMenuBuilder()
    .setCustomId('ticket:priority')
    .setPlaceholder('🚦 Cambiar prioridad (solo staff)')
    .addOptions(PRIORITIES.map((pr) => ({ label: `Prioridad ${pr.label}`, value: pr.value, emoji: pr.emoji, default: pr.value === ticket.priority })));
  return { embeds: [embed], components: [row(...buttons), row(select)] };
}

async function refreshControl(channel, ticket) {
  const cfg = getConfig(channel.guild.id);
  if (!ticket.control_message_id) return;
  const msg = await channel.messages.fetch(ticket.control_message_id).catch(() => null);
  if (msg) await msg.edit(controlPayload(cfg, ticket, channel.guild)).catch(() => {});
}

// ───────────────────────── ABRIR ─────────────────────────
async function startOpen(interaction, key) {
  const cfg = getConfig(interaction.guildId);
  if (!cfg.tickets.enabled) return reply.error(interaction, 'Los tickets están desactivados.');
  const cat = getCategory(cfg, key);
  if (!cat) return reply.error(interaction, 'Esa categoría ya no existe. Avisa al staff para que actualice el panel.');
  const open = (await db.all("SELECT channel_id FROM tickets WHERE guild_id = ? AND user_id = ? AND status = 'open'", interaction.guildId, interaction.user.id))
    .filter((t) => interaction.guild.channels.cache.has(t.channel_id));
  if (open.length >= cfg.tickets.maxOpenPerUser) {
    return reply.error(interaction, `Ya tienes **${open.length}** ticket(s) abierto(s): ${open.map((t) => `<#${t.channel_id}>`).join(', ')}.\nCierra alguno antes de abrir otro.`);
  }
  if (cfg.tickets.askReason) {
    return interaction.showModal(buildModal(`ticket:modal:${cat.key}`, `${cat.name}`.slice(0, 45), [
      { id: 'reason', label: 'Explica brevemente tu motivo', style: 'paragraph', placeholder: 'Cuéntanos qué necesitas...', min: 5, max: 1000 },
    ]));
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  return createTicket(interaction, cat, null);
}

async function createTicket(interaction, cat, reason) {
  const { guild, user } = interaction;
  const cfg = getConfig(guild.id);
  const me = guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) return reply.error(interaction, 'No tengo permiso de **Gestionar canales** para crear tickets.');

  const number = await nextCounter(guild.id, 'ticketCounter');
  const viewRoles = viewRolesFor(cfg, cat, guild);
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: user.id, allow: STAFF_PERMS },
    { id: me.id, allow: [...STAFF_PERMS, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages] },
    ...viewRoles.map((r) => ({ id: r, allow: STAFF_PERMS })),
  ];
  let parent = cat.parentId ? guild.channels.cache.get(cat.parentId) : null;
  if (parent && parent.type !== ChannelType.GuildCategory) parent = null;

  let channel;
  try {
    channel = await guild.channels.create({
      name: channelName(cfg, cat, number, 'media'),
      type: ChannelType.GuildText,
      parent: parent?.id,
      topic: `Ticket de ${cat.name} · ${user.tag} (${user.id})`,
      permissionOverwrites: overwrites,
      reason: `Ticket #${number} de ${user.tag}`,
    });
  } catch (err) {
    console.error('[tickets] crear', err);
    return reply.error(interaction, `No pude crear el canal del ticket: \`${err.message}\``);
  }

  const info = (await db.run(`INSERT INTO tickets (guild_id, channel_id, user_id, category, number, priority, reason, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'media', ?, 'open', ?) RETURNING id`, guild.id, channel.id, user.id, cat.key, number, reason, Date.now()));
  const ticket = await getTicket(info.lastId);

  const pingRoles = cat.mentionRoles ? (cat.access === 'staff' && !cat.viewRoles.length
    ? [...cfg.general.staffRoles, ...cfg.general.adminRoles].filter((r) => guild.roles.cache.has(r))
    : viewRoles) : [];
  const content = `<@${user.id}>${pingRoles.length ? ` · ${pingRoles.map((r) => `<@&${r}>`).join(' ')}` : ''}`;
  const msg = await channel.send({ content, ...controlPayload(cfg, ticket, guild), allowedMentions: { users: [user.id], roles: pingRoles } });
  (await db.run('UPDATE tickets SET control_message_id = ? WHERE id = ?', msg.id, ticket.id));
  await msg.pin().catch(() => {});

  await sendLog(guild, cfg.tickets.logChannel, {
    embeds: [makeEmbed(cfg, {
      title: '🎫 Ticket abierto',
      color: '#22C55E',
      fields: [
        { name: 'Ticket', value: `<#${channel.id}> (#${number})`, inline: true },
        { name: 'Usuario', value: `<@${user.id}>`, inline: true },
        { name: 'Categoría', value: `${cat.emoji || ''} ${cat.name}`, inline: true },
        ...(reason ? [{ name: 'Motivo', value: truncate(reason, 1024) }] : []),
      ],
    })],
  });
  return reply.success(interaction, `Tu ticket se ha creado: <#${channel.id}>`);
}

// ───────────────────────── RECLAMAR / PRIORIDAD ─────────────────────────
async function setClaim(channel, ticket, member, claim) {
  const cfg = getConfig(channel.guild.id);
  const cat = getCategory(cfg, ticket.category);
  (await db.run('UPDATE tickets SET claimed_by = ? WHERE id = ?', claim ? member.id : null, ticket.id));
  const updated = await getTicket(ticket.id);
  if (cfg.tickets.claimLocksOthers && cat) {
    const roles = viewRolesFor(cfg, cat, channel.guild);
    for (const r of roles) await channel.permissionOverwrites.edit(r, { SendMessages: claim ? false : true }).catch(() => {});
    if (claim) await channel.permissionOverwrites.edit(member.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true }).catch(() => {});
    else if (ticket.claimed_by) await channel.permissionOverwrites.delete(ticket.claimed_by).catch(() => {});
  }
  await refreshControl(channel, updated);
  return updated;
}

async function setPriority(channel, ticket, priority) {
  const cfg = getConfig(channel.guild.id);
  const cat = getCategory(cfg, ticket.category);
  (await db.run('UPDATE tickets SET priority = ? WHERE id = ?', priority, ticket.id));
  const updated = await getTicket(ticket.id);
  await refreshControl(channel, updated);
  if (cfg.tickets.priorityInName && cat) {
    // Discord limita los renombrados (2 cada 10 min): no se espera para no bloquear
    channel.setName(channelName(cfg, cat, ticket.number, priority)).catch(() => {});
  }
  return updated;
}

// ───────────────────────── CERRAR ─────────────────────────
async function closeTicket(channel, ticket, closer, reason) {
  // Bloqueo en la base de datos: evita cerrar dos veces si dos personas pulsan a la vez
  if (!(await db.lock(`ticketclose:${ticket.id}`, 60_000))) return;
  {
    const cfg = getConfig(channel.guild.id);
    const cat = getCategory(cfg, ticket.category);
    (await db.run("UPDATE tickets SET status = 'closed', closed_at = ?, closed_by = ?, close_reason = ? WHERE id = ?", Date.now(), closer.id, reason || null, ticket.id));
    const p = prio(ticket.priority);
    const summary = makeEmbed(cfg, {
      title: `🔒 Ticket cerrado · #${String(ticket.number).padStart(4, '0')}`,
      color: '#EF4444',
      fields: [
        { name: '👤 Abierto por', value: `<@${ticket.user_id}>`, inline: true },
        { name: '🔒 Cerrado por', value: `<@${closer.id}>`, inline: true },
        { name: '🙋 Reclamado por', value: ticket.claimed_by ? `<@${ticket.claimed_by}>` : 'Nadie', inline: true },
        { name: '📂 Categoría', value: cat ? `${cat.emoji || ''} ${cat.name}` : ticket.category, inline: true },
        { name: '🚦 Prioridad', value: `${p.emoji} ${p.label}`, inline: true },
        { name: '⏱️ Duración', value: formatDuration(Date.now() - ticket.created_at), inline: true },
        ...(ticket.reason ? [{ name: '📝 Motivo de apertura', value: truncate(ticket.reason, 1024) }] : []),
        { name: '📄 Motivo de cierre', value: reason || 'Sin especificar' },
      ],
    });

    let transcript = null;
    if (cfg.tickets.transcripts) {
      transcript = await createTranscript(channel, {
        timezone: cfg.general.timezone,
        meta: {
          Ticket: `#${ticket.number}`,
          Categoría: cat?.name || ticket.category,
          Usuario: (await channel.guild.client.users.fetch(ticket.user_id).catch(() => null))?.tag || ticket.user_id,
          Prioridad: p.label,
          'Cerrado por': closer.tag || closer.username,
          Motivo: reason || 'Sin especificar',
        },
      }).catch((e) => {
        console.error('[tickets] transcripción', e?.message);
        return null;
      });
    }
    const fileName = `ticket-${String(ticket.number).padStart(4, '0')}.html`;
    await sendLog(channel.guild, cfg.tickets.logChannel, {
      embeds: [summary],
      files: transcript ? [new AttachmentBuilder(transcript.buffer, { name: fileName })] : [],
    });
    if (cfg.tickets.dmTranscript) {
      const user = await channel.guild.client.users.fetch(ticket.user_id).catch(() => null);
      if (user) {
        await dm(user, {
          embeds: [summary.setDescription(`Tu ticket en **${channel.guild.name}** se ha cerrado. ¡Gracias por contactar con nosotros! 💙\nSi te atendieron bien puedes valorar al staff con \`/valorar-staff\`.`)],
          files: transcript ? [new AttachmentBuilder(transcript.buffer, { name: fileName })] : [],
        });
      }
    }
    await new Promise((r) => { setTimeout(r, 5000); });
    await channel.delete(`Ticket cerrado por ${closer.tag || closer.username}`).catch(() => {});
  }
}

// ───────────────────────── INTERACCIONES ─────────────────────────
async function handle(interaction, action, args) {
  const cfg = getConfig(interaction.guildId);

  if (action === 'open' && interaction.isStringSelectMenu()) {
    const key = interaction.values[0];
    return startOpen(interaction, key);
  }
  if (action === 'openbtn') return startOpen(interaction, args[0]);
  if (action === 'modal') {
    const cat = getCategory(cfg, args[0]);
    if (!cat) return reply.error(interaction, 'Esa categoría ya no existe.');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    // Restablece el menú del panel para que se pueda volver a elegir la misma opción
    if (interaction.message?.editable) interaction.message.edit({ components: interaction.message.components }).catch(() => {});
    return createTicket(interaction, cat, getModalValue(interaction, 'reason'));
  }

  const ticket = await getTicketByChannel(interaction.channelId);
  if (!ticket) return reply.error(interaction, 'Este canal no es un ticket abierto.');
  const cat = getCategory(cfg, ticket.category) || { claimable: true, access: 'staff', viewRoles: [], claimRoles: [] };
  const member = interaction.member;
  const staff = isTicketStaff(member, cfg, cat);

  if (action === 'claim') {
    if (!cat.claimable) return reply.error(interaction, 'Los tickets de esta categoría **no se pueden reclamar**.');
    if (!canClaim(member, cfg, cat)) {
      return reply.error(interaction, cat.access === 'fundacion' ? 'Solo **Fundación** puede reclamar este ticket.' : 'No tienes permiso para reclamar este ticket.');
    }
    if (ticket.user_id === member.id) return reply.error(interaction, 'No puedes reclamar tu propio ticket.');
    if (ticket.claimed_by) return reply.error(interaction, `Este ticket ya lo ha reclamado <@${ticket.claimed_by}>.`);
    await interaction.deferUpdate();
    await setClaim(interaction.channel, ticket, member, true);
    return interaction.channel.send({ embeds: [makeEmbed(cfg, { description: `🙋 <@${member.id}> ha **reclamado** este ticket y te atenderá.`, color: '#22C55E', footer: false })] });
  }

  if (action === 'unclaim') {
    if (ticket.claimed_by !== member.id && !canClaim(member, cfg, cat)) return reply.error(interaction, 'Solo quien reclamó el ticket puede liberarlo.');
    if (ticket.claimed_by !== member.id && !hasAdminPerm(member) && !hasAnyRole(member, cfg.general.fundacionRoles)) return reply.error(interaction, 'Solo quien reclamó el ticket (o Fundación) puede liberarlo.');
    await interaction.deferUpdate();
    await setClaim(interaction.channel, ticket, member, false);
    return interaction.channel.send({ embeds: [makeEmbed(cfg, { description: `↩️ <@${member.id}> ha **liberado** el ticket.`, color: '#F59E0B', footer: false })] });
  }

  if (action === 'priority') {
    if (!staff) return reply.error(interaction, 'Solo el staff puede cambiar la prioridad.');
    const value = interaction.values[0];
    if (value === ticket.priority) return interaction.deferUpdate();
    await interaction.deferUpdate();
    await setPriority(interaction.channel, ticket, value);
    const p = prio(value);
    return interaction.channel.send({ embeds: [makeEmbed(cfg, { description: `🚦 <@${member.id}> ha cambiado la prioridad a **${p.emoji} ${p.label}**.`, color: '#3B82F6', footer: false })] });
  }

  if (action === 'close') {
    if (!staff && ticket.user_id !== member.id) return reply.error(interaction, 'No puedes cerrar este ticket.');
    return interaction.reply({
      embeds: [makeEmbed(cfg, { description: '❓ ¿Seguro que quieres **cerrar** este ticket? Se guardará la transcripción y el canal se borrará.', color: '#F59E0B', footer: false })],
      components: [row(
        button('ticket:closeconfirm', 'Sí, cerrar', ButtonStyle.Danger, '🔒'),
        button('ticket:closereason', 'Cerrar con motivo', ButtonStyle.Secondary, '📝'),
        button('ticket:closecancel', 'Cancelar', ButtonStyle.Secondary),
      )],
    });
  }
  if (action === 'closecancel') {
    return interaction.message.delete().catch(() => interaction.deferUpdate());
  }
  if (action === 'closereason') {
    if (!staff && ticket.user_id !== member.id) return reply.error(interaction, 'No puedes cerrar este ticket.');
    return interaction.showModal(buildModal('ticket:closemodal', 'Cerrar ticket', [
      { id: 'reason', label: 'Motivo del cierre', style: 'paragraph', max: 500 },
    ]));
  }
  if (action === 'closeconfirm' || action === 'closemodal') {
    if (!staff && ticket.user_id !== member.id) return reply.error(interaction, 'No puedes cerrar este ticket.');
    const reason = action === 'closemodal' ? getModalValue(interaction, 'reason') : null;
    await interaction.reply({ embeds: [makeEmbed(cfg, { description: '🔒 Cerrando el ticket y guardando la transcripción... El canal se borrará en unos segundos.', color: '#EF4444', footer: false })] });
    return closeTicket(interaction.channel, ticket, interaction.user, reason);
  }
  return null;
}

async function onChannelDelete(channel) {
  (await db.run("UPDATE tickets SET status = 'closed', closed_at = COALESCE(closed_at, ?), close_reason = COALESCE(close_reason, 'Canal borrado') WHERE channel_id = ? AND status = 'open'", Date.now(), channel.id));
}

module.exports = {
  publishPanel,
  panelPayload,
  getTicketByChannel,
  getCategory,
  isTicketStaff,
  canClaim,
  setClaim,
  setPriority,
  closeTicket,
  refreshControl,
  onChannelDelete,
  components: { ticket: handle },
};
