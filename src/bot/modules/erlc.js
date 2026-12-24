/**
 * ER:LC en directo (Premium): conecta el servidor privado de ER:LC con Discord usando su API oficial.
 *  - Mensaje de estado que se actualiza solo (jugadores, cola, staff, código y equipos) con imagen.
 *  - Registros del juego en Discord: entradas/salidas, muertes, comandos y llamadas al staff.
 *  - Nombre de un canal con el contador de jugadores.
 *  - /erlc para ver el estado, la lista de jugadores y mandar comandos dentro del juego.
 *
 * API: primero la v2 (api.erlc.gg, todo en una petición); si no responde, la v1 de siempre
 * (api.policeroleplay.community). La clave del servidor se guarda como secreta y el panel nunca la muestra.
 *
 * Base de datos: en una revisión normal no se toca. Solo se guarda algo cuando hay registros nuevos que
 * mandar o cambia el mensaje de estado.
 */
const { AttachmentBuilder, ButtonStyle } = require('discord.js');
const db = require('../../database');
const { getConfig, loadConfig, getState, setState } = require('../../config');
const { makeEmbed, truncate } = require('../utils/embeds');
const { getTextChannel, linkButton, button, row } = require('../utils/helpers');
const { ts } = require('../utils/time');
const premium = require('./premium');

const V2 = process.env.ERLC_API_URL || 'https://api.erlc.gg';
const V1 = process.env.ERLC_API_V1_URL || 'https://api.policeroleplay.community';
const TIMEOUT = 10_000;

const ERRORS = {
  1001: 'ER:LC no ha podido hablar con el servidor de Roblox. Prueba en un momento.',
  1002: 'ER:LC tiene un error interno. Prueba en un momento.',
  2000: 'Falta la clave del servidor.',
  2001: 'La clave del servidor no tiene el formato correcto.',
  2002: 'La clave del servidor no es válida o ha caducado. Genera una nueva en ER:LC.',
  2004: 'Esa clave del servidor está bloqueada por ER:LC.',
  3001: 'Ese comando no existe en ER:LC.',
  3002: 'El servidor de ER:LC está apagado (no hay nadie dentro).',
  4001: 'ER:LC pide esperar un poco (demasiadas peticiones).',
  4002: 'ER:LC no deja usar ese comando por la API.',
  4003: 'ER:LC no deja mandar ese mensaje.',
  9998: 'ER:LC no deja ver eso.',
  9999: 'El servidor de ER:LC tiene el módulo de la API desactualizado: reinicia el servidor privado.',
};

