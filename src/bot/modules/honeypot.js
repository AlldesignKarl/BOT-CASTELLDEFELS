/**
 * Canal trampa (honeypot): un canal señuelo en el que nadie debe escribir.
 * Los bots de raid y las cuentas robadas escriben en todos los canales que ven; en cuanto alguien escribe
 * aquí, se le banea (o expulsa / aísla) y se borran sus mensajes.
 *
 * Lo revisa el vigía de cada minuto (modWatch). Como el resto del vigía, en una revisión sin novedades no
 * toca la base de datos: el cursor va en memoria y solo se guarda cuando hay mensajes nuevos.
 */
const { Routes, PermissionFlagsBits, ChannelType } = require('discord.js');
const db = require('../../database');
const brand = require('../../brand');
const { securityAttachment } = require('../utils/securityCard');
const emojis = require('../utils/emojis');
const { BLACK, terminal, plain } = require('../utils/secStyle');

const ACTION_TEXT = {
  ban: { short: 'BANEO AUTOMÁTICO', long: 'el **baneo automático**', done: '⛔ Baneado' },
  softban: { short: 'EXPULSIÓN AUTOMÁTICA', long: 'la **expulsión automática** y el borrado de tus mensajes', done: '🧹 Expulsado y mensajes borrados (softban)' },
  kick: { short: 'EXPULSIÓN AUTOMÁTICA', long: 'la **expulsión automática**', done: '👢 Expulsado' },
  timeout: { short: 'AISLAMIENTO AUTOMÁTICO', long: 'el **aislamiento automático** de tu cuenta durante 7 días', done: '🔇 Aislado 7 días' },
};
const STAFF_PERMS = PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageMessages
  | PermissionFlagsBits.BanMembers | PermissionFlagsBits.KickMembers | PermissionFlagsBits.ModerateMembers;
const TIMEOUT_MS = 7 * 86_400_000;

const cursors = new Map(); // guildId → { channel, last }
const big = (id) => { try { return BigInt(id || 0); } catch { return 0n; } };
const kvKey = (gid) => `hp:cursor:${gid}`;
const errText = (err) => (err?.code === 50013 || err?.status === 403 ? 'el bot no tiene permiso (sube su rol por encima)' : String(err?.message || err).slice(0, 90));

/** Foto de perfil de un usuario de Discord (o la de por defecto). */
function avatarUrl(user) {
  if (!user?.id) return null;
  if (user.avatar) return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${String(user.avatar).startsWith('a_') ? 'gif' : 'png'}?size=128`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((big(user.id) >> 22n) % 6n)}.png`;
}

