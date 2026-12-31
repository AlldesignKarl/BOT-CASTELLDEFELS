/**
 * Comandos de seguridad: cierre de emergencia (/bloqueo, /desbloqueo) y reportes.
 */
const { SlashCommandBuilder, ContextMenuCommandBuilder, ApplicationCommandType, ChannelType, PermissionFlagsBits } = require('discord.js');
const { reply, makeEmbed } = require('../utils/embeds');
const { securityAttachment } = require('../utils/securityCard');
const brand = require('../../brand');
const emojis = require('../utils/emojis');
const { BLACK, terminal } = require('../utils/secStyle');
const { isAdmin, isStaff } = require('../utils/permissions');
const { ts } = require('../utils/time');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const LOCKABLE = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildForum, ChannelType.GuildStageVoice];

/** Aviso que se publica en el canal al cerrarlo o abrirlo (con el banner de ASTRIX Security). */
async function lockNotice(client, cfg, kind, reason, staffId) {
  const banner = await securityAttachment(kind, kind === 'locked' && require('../modules/lockdown').staffToo(cfg) ? { sub: 'Nadie puede escribir por ahora' } : {});
  await emojis.ensure(client);
  const locked = kind === 'locked';
  const embed = makeEmbed(cfg, {
    title: locked ? '🔒 CANAL CERRADO ・ cierre de emergencia' : '🔓 CANAL ABIERTO ・ vuelta a la normalidad',
    description: (locked
      ? [terminal([['rojo', '█▓▒░ CIERRE DE EMERGENCIA ░▒▓█'], ['amarillo', require('../modules/lockdown').staffToo(cfg) ? '▶ NADIE PUEDE ESCRIBIR' : '▶ SOLO EL STAFF PUEDE ESCRIBIR']]), '🚧 **El staff ha cerrado este canal temporalmente.**', '⏳ Volverá a abrirse en cuanto todo esté bajo control.']
      : [terminal([['verde', '█▓▒░ CANAL REABIERTO ░▒▓█'], ['blanco', '▶ TODO BAJO CONTROL']]), '✅ **Ya podéis volver a escribir con normalidad.**', '💙 Gracias por vuestra paciencia.']).join('\n'),
    color: BLACK,
    fields: [
      ...(locked ? [{ name: '📝 Motivo', value: String(reason || 'Cierre de emergencia').slice(0, 1024), inline: true }] : []),
      { name: '👮 Staff', value: `<@${staffId}>`, inline: true },
      { name: '🛡️ Estado', value: locked ? '`🔴 CERRADO`' : '`🟢 ABIERTO`', inline: true },
    ],
    footer: `🛡️ ${brand.name} Security`,
  });
  if (banner) embed.setImage(banner.url);
  return emojis.swapPayload({ embeds: [embed], files: banner ? [banner.file] : [], allowedMentions: { parse: [] } });
}

