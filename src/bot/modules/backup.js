/**
 * Copia de seguridad del servidor: canales, categorías, roles y permisos.
 *
 *  - Se guarda sola cada 12 h (dos lecturas a Discord y una escritura, comprimida) y a mano desde el panel.
 *  - Recuperar NUNCA borra ni cambia nada: solo vuelve a crear los canales y roles que ya no están (y les devuelve su acceso).
 *  - Tras un antinuke se recupera solo lo que haya borrado el atacante (guard.js).
 *  - Los canales y roles nuevos tienen otro ID: la configuración del bot se actualiza para que siga funcionando.
 *
 * No se puede recuperar lo que Discord ya no guarda: los mensajes y quién tenía cada rol borrado.
 */
const zlib = require('zlib');
const { Routes } = require('discord.js');
const db = require('../../database');

const EVERY_MS = 12 * 3_600_000;
const AUTO_TTL = 90 * 86_400_000;
const MANUAL_TTL = 365 * 86_400_000;
const KEEP = { auto: 4, manual: 3, safe: 2, wipe: 2, wiperoles: 2 }; // las de antes de eliminar todos los canales o todos los roles
const PER_RUN = 5; // servidores por pasada, de uno en uno
const listKey = (gid) => `backup:${gid}`;
const dataKey = (gid, id) => `backup:${gid}:${id}`;
const mapKey = (gid) => `backup:map:${gid}`;
const lockKey = (gid) => `backup:lock:${gid}`;
const DUE = 'backup:due';

const TEXT = 0;
const VOICE = 2;
const CATEGORY = 4;
const errText = (e) => (e?.code === 50013 || e?.status === 403 ? 'al bot le falta permiso (Gestionar canales y Gestionar roles, con su rol arriba)' : String(e?.message || e).slice(0, 100));
const pack = (o) => zlib.gzipSync(JSON.stringify(o)).toString('base64');
const unpack = (s) => JSON.parse(zlib.gunzipSync(Buffer.from(s, 'base64')).toString());
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));

const ROLE_KEYS = ['id', 'name', 'permissions', 'color', 'hoist', 'mentionable', 'position', 'managed', 'unicode_emoji'];
const CHANNEL_KEYS = ['id', 'name', 'type', 'parent_id', 'position', 'topic', 'nsfw', 'rate_limit_per_user', 'bitrate', 'user_limit', 'rtc_region',
  'default_auto_archive_duration', 'default_thread_rate_limit_per_user', 'available_tags', 'default_reaction_emoji', 'default_sort_order', 'default_forum_layout', 'flags'];

async function live(client, gid) {
  const [channels, roles] = await Promise.all([client.rest.get(Routes.guildChannels(gid)), client.rest.get(Routes.guildRoles(gid))]);
  return { channels: channels.filter((c) => !c.thread_metadata), roles };
}

const list = async (gid) => (await db.kvGet(listKey(gid)))?.list || [];
const saveList = (gid, l) => (l.length ? db.kvSet(listKey(gid), { list: l }, MANUAL_TTL) : db.kvDel(listKey(gid)));

/** Con el servidor cerrado los permisos no son los de siempre: esa copia saldría mal. */
async function isLocked(gid) {
  return !!(await db.kvGet(`lockdown:${gid}`))?.guild;
}

