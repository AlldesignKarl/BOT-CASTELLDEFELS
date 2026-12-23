/**
 * Avisos de voz: «X ha entrado en el canal Y».
 *
 * Discord solo cuenta quién entra y sale de voz por su conexión en directo (gateway): no hay ninguna
 * consulta normal que lo diga. En Vercel el bot no está siempre conectado, así que cada minuto se conecta
 * un momento y REANUDA la sesión anterior: Discord le manda todo lo que ha pasado mientras no estaba.
 *
 *  - Reanudar no gasta inicios de sesión (Discord da 1000 al día y, si se pasan, cambia el token). Solo se
 *    inicia una sesión nueva si la anterior ya no vale, como mucho una cada 5 minutos y dejando margen.
 *  - Con una sesión nueva llega la foto de quién está en voz ahora: se compara con la última conocida.
 *  - En los minutos tranquilos no se toca la base de datos (para que la gratuita pueda dormir).
 *  - Cada aviso se reclama antes de enviarse: con dos instancias a la vez no sale repetido.
 */
const { Routes, PermissionFlagsBits } = require('discord.js');
const db = require('../../database');
const { loadConfig } = require('../../config');
const { makeEmbed } = require('../utils/embeds');

const KV = 'voice:session';
const CFG_TTL = 60 * 60_000;
const INTENTS = (1 << 0) | (1 << 7); // servidores + estados de voz
const STALE_MS = 3 * 60_000;
const STATE_MAX_AGE = 20 * 60_000; // una foto más vieja no sirve para decir «ha entrado»
const IDENTIFY_EVERY = 5 * 60_000;
const IDENTIFY_MARGIN = 200;
const CONNECT_MS = 9000;
const MAX_LINES = 20;

let mem = null; // { id, seq, url, at, states: { gid: { uid: channelId } } }
let running = null;
let last = null; // último resultado (para el panel)

const wants = (cfg) => !!(cfg?.voice?.enabled && cfg.voice.channel);
const nameOf = (member, user) => member?.nick || user?.global_name || user?.username || null;

/** Foto de la persona: la del servidor, la suya o la de Discord por defecto. */
function avatarOf(gid, member, user) {
  if (!user?.id) return null;
  if (member?.avatar) return `https://cdn.discordapp.com/guilds/${gid}/users/${user.id}/avatars/${member.avatar}.png?size=256`;
  if (user.avatar) return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(user.id) >> 22n) % 6n)}.png`;
}

// Nombre e icono del servidor y nombres de sus canales (para la imagen): se piden como mucho cada 10 min
const places = new Map();
async function placeOf(client, gid, ids = []) {
  const hit = places.get(gid);
  if (hit && Date.now() - hit.at < 10 * 60_000 && ids.every((id) => hit.channels[id])) return hit;
  const [guild, list] = await Promise.all([client.rest.get(Routes.guild(gid)).catch(() => null), client.rest.get(Routes.guildChannels(gid)).catch(() => [])]);
  const out = { at: Date.now(), name: guild?.name, icon: guild?.icon ? `https://cdn.discordapp.com/icons/${gid}/${guild.icon}.png?size=256` : null, channels: Object.fromEntries((list || []).map((c) => [c.id, c.name])) };
  places.set(gid, out);
  return out;
}

/** Imagen del aviso. Nunca falla: si algo va mal, el aviso sale sin ella. */
async function imageFor(client, gid, cfg, list, count) {
  try {
    const place = await placeOf(client, gid, list.map((c) => c.to || c.from));
    const people = [...new Map(list.map((c) => [c.uid, { name: c.name || 'Alguien', avatar: c.avatar }])).values()];
    const chans = [...new Set(list.map((c) => c.to || c.from))];
    return await require('../utils/scene').voiceBanner({
      people: people.slice(0, 5), total: people.length, channel: chans.length === 1 ? place.channels[chans[0]] : 'Varios canales',
      kind: list.every((c) => c.kind === list[0].kind) ? list[0].kind : 'mix',
      count: chans.length === 1 && list[0].to ? count(chans[0]) : 0,
      accent: list.every((c) => c.kind === 'leave') ? '#EF4444' : cfg.voice.color,
      serverName: cfg.general.serverName || place.name, serverIcon: place.icon,
    });
  } catch (err) {
    console.error('[voz] imagen', err?.message || err);
    return null;
  }
}

/** Compara dónde estaba y dónde está: 'join' | 'leave' | 'move' | null */
function change(before, after) {
  if ((before || null) === (after || null)) return null;
  if (!before) return 'join';
  return after ? 'move' : 'leave';
}

