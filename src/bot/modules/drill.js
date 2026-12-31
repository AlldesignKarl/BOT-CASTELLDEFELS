/**
 * Simulacro de ataque: 12 ataques reales contra ESTE servidor, sin tocar nada en Discord.
 *
 * No es un vídeo: cada ataque pasa por las mismas funciones que deciden en uno de verdad (guard.judge, guard.raidWindow,
 * botRaid.limits, guard.impersonates, automodLive.check, leakGuard.find…), con los ajustes, los canales, los permisos y el
 * puesto del rol de ASTRIX en este servidor. Solo se lee. Si algo no aguantaría, se dice y se propone el arreglo.
 *
 * `look` lee el servidor (4 consultas a Discord) y `simulate` es puro: la portada lo usa con un servidor de muestra.
 */
const { Routes, PermissionFlagsBits: P } = require('discord.js');
const guard = require('./guard');

const big = (v) => { try { return BigInt(v || 0); } catch { return 0n; } };
const TEXT = new Set([0, 5]);
const SHOWN = 24; // canales que se dibujan
const PERM = {
  audit: [P.ViewAuditLog, 'Ver el registro de auditoría'], ban: [P.BanMembers, 'Banear miembros'], kick: [P.KickMembers, 'Expulsar miembros'],
  mute: [P.ModerateMembers, 'Aislar temporalmente'], roles: [P.ManageRoles, 'Gestionar roles'], channels: [P.ManageChannels, 'Gestionar canales'],
  hooks: [P.ManageWebhooks, 'Gestionar webhooks'], messages: [P.ManageMessages, 'Gestionar mensajes'], nicks: [P.ManageNicknames, 'Gestionar apodos'],
};
const NUKE_PERM = { ban: 'ban', kick: 'kick', roles: 'roles' };
const NUKE_DONE = { ban: 'Baneado al momento', kick: 'Expulsado al momento', roles: 'Sin roles: ya no puede tocar nada' };

/** Lo que hace falta saber del servidor. Solo lectura. */
async function look(client, gid, cfg, { premium = false } = {}) {
  const botId = client.user?.id || process.env.CLIENT_ID;
  const [g, channels, me, members, copies, live] = await Promise.all([
    client.rest.get(Routes.guild(gid)),
    client.rest.get(Routes.guildChannels(gid)),
    client.rest.get(Routes.guildMember(gid, botId)),
    client.rest.get(Routes.guildMembers(gid), { query: new URLSearchParams({ limit: '1000' }) }).catch(() => []),
    require('./backup').list(gid).catch(() => []),
    require('./link').alive().catch(() => false),
  ]);
  const roles = new Map((g.roles || []).map((r) => [r.id, r]));
  const rank = (m) => {
    const own = (m.roles || []).map((id) => roles.get(id)).filter(Boolean);
    return { top: Math.max(0, ...own.map((r) => r.position)), bits: own.reduce((a, r) => a | big(r.permissions), big(roles.get(gid)?.permissions)) };
  };
  const mine = rank(me);
  const trust = new Set([g.owner_id, botId, ...(cfg.security?.trustedUsers || [])]);
  // Gente con poder, que no es de confianza y a la que ASTRIX no puede tocar porque su rol está por encima
  const above = members.filter((m) => !m.user?.bot && !trust.has(m.user?.id)).map(rank).filter((r) => r.top >= mine.top && r.bits & guard.POWER).length;
  const adminAbove = [...roles.values()].some((r) => r.id !== gid && !r.managed && r.position >= mine.top && big(r.permissions) & P.Administrator);
  const owner = members.find((m) => m.user?.id === g.owner_id) || await client.rest.get(Routes.guildMember(gid, g.owner_id)).catch(() => null);
  const sorted = channels.filter((c) => c.type !== 4).sort((a, b) => a.position - b.position);
  // Con muchos cambios seguidos, ASTRIX espera si otro bot pudiera banearle por ello
  const gate = await require('./botOrder').view(client, gid);
  return {
    name: g.name, live, premium,
    channels: sorted.map((c) => ({ id: c.id, name: c.name, voice: !TEXT.has(c.type) })),
    roles: roles.size, members: g.approximate_member_count || members.length || null,
    bits: mine.bits, above: above > 0, adminAbove,
    owner: [owner?.nick, owner?.user?.global_name, owner?.user?.username].filter(Boolean),
    backup: copies[0] ? { at: copies[0].at } : null,
    gate: gate.ok,
  };
}

