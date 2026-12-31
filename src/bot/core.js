/**
 * Núcleo del bot: comandos, botones/formularios y tareas programadas.
 * Lo usan tanto el modo Vercel (interacciones por HTTP) como el modo con conexión permanente (gateway).
 */
const crypto = require('crypto');
const { MessageFlags, Routes } = require('discord.js');
const db = require('../database');
const { getConfig, loadConfig, getState, setState } = require('../config');
const { reply, makeEmbed } = require('./utils/embeds');
const { isStaff } = require('./utils/permissions');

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
  require('./commands/astrix'),
  require('./commands/seguridad'),
  require('./commands/botscan'),
  require('./commands/ia'),
];
// Solo para la cuenta creadora: va aparte para que no salga en /ayuda, en el panel ni en los demás servidores
const creatorCommand = require('./commands/creador');
/** Categorías de comandos que son de ASTRIX Premium (categoría → nombre que se enseña). */
const PREMIUM_CATEGORIES = { 'Economía': 'La economía', IA: 'La IA de ASTRIX' };

const COMPONENT_MODULES = [
  require('./modules/intelCards'),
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
  require('./modules/shifts'),
  require('./modules/suggestions'),
  require('./modules/forms'),
  require('./modules/erlc'),
  require('./modules/reports'),
  require('./modules/securityScan'),
  require('./modules/drillCard'),
  require('./modules/secActions'),
  require('./modules/mind'),
  require('./modules/templates'),
  require('./modules/trust'),
  creatorCommand,
];

const commands = [];
const commandMap = new Map();
for (const exported of COMMAND_FILES) {
  for (const cmd of Array.isArray(exported) ? exported : [exported]) {
    commands.push(cmd);
    commandMap.set(cmd.data.name, cmd);
  }
}

/** Comando de barra (no los del menú de clic derecho). */
const isSlash = (c) => (c.data.toJSON().type || 1) === 1;

const componentHandlers = new Map();
for (const mod of COMPONENT_MODULES) {
  for (const [prefix, handler] of Object.entries(mod.components || {})) componentHandlers.set(prefix, handler);
}

// Selector de categorías de /ayuda
componentHandlers.set('help', async (interaction) => {
  const cfg = getConfig(interaction.guildId);
  const { helpPayload } = require('./utils/help');
  return interaction.update(await helpPayload({ client: interaction.client, guildId: interaction.guildId, cfg, commands, cat: interaction.values[0] }));
});

const commandsJson = () => commands.map((c) => c.data.toJSON());
/** Los de un servidor: los de todos y, donde toque, /creador. */
async function commandsFor(client, guildId) {
  const list = commandsJson();
  if (await require('./modules/creator').here(client, guildId).catch(() => false)) list.push(creatorCommand.data.toJSON());
  return list;
}
const commandsHash = (list = commandsJson()) => crypto.createHash('sha1').update(JSON.stringify(list)).digest('hex');

// ───────────────────────── Registro de comandos ─────────────────────────
/**
 * Los comandos solo se pueden registrar en la aplicación a la que pertenece el token, así que se usa
 * siempre esa (la que dice Discord), no CLIENT_ID: si CLIENT_ID fuera de otra aplicación, Discord
 * rechazaría el registro y se quedarían los comandos antiguos.
 */
let appIdMemo = null;
async function resolveAppId(client) {
  if (appIdMemo) return appIdMemo;
  const app = await client.rest.get(Routes.currentApplication()).catch(() => null);
  if (app?.id) appIdMemo = app.id;
  return appIdMemo || client.application?.id || client.user?.id || process.env.CLIENT_ID;
}

/** Huella de lo que importa de cada comando, para comparar lo nuestro con lo que tiene Discord. */
function commandsShape(list) {
  const norm = (o, top) => ({
    n: o.name,
    d: o.description || '',
    t: o.type || 1,
    r: top ? null : !!o.required,
    a: !!o.autocomplete,
    ch: (o.channel_types || []).slice().sort(),
    c: (o.choices || []).map((c) => [c.name, String(c.value)]),
    mn: o.min_value ?? null,
    mx: o.max_value ?? null,
    ml: o.min_length ?? null,
    xl: o.max_length ?? null,
    p: top ? (o.default_member_permissions ?? null) : null,
    o: (o.options || []).map((x) => norm(x, false)),
  });
  return JSON.stringify((list || []).map((c) => norm(c, true)).sort((a, b) => a.n.localeCompare(b.n)));
}

/** Lo que tiene Discord ahora mismo en este servidor, comparado con los comandos del bot. */
async function commandsStatus(client, guildId) {
  const appId = await resolveAppId(client);
  const remote = await client.rest.get(Routes.applicationGuildCommands(appId, guildId));
  const local = await commandsFor(client, guildId);
  const byName = new Map(remote.map((c) => [c.name, c]));
  const changed = [];
  for (const c of local) {
    const r = byName.get(c.name);
    if (!r || commandsShape([r]) !== commandsShape([c])) changed.push(c.name);
  }
  const extra = remote.filter((r) => !local.some((c) => c.name === r.name)).map((r) => r.name);
  return { appId, upToDate: !changed.length && !extra.length, remote: remote.length, local: local.length, changed, extra };
}

