const { SlashCommandBuilder, ChannelType, MessageFlags } = require('discord.js');
const { reply, makeEmbed, truncate } = require('../utils/embeds');
const { parseUserId } = require('../utils/helpers');
const { canUse, outranks, isStaff } = require('../utils/permissions');
const { parseDuration, formatDuration, ts } = require('../utils/time');
const mod = require('../modules/moderation');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

function warnText(warnings) {
  return warnings.length ? `\n\n⚠️ ${warnings.join('\n⚠️ ')}` : '';
}

module.exports = [
  // ───────────────────────── /sancion ─────────────────────────
  {
    category: 'Moderación',
    data: new SlashCommandBuilder()
      .setName('sancion')
      .setDescription('Sistema de sanciones (normales y administrativas)')
      .addSubcommand((s) => s.setName('aplicar').setDescription('Sanciona a un usuario')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario a sancionar').setRequired(true))
        .addStringOption((o) => o.setName('tipo').setDescription('Tipo de sanción').setRequired(true).setAutocomplete(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo de la sanción').setRequired(true).setMaxLength(1000))
        .addStringOption((o) => o.setName('duracion').setDescription('Ej: 30m, 12h, 7d, 1w · vacío = por defecto del tipo · "perm" = permanente'))
        .addAttachmentOption((o) => o.setName('pruebas').setDescription('Captura o clip de prueba'))
        .addStringOption((o) => o.setName('enlace_pruebas').setDescription('Enlace a las pruebas (YouTube, Medal...)')))
      .addSubcommand((s) => s.setName('quitar').setDescription('Retira una sanción activa')
        .addIntegerOption((o) => o.setName('id').setDescription('Elige la sanción (busca por número, tipo o motivo)').setRequired(true).setMinValue(1).setAutocomplete(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(500)))
      .addSubcommand((s) => s.setName('historial').setDescription('Historial de sanciones de un usuario')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
      .addSubcommand((s) => s.setName('ver').setDescription('Detalles de una sanción')
        .addIntegerOption((o) => o.setName('id').setDescription('Elige la sanción (busca por número, tipo o motivo)').setRequired(true).setMinValue(1).setAutocomplete(true)))
      .addSubcommand((s) => s.setName('mias').setDescription('Consulta tus propias sanciones'))
      .addSubcommand((s) => s.setName('info').setDescription('Publica la información del sistema de sanciones')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, el configurado)').addChannelTypes(...TEXT_CHANNELS))),
    async autocomplete(interaction, { cfg }) {
      if (interaction.options.getFocused(true).name === 'id') {
        if (!canUse(interaction.member, cfg, cfg.sanctions.allowedRoles, 'staff')) return interaction.respond([]);
        return require('../utils/idPicker').suggestIds(interaction, interaction.options.getSubcommand() === 'quitar' ? 'sanctionActive' : 'sanctionAll');
      }
      const focused = interaction.options.getFocused().toLowerCase();
      const types = cfg.sanctions.types.filter((t) => mod.canSanction(interaction.member, cfg, t));
      return interaction.respond(types
        .filter((t) => t.name.toLowerCase().includes(focused) || t.key.includes(focused))
        .slice(0, 25)
        .map((t) => ({ name: `${t.emoji || ''} ${t.name}${t.category === 'administrativa' ? ' (administrativa)' : ''}${t.defaultDuration ? ` · ${t.defaultDuration}` : ''}`.trim().slice(0, 100), value: t.key })));
    },
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      const { guild, member } = interaction;

      if (sub === 'mias') {
        const list = await mod.listSanctions(guild.id, interaction.user.id, { limit: 15 });
        const embed = makeEmbed(cfg, {
          title: '📋 Tus sanciones',
          color: cfg.sanctions.infoColor,
          description: list.length ? list.map((s) => `**#${s.id}** · ${s.type_name} · ${s.active ? '🟢 Activa' : '⚪ Inactiva'}\n> ${truncate(s.reason, 150)}\n> ${ts(s.created_at, 'd')}${s.expires_at && s.active ? ` · termina ${ts(s.expires_at, 'R')}` : ''}`).join('\n\n') : '✅ No tienes ninguna sanción. ¡Sigue así!',
        });
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      }

      if (sub === 'info') {
        if (!canUse(member, cfg, cfg.sanctions.allowedRoles, 'admin')) return reply.error(interaction, 'No tienes permiso.');
        try {
          const ch = await mod.publishSanctionsInfo(guild, interaction.options.getChannel('canal')?.id);
          return reply.success(interaction, `Información de sanciones publicada en <#${ch.id}>.`);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }

      if (!canUse(member, cfg, cfg.sanctions.allowedRoles, 'staff')) return reply.error(interaction, 'No tienes permiso para gestionar sanciones.');

      if (sub === 'aplicar') {
        const user = interaction.options.getUser('usuario');
        const target = interaction.options.getMember('usuario');
        const type = mod.getType(cfg, interaction.options.getString('tipo'));
        if (!type) return reply.error(interaction, 'Ese tipo de sanción no existe. Elige uno de la lista.');
        if (!mod.canSanction(member, cfg, type)) return reply.error(interaction, 'Las sanciones **administrativas** solo las puede poner Administración.');
        if (user.id === interaction.user.id) return reply.error(interaction, 'No puedes sancionarte a ti mismo/a.');
        if (user.bot) return reply.error(interaction, 'No puedes sancionar a un bot.');
        if (target && !outranks(member, target)) return reply.error(interaction, 'No puedes sancionar a alguien con un rol igual o superior al tuyo.');
        if (target && isStaff(target, cfg) && type.category !== 'administrativa' && !canUse(member, cfg, [], 'admin')) {
          return reply.error(interaction, 'Para sancionar a un miembro del staff usa una sanción administrativa (solo Administración).');
        }
        const rawDuration = interaction.options.getString('duracion') ?? type.defaultDuration;
        const durationMs = parseDuration(rawDuration);
        if (Number.isNaN(durationMs)) return reply.error(interaction, 'Duración no válida. Ejemplos: `30m`, `12h`, `7d`, `1w`, `perm`.');
        const file = interaction.options.getAttachment('pruebas');
        const link = interaction.options.getString('enlace_pruebas');
        const evidence = [file?.url, link].filter(Boolean).join('\n') || null;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          const { record, warnings } = await mod.applySanction({
            guild, moderator: interaction.user, target: { user, member: target }, type,
            reason: interaction.options.getString('motivo'), durationMs, evidence,
          });
          const embed = mod.sanctionEmbed(cfg, record, { title: `${type.emoji || '⚠️'} Sanción #${record.id} aplicada` });
          return interaction.editReply({ content: warnText(warnings).trim() || undefined, embeds: [embed] });
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }

      if (sub === 'quitar') {
        const s = await mod.getSanction(guild.id, interaction.options.getInteger('id'));
        if (!s) return reply.error(interaction, 'No existe ninguna sanción con ese ID.');
        if (s.type === 'ban') return reply.error(interaction, 'Para retirar un baneo usa `/desbanear`.');
        if (s.category === 'administrativa' && !mod.canSanction(member, cfg, { category: 'administrativa' })) return reply.error(interaction, 'Solo Administración puede retirar sanciones administrativas.');
        try {
          const updated = await mod.revokeSanction(guild, s.id, interaction.user, interaction.options.getString('motivo') || 'Retirada por el staff');
          return interaction.reply({ embeds: [mod.sanctionEmbed(cfg, updated, { title: `✅ Sanción #${s.id} retirada` })], flags: MessageFlags.Ephemeral });
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }

      if (sub === 'historial') {
        const user = interaction.options.getUser('usuario');
        const list = await mod.listSanctions(guild.id, user.id, { limit: 20 });
        const counts = await mod.countSanctions(guild.id, user.id);
        const embed = makeEmbed(cfg, {
          author: { name: user.tag, iconURL: user.displayAvatarURL() },
          title: '📋 Historial de sanciones',
          color: cfg.sanctions.infoColor,
          thumbnail: user.displayAvatarURL({ size: 256 }),
          description: `**Total:** ${counts.total || 0} · **Activas:** ${counts.active || 0}\n\n${list.length ? list.map((s) => `**#${s.id}** · ${s.type_name}${s.category === 'administrativa' ? ' 🔴' : ''} · ${s.active ? '🟢' : '⚪'} · ${ts(s.created_at, 'd')}\n> ${truncate(s.reason, 120)} — <@${s.moderator_id}>${s.duration_ms ? ` · ${formatDuration(s.duration_ms)}` : ''}`).join('\n') : '✅ Sin sanciones.'}`,
        });
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      }

      if (sub === 'ver') {
        const s = await mod.getSanction(guild.id, interaction.options.getInteger('id'));
        if (!s) return reply.error(interaction, 'No existe ninguna sanción con ese ID.');
        const e = mod.sanctionEmbed(cfg, s);
        if (!s.active && s.removed_by) e.addFields({ name: '🔓 Retirada por', value: s.removed_by === 'sistema' ? 'Sistema' : `<@${s.removed_by}>`, inline: true });
        return interaction.reply({ embeds: [e], flags: MessageFlags.Ephemeral });
      }
      return null;
    },
  },

  // ───────────────────────── /ban ─────────────────────────
  {
    category: 'Moderación',
    data: new SlashCommandBuilder()
      .setName('ban')
      .setDescription('Banea a un usuario (permanente o temporal)')
      .addUserOption((o) => o.setName('usuario').setDescription('Usuario (o su ID)').setRequired(true))
      .addStringOption((o) => o.setName('motivo').setDescription('Motivo del baneo').setRequired(true).setMaxLength(500))
      .addStringOption((o) => o.setName('duracion').setDescription('Ej: 7d, 30d · vacío = permanente'))
      .addIntegerOption((o) => o.setName('borrar_mensajes').setDescription('Borrar mensajes de los últimos días')
        .addChoices({ name: 'No borrar', value: 0 }, { name: 'Último día', value: 1 }, { name: 'Últimos 3 días', value: 3 }, { name: 'Últimos 7 días', value: 7 })),
    async execute(interaction, { cfg }) {
      if (!canUse(interaction.member, cfg, cfg.bans.allowedRoles, 'admin')) return reply.error(interaction, 'No tienes permiso para banear.');
      const user = interaction.options.getUser('usuario');
      const target = interaction.options.getMember('usuario');
      if (user.id === interaction.user.id) return reply.error(interaction, 'No puedes banearte a ti mismo/a.');
      if (user.id === interaction.client.user.id) return reply.error(interaction, 'No me puedo banear a mí mismo. 😅');
      if (target && !outranks(interaction.member, target)) return reply.error(interaction, 'No puedes banear a alguien con un rol igual o superior al tuyo.');
      const durationMs = parseDuration(interaction.options.getString('duracion'));
      if (Number.isNaN(durationMs)) return reply.error(interaction, 'Duración no válida. Ejemplos: `1d`, `7d`, `30d`.');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const { record, warnings } = await mod.banUser({
          guild: interaction.guild, moderator: interaction.user, user, reason: interaction.options.getString('motivo'),
          durationMs, deleteDays: interaction.options.getInteger('borrar_mensajes') ?? cfg.bans.deleteMessagesDays,
        });
        return interaction.editReply({ content: warnText(warnings).trim() || undefined, embeds: [mod.sanctionEmbed(cfg, record, { title: `⛔ ${user.tag} ha sido baneado/a` })] });
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  {
    category: 'Moderación',
    data: new SlashCommandBuilder()
      .setName('desbanear')
      .setDescription('Retira el baneo a un usuario')
      .addStringOption((o) => o.setName('usuario_id').setDescription('ID del usuario baneado').setRequired(true))
      .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setRequired(true).setMaxLength(500)),
    async execute(interaction, { cfg }) {
      if (!canUse(interaction.member, cfg, cfg.bans.allowedRoles, 'admin')) return reply.error(interaction, 'No tienes permiso para desbanear.');
      const userId = parseUserId(interaction.options.getString('usuario_id'));
      if (!userId) return reply.error(interaction, 'ID de usuario no válido.');
      try {
        const user = await mod.unbanUser({ guild: interaction.guild, moderator: interaction.user, userId, reason: interaction.options.getString('motivo') });
        return reply.success(interaction, `**${user.tag}** ha sido desbaneado/a.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  // ───────────────────────── /blacklist ─────────────────────────
  {
    category: 'Moderación',
    data: new SlashCommandBuilder()
      .setName('blacklist')
      .setDescription('Lista negra del servidor')
      .addSubcommand((s) => s.setName('agregar').setDescription('Añade a un usuario a la blacklist')
        .addStringOption((o) => o.setName('usuario').setDescription('Mención o ID del usuario').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setRequired(true).setMaxLength(500)))
      .addSubcommand((s) => s.setName('quitar').setDescription('Quita a un usuario de la blacklist')
        .addStringOption((o) => o.setName('usuario').setDescription('Mención o ID del usuario').setRequired(true))
        .addBooleanOption((o) => o.setName('desbanear').setDescription('Desbanearlo también')))
      .addSubcommand((s) => s.setName('ver').setDescription('Comprueba si un usuario está en la blacklist')
        .addStringOption((o) => o.setName('usuario').setDescription('Mención o ID del usuario').setRequired(true)))
      .addSubcommand((s) => s.setName('lista').setDescription('Muestra la blacklist completa')),
    async execute(interaction, { cfg }) {
      if (!canUse(interaction.member, cfg, cfg.blacklist.allowedRoles, 'admin')) return reply.error(interaction, 'No tienes permiso para gestionar la blacklist.');
      const sub = interaction.options.getSubcommand();
      const { guild } = interaction;

      if (sub === 'lista') {
        const list = await mod.listBlacklist(guild.id);
        const text = list.length ? list.slice(0, 40).map((e) => `• **${e.username || 'Desconocido'}** (\`${e.user_id}\`) — ${truncate(e.reason, 80)}`).join('\n') : 'La blacklist está vacía.';
        return interaction.reply({ embeds: [makeEmbed(cfg, { title: `🚫 Blacklist (${list.length})`, description: `${text}${list.length > 40 ? `\n*…y ${list.length - 40} más (ver en el panel web)*` : ''}`, color: '#111827' })], flags: MessageFlags.Ephemeral });
      }

      const userId = parseUserId(interaction.options.getString('usuario'));
      if (!userId) return reply.error(interaction, 'Usuario no válido. Usa una mención o un ID.');

      if (sub === 'ver') {
        const e = await mod.isBlacklisted(guild.id, userId);
        if (!e) return reply.info(interaction, `\`${userId}\` **no** está en la blacklist.`);
        return interaction.reply({ embeds: [makeEmbed(cfg, { title: '🚫 Usuario en la blacklist', color: '#111827', fields: [{ name: 'Usuario', value: `${e.username || 'Desconocido'} (\`${e.user_id}\`)`, inline: true }, { name: 'Añadido por', value: `<@${e.added_by}>`, inline: true }, { name: 'Fecha', value: ts(e.created_at, 'f'), inline: true }, { name: 'Motivo', value: e.reason }] })], flags: MessageFlags.Ephemeral });
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        if (sub === 'agregar') {
          if (userId === interaction.user.id) return reply.error(interaction, 'No puedes añadirte a ti mismo/a.');
          if (userId === guild.ownerId) return reply.error(interaction, 'No puedes añadir al dueño del servidor.');
          const target = await guild.members.fetch(userId).catch(() => null);
          if (target && !outranks(interaction.member, target)) return reply.error(interaction, 'No puedes añadir a alguien con un rol igual o superior al tuyo.');
          const { user, result } = await mod.addToBlacklist({ guild, moderator: interaction.user, userId, reason: interaction.options.getString('motivo') });
          return reply.success(interaction, `**${user?.tag || userId}** añadido a la blacklist.${result ? ` Acción: **${result}**.` : ''}`);
        }
        if (sub === 'quitar') {
          const { entry, unbanned } = await mod.removeFromBlacklist({ guild, moderator: interaction.user, userId, unban: interaction.options.getBoolean('desbanear') });
          return reply.success(interaction, `**${entry.username || userId}** retirado de la blacklist.${unbanned ? ' También ha sido desbaneado.' : ''}`);
        }
      } catch (err) {
        return reply.error(interaction, err.message);
      }
      return null;
    },
  },
];
