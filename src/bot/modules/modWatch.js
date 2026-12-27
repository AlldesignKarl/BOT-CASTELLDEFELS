/**
 * Vigía de moderación: se ejecuta cada minuto (aviso de cron-job.org en Vercel, o la pieza 24/7).
 *
 *  1. Lee las entradas nuevas del registro de auditoría de Discord → las publica en los registros y,
 *     si son mensajes bloqueados por la automoderación, suma infracciones (y castiga si toca).
 *  2. Flood: mira solo los canales con mensajes nuevos (Discord dice cuál fue el último mensaje de cada
 *     canal) y busca a quien escribe demasiado rápido o repite lo mismo. Borra el flood y suma infracción.
 *
 * Como el vigía de miembros, en una revisión sin novedades NO toca la base de datos (la gratuita se duerme):
 * los cursores van en memoria y la configuración se recarga como mucho una vez por hora.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const { loadConfig } = require('../../config');
const logs = require('./logs');
const automod = require('./automod');
const freeze = require('./freeze');
const PROPIO = [require('./templates').REASON, require('./wipe').REASON, require('./wipe').ROLES_REASON];
const guard = require('./guard');

const CFG_TTL = 60 * 60_000;
const CURSOR_TTL = 90 * 86_400_000;
const COLD_LOOKBACK = 3 * 60_000; // instancia nueva: se repasan los últimos 3 min (cada entrada se procesa una sola vez)
const SAVED_CURSOR_MAX_AGE = 6 * 3_600_000; // tras un reinicio, se recupera lo pendiente de las últimas 6 h
const STRIKE_MAX_AGE = 15 * 60_000; // no se castiga por bloqueos de hace más de 15 min (p. ej. tras una caída)
const RECENT_MS = 150_000;
const CHANNEL_TYPES = new Set([0, 2, 5, 13]); // texto, voz (chat), anuncios, escenario
const MAX_CHANNEL_FETCH = 40;
const MEMBER_TTL = 10 * 60_000;
const EPOCH = 1420070400000n;

const guilds = new Map(); // guildId → estado en memoria
let lastRun = 0;

const snowflakeAt = (ms) => ((BigInt(Math.floor(ms)) - EPOCH) << 22n).toString();
const big = (id) => { try { return BigInt(id); } catch { return 0n; } };

function stateOf(gid) {
  if (!guilds.has(gid)) {
    guilds.set(gid, {
      audit: { cursor: null, ok: null, reason: null, lastAt: 0, lastEntries: 0 },
      flood: { ready: false, ok: null, reason: null, lastAt: 0, channels: 0, contentSeen: false, messagesSeen: 0, detected: 0 },
      chans: new Map(), skip: new Map(), recent: new Map(), members: new Map(),
    });
  }
  return guilds.get(gid);
}

/** Roles de un miembro (con caché de 10 min). null si no está. */
async function memberRoles(client, gid, st, uid) {
  const hit = st.members.get(uid);
  if (hit && Date.now() - hit.at < MEMBER_TTL) return hit.roles;
  // La lista de miembros se descarga cada minuto: si está reciente, no hace falta preguntar uno a uno
  const known = require('./memberWatch').rolesOf(gid, uid);
  const m = known ? { roles: known } : await client.rest.get(Routes.guildMember(gid, uid)).catch(() => null);
  const roles = m ? m.roles || [] : null;
  st.members.set(uid, { roles, at: Date.now() });
  if (st.members.size > 500) st.members.delete(st.members.keys().next().value);
  return roles;
}

function strikeKind(item) {
  const name = String(item.rule || '');
  if (name.startsWith(automod.RULE_PREFIX)) {
    const k = name.slice(automod.RULE_PREFIX.length).toLowerCase();
    if (k.startsWith('insultos') || k.startsWith('listas')) return 'insultos';
    if (k.startsWith('enlaces')) return 'enlaces';
    if (k.startsWith('spam')) return 'spam';
    if (k.startsWith('menciones')) return 'menciones';
  }
  return { 1: 'palabras', 3: 'spam', 4: 'insultos', 5: 'menciones' }[Number(item.trigger)] || 'automod';
}

