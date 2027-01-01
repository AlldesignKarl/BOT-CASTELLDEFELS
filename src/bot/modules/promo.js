/**
 * «Dar a conocer»: página privada de la cuenta creadora con todo listo para publicar ASTRIX en más sitios.
 * No publica nada en webs ajenas: cada una pide la cuenta del creador. Lo único que cambia algo fuera es «Poner en
 * Discord» (descripción, etiquetas y fondo del perfil del bot), y solo al pulsarlo.
 */
const fs = require('fs');
const path = require('path');
const { Routes } = require('discord.js');
const db = require('../../database');
const seo = require('../../web/seo');

const DONE = 'promo:done';
const DIR = path.join(__dirname, '..', '..', '..', 'assets', 'promo');
const FILES = [
  { file: 'astrix-video.mp4', name: 'Vídeo vertical', use: 'TikTok, Reels y Shorts' },
  { file: 'escudo.webp', name: 'Imagen grande', use: 'Publicaciones y fondo de tarjeta' },
  { file: 'portada.jpg', name: 'Portada', use: 'Listas de bots y enlaces' },
  { file: 'banner.jpg', name: 'Fondo de perfil', use: 'Perfil del bot y cabeceras' },
  { file: 'historia.jpg', name: 'Imagen vertical', use: 'Historias' },
];
/** `need`: lo que piden. `lang`: idioma en el que conviene escribir. */
const LISTS = [
  { id: 'topgg', name: 'top.gg', url: 'https://top.gg/bot/new', need: 'Ya lo enviaste. Mira si está aprobado: el bot tiene que estar encendido cuando lo revisen.' },
  { id: 'dbl', name: 'Discord Bot List', url: 'https://discordbotlist.com/bots/new', need: 'Entrar con Discord y pegar el texto largo.' },
  { id: 'dbgg', name: 'Discord Bots (bots.gg)', url: 'https://discord.bots.gg', need: 'Entrar con Discord y pedir que añadan el bot. Texto en inglés.' },
  { id: 'disforge', name: 'Disforge', url: 'https://disforge.com/bots', need: 'Entrar con Discord. Aquí también puedes publicar servidores.' },
  { id: 'botlistme', name: 'botlist.me', url: 'https://botlist.me/add', need: 'Piden al menos 5 comandos propios y un comando de ayuda (ASTRIX los tiene), y entrar en su servidor.' },
  { id: 'del', name: 'Discord Extreme List', url: 'https://discordextremelist.xyz', need: 'Piden política de privacidad: usa el enlace de abajo.' },
  { id: 'discordme', name: 'discord.me', url: 'https://discord.me/bots', need: 'Tiene una sección de bots en español.' },
];
const TAGS = ['Seguridad', 'Antiraid', 'Antinuke', 'Moderación', 'Tickets'];
const ABOUT = 'Seguridad de verdad para tu servidor: antinuke, antiraid, canal trampa y copia de canales y roles. También tickets, verificación y roleplay.';

const CALL = { es: 'Pruébalo gratis', en: 'Try it for free' };
function texts(b) {
  return {
    es: {
      short: 'Bot de seguridad gratis: antinuke, antiraid, canal trampa y copia de canales y roles.',
      medium: `ASTRIX protege tu servidor de Discord las 24 horas. Si alguien empieza a borrar canales o a banear en masa, le quita los permisos, recupera lo borrado y te cuenta qué ha pasado.\n\nTambién lleva tickets, verificación, sanciones y turnos, y se configura desde la web.\n\n${CALL.es}: ${b}`,
      long: `# ASTRIX\n\n**Seguridad de verdad para tu servidor de Discord, en español.**\n\n## Qué hace\n- **Antinuke**: frena a quien borra canales o roles, banea en masa o reparte permisos, y recupera lo borrado.\n- **Antiraid**: reconoce entradas masivas, cuentas hechas en serie y bots de spam.\n- **Canal trampa**: el bot que escribe ahí, cae.\n- **Mente de ASTRIX**: aprende cómo trabaja tu staff, investiga lo raro y te explica lo que decide.\n- **Lista negra global** compartida entre todos los servidores con ASTRIX.\n- **Copia de seguridad** de canales, roles y permisos.\n- **Simulacro**: 12 ataques contra tus ajustes sin tocar nada, para que lo compruebes tú.\n\n## Y además\nTickets con transcripción, verificación con captcha, sanciones, turnos, sugerencias, sorteos, bienvenidas y mucho más para servidores de roleplay.\n\n## Empezar\n1. Añade ASTRIX.\n2. Entra en el panel: ${b}\n3. Pulsa «Simulacro» y mira qué aguanta tu servidor.\n\nLa seguridad es gratis siempre. El resto del plan gratis llega hasta 1.000 miembros por servidor, y con Premium no hay máximo.\n\nPrivacidad: ${b}/privacidad · Condiciones: ${b}/condiciones`,
      video: 'Tu servidor de Discord puede desaparecer en segundos. ASTRIX lo protege gratis: antinuke, antiraid y canal trampa. Enlace en el perfil.\n\n#discord #discordbot #servidordiscord #seguridad #roblox #erlc #roleplay',
      tags: 'seguridad, antiraid, antinuke, moderación, tickets, verificación, roleplay, español',
    },
    en: {
      short: 'Free security bot: anti-nuke, anti-raid, trap channel, and channel and role backups.',
      medium: `ASTRIX protects your Discord server around the clock. If someone starts deleting channels or mass-banning, it removes their permissions, restores what was deleted and tells you what happened.\n\nIt also handles tickets, verification, moderation cases and shifts, all from a web dashboard.\n\n${CALL.en}: ${b}`,
      long: `# ASTRIX\n\n**Real security for your Discord server.** Dashboard in English and Spanish; bot messages are in Spanish.\n\n## What it does\n- **Anti-nuke**: stops anyone deleting channels or roles, mass-banning or handing out permissions, and restores what was deleted.\n- **Anti-raid**: recognises mass joins, batch-made accounts and spam bots.\n- **Trap channel**: any bot that posts there gets caught.\n- **ASTRIX Mind**: learns how your staff works, looks into anything unusual and explains its decisions.\n- **Global blacklist** shared by every server with ASTRIX.\n- **Backups** of channels, roles and permissions.\n- **Drill**: 12 attacks against your settings without touching anything, so you can check for yourself.\n\n## Also included\nTickets with transcripts, captcha verification, moderation cases, shifts, suggestions, giveaways, welcomes and much more for roleplay servers.\n\n## Getting started\n1. Add ASTRIX.\n2. Open the dashboard: ${b}\n3. Run the drill and see what your server can withstand.\n\nSecurity is always free. The rest of the free plan covers servers of up to 1,000 members; Premium has no limit.\n\nPrivacy: ${b}/en/privacy · Terms: ${b}/en/terms`,
      video: 'Your Discord server can vanish in seconds. ASTRIX protects it for free: anti-nuke, anti-raid and a trap channel. Link in bio.\n\n#discord #discordbot #discordserver #security #roblox #erlc #roleplay',
      tags: 'security, anti-raid, anti-nuke, moderation, tickets, verification, roleplay, spanish',
    },
  };
}

