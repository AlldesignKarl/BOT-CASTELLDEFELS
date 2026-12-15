/**
 * Bot con conexión permanente a Discord (gateway).
 *
 * Se usa en dos casos:
 *  - Pieza 24/7 ("compañero") junto a Vercel: bienvenidas, despedidas, autoroles, blacklist al entrar,
 *    tickets borrados y tareas programadas. Los comandos los atiende Vercel.
 *  - Todo en uno en tu propio PC/servidor (sin Vercel): también atiende los comandos.
 */
const { Client, GatewayIntentBits, Partials, Events, ActivityType } = require('discord.js');
const { loadConfig } = require('../config');
const core = require('./core');
const welcome = require('./modules/welcome');
const staff = require('./modules/staff');
const tickets = require('./modules/tickets');

function startScheduler(client) {
  // Latido: avisa a Vercel de que la pieza 24/7 está encendida (así no se duplican bienvenidas)
  const { HEARTBEAT_KEY } = require('./modules/memberWatch');
  const beat = () => require('../database').kvSet(HEARTBEAT_KEY, Date.now(), 5 * 60_000).catch(() => {});
  setInterval(beat, 60_000);
  beat();
  const tick = () => core.runScheduledTasks(client).catch((err) => console.error('[tareas]', err?.message || err));
  setInterval(tick, 30_000);
  setTimeout(tick, 5_000);
  // Equipos de staff: refresco de seguridad cada 30 minutos
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      await loadConfig(guild.id).catch(() => {});
      await staff.refreshStaffTeams(guild).catch(() => {});
    }
  }, 30 * 60_000);
  // Mantiene "despierto" el panel de Vercel para que los comandos respondan más rápido
  const panel = process.env.DASHBOARD_URL;
  if (panel && /^https:\/\//.test(panel)) {
    const ping = () => fetch(`${panel.replace(/\/+$/, '')}/api/health`).catch(() => {});
    setInterval(ping, 4 * 60_000);
    ping();
  }
}

async function startBot() {
  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    console.error('\n❌ Falta DISCORD_TOKEN en el archivo .env. Lee el README para obtenerlo.\n');
    process.exit(1);
  }

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildModeration,
    ],
    partials: [Partials.GuildMember, Partials.User, Partials.Channel, Partials.Message],
    allowedMentions: { parse: ['users', 'roles'], repliedUser: false },
  });

  const withConfig = (guildId, label, fn) => loadConfig(guildId, 5000).then(fn).catch((e) => console.error(`[${label}]`, e?.message || e));

  client.once(Events.ClientReady, async (c) => {
    console.log(`✅ Conectado como ${c.user.tag} en ${c.guilds.cache.size} servidor(es)`);
    const { BOT_PERMISSIONS } = require('../web/server');
    const invite = `https://discord.com/oauth2/authorize?client_id=${c.application?.id || c.user.id}&scope=bot+applications.commands&permissions=${BOT_PERMISSIONS}`;
    console.log(`🔗 Enlace para meter el bot en vuestro servidor:\n   ${invite}`);
    if (!c.guilds.cache.size) console.log('ℹ️  El bot todavía no está en ningún servidor: abre el enlace de arriba y elige vuestro servidor.');
    c.user.setPresence({ activities: [{ name: process.env.BOT_STATUS || 'Castelldefels RP', type: ActivityType.Watching }], status: 'online' });
    for (const guild of c.guilds.cache.values()) {
      await core.registerCommands(c, guild.id).catch((e) => console.error(`[comandos] ${guild.name}:`, e.message));
      await guild.members.fetch().catch((e) => console.warn(`[miembros] ${guild.name}: ${e.message} (¿activaste el intent SERVER MEMBERS?)`));
    }
    startScheduler(c);
  });

  client.on(Events.GuildCreate, async (guild) => {
    console.log(`➕ Añadido a ${guild.name}`);
    await core.registerCommands(client, guild.id, { force: true }).catch((e) => console.error('[comandos]', e.message));
    await guild.members.fetch().catch(() => {});
  });

  // Si en el portal de Discord NO hay "Interactions Endpoint URL", los comandos llegan por aquí
  client.on(Events.InteractionCreate, (interaction) => core.dispatch(interaction));

  client.on(Events.GuildMemberAdd, (m) => withConfig(m.guild.id, 'entrada', () => welcome.onMemberJoin(m)));
  client.on(Events.GuildMemberRemove, (m) => withConfig(m.guild.id, 'salida', () => welcome.onMemberLeave(m)));
  client.on(Events.GuildMemberUpdate, (o, n) => withConfig(n.guild.id, 'roles', () => staff.onMemberRolesChanged(o, n)));
  client.on(Events.ChannelDelete, (ch) => {
    if (ch.guild) withConfig(ch.guild.id, 'canales', () => tickets.onChannelDelete(ch));
  });
  client.on(Events.Error, (e) => console.error('[discord]', e));
  client.on(Events.Warn, (w) => console.warn('[discord]', w));

  try {
    await client.login(token);
  } catch (err) {
    console.error('\n❌ No se pudo iniciar sesión en Discord:', err.message);
    if (/disallowed intents/i.test(err.message)) {
      console.error('👉 Activa "SERVER MEMBERS INTENT" en https://discord.com/developers/applications → tu app → Bot.\n');
    } else if (/token/i.test(err.message)) {
      console.error('👉 El DISCORD_TOKEN no es válido. Cópialo de nuevo desde el portal de desarrolladores (Bot → Reset Token).\n');
    }
    process.exit(1);
  }
  return client;
}

module.exports = { startBot, commands: core.commands, commandsJson: core.commandsJson };
