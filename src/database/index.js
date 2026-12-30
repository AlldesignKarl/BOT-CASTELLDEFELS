/**
 * Base de datos del bot (PostgreSQL).
 *
 * - En Vercel / producción: usa DATABASE_URL o POSTGRES_URL (por ejemplo Neon, gratis desde la pestaña Storage de Vercel).
 * - En local sin DATABASE_URL: usa PGlite (Postgres embebido) guardado en la carpeta data/.
 *
 * API asíncrona:
 *   await db.get(sql, ...params)   → primera fila o undefined
 *   await db.all(sql, ...params)   → array de filas
 *   await db.run(sql, ...params)   → { changes, lastId }   (añade "RETURNING id" al INSERT para tener lastId)
 *   await db.tx(async (t) => {...})  → transacción (t tiene get/all/run)
 * Los parámetros se escriben con "?"; se convierten a $1, $2...
 */
const path = require('path');
const fs = require('fs');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS guild_config (
  guild_id TEXT PRIMARY KEY,
  data TEXT NOT NULL DEFAULT '{}',
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS guild_state (
  guild_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  PRIMARY KEY (guild_id, key)
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS kv (
  k TEXT PRIMARY KEY,
  v TEXT,
  expires BIGINT
);

CREATE TABLE IF NOT EXISTS sanctions (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  type TEXT NOT NULL,
  type_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'normal',
  action TEXT NOT NULL DEFAULT 'none',
  role_id TEXT,
  reason TEXT NOT NULL,
  evidence TEXT,
  duration_ms BIGINT,
  expires_at BIGINT,
  active BIGINT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  removed_by TEXT,
  removed_reason TEXT,
  removed_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_sanctions_user ON sanctions (guild_id, user_id);
CREATE INDEX IF NOT EXISTS idx_sanctions_expiry ON sanctions (active, expires_at);

CREATE TABLE IF NOT EXISTS blacklist (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT,
  reason TEXT NOT NULL,
  added_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS tickets (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL,
  number BIGINT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'media',
  reason TEXT,
  claimed_by TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  control_message_id TEXT,
  created_at BIGINT NOT NULL,
  closed_at BIGINT,
  closed_by TEXT,
  close_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_tickets_channel ON tickets (channel_id);
CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets (guild_id, user_id, status);

CREATE TABLE IF NOT EXISTS staff_ratings (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  stars BIGINT NOT NULL,
  comment TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ratings_staff ON staff_ratings (guild_id, staff_id);

CREATE TABLE IF NOT EXISTS promotions (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  type TEXT NOT NULL,
  from_role TEXT,
  to_role TEXT,
  reason TEXT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS inactivity (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente',
  role_applied BIGINT NOT NULL DEFAULT 0,
  reviewed_by TEXT,
  review_note TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  number TEXT NOT NULL,
  data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'valido',
  issued_by TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (guild_id, user_id, type)
);

CREATE TABLE IF NOT EXISTS economy (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  cash BIGINT NOT NULL DEFAULT 0,
  bank BIGINT NOT NULL DEFAULT 0,
  last_daily BIGINT NOT NULL DEFAULT 0,
  last_work BIGINT NOT NULL DEFAULT 0,
  salary_claims TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS inventory (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, item_id)
);

CREATE TABLE IF NOT EXISTS giveaways (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  prize TEXT NOT NULL,
  description TEXT,
  winners_count BIGINT NOT NULL,
  host_id TEXT NOT NULL,
  required_role TEXT,
  ends_at BIGINT NOT NULL,
  ended BIGINT NOT NULL DEFAULT 0,
  cancelled BIGINT NOT NULL DEFAULT 0,
  winners TEXT NOT NULL DEFAULT '[]',
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS giveaway_entries (
  giveaway_id BIGINT NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  PRIMARY KEY (giveaway_id, user_id)
);

CREATE TABLE IF NOT EXISTS polls (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  question TEXT NOT NULL,
  options TEXT NOT NULL,
  multiple BIGINT NOT NULL DEFAULT 0,
  hidden BIGINT NOT NULL DEFAULT 0,
  ends_at BIGINT,
  ended BIGINT NOT NULL DEFAULT 0,
  creator_id TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id BIGINT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  option_index BIGINT NOT NULL,
  PRIMARY KEY (poll_id, user_id, option_index)
);

CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  location TEXT,
  starts_at BIGINT NOT NULL,
  image TEXT,
  creator_id TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS event_rsvps (
  event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS server_votes (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  required BIGINT NOT NULL,
  ends_at BIGINT NOT NULL,
  ended BIGINT NOT NULL DEFAULT 0,
  result TEXT,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS server_vote_entries (
  vote_id BIGINT NOT NULL REFERENCES server_votes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  PRIMARY KEY (vote_id, user_id)
);

CREATE TABLE IF NOT EXISTS role_requests (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pendiente',
  reviewed_by TEXT,
  review_note TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS donors (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tier_key TEXT NOT NULL,
  tier_name TEXT NOT NULL,
  amount TEXT,
  note TEXT,
  added_by TEXT NOT NULL,
  active BIGINT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS requests (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente',
  reviewed_by TEXT,
  review_note TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS automod_strikes (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS automod_strikes_user ON automod_strikes (guild_id, user_id, created_at);

CREATE TABLE IF NOT EXISTS shifts (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  dept TEXT NOT NULL,
  started_at BIGINT NOT NULL,
  ended_at BIGINT,
  paused_ms BIGINT NOT NULL DEFAULT 0,
  pause_started BIGINT,
  closed_by TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS shifts_open ON shifts (guild_id, ended_at);
CREATE INDEX IF NOT EXISTS shifts_user ON shifts (guild_id, user_id, started_at);

CREATE TABLE IF NOT EXISTS suggestions (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  number BIGINT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente',
  reviewed_by TEXT,
  review_note TEXT,
  channel_id TEXT,
  message_id TEXT,
  thread_id TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS suggestion_votes (
  suggestion_id BIGINT NOT NULL,
  user_id TEXT NOT NULL,
  vote BIGINT NOT NULL,
  PRIMARY KEY (suggestion_id, user_id)
);
CREATE TABLE IF NOT EXISTS guild_days (
  guild_id TEXT NOT NULL,
  day TEXT NOT NULL,
  members BIGINT NOT NULL,
  channels BIGINT NOT NULL,
  joins BIGINT NOT NULL DEFAULT 0,
  leaves BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day)
);
CREATE TABLE IF NOT EXISTS form_answers (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  number BIGINT NOT NULL,
  form_key TEXT NOT NULL,
  form_name TEXT NOT NULL,
  form_emoji TEXT,
  user_id TEXT NOT NULL,
  answers TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente',
  reviewed_by TEXT,
  review_note TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS form_answers_user ON form_answers (guild_id, user_id, form_key);
CREATE TABLE IF NOT EXISTS exam_results (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  number BIGINT NOT NULL,
  batch TEXT NOT NULL,
  layout TEXT NOT NULL,
  exam_key TEXT NOT NULL,
  exam_name TEXT NOT NULL,
  exam_emoji TEXT,
  call TEXT,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  grade DOUBLE PRECISION NOT NULL,
  max BIGINT NOT NULL,
  pass BIGINT NOT NULL,
  passed BIGINT NOT NULL,
  comment TEXT,
  by_id TEXT NOT NULL,
  channel_id TEXT,
  message_id TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS exam_results_guild ON exam_results (guild_id, user_id);
CREATE TABLE IF NOT EXISTS birthdays (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day BIGINT NOT NULL,
  month BIGINT NOT NULL,
  year BIGINT,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS finder_items (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL,
  ext_id TEXT NOT NULL,
  url TEXT NOT NULL,
  author TEXT,
  place TEXT,
  title TEXT,
  body TEXT,
  extra TEXT,
  lang TEXT,
  word TEXT,
  posted_at BIGINT,
  found_at BIGINT NOT NULL,
  checked_at BIGINT NOT NULL,
  need TEXT,
  why TEXT,
  features TEXT,
  score BIGINT NOT NULL DEFAULT 0,
  judge TEXT NOT NULL DEFAULT 'rules',
  state TEXT NOT NULL DEFAULT 'open',
  drop_why TEXT,
  star BIGINT NOT NULL DEFAULT 0,
  seen_at BIGINT,
  contacted_at BIGINT,
  dup_of BIGINT,
  reply TEXT,
  UNIQUE (source, ext_id)
);
CREATE INDEX IF NOT EXISTS finder_items_list ON finder_items (state, found_at DESC);
CREATE TABLE IF NOT EXISTS finder_runs (
  id BIGSERIAL PRIMARY KEY,
  batch TEXT NOT NULL,
  source TEXT NOT NULL,
  auto BIGINT NOT NULL DEFAULT 1,
  at BIGINT NOT NULL,
  ms BIGINT NOT NULL DEFAULT 0,
  calls BIGINT NOT NULL DEFAULT 0,
  read BIGINT NOT NULL DEFAULT 0,
  added BIGINT NOT NULL DEFAULT 0,
  dropped BIGINT NOT NULL DEFAULT 0,
  repeated BIGINT NOT NULL DEFAULT 0,
  error TEXT
);
CREATE INDEX IF NOT EXISTS finder_runs_at ON finder_runs (at DESC);
CREATE TABLE IF NOT EXISTS intel_bots (
  bot_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  avatar TEXT,
  flags BIGINT NOT NULL DEFAULT 0,
  about TEXT,
  cmds TEXT NOT NULL DEFAULT '{}',
  purposes TEXT NOT NULL DEFAULT '[]',
  score BIGINT,
  conf BIGINT,
  findings TEXT NOT NULL DEFAULT '[]',
  servers BIGINT NOT NULL DEFAULT 0,
  first_seen BIGINT NOT NULL,
  last_seen BIGINT NOT NULL,
  analyzed_at BIGINT
);
CREATE INDEX IF NOT EXISTS intel_bots_first ON intel_bots (first_seen DESC);
CREATE TABLE IF NOT EXISTS intel_seen (
  guild_id TEXT NOT NULL,
  bot_id TEXT NOT NULL,
  perms TEXT NOT NULL DEFAULT '0',
  roles TEXT NOT NULL DEFAULT '[]',
  above BIGINT NOT NULL DEFAULT 0,
  joined_at BIGINT,
  added_by TEXT,
  audit TEXT,
  hooks BIGINT,
  activity TEXT NOT NULL DEFAULT '{}',
  findings TEXT NOT NULL DEFAULT '[]',
  ok TEXT NOT NULL DEFAULT '{}',
  score BIGINT,
  base BIGINT,
  conf BIGINT,
  first_seen BIGINT NOT NULL,
  analyzed_at BIGINT,
  left_at BIGINT,
  PRIMARY KEY (guild_id, bot_id)
);
CREATE INDEX IF NOT EXISTS intel_seen_bot ON intel_seen (bot_id);
CREATE TABLE IF NOT EXISTS intel_events (
  id BIGSERIAL PRIMARY KEY,
  bot_id TEXT NOT NULL,
  guild_id TEXT,
  at BIGINT NOT NULL,
  kind TEXT NOT NULL,
  score BIGINT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS intel_events_bot ON intel_events (bot_id, at DESC);
CREATE TABLE IF NOT EXISTS reports (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  number BIGINT NOT NULL,
  user_id TEXT NOT NULL,
  target TEXT NOT NULL,
  reason TEXT NOT NULL,
  evidence TEXT,
  place TEXT,
  status TEXT NOT NULL DEFAULT 'abierto',
  claimed_by TEXT,
  resolved_by TEXT,
  note TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_user ON reports (guild_id, user_id, status);
`;

// Si al conectar Neon en Vercel se puso un prefijo (p. ej. STORAGE_DATABASE_URL), también se detecta.
function findDatabaseUrl(env = process.env) {
  const direct = env.DATABASE_URL || env.POSTGRES_URL || env.POSTGRES_PRISMA_URL;
  if (direct) return direct;
  const keys = Object.keys(env).filter((k) => /^[A-Z0-9_]+_(DATABASE_URL|POSTGRES_URL)$/.test(k) && /^postgres(ql)?:\/\//.test(env[k] || ''));
  keys.sort((a, b) => Number(b.endsWith('_DATABASE_URL')) - Number(a.endsWith('_DATABASE_URL')));
  return keys.length ? env[keys[0]] : '';
}
const url = findDatabaseUrl();
const dataDir = path.resolve(process.env.DATA_DIR && process.env.DATA_DIR !== ':memory:' ? process.env.DATA_DIR : path.join(__dirname, '..', '..', 'data'));
const kind = url ? 'postgres' : 'pglite';

/** Convierte los "?" en $1, $2... ignorando los que van dentro de comillas. */
function convert(sql) {
  let out = '';
  let n = 0;
  let quote = null;
  for (const ch of sql) {
    if (quote) {
      if (ch === quote) quote = null;
      out += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === '?') {
      out += `$${++n}`;
    } else out += ch;
  }
  return out;
}
const sqlCache = new Map();
function prep(sql) {
  let s = sqlCache.get(sql);
  if (!s) {
    s = convert(sql);
    if (sqlCache.size < 2000) sqlCache.set(sql, s);
  }
  return s;
}
function params(list) {
  const flat = list.length === 1 && Array.isArray(list[0]) ? list[0] : list;
  return flat.map((v) => {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v;
  });
}

let backend = null; // { query(text, values) → {rows, count}, transaction(fn), close() }
let ready = null;
let lastUse = 0; // última consulta (para no despertar la base de datos sin motivo)

async function createBackend() {
  if (kind === 'postgres') {
    const pg = require('pg');
    pg.types.setTypeParser(20, (v) => Number(v));
    pg.types.setTypeParser(1700, (v) => Number(v));
    const local = /localhost|127\.0\.0\.1/.test(url);
    const pool = new pg.Pool({
      connectionString: url,
      max: Number(process.env.DB_POOL_MAX) || (process.env.VERCEL ? 3 : 5),
      // Reutiliza la conexión entre comandos (cada conexión nueva cuesta varios viajes). En Vercel, muy poco rato: la función
      // sigue encendida (y gastando el límite de memoria del mes) hasta que se cierra la conexión (attachDatabasePool).
      idleTimeoutMillis: process.env.VERCEL ? 3_000 : 120_000,
      connectionTimeoutMillis: 10_000,
      ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    pool.on('error', (err) => console.error('[db]', err.message));
    if (process.env.VERCEL) {
      try {
        require('@vercel/functions').attachDatabasePool?.(pool);
      } catch { /* opcional */ }
    }
    const wrap = (q) => async (text, values) => {
      const r = await q.query(text, values);
      return { rows: r.rows, count: r.rowCount ?? 0 };
    };
    return {
      query: wrap(pool),
      exec: (sql) => pool.query(sql), // varias sentencias en un solo viaje
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const res = await fn(wrap(client));
          await client.query('COMMIT');
          return res;
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  }
  const { PGlite } = require('@electric-sql/pglite');
  const memory = process.env.DATA_DIR === ':memory:' || !!process.env.VERCEL;
  if (!memory) fs.mkdirSync(dataDir, { recursive: true });
  const parsers = { 20: (v) => Number(v), 1700: (v) => Number(v) };
  const lite = memory ? new PGlite({ parsers }) : new PGlite(path.join(dataDir, 'pglite'), { parsers });
  const wrap = (q) => async (text, values) => {
    const r = await q.query(text, values);
    return { rows: r.rows, count: r.affectedRows ?? r.rows.length };
  };
  return {
    query: wrap(lite),
    exec: (sql) => lite.exec(sql),
    transaction: (fn) => lite.transaction((tx) => fn(wrap(tx))),
    close: () => lite.close(),
  };
}

function init() {
  if (!ready) {
    ready = (async () => {
      const b = await createBackend();
      // Todo el esquema en una sola petición: en un arranque en frío eran ~30 viajes seguidos a la base de datos
      // Dos arranques a la vez pueden chocar al crear una tabla nueva: a la segunda ya existe.
      await b.exec(SCHEMA).catch((e) => { if (!['23505', '42P07', '40P01'].includes(e.code)) throw e; return b.exec(SCHEMA); });
      backend = b;
      if (kind === 'pglite' && process.env.VERCEL) console.warn('[db] ⚠️ No hay DATABASE_URL: los datos NO se guardarán. Conecta Neon en Vercel → Storage.');
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

function api(queryFn) {
  return {
    async get(sql, ...p) {
      return (await queryFn(prep(sql), params(p))).rows[0];
    },
    async all(sql, ...p) {
      return (await queryFn(prep(sql), params(p))).rows;
    },
    async run(sql, ...p) {
      const r = await queryFn(prep(sql), params(p));
      return { changes: r.count, lastId: r.rows?.[0]?.id ?? null };
    },
  };
}

const db = {
  kind,
  dataDir,
  ...api(async (text, values) => {
    lastUse = Date.now();
    await init();
    return backend.query(text, values);
  }),
  /** Ejecuta `fn(t)` dentro de una transacción (t tiene get/all/run). */
  async tx(fn) {
    await init();
    return backend.transaction((q) => fn(api(q)));
  },
  init,
  lastUse: () => lastUse,
  /** Lo de después de `at` no cuenta como uso (revisiones propias, que se harían solas una y otra vez). */
  forgetUse(at) { lastUse = Math.min(lastUse, at); },
  async close() {
    const b = backend;
    backend = null;
    ready = null;
    if (b) await b.close();
  },
  /** Pares clave-valor temporales (captchas, bloqueos...). */
  async kvGet(k) {
    const row = await db.get('SELECT v, expires FROM kv WHERE k = ?', k);
    if (!row || (row.expires && row.expires < Date.now())) return null;
    try {
      return JSON.parse(row.v);
    } catch {
      return null;
    }
  },
  async kvSet(k, v, ttlMs) {
    await db.run('INSERT INTO kv (k, v, expires) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, expires = excluded.expires',
      k, JSON.stringify(v), ttlMs ? Date.now() + ttlMs : null);
  },
  async kvDel(k) {
    await db.run('DELETE FROM kv WHERE k = ?', k);
  },
  /** Bloqueo simple entre instancias: true si se ha conseguido (nadie lo tenía o había caducado). */
  async lock(k, ttlMs) {
    const now = Date.now();
    const r = await db.run(`INSERT INTO kv (k, v, expires) VALUES (?, '1', ?)
      ON CONFLICT (k) DO UPDATE SET v = '1', expires = excluded.expires WHERE kv.expires IS NOT NULL AND kv.expires < ?`, k, now + ttlMs, now);
    return r.changes > 0;
  },
  /** Borra datos temporales caducados. */
  async cleanup() {
    const now = Date.now();
    await db.run('DELETE FROM kv WHERE expires IS NOT NULL AND expires < ?', now);
    await db.run('DELETE FROM sessions WHERE expires < ?', now);
    await db.run('DELETE FROM automod_strikes WHERE created_at < ?', now - 31 * 86_400_000);
  },
};

module.exports = db;
module.exports.convert = convert;
