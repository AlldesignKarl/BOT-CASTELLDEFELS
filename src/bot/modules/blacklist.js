/**
 * Lista negra global de ASTRIX: quien ataca un servidor no entra en los demás.
 *
 * Una sola señal no basta para banear a nadie en todas partes (un bot legítimo que monta canales parece un ataque):
 *  - crear canales o roles nunca cuenta; solo destruir, banear en masa o hacer un raid de mensajes,
 *  - las personas siempre las decide el creador; los bots, según el modo elegido,
 *  - los límites son fijos: bajar los del antinuke de un servidor no sirve para meter a alguien aquí,
 *  - cada servidor elige qué hacer, su gente de confianza nunca se toca y cualquiera puede apelar.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const { loadConfig } = require('../../config');

const DAY = 86_400_000;
const PRE = 'bl:e:';
const CFG = 'bl:cfg';
const WAIT_TTL = 60 * DAY; // lo que nadie revisa se olvida solo
const VERIFIED_BOT = 1 << 16;
const REASON = 'ASTRIX · Lista negra global';
const MODES = { nunca: 'nunca', dos: 'dos', siempre: 'siempre' };
const isId = (v) => /^\d{16,21}$/.test(String(v || ''));
const clean = (s, max) => String(s ?? '').replace(/[`*_~|<>@#\\]/g, '').replace(/[\u200b-\u200f\u202a-\u202e\u2060]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const base = () => require('./premium').panelUrl() || '';
const appealUrl = () => (base() ? `${base()}/panel#/apelar` : null);

async function mode() { return MODES[(await db.kvGet(CFG))?.mode] || 'dos'; }
async function setMode(m) {
  if (!MODES[m]) throw new Error('Ese modo no existe.');
  await db.kvSet(CFG, { mode: m });
}

// ───── Guardado ─────
let memo = null; // se lee como mucho una vez por minuto, y solo cuando entra alguien
async function all(fresh = false) {
  if (!fresh && memo && Date.now() - memo.at < 60_000) return memo.map;
  const rows = await db.all("SELECT v FROM kv WHERE k LIKE 'bl:e:%' AND (expires IS NULL OR expires > ?)", Date.now());
  const map = new Map();
  for (const r of rows) { try { const e = JSON.parse(r.v); map.set(e.id, e); } catch { /* fila rota */ } }
  memo = { at: Date.now(), map };
  return map;
}
const get = (id) => (isId(id) ? db.kvGet(PRE + id) : null);
const put = async (e) => { await db.kvSet(PRE + e.id, e, e.status === 'wait' ? WAIT_TTL : undefined); memo = null; };

/** Cambia una ficha sin que otra instancia la pise. `fn` devuelve la ficha nueva (o null para no tocarla). */
async function edit(id, fn) {
  const lock = `bl:lock:${id}`;
  let mine = false;
  for (let i = 0; i < 40 && !mine; i++) {
    mine = await db.lock(lock, 8000);
    if (!mine) await new Promise((r) => { setTimeout(r, 100); });
  }
  if (!mine) throw new Error('Se está guardando otro cambio. Espera un momento.');
  try {
    const e = await fn(await get(id));
    if (e) await put(e);
    return e;
  } finally { await db.kvDel(lock).catch(() => {}); }
}

async function whoIs(client, id) {
  const u = await client.rest.get(Routes.user(id)).catch((err) => { if (err?.status === 404) return { gone: true }; return null; });
  return { gone: !!u?.gone, down: !u, name: clean(u?.global_name || u?.username, 60) || 'Cuenta', bot: !!u?.bot, verified: !!((u?.public_flags || 0) & VERIFIED_BOT) };
}

/** Nadie de la casa entra en la lista: ni ASTRIX ni su creador. */
async function untouchable(client, id) {
  if (id === client.user?.id || id === process.env.CLIENT_ID) return true;
  return (await require('./premium').ownerIds(client).catch(() => [])).includes(id);
}

