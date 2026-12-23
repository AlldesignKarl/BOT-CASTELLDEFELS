/** Sorteos, encuestas, anuncios, eventos y estado del servidor. */
const crypto = require('crypto');
const { ButtonStyle, MessageFlags, AttachmentBuilder } = require('discord.js');
const db = require('../../database');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars, reply, truncate } = require('../utils/embeds');
const { fetchGuild, fetchAllMembers } = require('../utils/guilds');
const { getTextChannel, button, linkButton, row, debounce, disableComponents, buildModal, getModalValue, dm } = require('../utils/helpers');
const { canUse } = require('../utils/permissions');
const { ts } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');
const { voteCard } = require('../utils/voteCard');
const { storeImage } = require('../utils/storedImages');
const { bar } = require('../utils/emojis');

async function fetchMessage(guild, channelId, messageId) {
  const ch = await getTextChannel(guild, channelId);
  return ch && messageId ? ch.messages.fetch(messageId).catch(() => null) : null;
}

function pickRandom(arr, n) {
  const copy = [...arr];
  const out = [];
  while (copy.length && out.length < n) out.push(copy.splice(crypto.randomInt(copy.length), 1)[0]);
  return out;
}

// ═════════════════════════ SORTEOS ═════════════════════════
const getGiveaway = async (id) => (await db.get('SELECT * FROM giveaways WHERE id = ?', id)) || null;
const giveawayEntries = async (id) => (await db.all('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ?', id)).map((r) => r.user_id);

async function giveawayPayload(cfg, g) {
  const entries = (await db.get('SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?', g.id)).n;
  const winners = JSON.parse(g.winners || '[]');
  const ended = !!g.ended;
  const n = Number(entries);
  const chance = !ended && n > 0 ? Math.min(100, (g.winners_count / n) * 100) : 0;
  const lines = [
    g.description ? `${g.description}\n` : '',
    ended && !g.cancelled ? `🏆 **${winners.length === 1 ? 'Ganador/a' : 'Ganadores'}:** ${winners.length ? winners.map((w) => `<@${w}>`).join(', ') : '*nadie participó*'}\n` : '',
    g.cancelled ? '🚫 **Sorteo cancelado**\n' : '',
    ended ? `🏁 Terminó ${ts(g.ends_at, 'R')}` : `⏰ Termina ${ts(g.ends_at, 'R')} · ${ts(g.ends_at, 'f')}`,
    `🎟️ **${n}** ${n === 1 ? 'participante' : 'participantes'} · 🎁 **${g.winners_count}** ${g.winners_count === 1 ? 'premio' : 'premios'}${chance ? ` · 🍀 ${chance >= 10 ? Math.round(chance) : chance.toFixed(1).replace('.', ',')} % de ganar` : ''}`,
    `👤 Organiza <@${g.host_id}>`,
    g.required_role ? `🔐 Solo con el rol <@&${g.required_role}>` : '',
  ].filter(Boolean);
  const embed = makeEmbed(cfg, {
    title: `🎉 ${g.prize}`,
    description: lines.join('\n'),
    color: ended ? '#64748B' : cfg.giveaways.color,
    footer: `ID del sorteo: ${g.id} · ${cfg.general.footerText || cfg.general.serverName || require("../utils/guildNames").get(cfg._guildId)}`,
  });
  return {
    embeds: [embed],
    components: [row(button(`gw:join:${g.id}`, `${cfg.giveaways.buttonLabel || 'Participar'} (${entries})`, ended ? ButtonStyle.Secondary : ButtonStyle.Primary, '🎉', ended))],
  };
}

async function refreshGiveaway(guild, id) {
  const g = await getGiveaway(id);
  if (!g) return;
  const msg = await fetchMessage(guild, g.channel_id, g.message_id);
  if (!msg) return;
  const payload = await giveawayPayload(getConfig(guild.id), g);
  // Al acabar con ganador, la imagen cambia a la del trofeo; si no, se queda la que tenía
  if (g.ended && !g.cancelled && JSON.parse(g.winners || '[]').length) {
    const won = await withBanner(guild, payload, { kind: 'trophy', eyebrow: 'Sorteo terminado', title: '¡Tenemos ganador!', subtitle: truncate(g.prize, 60), auto: true });
    await msg.edit(won.files ? { ...won, attachments: [] } : keepBanner(msg, won)).catch(() => {});
    return;
  }
  await msg.edit(keepBanner(msg, payload)).catch(() => {});
}