/** Mensaje de aviso que se fija en el canal trampa. */
async function warningPayload(serverName, cfg) {
  const h = cfg.honeypot;
  const act = ACTION_TEXT[h.action] || ACTION_TEXT.ban;
  const banner = await securityAttachment('trap', { accent: /^#[0-9a-f]{6}$/i.test(h.color || '') ? h.color : undefined });
  const logo = cfg.general.logoUrl;
  const embed = {
    title: '⛔ ZONA RESTRINGIDA ・ CANAL TRAMPA 🍯',
    description: [
      terminal([
        ['rojo', '█▓▒░ ⚠ ALERTA DE SEGURIDAD ⚠ ░▒▓█'],
        ['amarillo', '▶ CANAL VIGILADO 24/7 · NO ESCRIBAS AQUÍ'],
        ['blanco', `▶ RESPUESTA: ${act.short}`],
      ]),
      `🛡️ Este canal forma parte del **sistema de defensa de ${serverName}**.`,
      '🚷 **No es para hablar, usar comandos ni hacer pruebas.**',
    ].join('\n'),
    color: BLACK,
    fields: [
      {
        name: '🎯 ¿Para qué sirve?',
        value: '🤖 **Caza bots de raid** y programas de spam\n🔓 **Detecta cuentas robadas** antes de que hagan daño\n⚡ **Actúa sola**, al instante y sin descanso',
      },
      {
        name: '🚨 Aviso importante',
        value: '❌ **No escribas nada:** ni mensajes, ni emojis, ni comandos\n🧪 **No hagas pruebas:** todo se trata como un ataque\n'
          + `🔨 **Sanción:** escribir aquí supone ${act.long}`,
      },
      { name: '📡 Sensor', value: '`🟢 ACTIVO`', inline: true },
      { name: '⏱️ Vigilancia', value: '`24/7`', inline: true },
      { name: '⚡ Respuesta', value: `\`${act.short}\``, inline: true },
    ],
    footer: { text: `🛡️ ${brand.name} Security · Canal trampa activo` },
  };
  if (logo) embed.thumbnail = { url: logo };
  if (banner) embed.image = { url: banner.url };
  return { embeds: [embed], files: banner ? [banner.file] : [], allowedMentions: { parse: [] } };
}

/** Publica (y fija) el aviso en el canal trampa. */
async function publishWarning(guild, cfg, channelId = cfg.honeypot.channel) {
  if (!channelId) throw new Error('Primero elige el canal trampa (o pulsa «Crear el canal trampa»).');
  const ch = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
  if (!ch?.isTextBased?.()) throw new Error('No encuentro el canal trampa o el bot no puede verlo.');
  await emojis.ensure(guild.client);
  const msg = await ch.send(emojis.swapPayload(await warningPayload(cfg.general.serverName || guild.name, cfg)));
  await msg.pin().catch(() => {});
  // El aviso del propio bot no cuenta: el cursor empieza después de él
  cursors.set(guild.id, { channel: ch.id, last: msg.id });
  await db.kvSet(kvKey(guild.id), { channel: ch.id, last: msg.id }).catch(() => {});
  return ch;
}

/** Crea el canal trampa arriba del todo, visible y con permiso para escribir para todos (si no, no caza a nadie). */
async function createChannel(guild, cfg) {
  const created = await guild.client.rest.post(Routes.guildChannels(guild.id), {
    body: {
      name: '🚫・no-escribir',
      type: ChannelType.GuildText,
      position: 0,
      topic: '⛔ Canal trampa: NO escribas aquí. Quien escriba será sancionado automáticamente.',
      permission_overwrites: [{ id: guild.id, type: 0, allow: String(PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.ReadMessageHistory), deny: String(PermissionFlagsBits.AddReactions | PermissionFlagsBits.CreatePublicThreads | PermissionFlagsBits.CreatePrivateThreads) }],
    },
    reason: 'Canal trampa (honeypot)',
  });
  return created;
}

/** ¿Hay que dejarle en paz? (dueño, bot, confianza, staff y roles exentos) */
function isExempt(cfg, uid, roles, { ownerId, botId, guildRoles }) {
  const h = cfg.honeypot;
  if (uid === ownerId || uid === botId) return true;
  if ((cfg.security?.trustedUsers || []).includes(uid)) return true;
  if (!roles) return false;
  if ((h.exemptRoles || []).some((r) => roles.includes(r))) return true;
  if (h.exemptStaff) {
    const staffRoles = [...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])];
    if (staffRoles.some((r) => roles.includes(r))) return true;
    if (guildRoles && roles.some((r) => { const role = guildRoles.get(r); return role && (BigInt(role.permissions?.bitfield ?? role.permissions ?? 0) & STAFF_PERMS); })) return true;
  }
  return false;
}

async function sendDm(client, uid, payload) {
  try {
    const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
    await client.rest.post(Routes.channelMessages(ch.id), { body: payload });
    return true;
  } catch {
    return false;
  }
}

