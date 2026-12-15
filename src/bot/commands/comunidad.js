const { SlashCommandBuilder, ChannelType, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const { reply, makeEmbed } = require('../utils/embeds');
const { row, linkButton } = require('../utils/helpers');
const { isAdmin } = require('../utils/permissions');
const welcome = require('../modules/welcome');
const verification = require('../modules/verification');
const rules = require('../modules/rules');
const requests = require('../modules/requests');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

const adminOnly = (interaction, cfg) => {
  if (isAdmin(interaction.member, cfg)) return true;
  reply.error(interaction, 'Solo **Administración** puede usar este comando.');
  return false;
};

module.exports = [
  {
    category: 'Comunidad',
    data: new SlashCommandBuilder()
      .setName('bienvenida')
      .setDescription('Prueba los mensajes de bienvenida y despedida')
      .addSubcommand((s) => s.setName('probar').setDescription('Envía una prueba de bienvenida a su canal'))
      .addSubcommand((s) => s.setName('probar-despedida').setDescription('Envía una prueba de despedida a su canal')),
    async execute(interaction, { cfg }) {
      if (!adminOnly(interaction, cfg)) return;
      const kind = interaction.options.getSubcommand() === 'probar' ? 'welcome' : 'goodbye';
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const ch = await welcome.sendTest(interaction.guild, interaction.member, kind);
        await reply.success(interaction, `Prueba enviada a <#${ch.id}>.`);
      } catch (err) {
        await reply.error(interaction, err.message);
      }
    },
  },

  {
    category: 'Comunidad',
    data: new SlashCommandBuilder()
      .setName('normativa')
      .setDescription('Normativa del servidor')
      .addSubcommand((s) => s.setName('publicar').setDescription('Publica la normativa (con PDF opcional)')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal donde publicarla (por defecto, el configurado)').addChannelTypes(...TEXT_CHANNELS))
        .addAttachmentOption((o) => o.setName('archivo').setDescription('PDF o documento con la normativa completa')))
      .addSubcommand((s) => s.setName('ver').setDescription('Muestra la normativa solo para ti')),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'ver') {
        const msgs = rules.rulesMessages(interaction.guild);
        await interaction.reply({ ...msgs[0], flags: MessageFlags.Ephemeral });
        for (const m of msgs.slice(1)) await interaction.followUp({ ...m, flags: MessageFlags.Ephemeral });
        return null;
      }
      if (!adminOnly(interaction, cfg)) return null;
      const attachment = interaction.options.getAttachment('archivo');
      if (attachment && attachment.size > 25 * 1024 * 1024) return reply.error(interaction, 'El archivo es demasiado grande (máx. 25 MB).');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const ch = await rules.publishRules(interaction.guild, interaction.options.getChannel('canal')?.id, { attachment });
        return reply.success(interaction, `Normativa publicada en <#${ch.id}>.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  {
    category: 'Comunidad',
    data: new SlashCommandBuilder()
      .setName('verificacion')
      .setDescription('Sistema de verificación')
      .addSubcommand((s) => s.setName('panel').setDescription('Publica el panel de verificación')
        .addChannelOption((o) => o.setName('canal').setDescription('Canal (por defecto, el configurado)').addChannelTypes(...TEXT_CHANNELS))),
    async execute(interaction, { cfg }) {
      if (!adminOnly(interaction, cfg)) return null;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const ch = await verification.publishPanel(interaction.guild, interaction.options.getChannel('canal')?.id);
        return reply.success(interaction, `Panel de verificación publicado en <#${ch.id}>.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  {
    category: 'Comunidad',
    data: new SlashCommandBuilder()
      .setName('horarios')
      .setDescription('Muestra o publica los horarios de apertura')
      .addBooleanOption((o) => o.setName('publicar').setDescription('Publicarlo en el canal de horarios (solo Administración)'))
      .addChannelOption((o) => o.setName('canal').setDescription('Canal donde publicarlo').addChannelTypes(...TEXT_CHANNELS)),
    async execute(interaction, { cfg }) {
      if (!interaction.options.getBoolean('publicar')) return interaction.reply({ ...requests.schedulePayload(interaction.guild), flags: MessageFlags.Ephemeral });
      if (!adminOnly(interaction, cfg)) return null;
      try {
        const ch = await requests.publishSchedule(interaction.guild, interaction.options.getChannel('canal')?.id);
        return reply.success(interaction, `Horarios publicados en <#${ch.id}>.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  {
    category: 'Comunidad',
    data: new SlashCommandBuilder().setName('panel').setDescription('Enlace al panel web de configuración del bot'),
    async execute(interaction, { cfg }) {
      const raw = process.env.DASHBOARD_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
      const url = raw.replace(/\/+$/, '');
      if (!url) return reply.error(interaction, 'El panel web no está configurado: añade la variable `DASHBOARD_URL` con la dirección de la web.');
      return interaction.reply({
        embeds: [makeEmbed(cfg, { title: '🖥️ Panel de configuración', description: 'Desde el panel puedes configurar y diseñar todos los módulos del bot.\nInicia sesión con Discord (necesitas **Gestionar servidor** o un rol con acceso al panel).', color: cfg.general.embedColor })],
        components: [row(linkButton(url, 'Abrir panel', '🖥️'))],
        flags: MessageFlags.Ephemeral,
      });
    },
  },

  {
    category: 'Comunidad',
    data: new SlashCommandBuilder().setName('ayuda').setDescription('Lista de comandos del bot'),
    async execute(interaction, { cfg, commands }) {
      const cats = [...new Set(commands.map((c) => c.category || 'Otros'))];
      const embedFor = (cat) => makeEmbed(cfg, {
        title: `📖 Ayuda · ${cat}`,
        color: cfg.general.embedColor,
        description: commands.filter((c) => (c.category || 'Otros') === cat).map((c) => {
          const json = c.data.toJSON();
          const subs = (json.options || []).filter((o) => o.type === 1);
          if (!subs.length) return `**/${json.name}** — ${json.description}`;
          return `**/${json.name}**\n${subs.map((s) => `> \`${s.name}\` — ${s.description}`).join('\n')}`;
        }).join('\n'),
      });
      const select = new StringSelectMenuBuilder().setCustomId('help:cat').setPlaceholder('📂 Elige una categoría')
        .addOptions(cats.map((c) => ({ label: c, value: c })));
      return interaction.reply({ embeds: [embedFor(cats[0])], components: [row(select)], flags: MessageFlags.Ephemeral });
    },
    // el selector se gestiona en el enrutador (help:cat)
  },
];
