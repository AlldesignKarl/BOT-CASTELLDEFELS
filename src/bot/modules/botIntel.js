/**
 * ASTRIX Bot Intelligence: qué bots hay en cada servidor con ASTRIX, qué permisos tienen, qué se les ha visto hacer
 * y qué riesgo tienen. Una sola ficha por bot (su ID de Discord), que se consulta desde cualquier servidor con ASTRIX.
 *
 *  - Todo sale de datos que Discord enseña a ASTRIX (miembros, roles, integraciones, registro de auditoría, webhooks)
 *    y de los mensajes públicos del bot. Nunca se le escribe, ni se prueban sus comandos, ni se busca entrar en él.
 *  - Discord no da la lista de comandos de otro bot: solo se apuntan los que se han visto usar.
 *  - De otros servidores se dice en cuántos está y qué problemas se repiten, nunca en cuáles (solo lo ve el creador).
 *  - Lo visto en los chats va en memoria (bot 24 h) y se guarda por lotes, cuando la base de datos ya está despierta.
 * Las reglas y las notas están en intelRules.js; los mensajes de Discord, en intelCards.js.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const R = require('./intelRules');

const DAY = 86_400_000;
const EVERY = DAY; // cada servidor se revisa una vez al día
const LOOK_MS = 5 * 60_000;
const FLUSH_MS = 10 * 60_000;
const SETTLE_MS = 20_000; // al entrar un bot, se deja actuar antes a la seguridad (puede expulsarlo)
const AUDIT_MAX = 60; // consultas al registro de auditoría por revisión
const PAGE = 12;
const isId = (x) => /^\d{17,20}$/.test(String(x || ''));
const big = (v) => { try { return BigInt(v || 0); } catch { return 0n; } };
const js = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const clean = (s, max = 60) => String(s ?? '').replace(/[`*_~|<>\\]/g, '').replace(/[\u200b-\u200f\u202a-\u202e\u2060]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const guildKey = (gid) => `intel:g:${gid}`;
const reportKey = (gid) => `intel:rep:${gid}`; // último informe publicado en los registros
const today = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const avatarUrl = (id, hash) => (hash ? `https://cdn.discordapp.com/avatars/${id}/${hash}.${hash.startsWith('a_') ? 'gif' : 'png'}?size=256` : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`);

// ───────── Lo que se ve en los chats (bot 24 h) ─────────
const health = require('./intelHealth');
const live = new Map(); // «servidor:bot» → lo visto desde la última vez que se guardó
let flushedAt = Date.now();
const INVITE = /discord(?:\.gg|(?:app)?\.com\/invite)\/[\w-]+/i;
const TRACE = /^\s*at .+[(/].+:\d+:\d+\)?\s*$|Traceback \(most recent call last\)/m;

/** Cada mensaje que ve el bot 24 h. No guarda el texto: solo cuenta. */
const rec = (gid, id, now = Date.now()) => {
  const key = `${gid}:${id}`; let x = live.get(key);
  if (!x && live.size < 500) live.set(key, x = { since: now, msgs: 0, everyone: 0, invites: 0, cmds: {}, open: {}, leaks: {}, flood: null, run: null });
  return x || null;
};
function note(msg, now = Date.now()) {
  const a = msg?.author;
  if (msg?.guildId && a && !a.bot && !msg.webhookId) return health.person(msg, now);
  if (!msg?.guildId || !a?.bot || a.id === msg.client?.user?.id || (msg.webhookId && !msg.interactionMetadata)) return;
  const x = rec(msg.guildId, a.id, now);
  if (!x) return;
  health.bot(msg, x, now, rec);
  x.msgs += 1; x.last = now;
  if (msg.mentions?.everyone) x.everyone += 1;
  const e = msg.embeds?.[0];
  const text = `${msg.content || ''}\n${e ? `${e.title || ''}\n${e.description || ''}` : ''}`.trim().slice(0, 6000);
  if (text) {
    if (INVITE.test(text)) x.invites += 1;
    if (TRACE.test(text)) x.leaks.trace = now;
    const hit = require('./leakGuard').find(text); // solo se apunta que pasó, nunca la clave
    if (hit?.hooks.length) x.leaks.hook = now;
    if (hit?.bots.length) x.leaks.token = now;
    const run = x.run?.text === text.slice(0, 200) && now - x.run.at < 10_000 ? x.run : (x.run = { text: text.slice(0, 200), at: now, n: 0 });
    run.n += 1;
    if (run.n >= 6) x.flood = { max: Math.max(run.n, x.flood?.max || 0), at: now };
  }
  const cmd = clean(msg.interaction?.commandName, 40).toLowerCase();
  if (cmd && msg.interactionMetadata) {
    if (x.cmds[cmd] || Object.keys(x.cmds).length < 60) x.cmds[cmd] = (x.cmds[cmd] || 0) + 1;
    const need = R.needs(cmd);
    const who = need && msg.guild?.members?.cache.get(msg.interactionMetadata.user?.id);
    if (who && !who.permissions.has(need)) x.open[cmd] = (x.open[cmd] || 0) + 1;
  }
}