/** Conecta un momento con Discord. Devuelve { mode, changes, states, session } o lanza un error. */
function connect({ token, url, session, states, trustStates }) {
  return new Promise((resolve, reject) => {
    const WS = globalThis.WebSocket || require('ws');
    const ws = new WS(`${url.replace(/\/+$/, '')}/?v=10&encoding=json`);
    const next = JSON.parse(JSON.stringify(states || {}));
    const changes = [];
    const s = { id: session?.id || null, seq: session?.seq ?? null, url: session?.url || null };
    const waiting = new Set();
    let mode = session?.id ? 'reanudada' : 'nueva';
    let settled = false;
    let quiet = null;
    const end = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(quiet);
      // Cualquier código distinto de 1000/1001 deja la sesión abierta para reanudarla
      try { ws.close(4000); } catch { /* ya cerrada */ }
      if (err) reject(err); else resolve({ mode, changes, states: next, session: s });
    };
    const timer = setTimeout(() => (waiting.size && mode === 'nueva' && s.id ? end() : end(new Error('Discord no respondió a tiempo'))), CONNECT_MS);
    const send = (op, d) => ws.send(JSON.stringify({ op, d }));
    const apply = (gid, vs) => {
      const g = (next[gid] = next[gid] || {});
      const kind = change(g[vs.user_id], vs.channel_id);
      if (kind) changes.push({ gid, uid: vs.user_id, kind, from: g[vs.user_id] || null, to: vs.channel_id || null, name: nameOf(vs.member, vs.member?.user), avatar: avatarOf(gid, vs.member, vs.member?.user), bot: !!vs.member?.user?.bot, key: `${s.id}:${s.seq}` });
      if (vs.channel_id) g[vs.user_id] = vs.channel_id; else delete g[vs.user_id];
    };
    ws.onerror = () => end(new Error('No se pudo conectar con Discord'));
    ws.onclose = (e) => {
      if (settled) return;
      const err = new Error(`Discord cerró la conexión (${e?.code || '?'})`);
      // 4007/4009: la sesión ya no vale. 4004: token incorrecto.
      if ([4007, 4009].includes(e?.code)) err.invalid = true;
      end(err);
    };
    ws.onmessage = (ev) => {
      let p;
      try { p = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch { return; }
      if (p.s != null) s.seq = p.s;
      if (p.op === 10) {
        if (session?.id) send(6, { token, session_id: session.id, seq: session.seq });
        else send(2, { token, intents: INTENTS, properties: { os: 'linux', browser: 'astrix', device: 'astrix' }, presence: { status: 'online', afk: false, since: null, activities: [] } });
      } else if (p.op === 1) {
        send(1, s.seq);
      } else if (p.op === 9) {
        const err = new Error('La sesión ya no vale');
        err.invalid = true;
        end(err);
      } else if (p.op === 7) {
        // Discord pide volver a conectar: la sesión sigue valiendo para el próximo minuto
        if (s.id) end(); else end(new Error('Discord pidió volver a conectar'));
      } else if (p.op === 0) {
        if (p.t === 'READY') {
          s.id = p.d.session_id;
          s.url = p.d.resume_gateway_url || url;
          for (const g of p.d.guilds || []) waiting.add(g.id);
          if (!waiting.size) quiet = setTimeout(end, 300);
        } else if (p.t === 'GUILD_CREATE') {
          const members = new Map((p.d.members || []).map((m) => [m.user?.id, m]));
          const now = {};
          for (const vs of p.d.voice_states || []) if (vs.channel_id) now[vs.user_id] = vs.channel_id;
          const before = next[p.d.id];
          if (before && trustStates) {
            for (const uid of new Set([...Object.keys(before), ...Object.keys(now)])) {
              const kind = change(before[uid], now[uid]);
              const m = members.get(uid);
              if (kind) changes.push({ gid: p.d.id, uid, kind, from: before[uid] || null, to: now[uid] || null, name: nameOf(m, m?.user), avatar: avatarOf(p.d.id, m, m?.user), bot: !!m?.user?.bot, key: `foto:${uid}:${before[uid] || 0}:${now[uid] || 0}:${Math.floor(Date.now() / IDENTIFY_EVERY)}` });
            }
          }
          next[p.d.id] = now;
          waiting.delete(p.d.id);
          if (!waiting.size && s.id) { clearTimeout(quiet); quiet = setTimeout(end, 200); }
        } else if (p.t === 'GUILD_DELETE') {
          waiting.delete(p.d.id);
          if (!p.d.unavailable) delete next[p.d.id];
          if (!waiting.size && mode === 'nueva') { clearTimeout(quiet); quiet = setTimeout(end, 200); }
        } else if (p.t === 'VOICE_STATE_UPDATE' && p.d.guild_id) {
          apply(p.d.guild_id, p.d);
        } else if (p.t === 'RESUMED') {
          // Ya ha llegado todo lo pendiente
          mode = 'reanudada';
          send(1, s.seq);
          quiet = setTimeout(end, 250);
        }
      }
    };
  });
}