async function createGiveaway({ guild, channel, host, prize, description, durationMs, winners, requiredRole }) {
  const cfg = getConfig(guild.id);
  const now = Date.now();
  const info = (await db.run('INSERT INTO giveaways (guild_id, channel_id, prize, description, winners_count, host_id, required_role, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', guild.id, channel.id, prize, description || null, winners, host.id, requiredRole || null, now + durationMs, now));
  const g = await getGiveaway(info.lastId);
  const ping = cfg.giveaways.pingRole;
  const msg = await channel.send({ content: ping ? `<@&${ping}>` : undefined, ...await withBanner(guild, await giveawayPayload(cfg, g), { kind: 'giveaway', title: g.prize, subtitle: 'Pulsa el botón y participa', pills: [[`${winners} ${winners === 1 ? 'PREMIO' : 'PREMIOS'}`, '#EC4899'], ['GRATIS']], auto: true }), allowedMentions: { roles: ping ? [ping] : [] } });
  (await db.run('UPDATE giveaways SET message_id = ? WHERE id = ?', msg.id, g.id));
  return await getGiveaway(g.id);
}

async function endGiveaway(guild, id, { reroll = false, count } = {}) {
  const g = await getGiveaway(id);
  if (!g || g.guild_id !== guild.id) throw new Error('No existe ese sorteo.');
  if (!reroll && g.ended) throw new Error('Ese sorteo ya ha terminado.');
  if (reroll && !g.ended) throw new Error('El sorteo aún no ha terminado.');
  const entries = await giveawayEntries(id);
  const previous = JSON.parse(g.winners || '[]');
  const pool = reroll ? entries.filter((e) => !previous.includes(e)) : entries;
  const winners = pickRandom(pool.length ? pool : entries, count || g.winners_count);
  const upd = await db.run(`UPDATE giveaways SET ended = 1, winners = ?, ends_at = CASE WHEN ended = 0 THEN ? ELSE ends_at END
    WHERE id = ? AND ended = ?`, JSON.stringify(winners), Math.min(Date.now(), g.ends_at), id, reroll ? 1 : 0);
  if (!upd.changes) throw new Error('Ese sorteo ya ha terminado.');
  await refreshGiveaway(guild, id);
  const ch = await getTextChannel(guild, g.channel_id);
  if (ch) {
    const text = winners.length
      ? `🎉 ¡Enhorabuena ${winners.map((w) => `<@${w}>`).join(', ')}! ${reroll ? 'Sois los nuevos ganadores' : 'Habéis ganado'} **${g.prize}**. Contactad con <@${g.host_id}>.`
      : `😢 Nadie participó en el sorteo de **${g.prize}**.`;
    await ch.send({ content: text, reply: g.message_id ? { messageReference: g.message_id, failIfNotExists: false } : undefined }).catch(() => {});
  }
  // Aviso por privado a quien gana (si tiene los privados cerrados, no pasa nada)
  const cfg = getConfig(guild.id);
  const link = g.message_id ? `https://discord.com/channels/${guild.id}/${g.channel_id}/${g.message_id}` : null;
  await Promise.all(winners.slice(0, 10).map(async (id2) => {
    const user = await guild.client.users.fetch(id2).catch(() => null);
    if (user) await dm(user, { embeds: [makeEmbed(cfg, { title: '🏆 ¡Has ganado un sorteo!', description: `Te ha tocado **${g.prize}** en **${cfg.general.serverName || guild.name}**.\nHabla con <@${g.host_id}> para recogerlo.`, color: '#FFB020' })], components: link ? [row(linkButton(link, 'Ver el sorteo', '🎉'))] : [] });
  }));
  return winners;
}

async function cancelGiveaway(guild, id) {
  const g = await getGiveaway(id);
  if (!g || g.guild_id !== guild.id) throw new Error('No existe ese sorteo.');
  if (g.ended) throw new Error('Ese sorteo ya ha terminado.');
  (await db.run('UPDATE giveaways SET ended = 1, cancelled = 1 WHERE id = ?', id));
  await refreshGiveaway(guild, id);
}