/** Une lo nuevo con lo guardado: 30 días de mensajes, 40 comandos de los últimos 90 días. */
function mergeActivity(old, x) {
  const now = x.last || x.since; const d = today(now);
  const a = { daily: {}, cmds: {}, open: {}, leaks: {}, flood: null, ...old };
  const y = a.daily[d] || [0, 0, 0];
  if (x.h) a.h = health.merge(a.h, x.h, now);
  if (x.msgs) a.daily[d] = [y[0] + x.msgs, y[1] + x.everyone, y[2] + x.invites];
  a.daily = Object.fromEntries(Object.entries(a.daily).sort().slice(-30).filter(([k]) => k >= today(now - 30 * DAY)));
  for (const [c, n] of Object.entries(x.cmds)) a.cmds[c] = [(a.cmds[c]?.[0] || 0) + n, now];
  a.cmds = Object.fromEntries(Object.entries(a.cmds).filter(([, v]) => now - v[1] < 90 * DAY).sort((p, q) => q[1][0] - p[1][0]).slice(0, 40));
  for (const [c, n] of Object.entries(x.open)) a.open[c] = [(a.open[c]?.[0] || 0) + n, now];
  Object.assign(a.leaks, x.leaks);
  if (x.flood) a.flood = x.flood;
  if (x.msgs) a.last = now;
  return a;
}
/** Lo guardado, en la forma que usan las reglas. Lo de hace más de 45 días ya no cuenta. */
function seenOf(a, now = Date.now()) {
  const days = Object.values(a.daily || {}).filter(Boolean); const total = (i) => days.reduce((n, d) => n + d[i], 0);
  const fresh = (t) => t && now - t < 45 * DAY;
  return {
    msgs: total(0), everyone: total(1), invites: total(2), days: days.length, last: a.last || null,
    cmds: Object.fromEntries(Object.entries(a.cmds || {}).map(([k, v]) => [k, v[0]])),
    open: Object.fromEntries(Object.entries(a.open || {}).filter(([, v]) => fresh(v[1])).map(([k, v]) => [k, v[0]])),
    leaks: Object.fromEntries(Object.entries(a.leaks || {}).filter(([, t]) => fresh(t))),
    flood: fresh(a.flood?.at) ? a.flood : null, run: health.recent(a.h, now),
  };
}

async function flush({ force = false, now = Date.now() } = {}) {
  await health.sweep(rec, now);
  if (!live.size || (!force && now - flushedAt < FLUSH_MS)) return 0;
  flushedAt = now;
  const todo = [...live.entries()];
  let n = 0;
  for (let i = 0; i < todo.length; i += 50) {
    const part = todo.slice(i, i + 50);
    const rows = await db.all(`SELECT guild_id, bot_id, activity FROM intel_seen WHERE (guild_id || ':' || bot_id) IN (${part.map(() => '?').join(', ')})`, ...part.map(([k]) => k));
    const old = new Map(rows.map((r) => [`${r.guild_id}:${r.bot_id}`, js(r.activity, {})]));
    for (const [k, x] of part) {
      // Sin ficha aún: espera a la primera revisión. Si no llega (una app externa, que no está en el servidor), se olvida
      if (!old.has(k)) { if (now - x.since > DAY) live.delete(k); continue; }
      live.delete(k);
      const [gid, id] = k.split(':');
      await db.run('UPDATE intel_seen SET activity = ? WHERE guild_id = ? AND bot_id = ?', JSON.stringify(mergeActivity(old.get(k), x)), gid, id);
      n += 1;
    }
  }
  return n;
}

// ───────── Revisión de un servidor ─────────
const readable = (p) => p.catch((err) => { if ([403, 404].includes(err?.status)) return null; throw err; });
const event = (bot, gid, kind, score = null, detail = null) => db.run('INSERT INTO intel_events (bot_id, guild_id, at, kind, score, detail) VALUES (?, ?, ?, ?, ?, ?)', bot, gid, Date.now(), kind, score, detail ? JSON.stringify(detail) : null);

/** Los bots del servidor. Con el bot 24 h, de su memoria; si no, preguntando a Discord. */
async function membersOf(client, gid, roles) {
  const g = client.guilds?.cache?.get(gid);
  if (g?.members?.cache && g.memberCount && g.members.cache.size >= g.memberCount) {
    return [...g.members.cache.filter((m) => m.user.bot).values()].map((m) => ({
      user: { id: m.user.id, bot: true, username: m.user.username, global_name: m.user.globalName, avatar: m.user.avatar, public_flags: m.user.flags?.bitfield || 0 },
      roles: [...m.roles.cache.keys()].filter((id) => id !== gid), joined_at: m.joinedAt?.toISOString() || null,
    }));
  }
  return require('./botOrder').botsOf(client, gid, roles);
}

/**
 * Revisa los bots de `gid`. `only`: solo ese bot. `by`: quién lo pide (sin él es la revisión diaria).
 * La primera vez no avisa de nada: esos bots ya estaban.
 */
