/**
 * Emojis 3D realistas (Fluent Emoji de Microsoft, MIT) como emojis propios de la aplicación.
 * Discord dibuja los emojis normales planos y un bot no puede cambiarlo, pero sí puede usar emojis
 * subidos a la aplicación (valen en todos los servidores donde está el bot). La primera vez se suben
 * solos (pocos por llamada, para no bloquear) y se guarda la lista; luego `swap()` cambia en los
 * mensajes cada emoji normal por su versión 3D. Si aún no están subidos, se queda el emoji normal.
 * `install()` lo hace en todo lo que manda el bot: textos, campos, botones y menús.
 */
const fs = require('fs');
const path = require('path');
const db = require('../../database');

const DIR = path.join(__dirname, '..', '..', '..', 'assets', 'emoji');
const PREFIX = 'ax_';
const KV = 'app:emojis:v1';
const LIST = [
  ["⛔", "prohibido"],
  ["🍯", "trampa"],
  ["🛡️", "escudo"],
  ["🚷", "no_pasar"],
  ["🎯", "diana"],
  ["🤖", "robot"],
  ["🔓", "abierto"],
  ["⚡", "rayo"],
  ["🚨", "sirena"],
  ["❌", "no"],
  ["🧪", "prueba"],
  ["🔨", "martillo"],
  ["📡", "antena"],
  ["⏱️", "crono"],
  ["🟢", "verde"],
  ["🔴", "rojo"],
  ["🟠", "naranja"],
  ["🟡", "amarillo"],
  ["🔵", "azul"],
  ["💬", "mensaje"],
  ["👤", "persona"],
  ["🆔", "id"],
  ["📍", "lugar"],
  ["📅", "fecha"],
  ["⚠️", "aviso"],
  ["💥", "impacto"],
  ["⚖️", "balanza"],
  ["🔎", "lupa"],
  ["🔍", "lupa2"],
  ["🗑️", "papelera"],
  ["🚦", "semaforo"],
  ["🪝", "gancho"],
  ["🔒", "cerrado"],
  ["👮", "policia"],
  ["🛠️", "herramientas"],
  ["📋", "lista"],
  ["📝", "nota"],
  ["🗒️", "notas"],
  ["✅", "si"],
  ["📢", "megafono"],
  ["🧹", "escoba"],
  ["🔇", "silencio"],
  ["👢", "bota"],
  ["🎣", "cana"],
  ["💸", "dinero"],
  ["📎", "clip"],
  ["🙋", "mano"],
  ["🗂️", "archivo"],
  ["⚔️", "espadas"],
  ["🤬", "insulto"],
  ["🕵️", "espia"],
  ["🚧", "obras"],
  ["⏳", "espera"],
  ["💙", "corazon"],
  ["☣️", "peligro"],
  ["🔔", "campana"],
  ["🆕", "nuevo"],
  ["✉️", "sobre"],
  ["🌀", "remolino"],
  ["📌", "chincheta"],
  ["🚪", "puerta"],
  ["1️⃣", "uno"],
  ["2️⃣", "dos"],
  ["3️⃣", "tres"],
  ["4️⃣", "cuatro"],
  ["🧾", "recibo"],
  ["⛓️", "cadena"],
  ["🔐", "candado"],
  ["🚫", "prohibido2"],
  ["📨", "correo"],
  ["⭐", "estrella"],
  ["🎉", "fiesta"],
  ["👋", "hola"],
  ["🕒", "hora"],
  ["🎭", "mascaras"],
  ["👑", "corona"],
  ["⚙️", "engranaje"],
  ["💣", "bomba"],
  ["🧒", "nino"],
  ["📊", "grafico"],
  ["🔑", "llave"],
  ["🟣", "morado"],
  ["👥", "personas"],
  ["🏷️", "etiqueta"],
  ["▶️", "u25b6"],
  ["✏️", "u270f"],
  ["🧠", "u1f9e0"],
  ["🏦", "u1f3e6"],
  ["💎", "u1f48e"],
  ["🪪", "u1faaa"],
  ["📜", "u1f4dc"],
  ["💡", "u1f4a1"],
  ["💵", "u1f4b5"],
  ["🎫", "u1f3ab"],
  ["⏸️", "u23f8"],
  ["🏆", "u1f3c6"],
  ["🎮", "u1f3ae"],
  ["⌨️", "u2328"],
  ["🔗", "u1f517"],
  ["🔄", "u1f504"],
  ["👍", "u1f44d"],
  ["🎂", "u1f382"],
  ["📖", "u1f4d6"],
  ["⚪", "u26aa"],
  ["🖥️", "u1f5a5"],
  ["📂", "u1f4c2"],
  ["🤔", "u1f914"],
  ["📱", "u1f4f1"],
  ["👎", "u1f44e"],
  ["📣", "u1f4e3"],
  ["🚗", "u1f697"],
  ["💼", "u1f4bc"],
  ["🥇", "u1f947"],
  ["🥈", "u1f948"],
  ["🥉", "u1f949"],
  ["🚒", "u1f692"],
  ["💤", "u1f4a4"],
  ["⏰", "u23f0"],
  ["🗓️", "u1f5d3"],
  ["🔌", "u1f50c"],
  ["💳", "u1f4b3"],
  ["💰", "u1f4b0"],
  ["🚑", "u1f691"],
  ["💖", "u1f496"],
  ["📈", "u1f4c8"],
  ["↩️", "u21a9"],
  ["ℹ️", "u2139"],
  ["👉", "u1f449"],
  ["🙈", "u1f648"],
  ["🗳️", "u1f5f3"],
  ["🚓", "u1f693"],
  ["🧩", "u1f9e9"],
  ["📄", "u1f4c4"],
  ["⬆️", "u2b06"],
  ["📩", "u1f4e9"],
  ["🫡", "u1fae1"],
  ["🛒", "u1f6d2"],
  ["🔫", "u1f52b"],
  ["📦", "u1f4e6"],
  ["🎒", "u1f392"],
  ["❓", "u2753"],
  ["📰", "u1f4f0"],
  ["😅", "u1f605"],
  ["📬", "u1f4ec"],
  ["📉", "u1f4c9"],
  ["😢", "u1f622"],
  ["💀", "u1f480"],
  ["📞", "u1f4de"],
  ["👁️", "u1f441"],
  ["🔊", "u1f50a"],
  ["📥", "u1f4e5"],
  ["📤", "u1f4e4"],
  ["♾️", "u267e"],
  ["🎨", "u1f3a8"],
  ["➡️", "u27a1"],
  ["😉", "u1f609"],
  ["🛰️", "u1f6f0"],
  ["🎁", "u1f381"],
  ["💶", "u1f4b6"],
  ["🛍️", "u1f6cd"],
  ["♻️", "u267b"],
  ["✍️", "u270d"],
  ["🎬", "u1f3ac"],
  ["📺", "u1f4fa"],
  ["😂", "u1f602"],
  ["😏", "u1f60f"],
  ["🔁", "u1f501"],
  ["👀", "u1f440"],
  ["🏁", "u1f3c1"],
  ["🎟️", "u1f39f"],
  ["🍀", "u1f340"],
  ["5️⃣", "u35_20e3"],
  ["6️⃣", "u36_20e3"],
  ["7️⃣", "u37_20e3"],
  ["8️⃣", "u38_20e3"],
  ["9️⃣", "u39_20e3"],
  ["🔟", "u1f51f"],
  ["🟩", "u1f7e9"],
  ["🟦", "u1f7e6"],
  ["🤠", "u1f920"],
  ["🔹", "u1f539"],
  ["🎙️", "u1f399"],
  ["🔀", "u1f500"],
  ["📴", "u1f4f4"],
  ["😀", "u1f600"],
  ["🌊", "u1f30a"],
  ["🧢", "u1f9e2"],
  ["🌍", "u1f30d"],
  ["🔞", "u1f51e"],
  ["🧟", "u1f9df"],
  ["⬅️", "u2b05"],
  ["⬇️", "u2b07"],
  ["🚀", "u1f680"],
  ["🕐", "u1f550"],
  ["🙌", "u1f64c"],
  ["🥳", "u1f973"],
  ["🌐", "u1f310"],
  ["🔥", "u1f525"],
  ["🏗️", "u1f3d7"],
  ["🎖️", "u1f396"],
  ["🎧", "u1f3a7"],
  ["📑", "u1f4d1"],
  ["🧰", "u1f9f0"],
  ["💨", "u1f4a8"],
  ["🌟", "u1f31f"],
  ["✨", "u2728"],
  ["❤️", "u2764"],
  ["💯", "u1f4af"],
  ["🎊", "u1f38a"],
  ["🆘", "u1f198"],
  ["🏠", "u1f3e0"],
  ["🚌", "u1f68c"],
  ["🚕", "u1f695"],
  ["🏍️", "u1f3cd"],
  ["🧯", "u1f9ef"],
  ["🩺", "u1fa7a"],
  ["🏥", "u1f3e5"],
  ["🏛️", "u1f3db"],
  ["🍕", "u1f355"],
  ["⛽", "u26fd"],
  ["🌙", "u1f319"],
  ["☀️", "u2600"],
  ["❄️", "u2744"],
  ["🎄", "u1f384"],
  ["🎅", "u1f385"],
  ["🎃", "u1f383"],
  ["🙏", "u1f64f"],
  ["👏", "u1f44f"],
  ["💪", "u1f4aa"],
  ["😎", "u1f60e"],
  ["😡", "u1f621"],
  ["😱", "u1f631"],
  ["🤝", "u1f91d"],
  ["👌", "u1f44c"],
  ["✋", "u270b"],
  ["📸", "u1f4f8"],
  ["🎤", "u1f3a4"],
  ["🖼️", "u1f5bc"],
  ["🔧", "u1f527"],
  ["🔩", "u1f529"],
  ["💻", "u1f4bb"],
  ["🕹️", "u1f579"],
  ["🎲", "u1f3b2"],
  ["🃏", "u1f0cf"],
  ["🥷", "u1f977"],
  ["👷", "u1f477"],
  ["👨‍⚖️", "u1f468_200d_2696"],
  ["🧑‍🚒", "u1f9d1_200d_1f692"],
  ["🧑‍⚕️", "u1f9d1_200d_2695"],
  ["⬜", "u2b1c"],
  ["🟥", "u1f7e5"],
  ["🟧", "u1f7e7"],
  ["🟨", "u1f7e8"],
  ["🟪", "u1f7ea"],
];
// Bloques de las barras de progreso (no tienen un emoji normal equivalente): ver bar()
const BARS = ['azul', 'verde', 'rojo', 'marca', 'morado', 'vacio'];
const NAMES = [...LIST.map(([, n]) => n), ...BARS.map((b) => `barra_${b}`)];

