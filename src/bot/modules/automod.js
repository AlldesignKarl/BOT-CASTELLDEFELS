/**
 * Automoderación: reglas de Discord (refuerzo), detector de flood y castigos.
 *
 * Quien revisa los mensajes es ASTRIX (automodLive.js). Aquí está lo demás:
 * 1) Refuerzo opcional (`native`): reglas de AutoMod en Discord, que paran el mensaje antes de publicarse.
 * 2) `detectFlood`: muchos mensajes seguidos o repetidos.
 * 3) Castigos por acumulación: cada mensaje bloqueado o flood suma 1 infracción. Al llegar a cada escalón
 *    configurado (advertencia, aislamiento, expulsión, baneo) se aplica, usando el sistema de sanciones del
 *    bot (queda en /sancion historial).
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const { getConfig, loadConfig, getState, setState } = require('../../config');
const { parseDuration, formatDuration } = require('../utils/time');
const logs = require('./logs');

const RULE_PREFIX = 'Castell Bot · ';
const TRIGGER = { KEYWORD: 1, SPAM: 3, KEYWORD_PRESET: 4, MENTION_SPAM: 5 };
const ACTION = { BLOCK: 1, ALERT: 2, TIMEOUT: 3 };
const MAX_TIMEOUT_S = 2_419_200;
const INVITE_REGEX = '(?i)(discord\\.(gg|io|me|li)|discord(app)?\\.com/invite)/[a-z0-9-]+';
const LINK_REGEX = '(?i)https?://[^\\s]+';

const KIND_NAMES = { insultos: 'insultos', palabras: 'palabras prohibidas', spam: 'spam', menciones: 'spam de menciones', enlaces: 'enlaces', flood: 'flood', automod: 'automoderación' };

const clean = (list, max, len = 60) => [...new Set((list || []).map((w) => String(w).trim().slice(0, len)).filter(Boolean))].slice(0, max);

/** Roles que la automoderación no toca. */
function exemptRoles(cfg) {
  const a = cfg.automod;
  const list = [...(a.exemptRoles || [])];
  if (a.exemptStaff) list.push(...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || []));
  return [...new Set(list)].slice(0, 20);
}

/** Reglas que debería haber en Discord según la configuración. */
function desiredRules(cfg) {
  const a = cfg.automod;
  const on = !!a.enabled && a.native !== false; // ASTRIX ya modera solo (automodLive.js): esto es un refuerzo
  const server = cfg.general.serverName || require('../utils/guildNames').get(cfg._guildId) || 'el servidor';
  const blockMsg = String(a.blockMessage || '').replaceAll('{server}', server).slice(0, 150);
  const block = { type: ACTION.BLOCK, metadata: blockMsg ? { custom_message: blockMsg } : {} };
  const alert = a.alertChannel ? [{ type: ACTION.ALERT, metadata: { channel_id: a.alertChannel } }] : [];
  const timeout = (min) => (min > 0 ? [{ type: ACTION.TIMEOUT, metadata: { duration_seconds: Math.min(MAX_TIMEOUT_S, Math.round(min * 60)) } }] : []);
  const base = { event_type: 1, exempt_roles: exemptRoles(cfg), exempt_channels: (a.exemptChannels || []).slice(0, 50) };
  const words = clean([...(a.insultWords || []), ...(a.blockedWords || [])], 1000);
  const presets = [a.presetProfanity && 1, a.presetSexual && 2, a.presetSlurs && 3].filter(Boolean);
  const regex = [a.invites && INVITE_REGEX, a.links && LINK_REGEX].filter(Boolean);
  return [
    {
      key: 'insultos', label: 'Insultos y palabras prohibidas', enabled: on && a.insults && words.length > 0,
      body: { ...base, name: `${RULE_PREFIX}Insultos`, trigger_type: TRIGGER.KEYWORD, trigger_metadata: { keyword_filter: words, allow_list: clean(a.allowWords, 100) }, actions: [block, ...alert, ...timeout(a.insultTimeout)] },
    },
    {
      key: 'listas', label: 'Listas de Discord', enabled: on && a.insults && presets.length > 0,
      body: { ...base, name: `${RULE_PREFIX}Listas de Discord`, trigger_type: TRIGGER.KEYWORD_PRESET, trigger_metadata: { presets, allow_list: clean(a.allowWords, 1000) }, actions: [block, ...alert] },
    },
    {
      key: 'enlaces', label: a.links ? 'Enlaces' : 'Invitaciones', enabled: on && regex.length > 0,
      body: { ...base, name: `${RULE_PREFIX}Enlaces`, trigger_type: TRIGGER.KEYWORD, trigger_metadata: { regex_patterns: regex, allow_list: clean(a.allowedLinks, 100) }, actions: [block, ...alert] },
    },
    {
      key: 'spam', label: 'Spam', enabled: on && a.spam,
      body: { ...base, name: `${RULE_PREFIX}Spam`, trigger_type: TRIGGER.SPAM, actions: [block, ...alert] },
    },
    {
      key: 'menciones', label: 'Spam de menciones', enabled: on && a.mentionLimit > 0,
      body: { ...base, name: `${RULE_PREFIX}Menciones`, trigger_type: TRIGGER.MENTION_SPAM, trigger_metadata: { mention_total_limit: Math.min(50, a.mentionLimit || 5), mention_raid_protection_enabled: !!a.mentionRaid }, actions: [block, ...alert, ...timeout(a.mentionTimeout)] },
    },
  ];
}