const verified = new Map(); // servidor → { base, hash, at }: lo ya comprobado en esta instancia
const registering = new Map();

/**
 * Registra los comandos en un servidor si hace falta. La primera vez en cada instancia se comprueba en
 * Discord lo que hay de verdad (no basta con lo guardado en la base de datos); después, nada.
 * Devuelve true si se han subido de nuevo.
 */
async function registerCommands(client, guildId, { force = false } = {}) {
  const base = commandsHash();
  const known = verified.get(guildId);
  // Dónde sale /creador se vuelve a mirar cada hora: el servidor puede cambiar de dueño
  if (!force && !process.env.FORCE_REGISTER && known?.base === base && Date.now() - known.at < 3_600_000) return false;
  if (registering.has(guildId)) return registering.get(guildId);
  const job = (async () => {
    const list = await commandsFor(client, guildId);
    const hash = commandsHash(list);
    if (!force && known?.hash === hash) { verified.set(guildId, { base, hash, at: Date.now() }); return false; }
    const appId = await resolveAppId(client);
    if (!force && !process.env.FORCE_REGISTER) {
      const remote = await client.rest.get(Routes.applicationGuildCommands(appId, guildId)).catch(() => null);
      if (remote && commandsShape(remote) === commandsShape(list)) {
        verified.set(guildId, { base, hash, at: Date.now() });
        if ((await getState(guildId, 'commandsHash').catch(() => null)) !== hash) await setState(guildId, 'commandsHash', hash).catch(() => {});
        return false;
      }
    }
    await client.rest.put(Routes.applicationGuildCommands(appId, guildId), { body: list });
    verified.set(guildId, { base, hash, at: Date.now() });
    await setState(guildId, 'commandsHash', hash).catch(() => {});
    console.log(`[comandos] ${list.length} comandos registrados en ${guildId} (aplicación ${appId})`);
    return true;
  })().finally(() => registering.delete(guildId));
  registering.set(guildId, job);
  return job;
}

