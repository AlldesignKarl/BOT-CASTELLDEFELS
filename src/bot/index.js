/**
 * Bot con conexión permanente a Discord (gateway).
 *
 * Se usa en dos casos:
 *  - Pieza 24/7 ("compañero") junto a Vercel: bienvenidas, despedidas, autoroles, blacklist al entrar,
 *    tickets borrados y tareas programadas. Los comandos los atiende Vercel (y este bot si Vercel para la web: modules/failover.js).
 *  - Todo en uno en tu propio PC/servidor (sin Vercel): también atiende los comandos.
 */
const { Client, GatewayIntentBits, Partials, Events, ActivityType, Options } = require('discord.js');
const { loadConfig, getConfig } = require('../config');
const core = require('./core');
const welcome = require('./modules/welcome');
const staff = require('./modules/staff');
const tickets = require('./modules/tickets');
const logs = require('./modules/logs');
const modWatch = require('./modules/modWatch');
const link = require('./modules/link');
const selfGuard = require('./modules/selfGuard');
const power = require('./modules/power');
const db = require('../database');

/** Versión del código (para verla en el panel). */
function version() {
  if (process.env.ASTRIX_VERSION) return process.env.ASTRIX_VERSION;
  try { return require('child_process').execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; }
}

/**
 * Lo que discord.js guarda en memoria. Los mensajes (200 por canal si no se dice nada) no los vuelve a leer nadie:
 * cada uno se revisa al llegar y se suelta. Miembros, roles y canales sí hacen falta para la seguridad.
 */
const MEMORY = Object.fromEntries(['MessageManager', 'ReactionManager', 'ReactionUserManager', 'PresenceManager', 'GuildScheduledEventManager',
  'StageInstanceManager', 'ThreadMemberManager', 'AutoModerationRuleManager', 'GuildInviteManager', 'GuildBanManager', 'GuildStickerManager',
  'BaseGuildEmojiManager', 'GuildEmojiManager', 'ApplicationCommandManager'].map((k) => [k, 0]));

/** Una sola vez: la IA decide sola las entrevistas en los servidores del creador (lo pidió así; en los demás lo activa cada uno). */
async function ownAiReview(client) {
  const db = require('../database'); const key = 'once:ai-review';
  if (await db.kvGet(key)) return;
  for (const guild of client.guilds.cache.values()) {
    if (!(await require('./modules/creator').isCreator(client, guild.ownerId))) continue;
    const v = (await loadConfig(guild.id)).verification;
    if (v.captcha === 'questions' && !v.aiReview) await require('../config').patchModule(guild.id, 'verification', { aiReview: true });
  }
  await db.kvSet(key, 1);
}

