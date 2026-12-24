/**
 * Bienvenidas y despedidas SIN conexión permanente (modo Vercel).
 *
 * Discord solo avisa de entradas y salidas por la conexión permanente (gateway), que Vercel no puede tener.
 * En su lugar, un aviso externo gratuito (cron-job.org) llama a /api/cron cada minuto y aquí:
 *   1. Se descarga la lista de miembros de cada servidor (necesita el intent «Server Members»).
 *   2. Se compara con la lista de la revisión anterior, que se guarda EN MEMORIA.
 *   3. A los nuevos se les da la bienvenida (y roles automáticos / blacklist); a los que faltan, la despedida.
 *
 * Por qué en memoria y no en la base de datos:
 *   La base de datos gratuita (Neon) se duerme a los 5 minutos sin uso y tiene horas de cálculo limitadas
 *   al mes. Si cada minuto se consultara, nunca dormiría y se acabarían las horas (el bot dejaría de ir).
 *   Así, en una revisión normal NO se toca la base de datos: solo cuando de verdad entra o sale alguien.
 *
 * Vercel puede usar una instancia NUEVA (memoria vacía) en cualquier aviso. Para que no se pierda nada:
 *  - Entradas: no hace falta la lista anterior. Discord dice cuándo entró cada miembro (joined_at): a quien
 *    entró hace menos de 10 min y aún no se ha saludado (reclamo en la base de datos) se le da la bienvenida.
 *  - Salidas: la última lista también se guarda en la base de datos, pero SOLO cuando cambia (alguien entra
 *    o sale) o cuando no hay ninguna. Una instancia nueva la lee una vez y así detecta quién se ha ido.
 *
 * Seguridad:
 *  - Nunca se saluda a gente antigua (solo a quien entró hace menos de 10 min) ni se despide a partir de
 *    una lista de hace más de 30 min.
 *  - Cada bienvenida/despedida se «reclama» en la base de datos antes de enviarse: aunque Vercel use dos
 *    instancias a la vez, nunca sale dos veces.
 *  - Si la lista llega vacía o falla la descarga, no se hace nada.
 *  - Si de golpe faltan muchos (caída de Discord, purga...), no se mandan despedidas en masa.
 *  - Si la pieza 24/7 (gateway) está encendida, ella manda los mensajes y aquí no se envía nada.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const { loadConfig } = require('../../config');
const welcome = require('./welcome');
const logs = require('./logs');

const STALE_MS = 3 * 60_000; // lista anterior válida solo si es de hace menos de 3 min
const RECENT_JOIN_MS = 10 * 60_000; // bienvenida solo a quien entró hace poco
const GROUP_FROM = 10; // a partir de aquí se saluda en grupo
const QUEUE_MS = 6 * 3_600_000; // cola de gente por atender
const BUDGET_MS = 32_000; // tiempo por revisión (Vercel corta a los 60 s): lo que falte sigue en la siguiente
const MAX_LEAVES_PER_TICK = 30;
const CLAIM_MS = 7 * 86_400_000;
const PERSIST_EVERY_MS = 60 * 60_000; // estado para el panel: como mucho una vez por hora (o cuando hay movimiento)
const TASKS_EVERY_MS = 60 * 60_000; // tareas programadas (sorteos, sanciones...): una vez por hora
const ACTIVE_WINDOW_MS = 75 * 60_000;
const link = require('./link');

const SNAP_MAX_AGE_MS = 30 * 60_000; // lista guardada en la base de datos: válida para despedidas 30 min
const statusKey = (gid) => `memberwatch:status:${gid}`;
const snapKey = (gid) => `memberwatch:snap:${gid}`;

// Estado en memoria de esta instancia
const busyGuilds = new Set(); // servidores con gente en cola (de la bienvenida o del antirraid)
const roleMemo = new Map(); // guildId → última lista completa descargada
const snapshots = new Map(); // guildId → { at, members: Map(id → joined_at) }
const lastStatus = new Map(); // guildId → estado (para el panel)
let lastTick = 0;
let lastPersist = 0;
let lastTasks = 0;
let guildList = { at: 0, list: [] };

/** ¿Hay algo que hacer cuando alguien entra o sale? */
function needsWatch(cfg) {
  return !!(
    (cfg.welcome?.enabled && cfg.welcome?.channel)
    || (cfg.goodbye?.enabled && cfg.goodbye?.channel)
    || cfg.welcome?.autoRoles?.length
    || (cfg.verification?.enabled && cfg.verification?.unverifiedRole)
    || logs.wants(cfg, 'members')
    || require('./guard').wantsJoins(cfg)
  );
}