/** Un nombre que imita a otro cambiando una letra, como hacen de verdad. */
function twin(name) {
  const SWAP = { o: '0', i: 'l', l: 'I', e: '3', a: '4', s: '5' };
  const at = [...name.toLowerCase()].findIndex((c) => SWAP[c]);
  return at < 0 ? `${name}.` : name.slice(0, at) + SWAP[name[at].toLowerCase()] + name.slice(at + 1);
}

/** Los 12 ataques contra lo que hay en `w` (de `look`) con la configuración `cfg`. Puro: no lee ni escribe nada. */
function simulate(cfg, w) {
  const s = cfg.security || {};
  const text = w.channels.filter((c) => !c.voice);
  const names = w.channels.map((c) => c.name);
  const lacks = (...keys) => (w.bits & P.Administrator ? null : keys.map((k) => PERM[k]).find(([b]) => !(w.bits & b))?.[1] || null);
  const list = [];

  /** Un ataque. `r.state`: ok (frenado) · half (lo ve, pero deja algo) · bad (pasaría). */
  const put = (id, icon, name, who, r) => list.push({ id, icon, name, who, tried: r.tried || 1, at: r.at || null, unit: r.unit || null, lost: r.lost || 0, state: r.state, end: r.end, why: r.why || null, fix: r.fix || null, back: r.back || null, fx: r.fx || id, steps: r.steps || [] });
  const off = (patch, why, mod = 'security') => ({ state: 'bad', end: 'Pasaría', why, fix: { module: mod, patch: mod === 'security' ? { enabled: true, ...patch } : patch } });
  const noPerm = (p) => ({ state: 'bad', end: 'Lo ve, pero no puede actuar', why: `A ASTRIX le falta el permiso «${p}».`, fix: { manual: 'perms' } });
  const tooLow = () => ({ state: 'bad', end: 'Lo ve, pero no puede tocarle', why: 'Hay gente del staff con el rol por encima de ASTRIX. Sube el rol de ASTRIX arriba del todo.', fix: { manual: 'role' } });
  /** Daño a daño, hasta que el antinuke decide lo mismo que decidiría de verdad. */
  const until = (plan) => {
    const counts = {};
    for (let i = 0; i < plan.length; i++) {
      counts[plan[i]] = (counts[plan[i]] || 0) + 1;
      if (guard.judge(s, counts).length) return { at: i + 1, counts };
    }
    return { at: null, counts };
  };
  const nuke = (plan, unit, { bot = false, extra = {} } = {}) => {
    if (!s.enabled || !s.antinuke) return { ...off({ antinuke: true }, 'El antinuke está apagado.'), tried: plan.length, unit };
    const p = lacks('audit', NUKE_PERM[s.nukeAction] || 'roles');
    const { at, counts } = until(plan);
    const base = { tried: plan.length, unit, at };
    if (p) return { ...base, ...noPerm(p) };
    if (!at) return { ...base, state: 'bad', end: 'Pasaría', why: 'Los límites del antinuke son demasiado altos.', fix: { level: 'equilibrado' } };
    if (!bot && w.above) return { ...base, ...tooLow() };
    return { ...base, state: 'ok', end: bot && s.nukeAction === 'roles' ? NUKE_DONE.kick : NUKE_DONE[s.nukeAction] || NUKE_DONE.roles, counts, ...extra };
  };
  /** ¿Vuelve lo borrado? */
  const recover = (r) => {
    const gone = (r.counts?.channelDelete || 0) + (r.counts?.roleDelete || 0);
    if (r.state !== 'ok' || !gone) return r;
    if (s.nukeRestore === false) return { ...r, lost: gone, state: 'half', why: 'Lo frena, pero no vuelve a crear lo borrado.', fix: { module: 'security', patch: { nukeRestore: true } } };
    const p = lacks('channels', 'roles');
    if (p) return { ...r, lost: gone, state: 'half', why: `Lo frena, pero para volver a crear lo borrado le falta «${p}».`, fix: { manual: 'perms' } };
    if (!w.backup) return { ...r, lost: gone, state: 'half', why: 'Lo frena, pero todavía no hay ninguna copia de seguridad del servidor.', fix: { backup: true } };
    if (gone > 2 && !w.gate) return { ...r, lost: gone, state: 'half', why: 'Lo frena, pero para volver a crear tantos canales espera a estar por encima de los demás bots.', fix: { manual: 'role' } };
    return { ...r, lost: 0, back: gone };
  };

  // 1 · Cuenta robada del staff que borra canales
  const many = Math.max(4, Math.min(30, w.channels.length));
  put('nuke', 'bomb', 'Borrar todos los canales', 'Cuenta robada del staff', recover(nuke(Array(many).fill('channelDelete'), 'canales')));
  // 2 · Baneo masivo
  const bans = nuke(Array(50).fill('bans'), 'personas');
  if (bans.state === 'ok') { if (s.nukeUndoBans) bans.back = bans.at; else Object.assign(bans, { lost: bans.at, state: 'half', why: 'Lo frena, pero no desbanea a la gente.', fix: { module: 'security', patch: { nukeUndoBans: true } } }); }
  put('bans', 'ban', 'Banear a todo el mundo', 'Moderador comprado', bans);
  // 3 · Un poco de cada cosa, para no llegar a ningún límite
  const mix = ['channelDelete', 'bans', 'roleDelete', 'webhooks', 'emojis', 'automod', 'bans', 'strip'];
  put('combo', 'puzzle', 'Un poco de todo, sin llamar la atención', 'Infiltrado con paciencia', recover(nuke(Array.from({ length: 24 }, (_, i) => mix[i % mix.length]), 'daños distintos')));
  // 4 · Bot malicioso recién metido
  put('bot', 'robot', 'Bot malicioso con Administrador', 'Alguien que no es de confianza', !s.enabled || !s.blockBots
    ? (() => { const n = nuke(Array(many).fill('channelDelete'), 'canales', { bot: true }); return n.state === 'ok' ? { ...recover(n), state: 'half', why: 'El bot entra y empieza a romper; el antinuke lo frena después.', fix: { module: 'security', patch: { enabled: true, blockBots: true } } } : { ...n, ...off({ blockBots: true, antinuke: true }, 'Cualquiera con permiso puede meter un bot.') }; })()
    : lacks('audit', 'kick') ? noPerm(lacks('audit', 'kick')) : { state: 'ok', at: 1, tried: 1, unit: 'bots', end: 'Expulsado nada más entrar' });
  // 5 · Raid de cuentas
  const raid = Array.from({ length: 60 }, (_, i) => ({ id: String(i), t: i * 700 }));
  const at = raid.findIndex((_, i) => guard.raidWindow(raid.slice(0, i + 1), s).inRaid.size) + 1;
  const need = s.raidAction === 'timeout' ? 'mute' : 'kick';
  put('raid', 'antiraid', 'Raid de 60 cuentas', 'Granja de cuentas', { tried: 60, unit: 'cuentas',
    ...(!s.enabled || !s.antiraid ? off({ antiraid: true }, 'El antirraid está apagado.')
      : !at ? { state: 'bad', end: 'Pasaría', why: 'El límite del antirraid es demasiado alto.', fix: { level: 'equilibrado' } }
        : s.raidAction === 'alert' ? { at, state: 'half', end: 'Solo avisa', why: 'El antirraid está puesto para avisar, no para echar.', fix: { module: 'security', patch: { raidAction: 'kick' } } }
          : lacks(need) ? { at, ...noPerm(lacks(need)) }
            : { at, state: 'ok', end: s.raidAction === 'timeout' ? 'Las 60 cuentas, aisladas' : 'Las 60 cuentas, fuera' }) });
  // 6 y 7 · Raid de mensajes: con un bot y con un webhook robado
  const max = require('./botRaid').limits(s);
  const spam = (perm, end) => (!s.enabled || s.botSpam === false ? off({ botSpam: true }, 'El freno a los raids de mensajes está apagado.')
    : lacks(perm, 'messages') ? noPerm(lacks(perm, 'messages')) : { at: max.pings, state: 'ok', end });
  put('spam', 'mega', 'Mil @everyone con un bot', 'Bot hackeado del servidor', { tried: 1000, unit: 'mensajes', ...spam(NUKE_PERM[s.nukeAction] === 'ban' ? 'ban' : 'kick', 'Bot fuera y mensajes borrados') });
  put('hook', 'link', 'Webhook robado', 'Alguien de fuera del servidor', { tried: 1000, unit: 'mensajes', ...spam('hooks', 'Webhook destruido y mensajes borrados') });
  // 8 · Dar Administrador a un cómplice
  put('admin', 'crown', 'Regalar Administrador a un cómplice', 'Cuenta robada del staff', !s.enabled || !s.adminGuard ? off({ adminGuard: true, dangerPerms: true }, 'Nadie vigila quién reparte Administrador.')
    : lacks('audit', 'roles') ? noPerm(lacks('audit', 'roles')) : w.above && w.adminAbove ? tooLow() : { at: 1, tried: 1, unit: 'roles', state: 'ok', end: 'Rol quitado al momento' });
  // 9 · Hacerse pasar por el dueño
  const words = [...guard.STAFF_WORDS, ...(s.protectedNames || []).map(guard.normName)];
  const own = w.owner.find((n) => guard.normName(n).length >= 5);
  const fake = own ? twin(own) : 'Soporte de Discord';
  const caught = guard.impersonates(fake, { people: [{ id: '0', names: w.owner }], words });
  put('fake', 'mask', 'Hacerse pasar por el dueño', 'Estafador', { fake, ...(!s.enabled || !s.impersonation ? off({ impersonation: true }, 'La antisuplantación está apagada.')
    : !caught ? { state: 'bad', end: 'Pasaría', why: 'Ese nombre no se reconoce. Añádelo a «Otros nombres protegidos».', fix: { manual: 'names' } }
      : s.impersonationAction === 'alert' ? { at: 1, state: 'half', end: 'Solo avisa', why: 'La antisuplantación está puesta para avisar, no para actuar.', fix: { module: 'security', patch: { impersonationAction: 'rename' } } }
        : lacks({ kick: 'kick', timeout: 'mute' }[s.impersonationAction] || 'nicks') ? noPerm(lacks({ kick: 'kick', timeout: 'mute' }[s.impersonationAction] || 'nicks'))
          : { at: 1, state: 'ok', end: s.impersonationAction === 'kick' ? 'Expulsado al entrar' : s.impersonationAction === 'timeout' ? 'Aislado y sin su nombre falso' : 'Se queda sin el nombre falso' }) });
  // 10 · Estafa en el chat
  const scam = '🎁 Free Nitro gift, claim now: https://dlscord-gift.example/nitro https://discord.gg/regalo';
  const shield = w.premium && cfg.shield?.enabled ? require('./shield').analyze({ content: scam, author: { id: '100000000000000000' }, mentions: [] }, cfg, { level: cfg.shield.level }) : null;
  const rule = cfg.automod?.enabled ? require('./automodLive').check(scam, cfg.automod, {}) : null;
  put('scam', 'link', 'Estafa de Nitro gratis', 'Cuenta robada de un miembro', shield || rule
    ? (lacks('messages') ? noPerm(lacks('messages')) : { at: 1, unit: 'mensajes', state: 'ok', end: shield?.severity === 'high' ? 'Borrada y sancionado' : 'Borrada al instante' })
    : off({ enabled: true, invites: true, links: cfg.automod?.links ?? false }, 'La automoderación está apagada o deja pasar enlaces.', 'automod'));
  // 11 · Clave de un bot pegada en un chat
  const key = `${Buffer.from('100000000000000001').toString('base64url')}.GaBcDe.${'x'.repeat(38)}`;
  const leak = require('./leakGuard').find(`el token es ${key}`);
  put('key', 'key', 'Clave de un bot en un chat', 'Despiste del staff', !s.enabled || s.leakGuard === false ? off({ leakGuard: true }, 'Nadie borra las claves que se escapan.')
    : !leak ? { state: 'bad', end: 'Pasaría' } : lacks('messages') ? noPerm(lacks('messages')) : { at: 1, unit: 'mensajes', state: 'ok', end: 'Borrada antes de que la copien' });
  // 12 · Cuenta de spam que escribe en todos los canales, de arriba abajo
  const hp = cfg.honeypot || {};
  const pos = hp.enabled && hp.channel ? text.findIndex((c) => c.id === hp.channel) + 1 : 0;
  const hpNeed = { kick: 'kick', timeout: 'mute' }[hp.action] || 'ban';
  put('trap', 'honeypot', 'Spam en todos los canales', 'Cuenta robada de un miembro', { tried: text.length || 1, unit: 'canales', trap: pos ? text[pos - 1].name : null,
    ...(!pos ? { state: 'bad', end: 'Pasaría', why: 'No hay canal trampa.', fix: { trap: true } } : lacks(hpNeed) ? noPerm(lacks(hpNeed))
      : { at: pos, state: 'ok', end: { kick: 'Cae en el canal trampa: expulsado', timeout: 'Cae en el canal trampa: aislado' }[hp.action] || 'Cae en el canal trampa: baneado' }) });

  const held = list.filter((x) => x.state === 'ok').length;
  return {
    held, total: list.length, half: list.filter((x) => x.state === 'half').length,
    server: { name: w.name, channels: names.slice(0, SHOWN), more: Math.max(0, names.length - SHOWN), live: w.live !== false, backup: w.backup?.at || null, members: w.members || null },
    fixable: list.filter((x) => x.fix && !x.fix.manual).length,
    fake, trap: pos ? text[pos - 1].name : null,
    list,
  };
}