class ErlcError extends Error {
  constructor(message, { status, code, retryAfter } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

// ───────────────────────── Cliente de la API ─────────────────────────
const wait429 = new Map(); // clave → hasta cuándo esperar
const keyId = (key) => require('crypto').createHash('sha1').update(String(key)).digest('hex').slice(0, 12);

async function call(key, base, path, { method = 'GET', body, query } = {}) {
  const id = keyId(key);
  if ((wait429.get(id) || 0) > Date.now()) throw new ErlcError(ERRORS[4001], { status: 429, code: 4001 });
  const url = new URL(path, `${base}/`);
  if (query) for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { 'server-key': key, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (err) {
    throw new ErlcError('No se ha podido conectar con ER:LC.', { status: 0, code: 'NETWORK', cause: err });
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (res.ok) return data;
  const code = typeof data?.code === 'number' ? data.code : null;
  if (res.status === 429 || code === 4001) {
    const after = Number(res.headers.get('retry-after')) * 1000 || Number(data?.retry_after) * 1000 || 30_000;
    wait429.set(id, Date.now() + Math.min(after, 5 * 60_000));
    throw new ErlcError(ERRORS[4001], { status: 429, code: 4001, retryAfter: after });
  }
  throw new ErlcError(ERRORS[code] || (res.status === 403 || res.status === 401 ? ERRORS[2002] : `ER:LC ha respondido con un error (${res.status}${data?.message ? `: ${String(data.message).slice(0, 120)}` : ''}).`), { status: res.status, code });
}

const v2Down = new Map(); // clave → hasta cuándo usar la v1 directamente
/** Estado completo del servidor (normalizado). */
async function fetchServer(key) {
  const id = keyId(key);
  const useV1 = (v2Down.get(id) || 0) > Date.now();
  if (!useV1) {
    try {
      const d = await call(key, V2, '/v2/server', { query: { Players: 'true', Staff: 'true', JoinLogs: 'true', Queue: 'true', KillLogs: 'true', CommandLogs: 'true', ModCalls: 'true' } });
      return normalize(d, 'v2');
    } catch (err) {
      // Solo se prueba la v1 si la v2 no existe o no responde (no si la clave es mala o hay que esperar)
      if (!(err.code === 'NETWORK' || err.status === 404 || err.status >= 500)) throw err;
      v2Down.set(id, Date.now() + 30 * 60_000);
    }
  }
  const info = await call(key, V1, '/v1/server');
  const [players, queue, joins, kills, commands, modcalls] = await Promise.all(
    ['/v1/server/players', '/v1/server/queue', '/v1/server/joinlogs', '/v1/server/killlogs', '/v1/server/commandlogs', '/v1/server/modcalls']
      .map((p) => call(key, V1, p).catch(() => null)),
  );
  return normalize({ ...info, Players: players, Queue: queue, JoinLogs: joins, KillLogs: kills, CommandLogs: commands, ModCalls: modcalls }, 'v1');
}

async function runCommand(key, command) {
  const id = keyId(key);
  const body = { command };
  if ((v2Down.get(id) || 0) <= Date.now()) {
    try {
      return await call(key, V2, '/v2/server/command', { method: 'POST', body });
    } catch (err) {
      if (!(err.code === 'NETWORK' || err.status === 404)) throw err;
      v2Down.set(id, Date.now() + 30 * 60_000);
    }
  }
  return call(key, V1, '/v1/server/command', { method: 'POST', body });
}

/** «Nombre:123» → { name, id } */
function who(ref) {
  const s = String(ref ?? '');
  const i = s.lastIndexOf(':');
  if (i <= 0) return { name: s || 'Desconocido', id: null };
  return { name: s.slice(0, i), id: s.slice(i + 1) };
}
const robloxLink = (p) => (p.id && /^\d+$/.test(p.id) ? `[${p.name}](https://www.roblox.com/users/${p.id}/profile)` : p.name);
const arr = (v) => (Array.isArray(v) ? v : []);

function normalize(d, api) {
  const players = arr(d?.Players).map((p) => ({ ...who(p.Player), team: p.Team || 'Civilian', permission: p.Permission || 'Normal', callsign: p.Callsign || null }));
  const teams = {};
  for (const p of players) teams[p.team] = (teams[p.team] || 0) + 1;
  const staff = players.filter((p) => p.permission && p.permission !== 'Normal').length;
  return {
    api,
    name: d?.Name || 'Servidor de ER:LC',
    current: Number(d?.CurrentPlayers ?? players.length) || 0,
    max: Number(d?.MaxPlayers) || 40,
    joinKey: d?.JoinKey || '',
    queue: arr(d?.Queue).length,
    players,
    teams,
    staff,
    logs: {
      joins: arr(d?.JoinLogs).map((l) => ({ t: Number(l.Timestamp) * 1000, join: !!l.Join, player: who(l.Player) })),
      kills: arr(d?.KillLogs).map((l) => ({ t: Number(l.Timestamp) * 1000, killed: who(l.Killed), killer: who(l.Killer) })),
      commands: arr(d?.CommandLogs).map((l) => ({ t: Number(l.Timestamp) * 1000, player: who(l.Player), command: String(l.Command || '') })),
      modcalls: arr(d?.ModCalls).map((l) => ({ t: Number(l.Timestamp) * 1000, caller: who(l.Caller), moderator: l.Moderator ? who(l.Moderator) : null })),
    },
  };
}

// ───────────────────────── Mensajes ─────────────────────────
const TEAM_ES = { Police: '🚓 Policía', Sheriff: '🤠 Sheriff', Fire: '🚒 Bomberos', DOT: '🚧 Tráfico (DOT)', Civilian: '👥 Civiles', Jail: '⛓️ Prisión' };
const teamName = (t) => TEAM_ES[t] || `🔹 ${t}`;

function hhmm(cfg, t = Date.now()) {
  try {
    return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: cfg.general?.timezone || 'Europe/Madrid' }).format(t);
  } catch {
    return new Date(t).toISOString().slice(11, 16);
  }
}

async function statusImage(guild, cfg, s) {
  try {
    const { erlcCard } = require('../utils/erlcCard');
    const buf = await Promise.race([
      erlcCard({
        online: !!s,
        serverName: cfg.erlc.displayName || s?.name || cfg.general?.serverName || guild.name,
        players: s?.current, maxPlayers: s?.max, queue: s?.queue, staff: s?.staff, joinKey: s?.joinKey, teams: s?.teams,
        logoUrl: cfg.general?.logoUrl || guild.iconURL?.({ extension: 'png', size: 256 }) || null,
        time: hhmm(cfg),
      }),
      new Promise((r) => { setTimeout(() => r(null), 6000); }),
    ]);
    return buf ? new AttachmentBuilder(buf, { name: 'erlc.jpg' }) : null;
  } catch {
    return null;
  }
}

async function statusPayload(guild, cfg, s, { error } = {}) {
  const c = cfg.erlc;
  const online = !!s;
  const lines = online
    ? [
      `👥 **${s.current}/${s.max}** jugadores · ⏳ **${s.queue}** en cola · 🛡️ **${s.staff}** de staff dentro`,
      s.joinKey ? `🔑 Código para entrar: **\`${s.joinKey}\`**` : null,
      '',
      Object.entries(s.teams).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${teamName(t)} **${n}**`).join(' · ') || '*Nadie dentro ahora mismo*',
    ]
    : [error ? `⚠️ ${error}` : '🔴 El servidor está **apagado** o no responde.'];
  const embed = makeEmbed(cfg, {
    title: c.statusTitle || '🎮 Estado del servidor de ER:LC',
    description: `${lines.filter((l) => l !== null).join('\n')}\n\n🔄 Actualizado ${ts(Date.now(), 'R')}`,
    color: online ? '#22C55E' : '#64748B',
  });
  const files = [];
  if (c.statusImage !== false) {
    const img = await statusImage(guild, cfg, s);
    if (img) { files.push(img); embed.setImage('attachment://erlc.jpg'); }
  }
  const comps = [];
  const btns = [button('erlc:players', 'Ver jugadores', ButtonStyle.Secondary, '👥')];
  if (c.joinUrl) btns.unshift(linkButton(c.joinUrl, 'Entrar al servidor', '🎮'));
  comps.push(row(...btns));
  return { embeds: [embed], files, attachments: [], components: comps };
}

function playersPayload(cfg, s) {
  if (!s) return { embeds: [makeEmbed(cfg, { title: '👥 Jugadores', description: '🔴 El servidor está apagado o no responde.', color: '#64748B' })] };
  const groups = {};
  for (const p of s.players) (groups[p.team] = groups[p.team] || []).push(p);
  const fields = Object.entries(groups).sort((a, b) => b[1].length - a[1].length).slice(0, 25).map(([t, list]) => ({
    name: `${teamName(t)} · ${list.length}`,
    value: truncate(list.map((p) => `${p.permission !== 'Normal' ? '🛡️ ' : ''}${robloxLink(p)}${p.callsign ? ` \`${p.callsign}\`` : ''}`).join('\n'), 1024),
    inline: true,
  }));
  return { embeds: [makeEmbed(cfg, { title: `👥 Jugadores · ${s.current}/${s.max}`, description: fields.length ? null : '*No hay nadie dentro ahora mismo.*', fields, color: '#22C55E' })] };
}

// ───────────────────────── Revisión cada minuto ─────────────────────────
const mem = new Map(); // guildId → { status:{channelId,messageId,sig}, cursor:{...}, lastCounter, counterAt, loaded }

async function guildMem(guildId) {
  let m = mem.get(guildId);
  if (m) return m;
  const [st, cur] = await Promise.all([getState(guildId, 'erlcStatus').catch(() => null), db.kvGet(`erlc:cursor:${guildId}`).catch(() => null)]);
  m = { status: st || null, cursor: cur || null, counterAt: 0, lastCounter: null, lastTry: 0 };
  mem.set(guildId, m);
  return m;
}

/** ¿Hay algo que hacer en este servidor? */
function wants(cfg) {
  const c = cfg.erlc;
  return !!(c?.enabled && c.key && (c.statusChannel || c.counterChannel || c.joinLogChannel || c.killLogChannel || c.commandLogChannel || c.modCallChannel));
}

async function postLogs(guild, cfg, s, m) {
  const c = cfg.erlc;
  const now = Date.now();
  const first = !m.cursor;
  const cursor = m.cursor || {};
  const newest = (list) => list.reduce((a, l) => Math.max(a, l.t || 0), 0);
  const next = {
    joins: Math.max(cursor.joins || 0, newest(s.logs.joins)),
    kills: Math.max(cursor.kills || 0, newest(s.logs.kills)),
    commands: Math.max(cursor.commands || 0, newest(s.logs.commands)),
    modcalls: Math.max(cursor.modcalls || 0, newest(s.logs.modcalls)),
  };
  // Primera vez (o instancia nueva sin nada guardado): no se manda el historial antiguo, solo se marca hasta dónde
  if (first) {
    m.cursor = next;
    await db.kvSet(`erlc:cursor:${guild.id}`, next).catch(() => {});
    return 0;
  }
  const fresh = (list, key) => list.filter((l) => l.t > (cursor[key] || 0)).sort((a, b) => a.t - b.t).slice(-25);
  let sent = 0;
  const send = async (channelId, lines, color, title, extra = {}) => {
    if (!channelId || !lines.length) return;
    const ch = await getTextChannel(guild, channelId);
    if (!ch) return;
    for (let i = 0; i < lines.length; i += 15) {
      await ch.send({ ...extra, embeds: [makeEmbed(cfg, { title, description: lines.slice(i, i + 15).join('\n'), color, footer: false })] }).catch(() => {});
      sent++;
    }
  };
  await send(c.joinLogChannel, fresh(s.logs.joins, 'joins').map((l) => `${l.join ? '🟢' : '🔴'} ${robloxLink(l.player)} ${l.join ? 'ha entrado' : 'ha salido'} · ${ts(l.t, 't')}`), '#38BDF8', '🚪 Entradas y salidas');
  await send(c.killLogChannel, fresh(s.logs.kills, 'kills').map((l) => `💀 ${robloxLink(l.killer)} ha matado a ${robloxLink(l.killed)} · ${ts(l.t, 't')}`), '#EF4444', '💀 Muertes');
  await send(c.commandLogChannel, fresh(s.logs.commands, 'commands').map((l) => `⌨️ ${robloxLink(l.player)} · \`${truncate(l.command.replace(/`/g, 'ˋ'), 150)}\` · ${ts(l.t, 't')}`), '#A855F7', '⌨️ Comandos en el juego');
  const calls = fresh(s.logs.modcalls, 'modcalls');
  if (calls.length) {
    const ping = (c.modCallPingRoles || []).filter(Boolean);
    await send(c.modCallChannel, calls.map((l) => `📞 ${robloxLink(l.caller)} ha llamado al staff${l.moderator ? ` · lo atiende ${robloxLink(l.moderator)}` : ' · **sin atender**'} · ${ts(l.t, 't')}`), '#F59E0B', '📞 Llamadas al staff',
      ping.length ? { content: ping.map((r) => `<@&${r}>`).join(' '), allowedMentions: { roles: ping } } : {});
  }
  const changed = ['joins', 'kills', 'commands', 'modcalls'].some((k) => next[k] !== (cursor[k] || 0));
  m.cursor = next;
  if (changed) await db.kvSet(`erlc:cursor:${guild.id}`, next).catch(() => {});
  return sent;
}