async function scan(client, gid, { only = null, by = null, budget = 45_000, cfg = null } = {}) {
  const lock = `intel:lock:${gid}`;
  if (!(await db.lock(lock, 3 * 60_000))) throw fail('Ya hay un análisis en marcha en este servidor. Espera un momento.', 429);
  try {
    const now = Date.now(); const end = now + budget;
    const me = client.user?.id || (await client.rest.get(Routes.user('@me'))).id;
    if (only === me) throw fail('Ese soy yo. Aquí se miran los demás bots.');
    const prev = await db.kvGet(guildKey(gid));
    const roles = await client.rest.get(Routes.guildRoles(gid));
    const roleOf = new Map(roles.map((r) => [r.id, r]));
    const own = (m) => (m.roles || []).map((id) => roleOf.get(id)).filter(Boolean);
    const [mine, all, integrations, added, webhooks, black] = await Promise.all([
      client.rest.get(Routes.guildMember(gid, me)),
      only ? readable(client.rest.get(Routes.guildMember(gid, only))).then((m) => (m ? [m] : [])) : membersOf(client, gid, roles),
      readable(client.rest.get(Routes.guildIntegrations(gid))),
      readable(client.rest.get(Routes.guildAuditLog(gid), { query: new URLSearchParams({ action_type: '28', limit: '100' }) })),
      readable(client.rest.get(Routes.guildWebhooks(gid))),
      require('./blacklist').all().catch(() => new Map()),
    ]);
    const bots = all.filter((m) => m.user?.bot && m.user.id !== me);
    if (only && !bots.length) { await gone(gid, only); throw fail('Ese bot no está en este servidor.', 404); }
    const top = Math.max(0, ...own(mine).map((r) => r.position));
    const hold = new Map((await db.all('SELECT * FROM intel_seen WHERE guild_id = ?', gid)).map((r) => [r.bot_id, r]));
    const known = await cards(bots.map((m) => m.user.id));
    const apps = new Map((integrations || []).filter((x) => x.application?.bot?.id).map((x) => [x.application.bot.id, x.application]));
    const news = []; const problems = []; let asked = 0; let skipped = 0;

    const one = async (m) => {
      const u = m.user; const id = u.id; const old = hold.get(id); const was = known.get(id);
      const list = own(m);
      const bits = list.reduce((a, r) => a | big(r.permissions), 0n);
      const app = apps.get(id);
      const about = app ? String(app.description || '').trim().slice(0, 600) : was?.about || null;
      let audit = js(old?.audit, null);
      if (added && asked < AUDIT_MAX && Date.now() < end) {
        asked += 1;
        const r = await readable(client.rest.get(Routes.guildAuditLog(gid), { query: new URLSearchParams({ user_id: id, limit: '100' }) })).catch(() => null);
        if (r) audit = R.auditOf((r.audit_log_entries || []).filter((x) => x.user_id === id));
      } else if (added) skipped += 1;
      const inn = (added?.audit_log_entries || []).find((x) => x.target_id === id);
      const who = inn?.user_id ? { id: inn.user_id, name: clean((added.users || []).find((x) => x.id === inn.user_id)?.username, 40) || 'Cuenta', at: R.timeOf(inn.id) } : js(old?.added_by, null);
      const hooks = webhooks ? webhooks.filter((w) => w.user?.id === id).length : null;
      const activity = js(old?.activity, {});
      const managed = list.filter((r) => r.managed).reduce((a, r) => a | big(r.permissions), 0n);
      const danger = R.PERMS.filter(([, , d]) => d).reduce((a, [b]) => a | b, 0n);
      const above = Math.max(0, ...list.map((r) => r.position)) > top;
      const b = black.get(id); const flags = Number(u.public_flags ?? was?.flags ?? 0);
      const name = clean(u.global_name || u.username, 60) || id;
      const ev = R.evaluate({
        bot: { id, name, verified: !!(flags & R.VERIFIED), about, created: R.timeOf(id), cmds: Object.keys(js(was?.cmds, {})) },
        here: { bits, above, app: app ? true : about ? 'known' : false, audit, hooks, seen: seenOf(activity, now), shared: list.filter((r) => !r.managed && big(r.permissions) & danger & ~managed).map((r) => clean(r.name, 40)).slice(0, 5) },
        black: b?.status === 'on' ? { reason: clean(b.reason, 160), at: b.onAt } : null, ok: js(old?.ok, {}), now,
      });
      const row = {
        id, name, username: clean(u.username, 40), avatar: u.avatar || null, flags, about, perms: String(bits), ...ev,
        roles: list.sort((p, q) => q.position - p.position).map((r) => ({ id: r.id, name: clean(r.name, 40), color: r.color || 0, managed: !!r.managed })).slice(0, 25),
      };
      await db.run(`INSERT INTO intel_seen (guild_id, bot_id, perms, roles, above, joined_at, added_by, audit, hooks, findings, score, base, conf, first_seen, analyzed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (guild_id, bot_id) DO UPDATE SET perms = excluded.perms, roles = excluded.roles, above = excluded.above, joined_at = excluded.joined_at, added_by = excluded.added_by,
          audit = excluded.audit, hooks = excluded.hooks, findings = excluded.findings, score = excluded.score, base = excluded.base, conf = excluded.conf, analyzed_at = excluded.analyzed_at, left_at = NULL`,
      gid, id, row.perms, JSON.stringify(row.roles), above ? 1 : 0, m.joined_at ? Date.parse(m.joined_at) : null, who ? JSON.stringify(who) : null, audit ? JSON.stringify(audit) : null, hooks,
      JSON.stringify(ev.findings), ev.score, ev.base, ev.conf, old?.first_seen || now, now);
      // Lo que ha cambiado, al historial
      const fresh = !old || old.left_at;
      if (fresh) { await event(id, gid, 'in', ev.score, who ? { by: who } : null); news.push({ ...row, who }); } else {
        if (old.perms !== row.perms) { const x = big(old.perms); await event(id, gid, 'perms', ev.score, { plus: R.permNames(bits & ~x), minus: R.permNames(x & ~bits) }); }
        const had = new Set(js(old.findings, []).map((f) => f.id));
        const bad = ev.findings.filter((f) => !had.has(f.id) && f.weight && !f.ok && ['high', 'critical'].includes(f.sev));
        for (const f of bad) await event(id, gid, 'problem', ev.score, { id: f.id, title: f.title, state: f.state, sev: f.sev });
        const sure = bad.filter((f) => f.state === 'confirmed' && f.id !== 'blacklist'); // de la lista negra ya avisa su módulo
        if (sure.length) problems.push({ ...row, found: sure });
      }
      const last = await db.get("SELECT at, score FROM intel_events WHERE bot_id = ? AND guild_id = ? AND kind IN ('scan', 'in') ORDER BY at DESC LIMIT 1", id, gid);
      if (!fresh && (by || !last || Number(last.score) !== ev.score || now - Number(last.at) > 7 * DAY)) await event(id, gid, 'scan', ev.score, by ? { by: clean(by, 40) } : null);
      return row;
    };
    const rows = [];
    for (let i = 0; i < bots.length; i += 4) rows.push(...await Promise.all(bots.slice(i, i + 4).map(one)));

    if (!only) {
      // Los que ya no están. Se pregunta por cada uno: con muchos miembros la lista puede venir incompleta
      const here = new Set(bots.map((m) => m.user.id));
      for (const r of [...hold.values()].filter((x) => !x.left_at && !here.has(x.bot_id)).slice(0, 25)) {
        if (!(await client.rest.get(Routes.guildMember(gid, r.bot_id)).then(() => true, (err) => err?.status !== 404))) await gone(gid, r.bot_id);
      }
      await db.kvSet(guildKey(gid), { at: now, first: prev?.first || now, bots: bots.length, can: { apps: !!integrations, audit: !!added, hooks: !!webhooks }, skipped });
    }
    await share(rows);
    views.clear();
    const first = !prev;
    if (!first && (news.length || problems.length)) await tell(client, gid, { news: by ? [] : news, problems, cfg }).catch((e) => console.error('[bot intelligence] aviso', e?.message || e));
    return { bots: rows.length, news: news.length, first };
  } finally { await db.kvDel(lock).catch(() => {}); }
}

