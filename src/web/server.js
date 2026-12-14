/** Panel web: login con Discord (OAuth2), API de configuración y archivos estáticos. */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { PermissionFlagsBits, PermissionsBitField, ChannelType } = require('discord.js');
const db = require('../database');
const { modules, getConfig, setModule } = require('../config');
const { PRIORITIES } = require('../config/schema');
const { hasAnyRole } = require('../bot/utils/permissions');

const DISCORD_API = 'https://discord.com/api/v10';

// ───────────────────────── Sesiones en SQLite ─────────────────────────
class SqliteStore extends session.Store {
  constructor() {
    super();
    setInterval(() => db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now()), 3_600_000).unref();
  }

  get(sid, cb) {
    try {
      const row = db.prepare('SELECT data, expires FROM sessions WHERE sid = ?').get(sid);
      if (!row || row.expires < Date.now()) return cb(null, null);
      return cb(null, JSON.parse(row.data));
    } catch (err) {
      return cb(err);
    }
  }

  set(sid, sess, cb) {
    try {
      const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 7 * 86_400_000;
      db.prepare('INSERT INTO sessions (sid, data, expires) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires')
        .run(sid, JSON.stringify(sess), expires);
      cb?.(null);
    } catch (err) {
      cb?.(err);
    }
  }

  destroy(sid, cb) {
    db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
    cb?.(null);
  }

  touch(sid, sess, cb) {
    this.set(sid, sess, cb);
  }
}

function sessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const file = path.join(db.dataDir, '.session-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const BOT_PERMISSIONS = new PermissionsBitField([
  'ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions', 'UseExternalEmojis',
  'ManageMessages', 'ManageChannels', 'ManageRoles', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MentionEveryone',
  'ManageThreads', 'SendMessagesInThreads', 'ViewAuditLog',
]).bitfield.toString();