/** Roles de alguien según la última lista (de hace menos de 2 min) o null si no se sabe. */
function rolesOf(gid, uid) {
  const m = roleMemo.get(gid);
  return m && Date.now() - m.at < 2 * 60_000 ? m.members.get(uid)?.roles || null : null;
}

/** Descarga todos los miembros por REST. Devuelve un Map id → datos de Discord. */
async function fetchMembers(client, guildId) {
  const out = new Map();
  let after = '0';
  for (let page = 0; page < 50; page++) {
    const list = await client.rest.get(Routes.guildMembers(guildId), { query: new URLSearchParams({ limit: '1000', after }) });
    for (const m of list) out.set(m.user.id, m);
    if (list.length < 1000) break;
    after = list[list.length - 1].user.id;
  }
  return out;
}

/** Si el bot 24 h está encendido, él se encarga de las entradas y salidas. */
const companionAlive = () => link.alive().catch(() => false);

function remember(guildId, status) {
  const s = { ...status, at: Date.now() };
  lastStatus.set(guildId, s);
  return s;
}

async function persistStatus(guildIds) {
  const now = Date.now();
  await db.kvSet('memberwatch:last', now, 30 * 86_400_000).catch(() => {});
  for (const gid of guildIds) {
    const s = lastStatus.get(gid);
    if (s) await db.kvSet(statusKey(gid), s, 7 * 86_400_000).catch(() => {});
  }
  lastPersist = now;
}

// ───────────────────────── Cola de entradas ─────────────────────────
const queueKey = (gid) => `mw:queue:${gid}`;

/** Cambia la cola con un bloqueo corto, por si hay dos instancias a la vez. */
async function editQueue(gid, fn) {
  const lock = `mw:queuelock:${gid}`;
  let mine = false;
  for (let i = 0; i < 30 && !mine; i++) {
    mine = await db.lock(lock, 5000);
    if (!mine) await new Promise((r) => { setTimeout(r, 100); });
  }
  try {
    const list = (await db.kvGet(queueKey(gid)))?.list || [];
    const next = fn(list);
    if (next.length) await db.kvSet(queueKey(gid), { list: next }, QUEUE_MS);
    else if (list.length) await db.kvDel(queueKey(gid));
    return next;
  } finally {
    if (mine) await db.kvDel(lock).catch(() => {});
  }
}
const hasQueue = async (gid) => !!(await db.kvGet(queueKey(gid)).catch(() => null)) || require('./guard').raidPending(gid);

async function queueAdd(gid, items) {
  if (!items.length) return;
  await editQueue(gid, (list) => {
    const seen = new Set(list.map((x) => `${x.id}:${x.j}`));
    const ids = new Set(list.map((x) => x.id));
    return [...list, ...items.filter((x) => (x.j ? !seen.has(`${x.id}:${x.j}`) : !ids.has(x.id)))];
  });
}

/**
 * Atiende la cola por orden: lista negra y roles a todos, y luego la bienvenida (en grupo si son muchos).
 * Discord solo deja unos pocos cambios de rol por segundo: lo que no dé tiempo sigue en la próxima revisión.
 */