async function updateStatus(guild, cfg, s, m, error) {
  const c = cfg.erlc;
  if (!c.statusChannel) return null;
  const sig = s ? JSON.stringify([s.current, s.max, s.queue, s.staff, s.joinKey, s.teams, c.statusTitle, c.joinUrl, c.statusImage]) : `off|${error || ''}`;
  const st = m.status;
  const sameChannel = st?.channelId === c.statusChannel;
  // Sin cambios: no se toca (la hora relativa de Discord ya se actualiza sola)… salvo cada 10 min, para la hora de la imagen
  if (sameChannel && st?.sig === sig && Date.now() - (st.at || 0) < 10 * 60_000) return 'same';
  const ch = await getTextChannel(guild, c.statusChannel);
  if (!ch) return 'no-channel';
  const payload = await statusPayload(guild, cfg, s, { error });
  let msg = sameChannel && st?.messageId ? await ch.messages.fetch(st.messageId).catch(() => null) : null;
  if (msg) await msg.edit(payload);
  else msg = await ch.send(payload);
  m.status = { channelId: ch.id, messageId: msg.id, sig, at: Date.now() };
  if (!sameChannel || st?.messageId !== msg.id) await setState(guild.id, 'erlcStatus', m.status).catch(() => {});
  return 'updated';
}