const byChar = new Map();
for (const [ch, name] of LIST) {
  byChar.set(ch, name);
  byChar.set(ch.replace(/\uFE0F/g, ''), name);
}
// Los más largos primero (para no partir secuencias como 1️⃣)
const CHARS = [...byChar.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new RegExp(`(${CHARS.map(esc).join('|')})\uFE0F?`, 'gu');

let ids = null; // nombre → id
let loadedAt = 0;
let pending = null;

function appId(client) {
  return client?.application?.id || process.env.CLIENT_ID || client?.user?.id;
}

async function sync(client, { maxUploads = 25, budgetMs = 7000 } = {}) {
  const started = Date.now();
  const app = appId(client);
  if (!app) return ids;
  const res = await client.rest.get(`/applications/${app}/emojis`);
  const items = Array.isArray(res) ? res : res?.items || [];
  const found = {};
  for (const e of items) if (e?.name?.startsWith(PREFIX)) found[e.name.slice(PREFIX.length)] = e.id;
  let uploads = 0;
  for (const name of NAMES) {
    if (found[name] || uploads >= maxUploads || Date.now() - started > budgetMs) continue;
    const file = path.join(DIR, `${name}.png`);
    if (!fs.existsSync(file)) continue;
    try {
      const e = await client.rest.post(`/applications/${app}/emojis`, { body: { name: `${PREFIX}${name}`, image: `data:image/png;base64,${fs.readFileSync(file).toString('base64')}` } });
      if (e?.id) found[name] = e.id;
      uploads++;
    } catch (err) {
      console.error('[emojis] no se ha podido subir', name, err?.message);
      break;
    }
  }
  const complete = NAMES.every((n) => found[n]);
  await db.kvSet(KV, { ids: found, complete }, complete ? 7 * 86_400_000 : 10 * 60_000).catch(() => {});
  return found;
}

let complete = false;

/**
 * Carga la lista de emojis (memoria → base de datos). Con `upload: true` (lo hace la tarea de cada minuto)
 * además sube a Discord los que falten. Nunca lanza error: si algo falla, se usan los emojis normales.
 */
async function ensure(client, { upload = false, ...opts } = {}) {
  const fresh = ids && Date.now() - loadedAt < (complete ? 6 * 3_600_000 : 60_000);
  if (fresh && (complete || !upload)) return ids;
  if (pending) return pending;
  pending = (async () => {
    try {
      const saved = await db.kvGet(KV).catch(() => null);
      if (saved?.ids) { ids = saved.ids; complete = !!saved.complete && NAMES.every((n) => saved.ids[n]); }
      if (upload && !complete) {
        ids = await sync(client, opts);
        complete = NAMES.every((n) => ids?.[n]);
      }
      ids = ids || {};
      loadedAt = Date.now();
    } catch (err) {
      console.error('[emojis]', err?.message);
    } finally {
      pending = null;
    }
    return ids;
  })();
  return pending;
}

/** Marcado del emoji 3D (o el emoji normal si no está subido). */
function E(ch) {
  const name = byChar.get(ch) || byChar.get(String(ch).replace(/\uFE0F/g, ''));
  const id = name && ids?.[name];
  return id ? `<:${PREFIX}${name}:${id}>` : ch;
}

/** Cambia los emojis normales por los 3D en un texto (sin tocar los bloques de código). */
function swapText(text) {
  if (!ids || !text || typeof text !== 'string') return text;
  return text.split(/(```[\s\S]*?```|`[^`\n]*`|https?:\/\/[^\s)>]+)/g).map((part, i) => (i % 2 ? part : part.replace(RE, (m, ch) => E(ch)))).join('');
}

/** Texto con emojis 3D solo si cabe en el límite de Discord (cada emoji 3D ocupa ~30 letras). */
function fit(text, max) {
  const out = swapText(text);
  return typeof out === 'string' && out.length > max ? text : out;
}

/**
 * Aplica los emojis 3D a embeds (objetos o EmbedBuilder): descripción, nombres y valores de los campos.
 * El título, el autor y el pie no muestran emojis propios en Discord, así que ahí se dejan los normales.
 */
function swap(embed) {
  if (!ids || !embed) return embed;
  const d = embed.data || embed;
  if (d.description) d.description = fit(d.description, 4096);
  for (const f of d.fields || []) {
    f.name = fit(f.name, 256);
    f.value = fit(f.value, 1024);
  }
  return embed;
}

const embedSize = (d) => (d.title?.length || 0) + (d.description?.length || 0) + (d.footer?.text?.length || 0) + (d.author?.name?.length || 0)
  + (d.fields || []).reduce((n, f) => n + f.name.length + f.value.length, 0);

/** Emoji de un botón o de una opción de menú: { name: '🎉' } → { id, name }. */
function swapEmoji(holder) {
  const e = holder?.emoji;
  if (!e || e.id || !e.name) return;
  const name = byChar.get(e.name) || byChar.get(e.name.replace(/\uFE0F/g, ''));
  if (name && ids[name]) holder.emoji = { id: ids[name], name: `${PREFIX}${name}` };
}

/** Recorre botones, menús, filas y contenedores (también los de Components V2). */
function swapComponents(list) {
  for (const c of list || []) {
    if (!c || typeof c !== 'object') continue;
    swapEmoji(c);
    for (const o of c.options || []) swapEmoji(o);
    if (c.type === 10 && c.content) c.content = fit(c.content, 4000);
    if (c.accessory) swapComponents([c.accessory]);
    if (c.components) swapComponents(c.components);
  }
}

/** Cambia los emojis de un mensaje ya en JSON (lo que se va a mandar a Discord). Devuelve una copia. */
function decorateMessage(body) {
  if (!ids || !body || typeof body !== 'object') return body;
  if (!body.embeds?.length && !body.components?.length && !body.content) return body;
  const out = { ...body };
  if (out.content) out.content = fit(out.content, 2000);
  if (out.embeds?.length) {
    const copy = JSON.parse(JSON.stringify(out.embeds));
    copy.forEach(swap);
    // Discord admite 6000 letras entre todos los embeds de un mensaje
    if (copy.reduce((n, e) => n + embedSize(e), 0) <= 6000) out.embeds = copy;
  }
  if (out.components?.length) {
    const copy = JSON.parse(JSON.stringify(out.components));
    swapComponents(copy);
    out.components = copy;
  }
  return out;
}

const MESSAGE = /^\/channels\/\d+\/messages(\/\d+)?$/;
const CALLBACK = /^\/interactions\/\d+\/[^/]+\/callback$/;
const WEBHOOK = /^\/webhooks\/(\d+)\/[^/]+/;

/** Pone los emojis 3D en lo que se manda a Discord, si es un mensaje. */
async function decorateRequest(client, options) {
  const route = options?.fullRoute || '';
  if (!options?.body || !['POST', 'PATCH', undefined].includes(options.method)) return options;
  const hook = WEBHOOK.exec(route);
  const callback = CALLBACK.test(route);
  // Webhooks: solo los de las respuestas a comandos (los de otros canales no son del todo del bot)
  if (!callback && !MESSAGE.test(route) && !(hook && hook[1] === String(appId(client)))) return options;
  await ready(client);
  if (!ids) return options;
  try {
    if (callback) {
      if (![4, 7].includes(options.body.type) || !options.body.data) return options;
      return { ...options, body: { ...options.body, data: decorateMessage(options.body.data) } };
    }
    return { ...options, body: decorateMessage(options.body) };
  } catch (err) {
    console.error('[emojis]', err?.message);
    return options;
  }
}

/** Engancha los emojis 3D a todo lo que manda el bot, en un solo sitio. */
function install(client) {
  if (!client?.rest || client.rest.__emojisInstalled) return client;
  client.rest.__emojisInstalled = true;
  const request = client.rest.request.bind(client.rest);
  client.rest.request = async (options) => request(await decorateRequest(client, options));
  return client;
}

/**
 * Barra de progreso: bloques 3D si están subidos; si no, cuadrados normales.
 * color: 'azul' | 'verde' | 'rojo' | 'marca' | 'morado'
 */
const PLAIN = { azul: '🟦', verde: '🟩', rojo: '🟥', marca: '🟧', morado: '🟪' };
function bar(pct, n = 10, color = 'azul') {
  const p = Math.max(0, Math.min(1, Number(pct) || 0));
  const on = p > 0 ? Math.max(1, Math.round(p * n)) : 0;
  const full = ids?.[`barra_${color}`];
  const empty = ids?.barra_vacio;
  if (full && empty) return `<:${PREFIX}barra_${color}:${full}>`.repeat(on) + `<:${PREFIX}barra_vacio:${empty}>`.repeat(n - on);
  return (PLAIN[color] || '🟦').repeat(on) + '⬛'.repeat(n - on);
}

function swapPayload(payload) {
  for (const e of payload?.embeds || []) swap(e);
  return payload;
}

/** Espera (muy poco) a tener la lista cargada, para que las barras salgan ya en 3D. */
async function ready(client) {
  if (!ids) await Promise.race([ensure(client), new Promise((r) => { setTimeout(r, 250); })]);
}

module.exports = { ready, ensure, install, decorateRequest, decorateMessage, bar, E, swap, swapText, swapPayload, LIST, NAMES, _reset: () => { ids = null; loadedAt = 0; complete = false; } };
