/** Sorteos, encuestas, anuncios, eventos y estado del servidor. */
const crypto = require('crypto');
const { ButtonStyle, MessageFlags } = require('discord.js');
const db = require('../../database');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars, reply, truncate } = require('../utils/embeds');
const { getTextChannel, button, linkButton, row, debounce, disableComponents, buildModal, getModalValue } = require('../utils/helpers');
const { canUse } = require('../utils/permissions');
const { ts } = require('../utils/time');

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
const getGiveaway = (id) => db.prepare('SELECT * FROM giveaways WHERE id = ?').get(id) || null;
const giveawayEntries = (id) => db.prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ?').all(id).map((r) => r.user_id);

function giveawayPayload(cfg, g) {
  const entries = db.prepare('SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?').get(g.id).n;
  const winners = JSON.parse(g.winners || '[]');
  const ended = !!g.ended;
  const lines = [
    g.description ? `${g.description}\n` : '',
    ended ? `🏁 **Finalizado** ${ts(g.ends_at, 'R')}` : `⏰ **Termina:** ${ts(g.ends_at, 'R')} (${ts(g.ends_at, 'f')})`,
    `🏆 **Ganadores:** ${g.winners_count}`,
    `🎟️ **Participantes:** ${entries}`,
    `👤 **Organiza:** <@${g.host_id}>`,
    g.required_role ? `🔐 **Requisito:** tener el rol <@&${g.required_role}>` : '',
    ended ? `\n🎉 **Ganador(es):** ${g.cancelled ? '*Sorteo cancelado*' : winners.length ? winners.map((w) => `<@${w}>`).join(', ') : '*Nadie participó*'}` : '',
  ].filter(Boolean);
  const embed = makeEmbed(cfg, {
    title: `🎉 ${g.prize}`,
    description: lines.join('\n'),
    color: ended ? '#64748B' : cfg.giveaways.color,
    footer: `ID del sorteo: ${g.id} · ${cfg.general.footerText || ''}`,
  });
  return {
    embeds: [embed],
    components: [row(button(`gw:join:${g.id}`, `${cfg.giveaways.buttonLabel || 'Participar'} (${entries})`, ended ? ButtonStyle.Secondary : ButtonStyle.Primary, '🎉', ended))],
  };
}

async function refreshGiveaway(guild, id) {
  const g = getGiveaway(id);
  if (!g) return;
  const msg = await fetchMessage(guild, g.channel_id, g.message_id);
  if (msg) await msg.edit(giveawayPayload(getConfig(guild.id), g)).catch(() => {});
}