async function handleGiveaway(interaction, action, args) {
  if (action !== 'join') return null;
  const id = Number(args[0]);
  const g = await getGiveaway(id);
  if (!g || g.ended) return reply.error(interaction, 'Este sorteo ya ha terminado.');
  if (g.required_role && !interaction.member.roles.cache.has(g.required_role)) return reply.error(interaction, `Necesitas el rol <@&${g.required_role}> para participar.`);
  const exists = (await db.get('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?', id, interaction.user.id));
  if (exists) {
    (await db.run('DELETE FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?', id, interaction.user.id));
    await reply.info(interaction, 'Has salido del sorteo. Pulsa de nuevo si quieres volver a participar.');
  } else {
    (await db.run('INSERT INTO giveaway_entries (giveaway_id, user_id) VALUES (?, ?)', id, interaction.user.id));
    await reply.success(interaction, `¡Estás participando en el sorteo de **${g.prize}**! Mucha suerte 🍀`);
  }
  debounce(`gw:${id}`, 3000, () => refreshGiveaway(interaction.guild, id));
  return null;
}

// ═════════════════════════ ENCUESTAS ═════════════════════════
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
const getPoll = async (id) => (await db.get('SELECT * FROM polls WHERE id = ?', id)) || null;

async function pollPayload(cfg, p) {
  const options = JSON.parse(p.options);
  const votes = await db.all('SELECT option_index, COUNT(*) AS n FROM poll_votes WHERE poll_id = ? GROUP BY option_index', p.id);
  const counts = options.map((_, i) => votes.find((r) => r.option_index === i)?.n || 0);
  const voters = (await db.get('SELECT COUNT(DISTINCT user_id) AS n FROM poll_votes WHERE poll_id = ?', p.id)).n;
  const total = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(...counts);
  const showResults = !p.hidden || p.ended;
  const lines = options.map((o, i) => {
    if (!showResults) return `${NUM[i]} ${o}`;
    const pct = total ? counts[i] / total : 0;
    const top = counts[i] === max && max > 0;
    return `${NUM[i]} **${o}**${p.ended && top ? ' 🏆' : ''}\n${bar(pct, options.length > 6 ? 6 : 10, top ? 'verde' : 'morado')}  **${Math.round(pct * 100)} %** · ${counts[i]} ${counts[i] === 1 ? 'voto' : 'votos'}`;
  });
  const status = p.ended ? '🔒 **Encuesta cerrada**' : p.ends_at ? `⏰ Cierra ${ts(p.ends_at, 'R')}` : '🟢 Abierta';
  const embed = makeEmbed(cfg, {
    title: `📊 ${p.question}`,
    description: `${lines.join('\n\n')}\n\n${status} · 👥 ${voters} ${Number(voters) === 1 ? 'participante' : 'participantes'}${p.multiple ? ' · ✅ Voto múltiple' : ''}${p.hidden && !p.ended ? ' · 🙈 Resultados ocultos hasta el final' : ''}`,
    color: p.ended ? '#64748B' : cfg.polls.color,
    footer: `ID de la encuesta: ${p.id}`,
  });
  const buttons = options.map((o, i) => button(`poll:vote:${p.id}:${i}`, truncate(o, 70), ButtonStyle.Secondary, NUM[i], !!p.ended));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push(row(...buttons.slice(i, i + 5)));
  return { embeds: [embed], components: rows };
}

async function refreshPoll(guild, id) {
  const p = await getPoll(id);
  if (!p) return;
  const msg = await fetchMessage(guild, p.channel_id, p.message_id);
  if (msg) await msg.edit(keepBanner(msg, await pollPayload(getConfig(guild.id), p))).catch(() => {});
}

async function createPoll({ guild, channel, creator, question, options, durationMs, multiple, hidden }) {
  const cfg = getConfig(guild.id);
  const now = Date.now();
  const info = (await db.run('INSERT INTO polls (guild_id, channel_id, question, options, multiple, hidden, ends_at, creator_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', guild.id, channel.id, question, JSON.stringify(options), multiple ? 1 : 0, hidden ? 1 : 0, durationMs ? now + durationMs : null, creator.id, now));
  const p = await getPoll(info.lastId);
  const ping = cfg.polls.pingRole;
  const msg = await channel.send({ content: ping ? `<@&${ping}>` : undefined, ...await withBanner(guild, await pollPayload(cfg, p), { kind: 'poll', title: question, subtitle: multiple ? 'Puedes elegir varias opciones' : 'Elige una opción abajo', auto: true }), allowedMentions: { roles: ping ? [ping] : [] } });
  (await db.run('UPDATE polls SET message_id = ? WHERE id = ?', msg.id, p.id));
  return await getPoll(p.id);
}

async function endPoll(guild, id) {
  const p = await getPoll(id);
  if (!p || p.guild_id !== guild.id) throw new Error('No existe esa encuesta.');
  if (p.ended) throw new Error('Esa encuesta ya está cerrada.');
  if (!(await db.run('UPDATE polls SET ended = 1 WHERE id = ? AND ended = 0', id)).changes) throw new Error('Esa encuesta ya está cerrada.');
  await refreshPoll(guild, id);
}

