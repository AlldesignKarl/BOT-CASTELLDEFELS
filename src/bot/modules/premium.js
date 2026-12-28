/**
 * ASTRIX Premium: algunas funciones avanzadas solo para los servidores con Premium.
 *
 * Sin pasarelas de pago ni cuentas: el creador del bot vende como quiera (PayPal, Ko-fi, Bizum...) y
 * entrega un CÓDIGO que se genera en el panel (página «Creador»). El servidor lo canjea en el panel o con
 * /premium canjear y queda activado el tiempo que diga el código.
 *
 * Quién es el creador: las personas de BOT_OWNER_IDS (separadas por comas) o, si no hay, el dueño de la
 * aplicación en el portal de desarrolladores de Discord (o el dueño del equipo).
 */
const crypto = require('crypto');
const { Routes } = require('discord.js');
const db = require('../../database');
const { getState, setState } = require('../../config');

const DAY = 86_400_000;
const LIFETIME = 'siempre';

/** Funciones que necesitan Premium (clave del módulo del panel → nombre visible). */
const PREMIUM_MODULES = {
  erlc: 'ER:LC en directo',
  economy: 'Economía',
  forms: 'Formularios',
  voice: 'Avisos de voz',
  pda: 'Conexión con la PDA',
  botProfile: 'Perfil del bot personalizado',
};
const PERKS = [
  { icon: '🧩', title: 'Servidor montado con plantillas', text: 'Eliges una plantilla (roleplay, negocio, comunidad, gaming, tienda…) y ASTRIX crea los roles, las categorías y los canales con sus permisos. Se deshace con un botón.' },
  { icon: '👥', title: 'Sin máximo de miembros', text: 'El plan gratis llega hasta 1.000 miembros por servidor. Con Premium no hay máximo, y la seguridad funciona siempre en los dos.' },
  { icon: '🎮', title: 'ER:LC en directo', text: 'Estado del servidor que se actualiza solo, jugadores, cola, registros del juego y comandos dentro del juego desde Discord.' },
  { icon: '🛡️', title: 'Escudo antirraid e IA', text: 'El escudo que frena estafas y spam masivo al momento, y la IA que vigila el chat y ayuda al staff. La seguridad (antinuke, antirraid, permisos, bots, alertas) es gratis para todos.' },
  { icon: '💰', title: 'Economía completa', text: 'Dinero y banco, trabajos, sueldos por rol, tienda, inventario y transferencias entre jugadores.' },
  { icon: '📝', title: 'Formularios', text: 'Solicitudes de staff, alianzas o lo que quieras, con tus preguntas. Le llegan al equipo con botones para aceptar o rechazar, y el rol se da solo.' },
  { icon: '🔊', title: 'Avisos de voz', text: 'Un canal que avisa de quién entra, sale o se cambia de canal de voz, con su foto.' },
  { icon: '📱', title: 'Conexión con tu PDA', text: 'El DNI que se hace la gente con el bot aparece solo en la PDA (tablet) de tu servidor.' },
  { icon: '🪪', title: 'Bot con tu marca', text: 'Nombre, foto, banner y descripción del bot propios en tu servidor.' },
  { icon: '⚡', title: 'Lo nuevo, antes', text: 'Las funciones nuevas llegan primero a los servidores Premium.' },
  { icon: '💬', title: 'Ayuda prioritaria', text: 'Contacto directo con el creador para dudas y configuraciones.' },
];

