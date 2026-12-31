const db = require('../database');
const { modules } = require('./schema');

const SNOWFLAKE = /^\d{16,21}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const CUSTOM_EMOJI = /^<a?:\w{2,32}:\d{16,21}>$/;
const UNICODE_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]️?⃣)[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍️⃣]*$/u;

const moduleMap = new Map(modules.map((m) => [m.key, m]));
const cache = new Map();

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function slugify(str) {
  return String(str || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function isValidUrl(v) {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidTimezone(tz) {
  try {
    new Intl.DateTimeFormat('es-ES', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Valida y limpia un valor según el tipo de campo. Devuelve el valor por defecto si no es válido. */
function sanitizeField(field, value, ctx = {}) {
  const def = clone(field.default);
  if (value === undefined) return def;
  switch (field.type) {
    case 'boolean':
      return value === true || value === 'true' || value === 1;
    case 'string':
    case 'text': {
      if (value === null) return '';
      if (typeof value !== 'string' && typeof value !== 'number') return def;
      let s = String(value).replace(/\r\n/g, '\n');
      if (field.type === 'string') s = s.replace(/\n/g, ' ');
      return s.slice(0, field.max || (field.type === 'string' ? 256 : 4000));
    }
    case 'secret': {
      if (value === null || value === '') return '';
      if (typeof value !== 'string') return def;
      return value.replace(/[\s\u0000-\u001f]+/g, '').slice(0, field.max || 200);
    }
    case 'color':
      if (field.optional && !value) return '';
      return typeof value === 'string' && HEX.test(value.trim()) ? value.trim().toUpperCase() : def;
    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) return def;
      const min = field.min ?? -Infinity;
      const max = field.max ?? Infinity;
      return Math.min(max, Math.max(min, Math.round(n)));
    }
    case 'url': {
      if (!value) return '';
      const s = String(value).trim().slice(0, 1000);
      return isValidUrl(s) ? s : def;
    }
    case 'emoji': {
      if (!value) return '';
      const s = String(value).trim();
      return CUSTOM_EMOJI.test(s) || (s.length <= 16 && UNICODE_EMOJI.test(s)) ? s : def;
    }
    case 'slug':
      return slugify(value);
    case 'select':
      return field.options.some((o) => o.value === value) ? value : def;
    case 'tags': {
      if (!Array.isArray(value)) return def;
      const out = [];
      for (const t of value) {
        const s = String(t ?? '').trim().slice(0, 100);
        if (s && !out.includes(s)) out.push(s);
      }
      return out.slice(0, field.max || 25);
    }
    case 'channel':
    case 'category':
    case 'role':
      return typeof value === 'string' && SNOWFLAKE.test(value) ? value : null;
    case 'users': {
      if (!Array.isArray(value)) return def;
      const ids = value.map((v) => String(v ?? '').trim().replace(/^<@!?(\d+)>$/, '$1')).filter((v) => SNOWFLAKE.test(v));
      return [...new Set(ids)].slice(0, field.max || 25);
    }
    case 'channels':
    case 'roles': {
      if (!Array.isArray(value)) return def;
      return [...new Set(value.filter((v) => typeof v === 'string' && SNOWFLAKE.test(v)))].slice(0, field.type === 'channels' ? 500 : field.max || 50);
    }
    case 'list': {
      if (!Array.isArray(value)) return def;
      const items = [];
      for (const raw of value.slice(0, field.max || 25)) {
        if (!raw || typeof raw !== 'object') continue;
        const item = {};
        for (const f of field.itemFields) item[f.key] = sanitizeField(f, raw[f.key], ctx);
        items.push(item);
      }
      // Asegura identificadores únicos en los campos slug
      const slugField = field.itemFields.find((f) => f.type === 'slug');
      if (slugField) {
        const used = new Set();
        items.forEach((item, i) => {
          let base = item[slugField.key] || slugify(item.name) || `item-${i + 1}`;
          let k = base;
          let n = 2;
          while (used.has(k)) k = `${base}-${n++}`.slice(0, 32);
          used.add(k);
          item[slugField.key] = k;
        });
      }
      return items;
    }
    default:
      return def;
  }
}

/** Antes la verificación daba un solo rol (`verifiedRole`): lo guardado así pasa a la lista. */
function upgrade(moduleKey, data) {
  if (moduleKey === 'verification' && data?.verifiedRole && !Array.isArray(data.verifiedRoles)) return { ...data, verifiedRoles: [data.verifiedRole] };
  // Límites nuevos del antinuke: quien ya tenía puesto «Suave» o «Máximo» recibe los de su nivel (el resto, los de serie)
  if (moduleKey === 'security' && data && !('nukeRoleCreate' in data)) {
    if (data.nukeAction === 'ban' && data.nukeMinutes === 10 && data.nukeChannelDelete === 2 && data.nukeBans === 4) return { ...data, nukeRoleCreate: 8, nukePerms: 15, nukeStrip: 4 };
    if (data.nukeAction === 'roles' && data.nukeChannelDelete === 8 && data.nukeBans === 15) return { ...data, nukeRoleCreate: 30, nukePerms: 50, nukeStrip: 10 };
  }
  return data;
}

function moduleDefaults(mod) {
  const out = {};
  for (const f of mod.fields) out[f.key] = clone(f.default);
  return out;
}

function sanitizeModule(moduleKey, data) {
  const mod = moduleMap.get(moduleKey);
  if (!mod) throw new Error(`Módulo desconocido: ${moduleKey}`);
  const out = {};
  data = upgrade(moduleKey, data);
  for (const f of mod.fields) out[f.key] = sanitizeField(f, data?.[f.key]);
  if (moduleKey === 'general' && !isValidTimezone(out.timezone)) out.timezone = 'Europe/Madrid';
  return out;
}

async function loadStored(guildId) {
  const row = await db.get('SELECT data FROM guild_config WHERE guild_id = ?', guildId);
  if (!row) return {};
  try {
    return JSON.parse(row.data) || {};
  } catch {
    return {};
  }
}

function build(stored) {
  const cfg = {};
  for (const mod of modules) {
    const defaults = moduleDefaults(mod);
    const saved = upgrade(mod.key, stored[mod.key]) || {};
    cfg[mod.key] = {};
    for (const f of mod.fields) {
      cfg[mod.key][f.key] = Object.prototype.hasOwnProperty.call(saved, f.key) ? saved[f.key] : defaults[f.key];
    }
  }
  // Imágenes de serie de antes de la animación del logo («real» en tickets, «foto» en bienvenida y despedida):
  // quien las tenga guardadas pasa a la animación. Si puso su propio fondo o solo manda la imagen, se queda con la suya.
  if (cfg.tickets?.panelImageStyle === 'real') cfg.tickets.panelImageStyle = 'astrix';
  for (const k of ['welcome', 'goodbye']) {
    const c = cfg[k];
    const saved = stored[k] || {};
    if (c && (saved.cardStyle === 'foto' || !saved.cardStyle)) c.cardStyle = c.cardBackground || c.mode === 'card' ? 'avatar' : 'astrix';
  }
  return cfg;
}

/**
 * Antes el bot era solo de Castelldefels RP y sus textos venían por defecto. Ahora los valores por
 * defecto son genéricos (el nombre y el icono de cada servidor), así que a los servidores que ya
 * existían se les guardan, una sola vez, los de antes: para ellos no cambia nada.
 */
const BRAND_CUTOFF = 1797534894248;
const brandChecked = new Set();
async function keepOldBrand(guildId, stored) {
  brandChecked.add(guildId);
  try {
    const row = await db.get('SELECT updated_at FROM guild_config WHERE guild_id = ?', guildId);
    if (!row || Number(row.updated_at) >= BRAND_CUTOFF) return; // servidor nuevo: valores genéricos
    const general = { ...(stored.general || {}) };
    if (!('serverName' in general)) general.serverName = 'Castelldefels RP';
    if (!('footerText' in general)) general.footerText = 'Castelldefels RP';
    if (!('logoUrl' in general)) {
      const file = require('path').join(__dirname, '..', '..', 'assets', 'castelldefels-logo.png');
      if (require('fs').existsSync(file)) {
        const out = await require('../bot/utils/storedImages').storeImage(guildId, require('fs').readFileSync(file)).catch(() => null);
        if (out?.url) general.logoUrl = out.url;
      }
    }
    stored.general = general;
    stored.documents = { ...(stored.documents || {}) };
    if (!('issuerName' in stored.documents)) stored.documents.issuerName = 'Ayuntamiento de Castelldefels RP';
    stored._fix = { ...(stored._fix || {}), brand: 1 };
    await db.run('UPDATE guild_config SET data = ?, updated_at = ? WHERE guild_id = ?', JSON.stringify(stored), Date.now(), guildId);
  } catch (err) {
    brandChecked.delete(guildId);
    console.error('[config] marca anterior', err?.message || err);
  }
}

async function keepOldPremium(guildId, stored) {
  try {
    const cur = await getState(guildId, 'premium');
    if (!cur) await setState(guildId, 'premium', { until: 'siempre', plan: 'Premium · Fundador', since: Date.now(), by: 'migración' });
    const servers = (await db.kvGet('premium:servers')) || [];
    if (!servers.includes(String(guildId))) await db.kvSet('premium:servers', [String(guildId), ...servers].slice(0, 1000));
    stored._fix = { ...(stored._fix || {}), premium: 1 };
    await db.run('UPDATE guild_config SET data = ?, updated_at = ? WHERE guild_id = ?', JSON.stringify(stored), Date.now(), guildId);
  } catch (err) {
    console.error('[config] premium de los servidores antiguos', err?.message || err);
  }
}

/**
 * Carga (o refresca) la configuración de un servidor desde la base de datos.
 * Se llama al empezar cada interacción, evento o petición del panel; después
 * `getConfig` la lee de memoria sin esperar.
 */
async function loadConfig(guildId, maxAgeMs = 0) {
  const hit = cache.get(guildId);
  if (hit && maxAgeMs && Date.now() - hit.at < maxAgeMs) return hit.cfg;
  const stored = await loadStored(guildId);
  // Una sola vez: la documentación (DNI) vuelve a estar activada si se había apagado
  if (stored.documents?.enabled === false && !stored._fix?.docsOn) {
    stored.documents.enabled = true;
    stored._fix = { ...(stored._fix || {}), docsOn: 1 };
    await db.run('UPDATE guild_config SET data = ?, updated_at = ? WHERE guild_id = ?', JSON.stringify(stored), Date.now(), guildId).catch(() => {});
  }
  if (!stored._fix?.brand && Object.keys(stored).length && !brandChecked.has(guildId)) await keepOldBrand(guildId, stored);
  // Los servidores que ya usaban el bot antes de ASTRIX (marcados por la migración de marca) tienen Premium para siempre
  if (stored._fix?.brand && !stored._fix?.premium) await keepOldPremium(guildId, stored);
  const cfg = build(stored);
  Object.defineProperty(cfg, '_guildId', { value: String(guildId), enumerable: false });
  cache.set(guildId, { cfg, at: Date.now() });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return cfg;
}

/** Configuración completa de un servidor (valores guardados + valores por defecto). Usa la última cargada con loadConfig. */
function getConfig(guildId) {
  const hit = cache.get(guildId);
  if (hit) return hit.cfg;
  console.warn(`[config] ${guildId} sin cargar: se usan valores por defecto`);
  return build({});
}

/** Lo que haya en memoria, sin avisos (null si no se ha cargado). */
const peek = (guildId) => cache.get(guildId)?.cfg || null;

/** Olvida lo que hay en memoria: la próxima vez se lee de la base de datos (mientras, getConfig da lo último). */
function invalidate(guildId) {
  const hit = cache.get(guildId);
  if (hit) hit.at = 0;
}

/** Guarda un módulo completo (validado). */
async function setModule(guildId, moduleKey, data) {
  const clean = sanitizeModule(moduleKey, data);
  const stored = await loadStored(guildId);
  stored[moduleKey] = clean;
  await db.run(`INSERT INTO guild_config (guild_id, data, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`, guildId, JSON.stringify(stored), Date.now());
  const cfg = build(stored);
  cache.set(guildId, { cfg, at: Date.now() });
  await require('../bot/modules/link').changed(guildId).catch(() => {}); // el bot 24 h lo recarga
  if (moduleKey === 'roleNames') require('../bot/modules/roleNames').stale(guildId); // bot y web en el mismo proceso
  // Aspecto del bot por canal: se actualiza el índice canal → nombre/logo
  if (moduleKey === 'channelLook' || moduleKey === 'honeypot') await require('../bot/modules/channelLook').reindex(guildId, cfg).catch((e) => console.error('[aspecto]', e?.message));
  return cfg[moduleKey];
}

/** Cambia solo algunos campos de un módulo. */
async function patchModule(guildId, moduleKey, partial) {
  const current = (await loadConfig(guildId))[moduleKey];
  return await setModule(guildId, moduleKey, { ...current, ...partial });
}

// ───── Estado interno (contadores, ids de mensajes...) ─────
async function getState(guildId, key, fallback = null) {
  const row = await db.get('SELECT value FROM guild_state WHERE guild_id = ? AND key = ?', guildId, key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

async function setState(guildId, key, value) {
  await db.run(`INSERT INTO guild_state (guild_id, key, value) VALUES (?, ?, ?)
    ON CONFLICT(guild_id, key) DO UPDATE SET value = excluded.value`, guildId, key, JSON.stringify(value));
}

/** Contador atómico (válido aunque haya varias instancias a la vez). */
async function nextCounter(guildId, key) {
  const row = await db.get(`INSERT INTO guild_state (guild_id, key, value) VALUES (?, ?, '1')
    ON CONFLICT(guild_id, key) DO UPDATE SET value = ((CASE WHEN guild_state.value ~ '^[0-9]+$' THEN guild_state.value::bigint ELSE 0 END) + 1)::text
    RETURNING value`, guildId, key);
  return Number(row.value);
}

// ───── Campos secretos (claves): el panel nunca los recibe, solo sabe si hay uno guardado ─────
const SECRET_MASK = '__guardada__';
function maskModule(moduleKey, data) {
  const mod = moduleMap.get(moduleKey);
  if (!mod || !data) return data;
  const out = { ...data };
  for (const f of mod.fields) if (f.type === 'secret') out[f.key] = out[f.key] ? SECRET_MASK : '';
  return out;
}
function maskSecrets(cfg) {
  const out = { ...cfg };
  for (const m of modules) if (m.fields.some((f) => f.type === 'secret') && out[m.key]) out[m.key] = maskModule(m.key, out[m.key]);
  return out;
}
/** Si el panel devuelve la máscara, se mantiene la clave guardada. */
function keepSecrets(moduleKey, body, current) {
  const mod = moduleMap.get(moduleKey);
  if (!mod) return body;
  const out = { ...body };
  for (const f of mod.fields) if (f.type === 'secret' && (out[f.key] === SECRET_MASK || out[f.key] === undefined)) out[f.key] = current?.[f.key] || '';
  return out;
}

module.exports = {
  SECRET_MASK,
  maskModule,
  maskSecrets,
  keepSecrets,
  modules,
  moduleMap,
  getConfig,
  peek,
  loadConfig,
  invalidate,
  cached: () => [...cache.keys()],
  setModule,
  patchModule,
  sanitizeModule,
  sanitizeField,
  getState,
  setState,
  nextCounter,
  slugify,
  isValidUrl,
};