// ───── Señales ─────
/** ¿Es un ataque de verdad? null | 'weak' (que lo mire el creador) | 'strong'. Crear cosas no cuenta. */
function weigh(counts = {}) {
  const broken = (counts.channelDelete || 0) + (counts.roleDelete || 0);
  if (broken >= 4 || (counts.bans || 0) >= 8) return 'strong';
  return broken >= 2 || (counts.bans || 0) >= 4 ? 'weak' : null;
}

/** ASTRIX acaba de frenar a `uid` en un servidor: se apunta y, si toca, se confirma. */
async function evidence(client, { gid, gname, ownerId, cfg, uid, what, weight, origin = null }) {
  if (!isId(uid) || !weight || cfg?.security?.blacklistShare === false || await untouchable(client, uid)) return null;
  const u = await whoIs(client, uid);
  if (u.gone || (!u.bot && weight !== 'strong')) return null;
  const from = u.bot ? { ...(origin || await require('./origin').trace(client, gid, uid)), out: await require('./origin').where(client, gid, uid) } : {};
  const m = await mode();
  let turnedOn = false;
  const e = await edit(uid, (old) => {
    const now = Date.now();
    if (old?.status === 'on') return null;
    // Ya se revisó y estaba bien: no se vuelve a molestar en un mes, y nunca más entra solo
    if (old?.status === 'safe' && now - old.doneAt < 30 * DAY) return null;
    const ev = [...(old?.ev || []).filter((x) => x.gid !== gid), { gid, gname: clean(gname, 100) || gid, owner: ownerId || null, what: clean(what, 160), weight, at: now, ...from }].slice(-20);
    const owners = new Set(ev.filter((x) => x.weight === 'strong' && x.owner).map((x) => x.owner)).size;
    const auto = u.bot && !u.verified && !old?.wasSafe && old?.status !== 'safe' && weight === 'strong' && (m === 'siempre' || (m === 'dos' && owners >= 2));
    turnedOn = auto;
    return {
      ...(old || {}), id: uid, name: u.name, bot: u.bot, verified: u.verified, ev, at: old?.at || now, wasSafe: old?.wasSafe || old?.status === 'safe',
      status: auto ? 'on' : 'wait', ...(auto ? { onAt: now, by: 'auto', reason: clean(what, 160), bans: old?.bans || [], todo: null } : {}),
    };
  });
  if (!e) return null;
  if (turnedOn) await spread(client, uid).catch((err) => console.error('[lista negra]', err?.message || err));
  if (turnedOn || u.bot || e.ev.length > 1) await tellCreator(client, e).catch((err) => console.error('[lista negra] aviso', err?.message || err));
  return e;
}

async function sendDm(client, uid, embed, components) {
  const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
  return client.rest.post(Routes.channelMessages(ch.id), { body: { embeds: [embed], components, allowed_mentions: { parse: [] } } });
}
const linkRow = (label, url) => (url ? [{ type: 1, components: [{ type: 2, style: 5, label, url }] }] : undefined);
const image = () => (/^https:/.test(base()) ? { image: { url: base() + require('../utils/anim').ANIM_PATH } } : {});

/** Privado al creador. Lo de revisar, como mucho uno cada 10 minutos: el resto se ve en el panel. */
async function tellCreator(client, e, appeal = null) {
  if (!(await db.lock(appeal ? `bl:dm:a:${e.id}` : e.status === 'on' ? `bl:dm:on:${e.id}` : 'bl:dm', 10 * 60_000))) return;
  const last = e.ev?.at(-1);
  const embed = {
    color: appeal ? 0x38BDF8 : 0xEF4444,
    title: appeal ? '📨 Alguien apela la lista negra' : e.status === 'on' ? '⛔ Nuevo baneo global automático' : '🔎 Un ataque por revisar',
    description: appeal ? `**${e.name}** (\`${e.id}\`)\n\n${clean(appeal.text, 900)}` : `**${e.name}** (\`${e.id}\`) ${e.bot ? '· 🤖 bot' : '· 👤 persona'}\n${e.status === 'on' ? 'Ha atacado y ASTRIX lo ha añadido a la lista.' : 'ASTRIX lo ha frenado. **No se banea en más sitios hasta que tú lo digas.**'}`,
    fields: !appeal && last ? [{ name: '📝 Qué ha hecho', value: last.what || '—' }, { name: '🏰 Dónde', value: [...new Set(e.ev.map((x) => x.gname))].slice(-5).join(', ').slice(0, 1000) },
      ...(e.bot && last.by !== undefined ? [{ name: '🕵️ Quién está detrás', value: require('./origin').lines(last).join('\n').slice(0, 1000) }] : [])] : undefined,
    ...image(), footer: { text: 'ASTRIX Security · Lista negra global' },
  };
  const owners = (await require('./premium').ownerIds(client).catch(() => [])).slice(0, 3);
  await Promise.all(owners.map((id) => sendDm(client, id, embed, linkRow('Revisar en el panel', base() ? `${base()}/panel#/lista-negra` : null)).catch(() => {})));
}