/** Guarda una copia. `by` = quién la pide (null = automática). */
async function take(client, gid, { by = null, now = Date.now(), kind = by ? 'manual' : 'auto' } = {}) {
  if (await isLocked(gid)) {
    if (by) throw new Error('El servidor está cerrado: los permisos no son los normales. Ábrelo y haz la copia después.');
    return { skipped: 'cerrado' };
  }
  const { channels, roles } = await live(client, gid);
  const data = {
    roles: roles.map((r) => pick(r, ROLE_KEYS)),
    channels: channels.map((c) => ({ ...pick(c, CHANNEL_KEYS), ow: (c.permission_overwrites || []).map((o) => [o.id, o.type, String(o.allow), String(o.deny)]) })),
  };
  const meta = { id: now.toString(36), at: now, kind, by, channels: channels.length, roles: Math.max(0, roles.length - 1) };
  let cur = await list(gid);
  // Si de golpe falta mucho (algo ha pasado), la copia anterior se aparta para que no se pierda al rotar
  const last = cur[0];
  if (last && last.kind === 'auto' && (meta.channels < last.channels * 0.7 || meta.roles < last.roles * 0.7)) last.kind = 'safe';
  await db.kvSet(dataKey(gid, meta.id), { z: pack(data) }, by ? MANUAL_TTL : AUTO_TTL);
  cur = [meta, ...cur];
  // De las de antes de vaciar el servidor, la más completa se queda siempre: parar y volver a empezar hace copias cada vez más pequeñas
  const top = (kind, n) => cur.filter((x) => x.kind === kind).reduce((m, x) => (!m || x[n] > m[n] ? x : m), null);
  const best = [top('wipe', 'channels'), top('wiperoles', 'roles')];
  const seen = {};
  const drop = [];
  const keep = cur.filter((x) => { seen[x.kind] = (seen[x.kind] || 0) + 1; if (best.includes(x) || seen[x.kind] <= KEEP[x.kind]) return true; drop.push(x); return false; });
  await saveList(gid, keep);
  for (const x of drop) await db.kvDel(dataKey(gid, x.id));
  return meta;
}

async function load(gid, id) {
  const row = await db.kvGet(dataKey(gid, id));
  if (!row?.z) throw new Error('Esa copia ya no existe.');
  return unpack(row.z);
}

async function remove(gid, id) {
  const cur = await list(gid);
  await saveList(gid, cur.filter((x) => x.id !== id));
  await db.kvDel(dataKey(gid, id));
}

/**
 * Qué falta ahora respecto a la copia. Cada ID antiguo se resuelve a uno que exista: el mismo, el que se creó
 * en una recuperación anterior, o uno nuevo con el mismo nombre (lo ha rehecho alguien a mano).
 * `gone`: lo borrado en un ataque no se empareja por nombre, porque el gemelo puede haberlo creado el atacante.
 */
function plan(snap, cur, map, gid, gone = null) {
  const res = { roles: new Map(), channels: new Map() };
  const match = (kind, olds, news, same) => {
    const ids = new Set(news.map((x) => x.id));
    const known = new Set(olds.map((x) => x.id));
    const free = news.filter((x) => !known.has(x.id));
    const used = new Set();
    for (const o of olds) if (!ids.has(o.id) && ids.has(map[o.id])) used.add(map[o.id]);
    const missing = [];
    for (const o of olds) {
      if (ids.has(o.id)) { res[kind].set(o.id, o.id); continue; }
      if (ids.has(map[o.id])) { res[kind].set(o.id, map[o.id]); continue; }
      const twin = !gone?.has(o.id) && free.find((x) => !used.has(x.id) && same(o, x));
      if (twin) { used.add(twin.id); res[kind].set(o.id, twin.id); } else missing.push(o);
    }
    return missing;
  };
  const roles = match('roles', snap.roles.filter((r) => !r.managed && r.id !== gid), cur.roles.filter((r) => !r.managed && r.id !== gid), (a, b) => a.name === b.name);
  for (const r of cur.roles) res.roles.set(r.id, r.id);
  const channels = match('channels', snap.channels, cur.channels, (a, b) => a.name === b.name && a.type === b.type);
  return { ...res, missing: { roles, channels } };
}

/**
 * Al borrar un rol, Discord lo quita también de los canales: el que se vuelve a crear no entraría en ninguno.
 * Devuelve, por canal que sigue en pie, los permisos de los roles recuperados que faltan. Lo que haya ahora no se cambia.
 */