async function drainQueue(client, gid, { current, skip, hydrateGuild, deadline }) {
  const all = (await db.kvGet(queueKey(gid)).catch(() => null))?.list || [];
  if (!all.length) return { done: 0, pending: 0 };
  // Solo una instancia atiende la cola cada vez
  if (!(await db.lock(`mw:work:${gid}`, 58_000))) return { done: 0, pending: all.length };
  const finished = new Set();
  const passed = [];
  try {
    const guild = await hydrateGuild(gid, { force: true });
    if (!guild) return { done: 0, pending: all.length };
    guild.memberCount = current.size;
    const many = all.length > GROUP_FROM;
    for (const x of all) {
      if (Date.now() > deadline) break;
      const k = `${x.id}:${x.j}`;
      const raw = current.get(x.id);
      // Se ha ido, ha vuelto a entrar (tiene otra entrada en la cola) o es del raid
      if (!raw || (x.j && (raw.joined_at || '') !== x.j) || skip.has(x.id)) { finished.add(k); continue; }
      if (await db.lock(`mw:in:${gid}:${x.id}:${raw.joined_at || ''}`, CLAIM_MS)) {
        const member = guild.members._add(raw);
        const okay = await welcome.admit(member).catch((e) => { console.error('[entrada]', e?.message || e); return false; });
        if (!many) {
          await logs.onJoin(client, gid, raw).catch(() => {});
          if (okay) await welcome.greet(member).catch((e) => console.error('[entrada]', e?.message || e));
        }
        passed.push({ raw, okay });
      }
      finished.add(k);
    }
    if (many && passed.length) {
      await logs.onJoinMany(client, gid, passed.map((p) => p.raw)).catch(() => {});
      await welcome.greetMany(guild, passed.filter((p) => p.okay).map((p) => p.raw.user.id)).catch((e) => console.error('[entrada]', e?.message || e));
    }
  } finally {
    await db.kvDel(`mw:work:${gid}`).catch(() => {});
  }
  const rest = await editQueue(gid, (list) => list.filter((x) => !finished.has(`${x.id}:${x.j}`)));
  return { done: passed.filter((p) => p.okay).length, pending: rest.length };
}

/**
 * Revisa un servidor. Devuelve un resumen { joined, left, ... } o { baseline } o { skipped: motivo }.
 * Solo usa la base de datos si alguien ha entrado o salido.
 */