async function handlePoll(interaction, action, args) {
  if (action !== 'vote') return null;
  const id = Number(args[0]);
  const idx = Number(args[1]);
  const p = await getPoll(id);
  if (!p || p.ended) return reply.error(interaction, 'Esta encuesta ya está cerrada.');
  const options = JSON.parse(p.options);
  if (!(idx >= 0 && idx < options.length)) return reply.error(interaction, 'Opción no válida.');
  // El voto es definitivo: no se puede quitar ni cambiar (con voto múltiple se pueden añadir más opciones)
  const mine = (await db.all('SELECT option_index FROM poll_votes WHERE poll_id = ? AND user_id = ?', id, interaction.user.id)).map((r) => Number(r.option_index));
  if (mine.includes(idx)) return reply.info(interaction, `✅ Ya has votado **${options[idx]}**. El voto es definitivo y no se puede quitar.`);
  if (mine.length && !p.multiple) return reply.info(interaction, `✅ Ya has votado **${options[mine[0]]}**. El voto es definitivo y no se puede cambiar.`);
  const added = (await db.run('INSERT INTO poll_votes (poll_id, user_id, option_index) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', id, interaction.user.id, idx)).changes;
  if (!added) return reply.info(interaction, `✅ Ya has votado **${options[idx]}**. El voto es definitivo.`);
  await reply.success(interaction, `Has votado **${options[idx]}**. ✅ El voto es definitivo.`);
  debounce(`poll:${id}`, 2500, () => refreshPoll(interaction.guild, id));
  return null;
}

// ═════════════════════════ ANUNCIOS ═════════════════════════

function announcementModal(token) {
  return buildModal(`ann:modal:${token}`, 'Nuevo anuncio', [
    { id: 'title', label: 'Título', max: 256, placeholder: '📢 ¡Novedades en el servidor!' },
    { id: 'content', label: 'Contenido', style: 'paragraph', max: 4000, placeholder: 'Escribe aquí el anuncio. Puedes usar **negrita**, *cursiva*, listas...' },
  ]);
}

/** Guarda las opciones del anuncio mientras se rellena el formulario (en la base de datos, 15 min). */
async function prepareAnnouncement(opts) {
  const token = crypto.randomBytes(8).toString('hex');
  await db.kvSet(`ann:${token}`, opts, 15 * 60_000);
  return token;
}

async function handleAnnouncement(interaction, action, args) {
  if (action !== 'modal') return null;
  const token = /^[0-9a-f]{12,16}$/.test(args[0] || '') ? args[0] : null;
  const opts = token ? await db.kvGet(`ann:${token}`) : null;
  if (token) await db.kvDel(`ann:${token}`);
  if (!opts) return reply.error(interaction, 'El anuncio ha caducado. Vuelve a usar `/anuncio`.');
  const cfg = getConfig(interaction.guildId);
  const channel = await getTextChannel(interaction.guild, opts.channelId);
  if (!channel) return reply.error(interaction, 'No puedo enviar mensajes en ese canal.');
  const embed = makeEmbed(cfg, {
    author: { name: interaction.guild.name, iconURL: interaction.guild.iconURL() || undefined },
    title: getModalValue(interaction, 'title'),
    description: getModalValue(interaction, 'content'),
    color: opts.color || cfg.announcements.color,
    image: opts.image,
    footer: `Anuncio de ${interaction.member.displayName} · ${cfg.general.footerText || cfg.general.serverName || interaction.guild.name}`,
  });
  const mentions = [];
  if (opts.everyone) mentions.push('@everyone');
  if (opts.roleId) mentions.push(`<@&${opts.roleId}>`);
  await channel.send(await withBanner(interaction.guild, {
    content: mentions.join(' ') || undefined,
    embeds: [embed],
    allowedMentions: { parse: opts.everyone ? ['everyone'] : [], roles: opts.roleId ? [opts.roleId] : [] },
  }, { kind: 'announce', auto: true }));
  return reply.success(interaction, `Anuncio publicado en <#${channel.id}>.`);
}

// ═════════════════════════ EVENTOS ═════════════════════════
const getEvent = async (id) => (await db.get('SELECT * FROM events WHERE id = ?', id)) || null;
const RSVP = { yes: { label: 'Asistiré', emoji: '✅', style: ButtonStyle.Success }, maybe: { label: 'Quizás', emoji: '🤔', style: ButtonStyle.Secondary }, no: { label: 'No asistiré', emoji: '❌', style: ButtonStyle.Danger } };