function lostAccess(snap, now, p, want = () => true) {
  const cur = new Map(now.map((c) => [c.id, c]));
  const out = [];
  for (const c of snap.channels) {
    const ch = cur.get(p.channels.get(c.id));
    if (!ch) continue;
    const has = new Set((ch.permission_overwrites || []).map((o) => o.id));
    const add = (c.ow || []).filter(([oid, type]) => type === 0 && p.roles.has(oid) && p.roles.get(oid) !== oid && !has.has(p.roles.get(oid)) && want({ id: oid }))
      .map(([oid, type, allow, deny]) => ({ id: p.roles.get(oid), type, allow, deny }));
    if (add.length) out.push({ ch, add });
  }
  return out;
}

async function diff(client, gid, id) {
  const [snap, cur, m] = await Promise.all([load(gid, id), live(client, gid), db.kvGet(mapKey(gid))]);
  const p = plan(snap, cur, m?.map || {}, gid);
  const parent = new Map(snap.channels.filter((c) => c.type === CATEGORY).map((c) => [c.id, c.name]));
  return {
    access: lostAccess(snap, cur.channels, p).length,
    roles: p.missing.roles.sort((a, b) => b.position - a.position).map((r) => ({ name: r.name, color: r.color || 0 })),
    channels: p.missing.channels.map((c) => ({ name: c.name, type: c.type, parent: parent.get(c.parent_id) || null })),
  };
}

/** Los IDs nuevos se ponen en la configuración del bot (canal de bienvenida, roles de staff…). */
async function remapConfig(gid, map) {
  const ids = Object.keys(map);
  if (!ids.length) return 0;
  const { loadConfig, setModule } = require('../../config');
  const cfg = await loadConfig(gid);
  let n = 0;
  for (const [key, mod] of Object.entries(cfg)) {
    if (!mod || typeof mod !== 'object') continue;
    const text = JSON.stringify(mod);
    const next = text.replace(/\d{16,21}/g, (x) => (Object.hasOwn(map, x) ? map[x] : x));
    if (next === text) continue;
    await setModule(gid, key, JSON.parse(next));
    n++;
  }
  return n;
}

/**
 * Vuelve a crear lo que falta. `only` (Set de IDs) limita a lo que se ha borrado en un ataque.
 * Si se acaba el tiempo devuelve `left` y se puede seguir: lo ya creado no se repite.
 */