/** Explica en castellano por qué Discord ha rechazado una regla. */
function explain(err) {
  const code = err?.code;
  const msg = String(err?.message || err || '');
  if (code === 50013 || code === 50001 || err?.status === 403) return 'al bot le falta el permiso «Gestionar servidor» (y «Aislar miembros» para los aislamientos)';
  if (code === 30035 || /maximum number/i.test(msg)) return 'Discord solo deja una regla de este tipo y ya tenéis otra creada a mano (bórrala en Ajustes del servidor → AutoMod, o deja la vuestra)';
  if (/regex/i.test(msg)) return 'Discord no acepta ese patrón';
  if (/keyword/i.test(msg)) return 'alguna palabra no es válida (máximo 60 caracteres cada una)';
  if (/channel/i.test(msg)) return 'el canal de avisos no es válido (tiene que ser un canal de texto)';
  return msg.slice(0, 160) || 'error desconocido';
}

/**
 * Crea, actualiza o borra las reglas del bot en Discord para que coincidan con el panel.
 * Devuelve { ok, rules: [{ key, label, enabled, active, error }], warnings: [] }.
 */
async function syncRules(client, guildId) {
  const cfg = getConfig(guildId);
  const desired = desiredRules(cfg);
  // Roles o canales exentos que ya no existen: Discord rechazaría la regla entera
  const g = client.guilds?.cache?.get(guildId);
  for (const d of desired) {
    if (g?.roles?.cache?.size) d.body.exempt_roles = d.body.exempt_roles.filter((id) => g.roles.cache.has(id));
    if (g?.channels?.cache?.size) d.body.exempt_channels = d.body.exempt_channels.filter((id) => g.channels.cache.has(id));
  }
  if (cfg.automod.alertChannel && g?.channels?.cache?.size && !g.channels.cache.has(cfg.automod.alertChannel)) {
    for (const d of desired) d.body.actions = d.body.actions.filter((x) => x.type !== ACTION.ALERT);
  }
  const stored = (await getState(guildId, 'automodRules', {})) || {};
  let existing;
  try {
    existing = await client.rest.get(Routes.guildAutoModerationRules(guildId));
  } catch (err) {
    const anyWanted = desired.some((d) => d.enabled);
    return { ok: !anyWanted, rules: desired.map((d) => ({ key: d.key, label: d.label, enabled: d.enabled, active: false })), warnings: anyWanted ? [`No se pudieron poner las reglas en Discord: ${explain(err)}.`] : [] };
  }
  const byId = new Map(existing.map((r) => [r.id, r]));
  const ids = { ...stored };
  const out = [];
  const warnings = [];
  for (const d of desired) {
    // La regla del bot: por el id guardado o, si se perdió, por el nombre
    let rule = (ids[d.key] && byId.get(ids[d.key])) || existing.find((r) => r.name === d.body.name && r.creator_id === client.user?.id) || null;
    try {
      if (d.enabled) {
        if (rule) {
          const { trigger_type: _t, ...patch } = d.body;
          rule = await client.rest.patch(Routes.guildAutoModerationRule(guildId, rule.id), { body: { ...patch, enabled: true }, reason: 'Panel del bot: automoderación' });
        } else {
          rule = await client.rest.post(Routes.guildAutoModerationRules(guildId), { body: { ...d.body, enabled: true }, reason: 'Panel del bot: automoderación' });
        }
        ids[d.key] = rule.id;
        out.push({ key: d.key, label: d.label, enabled: true, active: true });
      } else {
        if (rule) await client.rest.delete(Routes.guildAutoModerationRule(guildId, rule.id), { reason: 'Panel del bot: automoderación desactivada' }).catch((e) => { if (e?.status !== 404) throw e; });
        delete ids[d.key];
        out.push({ key: d.key, label: d.label, enabled: false, active: false });
      }
    } catch (err) {
      const why = explain(err);
      warnings.push(`${d.label}: ${why}.`);
      out.push({ key: d.key, label: d.label, enabled: d.enabled, active: false, error: why });
      console.error('[automod] regla', d.key, err?.code || '', err?.message || err);
    }
  }
  await setState(guildId, 'automodRules', ids).catch(() => {});
  return { ok: !warnings.length, rules: out, warnings };
}

