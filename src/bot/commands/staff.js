const { SlashCommandBuilder, ChannelType, MessageFlags } = require('discord.js');
const db = require('../../database');
const { reply, makeEmbed } = require('../utils/embeds');
const { canUse, outranks, memberCanAssignRole } = require('../utils/permissions');
const { parseDate, todayIn, daysBetweenIso, isoToEs } = require('../utils/time');
const staff = require('../modules/staff');
const { withBanner } = require('../utils/premium');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

async function promotionCommand(interaction, cfg, type) {
  if (!canUse(interaction.member, cfg, cfg.promotions.allowedRoles, 'admin')) return reply.error(interaction, `No tienes permiso para hacer ${type === 'ascenso' ? 'ascensos' : 'descensos'}.`);
  const member = interaction.options.getMember('usuario');
  if (!member) return reply.error(interaction, 'Ese usuario no está en el servidor.');
  if (member.id === interaction.user.id) return reply.error(interaction, type === 'ascenso' ? 'No puedes ascenderte a ti mismo/a. 😏' : 'No puedes descenderte a ti mismo/a.');
  if (!outranks(interaction.member, member)) return reply.error(interaction, 'No puedes gestionar a alguien con un rol igual o superior al tuyo.');
  const reason = interaction.options.getString('motivo');
  let newRole;
  let oldRole;
  if (type === 'ascenso') {
    newRole = interaction.options.getRole('rol');
    oldRole = interaction.options.getRole('rol_anterior');
    if (member.roles.cache.has(newRole.id)) return reply.error(interaction, `${member} ya tiene el rol ${newRole}.`);
  } else {
    oldRole = interaction.options.getRole('rol');
    newRole = interaction.options.getRole('rol_nuevo');
    if (!member.roles.cache.has(oldRole.id)) return reply.error(interaction, `${member} no tiene el rol ${oldRole}.`);
  }
  for (const r of [newRole, oldRole].filter(Boolean)) {
    if (!memberCanAssignRole(interaction.member, r, cfg)) return reply.error(interaction, `No puedes gestionar el rol ${r} porque está por encima del tuyo.`);
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const { warnings } = await staff.promote({ guild: interaction.guild, moderator: interaction.member, member, type, newRole, oldRole, reason });
    return reply.success(interaction, `${type === 'ascenso' ? '📈 Ascenso' : '📉 Descenso'} de ${member} realizado.${warnings.length ? `\n⚠️ ${warnings.join('\n⚠️ ')}` : ''}`);
  } catch (err) {
    return reply.error(interaction, err.message);
  }
}