async function restore(client, gid, id, { only = null, by = null, ms = 40_000, more = false, auto = false } = {}) {
  // `auto`: tras un ataque; quien llama ya ha mirado si es seguro (botOrder.blocked)
  if (!auto) await require('./botOrder').ensure(client, gid, { fresh: !more });
  if (!(await db.lock(lockKey(gid), 120_000))) throw new Error('Ya se está recuperando este servidor. Espera un momento.');
  try {
    const until = Date.now() + ms;
    const [snap, cur, saved] = await Promise.all([load(gid, id), live(client, gid), db.kvGet(mapKey(gid))]);
    const map = { ...(saved?.map || {}) };
    const p = plan(snap, cur, map, gid, only);
    const want = (x) => !only || only.has(x.id);
    const reason = `ASTRIX · Copia de seguridad${by ? ` (${by})` : ''}`.slice(0, 400);
    const out = { roles: 0, channels: 0, failed: [], left: 0, noPerms: [], created: [], config: 0, access: 0 };
    const fresh = {};
    const done = (old, now, kind) => { map[old] = now; fresh[old] = now; p[kind].set(old, now); out[kind]++; };

    // 1) Roles, de abajo arriba. Si Discord ha llegado a su tope de roles (hasta 48 h de espera), no se espera: los canales van igual
    const { restFor, waitOf, LONG } = require('./templates');
    const roleRest = restFor(client, 3);
    const newRoles = [];
    let capped = 0;
    let lost = 0;
    const makeRole = async (body) => {
      for (;;) {
        try { return await roleRest.post(Routes.guildRoles(gid), { body, reason }); } catch (err) {
          const wait = waitOf(err);
          if (!wait) throw err;
          if (wait > LONG) capped = Date.now() + wait;
          if (capped || Date.now() + wait > until) throw err;
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    };
    for (const r of p.missing.roles.filter(want).sort((a, b) => a.position - b.position)) {
      if (capped) { lost++; continue; }
      if (Date.now() > until) { out.left++; continue; }
      const body = { name: r.name, permissions: String(r.permissions || 0), color: r.color || 0, hoist: !!r.hoist, mentionable: !!r.mentionable };
      try {
        let made;
        try {
          made = await makeRole(body);
        } catch (err) {
          if (err?.code !== 50013) throw err;
          // Tenía permisos que el bot no tiene: se crea igual, sin permisos, y se dice
          made = await makeRole({ ...body, permissions: '0' });
          out.noPerms.push(r.name);
        }
        done(r.id, made.id, 'roles');
        newRoles.push(made.id);
      } catch (err) { if (capped) lost++; else if (waitOf(err)) out.left++; else out.failed.push(`@${r.name}: ${errText(err)}`); }
    }
    if (lost) out.failed.push(`${lost} ${lost === 1 ? 'rol' : 'roles'}: Discord no deja crear más en este servidor hasta dentro de unas ${Math.max(1, Math.round((capped - Date.now()) / 3_600_000))} h. Vuelve a recuperar entonces`);
    if (newRoles.length) {
      // En su orden respecto a los que hay ahora: las posiciones de la copia ya no valen si faltan roles o ASTRIX se ha movido
      const templates = require('./templates');
      const order = [...snap.roles].sort((a, b) => b.position - a.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1)).map((r) => ({ key: r.id }));
      const job = { roles: Object.fromEntries(p.roles), added: newRoles, failed: out.failed };
      await templates.botPerms(client, gid, cur.roles).then((bot) => templates.placeRoles(client.rest, client, gid, { roles: order }, job, bot, reason)).catch((e) => out.failed.push(`Orden de los roles: ${errText(e)}`));
    }

    // 2) Categorías primero y después el resto, en su orden y con sus permisos
    const chans = p.missing.channels.filter(want).sort((a, b) => (b.type === CATEGORY) - (a.type === CATEGORY) || a.position - b.position);
    for (const c of chans) {
      if (Date.now() > until) { out.left++; continue; }
      const ow = (c.ow || []).map(([oid, type, allow, deny]) => ({ id: type === 0 ? p.roles.get(oid) : oid, type, allow, deny })).filter((o) => o.id);
      const { id: _id, ow: _ow, flags: _flags, available_tags: tags, parent_id: parent, ...rest } = c;
      const body = { ...rest, permission_overwrites: ow };
      if (parent && p.channels.get(parent)) body.parent_id = p.channels.get(parent);
      if (body.bitrate) body.bitrate = Math.min(body.bitrate, 96_000);
      if (tags?.length) body.available_tags = tags.map((t) => pick(t, ['name', 'moderated', 'emoji_name']));
      try {
        let made;
        try {
          made = await client.rest.post(Routes.guildChannels(gid), { body, reason });
        } catch (err) {
          if (err?.status !== 400) throw err;
          // Anuncios, foros o escenarios sin «Comunidad»: como canal normal, que es mejor que nada
          made = await client.rest.post(Routes.guildChannels(gid), {
            body: { name: c.name, type: c.type === CATEGORY ? CATEGORY : [VOICE, 13].includes(c.type) ? VOICE : TEXT, position: c.position, parent_id: body.parent_id, permission_overwrites: ow }, reason,
          });
        }
        done(c.id, made.id, 'channels');
        out.created.push({ ...made, permission_overwrites: made.permission_overwrites || ow });
      } catch (err) { out.failed.push(`#${c.name}: ${errText(err)}`); }
    }
    // 3) Los roles recuperados vuelven a entrar en los canales que seguían en pie. Con el servidor cerrado no: podrían escribir
    if (p.missing.roles.filter(want).length ? newRoles.length : lostAccess(snap, cur.channels, p, want).length) {
      const locked = await isLocked(gid);
      for (const { ch, add } of locked ? [] : lostAccess(snap, (await live(client, gid)).channels, p, want)) {
        if (Date.now() > until) { out.left++; continue; }
        const keep = (ch.permission_overwrites || []).map((o) => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny }));
        try {
          await client.rest.patch(Routes.channel(ch.id), { body: { permission_overwrites: [...keep, ...add] }, reason });
          out.access++;
        } catch (err) { out.failed.push(`#${ch.name}: ${errText(err)}`); }
      }
    }
    if (Object.keys(fresh).length) {
      await db.kvSet(mapKey(gid), { map: Object.fromEntries(Object.entries(map).slice(-3000)) }, MANUAL_TTL);
      out.config = await remapConfig(gid, fresh).catch((e) => { console.error('[copia] configuración', e?.message || e); return 0; });
      await require('./templates').remapJob(gid, fresh).catch((e) => console.error('[copia] plantilla', e?.message || e));
      // Si el servidor está cerrado por el ataque, lo recuperado también se cierra
      await require('./lockdown').lockNew(client, gid, out.created).catch((e) => console.error('[copia] cierre', e?.message || e));
    }
    return out;
  } finally {
    await db.kvDel(lockKey(gid)).catch(() => {});
  }
}