function startScheduler(client) {
  // Aviso a Vercel cada minuto: mientras llegue, allí no se hacen las revisiones (ver modules/link.js)
  const v = version();
  const info = () => ({ v, at: require('../where').self(), ...require('./modules/liveStats').gateway(client), guilds: client.guilds.cache.size, ping: Math.max(0, Math.round(client.ws.ping)), mem: Math.round(process.memoryUsage().rss / 1048576), up: Math.round(process.uptime()), cap: require('../together').memory(), pw: power.version(), off: power.isOff(), am: require('./modules/automodLive').report(), dm: welcome.dmReport([...client.guilds.cache.keys()]), vq: require('./modules/verification').report([...client.guilds.cache.keys()]) });
  let beatAt = 0;
  const beat = async () => {
    beatAt = Date.now();
    require('./utils/bitmaps').tidy();
    await link.beat(info());
    await require('./modules/failover').check(client); // si Vercel ha parado la web, los comandos los atiende este bot
  };
  setInterval(beat, 60_000);
  beat();
  link.onLocal(beat);
  // Un servidor o un canal de más o de menos: se avisa ya, para que las cifras de la portada cambien al momento (como mucho cada 15 s)
  let early = null;
  const soon = () => { early ||= setTimeout(() => { early = null; beat(); }, Math.max(3000, beatAt + 15_000 - Date.now())); };
  for (const e of [Events.GuildCreate, Events.GuildDelete, Events.ChannelCreate, Events.ChannelDelete]) client.on(e, soon);
  let stopping = false;
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, async () => {
      if (stopping) return;
      stopping = true;
      await Promise.all([link.beat(info(), { stop: true }), Promise.race([Promise.all([require('./modules/history').flush(client, { force: true }).catch(() => {}), require('./modules/botIntel').flush({ force: true }).catch(() => {})]), new Promise((r) => { setTimeout(r, 3000); })])]);
      process.exit(0);
    });
  }
  // Tareas programadas (sorteos, sanciones que terminan…): cada 30 s mientras la base de datos se esté usando;
  // si está dormida, cada 20 min, para no gastar sus horas gratis
  let tasksAt = 0;
  const tick = async () => {
    const before = db.lastUse();
    if (Date.now() - before > 3 * 60_000 && Date.now() - tasksAt < 20 * 60_000) return;
    tasksAt = Date.now();
    await core.runScheduledTasks(client).catch((err) => console.error('[tareas]', err?.message || err));
    await require('./modules/history').flush(client).catch((err) => console.error('[resumen]', err?.message || err));
    await require('./modules/botIntel').flush().catch((err) => console.error('[bot intelligence]', err?.message || err));
    db.forgetUse(before);
  };
  setInterval(tick, 30_000);
  setTimeout(tick, 5_000);
  // Registros y automoderación: registro de auditoría y flood cada minuto
  const modTick = async () => !power.isOff() && modWatch.tickAll(client, {
    live: true, // los mensajes ya se revisan al llegar
    listBotGuilds: async () => [...client.guilds.cache.values()].map((g) => ({ id: g.id })),
    getGuild: async (id) => client.guilds.cache.get(id) || null,
  }).catch((err) => console.error('[vigía moderación]', err?.message || err));
  setInterval(modTick, 60_000);
  setTimeout(modTick, 10_000);
  // ER:LC en directo (Premium): estado y registros del juego cada minuto
  const erlcTick = async () => !power.isOff() && require('./modules/erlc').tickAll(client, {
    listBotGuilds: async () => [...client.guilds.cache.values()].map((g) => ({ id: g.id })),
  }).catch((err) => console.error('[erlc]', err?.message || err));
  setInterval(erlcTick, 60_000);
  setTimeout(erlcTick, 15_000);
  // Equipos de staff: refresco de seguridad cada 30 minutos
  setInterval(async () => {
    if (power.isOff()) return;
    for (const guild of client.guilds.cache.values()) {
      await loadConfig(guild.id).catch(() => {});
      await staff.refreshStaffTeams(guild).catch(() => {});
    }
  }, 30 * 60_000);
  // Interruptor general: al cambiar, la web se entera ya. Al volver, se mira otra vez cómo está cada servidor
  power.watch((off) => {
    presence(client);
    beat();
    if (off) return;
    for (const guild of client.guilds.cache.values()) try { selfGuard.remember(guild); } catch { /* se mirará cuando cambie un rol */ }
    tick();
    modTick();
  });
}

/** Lo que se ve al lado del nombre del bot. Apagado con el interruptor general: desconectado. */
const presence = (c) => c.user.setPresence(power.isOff() ? { status: 'invisible', activities: [] }
  : { activities: [{ name: process.env.BOT_STATUS || `${require('../brand').name} · servidores de rol`, type: ActivityType.Watching }], status: 'online' });