const ICON = { join: '🟢', leave: '🔴', move: '🔀' };
function lineOf(c, count) {
  const who = `<@${c.uid}>${c.name ? ` (**${String(c.name).replace(/([*_`~|>\\])/g, '\\$1').slice(0, 60)}**)` : ''}`;
  const people = count ? ` · 👥 ${count}` : '';
  if (c.kind === 'join') return `${ICON.join} ${who} ha entrado en <#${c.to}>${people}`;
  if (c.kind === 'move') return `${ICON.move} ${who} ha pasado de <#${c.from}> a <#${c.to}>${people}`;
  return `${ICON.leave} ${who} ha salido de <#${c.from}>`;
}

/** Publica los cambios de un servidor (todos juntos en un mensaje). */
async function announce(client, gid, cfg, changes, states = {}) {
  const v = cfg.voice;
  if (!wants(cfg)) return 0;
  const ignored = new Set(v.ignoreChannels || []);
  const on = { join: v.joins !== false, move: v.moves !== false, leave: !!v.leaves };
  const list = [];
  for (const c of changes) {
    if (!on[c.kind] || c.bot || ignored.has(c.kind === 'leave' ? c.from : c.to)) continue;
    if (c.key && !(await db.lock(`voice:ev:${gid}:${c.uid}:${c.key}`, 3_600_000))) continue;
    list.push(c);
  }
  if (!list.length) return 0;
  const count = (ch) => Object.values(states).filter((x) => x === ch).length;
  for (let i = 0; i < list.length; i += MAX_LINES) {
    const part = list.slice(i, i + MAX_LINES);
    const only = part.every((c) => c.kind === part[0].kind) ? part[0].kind : 'mix';
    const embed = makeEmbed(cfg, {
      title: { join: '🔊 Entrada en voz', move: '🔀 Cambio de canal de voz', leave: '🔇 Salida de voz', mix: '🔊 Movimiento en voz' }[only],
      description: part.map((c) => lineOf(c, c.to ? count(c.to) : 0)).join('\n'),
      color: only === 'leave' ? '#EF4444' : v.color,
    });
    const image = v.image === false ? null : await imageFor(client, gid, cfg, part, count);
    if (image) embed.setImage('attachment://voz.jpg');
    await client.rest.post(Routes.channelMessages(v.channel), { body: { embeds: [embed.toJSON()], allowed_mentions: { parse: [] } }, files: image ? [{ name: 'voz.jpg', data: image }] : undefined });
  }
  return list.length;
}

async function gatewayInfo(client) {
  const g = await client.rest.get(Routes.gatewayBot());
  return { url: process.env.DISCORD_GATEWAY_URL || g.url, remaining: g.session_start_limit?.remaining ?? 0 };
}

/** Conecta (reanudando si se puede) y publica lo que haya pasado. */
async function run(client, { listBotGuilds, force = false }) {
  const cfgs = new Map();
  for (const g of await listBotGuilds()) {
    const cfg = await loadConfig(g.id, force ? 0 : CFG_TTL).catch(() => null);
    if (wants(cfg)) cfgs.set(g.id, cfg);
  }
  if (!cfgs.size) return { off: true };
  if (await companionOn()) return { companion: true };

  const now = Date.now();
  // En memoria si es de hace nada; si no (instancia nueva), lo guardado
  const load = async () => { mem = (await db.kvGet(KV).catch(() => null)) || null; };
  if (!mem || now - mem.at > STALE_MS) await load();
  let res = null;
  const token = client.token || process.env.DISCORD_TOKEN;
  const resume = () => connect({ token, url: mem.url, session: mem, states: mem.states, trustStates: true });
  if (mem?.id) {
    const tried = mem.id;
    try {
      res = await resume();
    } catch (err) {
      if (!err.invalid) throw err;
      // Puede que otra instancia ya haya abierto una sesión nueva
      await load();
      if (mem?.id && mem.id !== tried) res = await resume().catch((e) => { if (!e.invalid) throw e; return null; });
    }
  }
  if (!res) {
    if (!(await db.lock('voice:identify', IDENTIFY_EVERY))) return { waiting: true };
    const info = await gatewayInfo(client);
    if (info.remaining < IDENTIFY_MARGIN) return { limited: true, remaining: info.remaining };
    res = await connect({ token, url: info.url, session: null, states: mem?.states || {}, trustStates: !!mem && now - mem.at < STATE_MAX_AGE });
    res.session.url = process.env.DISCORD_GATEWAY_URL || res.session.url;
  }

  const fresh = res.mode === 'nueva';
  mem = { ...res.session, at: Date.now(), states: res.states };
  let sent = 0;
  let error = null;
  for (const [gid, cfg] of cfgs) {
    const mine = res.changes.filter((c) => c.gid === gid);
    if (!mine.length) continue;
    try { sent += await announce(client, gid, cfg, mine, res.states[gid]); } catch (err) {
      error = err?.message || String(err);
      console.error('[voz]', gid, error);
    }
  }
  // Solo se guarda si ha cambiado algo (o es una sesión nueva)
  if (fresh || res.changes.length) await db.kvSet(KV, mem, 24 * 3_600_000).catch(() => {});
  return { mode: res.mode, changes: res.changes.length, sent, ...(error ? { error } : {}) };
}

let companion = { at: 0, on: false };
async function companionOn() {
  // La pieza 24/7 avisa al instante; se mira como mucho cada hora para no despertar la base de datos
  if (Date.now() - companion.at > 60 * 60_000) companion = { at: Date.now(), on: await require('./memberWatch').companionAlive().catch(() => false) };
  return companion.on;
}

/** Revisión de cada minuto. Nunca lanza errores. */
function tick(client, opts) {
  if (running) return running;
  running = run(client, opts)
    .catch((err) => { console.error('[voz]', err?.message || err); return { error: String(err?.message || err).slice(0, 160) }; })
    .then((r) => { last = { ...r, at: Date.now() }; return r; })
    .finally(() => { running = null; });
  return running;
}

/** Con la pieza 24/7 (discord.js conectado): un cambio de estado de voz al momento. */
async function onVoiceState(client, before, after) {
  const gid = after.guild.id;
  const kind = change(before.channelId, after.channelId);
  if (!kind) return 0;
  const cfg = await loadConfig(gid, 60_000);
  const u = after.member?.user || before.member?.user;
  const states = Object.fromEntries([...after.guild.voiceStates.cache.values()].filter((v) => v.channelId).map((v) => [v.id, v.channelId]));
  return announce(client, gid, cfg, [{ gid, uid: after.id, kind, from: before.channelId, to: after.channelId, name: after.member?.displayName || u?.username, avatar: after.member?.displayAvatarURL?.({ extension: 'png', size: 256 }) || null, bot: !!u?.bot }], states);
}

/** Cuánta gente hay en voz según la última conexión. */
const inVoice = (gid) => Object.keys(mem?.states?.[gid] || {}).length;

/** Canal de solo lectura para los avisos. Lo ve el staff y el bot. */
async function createChannel(client, guild, cfg) {
  const P = PermissionFlagsBits;
  const botId = client.user?.id || (await client.rest.get(Routes.user('@me'))).id;
  const staff = [...new Set([...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])])].filter((r) => guild.roles.cache.has(r));
  return client.rest.post(Routes.guildChannels(guild.id), {
    body: {
      name: '🔊・avisos-voz', type: 0,
      topic: '🔊 Aquí avisa ASTRIX cuando alguien entra en un canal de voz.',
      permission_overwrites: [
        { id: guild.id, type: 0, allow: '0', deny: String(P.ViewChannel | P.SendMessages) },
        ...staff.map((id) => ({ id, type: 0, allow: String(P.ViewChannel | P.ReadMessageHistory), deny: '0' })),
        { id: botId, type: 1, allow: String(P.ViewChannel | P.SendMessages | P.EmbedLinks | P.ReadMessageHistory), deny: '0' },
      ],
    },
    reason: 'Canal de avisos de voz',
  });
}

function _reset() { mem = null; last = null; places.clear(); running = null; companion = { at: 0, on: false }; }

module.exports = { tick, announce, onVoiceState, createChannel, inVoice, wants, change, status: () => last, _reset };