// ───── Aplicarla ─────
const active = (cfg) => !!(cfg?.security?.enabled && cfg.security.blacklist && cfg.security.blacklist !== 'off');

/** Aplica a alguien de la lista lo que haya elegido ese servidor. Devuelve { ok, removed } o null si no toca. */
async function apply(client, gid, cfg, e, { ownerId = null, joined = false } = {}) {
  const guard = require('./guard');
  if (!active(cfg) || guard.trusted(cfg, e.id, { ownerId, botId: client.user?.id || process.env.CLIENT_ID })) return null;
  if (!(await db.lock(`bl:act:${gid}:${e.id}`, 60_000))) return null;
  const action = cfg.security.blacklist;
  const reason = { reason: `${REASON}: ${e.reason}`.slice(0, 500) };
  let res;
  try {
    if (action === 'ban') {
      await client.rest.put(Routes.guildBan(gid, e.id), { body: { delete_message_seconds: 3600 }, ...reason });
      res = { ok: true, removed: true, text: '⛔ Baneado' };
    } else if (action === 'kick') {
      await client.rest.delete(Routes.guildMember(gid, e.id), reason);
      res = { ok: true, removed: true, text: '👢 Expulsado' };
    } else res = { ok: true, removed: false, text: '📣 Solo aviso (así está elegido en Seguridad)' };
  } catch (err) { res = { ok: false, removed: false, text: `❌ ${guard.errText(err)}` }; }
  if (res.ok && action === 'ban') {
    await edit(e.id, (cur) => (cur && !cur.bans?.includes(gid) ? { ...cur, bans: [...(cur.bans || []), gid].slice(-2000) } : null)).catch(() => {});
  }
  if (res.removed && e.bot) await require('./history').botOut(client, gid, e.id, 'Lista negra global');
  const url = appealUrl();
  await guard.alert(client, cfg, {
    gid, uid: e.id, kind: 'blacklist',
    title: '⛔ Lista negra global: acceso bloqueado',
    acts: !res.ok ? ['ban', 'kick'] : action === 'ban' ? ['unban', 'trust'] : ['ban', 'trust'],
    head: guard.head('LISTA NEGRA GLOBAL', `ID ${e.id}`, res.ok ? (res.removed ? 'ACCESO BLOQUEADO' : 'AVISO') : 'NO SE HA PODIDO ECHAR', res.ok),
    lines: [
      `${e.bot ? 'El bot' : 'La cuenta'} <@${e.id}> (**${e.name}**) ${joined ? 'ha intentado entrar' : 'estaba en el servidor'} y está en la lista negra de ASTRIX.`,
      '',
      `➜ 📝 **Motivo:** ${e.reason}`,
      `➜ ⚡ **Resultado:** ${res.text}`,
      '',
      '💡 ¿Aquí es de fiar? El dueño puede pulsar «Es de confianza» y ASTRIX lo dejará entrar en este servidor.',
      url ? `📨 ¿Es un error? Se puede apelar en ${url}` : null,
    ],
  });
  return res;
}