// ───────────────────────── 1. Registro de auditoría ─────────────────────────
async function pollAudit(client, gid, cfg, st, { getGuild, now }) {
  const A = st.audit;
  const route = Routes.guildAuditLog(gid);
  if (!A.cursor) {
    const saved = await db.kvGet(`modwatch:audit:${gid}`).catch(() => null);
    if (saved?.id && now - saved.at < SAVED_CURSOR_MAX_AGE) {
      A.cursor = saved.id;
    } else if (saved?.id) {
      // El servidor ya se vigilaba: no se salta nada de lo que haya pasado mientras arrancaba esta instancia
      const back = snowflakeAt(now - COLD_LOOKBACK);
      A.cursor = big(saved.id) > big(back) ? saved.id : back;
    } else {
      try {
        const r = await client.rest.get(route, { query: new URLSearchParams({ limit: '1' }) });
        const last = r.audit_log_entries?.[0]?.id;
        A.cursor = last && big(last) > big(snowflakeAt(now - 60_000)) ? last : snowflakeAt(now - 1000);
        Object.assign(A, { ok: true, reason: null, lastAt: now });
        await db.kvSet(`modwatch:audit:${gid}`, { id: A.cursor, at: now }, CURSOR_TTL).catch(() => {});
        return { baseline: true };
      } catch (err) {
        Object.assign(A, { ok: false, reason: err?.status === 403 || err?.code === 50013 ? 'permiso' : 'error', lastAt: now });
        return { skipped: A.reason };
      }
    }
  }
  let r;
  try {
    r = await client.rest.get(route, { query: new URLSearchParams({ limit: '100', after: A.cursor }) });
  } catch (err) {
    Object.assign(A, { ok: false, reason: err?.status === 403 || err?.code === 50013 ? 'permiso' : 'error', lastAt: now });
    return { skipped: A.reason };
  }
  Object.assign(A, { ok: true, reason: null, lastAt: now });
  const entries = (r.audit_log_entries || []).filter((e) => big(e.id) > big(A.cursor)).sort((a, b) => (big(a.id) < big(b.id) ? -1 : 1));
  A.lastEntries = entries.length;
  if (!entries.length) return { entries: 0 };
  A.cursor = entries[entries.length - 1].id;

  const users = new Map((r.users || []).map((u) => [u.id, u]));
  const botId = client.user?.id;
  const ctx = { users, botId, cfg, guildId: gid, ignoredUsers: new Set() };
  const ignoreRoles = cfg.logs?.ignoreRoles || [];
  if (ignoreRoles.length) {
    for (const uid of new Set(entries.map((e) => e.user_id).filter((u) => u && u !== botId))) {
      const roles = await memberRoles(client, gid, st, uid);
      if (roles?.some((x) => ignoreRoles.includes(x))) ctx.ignoredUsers.add(uid);
    }
  }

  const items = [];
  const strikes = [];
  const claimed = [];
  const punishOn = cfg.automod?.enabled && cfg.automod?.punish;
  for (const e of entries) {
    // Aunque haya dos instancias a la vez, cada entrada se procesa una sola vez
    if (!(await db.lock(`al:${gid}:${e.id}`, 3 * 86_400_000))) continue;
    claimed.push(e);
    if (e.user_id === botId && PROPIO.some((r) => e.reason?.startsWith(r))) continue; // montar una plantilla o vaciar el servidor: un solo aviso, no uno por canal
    const item = logs.describe(e, ctx);
    if (!item) continue;
    if (item.strike && punishOn && item.offender && now - logs.snowflakeTime(e.id) < STRIKE_MAX_AGE) {
      strikes.push({ userId: item.offender, kind: strikeKind(item), detail: item.rule, t: logs.snowflakeTime(e.id) });
    }
    if (logs.allowed(item, ctx)) items.push(item);
  }
  // Un mismo mensaje puede saltar varias reglas a la vez: en 5 s cuenta como una sola infracción
  const merged = [];
  for (const s of strikes.sort((a, b) => a.t - b.t)) {
    const prev = merged.findLast?.((x) => x.userId === s.userId) || [...merged].reverse().find((x) => x.userId === s.userId);
    if (prev && s.t - prev.t < 5000) continue;
    merged.push(s);
  }
  // Seguridad (antinuke, bots, administrador): antes que nada, para frenar cuanto antes
  const guarded = guard.wantsAudit(cfg) ? await guard.onAuditEntries(client, gid, cfg, claimed, { getGuild, now }).catch((e) => { console.error('[seguridad]', gid, e?.message || e); return []; }) : [];
  await freeze.onEntries(client, gid, cfg, claimed, { getGuild }).catch((e) => console.error('[congelado]', gid, e?.message || e));
  const sent = items.length ? await logs.send(client, gid, items, cfg) : 0;
  const punished = merged.length ? await automod.addStrikes(client, gid, merged, { getGuild }) : [];
  await db.kvSet(`modwatch:audit:${gid}`, { id: A.cursor, at: now }, CURSOR_TTL).catch(() => {});
  return { entries: entries.length, logged: sent, strikes: merged.length, punished: punished.filter((p) => p.applied).length, security: guarded.length };
}

