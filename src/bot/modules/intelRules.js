/**
 * ASTRIX Bot Intelligence: las reglas. Recibe lo que se ha visto de un bot y devuelve problemas, nota y confianza.
 * Aquí no se pregunta nada a Discord ni se prueba nada contra el bot: solo se valoran datos ya recogidos.
 *
 * Cada problema lleva su estado:
 *  - confirmed: se ha visto tal cual (un permiso, una clave publicada, la lista negra);
 *  - potential: lo visto encaja con un riesgo, pero puede tener explicación;
 *  - unverifiable: falta información para saberlo.
 * Un permiso alto no resta por sí solo si se sabe para qué lo usa.
 */
const { PermissionFlagsBits: P } = require('discord.js');

const DAY = 86_400_000;
const VERIFIED = 1 << 16;
const HTTP_ONLY = 1 << 19;

/** Permisos que se enseñan: [bit, nombre, ¿peligroso?, funciones que lo explican]. */
const PERMS = [
  [P.Administrator, 'Administrador', true, []],
  [P.ManageGuild, 'Gestionar servidor', true, ['security', 'general']],
  [P.ManageRoles, 'Gestionar roles', true, ['security', 'moderation', 'verification', 'roles', 'levels', 'welcome', 'tickets', 'general', 'roleplay']],
  [P.ManageChannels, 'Gestionar canales', true, ['security', 'moderation', 'tickets', 'voice', 'logs', 'general', 'stats']],
  [P.ManageWebhooks, 'Gestionar webhooks', true, ['security', 'logs', 'social', 'general']],
  [P.BanMembers, 'Banear', true, ['security', 'moderation', 'general']],
  [P.KickMembers, 'Expulsar', true, ['security', 'moderation', 'verification', 'general']],
  [P.ModerateMembers, 'Silenciar a miembros', true, ['security', 'moderation', 'general']],
  [P.MentionEveryone, 'Mencionar @everyone', true, ['social', 'giveaways', 'general']],
  [P.ManageMessages, 'Gestionar mensajes', false], [P.ViewAuditLog, 'Ver el registro de auditoría', false], [P.ManageNicknames, 'Gestionar apodos', false],
  [P.MoveMembers, 'Mover miembros', false], [P.MuteMembers, 'Silenciar en voz', false], [P.ManageThreads, 'Gestionar hilos', false],
  [P.ManageEvents, 'Gestionar eventos', false], [P.ManageGuildExpressions, 'Gestionar emojis', false], [P.CreateInstantInvite, 'Crear invitaciones', false],
];
const permNames = (bits) => ((bits & P.Administrator) ? ['Administrador'] : PERMS.filter(([b]) => bits & b).map(([, n]) => n));
/** Los que dejan destrozar un servidor: con uno de estos por encima de ASTRIX, no se le puede frenar. */
const POWER = P.Administrator | P.ManageRoles | P.ManageChannels | P.BanMembers | P.KickMembers;

