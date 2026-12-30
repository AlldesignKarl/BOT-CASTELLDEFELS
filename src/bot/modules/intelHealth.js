/**
 * Bot Intelligence · cómo funciona un bot de verdad: si se queda «pensando», deja de contestar, responde con errores,
 * tarda, no frena a quien repite un comando, entra en bucle con otro bot o deja mencionar a todos a quien no puede.
 *
 * Solo se mira lo que la gente ya hace en el servidor: ASTRIX nunca le escribe ni le lanza nada a otro bot para ver si cae.
 * Lo que no se ve: «La aplicación no ha respondido» de un comando que no llegó a contestar (Discord solo se lo enseña a quien lo usó).
 * De los mensajes de la gente solo se queda la primera palabra cuando es un comando (`!play`), y en memoria.
 */
const { Routes, PermissionFlagsBits } = require('discord.js');

const LOADING = 128; // marca de Discord: «el bot está pensando…»
const THINK_MS = 15.5 * 60_000; // un bot tiene 15 minutos para terminar de contestar
const WAIT_MS = 30_000;
const SLOW_MS = 10_000;
const DAY = 86_400_000;
const FAIL = /\ban?\s+(?:unexpected\s+|unknown\s+|internal\s+)?error\s+(?:has\s+)?occur+ed|something went wrong|internal (?:server )?error|ha (?:ocurrido|habido) un (?:error|fallo)|algo (?:ha )?(?:salido|sali[oó]|ido|fue) mal|error (?:inesperado|interno|desconocido)|unknown interaction|did not respond|raised an exception|\b(?:Type|Reference|Syntax|Range|Key|Attribute|Value|Index)Error\b|DiscordAPIError|undefined is not|cannot read propert|Traceback \(most/i;

const waits = new Map(); // canal → comandos con prefijo sin contestar todavía
const known = new Map(); // servidor → comando → { bot, n }: qué bot contesta a cada comando con prefijo
const think = new Map(); // mensaje «pensando…» → de quién es
const spoke = new Map(); // «servidor:bot» → { at: último mensaje, miss: [comandos sin respuesta desde entonces] }
const duets = new Map(); // canal → dos bots contestándose

/** Mapas con tope: al llenarse sale lo más viejo. */
const put = (map, k, v, max) => { map.delete(k); map.set(k, v); if (map.size > max) map.delete(map.keys().next().value); return v; };
const born = (id) => { try { return Number(BigInt(id) >> 22n) + 1_420_070_400_000; } catch { return 0; } };
const blank = () => ({ hang: {}, err: {}, ans: [0, 0, 0], mute: null, fast: null, loop: null, ping: null, run: null });
const count = (o, k) => { if (o[k] || Object.keys(o).length < 20) o[k] = (o[k] || 0) + 1; };
const textOf = (m) => `${m.content || ''}\n${(m.embeds || []).slice(0, 2).map((e) => `${e?.title || ''}\n${e?.description || ''}`).join('\n')}`.trim();

/** La primera palabra si parece un comando con prefijo (`!play`, `?help`) o si empieza mencionando a un bot. */
function commandOf(msg) {
  const t = String(msg.content || '');
  const m = /^([!?.,;$%&+=~^¡¿-]{1,2})([a-záéíóúñ]{2,20})\b/i.exec(t);
  if (m) return `${m[1]}${m[2]}`.toLowerCase();
  const at = /^<@!?(\d{16,21})>/.exec(t);
  return at && msg.mentions?.users?.get?.(at[1])?.bot ? `@${at[1]}` : null;
}

/** Alguien escribe: si es un comando, se espera a ver quién contesta. */
function person(msg, now = Date.now()) {
  duets.delete(msg.channelId);
  const cmd = commandOf(msg);
  if (!cmd) return;
  const list = (waits.get(msg.channelId) || []).slice(-9);
  list.push({ gid: msg.guildId, cmd, uid: msg.author.id, id: msg.id, at: now });
  put(waits, msg.channelId, list, 300);
}

function answered(msg, h, { cmd, uid, ms, now }) {
  h.ans[0] += 1; h.ans[2] = Math.max(h.ans[2], ms);
  if (ms > SLOW_MS) h.ans[1] += 1;
  const text = textOf(msg);
  if (text.length < 500 && FAIL.test(text)) count(h.err, cmd);
  const r = h.run && h.run.uid === uid && h.run.cmd === cmd && now - h.run.from < 15_000 ? h.run : (h.run = { uid, cmd, from: now, n: 0 });
  r.n += 1;
  if (r.n >= 6) h.fast = { cmd, n: Math.max(r.n, h.fast?.n || 0), at: now };
  if (msg.mentions?.everyone) {
    const who = msg.guild?.members?.cache.get(uid); const can = who && msg.channel?.permissionsFor?.(who);
    if (can && !can.has(PermissionFlagsBits.MentionEveryone)) h.ping = { cmd, n: (h.ping?.n || 0) + 1, at: now };
  }
}

/** Escribe un bot. `x`: lo que se lleva visto de él (botIntel.live). */
function bot(msg, x, now = Date.now(), rec = () => null) {
  const h = x.h || (x.h = blank()); const id = msg.author.id; const gid = msg.guildId; const ch = msg.channelId;
  put(spoke, `${gid}:${id}`, { at: now, miss: [] }, 1000);

  // Dos bots contestándose sin que escriba nadie más
  const d = duets.get(ch);
  if (d && now - d.at < 5000 && d.last !== id && (!d.b || id === d.a || id === d.b)) {
    if (id !== d.a) { d.b = id; d.bName = msg.author.username; }
    d.last = id; d.at = now; d.n += 1;
    if (d.n >= 12) {
      h.loop = { with: id === d.a ? d.bName : d.aName, n: d.n, at: now };
      const o = rec(gid, id === d.a ? d.b : d.a);
      if (o) (o.h || (o.h = blank())).loop = { with: msg.author.username, n: d.n, at: now };
    }
  } else put(duets, ch, { a: id, aName: msg.author.username, b: null, last: id, n: 1, at: now }, 300);

  const slash = msg.interactionMetadata && msg.interaction?.commandName;
  if (slash) {
    const cmd = `/${String(slash).slice(0, 40).toLowerCase()}`; const uid = msg.interactionMetadata.user?.id; const from = born(msg.interactionMetadata.id) || now;
    if (msg.flags?.has?.(LOADING)) return void put(think, msg.id, { client: msg.client, gid, ch, bot: id, cmd, uid, from, at: now }, 300);
    return answered(msg, h, { cmd, uid, ms: Math.max(0, now - from), now });
  }
  // Comando con prefijo: contesta citando el mensaje, o es lo primero que se escribe después
  const list = waits.get(ch);
  if (!list) return undefined;
  const mine = known.get(gid); const ref = msg.reference?.messageId;
  const i = ref ? list.findIndex((w) => w.id === ref) : list.findIndex((w) => { const k = mine?.get(w.cmd); return w.cmd === `@${id}` || (k?.n >= 3 ? k.bot === id : now - w.at < 5000); });
  if (i < 0) return undefined;
  const [w] = list.splice(i, 1);
  if (!list.length) waits.delete(ch);
  const all = mine || put(known, gid, new Map(), 500); const k = all.get(w.cmd);
  if (!k || (k.bot !== id && k.n <= 1)) put(all, w.cmd, { bot: id, n: 1 }, 40);
  else k.n = Math.min(20, k.n + (k.bot === id ? 1 : -1));
  return answered(msg, h, { cmd: w.cmd, uid: w.uid, ms: Math.max(0, now - w.at), now });
}

/** Un «pensando…» que se completa (aviso de Discord de mensaje editado). */
function edited(data, rec, now = Date.now()) {
  const p = think.get(data?.id);
  if (!p || Number(data.flags) & LOADING) return;
  think.delete(data.id);
  const x = rec(p.gid, p.bot);
  if (x) answered({ content: data.content, embeds: data.embeds }, x.h || (x.h = blank()), { cmd: p.cmd, uid: p.uid, ms: Math.max(0, now - p.from), now });
}

/** Cada minuto: comandos que se han quedado sin respuesta. */
async function sweep(rec, now = Date.now()) {
  for (const [ch, list] of waits) {
    const left = list.filter((w) => {
      if (now - w.at < WAIT_MS) return true;
      const k = known.get(w.gid)?.get(w.cmd);
      const s = k?.n >= 3 && spoke.get(`${w.gid}:${k.bot}`);
      if (s && s.at < w.at) { // conocido, y no ha vuelto a escribir en todo el servidor
        s.miss.push(w); s.miss = [s.miss[0], ...s.miss.slice(1).slice(-49)];
        const x = s.miss.length >= 3 && s.miss.at(-1).at - s.miss[0].at >= 60_000 && rec(w.gid, k.bot);
        if (x) (x.h || (x.h = blank())).mute = { cmd: s.miss[0].cmd, n: s.miss.length, at: s.miss[0].at };
      }
      return false;
    });
    if (left.length) waits.set(ch, left); else waits.delete(ch);
  }
  for (const [id, p] of think) {
    if (now - p.at < THINK_MS) break; // van en orden
    think.delete(id);
    // Se comprueba en Discord antes de apuntarlo: puede haberlo borrado o haberse perdido el aviso
    const m = await p.client?.rest?.get(Routes.channelMessage(p.ch, id)).catch(() => null);
    const x = Number(m?.flags) & LOADING ? rec(p.gid, p.bot) : null;
    if (x) count((x.h || (x.h = blank())).hang, p.cmd);
  }
}

/** Suma lo nuevo a lo guardado. */
function merge(old, h, now) {
  const o = { hang: {}, err: {}, ...old };
  for (const k of ['hang', 'err']) {
    for (const [c, n] of Object.entries(h[k])) o[k][c] = [(o[k][c]?.[0] || 0) + n, now];
    o[k] = Object.fromEntries(Object.entries(o[k]).filter(([, v]) => now - v[1] < 45 * DAY).sort((p, q) => q[1][0] - p[1][0]).slice(0, 20));
  }
  for (const k of ['mute', 'fast', 'loop', 'ping']) if (h[k]) o[k] = { ...h[k], n: k === 'ping' ? h[k].n + (o[k]?.n || 0) : h[k].n };
  if (h.ans[0]) {
    const a = o.ans && now - o.ans[3] < 30 * DAY ? o.ans : [0, 0, 0, now];
    o.ans = [a[0] + h.ans[0], a[1] + h.ans[1], Math.max(a[2], h.ans[2]), a[3]];
  }
  return o;
}

/** Lo que sigue contando (45 días; las respuestas, 30). */
function recent(o, now = Date.now()) {
  if (!o) return null;
  const list = (x) => Object.fromEntries(Object.entries(x || {}).filter(([, v]) => now - v[1] < 45 * DAY).map(([k, v]) => [k, v[0]]));
  const one = (x) => (x && now - x.at < 45 * DAY ? x : null);
  return { hang: list(o.hang), err: list(o.err), mute: one(o.mute), fast: one(o.fast), loop: one(o.loop), ping: one(o.ping), ans: o.ans && now - o.ans[3] < 45 * DAY ? { n: o.ans[0], slow: o.ans[1], max: o.ans[2] } : null };
}

const reset = () => [waits, known, think, spoke, duets].forEach((m) => m.clear());
module.exports = { person, bot, edited, sweep, merge, recent, commandOf, FAIL, reset, sizes: () => [waits, known, think, spoke, duets].map((m) => m.size) };