async function eventPayload(cfg, ev) {
  const rsvps = (await db.all('SELECT user_id, status FROM event_rsvps WHERE event_id = ?', ev.id));
  const list = (st) => {
    const users = rsvps.filter((r) => r.status === st).map((r) => `<@${r.user_id}>`);
    if (!users.length) return '*Nadie todavía*';
    const shown = users.slice(0, 30).join(', ');
    return users.length > 30 ? `${shown} y ${users.length - 30} más` : shown;
  };
  const count = (st) => rsvps.filter((r) => r.status === st).length;
  const embed = makeEmbed(cfg, {
    title: `📅 ${ev.title}`,
    description: `${ev.description || ''}\n\n🗓️ **Cuándo:** ${ts(ev.starts_at, 'F')} (${ts(ev.starts_at, 'R')})${ev.location ? `\n📍 **Dónde:** ${ev.location}` : ''}\n👤 **Organiza:** <@${ev.creator_id}>`,
    color: cfg.announcements.eventColor,
    image: ev.image,
    fields: [
      { name: `✅ Asistirán (${count('yes')})`, value: list('yes') },
      { name: `🤔 Quizás (${count('maybe')})`, value: list('maybe'), inline: true },
      { name: `❌ No asistirán (${count('no')})`, value: list('no'), inline: true },
    ],
    footer: `ID del evento: ${ev.id}`,
  });
  return { embeds: [embed], components: [row(...Object.entries(RSVP).map(([k, v]) => button(`evt:rsvp:${ev.id}:${k}`, v.label, v.style, v.emoji)))] };
}

async function createEvent({ guild, channel, creator, title, description, location, startsAt, image, mention }) {
  const cfg = getConfig(guild.id);
  const info = (await db.run('INSERT INTO events (guild_id, channel_id, title, description, location, starts_at, image, creator_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', guild.id, channel.id, title, description || null, location || null, startsAt, image || null, creator.id, Date.now()));
  const ev = await getEvent(info.lastId);
  const msg = await channel.send({ content: mention || undefined, ...await withBanner(guild, await eventPayload(cfg, ev), { kind: 'event', title, subtitle: location ? truncate(location, 60) : '¿Te apuntas?', auto: true }), allowedMentions: { parse: mention === '@everyone' ? ['everyone'] : [], roles: mention?.startsWith('<@&') ? [mention.slice(3, -1)] : [] } });
  (await db.run('UPDATE events SET message_id = ? WHERE id = ?', msg.id, ev.id));
  return ev;
}

async function handleEvent(interaction, action, args) {
  if (action !== 'rsvp') return null;
  const id = Number(args[0]);
  const st = args[1];
  const ev = await getEvent(id);
  if (!ev || !RSVP[st]) return reply.error(interaction, 'Este evento ya no existe.');
  if (ev.starts_at < Date.now() - 6 * 3_600_000) return reply.error(interaction, 'Este evento ya ha pasado.');
  (await db.run('INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status', id, interaction.user.id, st));
  await reply.success(interaction, `Respuesta guardada: **${RSVP[st].emoji} ${RSVP[st].label}**.`);
  debounce(`evt:${id}`, 2500, async () => {
    const msg = await fetchMessage(interaction.guild, ev.channel_id, ev.message_id);
    if (msg) await msg.edit(keepBanner(msg, await eventPayload(getConfig(interaction.guildId), await getEvent(id))));
  });
  return null;
}

// ═════════════════════════ ESTADO DEL SERVIDOR ═════════════════════════
const STATUS_KEYS = {
  abierto: { prefix: 'open', channelName: '🟢・servidor-abierto', connect: true },
  cerrado: { prefix: 'closed', channelName: '🔴・servidor-cerrado', connect: false },
  reinicio: { prefix: 'restart', channelName: '🔄・reiniciando', connect: true },
  mantenimiento: { prefix: 'maintenance', channelName: '🛠️・mantenimiento', connect: false },
};

function serverMention(cfg) {
  const c = cfg.server;
  const parts = [];
  if (c.mentionEveryone) parts.push('@everyone');
  if (c.mentionRole) parts.push(`<@&${c.mentionRole}>`);
  return {
    content: parts.join(' ') || undefined,
    allowedMentions: { parse: c.mentionEveryone ? ['everyone'] : [], roles: c.mentionRole ? [c.mentionRole] : [] },
  };
}