async function createGiveaway({ guild, channel, host, prize, description, durationMs, winners, requiredRole }) {
  const cfg = getConfig(guild.id);
  const now = Date.now();
  const info = db.prepare('INSERT INTO giveaways (guild_id, channel_id, prize, description, winners_count, host_id, required_role, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(guild.id, channel.id, prize, description || null, winners, host.id, requiredRole || null, now + durationMs, now);
  const g = getGiveaway(info.lastInsertRowid);
  const ping = cfg.giveaways.pingRole;
  const msg = await channel.send({ content: ping ? `<@&${ping}>` : undefined, ...giveawayPayload(cfg, g), allowedMentions: { roles: ping ? [ping] : [] } });
  db.prepare('UPDATE giveaways SET message_id = ? WHERE id = ?').run(msg.id, g.id);
  return getGiveaway(g.id);
}

async function endGiveaway(guild, id, { reroll = false, count } = {}) {
  const g = getGiveaway(id);
  if (!g || g.guild_id !== guild.id) throw new Error('No existe ese sorteo.');
  if (!reroll && g.ended) throw new Error('Ese sorteo ya ha terminado.');
  if (reroll && !g.ended) throw new Error('El sorteo aún no ha terminado.');
  const entries = giveawayEntries(id);
  const previous = JSON.parse(g.winners || '[]');
  const pool = reroll ? entries.filter((e) => !previous.includes(e)) : entries;
  const winners = pickRandom(pool.length ? pool : entries, count || g.winners_count);
  db.prepare('UPDATE giveaways SET ended = 1, winners = ?, ends_at = CASE WHEN ended = 0 THEN ? ELSE ends_at END WHERE id = ?').run(JSON.stringify(winners), Math.min(Date.now(), g.ends_at), id);
  await refreshGiveaway(guild, id);
  const ch = await getTextChannel(guild, g.channel_id);
  if (ch) {
    const text = winners.length
      ? `🎉 ¡Enhorabuena ${winners.map((w) => `<@${w}>`).join(', ')}! ${reroll ? 'Sois los nuevos ganadores' : 'Habéis ganado'} **${g.prize}**. Contactad con <@${g.host_id}>.`
      : `😢 Nadie participó en el sorteo de **${g.prize}**.`;
    await ch.send({ content: text, reply: g.message_id ? { messageReference: g.message_id, failIfNotExists: false } : undefined }).catch(() => {});
  }
  return winners;
}

async function cancelGiveaway(guild, id) {
  const g = getGiveaway(id);
  if (!g || g.guild_id !== guild.id) throw new Error('No existe ese sorteo.');
  if (g.ended) throw new Error('Ese sorteo ya ha terminado.');
  db.prepare('UPDATE giveaways SET ended = 1, cancelled = 1 WHERE id = ?').run(id);
  await refreshGiveaway(guild, id);
}

async function handleGiveaway(interaction, action, args) {
  if (action !== 'join') return null;
  const id = Number(args[0]);
  const g = getGiveaway(id);
  if (!g || g.ended) return reply.error(interaction, 'Este sorteo ya ha terminado.');
  if (g.required_role && !interaction.member.roles.cache.has(g.required_role)) return reply.error(interaction, `Necesitas el rol <@&${g.required_role}> para participar.`);
  const exists = db.prepare('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').get(id, interaction.user.id);
  if (exists) {
    db.prepare('DELETE FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').run(id, interaction.user.id);
    await reply.info(interaction, 'Has salido del sorteo. Pulsa de nuevo si quieres volver a participar.');
  } else {
    db.prepare('INSERT INTO giveaway_entries (giveaway_id, user_id) VALUES (?, ?)').run(id, interaction.user.id);
    await reply.success(interaction, `¡Estás participando en el sorteo de **${g.prize}**! Mucha suerte 🍀`);
  }
  debounce(`gw:${id}`, 3000, () => refreshGiveaway(interaction.guild, id));
  return null;
}

// ═════════════════════════ ENCUESTAS ═════════════════════════
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
const getPoll = (id) => db.prepare('SELECT * FROM polls WHERE id = ?').get(id) || null;

function pollPayload(cfg, p) {
  const options = JSON.parse(p.options);
  const counts = options.map((_, i) => db.prepare('SELECT COUNT(*) AS n FROM poll_votes WHERE poll_id = ? AND option_index = ?').get(p.id, i).n);
  const voters = db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM poll_votes WHERE poll_id = ?').get(p.id).n;
  const total = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(...counts);
  const showResults = !p.hidden || p.ended;
  const lines = options.map((o, i) => {
    if (!showResults) return `${NUM[i]} ${o}`;
    const pct = total ? counts[i] / total : 0;
    const bar = '▰'.repeat(Math.round(pct * 14)).padEnd(14, '▱');
    const win = p.ended && counts[i] === max && max > 0 ? ' 🏆' : '';
    return `${NUM[i]} **${o}**${win}\n\`${bar}\` ${Math.round(pct * 100)}% · ${counts[i]} voto(s)`;
  });
  const status = p.ended ? '🔒 **Encuesta cerrada**' : p.ends_at ? `⏰ Cierra ${ts(p.ends_at, 'R')}` : '🟢 Abierta';
  const embed = makeEmbed(cfg, {
    title: `📊 ${p.question}`,
    description: `${lines.join('\n\n')}\n\n${status} · 👥 ${voters} participante(s)${p.multiple ? ' · ✅ Voto múltiple' : ''}${p.hidden && !p.ended ? ' · 🙈 Resultados ocultos hasta el final' : ''}`,
    color: p.ended ? '#64748B' : cfg.polls.color,
    footer: `ID de la encuesta: ${p.id}`,
  });
  const buttons = options.map((o, i) => button(`poll:vote:${p.id}:${i}`, truncate(o, 70), ButtonStyle.Secondary, NUM[i], !!p.ended));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push(row(...buttons.slice(i, i + 5)));
  return { embeds: [embed], components: rows };
}

async function refreshPoll(guild, id) {
  const p = getPoll(id);
  if (!p) return;
  const msg = await fetchMessage(guild, p.channel_id, p.message_id);
  if (msg) await msg.edit(pollPayload(getConfig(guild.id), p)).catch(() => {});
}

async function createPoll({ guild, channel, creator, question, options, durationMs, multiple, hidden }) {
  const cfg = getConfig(guild.id);
  const now = Date.now();
  const info = db.prepare('INSERT INTO polls (guild_id, channel_id, question, options, multiple, hidden, ends_at, creator_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(guild.id, channel.id, question, JSON.stringify(options), multiple ? 1 : 0, hidden ? 1 : 0, durationMs ? now + durationMs : null, creator.id, now);
  const p = getPoll(info.lastInsertRowid);
  const ping = cfg.polls.pingRole;
  const msg = await channel.send({ content: ping ? `<@&${ping}>` : undefined, ...pollPayload(cfg, p), allowedMentions: { roles: ping ? [ping] : [] } });
  db.prepare('UPDATE polls SET message_id = ? WHERE id = ?').run(msg.id, p.id);
  return getPoll(p.id);
}

async function endPoll(guild, id) {
  const p = getPoll(id);
  if (!p || p.guild_id !== guild.id) throw new Error('No existe esa encuesta.');
  if (p.ended) throw new Error('Esa encuesta ya está cerrada.');
  db.prepare('UPDATE polls SET ended = 1 WHERE id = ?').run(id);
  await refreshPoll(guild, id);
}

async function handlePoll(interaction, action, args) {
  if (action !== 'vote') return null;
  const id = Number(args[0]);
  const idx = Number(args[1]);
  const p = getPoll(id);
  if (!p || p.ended) return reply.error(interaction, 'Esta encuesta ya está cerrada.');
  const options = JSON.parse(p.options);
  if (!(idx >= 0 && idx < options.length)) return reply.error(interaction, 'Opción no válida.');
  const has = db.prepare('SELECT 1 FROM poll_votes WHERE poll_id = ? AND user_id = ? AND option_index = ?').get(id, interaction.user.id, idx);
  let msg;
  if (has) {
    db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ? AND option_index = ?').run(id, interaction.user.id, idx);
    msg = `Has quitado tu voto de **${options[idx]}**.`;
  } else {
    if (!p.multiple) db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?').run(id, interaction.user.id);
    db.prepare('INSERT INTO poll_votes (poll_id, user_id, option_index) VALUES (?, ?, ?)').run(id, interaction.user.id, idx);
    msg = `Has votado **${options[idx]}**. ✅`;
  }
  await reply.success(interaction, msg);
  debounce(`poll:${id}`, 2500, () => refreshPoll(interaction.guild, id));
  return null;
}

// ═════════════════════════ ANUNCIOS ═════════════════════════
const pendingAnnouncements = new Map(); // token -> opciones

function announcementModal(token) {
  return buildModal(`ann:modal:${token}`, 'Nuevo anuncio', [
    { id: 'title', label: 'Título', max: 256, placeholder: '📢 ¡Novedades en el servidor!' },
    { id: 'content', label: 'Contenido', style: 'paragraph', max: 4000, placeholder: 'Escribe aquí el anuncio. Puedes usar **negrita**, *cursiva*, listas...' },
  ]);
}

function prepareAnnouncement(opts) {
  const token = crypto.randomBytes(6).toString('hex');
  pendingAnnouncements.set(token, { ...opts, expires: Date.now() + 15 * 60_000 });
  for (const [k, v] of pendingAnnouncements) if (v.expires < Date.now()) pendingAnnouncements.delete(k);
  return token;
}

async function handleAnnouncement(interaction, action, args) {
  if (action !== 'modal') return null;
  const opts = pendingAnnouncements.get(args[0]);
  pendingAnnouncements.delete(args[0]);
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
    footer: `Anuncio de ${interaction.member.displayName} · ${cfg.general.footerText || ''}`,
  });
  const mentions = [];
  if (opts.everyone) mentions.push('@everyone');
  if (opts.roleId) mentions.push(`<@&${opts.roleId}>`);
  await channel.send({
    content: mentions.join(' ') || undefined,
    embeds: [embed],
    allowedMentions: { parse: opts.everyone ? ['everyone'] : [], roles: opts.roleId ? [opts.roleId] : [] },
  });
  return reply.success(interaction, `Anuncio publicado en <#${channel.id}>.`);
}