const rest = (client) => client.rest;
const cdn = (id, hash) => (hash ? `https://cdn.discordapp.com/banners/${id}/${hash}.png?size=1024` : null);

async function view(client) {
  const s = await seo.status();
  const [app, me] = await Promise.all([Routes.currentApplication(), Routes.user('@me')].map((r) => rest(client).get(r, { signal: AbortSignal.timeout(6000) }).catch(() => null)));
  const b = s.base;
  return {
    base: b, contact: s.contact || '', google: s.google || '', indexnow: s.indexnow ? { ok: s.indexnow.ok, at: s.indexnow.at, n: s.indexnow.n } : null, pages: s.pages,
    done: (await db.kvGet(DONE).catch(() => null)) || {}, lists: LISTS, texts: texts(b),
    links: { invite: `${b}/invite`, web: `${b}/`, privacy: `${b}/privacidad`, terms: `${b}/condiciones` },
    files: FILES.filter((f) => fs.existsSync(path.join(DIR, f.file))).map((f) => ({ ...f, size: fs.statSync(path.join(DIR, f.file)).size })),
    app: { ok: !!app, now: app ? { about: app.description || '', tags: app.tags || [], banner: cdn(me?.id, me?.banner) } : null, about: ABOUT, tags: TAGS },
  };
}

async function mark(id, on) {
  if (!LISTS.some((l) => l.id === id)) throw new Error('Ese sitio no está en la lista.');
  const done = (await db.kvGet(DONE)) || {};
  if (on) done[id] = Date.now(); else delete done[id];
  await db.kvSet(DONE, done);
}

/** Cambia el perfil del bot en Discord. Cada parte se elige; si una falla, se dice cuál. */
async function setApp(client, { about, tags, banner } = {}) {
  const body = {};
  if (typeof about === 'string') {
    const t = about.trim();
    if (!t || t.length > 400) throw new Error('La descripción tiene que tener entre 1 y 400 letras.');
    body.description = t;
  }
  if (tags) body.tags = TAGS;
  const failed = [];
  const say = (what) => (err) => { console.error('[dar a conocer]', what, err?.message || err); failed.push(what); };
  if (!Object.keys(body).length && !banner) throw new Error('Elige al menos una cosa.');
  if (Object.keys(body).length) await rest(client).patch(Routes.currentApplication(), { body, signal: AbortSignal.timeout(12_000) }).catch(say('la descripción y las etiquetas'));
  if (banner) {
    const img = await fs.promises.readFile(path.join(DIR, 'banner.jpg'));
    await rest(client).patch(Routes.user('@me'), { body: { banner: `data:image/jpeg;base64,${img.toString('base64')}` }, signal: AbortSignal.timeout(15_000) }).catch(say('el fondo del perfil'));
  }
  if (failed.length) throw new Error(`Discord no ha dejado cambiar ${failed.join(' ni ')}. Espera unos minutos y prueba otra vez.`);
}

module.exports = { view, mark, setApp, LISTS, TAGS, ABOUT };