// ───────────────────────── Permisos por comando ─────────────────────────
/** Devuelve el motivo si esta persona no puede usar este comando aquí (o null si puede). */
function commandDenied(interaction, cfg) {
  const cc = cfg.commands || {};
  const name = interaction.commandName;
  const { isAdmin, hasAnyRole } = require('./utils/permissions');
  if ((cc.disabledCommands || []).includes(name)) return `El comando **/${name}** está desactivado en este servidor.`;
  const admin = isAdmin(interaction.member, cfg);
  if (admin) return null;
  if ((cc.blockedRoles || []).length && hasAnyRole(interaction.member, cc.blockedRoles)) return 'Tienes un rol que no puede usar los comandos del bot.';
  if ((cc.adminOnlyCommands || []).includes(name)) return `**/${name}** solo lo puede usar Administración.`;
  if ((cc.staffOnlyCommands || []).includes(name) && !isStaff(interaction.member, cfg)) return `**/${name}** solo lo puede usar el staff.`;
  return null;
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
    // Estrellas del mensaje privado que llega al cerrarse un ticket
    const st = interaction.isButton() && /^rate:ticket:(\d{16,21}):(\d+):([1-5])$/.exec(interaction.customId);
    if (st) {
      const guild = interaction.client.guilds.cache.get(st[1]) || await interaction.client.guilds.fetch(st[1]).catch(() => null);
      if (guild) {
        await loadConfig(guild.id, 3000);
        await staff.rateTicket(interaction, guild, Number(st[2]), Number(st[3]));
        return;
      }
    }
    if (interaction.isRepliable()) await interaction.reply({ content: 'Este bot solo funciona dentro de un servidor.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return;
  }
  // En modo Vercel ya se ha cargado hace un instante (a la vez que el servidor de Discord): no se repite la consulta
  require('./utils/guildNames').set(interaction.guildId, interaction.guild?.name);
  const cfg = await loadConfig(interaction.guildId, 3000);
  const ctx = { client: interaction.client, cfg, commands };

  // /creador: comprueba la cuenta él mismo. Sin los límites del servidor y sin apuntarlo en sus registros
  if (interaction.commandName === creatorCommand.data.name) {
    if (interaction.isAutocomplete()) await creatorCommand.autocomplete(interaction).catch(() => interaction.respond([]).catch(() => {}));
    else if (interaction.isChatInputCommand()) await creatorCommand.execute(interaction);
    return;
  }

  if (interaction.isAutocomplete()) {
    const cmd = commandMap.get(interaction.commandName);
    if (cmd?.autocomplete) await cmd.autocomplete(interaction, ctx).catch(() => interaction.respond([]).catch(() => {}));
    return;
  }

  if (interaction.isChatInputCommand() || interaction.isContextMenuCommand()) {
    const cmd = commandMap.get(interaction.commandName);
    if (!cmd) return;
    // Permisos por comando (panel → Comandos y permisos)
    const denied = commandDenied(interaction, cfg);
    if (denied) {
      await reply.error(interaction, denied);
      return;
    }
    // Canales de comandos
    const cc = cfg.commands;
    if (cc.enabled && cc.channels.length && !cc.channels.includes(interaction.channelId) && !cc.exemptCommands.includes(interaction.commandName)
      && !(cc.staffBypass && isStaff(interaction.member, cfg))) {
      const list = cc.channels.map((c) => `<#${c}>`).join(', ');
      await reply.error(interaction, (cc.blockedMessage || 'Usa los comandos en {channels}').replace('{channels}', list));
      return;
    }
    // Seguridad: límite de comandos por persona
    if (cfg.security?.enabled && cfg.security.cmdLimit && !require('./modules/guard').commandAllowed(interaction, cfg)) {
      await reply.error(interaction, '⏳ Vas demasiado rápido. Espera unos segundos antes de usar otro comando.');
      return;
    }
    // ASTRIX Premium: categorías de comandos que solo funcionan con Premium (la economía)
    const premiumFeature = PREMIUM_CATEGORIES[cmd.category];
    if (premiumFeature) {
      const premium = require('./modules/premium');
      if (!(await premium.isPremium(interaction.guildId))) {
        await reply.info(interaction, premium.lockedText(premiumFeature));
        return;
      }
    }
    // Plan gratis con más miembros de la cuenta: los extras se paran, la seguridad no
    const stopped = await require('./modules/memberLimit').commandPaused(interaction);
    if (stopped) {
      await reply.info(interaction, stopped);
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
    if (await require('./modules/power').answer(interaction)) return;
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
  if (await require('./modules/power').check()) return false;
  if (!(await db.lock('scheduler', lockMs))) return false;
  try {
    await require('./utils/emojis').ready(client);
    await moderation.expireDue(client).catch((e) => console.error('[tareas] sanciones', e?.message || e));
    await community.processDue(client).catch((e) => console.error('[tareas] comunidad', e?.message || e));
    await staff.processInactivity(client).catch((e) => console.error('[tareas] inactividad', e?.message || e));
    await require('./modules/shifts').processShifts(client).catch((e) => console.error('[tareas] turnos', e?.message || e));
    await require('./modules/birthdays').processBirthdays(client).catch((e) => console.error('[tareas] cumpleaños', e?.message || e));
    await require('./utils/emojis').ensure(client, { upload: true }).catch(() => {});
    await require('./modules/backup').processDue(client).catch((e) => console.error('[tareas] copias', e?.message || e));
    await require('./modules/memberLimit').check(client).catch((e) => console.error('[tareas] máximo de miembros', e?.message || e));
    await require('./modules/invites').processDue(client).catch((e) => console.error('[tareas] invitaciones', e?.message || e));
    await require('./modules/templates').resumeLater(client).catch((e) => console.error('[tareas] plantilla', e?.message || e));
    await require('./modules/blacklist').resume(client).catch((e) => console.error('[tareas] lista negra', e?.message || e));
    await db.cleanup().catch(() => {});
  } finally {
    await db.kvDel('scheduler').catch(() => {});
  }
  // Van fuera del bloqueo: pueden tardar unos segundos y no deben retrasar lo de los servidores
  await require('./modules/botIntel').processDue(client, { budget: 15_000 }).catch((e) => console.error('[tareas] bot intelligence', e?.message || e));
  await require('./modules/finder').processDue({ budget: 20_000 }).catch((e) => console.error('[tareas] bot finder', e?.message || e));
  return true;
}

/** Igual que runScheduledTasks pero como mucho una vez cada `everyMs` (para lanzarla "de paso" en visitas). */
async function maybeRunScheduledTasks(client, everyMs = 60_000) {
  if (await require('./modules/power').check()) return false;
  if (!(await db.lock('scheduler:recent', everyMs))) return false;
  // De paso, que la tarea de cada minuto siga viva (cron-job.org la apaga si falla muchas veces)
  const base = require('../host').remote && require('./utils/storedImages').publicBase();
  if (base) await require('./modules/cronJob').selfCheck(`${base}/api/cron`).catch(() => {});
  return runScheduledTasks(client);
}

module.exports = {
  commands, commandMap, creatorCommand, componentHandlers, commandsJson, commandsFor, commandsHash,
  registerCommands, commandsStatus, commandDenied, isSlash, commandsShape, handleInteraction, dispatch, runScheduledTasks, maybeRunScheduledTasks,
};