/** Para qué sirve, según su nombre, lo que dice de sí mismo y los comandos que se le han visto. */
const PURPOSES = [
  ['security', 'Seguridad', /\b(secur\w*|segur\w*|protec\w*|anti.?(?:raid|nuke|spam|bot)\w*|guard\w*)/i, /^(anti\w*|lockdown|bloqueo|secure?)$/],
  ['moderation', 'Moderación', /\b(moder\w*|sancion\w*|automod)\b/i, /^(ban|unban|kick|mute|unmute|warn|timeout|purge|clear|sancion\w*|banear|expulsar|aviso|silenciar)$/],
  ['tickets', 'Tickets', /\b(tickets?|soporte|support)\b/i, /^(ticket\w*|close|cerrar)$/],
  ['verification', 'Verificación', /\b(verif\w*|captcha)/i, /^(verif\w*|captcha)$/],
  ['welcome', 'Bienvenidas', /\b(bienvenid\w*|welcom\w*)/i, /^(welcome|bienvenid\w*)$/],
  ['roles', 'Roles', /\b(auto.?rol\w*|reaction.?rol\w*|self.?rol\w*)/i, /^(rol|role|autorol\w*|reaction\w*)$/],
  ['levels', 'Niveles', /\b(level\w*|niveles|xp|rank\w*)\b/i, /^(rank|level|nivel|xp|leaderboard|top)$/],
  ['logs', 'Registros', /\b(logs?|logging|registros?|auditor[ií]a)\b/i, /^(logs?|registros?)$/],
  ['music', 'Música', /\b(m[uú]sic\w*|songs?|canciones|radio|spotify)\b/i, /^(play|skip|stop|queue|pause|resume|volume|nowplaying|np|reproducir|cola)$/],
  ['voice', 'Canales de voz', /\b(temp\w*.?(?:voice|channels?)|canales de voz|voice channels?)\b/i, /^(voice|voz)$/],
  ['giveaways', 'Sorteos', /\b(giveaways?|sorteos?)\b/i, /^(giveaway\w*|sorteo\w*|gstart|greroll)$/],
  ['economy', 'Economía', /\b(econom\w*|casino|dinero|coins?)\b/i, /^(balance|bal|daily|work|trabajar|dinero|pay|pagar|shop|tienda)$/],
  ['social', 'Avisos de redes', /\b(twitch|youtube|tiktok|instagram|social|notifica\w*|notif\w*)\b/i, /^(notify|twitch|youtube)$/],
  ['stats', 'Estadísticas', /\b(stat\w*|estad[ií]stic\w*|counter|contador\w*)\b/i, /^(stats|estadisticas)$/],
  ['roleplay', 'Rol', /\b(role.?play|roleplay|\brp\b|er:?lc|dni)\b/i, /^(dni|ssu|ssd|multa|arrestar)$/],
  ['ai', 'IA', /\b(chatgpt|gpt|ai|ia|inteligencia artificial|artificial intelligence)\b/i, /^(ask|chat|imagine|preguntar)$/],
  ['general', 'Todo en uno', /\b(all.?in.?one|todo en uno|multi.?purpose|multi.?(?:prop[oó]sito|funci[oó]n|usos)\w*)\b/i, /^$/],
];
const PURPOSE_NAME = Object.fromEntries(PURPOSES.map(([k, n]) => [k, n]));
function purposesOf({ name, about, cmds = [] }) {
  const text = `${name || ''} ${about || ''}`;
  const names = cmds.map((c) => String(c).toLowerCase().split(' ')[0]);
  return PURPOSES.filter(([, , re, cmd]) => re.test(text) || names.some((c) => cmd.test(c))).map(([k]) => k);
}

/** Lo que ha hecho según el registro de auditoría: tipo → [qué es, permiso que usa]. */
const ACTIONS = {
  1: ['Cambios en el servidor', P.ManageGuild], 10: ['Canales creados', P.ManageChannels], 11: ['Canales editados', P.ManageChannels], 12: ['Canales borrados', P.ManageChannels],
  13: ['Permisos de canales', P.ManageRoles], 14: ['Permisos de canales', P.ManageRoles], 15: ['Permisos de canales', P.ManageRoles],
  20: ['Expulsiones', P.KickMembers], 21: ['Expulsiones', P.KickMembers], 22: ['Baneos', P.BanMembers], 23: ['Baneos quitados', P.BanMembers], 24: ['Miembros editados', P.ModerateMembers], 25: ['Roles dados o quitados', P.ManageRoles],
  30: ['Roles creados', P.ManageRoles], 31: ['Roles editados', P.ManageRoles], 32: ['Roles borrados', P.ManageRoles],
  50: ['Webhooks', P.ManageWebhooks], 51: ['Webhooks', P.ManageWebhooks], 52: ['Webhooks', P.ManageWebhooks], 72: ['Mensajes borrados', P.ManageMessages], 73: ['Mensajes borrados', P.ManageMessages],
};
const BURSTS = { 12: [5, 'Canales borrados', true], 32: [5, 'Roles borrados', true], 22: [8, 'Baneos', true], 20: [8, 'Expulsiones', true], 10: [25, 'Canales creados', false], 30: [25, 'Roles creados', false] };
const timeOf = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);

