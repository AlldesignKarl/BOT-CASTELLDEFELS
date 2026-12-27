/**
 * Sugerencias: la comunidad propone ideas, vota a favor o en contra y el staff responde
 * (aprobada, en estudio, rechazada o implementada) con un motivo. Cada sugerencia puede tener su hilo.
 */
const { ButtonStyle, Routes } = require('discord.js');
const db = require('../../database');
const { getConfig, nextCounter } = require('../../config');
const { makeEmbed, reply, truncate } = require('../utils/embeds');
const { getTextChannel, button, row, buildModal, getModalValue, dm } = require('../utils/helpers');
const { canUse } = require('../utils/permissions');
const { ts } = require('../utils/time');
const { withBanner } = require('../utils/premium');
const { bar } = require('../utils/emojis');
const keepAlive = require('../../web/keepalive');

const STATUS = {
  pendiente: { label: '🗳️ En votación', color: null },
  estudio: { label: '🤔 En estudio', color: '#F59E0B' },
  aprobada: { label: '✅ Aprobada', color: '#22C55E' },
  implementada: { label: '🚀 Implementada', color: '#38BDF8' },
  rechazada: { label: '❌ Rechazada', color: '#EF4444' },
};
const get = (id) => db.get('SELECT * FROM suggestions WHERE id = ?', id);
const isReviewer = (member, cfg) => canUse(member, cfg, cfg.suggestions.reviewRoles, 'staff');

async function counts(id) {
  const rows = await db.all('SELECT vote, COUNT(*) AS n FROM suggestion_votes WHERE suggestion_id = ? GROUP BY vote', id);
  const up = Number(rows.find((r) => Number(r.vote) === 1)?.n || 0);
  const down = Number(rows.find((r) => Number(r.vote) === -1)?.n || 0);
  return { up, down };
}

async function payload(guild, s) {
  const cfg = getConfig(guild.id);
  const c = cfg.suggestions;
  const { up, down } = await counts(s.id);
  const total = up + down;
  const pct = total ? up / total : 0;
  const st = STATUS[s.status] || STATUS.pendiente;
  const author = await guild.client.users.fetch(s.user_id).catch(() => null);
  const open = s.status === 'pendiente' || s.status === 'estudio';
  const embed = makeEmbed(cfg, {
    author: c.anonymous ? { name: 'Sugerencia anónima' } : { name: author ? (author.globalName || author.username) : 'Usuario', iconURL: author?.displayAvatarURL({ size: 64 }) },
    title: `💡 #${s.number} · ${s.title}`,
    description: `${s.body}\n\n${bar(pct, 10, pct >= 0.5 ? 'verde' : 'rojo')}\n👍 **${up}** · 👎 **${down}**${total ? ` · ${Math.round(pct * 100)} % a favor` : ''}`,
    color: st.color || c.color,
    fields: [
      { name: '📌 Estado', value: `**${st.label}**${s.reviewed_by ? ` · por <@${s.reviewed_by}>` : ''}${s.review_note ? `\n> ${truncate(s.review_note, 900).replace(/\n/g, '\n> ')}` : ''}` },
      ...(c.anonymous ? [] : [{ name: '👤 Propuesta por', value: `<@${s.user_id}> · ${ts(s.created_at, 'R')}`, inline: true }]),
    ],
    footer: `Sugerencia #${s.number} · vota con los botones`,
  });
  const rows = [row(
    button(`sug:up:${s.id}`, String(up), ButtonStyle.Success, '👍', !open),
    button(`sug:down:${s.id}`, String(down), ButtonStyle.Danger, '👎', !open),
    button(`sug:manage:${s.id}`, 'Staff', ButtonStyle.Secondary, '🛡️'),
  )];
  return { embeds: [embed], components: rows, allowedMentions: { parse: [] } };
}

async function refresh(guild, s) {
  if (!s?.message_id) return;
  const ch = await getTextChannel(guild, s.channel_id);
  const msg = ch ? await ch.messages.fetch(s.message_id).catch(() => null) : null;
  if (msg) await msg.edit(await payload(guild, s)).catch(() => {});
}

