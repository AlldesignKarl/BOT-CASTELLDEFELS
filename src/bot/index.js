const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  Client, GatewayIntentBits, Partials, Events, ActivityType, MessageFlags, StringSelectMenuBuilder,
} = require('discord.js');
const { getConfig, getState, setState } = require('../config');
const { reply, makeEmbed } = require('./utils/embeds');
const { isStaff } = require('./utils/permissions');
const { row } = require('./utils/helpers');

const welcome = require('./modules/welcome');
const staff = require('./modules/staff');
const tickets = require('./modules/tickets');
const moderation = require('./modules/moderation');
const community = require('./modules/community');

// ───────────────────────── Carga de comandos y componentes ─────────────────────────
const commands = [];
const commandMap = new Map();
for (const file of fs.readdirSync(path.join(__dirname, 'commands')).filter((f) => f.endsWith('.js'))) {
  const exported = require(path.join(__dirname, 'commands', file));
  for (const cmd of Array.isArray(exported) ? exported : [exported]) {
    commands.push(cmd);
    commandMap.set(cmd.data.name, cmd);
  }
}

const componentHandlers = new Map();
for (const file of fs.readdirSync(path.join(__dirname, 'modules')).filter((f) => f.endsWith('.js'))) {
  const mod = require(path.join(__dirname, 'modules', file));
  for (const [prefix, handler] of Object.entries(mod.components || {})) componentHandlers.set(prefix, handler);
}

// Selector de categorías de /ayuda
componentHandlers.set('help', async (interaction) => {
  const cfg = getConfig(interaction.guildId);
  const cat = interaction.values[0];
  const cats = [...new Set(commands.map((c) => c.category || 'Otros'))];
  const embed = makeEmbed(cfg, {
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
    .addOptions(cats.map((c) => ({ label: c, value: c, default: c === cat })));
  return interaction.update({ embeds: [embed], components: [row(select)] });
});

const commandsJson = () => commands.map((c) => c.data.toJSON());

// ───────────────────────── Registro de comandos ─────────────────────────
async function registerCommands(guild) {
  const body = commandsJson();
  const hash = crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex');
  if (getState(guild.id, 'commandsHash') === hash && !process.env.FORCE_REGISTER) return;
  try {
    await guild.commands.set(body);
    setState(guild.id, 'commandsHash', hash);
    console.log(`[comandos] ${body.length} comandos registrados en ${guild.name}`);
  } catch (err) {
    console.error(`[comandos] Error registrando en ${guild.name}:`, err.message);
  }
}

// ───────────────────────── Enrutador de interacciones ─────────────────────────
async function handleInteraction(interaction) {
  if (!interaction.inGuild() || !interaction.guild) {
    if (interaction.isRepliable()) await interaction.reply({ content: 'Este bot solo funciona dentro de un servidor.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return;
  }
  const cfg = getConfig(interaction.guildId);
  const ctx = { client: interaction.client, cfg, commands };

  if (interaction.isAutocomplete()) {
    const cmd = commandMap.get(interaction.commandName);
    if (cmd?.autocomplete) await cmd.autocomplete(interaction, ctx).catch(() => interaction.respond([]).catch(() => {}));
    return;
  }

  if (interaction.isChatInputCommand()) {
    const cmd = commandMap.get(interaction.commandName);
    if (!cmd) return;
    // Canales de comandos
    const cc = cfg.commands;
    if (cc.enabled && cc.channels.length && !cc.channels.includes(interaction.channelId) && !cc.exemptCommands.includes(interaction.commandName)
      && !(cc.staffBypass && isStaff(interaction.member, cfg))) {
      const list = cc.channels.map((c) => `<#${c}>`).join(', ');
      await reply.error(interaction, (cc.blockedMessage || 'Usa los comandos en {channels}').replace('{channels}', list));
      return;
    }
    await cmd.execute(interaction, ctx);
    return;
  }

  if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
    const [prefix, action, ...args] = interaction.customId.split(':');
    const handler = componentHandlers.get(prefix);
    if (handler) await handler(interaction, action, args, ctx);
  }
}

// ───────────────────────── Tareas periódicas ─────────────────────────
function startScheduler(client) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await moderation.expireDue(client);
      await community.processDue(client);
      await staff.processInactivity(client);
    } catch (err) {
      console.error('[tareas]', err?.message || err);
    } finally {
      running = false;
    }
  };
  setInterval(tick, 30_000);
  setTimeout(tick, 5_000);
  // Equipo de staff: refresco de seguridad cada 30 minutos
  setInterval(() => {
    for (const guild of client.guilds.cache.values()) staff.refreshStaffTeams(guild).catch(() => {});
  }, 30 * 60_000);
}

