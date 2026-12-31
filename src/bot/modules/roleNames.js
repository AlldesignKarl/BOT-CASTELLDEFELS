/**
 * Emoji del rol más alto en el apodo («👑 | Marc»). Lo pone el bot 24 h: Discord le avisa de cada cambio de roles.
 *
 *  - Manda el rol más alto de la persona que tenga emoji elegido en el panel. Sin ninguno, se queda con su nombre.
 *  - `past` guarda los emojis usados antes, para saber qué parte del apodo puso ASTRIX y poder cambiarla o quitarla.
 *  - Los cambios van en fila y despacio, uno por servidor cada segundo largo, para no molestar a Discord.
 */
const { getConfig, loadConfig, patchModule } = require('../../config');
const { PermissionFlagsBits: P } = require('discord.js');

const REASON = 'ASTRIX · emoji del rol más alto';
const MAX = 32; // lo que Discord deja en un apodo
const STYLES = { bar: ['', ' | '], dot: ['', '・'], brackets: ['[', '] '], space: ['', ' '] };
const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;

/** Solo emojis normales: los propios del servidor no se ven en los apodos. */
const usable = (e) => (typeof e === 'string' && !e.includes('<') && PICTO.test(e) ? e.trim() : '');
const emojisOf = (c) => [...new Set((c?.roles || []).map((r) => usable(r.emoji)).filter(Boolean))];
/** Todos los que ASTRIX ha podido poner, con y sin el selector de color (Discord a veces lo quita). */
const known = (c) => [...new Set([...emojisOf(c), ...(c?.past || []).map(usable).filter(Boolean)].flatMap((e) => [e, e.replace(/\uFE0F/g, '')]))].sort((a, b) => b.length - a.length);

/** El apodo sin lo que puso ASTRIX. */
function strip(nick, emojis) {
  let s = nick;
  for (let i = 0; i < 3; i++) {
    const hit = Object.values(STYLES).flatMap(([a, b]) => emojis.map((e) => a + e + b)).find((p) => s.startsWith(p));
    if (!hit) break;
    s = s.slice(hit.length).trimStart();
  }
  return s;
}

/** Apodo que le toca (null = sin apodo). `undefined` si ya está bien. */
function nickFor(c, { nick, name }, emoji) {
  const mine = known(c);
  const clean = nick ? strip(nick, mine) : '';
  if (!emoji) {
    if (!nick || clean === nick) return undefined;
    return !clean || clean === name ? null : clean;
  }
  // Un nombre largo se recortó para que cupiera: si cambia el emoji, se parte del entero
  const base = !clean || (nick.length >= MAX - 1 && name.startsWith(clean)) ? name : clean;
  const [a, b] = STYLES[c.style] || STYLES.bar;
  const head = a + emoji + b;
  let tail = '';
  for (const ch of base) { if (head.length + tail.length + ch.length > MAX) break; tail += ch; }
  const want = (head + tail).trim();
  return want === nick ? undefined : want;
}

/** Emoji del rol más alto que tenga uno. */
function emojiOf(c, member) {
  let best = null;
  for (const r of c.roles || []) {
    const e = usable(r.emoji); const role = e && member.roles.cache.get(r.role);
    if (role && (!best || role.comparePositionTo(best.role) > 0)) best = { role, e };
  }
  return best?.e || '';
}

const wanted = (c, m) => nickFor(c, { nick: m.nickname, name: m.user.globalName || m.user.username }, c.enabled ? emojiOf(c, m) : '');
const canName = (guild) => !!guild.members.me?.permissions.has(P.ManageNicknames);

// ───────────────────────── Bot 24 h ─────────────────────────
const GAP = Number(process.env.ASTRIX_NICK_GAP) || 1100;
const lanes = new Map(); // gid → { ids, running }
const seen = new Map(); // gid → ajustes con los que se repasó todo el servidor
const tries = new Map(); // gid:uid → { n, at }: si otro bot pone otro apodo, no se pelea con él sin fin
let bot = null;

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const stamp = (c) => JSON.stringify([c.enabled, c.style, (c.roles || []).map((r) => [r.role, usable(r.emoji)])]);
const idle = (c) => !c?.enabled && !c?.past?.length; // nunca encendido, o ya recogido

function tired(key, now = Date.now()) {
  const t = tries.get(key);
  if (!t || now - t.at > 10 * 60_000) { tries.delete(key); tries.set(key, { n: 1, at: now }); if (tries.size > 2000) tries.delete(tries.keys().next().value); return false; }
  t.n += 1;
  return t.n > 5;
}

async function run(guild) {
  const lane = lanes.get(guild.id);
  if (lane.running) return;
  lane.running = true;
  let denied = 0;
  try {
    await wait(700); // al verificarse llegan varios roles seguidos: se cambia una sola vez
    while (lane.ids.size) {
      const id = lane.ids.values().next().value;
      lane.ids.delete(id);
      const c = getConfig(guild.id).roleNames;
      const m = guild.members.cache.get(id);
      if (!m || m.user.bot || require('./power').isOff() || !canName(guild) || !m.manageable) continue;
      const want = wanted(c, m);
      if (want === undefined || tired(`${guild.id}:${id}`)) continue;
      try { await m.setNickname(want, REASON); denied = 0; } catch (e) {
        if (e.code === 50013 && ++denied >= 3) { lane.ids.clear(); break; }
        if (![50013, 10007].includes(e.code)) console.error('[emoji del rol]', e.message);
      }
      await wait(GAP);
    }
  } finally { lane.running = false; }
  // Apagado y recogido: se olvidan los emojis, y desde ahí nadie toca los apodos
  const c = getConfig(guild.id).roleNames;
  if (!c.enabled && c.past?.length && lane.sweeping && !lane.ids.size && canName(guild)) await patchModule(guild.id, 'roleNames', { past: [] }).catch(() => {});
  if (!lane.ids.size) lanes.delete(guild.id);
  else await run(guild);
}