// ═════════════════════════ EVENTOS ═════════════════════════
const getEvent = (id) => db.prepare('SELECT * FROM events WHERE id = ?').get(id) || null;
const RSVP = { yes: { label: 'Asistiré', emoji: '✅', style: ButtonStyle.Success }, maybe: { label: 'Quizás', emoji: '🤔', style: ButtonStyle.Secondary }, no: { label: 'No asistiré', emoji: '❌', style: ButtonStyle.Danger } };

function eventPayload(cfg, ev) {
  const rsvps = db.prepare('SELECT user_id, status FROM event_rsvps WHERE event_id = ?').all(ev.id);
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
  const info = db.prepare('INSERT INTO events (guild_id, channel_id, title, description, location, starts_at, image, creator_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(guild.id, channel.id, title, description || null, location || null, startsAt, image || null, creator.id, Date.now());
  const ev = getEvent(info.lastInsertRowid);
  const msg = await channel.send({ content: mention || undefined, ...eventPayload(cfg, ev), allowedMentions: { parse: mention === '@everyone' ? ['everyone'] : [], roles: mention?.startsWith('<@&') ? [mention.slice(3, -1)] : [] } });
  db.prepare('UPDATE events SET message_id = ? WHERE id = ?').run(msg.id, ev.id);
  return ev;
}

async function handleEvent(interaction, action, args) {
  if (action !== 'rsvp') return null;
  const id = Number(args[0]);
  const st = args[1];
  const ev = getEvent(id);
  if (!ev || !RSVP[st]) return reply.error(interaction, 'Este evento ya no existe.');
  if (ev.starts_at < Date.now() - 6 * 3_600_000) return reply.error(interaction, 'Este evento ya ha pasado.');
  db.prepare('INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status').run(id, interaction.user.id, st);
  await reply.success(interaction, `Respuesta guardada: **${RSVP[st].emoji} ${RSVP[st].label}**.`);
  debounce(`evt:${id}`, 2500, async () => {
    const msg = await fetchMessage(interaction.guild, ev.channel_id, ev.message_id);
    if (msg) await msg.edit(eventPayload(getConfig(interaction.guildId), getEvent(id)));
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
  await channel.send({ content: content?.slice(0, 2000), embeds: [embed], components, allowedMentions: { ...mention.allowedMentions, users: extraContent ? undefined : [] } });
  if (c.statusChannel) {
    const sc = guild.channels.cache.get(c.statusChannel);
    if (sc) sc.setName(def.channelName).catch(() => {});
  }
  return channel;
}

const getVote = (id) => db.prepare('SELECT * FROM server_votes WHERE id = ?').get(id) || null;
const voteCount = (id) => db.prepare('SELECT COUNT(*) AS n FROM server_vote_entries WHERE vote_id = ?').get(id).n;

function votePayload(cfg, guild, v) {
  const c = cfg.server;
  const votes = voteCount(v.id);
  const vars = { ...userVars(null, guild, cfg), required: v.required, votes, connect: c.connectInfo };
  const pct = Math.min(1, votes / v.required);
  const filled = Math.round(pct * 10);
  const bar = '🟩'.repeat(filled) + '⬛'.repeat(10 - filled);
  let status = `⏰ Termina ${ts(v.ends_at, 'R')}`;
  if (v.ended) status = v.result === 'success' ? '✅ **¡Votación superada! El servidor se abre.**' : v.result === 'cancelled' ? '🚫 **Votación cancelada.**' : '❌ **No se alcanzaron los votos necesarios.**';
  const embed = makeEmbed(cfg, {
    title: fill(c.voteTitle, vars),
    description: `${fill(c.voteDescription, vars)}\n\n${bar}  **${votes}/${v.required}**\n\n${status}`,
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

async function refreshVote(guild, id) {
  const v = getVote(id);
  if (!v) return;
  const msg = await fetchMessage(guild, v.channel_id, v.message_id);
  if (msg) await msg.edit(votePayload(getConfig(guild.id), guild, v)).catch(() => {});
}

async function startVote(guild, creator, { required, durationMinutes, channelId } = {}) {
  const cfg = getConfig(guild.id);
  const c = cfg.server;
  const channel = await getTextChannel(guild, channelId || c.channel);
  if (!channel) throw new Error('No hay canal de estado del servidor configurado.');
  const open = db.prepare('SELECT id FROM server_votes WHERE guild_id = ? AND ended = 0').get(guild.id);
  if (open) throw new Error(`Ya hay una votación en curso (ID ${open.id}). Termínala con \`/servidor terminar-votacion\`.`);
  const now = Date.now();
  const info = db.prepare('INSERT INTO server_votes (guild_id, channel_id, required, ends_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(guild.id, channel.id, required || c.voteRequired, now + (durationMinutes || c.voteDurationMinutes) * 60_000, creator.id, now);
  const v = getVote(info.lastInsertRowid);
  const mention = serverMention(cfg);
  const msg = await channel.send({ ...mention, ...votePayload(cfg, guild, v) });
  db.prepare('UPDATE server_votes SET message_id = ? WHERE id = ?').run(msg.id, v.id);
  return channel;
}

async function finishVote(guild, id, result) {
  const v = getVote(id);
  if (!v || v.ended) return;
  db.prepare('UPDATE server_votes SET ended = 1, result = ? WHERE id = ?').run(result, id);
  await refreshVote(guild, id);
  const cfg = getConfig(guild.id);
  if (result === 'success' && cfg.server.voteAutoOpen) {
    const voters = db.prepare('SELECT user_id FROM server_vote_entries WHERE vote_id = ?').all(id).map((r) => `<@${r.user_id}>`);
    await announceStatus(guild, 'abierto', { extraContent: voters.length ? `🗳️ Votantes: ${voters.join(' ')}` : undefined, channelId: v.channel_id }).catch((e) => console.error('[servidor]', e.message));
  }
}

async function handleVote(interaction, action, args) {
  const id = Number(args[0]);
  const v = getVote(id);
  if (!v) return reply.error(interaction, 'Esta votación ya no existe.');
  if (action === 'voters') {
    const voters = db.prepare('SELECT user_id FROM server_vote_entries WHERE vote_id = ?').all(id).map((r) => `<@${r.user_id}>`);
    return reply.info(interaction, voters.length ? `**Votantes (${voters.length}):**\n${truncate(voters.join(', '), 3900)}` : 'Todavía no ha votado nadie.');
  }
  if (action !== 'vote') return null;
  if (v.ended) return reply.error(interaction, 'La votación ya ha terminado.');
  const exists = db.prepare('SELECT 1 FROM server_vote_entries WHERE vote_id = ? AND user_id = ?').get(id, interaction.user.id);
  if (exists) {
    db.prepare('DELETE FROM server_vote_entries WHERE vote_id = ? AND user_id = ?').run(id, interaction.user.id);
    await reply.info(interaction, 'Has retirado tu voto.');
  } else {
    db.prepare('INSERT INTO server_vote_entries (vote_id, user_id) VALUES (?, ?)').run(id, interaction.user.id);
    await reply.success(interaction, '¡Voto registrado! ✅ Te avisaremos cuando se abra.');
  }
  if (voteCount(id) >= v.required) await finishVote(interaction.guild, id, 'success');
  else debounce(`svote:${id}`, 2500, () => refreshVote(interaction.guild, id));
  return null;
}

// ═════════════════════════ TAREAS PERIÓDICAS ═════════════════════════
async function processDue(client) {
  const now = Date.now();
  for (const g of db.prepare('SELECT id, guild_id FROM giveaways WHERE ended = 0 AND ends_at <= ?').all(now)) {
    const guild = client.guilds.cache.get(g.guild_id);
    if (guild) await endGiveaway(guild, g.id).catch((e) => console.error('[sorteos]', e.message));
  }
  for (const p of db.prepare('SELECT id, guild_id FROM polls WHERE ended = 0 AND ends_at IS NOT NULL AND ends_at <= ?').all(now)) {
    const guild = client.guilds.cache.get(p.guild_id);
    if (guild) await endPoll(guild, p.id).catch((e) => console.error('[encuestas]', e.message));
  }
  for (const v of db.prepare('SELECT id, guild_id FROM server_votes WHERE ended = 0 AND ends_at <= ?').all(now)) {
    const guild = client.guilds.cache.get(v.guild_id);
    if (guild) await finishVote(guild, v.id, voteCount(v.id) >= getVote(v.id).required ? 'success' : 'failed').catch((e) => console.error('[votación]', e.message));
  }
}

const canManage = (member, cfg, roles) => canUse(member, cfg, roles, 'staff');

module.exports = {
  createGiveaway, endGiveaway, cancelGiveaway, getGiveaway,
  createPoll, endPoll, getPoll,
  prepareAnnouncement, announcementModal,
  createEvent,
  announceStatus, startVote, finishVote, getVote, STATUS_KEYS,
  processDue, canManage, disableComponents, MessageFlags,
  components: { gw: handleGiveaway, poll: handlePoll, ann: handleAnnouncement, evt: handleEvent, svote: handleVote },
};
