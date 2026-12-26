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
const { TEMPLATES, USE, SEPS, FRAMES, STYLE, assemble } = require('./templatesData');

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

const big = (v) => BigInt(v || 0);
const find = (id) => TEMPLATES.find((t) => t.id === id) || null;
const sizes = (t) => ({ roles: t.roles.length, cats: t.cats.length, channels: t.cats.reduce((n, c) => n + c.ch.length, 0) });
const total = (t) => { const s = sizes(t); return s.roles + s.cats + s.channels; };
const getJob = (gid) => db.kvGet(key(gid));
const saveJob = (gid, job) => db.kvSet(key(gid), job, KEEP);
const made = (j) => Object.keys(j.roles).length + Object.keys(j.cats).length + Object.keys(j.chans).length;
const errText = (e) => (e?.code === 50013 || e?.status === 403 ? 'al bot le falta permiso' : String(e?.message || e).slice(0, 100));

// ───────────────────────── Personalizar (panel → «Plantillas» → «Personalizar») ─────────────────────────
const LIMITS = { cats: 40, perCat: 50, channels: 200, roles: 60 };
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
  const style = { sep: SEPS.includes(raw?.style?.sep) ? raw.style.sep : STYLE.sep, frame: FRAMES.includes(raw?.style?.frame) ? raw.style.frame : STYLE.frame };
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
      return { emoji: emojiOf(x.emoji), label: name, type, ro: !!x.ro, topic: type === 0 ? str(x.topic, 1000) || null : null, max: type === 2 ? Math.min(99, Math.max(0, Math.floor(Number(x.max)) || 0)) : 0, use };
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

