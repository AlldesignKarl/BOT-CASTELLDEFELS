/**
 * Interruptor general de ASTRIX: apagar el bot en todos los servidores a la vez. Solo la cuenta creadora.
 *
 * Para apagar hacen falta, a la vez: su sesión, un código de un solo uso que le llega por privado en Discord, su PIN
 * y escribir la frase. Después hay una cuenta atrás de 60 s que se puede cancelar desde el panel o desde el propio privado.
 * Cinco fallos bloquean el interruptor una hora. Encender es fácil a propósito: el PIN o el botón del privado.
 *
 * Apagado no es un proceso parado: el bot 24 h sigue conectado (invisible) para poder volver, pero no atiende eventos ni
 * tareas, y guard() corta cualquier cambio que se intente mandar a Discord. El estado vive en la base de datos;
 * la web lo lee de la caché y el bot 24 h lo recibe con la respuesta de su aviso (link.js), sin despertarla.
 */
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const { promisify } = require('util');
const { Routes, MessageFlags } = require('discord.js');
const db = require('../../database');

const scrypt = promisify(crypto.scrypt);
const K = { state: 'power:state', pin: 'power:pin', code: 'power:code', fails: 'power:fails', log: 'power:log' };
const PHRASE = 'APAGAR ASTRIX';
const HOURS = [1, 6, 24, 0]; // 0 = hasta que se encienda a mano
const COUNTDOWN_MS = 60_000;
const CODE_MS = 5 * 60_000;
const LOCK_MS = 3_600_000;
const MAX_FAILS = 5;
const PIN_RESET_MS = 24 * 3_600_000;
const MEM_MS = 10_000;
const OFF_TEXT = '⏻ **ASTRIX está apagado en este momento.** Lo ha apagado su creador y volverá pronto. Mientras tanto no atiende comandos ni botones.';

const cache = () => require('@vercel/functions').getCache({ namespace: 'astrix-interruptor' });
const isSelf = () => !!changeFn || require('./link').isSelf();
let mem = null; // { at, s }
let noCache = false; // la caché compartida no guarda nada: se lee la base de datos menos a menudo
let changeFn = null;
let timers = [];

// ───────────────────────── Estado ─────────────────────────
const offNow = (s, now = Date.now()) => !!s?.off && now >= s.off.at && (!s.off.until || now < s.off.until);
const pendingNow = (s, now = Date.now()) => !!s?.off && now < s.off.at;

function keep(s) {
  const was = offNow(mem?.s);
  const first = !mem;
  mem = { at: Date.now(), s };
  if (changeFn && (first || was !== offNow(s))) changeFn(offNow(s));
  if (changeFn) arm();
}
/** Solo en el bot 24 h: despertarse justo cuando toca apagarse o volver a encenderse. */
function arm() {
  timers.forEach(clearTimeout);
  timers = [];
  const o = mem?.s?.off;
  for (const t of [o?.at, o?.until]) {
    if (!t || t <= Date.now()) continue;
    const x = setTimeout(async () => {
      await load().catch(() => {}); // por si se ha cancelado desde el último aviso
      changeFn?.(offNow(mem?.s));
    }, Math.min(t - Date.now() + 50, 2 ** 31 - 1));
    x.unref?.();
    timers.push(x);
  }
}
async function load() {
  const s = (await db.kvGet(K.state)) || { v: 0, off: null };
  await share(s);
  keep(s);
  return s;
}
async function share(s) {
  await cache().set('estado', s, { ttl: 86_400 }).catch(() => {});
  noCache = !isSelf() && (await cache().get('estado').catch(() => null))?.v !== s.v;
}
/** El estado. En la web: memoria (10 s), caché y, como mucho una vez al día, la base de datos. Nunca lanza errores. */
async function get() {
  if (mem && (isSelf() || Date.now() - mem.at < (noCache ? 60 * MEM_MS : MEM_MS))) return mem.s;
  try {
    const s = isSelf() ? null : await cache().get('estado').catch(() => null);
    if (s) { keep(s); return s; }
    return await load();
  } catch (err) {
    console.error('[interruptor]', err?.message || err);
    return mem?.s || { v: 0, off: null };
  }
}
const isOff = () => offNow(mem?.s);
const check = async () => offNow(await get());