function startWeb(client) {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const baseUrl = (process.env.DASHBOARD_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  const secure = baseUrl.startsWith('https://');
  const clientId = () => process.env.CLIENT_ID || client.application?.id || client.user?.id;
  const clientSecret = process.env.CLIENT_SECRET;
  const actions = require('./actions');

  if (process.env.TRUST_PROXY !== 'false') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'", 'https://discord.com'],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(express.json({ limit: '512kb' }));
  app.use(session({
    name: 'castell.sid',
    store: new SqliteStore(),
    secret: sessionSecret(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure, maxAge: 7 * 86_400_000 },
  }));

  // ───────── Autenticación ─────────
  app.get('/login', rateLimit({ windowMs: 60_000, limit: 20 }), (req, res) => {
    if (!clientSecret) return res.status(500).send('Falta CLIENT_SECRET en el archivo .env. Mira el README.');
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    const params = new URLSearchParams({
      client_id: clientId(), redirect_uri: `${baseUrl}/callback`, response_type: 'code', scope: 'identify guilds', state,
    });
    return req.session.save(() => res.redirect(`https://discord.com/oauth2/authorize?${params}`));
  });

  app.get('/callback', rateLimit({ windowMs: 60_000, limit: 20 }), async (req, res) => {
    const { code, state } = req.query;
    if (!code || !state || state !== req.session.oauthState) return res.redirect('/?error=state');
    delete req.session.oauthState;
    try {
      const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret, grant_type: 'authorization_code', code: String(code), redirect_uri: `${baseUrl}/callback` }),
      });
      if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`);
      const token = await tokenRes.json();
      const headers = { Authorization: `Bearer ${token.access_token}` };
      const [userRes, guildsRes] = await Promise.all([fetch(`${DISCORD_API}/users/@me`, { headers }), fetch(`${DISCORD_API}/users/@me/guilds`, { headers })]);
      if (!userRes.ok) throw new Error(`user ${userRes.status}`);
      const user = await userRes.json();
      const guilds = guildsRes.ok ? await guildsRes.json() : [];
      req.session.regenerate((err) => {
        if (err) return res.redirect('/?error=session');
        req.session.user = { id: user.id, username: user.username, globalName: user.global_name, avatar: user.avatar };
        req.session.guilds = guilds.map((g) => ({ id: g.id, name: g.name, icon: g.icon, owner: g.owner, permissions: g.permissions }));
        return req.session.save(() => res.redirect('/'));
      });
    } catch (err) {
      console.error('[panel] OAuth', err.message);
      res.redirect('/?error=oauth');
    }
  });

  app.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/')));

  app.get('/invite', (req, res) => {
    const params = new URLSearchParams({ client_id: clientId(), scope: 'bot applications.commands', permissions: BOT_PERMISSIONS });
    if (req.query.guild && /^\d+$/.test(req.query.guild)) {
      params.set('guild_id', req.query.guild);
      params.set('disable_guild_select', 'true');
    }
    res.redirect(`https://discord.com/oauth2/authorize?${params}`);
  });

  // ───────── API ─────────
  const api = express.Router();
  api.use(rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false }));
  // Protección CSRF: las peticiones de la web llevan una cabecera que otros sitios no pueden añadir
  api.use((req, res, next) => {
    if (req.method !== 'GET' && req.get('X-Requested-With') !== 'castell-panel') return res.status(403).json({ error: 'Petición no permitida' });
    return next();
  });
  api.use((req, res, next) => (req.session.user ? next() : res.status(401).json({ error: 'No has iniciado sesión' })));

  /** Comprueba en vivo que el usuario puede gestionar el servidor. */
  async function canManageGuild(userId, guild) {
    if (guild.ownerId === userId) return true;
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) return false;
    if (member.permissions.has(PermissionFlagsBits.Administrator) || member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
    const cfg = getConfig(guild.id);
    return hasAnyRole(member, [...cfg.general.dashboardRoles, ...cfg.general.fundacionRoles]);
  }

  async function guildAccess(req, res, next) {
    const guild = client.guilds.cache.get(req.params.guildId);
    if (!guild) return res.status(404).json({ error: 'El bot no está en ese servidor' });
    if (!(await canManageGuild(req.session.user.id, guild))) return res.status(403).json({ error: 'No tienes permiso para gestionar este servidor' });
    req.guild = guild;
    return next();
  }

  api.get('/me', async (req, res) => {
    const list = [];
    for (const g of req.session.guilds || []) {
      const perms = BigInt(g.permissions || 0);
      const manage = g.owner || (perms & 0x8n) === 0x8n || (perms & 0x20n) === 0x20n;
      const botGuild = client.guilds.cache.get(g.id);
      if (botGuild) {
        if (manage || (await canManageGuild(req.session.user.id, botGuild))) list.push({ id: g.id, name: g.name, icon: g.icon, botIn: true, members: botGuild.memberCount });
      } else if (manage) list.push({ id: g.id, name: g.name, icon: g.icon, botIn: false });
    }
    list.sort((a, b) => Number(b.botIn) - Number(a.botIn) || a.name.localeCompare(b.name));
    res.json({ user: req.session.user, guilds: list, bot: { id: client.user.id, name: client.user.username, avatar: client.user.displayAvatarURL({ size: 128 }) } });
  });

  api.get('/guilds/:guildId', guildAccess, (req, res) => {
    const g = req.guild;
    const me = g.members.me;
    // Canales ordenados como en Discord: primero los sueltos y luego cada categoría con sus canales
    const all = [...g.channels.cache.values()];
    const isText = (c) => [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(c.type);
    const byPos = (a, b) => a.rawPosition - b.rawPosition;
    const channels = [];
    for (const c of all.filter((x) => isText(x) && !x.parentId).sort(byPos)) channels.push({ id: c.id, name: c.name, type: 'text', parent: null });
    for (const cat of all.filter((x) => x.type === ChannelType.GuildCategory).sort(byPos)) {
      channels.push({ id: cat.id, name: cat.name, type: 'category', parent: null });
      for (const c of all.filter((x) => isText(x) && x.parentId === cat.id).sort(byPos)) channels.push({ id: c.id, name: c.name, type: 'text', parent: cat.name });
    }
    const roles = [...g.roles.cache.values()]
      .filter((r) => r.id !== g.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({ id: r.id, name: r.name, color: r.hexColor, managed: r.managed, position: r.position, assignable: !r.managed && me.roles.highest.position > r.position }));
    const cfg = getConfig(g.id);
    res.json({
      guild: { id: g.id, name: g.name, icon: g.iconURL({ size: 128 }), members: g.memberCount },
      bot: { name: client.user.username, avatar: client.user.displayAvatarURL({ size: 128 }), highestRole: me.roles.highest.name, permissions: { admin: me.permissions.has(PermissionFlagsBits.Administrator), manageRoles: me.permissions.has(PermissionFlagsBits.ManageRoles), manageChannels: me.permissions.has(PermissionFlagsBits.ManageChannels) } },
      channels,
      roles,
      config: cfg,
      schema: modules,
      commands: client.botCommands.map((c) => c.data.name).sort(),
      commandList: client.botCommands.map((c) => {
        const json = c.data.toJSON();
        const subs = [];
        for (const o of json.options || []) {
          if (o.type === 1) subs.push(o.name);
          if (o.type === 2) for (const s of o.options || []) subs.push(`${o.name} ${s.name}`);
        }
        return { name: json.name, description: json.description, subcommands: subs };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      priorities: PRIORITIES,
    });
  });

  api.put('/guilds/:guildId/config/:module', guildAccess, (req, res) => {
    if (!modules.some((m) => m.key === req.params.module)) return res.status(404).json({ error: 'Módulo desconocido' });
    try {
      const saved = setModule(req.guild.id, req.params.module, req.body || {});
      if (req.params.module === 'staffTeams') require('../bot/modules/staff').refreshStaffTeams(req.guild).catch(() => {});
      return res.json({ ok: true, config: saved });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  api.post('/guilds/:guildId/actions/:action', guildAccess, async (req, res) => {
    try {
      const result = await actions.run(req.params.action, { guild: req.guild, userId: req.session.user.id, body: req.body || {} });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  api.get('/guilds/:guildId/data/:dataset', guildAccess, async (req, res) => {
    try {
      res.json(await actions.dataset(req.params.dataset, { guild: req.guild, query: req.query }));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.use('/api', api);

  // ───────── Archivos estáticos (SPA) ─────────
  const pub = path.join(__dirname, 'public');
  app.use('/fonts', express.static(path.join(__dirname, '..', '..', 'assets', 'fonts'), { maxAge: '30d' }));
  app.get('/logo.png', (req, res) => {
    const logo = path.join(__dirname, '..', '..', 'assets', 'logo.png');
    if (fs.existsSync(logo)) return res.sendFile(logo, { maxAge: '1h' });
    return res.status(404).end();
  });
  app.use(express.static(pub, { maxAge: '1h', index: 'index.html' }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(pub, 'index.html')));

  app.use((err, req, res, next) => {
    console.error('[panel]', err);
    if (res.headersSent) return next(err);
    return res.status(500).json({ error: 'Error interno' });
  });

  app.listen(port, () => {
    console.log(`🌐 Panel web en ${baseUrl} (puerto ${port})`);
    if (!clientSecret) console.warn('⚠️  Falta CLIENT_SECRET: no se podrá iniciar sesión en el panel. Mira el README.');
  });
  return app;
}

module.exports = { startWeb, BOT_PERMISSIONS };