/** Fichas de varios bots: Map id → fila. */
async function cards(ids) {
  if (!ids.length) return new Map();
  return new Map((await db.all(`SELECT * FROM intel_bots WHERE bot_id IN (${ids.map(() => '?').join(', ')})`, ...ids)).map((r) => [r.bot_id, r]));
}

/** Pone al día la ficha compartida con lo visto en todos los servidores. */
async function share(rows) {
  const now = Date.now();
  for (let i = 0; i < rows.length; i += 10) {
    const part = rows.slice(i, i + 10);
    const all = await db.all(`SELECT bot_id, findings, base, conf, activity FROM intel_seen
      WHERE left_at IS NULL AND base IS NOT NULL AND bot_id IN (${part.map(() => '?').join(', ')})`, ...part.map((r) => r.id));
    const was = await cards(part.map((r) => r.id));
    for (const r of part) {
      const seen = all.filter((x) => x.bot_id === r.id);
      const cmds = {}; // comando → en cuántos servidores se ha visto
      for (const x of seen) for (const c of Object.keys(js(x.activity, {}).cmds || {})) cmds[c] = (cmds[c] || 0) + 1;
      const m = R.merge(seen.map((x) => ({ findings: js(x.findings, []), base: Number(x.base), conf: Number(x.conf) })));
      const purposes = R.purposesOf({ name: r.name, about: r.about, cmds: Object.keys(cmds) });
      await db.run(`INSERT INTO intel_bots (bot_id, name, username, avatar, flags, about, cmds, purposes, score, conf, findings, servers, first_seen, last_seen, analyzed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (bot_id) DO UPDATE SET name = excluded.name, username = excluded.username, avatar = excluded.avatar, flags = excluded.flags, about = excluded.about, cmds = excluded.cmds,
          purposes = excluded.purposes, score = excluded.score, conf = excluded.conf, findings = excluded.findings, servers = excluded.servers, last_seen = excluded.last_seen, analyzed_at = excluded.analyzed_at`,
      r.id, r.name, r.username, r.avatar, r.flags, r.about, JSON.stringify(cmds), JSON.stringify(purposes), m.score, m.conf, JSON.stringify(m.findings), seen.length, now, now, now);
      const old = was.get(r.id);
      const last = old && await db.get("SELECT at FROM intel_events WHERE bot_id = ? AND guild_id IS NULL AND kind = 'scan' ORDER BY at DESC LIMIT 1", r.id);
      if (!last || Number(old.score) !== m.score || now - Number(last.at) > 7 * DAY) await event(r.id, null, 'scan', m.score);
    }
  }
}

