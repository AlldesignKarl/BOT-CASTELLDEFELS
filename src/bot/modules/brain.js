/**
 * Cerebro de seguridad (gratis, Seguridad → «🧠 Cerebro de seguridad»).
 *
 * Cada protección (antinuke, antirraid, escudo, canal trampa, IA…) ya castiga a quien ataca en el momento.
 * Además le cuenta aquí lo que ha visto. El cerebro suma lo de los últimos 5 minutos y, solo si es un ataque
 * de verdad (varios atacantes a la vez, un nuke, un raid con más cosas…), actúa a lo grande:
 *   1. cierra el servidor (cierre de emergencia),
 *   2. banea a todos los atacantes y borra sus mensajes de la última hora,
 *   3. borra los webhooks que hayan creado,
 *   4. pausa las invitaciones y los mensajes privados del servidor 2 horas,
 *   5. manda al staff un informe (con análisis de la IA si está activada),
 *   6. si se ha configurado, vuelve a abrir solo cuando pasa un rato sin ataques.
 * Una sola cosa suelta (un enlace, una persona en el canal trampa…) nunca cierra el servidor.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const brand = require('../../brand');

const WINDOW = 5 * 60_000;
const WEIGHT = { nuke: 50, raid: 40, admin: 30, bot: 20, webhook: 15, scam: 12, trap: 10, ai: 6 };
const LABEL = {
  nuke: '💣 Destrozo masivo (nuke)', raid: '🚪 Raid de cuentas', admin: '👑 Permisos peligrosos', bot: '🤖 Bot no autorizado',
  webhook: '🪝 Webhook robado', scam: '🎣 Estafa / cuenta hackeada', trap: '🍯 Canal trampa', ai: '🧠 Mensaje grave (IA)',
};
const THRESHOLD = { baja: 100, normal: 70, alta: 45 };
const PAUSE_MS = 2 * 3_600_000;
const sigKey = (gid) => `brain:sig:${gid}`;
const reopenKey = (gid) => `brain:reopen:${gid}`;

/** Suma lo que ha pasado: una vez por atacante y tipo de ataque. */
function evaluate(list, sensitivity = 'normal') {
  const seen = new Map();
  const actors = new Set();
  const kinds = new Set();
  list.forEach((x, i) => {
    seen.set(`${x.kind}:${x.actor || `#${i}`}`, WEIGHT[x.kind] || 5);
    if (x.actor) actors.add(x.actor);
    for (const a of x.accounts || []) actors.add(a);
    kinds.add(x.kind);
  });
  const score = [...seen.values()].reduce((a, b) => a + b, 0);
  const need = THRESHOLD[sensitivity] || THRESHOLD.normal;
  const serious = score >= need && (actors.size >= 2 || kinds.has('nuke') || kinds.has('raid'));
  return { score, need, actors: [...actors], kinds: [...kinds], serious };
}

/**
 * Una protección avisa de algo. `sig`: { kind, actor?, accounts?, detail? }.
 * Devuelve la evaluación (y lo que se ha hecho si ha cerrado el servidor).
 */
async function signal(client, gid, cfg, sig, { now = Date.now() } = {}) {
  // Si es alguien del staff, la mente lo mira aparte: puede ser una cuenta robada (no retrasa la respuesta)
  const job = require('./mind').signal(client, gid, cfg, sig, { now }).catch((e) => console.error('[mente]', e?.message || e));
  if (process.env.VERCEL) await job;
  if (!cfg?.security?.enabled || cfg.security.brain === false || !WEIGHT[sig.kind]) return null;
  const prev = (await db.kvGet(sigKey(gid)).catch(() => null))?.list || [];
  const list = [...prev.filter((x) => now - x.t < WINDOW), { kind: sig.kind, actor: sig.actor || null, banned: !!sig.banned, accounts: (sig.accounts || []).slice(0, 50), detail: String(sig.detail || '').slice(0, 200), t: now }].slice(-150);
  await db.kvSet(sigKey(gid), { list }, 15 * 60_000).catch(() => {});
  // Si iba a reabrir solo, cualquier ataque nuevo retrasa la apertura
  if (Number(cfg.security.brainReopen) > 0) {
    const ro = await db.kvGet(reopenKey(gid)).catch(() => null);
    if (ro) await db.kvSet(reopenKey(gid), { ...ro, at: now + Number(cfg.security.brainReopen) * 60_000 }, 24 * 3_600_000).catch(() => {});
  }
  const ev = evaluate(list, cfg.security.brainSensitivity);
  if (!ev.serious) return ev;
  if (!(await db.lock(`brain:respond:${gid}`, 30 * 60_000))) return { ...ev, already: true, followUp: await followUp(client, gid, cfg, sig) };
  return { ...ev, response: await respond(client, gid, cfg, ev, list, now) };
}

/** Durante un ataque grave ya respondido: quien se suma después también se banea al momento. */
async function followUp(client, gid, cfg, sig) {
  const s = cfg.security;
  if (sig.kind === 'webhook') {
    if (s.brainWebhooks === false || !sig.actor) return null;
    return { webhook: await client.rest.delete(Routes.webhook(sig.actor), { reason: 'ASTRIX · Cerebro de seguridad: webhook usado en un ataque grave' }).then(() => true).catch(() => false) };
  }
  const who = [sig.actor, ...(sig.accounts || [])].filter((a) => /^\d{16,21}$/.test(String(a || '')));
  if (s.brainBan === false || !who.length || sig.kind === 'ai' || (sig.banned && !sig.accounts?.length)) return null;
  const done = (await db.kvGet(`brain:banned:${gid}`).catch(() => null))?.ids || [];
  const botId = client.user?.id || (await client.rest.get(Routes.user('@me')).catch(() => null))?.id || null;
  const guild = await client.rest.get(Routes.guild(gid)).catch(() => null);
  const safe = new Set([guild?.owner_id, botId, ...(s.trustedUsers || []), ...done].filter(Boolean));
  let banned = 0;
  for (const uid of who.filter((a) => !safe.has(a)).slice(0, 30)) {
    const ok = await client.rest.put(Routes.guildBan(gid, uid), { body: { delete_message_seconds: 3600 }, reason: 'ASTRIX · Cerebro de seguridad: se ha sumado a un ataque grave en curso' }).then(() => true).catch(() => false);
    if (ok) { banned++; done.push(uid); }
  }
  if (banned) await db.kvSet(`brain:banned:${gid}`, { ids: done.slice(-300) }, 30 * 60_000).catch(() => {});
  return { banned };
}

const errText = (e) => (e?.code === 50013 || e?.status === 403 ? 'sin permiso' : String(e?.message || e).slice(0, 60));

/** Ataque grave: cerrar, limpiar, pausar, informar. */
async function respond(client, gid, cfg, ev, list, now) {
  const s = cfg.security;
  const lockdown = require('./lockdown');
  const botId = client.user?.id || (await client.rest.get(Routes.user('@me')).catch(() => null))?.id || null;
  const guild = await client.rest.get(Routes.guild(gid)).catch(() => null);
  const safe = new Set([guild?.owner_id, botId, ...(s.trustedUsers || [])].filter(Boolean));
  const hookIds = new Set(list.filter((x) => x.kind === 'webhook').map((x) => x.actor));
  const already = new Set(list.filter((x) => x.banned && x.actor).map((x) => x.actor)); // ya baneados por el antinuke o el canal trampa
  const targets = ev.actors.filter((a) => !safe.has(a) && !hookIds.has(a) && /^\d{16,21}$/.test(a));
  const toBan = targets.filter((a) => !already.has(a));
  const out = { lock: null, banned: 0, banFailed: 0, webhooks: 0, paused: false, report: null };
  const reason = (t) => ({ reason: `ASTRIX · Cerebro de seguridad: ${t}`.slice(0, 500) });

  // 1) Cerrar el servidor
  try {
    const r = await lockdown.lockGuild(client, gid, { reason: 'Cerebro de seguridad: ataque grave detectado', by: botId, staffAlert: false });
    out.lock = { ok: true, locked: r.locked, open: r.check?.open || [] };
  } catch (err) {
    out.lock = /ya está cerrado/i.test(err.message || '') ? { ok: true, already: true } : { ok: false, error: err.message };
  }

  // 2) Banear a todos los atacantes (y borrar lo que hayan escrito en la última hora)
  if (s.brainBan !== false) {
    out.banned = targets.length - toBan.length;
    for (const uid of toBan.slice(0, 60)) {
      try {
        await client.rest.put(Routes.guildBan(gid, uid), { body: { delete_message_seconds: 3600 }, ...reason('atacante en un ataque grave') });
        out.banned++;
        out.bannedIds = [...(out.bannedIds || []), uid];
      } catch (err) {
        if (err?.status !== 404) out.banFailed++;
      }
    }
  }

  if (out.bannedIds?.length || already.size) await db.kvSet(`brain:banned:${gid}`, { ids: [...(out.bannedIds || []), ...already] }, 30 * 60_000).catch(() => {});

  // 3) Webhooks creados por los atacantes (o usados para atacar)
  if (s.brainWebhooks !== false) {
    const badHooks = new Set(list.filter((x) => x.kind === 'webhook').map((x) => x.actor));
    const hooks = await client.rest.get(Routes.guildWebhooks(gid)).catch(() => []);
    for (const w of hooks || []) {
      if (!(badHooks.has(w.id) || (w.user?.id && targets.includes(w.user.id)))) continue;
      await client.rest.delete(Routes.webhook(w.id), reason('webhook de un atacante')).then(() => { out.webhooks++; }).catch(() => {});
    }
  }

  // 4) Pausar invitaciones y mensajes privados (función de seguridad de Discord, máximo 24 h)
  if (s.brainPauseInvites !== false) {
    const until = new Date(now + PAUSE_MS).toISOString();
    out.paused = await client.rest.put(`/guilds/${gid}/incident-actions`, { body: { invites_disabled_until: until, dms_disabled_until: until } })
      .then(() => true).catch((e) => `❌ ${errText(e)}`);
  }

  // 5) Reabrir solo más tarde (si se ha configurado)
  if (Number(s.brainReopen) > 0 && out.lock?.ok) {
    await db.kvSet(reopenKey(gid), { at: now + Number(s.brainReopen) * 60_000, since: now }, 24 * 3_600_000).catch(() => {});
  }

  // 6) Informe para el staff
  const counts = {};
  for (const x of list) counts[x.kind] = (counts[x.kind] || 0) + 1;
  const what = Object.entries(counts).map(([k, n]) => `› ${LABEL[k] || k}: **${n}**`).join('\n');
  let analysis = null;
  if (cfg.ai?.incidentReports !== false && await require('./ai').usable(gid, cfg)) {
    analysis = await require('./ai').chat({
      gid, cfg, maxTokens: 450,
      system: 'Eres el analista de seguridad de un bot de Discord. Escribe un informe muy breve para el staff: qué ha pasado, lo más probable (raid, cuenta del staff robada, nuke…), y 3 pasos concretos que debe hacer el staff ahora. Máximo 900 caracteres. Sin saludos.',
      user: `Señales de los últimos 5 minutos:\n${list.map((x) => `- ${LABEL[x.kind] || x.kind}${x.actor ? ` · usuario ${x.actor}` : ''}${x.accounts?.length ? ` · ${x.accounts.length} cuentas` : ''}${x.detail ? ` · ${x.detail}` : ''}`).join('\n')}\n\nYa se ha hecho: servidor ${out.lock?.ok ? 'cerrado' : 'NO cerrado'}, ${out.banned} atacantes baneados, ${out.webhooks} webhooks borrados, invitaciones ${out.paused === true ? 'pausadas' : 'sin pausar'}.`,
    }).catch(() => null);
    out.report = analysis;
  }
  const lockLine = out.lock?.ok
    ? (out.lock.already ? '🔒 El servidor ya estaba cerrado.' : `🔒 **Servidor cerrado** (${out.lock.locked ?? 'todos los'} canales). Nadie puede escribir.`)
    : `❌ **No se ha podido cerrar el servidor:** ${out.lock?.error || 'error'}`;
  const reopenLine = Number(s.brainReopen) > 0 ? `⏳ Se abrirá solo tras **${s.brainReopen} min** sin ataques (o ábrelo con \`/desbloqueo servidor\`).` : '🔓 Cuando todo esté bajo control, ábrelo con `/desbloqueo servidor` o desde el panel.';
  const guard = require('./guard');
  await guard.alert(client, cfg, {
    gid,
    title: '🧠 ATAQUE GRAVE ・ servidor cerrado y en recuperación',
    kind: 'raid',
    head: [
      ['rojo', '█▓▒░ CEREBRO DE SEGURIDAD · ATAQUE GRAVE ░▒▓█'],
      ['amarillo', `▶ PELIGRO: ${ev.score} PUNTOS · ${ev.actors.length} ATACANTE(S)`],
      out.lock?.ok ? ['verde', '▶ RESPUESTA: CERRADO · LIMPIANDO'] : ['rojo', '▶ RESPUESTA: NO SE HA PODIDO CERRAR'],
    ],
    lines: [
      '**Lo que ha pasado (últimos 5 minutos):**', what, '',
      '**Lo que he hecho:**',
      lockLine,
      s.brainBan !== false ? `⛔ **Atacantes baneados:** ${out.banned}${out.banFailed ? ` · ⚠️ ${out.banFailed} sin poder (sube el rol del bot arriba del todo)` : ''} (y borrados sus mensajes de la última hora)` : null,
      s.brainWebhooks !== false ? `🪝 **Webhooks borrados:** ${out.webhooks}` : null,
      s.brainPauseInvites !== false ? (out.paused === true ? '⏸️ **Invitaciones y mensajes privados pausados 2 horas.**' : `⏸️ No se han podido pausar las invitaciones (${String(out.paused).replace('❌ ', '')}).`) : null,
      reopenLine,
      analysis ? `\n🤖 **Análisis de la IA:**\n${analysis.slice(0, 1000)}` : null,
    ],
  }).catch(() => false);
  if (out.lock?.ok || out.banned) await require('./liveStats').stopped(gid);
  const logs = require('./logs');
  await logs.send(client, gid, [{ cat: 'moderation', embed: logs.card({
    color: 0xEF4444,
    title: '🧠 Cerebro de seguridad · ataque grave',
    lines: [what, lockLine, `⛔ Baneados: ${out.banned} · 🪝 Webhooks: ${out.webhooks} · ⏸️ Invitaciones: ${out.paused === true ? 'pausadas' : 'no'}`],
    who: brand.name, at: now,
  }) }], cfg).catch(() => {});
  return out;
}

/** En cada revisión: si toca, vuelve a abrir el servidor (solo con «Reabrir tras X min» puesto). */
async function maybeReopen(client, gid, cfg, { now = Date.now() } = {}) {
  if (!(Number(cfg?.security?.brainReopen) > 0)) return null;
  const ro = await db.kvGet(reopenKey(gid)).catch(() => null);
  if (!ro || now < ro.at) return null;
  await db.kvDel(reopenKey(gid)).catch(() => {});
  const st = await require('./lockdown').status(gid).catch(() => null);
  if (!st?.guild) return { skipped: 'ya abierto' };
  const botId = client.user?.id || (await client.rest.get(Routes.user('@me')).catch(() => null))?.id;
  const r = await require('./lockdown').unlockGuild(client, gid, { by: botId }).catch((e) => ({ error: e.message }));
  await require('./guard').alert(client, cfg, {
    gid, title: '🔓 Servidor reabierto ・ ataque terminado', kind: 'unlocked',
    lines: [`Han pasado **${cfg.security.brainReopen} min** sin ataques: he vuelto a abrir el servidor.`, r?.error ? `❌ ${r.error}` : '✅ Todos los permisos vuelven a estar como antes.'],
  }).catch(() => {});
  return { reopened: !r?.error };
}

/** El servidor, de la memoria del bot 24 h o pedido a Discord. */
const guildOf = async (client, gid) => client.guilds?.cache?.get?.(gid) || require('../../discord/client').hydrateGuild(gid).catch(() => null);

module.exports = { guildOf, signal, evaluate, maybeReopen, WEIGHT, LABEL };
