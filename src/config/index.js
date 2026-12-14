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
    case 'color':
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
    case 'channels':
    case 'roles': {
      if (!Array.isArray(value)) return def;
      return [...new Set(value.filter((v) => typeof v === 'string' && SNOWFLAKE.test(v)))].slice(0, 50);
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

function moduleDefaults(mod) {
  const out = {};
  for (const f of mod.fields) out[f.key] = clone(f.default);
  return out;
}

function sanitizeModule(moduleKey, data) {
  const mod = moduleMap.get(moduleKey);
  if (!mod) throw new Error(`Módulo desconocido: ${moduleKey}`);
  const out = {};
  for (const f of mod.fields) out[f.key] = sanitizeField(f, data?.[f.key]);
  if (moduleKey === 'general' && !isValidTimezone(out.timezone)) out.timezone = 'Europe/Madrid';
  return out;
}

function loadStored(guildId) {
  const row = db.prepare('SELECT data FROM guild_config WHERE guild_id = ?').get(guildId);
  if (!row) return {};
  try {
    return JSON.parse(row.data) || {};
  } catch {
    return {};
  }
}

/** Devuelve la configuración completa de un servidor (valores guardados + valores por defecto). */
function getConfig(guildId) {
  if (cache.has(guildId)) return cache.get(guildId);
  const stored = loadStored(guildId);
  const cfg = {};
  for (const mod of modules) {
    const defaults = moduleDefaults(mod);
    const saved = stored[mod.key] || {};
    cfg[mod.key] = {};
    for (const f of mod.fields) {
      cfg[mod.key][f.key] = Object.prototype.hasOwnProperty.call(saved, f.key) ? saved[f.key] : defaults[f.key];
    }
  }
  cache.set(guildId, cfg);
  return cfg;
}

/** Guarda un módulo completo (validado). */
function setModule(guildId, moduleKey, data) {
  const clean = sanitizeModule(moduleKey, data);
  const stored = loadStored(guildId);
  stored[moduleKey] = clean;
  db.prepare(`INSERT INTO guild_config (guild_id, data, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`)
    .run(guildId, JSON.stringify(stored), Date.now());
  cache.delete(guildId);
  return getConfig(guildId)[moduleKey];
}

/** Cambia solo algunos campos de un módulo. */
function patchModule(guildId, moduleKey, partial) {
  const current = getConfig(guildId)[moduleKey];
  return setModule(guildId, moduleKey, { ...current, ...partial });
}

// ───── Estado interno (contadores, ids de mensajes...) ─────
function getState(guildId, key, fallback = null) {
  const row = db.prepare('SELECT value FROM guild_state WHERE guild_id = ? AND key = ?').get(guildId, key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

function setState(guildId, key, value) {
  db.prepare(`INSERT INTO guild_state (guild_id, key, value) VALUES (?, ?, ?)
    ON CONFLICT(guild_id, key) DO UPDATE SET value = excluded.value`).run(guildId, key, JSON.stringify(value));
}

function nextCounter(guildId, key) {
  return db.transaction(() => {
    const n = (getState(guildId, key, 0) || 0) + 1;
    setState(guildId, key, n);
    return n;
  })();
}

module.exports = {
  modules,
  moduleMap,
  getConfig,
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