// ───────────────────────── 2. Flood ─────────────────────────
async function pool(list, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) {
      const k = i++;
      out[k] = await fn(list[k]).catch((err) => ({ error: err }));
    }
  }));
  return out;
}

async function pollFlood(client, gid, cfg, st, { getGuild, now, floodOn = true, shieldOn = false, aiOn = false }) {
  const F = st.flood;
  const a = cfg.automod;
  let channels;
  try {
    channels = await client.rest.get(Routes.guildChannels(gid));
  } catch (err) {
    Object.assign(F, { ok: false, reason: 'error', lastAt: now });
    return { skipped: 'error' };
  }
  // Canales exentos y los propios canales de registros/avisos (ahí solo escriben el bot y Discord)
  const logChans = [a.alertChannel, cfg.logs?.channel, cfg.logs?.modChannel, cfg.logs?.memberChannel, cfg.general?.logChannel, cfg.shield?.alertChannel, cfg.security?.alertChannel].filter(Boolean);
  // Con el escudo antirraid se leen todos los canales; los exentos de la automoderación solo se saltan para el flood
  const exempt = new Set(shieldOn || aiOn ? logChans : [...(a.exemptChannels || []), ...logChans]);
  const floodExempt = new Set(a.exemptChannels || []);
  const parentOf = new Map(channels.map((c) => [c.id, c.parent_id]));
  const watch = channels.filter((c) => CHANNEL_TYPES.has(c.type) && !exempt.has(c.id) && !exempt.has(c.parent_id));
  Object.assign(F, { ok: true, reason: null, lastAt: now, channels: watch.length });
  // Primera vez: solo se apunta dónde está cada canal (nunca se revisa lo antiguo)
  if (!F.ready) {
    for (const c of watch) st.chans.set(c.id, c.last_message_id || '0');
    F.ready = true;
    return { baseline: true, channels: watch.length };
  }
  const changed = [];
  for (const c of watch) {
    const cur = st.chans.get(c.id);
    if (cur === undefined) { st.chans.set(c.id, c.last_message_id || '0'); continue; } // canal nuevo
    if (!c.last_message_id || big(c.last_message_id) <= big(cur)) continue;
    if ((st.skip.get(c.id) || 0) > now) continue;
    changed.push(c);
  }
  // Si hay más canales activos que el tope, primero los que llevan más tiempo sin leerse (ninguno se queda sin revisar)
  st.readAt = st.readAt || new Map();
  if (changed.length > MAX_CHANNEL_FETCH) changed.sort((x, y) => (st.readAt.get(x.id) || 0) - (st.readAt.get(y.id) || 0));
  for (const c of changed.slice(0, MAX_CHANNEL_FETCH)) st.readAt.set(c.id, now);
  const fetched = await pool(changed.slice(0, MAX_CHANNEL_FETCH), 6, async (c) => {
    const msgs = [];
    let after = st.chans.get(c.id);
    for (let page = 0; page < 3; page++) {
      let list;
      try {
        list = await client.rest.get(Routes.channelMessages(c.id), { query: new URLSearchParams({ limit: '100', after }) });
      } catch (err) {
        if (err?.status === 403 || [50001, 50013].includes(err?.code)) st.skip.set(c.id, now + 30 * 60_000);
        break;
      }
      if (!list.length) break;
      msgs.push(...list);
      after = list.reduce((m, x) => (big(x.id) > big(m) ? x.id : m), after);
      if (list.length < 100) break;
    }
    st.chans.set(c.id, msgs.length ? msgs.reduce((m, x) => (big(x.id) > big(m) ? x.id : m), st.chans.get(c.id)) : c.last_message_id);
    return msgs.map((m) => ({ ...m, channel_id: m.channel_id || c.id }));
  });

  // Escudo antirraid: revisa todo lo nuevo (estafas, hackeos, archivos, menciones…)
  const out = { channels: changed.length };
  if (shieldOn || aiOn) {
    const all = fetched.filter(Array.isArray).flat().map((m) => ({ ...m, parent_id: m.parent_id || parentOf.get(m.channel_id) || null }));
    if (all.some((m) => m.content)) F.contentSeen = true;
    let guildMemo;
    const loadGuild = async () => { if (guildMemo === undefined) guildMemo = getGuild ? await getGuild(gid).catch(() => null) : null; return guildMemo; };
    const staffRoles = new Set([...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])]);
    const modBits = 0x8n | 0x20n | 0x2000n | 0x4n | 0x2n | 0x10000000000n; // admin, gestionar servidor/mensajes, banear, expulsar, aislar
    let ownerId = null;
    const all2 = all.filter((m) => m.author && !m.author.bot);
    if (all2.length) ownerId = (await loadGuild())?.ownerId || null;
    const isExemptUser = (uid, roles) => {
      if (uid === ownerId || (cfg.security?.trustedUsers || []).includes(uid)) return true;
      if (!roles) return false;
      if (roles.some((r) => staffRoles.has(r))) return true;
      const gr = guildMemo?.roles?.cache;
      return !!gr && roles.some((r) => { const role = gr.get(r); return role && (BigInt(role.permissions?.bitfield ?? 0) & modBits); });
    };
    if (aiOn && all2.length) await loadGuild();
    const opts = { now, memberRoles: (uid) => memberRoles(client, gid, st, uid), isExemptUser };
    if (shieldOn) out.shield = await require('./shield').scan(client, gid, cfg, all, opts).catch((e) => { console.error('[escudo]', gid, e?.message || e); return { skipped: 'error' }; });
    // Moderación inteligente con IA
    if (aiOn) out.ai = await require('./aiMod').scan(client, gid, cfg, all, opts).catch((e) => { console.error('[ia moderación]', gid, e?.message || e); return { skipped: 'error' }; });
  }
  if (!floodOn) return out;

  // Mensajes nuevos de personas (no bots ni webhooks) → memoria reciente por usuario
  const touched = new Set();
  for (const list of fetched) {
    if (!Array.isArray(list)) continue;
    for (const m of list) {
      if (m.author?.bot || m.webhook_id || ![0, 19].includes(m.type ?? 0)) continue;
      if (floodExempt.has(m.channel_id) || floodExempt.has(parentOf.get(m.channel_id))) continue;
      F.messagesSeen++;
      if (m.content) F.contentSeen = true;
      const uid = m.author.id;
      if (!st.recent.has(uid)) st.recent.set(uid, []);
      st.recent.get(uid).push({ id: m.id, channelId: m.channel_id, t: Date.parse(m.timestamp) || logs.snowflakeTime(m.id), content: m.content || '' });
      touched.add(uid);
    }
  }
  for (const [uid, list] of st.recent) {
    const keep = list.filter((x) => now - x.t < RECENT_MS);
    if (keep.length) st.recent.set(uid, keep); else st.recent.delete(uid);
  }

  const exemptRoles = automod.exemptRoles(cfg);
  const found = [];
  for (const uid of touched) {
    const list = (st.recent.get(uid) || []).sort((x, y) => x.t - y.t);
    const hit = automod.detectFlood(list, a);
    if (!hit) continue;
    const roles = await memberRoles(client, gid, st, uid);
    st.recent.delete(uid); // lo detectado no se vuelve a contar
    if (roles && roles.some((r) => exemptRoles.includes(r))) continue;
    if (!(await db.lock(`am:flood:${gid}:${uid}:${hit.msgs[0].id}`, 3_600_000))) continue;
    found.push({ uid, hit });
  }
  if (!found.length) return { ...out, flood: 0 };

  F.detected += found.length;
  const items = [];
  const strikes = [];
  // Todo junto y en bloque por canal: mucho más rápido si son varias personas a la vez
  const gone = a.floodDelete ? await deleteMessages(client, found.flatMap((f) => f.hit.msgs), now) : new Set();
  for (const { uid, hit } of found) {
    const deleted = hit.msgs.filter((m) => gone.has(m.id)).length;
    const chans = [...new Set(hit.msgs.map((m) => m.channelId))].map((c) => `<#${c}>`).join(', ');
    items.push(logs.automodItem('🌊 Flood detectado', [
      `<@${uid}> ha escrito ${hit.detail} en ${chans}.`,
      a.floodDelete ? (deleted ? `🗑️ Borrados **${deleted}** mensajes.` : '⚠️ No se pudieron borrar los mensajes (falta el permiso «Gestionar mensajes»).') : null,
    ], uid));
    strikes.push({ userId: uid, kind: 'flood', detail: hit.detail });
  }
  await logs.send(client, gid, items, cfg).catch(() => {});
  const punished = a.punish ? await automod.addStrikes(client, gid, strikes, { getGuild }) : [];
  return { ...out, flood: found.length, punished: punished.filter((p) => p.applied).length };
}