/** El bot ya no está en `gid`: la ficha se queda, con lo último que se supo. */
async function gone(gid, id) {
  const r = await db.run('UPDATE intel_seen SET left_at = ? WHERE guild_id = ? AND bot_id = ? AND left_at IS NULL', Date.now(), gid, id);
  if (!r?.changes) return false;
  await event(id, gid, 'out');
  const n = await db.get('SELECT COUNT(*) AS n FROM intel_seen WHERE bot_id = ? AND left_at IS NULL', id);
  await db.run('UPDATE intel_bots SET servers = ? WHERE bot_id = ?', Number(n.n), id);
  views.clear();
  return true;
}

// ───────── Bot 24 h: entra o sale un bot ─────────
const waiting = new Set();
function joined(client, m) {
  if (!m.user?.bot || m.id === client.user?.id || waiting.has(`${m.guild.id}:${m.id}`)) return;
  const key = `${m.guild.id}:${m.id}`; waiting.add(key);
  setTimeout(async () => {
    waiting.delete(key);
    try {
      const cfg = await require('../../config').loadConfig(m.guild.id);
      if (cfg.botIntel?.enabled && await db.kvGet(guildKey(m.guild.id))) await scan(client, m.guild.id, { only: m.id, cfg });
    } catch (e) { if (e?.status !== 404) console.error('[bot intelligence] entrada', e?.message || e); }
  }, module.exports.SETTLE_MS).unref?.();
}
function left(m) {
  if (m.user?.bot) gone(m.guild.id, m.id).catch((e) => console.error('[bot intelligence] salida', e?.message || e));
}

// ───────── Revisión diaria ─────────
let lookAt = 0; let cleanAt = 0;
async function processDue(client, { budget = 15_000, now = Date.now(), guilds = null } = {}) {
  if (now < lookAt) return null;
  lookAt = now + LOOK_MS;
  const { listBotGuilds } = require('../../discord/client');
  const list = (guilds || (client.guilds?.cache?.size ? [...client.guilds.cache.keys()] : (await listBotGuilds()).map((g) => g.id)));
  const at = new Map((await db.all("SELECT k, v FROM kv WHERE k LIKE 'intel:g:%'")).map((r) => [r.k.slice(8), js(r.v, {}).at || 0]));
  const told = new Set((await db.all("SELECT k FROM kv WHERE k LIKE 'intel:rep:%'")).map((r) => r.k.slice(10)));
  const due = list.filter((id) => now - (at.get(id) || 0) > EVERY).sort((a, b) => (at.get(a) || 0) - (at.get(b) || 0));
  const end = Date.now() + budget; let done = 0;
  for (const gid of due) {
    if (done && Date.now() > end - 5_000) { lookAt = now; break; } // el resto, en la siguiente vuelta
    const cfg = await require('../../config').loadConfig(gid).catch(() => null);
    if (!cfg?.botIntel?.enabled) continue;
    await scan(client, gid, { cfg, budget: Math.max(5_000, end - Date.now()) }).then(async () => {
      done += 1; told.add(gid);
      await report(client, gid, { cfg }).catch((e) => console.error('[bot intelligence] informe', gid, e?.message || e));
    }, async (e) => {
      if (e?.status === 429) return;
      console.error('[bot intelligence]', gid, e?.message || e);
      await db.kvSet(guildKey(gid), { ...((await db.kvGet(guildKey(gid))) || {}), at: now - EVERY + 3_600_000 }).catch(() => {}); // se prueba otra vez en una hora
    });
  }
  // Servidores ya revisados que nunca han tenido su informe: no hace falta esperar a la siguiente revisión
  for (const gid of list.filter((id) => at.get(id) && !told.has(id))) {
    if (Date.now() > end - 3_000) { lookAt = now; break; }
    await report(client, gid).catch((e) => console.error('[bot intelligence] informe', gid, e?.message || e));
  }
  if (now > cleanAt) {
    cleanAt = now + 6 * 3_600_000;
    await db.run('DELETE FROM intel_events WHERE at < ?', now - 365 * DAY);
    // Servidores de los que ASTRIX ya no está (o con el módulo apagado hace un mes): sus datos fuera
    if (list.length) for (const [id, t] of at) if (now - t > (list.includes(id) ? 30 : 7) * DAY) await forget(id);
  }
  return done;
}

/** Borra lo guardado de un servidor. La ficha compartida de cada bot se queda. */
async function forget(gid) {
  const ids = (await db.all('SELECT bot_id FROM intel_seen WHERE guild_id = ?', gid)).map((r) => r.bot_id);
  await db.run('DELETE FROM intel_seen WHERE guild_id = ?', gid);
  await db.run('DELETE FROM intel_events WHERE guild_id = ?', gid);
  await db.kvDel(guildKey(gid)); await db.kvDel(reportKey(gid));
  for (const id of ids) await db.run('UPDATE intel_bots SET servers = (SELECT COUNT(*) FROM intel_seen WHERE bot_id = ? AND left_at IS NULL) WHERE bot_id = ?', id, id);
  views.clear();
}