async function announceStatus(guild, status, { extraContent, channelId } = {}) {
  const cfg = getConfig(guild.id);
  const c = cfg.server;
  const def = STATUS_KEYS[status];
  if (!def) throw new Error('Estado desconocido.');
  const channel = await getTextChannel(guild, channelId || c.channel);
  if (!channel) throw new Error('No hay canal de estado del servidor configurado.');
  const vars = { ...userVars(null, guild, cfg), connect: c.connectInfo };
  const embed = makeEmbed(cfg, {
    title: fill(c[`${def.prefix}Title`], vars),
    description: fill(c[`${def.prefix}Description`], vars),
    color: c[`${def.prefix}Color`],
    image: c[`${def.prefix}Image`],
    thumbnail: guild.iconURL({ size: 256 }),
  });
  const components = def.connect && c.connectUrl ? [row(linkButton(c.connectUrl, 'Conectarse', '🎮'))] : [];
  const mention = serverMention(cfg);
  const content = [mention.content, extraContent].filter(Boolean).join('\n') || undefined;
  const SUBS = { open: '¡Ya puedes entrar a rolear!', closed: 'Volvemos pronto. ¡Gracias por jugar!', restart: 'El servidor se está reiniciando', maintenance: 'Estamos mejorando el servidor' };
  await channel.send(await withBanner(guild, { content: content?.slice(0, 2000), embeds: [embed], components, allowedMentions: { ...mention.allowedMentions, users: extraContent ? undefined : [] } }, { kind: def.prefix, subtitle: SUBS[def.prefix] }));
  if (c.statusChannel) {
    const sc = guild.channels.cache.get(c.statusChannel);
    if (sc) sc.setName(def.channelName).catch(() => {});
  }
  return channel;
}

const getVote = async (id) => (await db.get('SELECT * FROM server_votes WHERE id = ?', id)) || null;
const voteCount = async (id) => (await db.get('SELECT COUNT(*) AS n FROM server_vote_entries WHERE vote_id = ?', id)).n;

async function votePayload(cfg, guild, v) {
  const c = cfg.server;
  const votes = await voteCount(v.id);
  const vars = { ...userVars(null, guild, cfg), required: v.required, votes, connect: c.connectInfo };
  const pct = Math.min(1, votes / v.required);
  const done = v.ended ? v.result === 'success' : votes >= v.required;
  const left = Math.max(0, v.required - votes);
  let status = `⏳ ${left === 1 ? 'Falta **1** voto' : `Faltan **${left}** votos`}  ·  ⏰ Termina ${ts(v.ends_at, 'R')}`;
  if (v.ended) status = v.result === 'success' ? '✅ **¡Votación superada! El servidor se abre.**' : v.result === 'cancelled' ? '🚫 **Votación cancelada.**' : '❌ **No se alcanzaron los votos necesarios.**';
  const embed = makeEmbed(cfg, {
    title: fill(c.voteTitle, vars),
    description: `${fill(c.voteDescription, vars)}\n\n**Progreso de la votación**\n${bar(pct, 10, done ? 'verde' : 'azul')}  **${votes}/${v.required}** · ${Math.round(pct * 100)} %\n${status}`,
    color: v.ended ? (v.result === 'success' ? '#22C55E' : '#64748B') : c.voteColor,
    image: c.voteImage,
    thumbnail: guild.iconURL({ size: 256 }),
    footer: `ID de la votación: ${v.id}`,
  });
  return {
    embeds: [embed],
    components: [row(
      button(`svote:vote:${v.id}`, `Votar (${votes}/${v.required})`, ButtonStyle.Success, '✅', !!v.ended),
      button(`svote:voters:${v.id}`, 'Ver votantes', ButtonStyle.Secondary, '👥'),
    )],
  };
}

/** Imagen decorada de la votación (con el logo), tal cual la ve la gente abajo del mensaje. */
function voteImage(guild, cfg, v = {}, over = {}) {
  const c = cfg.server;
  return voteCard({
    serverName: cfg.general?.serverName || guild.name,
    logoUrl: over.logoUrl || c.voteLogoUrl || cfg.general?.logoUrl || guild.iconURL?.({ extension: 'png', size: 512 }) || null,
    accent: over.color ?? c.voteColor,
    title: over.title ?? c.voteTitle,
    required: v.required ?? c.voteRequired,
    durationMinutes: v.created_at && v.ends_at ? Math.round((v.ends_at - v.created_at) / 60_000) : (over.duration ?? c.voteDurationMinutes),
    autoOpen: over.autoOpen ?? c.voteAutoOpen,
    result: v.ended ? v.result : null,
    style: over.style ?? c.voteCardStyle,
    background: over.background ?? (c.voteCardBackground || null),
  });
}

