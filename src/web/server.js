/** Panel web: login con Discord (OAuth2), API de configuración y archivos estáticos. */
const net = require('net');
const path = require('path');
const host = require('../host');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { PermissionFlagsBits, PermissionsBitField, ChannelType, Routes } = require('discord.js');
const db = require('../database');
const { modules, getConfig, loadConfig, setModule, maskSecrets, maskModule, keepSecrets } = require('../config');
const { PRIORITIES } = require('../config/schema');
const { hasAnyRole } = require('../bot/utils/permissions');
const storedImages = require('../bot/utils/storedImages');

const DISCORD_API = `${(process.env.DISCORD_API_URL || 'https://discord.com/api').replace(/\/+$/, '')}/v10`;

// Las tarjetas del bot salen en JPEG o PNG según el diseño
const imageType = (buf) => (buf[0] === 0xff ? 'image/jpeg' : 'image/png');

// Logo de la marca (ASTRIX) para la web: assets/brand-logo.png si existe; si no, el SVG
const BRAND_LOGO = (() => {
  for (const [f, type] of [['brand-logo.png', 'image/png'], ['brand-logo.svg', 'image/svg+xml']]) {
    const p = path.join(__dirname, '..', '..', 'assets', f);
    if (fs.existsSync(p)) return { file: p, type };
  }
  return null;
})();

// ───────────────────────── Sesiones en la base de datos ─────────────────────────
class DbStore extends session.Store {
  get(sid, cb) {
    db.get('SELECT data, expires FROM sessions WHERE sid = ?', sid)
      .then((row) => cb(null, !row || row.expires < Date.now() ? null : JSON.parse(row.data)))
      .catch((err) => cb(err));
  }

  set(sid, sess, cb) {
    const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 7 * 86_400_000;
    db.run('INSERT INTO sessions (sid, data, expires) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires', sid, JSON.stringify(sess), expires)
      .then(() => cb?.(null))
      .catch((err) => cb?.(err));
  }

  destroy(sid, cb) {
    db.run('DELETE FROM sessions WHERE sid = ?', sid).then(() => cb?.(null)).catch((err) => cb?.(err));
  }

  touch(sid, sess, cb) {
    // Solo se renueva la caducidad como mucho una vez cada 10 minutos (menos escrituras)
    const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 7 * 86_400_000;
    db.run('UPDATE sessions SET expires = ? WHERE sid = ? AND expires < ?', expires, sid, expires - 10 * 60_000)
      .then(() => cb?.(null))
      .catch((err) => cb?.(err));
  }
}

/**
 * Secreto para firmar la cookie de sesión.
 * 1) SESSION_SECRET si existe. 2) Si no, se deriva de forma segura de DISCORD_TOKEN + CLIENT_SECRET
 * (así no hace falta configurarlo en Vercel). 3) En local, un archivo aleatorio en data/.
 */
function sessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) return process.env.SESSION_SECRET;
  if (process.env.DISCORD_TOKEN && process.env.CLIENT_SECRET) {
    return crypto.createHmac('sha256', `${process.env.DISCORD_TOKEN}:${process.env.CLIENT_SECRET}`).update('castell-panel-session-v1').digest('hex');
  }
  if (process.env.VERCEL) {
    // Aún sin claves: secreto aleatorio por instancia para que la web abra y muestre qué falta.
    // (Sin DISCORD_TOKEN/CLIENT_SECRET no se puede iniciar sesión, así que no se pierde nada.)
    console.warn('[web] Falta SESSION_SECRET (o DISCORD_TOKEN + CLIENT_SECRET): usando un secreto temporal.');
    return crypto.randomBytes(48).toString('hex');
  }
  const file = path.join(db.dataDir, '.session-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  fs.mkdirSync(db.dataDir, { recursive: true });
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

// Permiso de Discord del usuario (solo ver quién es y en qué servidores está). Se guarda cifrado en su sesión
// para poder volver a pedir la lista de servidores; se borra al salir y caduca solo (7 días).
const tokenKey = () => crypto.createHmac('sha256', sessionSecret()).update('castell-user-token-v1').digest();
function sealToken(token) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv);
  const data = Buffer.concat([c.update(token, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}
function openToken(sealed) {
  try {
    const b = Buffer.from(sealed, 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', tokenKey(), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return null; }
}
const slimGuilds = (list) => list.map((g) => ({ id: g.id, name: g.name, icon: g.icon, owner: g.owner, permissions: g.permissions }));

/** Vuelve a preguntar a Discord en qué servidores está el usuario (los creados o cambiados después de entrar). */
async function refreshUserGuilds(session, force) {
  const s = session.discord;
  if (!s || s.until < Date.now()) return;
  if (Date.now() - (session.guildsAt || 0) < (force ? 3_000 : 60_000)) return;
  const token = openToken(s.token);
  if (!token) { delete session.discord; return; }
  const res = await fetch(`${DISCORD_API}/users/@me/guilds`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (res?.status === 401) { delete session.discord; return; } // ya no vale: hay que volver a entrar
  const list = res?.ok ? await res.json().catch(() => null) : null;
  if (!Array.isArray(list)) return; // Discord ocupado: se queda la lista que había
  session.guilds = slimGuilds(list);
  session.guildsAt = Date.now();
}

const BOT_PERMISSIONS = new PermissionsBitField([
  'ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions', 'UseExternalEmojis',
  'ManageMessages', 'ManageChannels', 'ManageRoles', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MentionEveryone',
  'ManageThreads', 'SendMessagesInThreads', 'ViewAuditLog', 'ManageGuild', 'ManageWebhooks', 'ManageNicknames',
]).bitfield.toString();

/** URL pública del panel (para el inicio de sesión con Discord). */
const originOf = (u) => { try { return new URL(u).origin.toLowerCase(); } catch { return null; } };
/** La dirección principal del panel: DASHBOARD_URL o, en Vercel, la de producción del proyecto. */
function mainOrigin() {
  if (process.env.DASHBOARD_URL) return originOf(process.env.DASHBOARD_URL);
  if (process.env.VERCEL && process.env.VERCEL_PROJECT_PRODUCTION_URL) return originOf(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  return null;
}
/** Direcciones cuyo «/callback» está puesto en Discord (portal → OAuth2 → Redirects). */
async function registeredOrigins() {
  const app = await require('../discord/client').appInfo().catch(() => null);
  return new Set((app?.redirect_uris || []).filter((u) => /\/callback\/?$/.test(u)).map(originOf).filter(Boolean));
}
/**
 * Dirección para iniciar sesión con Discord: la principal si Discord ya la tiene; si no, la que se está usando
 * si Discord la tiene; si no, la de siempre. Así nunca se rompe el inicio de sesión al cambiar de dirección.
 */
async function authBase(req) {
  const fallback = publicBaseUrl(req);
  if (!host.remote) return fallback;
  const reg = await registeredOrigins();
  const at = String(req?.get('host') || '').toLowerCase();
  // Si no, cualquier otra dirección pública que tenga Discord (p. ej. la antigua mientras se pone la nueva)
  const publicReg = [...reg].filter((o) => o.startsWith('https://') && !/\/\/(localhost|127\.|\[::1\])/.test(o));
  return [mainOrigin(), at ? `https://${at}` : null, originOf(fallback), ...publicReg].find((o) => o && reg.has(o)) || fallback;
}
/**
 * Inicio de sesión con Discord que funciona aunque la dirección por la que se entra no sea la que Discord
 * tiene puesta: el «state» lleva la dirección de origen y, al volver de Discord por otra dirección, se pasa
 * a la de origen (donde está la sesión) para terminar. El redirect_uri usado se guarda en la sesión.
 */
const reqHost = (req) => String(req.get('host') || '').toLowerCase();
function newOAuth(req, base) {
  const state = `${crypto.randomBytes(16).toString('hex')}~${reqHost(req)}`;
  req.session.oauthState = state;
  req.session.oauthRedirect = `${base}/callback`;
  return state;
}
async function ourHost(host) {
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/.test(host)) return false;
  const o = `https://${host}`;
  if (o === mainOrigin() || [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map((x) => x.toLowerCase()).includes(host)) return true;
  return (await registeredOrigins()).has(o);
}
/** redirect_uri al volver de Discord: el que se usó al empezar (guardado en la sesión). */
const callbackUri = (req) => req.session.oauthRedirect || `${host.remote && req.get('host') ? `https://${req.get('host')}` : publicBaseUrl(req)}/callback`;

function publicBaseUrl(req) {
  if (process.env.DASHBOARD_URL) return process.env.DASHBOARD_URL.replace(/\/+$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (req && host.remote) return `https://${req.get('host')}`;
  return `http://localhost:${Number(process.env.PORT) || 3000}`;
}

/** Estado de la instalación (solo sí/no, nunca valores). */
function setupStatus() {
  return {
    token: !!process.env.DISCORD_TOKEN,
    clientId: !!process.env.CLIENT_ID,
    clientSecret: !!process.env.CLIENT_SECRET,
    publicKey: host.web || !!require('../discord/interactions').publicKeyHex(), // la firma solo hace falta donde Discord manda los comandos
    database: db.kind === 'postgres' || !host.remote,
    vercel: host.vercel,
    web: host.web,
    ai: require('../bot/modules/ai').status().providerName || false, // solo el nombre del proveedor: la clave nunca sale
  };
}

const keepAlive = require('./keepalive');
const invites = require('../bot/modules/invites');

function createApp() {
  const app = express();
  const clientSecret = process.env.CLIENT_SECRET;
  const actions = require('./actions');
  const premiumMod = require('../bot/modules/premium');
  const memberLimit = require('../bot/modules/memberLimit');
  const limitOf = (g) => memberLimit.view(g.client, g.id, { count: g.memberCount || 0, ownerId: g.ownerId, joinedAt: g.members.me?.joinedTimestamp || 0 });
  const core = require('../bot/core');
  const discord = require('../discord/client');
  const botAvatar = require('../discord/avatar');
  const guard = require('../bot/modules/guard');
  const memberWatch = require('../bot/modules/memberWatch');
  const cronJob = require('../bot/modules/cronJob');
  const modWatch = require('../bot/modules/modWatch');
  const trapWatch = require('../bot/modules/trapWatch');
  const power = require('../bot/modules/power');
  const link = require('../bot/modules/link');
  const pairing = require('../bot/modules/pairing');
  const automod = require('../bot/modules/automod');
  const logs = require('../bot/modules/logs');
  const { handleRequest } = require('../discord/interactions');
  const secure = publicBaseUrl().startsWith('https://') || host.remote;
  // El ID de la aplicación coincide con el del bot: si falta CLIENT_ID se usa el del bot
  const clientId = () => (process.env.CLIENT_ID || '').trim() || discord.getRestClient().application?.id;

  if (process.env.TRUST_PROXY !== 'false') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Render y DigitalOcean pasan por varios intermediarios y mandan la IP de la visita en su propia cabecera (para los
  // límites por IP). En los demás no se mira: la podría inventar quien visita y saltarse los límites.
  // Junto al bot (ASTRIX_FRONT) ya la deja puesta front.js
  if (host.web && !process.env.ASTRIX_FRONT) {
    app.use((req, _res, next) => {
      const header = process.env.RENDER ? 'cf-connecting-ip' : /\.ondigitalocean\.app$/i.test(req.hostname) ? 'do-connecting-ip' : '';
      const ip = header && req.get(header);
      if (ip && net.isIP(ip)) req.headers['x-forwarded-for'] = ip;
      next();
    });
  }

  // Dirección principal (DASHBOARD_URL o, si no hay, la de producción del proyecto en Vercel): quien abre el
  // panel por otra dirección del proyecto (p. ej. la antigua) pasa a la principal, pero solo cuando la principal
  // responde con este bot y Discord ya tiene puesto su «/callback» (si no, no se podría iniciar sesión allí).
  // Discord (/interactions) y las tareas (/api/…) siguen funcionando por cualquier dirección.
  app.use(async (req, res, next) => {
    const main = host.remote ? mainOrigin() : null;
    const at = reqHost(req);
    if (!main || !at || new URL(main).host === at || !['GET', 'HEAD'].includes(req.method)) return next();
    if (req.path === '/interactions' || req.path.startsWith('/api/')) return next();
    // Las direcciones de cada despliegue (pruebas de Vercel) no se tocan
    if ([process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map((x) => x.toLowerCase()).includes(at)) return next();
    if (!mainAlive(main) || !(await registeredOrigins()).has(main.toLowerCase())) return next();
    return res.redirect(307, `${main}${req.originalUrl}`);
  });
  const alive = { origin: null, ok: false, at: 0, checking: false };
  function mainAlive(origin) {
    if (alive.origin !== origin) Object.assign(alive, { origin, ok: false, at: 0 });
    if (!alive.checking && Date.now() - alive.at > (alive.ok ? 10 * 60_000 : 60_000)) {
      alive.checking = true;
      fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(5000), redirect: 'manual' })
        .then(async (r) => { alive.ok = r.ok && typeof (await r.json().catch(() => null))?.setup === 'object'; })
        .catch(() => { alive.ok = false; })
        .finally(() => { alive.at = Date.now(); alive.checking = false; });
    }
    return alive.ok;
  }

  // ───────── Interacciones de Discord (antes del lector JSON: necesita el cuerpo exacto para la firma) ─────────
  app.post('/interactions', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
    handleRequest({
      rawBody: Buffer.isBuffer(req.body) ? req.body : Buffer.from(''),
      headers: req.headers,
      respond: (status, payload) => res.status(status).json(payload),
      keepAlive,
      run: core.dispatch,
      prefetch: (guildId) => loadConfig(guildId),
      onGuild: async (guild) => {
        // De paso: comandos al día y tareas pendientes (sorteos, sanciones...)
        keepAlive(core.registerCommands(guild.client, guild.id).catch((e) => console.error('[comandos]', e.message)));
        keepAlive(core.maybeRunScheduledTasks(guild.client).catch((e) => console.error('[tareas]', e.message)));
      },
    });
  });

  // ───────── Bot 24 horas (servidor propio) ─────────
  app.post('/api/companion/beat', rateLimit({ windowMs: 60_000, limit: 30 }), express.text({ type: '*/*', limit: '4kb' }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const r = await link.receive(typeof req.body === 'string' ? req.body : '', req.get('x-astrix-signature'), require('../where').fromHeaders((k) => req.get(k)));
    return r ? res.status(r.ok ? 200 : 400).json(r) : res.status(401).json({ error: 'Firma no válida' });
  });
  // El instalador cambia el código de un solo uso (lo crea el creador en el panel) por su configuración
  const codeOf = (req) => (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  app.post('/api/companion/claim', rateLimit({ windowMs: 10 * 60_000, limit: 10 }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const env = await pairing.claim(codeOf(req), { base: publicBaseUrl(req), ip: req.ip });
      if (!env) return res.status(403).type('text').send('El código no vale, ha caducado o ya se ha usado.');
      console.log(`[bot 24 h] código de instalación usado desde ${req.ip}`);
      return res.type('text').send(env);
    } catch (err) {
      console.error('[bot 24 h]', err?.message || err);
      return res.status(500).type('text').send('Error');
    }
  });
  app.post('/api/companion/report', rateLimit({ windowMs: 10 * 60_000, limit: 40 }), express.json({ limit: '4kb' }), async (req, res) => {
    const ok = await pairing.report(codeOf(req), req.body || {}).catch(() => false);
    res.status(ok ? 200 : 403).json({ ok });
  });

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'", 'https://discord.com'],
      },
    },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: secure ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'same-origin' },
  }));
  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    next();
  });
  // Subida de imágenes: su propio límite (más grande); el resto de la API sigue con 512 KB
  const jsonSmall = express.json({ limit: '512kb' });
  const isUpload = (req) => req.method === 'POST' && /^\/api\/guilds\/\d{16,21}\/images$/.test(req.path);
  const jsonBig = express.json({ limit: '4.4mb' });
  app.use((req, res, next) => (isUpload(req) ? jsonBig(req, res, next) : jsonSmall(req, res, next)));

  /**
   * Comprueba la instalación de verdad, preguntando a Discord: token, que todas las claves sean de la
   * misma aplicación, clave pública, URLs del portal y permisos especiales. Nunca devuelve secretos.
   */
  async function diagnose(req) {
    const base = await authBase(req);
    const checks = [];
    const add = (id, ok, label, help, extra) => checks.push({ id, ok: !!ok, label, help: ok ? null : help, ...extra });
    add('database', db.kind === 'postgres' || !host.remote, 'Base de datos conectada', host.vercel ? 'Vercel → Storage → Neon → Connect (y Redeploy).' : 'Falta DATABASE_URL en los ajustes de la web.');
    let bot = null;
    let app = null;
    try {
      bot = await discord.ensureUser();
      app = await discord.appInfo();
    } catch (err) {
      add('tokenValid', false, 'Discord acepta el DISCORD_TOKEN', `Discord rechaza el token (${err.status || err.message}). Portal de Discord → Bot → Reset Token y cámbialo en los ajustes de la web.`);
      return { checks, base };
    }
    add('tokenValid', true, `Discord acepta el DISCORD_TOKEN (bot «${bot.globalName || bot.username}»)`);
    const cid = (process.env.CLIENT_ID || '').trim();
    add('sameApp', !cid || cid === app.id, 'CLIENT_ID es de la misma aplicación que el token',
      `El token es de la aplicación «${app.name}» (ID ${app.id}) pero CLIENT_ID es ${cid}. Pon en CLIENT_ID el Application ID de la aplicación del token, o pon el token de la otra.`);
    const pk = require('../discord/interactions').publicKeyHex();
    if (host.vercel || !host.remote) add('publicKeyMatches', pk && pk.toLowerCase() === String(app.verify_key || '').toLowerCase(), 'La Public Key es la de esa aplicación',
      `La Public Key de Vercel no coincide con la de «${app.name}». Cópiala de General Information de esa aplicación.`);
    const wantInter = `${base}/interactions`;
    // Vale cualquier dirección de este proyecto (las que tienen su «/callback» en Discord), p. ej. la antigua
    const ours = new Set([originOf(base), originOf(mainOrigin()), ...(app.redirect_uris || []).map(originOf)].filter(Boolean));
    const inter = (app.interactions_endpoint_url || '').replace(/\/+$/, '');
    if (host.web) add('interactionsUrl', !inter, 'Los comandos los atiende el bot 24 h', 'El bot 24 h lo arregla solo en un minuto. Si no, en el portal (General Information) deja vacía la «Interactions Endpoint URL».');
    else add('interactionsUrl', inter === wantInter || (/\/interactions$/.test(inter) && ours.has(originOf(inter))), 'Interactions Endpoint URL puesta en Discord',
      `En el portal (General Information) pon: ${wantInter}${app.interactions_endpoint_url ? ` (ahora pone ${app.interactions_endpoint_url})` : ''}`);
    const wantCb = `${base}/callback`;
    const redirects = app.redirect_uris || [];
    add('redirectUrl', redirects.includes(wantCb), 'Redirect de OAuth2 puesto en Discord', `En el portal (OAuth2 → Redirects) añade: ${wantCb}`);
    add('noCodeGrant', !app.bot_require_code_grant, '«Requires OAuth2 Code Grant» desactivado', 'Portal → Bot → desactiva «Requires OAuth2 Code Grant» y guarda.');
    const flags = Number(app.flags || 0);
    add('membersIntent', (flags & (1 << 14)) || (flags & (1 << 15)), 'Intent «Server Members» activado',
      'Portal → Bot → Privileged Gateway Intents → activa «Server Members Intent» y guarda.', { optional: true });
    return { checks, base, bot: { id: bot.id, name: bot.globalName || bot.username }, app: { id: app.id, name: app.name } };
  }

  // ───────── Tareas programadas (cron de Vercel o la pieza 24/7) ─────────
  // También lo llama un aviso externo cada minuto (cron-job.org) para las bienvenidas y despedidas.
  // La clave se puede mandar como «Authorization: Bearer ...» o como ?key=... en la dirección.
  const sameSecret = (given, secret) => {
    const a = Buffer.from(String(given || ''));
    const b = Buffer.from(String(secret));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  app.get('/api/cron', rateLimit({ windowMs: 60_000, limit: 10 }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const secret = process.env.CRON_SECRET;
    if (secret) {
      const bearer = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const key = typeof req.query.key === 'string' ? req.query.key : '';
      if (!sameSecret(bearer, secret) && !sameSecret(key, secret)) return res.status(401).json({ error: 'No autorizado' });
    }
    // El cron diario de Vercel comprueba que la tarea de cada minuto siga encendida
    await require('./seo').announce().catch(() => {}); // una vez por versión de las páginas públicas
    if (/vercel-cron/i.test(req.get('user-agent') || '') && mainOrigin()) await require('../bot/modules/cronJob').selfCheck(`${mainOrigin()}/api/cron`).catch(() => {});
    const started = Date.now();
    app.locals.cronAt = started;
    const cpu0 = process.cpuUsage();
    // El bot 24 h está encendido y ya lo hace todo al instante: aquí no se gasta nada
    if (await link.alive().catch(() => false)) {
      modWatch.forget();
      return res.json({ ok: true, companion: true });
    }
    if (await power.check()) return res.json({ ok: true, off: true }); // interruptor general
    try {
      const client = discord.getRestClient();
      // La lista de servidores se pide una sola vez por revisión y la comparten todas las partes
      let listP = null;
      const listBotGuilds = () => {
        if (!listP) { listP = discord.listBotGuilds(); listP.catch(() => { listP = null; }); }
        return listP;
      };
      const trapOpts = { listBotGuilds, getGuild: (id) => discord.hydrateGuild(id) };
      // Los canales trampa van lo primero y en paralelo (es lo más urgente), sin esperar a nada más
      const trapFirst = modWatch.trapAll(client, trapOpts).catch((e) => { console.error('[canal trampa]', e?.message || e); return {}; });
      await discord.ensureUser();
      // Y se dejan programadas las siguientes miradas, cada pocos segundos, hasta el próximo aviso
      const looksP = trapFirst.then((r) => trapWatch.schedule(Object.keys(r), discord.getRestClient().user?.id)).catch((e) => ({ ok: false, error: e?.message }));
      // En una revisión normal no se toca la base de datos (para que la gratuita pueda dormir):
      // las tareas programadas van como mucho una vez por hora y los miembros se comparan en memoria.
      const work = (async () => {
        // Foto de perfil del bot (assets/discord-avatar.png): solo la primera vez, luego no hace nada
        const avatarP = botAvatar.syncBotAvatar(client).catch(() => null);
        // Icono de la aplicación (lista de comandos) y descripción del bot: también solo la primera vez
        const profileP = botAvatar.syncAppProfile(client).catch(() => null);
        // Avisos de voz: se conecta un momento y recoge quién ha entrado desde la última vez
        const voiceP = require('../bot/modules/voiceWatch').tick(client, { listBotGuilds });
        const [members, moderation] = await Promise.all([
          memberWatch.watchAll(client, {
            listBotGuilds,
            hydrateGuild: discord.hydrateGuild,
            runTasks: () => core.runScheduledTasks(client),
            handledUntil: link.seenAt(),
          }),
          // Registros y automoderación (registro de auditoría y flood)
          trapFirst.then(() => modWatch.tickAll(client, { ...trapOpts, trap: false }))
            .catch((e) => { console.error('[vigía moderación]', e?.message || e); return {}; }),
        ]);
        // ER:LC en directo (servidores Premium con la clave puesta): estado y registros del juego
        const erlcRes = await require('../bot/modules/erlc').tickAll(client, { listBotGuilds, hydrateGuild: discord.hydrateGuild })
          .catch((e) => { console.error('[erlc]', e?.message || e); return {}; });
        const voice = await voiceP;
        // Si la revisión ha tardado, otra pasada rápida por los canales trampa antes de acabar
        const trap = Date.now() - started > 12_000 ? await modWatch.trapAll(client, trapOpts).catch(() => ({})) : await trapFirst;
        await looksP;
        await trapWatch.minuteDone(cpu0).catch(() => {});
        return { ran: members.tasks, members, moderation, voice, erlc: erlcRes, trap, avatar: await avatarP, profile: await profileP };
      })();
      // Responde como mucho en 20 s (los avisos externos cortan a los 30 s) y sigue trabajando en segundo plano
      const result = await Promise.race([work, new Promise((r) => { setTimeout(() => r(null), 20_000); })]);
      if (!result) {
        keepAlive(work);
        return res.json({ ok: true, background: true });
      }
      const summary = {};
      for (const [id, r] of Object.entries(result.members?.guilds || {})) summary[id] = r;
      return res.json({ ok: true, tasks: result.ran, members: summary, moderation: result.moderation, voice: result.voice, avatar: result.avatar || undefined, profile: result.profile || undefined, erlc: result.erlc && Object.keys(result.erlc).length ? result.erlc : undefined });
    } catch (err) {
      console.error('[cron]', err);
      return res.status(500).json({ error: 'Error ejecutando las tareas' });
    }
  });

  /**
   * Cambio de dirección: el bot pone en Discord su Interactions Endpoint URL en la dirección principal
   * (Discord no sigue redirecciones) y mueve allí su tarea de cron-job.org. Como mucho cada 5 minutos.
   */
  /**
   * Con «Requires OAuth2 Code Grant» encendido, los enlaces normales de invitación fallan
   * («Integration requires code grant»). Discord suele ignorar el cambio si lo pide el bot (solo lo deja al dueño
   * en el portal): se intenta y se comprueba leyendo la aplicación otra vez.
   * Si Discord no deja, el botón «Añadir» del perfil del bot pasa a usar /invite, que sí cumple ese paso.
   */
  async function fixCodeGrant(app, main) {
    const { rest } = discord.getRestClient();
    const patch = (body) => rest.patch(Routes.currentApplication(), { body, signal: AbortSignal.timeout(10_000) }).then(() => null, (err) => String(err?.message || err).slice(0, 160));
    const error = await patch({ bot_require_code_grant: false });
    const now = await discord.appInfo({ force: true }).catch(() => null);
    if (now && !now.bot_require_code_grant) { console.log('[web] «Requires OAuth2 Code Grant» apagado'); return 'ok'; }
    const url = `${main}/invite`;
    let linkError = null;
    if (app.custom_install_url !== url) {
      // Discord no admite los dos a la vez. Se guarda lo que había por si hay que volver a ponerlo.
      if (app.install_params || app.custom_install_url) await db.kvSet('site:installBefore', { install_params: app.install_params || null, custom_install_url: app.custom_install_url || null, at: Date.now() });
      linkError = await patch({ install_params: null, custom_install_url: url });
    }
    const after = await discord.appInfo({ force: true }).catch(() => null);
    return { stillOn: true, error, installLink: after?.custom_install_url === url ? 'ok' : (linkError || 'no aplicado') };
  }

  async function selfHeal() {
    const main = mainOrigin();
    if (!main || !(await db.lock('site:heal', 5 * 60_000).catch(() => false))) return null;
    const out = {};
    const app = await discord.appInfo({ force: true }).catch(() => null);
    const cur = String(app?.interactions_endpoint_url || '').replace(/\/+$/, '');
    const want = `${main}/interactions`;
    // Solo si ya apuntaba a una dirección de este mismo bot (no se toca si está vacía o es de otro sitio)
    if (!host.web && app && cur && cur !== want && /\/interactions$/.test(cur) && (await registeredOrigins()).has(originOf(cur))) {
      try {
        await discord.getRestClient().rest.patch(Routes.currentApplication(), { body: { interactions_endpoint_url: want } });
        out.interactions = 'ok';
        console.log(`[web] Interactions Endpoint URL movida de ${cur} a ${want}`);
      } catch (err) {
        out.interactions = `error: ${String(err?.message || err).slice(0, 160)}`;
      }
      discord.appInfo({ force: true }).catch(() => {});
    }
    if (app?.bot_require_code_grant) out.codeGrant = await fixCodeGrant(app, main);
    const cron = await require('../bot/modules/cronJob').moveTo(`${main}/api/cron`).catch((err) => ({ error: err.message }));
    if (cron) out.cron = cron;
    return out;
  }

  app.get('/api/health', rateLimit({ windowMs: 60_000, limit: 60 }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const setup = setupStatus();
    if (setup.token) {
      // Comprobación real contra Discord (solo sí/no, nunca valores)
      const d = await Promise.race([diagnose(req), new Promise((r) => setTimeout(() => r(null), 6000))]).catch(() => null);
      if (d) for (const c of d.checks) setup[c.id] = c.ok;
    }
    // Si se responde por la dirección principal, Discord y la tarea de cada minuto pasan aquí solos
    const fixed = host.remote && mainOrigin() && new URL(mainOrigin()).host === reqHost(req) ? await selfHeal().catch((e) => ({ error: e.message })) : null;
    // Direcciones públicas del panel (no son secretas): la principal y por cuál se inicia sesión ahora
    // ¿Llega el aviso de cada minuto? (solo la hora de la última revisión)
    const w = await require('../bot/modules/memberWatch').watchStatus(null).catch(() => null);
    const j = host.remote ? await require('../bot/modules/cronJob').selfCheck(mainOrigin() && `${mainOrigin()}/api/cron`).catch(() => null) : null;
    const iso = (t) => (t ? new Date(t).toISOString() : null);
    const cron = {
      active: !!w?.active, lastTick: iso(w?.lastTick),
      job: j ? { enabled: j.enabled, lastExecution: iso(j.lastExecution), lastStatus: j.lastStatus, checkedAt: iso(j.at), revivedAt: iso(j.revivedAt), failed: j.error } : null,
    };
    const creators = setup.token ? await premiumMod.ownerSummary(discord.getRestClient()).catch(() => null) : null;
    const trap = await trapWatch.report().catch(() => null);
    const st = await link.state().catch(() => null);
    const bot24h = { on: await link.alive().catch(() => false), lastBeat: iso(st?.at), cache: await link.cacheOk().catch(() => false), version: st?.info?.v || null, automod: st?.info?.am || null, dm: st?.info?.dm || null, verify: st?.info?.vq ? { ...st.info.vq, last: await require('../database').kvGet('vqlast').then((l) => (l ? { at: iso(l.at), why: l.why } : null)).catch(() => null) } : null, place: require('../where').best(st?.place, st?.info?.at), pop: /^[A-Z]{3}$/.test(st?.info?.at?.pop || '') ? st.info.at.pop : null, popWhy: String(st?.info?.at?.why || '').slice(0, 80) || undefined, ping: Number(st?.info?.ping) || null };
    // Bot Finder: si «Toda la web» busca o está en pausa (nunca qué ha encontrado)
    const [fw, fai, filter] = await Promise.all(['finder:st:web', 'finder:ai-last', 'finder:filter'].map((k) => require('../database').kvGet(k).catch(() => null)));
    const finder = { filter, ai: fai ? (fai.error ? 'error' : 'ok') : null, aiAt: iso(fai?.at), web: fw ? (fw.error ? fw.kind : 'ok') : null, at: iso(fw?.at), okAt: iso(fw?.okAt) };
    res.json({ ok: true, setup, creators, cron, trap, bot24h, finder, site: { main: mainOrigin(), login: await authBase(req).catch(() => null), ...(fixed ? { fixed } : {}) } });
  });

  // Cifras de la portada: públicas. Vercel las guarda 30 s, así mil visitas cuentan como una
  app.get('/api/stats', rateLimit({ windowMs: 60_000, limit: 60 }), async (req, res) => {
    const s = await require('../bot/modules/liveStats').read().catch((err) => { console.error('[cifras]', err.message); return null; });
    if (!s) return res.status(503).set('Cache-Control', 'no-store').json({ error: 'No disponible' });
    return res.set('Cache-Control', 'public, max-age=0, s-maxage=10').json(s);
  });
  // Simulacro de la portada: un servidor de muestra (nada de servidores de verdad)
  app.get('/api/drill-demo', rateLimit({ windowMs: 60_000, limit: 60 }), (req, res) => res.set('Cache-Control', 'public, max-age=300, s-maxage=3600').json(require('../bot/modules/drill').demo()));
  // Dónde está encendido el bot y si responde (bola del mundo del panel). Vercel lo guarda 20 s para todos
  app.get('/api/node', rateLimit({ windowMs: 60_000, limit: 60 }), async (req, res) => {
    res.set('Cache-Control', 'public, max-age=0, s-maxage=20').json(await require('../bot/modules/history').node());
  });
  const human = require('./check').create({ secret: sessionSecret(), secure });
  human.mount(app);

  app.use(session({
    name: secure ? '__Host-castell' : 'castell.sid',
    store: new DbStore(),
    secret: sessionSecret(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 30 * 86_400_000 },
  }));

  // ───────── Autenticación ─────────
  let botGuildsCache = { at: 0, list: [] }; // servidores donde está el bot (caché corta)
  const deniedUntil = new Map(); // "usuario:servidor" -> hasta cuándo no se vuelve a comprobar (no tiene permiso)
  const authLimit = rateLimit({ windowMs: 60_000, limit: 20 });
  app.get('/login', authLimit, human.need, async (req, res) => {
    if (!process.env.CLIENT_ID) await discord.ensureUser().catch(() => {});
    if (!clientSecret || !clientId()) return res.status(500).send('Faltan CLIENT_ID o CLIENT_SECRET en la configuración. Mira la guía de instalación.');
    const base = await authBase(req);
    const state = newOAuth(req, base);
    const params = new URLSearchParams({
      client_id: clientId(), redirect_uri: `${base}/callback`, response_type: 'code', scope: 'identify guilds', state,
    });
    // Entrada automática: si ya aceptaste antes, Discord no vuelve a enseñar la pantalla de permisos
    if (req.query.auto === '1') params.set('prompt', 'none');
    return req.session.save(() => res.redirect(`https://discord.com/oauth2/authorize?${params}`));
  });

  app.get('/callback', authLimit, async (req, res) => {
    const { code, state } = req.query;
    // Si se cancela en Discord (p. ej. al invitar el bot), volver al panel sin error
    if (typeof req.query.error === 'string' && !code) return res.redirect('/');
    const addedGuild = typeof req.query.guild_id === 'string' && /^\d{16,21}$/.test(req.query.guild_id) ? req.query.guild_id : null;
    const expected = req.session.oauthState;
    if (typeof code !== 'string' || typeof state !== 'string' || !expected || state.length !== expected.length
      || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(expected))) {
      // Se empezó por otra dirección del bot (la sesión está allí): se termina allí
      const from = typeof state === 'string' && state.includes('~') ? state.split('~').pop().toLowerCase() : '';
      if (host.remote && !req.query.hop && from && from !== reqHost(req) && await ourHost(from)) {
        const q = new URLSearchParams(req.query); q.set('hop', '1');
        return res.redirect(302, `https://${from}/callback?${q}`);
      }
      return res.redirect('/?error=state');
    }
    const redirectUri = callbackUri(req);
    delete req.session.oauthState;
    delete req.session.oauthRedirect;
    try {
      const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret, grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
      });
      if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`);
      const token = await tokenRes.json();
      const headers = { Authorization: `Bearer ${token.access_token}` };
      const [userRes, guildsRes] = await Promise.all([fetch(`${DISCORD_API}/users/@me`, { headers }), fetch(`${DISCORD_API}/users/@me/guilds`, { headers })]);
      if (!userRes.ok) throw new Error(`user ${userRes.status}`);
      const user = await userRes.json();
      const guilds = guildsRes.ok ? await guildsRes.json() : [];
      // El token no se revoca al salir: así Discord no vuelve a pedir permiso en cada inicio de sesión.
      // Tras invitar: comprobar de verdad que el bot sigue dentro (algún bot de seguridad puede expulsarlo al momento)
      const wantFull = req.session.fullAccess;
      delete req.session.fullAccess;
      const inviteTo = req.session.inviteTo;
      delete req.session.inviteTo;
      let botStayed = true;
      if (addedGuild) {
        discord.invalidateGuild(addedGuild);
        botStayed = false;
        for (let i = 0; i < 3 && !botStayed; i++) {
          if (i) await new Promise((r) => setTimeout(r, 1200));
          botStayed = !!(await discord.hydrateGuild(addedGuild, { force: true }).catch(() => null));
        }
      }
      // Vino de un enlace de «Gana Premium». El servidor lo dice Discord, no la dirección (esa se puede cambiar a mano)
      const ref = new RegExp(`(?:^|;\\s*)${REF}=([A-Z2-9]{8})(?:;|$)`).exec(String(req.headers.cookie || ''))?.[1];
      if (ref && addedGuild && botStayed && token.guild?.id === addedGuild) {
        res.clearCookie(REF, { httpOnly: true, sameSite: 'lax', secure, path: '/' });
        keepAlive(invites.arrive(discord.getRestClient(), { code: ref, guildId: addedGuild }).catch((e) => console.error('[invitaciones]', e?.message || e)));
      }
      req.session.regenerate((err) => {
        if (err) return res.redirect('/?error=session');
        req.session.user = { id: user.id, username: user.username, globalName: user.global_name, avatar: user.avatar };
        req.session.guilds = slimGuilds(guilds);
        req.session.guildsAt = guildsRes.ok ? Date.now() : 0;
        req.session.discord = { token: sealToken(token.access_token), until: Date.now() + (Number(token.expires_in) || 604_800) * 1000 - 60_000 };
        if (addedGuild) {
          // Recién invitado: olvidar la lista en caché para que salga ya como «Bot activo»
          botGuildsCache = { at: 0, list: [] };
          discord.invalidateGuild(addedGuild);
        }
        if (addedGuild && !botStayed) return req.session.save(() => res.redirect(`/?botgone=${addedGuild}#/`));
        // Volviendo del botón «Dar acceso a todos los canales»
        const fullGuild = wantFull && wantFull !== 'any' ? wantFull : (wantFull ? addedGuild : null);
        if (fullGuild && (!addedGuild || addedGuild === fullGuild)) {
          // ¿Discord le ha dado de verdad Administrador al rol del bot? Se mira el servidor real
          // (se reintenta: puede tardar un momento en aplicarse)
          return (async () => {
            let admin = false;
            for (let i = 0; i < 3 && !admin; i++) {
              if (i) await new Promise((r) => setTimeout(r, 1200));
              const g = await discord.hydrateGuild(fullGuild, { force: true }).catch(() => null);
              admin = !!g?.members.me?.permissions.has(PermissionFlagsBits.Administrator);
            }
            // Lo que Discord dice que se ha autorizado (si se desmarcó «Administrador», no lleva el 8)
            const botRole = token.guild?.id === fullGuild ? (token.guild.roles || []).find((r) => r.managed && r.tags?.bot_id === discord.botId()) : null;
            const raw = botRole?.permissions ?? req.query.permissions;
            const granted = /^\d{1,25}$/.test(String(raw ?? '')) ? String(raw) : '';
            req.session.save(() => res.redirect(`/?access=${admin ? 'ok' : 'no'}&granted=${granted}#/g/${fullGuild}`));
          })();
        }
        // Invitado desde la tarjeta de un servidor del panel → a su panel; desde fuera (top.gg, enlace) → al inicio
        const toPanel = addedGuild && inviteTo === addedGuild;
        return req.session.save(() => res.redirect(toPanel ? `/#/g/${addedGuild}` : addedGuild ? `/?added=${addedGuild}#/` : '/#/'));
      });
    } catch (err) {
      console.error('[panel] OAuth', err.message);
      res.redirect('/?error=oauth');
    }
  });

  app.get('/logout', (req, res) => req.session.destroy(() => {
    res.clearCookie(secure ? '__Host-castell' : 'castell.sid', { path: '/', secure, httpOnly: true, sameSite: 'lax' });
    res.redirect('/');
  }));

  // Enlace de «Gana Premium»: se recuerda 30 días en el navegador y se cuenta al añadir el bot (en /callback)
  const REF = 'astrix-ref';
  app.get('/r/:code', (req, res) => {
    const code = String(req.params.code).toUpperCase();
    res.set('Cache-Control', 'no-store');
    if (invites.CODE.test(code)) res.cookie(REF, code, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 30 * 86_400_000 });
    res.redirect(302, '/inicio');
  });

  app.get('/invite', human.need, async (req, res) => {
    // Se invita SIEMPRE al bot del DISCORD_TOKEN (aunque CLIENT_ID fuera de otra aplicación)
    const bot = await discord.ensureUser().catch(() => null);
    const inviteId = bot?.id || clientId();
    if (!inviteId) return res.status(500).send('Falta DISCORD_TOKEN o CLIENT_ID en la configuración.');
    const sameApp = !!bot && (!process.env.CLIENT_ID || process.env.CLIENT_ID.trim() === bot.id);
    // ?full=1 → Administrador: Discord oculta al bot los canales privados que no puede ver (desde el 16-11-2026)
    // y un administrador no se ve afectado por los permisos de cada canal, así los ve todos
    const perms = req.query.full === '1' ? '8' : BOT_PERMISSIONS;
    const params = new URLSearchParams({ client_id: inviteId, scope: 'bot applications.commands', permissions: perms });
    if (typeof req.query.guild === 'string' && /^\d{16,21}$/.test(req.query.guild)) {
      params.set('guild_id', req.query.guild);
      params.set('disable_guild_select', 'true');
    }
    // Al volver de Discord se comprueba si de verdad ya es administrador
    if (req.query.full === '1') req.session.fullAccess = params.get('guild_id') || 'any';
    if (!clientSecret || !sameApp) return res.redirect(`https://discord.com/oauth2/authorize?${params}`);
    // Al terminar de invitar, Discord nos devuelve al panel de ese servidor (y de paso inicia sesión)
    const base = await authBase(req);
    const state = newOAuth(req, base);
    req.session.inviteTo = params.get('guild_id') || null;
    params.set('scope', 'bot applications.commands identify guilds');
    params.set('response_type', 'code');
    params.set('redirect_uri', `${base}/callback`);
    params.set('state', state);
    return req.session.save(() => res.redirect(`https://discord.com/oauth2/authorize?${params}`));
  });

  // ───────── API ─────────
  const api = express.Router();
  api.use((req, res, next) => { res.set('X-Panel', assetVersion); next(); }); // el panel abierto sabe si hay uno más nuevo
  api.use(rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // Protección CSRF: las peticiones que cambian algo llevan una cabecera que otras webs no pueden añadir
  api.use((req, res, next) => {
    if (req.method !== 'GET' && req.get('X-Requested-With') !== 'castell-panel') return res.status(403).json({ error: 'Petición no permitida' });
    return next();
  });
  api.use((req, res, next) => (req.session.user ? next() : res.status(401).json({ error: 'No has iniciado sesión' })));
  // Con el interruptor general apagado se puede mirar, pero no cambiar nada: ASTRIX no podría cumplirlo
  api.use('/guilds', async (req, res, next) => {
    if (req.method !== 'GET' && await power.check()) return res.status(503).json({ error: 'ASTRIX está apagado en este momento. Podrás cambiar cosas cuando vuelva.' });
    return next();
  });
  const writeLimit = rateLimit({ windowMs: 60_000, limit: 60, keyGenerator: (req) => req.session.user?.id || ipKeyGenerator(req.ip) });

  /** Comprueba en vivo que el usuario puede gestionar el servidor. */
  async function canManageGuild(userId, guild) {
    if (guild.ownerId === userId) return true;
    // «Panel solo para el dueño y las personas de confianza»
    if (!guard.panelAllowed(getConfig(guild.id), userId, guild.ownerId)) return false;
    // Personas de confianza que ha puesto el dueño en Seguridad: entran aunque no sean administradoras
    if (guard.canEditSecurity(getConfig(guild.id), userId, guild.ownerId)) return true;
    // Personas añadidas a mano al panel («Equipo del panel»): entran con cualquier cuenta, sin permisos en Discord
    if ((getConfig(guild.id).general?.dashboardUsers || []).includes(userId)) return true;
    const member = await guild.members.fetch({ user: userId, force: true }).catch(() => null);
    if (!member) return false;
    if (member.permissions.has(PermissionFlagsBits.Administrator) || member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
    const cfg = getConfig(guild.id);
    return hasAnyRole(member, [...cfg.general.dashboardRoles, ...cfg.general.fundacionRoles]);
  }

  async function guildAccess(req, res, next) {
    try {
      if (!/^\d{16,21}$/.test(req.params.guildId)) return res.status(400).json({ error: 'Servidor no válido' });
      const guild = await discord.hydrateGuild(req.params.guildId, { force: req.method === 'GET' && /^\/guilds\/\d+$/.test(req.path) });
      if (!guild) {
        botGuildsCache = { at: 0, list: [] }; // la lista estaba desfasada: se vuelve a pedir
        return res.status(404).json({ error: 'El bot no está en ese servidor' });
      }
      await loadConfig(guild.id);
      if (!(await canManageGuild(req.session.user.id, guild))) return res.status(403).json({ error: 'No tienes permiso para gestionar este servidor' });
      req.guild = guild;
      return next();
    } catch (err) {
      console.error('[panel] servidor', err.message);
      return res.status(502).json({ error: 'No se pudo contactar con Discord. Comprueba el DISCORD_TOKEN.' });
    }
  }

  async function botGuilds(force = false) {
    if (Date.now() - botGuildsCache.at < (force ? 3_000 : 30_000)) return botGuildsCache.list;
    const list = await discord.listBotGuilds();
    botGuildsCache = { at: Date.now(), list };
    return list;
  }

  // Diagnóstico completo para el usuario con sesión: lo anterior + en qué servidores está el bot de verdad
  api.get('/diag', async (req, res) => {
    try {
      const d = await diagnose(req);
      if (d.bot) {
        const list = await discord.listBotGuilds();
        botGuildsCache = { at: Date.now(), list };
        const inBot = new Set(list.map((g) => g.id));
        d.botGuildCount = list.length;
        d.guilds = [];
        for (const g of (req.session.guilds || []).filter((x) => x.owner || (BigInt(x.permissions || 0) & 0x28n))) {
          const entry = { id: g.id, name: g.name, inList: inBot.has(g.id) };
          try {
            await discord.getRestClient().rest.get(`/guilds/${g.id}`);
            entry.access = 'ok';
          } catch (err) {
            entry.access = `${err.status || ''} ${err.code || ''}`.trim() || 'error';
          }
          d.guilds.push(entry);
          if (d.guilds.length >= 15) break;
        }
      }
      res.json(d);
    } catch (err) {
      console.error('[panel] diag', err);
      res.status(500).json({ error: 'No se pudo hacer la comprobación' });
    }
  });

  api.get('/me', async (req, res) => {
    try {
      const botUser = await discord.ensureUser();
      keepAlive(botAvatar.syncBotAvatar(discord.getRestClient()).catch(() => {}));
      const fresh = req.query.fresh === '1';
      const [botList] = await Promise.all([botGuilds(fresh), refreshUserGuilds(req.session, fresh)]);
      const inBot = new Map(botList.map((g) => [g.id, g]));
      const list = [];
      for (const g of req.session.guilds || []) {
        const perms = BigInt(g.permissions || 0);
        const manage = g.owner || (perms & 0x8n) === 0x8n || (perms & 0x20n) === 0x20n;
        if (inBot.has(g.id)) {
          let allowed = manage;
          if (allowed && !g.owner) {
            // Con «Panel solo para el dueño», ni los administradores entran (salvo los de confianza)
            await loadConfig(g.id, 60_000).catch(() => null);
            allowed = guard.panelAllowed(getConfig(g.id), req.session.user.id, null);
          } else if (!allowed) {
            const guild = await discord.hydrateGuild(g.id).catch(() => null);
            if (guild) {
              await loadConfig(guild.id, 10_000);
              allowed = await canManageGuild(req.session.user.id, guild);
            }
          }
          if (allowed) list.push({ id: g.id, name: g.name, icon: g.icon, botIn: true, members: inBot.get(g.id).approximate_member_count || null });
          // El bot ya está, pero esta cuenta no tiene acceso: se enseña igualmente (para pedir acceso, no para volver a invitarlo)
          else list.push({ id: g.id, name: g.name, icon: g.icon, botIn: true, noAccess: true, members: inBot.get(g.id).approximate_member_count || null,
            requested: (await panelRequests(g.id)).some((r) => r.id === req.session.user.id) });
        } else if (manage) list.push({ id: g.id, name: g.name, icon: g.icon, botIn: false });
      }
      // La lista de servidores del usuario es de cuando inició sesión (la sesión dura 30 días): si después entró
      // en un servidor o le dieron permisos, no saldría. Se comprueban en vivo los servidores donde está el bot.
      const known = new Set((req.session.guilds || []).map((g) => g.id));
      const uid = req.session.user.id;
      const extra = [...inBot.values()].filter((g) => !known.has(g.id) && (req.query.fresh === '1' || !(deniedUntil.get(`${uid}:${g.id}`) > Date.now()))).slice(0, 25);
      const found = await Promise.all(extra.map(async (g) => {
        const guild = await discord.hydrateGuild(g.id).catch(() => null);
        if (!guild) return null;
        await loadConfig(guild.id, 10_000).catch(() => {});
        if (await canManageGuild(uid, guild).catch(() => false)) return g;
        deniedUntil.set(`${uid}:${g.id}`, Date.now() + 5 * 60_000);
        if (deniedUntil.size > 2000) deniedUntil.delete(deniedUntil.keys().next().value);
        return null;
      }));
      for (const g of found.filter(Boolean)) {
        if (list.some((x) => x.id === g.id)) continue;
        list.push({ id: g.id, name: g.name, icon: g.icon, botIn: true, members: g.approximate_member_count || null });
        // Se añade a la sesión para no tener que volver a comprobarlo
        req.session.guilds = [...(req.session.guilds || []), { id: g.id, name: g.name, icon: g.icon, owner: false, permissions: '0' }];
      }
      const rank = (g) => (g.botIn && !g.noAccess ? 2 : g.botIn ? 1 : 0);
      list.sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
      // Sesión sin permiso para volver a pedir la lista (antigua o caducada): el panel vuelve a entrar solo
      const supporters = await require('../bot/modules/donate').badges().catch(() => new Map());
      for (const g of list) if (supporters.has(g.id)) g.supporter = supporters.get(g.id);
      const relogin = !(req.session.discord?.until > Date.now());
      res.json({ user: req.session.user, relogin, power: await power.banner(), guilds: list, botGuildCount: inBot.size, bot: {
        id: botUser.id,
        name: botUser.globalName || botUser.username,
        avatar: botUser.displayAvatarURL({ size: 128 }),
        // true si DISCORD_TOKEN es de otra aplicación distinta a CLIENT_ID (error típico al copiar claves)
        mismatch: !!process.env.CLIENT_ID && process.env.CLIENT_ID.trim() !== botUser.id,
      } });
    } catch (err) {
      console.error('[panel] /me', err.message);
      res.status(502).json({ error: 'No se pudo contactar con Discord. Comprueba el DISCORD_TOKEN en la configuración.' });
    }
  });

  api.get('/guilds/:guildId', guildAccess, async (req, res) => {
    const g = req.guild;
    const client = g.client;
    // De paso: registrar/actualizar los comandos y ejecutar tareas pendientes
    keepAlive(core.registerCommands(client, g.id).catch((e) => console.error('[comandos]', e.message)));
    keepAlive(core.maybeRunScheduledTasks(client).catch((e) => console.error('[tareas]', e.message)));
    const me = g.members.me;
    // TODOS los canales, ordenados como en Discord: primero los sueltos y luego cada categoría con los suyos
    // (dentro de cada grupo, los de texto/foro antes que los de voz, y después por posición)
    const all = [...g.channels.cache.values()].filter((c) => !c.isThread?.());
    const KIND = {
      [ChannelType.GuildText]: 'text', [ChannelType.GuildAnnouncement]: 'news', [ChannelType.GuildVoice]: 'voice',
      [ChannelType.GuildStageVoice]: 'stage', [ChannelType.GuildForum]: 'forum', [ChannelType.GuildMedia]: 'media',
    };
    const isVoice = (c) => [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type);
    const order = (a, b) => Number(isVoice(a)) - Number(isVoice(b)) || a.rawPosition - b.rawPosition || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
    const info = (c, parent) => {
      const kind = KIND[c.type] || 'other';
      const perms = me ? c.permissionsFor(me) : null;
      const canView = !perms || perms.has(PermissionFlagsBits.ViewChannel);
      const canSend = !perms || perms.has(PermissionFlagsBits.SendMessages);
      return {
        id: c.id, name: c.name, type: 'text', kind, parent,
        // En foros y canales multimedia no se pueden mandar mensajes normales
        sendable: ['text', 'news', 'voice', 'stage'].includes(kind),
        botAccess: canView && canSend,
      };
    };
    const channels = [];
    for (const c of all.filter((x) => x.type !== ChannelType.GuildCategory && !x.parentId).sort(order)) channels.push(info(c, null));
    for (const cat of all.filter((x) => x.type === ChannelType.GuildCategory).sort((a, b) => a.rawPosition - b.rawPosition)) {
      channels.push({ id: cat.id, name: cat.name, type: 'category', parent: null });
      for (const c of all.filter((x) => x.parentId === cat.id).sort(order)) channels.push(info(c, cat.name));
    }
    // ¿Ve el bot algún canal privado? Con Administrador debería; si el servidor exige 2FA y no ve ninguno,
    // casi seguro Discord no le está aplicando el Administrador (la cuenta dueña del bot no tiene 2FA)
    const isAdmin = !!me?.permissions.has(PermissionFlagsBits.Administrator);
    const privateSeen = all.some((c) => c.permissionOverwrites?.cache.get(g.id)?.deny.has(PermissionFlagsBits.ViewChannel));
    const mfaSuspect = isAdmin && g.mfaLevel === 1 && !privateSeen;
    const top = me?.roles.highest.position ?? 0;
    const roles = [...g.roles.cache.values()]
      .filter((r) => r.id !== g.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({ id: r.id, name: r.name, color: r.hexColor, managed: r.managed, position: r.position, assignable: !r.managed && top > r.position }));
    const cfg = getConfig(g.id);
    res.json({
      guild: { id: g.id, name: g.name, icon: g.iconURL({ size: 128 }), members: g.memberCount },
      bot: {
        name: client.user.username,
        avatar: client.user.displayAvatarURL({ size: 128 }),
        highestRole: me?.roles.highest.name || '—',
        // Rol propio del bot (el que crea Discord al invitarlo): es el que hay que hacer administrador
        managedRole: me?.roles.cache.find((r) => r.managed && r.tags?.botId === client.user.id)?.name || me?.roles.highest.name || client.user.username,
        permissions: {
          admin: isAdmin,
          // true si el bot puede no estar viendo todos los canales (no es admin, o lo es pero Discord no se lo aplica)
          limited: !isAdmin || mfaSuspect,
          mfaSuspect,
          manageRoles: !!me?.permissions.has(PermissionFlagsBits.ManageRoles),
          manageChannels: !!me?.permissions.has(PermissionFlagsBits.ManageChannels),
        },
      },
      channels,
      roles,
      config: maskSecrets(cfg),
      schema: modules,
      viewer: await (async () => {
        const creator = await premiumMod.isOwner(client, req.session.user.id).catch(() => false);
        // El creador del bot también puede cambiar la seguridad (ya controla el bot entero)
        return { owner: g.ownerId === req.session.user.id, canEditSecurity: creator || guard.canEditSecurity(cfg, req.session.user.id, g.ownerId), creator };
      })(),
      premium: await premiumMod.status(g.id, { fresh: true }).catch(() => ({ active: false })),
      limit: await limitOf(g).catch(() => null),
      supporter: (await require('../bot/modules/donate').badges().catch(() => new Map())).get(g.id) || null,
      commands: core.commands.filter(core.isSlash).map((c) => c.data.name).sort(),
      commandList: core.commands.filter(core.isSlash).map((c) => {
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

  const roleNames = require('../bot/modules/roleNames');
  api.put('/guilds/:guildId/config/:module', writeLimit, guildAccess, async (req, res) => {
    if (!modules.some((m) => m.key === req.params.module)) return res.status(404).json({ error: 'Módulo desconocido' });
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Datos no válidos' });
    // La seguridad solo la cambian el dueño y las personas de confianza (así un admin no puede desactivarla)
    if (['security', 'shield', 'honeypot'].includes(req.params.module) && !guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId)
      && !(await premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false))) {
      return res.status(403).json({ error: 'Solo el dueño del servidor, las personas de confianza y el creador del bot pueden cambiar la seguridad.' });
    }
    // El creador del bot no decide quién puede borrar los canales de un servidor que no es suyo
    if (req.params.module === 'security' && !guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId)) {
      const cur = getConfig(req.guild.id).security || {};
      const list = (a) => JSON.stringify([...(Array.isArray(a) ? a : [])].sort());
      if (['trustedUsers', 'channelRoles'].some((k) => k in req.body && list(req.body[k]) !== list(cur[k]))) return res.status(403).json({ error: 'Las personas de confianza y los roles que pueden borrar canales solo los eligen el dueño del servidor y sus personas de confianza.' });
    }
    // Quién entra al panel solo lo cambian el dueño, los administradores y las personas de confianza
    if (req.params.module === 'general') {
      const cur = getConfig(req.guild.id).general || {};
      const same = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());
      const touches = ('dashboardUsers' in req.body && !same(req.body.dashboardUsers, cur.dashboardUsers))
        || ('dashboardRoles' in req.body && !same(req.body.dashboardRoles, cur.dashboardRoles));
      if (touches && !(await isPanelAdmin(req))) return res.status(403).json({ error: 'Solo el dueño, los administradores y las personas de confianza pueden cambiar quién entra al panel.' });
    }
    try {
      const before = getConfig(req.guild.id)[req.params.module];
      let body = keepSecrets(req.params.module, req.body, before);
      if (req.params.module === 'roleNames') body = roleNames.prepare(body, before);
      const saved = await setModule(req.guild.id, req.params.module, body);
      console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) guardó ${req.params.module} en ${req.guild.id}`);
      if (req.params.module === 'staffTeams') keepAlive(require('../bot/modules/staff').refreshStaffTeams(req.guild).catch(() => {}));
      const modName = modules.find((m) => m.key === req.params.module)?.name || req.params.module;
      keepAlive(logs.onPanelChange(req.guild.client, req.guild.id, req.session.user, modName).catch(() => {}));
      // Automoderación: las reglas se ponen en Discord al momento (y si algo falla se dice qué)
      let notice = null;
      // Perfil del bot en este servidor: se pone en Discord al guardar (y si Discord no lo acepta, se dice por qué)
      if (req.params.module === 'botProfile' && !(await premiumMod.isPremium(req.guild.id))) {
        notice = { type: 'warn', text: 'Guardado. El perfil del bot propio es de ⭐ ASTRIX Premium: se aplicará en Discord cuando actives Premium.' };
      } else if (req.params.module === 'botProfile') {
        const applying = require('../bot/modules/botProfile').applyBotProfile(req.guild, { profile: saved });
        keepAlive(applying.catch(() => {})); // si Discord tarda, se termina igualmente en segundo plano
        const r = await Promise.race([
          applying,
          new Promise((ok) => { setTimeout(() => ok(null), 12_000); }),
        ]).catch((e) => ({ ok: false, message: e.message }));
        notice = !r ? { type: 'warn', text: 'Discord está tardando: el perfil se terminará de aplicar en unos segundos.' }
          : { type: r.ok ? 'ok' : 'warn', text: r.ok ? r.message : `Guardado, pero ${r.message.charAt(0).toLowerCase()}${r.message.slice(1)}` };
      }
      if (req.params.module === 'automod' || (req.params.module === 'general' && getConfig(req.guild.id).automod?.enabled)) {
        const sync = await Promise.race([
          automod.syncRules(req.guild.client, req.guild.id),
          new Promise((r) => { setTimeout(() => r(null), 9000); }),
        ]).catch((e) => ({ ok: false, warnings: [e.message] }));
        // Las reglas de Discord son un refuerzo: si no se pueden poner, ASTRIX modera igual
        if (req.params.module === 'automod') {
          notice = !saved.enabled ? { type: 'ok', text: 'Automoderación apagada' }
            : { type: 'ok', text: `Automoderación en marcha: ASTRIX revisa los mensajes él mismo${sync && !sync.ok ? '. El refuerzo de Discord no se ha podido poner, pero no hace falta' : ''}` };
        }
      }
      if (req.params.module === 'roleNames') {
        const applying = roleNames.saved(req.guild, saved, before);
        keepAlive(applying.catch(() => {}));
        notice = await Promise.race([applying, new Promise((ok) => { setTimeout(() => ok({ type: 'warn', text: 'Discord está tardando: los colores se terminarán de poner en unos segundos.' }), 12_000); })])
          .catch((e) => ({ type: 'warn', text: e.message }));
      }
      return res.json({ ok: true, config: maskModule(req.params.module, saved), notice });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // Subir una imagen (banner, imagen del panel...): se guarda y se devuelve su enlace fijo
  const uploadLimit = rateLimit({ windowMs: 60 * 60_000, limit: 30, keyGenerator: (req) => req.session.user?.id || ipKeyGenerator(req.ip) });
  api.post('/guilds/:guildId/images', uploadLimit, guildAccess, async (req, res) => {
    const m = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.data || ''));
    if (!m) return res.status(400).json({ error: 'Imagen no válida: usa PNG, JPG, GIF o WEBP' });
    try {
      const out = await storedImages.storeImage(req.guild.id, Buffer.from(m[2], 'base64'));
      return res.json({ url: out.url || `${publicBaseUrl(req)}/img/${req.guild.id}/${out.file}` });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // ───── Plantillas de servidor (Premium) ─────
  const templates = require('../bot/modules/templates');
  const botOrder = require('../bot/modules/botOrder');
  const wipe = require('../bot/modules/wipe');
  const canBuild = async (req) => (await canTouchSecurity(req))
    || !!(await req.guild.members.fetch({ user: req.session.user.id, force: true }).catch(() => null))?.permissions.has(PermissionFlagsBits.Administrator);
  const onlyBuilders = async (req, res, next) => ((await canBuild(req)) ? next()
    : res.status(403).json({ error: 'Solo el dueño del servidor, las personas de confianza y quien tenga Administrador pueden usar las plantillas.' }));
  const buildTry = (fn) => async (req, res) => {
    try { const job = await fn(req); res.json({ ok: true, job: templates.publicJob(job) }); } catch (err) {
      res.status(400).json({ error: [50013, 50001].includes(err.code) ? 'Al bot le faltan permisos: necesita «Gestionar canales» y «Gestionar roles».' : err.message });
    }
  };
  // ¿Está ASTRIX por encima de los bots que podrían banearlo?
  api.get('/guilds/:guildId/bot-order', writeLimit, guildAccess, async (req, res) => { res.json({ gate: await botOrder.view(discord.getRestClient(), req.guild.id) }); });
  api.get('/guilds/:guildId/templates', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const canWipe = await wipe.canChannels(discord.getRestClient(), req.guild.id, req.session.user.id, req.guild.ownerId).catch(() => false);
    res.json({ templates: await templates.list(req.guild.id), job: templates.publicJob(await templates.getJob(req.guild.id)), premium: await premiumMod.isPremium(req.guild.id).catch(() => false), can: await canBuild(req), gate: await botOrder.view(discord.getRestClient(), req.guild.id),
      gap: await templates.getJob(req.guild.id).then((j) => (j?.status === 'done' ? templates.missing(discord.getRestClient(), req.guild.id, j.tpl) : null)).catch(() => null),
      owner: req.guild.ownerId === req.session.user.id, canWipe, asked: canWipe ? false : (await require('../bot/modules/trust').list(req.guild.id)).some((r) => r.id === req.session.user.id), wipe: canWipe ? wipe.publicJob(await wipe.getJob(req.guild.id)) : null, wipeAfter: canWipe ? await wipe.after(discord.getRestClient(), req.guild.id).catch((e) => { console.error('[borrar] cómo ha quedado', e?.message || e); return null; }) : null,
      wipeRoles: req.guild.ownerId === req.session.user.id ? wipe.publicJob(await wipe.getJob(req.guild.id, 'roles')) : null });
  });
  // Si ya está montada, qué le falta
  api.get('/guilds/:guildId/templates/:id/missing', writeLimit, guildAccess, async (req, res) => {
    try { res.json(await templates.missing(discord.getRestClient(), req.guild.id, String(req.params.id))); } catch (err) { res.status(400).json({ error: err.message }); }
  });
  api.post('/guilds/:guildId/templates/news', writeLimit, guildAccess, onlyBuilders, async (req, res) => {
    try {
      await templates.takeNews(req.guild.id, String(req.body?.id || ''), req.body?.add === true);
      res.json({ ok: true, templates: await templates.list(req.guild.id) });
    } catch (err) { res.status(400).json({ error: err.message }); }
  });
  // Personalizar una plantilla (body.spec = null: volver a la original)
  api.post('/guilds/:guildId/templates/custom', writeLimit, guildAccess, onlyBuilders, async (req, res) => {
    try {
      await templates.customize(req.guild.id, String(req.body?.id || ''), req.body?.spec ?? null);
      res.json({ ok: true, templates: await templates.list(req.guild.id) });
    } catch (err) { res.status(400).json({ error: err.message }); }
  });
  // Por tandas cortas: el panel llama hasta que acaba y va enseñando el progreso
  api.post('/guilds/:guildId/templates/build', writeLimit, guildAccess, onlyBuilders, buildTry((req) => templates.build(discord.getRestClient(), req.guild.id, { id: req.body?.id ? String(req.body.id) : undefined, by: req.session.user.username, ms: 4500, skip: Array.isArray(req.body?.skip) ? req.body.skip.slice(0, 400).map(String) : [] })));
  api.post('/guilds/:guildId/templates/undo', writeLimit, guildAccess, onlyBuilders, buildTry((req) => templates.undo(discord.getRestClient(), req.guild.id, { by: req.session.user.username, ms: 4500 })));

  // ───── Eliminar todos los canales o todos los roles (quién puede lo comprueba el módulo con Discord) ─────
  api.post('/guilds/:guildId/wipe', writeLimit, guildAccess, async (req, res) => {
    try {
      const word = typeof req.body?.word === 'string' ? req.body.word.trim().toUpperCase() : null;
      res.json({ ok: true, job: await wipe.run(discord.getRestClient(), req.guild.id, { uid: req.session.user.id, by: req.session.user.username, word, what: req.body?.what === 'roles' ? 'roles' : 'channels' }) });
    } catch (err) { res.status(400).json({ error: err.message }); }
  });
  api.delete('/guilds/:guildId/wipe', writeLimit, guildAccess, async (req, res) => {
    try { await wipe.stop(discord.getRestClient(), req.guild.id, { uid: req.session.user.id, what: req.query.what === 'roles' ? 'roles' : 'channels' }); res.json({ ok: true }); } catch (err) { res.status(400).json({ error: err.message }); }
  });

  // ───── ASTRIX Premium ─────
  api.get('/guilds/:guildId/premium', guildAccess, async (req, res) => {
    const client = req.guild.client;
    res.json({
      status: await premiumMod.status(req.guild.id, { fresh: true }),
      limit: await limitOf(req.guild).catch(() => null),
      perks: premiumMod.PERKS,
      modules: premiumMod.PREMIUM_MODULES,
      shop: await premiumMod.shop(),
      creator: await premiumMod.isOwner(client, req.session.user.id).catch(() => false),
      announceChannel: await premiumMod.announceChannel(req.guild.id),
    });
  });
  api.get('/guilds/:guildId/invite', guildAccess, async (req, res) => {
    try { res.json(await invites.view(req.guild.id, premiumMod.panelUrl() || `${req.protocol}://${req.get('host')}`)); } catch (e) { console.error('[invitaciones]', e?.message || e); res.status(500).json({ error: 'No se ha podido cargar tu enlace. Prueba otra vez en un momento.' }); }
  });
  const redeemLimit = rateLimit({ windowMs: 15 * 60_000, limit: 10, keyGenerator: (req) => req.session.user?.id || ipKeyGenerator(req.ip) });
  api.post('/guilds/:guildId/premium/redeem', redeemLimit, guildAccess, async (req, res) => {
    try {
      const r = await premiumMod.redeem(req.guild.id, req.body?.code, req.session.user.id);
      console.log(`[premium] ${req.session.user.username} (${req.session.user.id}) canjeó un código en ${req.guild.id}`);
      let announced = null;
      if (req.body?.channelId) {
        announced = await premiumMod.announce(req.guild, String(req.body.channelId), { st: r, by: req.session.user.id })
          .catch((e) => ({ error: e.message }));
      }
      // Si ya tenía el perfil del bot configurado, se aplica ahora
      const bp = getConfig(req.guild.id).botProfile;
      if (bp && (bp.nick || bp.avatarImage || bp.bannerImage || bp.bio)) keepAlive(require('../bot/modules/botProfile').applyBotProfile(req.guild).catch(() => {}));
      res.json({ ok: true, status: r, announced });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // ───── Página del creador del bot (solo el dueño de la aplicación) ─────
  async function creatorOnly(req, res, next) {
    const ok = await premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false);
    if (!ok) return res.status(403).json({ error: 'Solo el creador del bot puede entrar aquí.' });
    return next();
  }
  api.get('/creator/premium', creatorOnly, async (req, res) => {
    const servers = await premiumMod.listServers();
    const inBot = new Map((await botGuilds().catch(() => [])).map((g) => [g.id, g]));
    res.json({
      codes: await premiumMod.listCodes(),
      servers: servers.map((s) => ({ ...s, name: inBot.get(s.guildId)?.name || null })),
      botGuilds: [...inBot.values()].map((g) => ({ id: g.id, name: g.name })),
      shop: await premiumMod.shop(),
      limit: { max: memberLimit.MAX, list: await memberLimit.listAll() },
      invites: (await invites.all().catch(() => [])).sort((a, b) => b.at - a.at).slice(0, 50).map((x) => ({ name: inBot.get(x.gid)?.name || x.name || x.gid, from: inBot.get(x.from)?.name || x.from, at: x.at, state: x.state })),
    });
  });
  // Quitar (o volver a poner) el máximo de miembros del plan gratis a un servidor
  api.post('/creator/limit', writeLimit, creatorOnly, async (req, res) => {
    const gid = String(req.body?.guildId || '');
    const g = (await botGuilds().catch(() => [])).find((x) => x.id === gid);
    if (!g) return res.status(400).json({ error: 'El bot no está en ese servidor.' });
    await memberLimit.setFree(gid, req.body?.free === true, g.name);
    return res.json({ ok: true, list: await memberLimit.listAll() });
  });
  api.post('/creator/premium/codes', writeLimit, creatorOnly, async (req, res) => {
    const b = req.body || {};
    res.json({ ok: true, codes: await premiumMod.createCodes({ days: b.days, lifetime: !!b.lifetime, count: b.count, note: b.note, by: req.session.user.id }) });
  });
  api.delete('/creator/premium/codes/:code', writeLimit, creatorOnly, async (req, res) => {
    try {
      await premiumMod.deleteCode(req.params.code);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });
  api.post('/creator/premium/shop', writeLimit, creatorOnly, async (req, res) => {
    res.json({ ok: true, shop: await premiumMod.setShop(req.body || {}) });
  });
  api.post('/creator/premium/grant', writeLimit, creatorOnly, async (req, res) => {
    const b = req.body || {};
    if (!/^\d{16,21}$/.test(String(b.guildId || ''))) return res.status(400).json({ error: 'ID de servidor no válido.' });
    if (b.revoke) {
      await premiumMod.revoke(String(b.guildId));
      return res.json({ ok: true, status: { active: false } });
    }
    const st = await premiumMod.grant(String(b.guildId), { days: b.days, lifetime: !!b.lifetime, by: req.session.user.id });
    await premiumMod.rememberServer(String(b.guildId));
    let announced = null;
    if (b.channelId) {
      const guild = await discord.hydrateGuild(String(b.guildId)).catch(() => null);
      announced = guild ? await premiumMod.announce(guild, String(b.channelId), { st }).catch((e) => ({ error: e.message }))
        : { error: 'El bot no está en ese servidor.' };
    }
    return res.json({ ok: true, status: st, announced });
  });
  // ───── Centro de mando: cifras de todos los servidores e interruptor general ─────
  const tryPower = (fn) => async (req, res) => {
    try { res.json(await fn(discord.getRestClient(), req.session.user, req.body || {}) || await power.view()); } catch (err) { res.status(400).json({ error: err.message }); }
  };
  api.get('/creator/insights', creatorOnly, async (req, res) => {
    try {
      const [data, who] = await Promise.all([require('../bot/modules/fleet').view({ fresh: req.query.fresh === '1' }), premiumMod.ownerSummary(discord.getRestClient()).catch(() => null)]);
      res.json({ ...data, accounts: who?.accounts || null });
    } catch (err) {
      console.error('[centro de mando]', err?.message || err);
      res.status(502).json({ error: 'No se han podido leer los datos. Prueba otra vez en un momento.' });
    }
  });
  // Dinero de ASTRIX: lo que apunta a mano el creador. Nunca se escribe en los registros
  const money = require('../bot/modules/money');
  const tryMoney = (fn) => async (req, res) => {
    try { await fn(req); res.json(await money.view()); } catch (err) { res.status(400).json({ error: err.message }); }
  };
  api.get('/creator/money', creatorOnly, tryMoney(() => null));
  api.post('/creator/money', writeLimit, creatorOnly, tryMoney((req) => money.save(req.body || {})));
  api.delete('/creator/money/:id', writeLimit, creatorOnly, tryMoney((req) => money.remove(req.params.id)));
  // Los comandos /creador: en qué servidores salen y si llega un privado cuando ASTRIX entra o sale
  const creatorMod = require('../bot/modules/creator');
  const creatorView = async () => ({ ...await creatorMod.view(discord.getRestClient(), await botGuilds()), commands: creatorSubs() });
  const creatorSubs = () => core.creatorCommand.data.toJSON().options.flatMap((o) => (o.type === 2 ? o.options.map((x) => ({ name: `${o.name} ${x.name}`, text: x.description })) : [{ name: o.name, text: o.description }]));
  const tryCreator = (fn) => async (req, res) => {
    try { await fn(req); res.json(await creatorView()); } catch (err) { res.status(400).json({ error: err.message }); }
  };
  api.get('/creator/commands', creatorOnly, tryCreator(() => null));
  api.post('/creator/commands', writeLimit, creatorOnly, tryCreator(async (req) => {
    const b = req.body || {};
    if (typeof b.notify === 'boolean') return creatorMod.setNotify(b.notify);
    const g = (await botGuilds()).find((x) => x.id === String(b.guildId || ''));
    if (!g || typeof b.on !== 'boolean') throw new Error('El bot no está en ese servidor.');
    await creatorMod.setServer(g.id, b.on);
    return core.registerCommands(discord.getRestClient(), g.id, { force: true }).catch(() => { throw new Error('Guardado, pero Discord no me ha dejado cambiar los comandos. Prueba en un momento.'); });
  }));
  api.get('/creator/power', creatorOnly, tryPower(() => null));
  api.post('/creator/power/code', writeLimit, creatorOnly, tryPower((c, u, b) => power.sendCode(c, u, String(b.purpose || ''))));
  api.post('/creator/power/pin', writeLimit, creatorOnly, tryPower((c, u, b) => power.setPin(c, u, b)));
  api.post('/creator/power/forgot', writeLimit, creatorOnly, tryPower((c, u, b) => power.forgetPin(c, u, b)));
  api.post('/creator/power/keep', writeLimit, creatorOnly, tryPower(async () => { await power.keepPin(); }));
  api.post('/creator/power/off', writeLimit, creatorOnly, tryPower((c, u, b) => power.shutdown(c, u, b)));
  api.post('/creator/power/on', writeLimit, creatorOnly, tryPower((c, u, b) => power.powerOn(c, u, b)));

  // ───── Dar a conocer ASTRIX: textos, archivos, buscadores y perfil del bot (solo el creador) ─────
  const promo = require('../bot/modules/promo');
  const tryPromo = (fn) => async (req, res) => {
    try { await fn(req.body || {}); res.json(await promo.view(discord.getRestClient())); } catch (err) { res.status(400).json({ error: err.message }); }
  };
  api.get('/creator/promo', creatorOnly, tryPromo(() => null));
  api.post('/creator/promo/mark', writeLimit, creatorOnly, tryPromo((b) => promo.mark(String(b.id || ''), b.on === true)));
  api.post('/creator/promo/seo', writeLimit, creatorOnly, tryPromo((b) => require('./seo').save(b)));
  api.post('/creator/promo/app', writeLimit, creatorOnly, tryPromo((b) => promo.setApp(discord.getRestClient(), { about: b.about, tags: b.tags === true, banner: b.banner === true })));

  // ───── Bot Finder: gente que busca un bot (solo el creador; nunca escribe a nadie) ─────
  const finder = require('../bot/modules/finder');
  const tryFinder = (fn) => async (req, res) => {
    try { res.json(await fn(req.body || {}, req) || { ok: true }); } catch (err) { res.status(400).json({ error: err.message }); }
  };
  api.get('/creator/finder', creatorOnly, tryFinder(() => finder.view()));
  api.get('/creator/finder/items', creatorOnly, tryFinder((b, req) => finder.items({ tab: String(req.query.tab || ''), source: String(req.query.source || ''), q: String(req.query.q || ''), page: req.query.page })));
  api.post('/creator/finder/search', writeLimit, creatorOnly, tryFinder((b) => finder.search(String(b.source || ''), { auto: false, batch: /^[a-z0-9]{8}$/.test(b.batch) ? b.batch : undefined })));
  api.post('/creator/finder/analyze', writeLimit, creatorOnly, tryFinder(() => finder.analyze({ budget: 20_000 })));
  api.post('/creator/finder/config', writeLimit, creatorOnly, tryFinder(async (b) => { await finder.save(b); return finder.view(); }));
  api.post('/creator/finder/key', writeLimit, creatorOnly, tryFinder(async (b) => { await finder.setKey(String(b.source || ''), b.key); return finder.view(); }));
  api.post('/creator/finder/seen', writeLimit, creatorOnly, tryFinder(async () => { await finder.seeAll(); }));
  api.post('/creator/finder/mark', writeLimit, creatorOnly, tryFinder((b) => finder.mark(b.id, String(b.what || ''))));
  api.post('/creator/finder/reply', writeLimit, creatorOnly, tryFinder((b, req) => finder.reply(b.id, { base: publicBaseUrl(req), lang: String(b.lang || ''), link: b.link !== false })));

  // ───── Donaciones a ASTRIX (al creador del bot) ─────
  const donate = require('../bot/modules/donate');
  const donId = (v) => (/^[a-f0-9]{12}$/.test(String(v)) ? String(v) : 'x');
  const donTry = (fn) => async (req, res) => {
    try { res.json({ ok: true, ...(await fn(req)) }); } catch (err) { res.status(400).json({ error: err.message }); }
  };
  api.get('/guilds/:guildId/donate', guildAccess, donTry(async (req) => donate.view(req.session.user.id, { creator: await premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false) })));
  api.post('/guilds/:guildId/donate/claim', writeLimit, guildAccess, donTry(async (req) => {
    await donate.claim(discord.getRestClient(), { user: req.session.user, guild: req.guild, body: req.body || {}, base: publicBaseUrl(req) });
    console.log(`[donaciones] ${req.session.user.username} (${req.session.user.id}) avisa de una donación`);
    return {};
  }));
  api.post('/creator/donate/config', writeLimit, creatorOnly, donTry(async (req) => ({ config: await donate.setConfig(req.body || {}) })));
  api.post('/creator/donate/claims/:id', writeLimit, creatorOnly, donTry(async (req) => {
    const b = req.body || {};
    const c = await donate.decide(discord.getRestClient(), donId(req.params.id), { ok: b.ok === true, amount: b.amount, reason: b.reason, base: publicBaseUrl(req) });
    return { status: c.status };
  }));
  api.delete('/creator/donate/claims/:id', writeLimit, creatorOnly, donTry(async (req) => { await donate.remove(donId(req.params.id)); return {}; }));

  // ───── Lista negra global ─────
  const bl = require('../bot/modules/blacklist');
  const blId = (v) => (/^\d{16,21}$/.test(String(v)) ? String(v) : '0');
  const blClient = () => discord.getRestClient();
  api.get('/guilds/:guildId/blacklist', guildAccess, donTry(async (req) => bl.view(await loadConfig(req.guild.id), { creator: await premiumMod.isOwner(blClient(), req.session.user.id).catch(() => false) })));
  api.post('/guilds/:guildId/blacklist/report', writeLimit, guildAccess, donTry(async (req) => {
    await bl.report(blClient(), { gid: req.guild.id, gname: req.guild.name, ownerId: req.guild.ownerId, user: req.session.user, id: req.body?.id, reason: req.body?.reason });
    return {};
  }));
  api.post('/guilds/:guildId/blacklist/scan', writeLimit, guildAccess, donTry(async (req) => {
    const cfg = await loadConfig(req.guild.id);
    if (!guard.canEditSecurity(cfg, req.session.user.id, req.guild.ownerId)) throw new Error('Solo el dueño del servidor y las personas de confianza pueden hacerlo.');
    return bl.scan(blClient(), req.guild.id, cfg, req.guild.ownerId);
  }));
  // Mirar un ID y apelar: con iniciar sesión basta, aunque no tengas ningún servidor
  api.get('/blacklist/:id', writeLimit, donTry(async (req) => bl.lookup(req.params.id)));
  api.post('/blacklist/:id/appeal', writeLimit, donTry(async (req) => { await bl.appeal(blClient(), { id: req.params.id, text: req.body?.text, user: req.session.user }); return {}; }));
  api.post('/creator/blacklist', writeLimit, creatorOnly, donTry(async (req) => {
    const e = await bl.add(blClient(), { id: req.body?.id, reason: req.body?.reason });
    return { bans: e.bans.length, left: (e.todo || []).length };
  }));
  api.post('/creator/blacklist/bots', writeLimit, creatorOnly, donTry(async (req) => ({ rows: await bl.addBots(blClient(), { ids: String(req.body?.ids || '').slice(0, 8000), reason: req.body?.reason, force: req.body?.force === true }) })));
  api.post('/creator/blacklist/mode', writeLimit, creatorOnly, donTry(async (req) => { await bl.setMode(req.body?.mode); return {}; }));
  api.delete('/creator/blacklist/:id', writeLimit, creatorOnly, donTry(async (req) => ({ undone: (await bl.clear(blClient(), blId(req.params.id))).undone })));
  api.post('/creator/blacklist/:id/reject', writeLimit, creatorOnly, donTry(async (req) => { await bl.rejectAppeal(blClient(), blId(req.params.id), req.body?.why); return {}; }));

  // Canales de un servidor del bot (para elegir dónde sale el anuncio de Premium)
  api.get('/creator/premium/channels/:targetId', creatorOnly, async (req, res) => {
    if (!/^\d{16,21}$/.test(req.params.targetId)) return res.status(400).json({ error: 'ID de servidor no válido.' });
    const guild = await discord.hydrateGuild(req.params.targetId).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'El bot no está en ese servidor.' });
    const list = [...guild.channels.cache.values()].filter((c) => [0, 5].includes(c.type))
      .sort((a, b) => (a.rawPosition ?? a.position ?? 0) - (b.rawPosition ?? b.position ?? 0))
      .map((c) => ({ id: c.id, name: c.name, parent: c.parent?.name || null }));
    return res.json({ channels: list, saved: await premiumMod.announceChannel(guild.id) });
  });

  // Aviso de cada minuto automático (cron-job.org): el creador pega la clave y el bot crea la tarea
  api.get('/creator/cron', creatorOnly, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const [job, watch] = await Promise.all([cronJob.status({ fresh: !!req.query.fresh }), memberWatch.watchStatus(null)]);
    res.json({ ...job, cronUrl: `${publicBaseUrl(req)}/api/cron`, hasSecret: !!process.env.CRON_SECRET, watch });
  });
  api.post('/creator/cron', writeLimit, creatorOnly, async (req, res) => {
    try {
      const r = await cronJob.setup({ apiKey: req.body?.apiKey, cronUrl: `${publicBaseUrl(req)}/api/cron`, by: req.session.user.id });
      console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) activó el aviso de cada minuto en cron-job.org (tarea ${r.jobId})`);
      res.json({ ok: true, ...r });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });
  // Bot encendido 24 horas en un hosting de bots (Wispbyte…) o en un servidor propio
  api.get('/creator/server', creatorOnly, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const [on, state, pair] = await Promise.all([link.alive().catch(() => false), link.state(), pairing.status()]);
    res.json({ on, state: state ? { at: state.at, since: state.since, stop: state.stop, info: state.info } : null, ...pair, version: String(process.env.VERCEL_GIT_COMMIT_SHA || process.env.RENDER_GIT_COMMIT || process.env.COMMIT_HASH || process.env.ASTRIX_VERSION || '').slice(0, 7) || null });
  });
  api.post('/creator/server/code', writeLimit, creatorOnly, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { code, expires } = await pairing.create(req.session.user.id);
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) creó un código para instalar el bot 24 h`);
    const base = publicBaseUrl(req);
    res.json({ ok: true, expires, file: pairing.hostFile(code, base), script: pairing.script(code, base) });
  });
  api.delete('/creator/server/code', writeLimit, creatorOnly, async (req, res) => {
    await pairing.cancel();
    res.json({ ok: true });
  });
  api.delete('/creator/cron', writeLimit, creatorOnly, async (req, res) => {
    await cronJob.forget();
    res.json({ ok: true });
  });

  api.post('/guilds/:guildId/actions/:action', writeLimit, guildAccess, async (req, res) => {
    // Las acciones de seguridad (modo máximo, canal antirraid y canal trampa) son solo para el dueño y la gente de confianza
    if (['shield-max', 'create-shield-channel', 'create-honeypot', 'create-lockdown-channel', 'test-lockdown-notice', 'moving-on', 'moving-off', 'grant-channel-roles'].includes(req.params.action) && !guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId)
      && !(await premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false))) {
      return res.status(403).json({ error: 'Solo el dueño del servidor, las personas de confianza y el creador del bot pueden tocar la seguridad.' });
    }
    try {
      const result = await actions.run(req.params.action, { guild: req.guild, userId: req.session.user.id, body: req.body || {} });
      console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) ejecutó ${req.params.action} en ${req.guild.id}`);
      res.json({ ok: true, ...result });
    } catch (err) {
      // Falta de permisos en Discord (o canal que el bot no ve): se dice exactamente qué pasa
      const permErr = [50013, 50001].includes(err.code) || /no puede verlo|no tengo permiso/i.test(err.message);
      if (!permErr) return res.status(400).json({ error: err.message });
      const chId = /\/channels\/(\d{16,21})/.exec(err.url || '')?.[1] || null;
      const report = await accessReport(req.guild, chId).catch(() => null);
      const ch = report?.channel;
      let msg = err.message;
      if (ch?.missing?.length) msg = `En ${ch.name ? `#${ch.name}` : 'ese canal'} al bot le falta: ${ch.missing.join(', ')}.`;
      else if ([50013, 50001].includes(err.code)) msg = 'Discord dice que el bot no tiene permiso para hacer eso.';
      console.log(`[panel] ${req.params.action} sin permisos en ${req.guild.id}: ${err.code || ''} ${err.message} → ${report?.verdict}`);
      return res.status(400).json({ error: msg, access: report });
    }
  });

  /**
   * Diagnóstico de acceso a canales: pregunta a Discord en directo (sin cachés) qué roles tiene el bot,
   * si alguno tiene Administrador, qué permisos le da Discord de verdad y cuántos canales le deja ver.
   */
  async function accessReport(g, channelId = null) {
    const client = g.client;
    const botId = client.user.id;
    const [raw, me, eff, chans, chPerms] = await Promise.all([
      client.rest.get(Routes.guild(g.id)).catch(() => null),
      client.rest.get(Routes.guildMember(g.id, botId)).catch(() => null),
      client.rest.get(`/guilds/${g.id}/permissions/member/${botId}`).catch((e) => ({ error: e.status || e.code || 'error' })),
      client.rest.get(Routes.guildChannels(g.id)).catch(() => null),
      channelId ? client.rest.get(`/channels/${channelId}/permissions/member/${botId}`).catch((e) => ({ error: e.status || e.code || 'error' })) : null,
    ]);
    if (!raw || !me) return { verdict: 'error', error: 'Discord no ha respondido. Prueba otra vez en unos segundos.' };
    const has = (bits, flag) => (BigInt(bits || 0) & flag) === flag;
    const ADMIN = PermissionFlagsBits.Administrator;
    const everyone = raw.roles.find((r) => r.id === g.id);
    const mine = raw.roles.filter((r) => me.roles.includes(r.id)).sort((a, b) => b.position - a.position);
    const top = mine[0]?.position ?? 0;
    const rolePerms = [everyone, ...mine].reduce((acc, r) => acc | BigInt(r?.permissions || 0), 0n);
    const adminOnRole = has(rolePerms, ADMIN);
    const effective = typeof eff?.permissions === 'string' ? eff.permissions : null;
    const effectiveAdmin = effective === null ? null : has(effective, ADMIN);
    const manageRoles = has(effective ?? rolePerms, PermissionFlagsBits.ManageRoles) || has(effective ?? rolePerms, ADMIN);
    // Roles con Administrador que el bot NO tiene (p. ej. se activó en otro rol con nombre parecido)
    const otherAdmin = raw.roles
      .filter((r) => r.id !== g.id && !me.roles.includes(r.id) && has(r.permissions, ADMIN) && !r.managed)
      .map((r) => ({ id: r.id, name: r.name, position: r.position, canSelfAssign: manageRoles && r.position < top }));
    // Canales privados (con «Ver canal» quitado a @everyone) que Discord sí le pasa al bot
    const privateSeen = Array.isArray(chans) ? chans.filter((c) => (c.permission_overwrites || []).some((o) => o.id === g.id && has(o.deny, PermissionFlagsBits.ViewChannel))).length : null;
    let verdict;
    // Administrador en el rol + servidor con 2FA obligatorio + ni un canal privado a la vista: Discord no se lo aplica
    if (adminOnRole && raw.mfa_level === 1 && (effectiveAdmin === false || privateSeen === 0)) verdict = 'mfa';
    else if (effectiveAdmin || (effectiveAdmin === null && adminOnRole)) verdict = 'ok';
    else if (adminOnRole) verdict = 'blocked';
    else verdict = 'no-admin';
    // Permisos elevados (Gestionar canales/roles, Expulsar, Banear…) que Discord quita con el 2FA obligatorio
    const ELEVATED = PermissionFlagsBits.KickMembers | PermissionFlagsBits.BanMembers | ADMIN | PermissionFlagsBits.ManageChannels
      | PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageMessages | PermissionFlagsBits.ManageRoles | PermissionFlagsBits.ManageWebhooks
      | PermissionFlagsBits.ManageGuildExpressions | PermissionFlagsBits.ManageThreads;
    const elevatedLost = effective !== null && raw.mfa_level === 1 && ((rolePerms & ELEVATED) & ~BigInt(effective)) !== 0n;
    if (verdict !== 'mfa' && elevatedLost) verdict = 'mfa';
    // Un canal concreto (el que ha fallado al publicar): qué le falta al bot ahí
    let channel = null;
    if (channelId) {
      const info = Array.isArray(chans) ? chans.find((c) => c.id === channelId) : null;
      const NEED = [['ViewChannel', 'Ver canal'], ['SendMessages', 'Enviar mensajes'], ['EmbedLinks', 'Insertar enlaces'], ['AttachFiles', 'Adjuntar archivos'], ['ReadMessageHistory', 'Leer el historial de mensajes']];
      const bits = typeof chPerms?.permissions === 'string' ? chPerms.permissions : null;
      channel = {
        id: channelId,
        name: info?.name || null,
        visible: !!info,
        missing: bits === null ? (info ? null : ['Ver canal']) : NEED.filter(([k]) => !has(bits, PermissionFlagsBits[k])).map(([, l]) => l),
      };
    }
    const report = {
      verdict, channel,
      bot: { id: botId, name: client.user.username },
      roles: mine.map((r) => ({ id: r.id, name: r.name, managed: !!r.managed, botRole: r.tags?.bot_id === botId, admin: has(r.permissions, ADMIN), position: r.position })),
      adminOnRole, effectiveAdmin, effectiveError: eff?.error ?? null,
      mfaRequired: raw.mfa_level === 1,
      otherAdmin,
      channelCount: Array.isArray(chans) ? chans.filter((c) => c.type !== ChannelType.GuildCategory).length : null,
      privateSeen,
      ownerIsBot: raw.owner_id === botId,
    };
    console.log(`[acceso] ${g.id} veredicto=${verdict} rolAdmin=${adminOnRole} discordAdmin=${effectiveAdmin} (${report.effectiveError || 'ok'}) 2FA=${report.mfaRequired} canales=${report.channelCount} privados=${privateSeen} roles=${report.roles.map((r) => `${r.name}${r.admin ? '*' : ''}`).join(',')} otrosAdmin=${otherAdmin.length}`);
    return report;
  }

  api.get('/guilds/:guildId/access', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const report = await accessReport(req.guild);
    if (report.verdict === 'ok') discord.invalidateGuild(req.guild.id);
    res.json(report);
  });

  // Si alguien puso Administrador en otro rol (por debajo del bot), el bot puede ponérselo a sí mismo
  api.post('/guilds/:guildId/access/self-role', writeLimit, guildAccess, async (req, res) => {
    const roleId = String(req.body?.roleId || '');
    const report = await accessReport(req.guild);
    const target = report.otherAdmin?.find((r) => r.id === roleId && r.canSelfAssign);
    if (!target) return res.status(400).json({ error: 'Ese rol no se puede asignar al bot.' });
    try {
      await req.guild.client.rest.put(Routes.guildMemberRole(req.guild.id, report.bot.id, roleId), { reason: `Panel: acceso a todos los canales (pedido por ${req.session.user.username})` });
    } catch (err) {
      return res.status(400).json({ error: `Discord no lo ha permitido (${err.message}). Hazlo a mano: dale el rol «${target.name}» al bot.` });
    }
    discord.invalidateGuild(req.guild.id);
    return res.json(await accessReport(req.guild));
  });

  // Estado de las bienvenidas/despedidas automáticas (aviso cada minuto)
  api.get('/guilds/:guildId/memberwatch', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const st = await memberWatch.watchStatus(req.guild.id);
    res.json({ ...st, cronUrl: `${publicBaseUrl(req)}/api/cron`, hasSecret: !!process.env.CRON_SECRET, vercel: host.vercel });
  });
  api.post('/guilds/:guildId/memberwatch/run', writeLimit, guildAccess, async (req, res) => {
    try {
      const client = discord.getRestClient();
      await discord.ensureUser();
      const r = await memberWatch.watchGuild(client, req.guild.id, { hydrateGuild: discord.hydrateGuild });
      await memberWatch.persistStatus([req.guild.id]);
      res.json({ ok: true, result: r, status: await memberWatch.watchStatus(req.guild.id) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  /** ¿Puede ASTRIX moderar aquí? Si está encendido, si lee el texto, qué permisos le faltan y si a quien mira le afecta. */
  const automodLive = require('../bot/modules/automodLive');
  const rolesOf = async (req) => (await req.guild.client.rest.get(Routes.guildMember(req.guild.id, req.session.user.id)).catch(() => null))?.roles || null;
  async function automodStatus(req, cfg) {
    const g = req.guild;
    const a = cfg.automod;
    const me = g.members.me;
    const P = PermissionFlagsBits;
    const [on, st, roles] = await Promise.all([link.alive().catch(() => false), link.state().catch(() => null), rolesOf(req)]);
    const mutes = a.insultTimeout > 0 || a.mentionTimeout > 0 || (a.punish && a.steps.some((s) => s.action === 'timeout'));
    const need = [['ManageMessages', 'Gestionar mensajes'], ...(mutes ? [['ModerateMembers', 'Aislar temporalmente a miembros']] : [])];
    const missing = me ? need.filter(([k]) => !me.permissions.has(P[k])).map(([, l]) => l) : [];
    // Canales donde no puede leer o borrar, aunque en el servidor sí pueda
    const skip = new Set(a.exemptChannels || []);
    const blind = me && !missing.includes('Gestionar mensajes') ? [...g.channels.cache.values()].filter((c) => [0, 2, 5, 13].includes(c.type) && !skip.has(c.id) && !skip.has(c.parentId)
      && !c.permissionsFor(me)?.has(P.ViewChannel | P.ManageMessages)).map((c) => c.name) : [];
    return { on, content: on ? st?.info?.am?.content ?? null : null, missing, blind: blind.slice(0, 5), blindCount: blind.length, you: automodLive.dryRun('', cfg, { uid: req.session.user.id, roles, guild: g }).you };
  }
  // «Probar un mensaje»: no se publica ni se guarda en ningún sitio
  api.post('/guilds/:guildId/automod/test', writeLimit, guildAccess, async (req, res) => {
    const cfg = getConfig(req.guild.id);
    const text = String(req.body?.text || '').slice(0, 2000);
    if (!text.trim()) return res.status(400).json({ error: 'Escribe un mensaje para probarlo.' });
    res.json({ enabled: !!cfg.automod.enabled, ...automodLive.dryRun(text, cfg, { uid: req.session.user.id, roles: await rolesOf(req), guild: req.guild }) });
  });

  // Registros y automoderación: estado para el panel
  api.get('/guilds/:guildId/modwatch', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const cfg = getConfig(req.guild.id);
    const [cron, rules, live] = await Promise.all([
      memberWatch.watchStatus(req.guild.id),
      req.query.rules && cfg.automod?.native !== false ? automod.rulesStatus(req.guild.client, req.guild.id).catch((e) => ({ error: e.message })) : null,
      req.query.rules ? automodStatus(req, cfg) : null,
    ]);
    res.json({
      cron: { ...cron, cronUrl: `${publicBaseUrl(req)}/api/cron`, hasSecret: !!process.env.CRON_SECRET },
      watch: modWatch.status(req.guild.id),
      rules,
      live,
      logs: { enabled: !!cfg.logs?.enabled, channel: cfg.logs?.channel || cfg.general?.logChannel || null },
      automod: { enabled: !!cfg.automod?.enabled },
      security: req.query.security ? await securityStatus(req.guild, cfg) : undefined,
    });
  });

  // Centro de seguridad (portada del panel): protecciones, cierre, últimos avisos y nota del escáner
  const scanCache = new Map(); // gid → { at, result }
  const canTouchSecurity = async (req) => guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId)
    || premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false);
  api.get('/guilds/:guildId/security-center', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const gid = req.guild.id;
    const cfg = getConfig(gid);
    const s = cfg.security || {};
    const premium = await premiumMod.isPremium(gid).catch(() => false);
    const sec = !!s.enabled; // la seguridad es gratis; el escudo sigue siendo Premium
    const protections = [
      ['security', 'antinuke', '💣', 'Antinuke', sec && s.antinuke],
      ['security', 'antiraid', '🚪', 'Antirraid', sec && s.antiraid],
      ['shield', 'shield', '🛡️', 'Escudo', premium && !!cfg.shield?.enabled],
      ['honeypot', 'honeypot', '🍯', 'Canal trampa', !!(cfg.honeypot?.enabled && cfg.honeypot?.channel)],
      ['security', 'impersonation', '🎭', 'Antisuplantación', sec && s.impersonation],
      ['security', 'perms', '👑', 'Permisos', sec && (s.adminGuard || s.dangerPerms)],
      ['security', 'server', '⚙️', 'Ajustes', sec && s.serverGuard],
      ['security', 'bots', '🤖', 'Bots', sec && s.blockBots],
      ['automod', 'automod', '🤬', 'Automoderación', !!cfg.automod?.enabled],
      ['verification', 'verification', '✅', 'Verificación', !!cfg.verification?.enabled],
    ].map(([module, key, icon, label, on]) => ({ module, key, icon, label, on: !!on }));
    let scan = scanCache.get(gid);
    if (!scan || Date.now() - scan.at > 5 * 60_000 || req.query.rescan) {
      const result = await require('../bot/modules/securityScan').scan(discord.getRestClient(), gid, cfg, { premium }).catch(() => null);
      scan = { at: Date.now(), result };
      if (result) scanCache.set(gid, scan);
      if (scanCache.size > 200) scanCache.delete(scanCache.keys().next().value);
    }
    const lock = await require('../bot/modules/lockdown').status(gid).catch(() => ({ guild: null, channels: [] }));
    res.json({
      premium,
      protections,
      score: scan.result ? { score: scan.result.score, grade: scan.result.grade, counts: scan.result.counts, at: scan.at } : null,
      lockdown: { guild: lock.guild, channels: lock.channels.length, raidUntil: await guard.lockdownStatus(gid) },
      events: (await require('../bot/modules/secEvents').list(gid)).slice(0, 12),
      canEdit: !!(await canTouchSecurity(req)),
    });
  });
  // Niveles de protección y copias de seguridad del servidor
  const backup = require('../bot/modules/backup');
  const onlySecurity = async (req, res, next) => ((await canTouchSecurity(req)) ? next()
    : res.status(403).json({ error: 'Solo el dueño del servidor, las personas de confianza y el creador del bot pueden tocar la seguridad.' }));
  const cleanSid = (v) => (/^[a-z0-9]{6,12}$/.test(String(v)) ? String(v) : 'x');
  const safely = (fn) => async (req, res) => {
    try { res.json({ ok: true, ...(await fn(req)) }); } catch (err) {
      res.status(400).json({ error: [50013, 50001].includes(err.code) ? 'Al bot le faltan permisos: necesita «Gestionar canales» y «Gestionar roles», con su rol arriba.' : err.message });
    }
  };
  api.post('/guilds/:guildId/security-level', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    const level = String(req.body?.level || '');
    if (!Object.hasOwn(guard.LEVELS, level)) throw new Error('Nivel desconocido.');
    const cur = getConfig(req.guild.id).security;
    const who = req.session.user.id;
    // Bots propios que se marcan en la ventana: solo los del servidor, y solo si decide el dueño o alguien de confianza
    let trust = Array.isArray(req.body?.trust) ? req.body.trust.map(String).slice(0, 25) : [];
    if (trust.length) {
      if (!guard.canEditSecurity(getConfig(req.guild.id), who, req.guild.ownerId)) throw new Error('Solo el dueño o una persona de confianza puede marcar bots como de confianza.');
      const real = new Set((await guard.riskyBots(discord.getRestClient(), req.guild.id, getConfig(req.guild.id))).map((b) => b.id));
      trust = trust.filter((id) => real.has(id));
    }
    const trustedUsers = [...new Set([...(cur.trustedUsers || []), ...trust])];
    if (trustedUsers.length > 25) throw new Error('Caben 25 personas y bots de confianza como mucho.');
    let config = await setModule(req.guild.id, 'security', { ...cur, enabled: true, ...guard.LEVELS[level], trustedUsers });
    let extra = null;
    if (level === 'blindaje') {
      extra = await guard.extras(req.guild);
      config = getConfig(req.guild.id).security;
    }
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) puso el nivel de seguridad «${level}» en ${req.guild.id}`);
    // El panel guarda módulos enteros: necesita ver los que se acaban de encender para no pisarlos
    const all = extra ? getConfig(req.guild.id) : null;
    return { config, extra, automod: all?.automod, honeypot: all?.honeypot };
  }));
  api.get('/guilds/:guildId/security-level', guildAccess, safely(async (req) => ({ level: guard.levelOf(getConfig(req.guild.id).security) })));
  api.get('/guilds/:guildId/security-level/bots', guildAccess, onlySecurity, safely(async (req) => ({
    canTrust: guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId),
    trap: !!getConfig(req.guild.id).honeypot?.channel,
    bots: await guard.riskyBots(discord.getRestClient(), req.guild.id, getConfig(req.guild.id)),
  })));
  api.get('/guilds/:guildId/backups', guildAccess, onlySecurity, safely(async (req) => ({ backups: await backup.list(req.guild.id) })));
  api.post('/guilds/:guildId/backups', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    await backup.take(discord.getRestClient(), req.guild.id, { by: req.session.user.username });
    return { backups: await backup.list(req.guild.id) };
  }));
  api.get('/guilds/:guildId/backups/:sid', guildAccess, onlySecurity, safely(async (req) => ({ ...(await backup.diff(discord.getRestClient(), req.guild.id, cleanSid(req.params.sid))), gate: await botOrder.view(discord.getRestClient(), req.guild.id) })));
  api.post('/guilds/:guildId/backups/:sid/restore', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    const r = await backup.restore(discord.getRestClient(), req.guild.id, cleanSid(req.params.sid), { by: req.session.user.username, ms: 35_000, more: req.body?.more === true });
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) recuperó una copia en ${req.guild.id}: ${r.channels} canales, ${r.roles} roles, ${r.failed.length} fallos`);
    return { roles: r.roles, channels: r.channels, failed: r.failed.slice(0, 10), left: r.left, noPerms: r.noPerms, config: r.config, access: r.access };
  }));
  api.delete('/guilds/:guildId/backups/:sid', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    await backup.remove(req.guild.id, cleanSid(req.params.sid));
    return { backups: await backup.list(req.guild.id) };
  }));
  // Borrar avisos del «Centro de control»: uno (t + title) o todos
  api.delete('/guilds/:guildId/security-center/events', writeLimit, guildAccess, async (req, res) => {
    if (!(await canTouchSecurity(req))) return res.status(403).json({ error: 'Solo el dueño del servidor, las personas de confianza y el creador del bot pueden borrar los avisos.' });
    const t = Number(req.query.t);
    const r = await require('../bot/modules/secEvents').remove(req.guild.id, Number.isFinite(t) && t > 0 ? { t, title: req.query.title ? String(req.query.title) : null } : null);
    console.log(`[panel] ${req.session.user.username} borró ${r.removed} aviso(s) de seguridad en ${req.guild.id}`);
    res.json({ ok: true, ...r, message: r.removed ? (Number.isFinite(t) && t > 0 ? 'Aviso borrado' : `${r.removed} aviso(s) borrados`) : 'No había nada que borrar' });
  });
  api.post('/guilds/:guildId/security-center/lockdown', writeLimit, guildAccess, async (req, res) => {
    if (!(await canTouchSecurity(req))) return res.status(403).json({ error: 'Solo el dueño del servidor, las personas de confianza y el creador del bot pueden cerrar o abrir el servidor.' });
    const lockdown = require('../bot/modules/lockdown');
    try {
      const by = req.session.user.username;
      if (req.body?.on) {
        const r = await lockdown.lockGuild(discord.getRestClient(), req.guild.id, { reason: String(req.body.reason || 'Cierre de emergencia desde el panel').slice(0, 200), by });
        console.log(`[panel] ${by} (${req.session.user.id}) cerró el servidor ${req.guild.id}: ${r.locked} canales, ${r.roles} roles`);
        const where = [r.notice?.public ? 'aviso en el servidor' : null, r.notice?.alert ? 'alerta al staff' : null, r.notice?.log ? 'registros de ASTRIX' : null].filter(Boolean);
        return res.json({ ok: true, message: `🔒 Servidor cerrado: ${r.locked} canal(es)${r.failed ? ` · ${r.failed} sin permiso` : ''}. ${r.staffToo ? 'No escribe nadie, tampoco el staff (solo el dueño y los administradores).' : 'Solo el staff puede escribir.'}${where.length ? ` Avisado: ${where.join(', ')}.` : ''}`,
          staffToo: r.staffToo, check: r.check, failed: r.failed, rolesFailed: r.rolesFailed, total: r.total });
      }
      const r = await lockdown.unlockGuild(discord.getRestClient(), req.guild.id, { by });
      console.log(`[panel] ${by} (${req.session.user.id}) abrió el servidor ${req.guild.id}`);
      return res.json({ ok: true, message: `🔓 Servidor abierto: todo vuelve a tener los permisos de antes${r.roles ? ` (${r.roles} rol(es)` : ''}${r.roles ? `${r.unlocked ? ` y ${r.unlocked} canal(es))` : ')'}` : (r.unlocked ? ` (${r.unlocked} canal(es))` : '')}.` });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // ───────── IA de ASTRIX ─────────
  // Verificación: si las preguntas por privado se están mandando y qué falta
  api.get('/guilds/:guildId/verify-status', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await require('../bot/modules/verification').questionsStatus(req.guild));
  });
  api.get('/guilds/:guildId/ai', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const ai = require('../bot/modules/ai');
    const cfg = getConfig(req.guild.id);
    const used = await db.kvGet(`ai:use:${req.guild.id}:${new Date().toISOString().slice(0, 10)}`).catch(() => null);
    res.json({ ...ai.status(), premium: await premiumMod.isPremium(req.guild.id).catch(() => false), enabled: !!cfg.ai?.enabled, usedToday: Number(used?.n || 0), dailyLimit: Number(cfg.ai?.dailyLimit) || 400 });
  });
  const aiLimit = rateLimit({ windowMs: 60_000, limit: 8, keyGenerator: (req) => req.session.user?.id || ipKeyGenerator(req.ip) });
  const aiReady = async (req, res) => {
    const ai = require('../bot/modules/ai');
    const cfg = getConfig(req.guild.id);
    if (!ai.hasKey()) { res.status(400).json({ error: 'Falta la clave de la IA: el creador del bot tiene que crear una clave gratis en https://aistudio.google.com/apikey y ponerla en el hosting del bot y en el de la web como GEMINI_API_KEY.' }); return null; }
    if (!(await premiumMod.isPremium(req.guild.id).catch(() => false))) { res.status(400).json({ error: 'La IA de ASTRIX es de ⭐ ASTRIX Premium.' }); return null; }
    if (!cfg.ai?.enabled) { res.status(400).json({ error: 'Activa la IA de ASTRIX arriba y guarda.' }); return null; }
    return cfg;
  };
  api.post('/guilds/:guildId/ai/test', aiLimit, guildAccess, async (req, res) => {
    const cfg = await aiReady(req, res);
    if (!cfg) return undefined;
    const t = Date.now();
    try {
      const text = await require('../bot/modules/ai').chat({ gid: req.guild.id, cfg, maxTokens: 60, system: 'Eres ASTRIX, un bot de seguridad de Discord.', user: 'Saluda al staff en una frase corta y di que estás listo para proteger el servidor.' });
      return res.json({ ok: true, ms: Date.now() - t, text });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });
  // «Pregúntale a ASTRIX»: dudas sobre la seguridad y la configuración del servidor
  api.post('/guilds/:guildId/ai/ask', aiLimit, guildAccess, async (req, res) => {
    const cfg = await aiReady(req, res);
    if (!cfg) return undefined;
    if (cfg.ai.panelAssistant === false) return res.status(400).json({ error: '«Pregúntale a ASTRIX» está desactivado en este servidor.' });
    const q = String(req.body?.q || '').trim().slice(0, 600);
    if (q.length < 3) return res.status(400).json({ error: 'Escribe una pregunta.' });
    const client = discord.getRestClient();
    const scan = await require('../bot/modules/securityScan').scan(client, req.guild.id, cfg).catch(() => null);
    const on = (m) => (cfg[m]?.enabled ? 'activado' : 'desactivado');
    const summary = [
      scan ? `Nota del escáner de seguridad: ${scan.score}/100 (${scan.grade}). Problemas: ${scan.items.filter((x) => x.level !== 'ok').map((x) => `[${x.level}] ${x.title}${x.text ? `: ${x.text}` : ''}`).join(' | ').slice(0, 3000)}` : 'Escáner no disponible.',
      `Módulos: seguridad ${on('security')}, escudo antirraid ${on('shield')}, canal trampa ${on('honeypot')}, automoderación ${on('automod')}, registros ${on('logs')}, verificación ${on('verification')}, IA ${on('ai')}.`,
      `Cerebro de seguridad: ${cfg.security?.brain === false ? 'desactivado' : `activado (sensibilidad ${cfg.security?.brainSensitivity || 'normal'})`}. Cierre también para el staff: ${cfg.security?.lockdownStaff === false ? 'no' : 'sí'}.`,
      `Antirraid: ${cfg.security?.antiraid ? `sí (${cfg.security.raidJoins} entradas en ${cfg.security.raidSeconds} s)` : 'no'}. Edad mínima de cuenta: ${cfg.security?.minAccountAge || 0} días.`,
    ].join('\n');
    try {
      const answer = await require('../bot/modules/ai').chat({
        gid: req.guild.id, cfg, maxTokens: 700,
        system: `Eres ASTRIX, el asistente de seguridad del panel web del bot ${'ASTRIX'}. Ayudas al staff de un servidor de Discord a protegerlo y a configurar el bot. Usa el estado real del servidor que te dan. Da pasos concretos (dónde pulsar en el panel o en Discord). Si te preguntan algo que no tiene que ver con el servidor, el bot o la seguridad, dilo amablemente. Máximo 1500 caracteres, con listas cortas.`,
        user: `ESTADO DEL SERVIDOR:\n${summary}\n\nPREGUNTA DEL STAFF:\n${q}`,
      });
      return res.json({ ok: true, answer, score: scan?.score ?? null });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // Escáner de seguridad: nota de 0 a 100 con lo que hay que arreglar
  api.get('/guilds/:guildId/security-scan', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const result = await require('../bot/modules/securityScan').scan(discord.getRestClient(), req.guild.id, getConfig(req.guild.id));
      const canFix = guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId)
        || await premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false);
      res.json({ ...result, canFix });
    } catch (err) {
      res.status(400).json({ error: [50013, 50001].includes(err.code) ? 'Al bot le faltan permisos para revisar el servidor.' : err.message });
    }
  });
  // Simulacro de ataque (solo lee) y caja negra con los ataques de verdad
  const drill = require('../bot/modules/drill');
  api.get('/guilds/:guildId/drill', guildAccess, rateLimit({ windowMs: 60_000, limit: 20, message: { error: 'Espera un momento antes de repetir el simulacro.' } }), safely(async (req) => {
    const [result, box, canFix] = await Promise.all([drill.run(discord.getRestClient(), req.guild.id, getConfig(req.guild.id)), require('../bot/modules/blackbox').list(req.guild.id), canTouchSecurity(req)]);
    return { result, box, canFix: !!canFix };
  }));
  api.post('/guilds/:guildId/drill/fix', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    const r = await drill.fix(discord.getRestClient(), req.guild, req.body?.id ? String(req.body.id).slice(0, 12) : null);
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) arregló lo del simulacro en ${req.guild.id}: ${r.done.join(', ') || 'nada'}`);
    r.changed = Object.fromEntries(Object.entries(r.changed).map(([k, v]) => [k, maskModule(k, v)]));
    return { ...r, result: await drill.run(discord.getRestClient(), req.guild.id, getConfig(req.guild.id)) };
  }));
  // Prueba en directo: canales de mentira que el dueño borra a mano en Discord
  const liveTest = require('../bot/modules/liveTest');
  api.get('/guilds/:guildId/live-test', guildAccess, safely(async (req) => ({ test: await liveTest.status(discord.getRestClient(), req.guild.id) })));
  api.post('/guilds/:guildId/live-test', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    const test = await liveTest.start(discord.getRestClient(), req.guild, getConfig(req.guild.id), req.session.user.id);
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) empezó una prueba en directo en ${req.guild.id}`);
    return { test };
  }));
  api.delete('/guilds/:guildId/live-test', writeLimit, guildAccess, onlySecurity, safely(async (req) => { await liveTest.finish(discord.getRestClient(), req.guild.id); return { test: null }; }));
  // La mente de ASTRIX
  const mind = require('../bot/modules/mind');
  const mindView = async (req) => ({ notes: getConfig(req.guild.id).security.mindNotes || '', ...(await mind.view(discord.getRestClient(), req.guild, getConfig(req.guild.id))), canTouch: !!(await canTouchSecurity(req)) });
  api.get('/guilds/:guildId/mind', guildAccess, safely(mindView));
  api.post('/guilds/:guildId/mind/case', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    const r = await mind.feedback(discord.getRestClient(), req.guild, String(req.body?.id || '').slice(0, 20), req.body?.good === true, { name: req.session.user.globalName || req.session.user.username }, { note: String(req.body?.note || '').slice(0, 200), cfg: getConfig(req.guild.id) });
    return { undone: r.undone, view: await mindView(req) };
  }));
  api.post('/guilds/:guildId/mind/settings', writeLimit, guildAccess, onlySecurity, safely(async (req) => {
    const b = req.body || {}; const patch = {};
    if (typeof b.mind === 'boolean') patch.mind = b.mind;
    if (['avisar', 'frenar', 'total'].includes(b.mindPower)) patch.mindPower = b.mindPower;
    if (['calm', 'normal', 'alert'].includes(b.mindSense)) patch.mindSense = b.mindSense;
    if (typeof b.mindNotes === 'string') patch.mindNotes = b.mindNotes.slice(0, 1000);
    const security = await setModule(req.guild.id, 'security', { ...getConfig(req.guild.id).security, ...patch });
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) cambió la mente en ${req.guild.id}: ${Object.keys(patch).join(', ')}`);
    return { security: maskModule('security', security), view: await mindView(req) };
  }));
  api.post('/guilds/:guildId/mind/inspect', writeLimit, rateLimit({ windowMs: 60_000, limit: 5, message: { error: 'Has pedido varias investigaciones seguidas. Espera un minuto.' } }), guildAccess, onlySecurity, safely(async (req) => {
    await discord.ensureUser().catch(() => {});
    const c = await mind.inspect(discord.getRestClient(), req.guild, getConfig(req.guild.id), cleanId(req.body?.id), req.session.user.globalName || req.session.user.username);
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) pidió investigar a alguien en ${req.guild.id} (${c.by}, ${c.ms} ms${c.aiError ? `, ${c.aiError}` : ''})`);
    return { id: c.id, view: await mindView(req) };
  }));
  api.post('/guilds/:guildId/mind/forget', writeLimit, guildAccess, onlySecurity, safely(async (req) => { await mind.forget(req.guild.id); return mindView(req); }));
  api.post('/guilds/:guildId/security-scan/fix', writeLimit, guildAccess, async (req, res) => {
    if (!guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId)
      && !(await premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false))) {
      return res.status(403).json({ error: 'Solo el dueño del servidor, las personas de confianza y el creador del bot pueden arreglar la seguridad.' });
    }
    try {
      const r = await require('../bot/modules/securityScan').autoFix(discord.getRestClient(), req.guild.id, { by: req.session.user.username });
      console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) usó «Arreglar» del escáner en ${req.guild.id}: ${r.done.join(' · ') || 'nada'}`);
      res.json({ ok: true, ...r });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  /** Estado de la seguridad para el panel: permisos del bot, posición de su rol y cierre por raid. */
  async function securityStatus(g, cfg) {
    const me = g.members.me;
    const P = PermissionFlagsBits;
    const need = [['ViewAuditLog', 'Ver el registro de auditoría'], ['KickMembers', 'Expulsar miembros'], ['BanMembers', 'Banear miembros'], ['ManageRoles', 'Gestionar roles'], ['ModerateMembers', 'Aislar temporalmente a miembros']];
    const missing = me ? need.filter(([k]) => !me.permissions.has(P[k])).map(([, label]) => label) : need.map(([, l]) => l);
    const top = me?.roles.highest.position ?? 0;
    // Roles por encima del bot (que no son de otros bots): a quien los tenga no le puede quitar roles ni expulsar
    const above = [...g.roles.cache.values()].filter((r) => r.id !== g.id && !r.managed && r.position > top).sort((a, b) => b.position - a.position).map((r) => r.name).slice(0, 8);
    return {
      missing,
      above,
      lockdownUntil: await guard.lockdownStatus(g.id),
      movingUntil: await guard.movingUntil(g.id),
      alertChannel: guard.alertChannel(cfg),
    };
  }

  // Nombres de usuarios a partir de su ID (para la lista de personas de confianza)
  // Vista previa de la imagen de verificación (con lo que se está editando, antes de guardar)
  const verifyPreviewCache = new Map();
  const trust = require('../bot/modules/trust');

  // ───────── Equipo del panel: quién puede entrar y solicitudes de acceso ─────────
  const REQ_KEY = (gid) => `panel:req:${gid}`;
  async function panelRequests(gid) {
    const list = await db.kvGet(REQ_KEY(gid)).catch(() => null);
    return Array.isArray(list) ? list : [];
  }
  /** Dueño, creador del bot, personas de confianza o quien tenga Administrador / Gestionar servidor. */
  async function isPanelAdmin(req) {
    const uid = req.session.user.id;
    const g = req.guild;
    if (g.ownerId === uid) return true;
    if (guard.canEditSecurity(getConfig(g.id), uid, g.ownerId)) return true;
    if (await premiumMod.isOwner(discord.getRestClient(), uid).catch(() => false)) return true;
    const m = await g.members.fetch({ user: uid }).catch(() => null);
    return !!m && (m.permissions.has(PermissionFlagsBits.Administrator) || m.permissions.has(PermissionFlagsBits.ManageGuild));
  }
  const avatarOf = (u) => (u?.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : null);
  async function personInfo(guild, id) {
    // Que Discord falle o tarde no es que la cuenta no exista: `failed` lo distingue
    let failed = false;
    const get = async (route) => {
      for (let i = 0; i < 2; i++) {
        try { return await guild.client.rest.get(route); } catch (err) {
          if (err?.status === 404) return null;
          if (i) failed = true; else await new Promise((r) => { setTimeout(r, 400); });
        }
      }
      return null;
    };
    const m = await get(Routes.guildMember(guild.id, id));
    const u = m?.user || await get(Routes.user(id));
    if (!u) return { id, name: null, username: null, avatar: null, inGuild: false, failed };
    return { id, name: m?.nick || u.global_name || u.username, username: u.username, avatar: avatarOf(u), inGuild: !!m, bot: !!u.bot };
  }
  /** Un ID que no es de ninguna cuenta: de qué es, para que se copie el bueno. */
  function whyNoAccount(guild, id) {
    if (id === guild.id) return 'Ese es el ID del servidor, no el de una persona.';
    const ch = guild.channels.cache.get(id);
    if (ch) return `Ese es el ID del canal «${ch.name}», no el de una persona.`;
    const role = guild.roles.cache.get(id);
    if (role) return `Ese es el ID del rol «${role.name}», no el de una persona.`;
    return 'Discord dice que ese ID no es de ninguna cuenta. Puede ser el de un mensaje: copia el ID desde el perfil de la persona, o búscala por su nombre.';
  }
  const cleanId = (v) => String(v || '').replace(/[^\x21-\x7e]/g, '').replace(/^<@!?(\d+)>$/, '$1');
  async function saveTeam(req, ids) {
    const cur = getConfig(req.guild.id).general;
    await setModule(req.guild.id, 'general', { ...cur, dashboardUsers: [...new Set(ids)].slice(0, 50) });
  }

  api.get('/guilds/:guildId/team', guildAccess, async (req, res) => {
    const gid = req.guild.id;
    const cfg = getConfig(gid);
    const ids = cfg.general?.dashboardUsers || [];
    const trustIds = cfg.security?.trustedUsers || [];
    const canTrust = guard.canEditSecurity(cfg, req.session.user.id, req.guild.ownerId);
    const [owner, people, requests, canEdit, trustedPeople, trustReqs] = await Promise.all([
      personInfo(req.guild, req.guild.ownerId),
      Promise.all(ids.map((id) => personInfo(req.guild, id))),
      panelRequests(gid),
      isPanelAdmin(req),
      Promise.all(trustIds.filter((x) => !ids.includes(x)).map((id) => personInfo(req.guild, id))),
      canTrust ? trust.list(gid) : [],
    ]);
    const roles = (cfg.general?.dashboardRoles || []).map((id) => ({ id, name: req.guild.roles.cache.get(id)?.name || null }));
    res.json({
      canEdit, owner, people, requests, roles, canTrust, trustIds, trustedPeople,
      trustReqs: trustReqs.filter((r) => !trustIds.includes(r.id)),
      trusted: trustIds.length,
      ownerOnly: !!cfg.security?.panelOwnerOnly,
      me: req.session.user.id,
    });
  });

  // Buscar a alguien del servidor por nombre (o por ID) para añadirlo
  api.get('/guilds/:guildId/team/search', guildAccess, async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    if (!q) return res.json({ results: [] });
    const asId = cleanId(q);
    if (/^\d+$/.test(asId) && asId.length >= 12) {
      if (!/^\d{16,21}$/.test(asId)) return res.json({ results: [], hint: `Ese ID no está completo: tiene ${asId.length} números y los de Discord llevan entre 17 y 20.` });
      const p = await personInfo(req.guild, asId);
      return res.json({ results: p.username || p.failed ? [p] : [], hint: p.username || p.failed ? null : whyNoAccount(req.guild, asId) });
    }
    try {
      const list = await req.guild.client.rest.get(Routes.guildMembersSearch(req.guild.id), { query: new URLSearchParams({ query: q, limit: '10' }) });
      return res.json({ results: list.filter((m) => req.query.bots === '1' || !m.user.bot).map((m) => ({ id: m.user.id, name: m.nick || m.user.global_name || m.user.username, username: m.user.username, avatar: avatarOf(m.user), inGuild: true })) });
    } catch (err) {
      return res.status(502).json({ error: 'Discord no ha dejado buscar ahora. Prueba con su ID (clic derecho en la persona → Copiar ID).' });
    }
  });

  api.post('/guilds/:guildId/team', writeLimit, guildAccess, async (req, res) => {
    if (!(await isPanelAdmin(req))) return res.status(403).json({ error: 'Solo el dueño, los administradores y las personas de confianza pueden añadir gente al panel.' });
    const id = cleanId(req.body?.userId);
    if (!/^\d{16,21}$/.test(id)) return res.status(400).json({ error: 'Pon un ID de Discord válido' });
    const p = await personInfo(req.guild, id);
    if (!p.username && !p.failed) return res.status(404).json({ error: whyNoAccount(req.guild, id) });
    if (p.bot) return res.status(400).json({ error: 'Los bots no pueden entrar al panel' });
    const cur = getConfig(req.guild.id).general?.dashboardUsers || [];
    if (!cur.includes(id) && cur.length >= 50) return res.status(400).json({ error: 'Ya hay 50 personas en el panel: quita a alguien antes' });
    await saveTeam(req, [...cur, id]);
    const reqs = (await panelRequests(req.guild.id)).filter((r) => r.id !== id);
    await db.kvSet(REQ_KEY(req.guild.id), reqs, 30 * 86_400_000).catch(() => {});
    deniedUntil.delete(`${id}:${req.guild.id}`);
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) añadió al panel a ${p.username || '?'} (${id}) en ${req.guild.id}`);
    keepAlive(logs.onPanelChange(req.guild.client, req.guild.id, req.session.user, p.username ? `${p.name} (${p.username})` : `<@${id}>`, 'ha dado acceso al panel a').catch(() => {}));
    res.json({ ok: true, person: p });
  });

  api.delete('/guilds/:guildId/team/:userId', writeLimit, guildAccess, async (req, res) => {
    if (!(await isPanelAdmin(req))) return res.status(403).json({ error: 'Solo el dueño, los administradores y las personas de confianza pueden quitar gente del panel.' });
    const id = req.params.userId;
    const cur = getConfig(req.guild.id).general?.dashboardUsers || [];
    if (!cur.includes(id)) return res.json({ ok: true });
    await saveTeam(req, cur.filter((x) => x !== id));
    console.log(`[panel] ${req.session.user.username} (${req.session.user.id}) quitó del panel a ${id} en ${req.guild.id}`);
    keepAlive(logs.onPanelChange(req.guild.client, req.guild.id, req.session.user, `<@${id}>`, 'ha quitado el acceso al panel a').catch(() => {}));
    res.json({ ok: true });
  });

  api.delete('/guilds/:guildId/team-requests/:userId', writeLimit, guildAccess, async (req, res) => {
    if (!(await isPanelAdmin(req))) return res.status(403).json({ error: 'No tienes permiso para gestionar las solicitudes' });
    const reqs = (await panelRequests(req.guild.id)).filter((r) => r.id !== req.params.userId);
    await db.kvSet(REQ_KEY(req.guild.id), reqs, 30 * 86_400_000);
    res.json({ ok: true });
  });

  // Personas de confianza sin copiar ningún ID: lo pide quien ya entra al panel y lo acepta el dueño
  const trustLimit = rateLimit({ windowMs: 60 * 60_000, limit: 10, keyGenerator: (req) => req.session.user?.id || ipKeyGenerator(req.ip) });
  api.post('/guilds/:guildId/trust-request', trustLimit, guildAccess, async (req, res) => {
    const u = req.session.user;
    if (await trust.canDecide(req.guild.id, u.id, req.guild.ownerId)) return res.json({ ok: true, already: true });
    const r = await trust.ask(discord.getRestClient(), req.guild, { id: u.id, name: u.globalName || u.username, username: u.username, avatar: avatarOf({ id: u.id, avatar: u.avatar }) });
    return res.json({ ok: true, sent: r.sent });
  });
  api.post('/guilds/:guildId/trust/:userId', writeLimit, guildAccess, async (req, res) => {
    const u = req.session.user;
    if (!(await trust.canDecide(req.guild.id, u.id, req.guild.ownerId))) return res.status(403).json({ error: 'Las personas de confianza solo las eligen el dueño del servidor y sus personas de confianza.' });
    const id = req.params.userId;
    try {
      if (req.body?.drop) { await trust.drop(req.guild.id, id); return res.json({ ok: true }); }
      const on = req.body?.on === true;
      if (on) {
        const p = await personInfo(req.guild, id);
        if (p.bot) return res.status(400).json({ error: 'Un bot no puede ser persona de confianza' });
        if (!p.username && !p.failed) return res.status(404).json({ error: whyNoAccount(req.guild, id) });
      }
      await trust.set(req.guild.id, id, on);
      console.log(`[panel] ${u.username} (${u.id}) ${on ? 'puso' : 'quitó'} de confianza a ${id} en ${req.guild.id}`);
      keepAlive(logs.onPanelChange(req.guild.client, req.guild.id, u, `<@${id}>`, on ? 'ha puesto como persona de confianza a' : 'ha quitado de las personas de confianza a').catch(() => {}));
      return res.json({ ok: true });
    } catch (err) { return res.status(400).json({ error: err.message }); }
  });

  // Una cuenta sin acceso pide entrar al panel de un servidor donde ya está el bot
  const askLimit = rateLimit({ windowMs: 60 * 60_000, limit: 10, keyGenerator: (req) => req.session.user?.id || ipKeyGenerator(req.ip) });
  api.post('/access-request/:guildId', askLimit, async (req, res) => {
    const gid = req.params.guildId;
    if (!/^\d{16,21}$/.test(gid)) return res.status(400).json({ error: 'Servidor no válido' });
    const guild = await discord.hydrateGuild(gid).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'El bot no está en ese servidor' });
    await loadConfig(gid).catch(() => {});
    const u = req.session.user;
    if (await canManageGuild(u.id, guild).catch(() => false)) return res.json({ ok: true, already: true });
    // Solo quien está en el servidor puede pedir acceso (así nadie de fuera llena la lista)
    const member = await guild.client.rest.get(Routes.guildMember(gid, u.id)).catch(() => null);
    if (!member) return res.status(403).json({ error: 'Tienes que estar en ese servidor de Discord para pedir acceso.' });
    const list = await panelRequests(gid);
    if (!list.some((r) => r.id === u.id)) {
      list.unshift({ id: u.id, name: member.nick || u.globalName || u.username, username: u.username, avatar: avatarOf({ id: u.id, avatar: u.avatar }), at: Date.now() });
      await db.kvSet(`panel:req:${gid}`, list.slice(0, 30), 30 * 86_400_000);
      keepAlive(logs.onPanelChange(guild.client, gid, u, 'el panel web', 'ha pedido acceso a').catch(() => {}));
    }
    res.json({ ok: true });
  });

  api.get('/guilds/:guildId/verify-image.png', guildAccess, async (req, res) => {
    const q = req.query;
    const over = {
      color: /^#[0-9a-f]{6}$/i.test(String(q.color || '')) ? String(q.color) : undefined,
      mode: ['image', 'math', 'button', 'questions'].includes(q.mode) ? q.mode : undefined,
      logoUrl: typeof q.logo === 'string' ? (/^https:\/\/\S{4,500}$/.test(q.logo) ? q.logo : '') : undefined,
      buttonLabel: typeof q.label === 'string' ? q.label.slice(0, 80) : undefined,
    };
    const cfg = getConfig(req.guild.id);
    const key = JSON.stringify([req.guild.id, cfg.general?.serverName || req.guild.name, over, cfg.verification.color, cfg.verification.captcha, cfg.verification.logoUrl, cfg.verification.buttonLabel]);
    let buf = verifyPreviewCache.get(key);
    if (!buf) {
      buf = await require('../bot/modules/verification').verifyImage(req.guild, cfg, over).catch(() => null);
      if (!buf) return res.status(503).json({ error: 'No se pudo generar la imagen' });
      if (verifyPreviewCache.size > 40) verifyPreviewCache.clear();
      verifyPreviewCache.set(key, buf);
    }
    res.set({ 'Content-Type': imageType(buf), 'Cache-Control': 'private, max-age=300' });
    return res.send(buf);
  });

  api.get('/guilds/:guildId/vote-image.png', guildAccess, async (req, res) => {
    const q = req.query;
    const num = (x, min, max) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= min && n <= max ? n : undefined; };
    const cfg = getConfig(req.guild.id);
    const over = {
      color: /^#[0-9a-f]{6}$/i.test(String(q.color || '')) ? String(q.color) : undefined,
      logoUrl: typeof q.logo === 'string' ? (/^https:\/\/\S{4,500}$/.test(q.logo) ? q.logo : '') : undefined,
      title: typeof q.title === 'string' ? q.title.slice(0, 256) : undefined,
      duration: num(q.duration, 1, 1440),
      autoOpen: q.auto === '0' ? false : q.auto === '1' ? true : undefined,
      style: q.style === 'clasico' || q.style === 'foto' ? q.style : undefined,
      background: typeof q.bg === 'string' ? (/^https:\/\/\S{4,500}$/.test(q.bg) ? q.bg : null) : undefined,
    };
    const v = { required: num(q.required, 1, 1000) ?? cfg.server.voteRequired };
    const key = JSON.stringify(['vote', req.guild.id, cfg.general?.serverName || req.guild.name, over, v.required, cfg.server.voteColor, cfg.server.voteTitle, cfg.server.voteLogoUrl, cfg.server.voteDurationMinutes, cfg.server.voteAutoOpen, cfg.server.voteCardStyle, cfg.server.voteCardBackground]);
    let buf = verifyPreviewCache.get(key);
    if (!buf) {
      buf = await require('../bot/modules/community').voteImage(req.guild, cfg, v, over).catch(() => null);
      if (!buf) return res.status(503).json({ error: 'No se pudo generar la imagen' });
      if (verifyPreviewCache.size > 40) verifyPreviewCache.clear();
      verifyPreviewCache.set(key, buf);
    }
    res.set({ 'Content-Type': imageType(buf), 'Cache-Control': 'private, max-age=300' });
    return res.send(buf);
  });

  // Avisos de voz: la imagen tal cual la manda el bot, con quien la mira de ejemplo
  api.get('/guilds/:guildId/voice-image.png', guildAccess, async (req, res) => {
    const cfg = getConfig(req.guild.id);
    const color = /^#[0-9a-f]{6}$/i.test(String(req.query.color || '')) ? String(req.query.color) : cfg.voice.color;
    const me = req.session.user || {};
    const channel = String(req.query.channel || '').slice(0, 100) || 'Sala general';
    const key = JSON.stringify(['voice', req.guild.id, cfg.general?.serverName || req.guild.name, color, channel, me.id, me.avatar]);
    let buf = verifyPreviewCache.get(key);
    if (!buf) {
      buf = await require('../bot/utils/scene').voiceBanner({
        people: [{ name: me.globalName || me.username || 'Laia', avatar: me.id && me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=256` : null }],
        total: 1, kind: 'join', channel, count: 3, accent: color,
        serverName: cfg.general?.serverName || req.guild.name, serverIcon: req.guild.iconURL?.({ extension: 'png', size: 256 }),
      }).catch(() => null);
      if (!buf) return res.status(503).json({ error: 'No se pudo generar la imagen' });
      if (verifyPreviewCache.size > 40) verifyPreviewCache.clear();
      verifyPreviewCache.set(key, buf);
    }
    res.set({ 'Content-Type': imageType(buf), 'Cache-Control': 'private, max-age=300' });
    return res.send(buf);
  });

  api.get('/guilds/:guildId/donation-image.png', guildAccess, async (req, res) => {
    const q = req.query;
    const str = (x, max) => (typeof x === 'string' ? x.slice(0, max) : undefined);
    const over = {
      cardColor: /^#[0-9a-f]{6}$/i.test(String(q.color || '')) ? String(q.color) : undefined,
      christmas: q.xmas === '0' ? false : q.xmas === '1' ? true : undefined,
      titleStyle: q.font === 'moderna' || q.font === 'cursiva' ? q.font : undefined,
      cardSubtitle: str(q.sub, 40),
      cardPerks: str(q.perks, 200),
      cardButton: str(q.btn, 24),
      cardBackground: typeof q.bg === 'string' ? (/^https:\/\/\S{4,500}$/.test(q.bg) ? q.bg : '') : undefined,
    };
    const cfg = getConfig(req.guild.id);
    const key = JSON.stringify(['don', req.guild.id, cfg.general?.serverName || req.guild.name, cfg.general?.logoUrl, over, cfg.donations]);
    let buf = verifyPreviewCache.get(key);
    if (!buf) {
      buf = await require('../bot/modules/requests').donationImage(req.guild, cfg, over).catch(() => null);
      if (!buf) return res.status(503).json({ error: 'No se pudo generar la imagen' });
      if (verifyPreviewCache.size > 40) verifyPreviewCache.clear();
      verifyPreviewCache.set(key, buf);
    }
    res.set({ 'Content-Type': imageType(buf), 'Cache-Control': 'private, max-age=300' });
    return res.send(buf);
  });

  // Vista previa de la imagen «TICKETS» del panel de tickets (con lo que se está editando)
  api.get('/guilds/:guildId/ticket-panel-image.png', guildAccess, async (req, res) => {
    const q = req.query;
    const over = {
      panelImageSubtitle: typeof q.sub === 'string' ? q.sub.slice(0, 60) : undefined,
      panelImageStyle: ['foto', 'playa', 'castillo'].includes(q.style) ? q.style : undefined,
      panelImageTitleStyle: q.font === 'cursiva' || q.font === 'moderna' ? q.font : undefined,
      panelImageSilhouette: q.sil === '0' ? false : q.sil === '1' ? true : undefined,
      panelImageBackground: typeof q.bg === 'string' ? (/^https:\/\/\S{4,500}$/.test(q.bg) ? q.bg : '') : undefined,
    };
    const cfg = getConfig(req.guild.id);
    const key = JSON.stringify(['tkp', req.guild.id, cfg.general?.serverName || req.guild.name, cfg.general?.logoUrl, over, cfg.tickets?.panelImageSubtitle, cfg.tickets?.panelImageBackground, cfg.tickets?.panelImageStyle, cfg.tickets?.panelImageTitleStyle, cfg.tickets?.panelImageSilhouette]);
    let buf = verifyPreviewCache.get(key);
    if (!buf) {
      buf = await require('../bot/modules/tickets').ticketPanelImage(req.guild, cfg, over).catch(() => null);
      if (!buf) return res.status(503).json({ error: 'No se pudo generar la imagen' });
      if (verifyPreviewCache.size > 40) verifyPreviewCache.clear();
      verifyPreviewCache.set(key, buf);
    }
    res.set({ 'Content-Type': imageType(buf), 'Cache-Control': 'private, max-age=300' });
    return res.send(buf);
  });

  // Vista previa de la felicitación de cumpleaños (con la foto y el nombre de quien mira el panel)
  api.get('/guilds/:guildId/exam-image.png', guildAccess, async (req, res) => {
    const u = req.session.user || {};
    const viewer = { name: u.globalName || u.username || 'Tu nombre', avatarUrl: u.id && u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=256` : null };
    const over = { showGrade: req.query.grade !== '0', cardBackground: /^https:\/\/\S{4,500}$/.test(String(req.query.bg || '')) ? String(req.query.bg) : '' };
    const cfg = getConfig(req.guild.id);
    const key = JSON.stringify(['exam', req.guild.id, cfg.general?.serverName || req.guild.name, over, cfg.exams?.exams?.[0], viewer]);
    let buf = verifyPreviewCache.get(key);
    if (!buf) {
      buf = await require('../bot/modules/exams').previewImage(req.guild, cfg, over, viewer).catch(() => null);
      if (!buf) return res.status(503).json({ error: 'No se pudo generar la imagen' });
      if (verifyPreviewCache.size > 40) verifyPreviewCache.clear();
      verifyPreviewCache.set(key, buf);
    }
    res.set({ 'Content-Type': imageType(buf), 'Cache-Control': 'private, max-age=300' });
    return res.send(buf);
  });
  api.get('/guilds/:guildId/birthday-image.png', guildAccess, async (req, res) => {
    const q = req.query;
    const over = {
      color: /^#[0-9a-f]{6}$/i.test(String(q.color || '')) ? String(q.color) : undefined,
      cardTitle: typeof q.title === 'string' ? q.title.slice(0, 40) : undefined,
      showAge: q.age === '0' ? false : q.age === '1' ? true : undefined,
      cardBackground: typeof q.bg === 'string' ? (/^https:\/\/\S{4,500}$/.test(q.bg) ? q.bg : '') : undefined,
    };
    const u = req.session.user || {};
    const viewer = {
      id: u.id,
      name: u.globalName || u.username || 'Tu nombre',
      avatarUrl: u.id && u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=256` : null,
    };
    const cfg = getConfig(req.guild.id);
    const key = JSON.stringify(['bday', req.guild.id, cfg.general?.serverName || req.guild.name, cfg.general?.logoUrl, over, cfg.birthdays, viewer]);
    let buf = verifyPreviewCache.get(key);
    if (!buf) {
      buf = await require('../bot/modules/birthdays').previewImage(req.guild, cfg, over, viewer).catch(() => null);
      if (!buf) return res.status(503).json({ error: 'No se pudo generar la imagen' });
      if (verifyPreviewCache.size > 40) verifyPreviewCache.clear();
      verifyPreviewCache.set(key, buf);
    }
    res.set({ 'Content-Type': imageType(buf), 'Cache-Control': 'private, max-age=300' });
    return res.send(buf);
  });

  api.get('/guilds/:guildId/users', guildAccess, async (req, res) => {
    const ids = String(req.query.ids || '').split(',').filter((x) => /^\d{16,21}$/.test(x)).slice(0, 25);
    const out = [];
    for (const id of ids) {
      const m = await req.guild.client.rest.get(Routes.guildMember(req.guild.id, id)).catch(() => null);
      const u = m?.user || await req.guild.client.rest.get(Routes.user(id)).catch(() => null);
      out.push(u ? { id, name: m?.nick || u.global_name || u.username, username: u.username, inGuild: !!m } : { id, name: null });
    }
    res.json({ users: out });
  });
  api.post('/guilds/:guildId/modwatch/run', writeLimit, guildAccess, async (req, res) => {
    try {
      const client = discord.getRestClient();
      await discord.ensureUser();
      const r = await modWatch.tickGuild(client, req.guild.id, { getGuild: (id) => discord.hydrateGuild(id) });
      res.json({ ok: true, result: r, watch: modWatch.status(req.guild.id) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Gráficas del «Resumen»
  api.get('/guilds/:guildId/insights', guildAccess, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      res.json(await require('../bot/modules/history').view(req.guild, { fresh: req.query.fresh === '1' }));
    } catch (err) {
      console.error('[resumen]', err?.message || err);
      res.status(500).json({ error: 'No se han podido cargar las gráficas. Prueba otra vez en un momento.' });
    }
  });

  // ASTRIX Bot Intelligence: la ficha de cada bot, compartida entre todos los servidores (el sitio exacto solo lo ve el creador)
  const intelTry = (fn) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { res.json(await fn(req, require('../bot/modules/botIntel'))); } catch (err) {
      const mine = err?.status && err.status < 500 && !err.rawError; // los fallos de Discord también traen `status`
      if (!mine) console.error('[bot intelligence]', err?.message || err);
      res.status(mine ? err.status : 502).json({ error: mine ? err.message : 'No se ha podido leer ahora mismo. Prueba otra vez en un momento.' });
    }
  };
  const intelStop = (status, text) => Object.assign(new Error(text), { status });
  const intelId = (req, intel) => { if (!intel.isId(req.params.botId)) throw intelStop(400, 'Ese ID no es válido.'); return req.params.botId; };
  const intelCard = async (req, intel, id) => {
    const full = await premiumMod.isOwner(discord.getRestClient(), req.session.user.id).catch(() => false);
    const names = full ? new Map((await botGuilds().catch(() => [])).map((g) => [g.id, g.name])) : null;
    return (await intel.card(req.guild.id, id, { full, names })) || intel.outside(discord.getRestClient(), id);
  };
  api.get('/guilds/:guildId/intel', guildAccess, intelTry((req, intel) => intel.overview(req.guild.id)));
  api.get('/guilds/:guildId/intel/list', guildAccess, intelTry((req, intel) => intel.list(req.guild.id, {
    q: String(req.query.q || ''), level: String(req.query.level || ''), where: req.query.where === 'here' ? 'here' : 'all', page: Number(req.query.page) || 0,
  })));
  api.get('/guilds/:guildId/intel/bot/:botId', writeLimit, guildAccess, intelTry(async (req, intel) => {
    const c = await intelCard(req, intel, intelId(req, intel));
    if (!c) throw intelStop(404, 'No existe ninguna cuenta de Discord con ese ID.');
    return c;
  }));
  api.post('/guilds/:guildId/intel/scan', writeLimit, guildAccess, intelTry(async (req, intel) => {
    const id = req.body?.bot ? String(req.body.bot) : null;
    if (id && !intel.isId(id)) throw intelStop(400, 'Ese ID no es válido.');
    if (!getConfig(req.guild.id).botIntel?.enabled) throw intelStop(400, 'Bot Intelligence está apagado en este servidor. Enciéndelo y guarda.');
    if (!(await db.lock(`intel:ask:${req.guild.id}:${id || 'all'}`, id ? 60_000 : 3 * 60_000))) throw intelStop(429, 'Se acaba de analizar. Espera un poco para repetirlo.');
    const client = discord.getRestClient();
    await discord.ensureUser();
    await intel.scan(client, req.guild.id, { only: id, by: req.session.user.username, cfg: getConfig(req.guild.id) });
    return id ? intelCard(req, intel, id) : intel.overview(req.guild.id);
  }));
  api.post('/guilds/:guildId/intel/report', writeLimit, guildAccess, intelTry(async (req, intel) => {
    const id = req.body?.bot ? String(req.body.bot) : null;
    if (id && !intel.isId(id)) throw intelStop(400, 'Ese ID no es válido.');
    if (!getConfig(req.guild.id).botIntel?.enabled) throw intelStop(400, 'Bot Intelligence está apagado en este servidor. Enciéndelo y guarda.');
    if (!(await db.lock(`intel:pub:${req.guild.id}:${id || 'all'}`, 60_000))) throw intelStop(429, 'Se acaba de publicar. Espera un poco para repetirlo.');
    await discord.ensureUser();
    const r = await intel.report(discord.getRestClient(), req.guild.id, { cfg: getConfig(req.guild.id), by: req.session.user.username, only: id });
    if (!r.sent) throw intelStop(400, intel.REPORT_WHY[r.why] || 'Discord no ha dejado publicarlo. Prueba en un momento.');
    return { ok: true };
  }));
  api.post('/guilds/:guildId/intel/justify', writeLimit, guildAccess, intelTry(async (req, intel) => {
    if (!guard.canEditSecurity(getConfig(req.guild.id), req.session.user.id, req.guild.ownerId)) throw intelStop(403, 'Solo el dueño del servidor y las personas de confianza pueden dar algo por bueno.');
    const id = String(req.body?.bot || '');
    if (!intel.isId(id)) throw intelStop(400, 'Ese ID no es válido.');
    await intel.justify(req.guild.id, id, String(req.body?.rule || ''), { on: req.body?.on !== false, by: req.session.user.username });
    return intelCard(req, intel, id);
  }));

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
  // Lo que es igual para todos se queda guardado en la red de Vercel hasta la próxima publicación: así cada visita no
  // vuelve a encender la función (el plan gratis tiene un límite al mes). Sin Set-Cookie y solo si ha salido bien.
  const SHARED = /^\/(?:(?:fonts|art|img|sec-banner|banner|promo|icons|i18n)\/|(?:app|logo3d|graficas|mando|inteligencia|simulacro|mente|darconocer|iconos|i18n|comprobar)\.js$|(?:styles|paginas)\.css$|logo\.png$|lockdown-cierre\.jpg$|brand-logo(?:-gold)?$)/;
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || !SHARED.test(req.path)) return next();
    const { writeHead } = res;
    res.writeHead = function edgeCache(status, ...rest) {
      if (status === 200 && !res.getHeader('Set-Cookie') && /^public\b/.test(String(res.getHeader('Cache-Control') || ''))) res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=31536000');
      return writeHead.call(this, status, ...rest);
    };
    return next();
  });
  app.use('/fonts', express.static(path.join(__dirname, '..', '..', 'assets', 'fonts'), { maxAge: '30d' }));
  // Imágenes guardadas (subidas desde el panel o generadas): enlace fijo que no caduca
  app.get('/img/:guildId/:file', rateLimit({ windowMs: 60_000, limit: 120 }), async (req, res) => {
    const img = await storedImages.loadImage(req.params.guildId, req.params.file).catch(() => null);
    if (!img) return res.status(404).end();
    res.set({ 'Content-Type': img.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Content-Security-Policy': "default-src 'none'" });
    return res.end(img.buf);
  });
  // Transcripciones de tickets: se abren como página (no como archivo), en un entorno aislado sin scripts
  app.get('/transcripcion/:guildId/:token', rateLimit({ windowMs: 60_000, limit: 60 }), async (req, res) => {
    const html = await require('../bot/utils/transcriptStore').loadTranscript(req.params.guildId, req.params.token).catch(() => null);
    res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
    if (!html) return res.status(404).type('text/plain; charset=utf-8').send('Esta transcripción no existe o el enlace no es correcto.');
    res.set({
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; font-src https: data:",
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(html);
  });
  // Banners de ASTRIX Security (los mismos que salen en Discord) para la portada
  const PUBLIC_BANNERS = {
    abierto: ['unlocked', { title: 'SERVIDOR ABIERTO', sub: 'Ya podéis volver a escribir con normalidad' }],
    trap: ['trap'], raid: ['raid'], amenaza: ['threatHigh'], suplantacion: ['impostor'], antinuke: ['nuke'], trampa: ['trapHit'], mente: ['mind'],
    escaner: ['scan', { title: 'NOTA 96/100 · A', sub: 'Escáner de seguridad · servidor blindado', pills: [['0 CRÍTICOS', '#22C55E'], ['0 RIESGOS', '#22C55E'], ['14 BIEN', '#22C55E']] }],
  };
  app.get('/sec-banner/:kind.jpg', async (req, res) => {
    const def = PUBLIC_BANNERS[req.params.kind];
    if (!def) return res.status(404).end();
    const buf = await require('../bot/utils/securityCard').securityCard(def[0], def[1] || {}).catch(() => null);
    if (!buf) return res.status(503).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
    return res.send(buf);
  });
  // Objetos y escenas 3D para la web
  for (const [url, dir] of [['/art', 'heroes'], ['/art/scene', 'scenes']]) app.use(url, express.static(path.join(__dirname, '..', '..', 'assets', dir), { maxAge: '7d', fallthrough: true, index: false }));
  // Cabeceras generales de ASTRIX (las usa /ayuda y la portada)
  const ASTRIX_BANNERS = {
    portada: { scene: 'verify', title: 'El bot de seguridad que protege tu servidor', subtitle: 'Seguridad, tickets, economía, sorteos y más', serverName: null, label: 'ASTRIX', eyebrow: 'Bot de Discord', pills: [['GRATIS', '#22C55E'], ['ES · EN']] },
    ayuda: { serverName: null, scene: 'help', title: '¿En qué te ayudo?', subtitle: 'Elige una categoría y pulsa un comando', label: 'ASTRIX', eyebrow: 'Centro de ayuda', accent: '#FF6A1F' },
    // Muestras de la portada: el mismo diseño que manda el bot, con datos inventados
    sorteo: { scene: 'giveaway', title: 'Vehículo VIP + 50.000 €', subtitle: 'Pulsa el botón y participa', eyebrow: 'Sorteo', pills: [['1 PREMIO', '#EC4899'], ['GRATIS']] },
    servidor: { scene: 'open', title: '¡Servidor abierto!', subtitle: '¡Ya puedes entrar a rolear!', eyebrow: 'Estado del servidor', pills: [['ABIERTO', '#22C55E'], ['ER:LC']] },
    tickets: { scene: 'tickets', title: 'Centro de soporte', subtitle: 'Elige una categoría y abre tu ticket', eyebrow: 'Tickets' },
    encuesta: { scene: 'poll', title: '¿Evento de policías y ladrones?', subtitle: 'Elige una opción abajo', eyebrow: 'Encuesta' },
    turnos: { scene: 'shifts', title: 'Control de servicio', subtitle: 'Ficha al entrar y al salir', eyebrow: 'Turnos' },
    sugerencias: { scene: 'suggestions', title: 'Buzón de sugerencias', subtitle: 'Tu idea puede cambiar el servidor', eyebrow: 'Sugerencias' },
    formularios: { scene: 'rules', title: 'Formularios', subtitle: 'Rellénalo en un minuto', eyebrow: 'Formularios' },
    evento: { scene: 'event', title: 'Gran carrera en el puerto', subtitle: 'Sábado a las 22:00 · ¿te apuntas?', eyebrow: 'Evento' },
    ganador: { scene: 'trophy', title: '¡Tenemos ganador!', subtitle: 'Vehículo VIP + 50.000 €', eyebrow: 'Sorteo terminado' },
  };
  app.get('/banner/:kind.jpg', async (req, res) => {
    const def = Object.hasOwn(ASTRIX_BANNERS, req.params.kind) ? ASTRIX_BANNERS[req.params.kind] : null;
    if (!def) return res.status(404).end();
    const buf = await require('../bot/utils/scene').sceneBanner({ serverName: 'Vuestro servidor RP', ...def }).catch(() => null);
    if (!buf) return res.status(503).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, s-maxage=86400' });
    return res.send(buf);
  });
  // Imagen del aviso de cierre (la misma que manda el bot), para la vista previa del panel
  app.get('/lockdown-cierre.jpg', (req, res) => {
    res.set({ 'Cache-Control': 'public, max-age=3600' });
    return res.sendFile(path.join(__dirname, '../../assets/lockdown-cierre.jpg'), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  app.get('/brand-logo', (req, res) => {
    if (!BRAND_LOGO) return res.status(404).end();
    res.set({ 'Content-Type': BRAND_LOGO.type, 'Cache-Control': 'public, max-age=3600', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
    return res.sendFile(BRAND_LOGO.file);
  });
  // Logo de ASTRIX en dorado (página Premium)
  app.get('/brand-logo-gold', (req, res) => {
    const p = path.join(__dirname, '..', '..', 'assets', 'brand-logo-gold.png');
    if (!fs.existsSync(p)) return res.status(404).end();
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' });
    return res.sendFile(p);
  });
  app.get('/logo.png', (req, res) => {
    const logo = path.join(__dirname, '..', '..', 'assets', 'logo.png');
    if (fs.existsSync(logo)) return res.sendFile(logo, { maxAge: '1h' });
    return res.status(404).end();
  });
  // Versión del diseño: cambia con cada cambio de styles.css / app.js, así el navegador nunca usa uno viejo
  const assetVersion = crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(pub, 'styles.css'))).update(fs.readFileSync(path.join(pub, 'app.js'))).update(fs.readFileSync(path.join(pub, 'logo3d.js'))).update(fs.readFileSync(path.join(pub, 'graficas.js'))).update(fs.readFileSync(path.join(pub, 'mente.js'))).update(fs.readFileSync(path.join(pub, 'darconocer.js'))).update(fs.readFileSync(path.join(pub, 'dinero.js'))).update(fs.readFileSync(path.join(pub, 'comandos.js'))).update(fs.readFileSync(path.join(pub, 'notas.js'))).update(fs.readFileSync(path.join(pub, 'rolnombres.js'))).update(fs.readFileSync(path.join(pub, 'mando.js'))).update(fs.readFileSync(path.join(pub, 'finder.js'))).update(fs.readFileSync(path.join(pub, 'inteligencia.js'))).update(fs.readFileSync(path.join(pub, 'simulacro.js'))).update(fs.readFileSync(path.join(pub, 'iconos.js')))
    .update(fs.readFileSync(path.join(pub, 'comprobar.js'))).update(fs.readFileSync(path.join(pub, 'i18n.js'))).update(fs.readFileSync(path.join(pub, 'i18n', 'en.json')))
    .digest('hex').slice(0, 10);
  const indexHtml = fs.readFileSync(path.join(pub, 'index.html'), 'utf8')
    .replace('href="/styles.css"', `href="/styles.css?v=${assetVersion}"`)
    .replace('src="/logo3d.js"', `src="/logo3d.js?v=${assetVersion}"`)
    .replace('src="/graficas.js"', `src="/graficas.js?v=${assetVersion}"`)
    .replace('src="/mando.js"', `src="/mando.js?v=${assetVersion}"`)
    .replace('src="/dinero.js"', `src="/dinero.js?v=${assetVersion}"`)
    .replace('src="/comandos.js"', `src="/comandos.js?v=${assetVersion}"`)
    .replace('src="/notas.js"', `src="/notas.js?v=${assetVersion}"`)
    .replace('src="/rolnombres.js"', `src="/rolnombres.js?v=${assetVersion}"`)
    .replace('src="/finder.js"', `src="/finder.js?v=${assetVersion}"`)
    .replace('src="/darconocer.js"', `src="/darconocer.js?v=${assetVersion}"`)
    .replace('src="/inteligencia.js"', `src="/inteligencia.js?v=${assetVersion}"`)
    .replace('src="/simulacro.js"', `src="/simulacro.js?v=${assetVersion}"`)
    .replace('src="/mente.js"', `src="/mente.js?v=${assetVersion}"`)
    .replace('src="/iconos.js"', `src="/iconos.js?v=${assetVersion}"`)
    .replace('src="/app.js"', `src="/app.js?v=${assetVersion}"`)
    .replace('src="/i18n.js"', `src="/i18n.js?v=${assetVersion}"`);
  // Páginas públicas para buscadores, robots.txt, sitemap.xml…
  const seo = require('./seo');
  seo.mount(app, { version: assetVersion, pub });
  const sendIndex = (req, res) => {
    res.set('Cache-Control', 'no-cache'); // la página siempre se comprueba: así carga la versión nueva al momento
    const front = req.path === '/' || req.path === '/inicio';
    if (!front) res.set('X-Robots-Tag', 'noindex');
    const base = require('../bot/utils/storedImages').publicBase() || '';
    // data-check: a este navegador le falta la comprobación de seguridad (la pinta app.js; Discord lee la página igual)
    let page = human.passed(req) || (front && seo.crawler(req)) ? indexHtml : indexHtml.replace('<html lang="es"', `<html lang="es" data-check="${assetVersion}"`);
    if (front) page = page.replace('</head>', () => `${seo.head()}</head>`).replace('<div id="app">', () => `${seo.noscript()}<div id="app">`);
    res.type('html').send(page.replace('content="/banner/astrix.gif', `content="${base}/banner/astrix.gif`));
  };
  // Animación del privado de bienvenida (vista previa del panel)
  app.get('/banner/astrix.gif', (_req, res) => {
    const gif = require('../bot/modules/welcome').glitchGif();
    if (!gif) return res.status(404).end();
    res.set({ 'Content-Type': 'image/gif', 'Cache-Control': 'public, max-age=86400' });
    return res.send(gif);
  });
  // La misma, más nítida y con menos de la mitad de peso, para las vistas previas del panel (Discord necesita el GIF)
  app.get('/banner/astrix.webp', (_req, res) => res.sendFile(path.join(__dirname, '..', '..', 'assets', 'anim', 'astrix-glitch.webp'), { maxAge: '1d' }));
  app.get(['/', '/index.html'], sendIndex);
  if (host.web) app.use(require('./gzip')(pub));
  app.use(express.static(pub, {
    index: false,
    setHeaders: (res, file, stat) => {
      // Con ?v=… el archivo no cambia nunca: se puede guardar mucho tiempo
      res.setHeader('Cache-Control', res.req?.query?.v ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));
  app.get(/^\/(?!api\/|interactions).*/, sendIndex);

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.too.large') return res.status(413).json({ error: isUpload(req) ? 'La imagen pesa demasiado (máximo 3 MB)' : 'Petición demasiado grande' });
    console.error('[panel]', err);
    return res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.status && err.status < 500 ? 'Petición no válida' : 'Error interno' });
  });

  return app;
}

/** Arranca la web fuera de Vercel (en Vercel se usa api/index.js). */
function startWeb() {
  const app = createApp();
  // Junto al bot 24 h: las visitas entran por front.js y este puerto es solo para él y para la propia web
  const front = Number(process.env.ASTRIX_FRONT) || 0;
  let port = front ? 0 : Number(process.env.PORT) || 3000;
  const server = app.listen(port, front ? '127.0.0.1' : undefined, () => {
    port = server.address().port;
    if (front) process.send?.({ port });
    console.log(`🌐 Panel web en ${publicBaseUrl()} (puerto ${front || port})`);
    if (!process.env.CLIENT_SECRET) console.warn('⚠️  Falta CLIENT_SECRET: no se podrá iniciar sesión en el panel. Mira el README.');
    if (host.web && !process.env.DATABASE_URL && !process.env.POSTGRES_URL) console.warn('⚠️  Falta DATABASE_URL: los datos NO se guardarán.');
  });
  if (host.web) {
    // Si el bot 24 h se apaga, las revisiones de cada minuto las hace la web (si no las pide ya cron-job.org)
    const headers = process.env.CRON_SECRET ? { Authorization: `Bearer ${process.env.CRON_SECRET}` } : {};
    setInterval(() => {
      if (Date.now() - (app.locals.cronAt || 0) < 90_000) return;
      fetch(`http://127.0.0.1:${port}/api/cron`, { headers, signal: AbortSignal.timeout(30_000) }).then((r) => r.arrayBuffer()).catch((err) => console.error('[cada minuto]', err.message));
    }, 60_000);
    // La tarea de cron-job.org pasa a la dirección nueva (como reserva)
    const cron = require('../bot/modules/cronJob');
    const cronUrl = () => mainOrigin() && `${mainOrigin()}/api/cron`;
    setTimeout(() => cronUrl() && cron.moveTo(cronUrl()).catch((err) => console.error('[cron]', err.message)), 60_000);
    // Al actualizarse, se terminan las visitas que haya a medias
    const door = front ? require('./front').open({ port: front, app, onError: () => process.exit(1) }) : null;
    const end = () => { Promise.all([new Promise((ok) => { server.close(ok); }), door?.finish()]).then(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), front ? 3000 : 8000); };
    for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, end);
    if (front) process.once('disconnect', end); // el bot se ha apagado o se actualiza: la web nueva necesita el puerto
  }
  return app;
}

module.exports = { createApp, startWeb, BOT_PERMISSIONS, publicBaseUrl };