// ───────────────────────── Creador del bot ─────────────────────────
let ownerMemo = { at: 0, ids: [] };
async function ownerIds(client) {
  const env = String(process.env.BOT_OWNER_IDS || '').split(',').map((s) => s.trim()).filter((s) => /^\d{16,21}$/.test(s));
  if (env.length) return env;
  if (ownerMemo.ids.length && Date.now() - ownerMemo.at < 30 * 60_000) return ownerMemo.ids;
  const app = await client.rest.get(Routes.currentApplication()).catch(() => null);
  const ids = [];
  if (app?.team) {
    if (app.team.owner_user_id) ids.push(String(app.team.owner_user_id));
    for (const m of app.team.members || []) if (m.role === 'admin' && m.user?.id) ids.push(String(m.user.id));
  } else if (app?.owner?.id) ids.push(String(app.owner.id));
  if (ids.length) ownerMemo = { at: Date.now(), ids: [...new Set(ids)] };
  return ids;
}
/** Cuántas cuentas pueden entrar en la zona de creador y de dónde salen (nunca los ID). */
async function ownerSummary(client) {
  const app = await client.rest.get(Routes.currentApplication()).catch(() => null);
  const ids = await ownerIds(client);
  const main = String(app?.team?.owner_user_id || app?.owner?.id || '');
  return { accounts: ids.length, appOwnerIncluded: !!main && ids.includes(main), fromList: !!String(process.env.BOT_OWNER_IDS || '').trim(), team: !!app?.team };
}
async function isOwner(client, userId) {
  return (await ownerIds(client)).includes(String(userId));
}

// ───────────────────────── Estado de cada servidor ─────────────────────────
const cache = new Map(); // guildId → { at, value }
const CACHE_MS = 5 * 60_000;

/** { active, until (null = para siempre), plan, since } */
async function status(guildId, { fresh = false } = {}) {
  const c = cache.get(guildId);
  // El bot 24 h se entera de los cambios por el panel: no pregunta cada 5 min (la base de datos no dormiría)
  if (!fresh && c && Date.now() - c.at < (require('./link').quiet() ? 60 * 60_000 : CACHE_MS)) return c.value;
  const raw = await getState(guildId, 'premium').catch(() => null);
  const value = describe(raw);
  cache.set(guildId, { at: Date.now(), value });
  return value;
}
function describe(raw) {
  if (!raw) return { active: false };
  const lifetime = raw.until === LIFETIME;
  const active = lifetime || Number(raw.until) > Date.now();
  return { active, until: lifetime ? null : Number(raw.until), lifetime, plan: raw.plan || 'Premium', since: raw.since || null, expired: !active };
}
/** Solo lo que hay en memoria (para respuestas que no pueden esperar). */
function cached(guildId) {
  return cache.get(guildId)?.value || null;
}
async function isPremium(guildId) {
  return (await status(guildId)).active;
}

/** Suma días (o «para siempre») al Premium del servidor. */
async function grant(guildId, { days, lifetime = false, plan = 'Premium', by = null } = {}) {
  const raw = await getState(guildId, 'premium').catch(() => null);
  let until;
  if (lifetime || raw?.until === LIFETIME) until = LIFETIME;
  else {
    const base = Math.max(Date.now(), Number(raw?.until) || 0);
    until = base + Math.max(1, Number(days) || 30) * DAY;
  }
  const value = { until, plan, since: raw?.since && describe(raw).active ? raw.since : Date.now(), by };
  await setState(guildId, 'premium', value);
  cache.delete(guildId);
  await require('./link').changed(guildId).catch(() => {});
  return describe(value);
}
async function revoke(guildId) {
  await setState(guildId, 'premium', null);
  cache.delete(guildId);
  await require('./link').changed(guildId).catch(() => {});
}

