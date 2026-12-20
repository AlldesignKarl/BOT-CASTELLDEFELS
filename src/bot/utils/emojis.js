/**
 * Emojis 3D realistas (Fluent Emoji de Microsoft, MIT) como emojis propios de la aplicación.
 * Discord dibuja los emojis normales planos y un bot no puede cambiarlo, pero sí puede usar emojis
 * subidos a la aplicación (valen en todos los servidores donde está el bot). La primera vez se suben
 * solos (pocos por llamada, para no bloquear) y se guarda la lista; luego `swap()` cambia en los
 * mensajes cada emoji normal por su versión 3D. Si aún no están subidos, se queda el emoji normal.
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
  ["👤", "usuario"],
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
  ["👥", "grupo"],
  ["🏷️", "etiqueta"]

];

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
  for (const [, name] of LIST) {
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
  const complete = LIST.every(([, n]) => found[n]);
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
      if (saved?.ids) { ids = saved.ids; complete = !!saved.complete && LIST.every(([, n]) => saved.ids[n]); }
      if (upload && !complete) {
        ids = await sync(client, opts);
        complete = LIST.every(([, n]) => ids?.[n]);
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
  return text.split(/(```[\s\S]*?```|`[^`\n]*`)/g).map((part, i) => (i % 2 ? part : part.replace(RE, (m, ch) => E(ch)))).join('');
}

/**
 * Aplica los emojis 3D a embeds (objetos o EmbedBuilder): descripción, nombres y valores de los campos.
 * El título, el autor y el pie no muestran emojis propios en Discord, así que ahí se dejan los normales.
 */
function swap(embed) {
  if (!ids || !embed) return embed;
  const d = embed.data || embed;
  if (d.description) d.description = swapText(d.description);
  for (const f of d.fields || []) {
    f.name = swapText(f.name);
    f.value = swapText(f.value);
  }
  return embed;
}

function swapPayload(payload) {
  for (const e of payload?.embeds || []) swap(e);
  return payload;
}

module.exports = { ensure, E, swap, swapText, swapPayload, LIST, _reset: () => { ids = null; loadedAt = 0; complete = false; } };