/** Resume las entradas de auditoría de un bot (como mucho 100, lo que da Discord de una vez). */
function auditOf(entries) {
  const counts = {}; const times = {}; let used = 0n;
  for (const e of entries) {
    const a = ACTIONS[e.action_type];
    if (!a) continue;
    const many = Number(e.options?.count) || 1;
    counts[a[0]] = (counts[a[0]] || 0) + many;
    used |= a[1];
    if (BURSTS[e.action_type]) (times[e.action_type] ||= []).push(timeOf(e.id));
  }
  const bursts = [];
  for (const [type, list] of Object.entries(times)) {
    const [min, what, bad] = BURSTS[type];
    list.sort((a, b) => a - b);
    let best = 0; let at = 0;
    for (let i = 0, j = 0; j < list.length; j++) { while (list[j] - list[i] > 60_000) i++; if (j - i + 1 > best) { best = j - i + 1; at = list[i]; } }
    if (best >= min) bursts.push({ what, n: best, at, bad });
  }
  return { counts, bursts, used: String(used), last: entries.length ? timeOf(entries[0].id) : null };
}

const CODE_CMD = /^(eval|evaluate|exec|execute|shell|bash|terminal|cmd|sql)$/i;
/** Comandos delicados y el permiso que debería tener quien los usa. */
const TOUCHY = [
  [/^(ban|banear|softban|massban)$/i, P.BanMembers], [/^(kick|expulsar)$/i, P.KickMembers], [/^(mute|timeout|silenciar)$/i, P.ModerateMembers],
  [/^(purge|clear|nuke|limpiar|prune)$/i, P.ManageMessages], [/^(setup|config|configurar|settings)$/i, P.ManageGuild], [/^(addrole|giverole|role|rol)$/i, P.ManageRoles],
];
const needs = (cmd) => TOUCHY.find(([re]) => re.test(String(cmd).split(' ')[0]))?.[1] || null;

const SEV = ['info', 'low', 'medium', 'high', 'critical'];
const SEV_NAME = { info: 'Dato', low: 'Leve', medium: 'Moderado', high: 'Grave', critical: 'Crítico' };
const STATE_NAME = { confirmed: 'Confirmado', potential: 'Potencial', unverifiable: 'No verificable' };
const RISK_NAME = { low: 'Riesgo bajo', medium: 'Riesgo medio', high: 'Riesgo alto', critical: 'Riesgo crítico' };
const riskOf = (score) => (score >= 80 ? 'low' : score >= 60 ? 'medium' : score >= 35 ? 'high' : 'critical');
const confOf = (n) => (n >= 75 ? 'high' : n >= 50 ? 'medium' : 'low');
const day = (t) => new Date(t).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' });
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);

/**
 * bot: { id, name, verified, about, created } · here: { bits, above, shared, app, audit, hooks, seen }
 * black: { reason, at } o null · ok: reglas que el servidor ha dado por buenas.
 * `score` es la nota aquí; `base`, la misma sin contar lo dado por bueno (es la que se comparte).
 */