/** Avisos en el servidor donde está el bot: uno por bot nuevo y uno por problema grave confirmado. */
async function tell(client, gid, { news, problems, cfg = null }) {
  const c = cfg || await require('../../config').loadConfig(gid);
  const s = c.botIntel;
  if (!s?.enabled) return;
  const cardsOut = require('./intelCards');
  if (s.notifyNew) for (const b of news.slice(0, 5)) await cardsOut.sendNew(client, c, gid, b);
  if (s.notifyRisk) for (const b of problems.slice(0, 5)) await cardsOut.sendRisk(client, c, gid, b);
}

/** Dónde va el informe: el canal elegido o el de registros. `chosen`: lo eligió el servidor a propósito para esto. */
function reportChannel(cfg) {
  if (cfg.botIntel?.reportChannel) return { id: cfg.botIntel.reportChannel, chosen: true };
  return { id: cfg.logs?.channel || cfg.general?.logChannel || cfg.botIntel?.channel || require('./guard').alertChannel(cfg), chosen: false };
}
/** ¿Lo ve todo el mundo? Enseñar ahí los puntos débiles ayudaría a quien quiera atacar. */
async function openToAll(client, gid, ch) {
  const [c, roles] = await Promise.all([client.rest.get(Routes.channel(ch)), client.rest.get(Routes.guildRoles(gid))]);
  if (c.guild_id && c.guild_id !== gid) throw Object.assign(new Error('otro servidor'), { status: 404 });
  const VIEW = 1n << 10n; const o = (c.permission_overwrites || []).find((x) => x.id === gid);
  if (o && big(o.allow) & VIEW) return true;
  if (o && big(o.deny) & VIEW) return false;
  return !!(big(roles.find((r) => r.id === gid)?.permissions) & VIEW);
}
const REPORT_WHY = {
  nochannel: 'No hay ningún canal de registros. Elige uno en los ajustes.',
  open: 'El canal de registros lo puede ver todo el mundo. Elige a propósito el canal del informe en los ajustes.',
  denied: 'ASTRIX no puede escribir en ese canal o ya no existe.',
  empty: 'Todavía no hay ningún bot analizado en tu servidor.',
};
/**
 * Publica en los registros del servidor los problemas de SUS bots, con su prueba. Lo de otros servidores no sale.
 * Solo (`by` vacío): si algo ha cambiado desde el último. A mano (`by`): siempre. `only`: el informe de un bot.
 */
async function report(client, gid, { cfg = null, by = null, only = null } = {}) {
  const c = cfg || await require('../../config').loadConfig(gid);
  if (!c.botIntel?.enabled || (!by && !c.botIntel.report)) return { sent: false, why: 'off' };
  const now = Date.now(); const prev = await db.kvGet(reportKey(gid));
  const rows = await db.all(`SELECT s.bot_id, s.score, s.conf, s.findings, s.analyzed_at, b.name, b.avatar, b.flags FROM intel_seen s JOIN intel_bots b ON b.bot_id = s.bot_id
    WHERE s.guild_id = ? AND s.left_at IS NULL AND s.score IS NOT NULL ORDER BY s.score, b.name`, gid);
  const bots = rows.filter((r) => !only || r.bot_id === only).map((r) => ({
    id: r.bot_id, name: r.name, avatar: r.avatar, score: Number(r.score), at: Number(r.analyzed_at), found: js(r.findings, []).filter((f) => f.weight && !f.ok && f.state !== 'unverifiable'),
  }));
  const sig = JSON.stringify(bots.filter((b) => b.found.length).map((b) => `${b.id}:${b.found.map((f) => `${f.id}.${f.state[0]}`).sort()}`).sort());
  const out = async (why) => { if (!only) await db.kvSet(reportKey(gid), { ...(prev || {}), at: now, why, ...(why ? {} : { sent: now, sig }) }); return { sent: !why, why: why || null }; };
  if (!bots.length) return out('empty');
  if (!by && prev?.sent && (prev.sig === sig || now - prev.sent < 20 * 3_600_000)) return { sent: false, why: 'same' };
  const ch = reportChannel(c);
  if (!ch.id) return out('nochannel');
  try {
    if (!ch.chosen && await openToAll(client, gid, ch.id)) return await out('open');
    await require('./intelCards').sendReport(client, c, gid, ch.id, bots, { by, only });
  } catch (e) {
    if ([401, 403, 404].includes(e?.status)) return out('denied');
    throw e;
  }
  return out(null);
}

// ───────── Lo que se enseña (panel y /botscan) ─────────
const views = new Map(); // caché corta: la misma pregunta desde varios sitios
async function memo(key, ms, fn) {
  const m = views.get(key);
  if (m && Date.now() - m.at < ms) return m.promise;
  if (views.size > 200) views.clear();
  const promise = fn(); views.set(key, { at: Date.now(), promise });
  promise.catch(() => views.delete(key));
  return promise;
}
const num = (v) => (v == null ? null : Number(v));
const basic = (r) => ({
  id: r.bot_id, name: r.name, username: r.username, avatar: avatarUrl(r.bot_id, r.avatar), verified: !!(Number(r.flags) & R.VERIFIED), created: R.timeOf(r.bot_id),
  purposes: js(r.purposes, []).map((k) => R.PURPOSE_NAME[k]).filter(Boolean), score: num(r.score), risk: r.score == null ? null : R.riskOf(Number(r.score)), servers: Number(r.servers), firstSeen: num(r.first_seen), analyzedAt: num(r.analyzed_at),
});
const RANGE = { low: [80, 100], medium: [60, 79], high: [35, 59], critical: [0, 34] };

