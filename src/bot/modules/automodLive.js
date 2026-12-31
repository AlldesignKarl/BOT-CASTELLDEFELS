/**
 * Automoderación propia: ASTRIX lee cada mensaje, lo borra y castiga él mismo, sin reglas de AutoMod en Discord.
 *  - Bot 24 h: al instante, con cada mensaje nuevo o editado (`onMessage`, `onEdit`).
 *  - Sin el bot 24 h: en la revisión de cada minuto (modWatch → `scan`).
 * Las reglas de Discord (automod.js) son un refuerzo opcional: lo que ellas paran no llega aquí, así que nada cuenta
 * dos veces. Los mensajes no se guardan: del flood solo queda una huella de cada uno durante 2 minutos.
 */
const crypto = require('crypto');
const { Routes, PermissionFlagsBits: P } = require('discord.js');
const db = require('../../database');
const automod = require('./automod');
const logs = require('./logs');

const MOD_BITS = P.Administrator | P.ManageGuild | P.ManageMessages | P.BanMembers | P.KickMembers | P.ModerateMembers;
const REASON = 'Automoderación';
const LABELS = { insultos: 'Insulto', palabras: 'Palabra prohibida', enlaces: 'Enlace', invitacion: 'Invitación a otro servidor', menciones: 'Demasiadas menciones', spam: 'Spam', flood: 'Flood' };
const stats = { content: null, seen: 0, hits: 0, deleted: 0, failed: 0 };

// ───────────────────────── Listas propias ─────────────────────────
// Discord no deja leer las suyas, así que ASTRIX trae estas. «*» = cualquier final o principio de palabra.
const LISTS = {
  presetSlurs: ['nigger*', 'nigga*', 'faggot*', 'tranny', 'trannies', 'spic', 'spics', 'chink', 'chinks', 'wetback*', 'retards', 'kill your self', 'kill yourself', 'go kill yourself',
    'heil hitler', 'sieg heil', 'gas the jews', 'white power', 'negrata*', 'sudaca*', 'moro de mierda', 'moros de mierda', 'negro de mierda', 'negros de mierda', 'gitano de mierda', 'gitanos de mierda',
    'judio de mierda', 'judios de mierda', 'puto negro', 'putos negros', 'puto moro', 'putos moros', 'maricon*', 'travelo', 'travelos', 'bollera*', 'matate', 'ojala te mueras', 'ojala te violen', 'te voy a violar', 'viva hitler', 'arriba hitler'],
  presetSexual: ['porn', 'porno*', 'pornhub', 'xvideos', 'xnxx', 'xhamster', 'redtube', 'youporn', 'brazzers', 'onlyfans', 'hentai', 'rule34', 'nudes', 'send nudes', 'pack sexual', 'blowjob*', 'handjob*', 'cumshot*', 'creampie*', 'gangbang*',
    'deepthroat', 'milf', 'milfs', 'dildo*', 'masturb*', 'follar', 'follarte', 'follame', 'follamos', 'mamada', 'mamadas', 'chupamela', 'chupame la polla', 'chupame el pene', 'pollon', 'corrida en la cara', 'sexo anal', 'sexo oral', 'child porn', 'pedofil*', 'zoofil*'],
  presetProfanity: ['mierda*', 'joder', 'jodete', 'coño', 'coños', 'cojones', 'hostia puta', 'gilipoll*', 'capull*', 'comemierda*', 'pendej*', 'culero*', 'verga', 'vete a la mierda', 'que te jodan', 'que te follen', 'polla', 'pollas', 'tocapelotas', 'soplapollas',
    'fuck*', 'shit', 'shitty', 'bullshit', 'asshole*', 'dickhead*', 'cunt*', 'wanker*', 'bastard*', 'motherfuck*'],
};

// ───────────────────────── Texto ─────────────────────────
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i' };
const TWINS = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', ո: 'n', ο: 'o', α: 'a', ε: 'e', ρ: 'p', τ: 't', υ: 'u', ι: 'i', κ: 'k', ν: 'v' };
const HIDDEN = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;