// ───────────────────────── Códigos ─────────────────────────
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I para que no se confundan
function newCode() {
  const bytes = crypto.randomBytes(12);
  const chars = [...bytes].map((b) => ALPHA[b % ALPHA.length]).join('');
  return `ASTRIX-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}
const codeKey = (code) => `premium:code:${code}`;
const normalize = (code) => String(code || '').toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9-]/g, '');

async function createCodes({ days = 30, lifetime = false, count = 1, note = '', by = null } = {}) {
  const n = Math.min(Math.max(1, Number(count) || 1), 50);
  const list = [];
  for (let i = 0; i < n; i++) {
    const code = newCode();
    const data = { code, days: lifetime ? null : Math.min(Math.max(1, Number(days) || 30), 3650), lifetime: !!lifetime, note: String(note || '').slice(0, 100), by, createdAt: Date.now(), usedBy: null, usedAt: null };
    await db.kvSet(codeKey(code), data);
    list.push(data);
  }
  const index = (await db.kvGet('premium:codes')) || [];
  await db.kvSet('premium:codes', [...list.map((c) => c.code), ...index].slice(0, 500));
  return list;
}

async function listCodes() {
  const index = (await db.kvGet('premium:codes')) || [];
  const out = [];
  for (const code of index.slice(0, 200)) {
    const c = await db.kvGet(codeKey(code));
    if (c) out.push(c);
  }
  return out;
}

async function deleteCode(code) {
  const c = normalize(code);
  const data = await db.kvGet(codeKey(c));
  if (!data) throw new Error('Ese código no existe.');
  if (data.usedBy) throw new Error('Ese código ya se ha usado: quita el Premium del servidor si hace falta.');
  await db.kvDel(codeKey(c));
  const index = (await db.kvGet('premium:codes')) || [];
  await db.kvSet('premium:codes', index.filter((x) => x !== c));
}

/** Canjea un código en un servidor. Un código solo vale una vez. */
async function redeem(guildId, rawCode, userId) {
  const code = normalize(rawCode);
  if (!/^ASTRIX-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) throw new Error('Ese código no es válido. Tiene que ser así: ASTRIX-XXXX-XXXX-XXXX');
  // Varios intentos fallidos seguidos: espera (para que nadie pruebe códigos a lo loco)
  const triesKey = `premium:tries:${userId}`;
  const tries = Number(await db.kvGet(triesKey)) || 0;
  if (tries >= 8) throw new Error('Demasiados intentos. Espera 15 minutos y vuelve a probar.');
  if (!(await db.lock(`premium:redeem:${code}`, 30_000))) throw new Error('Ese código se está canjeando ahora mismo. Prueba en unos segundos.');
  try {
    const data = await db.kvGet(codeKey(code));
    if (!data) {
      await db.kvSet(triesKey, tries + 1, 15 * 60_000);
      throw new Error('Ese código no existe. Revisa que esté bien copiado.');
    }
    if (data.usedBy) throw new Error('Ese código ya se ha usado.');
    const st = await grant(guildId, { days: data.days, lifetime: data.lifetime, plan: 'Premium', by: userId });
    await db.kvSet(codeKey(code), { ...data, usedBy: guildId, usedByUser: userId, usedAt: Date.now() });
    const servers = (await db.kvGet('premium:servers')) || [];
    if (!servers.includes(guildId)) await db.kvSet('premium:servers', [guildId, ...servers].slice(0, 1000));
    return { ...st, days: data.days, lifetime: data.lifetime };
  } finally {
    await db.kvDel(`premium:redeem:${code}`).catch(() => {});
  }
}

// ───────────────────────── Anuncio «¡Premium desbloqueado!» ─────────────────────────
const panelUrl = () => {
  const raw = process.env.DASHBOARD_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  return /^https:\/\//.test(raw) ? raw.replace(/\/+$/, '') : null;
};

/**
 * Publica en un canal del servidor el anuncio de Premium con su imagen.
 * Guarda el canal para que la próxima vez salga elegido.
 */
async function announce(guild, channelId, { st, by = null } = {}) {
  if (!guild || !/^\d{16,21}$/.test(String(channelId || ''))) return null;
  const { AttachmentBuilder } = require('discord.js');
  const { loadConfig } = require('../../config');
  const { getTextChannel, linkButton, row } = require('../utils/helpers');
  const { makeEmbed } = require('../utils/embeds');
  const ch = await getTextChannel(guild, String(channelId));
  if (!ch) throw new Error('No encuentro ese canal o el bot no puede escribir en él.');
  const cfg = await loadConfig(guild.id);
  const s = st || await status(guild.id, { fresh: true });
  const serverName = cfg.general?.serverName || guild.name;
  const when = s.lifetime ? '**para siempre** ♾️' : `hasta el <t:${Math.floor(Number(s.until) / 1000)}:D>`;
  const embed = makeEmbed(cfg, {
    title: `⭐ ¡${serverName} ya es ASTRIX Premium!`,
    description: [
      `${by ? `Gracias a <@${by}>, este` : 'Este'} servidor ha desbloqueado **ASTRIX Premium** ${when}. 🎉`,
      '',
      ...PERKS.map((p) => `${p.icon} **${p.title}** — ${p.text}`),
    ].join('\n'),
    color: '#FFC53D',
  });
  const files = [];
  try {
    const { premiumCard } = require('../utils/premiumCard');
    const buf = await Promise.race([
      premiumCard({ serverName, logoUrl: cfg.general?.logoUrl || guild.iconURL?.({ extension: 'png', size: 256 }) || null, lifetime: s.lifetime, until: s.until, perks: PERKS.map((p) => p.title) }),
      new Promise((r) => { setTimeout(() => r(null), 8000); }),
    ]);
    if (buf) { files.push(new AttachmentBuilder(buf, { name: 'premium.jpg' })); embed.setImage('attachment://premium.jpg'); }
  } catch { /* sin imagen si falla */ }
  const url = panelUrl();
  const msg = await ch.send({ embeds: [embed], files, components: url ? [row(linkButton(`${url}/panel#/g/${guild.id}/premium`, 'Ver ASTRIX Premium', '⭐'))] : [], allowedMentions: { parse: [] } });
  await setState(guild.id, 'premiumAnnounce', ch.id).catch(() => {});
  return { channelId: ch.id, channelName: ch.name, messageId: msg.id };
}
async function announceChannel(guildId) {
  return getState(guildId, 'premiumAnnounce').catch(() => null);
}