async function customize(gid, id, raw) {
  const base = find(id);
  if (!base) throw new Error('Esa plantilla no existe.');
  const next = { ...(await drafts(gid)) };
  if (raw === null) delete next[id]; else {
    if (!(await require('./premium').isPremium(gid))) throw new Error('Las plantillas de servidor son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    next[id] = clean(base, raw);
  }
  await require('../../config').setState(gid, 'tplDrafts', next);
}

/** Lo que enseña el panel. */
const list = async (gid) => (await all(gid)).map((t) => ({
  id: t.id, icon: t.icon, name: t.name, desc: t.desc, color: t.color, ...sizes(t), custom: !!t.custom,
  spec: { style: t.style, roles: t.roles.map(({ name, ...r }) => r), cats: t.cats.map(({ name, ch, ...c }) => ({ ...c, ch: ch.map(({ name: _, ...x }) => x) })) },
  tree: t.cats.map((c) => ({ name: c.name, private: !!c.see, ch: c.ch.map((x) => ({ name: x.name, voice: x.type === 2, ro: x.ro })) })),
  roleList: t.roles.map((r) => ({ name: r.name, color: r.color })),
}));

/** Lo que se está montando: se guarda con el trabajo, así un cambio a mitad no lo descuadra. */
const specOf = (j) => { const t = find(j.tpl); return t && j.spec ? { ...t, ...assemble(j.spec) } : t; };

function publicJob(j) {
  if (!j) return null;
  const t = specOf(j);
  return { tpl: j.tpl, name: t?.name || j.tpl, icon: t?.icon || '🧩', status: j.status, at: j.at, by: j.by || null, done: made(j), total: t ? total(t) : made(j), roles: Object.keys(j.roles).length, cats: Object.keys(j.cats).length, channels: Object.keys(j.chans).length, failed: (j.failed || []).slice(0, 8), noPerms: j.noPerms || [], step: j.step || null, wait: j.wait || 0 };
}

/** Peticiones propias: si Discord manda esperar mucho, se para y se sigue luego (en vez de quedarse colgado). */
function restFor(client) {
  if (!client.rest?.options) return client.rest;
  // Sin reintentos automáticos: si Discord falla justo al crear, repetir a ciegas haría dos canales iguales
  const rest = new REST({ ...client.rest.options, retries: 0, rejectOnRateLimit: (d) => Math.max(d.timeToReset || 0, d.retryAfter || 0) > 4000 });
  return rest.setToken(client.token || process.env.DISCORD_TOKEN);
}
const waitOf = (err) => (err?.name?.startsWith('RateLimitError') || err?.timeToReset ? Math.max(err.timeToReset || 0, err.retryAfter || 0, 1000) : 0);

async function botPerms(client, gid, roles) {
  const id = client.user?.id || (await client.rest.get(Routes.user('@me'))).id;
  const me = await client.rest.get(Routes.guildMember(gid, id));
  const mine = new Set([gid, ...(me.roles || [])]);
  const bits = roles.filter((r) => mine.has(r.id)).reduce((a, r) => a | big(r.permissions), 0n);
  return { id, admin: !!(bits & P.Administrator), bits };
}

/**
 * Otros bots que pueden banear a ASTRIX. Los de seguridad toman por un ataque que un bot cree o borre muchos
 * canales o roles seguidos, y algunos (XN PROTECT) lo banean a la vez en todos los servidores donde están.
 */
function rivalsIn(roles, botId) {
  return roles.filter((r) => r.managed && r.tags?.bot_id && r.tags.bot_id !== botId && big(r.permissions) & (P.Administrator | P.BanMembers)).map((r) => r.name).slice(0, 15);
}
async function rivals(client, gid) {
  const id = client.user?.id || (await client.rest.get(Routes.user('@me'))).id;
  return rivalsIn(await client.rest.get(Routes.guildRoles(gid)), id);
}
/** No se empieza sin que quien lo pide haya visto el aviso. */
function checkRivals(names, ok) {
  if (names.length && !ok) throw new Error(`En este servidor hay bots que pueden banear a ASTRIX al ver tantos cambios seguidos: ${names.join(', ')}. Pon a ASTRIX en su lista blanca o quítalos antes, y confírmalo.`);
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
  const more = s.cats + s.channels - Object.keys(job.cats).length - Object.keys(job.chans).length;
  if (now.channels.length + more > MAX_CHANNELS) throw new Error(`No caben: Discord deja ${MAX_CHANNELS} canales por servidor, ya hay ${now.channels.length} y esta plantilla añade ${more}.`);
  if (now.roles.length + s.roles - Object.keys(job.roles).length > MAX_ROLES) throw new Error(`No caben: Discord deja ${MAX_ROLES} roles por servidor y ya hay ${now.roles.length}.`);
}

/** Permisos de cada canal: quién lo ve y quién puede escribir. */
function overwrites(cat, ch, gid, job, bot) {
  const closed = ch.ro ? (ch.type === 2 ? P.Connect : TALK) : 0n; // solo publica (o entra, si es de voz) el staff
  const staff = [...(job.high || ['dueno', 'admin']), ...(ch.ro && !cat.see ? (ch.type === 2 ? ['mod', 'soporte'] : ['mod']) : [])].filter((k) => Object.hasOwn(job.roles, k)).map((k) => job.roles[k]);
  const can = bot.admin ? ~0n : bot.bits;
  const out = [];
  const add = (id, type, allow, deny) => out.push({ id, type, allow: String(allow & can), deny: String(deny & can) });
  if (!cat.see && !ch.ro) return out;
  const voice = ch.type === 2 ? P.Connect : 0n;
  add(gid, 0, 0n, (cat.see ? P.ViewChannel : 0n) | closed);
  for (const id of new Set(staff)) add(id, 0, SEE | voice | closed, 0n);
  for (const k of cat.see || []) if (job.roles[k] && !staff.includes(job.roles[k])) add(job.roles[k], 0, SEE | voice, 0n);
  add(bot.id, 1, SEE | TALK | voice | P.EmbedLinks | P.AttachFiles, 0n); // ASTRIX siempre puede avisar ahí
  return out;
}

/**
 * Monta la plantilla (o sigue la que se quedó a medias). `ms`: tiempo máximo de esta pasada.
 * Devuelve el trabajo: status 'done', o 'building' si falta (se llama otra vez).
 */
async function build(client, gid, { id, by = null, ms = 40_000, onStep = null, okBots = false } = {}) {
  const until = Date.now() + ms;
  let job = await getJob(gid);
  const going = job && ['building', 'undoing'].includes(job.status);
  if (going && (job.status === 'undoing' || (id && id !== job.tpl))) throw new Error(job.status === 'undoing' ? 'Se está deshaciendo la plantilla anterior. Termina de deshacerla primero.' : `Hay otra plantilla a medias (${find(job.tpl)?.name || job.tpl}). Termínala o deshazla antes de montar esta.`);
  const t = going ? specOf(job) : await resolve(gid, id);
  if (!t) throw new Error('Esa plantilla no existe.');
  if (!going && !(await require('./premium').isPremium(gid))) throw new Error('Las plantillas de servidor son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
  if ((await require('./lockdown').status(gid)).guild) throw new Error('El servidor está cerrado por el modo de emergencia. Ábrelo antes de montar la plantilla.');
  if (!(await db.lock(lockKey(gid), ms + 20_000))) throw new Error('Ya se está montando. Espera unos segundos.');
  try {
    const now = await live(client, gid);
    const bot = await botPerms(client, gid, now.roles);
    if (!going) checkRivals(rivalsIn(now.roles, bot.id), okBots);
    if (!going) job = { tpl: t.id, by, at: Date.now(), status: 'building', roles: {}, own: [], cats: {}, chans: {}, failed: [], noPerms: [], ...(t.custom ? { spec: { roles: t.roles, cats: t.cats, style: t.style } } : {}) };
    job.high = t.roles.filter((r) => r.perms === 'alta').map((r) => r.key);
    check(t, now, bot, job);
    job.wait = 0;
    await saveJob(gid, job);

    const rest = restFor(client);
    const { snowflakeTime } = require('./logs');
    const used = new Set([...Object.values(job.roles), ...Object.values(job.cats), ...Object.values(job.chans)]);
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
    const call = async (label, fn, seek = null) => {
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
          if (Date.now() + wait > until) { job.wait = Math.ceil(wait / 1000); throw STOP; }
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    };
    const reason = REASON + (job.by ? ` (${job.by})` : '');

    try {
      // 1) Roles
      for (const r of t.roles) {
        if (job.roles[r.key]) continue;
        let role = now.roles.find((x) => x.name === r.name && !x.managed);
        const old = role && !(snowflakeTime(role.id) > job.at - 5000);
        if (!role) {
          const want = PRESETS[r.perms] || 0n;
          const perms = bot.admin ? want : want & bot.bits;
          if (perms !== want && !job.noPerms.includes(r.name)) job.noPerms.push(r.name);
          role = await call(r.name, () => rest.post(Routes.guildRoles(gid), { body: { name: r.name, color: parseInt(r.color.slice(1), 16), hoist: r.hoist, permissions: String(perms), mentionable: false }, reason }), (n) => n.roles.find((x) => x.name === r.name && !x.managed));
        }
        if (!role) continue;
        job.roles[r.key] = role.id;
        if (!old) job.own.push(role.id);
        await step('roles');
      }
      if (!job.sorted) {
        // En su orden, por debajo de los roles que ya había
        const mine = t.roles.filter((r) => job.own.includes(job.roles[r.key]));
        if (mine.length) await rest.patch(Routes.guildRoles(gid), { body: mine.map((r, i) => ({ id: job.roles[r.key], position: mine.length - i })), reason }).catch(() => {});
        job.sorted = true;
      }
      // 2) Categorías y canales, en orden
      for (const [ci, cat] of t.cats.entries()) {
        if (!job.cats[ci]) {
          const twin = orphan(now.channels, (x) => x.type === CATEGORY && x.name === cat.name);
          const c = twin || await call(cat.name, () => rest.post(Routes.guildChannels(gid), { body: { name: cat.name, type: CATEGORY, permission_overwrites: overwrites(cat, { type: CATEGORY }, gid, job, bot) }, reason }), (n) => n.channels.find((x) => !used.has(x.id) && x.type === CATEGORY && x.name === cat.name && !now.channels.some((y) => y.id === x.id)));
          if (!c) continue;
          used.add(c.id);
          job.cats[ci] = c.id;
          await step(cat.name);
        }
        for (const [i, ch] of cat.ch.entries()) {
          const k = `${ci}.${i}`;
          if (job.chans[k]) continue;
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
      job.config = await connect(gid, t, job);
      job.status = 'done';
      job.step = null;
      await summary(client, gid, `🧩 Plantilla montada: ${t.name}`, `${Object.keys(job.roles).length} roles, ${Object.keys(job.cats).length} categorías y ${Object.keys(job.chans).length} canales.`, job.by);
    } catch (err) {
      if (err !== STOP) { await saveJob(gid, job); throw err; }
    }
    await saveJob(gid, job);
    return job;
  } finally {
    await db.kvDel(lockKey(gid)).catch(() => {});
  }
}

/** Rellena los ajustes de ASTRIX que estaban vacíos. Devuelve lo que ha puesto, para poder deshacerlo. */
async function connect(gid, t, job) {
  const { loadConfig, patchModule } = require('../../config');
  const cfg = await loadConfig(gid);
  const byUse = new Map(t.cats.flatMap((c, ci) => c.ch.map((x, i) => [x.use, job.chans[`${ci}.${i}`]])));
  const own = (keys) => keys.map((k) => job.roles[k]).filter((id) => id && job.own.includes(id));
  const want = { ...Object.fromEntries(Object.keys(USE).map((path) => [path, byUse.get(path)])), 'general.adminRoles': own(job.high || []), 'general.staffRoles': own(['mod', 'soporte']) };
  const mods = {};
  for (const [path, value] of Object.entries(want)) {
    const [m, f] = path.split('.');
    const cur = cfg[m]?.[f];
    if (!cfg[m] || (Array.isArray(cur) ? cur.length : cur) || !(Array.isArray(value) ? value.length : value)) continue;
    (mods[m] = mods[m] || {})[f] = value;
  }
  if (mods.logs && !cfg.logs.enabled) mods.logs.enabled = true; // vienen apagados: sin esto el canal nuevo se quedaría vacío
  for (const [m, partial] of Object.entries(mods)) await patchModule(gid, m, partial);
  return mods;
}

async function disconnect(gid, mods) {
  const { loadConfig, patchModule } = require('../../config');
  const cfg = await loadConfig(gid);
  for (const [m, partial] of Object.entries(mods || {})) {
    const back = {};
    for (const [f, v] of Object.entries(partial)) if (JSON.stringify(cfg[m]?.[f]) === JSON.stringify(v)) back[f] = Array.isArray(v) ? [] : v === true ? false : null;
    if (Object.keys(back).length) await patchModule(gid, m, back);
  }
}

/** Borra SOLO lo que creó la plantilla. Igual que build: si falta algo, se llama otra vez. */
async function undo(client, gid, { by = null, ms = 40_000, onStep = null, okBots = false } = {}) {
  const until = Date.now() + ms;
  if (!(await getJob(gid))) throw new Error('No hay ninguna plantilla que deshacer.');
  if (!(await db.lock(lockKey(gid), ms + 20_000))) throw new Error('Ya se está montando o deshaciendo. Espera unos segundos.');
  try {
    const job = await getJob(gid);
    if (!job) throw new Error('No hay ninguna plantilla que deshacer.');
    if (job.status !== 'undoing') checkRivals(await rivals(client, gid), okBots);
    if (job.status !== 'undoing') { job.status = 'undoing'; job.failed = []; await disconnect(gid, job.config); job.config = null; }
    job.wait = 0;
    await saveJob(gid, job);
    const rest = restFor(client);
    const reason = `${REASON} deshecha${by ? ` (${by})` : ''}`;
    const left = [
      ...Object.entries(job.chans).map(([k, v]) => ['chans', k, Routes.channel(v)]),
      ...Object.entries(job.cats).map(([k, v]) => ['cats', k, Routes.channel(v)]),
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

function preview(interaction, t) {
  const s = sizes(t);
  const full = t.cats.map((c) => `**${c.name}**${c.see ? ' · privada' : ''}\n${c.ch.map((x) => (x.type === 2 ? x.name : `\`${x.name}\``)).join(' ')}`);
  const tree = full.filter((x, i) => full.slice(0, i + 1).join('\n').length < 2900); // el mensaje tiene un máximo
  if (tree.length < full.length) tree.push(`-# …y ${full.length - tree.length} categorías más`);
  return message(interaction, {
    title: `${t.icon} ${t.name}`,
    head: [['cian', `▌ ${s.cats} CATEGORÍAS ▸ ${s.channels} CANALES ▸ ${s.roles} ROLES`], ['amarillo', '▌ TODAVÍA NO SE HA CREADO NADA']],
    lines: [t.desc, '', ...tree, '', `**Roles:** ${t.roles.map((r) => r.name).join(' · ').slice(0, 700)}`, '', '➕ Se añade a lo que ya tienes. No se borra nada.'],
    scene: t.scene, color: t.color, sub: [t.name, `${s.channels} canales y ${s.roles} roles listos para usar`], pills: [[`${s.cats} CATEGORÍAS`, t.color], [`${s.channels} CANALES`, t.color], [`${s.roles} ROLES`, t.color]],
    components: [row(btn(`go:${t.id}`, 'Montar en mi servidor', '🚀', 3), btn('home', 'Ver otras', '↩️'))],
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
      j.noPerms.length ? `\n⚠️ Sin todos sus permisos, porque ASTRIX no los tiene: ${j.noPerms.join(', ')}.` : null,
      j.failed.length ? `\n❌ No se ha podido crear: ${j.failed.join(' · ')}` : null],
    scene: t.scene, color: t.color, sub: ['Servidor montado', `Plantilla ${t.name}`], pills: [[`${j.channels} CANALES`, '#22C55E'], [`${j.roles} ROLES`, '#22C55E']],
    components: [row(btn('undo', 'Deshacer', '↩️'))],
  });
}

const paused = (interaction, j) => message(interaction, {
  title: '⏸️ Falta un poco',
  head: [['amarillo', j.status === 'undoing' ? `▌ QUEDAN POR BORRAR ▸ ${j.done}` : `▌ ${bar(j.done, j.total)} ${j.done} DE ${j.total}`]],
  lines: [j.wait ? `Discord pide esperar **${j.wait > 90 ? `${Math.ceil(j.wait / 60)} min` : `${j.wait} s`}** antes de seguir. No se ha perdido nada.` : 'Discord va por tandas. No se ha perdido nada: pulsa para seguir donde iba.'],
  components: [row(j.status === 'undoing' ? btn('undook', 'Seguir deshaciendo', '▶️', 3) : btn('more', 'Seguir', '▶️', 3), j.status === 'undoing' ? null : btn('undo', 'Deshacer', '↩️'))],
});

const RIVALS = (names) => `⚠️ **Ojo con estos bots: ${names.join(', ')}**\nPueden tomar tantos cambios seguidos por un ataque y banear a ASTRIX, algunos en todos sus servidores a la vez. Ponlo en su **lista blanca** o quítalos antes de seguir.`;

/** Si hay otros bots que pueden banear a ASTRIX, avisa antes de empezar. */
async function start(interaction, id) {
  const names = await rivals(interaction.client, interaction.guildId).catch(() => []);
  if (!names.length) return run(interaction, false, id);
  return interaction.editReply(await message(interaction, {
    title: '🛑 Antes de montar', head: [['amarillo', '▌ TODAVÍA NO SE HA CREADO NADA']], lines: [RIVALS(names)],
    components: [row(btn(`gook:${id}`, 'Ya está en su lista blanca', '✅', 3), btn('home', 'Volver', '↩️'))],
  }));
}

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
  const opts = { by: interaction.user.username, ms: 42_000, onStep, okBots: true }; // el aviso ya ha salido antes del botón
  let out;
  try {
    const j = undoing ? await undo(interaction.client, gid, opts) : await build(interaction.client, gid, { ...opts, id });
    if (j.status === 'undone') {
      out = await message(interaction, { title: '↩️ Plantilla deshecha', lines: ['He borrado los canales y roles que había creado. Lo tuyo sigue igual.', j.failed.length ? `❌ Sin poder borrar: ${j.failed.length} (${j.failed[0]})` : null], components: [row(btn('home', 'Ver plantillas', '🧩'))] });
    } else out = await (j.status === 'done' ? finished : paused)(interaction, publicJob(j));
  } catch (err) {
    out = await message(interaction, { title: '❌ No se ha podido', lines: [err.message], components: [row(btn('home', 'Volver', '↩️'))] });
  }
  await sending;
  return interaction.editReply(out).catch((e) => console.error('[plantilla] mensaje', e?.message || e)); // al deshacer puede haberse borrado este canal
}

const DENY = '🔒 Solo el dueño del servidor, las personas de confianza y quien tenga Administrador pueden usar las plantillas.';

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
    if (action === 'go') return start(interaction, args[0]);
    if (action === 'gook') return run(interaction, false, args[0]);
    if (action === 'more') return run(interaction, false);
    if (action === 'undook') return run(interaction, true);
    if (action === 'undo') {
      const j = publicJob(await getJob(interaction.guildId));
      if (!j) return interaction.editReply(await home(interaction));
      const names = await rivals(interaction.client, interaction.guildId).catch(() => []);
      return interaction.editReply(await message(interaction, {
        title: `↩️ ¿Deshacer ${j.icon} ${j.name}?`,
        lines: [`Se borran los **${j.channels} canales**, **${j.cats} categorías** y los roles que creó la plantilla.`, '', '⚠️ También se pierden los **mensajes** que se hayan escrito en esos canales.', '✅ Lo que tenías de antes no se toca.', names.length ? `\n${RIVALS(names)}` : null],
        components: [row(btn('undook', 'Sí, deshacer', '🗑️', 4), btn('home', 'No, dejarlo', '↩️'))],
      }));
    }
    return interaction.editReply(await home(interaction));
  },
};

module.exports = { rivals, rivalsIn, checkRivals, lockKey, live, botPerms, restFor, waitOf, errText, list, customize, resolve, find, getJob, publicJob, build, undo, command, components, REASON, TEMPLATES, sizes };