// ───────────────────────── Arranque ─────────────────────────
async function startBot() {
  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    console.error('\n❌ Falta DISCORD_TOKEN en el archivo .env. Lee el README (paso 2) para obtenerlo.\n');
    process.exit(1);
  }

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildModeration,
    ],
    partials: [Partials.GuildMember, Partials.User, Partials.Channel, Partials.Message],
    allowedMentions: { parse: ['users', 'roles'], repliedUser: false },
  });
  client.botCommands = commands;

  client.once(Events.ClientReady, async (c) => {
    console.log(`✅ Conectado como ${c.user.tag} en ${c.guilds.cache.size} servidor(es)`);
    const { BOT_PERMISSIONS } = require('../web/server');
    const invite = `https://discord.com/oauth2/authorize?client_id=${c.application?.id || c.user.id}&scope=bot+applications.commands&permissions=${BOT_PERMISSIONS}`;
    console.log(`🔗 Enlace para meter el bot en vuestro servidor:\n   ${invite}`);
    if (!c.guilds.cache.size) console.log('ℹ️  El bot todavía no está en ningún servidor: abre el enlace de arriba y elige vuestro servidor.');
    c.user.setPresence({ activities: [{ name: process.env.BOT_STATUS || 'Castelldefels RP', type: ActivityType.Watching }], status: 'online' });
    for (const guild of c.guilds.cache.values()) {
      await registerCommands(guild);
      await guild.members.fetch().catch((e) => console.warn(`[miembros] ${guild.name}: ${e.message} (¿activaste el intent SERVER MEMBERS?)`));
    }
    startScheduler(c);
  });

  client.on(Events.GuildCreate, async (guild) => {
    console.log(`➕ Añadido a ${guild.name}`);
    await registerCommands(guild);
    await guild.members.fetch().catch(() => {});
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      await handleInteraction(interaction);
    } catch (err) {
      console.error('[interacción]', interaction.customId || interaction.commandName, err);
      if (interaction.isRepliable()) await reply.error(interaction, `Ha ocurrido un error inesperado.\n\`${String(err?.message || err).slice(0, 300)}\``).catch(() => {});
    }
  });

  client.on(Events.GuildMemberAdd, (m) => welcome.onMemberJoin(m).catch((e) => console.error('[entrada]', e)));
  client.on(Events.GuildMemberRemove, (m) => welcome.onMemberLeave(m).catch((e) => console.error('[salida]', e)));
  client.on(Events.GuildMemberUpdate, (o, n) => {
    try {
      staff.onMemberRolesChanged(o, n);
    } catch (e) {
      console.error('[roles]', e);
    }
  });
  client.on(Events.ChannelDelete, (ch) => tickets.onChannelDelete(ch));
  client.on(Events.Error, (e) => console.error('[discord]', e));
  client.on(Events.Warn, (w) => console.warn('[discord]', w));

  try {
    await client.login(token);
  } catch (err) {
    console.error('\n❌ No se pudo iniciar sesión en Discord:', err.message);
    if (/disallowed intents/i.test(err.message)) {
      console.error('👉 Activa "SERVER MEMBERS INTENT" y "MESSAGE CONTENT INTENT" en https://discord.com/developers/applications → tu app → Bot.\n');
    } else if (/token/i.test(err.message)) {
      console.error('👉 El DISCORD_TOKEN no es válido. Cópialo de nuevo desde el portal de desarrolladores (Bot → Reset Token).\n');
    }
    process.exit(1);
  }
  return client;
}

module.exports = { startBot, commands, commandsJson };