/** Devuelve los ids borrados. Borra mensajes (en bloque por canal; Discord no deja borrar en bloque los de más de 14 días). */
async function deleteMessages(client, msgs, now) {
  const gone = new Set();
  const byChannel = new Map();
  for (const m of msgs) {
    if (!byChannel.has(m.channelId)) byChannel.set(m.channelId, []);
    byChannel.get(m.channelId).push(m.id);
  }
  await pool([...byChannel], 5, async ([ch, ids]) => {
    const fresh = ids.filter((id) => now - logs.snowflakeTime(id) < 13 * 86_400_000);
    try {
      if (fresh.length >= 2) {
        for (let i = 0; i < fresh.length; i += 100) {
          await client.rest.post(Routes.channelBulkDelete(ch), { body: { messages: fresh.slice(i, i + 100) }, reason: 'Automoderación: flood' });
        }
      } else if (fresh.length === 1) {
        await client.rest.delete(Routes.channelMessage(ch, fresh[0]), { reason: 'Automoderación: flood' });
      }
      fresh.forEach((id) => gone.add(id));
    } catch (err) {
      console.error('[automod] borrar flood', ch, err?.code || '', err?.message || err);
    }
  });
  return gone;
}

// ───────────────────────── Revisión ─────────────────────────
async function tickGuild(client, gid, { getGuild, now = Date.now(), trap = true, instant = false } = {}) {
  const cfg = await loadConfig(gid, CFG_TTL);
  const logsOn = logs.isOn(cfg);
  const amOn = !!cfg.automod?.enabled;
  const guardOn = guard.wantsAudit(cfg); // la seguridad es gratis
  const hpOn = trap && !!(cfg.honeypot?.enabled && cfg.honeypot.channel);
  const shieldOn = !!cfg.shield?.enabled && await guard.premiumOk(gid);
  const aiOn = !!(cfg.ai?.enabled && cfg.ai.moderation) && require('./ai').hasKey() && await guard.premiumOk(gid)
    && !(typeof instant === 'function' ? await instant() : instant);
  if (!logsOn && !amOn && !guardOn && !hpOn && !shieldOn && !aiOn) return { skipped: 'desactivado' };
  const st = stateOf(gid);
  const out = {};
  // El canal trampa va primero: es lo más urgente
  if (hpOn) out.honeypot = await require('./honeypot').poll(client, gid, cfg, { getGuild, now }).catch((e) => { console.error('[vigía moderación] canal trampa', gid, e?.message || e); return { skipped: 'error' }; });
  if (!logsOn && !amOn && !guardOn && !shieldOn && !aiOn) return out;
  out.audit = await pollAudit(client, gid, cfg, st, { getGuild, now }).catch((e) => { console.error('[vigía moderación] auditoría', gid, e?.message || e); return { skipped: 'error' }; });
  // Cerebro de seguridad: reabrir el servidor solo si se configuró y ya no hay ataques
  if (guardOn && Number(cfg.security?.brainReopen) > 0) out.reopen = await require('./brain').maybeReopen(client, gid, cfg, { now }).catch(() => null);
  const floodOn = !!(amOn && cfg.automod.flood);
  if (floodOn || shieldOn || aiOn) out.flood = await pollFlood(client, gid, cfg, st, { getGuild, now, floodOn, shieldOn, aiOn }).catch((e) => { console.error('[vigía moderación] flood', gid, e?.message || e); return { skipped: 'error' }; });
  return out;
}

