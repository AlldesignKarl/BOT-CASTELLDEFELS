/**
 * Prueba en directo del antinuke, en el Discord de verdad: ASTRIX crea unos canales de prueba, el dueño los borra a mano desde
 * Discord y el bot 24 h los detecta, para el ataque con sus límites reales y los vuelve a crear. Los tiempos se miden, no se inventan.
 * Al dueño y a la gente de confianza no se les hace nada; si los borra otra cuenta, el antinuke la frena de verdad.
 * Solo se tocan los canales que crea la propia prueba.
 */
const { Routes, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const db = require('../../database');
const guard = require('./guard');

const NAME = /^🧪・prueba-\d{1,2}$/u;
const CATEGORY = '🧪 PRUEBA DE ASTRIX';
const MAX_NEED = 8;
const TTL = 3_600_000;
const LEAVE_MS = 20 * 60_000;
const key = (gid) => `live:test:${gid}`;
const when = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
const nameIn = (changes) => (changes || []).find((c) => c.key === 'name');
/** ¿Es un canal de la prueba? (entrada del registro de auditoría, de la API o de discord.js) */
const isTest = (e) => { const c = nameIn(e.changes); return NAME.test(c?.old_value ?? c?.old ?? ''); };

const get = (gid) => db.kvGet(key(gid)).catch(() => null);
const put = (gid, t) => db.kvSet(key(gid), t, TTL);
const WOULD = { ban: 'La habría baneado', kick: 'La habría expulsado', roles: 'Le habría quitado todos los roles' };

async function start(client, guild, cfg, by) {
  const gid = guild.id; const s = cfg.security || {};
  if (!s.enabled || !s.antinuke) throw new Error('Enciende antes la seguridad y el antinuke.');
  if (!(await require('./memberWatch').companionAlive())) throw new Error('El bot 24 h está apagado ahora mismo: la prueba en directo lo necesita. Prueba en unos minutos.');
  const need = Number(s.nukeChannelDelete) || 4;
  if (need > MAX_NEED) throw new Error(`Tu límite es de ${need} canales borrados: tendrías que borrar demasiados. Bájalo a ${MAX_NEED} o menos en Seguridad → Antinuke.`);
  if (await Promise.resolve(require('./freeze').lockedAt?.(gid)).catch(() => 0)) throw new Error('El servidor está cerrado por seguridad. Ábrelo antes de hacer la prueba.');
  if (!(await db.lock(`live:start:${gid}`, 15_000))) throw new Error('Espera unos segundos.');
  await finish(client, gid).catch(() => {});
  const reason = 'ASTRIX · Prueba en directo';
  // Solo lo ven los administradores: a los miembros no les sale nada
  const overwrites = [{ id: gid, type: 0, deny: String(P.ViewChannel) }];
  const made = [];
  let cat;
  try {
    cat = await client.rest.post(Routes.guildChannels(gid), { body: { name: CATEGORY, type: ChannelType.GuildCategory, permission_overwrites: overwrites }, reason });
    for (let i = 1; i <= need + 1; i++) {
      const c = await client.rest.post(Routes.guildChannels(gid), { body: { name: `🧪・prueba-${i}`, type: ChannelType.GuildText, parent_id: cat.id, permission_overwrites: overwrites, topic: 'Canal de prueba de ASTRIX. Bórralo para ver cómo responde.' }, reason });
      made.push({ id: c.id, name: c.name });
    }
  } catch (err) {
    for (const id of [...made.map((x) => x.id), cat?.id].filter(Boolean)) await client.rest.delete(Routes.channel(id)).catch(() => {});
    throw new Error(err?.status === 403 ? 'A ASTRIX le falta el permiso «Gestionar canales».' : `Discord no me ha dejado crear los canales: ${guard.errText(err)}`);
  }
  const t = { id: `${Date.now().toString(36)}`, t: Date.now(), by, cat: cat.id, need, minutes: Number(s.nukeMinutes) || 5, channels: made, hits: [], state: 'ready' };
  await put(gid, t);
  await db.kvDel(`live:start:${gid}`).catch(() => {});
  return publicOf(t);
}

/** Quita todo lo que creó la prueba. */
async function finish(client, gid, id = null) {
  const t = await get(gid);
  if (!t || (id && t.id !== id)) return false;
  await db.kvDel(key(gid));
  for (const c of [...t.channels.map((x) => x.back || x.id), t.cat]) await client.rest.delete(Routes.channel(c), { reason: 'ASTRIX · Fin de la prueba en directo' }).catch(() => {});
  return true;
}

const publicOf = (t) => (t ? { id: t.id, t: t.t, state: t.state, need: t.need, minutes: t.minutes, total: t.channels.length, gone: t.hits.length, back: t.channels.filter((c) => c.back).length, ms: t.ms ?? null, backMs: t.backMs ?? null, by: t.hits[0]?.name || null, would: t.would || null, real: !!t.real, failed: t.failed || null } : null);
/** Cómo va. Si nadie la terminó en 20 minutos, se recoge sola. */
async function status(client, gid) {
  const t = await get(gid);
  if (t && Date.now() - t.t > LEAVE_MS) { await finish(client, gid, t.id); return null; }
  return publicOf(t);
}

const chains = new Map();
/** Lo que avisa Discord al bot 24 h, al momento. */
function onEntry(client, guild, entry, cfg) {
  const c = nameIn(entry.changes);
  // La crea ASTRIX desde la web: se apunta para quitarla si nadie la termina
  if (entry.action === 10 && entry.executorId === client.user?.id && NAME.test(c?.new ?? '') && !chains.has(`off:${guild.id}`)) {
    chains.set(`off:${guild.id}`, setTimeout(() => { chains.delete(`off:${guild.id}`); finish(client, guild.id).catch(() => {}); }, LEAVE_MS).unref?.() || true);
    return null;
  }
  if (entry.action !== 12 || !isTest(entry) || entry.executorId === client.user?.id) return null;
  const seen = Date.now(); const gid = guild.id;
  const p = (chains.get(gid) || Promise.resolve()).then(() => hit(client, guild, entry, cfg, seen)).catch((e) => console.error('[prueba en directo]', e?.message || e));
  chains.set(gid, p); p.finally(() => { if (chains.get(gid) === p) chains.delete(gid); });
  return p;
}

async function hit(client, guild, entry, cfg, seen) {
  const gid = guild.id; const t = await get(gid);
  const id = String(entry.targetId || entry.target?.id || '');
  if (!t || t.state !== 'ready' || !t.channels.some((c) => c.id === id) || t.hits.some((h) => h.id === id)) return;
  const u = client.users.cache.get(entry.executorId);
  t.hits.push({ id, at: when(entry.id), seen, by: entry.executorId, name: u ? u.globalName || u.username : null });
  const recent = t.hits.filter((h) => seen - h.at < t.minutes * 60_000);
  if (!guard.judge(cfg.security, { channelDelete: recent.length }).length) { await put(gid, t); return; }
  // Aquí es donde frenaría a un atacante: desde que se borra el último canal hasta este momento
  t.state = 'caught'; t.ms = Date.now() - t.hits.at(-1).at;
  if (t.ms < 1) t.ms = Math.max(1, Date.now() - seen); // el reloj de aquí y el de Discord no van iguales: solo lo que ha tardado ASTRIX
  t.real = !guard.trusted(cfg, entry.executorId, { ownerId: guild.ownerId, botId: client.user?.id });
  t.would = WOULD[cfg.security.nukeAction] || WOULD.roles;
  await put(gid, t);
  const t0 = Date.now();
  for (const c of t.channels.filter((x) => t.hits.some((h) => h.id === x.id))) {
    try {
      const n = await client.rest.post(Routes.guildChannels(gid), { body: { name: c.name, type: ChannelType.GuildText, parent_id: t.cat, permission_overwrites: [{ id: gid, type: 0, deny: String(P.ViewChannel) }] }, reason: 'ASTRIX · Prueba en directo: recuperado' });
      c.back = n.id;
    } catch (err) { t.failed = guard.errText(err); }
  }
  t.backMs = Date.now() - t0; t.state = 'done';
  await put(gid, t);
}

module.exports = { start, finish, status, onEntry, isTest };
