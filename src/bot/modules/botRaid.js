/**
 * Raids hechos con bots, mensaje a mensaje (bot 24 h, al instante):
 *  - Un bot del servidor que hace @everyone sin parar, o repite el mismo texto en muchos canales → se expulsa.
 *  - Una «app externa»: un bot que NO está en el servidor y que trae cualquier persona con sus comandos.
 *    Al bot no se le puede expulsar (no está dentro): se aísla a quien lo usa.
 * En los dos casos se borran esos mensajes y se avisa. Todo va en memoria: la base de datos solo se toca si hay ataque.
 */
const { Routes, PermissionFlagsBits: P } = require('discord.js');
const db = require('../../database');

const WINDOW_MS = 15_000;
const PINGS = 4; // mensajes con @everyone de un mismo bot
const COPIES = 10; // veces el mismo texto…
const COPY_CHANNELS = 4; // …en al menos estos canales
const EXTERNAL = 5; // mensajes de apps externas que trae una misma persona
const MUTE_MS = 24 * 60 * 60_000;
const MOD_BITS = P.Administrator | P.ManageGuild | P.ManageMessages | P.BanMembers | P.KickMembers | P.ModerateMembers;

const seen = new Map(); // «servidor:quién» → [{ t, id, ch, ping, text }]
const acted = new Map(); // «servidor:quién» → hasta cuándo se siguen borrando sus mensajes

function sweep(now) {
  if (seen.size + acted.size < 500) return;
  for (const [k, l] of seen) if (now - l.at(-1).t > WINDOW_MS) seen.delete(k);
  for (const [k, t] of acted) if (t < now) acted.delete(k);
}

/** Quién trae una app externa (null si el comando es de un bot que sí está en el servidor). */
function externalUser(msg) {
  const meta = msg.interactionMetadata;
  const owners = meta?.authorizingIntegrationOwners;
  return owners && owners[1] && !owners[0] ? meta.user?.id || null : null;
}

async function wipe(client, list) {
  const by = new Map();
  for (const x of list) by.set(x.ch, [...(by.get(x.ch) || []), x.id]);
  let n = 0;
  const reason = 'ASTRIX · Seguridad: mensajes de un raid con bots';
  await Promise.all([...by].map(async ([ch, ids]) => {
    try {
      if (ids.length > 1) await client.rest.post(Routes.channelBulkDelete(ch), { body: { messages: ids.slice(0, 100) }, reason });
      else await client.rest.delete(Routes.channelMessage(ch, ids[0]), { reason });
      n += ids.length;
    } catch { /* ya borrado o sin permiso */ }
  }));
  return n;
}

async function onMessage(client, msg, cfg) {
  const s = cfg.security;
  if (!s?.enabled || s.botSpam === false || !msg.author || msg.author.id === client.user?.id) return null;
  const gid = msg.guildId;
  const guard = require('./guard');
  const who = { ownerId: msg.guild?.ownerId, botId: client.user?.id };
  const ext = externalUser(msg);
  // Un webhook normal no es un bot del servidor, y la respuesta a un comando de un bot de dentro es uso normal
  if (!ext && (!msg.author.bot || msg.webhookId || msg.interactionMetadata)) return null;
  const uid = ext || msg.author.id;
  if (guard.trusted(cfg, uid, who)) return null;
  if (ext && (msg.guild?.members.cache.get(uid)?.permissions?.bitfield ?? 0n) & MOD_BITS) return null;

  const now = Date.now();
  const key = `${gid}:${uid}`;
  const one = { t: now, id: msg.id, ch: msg.channelId, ping: !!msg.mentions?.everyone, text: String(msg.content || '').trim() };
  if (acted.get(key) > now) { await wipe(client, [one]); return { wiped: true }; }
  sweep(now);
  const list = [...(seen.get(key) || []).filter((x) => now - x.t < WINDOW_MS), one].slice(-100);
  seen.set(key, list);
  const pings = list.filter((x) => x.ping).length;
  const same = one.text ? list.filter((x) => x.text === one.text) : [];
  const hit = ext ? list.length >= EXTERNAL || pings >= 2
    : pings >= PINGS || (same.length >= COPIES && new Set(same.map((x) => x.ch)).size >= COPY_CHANNELS);
  if (!hit) return null;
  acted.set(key, now + 60_000);
  seen.delete(key);
  if (!(await db.lock(`guard:botraid:${gid}:${uid}`, 60_000))) return null;

  const what = pings >= 2 ? `${pings} mensajes con @everyone` : `${list.length} mensajes`;
  let res;
  if (ext) {
    res = await client.rest.patch(Routes.guildMember(gid, uid), { body: { communication_disabled_until: new Date(now + MUTE_MS).toISOString() }, reason: 'ASTRIX · Seguridad: spam con una app externa' })
      .then(() => ({ ok: true, text: '🔇 Aislado 24 h' }), (err) => ({ ok: false, text: `❌ No he podido aislarle: ${guard.errText(err)}` }));
  } else res = await guard.neutralize(client, msg.guild, cfg, uid, `raid con un bot (${what})`);
  const n = await wipe(client, list);
  if (!res.ok) acted.set(key, now + 10 * 60_000); // no se le ha podido echar: al menos se le sigue borrando
  const origin = ext ? null : await require('./origin').trace(client, gid, uid, { t0: list[0].t });
  await guard.alert(client, cfg, {
    gid,
    title: ext ? '🧩 Raid con una app externa' : '🤖 Raid con un bot del servidor',
    kind: 'botBlocked',
    uid,
    acts: ext ? ['ban', 'unmute', 'trust'] : res.ok ? ['trust'] : ['ban', 'kick'],
    head: guard.head(ext ? 'RAID CON APP EXTERNA' : 'RAID CON BOT', `ID ${uid}`, res.ok ? 'ATAQUE FRENADO' : 'NO SE HA PODIDO FRENAR', res.ok),
    lines: [
      ext ? `<@${uid}> ha usado un bot que **no está en el servidor** (<@${msg.author.id}>) para mandar **${what}** en segundos.`
        : `El bot <@${uid}> ha mandado **${what}** en segundos.`,
      '',
      `➜ ⚡ **Resultado:** ${res.text}`,
      `➜ 🧹 **Mensajes borrados:** ${n}`,
      ...require('./origin').lines(origin),
      ext ? '💡 Para que nadie pueda: Panel → Seguridad → Escáner → «Arreglar» le quita a @everyone el permiso «Usar aplicaciones externas».' : null,
      res.ok ? null : '👉 Sube el rol de ASTRIX arriba del todo (Ajustes del servidor → Roles).',
    ],
  });
  await require('./brain').signal(client, gid, cfg, { kind: 'bot', actor: uid, banned: !ext && res.ok, detail: `raid con ${ext ? 'una app externa' : 'un bot'}: ${what}` })
    .catch((e) => console.error('[cerebro]', e?.message || e));
  if (res.ok) await require('./liveStats').stopped(gid, { botId: ext ? null : uid });
  if (res.ok && !ext) await require('./history').botOut(client, gid, uid, 'Raid de mensajes');
  // Solo el @everyone repetido es una señal clara: un bot normal puede mandar el mismo texto a varios canales
  require('./blacklist').evidence(client, { gid, gname: msg.guild?.name, ownerId: msg.guild?.ownerId, cfg, uid, weight: pings >= 2 ? 'strong' : 'weak', origin, what: `Raid de mensajes: ${what}` })
    .catch((e) => console.error('[lista negra]', e?.message || e));
  return { uid, ext: !!ext, res, deleted: n };
}

module.exports = { onMessage, _reset() { seen.clear(); acted.clear(); } };