async function create(guild, member, { title, body }) {
  const cfg = getConfig(guild.id);
  const c = cfg.suggestions;
  if (!c.enabled) throw new Error('Las sugerencias están desactivadas en este servidor.');
  const channel = await getTextChannel(guild, c.channel);
  if (!channel) throw new Error('No hay canal de sugerencias configurado. Avisa al staff.');
  const cd = Number(c.cooldownMinutes) || 0;
  if (cd) {
    const last = await db.get('SELECT created_at FROM suggestions WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1', guild.id, member.id);
    if (last && Date.now() - Number(last.created_at) < cd * 60_000) throw new Error(`Espera ${ts(Number(last.created_at) + cd * 60_000, 'R')} para mandar otra sugerencia.`);
  }
  const now = Date.now();
  const number = await nextCounter(guild.id, 'suggestionNumber');
  const r = await db.run('INSERT INTO suggestions (guild_id, number, user_id, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
    guild.id, number, member.id, truncate(title, 120), truncate(body, 2000), now, now);
  const s = await get(r.lastId);
  const msg = await channel.send(await payload(guild, s));
  let threadId = null;
  if (c.thread) {
    const th = await guild.client.rest.post(Routes.threads(channel.id, msg.id), { body: { name: truncate(`💬 #${number} · ${title}`, 90), auto_archive_duration: 10080 } }).catch(() => null);
    threadId = th?.id || null;
  }
  await db.run('UPDATE suggestions SET channel_id = ?, message_id = ?, thread_id = ? WHERE id = ?', channel.id, msg.id, threadId, s.id);
  return { ...s, channel_id: channel.id, message_id: msg.id, thread_id: threadId };
}

async function vote(guild, id, userId, value) {
  const s = await get(id);
  if (!s || s.guild_id !== guild.id) throw new Error('No existe esa sugerencia.');
  if (!['pendiente', 'estudio'].includes(s.status)) throw new Error('Esa sugerencia ya está cerrada.');
  // El voto es definitivo: no se puede quitar ni cambiar
  const added = (await db.run('INSERT INTO suggestion_votes (suggestion_id, user_id, vote) VALUES (?, ?, ?) ON CONFLICT (suggestion_id, user_id) DO NOTHING', id, userId, value)).changes;
  if (!added) {
    const cur = await db.get('SELECT vote FROM suggestion_votes WHERE suggestion_id = ? AND user_id = ?', id, userId);
    return { s, result: 'already', vote: Number(cur?.vote) };
  }
  return { s, result: 'added' };
}

async function review(guild, id, reviewerId, status, note) {
  if (!STATUS[status]) throw new Error('Estado no válido.');
  const s = await get(id);
  if (!s || s.guild_id !== guild.id) throw new Error('No existe esa sugerencia.');
  await db.run('UPDATE suggestions SET status = ?, reviewed_by = ?, review_note = ?, updated_at = ? WHERE id = ?', status, reviewerId, note ? truncate(note, 1000) : null, Date.now(), id);
  const updated = await get(id);
  await refresh(guild, updated);
  const cfg = getConfig(guild.id);
  if (cfg.suggestions.dmAuthor) {
    const user = await guild.client.users.fetch(s.user_id).catch(() => null);
    if (user) {
      await dm(user, { embeds: [makeEmbed(cfg, {
        title: `💡 Tu sugerencia #${s.number}: ${STATUS[status].label}`,
        description: `**${s.title}** en **${guild.name}**${note ? `\n\n> ${truncate(note, 1000).replace(/\n/g, '\n> ')}` : ''}`,
        color: STATUS[status].color || cfg.suggestions.color,
      })] });
    }
  }
  if (updated.thread_id && ['aprobada', 'rechazada', 'implementada'].includes(status)) {
    await guild.client.rest.patch(Routes.channel(updated.thread_id), { body: { archived: true, locked: true } }).catch(() => {});
  }
  return updated;
}

