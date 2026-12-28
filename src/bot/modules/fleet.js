/**
 * Cifras de todos los servidores a la vez, para el «Centro de mando» del creador. Todo es real:
 *  - miembros, entradas y salidas de cada día: lo que apunta el bot 24 h (tabla guild_days),
 *  - los días de antes de que se apuntara, una estimación: los miembros de hoy desde el día en que entró ASTRIX,
 *  - cuándo entró ASTRIX en cada servidor lo dice Discord; se guarda para preguntarlo una sola vez.
 * Solo se calcula cuando el creador abre la página, y vale 5 minutos.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const discord = require('../../discord/client');
const { modules } = require('../../config');
const { lastDays, dayOf } = require('./history');

const DAYS = 30;
const DAY = 86_400_000;
const KEY = 'fleet:servers'; // { servidor: { j: cuándo entró, out: cuándo se fue } }
const VIEW_MS = 5 * 60_000;
const ASK_MAX = 60; // servidores nuevos por los que se pregunta cada vez
const STEPS = [100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];
const SIZES = [100, 500, 1000, Infinity];
let hit = null;

/** Cuándo entró ASTRIX en cada servidor, y cuáles se han ido desde la última vez que se miró. */
async function arrivals(guilds) {
  const saved = (await db.kvGet(KEY)) || {};
  const before = JSON.stringify(saved);
  const here = new Set(guilds.map((g) => g.id));
  for (const [id, x] of Object.entries(saved)) if (!here.has(id) && !x.out) x.out = Date.now();
  for (const id of here) if (saved[id]?.out) delete saved[id]; // ha vuelto: se pregunta la fecha nueva
  const ask = guilds.filter((g) => !saved[g.id]).slice(0, ASK_MAX);
  if (ask.length) {
    const me = await discord.ensureUser();
    const { rest } = discord.getRestClient();
    await Promise.all([0, 1, 2, 3, 4].map(async () => {
      for (let g = ask.pop(); g; g = ask.pop()) {
        const m = await rest.get(Routes.guildMember(g.id, me.id)).catch(() => null);
        const j = Date.parse(m?.joined_at);
        if (j) saved[g.id] = { j };
      }
    }));
  }
  if (JSON.stringify(saved) !== before) await db.kvSet(KEY, saved);
  return saved;
}

/** Miembros de todos juntos cada día. `est`: una parte que se nota (más del 3 %) es de servidores que aún no se apuntaban ese día. */
function peoplePerDay(days, guilds, rows, came) {
  const by = new Map();
  for (const r of rows) { if (!by.has(r.guild_id)) by.set(r.guild_id, []); by.get(r.guild_id).push(r); }
  const now = guilds.reduce((n, g) => n + (g.approximate_member_count || 0), 0);
  return days.map((d, i) => {
    if (i === days.length - 1) return { n: now, est: false };
    let n = 0;
    let guess = 0;
    for (const g of guilds) {
      const list = by.get(g.id) || [];
      const r = list.filter((x) => x.day <= d).at(-1);
      if (r) { n += Number(r.members); continue; }
      const j = came[g.id]?.j;
      if (!j || dayOf(j) > d) continue;
      guess += list[0] ? Number(list[0].members) : g.approximate_member_count || 0;
    }
    return { n: n + guess, est: guess > (n + guess) * 0.03 };
  });
}

/** En cuántos servidores han guardado los ajustes de cada módulo y lo tienen encendido (muchos ya vienen encendidos: esos no dicen nada). */
function moduleUse(ids, rows) {
  const stored = new Map(rows.map((r) => { try { return [r.guild_id, JSON.parse(r.data) || {}]; } catch { return [r.guild_id, {}]; } }));
  return modules.map((m) => {
    const f = m.fields.find((x) => x.key === 'enabled');
    return f && { name: m.name, n: ids.filter((id) => { const x = stored.get(id)?.[m.key]; return x && (x.enabled ?? f.default); }).length };
  }).filter((x) => x?.n).sort((a, b) => b.n - a.n).slice(0, 8);
}