/**
 * Solo los canales trampa, de todos los servidores a la vez (va lo primero en cada revisión: es lo más urgente).
 */
async function trapAll(client, { listBotGuilds, getGuild, maxGuilds = 25 } = {}) {
  const now = Date.now();
  const list = (await listBotGuilds()).slice(0, maxGuilds);
  const out = {};
  await Promise.all(list.map(async (g) => {
    const cfg = await loadConfig(g.id, CFG_TTL).catch(() => null);
    if (!(cfg?.honeypot?.enabled && cfg.honeypot.channel)) return;
    out[g.id] = await require('./honeypot').poll(client, g.id, cfg, { getGuild, now })
      .catch((e) => { console.error('[canal trampa]', g.id, e?.message || e); return { skipped: 'error' }; });
  }));
  return out;
}

// ───── Bot 24 h: la seguridad al instante, sin esperar a la revisión de cada minuto ─────
const URGENT = new Set([1, 10, 11, 12, 20, 21, 22, 24, 25, 28, 30, 31, 32, 50, 62, 92, 141, 142]);
const hurry = new Map(); // gid → { want, running, at }
const GAP_MS = 1500; // como mucho una lectura cada 1,5 s por servidor (y la primera, enseguida)

/** Discord avisa de una entrada nueva del registro de auditoría: si puede ser un ataque, se revisa ya. */
async function onAuditEvent(client, guild, entry, cfg, { getGuild }) {
  if (!entry.executorId || entry.executorId === client.user?.id) return false;
  // Editar canales solo corre prisa con el servidor cerrado (congelado)
  const freezing = freeze.ACTIONS.has(entry.action) && freeze.on(cfg) && await freeze.lockedAt(guild.id);
  if (!URGENT.has(entry.action) && !freezing) return false;
  if (!guard.wantsAudit(cfg) || guard.trusted(cfg, entry.executorId, { ownerId: guild.ownerId, botId: client.user?.id })) return false;
  if (entry.action === 24 && !(entry.changes || []).some((c) => ['nick', 'communication_disabled_until'].includes(c.key) && c.new)) return false;
  if (entry.action === 11 && !(entry.changes || []).some((c) => c.key === 'name') && !freezing) return false;
  const h = hurry.get(guild.id) || { want: '0', running: false, at: 0 };
  hurry.set(guild.id, h);
  if (big(entry.id) > big(h.want)) h.want = entry.id;
  if (h.running) return true;
  h.running = true;
  const st = stateOf(guild.id);
  try {
    // Hasta que la lectura llegue a la última entrada avisada (Discord a veces tarda un instante en enseñarla)
    for (let tries = 0; tries < 4 && big(st.audit.cursor || 0) < big(h.want);) {
      const wait = Math.max(150, h.at + GAP_MS - Date.now());
      await new Promise((r) => setTimeout(r, wait));
      h.at = Date.now();
      // Sin cursor todavía (recién arrancado) la primera lectura solo lo coloca: se empieza justo antes de esta entrada
      if (!st.audit.cursor) st.audit.cursor = String(big(entry.id) - 1n);
      const before = st.audit.cursor;
      const r = await pollAudit(client, guild.id, cfg, st, { getGuild, now: Date.now() });
      if (r?.skipped) break;
      tries = st.audit.cursor === before ? tries + 1 : 0;
    }
  } finally {
    h.running = false;
  }
  return true;
}