const useVoteImage = (cfg) => !cfg.server.voteImage && cfg.server.voteAutoImage !== false;

/** Pone la imagen decorada abajo del mensaje: enlace fijo si se puede guardar; si no, como adjunto. */
async function attachVoteImage(guild, cfg, v, payload) {
  const buf = await voteImage(guild, cfg, v).catch((e) => { console.error('[votación] imagen', e.message); return null; });
  if (!buf) return null;
  const stored = await storeImage(guild.id, buf).catch(() => null);
  if (stored?.url) {
    payload.embeds[0].setImage(stored.url);
    return payload;
  }
  payload.embeds[0].setImage('attachment://votacion.jpg');
  return { ...payload, files: [new AttachmentBuilder(buf, { name: 'votacion.jpg' })], attachments: [] };
}

async function refreshVote(guild, id) {
  const v = await getVote(id);
  if (!v) return;
  const msg = await fetchMessage(guild, v.channel_id, v.message_id);
  if (!msg) return;
  const cfg = getConfig(guild.id);
  const payload = await votePayload(cfg, guild, v);
  // Al terminar, la imagen se vuelve a dibujar una vez con el sello del resultado
  const final = v.ended && useVoteImage(cfg) ? await attachVoteImage(guild, cfg, v, payload) : null;
  await msg.edit(final || keepBanner(msg, payload)).catch(() => {});
}

async function startVote(guild, creator, { required, durationMinutes, channelId } = {}) {
  const cfg = getConfig(guild.id);
  const c = cfg.server;
  const channel = await getTextChannel(guild, channelId || c.channel);
  if (!channel) throw new Error('No hay canal de estado del servidor configurado.');
  const open = (await db.get('SELECT id FROM server_votes WHERE guild_id = ? AND ended = 0', guild.id));
  if (open) throw new Error(`Ya hay una votación en curso (ID ${open.id}). Termínala con \`/servidor terminar-votacion\`.`);
  const now = Date.now();
  const info = (await db.run('INSERT INTO server_votes (guild_id, channel_id, required, ends_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', guild.id, channel.id, required || c.voteRequired, now + (durationMinutes || c.voteDurationMinutes) * 60_000, creator.id, now));
  const v = await getVote(info.lastId);
  const mention = serverMention(cfg);
  const payload = { ...mention, ...await votePayload(cfg, guild, v) };
  const withImage = useVoteImage(cfg) ? await attachVoteImage(guild, cfg, v, payload) : null;
  const msg = await channel.send(withImage || await withBanner(guild, payload, { kind: 'vote', subtitle: '¡Vota para abrir el servidor!' }));
  (await db.run('UPDATE server_votes SET message_id = ? WHERE id = ?', msg.id, v.id));
  return channel;
}

async function finishVote(guild, id, result) {
  const v = await getVote(id);
  if (!v || v.ended) return;
  if (!(await db.run('UPDATE server_votes SET ended = 1, result = ? WHERE id = ? AND ended = 0', result, id)).changes) return;
  await refreshVote(guild, id);
  const cfg = getConfig(guild.id);
  if (result === 'success' && cfg.server.voteAutoOpen) {
    const voters = (await db.all('SELECT user_id FROM server_vote_entries WHERE vote_id = ?', id)).map((r) => `<@${r.user_id}>`);
    await announceStatus(guild, 'abierto', { extraContent: voters.length ? `🗳️ Votantes: ${voters.join(' ')}` : undefined, channelId: v.channel_id }).catch((e) => console.error('[servidor]', e.message));
  }
}

async function handleVote(interaction, action, args) {
  const id = Number(args[0]);
  const v = await getVote(id);
  if (!v) return reply.error(interaction, 'Esta votación ya no existe.');
  if (action === 'voters') {
    const voters = (await db.all('SELECT user_id FROM server_vote_entries WHERE vote_id = ?', id)).map((r) => `<@${r.user_id}>`);
    return reply.info(interaction, voters.length ? `**Votantes (${voters.length}):**\n${truncate(voters.join(', '), 3900)}` : 'Todavía no ha votado nadie.');
  }
  if (action !== 'vote') return null;
  if (v.ended) return reply.error(interaction, 'La votación ya ha terminado.');
  // El voto es definitivo: si ya has votado, no se puede quitar
  const added = (await db.run('INSERT INTO server_vote_entries (vote_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING', id, interaction.user.id)).changes;
  if (!added) return reply.info(interaction, '✅ Ya has votado en esta votación. El voto es definitivo y no se puede quitar.');
  await reply.success(interaction, '¡Voto registrado! ✅ Te avisaremos cuando se abra. El voto es definitivo.');
  if (await voteCount(id) >= v.required) await finishVote(interaction.guild, id, 'success');
  else debounce(`svote:${id}`, 2500, () => refreshVote(interaction.guild, id));
  return null;
}

