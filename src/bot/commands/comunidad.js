const { SlashCommandBuilder, ChannelType, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const { reply, makeEmbed } = require('../utils/embeds');
const { row, linkButton } = require('../utils/helpers');
const { isAdmin } = require('../utils/permissions');
const welcome = require('../modules/welcome');
const verification = require('../modules/verification');
const rules = require('../modules/rules');
const requests = require('../modules/requests');
const birthdays = require('../modules/birthdays');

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
    data: new SlashCommandBuilder()
      .setName('cumpleaños')
      .setDescription('Guarda tu cumpleaños y el bot te felicitará ese día')
      .addSubcommand((s) => s.setName('poner').setDescription('Guarda tu cumpleaños (el año es opcional y nunca se enseña)')
        .addIntegerOption((o) => o.setName('dia').setDescription('Día (1-31)').setRequired(true).setMinValue(1).setMaxValue(31))
        .addIntegerOption((o) => o.setName('mes').setDescription('Mes').setRequired(true)
          .addChoices(...birthdays.MONTHS.map((m, i) => ({ name: m[0].toUpperCase() + m.slice(1), value: i + 1 }))))
        .addIntegerOption((o) => o.setName('año').setDescription('Año de nacimiento (opcional, para decir cuántos cumples)').setMinValue(1900).setMaxValue(2100))
        .addUserOption((o) => o.setName('usuario').setDescription('Otra persona (solo Administración)')))
      .addSubcommand((s) => s.setName('ver').setDescription('Mira tu cumpleaños o el de otra persona')
        .addUserOption((o) => o.setName('usuario').setDescription('Persona (por defecto, tú)')))
      .addSubcommand((s) => s.setName('quitar').setDescription('Borra tu cumpleaños guardado')
        .addUserOption((o) => o.setName('usuario').setDescription('Otra persona (solo Administración)')))
      .addSubcommand((s) => s.setName('proximos').setDescription('Los próximos cumpleaños del servidor'))
      .addSubcommand((s) => s.setName('probar').setDescription('Envía una felicitación de prueba al canal (solo Administración)')),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      const c = cfg.birthdays || {};
      const gid = interaction.guildId;
      const admin = isAdmin(interaction.member, cfg);
      const target = interaction.options.getUser('usuario');
      const other = target && target.id !== interaction.user.id;

      if (sub === 'probar') {
        if (!adminOnly(interaction, cfg)) return null;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          const ch = await birthdays.sendTest(interaction.guild, interaction.member);
          return reply.success(interaction, `Prueba enviada a <#${ch.id}>.`);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }
      if (!c.enabled && !admin) return reply.error(interaction, 'Los cumpleaños no están activados en este servidor. Un administrador puede activarlos en el panel.');
      if (other && sub !== 'ver' && !admin) return reply.error(interaction, 'Solo **Administración** puede cambiar el cumpleaños de otra persona.');
      if (target?.bot) return reply.error(interaction, 'Los bots no tienen cumpleaños. 🤖');
      const uid = target?.id || interaction.user.id;
      const who = other ? `<@${uid}>` : 'tu';

      if (sub === 'poner') {
        const day = interaction.options.getInteger('dia');
        const month = interaction.options.getInteger('mes');
        const year = interaction.options.getInteger('año');
        try {
          await birthdays.setBirthday(gid, uid, day, month, year ?? null);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
        const notes = [];
        if (!c.enabled) notes.push('⚠️ El módulo está **desactivado**: actívalo en el panel para que se felicite.');
        else if (!c.channel && !c.role) notes.push('⚠️ Falta elegir el **canal** o el **rol** de cumpleaños en el panel.');
        return reply.success(interaction, `🎂 Guardado: ${other ? `el cumpleaños de ${who} es` : 'tu cumpleaños es'} el **${birthdays.formatDate(day, month)}**.${year ? '\n🔒 El año solo se usa para decir cuántos años se cumplen; nunca se enseña.' : ''}${notes.length ? `\n\n${notes.join('\n')}` : ''}`);
      }

      if (sub === 'ver') {
        const b = await birthdays.getBirthday(gid, uid);
        if (!b) return reply.info(interaction, other ? `<@${uid}> no ha guardado su cumpleaños.` : 'Aún no has guardado tu cumpleaños. Usa `/cumpleaños poner`.');
        const [next] = (await birthdays.upcoming(gid, cfg.general?.timezone, 500)).filter((x) => x.userId === uid);
        const when = next ? (next.inDays === 0 ? ' · 🎉 **¡es hoy!**' : next.inDays === 1 ? ' · mañana' : ` · faltan **${next.inDays}** días`) : '';
        return reply.info(interaction, `🎂 ${other ? `El cumpleaños de ${who}` : 'Tu cumpleaños'}: **${birthdays.formatDate(b.day, b.month)}**${when}`);
      }

      if (sub === 'quitar') {
        const ok = await birthdays.removeBirthday(gid, uid);
        return ok ? reply.success(interaction, other ? `Cumpleaños de ${who} borrado.` : 'Tu cumpleaños se ha borrado.') : reply.info(interaction, other ? `<@${uid}> no tenía cumpleaños guardado.` : 'No tenías cumpleaños guardado.');
      }

      // proximos
      const list = await birthdays.upcoming(gid, cfg.general?.timezone, 10);
      const lines = list.map((x) => {
        const when = x.inDays === 0 ? '🎉 **¡hoy!**' : x.inDays === 1 ? 'mañana' : `en ${x.inDays} días`;
        return `🎂 <@${x.userId}> · **${birthdays.formatDate(x.day, x.month)}** · ${when}`;
      });
      return interaction.reply({
        embeds: [makeEmbed(cfg, {
          title: '🎂 Próximos cumpleaños',
          description: lines.length ? lines.join('\n') : 'Nadie ha guardado su cumpleaños todavía.\nUsa `/cumpleaños poner` para que te feliciten.',
          color: c.color || cfg.general.embedColor,
        })],
        allowedMentions: { parse: [] },
        flags: MessageFlags.Ephemeral,
      });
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
    async execute(interaction, { cfg, commands: all }) {
      const commands = all.filter((c) => (c.data.toJSON().type || 1) === 1);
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
