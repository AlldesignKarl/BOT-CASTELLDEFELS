/**
 * Datos de las gráficas del «Resumen» del panel. Todo es real:
 *  - miembros, canales y quién entra o sale cada día: los apunta el bot 24 h (tabla guild_days),
 *  - de los días anteriores solo se sabe cuándo entró quien sigue en el servidor (se marca como estimado),
 *  - bots echados: se apuntan aquí en el momento, y los antiguos salen de la lista negra global.
 * El bot 24 h escribe como mucho cada media hora y solo cuando ya hay que despertar la base de datos.
 */
const { ChannelType } = require('discord.js');
const db = require('../../database');

const DAYS = 30;
const DAY = 86_400_000;
const FLUSH_MS = 30 * 60_000;
const MAX_MEMBERS = 5000; // más gente: no se pide la lista entera, valen los días apuntados
const VIEW_MS = 60_000;
const outKey = (gid) => `out:bots:${gid}`;

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (t = Date.now()) => fmt.format(t);
/** Los últimos `n` días, de más antiguo a hoy. Se cuenta desde el mediodía para que el cambio de hora no repita ninguno. */
function lastDays(n = DAYS, now = Date.now()) {
  const noon = Date.parse(`${dayOf(now)}T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(noon - (n - 1 - i) * DAY).toISOString().slice(0, 10));
}

// ───────── Bot 24 h ─────────
const moves = new Map(); // servidor -> { j, l } desde la última escritura
const wrote = new Map(); // servidor -> «día:miembros:canales» ya guardado
let flushedAt = 0;
const move = (gid, k) => { const m = moves.get(gid) || { j: 0, l: 0 }; m[k] += 1; moves.set(gid, m); };
const joined = (gid) => move(gid, 'j');
const left = (gid) => move(gid, 'l');
const channelsOf = (guild) => guild.channels.cache.filter((c) => !c.isThread?.() && c.type !== ChannelType.GuildCategory).size;

async function flush(client, { force = false } = {}) {
  if (!force && Date.now() - flushedAt < FLUSH_MS) return 0;
  // Hasta que Discord manda el servidor no hay miembros. `available` no sirve: la marca es opcional y puede quedarse en falso
  const guilds = [...client.guilds.cache.values()].filter((g) => g.memberCount);
  if (!guilds.length) return 0;
  flushedAt = Date.now();
  const day = dayOf();
  const rows = [];
  for (const g of guilds) {
    const m = moves.get(g.id) || { j: 0, l: 0 };
    const mark = `${day}:${g.memberCount}:${channelsOf(g)}`;
    if (!m.j && !m.l && wrote.get(g.id) === mark) continue;
    rows.push({ id: g.id, members: g.memberCount, channels: channelsOf(g), ...m, mark });
  }
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    for (const r of part) moves.delete(r.id); // lo que entre mientras se guarda cuenta para la próxima
    try {
      await db.run(`INSERT INTO guild_days (guild_id, day, members, channels, joins, leaves) VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}
        ON CONFLICT (guild_id, day) DO UPDATE SET members = excluded.members, channels = excluded.channels,
          joins = guild_days.joins + excluded.joins, leaves = guild_days.leaves + excluded.leaves`,
      ...part.flatMap((r) => [r.id, day, r.members, r.channels, r.j, r.l]));
      for (const r of part) wrote.set(r.id, r.mark);
    } catch (err) {
      for (const r of part) { const m = moves.get(r.id) || { j: 0, l: 0 }; moves.set(r.id, { j: m.j + r.j, l: m.l + r.l }); }
      throw err;
    }
  }
  if (rows.length) await db.run('DELETE FROM guild_days WHERE day < ?', lastDays(120)[0]);
  return rows.length;
}

/** ASTRIX ha echado a un bot de `gid`. Nunca lanza errores. */
async function botOut(client, gid, id, why) {
  try {
    const cur = (await db.kvGet(outKey(gid))) || { n: 0, list: [] };
    if (cur.list.some((x) => x.id === id && Date.now() - x.t < 10 * 60_000)) return; // el mismo golpe puede dar varios avisos
    const u = await require('./blacklist').whoIs(client, id);
    await db.kvSet(outKey(gid), { n: cur.n + 1, list: [{ id, name: u.name === 'Cuenta' ? null : u.name, t: Date.now(), why: String(why || '').slice(0, 120) }, ...cur.list].slice(0, 50) });
  } catch (err) { console.error('[resumen] bot echado', err?.message || err); }
}

// ───────── Panel ─────────
const views = new Map(); // servidor -> { at, promise }
const perDay = (days, times) => { const n = Object.fromEntries(days.map((d) => [d, 0])); for (const t of times) { const d = dayOf(Number(t)); if (d in n) n[d] += 1; } return days.map((d) => n[d]); };

// Movimiento por día de la semana (0 = lunes) y hora, en la hora de España
const slot = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', weekday: 'short', hour: '2-digit', hourCycle: 'h23' });
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function perHour(times) {
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const t of times) {
    const p = Object.fromEntries(slot.formatToParts(Number(t)).map((x) => [x.type, x.value]));
    grid[WEEK.indexOf(p.weekday)][Number(p.hour)] += 1;
  }
  return grid;
}
/** Cuentas de personas según cuándo se crearon: menos de 1 mes, 6 meses, 1 año, 3 años y más. */
function accountAges(people, now = Date.now()) {
  const top = [30, 182, 365, 1095, Infinity];
  const n = top.map(() => 0);
  for (const m of people) n[top.findIndex((d) => now - m.user.createdTimestamp < d * DAY)] += 1;
  return n;
}
/** Los roles con más gente. Los que ponen los propios bots no cuentan. */
function topRoles(guild, people) {
  const n = new Map();
  for (const m of people) for (const id of m._roles || []) n.set(id, (n.get(id) || 0) + 1);
  return [...n].map(([id, count]) => ({ role: guild.roles.cache.get(id), count })).filter((x) => x.role && !x.role.managed && x.role.id !== guild.id)
    .sort((a, b) => b.count - a.count || b.role.position - a.role.position).slice(0, 6).map((x) => ({ name: x.role.name, n: x.count }));
}
function tally(names, max = 5) {
  const n = new Map();
  for (const x of names) n.set(x, (n.get(x) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([name, count]) => ({ name, n: count }));
}
/** Dónde y cómo está el bot ahora mismo. No toca la base de datos. */
async function node() {
  const link = await require('./link').state().catch(() => null);
  const where = require('../../where');
  const on = !!link && !link.stop && !link.info?.off && Date.now() - link.at < 150_000;
  return {
    on,
    place: where.best(link?.place, link?.info?.at),
    ping: on && link.info?.ping > 0 ? link.info.ping : null,
    since: on && Number.isFinite(link.info?.up) ? link.at - link.info.up * 1000 : null,
    web: where.web(),
  };
}

function channelMix(guild) {
  const n = { text: 0, voice: 0, forum: 0, other: 0, categories: 0 };
  for (const c of guild.channels.cache.values()) {
    if (c.isThread?.()) continue;
    if (c.type === ChannelType.GuildCategory) n.categories += 1;
    else if ([ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(c.type)) n.text += 1;
    else if ([ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type)) n.voice += 1;
    else if ([ChannelType.GuildForum, ChannelType.GuildMedia].includes(c.type)) n.forum += 1;
    else n.other += 1;
  }
  return n;
}

async function build(guild) {
  const gid = guild.id;
  const days = lastDays();
  const from = Date.now() - (DAYS + 1) * DAY;
  const total = guild.memberCount || 0;
  const quiet = (what, p) => p.catch((err) => { console.error(`[resumen] ${what}`, err?.message || err); return null; });
  const [rows, list, tickets, sanctions, events, local, black, outs, now] = await Promise.all([
    quiet('días', db.all('SELECT day, members, joins, leaves FROM guild_days WHERE guild_id = ? AND day >= ? ORDER BY day', gid, days[0])),
    total && total <= MAX_MEMBERS && guild.client.fetchAllMembers ? guild.client.fetchAllMembers(guild).catch(() => null) : null,
    quiet('tickets', db.all('SELECT created_at FROM tickets WHERE guild_id = ? AND created_at > ? LIMIT 5000', gid, from)),
    quiet('sanciones', db.all('SELECT created_at, type_name FROM sanctions WHERE guild_id = ? AND created_at > ? LIMIT 5000', gid, from)),
    quiet('avisos', require('./secEvents').list(gid)),
    quiet('lista del servidor', db.get('SELECT COUNT(*) AS n FROM blacklist WHERE guild_id = ?', gid)),
    quiet('lista negra', require('./blacklist').all()),
    quiet('bots echados', db.kvGet(outKey(gid))),
    node(),
  ]);

  // Miembros: lo apuntado manda; lo demás se estima con la fecha de entrada de quien sigue dentro
  const people = list ? [...guild.members.cache.values()] : null;
  const known = new Map((rows || []).map((r) => [r.day, r]));
  const came = people ? people.map((m) => m.joinedTimestamp).filter(Boolean) : null;
  const cameDay = came ? came.map((t) => dayOf(t)).sort() : null;
  const joinsNow = came ? perDay(days, came) : null;
  const members = days.map((d, i) => {
    const r = known.get(d);
    const last = i === days.length - 1;
    return {
      d,
      n: last ? total : r ? Number(r.members) : cameDay ? cameDay.filter((x) => x <= d).length : null,
      est: !last && !r,
      j: r || joinsNow ? Math.max(Number(r?.joins) || 0, joinsNow?.[i] || 0) : null,
      l: r ? Number(r.leaves) : null,
    };
  });

  // Bots echados: los apuntados y, de antes, los que constan en la lista negra como echados de aquí
  const seen = new Map((outs?.list || []).map((x) => [x.id, x]));
  let older = 0;
  for (const e of black?.values() || []) {
    if (!e.bot || seen.has(e.id)) continue;
    const ev = (e.ev || []).find((x) => x.gid === gid && (x.out === 'ban' || x.out === 'out'));
    if (!ev && !e.bans?.includes(gid)) continue;
    older += 1;
    seen.set(e.id, { id: e.id, name: e.name, t: ev?.at || e.onAt || null, why: ev?.what || e.reason || '' });
  }
  const on = black ? [...black.values()].filter((e) => e.status === 'on') : null;
  const alerts = (events || []).filter((e) => e.level !== 'info' && e.level !== 'ok');
  const lately = [...(came || []).filter((t) => t > from), ...(tickets || []).map((r) => r.created_at), ...(sanctions || []).map((r) => r.created_at), ...alerts.map((e) => e.t).filter((t) => t > from)];
  const humans = people?.filter((m) => !m.user.bot);
  return {
    at: Date.now(),
    days,
    members: { total, bots: people ? people.filter((m) => m.user.bot).length : null, list: members },
    channels: channelMix(guild),
    when: perHour(lately),
    topRoles: people && topRoles(guild, people),
    ages: humans && accountAges(humans),
    kinds: sanctions && tally(sanctions.map((r) => r.type_name)),
    roles: Math.max(0, guild.roles.cache.size - 1),
    activity: { tickets: tickets && perDay(days, tickets.map((r) => r.created_at)), sanctions: sanctions && perDay(days, sanctions.map((r) => r.created_at)), alerts: events && perDay(days, alerts.map((e) => e.t)) },
    botsOut: outs === null && black === null ? null : { n: (outs?.n || 0) + older, list: [...seen.values()].sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 5) },
    blacklist: { here: local ? Number(local.n) : null, global: on ? on.length : null, bots: on ? on.filter((e) => e.bot).length : null },
    node: now,
  };
}

/** Todo lo de las gráficas de un servidor. Vale un minuto (el botón de refrescar lo pide otra vez). */
async function view(guild, { fresh = false } = {}) {
  const hit = views.get(guild.id);
  if (!fresh && hit && Date.now() - hit.at < VIEW_MS) return hit.promise;
  const promise = build(guild);
  views.set(guild.id, { at: Date.now(), promise });
  promise.catch(() => views.delete(guild.id));
  if (views.size > 200) views.delete(views.keys().next().value);
  return promise;
}

module.exports = { node, perHour, accountAges, joined, left, flush, botOut, view, lastDays, dayOf, _reset() { moves.clear(); wrote.clear(); views.clear(); flushedAt = 0; } };
