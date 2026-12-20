/**
 * Reportes de jugadores: formulario → canal del staff con botones (reclamar, aceptar, rechazar) → aviso
 * por privado a quien reportó. También desde un mensaje (clic derecho → Apps → «Reportar mensaje»).
 * Antiabuso: tiempo de espera entre reportes y un máximo de reportes abiertos por persona.
 */
const { ButtonStyle } = require('discord.js');
const db = require('../../database');
const { getConfig, nextCounter } = require('../../config');
const { makeEmbed, reply, truncate } = require('../utils/embeds');
const { getTextChannel, button, row, buildModal, getModalValue, dm } = require('../utils/helpers');
const { canUse } = require('../utils/permissions');
const { ts } = require('../utils/time');

const STATUS = {
  abierto: { label: '🟡 Abierto', color: null },
  revision: { label: '🔵 En revisión', color: '#3B82F6' },
  aceptado: { label: '✅ Aceptado (se han tomado medidas)', color: '#22C55E' },
  rechazado: { label: '❌ Rechazado', color: '#6B7280' },
};
const OPEN = ['abierto', 'revision'];
const get = (id) => db.get('SELECT * FROM reports WHERE id = ?', id);
const isReviewer = (member, cfg) => canUse(member, cfg, cfg.reports.reviewRoles, 'staff');

function staffPayload(cfg, r) {
  const c = cfg.reports;
  const st = STATUS[r.status] || STATUS.abierto;
  const open = OPEN.includes(r.status);
  const fields = [
    { name: '🎯 Reportado', value: truncate(r.target, 1000) },
    { name: '📝 Qué ha pasado', value: truncate(r.reason, 1024) },
  ];
  if (r.place) fields.push({ name: '📍 Dónde / cuándo', value: truncate(r.place, 1024) });
  if (r.evidence) fields.push({ name: '📎 Pruebas', value: truncate(r.evidence, 1024) });
  fields.push(
    { name: '👤 Reporta', value: `<@${r.user_id}>`, inline: true },
    { name: '📅 Fecha', value: ts(r.created_at, 'R'), inline: true },
    { name: '📌 Estado', value: `${st.label}${r.claimed_by && open ? `\n🙋 Lo lleva <@${r.claimed_by}>` : ''}${r.resolved_by ? `\nPor <@${r.resolved_by}>` : ''}${r.note ? `\n> ${truncate(r.note, 800).replace(/\n/g, '\n> ')}` : ''}`, inline: true },
  );
  const embed = makeEmbed(cfg, { title: `🚨 Reporte #${r.number}`, color: st.color || c.color, fields, footer: `Reporte #${r.number}` });
  const components = open ? [row(
    button(`rep:claim:${r.id}`, r.claimed_by ? 'Reclamado' : 'Reclamar', ButtonStyle.Secondary, '🙋', !!r.claimed_by),
    button(`rep:accept:${r.id}`, 'Aceptar', ButtonStyle.Success, '✅'),
    button(`rep:reject:${r.id}`, 'Rechazar', ButtonStyle.Danger, '✖️'),
  )] : [];
  return { embeds: [embed], components };
}

async function refresh(guild, r) {
  if (!r?.message_id) return;
  const ch = await getTextChannel(guild, r.channel_id);
  const msg = ch ? await ch.messages.fetch(r.message_id).catch(() => null) : null;
  if (msg) await msg.edit({ ...staffPayload(getConfig(guild.id), r), allowedMentions: { parse: [] } }).catch(() => {});
}