async function watchGuild(client, guildId, { hydrateGuild, now = Date.now(), handledUntil = 0, deadline = Date.now() + BUDGET_MS } = {}) {
  let current;
  try {
    current = await fetchMembers(client, guildId);
  } catch (err) {
    const intent = err?.code === 50001 || err?.status === 403;
    remember(guildId, { ok: false, reason: intent ? 'intent' : 'error', message: String(err?.message || err).slice(0, 200) });
    return { skipped: intent ? 'sin-intent' : 'error' };
  }
  if (!current.size) {
    remember(guildId, { ok: false, reason: 'vacia' });
    return { skipped: 'lista-vacia' };
  }

  roleMemo.set(guildId, { at: now, members: current });
  const ids = new Map([...current].map(([id, m]) => [id, m.joined_at || '']));
  // Lista anterior: la de la memoria si es reciente; si no (instancia nueva), la guardada en la base de datos
  let prev = snapshots.get(guildId);
  let prevFrom = 'memoria';
  if (!prev || now - prev.at > STALE_MS) {
    prev = null;
    const saved = await db.kvGet(snapKey(guildId)).catch(() => null);
    if (saved?.m && now - Number(saved.at) < SNAP_MAX_AGE_MS) {
      prev = { at: Number(saved.at), members: new Map(Object.entries(saved.m)) };
      prevFrom = 'base de datos';
    }
  }
  // Hasta «handledUntil» se encargaba el bot 24 h: una lista de antes no sirve para decir quién se ha ido
  if (prev && prev.at < handledUntil) prev = null;
  // La lista nueva se da por buena solo cuando ya se ha atendido a quien entró o salió
  const keep = () => snapshots.set(guildId, { at: now, members: ids });

  // Entradas: quien entró hace menos de 10 min y no estaba en la lista anterior (o no hay lista)
  const joined = [...current.values()]
    .filter((m) => m.joined_at && now - Date.parse(m.joined_at) < RECENT_JOIN_MS && Date.parse(m.joined_at) > handledUntil && !(prev && prev.members.has(m.user.id)))
    .map((m) => m.user.id);
  const left = prev ? [...prev.members.keys()].filter((id) => !current.has(id)) : [];
  const saveSnap = () => { keep(); return db.kvSet(snapKey(guildId), { at: now, m: Object.fromEntries(ids) }, 7 * 86_400_000).catch(() => {}); };
  // Queda gente en cola de una revisión anterior (una instancia nueva lo mira en la base de datos)
  const waiting = busyGuilds.has(guildId) || (prevFrom === 'base de datos' && await hasQueue(guildId));
  if (!joined.length && !left.length && !waiting) {
    if (!prev) {
      // Primera lista (no había ninguna): se guarda para poder detectar salidas desde otra instancia
      await saveSnap();
      remember(guildId, { ok: true, members: current.size, baseline: true });
      return { baseline: true, members: current.size };
    }
    keep();
    remember(guildId, { ok: true, members: current.size });
    return { joined: 0, left: 0, members: current.size };
  }

  // ── Ha entrado o salido alguien: a partir de aquí sí se usa la base de datos ──
  const cfg = await loadConfig(guildId, 60_000);
  if (!needsWatch(cfg)) {
    await saveSnap();
    remember(guildId, { ok: true, members: current.size, idle: true });
    return { skipped: 'sin-modulos', members: current.size };
  }
  if (await companionAlive()) {
    await saveSnap();
    remember(guildId, { ok: true, members: current.size, companion: true });
    return { silent: true, members: current.size };
  }

  const massLeave = left.length > Math.max(MAX_LEAVES_PER_TICK, prev.members.size * 0.2);
  const allRecent = joined
    .map((id) => current.get(id))
    .sort((a, b) => Date.parse(a.joined_at || 0) - Date.parse(b.joined_at || 0));
  // Seguridad (antirraid, edad de la cuenta): a quien se expulsa no se le da la bienvenida
  const guard = require('./guard');
  // Se apuntan antes de nada: aunque la revisión se corte a medias, nadie se queda sin su rol
  await queueAdd(guildId, allRecent.map((m) => ({ id: m.user.id, j: m.joined_at || '' })));
  const kicked = guard.wantsJoins(cfg)
    ? await guard.onJoins(client, guildId, cfg, allRecent, { now, allMembers: current, deadline }).catch((e) => { console.error('[seguridad] entradas', e?.message || e); return new Set(); })
    : new Set();
  const raidOut = await guard.raidOut(guildId);
  if (left.length) for (let i = left.length - 1; i >= 0; i--) if (raidOut.has(left[i])) left.splice(i, 1); // a los del raid no se les despide

  let welcomed = 0;
  let farewelled = 0;
  const leftUsers = new Map();
  // Registros de entradas y salidas (cada una se apunta una sola vez aunque haya dos instancias)
  if (logs.wants(cfg, 'members')) {
    if (!massLeave) {
      for (const id of left.slice(0, MAX_LEAVES_PER_TICK)) {
        if (!(await db.lock(`log:out:${guildId}:${id}:${prev.members.get(id) || ''}`, CLAIM_MS))) continue;
        const user = await client.rest.get(Routes.user(id)).catch(() => null);
        if (!user) continue;
        leftUsers.set(id, user);
        await logs.onLeave(client, guildId, user, prev.members.get(id) || null).catch(() => {});
      }
    }
  }
  const drained = await drainQueue(client, guildId, { current, skip: new Set([...kicked, ...raidOut]), hydrateGuild, deadline });
  welcomed = drained.done;
  if (left.length && !massLeave) {
    const guild = await hydrateGuild(guildId, { force: true });
    if (!guild) return { skipped: 'sin-servidor' };
    guild.memberCount = current.size;

    if (!massLeave) {
      for (const id of left.slice(0, MAX_LEAVES_PER_TICK)) {
        if (!(await db.lock(`mw:out:${guildId}:${id}:${prev.members.get(id) || ''}`, CLAIM_MS))) continue;
        const user = leftUsers.get(id) || await client.rest.get(Routes.user(id)).catch(() => null);
        if (!user) continue;
        const member = guild.members._add({ user, roles: [], joined_at: null, deaf: false, mute: false, flags: 0 }, false);
        await welcome.onMemberLeave(member).then(() => { farewelled++; }).catch((e) => console.error('[salida]', e?.message || e));
      }
    }
  }
  if (drained.pending || await guard.raidPending(guildId)) busyGuilds.add(guildId); else busyGuilds.delete(guildId);
  remember(guildId, { ok: true, members: current.size, pending: drained.pending || undefined, joined: joined.length, left: left.length, welcomed, farewelled, massLeave, prevFrom });
  await saveSnap();
  await persistStatus([guildId]);
  return { joined: welcomed, left: farewelled, members: current.size, massLeave, event: true, ...(drained.pending ? { pending: drained.pending } : {}) };
}