/** Recorre los servidores con ASTRIX. Si no da tiempo, lo que falta queda apuntado y se sigue después. */
async function spread(client, id, { ms = 20_000 } = {}) {
  const end = Date.now() + ms;
  const first = await get(id);
  if (first?.status !== 'on' || !(await db.lock(`bl:spread:${id}`, ms + 25_000))) return null; // ya hay otra instancia en ello
  let todo = first.todo;
  if (!todo) {
    todo = [];
    for (let after = '0', page = 0; page < 20; page++) {
      const l = await client.rest.get(Routes.userGuilds(), { query: new URLSearchParams({ limit: '200', after }) });
      todo.push(...l.map((g) => g.id));
      if (l.length < 200) break;
      after = l[l.length - 1].id;
    }
    await edit(id, (e) => (e?.status === 'on' ? { ...e, todo } : null)); // si se corta, se sigue por aquí
  }
  const left = [...todo];
  const work = async () => {
    while (left.length && Date.now() < end) {
      const gid = left.shift();
      try {
        const cfg = await loadConfig(gid, 60_000);
        if (!active(cfg)) continue;
        const inside = await client.rest.get(Routes.guildMember(gid, id)).then(() => true, (err) => { if (err?.status === 404) return false; throw err; });
        if (!inside) continue; // donde nunca estuvo no se manda nada: al que intente entrar se le para entonces
        const g = await client.rest.get(Routes.guild(gid));
        await apply(client, gid, cfg, first, { ownerId: g.owner_id });
      } catch (err) { console.error('[lista negra]', gid, err?.message || err); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  await edit(id, (e) => (e?.status === 'on' ? { ...e, todo: left } : null));
  await db.kvDel(`bl:spread:${id}`).catch(() => {});
  return { left: left.length };
}

const looked = new Map(); // «servidor:bot» → cuándo se miró por última vez
/** Completa lo que falta de los bots apuntados: quién lo metió y si sigue en el servidor que atacó. */
async function fill(client) {
  const now = Date.now();
  const jobs = [];
  for (const e of (await all()).values()) {
    if (!e.bot || e.status === 'safe') continue;
    for (const x of e.ev || []) {
      if (x.weight === 'report' || !isId(x.gid) || (x.out !== undefined && x.out !== 'in')) continue;
      if (now - (looked.get(`${x.gid}:${e.id}`) || 0) > 10 * 60_000) jobs.push({ id: e.id, x });
    }
  }
  const origin = require('./origin');
  for (const { id, x } of jobs.slice(0, 3)) {
    looked.set(`${x.gid}:${id}`, now);
    const more = { out: await origin.where(client, x.gid, id), ...(x.by === undefined ? await origin.trace(client, x.gid, id, { t0: x.at }) : {}) };
    if (more.out === x.out) continue;
    await edit(id, (e) => (e ? { ...e, ev: e.ev.map((y) => (y.gid === x.gid && y.at === x.at ? { ...y, ...more } : y)) } : null));
  }
}

/** Sigue los repartos que se quedaron a medias (lo llama el bot 24 h y el cron). */
async function resume(client, { ms = 10_000 } = {}) {
  await fill(client).catch((err) => console.error('[lista negra] origen', err?.message || err));
  const end = Date.now() + ms;
  let last = null;
  for (const e of [...(await all()).values()].filter((x) => x.status === 'on' && (x.todo === null || x.todo?.length))) {
    if (Date.now() >= end) break;
    last = await spread(client, e.id, { ms: end - Date.now() });
  }
  return last;
}

/** Alguien entra: si está en la lista, fuera. Devuelve los ID que ya no están. */
async function onJoins(client, gid, cfg, members, { ownerId = null } = {}) {
  const out = new Set();
  if (!active(cfg) || !members?.length) return out;
  const list = await all();
  for (const m of members) {
    const e = list.get(m?.user?.id);
    if (e?.status !== 'on') continue;
    const owner = ownerId || (await client.rest.get(Routes.guild(gid)).catch(() => null))?.owner_id || null;
    const r = await apply(client, gid, cfg, e, { ownerId: owner, joined: true });
    if (r?.removed) out.add(e.id);
  }
  return out;
}

/** Busca en un servidor a gente de la lista que ya estuviera dentro. */
async function scan(client, gid, cfg, ownerId) {
  if (!active(cfg)) throw new Error('Activa antes la lista negra global en Seguridad.');
  const list = [...(await all(true)).values()].filter((e) => e.status === 'on');
  let after = '0'; const inside = [];
  const bad = new Map(list.map((e) => [e.id, e]));
  for (let page = 0; list.length && page < 50; page++) {
    const l = await client.rest.get(Routes.guildMembers(gid), { query: new URLSearchParams({ limit: '1000', after }) });
    for (const m of l) if (bad.has(m.user.id)) inside.push(bad.get(m.user.id));
    if (l.length < 1000) break;
    after = l[l.length - 1].user.id;
  }
  let done = 0;
  for (const e of inside.slice(0, 25)) if ((await apply(client, gid, cfg, e, { ownerId }))?.ok) done++;
  return { listed: list.length, found: inside.length, done };
}

// ───── Lo que decide el creador ─────
const enter = (uid, u, why) => edit(uid, (old) => {
  if (old?.status === 'on') throw new Error('Ya está en la lista negra.');
  return { ...(old || {}), id: uid, name: u.name, bot: u.bot, verified: u.verified, ev: old?.ev || [], at: old?.at || Date.now(), status: 'on', onAt: Date.now(), by: 'creador', reason: why, bans: [], todo: null, appeal: null };
});

const MANY = 25;
/** Lo que se pega → ID. Vale el número, una mención o el enlace de invitación del bot. */
const pick = (word) => word.match(/client_id=(\d{16,21})(?!\d)/)?.[1] || word.match(/(?<!\d)\d{16,21}(?!\d)/)?.[0] || null;
/**
 * Varios bots de una vez. Cada uno lleva su resultado y un fallo no para a los demás. No entran personas, y los
 * verificados por Discord solo con `force`: suelen ser bots conocidos y se echarían de todos los servidores.
 */
async function addBots(client, { ids, reason, force = false }, { ms = 15_000 } = {}) {
  const words = String(ids || '').split(/[\s,;]+/).filter((w) => /\d/.test(w));
  const seen = new Set();
  const rows = words.map((w) => { const id = pick(w); return id ? { id } : { id: clean(w, 40), state: 'bad' }; }).filter((x) => !seen.has(x.id) && seen.add(x.id));
  if (!rows.length) throw new Error('Pega al menos un ID. Son solo números (17 a 20).');
  if (rows.length > MANY) throw new Error(`Como mucho ${MANY} de una vez.`);
  const why = clean(reason, 160);
  if (why.length < 4) throw new Error('Escribe el motivo: lo verán los servidores.');
  const end = Date.now() + ms;
  const left = rows.filter((x) => !x.state);
  const work = async () => {
    for (let r = left.shift(); r; r = left.shift()) {
      try {
        if (await untouchable(client, r.id)) { r.state = 'own'; continue; }
        const old = await get(r.id);
        if (old?.status === 'on') { Object.assign(r, { state: 'already', name: old.name }); continue; }
        const u = await whoIs(client, r.id);
        if (u.gone || u.down) { r.state = u.gone ? 'gone' : 'fail'; continue; }
        r.name = u.name;
        if (!u.bot) { r.state = 'person'; continue; }
        if (u.verified && !force) { r.state = 'verified'; continue; }
        await enter(r.id, u, why);
        r.state = 'ok';
      } catch (err) { r.state = 'fail'; console.error('[lista negra] añadir', r.id, err?.message || err); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  // Ya están todos apuntados; si no da tiempo a recorrer los servidores, el bot 24 h sigue (`resume`)
  for (const r of rows.filter((x) => x.state === 'ok')) {
    if (Date.now() < end) await spread(client, r.id, { ms: end - Date.now() }).catch((err) => console.error('[lista negra]', r.id, err?.message || err));
    const e = await get(r.id);
    Object.assign(r, { bans: e?.bans?.length || 0, more: e?.todo === null || !!e?.todo?.length });
  }
  return rows;
}

async function add(client, { id, reason }) {
  const uid = String(id || '').trim();
  if (!isId(uid)) throw new Error('Ese ID no es válido. Son solo números (17 a 20).');
  const why = clean(reason, 160);
  if (why.length < 4) throw new Error('Escribe el motivo: lo verán los servidores.');
  if (await untouchable(client, uid)) throw new Error('Esa cuenta es de ASTRIX: no se puede añadir.');
  const u = await whoIs(client, uid);
  if (u.gone) throw new Error('Discord no encuentra ninguna cuenta con ese ID.');
  const e = await enter(uid, u, why);
  if (!e.bot) {
    const url = appealUrl();
    await sendDm(client, uid, { color: 0xEF4444, title: '⛔ Estás en la lista negra de ASTRIX', description: `No puedes entrar en los servidores que la usan.\n\n**Motivo:** ${why}\n\nSi crees que es un error, puedes apelar.`, ...image() }, linkRow('Apelar', url)).catch(() => {});
  }
  await spread(client, uid);
  return get(uid);
}

/** Fuera de la lista (o descartar una revisión). Quita los baneos que puso la lista, y solo esos. */
async function clear(client, id) {
  let was = null;
  const e = await edit(id, (old) => {
    if (!old || old.status === 'safe') throw new Error('Ya no está en la lista.');
    was = old;
    return { ...old, status: 'safe', doneAt: Date.now(), wasSafe: true, bans: [], todo: null, appeal: old.appeal ? { ...old.appeal, state: 'ok' } : null };
  });
  let undone = 0;
  for (const gid of was.bans || []) {
    try {
      const ban = await client.rest.get(Routes.guildBan(gid, id));
      if (!String(ban.reason || '').startsWith(REASON)) continue; // lo baneó otra persona por su cuenta
      await client.rest.delete(Routes.guildBan(gid, id), { reason: 'ASTRIX · Ya no está en la lista negra global' });
      undone++;
    } catch { /* ya no estaba baneado o el bot ya no está ahí */ }
  }
  if (was.appeal?.uid && !was.appeal.state) await sendDm(client, was.appeal.uid, { color: 0x22C55E, title: '✅ Apelación aceptada', description: `**${e.name}** (\`${id}\`) ya no está en la lista negra de ASTRIX. Perdona las molestias.`, ...image() }).catch(() => {});
  return { entry: e, undone };
}

// ───── Reportes y apelaciones ─────
/** El staff de un servidor pide que se revise una cuenta. Nunca banea por sí solo. */
async function report(client, { gid, gname, ownerId, user, id, reason }) {
  const uid = String(id || '').trim();
  if (!isId(uid)) throw new Error('Ese ID no es válido. Son solo números (17 a 20).');
  const why = clean(reason, 160);
  if (why.length < 10) throw new Error('Cuenta un poco más lo que ha hecho.');
  if (uid === user.id) throw new Error('No puedes reportarte.');
  if (await untouchable(client, uid)) throw new Error('Esa cuenta es de ASTRIX.');
  const u = await whoIs(client, uid);
  if (u.gone) throw new Error('Discord no encuentra ninguna cuenta con ese ID.');
  if ((await get(uid))?.status === 'on') throw new Error('Ya está en la lista negra.');
  let slot = false;
  for (let i = 0; i < 3 && !slot; i++) slot = await db.lock(`bl:rep:${gid}:${i}`, DAY);
  if (!slot) throw new Error('Máximo 3 reportes al día por servidor. Prueba mañana.');
  const e = await edit(uid, (old) => {
    if (old?.status === 'on') return null;
    const ev = [...(old?.ev || []).filter((x) => x.gid !== gid), { gid, gname: clean(gname, 100), owner: ownerId, what: `Reporte de ${clean(user.username, 40)}: ${why}`.slice(0, 220), weight: 'report', at: Date.now() }].slice(-20);
    return { ...(old || {}), id: uid, name: u.name, bot: u.bot, verified: u.verified, ev, at: old?.at || Date.now(), wasSafe: old?.wasSafe || old?.status === 'safe', status: 'wait' };
  });
  if (e) await tellCreator(client, e).catch(() => {});
}

async function lookup(id) {
  if (!isId(String(id || '').trim())) throw new Error('Ese ID no es válido. Son solo números (17 a 20).');
  const e = await get(String(id).trim());
  if (e?.status !== 'on') return { listed: false };
  return { listed: true, ...pub(e), appeal: e.appeal ? { state: e.appeal.state || 'wait', at: e.appeal.at } : null };
}
async function appeal(client, { id, text, user }) {
  const t = String(text || '').trim().slice(0, 1500);
  if (t.length < 20) throw new Error('Explica un poco más lo que pasó.');
  const uid = String(id || '').trim();
  if (!(await lookup(uid)).listed) throw new Error('Ese ID no está en la lista negra de ASTRIX.');
  if (!(await db.lock(`bl:ap:${user.id}`, 60 * 60_000))) throw new Error('Ya has mandado una apelación hace poco. Espera una hora.');
  const e = await edit(uid, (old) => {
    if (old?.status !== 'on') throw new Error('Ese ID no está en la lista negra de ASTRIX.');
    if (old.appeal && !old.appeal.state) throw new Error('Ya hay una apelación pendiente. Te avisaremos por privado.');
    if (old.appeal?.state === 'no' && Date.now() - old.appeal.doneAt < 14 * DAY) throw new Error('La última apelación se rechazó. Puedes volver a intentarlo a los 14 días.');
    return { ...old, appeal: { uid: user.id, name: clean(user.globalName || user.username, 40), text: t, at: Date.now() } };
  });
  await tellCreator(client, e, e.appeal).catch(() => {});
}
async function rejectAppeal(client, id, why) {
  let who = null;
  const e = await edit(id, (old) => {
    if (!old?.appeal || old.appeal.state) throw new Error('Esa apelación ya está resuelta.');
    who = old.appeal.uid;
    return { ...old, appeal: { ...old.appeal, state: 'no', doneAt: Date.now() } };
  });
  await sendDm(client, who, { color: 0xEF4444, title: '❌ Apelación rechazada', description: `**${e.name}** (\`${id}\`) sigue en la lista negra de ASTRIX.${clean(why, 300) ? `\n\n**Respuesta:** ${clean(why, 300)}` : ''}\n\nPuedes volver a apelar dentro de 14 días.`, ...image() }).catch(() => {});
}

// ───── Lo que se ve en el panel ─────
const pub = (e) => ({ id: e.id, name: e.name, bot: !!e.bot, reason: e.reason || '', at: e.onAt });
/** Un servidor ve la lista, pero no en qué otros servidores ha pasado: eso solo lo ve el creador. */
async function view(cfg, { creator = false } = {}) {
  const list = [...(await all(true)).values()];
  const on = list.filter((e) => e.status === 'on').sort((a, b) => b.onAt - a.onAt);
  const s = cfg.security || {};
  const out = {
    total: on.length, bots: on.filter((e) => e.bot).length, list: on.slice(0, 100).map(pub), creator,
    here: { on: active(cfg), action: s.blacklist, share: s.blacklistShare !== false },
  };
  if (creator) {
    const full = (e) => ({ ...pub(e), verified: !!e.verified, wasSafe: !!e.wasSafe, by: e.by, bans: new Set([...(e.bans || []), ...(e.ev || []).filter((x) => x.out === 'ban' || x.out === 'out').map((x) => x.gid)]).size, left: (e.todo || []).length, appeal: e.appeal && !e.appeal.state ? { name: e.appeal.name, uid: e.appeal.uid, text: e.appeal.text, at: e.appeal.at } : null, ev: (e.ev || []).map((x) => ({ gname: x.gname, what: x.what, at: x.at, weight: x.weight, by: x.by, denied: !!x.denied, order: x.order || null, said: x.said || null, out: x.out || null })) });
    out.admin = { mode: await mode(), wait: list.filter((e) => e.status === 'wait').sort((a, b) => b.ev.length - a.ev.length || b.at - a.at).slice(0, 100).map(full), on: on.slice(0, 200).map(full) };
  }
  return out;
}

module.exports = { all, whoIs, evidence, weigh, onJoins, scan, spread, resume, add, addBots, clear, report, lookup, appeal, rejectAppeal, view, setMode, mode, active, get, REASON, fill, _reset() { memo = null; looked.clear(); } };