async function create(guild, userId, { target, reason, evidence, place }) {
  const cfg = getConfig(guild.id);
  const c = cfg.reports;
  if (!c.enabled) throw new Error('Los reportes están desactivados en este servidor.');
  const channel = await getTextChannel(guild, c.channel);
  if (!channel) throw new Error('El staff todavía no ha configurado el canal de reportes. Abre un ticket.');
  const open = await db.get(`SELECT COUNT(*) AS n FROM reports WHERE guild_id = ? AND user_id = ? AND status IN ('abierto', 'revision')`, guild.id, userId);
  if (Number(open?.n || 0) >= c.maxOpen) throw new Error(`Ya tienes ${open.n} reporte(s) sin resolver. Espera a que el staff los revise.`);
  const cd = Number(c.cooldownMinutes) || 0;
  if (cd) {
    const last = await db.get('SELECT created_at FROM reports WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1', guild.id, userId);
    if (last && Date.now() - Number(last.created_at) < cd * 60_000) throw new Error(`Espera ${ts(Number(last.created_at) + cd * 60_000, 'R')} para mandar otro reporte.`);
  }
  const now = Date.now();
  const number = await nextCounter(guild.id, 'reportNumber');
  const ins = await db.run('INSERT INTO reports (guild_id, number, user_id, target, reason, evidence, place, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    guild.id, number, userId, truncate(target, 300), truncate(reason, 2000), evidence ? truncate(evidence, 1000) : null, place ? truncate(place, 300) : null, now, now);
  const r = await get(ins.lastId);
  const pings = (c.pingRoles || []).slice(0, 5);
  const msg = await channel.send({ content: pings.length ? pings.map((p) => `<@&${p}>`).join(' ') : undefined, ...staffPayload(cfg, r), allowedMentions: { roles: pings } });
  await db.run('UPDATE reports SET channel_id = ?, message_id = ? WHERE id = ?', channel.id, msg.id, r.id);
  return { ...r, channel_id: channel.id, message_id: msg.id };
}

async function resolve(guild, id, staffId, status, note) {
  const r = await get(id);
  if (!r || r.guild_id !== guild.id) throw new Error('Ese reporte no existe.');
  if (!OPEN.includes(r.status)) throw new Error('Ese reporte ya está resuelto.');
  await db.run('UPDATE reports SET status = ?, resolved_by = ?, note = ?, updated_at = ? WHERE id = ?', status, staffId, note ? truncate(note, 1000) : null, Date.now(), id);
  const updated = await get(id);
  await refresh(guild, updated);
  const cfg = getConfig(guild.id);
  if (cfg.reports.dmUpdates) {
    const user = await guild.client.users.fetch(r.user_id).catch(() => null);
    if (user) {
      await dm(user, { embeds: [makeEmbed(cfg, {
        title: `🚨 Tu reporte #${r.number}: ${STATUS[status].label}`,
        description: `Reporte sobre **${truncate(r.target, 200)}** en **${cfg.general.serverName || guild.name}**.${note ? `\n\n> ${truncate(note, 1000).replace(/\n/g, '\n> ')}` : ''}\n\nGracias por ayudar a mantener el servidor limpio. 💙`,
        color: STATUS[status].color || cfg.reports.color,
      })] });
    }
  }
  return updated;
}

function reportModal(prefill = {}) {
  return buildModal(prefill.messageId ? `rep:msgsubmit:${prefill.channelId}:${prefill.messageId}` : 'rep:submit', 'Reportar a un jugador', [
    { id: 'target', label: '¿A quién reportas?', placeholder: 'Nombre de Discord, de Roblox o ID', max: 200, value: prefill.target },
    { id: 'reason', label: '¿Qué ha pasado?', style: 'paragraph', placeholder: 'Cuéntalo con detalle: qué hizo y qué norma se ha saltado', max: 2000, min: 10 },
    { id: 'place', label: 'Dónde y cuándo (opcional)', required: false, max: 200, placeholder: 'Ej: en la gasolinera, hoy a las 22:00' },
    { id: 'evidence', label: 'Pruebas (enlaces a clips o capturas)', required: false, style: 'paragraph', max: 1000, placeholder: 'https://… (YouTube, Medal, Imgur…)', value: prefill.evidence },
  ]);
}

async function publishPanel(guild, channelId) {
  const cfg = getConfig(guild.id);
  const c = cfg.reports;
  const channel = await getTextChannel(guild, channelId || c.panelChannel);
  if (!channel) throw new Error('No hay canal para el panel de reportes o el bot no puede verlo.');
  await channel.send({
    embeds: [makeEmbed(cfg, { title: c.panelTitle, description: c.panelDescription, color: c.color })],
    components: [row(button('rep:new', 'Reportar', ButtonStyle.Danger, '🚨'))],
  });
  return channel;
}

async function handle(interaction, action, args) {
  const guild = interaction.guild;
  const cfg = getConfig(guild.id);
  const id = Number(args[0]);
  try {
    if (action === 'new') {
      if (!cfg.reports.enabled) return reply.error(interaction, 'Los reportes están desactivados.');
      return interaction.showModal(reportModal());
    }
    if (action === 'submit' || action === 'msgsubmit') {
      const data = {
        target: getModalValue(interaction, 'target'),
        reason: getModalValue(interaction, 'reason'),
        place: getModalValue(interaction, 'place') || null,
        evidence: getModalValue(interaction, 'evidence') || null,
      };
      if (action === 'msgsubmit') data.evidence = [data.evidence, `Mensaje: https://discord.com/channels/${guild.id}/${args[0]}/${args[1]}`].filter(Boolean).join('\n');
      if (!data.target || data.reason.length < 10) return reply.error(interaction, 'Di a quién reportas y explica un poco más lo que ha pasado.');
      const r = await create(guild, interaction.user.id, data);
      return reply.success(interaction, `Reporte **#${r.number}** enviado al staff. Te avisaremos por privado cuando se resuelva. 🚨`);
    }
    if (!isReviewer(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede gestionar los reportes.');
    if (action === 'claim') {
      const r = await get(id);
      if (!r || r.guild_id !== guild.id || !OPEN.includes(r.status)) return reply.error(interaction, 'Ese reporte ya no está abierto.');
      const done = (await db.run(`UPDATE reports SET claimed_by = ?, status = 'revision', updated_at = ? WHERE id = ? AND claimed_by IS NULL`, interaction.user.id, Date.now(), id)).changes;
      if (!done) return reply.info(interaction, 'Otra persona del staff ya lo ha reclamado.');
      await interaction.update({ ...staffPayload(cfg, await get(id)), allowedMentions: { parse: [] } });
      return null;
    }
    if (action === 'accept' || action === 'reject') {
      return interaction.showModal(buildModal(`rep:done:${id}:${action}`, action === 'accept' ? 'Aceptar reporte' : 'Rechazar reporte', [
        { id: 'note', label: action === 'accept' ? 'Qué medidas se han tomado' : 'Motivo del rechazo', style: 'paragraph', required: action === 'reject', max: 1000, placeholder: action === 'accept' ? 'Ej: sancionado con una advertencia' : 'Ej: no hay pruebas suficientes' },
      ]));
    }
    if (action === 'done') {
      const status = args[1] === 'accept' ? 'aceptado' : 'rechazado';
      const r = await resolve(guild, id, interaction.user.id, status, getModalValue(interaction, 'note') || null);
      return reply.success(interaction, `Reporte **#${r.number}** marcado como **${STATUS[status].label}**.`);
    }
  } catch (err) {
    return reply.error(interaction, err.message);
  }
  return null;
}

module.exports = { STATUS, create, resolve, staffPayload, publishPanel, reportModal, isReviewer, get, components: { rep: handle } };