/** Minúsculas, sin acentos (la ñ se queda: «coño» no es «cono»), sin letras disfrazadas ni caracteres invisibles. */
const plain = (s) => String(s || '').replace(HIDDEN, '').toLowerCase().normalize('NFC').replaceAll('ñ', '\u0001').normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replaceAll('\u0001', 'ñ').replace(/[аеорсухіѕոοαερτυικν]/g, (c) => TWINS[c] || c);
const words = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const URL_RE = /https?:\/\/[^\s<>]+/gi;

/** Las formas de leer un mensaje: tal cual y deshaciendo los trucos («g1lip0llas», «puuuuta», «p u t a»). */
function readings(text) {
  const base = plain(String(text).slice(0, 4000).replace(/<(?:@[!&]?|#|a?:\w+:)\d+>|<t:\d+(?::\w)?>|<id:\w+>/g, ' '));
  const out = new Set([words(base)]);
  const noUrl = base.replace(URL_RE, ' ');
  const leet = noUrl.replace(/\S+/g, (w) => (/\p{L}/u.test(w) && /[0134578@$!|]/.test(w) ? w.replace(/[!?.,;:]+$/, '').replace(/[0134578@$!|]/g, (c) => LEET[c]) : w));
  for (const v of [noUrl, leet]) {
    const w = words(v);
    out.add(w);
    if (/(\p{L})\1\1/u.test(w)) { out.add(w.replace(/(\p{L})\1{2,}/gu, '$1')); out.add(w.replace(/(\p{L})\1{2,}/gu, '$1$1')); }
    if (/(?:^| )\p{L}(?: \p{L}){2,}(?= |$)/u.test(w)) out.add(w.replace(/(^| )(\p{L}(?: \p{L}){2,})(?= |$)/gu, (_, a, b) => a + b.replaceAll(' ', '')));
  }
  out.delete('');
  return [...out];
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Una lista del panel → un solo patrón. Las que llevan símbolos raros (un emoji) se buscan tal cual. */
function matcher(list) {
  const parts = new Set();
  const raw = [];
  for (const item of list || []) {
    const t = plain(item).trim();
    const start = t.startsWith('*');
    const end = t.endsWith('*');
    const core = t.replace(/^\*+|\*+$/g, '');
    if (!core) continue;
    const w = words(core);
    if (!w || /[^\p{L}\p{N}\s.,;:'’"`´\-_*/!?¡¿()]/u.test(core)) { raw.push(core); continue; }
    if (w.length < 2 && (start || end)) continue; // «a*» taparía medio idioma
    parts.add(`${start ? '' : '(?<![\\p{L}\\p{N}])'}${esc(w)}${end ? '' : '(?![\\p{L}\\p{N}])'}`);
  }
  const re = parts.size ? new RegExp([...parts].join('|'), 'u') : null;
  return { empty: !re && !raw.length, re, raw };
}

const compiled = new WeakMap(); // ajustes → patrones (se rehacen solos al cambiar los ajustes)
function rules(a) {
  let r = compiled.get(a);
  if (r) return r;
  const lists = Object.keys(LISTS).filter((k) => a[k]).flatMap((k) => LISTS[k]);
  const allow = matcher(a.allowWords);
  r = {
    insults: a.insults ? matcher([...(a.insultWords || []), ...lists]) : { empty: true },
    banned: a.insults ? matcher(a.blockedWords) : { empty: true },
    allow: allow.re ? new RegExp(allow.re.source, 'gu') : null,
    allowRaw: allow.raw,
    links: (a.allowedLinks || []).map(tidyLink).filter(Boolean),
  };
  compiled.set(a, r);
  return r;
}

function findWord(m, texts, rawText) {
  if (m.empty) return null;
  for (const t of m.re ? texts : []) { const x = m.re.exec(t); if (x) return x[0].trim(); }
  return m.raw.find((w) => rawText.includes(w)) || null;
}

// ───────────────────────── Enlaces ─────────────────────────
const INVITE = /(?:(?:https?:\/\/)?(?:www\.|ptb\.|canary\.)?discord(?:app)?\s*\.\s*com\s*\/\s*invite|(?:https?:\/\/)?(?:www\.)?discord\s*\.\s*(?:gg|io|me|li)|(?:https?:\/\/)?(?:dsc|invite)\.gg|(?<![\w.])\.gg)\s*\/\s*(?:invite\/)?([\w-]{2,64})/gi;

/** «https://www.Roblox.com/juego/» → «roblox.com/juego»; las invitaciones, siempre «discord.gg/código». */
function tidyLink(s) {
  const t = String(s || '').trim().toLowerCase().replace(/^\*\.?/, '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[)>\].,;!?*_~|]+$/, '').replace(/\/+$/, '');
  return t.replace(/^(?:(?:ptb\.|canary\.)?discord(?:app)?\.com\/invite|discord\.(?:io|me|li))\//, 'discord.gg/');
}
function allowedLink(link, list) {
  const host = link.split(/[/?#:]/)[0].split('@').at(-1);
  return list.some((ok) => (ok.includes('/') ? link === ok || ['/', '?', '#', '&'].some((c) => link.startsWith(ok + c)) : host === ok || host.endsWith(`.${ok}`) || (!ok.includes('.') && host.split('.').includes(ok))));
}

// ───────────────────────── Un mensaje ─────────────────────────
/** ¿Qué tiene de malo este mensaje? { kind, label, why, codes? } o null. No toca Discord ni mira quién lo escribe. */
function check(text, a, { mentions = null, gid = null } = {}) {
  const r = rules(a);
  const raw = String(text || '');
  if (raw && a.insults && !(r.insults.empty && r.banned.empty)) {
    let texts = readings(raw);
    let low = plain(raw);
    if (r.allow) texts = texts.map((t) => t.replace(r.allow, ' '));
    for (const w of r.allowRaw) low = low.replaceAll(w, ' ');
    let w = findWord(r.insults, texts, low);
    if (w) return { kind: 'insultos', label: LABELS.insultos, why: `«${w}»` };
    w = findWord(r.banned, texts, low);
    if (w) return { kind: 'palabras', label: LABELS.palabras, why: `«${w}»` };
  }
  if (raw && (a.invites || a.links)) {
    const clear = raw.replace(HIDDEN, '');
    if (a.invites) {
      const codes = [...clear.matchAll(INVITE)].map((m) => m[1]).filter((c) => !allowedLink(`discord.gg/${c.toLowerCase()}`, r.links));
      if (codes.length) return { kind: 'enlaces', label: LABELS.invitacion, why: `discord.gg/${codes[0]}`, codes: [...new Set(codes)].slice(0, 3) };
    }
    if (a.links) {
      const bad = (clear.match(URL_RE) || []).map(tidyLink).find((l) => !allowedLink(l, r.links) && !(gid && new RegExp(`^(?:ptb\\.|canary\\.)?discord(?:app)?\\.com/channels/${gid}(?:/|$)`).test(l)));
      if (bad) return { kind: 'enlaces', label: LABELS.enlaces, why: bad.slice(0, 80) };
    }
  }
  const n = mentions ?? countMentions(raw).length;
  if (a.mentionLimit > 0 && n > a.mentionLimit) return { kind: 'menciones', label: LABELS.menciones, why: `${n} menciones en un mensaje (máximo ${a.mentionLimit})` };
  const s = a.spam && raw ? spamOf(raw) : null;
  return s ? { kind: 'spam', label: LABELS.spam, why: s } : null;
}

const countMentions = (text) => [...new Set([...String(text || '').matchAll(/<@[!&]?(\d+)>/g)].map((m) => m[1]))];

/** Mensajes hechos para molestar. Con margen: las fichas largas de rol y los separadores no cuentan. */
function spamOf(text) {
  if (/([\p{L}\p{N}!?])\1{39,}/u.test(text)) return 'la misma letra muchísimas veces';
  if (/\n(?:[^\S\n]*\n){14,}/.test(text)) return 'un montón de líneas vacías';
  if ((text.match(/[\u0300-\u036f]/g) || []).length >= 40 && (text.normalize('NFC').match(/[\u0300-\u036f]/g) || []).length >= 40) return 'texto deformado';
  const emojis = (text.match(/<a?:\w+:\d+>|\p{Extended_Pictographic}/gu) || []).length;
  if (emojis >= 30) return `${emojis} emojis en un mensaje`;
  const w = words(plain(text)).split(' ').filter((x) => /\p{L}/u.test(x));
  if (w.length >= 20 && new Set(w).size / w.length <= 0.15) return 'lo mismo repetido muchas veces';
  return null;
}

// ───────────────────────── Quién ─────────────────────────
/** roles: ids o null si no se saben. rolePerms(id) → permisos de ese rol. */
function exempt(cfg, { uid, roles, ownerId, rolePerms }) {
  const a = cfg.automod;
  if (roles?.some((r) => (a.exemptRoles || []).includes(r))) return true;
  if (!a.exemptStaff) return false;
  if (uid === ownerId || (cfg.security?.trustedUsers || []).includes(uid)) return true;
  if (!roles) return false;
  const staff = [...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])];
  return roles.some((r) => staff.includes(r) || (BigInt(rolePerms?.(r) ?? 0) & MOD_BITS) !== 0n);
}
const exemptIn = (cfg, guild, uid, roles) => exempt(cfg, { uid, roles, ownerId: guild?.ownerId, rolePerms: (r) => guild?.roles?.cache?.get(r)?.permissions?.bitfield });

// ───────────────────────── Flood ─────────────────────────
const RECENT_MS = 120_000;
const recent = new Map(); // servidor:persona → { list: [{ id, channelId, t, content (huella), n }], hot }
let sweepAt = 0;

function remember(x, now) {
  if (now - sweepAt > 30_000) {
    sweepAt = now;
    for (const [k, r] of recent) if (r.hot < now && now - (r.list.at(-1)?.t || 0) > RECENT_MS) recent.delete(k);
  }
  const key = `${x.gid}:${x.uid}`;
  let r = recent.get(key);
  if (!r) recent.set(key, r = { list: [], hot: 0 });
  const t = automod.norm(x.text);
  r.list = r.list.filter((m) => now - m.t < RECENT_MS).slice(-40);
  r.list.push({ id: x.id, channelId: x.ch, t: x.t, content: t.length < 2 ? '' : crypto.createHash('sha1').update(t).digest('base64url').slice(0, 14), long: t.length >= 15, n: countMentions(x.text).length });
  return r;
}

/** Flood, el mismo texto por varios canales o menciones repartidas en varios mensajes. */
function pattern(list, a, now) {
  const f = a.flood ? automod.detectFlood(list, a) : null;
  if (f) return { kind: 'flood', label: LABELS.flood, why: f.detail, msgs: f.msgs };
  const last = list.at(-1);
  if (a.spam && last?.content && last.long) {
    const same = list.filter((m) => m.content === last.content && now - m.t < 60_000);
    if (new Set(same.map((m) => m.channelId)).size >= 3) return { kind: 'spam', label: LABELS.spam, why: 'el mismo mensaje en 3 canales', msgs: same };
  }
  if (a.mentionRaid && a.mentionLimit > 0 && last?.n) {
    const near = list.filter((m) => m.n && now - m.t < 30_000);
    const n = near.reduce((t, m) => t + m.n, 0);
    if (near.length >= 3 && n > Math.max(10, a.mentionLimit * 2)) return { kind: 'menciones', label: LABELS.menciones, why: `${n} menciones en ${near.length} mensajes seguidos`, msgs: near };
  }
  return null;
}

// ───────────────────────── Colas: si llegan muchos a la vez, van juntos ─────────────────────────
function batcher(run) {
  const lanes = new Map();
  return (key, item) => new Promise((resolve) => {
    let l = lanes.get(key);
    if (!l) lanes.set(key, l = { wait: [], busy: false });
    l.wait.push({ item, resolve });
    if (l.busy) return;
    l.busy = true;
    (async () => {
      while (l.wait.length) {
        const now = l.wait.splice(0);
        const res = await run(key, now.map((w) => w.item)).catch((e) => { console.error('[automoderación]', e?.message || e); return null; });
        now.forEach((w, i) => w.resolve(Array.isArray(res) ? res[i] : null));
      }
      lanes.delete(key);
    })();
  });
}

/** Un bot, unas colas. */
const queues = new WeakMap();
function queuesOf(client) {
  let q = queues.get(client);
  if (q) return q;
  q = {
    // Borrar: de uno en uno si es uno solo, en bloque si se han juntado varios. Devuelve true, o el motivo si no se pudo
    del: batcher(async (ch, ids) => {
      const done = new Map();
      const one = async (id) => done.set(id, await client.rest.delete(Routes.channelMessage(ch, id), { reason: REASON }).then(() => true, (e) => e?.status === 404 || reasonOf(e)));
      const uniq = [...new Set(ids)];
      for (let i = 0; i < uniq.length; i += 100) {
        const part = uniq.slice(i, i + 100);
        if (part.length === 1) { await one(part[0]); continue; }
        try {
          await client.rest.post(Routes.channelBulkDelete(ch), { body: { messages: part }, reason: REASON });
          part.forEach((id) => done.set(id, true));
        } catch (e) {
          if (e?.status === 403) part.forEach((id) => done.set(id, reasonOf(e)));
          else for (const id of part) await one(id);
        }
      }
      return ids.map((id) => done.get(id));
    }),
    strike: batcher(async (gid, list) => {
      const res = await automod.addStrikes(client, gid, list.map((x) => x.strike), { getGuild: list[0].getGuild });
      return list.map((x) => res.find((r) => r.userId === x.strike.userId) || null);
    }),
    // Avisos: hasta 10 por mensaje; en un ataque grande se resumen, para no llenar el canal
    post: batcher(async (ch, embeds) => {
      const show = embeds.slice(0, 20);
      if (embeds.length > show.length) show[19] = logs.card({ color: logs.COLORS.automod, title: '🛡️ Muchos mensajes bloqueados a la vez', lines: [`He bloqueado **${embeds.length - 19}** mensajes más. Los resumo para no llenar este canal.`] });
      for (let i = 0; i < show.length; i += 10) await client.rest.post(Routes.channelMessages(ch), { body: { embeds: show.slice(i, i + 10), allowed_mentions: { parse: [] } } });
      if (embeds.length > 5) await new Promise((r) => { setTimeout(r, 1500); });
    }),
  };
  queues.set(client, q);
  return q;
}
const reasonOf = (e) => (e?.status === 403 || [50001, 50013].includes(e?.code) ? 'permiso' : 'error');

// ───────────────────────── Actuar ─────────────────────────
const mine = new Map(); // código de invitación → servidor al que lleva
async function onlyOwnInvites(client, gid, codes) {
  for (const c of codes) {
    if (!mine.has(c)) {
      const inv = await Promise.race([client.rest.get(Routes.invite(c)).then((x) => x?.guild?.id || '-', (e) => (e?.status === 404 ? '-' : null)), new Promise((r) => { setTimeout(r, 1500, null); })]);
      if (inv === null) return false;
      if (mine.size > 500) mine.clear();
      mine.set(c, inv);
    }
    if (mine.get(c) !== gid) return false;
  }
  return true;
}

const told = new Map(); // servidor:persona y canal → último aviso en el canal
/** El aviso a quien lo escribió: en el propio canal y se borra solo a los 8 segundos. */
async function tell(client, x, cfg) {
  const a = cfg.automod;
  const now = Date.now();
  if (told.size > 2000) told.clear();
  if (a.tellUser === false || !a.blockMessage || now - (told.get(`${x.gid}:${x.uid}`) || 0) < 15_000 || now - (told.get(x.ch) || 0) < 3000) return;
  told.set(`${x.gid}:${x.uid}`, now);
  told.set(x.ch, now);
  const server = cfg.general.serverName || client.guilds?.cache?.get(x.gid)?.name || 'el servidor';
  const m = await client.rest.post(Routes.channelMessages(x.ch), { body: { content: `<@${x.uid}> ${String(a.blockMessage).replaceAll('{server}', server)}`.slice(0, 400), allowed_mentions: { users: [x.uid] } } }).catch(() => null);
  if (m?.id) setTimeout(() => queuesOf(client).del(x.ch, m.id), 8000).unref?.();
}

const quote = (s) => { const t = String(s || '').replaceAll('```', "'''").trim(); return t ? `\`\`\`\n${t.length > 700 ? `${t.slice(0, 700)}…` : t}\n\`\`\`` : null; };
const mins = (n) => (n % 1440 === 0 ? `${n / 1440} d` : n % 60 === 0 ? `${n / 60} h` : `${n} min`);

/** Borra, aísla, apunta la infracción (y castiga si toca) y avisa. */
async function act(client, x, hit, cfg, { getGuild, live = true, first = true }) {
  const a = cfg.automod;
  const q = queuesOf(client);
  stats.hits++;
  const flood = hit.msgs || null;
  const remove = !(hit.kind === 'flood' && a.floodDelete === false);
  const min = Math.min(40_320, Number({ insultos: a.insultTimeout, palabras: a.insultTimeout, menciones: a.mentionTimeout }[hit.kind]) || 0);
  const quiet = (body) => client.rest.patch(Routes.guildMember(x.gid, x.uid), { body, reason: `${REASON}: ${hit.label.toLowerCase()}`.slice(0, 200) });
  const until = () => new Date(Date.now() + min * 60_000).toISOString();
  const [gone, muted] = await Promise.all([
    remove ? Promise.all((flood || [{ id: x.id, channelId: x.ch }]).map((m) => q.del(m.channelId, m.id))) : [],
    min ? quiet({ communication_disabled_until: until() }).then(() => true, reasonOf) : null,
  ]);
  if (!(await first)) return null;
  if (live && remove && gone.some((g) => g === true)) tell(client, x, cfg).catch(() => {});
  const n = gone.filter((g) => g === true).length;
  if (n) stats.deleted += n; else if (remove) stats.failed++;
  const res = a.punish ? await q.strike(x.gid, { strike: { userId: x.uid, kind: hit.kind, detail: hit.why }, getGuild }) : null;
  // Si el castigo por acumular es un aislamiento más corto que el de ahora, vale el más largo
  if (muted === true && res?.applied?.action === 'timeout') {
    const m = await client.rest.get(Routes.guildMember(x.gid, x.uid)).catch(() => null);
    if (m && Date.parse(m.communication_disabled_until || 0) < Date.now() + (min - 1) * 60_000) await quiet({ communication_disabled_until: until() }).catch(() => {});
  }
  const embed = logs.card({
    color: logs.COLORS.automod,
    title: `🛡️ ${n || !remove ? 'Bloqueado' : 'No he podido borrarlo'} · ${hit.label}`,
    lines: [
      `**Quién:** <@${x.uid}> · **Dónde:** <#${x.ch}>${x.edited ? ' · mensaje editado' : ''}`,
      `**Por qué:** ${hit.why}`,
      quote(x.text),
      !remove ? null : n ? `🗑️ ${flood && n > 1 ? `Borrados **${n}** mensajes` : 'Mensaje borrado'}` : `⚠️ ${gone.includes('permiso') ? 'Me falta el permiso «Gestionar mensajes» en ese canal' : 'Discord ha fallado al borrarlo'}: bórralo tú.`,
      min ? (muted === true ? `🔇 Aislado ${mins(min)}` : `⚠️ No he podido aislarlo${muted === 'permiso' ? ': me falta «Aislar miembros» o su rol está por encima del mío' : ''}.`) : null,
      res ? `📌 Infracciones: **${res.count}** en ${a.windowHours || 24} h${res.applied ? ` · ⚖️ ${res.applied.label}` : ''}` : null,
    ],
    footer: `ID ${x.uid}`,
  });
  const to = new Set([a.alertChannel, logs.wants(cfg, 'automod') ? logs.destination(cfg, 'automod') : null].filter(Boolean));
  const sent = Promise.all([...to].map((ch) => q.post(ch, embed)));
  return { kind: hit.kind, deleted: n, applied: res?.applied || null, sent };
}

const where = (cfg, chans) => chans.some((c) => c && (cfg.automod.exemptChannels || []).includes(c));

/** Revisa un mensaje entero. x: { id, gid, ch, chans, uid, roles(), text, t, edited, mentions } */
async function look(client, x, cfg, guild, opts) {
  const a = cfg.automod;
  if (where(cfg, x.chans)) return null;
  stats.seen++;
  if (x.text) stats.content = true;
  let hit = check(x.text, a, { mentions: x.text ? null : x.mentions, gid: x.gid });
  let roles;
  const free = async () => exemptIn(cfg, guild, x.uid, roles ??= await x.roles());
  if (!hit && !x.edited && (a.flood || a.spam || a.mentionRaid)) {
    const now = x.t; // la hora de Discord: la del alojamiento puede ir adelantada o atrasada
    const r = remember(x, now);
    if (r.hot > now) { // sigue el mismo flood: fuera también, sin contar otra infracción
      if (a.floodDelete !== false && !(await free())) { await queuesOf(client).del(x.ch, x.id); return { kind: 'flood', more: true }; }
      return null;
    }
    hit = pattern(r.list, a, now);
    if (hit) { r.list = []; if (!(await free())) r.hot = now + 6000; }
  }
  if (!hit || await free()) return null;
  if (hit.codes && await onlyOwnInvites(client, x.gid, hit.codes)) return null;
  // Si la web y el bot 24 h se cruzan (al arrancar uno), solo castiga el primero. Al instante no se espera para borrar
  const first = db.lock(`am:msg:${x.gid}:${hit.msgs?.[0]?.id || x.id}${x.edited ? `:${x.edited}` : ''}`, 3_600_000).catch(() => true);
  if (!opts.live && !(await first)) return null;
  return act(client, x, hit, cfg, { ...opts, first });
}

const extra = (snaps, poll) => [...(snaps || []).map((s) => s?.message?.content ?? s?.content), poll?.question?.text, ...(poll?.answers?.values?.() || []).map((q) => q?.text ?? q?.poll_media?.text)].filter(Boolean);
const PEOPLE = new Set([0, 19]); // mensaje normal y respuesta

/** Mensaje nuevo (bot 24 h). */
async function onMessage(client, msg, cfg) {
  if (!cfg.automod?.enabled || !msg.author || msg.author.bot || msg.webhookId || !PEOPLE.has(msg.type)) return null;
  const c = msg.channel;
  return look(client, {
    id: msg.id, gid: msg.guildId, ch: msg.channelId, chans: [msg.channelId, c?.parentId, c?.parent?.parentId], uid: msg.author.id,
    roles: async () => (msg.member ? [...msg.member.roles.cache.keys()] : null),
    text: [msg.content, ...extra(msg.messageSnapshots?.size ? [...msg.messageSnapshots.values()] : null, msg.poll)].filter(Boolean).join('\n'),
    mentions: (msg.mentions?.users?.size || 0) + (msg.mentions?.roles?.size || 0), t: msg.createdTimestamp,
  }, cfg, msg.guild, { live: true, getGuild: async (id) => client.guilds.cache.get(id) || null });
}

/** Mensaje editado (bot 24 h), tal como lo manda Discord: escribir algo normal y cambiarlo después no sirve. */
async function onEdit(client, d, loadCfg) {
  if (!d?.guild_id || !d.edited_timestamp || !d.author || d.author.bot || d.webhook_id || !PEOPLE.has(d.type ?? 0) || !d.content) return null;
  if (Date.now() - Date.parse(d.edited_timestamp) > 600_000) return null; // Discord avisa también cuando solo carga una vista previa
  const cfg = await loadCfg(d.guild_id);
  if (!cfg.automod?.enabled) return null;
  const c = client.channels.cache.get(d.channel_id);
  return look(client, {
    id: d.id, gid: d.guild_id, ch: d.channel_id, chans: [d.channel_id, c?.parentId, c?.parent?.parentId], uid: d.author.id, roles: async () => d.member?.roles || null,
    text: d.content, t: Date.now(), edited: Date.parse(d.edited_timestamp),
  }, cfg, client.guilds.cache.get(d.guild_id), { live: true, getGuild: async (id) => client.guilds.cache.get(id) || null });
}

/** Mensajes leídos en la revisión de cada minuto (cuando el bot 24 h está apagado). Devuelve cuántos ha bloqueado. */
async function scan(client, cfg, gid, msgs, { memberRoles, getGuild, parentOf }) {
  let guild;
  const loadGuild = async () => { if (guild === undefined) guild = await getGuild?.(gid).catch(() => null) || null; return guild; };
  let hits = 0;
  let punished = 0;
  const sent = [];
  for (const m of [...msgs].sort((x, y) => (BigInt(x.id) < BigInt(y.id) ? -1 : 1))) {
    if (!m.author || m.author.bot || m.webhook_id || !PEOPLE.has(m.type ?? 0)) continue;
    const parent = parentOf?.get(m.channel_id);
    const x = {
      id: m.id, gid, ch: m.channel_id, chans: [m.channel_id, parent, parentOf?.get(parent)], uid: m.author.id, roles: async () => { await loadGuild(); return memberRoles(m.author.id); },
      text: [m.content, ...extra(m.message_snapshots, m.poll)].filter(Boolean).join('\n'), mentions: (m.mentions || []).length + (m.mention_roles || []).length, t: Date.parse(m.timestamp) || logs.snowflakeTime(m.id),
    };
    // El dueño hace falta para saber si se libra: con «look» ya se ha cargado en roles()
    const r = await look(client, x, cfg, { get ownerId() { return guild?.ownerId; }, get roles() { return guild?.roles; } }, { live: false, getGuild });
    if (r && !r.more) hits++;
    if (r?.applied) punished++;
    if (r?.sent) sent.push(r.sent);
  }
  await Promise.all(sent); // en Vercel, lo que no se espera se puede quedar sin mandar
  return { hits, punished };
}

/** «Probar un mensaje» del panel: qué haría ASTRIX, y si a quien lo prueba le afectaría. */
function dryRun(text, cfg, { uid, roles, guild }) {
  const a = cfg.automod;
  const hit = check(String(text || '').slice(0, 2000), a, { gid: guild?.id });
  return { hit: hit && { kind: hit.kind, label: hit.label, why: hit.why }, you: exemptIn(cfg, guild, uid, roles) ? (uid === guild?.ownerId ? 'owner' : 'staff') : null };
}

const report = () => ({ ...stats });

module.exports = { onMessage, onEdit, scan, check, exempt, exemptIn, dryRun, report, stats, REASON, _reset() { recent.clear(); told.clear(); mine.clear(); } };
