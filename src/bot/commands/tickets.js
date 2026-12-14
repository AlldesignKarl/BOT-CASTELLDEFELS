const { SlashCommandBuilder, ChannelType, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { PRIORITIES } = require('../../config/schema');
const { reply, makeEmbed } = require('../utils/embeds');
const { isAdmin } = require('../utils/permissions');
const tickets = require('../modules/tickets');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

module.exports = [
  {
    category: 'Tickets',
    data: new SlashCommandBuilder()
      .setName('ticket')
      .setDescription('Sistema de tickets')
      .addSubcommand((s) => s.setName('panel').setDescription('Publica el panel para abrir tickets')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, el configurado)').addChannelTypes(...TEXT_CHANNELS)))
      .addSubcommand((s) => s.setName('cerrar').setDescription('Cierra este ticket')
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo del cierre').setMaxLength(500)))
      .addSubcommand((s) => s.setName('reclamar').setDescription('Reclama este ticket'))
      .addSubcommand((s) => s.setName('liberar').setDescription('Libera este ticket para que otro lo reclame'))
      .addSubcommand((s) => s.setName('transferir').setDescription('Transfiere el ticket a otro miembro del staff')
        .addUserOption((o) => o.setName('staff').setDescription('Nuevo responsable').setRequired(true)))
      .addSubcommand((s) => s.setName('prioridad').setDescription('Cambia la prioridad del ticket')
        .addStringOption((o) => o.setName('nivel').setDescription('Prioridad').setRequired(true)
          .addChoices(...PRIORITIES.map((p) => ({ name: `${p.emoji} ${p.label}`, value: p.value })))))
      .addSubcommand((s) => s.setName('agregar').setDescription('Añade a un usuario al ticket')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
      .addSubcommand((s) => s.setName('quitar').setDescription('Quita a un usuario del ticket')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
      .addSubcommand((s) => s.setName('renombrar').setDescription('Cambia el nombre del canal del ticket')
        .addStringOption((o) => o.setName('nombre').setDescription('Nuevo nombre').setRequired(true).setMaxLength(90))),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      const { member, channel } = interaction;

      if (sub === 'panel') {
        if (!isAdmin(member, cfg)) return reply.error(interaction, 'Solo Administración puede publicar el panel de tickets.');
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          const ch = await tickets.publishPanel(interaction.guild, interaction.options.getChannel('canal')?.id);
          return reply.success(interaction, `Panel de tickets publicado en <#${ch.id}>.`);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }

      const ticket = await tickets.getTicketByChannel(channel.id);
      if (!ticket) return reply.error(interaction, 'Este comando solo funciona dentro de un ticket abierto.');
      const cat = tickets.getCategory(cfg, ticket.category) || { claimable: true, access: 'staff', viewRoles: [], claimRoles: [] };
      const isStaff = tickets.isTicketStaff(member, cfg, cat);

      if (sub === 'cerrar') {
        if (!isStaff && ticket.user_id !== member.id) return reply.error(interaction, 'No puedes cerrar este ticket.');
        await interaction.reply({ embeds: [makeEmbed(cfg, { description: '🔒 Cerrando el ticket y guardando la transcripción...', color: '#EF4444', footer: false })] });
        return tickets.closeTicket(channel, ticket, interaction.user, interaction.options.getString('motivo'));
      }

      if (!isStaff) return reply.error(interaction, 'Solo el staff de esta categoría puede usar este comando.');

      if (sub === 'reclamar') {
        if (!cat.claimable) return reply.error(interaction, 'Los tickets de esta categoría no se pueden reclamar.');
        if (!tickets.canClaim(member, cfg, cat)) return reply.error(interaction, cat.access === 'fundacion' ? 'Solo **Fundación** puede reclamar este ticket.' : 'No puedes reclamar este ticket.');
        if (ticket.claimed_by) return reply.error(interaction, `Ya lo ha reclamado <@${ticket.claimed_by}>.`);
        if (ticket.user_id === member.id) return reply.error(interaction, 'No puedes reclamar tu propio ticket.');
        await tickets.setClaim(channel, ticket, member, true);
        return interaction.reply({ embeds: [makeEmbed(cfg, { description: `🙋 <@${member.id}> ha **reclamado** este ticket.`, color: '#22C55E', footer: false })] });
      }
      if (sub === 'liberar') {
        if (!ticket.claimed_by) return reply.error(interaction, 'Este ticket no está reclamado.');
        if (ticket.claimed_by !== member.id && !isAdmin(member, cfg)) return reply.error(interaction, 'Solo quien lo reclamó (o Administración) puede liberarlo.');
        await tickets.setClaim(channel, ticket, member, false);
        return interaction.reply({ embeds: [makeEmbed(cfg, { description: `↩️ <@${member.id}> ha **liberado** el ticket.`, color: '#F59E0B', footer: false })] });
      }
      if (sub === 'transferir') {
        const target = interaction.options.getMember('staff');
        if (!target || !tickets.canClaim(target, cfg, cat)) return reply.error(interaction, 'Ese usuario no puede hacerse cargo de este ticket.');
        if (ticket.claimed_by && ticket.claimed_by !== member.id && !isAdmin(member, cfg)) return reply.error(interaction, 'Solo quien lo reclamó (o Administración) puede transferirlo.');
        if (ticket.claimed_by) await tickets.setClaim(channel, ticket, member, false);
        await tickets.setClaim(channel, await tickets.getTicketByChannel(channel.id), target, true);
        return interaction.reply({ content: `<@${target.id}>`, embeds: [makeEmbed(cfg, { description: `🔁 <@${member.id}> ha **transferido** el ticket a <@${target.id}>.`, color: '#3B82F6', footer: false })] });
      }
      if (sub === 'prioridad') {
        const value = interaction.options.getString('nivel');
        await tickets.setPriority(channel, ticket, value);
        const p = PRIORITIES.find((x) => x.value === value);
        return interaction.reply({ embeds: [makeEmbed(cfg, { description: `🚦 Prioridad cambiada a **${p.emoji} ${p.label}**.`, color: '#3B82F6', footer: false })] });
      }
      if (sub === 'agregar' || sub === 'quitar') {
        const user = interaction.options.getUser('usuario');
        if (user.id === ticket.user_id && sub === 'quitar') return reply.error(interaction, 'No puedes quitar al creador del ticket.');
        if (sub === 'agregar') {
          await channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
          return interaction.reply({ embeds: [makeEmbed(cfg, { description: `➕ <@${user.id}> ha sido **añadido** al ticket.`, color: '#22C55E', footer: false })] });
        }
        await channel.permissionOverwrites.delete(user.id).catch(() => {});
        return interaction.reply({ embeds: [makeEmbed(cfg, { description: `➖ <@${user.id}> ha sido **quitado** del ticket.`, color: '#EF4444', footer: false })] });
      }
      if (sub === 'renombrar') {
        if (!interaction.guild.members.me.permissionsIn(channel).has(PermissionFlagsBits.ManageChannels)) return reply.error(interaction, 'No tengo permiso para renombrar este canal.');
        const name = interaction.options.getString('nombre');
        channel.setName(name).catch(() => {});
        return reply.success(interaction, `El canal se renombrará a **${name}** (Discord puede tardar si se renombra muy seguido).`);
      }
      return null;
    },
  },
];