/** Tras un antinuke: recupera solo lo que ha borrado esa persona, de la copia más reciente que lo tenga. */
async function restoreDeleted(client, gid, ids, { ms = 40_000 } = {}) {
  const want = new Set(ids);
  const total = { roles: 0, channels: 0, failed: [], left: 0, found: 0, noPerms: [] };
  for (const meta of await list(gid)) {
    if (!want.size) break;
    const snap = await load(gid, meta.id).catch(() => null);
    const here = snap ? [...snap.roles, ...snap.channels].filter((x) => want.has(x.id) && !x.managed).map((x) => x.id) : [];
    if (!here.length) continue;
    const r = await restore(client, gid, meta.id, { only: new Set(here), by: 'antinuke', ms, auto: true });
    for (const k of ['roles', 'channels', 'left']) total[k] += r[k];
    total.failed.push(...r.failed);
    total.noPerms.push(...r.noPerms);
    total.found += here.length;
    for (const x of here) want.delete(x);
  }
  total.unknown = want.size;
  return total;
}

/** Copias automáticas: los servidores a los que les toca, de uno en uno y pocos por pasada. */
async function processDue(client, { guildIds = null, now = Date.now() } = {}) {
  const ids = guildIds || (client.guilds?.cache?.size && client.ws?.ping >= 0
    ? [...client.guilds.cache.keys()]
    : (await require('../../discord/client').listBotGuilds()).map((g) => g.id));
  const due = (await db.kvGet(DUE))?.at || {};
  const pending = ids.filter((id) => !(now - (due[id] || 0) < EVERY_MS)).sort((a, b) => (due[a] || 0) - (due[b] || 0)).slice(0, PER_RUN);
  if (!pending.length) return { done: 0 };
  const { loadConfig } = require('../../config');
  let done = 0;
  for (const gid of pending) {
    due[gid] = now;
    const cfg = await loadConfig(gid, 60 * 60_000);
    if (!cfg.security?.enabled || cfg.security.backups === false) continue;
    try { if (!(await take(client, gid, { now })).skipped) done++; } catch (e) { console.error('[copia]', gid, e?.message || e); }
  }
  await db.kvSet(DUE, { at: Object.fromEntries(ids.filter((id) => due[id]).map((id) => [id, due[id]])) });
  return { done };
}

module.exports = { mapKey, remapConfig, take, list, load, remove, diff, restore, restoreDeleted, processDue, plan };
