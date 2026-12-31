/**
 * Servidor congelado: durante el cierre de emergencia nadie edita, crea ni borra canales o categorías.
 *
 * Al cerrar, lockdown.js quita ese permiso a los roles. A quien tiene Administrador Discord no deja quitárselo,
 * así que aquí se DESHACE lo que haga: el canal borrado vuelve, el creado se borra y el editado se queda como estaba.
 * El dueño del servidor, ASTRIX y las personas de confianza sí pueden (son quienes arreglan el problema).
 */
const { Routes } = require('discord.js');
const db = require('../../database');

const CREATE = 10;
const UPDATE = 11;
const DELETE = 12;
const OW = new Set([13, 14, 15]); // permisos de un canal: creados, cambiados, quitados
const ACTIONS = new Set([CREATE, UPDATE, DELETE, ...OW]);
// Lo que se puede devolver a como estaba con lo que apunta el registro de auditoría
const KEYS = new Set(['name', 'topic', 'nsfw', 'rate_limit_per_user', 'bitrate', 'user_limit', 'rtc_region', 'video_quality_mode',
  'default_auto_archive_duration', 'default_thread_rate_limit_per_user', 'position', 'parent_id']);
const CATEGORY = 4;

const on = (cfg) => !!cfg?.security?.enabled && cfg.security.lockdownFreeze !== false;
/** Desde cuándo está cerrado el servidor (null si está abierto). */
const lockedAt = async (gid) => (await db.kvGet(`lockdown:${gid}`).catch(() => null))?.guild?.at || null;
const reason = { reason: 'ASTRIX · Servidor congelado por el cierre de emergencia: cambio deshecho' };
const change = (e, key) => (e.changes || []).find((c) => c.key === key);
// Un canal solo admite 2 cambios de nombre cada 10 min: no se espera a que Discord deje, para no frenar lo demás
const quick = (p) => Promise.race([p.then(() => true, () => false), new Promise((r) => { setTimeout(() => r(false), 10_000).unref?.(); })]);

const jobs = new Map(); // servidor → { pending, running }

/** Entradas del registro de auditoría (las manda modWatch, ya sin repetir). */
async function onEntries(client, gid, cfg, entries, { getGuild }) {
  if (!on(cfg)) return 0;
  const mine = entries.filter((e) => ACTIONS.has(e.action_type) && e.user_id && e.target_id);
  if (!mine.length) return 0;
  const at = await lockedAt(gid);
  if (!at) return 0;
  const { snowflakeTime } = require('./logs');
  const guard = require('./guard');
  const guild = await getGuild(gid);
  const who = { ownerId: guild?.ownerId || guild?.owner_id, botId: client.user?.id };
  const list = mine.filter((e) => snowflakeTime(e.id) > at && !guard.trusted(cfg, e.user_id, who));
  if (!list.length) return 0;
  const job = jobs.get(gid) || { pending: [], running: null };
  jobs.set(gid, job);
  job.pending.push(...list);
  if (!job.running) job.running = work(client, gid, cfg, job).catch((e) => console.error('[congelado]', gid, e?.message || e)).finally(() => { jobs.delete(gid); });
  if (process.env.VERCEL) await job.running;
  return list.length;
}

async function work(client, gid, cfg, job) {
  const total = new Map(); // persona → recuento
  while (job.pending.length) {
    // Un instante, para juntar en una sola pasada (y un solo aviso) lo que llega seguido
    await new Promise((r) => setTimeout(r, 700));
    const batch = job.pending.splice(0).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    const count = (uid, k, n = 1) => { const c = total.get(uid) || { created: 0, deleted: 0, edited: 0, failed: 0 }; c[k] += n; total.set(uid, c); };
    const removed = new Set(batch.filter((e) => e.action_type === DELETE).map((e) => e.target_id));
    const made = new Set(batch.filter((e) => e.action_type === CREATE).map((e) => e.target_id));
    // Crear o borrar muchos canales seguidos podría hacer que otro bot de seguridad banee a ASTRIX
    const n = batch.filter((e) => (e.action_type === CREATE && !removed.has(e.target_id)) || (e.action_type === DELETE && !made.has(e.target_id))).length;
    const stop = n ? await require('./botOrder').blocked(client, gid, n) : null;
    if (stop) job.stop = stop;

    await Promise.all([
      ...batch.filter((e) => e.action_type === CREATE && !removed.has(e.target_id)).map(async (e) => {
        count(e.user_id, !stop && (await quick(client.rest.delete(Routes.channel(e.target_id), reason))) ? 'created' : 'failed');
      }),
      ...edits(batch.filter((e) => !removed.has(e.target_id) && !made.has(e.target_id))).map(async (x) => {
        const ok = await quick(undo(client, x));
        for (const uid of x.users) count(uid, ok ? 'edited' : 'failed');
      }),
    ]);

    const gone = batch.filter((e) => e.action_type === DELETE && !made.has(e.target_id));
    if (gone.length) {
      const back = stop ? new Set() : await bringBack(client, gid, gone);
      for (const e of gone) count(e.user_id, back.has(e.target_id) ? 'deleted' : 'failed');
    }
  }
  await tell(client, gid, cfg, total, job.stop);
}

/** Junta los cambios de cada canal: lo que vale es cómo estaba antes del primero. */
function edits(batch) {
  const by = new Map();
  for (const e of batch) {
    const x = by.get(e.target_id) || { ch: e.target_id, body: {}, ow: new Map(), users: new Set() };
    if (e.action_type === UPDATE) {
      for (const c of e.changes || []) if (KEYS.has(c.key) && !(c.key in x.body)) x.body[c.key] = c.old_value ?? null;
    } else if (OW.has(e.action_type) && e.options?.id) {
      x.ow.set(e.options.id, [...(x.ow.get(e.options.id) || []), e]);
    }
    if (!Object.keys(x.body).length && !x.ow.size) continue;
    x.users.add(e.user_id);
    by.set(e.target_id, x);
  }
  return [...by.values()];
}

