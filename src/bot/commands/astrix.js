/** Comandos de las funciones nuevas de ASTRIX: turnos de servicio, sugerencias, ER:LC y Premium. */
const { SlashCommandBuilder, ChannelType, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { reply, makeEmbed } = require('../utils/embeds');
const { canUse } = require('../utils/permissions');
const { ts } = require('../utils/time');
const shifts = require('../modules/shifts');
const suggestions = require('../modules/suggestions');
const erlc = require('../modules/erlc');
const premium = require('../modules/premium');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const PERIOD_CHOICES = [{ name: 'Últimos 7 días', value: 'semana' }, { name: 'Últimos 30 días', value: 'mes' }, { name: 'Desde siempre', value: 'total' }];

module.exports = [
  // ───────────────────────── /servicio ─────────────────────────
  {
    category: 'Roleplay',
    data: new SlashCommandBuilder().setName('servicio').setDescription('Turnos de servicio: entrar, salir, horas y ranking')
      .addSubcommand((s) => s.setName('entrar').setDescription('Entra de servicio')
        .addStringOption((o) => o.setName('departamento').setDescription('Departamento').setAutocomplete(true)))
      .addSubcommand((s) => s.setName('salir').setDescription('Sale de servicio'))
      .addSubcommand((s) => s.setName('pausa').setDescription('Pausa o reanuda tu turno'))
      .addSubcommand((s) => s.setName('horas').setDescription('Horas de servicio tuyas o de otra persona')
        .addUserOption((o) => o.setName('usuario').setDescription('Persona (vacío = tú)')))
      .addSubcommand((s) => s.setName('ranking').setDescription('Quién más horas lleva de servicio')
        .addStringOption((o) => o.setName('periodo').setDescription('Periodo').addChoices(...PERIOD_CHOICES)))
      .addSubcommand((s) => s.setName('activos').setDescription('Quién está de servicio ahora'))
      .addSubcommand((s) => s.setName('cerrar').setDescription('Cierra el turno de alguien (staff)')
        .addUserOption((o) => o.setName('usuario').setDescription('Persona').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('panel').setDescription('Publica el panel de servicio (staff)')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (vacío = el del panel web)').addChannelTypes(...TEXT_CHANNELS))),
    async autocomplete(interaction, { cfg }) {
      const q = String(interaction.options.getFocused() || '').toLowerCase();
      const list = shifts.departments(cfg).filter((d) => !q || d.name.toLowerCase().includes(q) || d.key.includes(q));
      return interaction.respond(list.slice(0, 25).map((d) => ({ name: shifts.label(d).slice(0, 100), value: d.key })));
    },
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      const { guild } = interaction;
      if (!cfg.shifts.enabled) return reply.error(interaction, 'Los turnos de servicio están desactivados. Actívalos en el panel → Turnos de servicio.');
      try {
        if (sub === 'entrar') {
          const r = await shifts.start(guild, interaction.member, interaction.options.getString('departamento'));
          return reply.success(interaction, `Has entrado de servicio en **${shifts.label(r.dept)}**. ¡Buen turno! 🫡${r.warn ? `\n⚠️ ${r.warn}` : ''}`);
        }
        if (sub === 'salir') {
          const r = await shifts.end(guild, interaction.user.id);
          return reply.success(interaction, `Has salido de servicio de **${shifts.label(r.dept)}**.\n⏱️ Turno: **${shifts.hm(r.worked)}** · 📅 Esta semana: **${shifts.hm(r.week)}**`);
        }
        if (sub === 'pausa') {
          const r = await shifts.togglePause(guild, interaction.member);
          return reply.info(interaction, r.paused ? '⏸️ Turno en **pausa**. El tiempo de pausa no cuenta.' : '▶️ Has vuelto al servicio.');
        }
        if (sub === 'horas') {
          const user = interaction.options.getUser('usuario') || interaction.user;
          if (user.id !== interaction.user.id && !shifts.isManager(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede ver las horas de otras personas.');
          return interaction.reply({ ...await shifts.myHoursPayload(guild, user.id), flags: MessageFlags.Ephemeral });
        }
        if (sub === 'ranking') return interaction.reply({ ...await shifts.rankingPayload(guild, interaction.options.getString('periodo') || 'semana'), flags: MessageFlags.Ephemeral });
        if (sub === 'activos') {
          const open = await shifts.openShifts(guild.id);
          const lines = open.map((s) => `${s.pause_started ? '⏸️' : '🟢'} <@${s.user_id}> · ${shifts.label(shifts.dept(cfg, s.dept))} · ${shifts.hm(shifts.worked(s))}`);
          return interaction.reply({ embeds: [makeEmbed(cfg, { title: `👥 De servicio ahora · ${open.length}`, description: lines.join('\n') || '*Nadie está de servicio.*', color: cfg.shifts.color })], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        }
        if (!shifts.isManager(interaction.member, cfg)) return reply.error(interaction, 'No tienes permiso para eso.');
        if (sub === 'cerrar') {
          const user = interaction.options.getUser('usuario');
          const r = await shifts.end(guild, user.id, { by: interaction.user.id, reason: interaction.options.getString('motivo') });
          return reply.success(interaction, `Turno de ${user} cerrado (${shifts.hm(r.worked)}).`);
        }
        if (sub === 'panel') {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const ch = await shifts.publishPanel(guild, interaction.options.getChannel('canal')?.id);
          return reply.success(interaction, `Panel de servicio publicado en <#${ch.id}>.`);
        }
      } catch (err) {
        return reply.error(interaction, err.message);
      }
      return null;
    },
  },

  // ───────────────────────── /sugerencia ─────────────────────────
  {
    category: 'Comunidad',
    data: new SlashCommandBuilder().setName('sugerencia').setDescription('Manda una sugerencia o respóndela (staff)')
      .addSubcommand((s) => s.setName('nueva').setDescription('Manda una idea para mejorar el servidor'))
      .addSubcommand((s) => s.setName('responder').setDescription('Responde una sugerencia (staff)')
        .addIntegerOption((o) => o.setName('numero').setDescription('Elige la sugerencia').setRequired(true).setMinValue(1).setAutocomplete(true))
        .addStringOption((o) => o.setName('estado').setDescription('Nuevo estado').setRequired(true)
          .addChoices(...Object.entries(suggestions.STATUS).map(([value, st]) => ({ name: st.label, value }))))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo o comentario').setMaxLength(1000)))
      .addSubcommand((s) => s.setName('panel').setDescription('Publica el buzón de sugerencias con botón (staff)')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (vacío = el de sugerencias)').addChannelTypes(...TEXT_CHANNELS))),
    autocomplete: (interaction) => require('../utils/idPicker').suggestIds(interaction, 'suggestion'),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      if (!cfg.suggestions.enabled) return reply.error(interaction, 'Las sugerencias están desactivadas. Actívalas en el panel → Sugerencias.');
      if (sub === 'nueva') return interaction.showModal(suggestions.newModal());
      if (!suggestions.isReviewer(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede hacer eso.');
      try {
        if (sub === 'responder') {
          const row = await require('../../database').get('SELECT id FROM suggestions WHERE guild_id = ? AND number = ?', interaction.guildId, interaction.options.getInteger('numero'));
          if (!row) return reply.error(interaction, 'No existe una sugerencia con ese número.');
          const status = interaction.options.getString('estado');
          const s = await suggestions.review(interaction.guild, row.id, interaction.user.id, status, interaction.options.getString('motivo'));
          return reply.success(interaction, `Sugerencia **#${s.number}** marcada como **${suggestions.STATUS[status].label}**.`);
        }
        if (sub === 'panel') {
          const ch = await suggestions.publishPanel(interaction.guild, interaction.options.getChannel('canal')?.id);
          return reply.success(interaction, `Buzón de sugerencias publicado en <#${ch.id}>.`);
        }
      } catch (err) {
        return reply.error(interaction, err.message);
      }
      return null;
    },
  },

  // ───────────────────────── /erlc ─────────────────────────
  {
    category: 'Roleplay',
    data: new SlashCommandBuilder().setName('erlc').setDescription('Servidor de ER:LC en directo (Premium)')
      .addSubcommand((s) => s.setName('estado').setDescription('Jugadores, cola, staff y código del servidor'))
      .addSubcommand((s) => s.setName('jugadores').setDescription('Quién está dentro, por equipos'))
      .addSubcommand((s) => s.setName('anuncio').setDescription('Manda un mensaje a todos dentro del juego (staff)')
        .addStringOption((o) => o.setName('texto').setDescription('Mensaje').setRequired(true).setMaxLength(200))
        .addStringOption((o) => o.setName('tipo').setDescription('Cómo se muestra').addChoices({ name: 'Mensaje grande en pantalla', value: 'm' }, { name: 'Aviso pequeño arriba', value: 'h' })))
      .addSubcommand((s) => s.setName('comando').setDescription('Ejecuta un comando dentro del juego (staff)')
        .addStringOption((o) => o.setName('comando').setDescription('Ej: :kick Usuario Motivo').setRequired(true).setMaxLength(200))),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      if (!(await premium.isPremium(interaction.guildId))) return reply.info(interaction, premium.lockedText('ER:LC en directo'));
      if (!cfg.erlc.enabled || !cfg.erlc.key) return reply.error(interaction, 'ER:LC no está conectado. Ponlo en el panel → ER:LC en directo.');
      if (sub === 'anuncio' || sub === 'comando') {
        if (!canUse(interaction.member, cfg, cfg.erlc.commandRoles, 'staff')) return reply.error(interaction, 'No tienes permiso para mandar comandos al juego.');
        let command = sub === 'anuncio' ? `:${interaction.options.getString('tipo') || 'm'} ${interaction.options.getString('texto')}` : interaction.options.getString('comando').trim();
        if (!command.startsWith(':')) command = `:${command}`;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          await erlc.runCommand(cfg.erlc.key, command);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
        const { sendLog } = require('../utils/helpers');
        await sendLog(interaction.guild, cfg.erlc.commandLogChannel, { embeds: [makeEmbed(cfg, { title: '🛰️ Comando enviado desde Discord', description: `<@${interaction.user.id}> · \`${command.replace(/`/g, 'ˋ').slice(0, 200)}\` · ${ts(Date.now(), 't')}`, color: '#A855F7', footer: false })], allowedMentions: { parse: [] } });
        return reply.success(interaction, `Enviado al servidor: \`${command.replace(/`/g, 'ˋ')}\``);
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const { s, error } = await erlc.current(interaction.guild);
      if (sub === 'jugadores') {
        const p = erlc.playersPayload(cfg, s);
        if (error) p.embeds[0].setDescription(`⚠️ ${error}`);
        return interaction.editReply(p);
      }
      const p = await erlc.statusPayload(interaction.guild, cfg, s, { error });
      return interaction.editReply({ embeds: p.embeds, files: p.files, components: p.components });
    },
  },

  // ───────────────────────── /plantilla ─────────────────────────
  {
    category: 'Configuración',
    data: new SlashCommandBuilder().setName('plantilla').setDescription('⭐ Monta el servidor con una plantilla: roles, categorías y canales')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    execute: (interaction, ctx) => require('../modules/templates').command(interaction, ctx),
  },

  // ───────────────────────── /premium ─────────────────────────
  {
    category: 'Configuración',
    data: new SlashCommandBuilder().setName('premium').setDescription('ASTRIX Premium: ventajas, estado y canjear un código')
      .addSubcommand((s) => s.setName('estado').setDescription('¿Tiene Premium este servidor?'))
      .addSubcommand((s) => s.setName('canjear').setDescription('Activa Premium con un código (Administración)')
        .addStringOption((o) => o.setName('codigo').setDescription('ASTRIX-XXXX-XXXX-XXXX').setRequired(true).setMaxLength(40))
        .addChannelOption((o) => o.setName('anunciar_en').setDescription('Canal donde se anuncia «¡Premium desbloqueado!» con imagen (opcional)').addChannelTypes(...TEXT_CHANNELS))),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'canjear') {
        if (!canUse(interaction.member, cfg, [], 'admin') && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return reply.error(interaction, 'Solo Administración puede canjear Premium.');
        try {
          const target = interaction.options.getChannel('anunciar_en');
          if (target) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const r = await premium.redeem(interaction.guildId, interaction.options.getString('codigo'), interaction.user.id);
          let extra = '';
          if (target) {
            const a = await premium.announce(interaction.guild, target.id, { st: r, by: interaction.user.id }).catch((e) => ({ error: e.message }));
            extra = a?.error ? `\n⚠️ No se pudo anunciar: ${a.error}` : `\n📣 Anunciado en <#${target.id}>.`;
          }
          return reply.success(interaction, `⭐ **¡ASTRIX Premium activado!** ${r.lifetime ? 'Para siempre.' : `Hasta ${ts(r.until, 'D')}.`}\nYa puedes usar la economía, la PDA, ER:LC en directo y el perfil del bot personalizado.${extra}`);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }
      const st = await premium.status(interaction.guildId, { fresh: true });
      const shop = await premium.shop();
      const perks = premium.PERKS.map((p) => `${p.icon} **${p.title}** — ${p.text}`).join('\n');
      const head = st.active
        ? `⭐ Este servidor tiene **ASTRIX Premium** ${st.lifetime ? '**para siempre**' : `hasta ${ts(st.until, 'D')} (${ts(st.until, 'R')})`}.`
        : `Este servidor usa **ASTRIX gratis**.${shop.price ? `\n💳 Premium: **${shop.price}**` : ''}${shop.link ? `\n🛒 Cómpralo aquí: ${shop.link}` : ''}${shop.contact ? `\n💬 Contacto: ${shop.contact}` : ''}\nLuego usa \`/premium canjear\` con tu código.`;
      return interaction.reply({ embeds: [makeEmbed(cfg, { title: '⭐ ASTRIX Premium', description: `${head}\n\n${perks}`, color: '#FFB020' })], flags: MessageFlags.Ephemeral });
    },
  },
];