/** Estado de las reglas en Discord (para el panel). */
async function rulesStatus(client, guildId) {
  const cfg = getConfig(guildId);
  const desired = desiredRules(cfg);
  const stored = (await getState(guildId, 'automodRules', {})) || {};
  let existing = null;
  let error = null;
  try {
    existing = await client.rest.get(Routes.guildAutoModerationRules(guildId));
  } catch (err) {
    error = explain(err);
  }
  const rules = desired.map((d) => {
    const r = existing && ((stored[d.key] && existing.find((x) => x.id === stored[d.key])) || existing.find((x) => x.name === d.body.name));
    return { key: d.key, label: d.label, enabled: d.enabled, active: !!(r && r.enabled) };
  });
  const others = existing ? existing.filter((r) => !r.name.startsWith(RULE_PREFIX)).map((r) => ({ name: r.name, enabled: r.enabled })) : [];
  return { rules, others, error };
}

// ───────────────────────── Castigos por acumulación ─────────────────────────
function stepDuration(step) {
  const ms = parseDuration(step.duration);
  return Number.isFinite(ms) ? ms : 0;
}

function pickType(cfg, action) {
  const types = cfg.sanctions?.types || [];
  if (action === 'warn') return types.find((t) => t.key === 'advertencia') || types.find((t) => t.action === 'none' && t.category !== 'administrativa') || { key: 'advertencia', name: 'Advertencia', emoji: '⚠️', color: '#FACC15', category: 'normal', action: 'none' };
  if (action === 'timeout') return types.find((t) => t.action === 'timeout' && t.category !== 'administrativa') || { key: 'aislamiento', name: 'Aislamiento', emoji: '🔇', color: '#64748B', category: 'normal', action: 'timeout' };
  if (action === 'kick') return types.find((t) => t.action === 'kick' && t.category !== 'administrativa') || { key: 'expulsion', name: 'Expulsión', emoji: '👢', color: '#7C3AED', category: 'normal', action: 'kick' };
  return null;
}

/** Escalón más alto alcanzado con `count` infracciones (índice en la lista ordenada). */
function reachedStep(steps, count) {
  const sorted = (steps || []).map((s, i) => ({ ...s, i })).filter((s) => s.strikes > 0).sort((a, b) => a.strikes - b.strikes || a.i - b.i);
  let hit = null;
  for (const s of sorted) if (count >= s.strikes) hit = s;
  return hit;
}

/**
 * Apunta infracciones y aplica el castigo que toque.
 * list: [{ userId, kind, detail }]   ·   getGuild(id) → Guild de discord.js (para aplicar sanciones)
 * Devuelve [{ userId, count, applied: { label, action } | null, error }].
 */
async function addStrikes(client, guildId, list, { getGuild } = {}) {
  if (!list.length) return [];
  const cfg = await loadConfig(guildId, 60_000);
  const a = cfg.automod;
  const now = Date.now();
  const windowMs = Math.max(1, a.windowHours || 24) * 3_600_000;
  const byUser = new Map();
  for (const s of list) {
    if (!byUser.has(s.userId)) byUser.set(s.userId, []);
    byUser.get(s.userId).push(s);
  }
  const results = [];
  const items = [];
  // Ataque de muchas personas a la vez: de cuatro en cuatro y sin privados, para que dé tiempo a frenar a todas
  const crowd = byUser.size > 10;
  const one = async ([userId, strikes]) => {
    for (const s of strikes) {
      await db.run('INSERT INTO automod_strikes (guild_id, user_id, kind, detail, created_at) VALUES (?, ?, ?, ?, ?)', guildId, userId, s.kind, String(s.detail || '').slice(0, 300), now);
    }
    const rows = await db.all('SELECT kind, COUNT(*) AS n FROM automod_strikes WHERE guild_id = ? AND user_id = ? AND created_at > ? GROUP BY kind', guildId, userId, now - windowMs);
    const count = rows.reduce((t, r) => t + Number(r.n), 0);
    const summary = rows.map((r) => `${KIND_NAMES[r.kind] || r.kind} ×${r.n}`).join(', ');
    const res = { userId, count, summary, applied: null };
    results.push(res);
    if (!a.enabled || !a.punish) return;
    const step = reachedStep(a.steps, count);
    if (!step) return;
    // Cada escalón se aplica una sola vez dentro de la ventana (aunque haya dos instancias a la vez)
    if (!(await db.lock(`am:step:${guildId}:${userId}:${step.i}:${step.strikes}`, windowMs))) return;
    try {
      res.applied = await punish(client, guildId, userId, step, { count, summary, cfg, getGuild, quiet: crowd });
    } catch (err) {
      res.error = err?.message || String(err);
      console.error('[automod] castigo', guildId, userId, res.error);
    }
    const hours = a.windowHours || 24;
    items.push(logs.automodItem(res.applied ? '⚖️ Castigo automático' : '⚠️ Castigo automático no aplicado', [
      `${res.applied ? `**${step.label}** a <@${userId}>` : `No se pudo aplicar **${step.label}** a <@${userId}>`}.`,
      `**Motivo:** ${count} infracciones en ${hours} h (${summary}).`,
      res.error ? `**Error:** ${res.error.slice(0, 300)}` : null,
    ], userId));
  };
  const queue = [...byUser];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
  if (items.length) await logs.send(client, guildId, items, cfg).catch(() => {});
  return results;
}