async function tickAll(client, { listBotGuilds, getGuild, maxGuilds = 25, trap = true } = {}) {
  const now = Date.now();
  lastRun = now;
  const list = await listBotGuilds();
  // Con la pieza 24/7 encendida, la IA ya revisa cada mensaje al instante: aquí no se repite
  // (solo se mira si algún servidor usa la moderación con IA, para no gastar consultas)
  let alive;
  const instant = async () => { if (alive === undefined) alive = await require('./memberWatch').companionAlive().catch(() => false); return alive; };
  const out = {};
  for (const g of list.slice(0, maxGuilds)) {
    out[g.id] = await tickGuild(client, g.id, { getGuild, now, trap, instant }).catch((e) => {
      console.error('[vigía moderación]', g.id, e?.message || e);
      return { skipped: 'error' };
    });
  }
  return out;
}

/** Estado para el panel. */
function status(gid) {
  const st = guilds.get(gid);
  return {
    lastRun: lastRun || null,
    audit: st ? { ok: st.audit.ok, reason: st.audit.reason, lastAt: st.audit.lastAt || null } : null,
    flood: st ? { ok: st.flood.ok, reason: st.flood.reason, lastAt: st.flood.lastAt || null, channels: st.flood.channels, contentSeen: st.flood.contentSeen, messagesSeen: st.flood.messagesSeen, detected: st.flood.detected } : null,
  };
}

/** Olvida lo que hay en memoria de un servidor (p. ej. al cambiar la configuración en otra instancia). */
function forget(gid) {
  if (gid) guilds.delete(gid); else { guilds.clear(); lastRun = 0; }
}

module.exports = { onAuditEvent, trapAll, tickAll, tickGuild, status, forget, _state: stateOf, snowflakeAt };