/** Lista con buscador, filtro de riesgo y páginas. `where`: 'here' (la nota de aquí) o 'all' (la compartida). */
async function list(gid, { q = '', level = '', where = 'all', page = 0, size = PAGE } = {}) {
  const here = where === 'here'; const p = [gid]; const cond = [];
  const score = here ? 's.score' : 'b.score';
  if (here) cond.push('s.bot_id IS NOT NULL AND s.left_at IS NULL');
  const text = String(q || '').trim().slice(0, 60);
  if (isId(text)) { cond.push('b.bot_id = ?'); p.push(text); } else if (text) { const like = `%${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`; cond.push('(lower(b.name) LIKE ? OR lower(b.username) LIKE ? OR b.bot_id LIKE ?)'); p.push(like, like, like); }
  if (RANGE[level]) { cond.push(`${score} BETWEEN ? AND ?`); p.push(...RANGE[level]); }
  const from = `FROM intel_bots b LEFT JOIN intel_seen s ON s.bot_id = b.bot_id AND s.guild_id = ? ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''}`;
  const total = Number((await db.get(`SELECT COUNT(*) AS n ${from}`, ...p)).n);
  const pages = Math.max(1, Math.ceil(total / size)); const n = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const rows = await db.all(`SELECT b.*, s.score AS mine, s.left_at AS out_at, s.bot_id AS near ${from} ORDER BY ${score} ASC, b.name ASC LIMIT ? OFFSET ?`, ...p, size, n * size);
  return {
    total, pages, page: n,
    bots: rows.map((r) => { const x = basic(r); const s = here ? num(r.mine) : x.score; return { ...x, score: s, risk: s == null ? null : R.riskOf(s), here: !!r.near && !r.out_at }; }),
  };
}

const eventOf = (e, names) => ({ at: Number(e.at), kind: e.kind, score: num(e.score), detail: js(e.detail, null), here: names ? undefined : e.guild_id ? true : undefined, server: names && e.guild_id ? names.get(e.guild_id) || e.guild_id : null });

/**
 * Ficha de un bot vista desde `gid`. `full` (solo la cuenta creadora): además, en qué servidores está.
 * De los demás servidores solo salen números.
 */
async function card(gid, id, { full = false, names = null } = {}) {
  if (!isId(id)) throw fail('Ese ID no es válido.');
  const b = (await cards([id])).get(id);
  if (!b) return null;
  const s = await db.get('SELECT * FROM intel_seen WHERE guild_id = ? AND bot_id = ?', gid, id);
  const ev = full ? await db.all('SELECT * FROM intel_events WHERE bot_id = ? ORDER BY at DESC LIMIT 60', id)
    : await db.all("SELECT * FROM intel_events WHERE bot_id = ? AND (guild_id = ? OR (guild_id IS NULL AND kind = 'scan')) ORDER BY at DESC LIMIT 60", id, gid);
  const cmds = js(b.cmds, {}); const n = Number(b.servers);
  const out = {
    ...basic(b), about: b.about || null, conf: num(b.conf), confidence: R.confOf(Number(b.conf || 0)), findings: js(b.findings, []),
    // Un comando propio de un solo servidor podría delatarlo: fuera de él solo salen los vistos en dos o más
    cmds: Object.entries(cmds).filter(([c, k]) => full || k > 1 || js(s?.activity, {}).cmds?.[c]).sort((p, q) => q[1] - p[1]).map(([c]) => c).slice(0, 40),
    history: ev.map((e) => ({ ...eventOf(e, full ? names || new Map() : null), all: !e.guild_id })),
    here: null, places: null,
  };
  if (s && !s.left_at) {
    const a = js(s.activity, {}); const seen = seenOf(a); const bits = big(s.perms); const audit = js(s.audit, null);
    out.here = {
      score: Number(s.score), risk: R.riskOf(Number(s.score)), conf: Number(s.conf), confidence: R.confOf(Number(s.conf)), findings: js(s.findings, []), analyzedAt: num(s.analyzed_at),
      perms: R.PERMS.filter(([b1]) => bits & b1).map(([b1, name, danger]) => ({ name, danger, used: audit && b1 !== 8n ? !!(big(audit.used) & b1) : null })) /* «Administrador» no deja rastro propio: no se dice si lo usa */, roles: js(s.roles, []), above: !!Number(s.above),
      joinedAt: num(s.joined_at), firstSeen: num(s.first_seen), addedBy: js(s.added_by, null), hooks: num(s.hooks), actions: audit?.counts || null,
      activity: { msgs: seen.msgs, days: seen.days, last: seen.last, everyone: seen.everyone, run: seen.run?.ans || null, daily: Object.fromEntries(Object.entries(a.daily || {}).map(([d, v]) => [d, v[0]])), cmds: Object.entries(seen.cmds).sort((p, q) => q[1] - p[1]).slice(0, 25) },
    };
  } else if (s) out.leftAt = Number(s.left_at);
  if (full) {
    out.places = (await db.all('SELECT guild_id, score, first_seen, left_at, added_by FROM intel_seen WHERE bot_id = ? ORDER BY left_at IS NOT NULL, first_seen DESC LIMIT 100', id))
      .map((r) => ({ id: r.guild_id, name: names?.get(r.guild_id) || r.guild_id, score: num(r.score), since: Number(r.first_seen), leftAt: num(r.left_at), addedBy: js(r.added_by, null) }));
  }
  out.servers = n;
  return out;
}