function evaluate({ bot, here, black = null, ok = {}, now = Date.now() }) {
  const out = [];
  const add = (id, sev, state, weight, title, text, proof = [], extra = {}) => out.push({ id, sev, state, weight, title, text, proof: proof.filter(Boolean).map(String).slice(0, 8), ...extra });
  const s = here.seen || {};
  const cmds = Object.keys(s.cmds || {});
  const fn = purposesOf({ name: bot.name, about: bot.about, cmds: [...cmds, ...(bot.cmds || [])] }); // también los vistos en otros servidores
  const used = BigInt(here.audit?.used || 0);
  const bits = here.bits;

  if (black) {
    add('blacklist', 'critical', 'confirmed', 90, 'Está en la lista negra global de ASTRIX', 'Atacó un servidor y ASTRIX lo tiene apuntado, o lo añadió el creador tras revisarlo. Lo más seguro es expulsarlo.', [black.reason, black.at ? `Desde el ${day(black.at)}` : null], { raw: true });
  }

  // ── Permisos: un permiso alto con motivo conocido no resta ──
  if (bits & P.Administrator) {
    const wide = fn.some((x) => ['security', 'moderation', 'general'].includes(x));
    const [sev, w] = bot.verified ? (wide ? ['low', 5] : ['medium', 12]) : wide ? ['medium', 18] : ['high', 28];
    add('admin', sev, 'confirmed', w, 'Tiene Administrador',
      wide && bot.verified ? 'Discord lo ha verificado y su función pide mucho mando, por eso apenas resta. Aun así, si le roban la cuenta puede con todo el servidor.'
        : 'Con Administrador se salta todos los permisos. Si alguien roba ese bot, puede destrozar el servidor.', ['Administrador'], { fix: 'Quítale Administrador y dale solo los permisos que use.' });
  } else {
    const loose = PERMS.filter(([b, , danger, why]) => danger && bits & b && !(used & b) && !why.some((x) => fn.includes(x))).map(([, n]) => n);
    if (loose.length && fn.length) {
      add('perms', 'medium', 'potential', Math.round(Math.min(20, loose.length * 5) / (bot.verified ? 2 : 1)), 'Permisos que no cuadran con lo que hace', 'No se le ha visto usarlos y su función conocida no los explica. Puede que sí los necesite.', loose, { fix: 'Prueba a quitárselos: si algo deja de funcionar, devuélveselos.' });
    } else if (loose.length) {
      add('perms', 'low', 'unverifiable', Math.round(Math.min(10, loose.length * 2) / (bot.verified ? 2 : 1)), 'Permisos sin saber para qué los usa', 'Aún no se sabe qué hace este bot, así que no se puede decir si le sobran.', loose, { fix: 'Mira en su web para qué los pide.' });
    }
  }
  if (here.above && bits & POWER) {
    add('above', 'medium', 'confirmed', bot.verified ? 4 : 8, 'Su rol está por encima del de ASTRIX', 'Si algo va mal con ese bot, ASTRIX no podrá expulsarlo ni quitarle roles.', [], { fix: 'En Ajustes del servidor → Roles, sube el rol de ASTRIX.' });
  }
  if (here.shared?.length) {
    add('shared', 'low', 'confirmed', 4, 'Recibe permisos de un rol normal', 'Ese rol también se le puede dar a personas. Es más seguro que cada bot tenga el suyo.', here.shared, { local: true, fix: 'Dale los permisos en su propio rol y quítale el otro.' });
  }

  // ── La cuenta ──
  const age = (now - bot.created) / DAY;
  if (age < 30 && !bot.verified) add('new', age < 7 ? 'medium' : 'low', 'potential', age < 7 ? 14 : 7, 'Cuenta recién creada', 'Un bot nuevo no es malo, pero casi todos los que se usan para atacar lo son.', [`Creada el ${day(bot.created)}`]);
  if (!bot.verified) add('unverified', 'info', 'confirmed', 0, 'Sin la marca de verificado de Discord', 'No es malo por sí solo: Discord solo la da a bots que ya están en muchos servidores y la piden.');
  if (here.app === true && !bot.about) add('silent', 'info', 'unverifiable', 0, 'No explica para qué sirve', 'Su ficha de Discord no tiene descripción.');

  // ── Lo que se le ha visto hacer ──
  const L = s.leaks || {};
  if (L.hook || L.token) add('leak', 'high', 'confirmed', 25, 'Ha publicado una clave en un chat', 'Quien la haya visto puede usarla. La clave no se guarda aquí.', [L.token ? `Token de un bot, el ${day(L.token)}` : null, L.hook ? `Dirección de un webhook, el ${day(L.hook)}` : null], { fix: 'Borra ese mensaje, cambia la clave y avisa al dueño del bot.' });
  if (L.trace) add('trace', 'low', 'confirmed', 5, 'Enseña errores internos en el chat', 'Esos textos cuentan cómo está hecho el bot por dentro y ayudan a quien quiera atacarlo.', [`Visto el ${day(L.trace)}`]);
  const code = cmds.filter((c) => CODE_CMD.test(c.split(' ')[0]));
  if (code.length) add('code', 'high', 'potential', 12, 'Tiene un comando que ejecuta código', 'Si lo puede usar alguien que no sea su creador, es peligroso. No lo hemos probado.', code.map((c) => `/${c}`), { fix: 'Pregunta a su creador quién puede usarlo.' });
  if (sum(s.open)) add('open', 'medium', 'potential', 8, 'Un comando delicado lo ha lanzado alguien sin permiso', 'Se vio a una persona sin ese permiso de Discord usarlo. No sabemos si el bot le hizo caso.', Object.entries(s.open).map(([c, n]) => (n === 1 ? `/${c}, 1 vez` : `/${c}, ${n} veces`)), { fix: 'En Ajustes del servidor → Integraciones, limita quién puede usar ese comando.' });
  for (const b of here.audit?.bursts || []) {
    if (out.some((x) => x.id === 'mass')) { out.find((x) => x.id === 'mass').proof.push(`${b.what}: ${b.n} en un minuto, el ${day(b.at)}`); continue; }
    add('mass', b.bad ? 'high' : 'low', 'potential', b.bad ? 15 : 4, 'Muchos cambios de golpe', 'Puede ser una orden del staff (una limpieza, una plantilla) o un ataque. Mira si la fecha te cuadra.', [`${b.what}: ${b.n} en un minuto, el ${day(b.at)}`]);
  }
  // Cómo funciona de verdad (modules/intelHealth.js): solo lo visto mientras la gente lo usa
  const run = s.run || {}; const live = { kind: 'run' };
  const times = (o) => Object.entries(o || {}).map(([c, n]) => (n === 1 ? `${c}, 1 vez` : `${c}, ${n} veces`));
  if (sum(run.hang || {})) add('hang', sum(run.hang) >= 3 ? 'medium' : 'low', 'confirmed', sum(run.hang) >= 3 ? 8 : 4, 'Se queda «pensando» y no contesta', 'Le dan una orden, empieza a contestar y nunca termina. Suele ser que ese comando se bloquea.', times(run.hang), { ...live, fix: 'Avisa a su creador de qué comando es. Si es tuyo, mira sus registros a esa hora.' });
  if (run.mute) add('mute', 'medium', 'potential', 8, 'Deja de contestar', 'Le escriben comandos que antes contestaba y no dice nada. Puede haberse bloqueado o estar apagado.', [`${run.mute.n} comandos seguidos sin respuesta, el ${day(run.mute.at)}`, `El primero sin contestar: ${run.mute.cmd}`], { ...live, fix: 'Reinícialo. Si siempre se para con el mismo comando, ese es el que lo bloquea.' });
  if (run.loop) add('loop', 'medium', 'potential', 6, 'Entra en bucle con otro bot', 'Dos bots escribiendo por turnos sin parar llenan el canal y pueden bloquearse. También pasa si los dos apuntan lo mismo.', [`Con «${String(run.loop.with || 'otro bot').slice(0, 40)}»: ${run.loop.n} mensajes seguidos, el ${day(run.loop.at)}`], { ...live, local: true, fix: 'Ponlos en canales distintos o haz que no lean a otros bots.' });
  if (run.ping) add('ping', 'medium', 'confirmed', 10, 'Deja mencionar a todos a quien no puede', 'Alguien sin ese permiso ha conseguido que el bot mencione a todo el servidor.', [`${run.ping.cmd}, el ${day(run.ping.at)}`], { ...live, fix: 'Quítale al bot «Mencionar @everyone».' });
  if (run.fast) add('fast', 'low', 'confirmed', 5, 'No frena a quien repite un comando', 'Una sola persona puede hacerle contestar sin parar. Así se llena un canal o se satura el bot.', [`${run.fast.cmd}: ${run.fast.n} veces en pocos segundos, el ${day(run.fast.at)}`], { ...live, fix: 'Ponle un tiempo de espera entre usos, o modo lento al canal.' });
  if (sum(run.err || {}) >= 2) add('errors', sum(run.err) >= 8 ? 'medium' : 'low', 'confirmed', sum(run.err) >= 8 ? 7 : 4, 'Contesta con errores', 'Hay comandos que fallan al usarlos.', times(run.err), { ...live, fix: 'Mira si le falta algún permiso. Si no, avisa a su creador de qué comando falla.' });
  if (run.ans?.slow >= 5 && run.ans.slow / run.ans.n >= 0.2) add('slow', 'low', 'confirmed', 3, 'Tarda mucho en contestar', 'Va más de 10 segundos por detrás. Puede estar saturado o en un alojamiento flojo.', [`${run.ans.slow} de ${run.ans.n} respuestas, hasta ${Math.round(run.ans.max / 1000)} s`], live);
  if (s.flood) add('flood', 'medium', 'potential', 10, 'Repite el mismo mensaje muchas veces seguidas', 'Es lo que hace un bot de spam, aunque también uno mal configurado.', [`${s.flood.max} iguales en pocos segundos, el ${day(s.flood.at)}`]);
  if (s.everyone >= 3) add('everyone', s.everyone >= 10 ? 'medium' : 'low', 'potential', s.everyone >= 10 ? 8 : 4, 'Menciona a todo el mundo', 'Normal en bots de avisos; molesto en los demás.', [`${s.everyone} mensajes con @everyone o @here`], { fix: 'Si no hace falta, quítale «Mencionar @everyone».' });
  if (s.invites >= 3) add('invites', 'low', 'potential', 5, 'Pone invitaciones a otros servidores', 'Puede ser publicidad.', [`${s.invites} mensajes con invitaciones`]);
  if (here.hooks > 10) add('hooks', 'low', 'confirmed', 3, 'Ha creado muchos webhooks', 'Cada webhook es una puerta para escribir en el canal. Borra los que no uséis.', [`${here.hooks} webhooks`]);

  // El servidor puede dar por bueno lo que es decisión suya; la lista negra no
  for (const f of out) if (ok[f.id] && f.id !== 'blacklist' && f.weight) f.ok = ok[f.id];
  out.sort((a, b) => (a.ok ? 1 : 0) - (b.ok ? 1 : 0) || SEV.indexOf(b.sev) - SEV.indexOf(a.sev) || b.weight - a.weight);

  // Confianza: cuántas cosas se han podido mirar de verdad
  const conf = 25 + (here.app ? 15 : 0) + (here.audit ? 20 : 0) + (s.days >= 7 ? 30 : s.days ? 10 : 0) + (fn.length ? 10 : 0);
  return { findings: out, ...scores(out), conf: Math.min(100, conf), purposes: fn };
}