async function build() {
  const days = lastDays(DAYS);
  const from = Date.now() - (DAYS + 1) * DAY;
  const quiet = (what, p) => p.catch((err) => { console.error(`[centro de mando] ${what}`, err?.message || err); return null; });
  const perDay = (table) => db.all(`SELECT to_char(to_timestamp(created_at / 1000.0) AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD') AS day, COUNT(*) AS n FROM ${table} WHERE created_at > ? GROUP BY 1`, from);
  const guilds = await discord.listBotGuilds();
  const ids = guilds.map((g) => g.id);
  const [came, rows, tickets, sanctions, configs, prem, stats, link] = await Promise.all([
    quiet('entradas', arrivals(guilds)),
    quiet('días', db.all('SELECT guild_id, day, members, joins, leaves FROM guild_days WHERE day >= ? ORDER BY day', days[0])),
    quiet('tickets', perDay('tickets')),
    quiet('sanciones', perDay('sanctions')),
    quiet('módulos', db.all('SELECT guild_id, data FROM guild_config')),
    quiet('premium', db.all("SELECT guild_id, value FROM guild_state WHERE key = 'premium'")),
    quiet('cifras', require('./liveStats').read()),
    quiet('bot 24 h', require('./link').state()),
  ]);
  const { describe } = require('./premium');
  const premium = new Set((prem || []).filter((r) => { try { return describe(JSON.parse(r.value)).active; } catch { return false; } }).map((r) => r.guild_id));
  const people = peoplePerDay(days, guilds, rows || [], came || {});
  const sum = (d, k) => { const list = (rows || []).filter((r) => r.day === d); return list.length ? list.reduce((n, r) => n + Number(r[k]), 0) : null; };
  const onDay = (list) => list && days.map((d) => Number(list.find((r) => r.day === d)?.n || 0));
  const week = days[days.length - 8];
  const total = people.at(-1).n;
  const next = STEPS.find((x) => x > total) || total * 2;
  const i = link?.info || {};
  const fresh = !!link && !link.stop && Date.now() - link.at < 150_000;
  return {
    at: Date.now(),
    days,
    users: { total, next, list: people },
    servers: {
      total: guilds.length,
      premium: ids.filter((id) => premium.has(id)).length,
      left: Object.values(came || {}).filter((x) => x.out > Date.now() - DAYS * DAY).length,
      perDay: came && days.map((d) => Object.values(came).filter((x) => dayOf(x.j) <= d && (!x.out || dayOf(x.out) > d)).length),
      sizes: SIZES.map((top, k) => guilds.filter((g) => { const n = g.approximate_member_count || 0; return n < top && n >= (SIZES[k - 1] || 0); }).length),
      list: guilds.map((g) => {
        const old = (rows || []).filter((r) => r.guild_id === g.id && r.day <= week).at(-1);
        return { id: g.id, name: g.name, icon: g.icon, members: g.approximate_member_count || 0, since: came?.[g.id]?.j || null, premium: premium.has(g.id), week: old ? (g.approximate_member_count || 0) - Number(old.members) : null };
      }).sort((a, b) => b.members - a.members).slice(0, 200),
    },
    moves: { up: days.map((d) => sum(d, 'joins')), down: days.map((d) => sum(d, 'leaves')) },
    activity: { tickets: onDay(tickets), sanctions: onDay(sanctions) },
    modules: configs && moduleUse(ids, configs),
    safety: { raids: stats?.raids ?? null, bots: stats?.bots ?? null, blacklist: stats?.blacklist ?? null },
    bot: { on: fresh && !i.off, ping: fresh && i.ping > 0 ? i.ping : null, mem: fresh ? i.mem || null : null, cap: fresh ? i.cap || null : null, since: fresh && Number.isFinite(i.up) ? link.at - i.up * 1000 : null, version: i.v || null },
  };
}

async function view({ fresh = false } = {}) {
  if (!fresh && hit && Date.now() - hit.at < VIEW_MS) return hit.promise;
  const promise = build();
  hit = { at: Date.now(), promise };
  promise.catch(() => { hit = null; });
  return promise;
}

module.exports = { view, peoplePerDay, moduleUse, STEPS, _reset() { hit = null; } };