async function updateCounter(guild, cfg, s, m) {
  const c = cfg.erlc;
  if (!c.counterChannel) return;
  const name = (c.counterName || '🎮 En línea: {players}/{max}')
    .replace(/\{players\}/g, s ? String(s.current) : '0').replace(/\{max\}/g, s ? String(s.max) : '—').replace(/\{queue\}/g, s ? String(s.queue) : '0')
    .slice(0, 100);
  // Discord solo deja renombrar un canal 2 veces cada 10 minutos
  if (name === m.lastCounter || Date.now() - m.counterAt < 5 * 60_000) return;
  const ch = guild.channels.cache.get(c.counterChannel) || await guild.channels.fetch(c.counterChannel).catch(() => null);
  if (!ch) return;
  m.counterAt = Date.now();
  if (ch.name === name) { m.lastCounter = name; return; }
  await ch.setName(name, 'Contador de ER:LC').then(() => { m.lastCounter = name; }).catch(() => {});
}

/** Una revisión de un servidor. */
async function tickGuild(client, guildId, { hydrateGuild } = {}) {
  // Apagado: la configuración se vuelve a mirar cada 30 min (si no, la base de datos no dormiría nunca).
  // El bot 24 h se entera al momento de los cambios del panel.
  const linked = require('./link').linked();
  let cfg = await loadConfig(guildId, linked ? 3_600_000 : 30 * 60_000);
  if (!linked && wants(cfg)) cfg = await loadConfig(guildId, 60_000);
  if (!wants(cfg)) return { skipped: 'off' };
  if (!(await premium.isPremium(guildId))) return { skipped: 'premium' };
  const guild = hydrateGuild ? await hydrateGuild(guildId) : client.guilds.cache.get(guildId);
  if (!guild) return { skipped: 'guild' };
  const m = await guildMem(guildId);
  const every = Math.max(1, Number(cfg.erlc.intervalMinutes) || 1) * 60_000 - 5000;
  if (Date.now() - m.lastTry < every) return { skipped: 'interval' };
  m.lastTry = Date.now();
  // Si a la vez van la pieza 24/7 y el aviso de Vercel, solo uno revisa cada minuto (nada de registros repetidos)
  if (!(await db.lock(`erlc:tick:${guildId}`, every).catch(() => true))) return { skipped: 'other-instance' };
  let s = null;
  let error = null;
  try {
    s = await fetchServer(cfg.erlc.key);
  } catch (err) {
    error = err.code === 3002 ? null : err.message;
    m.lastError = { at: Date.now(), message: err.message };
    if (err.code === 4001) return { skipped: 'rate', error: err.message };
  }
  const out = { ok: !!s, players: s?.current ?? null };
  if (s) out.logs = await postLogs(guild, cfg, s, m).catch((e) => { console.error('[erlc] registros', e?.message || e); return 0; });
  out.status = await updateStatus(guild, cfg, s, m, error).catch((e) => { console.error('[erlc] estado', e?.message || e); return 'error'; });
  await updateCounter(guild, cfg, s, m).catch(() => {});
  if (error) out.error = error;
  m.last = { at: Date.now(), ok: !!s, error, players: s?.current ?? null, max: s?.max ?? null, api: s?.api || null };
  return out;
}