module.exports = [
  {
    category: 'Staff',
    data: new SlashCommandBuilder()
      .setName('valorar-staff')
      .setDescription('Valora la atención de un miembro del staff')
      .addUserOption((o) => o.setName('staff').setDescription('Miembro del staff').setRequired(true))
      .addIntegerOption((o) => o.setName('estrellas').setDescription('Puntuación').setRequired(true)
        .addChoices(
          { name: '⭐ 1 — Muy mala', value: 1 }, { name: '⭐⭐ 2 — Mala', value: 2 }, { name: '⭐⭐⭐ 3 — Normal', value: 3 },
          { name: '⭐⭐⭐⭐ 4 — Buena', value: 4 }, { name: '⭐⭐⭐⭐⭐ 5 — Excelente', value: 5 },
        ))
      .addStringOption((o) => o.setName('comentario').setDescription('Cuéntanos qué tal te atendió').setMaxLength(1000)),
    async execute(interaction) {
      const staffMember = interaction.options.getMember('staff');
      if (!staffMember) return reply.error(interaction, 'Ese usuario no está en el servidor.');
      try {
        const { stats } = await staff.rateStaff({
          guild: interaction.guild, user: interaction.user, staffMember,
          starsCount: interaction.options.getInteger('estrellas'), comment: interaction.options.getString('comentario'),
        });
        return reply.success(interaction, `¡Gracias por tu valoración! ${staffMember} tiene ahora una media de **${stats.avg.toFixed(2)} ⭐**.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  {
    category: 'Staff',
    data: new SlashCommandBuilder()
      .setName('valoraciones')
      .setDescription('Consulta las valoraciones del staff')
      .addSubcommand((s) => s.setName('ver').setDescription('Valoraciones de un miembro del staff')
        .addUserOption((o) => o.setName('staff').setDescription('Miembro del staff').setRequired(true)))
      .addSubcommand((s) => s.setName('ranking').setDescription('Ranking del staff mejor valorado')),
    async execute(interaction, { cfg }) {
      if (interaction.options.getSubcommand() === 'ranking') {
        const list = await staff.ratingRanking(interaction.guildId, 10);
        const medals = ['🥇', '🥈', '🥉'];
        return interaction.reply(await withBanner(interaction.guild, {
          embeds: [makeEmbed(cfg, {
            title: '🏆 Ranking de staff mejor valorado',
            color: cfg.staffRatings.color,
            description: list.length ? list.map((r, i) => `${medals[i] || `**${i + 1}.**`} <@${r.staff_id}> — **${r.avg.toFixed(2)}** ⭐ (${r.count})`).join('\n') : 'Todavía no hay valoraciones.',
          })],
        }, { kind: 'stars', title: 'Staff mejor valorado', subtitle: 'Según las valoraciones de la comunidad', auto: true }));
      }
      const member = interaction.options.getMember('staff');
      if (!member) return reply.error(interaction, 'Ese usuario no está en el servidor.');
      return interaction.reply({ embeds: [staff.ratingStatsEmbed(cfg, member, await staff.ratingStats(interaction.guildId, member.id))] });
    },
  },

  {
    category: 'Staff',
    data: new SlashCommandBuilder()
      .setName('equipo-staff')
      .setDescription('Publica o actualiza el panel de equipos del staff')
      .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, el configurado)').addChannelTypes(...TEXT_CHANNELS)),
    async execute(interaction, { cfg }) {
      if (!canUse(interaction.member, cfg, [], 'admin')) return reply.error(interaction, 'Solo Administración puede publicar el panel del staff.');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const ch = await staff.publishStaffTeams(interaction.guild, interaction.options.getChannel('canal')?.id);
        return reply.success(interaction, `Panel de equipos de staff publicado/actualizado en <#${ch.id}>.${cfg.staffTeams.autoUpdate ? '\nSe actualizará solo cuando cambien los roles.' : ''}`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  {
    category: 'Staff',
    data: new SlashCommandBuilder()
      .setName('ascenso')
      .setDescription('Asciende a un miembro del staff')
      .addUserOption((o) => o.setName('usuario').setDescription('Miembro a ascender').setRequired(true))
      .addRoleOption((o) => o.setName('rol').setDescription('Nuevo rol').setRequired(true))
      .addStringOption((o) => o.setName('motivo').setDescription('Motivo del ascenso').setRequired(true).setMaxLength(500))
      .addRoleOption((o) => o.setName('rol_anterior').setDescription('Rol que se le quita (opcional)')),
    execute: (interaction, { cfg }) => promotionCommand(interaction, cfg, 'ascenso'),
  },

  {
    category: 'Staff',
    data: new SlashCommandBuilder()
      .setName('descenso')
      .setDescription('Desciende a un miembro del staff')
      .addUserOption((o) => o.setName('usuario').setDescription('Miembro a descender').setRequired(true))
      .addRoleOption((o) => o.setName('rol').setDescription('Rol que se le quita').setRequired(true))
      .addStringOption((o) => o.setName('motivo').setDescription('Motivo del descenso').setRequired(true).setMaxLength(500))
      .addRoleOption((o) => o.setName('rol_nuevo').setDescription('Rol inferior que se le da (opcional)')),
    execute: (interaction, { cfg }) => promotionCommand(interaction, cfg, 'descenso'),
  },

  {
    category: 'Staff',
    data: new SlashCommandBuilder()
      .setName('inactividad')
      .setDescription('Solicitudes de inactividad del staff')
      .addSubcommand((s) => s.setName('solicitar').setDescription('Solicita un periodo de inactividad')
        .addStringOption((o) => o.setName('desde').setDescription('Fecha de inicio (dd/mm/aaaa)').setRequired(true))
        .addStringOption((o) => o.setName('hasta').setDescription('Fecha de fin (dd/mm/aaaa)').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setRequired(true).setMaxLength(500)))
      .addSubcommand((s) => s.setName('finalizar').setDescription('Termina tu inactividad antes de tiempo'))
      .addSubcommand((s) => s.setName('lista').setDescription('Inactividades activas y pendientes')),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      const tz = cfg.general.timezone;
      if (sub === 'solicitar') {
        const start = parseDate(interaction.options.getString('desde'));
        const end = parseDate(interaction.options.getString('hasta'));
        if (!start || !end) return reply.error(interaction, 'Fechas no válidas. Usa el formato **dd/mm/aaaa** (ej: 24/12/2026).');
        const today = todayIn(tz);
        if (end < today) return reply.error(interaction, 'La fecha de fin ya ha pasado.');
        if (start > end) return reply.error(interaction, 'La fecha de inicio debe ser anterior a la de fin.');
        const days = daysBetweenIso(start, end) + 1;
        if (days > cfg.inactivity.maxDays) return reply.error(interaction, `El máximo son **${cfg.inactivity.maxDays} días** por solicitud (has pedido ${days}).`);
        try {
          const r = await staff.requestInactivity({ guild: interaction.guild, member: interaction.member, start, end, reason: interaction.options.getString('motivo') });
          return reply.success(interaction, r.status === 'aprobada'
            ? `Inactividad #${r.id} **aprobada** del ${isoToEs(start)} al ${isoToEs(end)} (${days} días).`
            : `Solicitud de inactividad #${r.id} enviada (${days} días). Te avisaremos por privado cuando se revise.`);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }
      if (sub === 'finalizar') {
        const r = (await db.get("SELECT * FROM inactivity WHERE guild_id = ? AND user_id = ? AND status IN ('aprobada','pendiente') ORDER BY id DESC", interaction.guildId, interaction.user.id));
        if (!r) return reply.error(interaction, 'No tienes ninguna inactividad activa o pendiente.');
        await staff.finishInactivity(interaction.guild, r, 'Finalizada por el usuario');
        return reply.success(interaction, '¡Bienvenido/a de vuelta! Tu inactividad ha finalizado. 👋');
      }
      if (!staff.canReviewInactivity(interaction.member, cfg)) return reply.error(interaction, 'No tienes permiso para ver la lista.');
      const rows = (await db.all("SELECT * FROM inactivity WHERE guild_id = ? AND status IN ('aprobada','pendiente') ORDER BY start_date", interaction.guildId));
      return interaction.reply({
        embeds: [makeEmbed(cfg, {
          title: `💤 Inactividades (${rows.length})`,
          color: cfg.inactivity.color,
          description: rows.length ? rows.map((r) => `**#${r.id}** <@${r.user_id}> · ${isoToEs(r.start_date)} → ${isoToEs(r.end_date)} · ${r.status === 'aprobada' ? '🟢' : '🟡'} ${r.status}`).join('\n') : 'No hay inactividades activas ni pendientes.',
        })],
        flags: MessageFlags.Ephemeral,
      });
    },
  },
];