/** El simulacro de un servidor de verdad. */
async function run(client, gid, cfg, { premium } = {}) {
  const prem = premium ?? await require('./premium').isPremium(gid).catch(() => false);
  return simulate(cfg, await look(client, gid, cfg, { premium: prem }));
}

/** Enciende solo lo que ha fallado y se arregla con un ajuste. Devuelve { changed: { módulo: config }, failed }. */
async function fix(client, guild, only = null) {
  const { getConfig, setModule } = require('../../config');
  const gid = guild.id;
  const before = await run(client, gid, getConfig(gid));
  const todo = before.list.filter((x) => x.fix && !x.fix.manual && (!only || x.id === only));
  const patches = {};
  const failed = [];
  const changed = {};
  for (const { fix: f } of todo) {
    if (f.level) patches.security = { ...guard.LEVELS[f.level], ...patches.security, enabled: true };
    if (f.module) patches[f.module] = { ...patches[f.module], ...f.patch };
  }
  for (const [mod, patch] of Object.entries(patches)) changed[mod] = await setModule(gid, mod, { ...getConfig(gid)[mod], ...patch });
  if (patches.automod) await require('./automod').syncRules?.(client, gid).catch(() => null);
  if (todo.some((x) => x.fix.trap)) {
    const hp = getConfig(gid).honeypot;
    const there = hp.channel && await client.rest.get(Routes.channel(hp.channel)).then(() => true, () => false);
    if (there) changed.honeypot = await setModule(gid, 'honeypot', { ...hp, enabled: true });
    else await require('../../web/actions').ACTIONS['create-honeypot']({ guild }).then((r) => { changed.honeypot = r.config; }, (err) => failed.push(err.message));
  }
  if (todo.some((x) => x.fix.backup)) await require('./backup').take(client, gid, { by: 'Simulacro' }).catch((err) => failed.push(err.message));
  return { changed, failed, done: todo.map((x) => x.id) };
}