function push(guild, ids, sweeping = false) {
  const lane = lanes.get(guild.id) || { ids: new Set(), running: false, sweeping: false };
  lanes.set(guild.id, lane);
  for (const id of ids) lane.ids.add(id);
  if (sweeping) lane.sweeping = true;
  if (!lane.running) run(guild).catch((e) => console.error('[emoji del rol]', e?.message || e));
}

/** Repasa el servidor entero (al encenderse y cuando cambian los ajustes o el orden de los roles). Solo se apunta a quien le toca cambiar. */
function sweep(guild, c) {
  seen.set(guild.id, stamp(c));
  if (idle(c) || !canName(guild)) return 0;
  const todo = guild.members.cache.filter((m) => !m.user.bot && m.manageable && wanted(c, m) !== undefined)
    .sort((a, b) => b.roles.highest.comparePositionTo(a.roles.highest));
  for (const id of todo.keys()) tries.delete(`${guild.id}:${id}`);
  push(guild, todo.keys(), true);
  return todo.size;
}

/** Entra alguien, o cambian sus roles o su apodo. */
function check(member) {
  const c = getConfig(member.guild.id).roleNames;
  if (idle(c)) return;
  if (seen.get(member.guild.id) !== stamp(c)) { sweep(member.guild, c); return; }
  if (c.enabled && !member.user.bot && wanted(c, member) !== undefined) push(member.guild, [member.id]);
}

/** Puede haber cambiado algo del servidor: se relee y, si toca, se repasa a todos. */
const later = new Map();
function stale(gid, { force = false, ms = 1500 } = {}) {
  if (!bot || (later.has(gid) && !force)) return;
  clearTimeout(later.get(gid));
  const t = setTimeout(async () => {
    later.delete(gid);
    const guild = bot.guilds.cache.get(gid);
    if (!guild) return;
    const c = (await loadConfig(gid, require('./link').cfgTtl())).roleNames;
    if (force || seen.get(gid) !== stamp(c)) sweep(guild, c);
  }, ms);
  t.unref?.();
  later.set(gid, t);
}
function start(client) { bot = client; for (const g of client.guilds.cache.values()) stale(g.id); }

// ───────────────────────── Panel ─────────────────────────
/** Antes de guardar: se apuntan los emojis de antes y solo quedan los roles que tienen algo puesto. */
function prepare(body, before) {
  const roles = (Array.isArray(body.roles) ? body.roles : []).filter((r) => r && r.role && (r.emoji || r.color));
  const bad = roles.find((r) => r.emoji && !usable(r.emoji));
  if (bad) throw new Error('En los apodos solo se ven los emojis normales, no los propios del servidor.');
  const past = [...new Set([...(before?.past || []), ...(before?.enabled || body.enabled ? [...emojisOf(before), ...emojisOf({ roles })] : [])])].slice(-150);
  return { ...body, roles, past };
}

/** Después de guardar: pone en Discord los colores que se hayan cambiado y dice qué falta para que funcione. */
async function saved(guild, now, before) {
  if (!now.enabled) return before?.enabled ? { type: 'ok', text: 'Apagado: ASTRIX irá quitando los emojis de los apodos.' } : null;
  const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
  const old = new Map((before?.roles || []).map((r) => [r.role, r.color]));
  const paint = (now.roles || []).filter((r) => r.color && (!before?.enabled || old.get(r.role) !== r.color))
    .map((r) => ({ role: guild.roles.cache.get(r.role), color: r.color })).filter((x) => x.role && x.role.hexColor.toUpperCase() !== x.color);
  const failed = [];
  for (const { role, color } of paint) {
    if (!me?.permissions.has(P.ManageRoles) || role.comparePositionTo(me.roles.highest) >= 0) { failed.push(role.name); continue; }
    await guild.client.rest.patch(`/guilds/${guild.id}/roles/${role.id}`, { body: { color: parseInt(color.slice(1), 16) }, reason: 'ASTRIX · color elegido en el panel' }).catch(() => failed.push(role.name));
  }
  if (!me?.permissions.has(P.ManageNicknames)) return { type: 'warn', text: 'Guardado, pero ASTRIX no puede cambiar apodos: dale «Gestionar apodos» a su rol en Discord.' };
  if (failed.length) return { type: 'warn', text: `Guardado, pero no he podido cambiar el color de: ${failed.slice(0, 5).join(', ')}. Pon el rol de ASTRIX por encima.` };
  return { type: 'ok', text: 'ASTRIX empieza a poner los emojis en un minuto como mucho, a unas 50 personas por minuto.' };
}

module.exports = { REASON, STYLES, usable, strip, nickFor, emojiOf, check, sweep, stale, start, prepare, saved };