async function punish(client, guildId, userId, step, { count, summary, cfg, getGuild, quiet = false }) {
  const moderation = require('./moderation');
  const guild = await getGuild(guildId);
  if (!guild) throw new Error('No se pudo cargar el servidor.');
  const hours = cfg.automod.windowHours || 24;
  const reason = `🛡️ Automoderación: ${count} infracciones en ${hours} h (${summary})`.slice(0, 480);
  const moderator = client.user;
  const dmUser = !!cfg.automod.dmUser && !quiet;
  const duration = stepDuration(step);
  if (step.action === 'ban') {
    const user = await client.users.fetch(userId);
    await moderation.banUser({ guild, moderator, user, reason, durationMs: duration, deleteDays: 0, dmUser });
    return { label: step.label, action: 'ban' };
  }
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member && step.action !== 'warn') throw new Error('Ya no está en el servidor.');
  const user = member?.user || await client.users.fetch(userId);
  const type = pickType(cfg, step.action);
  const durationMs = step.action === 'timeout' ? (duration || 600_000) : step.action === 'warn' ? 0 : 0;
  await moderation.applySanction({ guild, moderator, target: { user, member }, type, reason, durationMs, dmUser });
  return { label: step.label, action: step.action, duration: durationMs ? formatDuration(durationMs) : null };
}

/** Infracciones recientes de un usuario (para el panel o comandos). */
async function strikesOf(guildId, userId, hours = 24) {
  return db.all('SELECT kind, detail, created_at FROM automod_strikes WHERE guild_id = ? AND user_id = ? AND created_at > ? ORDER BY id DESC LIMIT 50', guildId, userId, Date.now() - hours * 3_600_000);
}

// ───────────────────────── Flood ─────────────────────────
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Busca flood en una lista de mensajes de un mismo usuario (ordenados por tiempo).
 * msgs: [{ id, channelId, t, content }]
 * Devuelve { type: 'rapido'|'repetido', msgs, detail } o null.
 */
function detectFlood(msgs, a) {
  const limit = Math.max(3, a.floodMessages || 6);
  const windowMs = Math.max(2, a.floodSeconds || 8) * 1000;
  // Muchos mensajes en pocos segundos
  for (let i = 0, j = 0; j < msgs.length; j++) {
    while (msgs[j].t - msgs[i].t > windowMs) i++;
    if (j - i + 1 >= limit) {
      // Amplía hasta el final de la racha para borrarla entera
      let end = j;
      while (end + 1 < msgs.length && msgs[end + 1].t - msgs[end].t <= windowMs) end++;
      const run = msgs.slice(i, end + 1);
      const secs = Math.max(1, Math.round((run[run.length - 1].t - run[0].t) / 1000));
      return { type: 'rapido', msgs: run, detail: `${run.length} mensajes en ${secs} s` };
    }
  }
  // El mismo mensaje repetido (en cualquier canal) en menos de 2 minutos
  const dup = Math.max(2, a.floodDuplicates || 4);
  const groups = new Map();
  for (const m of msgs) {
    const k = norm(m.content);
    if (k.length < 2) continue;
    if (!groups.has(k)) groups.set(k, []);
    const g = groups.get(k);
    g.push(m);
    while (g.length && m.t - g[0].t > 120_000) g.shift();
    if (g.length >= dup) {
      const chans = new Set(g.map((x) => x.channelId)).size;
      return { type: 'repetido', msgs: [...g], detail: `el mismo mensaje ${g.length} veces${chans > 1 ? ` en ${chans} canales` : ''}` };
    }
  }
  return null;
}

module.exports = {
  RULE_PREFIX, desiredRules, syncRules, rulesStatus, explain, exemptRoles,
  addStrikes, reachedStep, strikesOf, detectFlood, KIND_NAMES, norm,
};