/** Servidores que tienen o han tenido Premium (para la página del creador). */
async function listServers() {
  const ids = (await db.kvGet('premium:servers')) || [];
  const out = [];
  for (const id of ids.slice(0, 300)) out.push({ guildId: id, ...(await status(id, { fresh: true })) });
  return out;
}
async function rememberServer(guildId) {
  const servers = (await db.kvGet('premium:servers')) || [];
  if (!servers.includes(guildId)) await db.kvSet('premium:servers', [guildId, ...servers].slice(0, 1000));
}

// ───────────────────────── Cómo se compra ─────────────────────────
const SHOP_KEY = 'premium:shop';
const SHOP_DEFAULT = { price: '9,99 € al mes', link: '', contact: '', note: '' };
async function shop() {
  const saved = (await db.kvGet(SHOP_KEY)) || {};
  return { ...SHOP_DEFAULT, ...saved, price: saved.price || SHOP_DEFAULT.price };
}
async function setShop(data) {
  const clean = {
    price: String(data.price || '').slice(0, 80),
    link: /^https:\/\/[^\s]{3,300}$/.test(String(data.link || '')) ? String(data.link) : '',
    contact: String(data.contact || '').slice(0, 120),
    note: String(data.note || '').slice(0, 300),
  };
  await db.kvSet(SHOP_KEY, clean);
  return clean;
}

/** Texto para quien intenta usar algo Premium sin tenerlo. */
function lockedText(feature) {
  return `⭐ **${feature}** es una función de **ASTRIX Premium**.\nActívalo en el panel → ⭐ Premium, o con \`/premium canjear\` si ya tienes un código.`;
}

module.exports = {
  PREMIUM_MODULES, PERKS, LIFETIME,
  panelUrl, ownerIds, isOwner, ownerSummary, status, cached, isPremium, grant, revoke, rememberServer, announce, announceChannel,
  createCodes, listCodes, deleteCode, redeem, listServers, shop, setShop, lockedText, normalize,
  describe,
  drop: (guildId) => { cache.delete(guildId); require('./memberLimit').drop(); },
  _reset() { cache.clear(); ownerMemo = { at: 0, ids: [] }; },
};