/** Aplica la sanción configurada. */
async function punish(client, gid, cfg, uid, serverName) {
  const h = cfg.honeypot;
  const reason = { reason: 'Canal trampa: escribió en el canal señuelo (posible bot de raid o cuenta robada)' };
  const delSecs = Math.min(604800, Math.max(0, Number(h.deleteHours) || 0) * 3600);
  if (h.dmUser) {
    await sendDm(client, uid, { embeds: [{
      title: `⛔ Sanción automática en ${serverName}`.slice(0, 256),
      description: 'Has escrito en el **canal trampa**, un canal en el que estaba prohibido escribir. Se usa para frenar bots de raid y cuentas robadas.\n\n'
        + 'Si tu cuenta ha sido robada, cambia tu contraseña y activa la verificación en dos pasos. Si crees que es un error, contacta con el staff.',
      color: 0xED4245,
    }] });
  }
  try {
    if (h.action === 'kick') await client.rest.delete(Routes.guildMember(gid, uid), reason);
    else if (h.action === 'timeout') await client.rest.patch(Routes.guildMember(gid, uid), { body: { communication_disabled_until: new Date(Date.now() + TIMEOUT_MS).toISOString() }, ...reason });
    else {
      await client.rest.put(Routes.guildBan(gid, uid), { body: { delete_message_seconds: h.action === 'softban' ? Math.max(delSecs, 3600) : delSecs }, ...reason });
      if (h.action === 'softban') await client.rest.delete(Routes.guildBan(gid, uid), { reason: 'Canal trampa: softban (solo para borrar sus mensajes)' }).catch(() => {});
    }
    return { ok: true, text: (ACTION_TEXT[h.action] || ACTION_TEXT.ban).done };
  } catch (err) {
    return { ok: false, text: `❌ No se le ha podido sancionar: ${errText(err)}` };
  }
}

async function alert(client, cfg, embed, banner = null, gid = null) {
  if (gid) await require('./secEvents').push(gid, { title: embed.title, kind: 'trap' });
  const ch = cfg.honeypot.logChannel || require('./guard').alertChannel(cfg);
  if (!ch) return false;
  const roles = (cfg.security?.alertRoles || []).slice(0, 5);
  if (banner) embed.image = { url: banner.url };
  await emojis.ensure(client);
  emojis.swap(embed);
  return client.rest.post(Routes.channelMessages(ch), {
    body: { content: roles.length ? roles.map((r) => `<@&${r}>`).join(' ') : undefined, embeds: [embed], allowed_mentions: { parse: [], roles } },
    files: banner ? [banner.rest] : undefined,
  }).then(() => true).catch(() => false);
}

/**
 * Revisión de cada minuto. Devuelve un resumen (para el panel y las pruebas).
 * `getGuild` carga el servidor (dueño y roles) solo si hay alguien que sancionar.
 */
