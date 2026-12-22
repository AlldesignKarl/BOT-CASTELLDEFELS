const { SlashCommandBuilder, ChannelType, MessageFlags } = require('discord.js');
const { reply, makeEmbed, truncate } = require('../utils/embeds');
const { getTextChannel } = require('../utils/helpers');
const { parseDuration, formatDuration, parseDate, parseTime, zonedToUtc, ts } = require('../utils/time');
const db = require('../../database');
const community = require('../modules/community');
const { suggestIds } = require('../utils/idPicker');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

module.exports = [
  // ───────────────────────── /sorteo ─────────────────────────
  {
    category: 'Eventos',
    data: new SlashCommandBuilder().setName('sorteo').setDescription('Sorteos')
      .addSubcommand((s) => s.setName('crear').setDescription('Crea un sorteo')
        .addStringOption((o) => o.setName('premio').setDescription('Qué se sortea').setRequired(true).setMaxLength(200))
        .addStringOption((o) => o.setName('duracion').setDescription('Ej: 30m, 2h, 1d, 1w').setRequired(true))
        .addIntegerOption((o) => o.setName('ganadores').setDescription('Número de ganadores').setMinValue(1).setMaxValue(50))
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, este)').addChannelTypes(...TEXT_CHANNELS))
        .addRoleOption((o) => o.setName('rol_requerido').setDescription('Rol necesario para participar'))
        .addStringOption((o) => o.setName('descripcion').setDescription('Descripción o requisitos').setMaxLength(1000)))
      .addSubcommand((s) => s.setName('terminar').setDescription('Termina un sorteo ahora')
        .addIntegerOption((o) => o.setName('id').setDescription('Elige el sorteo').setRequired(true).setAutocomplete(true)))
      .addSubcommand((s) => s.setName('reroll').setDescription('Elige nuevos ganadores')
        .addIntegerOption((o) => o.setName('id').setDescription('Elige el sorteo').setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName('ganadores').setDescription('Cuántos ganadores nuevos').setMinValue(1).setMaxValue(50)))
      .addSubcommand((s) => s.setName('cancelar').setDescription('Cancela un sorteo sin ganadores')
        .addIntegerOption((o) => o.setName('id').setDescription('Elige el sorteo').setRequired(true).setAutocomplete(true)))
      .addSubcommand((s) => s.setName('lista').setDescription('Sorteos activos')),
    async autocomplete(interaction, { cfg }) {
      if (!community.canManage(interaction.member, cfg, cfg.giveaways.managerRoles)) return interaction.respond([]);
      return suggestIds(interaction, interaction.options.getSubcommand() === 'reroll' ? 'giveawayDone' : 'giveawayOpen');
    },
    async execute(interaction, { cfg }) {
      if (!community.canManage(interaction.member, cfg, cfg.giveaways.managerRoles)) return reply.error(interaction, 'No tienes permiso para gestionar sorteos.');
      const sub = interaction.options.getSubcommand();
      const { guild } = interaction;
      try {
        if (sub === 'crear') {
          const durationMs = parseDuration(interaction.options.getString('duracion'));
          if (!durationMs || Number.isNaN(durationMs)) return reply.error(interaction, 'Duración no válida. Ejemplos: `30m`, `2h`, `1d`.');
          if (durationMs > 60 * 86_400_000) return reply.error(interaction, 'La duración máxima es de 60 días.');
          const channel = interaction.options.getChannel('canal') || interaction.channel;
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const g = await community.createGiveaway({
            guild, channel, host: interaction.user, prize: interaction.options.getString('premio'),
            description: interaction.options.getString('descripcion'), durationMs,
            winners: interaction.options.getInteger('ganadores') || 1, requiredRole: interaction.options.getRole('rol_requerido')?.id,
          });
          return reply.success(interaction, `Sorteo **#${g.id}** creado en <#${channel.id}>. Termina ${ts(g.ends_at, 'R')} (${formatDuration(durationMs)}).`);
        }
        if (sub === 'terminar') {
          const winners = await community.endGiveaway(guild, interaction.options.getInteger('id'));
          return reply.success(interaction, `Sorteo terminado. Ganadores: ${winners.map((w) => `<@${w}>`).join(', ') || 'nadie'}.`);
        }
        if (sub === 'reroll') {
          const winners = await community.endGiveaway(guild, interaction.options.getInteger('id'), { reroll: true, count: interaction.options.getInteger('ganadores') });
          return reply.success(interaction, `Nuevos ganadores: ${winners.map((w) => `<@${w}>`).join(', ') || 'nadie'}.`);
        }
        if (sub === 'cancelar') {
          await community.cancelGiveaway(guild, interaction.options.getInteger('id'));
          return reply.success(interaction, 'Sorteo cancelado.');
        }
        const list = (await db.all('SELECT * FROM giveaways WHERE guild_id = ? AND ended = 0 ORDER BY ends_at', guild.id));
        return interaction.reply({ embeds: [makeEmbed(cfg, { title: '🎉 Sorteos activos', color: cfg.giveaways.color, description: list.length ? list.map((g) => `**#${g.id}** · ${g.prize} · <#${g.channel_id}> · termina ${ts(g.ends_at, 'R')}`).join('\n') : 'No hay sorteos activos.' })], flags: MessageFlags.Ephemeral });
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  // ───────────────────────── /encuesta ─────────────────────────
  {
    category: 'Eventos',
    data: new SlashCommandBuilder().setName('encuesta').setDescription('Encuestas')
      .addSubcommand((s) => s.setName('crear').setDescription('Crea una encuesta')
        .addStringOption((o) => o.setName('pregunta').setDescription('Pregunta').setRequired(true).setMaxLength(250))
        .addStringOption((o) => o.setName('opciones').setDescription('Opciones separadas por | (ej: Sí | No | Me da igual)').setRequired(true).setMaxLength(900))
        .addStringOption((o) => o.setName('duracion').setDescription('Ej: 1h, 1d · vacío = hasta que la cierres'))
        .addBooleanOption((o) => o.setName('multiple').setDescription('Permitir votar varias opciones'))
        .addBooleanOption((o) => o.setName('ocultar_resultados').setDescription('Ocultar resultados hasta que termine'))
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, este)').addChannelTypes(...TEXT_CHANNELS)))
      .addSubcommand((s) => s.setName('terminar').setDescription('Cierra una encuesta')
        .addIntegerOption((o) => o.setName('id').setDescription('Elige la encuesta').setRequired(true).setAutocomplete(true))),
    async autocomplete(interaction, { cfg }) {
      if (!community.canManage(interaction.member, cfg, cfg.polls.managerRoles)) return interaction.respond([]);
      return suggestIds(interaction, 'pollOpen');
    },
    async execute(interaction, { cfg }) {
      if (!community.canManage(interaction.member, cfg, cfg.polls.managerRoles)) return reply.error(interaction, 'No tienes permiso para gestionar encuestas.');
      try {
        if (interaction.options.getSubcommand() === 'terminar') {
          await community.endPoll(interaction.guild, interaction.options.getInteger('id'));
          return reply.success(interaction, 'Encuesta cerrada.');
        }
        const options = interaction.options.getString('opciones').split('|').map((o) => o.trim()).filter(Boolean);
        if (options.length < 2 || options.length > 10) return reply.error(interaction, 'Pon entre **2 y 10** opciones separadas por `|`.');
        if (options.some((o) => o.length > 80)) return reply.error(interaction, 'Cada opción puede tener como máximo 80 caracteres.');
        const raw = interaction.options.getString('duracion');
        const durationMs = raw ? parseDuration(raw) : 0;
        if (Number.isNaN(durationMs)) return reply.error(interaction, 'Duración no válida.');
        const channel = interaction.options.getChannel('canal') || interaction.channel;
        const p = await community.createPoll({
          guild: interaction.guild, channel, creator: interaction.user, question: interaction.options.getString('pregunta'), options,
          durationMs, multiple: interaction.options.getBoolean('multiple'), hidden: interaction.options.getBoolean('ocultar_resultados'),
        });
        return reply.success(interaction, `Encuesta **#${p.id}** publicada en <#${channel.id}>.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  // ───────────────────────── /anuncio ─────────────────────────
  {
    category: 'Eventos',
    data: new SlashCommandBuilder().setName('anuncio').setDescription('Publica un anuncio con formato bonito')
      .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, el de anuncios)').addChannelTypes(...TEXT_CHANNELS))
      .addRoleOption((o) => o.setName('mencionar').setDescription('Rol a mencionar'))
      .addBooleanOption((o) => o.setName('everyone').setDescription('Mencionar a @everyone'))
      .addAttachmentOption((o) => o.setName('imagen').setDescription('Imagen del anuncio'))
      .addStringOption((o) => o.setName('color').setDescription('Color en hexadecimal, ej: #FF0000')),
    async execute(interaction, { cfg }) {
      if (!community.canManage(interaction.member, cfg, cfg.announcements.managerRoles)) return reply.error(interaction, 'No tienes permiso para publicar anuncios.');
      const channelId = interaction.options.getChannel('canal')?.id || cfg.announcements.channel || interaction.channelId;
      if (!(await getTextChannel(interaction.guild, channelId))) return reply.error(interaction, 'No puedo publicar en ese canal.');
      const color = interaction.options.getString('color');
      if (color && !/^#?[0-9a-f]{6}$/i.test(color)) return reply.error(interaction, 'Color no válido. Usa el formato `#RRGGBB`.');
      const img = interaction.options.getAttachment('imagen');
      if (img && !img.contentType?.startsWith('image/')) return reply.error(interaction, 'El archivo tiene que ser una imagen.');
      const token = await community.prepareAnnouncement({
        channelId, roleId: interaction.options.getRole('mencionar')?.id, everyone: !!interaction.options.getBoolean('everyone'),
        image: img?.url, color: color ? (color.startsWith('#') ? color : `#${color}`) : null,
      });
      return interaction.showModal(community.announcementModal(token));
    },
  },

  // ───────────────────────── /evento ─────────────────────────
  {
    category: 'Eventos',
    data: new SlashCommandBuilder().setName('evento').setDescription('Crea un evento con confirmación de asistencia')
      .addStringOption((o) => o.setName('titulo').setDescription('Título del evento').setRequired(true).setMaxLength(200))
      .addStringOption((o) => o.setName('fecha').setDescription('Fecha (dd/mm/aaaa)').setRequired(true))
      .addStringOption((o) => o.setName('hora').setDescription('Hora (HH:MM, hora española)').setRequired(true))
      .addStringOption((o) => o.setName('descripcion').setDescription('Descripción').setMaxLength(2000))
      .addStringOption((o) => o.setName('lugar').setDescription('Lugar dentro del rol').setMaxLength(200))
      .addAttachmentOption((o) => o.setName('imagen').setDescription('Imagen o cartel'))
      .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, el de eventos)').addChannelTypes(...TEXT_CHANNELS))
      .addRoleOption((o) => o.setName('mencionar').setDescription('Rol a mencionar'))
      .addBooleanOption((o) => o.setName('everyone').setDescription('Mencionar a @everyone')),
    async execute(interaction, { cfg }) {
      if (!community.canManage(interaction.member, cfg, cfg.announcements.managerRoles)) return reply.error(interaction, 'No tienes permiso para crear eventos.');
      const date = parseDate(interaction.options.getString('fecha'));
      const time = parseTime(interaction.options.getString('hora'));
      if (!date || !time) return reply.error(interaction, 'Fecha u hora no válidas. Ejemplo: fecha `24/12/2026`, hora `21:30`.');
      const startsAt = zonedToUtc(date, time, cfg.general.timezone);
      if (startsAt < Date.now()) return reply.error(interaction, 'Esa fecha ya ha pasado.');
      const channel = await getTextChannel(interaction.guild, interaction.options.getChannel('canal')?.id || cfg.announcements.eventsChannel || interaction.channelId);
      if (!channel) return reply.error(interaction, 'No puedo publicar en ese canal.');
      const img = interaction.options.getAttachment('imagen');
      const role = interaction.options.getRole('mencionar');
      const mention = interaction.options.getBoolean('everyone') ? '@everyone' : role ? `<@&${role.id}>` : null;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const ev = await community.createEvent({
        guild: interaction.guild, channel, creator: interaction.user, title: interaction.options.getString('titulo'),
        description: interaction.options.getString('descripcion'), location: interaction.options.getString('lugar'),
        startsAt, image: img?.contentType?.startsWith('image/') ? img.url : null, mention,
      });
      return reply.success(interaction, `Evento **#${ev.id}** publicado en <#${channel.id}> para el ${ts(startsAt, 'F')}.`);
    },
  },

  // ───────────────────────── /servidor ─────────────────────────
  {
    category: 'Eventos',
    data: new SlashCommandBuilder().setName('servidor').setDescription('Estado del servidor de juego')
      .addSubcommand((s) => s.setName('votacion').setDescription('Abre una votación para abrir el servidor')
        .addIntegerOption((o) => o.setName('votos').setDescription('Votos necesarios').setMinValue(1).setMaxValue(1000))
        .addIntegerOption((o) => o.setName('minutos').setDescription('Duración en minutos').setMinValue(1).setMaxValue(1440)))
      .addSubcommand((s) => s.setName('terminar-votacion').setDescription('Termina la votación en curso'))
      .addSubcommand((s) => s.setName('abierto').setDescription('Anuncia que el servidor está abierto'))
      .addSubcommand((s) => s.setName('cerrado').setDescription('Anuncia que el servidor está cerrado'))
      .addSubcommand((s) => s.setName('reinicio').setDescription('Anuncia un reinicio del servidor'))
      .addSubcommand((s) => s.setName('mantenimiento').setDescription('Anuncia que el servidor está en mantenimiento')),
    async execute(interaction, { cfg }) {
      if (!community.canManage(interaction.member, cfg, cfg.server.managerRoles)) return reply.error(interaction, 'No tienes permiso para gestionar el estado del servidor.');
      const sub = interaction.options.getSubcommand();
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        if (sub === 'votacion') {
          const ch = await community.startVote(interaction.guild, interaction.user, { required: interaction.options.getInteger('votos'), durationMinutes: interaction.options.getInteger('minutos') });
          return reply.success(interaction, `Votación publicada en <#${ch.id}>.`);
        }
        if (sub === 'terminar-votacion') {
          const v = (await db.get('SELECT id FROM server_votes WHERE guild_id = ? AND ended = 0', interaction.guildId));
          if (!v) return reply.error(interaction, 'No hay ninguna votación en curso.');
          await community.finishVote(interaction.guild, v.id, 'cancelled');
          return reply.success(interaction, 'Votación terminada.');
        }
        const ch = await community.announceStatus(interaction.guild, sub);
        return reply.success(interaction, `Anuncio de **${sub}** publicado en <#${ch.id}>.`);
      } catch (err) {
        return reply.error(interaction, truncate(err.message, 500));
      }
    },
  },
];