/** Un bot que ASTRIX aún no ha visto: solo lo que Discord cuenta de cualquiera. Sin nota, porque no hay con qué ponerla. */
async function outside(client, id) {
  if (!isId(id)) throw fail('Ese ID no es válido.');
  return memo(`out:${id}`, 10 * 60_000, async () => {
    const u = await client.rest.get(Routes.user(id)).catch((err) => { if (err?.status === 404) return null; throw err; });
    if (!u) return null;
    if (!u.bot) return { person: true };
    const e = await require('./blacklist').get(id).catch(() => null);
    return { unseen: true, id, name: clean(u.global_name || u.username), username: clean(u.username, 40), avatar: avatarUrl(id, u.avatar), verified: !!((u.public_flags || 0) & R.VERIFIED), created: R.timeOf(id), black: e?.status === 'on' };
  });
}

/** Cifras para la portada del apartado. */
async function overview(gid) {
  const base = await memo('all', 60_000, async () => {
    const now = Date.now();
    const rows = await db.all('SELECT score, findings, first_seen FROM intel_bots ORDER BY last_seen DESC LIMIT 3000');
    const risk = { low: 0, medium: 0, high: 0, critical: 0 }; const issues = new Map(); const days = {};
    for (let i = 29; i >= 0; i--) days[today(now - i * DAY)] = 0;
    for (const r of rows) {
      if (r.score != null) risk[R.riskOf(Number(r.score))] += 1;
      const d = today(Number(r.first_seen)); if (d in days) days[d] += 1;
      for (const f of js(r.findings, [])) if (f.weight) issues.set(f.id, { title: f.title, n: (issues.get(f.id)?.n || 0) + 1 });
    }
    const c = await db.get(`SELECT (SELECT COUNT(*) FROM intel_bots) AS bots, (SELECT COUNT(*) FROM kv WHERE k LIKE 'intel:g:%') AS servers,
      (SELECT COUNT(*) FROM intel_events WHERE kind IN ('scan', 'in')) AS scans, (SELECT AVG(score) FROM intel_bots) AS mean`);
    return {
      bots: Number(c.bots), servers: Number(c.servers), scans: Number(c.scans), mean: c.mean == null ? null : Math.round(Number(c.mean)), risk, days,
      issues: [...issues.values()].sort((a, b) => b.n - a.n).slice(0, 6),
      latest: (await db.all('SELECT * FROM intel_bots ORDER BY first_seen DESC, bot_id DESC LIMIT 8')).map(basic),
    };
  });
  const mine = await db.all('SELECT score FROM intel_seen WHERE guild_id = ? AND left_at IS NULL', gid);
  const st = await db.kvGet(guildKey(gid)); const rep = await db.kvGet(reportKey(gid));
  return { ...base, here: { bots: mine.length, bad: mine.filter((r) => Number(r.score) < 60).length, at: st?.first ? st.at : null, can: st?.can || null, report: rep ? { sent: rep.sent || null, why: REPORT_WHY[rep.why] || null } : null } };
}

/** El servidor da por bueno un problema (o lo quita). No cambia la nota que ven los demás. */
async function justify(gid, id, rule, { on = true, by = null } = {}) {
  const s = await db.get('SELECT findings, ok FROM intel_seen WHERE guild_id = ? AND bot_id = ? AND left_at IS NULL', gid, id);
  const list = js(s?.findings, []); const f = list.find((x) => x.id === rule);
  if (!f) throw fail('Ese problema ya no aparece en la ficha.', 404);
  if (rule === 'blacklist' || !f.weight) throw fail('Eso no se puede dar por bueno.');
  const ok = js(s.ok, {});
  if (on) { ok[rule] = { by: clean(by, 40), at: Date.now() }; f.ok = ok[rule]; } else { delete ok[rule]; delete f.ok; }
  const { score } = R.scores(list);
  await db.run('UPDATE intel_seen SET ok = ?, findings = ?, score = ? WHERE guild_id = ? AND bot_id = ?', JSON.stringify(ok), JSON.stringify(list), score, gid, id);
  await event(id, gid, on ? 'ok' : 'unok', score, { title: f.title, by: clean(by, 40) });
  return score;
}

module.exports = {
  edited: (data) => health.edited(data, rec),
  SETTLE_MS, note, flush, scan, joined, left, gone, forget, processDue, report, REPORT_WHY, list, card, outside, overview, justify, isId, avatarUrl,
  _reset() { live.clear(); views.clear(); waiting.clear(); lookAt = 0; cleanAt = 0; flushedAt = Date.now(); }, _live: live,
};