/** El bot 24 h recibe el estado con la respuesta de su aviso. */
function absorb(s) {
  if (s && Number(s.v) >= (mem?.s?.v || 0)) keep(s);
}
/** La web, si el bot 24 h dice que sabe algo más nuevo (se ha encendido desde el privado con la web parada). */
async function newer(v) {
  if (Number(v) > ((await get()).v || 0)) await load().catch(() => {});
}
async function save(off) {
  const s = { v: Date.now(), off };
  await db.kvSet(K.state, s);
  await share(s);
  keep(s);
  if (process.env.ASTRIX_FRONT && process.send) process.send({ power: true }); // el bot está en este mismo servidor: al momento
  return s;
}
/** Bot 24 h: `fn(apagado)` cada vez que cambie. Lee la base de datos una vez, antes de conectarse. */
async function watch(fn) {
  await load().catch((err) => console.error('[interruptor]', err?.message || err));
  changeFn = fn;
  arm();
  return isOff();
}

// ───────────────────────── Nada sale hacia Discord ─────────────────────────
const free = new AsyncLocalStorage();
// Lo que sí puede salir apagado: contestar «está apagado» y los ajustes de la aplicación
const ALLOWED = /^\/(?:interactions|applications|oauth2)\//;
/** Las respuestas a comandos van por /webhooks/<aplicación>; los demás webhooks son mensajes normales del bot. */
const isReply = (route, client) => { const id = /^\/webhooks\/(\d+)\//.exec(route)?.[1]; return !!id && (id === client?.user?.id || id === process.env.CLIENT_ID); };
function guard(client, rest = client?.rest) {
  if (!rest?.request || rest.__powerGuard) return rest;
  rest.__powerGuard = true;
  const send = rest.request.bind(rest);
  rest.request = async (o) => {
    if (o.method !== 'GET' && !free.getStore() && !ALLOWED.test(o.fullRoute) && !isReply(o.fullRoute, client) && await check()) {
      throw Object.assign(new Error('ASTRIX está apagado.'), { code: 'POWER_OFF', status: 503 });
    }
    return send(o);
  };
  return rest;
}

// ───────────────────────── Avisos al creador ─────────────────────────
const RED = 0xf43f5e;
const GREEN = 0x22c55e;
const AMBER = 0xffb020;
const embed = (color, title, description) => ({ color, title, description, footer: { text: 'ASTRIX · Interruptor general' }, timestamp: new Date().toISOString() });
const button = (id, label, style = 3) => ({ type: 1, components: [{ type: 2, style, label, custom_id: id }] });
const dm = (client, uid, body) => free.run(true, async () => {
  const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
  return client.rest.post(Routes.channelMessages(ch.id), { body });
});
const tell = (client, uid, body) => dm(client, uid, body).catch((err) => { console.error('[interruptor] privado', err?.message || err); });
const at = (ms, f = 'R') => `<t:${Math.round(ms / 1000)}:${f}>`;

async function note(what, extra = {}) {
  const list = (await db.kvGet(K.log).catch(() => null)) || [];
  await db.kvSet(K.log, [{ t: Date.now(), what, ...extra }, ...list].slice(0, 30)).catch(() => {});
  console.log(`[interruptor] ${what}`);
}

// ───────────────────────── Seguridad ─────────────────────────
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const digest = (salt, text) => crypto.createHash('sha256').update(`${salt}:${text}`).digest('hex');
const err400 = (m) => { throw new Error(m); };

function goodPin(pin) {
  const p = String(pin || '');
  if (!/^\d{6,12}$/.test(p)) err400('El PIN tiene que tener entre 6 y 12 números.');
  const step = new Set([...p].slice(1).map((c, i) => Number(c) - Number(p[i])));
  if (step.size === 1 && [0, 1, -1].includes([...step][0])) err400('Ese PIN es demasiado fácil: no pongas números iguales ni seguidos.');
  return p;
}
/** El PIN guardado (cifrado) o null si no hay, o si se pidió olvidarlo y ya han pasado las 24 h. */
async function pinNow() {
  const p = await db.kvGet(K.pin);
  return p && !(p.dropAt && Date.now() >= p.dropAt) ? p : null;
}
const hashPin = async (pin, salt) => (await scrypt(String(pin), salt, 32)).toString('hex');

/** Un solo intento a la vez: así no se pueden probar muchos códigos en paralelo. */
async function alone(fn) {
  if (!(await db.lock('power:try', 15_000))) err400('Hay otro intento en marcha. Espera unos segundos.');
  try { return await fn(); } finally { await db.kvDel('power:try').catch(() => {}); }
}
async function lockedUntil() {
  const f = await db.kvGet(K.fails);
  return f?.until > Date.now() ? f.until : 0;
}
async function notLocked() {
  const u = await lockedUntil();
  if (u) err400(`Interruptor bloqueado por demasiados fallos. Se desbloquea en ${Math.ceil((u - Date.now()) / 60_000)} min.`);
}
async function failed(client, user, what) {
  const n = ((await db.kvGet(K.fails))?.n || 0) + 1;
  if (n >= MAX_FAILS) {
    await db.kvSet(K.fails, { n: 0, until: Date.now() + LOCK_MS }, LOCK_MS);
    await db.kvDel(K.code);
    await note('Bloqueado una hora por 5 fallos', { bad: true });
    await tell(client, user.id, { embeds: [embed(RED, '🚨 Interruptor bloqueado', `Alguien ha fallado **${MAX_FAILS} veces** el código o el PIN del interruptor de ASTRIX desde tu cuenta. Queda bloqueado una hora.\n\nSi no has sido tú, cambia ya la contraseña de Discord: eso también te saca de todos los dispositivos.`)] });
    err400('Demasiados fallos. El interruptor queda bloqueado una hora y te he avisado por privado.');
  }
  await db.kvSet(K.fails, { n }, LOCK_MS);
  await note(`Fallo al ${what}`, { bad: true });
  err400(`El código o el PIN no es correcto. Te quedan ${MAX_FAILS - n} intentos.`); // no se dice cuál de los dos
}
async function goodCode(user, purpose, code) {
  const c = await db.kvGet(K.code);
  return !!c && c.uid === user.id && c.purpose === purpose && Date.now() < c.exp && same(c.h, digest(c.salt, String(code || '').replace(/\D/g, '')));
}
async function goodSaved(pin) {
  const p = await pinNow();
  return !!p && same(p.h, await hashPin(String(pin || ''), p.salt));
}

const PURPOSE = { pin: 'guardar tu PIN del interruptor', off: 'apagar ASTRIX en todos los servidores', forgot: 'olvidar tu PIN del interruptor' };
/** Manda por privado un código de 6 cifras que solo vale para una cosa y una vez. */
async function sendCode(client, user, purpose) {
  if (!Object.hasOwn(PURPOSE, purpose)) err400('Petición no válida.');
  await notLocked();
  if (!(await db.lock('power:code:wait', 30_000))) err400('Acabas de pedir un código. Espera 30 segundos para pedir otro.');
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const salt = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + CODE_MS;
  await db.kvSet(K.code, { uid: user.id, purpose, salt, h: digest(salt, code), exp }, CODE_MS);
  try {
    await dm(client, user.id, { embeds: [embed(purpose === 'off' ? RED : AMBER, `🔐 ${code.slice(0, 3)} ${code.slice(3)}`,
      `Este código sirve para **${PURPOSE[purpose]}**. Caduca ${at(exp)}.\n\nNo se lo des a nadie. Si no lo has pedido tú, alguien está usando tu cuenta en el panel: cambia la contraseña de Discord.`)] });
  } catch (err) {
    await Promise.all([db.kvDel(K.code), db.kvDel('power:code:wait')]);
    console.error('[interruptor] privado', err?.message || err);
    err400('No te puedo escribir por privado en Discord. Activa los mensajes directos en un servidor donde esté ASTRIX y prueba otra vez.');
  }
  await note(`Código pedido para ${PURPOSE[purpose]}`);
  return { exp };
}

const setPin = (client, user, { code, pin, old }) => alone(async () => {
  await notLocked();
  const p = goodPin(pin);
  const has = await pinNow();
  const [okCode, okOld] = [await goodCode(user, 'pin', code), !has || await goodSaved(old)];
  if (!okCode || !okOld) await failed(client, user, 'cambiar el PIN');
  const salt = crypto.randomBytes(16).toString('hex');
  await db.kvSet(K.pin, { salt, h: await hashPin(p, salt), at: Date.now() });
  await Promise.all([db.kvDel(K.code), db.kvDel(K.fails)]);
  await note(has ? 'PIN cambiado' : 'PIN creado');
  await tell(client, user.id, { embeds: [embed(GREEN, has ? '🔑 PIN cambiado' : '🔑 PIN creado', 'Hará falta para apagar ASTRIX. Si no has sido tú, cambia la contraseña de Discord.')] });
});

/** PIN olvidado: se borra solo a las 24 h, para que quien robe la cuenta no pueda quitarlo de golpe. */
const forgetPin = (client, user, { code }) => alone(async () => {
  await notLocked();
  const p = await pinNow();
  if (!p) err400('No hay ningún PIN guardado.');
  if (!(await goodCode(user, 'forgot', code))) await failed(client, user, 'olvidar el PIN');
  const dropAt = Date.now() + PIN_RESET_MS;
  await db.kvSet(K.pin, { ...p, dropAt });
  await db.kvDel(K.code);
  await note('PIN olvidado: se borra en 24 h');
  await tell(client, user.id, { embeds: [embed(AMBER, '🔑 Tu PIN se borrará', `Se borra ${at(dropAt)} y podrás poner otro. Si no lo has pedido tú, pulsa el botón y cambia la contraseña de Discord.`)], components: [button('power:keep', 'Quedarme con el PIN')] });
});
async function keepPin() {
  const p = await pinNow();
  if (!p?.dropAt) return false;
  delete p.dropAt;
  await db.kvSet(K.pin, p);
  await note('Se conserva el PIN');
  return true;
}

// ───────────────────────── Apagar y encender ─────────────────────────
const shutdown = (client, user, { code, pin, phrase, hours, why }) => alone(async () => {
  await notLocked();
  if ((await load()).off && (offNow(mem.s) || pendingNow(mem.s))) err400('ASTRIX ya está apagado o a punto de apagarse.');
  if (!(await pinNow())) err400('Primero crea tu PIN.');
  if (String(phrase || '').trim() !== PHRASE) err400(`Escribe «${PHRASE}» tal cual, en mayúsculas.`);
  const h = Number(hours);
  if (!HOURS.includes(h)) err400('Elige cuánto tiempo.');
  const [okCode, okPin] = [await goodCode(user, 'off', code), await goodSaved(pin)];
  if (!okCode || !okPin) await failed(client, user, 'apagar');
  await Promise.all([db.kvDel(K.code), db.kvDel(K.fails)]);
  const start = Date.now() + COUNTDOWN_MS;
  const off = { id: crypto.randomBytes(6).toString('hex'), at: start, until: h ? start + h * 3_600_000 : null, by: user.id, why: String(why || '').trim().slice(0, 200) };
  await save(off);
  await note(`Apagado de ${h ? `${h} h` : 'duración sin límite'}`, { why: off.why || undefined });
  await tell(client, user.id, { embeds: [embed(RED, '⏻ ASTRIX se apaga en todos los servidores',
    `Se apaga ${at(start)}. ${off.until ? `Vuelve solo ${at(off.until, 'f')}.` : 'No vuelve hasta que lo enciendas tú.'}\n\nMientras esté apagado **ningún servidor tiene protección**. Con el botón lo cancelas o lo enciendes cuando quieras.`)],
  components: [button(`power:on:${off.id}`, 'Cancelar o encender')] });
  return view();
});

async function turnOn(client, uid, how) {
  const s = await load();
  if (!offNow(s) && !pendingNow(s)) return null;
  const was = pendingNow(s) ? 'cancelado' : 'encendido';
  await save(null);
  await note(was === 'cancelado' ? `Apagado cancelado ${how}` : `Encendido ${how}`);
  if (how !== 'desde el privado') await tell(client, uid, { embeds: [embed(GREEN, was === 'cancelado' ? '✅ Apagado cancelado' : '✅ ASTRIX vuelve a estar encendido', 'Todos los servidores están protegidos otra vez en menos de un minuto.')] });
  return was;
}
/** Desde el panel: durante la cuenta atrás basta con la sesión; ya apagado, el PIN. */
const powerOn = (client, user, { pin }) => alone(async () => {
  if (offNow(await load())) {
    await notLocked();
    if (!(await goodSaved(pin))) await failed(client, user, 'encender');
    await db.kvDel(K.fails);
  }
  await turnOn(client, user.id, 'desde el panel');
  return view();
});

/** Botones de los privados. Devuelve el texto de la respuesta. */
async function press(client, customId, uid) {
  if (!(await require('./premium').isOwner(client, uid).catch(() => false))) return 'Solo el creador de ASTRIX puede usar este botón.';
  const [, action, id] = customId.split(':');
  if (action === 'keep') return (await keepPin()) ? '🔑 Hecho: tu PIN sigue igual.' : 'No había nada que cancelar.';
  const s = await load();
  if (action !== 'on' || s.off?.id !== id) return 'Este botón es de un apagado anterior: ya no hace nada.';
  const was = await turnOn(client, uid, 'desde el privado');
  return !was ? 'ASTRIX ya está encendido.' : was === 'cancelado' ? '✅ Cancelado: ASTRIX no se apaga.' : '✅ ASTRIX se está encendiendo. En menos de un minuto protege otra vez todos los servidores.';
}

/** Interacción tal como llega de Discord (web): la respuesta que hay que dar, o null si sigue su camino normal. */
async function answerRaw(client, raw) {
  const id = raw.data?.custom_id || '';
  if (raw.type === 3 && id.startsWith('power:')) return { type: 4, data: { content: await press(client, id, raw.user?.id || raw.member?.user?.id), flags: MessageFlags.Ephemeral } };
  if (!(await check())) return null;
  return raw.type === 4 ? { type: 8, data: { choices: [] } } : { type: 4, data: { content: OFF_TEXT, flags: MessageFlags.Ephemeral } };
}
/** Lo mismo para el bot 24 h. true = ya está contestada. */
async function answer(interaction) {
  if (interaction.isButton?.() && interaction.customId.startsWith('power:')) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await interaction.editReply({ content: await press(interaction.client, interaction.customId, interaction.user.id) });
    return true;
  }
  if (!isOff()) return false;
  if (interaction.isAutocomplete()) await interaction.respond([]).catch(() => {});
  else if (interaction.isRepliable()) await interaction.reply({ content: OFF_TEXT, flags: MessageFlags.Ephemeral }).catch(() => {});
  return true;
}