// ═════════════════════════ TAREAS PERIÓDICAS ═════════════════════════
/** Un rato antes de que empiece un evento, avisa a quien dijo que iba (una sola vez). */
async function remindEvents(client, now) {
  for (const ev of (await db.all('SELECT * FROM events WHERE starts_at > ? AND starts_at <= ?', now, now + 120 * 60_000))) {
    const guild = await fetchGuild(client, ev.guild_id).catch(() => null);
    if (!guild) continue;
    const cfg = getConfig(guild.id);
    const mins = Number(cfg.announcements.eventReminder ?? 15);
    const at = Number(ev.starts_at) - mins * 60_000;
    // Apagado, todavía no toca, o se creó con menos margen que el propio aviso
    if (!mins || at > now || Number(ev.created_at) > at) continue;
    const going = (await db.all("SELECT user_id FROM event_rsvps WHERE event_id = ? AND status = 'yes'", ev.id)).map((r) => r.user_id).slice(0, 400);
    if (!going.length || !(await db.lock(`evrem:${ev.id}`, 86_400_000))) continue;
    const ch = await getTextChannel(guild, ev.channel_id);
    if (!ch) continue;
    const link = ev.message_id ? `https://discord.com/channels/${guild.id}/${ev.channel_id}/${ev.message_id}` : null;
    // Discord admite 2000 letras por mensaje (unas 80 menciones): la ficha va en el último
    for (let i = 0; i < going.length; i += 80) {
      const part = going.slice(i, i + 80);
      const last = i + 80 >= going.length;
      await ch.send({
        content: part.map((u) => `<@${u}>`).join(' '),
        embeds: last ? [makeEmbed(cfg, { title: `⏰ ${truncate(ev.title, 200)}`, description: `¡Empieza ${ts(ev.starts_at, 'R')}!${ev.location ? `\n📍 ${ev.location}` : ''}`, color: cfg.announcements.eventColor })] : [],
        components: last && link ? [row(linkButton(link, 'Ver el evento', '📅'))] : [],
        allowedMentions: { users: part },
      }).catch((e) => console.error('[eventos] aviso', e.message));
    }
  }
}

async function processDue(client) {
  const now = Date.now();
  await remindEvents(client, now).catch((e) => console.error('[eventos]', e.message));
  for (const g of (await db.all('SELECT id, guild_id FROM giveaways WHERE ended = 0 AND ends_at <= ?', now))) {
    const guild = await fetchGuild(client, g.guild_id).catch(() => null);
    if (guild) await endGiveaway(guild, g.id).catch((e) => console.error('[sorteos]', e.message));
  }
  for (const p of (await db.all('SELECT id, guild_id FROM polls WHERE ended = 0 AND ends_at IS NOT NULL AND ends_at <= ?', now))) {
    const guild = await fetchGuild(client, p.guild_id).catch(() => null);
    if (guild) await endPoll(guild, p.id).catch((e) => console.error('[encuestas]', e.message));
  }
  for (const v of (await db.all('SELECT id, guild_id FROM server_votes WHERE ended = 0 AND ends_at <= ?', now))) {
    const guild = await fetchGuild(client, v.guild_id).catch(() => null);
    if (guild) await finishVote(guild, v.id, await voteCount(v.id) >= (await getVote(v.id)).required ? 'success' : 'failed').catch((e) => console.error('[votación]', e.message));
  }
}

const canManage = (member, cfg, roles) => canUse(member, cfg, roles, 'staff');

module.exports = {
  createGiveaway, endGiveaway, cancelGiveaway, getGiveaway,
  createPoll, endPoll, getPoll,
  prepareAnnouncement, announcementModal,
  createEvent,
  announceStatus, startVote, finishVote, getVote, voteImage, STATUS_KEYS,
  processDue, remindEvents, canManage, disableComponents, MessageFlags,
  components: { gw: handleGiveaway, poll: handlePoll, ann: handleAnnouncement, evt: handleEvent, svote: handleVote },
};