async function undo(client, { ch, body, ow }) {
  if (ow.size) {
    const now = (await client.rest.get(Routes.channel(ch))).permission_overwrites || [];
    for (const [id, list] of ow) {
      const cur = now.find((o) => o.id === id);
      let state = cur ? { type: Number(cur.type), allow: String(cur.allow), deny: String(cur.deny) } : null;
      // Del último cambio al primero, para acabar en lo que había al principio
      for (const e of [...list].reverse()) {
        if (e.action_type === 13) { state = null; continue; }
        state = state || { type: Number(e.options.type ?? 0), allow: '0', deny: '0' };
        for (const k of ['allow', 'deny']) { const c = change(e, k); if (c) state[k] = String(c.old_value ?? '0'); }
      }
      if (state) await client.rest.put(Routes.channelPermission(ch, id), { body: state, ...reason });
      else if (cur) await client.rest.delete(Routes.channelPermission(ch, id), reason);
    }
  }
  if (Object.keys(body).length) await client.rest.patch(Routes.channel(ch), { body, ...reason });
}

/** Vuelve a crear los canales borrados: de la copia de seguridad o, si son nuevos, de lo que apunta Discord al borrarlos. */
async function bringBack(client, gid, gone) {
  const backup = require('./backup');
  const ids = new Set(gone.map((e) => e.target_id));
  for (let i = 0; i < (process.env.VERCEL ? 2 : 20); i++) {
    try {
      const r = await backup.restoreDeleted(client, gid, ids, { ms: process.env.VERCEL ? 20_000 : 60_000 });
      if (!r.left) break;
    } catch (err) {
      if (!/Ya se está recuperando/.test(err?.message || '')) throw err;
      await new Promise((r) => setTimeout(r, 2000)); // el antinuke está recuperando a la vez
    }
  }
  const map = (await db.kvGet(backup.mapKey(gid)))?.map || {};
  const live = new Set((await client.rest.get(Routes.guildChannels(gid))).map((c) => c.id));
  const back = new Set([...ids].filter((id) => live.has(id) || live.has(map[id])));
  const fresh = {};
  const created = [];
  // Categorías primero
  for (const e of gone.filter((x) => !back.has(x.target_id)).sort((a, b) => (change(b, 'type')?.old_value === CATEGORY) - (change(a, 'type')?.old_value === CATEGORY))) {
    const name = change(e, 'name')?.old_value;
    if (!name) continue;
    const body = { name, type: Number(change(e, 'type')?.old_value ?? 0) };
    for (const k of ['topic', 'nsfw', 'rate_limit_per_user', 'user_limit', 'position']) { const v = change(e, k)?.old_value; if (v !== undefined && v !== null) body[k] = v; }
    const ow = change(e, 'permission_overwrites')?.old_value;
    if (Array.isArray(ow)) body.permission_overwrites = ow.map((o) => ({ id: o.id, type: Number(o.type), allow: String(o.allow ?? '0'), deny: String(o.deny ?? '0') }));
    const c = await client.rest.post(Routes.guildChannels(gid), { body, ...reason }).catch(() => null);
    if (c) { back.add(e.target_id); fresh[e.target_id] = c.id; created.push({ ...c, permission_overwrites: c.permission_overwrites || body.permission_overwrites || [] }); }
  }
  if (created.length) {
    await db.kvSet(backup.mapKey(gid), { map: { ...map, ...fresh } }, 365 * 86_400_000);
    await backup.remapConfig(gid, fresh).catch(() => {});
  }
  return back;
}

async function tell(client, gid, cfg, total, stop = null) {
  const guard = require('./guard');
  for (const [uid, c] of total) {
    const done = c.created + c.deleted + c.edited;
    if (!done && !c.failed) continue;
    await guard.alert(client, cfg, {
      gid,
      uid,
      kind: 'serverGuard',
      acts: ['ban', 'kick', 'trust'],
      title: '🧊 Cambio deshecho: el servidor está cerrado',
      head: guard.head('SERVIDOR CONGELADO', `ID ${uid}`, c.failed ? `${done} DESHECHOS · ${c.failed} SIN PODER` : `${done} CAMBIO(S) DESHECHOS`, !c.failed),
      lines: [
        `<@${uid}> ha tocado canales con el **cierre de emergencia** puesto.`,
        '',
        c.deleted ? `➜ ♻️ **Borrados que han vuelto:** ${c.deleted}` : null,
        c.created ? `➜ 🗑️ **Creados que he borrado:** ${c.created}` : null,
        c.edited ? `➜ ↩️ **Editados que he dejado como estaban:** ${c.edited}` : null,
        c.failed && stop ? `➜ 🛑 **Sin deshacer:** ${c.failed}. ${stop}` : c.failed ? `➜ ❌ **Sin poder deshacer:** ${c.failed}. Mira que ASTRIX tenga Administrador y su rol arriba del todo.` : null,
        c.deleted ? '💬 Los mensajes de un canal borrado no se pueden recuperar.' : null,
        '🔓 Para volver a tocar canales hay que abrir el servidor: `/desbloqueo servidor`.',
      ],
    });
  }
}

module.exports = { edits, undo, onEntries, on, lockedAt, ACTIONS };