async function poll(client, gid, cfg, { getGuild, now = Date.now() } = {}) {
  const h = cfg.honeypot;
  if (!h?.enabled || !h.channel) return { skipped: 'desactivado' };
  let ch;
  try {
    ch = await client.rest.get(Routes.channel(h.channel));
  } catch (err) {
    return { skipped: 'sin acceso al canal' };
  }
  let st = cursors.get(gid);
  if (!st || st.channel !== h.channel) {
    // Tras un reinicio se recupera el último cursor guardado (así no se escapa nadie que escribiera mientras tanto)
    const saved = await db.kvGet(kvKey(gid)).catch(() => null);
    st = saved?.channel === h.channel ? saved : { channel: h.channel, last: ch.last_message_id || '0' };
    cursors.set(gid, st);
    if (!saved || saved.channel !== h.channel) {
      await db.kvSet(kvKey(gid), st).catch(() => {});
      return { baseline: true };
    }
  }
  if (!ch.last_message_id || big(ch.last_message_id) <= big(st.last)) return { news: 0 };

  let msgs = [];
  try {
    msgs = await client.rest.get(Routes.channelMessages(h.channel), { query: new URLSearchParams({ limit: '100', after: st.last }) });
  } catch (err) {
    return { skipped: 'no puedo leer el canal' };
  }
  const last = msgs.reduce((m, x) => (big(x.id) > big(m) ? x.id : m), st.last);
  st.last = last;
  await db.kvSet(kvKey(gid), { channel: h.channel, last }).catch(() => {});

  const byUser = new Map();
  for (const m of msgs) {
    if (!m.author || m.author.bot || m.webhook_id || ![0, 19, 20].includes(m.type ?? 0)) continue;
    if (!byUser.has(m.author.id)) byUser.set(m.author.id, { user: m.author, msgs: [] });
    byUser.get(m.author.id).msgs.push(m);
  }
  if (!byUser.size) return { news: msgs.length, punished: 0 };

  const guild = getGuild ? await getGuild(gid).catch(() => null) : null;
  const ownerId = guild?.ownerId || null;
  const botId = client.user?.id || null;
  const serverName = cfg.general.serverName || guild?.name || 'el servidor';
  const results = [];
  for (const [uid, { user, msgs: list }] of byUser) {
    const member = await client.rest.get(Routes.guildMember(gid, uid)).catch(() => null);
    if (isExempt(cfg, uid, member?.roles || null, { ownerId, botId, guildRoles: guild?.roles?.cache })) {
      results.push({ uid, exempt: true });
      continue;
    }
    if (!(await db.lock(`hp:${gid}:${uid}`, 10 * 60_000))) continue; // ya se está sancionando
    // Se borran sus mensajes del canal trampa (el baneo también borra los del resto del servidor)
    for (const m of list) await client.rest.delete(Routes.channelMessage(h.channel, m.id), { reason: 'Canal trampa' }).catch(() => {});
    const res = member ? await punish(client, gid, cfg, uid, serverName) : { ok: false, text: '🚪 Ya se había ido del servidor' };
    results.push({ uid, ...res });
    if (res.ok) {
      await require('./moderation').recordAuto(client, gid, cfg, {
        userId: uid, userName: user.global_name || user.username, avatar: avatarUrl(user), guild,
        kind: h.action === 'timeout' ? 'timeout' : h.action, durationMs: h.action === 'timeout' ? TIMEOUT_MS : 0,
        reason: 'Escribir en el canal trampa (protección contra bots de raid y cuentas robadas)',
      });
    }
    const preview = String(list[0]?.content || '').replace(/`/g, "'").slice(0, 300);
    const created = Math.floor(Number((big(uid) >> 22n) + 1420070400000n) / 1000);
    const young = Date.now() / 1000 - created < 30 * 86400;
    await alert(client, cfg, {
      author: { name: `${user.global_name || user.username} · ha caído en la trampa`, icon_url: avatarUrl(user) },
      title: '🍯 CANAL TRAMPA ACTIVADO ・ intruso cazado',
      description: [
        terminal([
          ['rojo', '█▓▒░ INTRUSIÓN DETECTADA · CANAL TRAMPA ░▒▓█'],
          ['amarillo', `▶ INTRUSO: ${user.username}`],
          res.ok ? ['verde', `▶ ESTADO: NEUTRALIZADO · ${plain(res.text).toUpperCase()}`] : ['rojo', `▶ ESTADO: ${plain(res.text).toUpperCase()}`],
        ]),
        preview ? `💬 **Lo que escribió:**\n> ${preview.replace(/\n/g, '\n> ')}` : (list[0]?.attachments?.length ? '💬 **Lo que mandó:** 📎 un archivo adjunto' : null),
      ].filter((x) => x !== null).join('\n').slice(0, 4000),
      thumbnail: { url: avatarUrl(user) },
      fields: [
        { name: '👤 Usuario', value: `<@${uid}>\n\`${user.username}\``, inline: true },
        { name: '🆔 ID', value: `\`${uid}\``, inline: true },
        { name: '📍 Canal', value: `<#${h.channel}>`, inline: true },
        { name: '📅 Cuenta creada', value: `<t:${created}:R>${young ? '\n⚠️ **Cuenta nueva**' : ''}`, inline: true },
        { name: '💥 Mensajes', value: `\`${list.length}\` borrado(s)`, inline: true },
        { name: '⚖️ Medida', value: res.text, inline: true },
      ],
      color: BLACK,
      timestamp: new Date(now).toISOString(),
      footer: { text: `🛡️ ${brand.name} Security · Canal trampa` },
    }, await securityAttachment('trapHit'), gid);
  }
  return { news: msgs.length, punished: results.filter((r) => r.ok).length, results };
}

function forget(gid) {
  if (gid) cursors.delete(gid); else cursors.clear();
}

module.exports = { poll, warningPayload, publishWarning, createChannel, isExempt, forget, ACTION_TEXT };