async function startBot() {
  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    console.error('\n❌ Falta DISCORD_TOKEN en el archivo .env. Lee el README para obtenerlo.\n');
    process.exit(1);
  }

  const build = (withContent) => {
    require('./modules/automodLive').stats.content = withContent;
    const client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildModeration,
        GatewayIntentBits.GuildVoiceStates, // avisos de voz
        GatewayIntentBits.GuildMessages, // canal trampa, escudo e IA al instante
        ...(withContent ? [GatewayIntentBits.MessageContent] : []),
      ],
      partials: [Partials.GuildMember, Partials.User, Partials.Channel, Partials.Message],
      makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, ...MEMORY }),
      allowedMentions: { parse: ['users', 'roles'], repliedUser: false },
      ...(process.env.DISCORD_API_URL ? { rest: { api: process.env.DISCORD_API_URL } } : {}), // solo para pruebas
    });
    power.guard(client);
    require('./modules/channelLook').install(client);
    require('./utils/emojis').install(client);

    // Con el interruptor general apagado, lo que pasa en los servidores no se atiende
    const on = (event, fn) => client.on(event, (...a) => { if (!power.isOff()) fn(...a); });
    const withConfig = (guildId, label, fn) => loadConfig(guildId, link.cfgTtl()).then(fn).catch((e) => console.error(`[${label}]`, e?.message || e));

    client.once(Events.ClientReady, async (c) => {
      console.log(`✅ Conectado como ${c.user.tag} en ${c.guilds.cache.size} servidor(es)`);
      const { BOT_PERMISSIONS } = require('../web/server');
      const invite = `https://discord.com/oauth2/authorize?client_id=${c.application?.id || c.user.id}&scope=bot+applications.commands&permissions=${BOT_PERMISSIONS}`;
      console.log(`🔗 Enlace para meter el bot en vuestro servidor:\n   ${invite}`);
      if (!c.guilds.cache.size) console.log('ℹ️  El bot todavía no está en ningún servidor: abre el enlace de arriba y elige vuestro servidor.');
      presence(c);
      for (const guild of c.guilds.cache.values()) {
        await loadConfig(guild.id).catch((e) => console.error('[config]', e?.message));
        await core.registerCommands(c, guild.id).catch((e) => console.error(`[comandos] ${guild.name}:`, e.message));
        // Un servidor con un fallo no puede dejar sin arrancar a los demás ni a las tareas
        try { selfGuard.remember(guild); } catch (e) { console.error(`[seguridad] ${guild.name}:`, e.message); }
        await guild.members.fetch().catch((e) => console.warn(`[miembros] ${guild.name}: ${e.message} (¿activaste el intent SERVER MEMBERS?)`));
      }
      startScheduler(c);
      require('./modules/roleNames').start(c);
      ownAiReview(c).catch((e) => console.error('[verificacion]', e?.message || e));
    });

    client.on(Events.GuildCreate, async (guild) => {
      console.log(`➕ Añadido a ${guild.name}`);
      await core.registerCommands(client, guild.id, { force: true }).catch((e) => console.error('[comandos]', e.message));
      selfGuard.remember(guild);
      require('./modules/creator').moved(client, guild, 'in').catch((e) => console.error('[creador]', e?.message));
      await guild.members.fetch().catch(() => {});
    });
    // Solo cuando sale de verdad: si Discord tiene una avería, avisa con otro evento (GuildUnavailable)
    client.on(Events.GuildDelete, (guild) => { require('./modules/creator').moved(client, guild, 'out').catch((e) => console.error('[creador]', e?.message)); });

    // Si en el portal de Discord NO hay "Interactions Endpoint URL", los comandos llegan por aquí
    client.on(Events.InteractionCreate, (interaction) => core.dispatch(interaction));

    // Al entrar alguien se usa la configuración recién guardada: la base de datos se consulta igualmente (lista negra)
    client.on(Events.GuildMemberAdd, (m) => require('./modules/history').joined(m.guild.id));
    client.on(Events.GuildMemberRemove, (m) => require('./modules/history').left(m.guild.id));
    on(Events.GuildMemberAdd, (m) => loadConfig(m.guild.id, 5000).then(async () => {
      // Seguridad (antirraid, edad de la cuenta): si se le expulsa, no hay bienvenida
      const guard = require('./modules/guard');
      const cfg = getConfig(m.guild.id);
      if (guard.wantsJoins(cfg)) {
        const raw = { user: { id: m.user.id, bot: m.user.bot, username: m.user.username, global_name: m.user.globalName, avatar: m.user.avatar }, nick: m.nickname, roles: [...m.roles.cache.keys()], joined_at: m.joinedAt?.toISOString() };
        const allMembers = guard.staffMembers(m.guild, cfg);
        const kicked = await guard.onJoins(client, m.guild.id, cfg, [raw], { ownerId: m.guild.ownerId, allMembers }).catch(() => new Set());
        if (kicked.has(m.user.id)) return;
      }
      require('./modules/roleNames').check(m);
      await welcome.onMemberJoin(m);
      await logs.onJoin(client, m.guild.id, { user: m.user.toJSON ? { ...m.user.toJSON(), global_name: m.user.globalName } : m.user, joined_at: m.joinedAt?.toISOString() });
    }).catch((e) => console.error('[entrada]', e?.message || e)));
    on(Events.GuildMemberRemove, (m) => withConfig(m.guild.id, 'salida', async () => {
      await welcome.onMemberLeave(m);
      await logs.onLeave(client, m.guild.id, { id: m.user.id, username: m.user.username, global_name: m.user.globalName, avatar: m.user.avatar }, m.joinedAt?.toISOString() || null);
    }));
    // Bot Intelligence: ficha de los bots que entran
    on(Events.GuildMemberAdd, (m) => require('./modules/botIntel').joined(client, m));
    on(Events.GuildMemberRemove, (m) => require('./modules/botIntel').left(m));
    on(Events.GuildMemberUpdate, (o, n) => {
      withConfig(n.guild.id, 'roles', () => { require('./modules/roleNames').check(n); return staff.onMemberRolesChanged(o, n); });
      if (n.id === client.user?.id) selfGuard.check(client, n.guild);
    });
    // ¿Sigue ASTRIX pudiendo proteger el servidor? (su rol y sus permisos)
    on(Events.GuildRoleUpdate, (o, r) => {
      selfGuard.check(client, r.guild);
      if (o.rawPosition !== r.rawPosition) require('./modules/roleNames').stale(r.guild.id, { force: true, ms: 20_000 });
    });
    on(Events.GuildRoleDelete, (r) => require('./modules/roleNames').stale(r.guild.id, { force: true, ms: 20_000 }));
    on(Events.GuildRoleCreate, (r) => selfGuard.check(client, r.guild));
    on(Events.VoiceStateUpdate, (o, n) => require('./modules/voiceWatch').onVoiceState(client, o, n).catch((e) => console.error('[voz]', e?.message || e)));
    on(Events.ChannelDelete, (ch) => {
      if (ch.guild) withConfig(ch.guild.id, 'canales', () => tickets.onChannelDelete(ch));
    });
    // Al instante: canal trampa, escudo antirraid y moderación con IA (en Vercel esto va cada minuto)
    on(Events.MessageCreate, (m) => {
      if (!m.guildId || m.author?.id === client.user?.id) return;
      loadConfig(m.guildId, link.cfgTtl()).then((cfg) => require('./modules/instant').onMessage(client, m, cfg))
        .catch((e) => console.error('[al instante]', e?.message || e));
    });
    // Los «pensando…» de otros bots: cuánto tardan en contestar (Bot Intelligence). Sin pasar por la memoria de mensajes
    client.ws.on('MESSAGE_UPDATE', (d) => {
      require('./modules/botIntel').edited(d);
      // Automoderación: escribir algo normal y editarlo después tampoco vale
      if (!power.isOff()) require('./modules/automodLive').onEdit(client, d, (gid) => loadConfig(gid, link.cfgTtl())).catch((e) => console.error('[automoderación]', e?.message || e));
    });
    // Antinuke, bots y permisos al instante (Discord avisa de cada cambio que hace alguien en el servidor)
    on(Events.GuildAuditLogEntryCreate, (entry, guild) => {
      loadConfig(guild.id, link.cfgTtl())
        .then((cfg) => { require('./modules/liveTest').onEntry(client, guild, entry, cfg); return cfg; })
        .then((cfg) => modWatch.onAuditEvent(client, guild, entry, cfg, { getGuild: async (id) => client.guilds.cache.get(id) || null }))
        .catch((e) => console.error('[auditoría]', e?.message || e));
    });
    client.on(Events.Error, (e) => console.error('[discord]', e));
    client.on(Events.Warn, (w) => console.warn('[discord]', w));
    return client;
  };
  await power.load().catch((e) => console.error('[interruptor]', e?.message || e)); // ¿se quedó apagado?
  let client = build(true);

  try {
    try {
      await client.login(token);
    } catch (err) {
      // Sin el permiso «Message Content» en el portal: se entra igual, sin leer el texto de los mensajes
      if (!/disallowed intents/i.test(err.message)) throw err;
      console.warn('⚠️ Sin «Message Content Intent»: el escudo y la IA no podrán leer los mensajes al instante. Actívalo en el portal (Bot → Privileged Gateway Intents).');
      client.destroy();
      client = build(false);
      await client.login(token);
    }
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