/** Panel fijo con un botón para mandar sugerencias. */
async function publishPanel(guild, channelId) {
  const cfg = getConfig(guild.id);
  const c = cfg.suggestions;
  const channel = await getTextChannel(guild, channelId || c.channel);
  if (!channel) throw new Error('No hay canal de sugerencias configurado o el bot no puede verlo.');
  await channel.send(await withBanner(guild, {
    embeds: [makeEmbed(cfg, {
      title: c.panelTitle || '💡 Buzón de sugerencias',
      description: c.panelDescription || '¿Tienes una idea para mejorar el servidor? Pulsa el botón, cuéntanosla y la comunidad podrá votarla.',
      color: c.color,
    })],
    components: [row(button('sug:new', 'Enviar sugerencia', ButtonStyle.Primary, '💡'))],
  }, { kind: 'suggestions', subtitle: 'Tu idea puede cambiar el servidor', auto: true }));
  return channel;
}

function newModal() {
  return buildModal('sug:submit', 'Nueva sugerencia', [
    { id: 'title', label: 'Título', placeholder: 'Ej: Añadir una gasolinera en el norte', max: 120, min: 5 },
    { id: 'body', label: 'Explica tu idea', style: 'paragraph', placeholder: '¿Qué propones y por qué mejoraría el servidor?', max: 2000, min: 15 },
  ]);
}

async function handle(interaction, action, args) {
  const guild = interaction.guild;
  const cfg = getConfig(guild.id);
  const id = Number(args[0]);
  try {
    if (action === 'new') {
      if (!cfg.suggestions.enabled) return reply.error(interaction, 'Las sugerencias están desactivadas.');
      if (await require('./memberLimit').paused(guild.id)) return reply.info(interaction, require('./memberLimit').text('Las sugerencias'));
      return interaction.showModal(newModal());
    }
    if (action === 'submit') {
      const title = (getModalValue(interaction, 'title') || '').trim();
      const body = (getModalValue(interaction, 'body') || '').trim();
      if (title.length < 3 || body.length < 5) return reply.error(interaction, 'Escribe un título y explica un poco más tu idea.');
      const s = await create(guild, interaction.member, { title, body });
      return reply.success(interaction, `¡Gracias! Tu sugerencia **#${s.number}** ya está publicada en <#${s.channel_id}> para que la comunidad la vote. 💡`);
    }
    if (action === 'up' || action === 'down') {
      const { s, result, vote: prev } = await vote(guild, id, interaction.user.id, action === 'up' ? 1 : -1);
      if (result === 'already') return reply.info(interaction, `✅ Ya has votado ${prev === 1 ? '**a favor** 👍' : '**en contra** 👎'}. El voto es definitivo y no se puede quitar ni cambiar.`);
      await interaction.update(await payload(guild, s));
      const txt = `${action === 'up' ? 'Has votado **a favor** 👍' : 'Has votado **en contra** 👎'}. El voto es definitivo.`;
      keepAlive(interaction.followUp({ content: txt, flags: 64 }).catch(() => {}));
      return null;
    }
    if (action === 'manage') {
      if (!isReviewer(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede responder sugerencias.');
      return interaction.showModal(buildModal(`sug:review:${id}`, 'Responder sugerencia', [
        { id: 'status', type: 'select', label: 'Estado', options: Object.entries(STATUS).map(([value, st]) => ({ value, label: st.label })) },
        { id: 'note', label: 'Motivo o comentario (opcional)', style: 'paragraph', required: false, max: 1000 },
      ]));
    }
    if (action === 'review') {
      if (!isReviewer(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede responder sugerencias.');
      const status = getModalValue(interaction, 'status');
      const s = await review(guild, id, interaction.user.id, status, (getModalValue(interaction, 'note') || '').trim() || null);
      return reply.success(interaction, `Sugerencia **#${s.number}** marcada como **${STATUS[status].label}**.`);
    }
  } catch (err) {
    return reply.error(interaction, err.message);
  }
  return null;
}

module.exports = { STATUS, create, vote, review, payload, refresh, publishPanel, newModal, counts, get, isReviewer, components: { sug: handle } };