/** Nota de aquí (sin lo dado por bueno) y nota de base (la que se comparte). Con la lista negra, 10 como mucho. */
function scores(findings) {
  const calc = (list) => Math.max(0, Math.min(findings.some((f) => f.id === 'blacklist') ? 10 : 100, 100 - list.reduce((a, f) => a + f.weight, 0)));
  return { score: calc(findings.filter((f) => !f.ok)), base: calc(findings) };
}

/** Une lo visto en varios servidores en una sola ficha, sin decir en cuáles. */
function merge(rows) {
  const n = rows.length;
  if (!n) return null;
  const map = new Map();
  for (const r of rows) {
    for (const f of r.findings) {
      const g = map.get(f.id);
      const proof = f.local ? [] : f.proof;
      if (!g) { const { ok: _ok, local: _l, ...rest } = f; map.set(f.id, { ...rest, proof: [...proof], n: 1 }); continue; }
      g.n += 1;
      if (SEV.indexOf(f.sev) > SEV.indexOf(g.sev)) Object.assign(g, { sev: f.sev, state: f.state, title: f.title, text: f.text });
      g.weight = Math.max(g.weight, f.weight);
      g.proof = [...new Set([...g.proof, ...proof])].slice(0, 8);
    }
  }
  const findings = [...map.values()].map((f) => ({ ...f, of: n })).sort((a, b) => SEV.indexOf(b.sev) - SEV.indexOf(a.sev) || b.n - a.n);
  const score = Math.round(rows.reduce((a, r) => a + r.base, 0) / n);
  return { findings, score: findings.some((f) => f.id === 'blacklist') ? Math.min(10, score) : score, conf: Math.min(100, Math.max(...rows.map((r) => r.conf)) + (n >= 3 ? 10 : 0)), purposes: [...new Set(rows.flatMap((r) => r.purposes || []))] };
}

module.exports = { evaluate, scores, merge, auditOf, purposesOf, permNames, needs, riskOf, confOf, timeOf, day, PERMS, POWER, VERIFIED, HTTP_ONLY, SEV, SEV_NAME, STATE_NAME, RISK_NAME, PURPOSE_NAME };