async function tickAll(client, { listBotGuilds, hydrateGuild, maxGuilds = 25 } = {}) {
  const list = listBotGuilds ? await listBotGuilds() : [...client.guilds.cache.values()];
  const out = {};
  for (const g of list.slice(0, maxGuilds)) {
    const r = await tickGuild(client, g.id, { hydrateGuild }).catch((e) => ({ error: e?.message || String(e) }));
    if (r.skipped !== 'off') out[g.id] = r;
  }
  return out;
}

/** Prueba la conexión (botón del panel). */
async function test(guild) {
  const cfg = getConfig(guild.id);
  if (!cfg.erlc.key) throw new Error('Pega primero la clave del servidor de ER:LC y guarda.');
  try {
    const s = await fetchServer(cfg.erlc.key);
    return `✅ Conectado a **${s.name}**: ${s.current}/${s.max} jugadores, ${s.queue} en cola${s.joinKey ? `, código ${s.joinKey}` : ''}.`;
  } catch (err) {
    if (err.code === 3002) return '✅ La clave funciona. Ahora mismo el servidor está apagado (no hay nadie dentro).';
    throw new Error(err.message);
  }
}

/** Fuerza una revisión ahora (botón del panel). */
async function refreshNow(guild) {
  const m = await guildMem(guild.id);
  m.lastTry = 0;
  if (m.status) m.status.sig = null;
  await db.kvDel(`erlc:tick:${guild.id}`).catch(() => {});
  return tickGuild(guild.client, guild.id, { hydrateGuild: async () => guild });
}

async function current(guild) {
  const cfg = getConfig(guild.id);
  try {
    return { s: await fetchServer(cfg.erlc.key) };
  } catch (err) {
    return { s: null, error: err.code === 3002 ? null : err.message };
  }
}

async function handle(interaction, action) {
  if (action !== 'players') return null;
  const cfg = getConfig(interaction.guildId);
  if (!(await premium.isPremium(interaction.guildId))) return interaction.reply({ content: premium.lockedText('ER:LC en directo'), flags: 64 });
  await interaction.deferReply({ flags: 64 });
  const { s, error } = await current(interaction.guild);
  const p = playersPayload(cfg, s);
  if (error) p.embeds[0].setDescription(`⚠️ ${error}`);
  return interaction.editReply(p);
}

module.exports = {
  fetchServer, runCommand, normalize, who, statusPayload, playersPayload, tickGuild, tickAll, test, refreshNow, current, wants,
  ErlcError, ERRORS, TEAM_ES,
  components: { erlc: handle },
  _reset() { mem.clear(); wait429.clear(); v2Down.clear(); },
  _mem: mem,
};