module.exports = [
  // ───────────────────────── /bloqueo y /desbloqueo ─────────────────────────
  {
    category: 'Moderación',
    data: new SlashCommandBuilder().setName('bloqueo').setDescription('Cierre de emergencia: nadie (menos el staff) puede escribir')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addSubcommand((s) => s.setName('canal').setDescription('Cierra un canal (staff)')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (vacío = este)').addChannelTypes(...LOCKABLE))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('servidor').setDescription('Cierra TODOS los canales del servidor (Administración)')
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('estado').setDescription('Qué canales están cerrados ahora')),
    async execute(interaction, { cfg }) {
      const lockdown = require('../modules/lockdown');
      const sub = interaction.options.getSubcommand();
      const reason = interaction.options.getString('motivo') || 'Cierre de emergencia';
      const by = interaction.user.username;
      try {
        if (sub === 'estado') {
          const st = await lockdown.status(interaction.guildId);
          if (!st.channels.length && !st.guild) return reply.info(interaction, '🔓 No hay ningún canal cerrado por el bot.');
          return reply.info(interaction, `${st.guild ? `🔒 **Servidor cerrado** desde ${ts(st.guild.at, 'R')}${st.guild.reason ? ` · ${st.guild.reason}` : ''}\n` : ''}Canales cerrados (${st.channels.length}): ${st.channels.slice(0, 40).map((c) => `<#${c}>`).join(' ')}`);
        }
        if (!isStaff(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede cerrar canales.');
        if (sub === 'canal') {
          const ch = interaction.options.getChannel('canal') || interaction.channel;
          await lockdown.lockChannel(interaction.client, interaction.guildId, ch.id, { reason, by });
          const target = interaction.guild.channels.cache.get(ch.id) || ch;
          const notice = await lockNotice(interaction.client, cfg, 'locked', reason, interaction.user.id);
          if (target?.send && ch.id !== interaction.channelId) await target.send(notice).catch(() => {});
          await reply.success(interaction, `🔒 <#${ch.id}> cerrado. Para abrirlo: \`/desbloqueo canal\`.`);
          if (ch.id === interaction.channelId) await interaction.followUp(notice).catch(() => {});
          return null;
        }
        if (sub === 'servidor') {
          if (!isAdmin(interaction.member, cfg)) return reply.error(interaction, 'Solo Administración puede cerrar todo el servidor.');
          const r = await lockdown.lockGuild(interaction.client, interaction.guildId, { reason, by });
          return reply.success(interaction, `🚨 **Servidor cerrado**: ${r.locked} canal(es) cerrados${r.failed ? ` (${r.failed} no se han podido: al bot le falta permiso)` : ''}. ${r.staffToo ? 'No escribe nadie, tampoco el staff (solo el dueño y quien tenga Administrador).' : 'Solo el staff puede escribir.'}${r.check?.open?.length ? `\n⚠️ **Aún pueden escribir:** ${r.check.open.map((o) => `${o.role} (${o.channels} canales)`).join(', ').slice(0, 600)}. Sube el rol del bot arriba del todo en Ajustes → Roles y vuelve a cerrar.` : '\n✅ Comprobado: ningún rol normal puede escribir.'}${r.check?.admins?.length ? `\n👑 Con Administrador (no se pueden bloquear): ${r.check.admins.join(', ').slice(0, 300)}.` : ''}\nSe ha avisado en el servidor y en los registros. Para abrirlo todo como estaba: \`/desbloqueo servidor\`.`);
        }
      } catch (err) {
        return reply.error(interaction, err.message);
      }
      return null;
    },
  },
  {
    category: 'Moderación',
    data: new SlashCommandBuilder().setName('desbloqueo').setDescription('Termina el cierre de emergencia y deja los permisos como estaban')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addSubcommand((s) => s.setName('canal').setDescription('Abre un canal (staff)')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (vacío = este)').addChannelTypes(...LOCKABLE)))
      .addSubcommand((s) => s.setName('servidor').setDescription('Abre todos los canales cerrados (Administración)')),
    async execute(interaction, { cfg }) {
      const lockdown = require('../modules/lockdown');
      if (!isStaff(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede abrir canales.');
      try {
        if (interaction.options.getSubcommand() === 'canal') {
          const ch = interaction.options.getChannel('canal') || interaction.channel;
          await lockdown.unlockChannel(interaction.client, interaction.guildId, ch.id);
          const notice = await lockNotice(interaction.client, cfg, 'unlocked', null, interaction.user.id);
          const target = interaction.guild.channels.cache.get(ch.id) || ch;
          await reply.success(interaction, `🔓 <#${ch.id}> abierto de nuevo, con sus permisos de antes.`);
          if (ch.id === interaction.channelId) await interaction.followUp(notice).catch(() => {});
          else if (target?.send) await target.send(notice).catch(() => {});
          return null;
        }
        if (!isAdmin(interaction.member, cfg)) return reply.error(interaction, 'Solo Administración puede abrir todo el servidor.');
        const r = await lockdown.unlockGuild(interaction.client, interaction.guildId, { by: interaction.user.username });
        return reply.success(interaction, `🔓 Servidor abierto: todo vuelve a tener los permisos de antes (${r.roles} rol(es), ${r.unlocked} canal(es)).`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  // ───────────────────────── /seguridad escaneo ─────────────────────────
  {
    category: 'Moderación',
    data: new SlashCommandBuilder().setName('seguridad').setDescription('Seguridad del servidor (staff)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addSubcommand((s) => s.setName('escaneo').setDescription('Revisa el servidor y da una nota de seguridad con lo que hay que arreglar'))
      .addSubcommand((s) => s.setName('lista-negra').setDescription('Mira si una cuenta o un bot está en la lista negra global')
        .addStringOption((o) => o.setName('id').setDescription('ID o mención de la cuenta o del bot').setRequired(true).setMaxLength(40))),
    async execute(interaction, { cfg }) {
      if (!isStaff(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede usar el escáner de seguridad.');
      await interaction.deferReply({ flags: require('discord.js').MessageFlags.Ephemeral });
      if (interaction.options.getSubcommand() === 'lista-negra') {
        try {
          const id = interaction.options.getString('id').replace(/[<@!>\s]/g, '');
          const r = await require('../modules/blacklist').lookup(id);
          const banner = r.listed ? await securityAttachment('blacklist') : null;
          const embed = makeEmbed(cfg, r.listed
            ? { title: '⛔ Está en la lista negra', color: BLACK, description: [terminal([['rojo', '▌ LISTA NEGRA GLOBAL'], ['amarillo', `▌ ID ${id}`]]), `${r.bot ? '🤖' : '👤'} **${r.name}** (<@${id}>)`, `➜ 📝 **Motivo:** ${r.reason}`, `➜ 📅 **Desde:** ${ts(r.at)}`].join('\n') }
            : { title: '✅ No está en la lista negra', color: BLACK, description: `<@${id}> (\`${id}\`) no está en la lista negra global de ASTRIX.\n\n¿Ha atacado tu servidor? Repórtalo en el panel → **Lista negra**.` });
          if (banner) embed.setImage(banner.url);
          return await interaction.editReply({ embeds: [embed], files: banner ? [banner.file] : [] });
        } catch (err) { return interaction.editReply({ content: `❌ ${String(err?.message || err).slice(0, 200)}` }); }
      }
      try {
        return await require('../modules/securityScan').replyScan(interaction, cfg);
      } catch (err) {
        return interaction.editReply({ content: `❌ No he podido escanear el servidor: ${String(err?.message || err).slice(0, 200)}` });
      }
    },
  },

  // ───────────────────────── /mente ─────────────────────────
  {
    category: 'Moderación',
    data: new SlashCommandBuilder().setName('mente').setDescription('Mira en qué está pensando ASTRIX: lo que ha visto raro y lo que ha decidido (staff)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    async execute(interaction, { cfg }) {
      if (!isStaff(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede mirar la mente de ASTRIX.');
      await interaction.deferReply({ flags: require('discord.js').MessageFlags.Ephemeral });
      return require('../modules/mind').replyTo(interaction, cfg)
        .catch((err) => interaction.editReply({ content: `❌ No he podido mirarlo: ${String(err?.message || err).slice(0, 200)}` }));
    },
  },

  // ───────────────────────── /simulacro ─────────────────────────
  {
    category: 'Moderación',
    data: new SlashCommandBuilder().setName('simulacro').setDescription('Lanza 12 ataques de mentira contra tu servidor y mira cuántos aguanta (staff)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    async execute(interaction, { cfg }) {
      if (!isStaff(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede hacer un simulacro.');
      await interaction.deferReply({ flags: require('discord.js').MessageFlags.Ephemeral });
      return require('../modules/drillCard').reply(interaction, cfg)
        .catch((err) => interaction.editReply({ content: `❌ No he podido hacer el simulacro: ${String(err?.message || err).slice(0, 200)}` }));
    },
  },

  // ───────────────────────── Reportes ─────────────────────────
  {
    category: 'Soporte',
    data: new SlashCommandBuilder().setName('reportar').setDescription('Reporta a un jugador al staff (solo lo ve el staff)'),
    async execute(interaction, { cfg }) {
      if (!cfg.reports.enabled) return reply.error(interaction, 'Los reportes están desactivados en este servidor.');
      return interaction.showModal(require('../modules/reports').reportModal());
    },
  },
  {
    category: 'Soporte',
    data: new ContextMenuCommandBuilder().setName('Reportar mensaje').setType(ApplicationCommandType.Message),
    async execute(interaction, { cfg }) {
      if (!cfg.reports.enabled) return reply.error(interaction, 'Los reportes están desactivados en este servidor.');
      const m = interaction.targetMessage;
      const author = m?.author;
      if (author?.id === interaction.user.id) return reply.error(interaction, 'No puedes reportar tu propio mensaje.');
      return interaction.showModal(require('../modules/reports').reportModal({
        target: author ? `${author.username} (${author.id})` : '',
        evidence: m?.content ? `«${m.content.slice(0, 600)}»` : '',
        channelId: interaction.channelId,
        messageId: m?.id || interaction.targetId,
      }));
    },
  },
  {
    category: 'Soporte',
    data: new SlashCommandBuilder().setName('reportes').setDescription('Gestión de reportes (staff)')
      .addSubcommand((s) => s.setName('panel').setDescription('Publica el panel con el botón «Reportar»')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (vacío = el del panel web)').addChannelTypes(...TEXT_CHANNELS)))
      .addSubcommand((s) => s.setName('abiertos').setDescription('Reportes sin resolver')),
    async execute(interaction, { cfg }) {
      const reports = require('../modules/reports');
      if (!reports.isReviewer(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede hacer eso.');
      try {
        if (interaction.options.getSubcommand() === 'panel') {
          const ch = await reports.publishPanel(interaction.guild, interaction.options.getChannel('canal')?.id);
          return reply.success(interaction, `Panel de reportes publicado en <#${ch.id}>.`);
        }
        const rows = await require('../../database').all(`SELECT * FROM reports WHERE guild_id = ? AND status IN ('abierto', 'revision') ORDER BY id LIMIT 20`, interaction.guildId);
        if (!rows.length) return reply.info(interaction, '✅ No hay reportes sin resolver.');
        return reply.info(interaction, rows.map((r) => `**#${r.number}** · ${r.target.slice(0, 60)} · ${reports.STATUS[r.status].label}${r.claimed_by ? ` · <@${r.claimed_by}>` : ''} · ${ts(r.created_at, 'R')}${r.message_id ? ` · [ver](https://discord.com/channels/${r.guild_id}/${r.channel_id}/${r.message_id})` : ''}`).join('\n'), `🚨 Reportes abiertos (${rows.length})`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

];