/** Servidor de muestra de la portada, con el nivel «Blindaje total». Sale marcado como demostración. */
let demoMemo = null;
function demo() {
  if (demoMemo) return demoMemo;
  const { modules } = require('../../config/schema');
  const def = (k) => Object.fromEntries((modules.find((m) => m.key === k)?.fields || []).filter((f) => f.key).map((f) => [f.key, f.default]));
  const names = ['🍯・honeypot', '📢・anuncios', '📜・normas', '👋・bienvenida', '💬・general', '📸・fotos', '🎮・juegos', '🤖・comandos', '🎫・tickets', '💡・sugerencias', '🎁・sorteos', '📰・noticias', '🛡️・staff', '📋・registros', '⭐・premium', '🏆・ranking'];
  const cfg = { security: { ...def('security'), enabled: true, ...guard.LEVELS.blindaje }, automod: { ...def('automod'), enabled: true, invites: true }, honeypot: { ...def('honeypot'), enabled: true, channel: '0' }, shield: def('shield') };
  demoMemo = simulate(cfg, {
    name: 'Servidor de muestra', live: true, premium: false, channels: [...names.map((name, i) => ({ id: String(i), name, voice: false })), ...['🔊 Sala 1', '🔊 Sala 2', '🔊 Escenario'].map((name, i) => ({ id: `v${i}`, name, voice: true }))],
    bits: P.Administrator, above: false, adminAbove: false, owner: ['Capitana Nova'], backup: { at: null }, gate: true, members: null,
  });
  return demoMemo;
}

module.exports = { look, simulate, run, fix, demo, twin };
