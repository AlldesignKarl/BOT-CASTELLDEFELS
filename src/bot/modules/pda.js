/**
 * Conexión con la PDA (tablet) del servidor (la usa Castelldefels RP; otros servidores pueden poner la suya).
 * Es una función de ASTRIX Premium.
 * Cuando alguien se hace el DNI con el bot, se manda a la PDA: al entrar allí con Discord ya lo tiene,
 * con el mismo número. La PDA nunca pisa un DNI que la persona ya haya completado allí.
 */
const { getConfig } = require('../../config');
const { _publicUrl } = require('../utils/images');

const TIMEOUT = 6000;

function settings(guildId) {
  const c = getConfig(guildId).pda || {};
  return { on: !!c.enabled && !!c.url && !!c.key, url: c.url, key: c.key, cfg: c };
}

/** Dirección de la PDA: solo https y a internet (nunca a la red interna del servidor). */
async function baseUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('La dirección de la PDA no es válida (ej. https://tu-pda.vercel.app).'); }
  if (u.protocol !== 'https:' && process.env.PDA_ALLOW_HTTP !== '1') throw new Error('La dirección de la PDA tiene que empezar por https://');
  if (process.env.PDA_ALLOW_HTTP !== '1' && !(await _publicUrl(u.href))) throw new Error('Esa dirección no es pública.');
  return `${u.protocol}//${u.host}`;
}

async function call(guildId, method, path, body) {
  const premium = require('./premium');
  if (!(await premium.isPremium(guildId))) throw new Error(premium.lockedText('La conexión con la PDA').replace(/\*\*/g, '').replace(/`/g, ''));
  const s = settings(guildId);
  if (!s.url || !s.key) throw new Error('Falta la dirección o la clave de la PDA.');
  const base = await baseUrl(s.url);
  let res;
  try {
    res = await fetch(`${base}/api/bot${path}`, {
      method,
      redirect: 'error',
      headers: { authorization: `Bearer ${s.key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (err) {
    if (err.name === 'TimeoutError') throw new Error('La PDA no contesta (tarda demasiado).');
    throw new Error('No se pudo conectar con la PDA. Revisa la dirección.');
  }
  const data = await res.json().catch(() => null);
  // Vercel con «Deployment Protection» contesta 401 con su propia página (no es la clave)
  if ((res.status === 401 || res.status === 403) && !data?.error) throw new Error('Vercel está protegiendo la PDA (Deployment Protection): usa la dirección pública de la PDA o desactiva la protección en Vercel.');
  if (res.status === 401) throw new Error('La PDA dice que la clave no vale. Genera una nueva en la PDA (Administración → Discord) y pégala aquí.');
  if (res.status === 404) throw new Error('Esa dirección no es la de la PDA (o la PDA aún no tiene la conexión con el bot).');
  if (!res.ok || !data) throw new Error(data?.error || `La PDA respondió con un error (${res.status}).`);
  return data;
}

/** DNI del bot → formato que entiende la PDA. */
function itemOf(doc, user) {
  return {
    discordId: doc.user_id,
    username: user?.username || null,
    displayName: user?.globalName || user?.global_name || null,
    avatar: user?.avatar || null,
    dni: {
      nombre: doc.data.nombre,
      apellidos: doc.data.apellidos,
      nacimiento: doc.data.nacimiento,
      sexo: doc.data.sexo,
      nacionalidad: doc.data.nacionalidad,
      numero: doc.number,
      soporte: doc.data.soporte,
      can: doc.data.can,
      expedicion: doc.data.expedicion,
      validez: doc.data.validez,
    },
  };
}

async function ping(guildId) {
  const r = await call(guildId, 'GET', '/ping');
  return { name: r.name || 'PDA', citizens: r.citizens ?? null };
}

/** Manda un DNI recién hecho. No lanza: devuelve el resultado o null si no está conectada / falla. */
async function sendDni(guildId, doc, user) {
  const s = settings(guildId);
  if (!s.on || s.cfg.sendOnCreate === false) return null;
  if (!(await require('./premium').isPremium(guildId))) return null; // la conexión con la PDA es de Premium
  try {
    const r = await call(guildId, 'POST', '/dni', { items: [itemOf(doc, user)] });
    return r.results?.[0] || null;
  } catch (err) {
    console.warn(`[pda] ${guildId}: no se pudo mandar el DNI de ${doc.user_id}: ${err.message}`);
    return { status: 'error', error: err.message };
  }
}

/** Manda todos los DNI del servidor (de 40 en 40: la PDA acepta como mucho 32 KB por petición). */
async function syncAll(guild, docs) {
  const list = docs.filter((d) => d.status !== 'retirado');
  const count = { creado: 0, actualizado: 0, 'ya-tenia': 0, bloqueado: 0, error: 0 };
  for (let i = 0; i < list.length; i += 40) {
    const chunk = list.slice(i, i + 40);
    const users = await Promise.all(chunk.map((d) => guild.client.users.fetch(d.user_id).catch(() => null)));
    const r = await call(guild.id, 'POST', '/dni', { items: chunk.map((d, j) => itemOf(d, users[j])) });
    for (const [k, v] of Object.entries(r.count || {})) count[k] = (count[k] || 0) + v;
  }
  return { total: list.length, count };
}

module.exports = { settings, ping, sendDni, syncAll, _baseUrl: baseUrl };
