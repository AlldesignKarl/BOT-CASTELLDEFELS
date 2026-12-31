/**
 * Plantillas de servidor (ASTRIX Premium): monta roles, categorías y canales de golpe.
 * Se usa con /plantilla o en el panel → «Plantillas».
 *
 *  - NUNCA borra ni cambia lo que ya hay: solo añade. Si ya existe un rol con el mismo nombre, se aprovecha.
 *  - Lo creado se apunta en `tpl:<servidor>`: si se corta, se sigue donde iba, y se puede deshacer.
 *  - Ningún rol lleva Administrador, y nadie recibe roles: los reparte el dueño.
 *  - Los ajustes de ASTRIX que estaban vacíos (registros, alertas, bienvenida…) se rellenan con los canales nuevos.
 */
const { Routes, REST, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const db = require('../../database');
const { TEAM, namesOf, VERSION, TEMPLATES, USE, SEPS, FRAMES, STYLE, assemble } = require('./templatesData');

const REASON = 'ASTRIX · Plantilla'; // modWatch no apunta uno a uno en los registros lo que lleva este motivo
const key = (gid) => `tpl:${gid}`;
const lockKey = (gid) => `tpl:lock:${gid}`;
const KEEP = 30 * 86_400_000;
const MAX_CHANNELS = 500;
const MAX_ROLES = 250;
const CATEGORY = 4;

const TALK = P.SendMessages | P.SendMessagesInThreads | P.CreatePublicThreads | P.CreatePrivateThreads;
const SEE = P.ViewChannel | P.ReadMessageHistory;
const SOP = P.ManageMessages | P.ModerateMembers | P.MuteMembers | P.MoveMembers | P.ManageThreads;
const MOD = SOP | P.KickMembers | P.ManageNicknames | P.DeafenMembers | P.ViewAuditLog;
const PRESETS = { sop: SOP, mod: MOD, alta: MOD | P.BanMembers | P.ManageGuild | P.ManageChannels | P.ManageRoles | P.MentionEveryone };

const TRAP = 'honeypot.channel';
const hasTrap = (c) => !!c?.ch.some((x) => x.use === TRAP);
const big = (v) => BigInt(v || 0);
const alike = (a, b) => String(a).normalize('NFC').toLowerCase() === String(b).normalize('NFC').toLowerCase();
const find = (id) => TEMPLATES.find((t) => t.id === id) || null;
const sizes = (t) => ({ roles: t.roles.length, cats: t.cats.length, channels: t.cats.reduce((n, c) => n + c.ch.length, 0) });
const total = (t) => { const s = sizes(t); return s.roles + s.cats + s.channels; };
const getJob = (gid) => db.kvGet(key(gid));
/**
 * Discord solo deja crear unos cientos de roles cada dos días en cada servidor; pasado ese tope manda esperar hasta 48 h.
 * No se puede saltar: se monta todo lo demás y lo pendiente se termina solo cuando Discord vuelve a dejar (`resumeLater`).
 */
const LONG = 5 * 60_000;
const LATER = 'tpl:later'; // { servidor: { at, tries } }
async function schedule(gid, at, tries = 0) {
  const map = (await db.kvGet(LATER)) || {};
  if (!at && !map[gid]) return;
  if (at) map[gid] = { at, tries }; else delete map[gid];
  await db.kvSet(LATER, map, KEEP);
}
const pending = (j) => (j?.later || []).filter((k) => !j.roles[k]);
const saveJob = (gid, job) => db.kvSet(key(gid), job, KEEP);
/** Lo que se recupera de una copia tiene otro ID: que «Deshacer» y «Añadir lo que falta» lo sigan reconociendo. */
async function remapJob(gid, map) {
  if (!(await getJob(gid)) || !(await db.lock(lockKey(gid), 15_000))) return;
  try {
    const text = JSON.stringify(await getJob(gid));
    const next = text.replace(/"(\d{16,21})"/g, (all, x) => (Object.hasOwn(map, x) ? `"${map[x]}"` : all));
    if (next !== text) await saveJob(gid, JSON.parse(next));
  } finally { await db.kvDel(lockKey(gid)).catch(() => {}); }
}
const made = (j) => Object.keys(j.roles).length + Object.keys(j.cats).length + Object.keys(j.chans).length;
const errText = (e) => (e?.code === 50013 || e?.status === 403 ? 'al bot le falta permiso' : String(e?.message || e).slice(0, 100));

// ───────────────────────── Personalizar (panel → «Plantillas» → «Personalizar») ─────────────────────────
const LIMITS = { cats: 50, perCat: 50, channels: 300, roles: 150 };
const drafts = (gid) => require('../../config').getState(gid, 'tplDrafts', {});

/** La plantilla tal como la ha dejado este servidor (o la original). */
async function resolve(gid, id) {
  const base = find(id);
  const mine = base && (await drafts(gid))?.[id];
  return mine ? { ...base, ...assemble(mine), custom: true } : base;
}
const all = async (gid) => { const d = (await drafts(gid)) || {}; return TEMPLATES.map((t) => (d[t.id] ? { ...t, ...assemble(d[t.id]), custom: true } : t)); };

const str = (v, max) => (typeof v === 'string' ? v : '').normalize('NFC').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const emojiOf = (v) => str(v, 60).replace(/<a?:\w+:\d+>|[\s@<>`a-z]/gi, '').slice(0, 16);
/** Discord guarda los canales de texto en minúsculas, con guiones y sin signos. */
const textName = (v) => str(v, 80).toLowerCase().replace(/[!-,./:-@[-^`{-~]/g, '').replace(/ +/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '');

/** Limpia y comprueba lo que llega del panel. */
function clean(base, raw) {
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const style = { sep: SEPS.includes(raw?.style?.sep) ? raw.style.sep : (base.style || STYLE).sep, frame: FRAMES.includes(raw?.style?.frame) ? raw.style.frame : (base.style || STYLE).frame };
  const known = new Set(base.roles.map((r) => r.key));
  const keys = new Set();
  const roles = arr(raw?.roles).map((r) => {
    const label = str(r.label, 80);
    if (!label) throw new Error('Hay un rol sin nombre.');
    if (!(known.has(r.key) || /^n\d{1,5}$/.test(r.key)) || keys.has(r.key)) throw new Error(`El rol «${label}» no es válido. Vuelve a crearlo.`);
    keys.add(r.key);
    return { key: r.key, emoji: emojiOf(r.emoji), label, color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#99AAB5', perms: Object.hasOwn(PRESETS, r.perms || '') ? r.perms : null, hoist: !!r.hoist };
  });
  const uses = new Set();
  const cats = arr(raw?.cats).map((c) => {
    const label = str(c.label, 80);
    if (!label) throw new Error('Hay una categoría sin nombre.');
    const ch = arr(c.ch).map((x) => {
      const type = x.type === 2 ? 2 : 0;
      const name = type === 2 ? str(x.label, 80) : textName(x.label);
      if (!name) throw new Error(`Hay un canal sin nombre en «${label}».`);
      const use = Object.hasOwn(USE, x.use || '') && type === 0 && !uses.has(x.use) ? x.use : null;
      if (use) uses.add(use);
      return { emoji: emojiOf(x.emoji), label: name, type, ro: !!x.ro && use !== TRAP, topic: type === 0 ? str(x.topic, 1000) || null : null, max: type === 2 ? Math.min(99, Math.max(0, Math.floor(Number(x.max)) || 0)) : 0, use, w: Array.isArray(x.w) ? [...new Set(x.w)].filter((k) => keys.has(k)) : [] };
    });
    if (ch.length > LIMITS.perCat) throw new Error(`«${label}» tiene ${ch.length} canales y Discord deja ${LIMITS.perCat} por categoría.`);
    return { emoji: emojiOf(c.emoji), label, see: Array.isArray(c.see) ? [...new Set(c.see)].filter((k) => keys.has(k)) : null, ch };
  });
  const n = cats.reduce((a, c) => a + c.ch.length, 0);
  if (!cats.length && !roles.length) throw new Error('La plantilla está vacía.');
  if (cats.length > LIMITS.cats || n > LIMITS.channels || roles.length > LIMITS.roles) throw new Error(`Es demasiado grande: como mucho ${LIMITS.cats} categorías, ${LIMITS.channels} canales y ${LIMITS.roles} roles.`);
  const names = assemble({ roles, cats, style }).roles.map((r) => r.name.toLowerCase());
  const twice = names.find((x, i) => names.indexOf(x) !== i);
  if (twice) throw new Error(`Hay dos roles que se llaman «${twice}».`);
  if (names.some((x) => /^@?(everyone|here)$/.test(x))) throw new Error('Un rol no se puede llamar «everyone» ni «here».');
  return { roles, cats, style };
}

/** Categorías y canales que la plantilla original ha ganado después de que este servidor la personalizara. */
function newsOf(base, draft) {
  if (!draft) return [];
  const later = (x) => (x.since || 1) > (draft.v || 1);
  return base.cats.map((c) => {
    const mine = draft.cats.find((x) => alike(x.label, c.label));
    if (later(c)) return mine || (hasTrap(c) && draft.cats.some(hasTrap)) ? null : { cat: c, ch: c.ch, mine: null };
    const ch = mine ? c.ch.filter((x) => later(x) && !mine.ch.some((y) => alike(y.label, x.label))) : [];
    return ch.length ? { cat: c, ch, mine } : null;
  }).filter(Boolean);
}
const newRoles = (base, draft) => (draft ? base.roles.filter((r) => (r.since || 1) > (draft.v || 1) && !draft.roles.some((x) => x.key === r.key || alike(x.label, r.label))) : []);
/** `add`: se añaden a la suya; si no, no se vuelven a ofrecer. */
async function takeNews(gid, id, add) {
  const base = find(id);
  const all0 = (await drafts(gid)) || {};
  const mine = base && Object.hasOwn(all0, id) ? all0[id] : null;
  if (!mine) throw new Error('Esa plantilla no está personalizada.');
  if (!(await require('./premium').isPremium(gid))) throw new Error('Las plantillas de servidor son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
  const cats = [...mine.cats];
  const roles = [...mine.roles];
  const plus = new Set();
  for (const r of add ? newRoles(base, mine) : []) {
    const i = base.roles.indexOf(r);
    const here = (x) => roles.findIndex((y) => y.key === x.key);
    const prev = base.roles.slice(0, i).reverse().find((x) => here(x) >= 0);
    const next = prev ? null : base.roles.slice(i + 1).find((x) => here(x) >= 0);
    roles.splice(prev ? here(prev) + 1 : next ? here(next) : roles.length, 0, r);
    plus.add(r.key);
  }
  // Los roles nuevos entran donde les toca, también en las categorías que ya tenía
  if (plus.size) {
    const join = (a, b) => [...new Set([...(a || []), ...(b || []).filter((k) => plus.has(k))])];
    cats.forEach((c, i) => {
      const from = base.cats.find((x) => alike(x.label, c.label));
      if (from) cats[i] = { ...c, see: c.see ? join(c.see, from.see) : null, ch: c.ch.map((x) => ({ ...x, w: join(x.w, from.ch.find((y) => alike(y.label, x.label))?.w) })) };
    });
  }
  for (const { cat: c, ch, mine: old } of add ? newsOf(base, mine) : []) {
    if (old) { const i = cats.findIndex((x) => alike(x.label, old.label)); cats[i] = { ...cats[i], ch: [...cats[i].ch, ...ch] }; continue; }
    if (!base.cats.indexOf(c)) { cats.unshift(c); continue; }
    const before = base.cats[base.cats.indexOf(c) - 1];
    const at = before ? cats.findIndex((x) => alike(x.label, before.label)) : -1;
    cats.splice(at < 0 ? cats.length : at + 1, 0, c);
  }
  await require('../../config').setState(gid, 'tplDrafts', { ...all0, [id]: { ...clean(base, { ...mine, roles, cats }), v: VERSION } });
}

async function customize(gid, id, raw) {
  const base = find(id);
  if (!base) throw new Error('Esa plantilla no existe.');
  const next = { ...(await drafts(gid)) };
  if (raw === null) delete next[id]; else {
    if (!(await require('./premium').isPremium(gid))) throw new Error('Las plantillas de servidor son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    next[id] = { ...clean(base, raw), v: next[id] ? next[id].v || 1 : VERSION };
  }
  await require('../../config').setState(gid, 'tplDrafts', next);
}

/** Lo que enseña el panel. */
const list = async (gid) => { const mine = (await drafts(gid)) || {}; return (await all(gid)).map((t) => ({
  id: t.id, icon: t.icon, name: t.name, desc: t.desc, color: t.color, ...sizes(t), custom: !!t.custom,
  spec: { style: t.style, roles: t.roles.map(({ name, ...r }) => r), cats: t.cats.map(({ name, ch, ...c }) => ({ ...c, ch: ch.map(({ name: _, ...x }) => x) })) },
  tree: t.cats.map((c) => ({ name: c.name, private: !!c.see, ch: c.ch.map((x) => ({ name: x.name, voice: x.type === 2, ro: x.ro })) })),
  roleList: t.roles.map((r) => ({ name: r.name, color: r.color })),
  news: [...newsOf(find(t.id), mine[t.id]).map((x) => ({ name: x.cat.name, n: x.ch.length })), ...[newRoles(find(t.id), mine[t.id]).length].filter(Boolean).map((n) => ({ name: 'Roles', n }))],
})); };

/** Lo que se está montando: se guarda con el trabajo, así un cambio a mitad no lo descuadra. */
const specOf = (j) => { const t = find(j.tpl); return t && j.spec ? { ...t, ...assemble(j.spec) } : t; };

const extras = (j) => Object.keys(j.moreChans || {}).length + Object.keys(j.moreCats || {}).length;

/** ¿Es este, aunque se montara con otro estilo de nombres? */
const named = (x, cat = false) => { const l = namesOf(x, cat); return (name) => l.some((n) => alike(n, name)); };
const roleIn = (roles, r) => roles.find((x) => x.name === r.name && !x.managed) || roles.find((x) => !x.managed && named(r)(x.name));

/** Lo que el servidor ya tiene de la plantilla, por su nombre. `own`: lo que creó ASTRIX (vale aunque lo hayan movido). */
function present(t, channels, own = new Set()) {
  const used = new Set();
  const take = (ok) => { const c = channels.filter((x) => !used.has(x.id) && ok(x)).sort((a, b) => own.has(b.id) - own.has(a.id))[0]; if (c) used.add(c.id); return c?.id; };
  const have = { cats: {}, chans: {} };
  t.cats.forEach((c, ci) => { const is = named(c, true); const id = take((x) => x.type === CATEGORY && is(x.name)); if (id) have.cats[ci] = id; });
  for (const near of [true, false]) {
    t.cats.forEach((c, ci) => c.ch.forEach((ch, i) => {
      const k = `${ci}.${i}`;
      if (have.chans[k] || (near && !have.cats[ci])) return;
      const is = named(ch);
      const id = take((x) => (x.type === 2) === (ch.type === 2) && x.type !== CATEGORY && is(x.name) && (near ? x.parent_id === have.cats[ci] : own.has(x.id)));
      if (id) have.chans[k] = id;
    }));
  }
  return have;
}

/** Compara la plantilla con el servidor: si ya está montada y qué le falta. */
function compare(t, now, job) {
  const prev = job?.tpl === t.id && job.status === 'done' ? job : null;
  const own = new Set(prev ? [prev.cats, prev.chans, prev.moreCats || {}, prev.moreChans || {}].flatMap((x) => Object.values(x)).filter((id) => !(prev.foreign || []).includes(id)) : []);
  const have = present(t, now.channels, own);
  const n = Object.keys(have.cats).length;
  // La mitad de las categorías con las que nació: si se midiera con las de ahora, al crecer la plantilla
  // un servidor montado hace tiempo no se reconocería y se le repetirían los canales
  const first = t.cats.filter((c) => (c.since || 1) === 1).length || t.cats.length;
  const installed = prev ? n + Object.keys(have.chans).length > 0 : t.cats.length > 0 && n >= Math.max(2, first / 2);
  // Una categoría con otro nombre, pero con todos sus canales, no falta
  const moved = t.cats.flatMap((c, ci) => (!have.cats[ci] && c.ch.length && c.ch.every((_, i) => have.chans[`${ci}.${i}`]) ? [String(ci)] : []));
  return { prev, own, have, installed, moved };
}

/** Si el servidor ya tiene canal trampa, el de la plantilla no se crea: solo se vigila uno y el otro sería un adorno. */
async function trapTwice(gid, t, now, have) {
  const id = (await require('../../config').loadConfig(gid)).honeypot?.channel;
  if (!id || !now.channels.some((c) => c.id === id) || Object.values(have.chans).includes(id)) return [];
  return t.cats.flatMap((c, ci) => {
    const i = c.ch.findIndex((x) => x.use === TRAP);
    return i < 0 || have.chans[`${ci}.${i}`] ? [] : [`${ci}.${i}`, ...(c.ch.length === 1 && !have.cats[ci] ? [String(ci)] : [])];
  });
}

/** Para enseñar lo que falta antes de añadirlo. `installed: false`: no está montada, se monta entera. */
async function missing(client, gid, id) {
  const t = await resolve(gid, id);
  if (!t) throw new Error('Esa plantilla no existe.');
  const now = await live(client, gid);
  const { have, installed, moved } = compare(t, now, await getJob(gid));
  const twice = await trapTwice(gid, t, now, have);
  if (!installed) return { installed, roles: [], cats: [], channels: 0, total: 0, trap: !twice.length && t.cats.some(hasTrap), hasTrap: twice.length > 0 };
  const job = await getJob(gid);
  const wait = job?.tpl === id && job.rolesAt > Date.now() ? pending(job) : []; // estos ya los pone ASTRIX solo
  const roles = t.roles.filter((r) => !roleIn(now.roles, r) && !wait.includes(r.key)).map((r) => ({ k: `r.${r.key}`, name: r.name }));
  const cats = t.cats.map((c, ci) => ({ k: String(ci), name: c.name, fresh: !have.cats[ci], ch: c.ch.map((x, i) => ({ k: `${ci}.${i}`, name: x.name, voice: x.type === 2 })).filter((x) => !have.chans[x.k] && !twice.includes(x.k)) }))
    .filter((c) => (c.fresh && !moved.includes(c.k) && !twice.includes(c.k)) || c.ch.length);
  const trap = cats.some((c) => c.ch.some((x) => { const [a, b] = x.k.split('.'); return t.cats[a].ch[b].use === TRAP; }));
  const channels = cats.reduce((n, c) => n + c.ch.length, 0);
  return { installed, roles, cats, channels, total: roles.length + channels + cats.filter((c) => c.fresh).length, trap, hasTrap: twice.length > 0 };
}

function publicJob(j) {
  if (!j) return null;
  const t = specOf(j);
  return { trap: !!j.trap, tpl: j.tpl, name: t?.name || j.tpl, icon: t?.icon || '🧩', status: j.status, at: j.at, by: j.by || null, done: made(j) + (j.status === 'building' ? 0 : extras(j)), total: t ? total(t) - (j.skip || []).length - pending(j).length : made(j), later: pending(j).length ? { at: j.rolesAt, names: pending(j).map((k) => t?.roles.find((r) => r.key === k)?.name || k) } : null, roles: Object.keys(j.roles).length, cats: Object.keys(j.cats).length, channels: Object.keys(j.chans).length, failed: (j.failed || []).slice(0, 8), noPerms: j.noPerms || [], step: j.step || null, wait: j.wait || 0, long: (j.wait || 0) * 1000 > LONG };
}

/** Peticiones propias: si Discord manda esperar mucho, se para y se sigue luego (en vez de quedarse colgado). */
function restFor(client, retries = 0) {
  if (!client.rest?.options) return client.rest;
  // Sin reintentos automáticos: si Discord falla justo al crear, repetir a ciegas haría dos canales iguales
  const rest = new REST({ ...client.rest.options, retries, rejectOnRateLimit: (d) => Math.max(d.timeToReset || 0, d.retryAfter || 0) > 4000 });
  return require('./power').guard(client, rest.setToken(client.token || process.env.DISCORD_TOKEN));
}
const waitOf = (err) => (err?.name?.startsWith('RateLimitError') || err?.timeToReset ? Math.max(err.timeToReset || 0, err.retryAfter || 0, 1000) : 0);

async function botPerms(client, gid, roles) {
  const id = client.user?.id || (await client.rest.get(Routes.user('@me'))).id;
  const me = await client.rest.get(Routes.guildMember(gid, id));
  const mine = new Set([gid, ...(me.roles || [])]);
  const bits = roles.filter((r) => mine.has(r.id)).reduce((a, r) => a | big(r.permissions), 0n);
  return { id, admin: !!(bits & P.Administrator), bits, mine };
}

async function live(client, gid) {
  const [channels, roles] = await Promise.all([client.rest.get(Routes.guildChannels(gid)), client.rest.get(Routes.guildRoles(gid))]);
  return { channels: channels.filter((c) => !c.thread_metadata), roles };
}

/** Comprueba antes de tocar nada que se puede montar entera. */
function check(t, now, bot, job) {
  const miss = [[P.ManageChannels, '«Gestionar canales»'], [P.ManageRoles, '«Gestionar roles»']].filter(([b]) => !bot.admin && !(bot.bits & b)).map((x) => x[1]);
  if (miss.length) throw new Error(`A ASTRIX le falta ${miss.join(' y ')}. Dale esos permisos (o Administrador) a su rol y vuelve a probar.`);
  const s = sizes(t);
  const more = s.cats + s.channels - (job.skip || []).filter((k) => !k.startsWith('r.')).length - Object.keys(job.cats).length - Object.keys(job.chans).length;
  if (now.channels.length + more > MAX_CHANNELS) throw new Error(`No caben: Discord deja ${MAX_CHANNELS} canales por servidor, ya hay ${now.channels.length} y esta plantilla añade ${more}.`);
  if (now.roles.length + s.roles - Object.keys(job.roles).length > MAX_ROLES) throw new Error(`No caben: Discord deja ${MAX_ROLES} roles por servidor y ya hay ${now.roles.length}.`);
}

/** Permisos de cada canal: quién lo ve y quién puede escribir. */
function overwrites(cat, ch, gid, job, bot) {
  if (ch.use === TRAP) {
    const all = bot.admin ? ~0n : bot.bits;
    return [...require('./honeypot').openTo(gid).map((o) => ({ ...o, allow: String(BigInt(o.allow) & all), deny: String(BigInt(o.deny) & all) })),
      { id: bot.id, type: 1, allow: String((SEE | P.SendMessages | P.EmbedLinks | P.AttachFiles | P.ManageMessages) & all), deny: '0' }];
  }
  const closed = ch.ro ? (ch.type === 2 ? P.Connect : TALK) : 0n; // solo publica (o entra, si es de voz) el staff
  const staff = [...(job.high || ['dueno', 'admin']), ...(ch.ro && !cat.see ? (ch.type === 2 ? [...TEAM.mod, ...TEAM.sop] : TEAM.mod) : [])].filter((k) => Object.hasOwn(job.roles, k)).map((k) => job.roles[k]);
  const can = bot.admin ? ~0n : bot.bits;
  const out = [];
  const add = (id, type, allow, deny) => out.push({ id, type, allow: String(allow & can), deny: String(deny & can) });
  if (!cat.see && !ch.ro) return out;
  const voice = ch.type === 2 ? P.Connect : 0n;
  add(gid, 0, 0n, (cat.see ? P.ViewChannel : 0n) | closed);
  for (const id of new Set(staff)) add(id, 0, SEE | voice | closed, 0n);
  for (const k of cat.see || []) if (job.roles[k] && !staff.includes(job.roles[k])) add(job.roles[k], 0, SEE | voice, 0n);
  if (ch.ro) for (const k of ch.w || []) if (job.roles[k] && !staff.includes(job.roles[k])) { const id = job.roles[k]; const o = out.find((x) => x.id === id); if (o) o.allow = String((SEE | voice | closed) & can); else add(id, 0, SEE | voice | closed, 0n); }
  add(bot.id, 1, SEE | TALK | voice | P.EmbedLinks | P.AttachFiles, 0n); // ASTRIX siempre puede avisar ahí
  return out;
}

/** Lo que ASTRIX creó y ya no encaja con la plantilla (renombrado, por ejemplo): se apunta aparte para poder deshacerlo. */
function leftover(job, have, now) {
  const on = new Set(now.channels.map((c) => c.id));
  const kept = new Set([...Object.values(have.cats), ...Object.values(have.chans)]);
  const rest = (...l) => Object.fromEntries(l.flatMap((x) => Object.values(x || {})).filter((id) => on.has(id) && !kept.has(id) && !(job.foreign || []).includes(id)).map((id) => [id, id]));
  return { moreCats: rest(job.cats, job.moreCats), moreChans: rest(job.chans, job.moreChans) };
}

/**
 * Monta la plantilla (o sigue la que se quedó a medias). `ms`: tiempo máximo de esta pasada.
 * Si ya está montada, solo añade lo que falta (menos `skip`).
 * `auto`: solo termina los roles que Discord no dejó crear (ver `resumeLater`); nada de lo que se haya borrado después vuelve.
 * Devuelve el trabajo: status 'done', o 'building' si falta (se llama otra vez).
 */
async function build(client, gid, { id, by = null, ms = 40_000, onStep = null, skip = [], auto = false } = {}) {
  const until = Date.now() + ms;
  let job = await getJob(gid);
  const going = job && ['building', 'undoing'].includes(job.status);
  if (going && (job.status === 'undoing' || (id && id !== job.tpl))) throw new Error(job.status === 'undoing' ? 'Se está deshaciendo la plantilla anterior. Termina de deshacerla primero.' : `Hay otra plantilla a medias (${find(job.tpl)?.name || job.tpl}). Termínala o deshazla antes de montar esta.`);
  const t = going || auto ? specOf(job) : await resolve(gid, id);
  if (!t) throw new Error('Esa plantilla no existe.');
  if (!going && !auto && !(await require('./premium').isPremium(gid))) throw new Error('Las plantillas de servidor son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
  if ((await require('./lockdown').status(gid)).guild) throw new Error('El servidor está cerrado por el modo de emergencia. Ábrelo antes de montar la plantilla.');
  if (!(await db.lock(lockKey(gid), ms + 20_000))) throw new Error('Ya se está montando. Espera unos segundos.');
  try {
    await require('./botOrder').ensure(client, gid, { fresh: !going });
    const now = await live(client, gid);
    const bot = await botPerms(client, gid, now.roles);
    const spec = { roles: t.roles, cats: t.cats, style: t.style };
    if (!going) {
      const { prev, own, have, installed, moved } = compare(t, now, job);
      if (auto && !installed) { job.later = []; await saveJob(gid, job); return job; } // ya no queda nada de ella: no se vuelve a montar
      const twice = await trapTwice(gid, t, now, have);
      const roles = Object.fromEntries(Object.entries(prev?.roles || {}).filter(([k, v]) => t.roles.some((r) => r.key === k) && now.roles.some((r) => r.id === v)));
      const next = { tpl: t.id, by, at: Date.now(), status: 'building', roles, own: (prev?.own || []).filter((x) => now.roles.some((r) => r.id === x)), cats: {}, chans: {}, failed: [], noPerms: [], spec, skip: twice };
      if (installed) {
        // Los roles que ya estaban se usan, pero no son del montaje: al deshacer se quedan
        for (const r of t.roles) { const x = next.roles[r.key] ? null : roleIn(now.roles, r); if (x) next.roles[r.key] = x.id; }
        const off = new Set([...moved, ...twice, ...(Array.isArray(skip) ? skip : []).map(String)]);
        const wanted = auto ? new Set(pending(prev).map((k) => `r.${k}`)) : null;
        const keys = [...t.roles.map((r) => `r.${r.key}`).filter((k) => !next.roles[k.slice(2)]), ...t.cats.flatMap((c, ci) => [String(ci), ...c.ch.map((_, i) => `${ci}.${i}`)]).filter((k) => !have.cats[k] && !have.chans[k])];
        Object.assign(next, have, {
          add: true, later0: !!pending(prev).length, config: prev?.config || null, tix: prev?.tix || null, ...(prev ? leftover(prev, have, now) : {}),
          foreign: [...Object.values(have.cats), ...Object.values(have.chans)].filter((x) => !own.has(x)),
          skip: keys.filter((k) => (wanted && !wanted.has(k)) || off.has(k) || (!k.startsWith('r.') && off.has(k.split('.')[0]))),
        });
        if (prev?.rolesAt > Date.now()) next.rolesAt = prev.rolesAt;
        if (auto && keys.length === next.skip.length) { job.later = []; await saveJob(gid, job); return job; } // ya los ha creado alguien
        if (keys.length === next.skip.length) throw new Error('No falta nada: esta plantilla ya está entera en tu servidor.');
      }
      job = next;
    }
    if (going && !job.spec) { // de antes de guardar la plantilla con el trabajo: puede haber ganado categorías desde entonces
      const own = new Set([...Object.values(job.cats), ...Object.values(job.chans)]);
      const have = present(t, now.channels.filter((c) => own.has(c.id)), own);
      Object.assign(job, leftover(job, have, now), have, { spec });
    }
    job.high = t.roles.filter((r) => r.perms === 'alta').map((r) => r.key);
    check(t, now, bot, job);
    job.wait = 0;
    job.auto = auto;
    await saveJob(gid, job);

    const rest = restFor(client);
    const { snowflakeTime } = require('./logs');
    const used = new Set([job.roles, job.cats, job.chans, job.moreCats || {}, job.moreChans || {}].flatMap((x) => Object.values(x)));
    const skipped = new Set(job.skip || []);
    // Si la pasada anterior se cortó justo después de crear algo, se aprovecha en vez de crearlo dos veces
    const orphan = (items, same) => (going ? items.find((x) => !used.has(x.id) && snowflakeTime(x.id) > job.at - 5000 && same(x)) : null);
    let since = 0;
    let bad = 0;
    const step = async (text) => {
      job.step = text;
      if (++since >= 6) { since = 0; await saveJob(gid, job); }
      await onStep?.(job);
    };
    /** Una petición. Devuelve null si falla (y se apunta) y corta la pasada si no hay tiempo o Discord manda esperar. */
    const STOP = Symbol('stop');
    const call = async (label, fn, seek = null, onLong = null) => {
      for (let tries = 0; ;) {
        if (Date.now() > until) throw STOP;
        try { const r = await fn(); bad = 0; return r; } catch (err) {
          const wait = waitOf(err);
          if (!wait && tries < 2 && (!err?.status || err.status >= 500)) {
            // Fallo de Discord o de la conexión: puede que sí lo haya creado
            tries++;
            await new Promise((r) => setTimeout(r, 700));
            const twin = await live(client, gid).then(seek).catch(() => null);
            if (twin) return twin;
            continue;
          }
          if (!wait) {
            job.failed.push(`${label}: ${errText(err)}`);
            if (++bad >= 4) throw new Error(`No puedo seguir: ${errText(err)}. Revisa que ASTRIX tenga Administrador y pulsa «Seguir».`);
            return null;
          }
          if (wait > LONG && onLong) { onLong(wait); return null; }
          if (Date.now() + wait > until) { job.wait = Math.ceil(wait / 1000); throw STOP; }
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    };
    const reason = REASON + (job.by ? ` (${job.by})` : '');

    try {
      // 1) Roles
      const later = [];
      for (const r of t.roles) {
        if (job.roles[r.key] || skipped.has(`r.${r.key}`)) continue;
        let role = now.roles.find((x) => x.name === r.name && !x.managed);
        // Tope de roles de Discord: se sigue con los canales. Los que faltan ya no entran en este montaje (sus canales se crearían sin ellos)
        if (!role && job.rolesAt) { later.push(r.key); continue; }
        const old = role && !(snowflakeTime(role.id) > job.at - 5000);
        if (!role) {
          const want = PRESETS[r.perms] || 0n;
          const perms = bot.admin ? want : want & bot.bits;
          if (perms !== want && !job.noPerms.includes(r.name)) job.noPerms.push(r.name);
          role = await call(r.name, () => rest.post(Routes.guildRoles(gid), { body: { name: r.name, color: parseInt(r.color.slice(1), 16), hoist: r.hoist, permissions: String(perms), mentionable: false }, reason }), (n) => n.roles.find((x) => x.name === r.name && !x.managed), (wait) => { job.rolesAt = Date.now() + wait; });
        }
        if (!role) { if (job.rolesAt) later.push(r.key); continue; }
        job.roles[r.key] = role.id;
        if (!old) { job.own.push(role.id); (job.added = job.added || []).push(role.id); }
        await step('roles');
      }
      job.later = later;
      if (job.add) {
        if (job.added?.length && !job.sorted) await placeRoles(rest, client, gid, t, job, bot, reason);
        job.sorted = true;
      } else if (!job.sorted) {
        // En su orden, por debajo de los roles que ya había
        const mine = t.roles.filter((r) => job.own.includes(job.roles[r.key]));
        if (mine.length) await rest.patch(Routes.guildRoles(gid), { body: mine.map((r, i) => ({ id: job.roles[r.key], position: mine.length - i })), reason }).catch(() => {});
        job.sorted = true;
      }
      // 2) Categorías y canales, en orden
      const spots = {};
      for (const [ci, cat] of t.cats.entries()) {
        if (skipped.has(String(ci))) continue;
        if (!job.cats[ci]) {
          const twin = orphan(now.channels, (x) => x.type === CATEGORY && x.name === cat.name);
          // Si se añade a lo que ya había: justo detrás de la categoría anterior, no al final
          let spot = !ci && hasTrap(cat) ? 0 : undefined;
          for (let p = ci - 1; job.add && p >= 0 && spot === undefined; p--) spot = spots[p] ?? now.channels.find((x) => x.id === job.cats[p])?.position;
          const c = twin || await call(cat.name, () => rest.post(Routes.guildChannels(gid), { body: { name: cat.name, type: CATEGORY, permission_overwrites: overwrites(cat, { type: CATEGORY }, gid, job, bot), ...(spot === undefined ? {} : { position: spot }) }, reason }), (n) => n.channels.find((x) => !used.has(x.id) && x.type === CATEGORY && x.name === cat.name && !now.channels.some((y) => y.id === x.id)));
          if (!c) continue;
          used.add(c.id);
          job.cats[ci] = c.id;
          if (job.add) spots[ci] = spot;
          if (!ci && hasTrap(cat)) job.top = true;
          await step(cat.name);
        }
        for (const [i, ch] of cat.ch.entries()) {
          const k = `${ci}.${i}`;
          if (job.chans[k] || skipped.has(k)) continue;
          const twin = orphan(now.channels, (x) => x.parent_id === job.cats[ci] && x.type === ch.type && x.name === ch.name);
          const body = { name: ch.name, type: ch.type, parent_id: job.cats[ci], permission_overwrites: overwrites(cat, ch, gid, job, bot) };
          if (ch.topic) body.topic = ch.topic;
          if (ch.max) body.user_limit = ch.max;
          const c = twin || await call(ch.name, () => rest.post(Routes.guildChannels(gid), { body, reason }), (n) => n.channels.find((x) => !used.has(x.id) && x.parent_id === job.cats[ci] && x.type === ch.type && x.name === ch.name));
          if (!c) continue;
          used.add(c.id);
          job.chans[k] = c.id;
          await step(cat.name);
        }
      }
      // 3) Los canales que ya estaban: que los roles nuevos entren donde les toca
      if (job.add && job.added?.length) {
        const fresh = new Set(job.added);
        for (const [ci, cat] of t.cats.entries()) {
          for (const [id, ch] of [[job.cats[ci], { type: CATEGORY }], ...cat.ch.map((x, i) => [job.chans[`${ci}.${i}`], x])]) {
            const cur = now.channels.find((x) => x.id === id);
            if (!cur) continue; // recién creado: ya los lleva
            const has = cur.permission_overwrites || [];
            const need = overwrites(cat, ch, gid, job, bot).filter((o) => fresh.has(o.id) && !has.some((x) => x.id === o.id));
            if (!need.length) continue;
            await call(cur.name, () => rest.patch(Routes.channel(id), { body: { permission_overwrites: [...has.map(({ id: oid, type, allow, deny }) => ({ id: oid, type, allow, deny })), ...need] }, reason }), () => null);
            await step('permisos');
          }
        }
      }
      if (job.top) await toTop(rest, client, gid, job.cats[0], reason);
      const set = await connect(gid, t, job, new Set([...now.channels, ...now.roles].map((c) => c.id)));
      if (set.honeypot?.channel) await armTrap(gid, set, job);
      for (const [m, v] of Object.entries(job.config || {})) set[m] = { ...v, ...set[m] };
      job.config = set;
      job.status = 'done';
      job.step = null;
      job.auto = false;
      await schedule(gid, later.length ? job.rolesAt + 60_000 : null);
      await summary(client, gid, job.add ? `🧩 Añadido lo que faltaba: ${t.name}` : `🧩 Plantilla montada: ${t.name}`, `${Object.keys(job.roles).length} roles, ${Object.keys(job.cats).length} categorías y ${Object.keys(job.chans).length} canales.${later.length ? ` Faltan ${later.length} roles: Discord no deja crear más aquí hasta <t:${Math.ceil(job.rolesAt / 1000)}:f>. ASTRIX los pone solo.` : ''}`, job.by);
    } catch (err) {
      if (err !== STOP) { await saveJob(gid, job); throw err; }
      // Una espera de horas no se aguanta en la página: se sigue solo cuando toque
      if (job.wait * 1000 > LONG) { job.auto = true; await schedule(gid, Date.now() + job.wait * 1000 + 60_000); }
    }
    await saveJob(gid, job);
    return job;
  } finally {
    await db.kvDel(lockKey(gid)).catch(() => {});
  }
}

/** Roles añadidos a un servidor ya montado: cada uno junto a sus vecinos de la plantilla. Los que ya había no cambian de orden. */
async function placeRoles(rest, client, gid, t, job, bot, reason) {
  const all = (await client.rest.get(Routes.guildRoles(gid))).filter((r) => r.id !== gid).sort((a, b) => b.position - a.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  const top = all.findIndex((r) => bot.mine.has(r.id)); // solo se pueden mover los que están por debajo de ASTRIX
  const added = new Set(job.added);
  const below = all.slice(top + 1).filter((r) => !bot.mine.has(r.id));
  const list = below.filter((r) => !added.has(r.id)).map((r) => r.id);
  const ids = t.roles.map((r) => job.roles[r.key]);
  ids.forEach((id, i) => {
    if (!added.has(id)) return;
    const prev = ids.slice(0, i).reverse().find((x) => list.includes(x));
    const next = prev ? null : ids.slice(i + 1).find((x) => list.includes(x));
    list.splice(prev ? list.indexOf(prev) + 1 : next ? list.indexOf(next) : list.length, 0, id);
  });
  await rest.patch(Routes.guildRoles(gid), { body: list.map((id, i) => ({ id, position: list.length - i })), reason })
    .catch((err) => { job.failed.push(`Orden de los roles: ${errText(err)}`); });
}

/** El canal trampa, arriba del todo: lo primero que encuentra un bot de raid. El resto de categorías sigue en su orden. */
async function toTop(rest, client, gid, id, reason) {
  const cats = (await live(client, gid)).channels.filter((c) => c.type === CATEGORY).sort((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  if (cats[0]?.id === id && cats[1]?.position > cats[0].position) return;
  const order = [...cats.filter((c) => c.id === id), ...cats.filter((c) => c.id !== id)];
  await rest.patch(Routes.guildChannels(gid), { body: order.map((c, i) => ({ id: c.id, position: i })), reason }).catch((e) => console.warn('[plantillas] orden', gid, e?.message || e));
}

/** Pone el aviso en el canal trampa y lo enciende. Sin aviso no se enciende: banearía a gente que no sabe nada. */
async function armTrap(gid, set, job) {
  const { loadConfig, patchModule } = require('../../config');
  try {
    const guild = await require('../../discord/client').hydrateGuild(gid, { force: true });
    await require('./honeypot').publishWarning(guild, await loadConfig(gid), set.honeypot.channel);
    if (!(await loadConfig(gid)).honeypot.enabled) { await patchModule(gid, 'honeypot', { enabled: true }); set.honeypot.enabled = true; }
    job.trap = true;
  } catch (err) {
    console.warn('[plantillas] canal trampa', gid, err?.message || err);
    job.failed.push(`Canal trampa sin encender: ${errText(err)}. Enciéndelo en el panel → Canal trampa`);
  }
}

/** Los tipos de ticket de serie, tal como los guarda la configuración. */
const stockTickets = () => require('../../config/schema').modules.find((m) => m.key === 'tickets').fields.find((f) => f.key === 'categories').default;
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Tipos de ticket propios de la plantilla: solo si el servidor no usaba los tickets, o para completar los que puso ella (roles que llegan después). */
async function ticketTypes(gid, cfg, job, fresh) {
  const list = find(job.tpl)?.tickets;
  const cur = cfg.tickets.categories;
  if (!list || !(job.tix ? sameJson(cur, job.tix) : fresh && sameJson(cur, stockTickets()))) return;
  const { loadConfig, patchModule } = require('../../config');
  const own = (keys) => keys.map((k) => job.roles[k]).filter((id) => id && job.own.includes(id));
  await patchModule(gid, 'tickets', { categories: list.map(([key, emoji, name, description, roles, only, welcomeMessage]) => ({ key, name, emoji, description, access: only ? 'custom' : 'staff', viewRoles: own(roles), welcomeMessage })) });
  job.tix = (await loadConfig(gid)).tickets.categories;
}

/** Rellena los ajustes de ASTRIX que estaban vacíos. Devuelve lo que ha puesto, para poder deshacerlo. */
async function connect(gid, t, job, before) {
  const { loadConfig, patchModule } = require('../../config');
  const cfg = await loadConfig(gid);
  const byUse = new Map(t.cats.flatMap((c, ci) => c.ch.map((x, i) => [x.use, job.chans[`${ci}.${i}`]])));
  const own = (keys) => keys.map((k) => job.roles[k]).filter((id) => id && job.own.includes(id));
  const want = { ...Object.fromEntries(Object.keys(USE).map((path) => [path, byUse.get(path)])), 'general.adminRoles': own(job.high || []), 'general.staffRoles': own([...TEAM.mod, ...TEAM.sop]) };
  const mods = {}; // lo que pone la plantilla (para quitarlo al deshacer)
  const more = {}; // listas que ya tenían algo: lo suyo y lo nuevo
  const grow = (m, f, cur, value) => { (mods[m] = mods[m] || {})[f] = value; (more[m] = more[m] || {})[f] = [...new Set([...cur, ...value])]; };
  for (const [path, value] of Object.entries(want)) {
    const [m, f] = path.split('.');
    let cur = cfg[m]?.[f];
    // Apuntaba a algo que ya no existe (se vació el servidor, por ejemplo): como si no hubiera nada
    if (Array.isArray(cur) ? cur.length && !cur.some((x) => before.has(x)) : typeof cur === 'string' && !before.has(cur)) cur = null;
    // Roles que llegan después: se suman a los de la plantilla que ya estaban puestos
    if (Array.isArray(cur) && cur.length && Array.isArray(value) && cur.some((x) => value.includes(x)) && value.some((x) => !cur.includes(x))) {
      grow(m, f, cur, value);
      continue;
    }
    if (!cfg[m] || (Array.isArray(cur) ? cur.length : cur) || !(Array.isArray(value) ? value.length : value)) continue;
    (mods[m] = mods[m] || {})[f] = value;
  }
  // Los roles de dueño y administración de la plantilla no llevan «Administrador»: sin esto, la trampa los banearía
  if (mods.honeypot && !cfg.honeypot.exemptRoles?.length && want['general.adminRoles'].length) mods.honeypot.exemptRoles = want['general.adminRoles'];
  const safe = cfg.honeypot?.exemptRoles || [];
  if (safe.length && !safe.some((x) => before.has(x)) && want['general.adminRoles'].length) (mods.honeypot = mods.honeypot || {}).exemptRoles = want['general.adminRoles']; // los de antes se borraron
  // Montada sin ningún rol de administración (tope de Discord) y llegan ahora: que la trampa tampoco los banee
  if (!mods.honeypot && !safe.length && job.later0 && cfg.honeypot?.channel && cfg.honeypot.channel === byUse.get(TRAP) && want['general.adminRoles'].length) mods.honeypot = { exemptRoles: want['general.adminRoles'] };
  if (!mods.honeypot && safe.some((x) => want['general.adminRoles'].includes(x)) && want['general.adminRoles'].some((x) => !safe.includes(x))) grow('honeypot', 'exemptRoles', safe, want['general.adminRoles']);
  if (mods.logs && !cfg.logs.enabled) mods.logs.enabled = true; // vienen apagados: sin esto el canal nuevo se quedaría vacío
  await ticketTypes(gid, cfg, job, mods.tickets?.panelChannel);
  for (const [m, partial] of Object.entries(mods)) await patchModule(gid, m, { ...partial, ...more[m] });
  return mods;
}

async function disconnect(gid, mods, tix) {
  const { loadConfig, patchModule } = require('../../config');
  const cfg = await loadConfig(gid);
  if (tix && sameJson(cfg.tickets.categories, tix)) await patchModule(gid, 'tickets', { categories: stockTickets() });
  for (const [m, partial] of Object.entries(mods || {})) {
    const back = {};
    for (const [f, v] of Object.entries(partial)) if (Array.isArray(v)) { const cur = cfg[m]?.[f] || []; if (cur.some((x) => v.includes(x))) back[f] = cur.filter((x) => !v.includes(x)); } else if (JSON.stringify(cfg[m]?.[f]) === JSON.stringify(v)) back[f] = v === true ? false : null;
    if (Object.keys(back).length) await patchModule(gid, m, back);
  }
}

/** Borra SOLO lo que creó la plantilla. Igual que build: si falta algo, se llama otra vez. */
async function undo(client, gid, { by = null, ms = 40_000, onStep = null } = {}) {
  const until = Date.now() + ms;
  if (!(await getJob(gid))) throw new Error('No hay ninguna plantilla que deshacer.');
  if (!(await db.lock(lockKey(gid), ms + 20_000))) throw new Error('Ya se está montando o deshaciendo. Espera unos segundos.');
  try {
    const job = await getJob(gid);
    if (!job) throw new Error('No hay ninguna plantilla que deshacer.');
    await require('./botOrder').ensure(client, gid, { fresh: job.status !== 'undoing' });
    await schedule(gid, null);
    if (job.status !== 'undoing') { job.status = 'undoing'; job.failed = []; await disconnect(gid, job.config, job.tix); job.config = null; job.tix = null; }
    job.wait = 0;
    await saveJob(gid, job);
    const rest = restFor(client);
    const reason = `${REASON} deshecha${by ? ` (${by})` : ''}`;
    const left = [
      ...['chans', 'moreChans', 'cats', 'moreCats'].flatMap((kind) => Object.entries(job[kind] || {}).map(([k, v]) => [kind, k, (job.foreign || []).includes(v) ? null : Routes.channel(v)])),
      ...Object.entries(job.roles).map(([k, v]) => ['roles', k, job.own.includes(v) ? Routes.guildRole(gid, v) : null]),
    ];
    let n = 0;
    for (const [kind, k, route] of left) {
      let stop = false;
      while (route) {
        if (Date.now() > until) { stop = true; break; }
        try { await rest.delete(route, { reason }); break; } catch (err) {
          if (err?.status === 404) break; // ya lo habían borrado
          const wait = waitOf(err);
          if (!wait) { job.failed.push(errText(err)); break; }
          if (Date.now() + wait > until) { job.wait = Math.ceil(wait / 1000); stop = true; break; }
          await new Promise((r) => setTimeout(r, wait));
        }
      }
      if (stop) { await saveJob(gid, job); return job; }
      delete job[kind][k];
      if (++n % 6 === 0) await saveJob(gid, job);
      await onStep?.(job);
    }
    await db.kvDel(key(gid));
    await summary(client, gid, `↩️ Plantilla deshecha: ${find(job.tpl)?.name || job.tpl}`, 'Se han borrado los canales y roles que creó.', by);
    return { ...job, status: 'undone' };
  } finally {
    await db.kvDel(lockKey(gid)).catch(() => {});
  }
}

/** Una sola línea en los registros, en vez de una por canal. */
async function summary(client, gid, title, text, by) {
  const logs = require('./logs');
  const cfg = await require('../../config').loadConfig(gid);
  await logs.send(client, gid, [{ cat: 'server', embed: logs.card({ color: 0x38BDF8, title, lines: [text], who: by || 'ASTRIX' }) }], cfg).catch(() => {});
}

// ───────────────────────── En Discord (/plantilla) ─────────────────────────
const btn = (id, label, emoji, style = 2) => ({ type: 2, style, custom_id: `tpl:${id}`, label, emoji: { name: emoji } });
const row = (...c) => ({ type: 1, components: c.filter(Boolean) });
const bar = (a, b) => { const n = Math.round((a / Math.max(1, b)) * 14); return `${'█'.repeat(n)}${'░'.repeat(14 - n)}`; };

/** Quién puede montar o deshacer: el dueño, las personas de confianza y quien tenga Administrador. */
function allowed(interaction, cfg) {
  return interaction.guild.ownerId === interaction.user.id
    || !!interaction.memberPermissions?.has(P.Administrator)
    || require('./guard').canEditSecurity(cfg, interaction.user.id, interaction.guild.ownerId);
}

async function message(interaction, { title, head, lines, components = [], color = null, scene = null, sub = null, pills = [] }) {
  const { terminal, BLACK } = require('../utils/secStyle');
  const emojis = require('../utils/emojis');
  const embed = { title, description: [head ? terminal(head) : null, ...lines].filter((x) => x !== null && x !== undefined).join('\n').slice(0, 4000), color: BLACK, footer: { text: 'ASTRIX Premium · Plantillas' } };
  const files = [];
  if (scene) {
    const buf = await require('../utils/scene').sceneBanner({ scene, title: sub?.[0] || title, subtitle: sub?.[1], accent: color || undefined, label: 'ASTRIX PREMIUM', pills }).catch(() => null);
    if (buf) { embed.image = { url: 'attachment://plantilla.jpg' }; files.push({ attachment: buf, name: 'plantilla.jpg' }); }
  }
  await emojis.ensure(interaction.client).catch(() => {});
  emojis.swap(embed);
  return { embeds: [embed], components, files, attachments: [] };
}

function menu(items) {
  return row({
    type: 3, custom_id: 'tpl:pick', placeholder: 'Elige una plantilla para verla…',
    options: items.map((t) => { const s = sizes(t); return { value: t.id, label: t.name, description: `${t.custom ? '✏️ Personalizada · ' : ''}${s.cats} categorías · ${s.channels} canales · ${s.roles} roles`, emoji: { name: t.icon } }; }),
  });
}

async function home(interaction) {
  const job = publicJob(await getJob(interaction.guildId));
  const half = job && job.status !== 'done';
  return message(interaction, {
    title: '🧩 Monta tu servidor en un momento',
    head: [['cian', '▌ ASTRIX PREMIUM ▸ PLANTILLAS'], ['verde', '▌ ROLES + CATEGORÍAS + CANALES + PERMISOS']],
    lines: ['Elige abajo una plantilla y te enseño lo que trae **antes de tocar nada**.', '',
      '➜ ➕ Solo **añade**: no borra ni cambia lo que ya tienes.', '➜ 🔒 Los canales del staff ya salen privados.', '➜ ✏️ ¿Quieres otros emojis o canales? Cámbialos en el panel → **Plantillas** → «Personalizar».', '➜ ↩️ Si no te gusta, se deshace con un botón.',
      half ? `\n⚠️ **${job.icon} ${job.name}** se quedó a medias (${job.done} de ${job.total}).` : job ? `\n📌 La última que montaste: **${job.icon} ${job.name}**.` : null],
    scene: 'rocket', sub: ['Plantillas', 'Tu servidor montado en un momento'], pills: [[`${TEMPLATES.length} PLANTILLAS`, '#38BDF8'], ['PREMIUM', '#FFB020']],
    components: [half ? null : menu(await all(interaction.guildId)), job ? row(half && job.status === 'building' ? btn('more', 'Seguir', '▶️', 3) : null, btn('undo', half && job.status === 'undoing' ? 'Terminar de deshacer' : 'Deshacer la última', '↩️')) : null].filter(Boolean),
  });
}

async function preview(interaction, t) {
  const s = sizes(t);
  const gap = await missing(interaction.client, interaction.guildId, t.id).catch(() => null);
  const full = t.cats.map((c) => `**${c.name}**${c.see ? ' · privada' : ''}\n${c.ch.map((x) => (x.type === 2 ? x.name : `\`${x.name}\``)).join(' ')}`);
  const tree = full.filter((x, i) => full.slice(0, i + 1).join('\n').length < 2900); // el mensaje tiene un máximo
  if (tree.length < full.length) tree.push(`-# …y ${full.length - tree.length} categorías más`);
  return message(interaction, {
    title: `${t.icon} ${t.name}`,
    head: [['cian', `▌ ${s.cats} CATEGORÍAS ▸ ${s.channels} CANALES ▸ ${s.roles} ROLES`], ['amarillo', '▌ TODAVÍA NO SE HA CREADO NADA']],
    lines: [t.desc, '', ...tree, '', `**Roles:** ${t.roles.map((r) => r.name).join(' · ').slice(0, 700)}`, '', !gap?.installed ? '➕ Se añade a lo que ya tienes. No se borra nada.' : gap.total ? `➕ **Ya la tienes montada. Falta:** ${[...gap.roles, ...gap.cats].map((x) => (x.ch?.length ? `${x.name} (${x.ch.length})` : x.name)).join(' · ').slice(0, 500)}` : '✅ Ya la tienes montada y no le falta nada.',
      gap?.trap ? '🍯 Lleva **canal trampa** encendido: a quien escriba ahí se le banea.' : gap?.hasTrap ? '🍯 Ya tienes canal trampa: no se crea otro.' : null],
    scene: t.scene, color: t.color, sub: [t.name, `${s.channels} canales y ${s.roles} roles listos para usar`], pills: [[`${s.cats} CATEGORÍAS`, t.color], [`${s.channels} CANALES`, t.color], [`${s.roles} ROLES`, t.color]],
    components: [row(gap?.installed ? (gap.total ? btn(`go:${t.id}`, 'Añadir lo que falta', '➕', 3) : null) : btn(`go:${t.id}`, 'Montar en mi servidor', '🚀', 3), btn('home', 'Ver otras', '↩️'))],
  });
}

const progress = (interaction, j, undoing = false) => message(interaction, {
  title: undoing ? '↩️ Deshaciendo la plantilla…' : `${j.icon} Montando ${j.name}…`,
  head: undoing ? [['amarillo', `▌ QUEDAN POR BORRAR ▸ ${j.done}`]] : [['cian', `▌ ${bar(j.done, j.total)} ${Math.round((j.done / j.total) * 100)} %`], ['blanco', `▌ ${j.done} DE ${j.total}`]],
  lines: undoing ? ['Solo se borra lo que creó la plantilla.'] : [
    `${j.step === 'roles' || !j.step ? '⏳' : '✅'} **Roles** · ${j.roles}`,
    `${j.step === 'roles' || !j.step ? '▫️' : '⏳'} **Categorías y canales** · ${j.channels}${j.step && j.step !== 'roles' ? `\n-# Ahora: ${j.step}` : ''}`,
    '', 'Mira la lista de canales: van saliendo solos 👀'],
});

function finished(interaction, j) {
  const t = find(j.tpl);
  return message(interaction, {
    title: `✅ ${j.name}: ¡servidor montado!`,
    head: [['verde', `▌ ${j.roles} ROLES ▸ ${j.cats} CATEGORÍAS ▸ ${j.channels} CANALES`]],
    lines: ['**Lo que te toca a ti:**', '➜ 👑 Da los roles a tu gente: nadie los tiene todavía.', '➜ ✍️ Escribe las normas y el primer anuncio.', '➜ ⚙️ Mira el panel: registros, alertas y bienvenida ya apuntan a los canales nuevos, si no tenías otros puestos.',
      j.trap ? '➜ 🍯 El **canal trampa** ya está encendido: a quien escriba ahí se le banea (menos dueño y administración). Avisa a tu staff.' : null,
      j.later ? `\n⏳ **Faltan ${j.later.names.length} roles**: Discord no deja crear más en este servidor hasta <t:${Math.ceil(j.later.at / 1000)}:f>. ASTRIX los pone solo; si deshaces la plantilla, no podrás volver a crearlos hasta entonces.` : null,
      j.noPerms.length ? `\n⚠️ Sin todos sus permisos, porque ASTRIX no los tiene: ${j.noPerms.join(', ')}.` : null,
      j.failed.length ? `\n❌ No se ha podido crear: ${j.failed.join(' · ')}` : null],
    scene: t.scene, color: t.color, sub: ['Servidor montado', `Plantilla ${t.name}`], pills: [[`${j.channels} CANALES`, '#22C55E'], [`${j.roles} ROLES`, '#22C55E']],
    components: [row(btn('undo', 'Deshacer', '↩️'))],
  });
}

const paused = (interaction, j) => message(interaction, {
  title: '⏸️ Falta un poco',
  head: [['amarillo', j.status === 'undoing' ? `▌ QUEDAN POR BORRAR ▸ ${j.done}` : `▌ ${bar(j.done, j.total)} ${j.done} DE ${j.total}`]],
  lines: [j.long ? `Discord no deja seguir en este servidor hasta <t:${Math.ceil(Date.now() / 1000) + j.wait}:f>. No se ha perdido nada${j.status === 'undoing' ? ': vuelve a partir de esa hora.' : ' y ASTRIX sigue solo.'}` : j.wait ? `Discord pide esperar **${j.wait > 90 ? `${Math.ceil(j.wait / 60)} min` : `${j.wait} s`}** antes de seguir. No se ha perdido nada.` : 'Discord va por tandas. No se ha perdido nada: pulsa para seguir donde iba.'],
  components: [row(j.status === 'undoing' ? btn('undook', 'Seguir deshaciendo', '▶️', 3) : btn('more', 'Seguir', '▶️', 3), j.status === 'undoing' ? null : btn('undo', 'Deshacer', '↩️'))],
});

async function run(interaction, undoing, id = null) {
  const gid = interaction.guildId;
  let last = 0;
  let sending = Promise.resolve();
  // Como mucho un cambio del mensaje cada 1,5 s, y sin frenar la creación
  const onStep = (j) => {
    if (Date.now() - last < 1500) return;
    last = Date.now();
    const p = publicJob(j);
    sending = sending.then(async () => interaction.editReply(await progress(interaction, p, undoing))).catch(() => {});
  };
  const opts = { by: interaction.user.username, ms: 42_000, onStep };
  let out;
  try {
    const j = undoing ? await undo(interaction.client, gid, opts) : await build(interaction.client, gid, { ...opts, id });
    if (j.status === 'undone') {
      out = await message(interaction, { title: '↩️ Plantilla deshecha', lines: ['He borrado los canales y roles que había creado. Lo tuyo sigue igual.', j.failed.length ? `❌ Sin poder borrar: ${j.failed.length} (${j.failed[0]})` : null], components: [row(btn('home', 'Ver plantillas', '🧩'))] });
    } else out = await (j.status === 'done' ? finished : paused)(interaction, publicJob(j));
  } catch (err) {
    const again = err.gate ? btn(undoing ? 'undook' : id ? `go:${id}` : 'more', 'Comprobar otra vez', '🔄', 3) : null;
    out = await message(interaction, { title: err.gate ? '🛑 Primero, los otros bots' : '❌ No se ha podido', lines: [err.message], components: [row(again, btn('home', 'Volver', '↩️'))] });
  }
  await sending;
  return interaction.editReply(out).catch((e) => console.error('[plantilla] mensaje', e?.message || e)); // al deshacer puede haberse borrado este canal
}

const DENY = '🔒 Solo el dueño del servidor, las personas de confianza y quien tenga Administrador pueden usar las plantillas.';

/** Termina lo que Discord no dejó crear, cuando ya ha pasado la espera. Lo llaman las tareas programadas. */
async function resumeLater(client, { ms = 20_000, now = Date.now() } = {}) {
  const [gid, x] = Object.entries((await db.kvGet(LATER)) || {}).find(([, v]) => v.at <= now) || [];
  if (!gid) return null;
  const job = await getJob(gid);
  if (!(job?.status === 'done' ? pending(job).length : job?.status === 'building' && job.auto)) { await schedule(gid, null); return null; }
  try {
    const j = await build(client, gid, { auto: true, ms, by: job.by });
    if (j.status !== 'done') { if (j.wait * 1000 <= LONG) await schedule(gid, now + Math.max(j.wait * 1000, 20_000)); } else if (!pending(j).length) await schedule(gid, null);
    return j;
  } catch (err) {
    // Servidor cerrado, otro bot por encima, sin permiso…: se vuelve a probar durante un par de días
    console.warn('[plantillas] terminar luego', gid, err?.message || err);
    await schedule(gid, x.tries >= 100 ? null : now + 30 * 60_000, x.tries + 1);
    return null;
  }
}

async function command(interaction, { cfg }) {
  if (!allowed(interaction, cfg)) return interaction.reply({ content: DENY, flags: MessageFlags.Ephemeral });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const premium = require('./premium');
  // Sin Premium también se puede deshacer o terminar lo que ya se montó
  if (!(await premium.isPremium(interaction.guildId)) && !(await getJob(interaction.guildId))) return interaction.editReply({ content: premium.lockedText('Montar el servidor con plantillas') });
  return interaction.editReply(await home(interaction));
}

const components = {
  tpl: async (interaction, action, args, { cfg }) => {
    if (!allowed(interaction, cfg)) return interaction.reply({ content: DENY, flags: MessageFlags.Ephemeral });
    await interaction.deferUpdate();
    if (action === 'pick') {
      const t = await resolve(interaction.guildId, interaction.values[0]);
      return interaction.editReply(await (t ? preview(interaction, t) : home(interaction)));
    }
    if (action === 'go') return run(interaction, false, args[0]);
    if (action === 'more') return run(interaction, false);
    if (action === 'undook') return run(interaction, true);
    if (action === 'undo') {
      const j = publicJob(await getJob(interaction.guildId));
      if (!j) return interaction.editReply(await home(interaction));
      return interaction.editReply(await message(interaction, {
        title: `↩️ ¿Deshacer ${j.icon} ${j.name}?`,
        lines: [`Se borran los **${j.channels} canales**, **${j.cats} categorías** y los roles que creó la plantilla.`, '', '⚠️ También se pierden los **mensajes** que se hayan escrito en esos canales.', '✅ Lo que tenías de antes no se toca.'],
        components: [row(btn('undook', 'Sí, deshacer', '🗑️', 4), btn('home', 'No, dejarlo', '↩️'))],
      }));
    }
    return interaction.editReply(await home(interaction));
  },
};

module.exports = { resumeLater, LONG, remapJob, placeRoles, missing, takeNews, lockKey, live, botPerms, restFor, waitOf, errText, list, customize, resolve, find, getJob, publicJob, build, undo, command, components, REASON, TEMPLATES, sizes };
