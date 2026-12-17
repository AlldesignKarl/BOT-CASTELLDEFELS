/**
 * Núcleo del bot: comandos, botones/formularios y tareas programadas.
 * Lo usan tanto el modo Vercel (interacciones por HTTP) como el modo con conexión permanente (gateway).
 */
const crypto = require('crypto');
const { MessageFlags, StringSelectMenuBuilder, Routes } = require('discord.js');
const db = require('../database');
const { getConfig, loadConfig, getState, setState } = require('../config');
const { reply, makeEmbed } = require('./utils/embeds');
const { isStaff } = require('./utils/permissions');
const { row } = require('./utils/helpers');
const keepAlive = require('../web/keepalive');

const moderation = require('./modules/moderation');
const community = require('./modules/community');
const staff = require('./modules/staff');

// Listas explícitas (no se leen carpetas) para que Vercel empaquete todos los archivos
const COMMAND_FILES = [
  require('./commands/comunidad'),
  require('./commands/documentos'),
  require('./commands/economia'),
  require('./commands/eventos'),
  require('./commands/moderacion'),
  require('./commands/solicitudes'),
  require('./commands/staff'),
  require('./commands/tickets'),
];
const COMPONENT_MODULES = [
  community,
  require('./modules/documents'),
  require('./modules/requests'),
  require('./modules/rules'),
  staff,
  require('./modules/tickets'),
  require('./modules/verification'),
  moderation,
  require('./modules/welcome'),
  require('./modules/economy'),
];

const commands = [];
const commandMap = new Map();
for (const exported of COMMAND_FILES) {
  for (const cmd of Array.isArray(exported) ? exported : [exported]) {
    commands.push(cmd);
    commandMap.set(cmd.data.name, cmd);
  }
}

const componentHandlers = new Map();
for (const mod of COMPONENT_MODULES) {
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
const commandsHash = () => crypto.createHash('sha1').update(JSON.stringify(commandsJson())).digest('hex');

// ───────────────────────── Registro de comandos ─────────────────────────
/** Registra los comandos en un servidor (solo si han cambiado). Funciona por REST en cualquier modo. */
async function registerCommands(client, guildId, { force = false } = {}) {
  const hash = commandsHash();
  if (!force && !process.env.FORCE_REGISTER && (await getState(guildId, 'commandsHash')) === hash) return false;
  const appId = process.env.CLIENT_ID || client.application?.id || client.user?.id;
  await client.rest.put(Routes.applicationGuildCommands(appId, guildId), { body: commandsJson() });
  await setState(guildId, 'commandsHash', hash);
  console.log(`[comandos] ${commands.length} comandos registrados en ${guildId}`);
  return true;
}

// ───────────────────────── Enrutador de interacciones ─────────────────────────
async function handleInteraction(interaction) {
  if (!interaction.inGuild() || !interaction.guild) {
    // Preguntas de verificación por privado (modo 24/7): el servidor va en el propio botón
    const m = (interaction.isMessageComponent() || interaction.isModalSubmit())
      && /^vq:(begin|next|page):(\d{16,21})(?::(\d+))?$/.exec(interaction.customId);
    if (m) {
      const guild = interaction.client.guilds.cache.get(m[2]) || await interaction.client.guilds.fetch(m[2]).catch(() => null);
      if (guild) {
        await loadConfig(guild.id, 3000);
        await verification.handleQuestions(interaction, m[1], [m[2], m[3]], { guild });
        return;
      }
    }
    if (interaction.isRepliable()) await interaction.reply({ content: 'Este bot solo funciona dentro de un servidor.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return;
  }
  // En modo Vercel ya se ha cargado hace un instante (a la vez que el servidor de Discord): no se repite la consulta
  const cfg = await loadConfig(interaction.guildId, 3000);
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
    // Seguridad: límite de comandos por persona
    if (!require('./modules/guard').commandAllowed(interaction, cfg)) {
      await reply.error(interaction, '⏳ Vas demasiado rápido. Espera unos segundos antes de usar otro comando.');
      return;
    }
    // Registro: quién usa cada comando (después de responder, para no retrasar la respuesta)
    keepAlive(require('./modules/logs').onCommand(interaction).catch(() => {}));
    await cmd.execute(interaction, ctx);
    return;
  }

  if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
    const [prefix, action, ...args] = interaction.customId.split(':');
    const handler = componentHandlers.get(prefix);
    if (handler) await handler(interaction, action, args, ctx);
  }
}

/** Ejecuta la interacción y, si algo falla, avisa al usuario sin mostrar detalles internos. */
async function dispatch(interaction) {
  try {
    await handleInteraction(interaction);
  } catch (err) {
    const ref = crypto.randomBytes(3).toString('hex');
    console.error(`[interacción ${ref}]`, interaction.customId || interaction.commandName, err);
    if (interaction.isRepliable()) {
      await reply.error(interaction, `Ha ocurrido un error inesperado. Si se repite, avisa al staff (código \`${ref}\`).`).catch(() => {});
    }
  }
}

// ───────────────────────── Tareas programadas ─────────────────────────
/**
 * Caducidad de sanciones, fin de sorteos/encuestas/votaciones e inactividades.
 * Usa un bloqueo en la base de datos para que nunca se ejecute dos veces a la vez
 * (la pieza 24/7, el cron de Vercel y las visitas al panel pueden lanzarla).
 */
async function runScheduledTasks(client, { lockMs = 50_000 } = {}) {
  if (!(await db.lock('scheduler', lockMs))) return false;
  try {
    await moderation.expireDue(client).catch((e) => console.error('[tareas] sanciones', e?.message || e));
    await community.processDue(client).catch((e) => console.error('[tareas] comunidad', e?.message || e));
    await staff.processInactivity(client).catch((e) => console.error('[tareas] inactividad', e?.message || e));
    await db.cleanup().catch(() => {});
  } finally {
    await db.kvDel('scheduler').catch(() => {});
  }
  return true;
}

/** Igual que runScheduledTasks pero como mucho una vez cada `everyMs` (para lanzarla "de paso" en visitas). */
async function maybeRunScheduledTasks(client, everyMs = 60_000) {
  if (!(await db.lock('scheduler:recent', everyMs))) return false;
  return runScheduledTasks(client);
}

module.exports = {
  commands, commandMap, componentHandlers, commandsJson, commandsHash,
  registerCommands, handleInteraction, dispatch, runScheduledTasks, maybeRunScheduledTasks,
};