// ───────────────────────── Panel ─────────────────────────
async function view() {
  let s = await load();
  if (s.off?.until && Date.now() >= s.off.until) {
    const t = s.off.until;
    s = await save(null);
    const list = (await db.kvGet(K.log).catch(() => null)) || [];
    await db.kvSet(K.log, [{ t, what: 'Encendido solo al acabar el tiempo' }, ...list].slice(0, 30)).catch(() => {});
  }
  const [pin, locked, log] = await Promise.all([pinNow(), lockedUntil(), db.kvGet(K.log).catch(() => null)]);
  return {
    now: Date.now(), phrase: PHRASE, hours: HOURS,
    state: offNow(s) ? 'off' : pendingNow(s) ? 'pending' : 'on',
    at: s.off?.at || null, until: s.off?.until || null, why: s.off?.why || '',
    pin: !!pin, pinDropAt: pin?.dropAt || null, locked: locked || null, log: (log || []).slice(0, 12),
  };
}
/** Lo que ve cualquiera en el panel: si está apagado y hasta cuándo. Sin tocar la base de datos. */
async function banner() {
  const s = await get();
  return offNow(s) ? { until: s.off.until || null } : null;
}

module.exports = {
  PHRASE, get, load, check, isOff, absorb, newer, watch, guard, sendCode, setPin, forgetPin, keepPin, shutdown, powerOn, answerRaw, answer, view, banner,
  version: () => mem?.s?.v || 0,
  _reset() { mem = null; noCache = false; changeFn = null; timers.forEach(clearTimeout); timers = []; },
};