/**
 * Revisión de todos los servidores (la llama /api/cron cada minuto).
 * `runTasks` se ejecuta como mucho una vez por hora para no despertar la base de datos a cada rato.
 */
async function watchAll(client, { listBotGuilds, hydrateGuild, runTasks, handledUntil = 0, maxGuilds = 25 } = {}) {
  const now = Date.now();
  const frequent = lastTick && now - lastTick < STALE_MS; // ¿hay un aviso cada minuto de verdad?
  lastTick = now;

  if (now - guildList.at > 10 * 60_000 || !guildList.list.length) guildList = { at: now, list: await listBotGuilds() };
  const deadline = Date.now() + BUDGET_MS; // entre todos los servidores
  const out = {};
  for (const g of guildList.list.slice(0, maxGuilds)) {
    out[g.id] = await watchGuild(client, g.id, { hydrateGuild, now, deadline, handledUntil }).catch((e) => {
      console.error('[vigía miembros]', g.id, e?.message || e);
      return { skipped: 'error' };
    });
  }

  let tasks = false;
  if (runTasks && now - lastTasks > TASKS_EVERY_MS) {
    lastTasks = now;
    tasks = await runTasks().catch((e) => { console.error('[tareas]', e?.message || e); return false; });
  }
  // Estado para el panel: solo si el aviso es de cada minuto, y como mucho una vez por hora
  // (o aprovechando que la base de datos ya está despierta por las tareas)
  if (frequent && (tasks || now - lastPersist > PERSIST_EVERY_MS)) await persistStatus(Object.keys(out));
  return { ran: true, tasks, guilds: out };
}

/** Estado para el panel: ¿llega el aviso cada minuto? ¿funciona en este servidor? */
async function watchStatus(guildId) {
  const [last, stored, companion] = await Promise.all([
    db.kvGet('memberwatch:last').catch(() => null),
    guildId ? db.kvGet(statusKey(guildId)).catch(() => null) : null,
    companionAlive(),
  ]);
  const memo = guildId ? lastStatus.get(guildId) : null;
  const tick = Math.max(Number(last) || 0, lastTick && Date.now() - lastTick < STALE_MS ? lastTick : 0);
  const guild = memo && (!stored || memo.at >= stored.at) ? memo : stored;
  return {
    companion,
    lastTick: tick || null,
    active: !!tick && Date.now() - tick < ACTIVE_WINDOW_MS,
    guild,
  };
}

/** Solo para pruebas: olvida lo que hay en memoria (como si Vercel arrancara una instancia nueva). */
function _reset() {
  busyGuilds.clear();
  roleMemo.clear();
  snapshots.clear();
  lastStatus.clear();
  lastTick = 0;
  lastPersist = 0;
  lastTasks = 0;
  guildList = { at: 0, list: [] };
}

module.exports = { queueAdd, rolesOf, watchGuild, watchAll, watchStatus, needsWatch, persistStatus, companionAlive, _reset };
