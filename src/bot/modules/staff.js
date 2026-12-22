/** Staff: valoraciones, equipos, ascensos/descensos e inactividad. */
const { ButtonStyle } = require('discord.js');
const db = require('../../database');
const { getConfig, getState, setState } = require('../../config');
const { makeEmbed, fill, userVars, reply, truncate } = require('../utils/embeds');
const { fetchGuild, fetchAllMembers } = require('../utils/guilds');
const { getTextChannel, dm, sendLog, button, row, buildModal, getModalValue, debounce } = require('../utils/helpers');
const { canUse, isStaff, botCanManageRole, hasAnyRole } = require('../utils/permissions');
const { ts, isoToEs, todayIn } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');

const stars = (n) => '⭐'.repeat(n) + '☆'.repeat(5 - n);

// ───────────────────────── VALORACIONES ─────────────────────────
async function ratingStats(guildId, staffId) {
  const row1 = (await db.get('SELECT COUNT(*) AS count, AVG(stars) AS avg FROM staff_ratings WHERE guild_id = ? AND staff_id = ?', guildId, staffId));
  const dist = (await db.all('SELECT stars, COUNT(*) AS n FROM staff_ratings WHERE guild_id = ? AND staff_id = ? GROUP BY stars', guildId, staffId));
  const last = (await db.all('SELECT * FROM staff_ratings WHERE guild_id = ? AND staff_id = ? ORDER BY id DESC LIMIT 5', guildId, staffId));
  return { count: row1.count, avg: row1.avg || 0, dist, last };
}

async function ratingRanking(guildId, limit = 10) {
  return (await db.all('SELECT staff_id, COUNT(*) AS count, AVG(stars) AS avg FROM staff_ratings WHERE guild_id = ? GROUP BY staff_id HAVING COUNT(*) >= 1 ORDER BY avg DESC, count DESC LIMIT ?', guildId, limit));
}

async function rateStaff({ guild, user, staffMember, starsCount, comment }) {
  const cfg = getConfig(guild.id);
  const c = cfg.staffRatings;
  if (!c.enabled) throw new Error('Las valoraciones de staff están desactivadas.');
  if (staffMember.id === user.id) throw new Error('No puedes valorarte a ti mismo/a. 😅');
  if (staffMember.user.bot) throw new Error('No puedes valorar a un bot.');
  if (c.requireStaffTarget && !isStaff(staffMember, cfg)) throw new Error('Solo puedes valorar a miembros del staff.');
  if (c.cooldownHours > 0) {
    const last = (await db.get('SELECT created_at FROM staff_ratings WHERE guild_id = ? AND staff_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1', guild.id, staffMember.id, user.id));
    const next = last ? last.created_at + c.cooldownHours * 3_600_000 : 0;
    if (next > Date.now()) throw new Error(`Ya valoraste a este miembro del staff. Podrás volver a hacerlo ${ts(next, 'R')}.`);
  }
  (await db.run('INSERT INTO staff_ratings (guild_id, staff_id, user_id, stars, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)', guild.id, staffMember.id, user.id, starsCount, comment || null, Date.now()));
  const stats = await ratingStats(guild.id, staffMember.id);
  const embed = makeEmbed(cfg, {
    author: { name: `Valoración para ${staffMember.displayName}`, iconURL: staffMember.displayAvatarURL() },
    title: `${stars(starsCount)}  (${starsCount}/5)`,
    description: comment ? `> ${truncate(comment, 1000).replace(/\n/g, '\n> ')}` : '*Sin comentario*',
    color: c.color,
    thumbnail: staffMember.displayAvatarURL({ size: 256 }),
    fields: [
      { name: '🛡️ Staff', value: `<@${staffMember.id}>`, inline: true },
      { name: '👤 Valorado por', value: `<@${user.id}>`, inline: true },
      { name: '📊 Media', value: `**${stats.avg.toFixed(2)}** ⭐ (${stats.count} valoraciones)`, inline: true },
    ],
  });
  const channel = await getTextChannel(guild, c.channel);
  if (channel) await channel.send({ embeds: [embed] });
  return { stats, embed };
}

/** Fila de estrellas para el privado que se manda al cerrar un ticket. */
const ticketStars = (guildId, ticketId) => row(...[1, 2, 3, 4, 5].map((n) => button(`rate:ticket:${guildId}:${ticketId}:${n}`, String(n), n >= 4 ? ButtonStyle.Success : ButtonStyle.Secondary, '⭐')));

/** El usuario pulsa una estrella: se valora a quien llevó su ticket (una sola vez por ticket). */
async function rateTicket(interaction, guild, ticketId, n) {
  const t = await db.get('SELECT id, user_id, claimed_by, status, number FROM tickets WHERE id = ? AND guild_id = ?', ticketId, guild.id);
  if (!t || t.user_id !== interaction.user.id || !t.claimed_by || t.status !== 'closed') return reply.error(interaction, 'Este ticket ya no se puede valorar.');
  const keep = (interaction.message?.components || []).map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r)).filter((r) => r.components?.every((c) => c.url));
  const staffMember = await guild.members.fetch(t.claimed_by).catch(() => null);
  if (!staffMember) return interaction.update({ content: '😕 Quien te atendió ya no está en el servidor, así que no se puede valorar.', components: keep });
  if (!(await db.lock(`rateticket:${t.id}`, 90 * 86_400_000))) return interaction.update({ content: '💛 Ya valoraste este ticket. ¡Gracias!', components: keep });
  try {
    await rateStaff({ guild, user: interaction.user, staffMember, starsCount: n, comment: `Ticket #${String(t.number).padStart(4, '0')}` });
  } catch (err) {
    await db.kvDel(`rateticket:${t.id}`).catch(() => {});
    return reply.error(interaction, err.message);
  }
  return interaction.update({ content: `💛 ¡Gracias! Has valorado a **${staffMember.displayName}** con ${'⭐'.repeat(n)}.`, components: keep });
}

function ratingStatsEmbed(cfg, member, stats) {
  const bars = [5, 4, 3, 2, 1].map((n) => {
    const count = stats.dist.find((d) => d.stars === n)?.n || 0;
    const pct = stats.count ? count / stats.count : 0;
    return `**${n}** ⭐ ${require('../utils/emojis').bar(pct, 8, 'marca')} ${count}`;
  }).join('\n');
  return makeEmbed(cfg, {
    author: { name: member.displayName, iconURL: member.displayAvatarURL() },
    title: '📊 Valoraciones de staff',
    color: cfg.staffRatings.color,
    thumbnail: member.displayAvatarURL({ size: 256 }),
    description: stats.count ? `**Media:** ${stats.avg.toFixed(2)} / 5 ⭐\n**Total:** ${stats.count} valoraciones\n\n${bars}` : 'Todavía no tiene valoraciones.',
    fields: stats.last.map((r) => ({ name: `${stars(r.stars)} · ${new Date(r.created_at).toLocaleDateString('es-ES')}`, value: r.comment ? truncate(r.comment, 200) : '*Sin comentario*' })),
  });
}

// ───────────────────────── EQUIPOS STAFF ─────────────────────────
function staffTeamsPayload(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.staffTeams;
  const vars = userVars(null, guild, cfg);
  const fields = [];
  let total = 0;
  const seen = new Set();
  for (const team of c.teams) {
    const role = team.roleId ? guild.roles.cache.get(team.roleId) : null;
    if (!role) continue;
    const members = [...role.members.values()].filter((m) => !m.user.bot).sort((a, b) => a.displayName.localeCompare(b.displayName));
    members.forEach((m) => seen.add(m.id));
    total = seen.size;
    let list = members.map((m) => `• <@${m.id}>`).join('\n') || '*Sin miembros*';
    if (list.length > 1000) {
      const shown = [];
      let len = 0;
      for (const m of members) {
        const line = `• <@${m.id}>`;
        if (len + line.length + 30 > 1000) break;
        shown.push(line);
        len += line.length + 1;
      }
      list = `${shown.join('\n')}\n*…y ${members.length - shown.length} más*`;
    }
    fields.push({
      name: `${team.emoji ? `${team.emoji} ` : ''}${team.name} · ${members.length}`,
      value: `${team.description ? `*${team.description}*\n` : ''}${list}`,
    });
  }
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: `${fill(c.description, vars)}\n\n👥 **Total de staff:** ${total}`,
    color: c.color,
    image: c.image,
    thumbnail: guild.iconURL({ size: 256 }),
    fields: fields.length ? fields : [{ name: 'Sin equipos', value: 'Configura los equipos y sus roles en el panel web.' }],
  });
  embed.setFooter({ text: `${cfg.general.footerText || cfg.general.serverName || guild.name} · Actualizado` });
  return { embeds: [embed] };
}

async function publishStaffTeams(guild, channelId) {
  const cfg = getConfig(guild.id);
  await fetchAllMembers(guild).catch((e) => console.warn("[miembros]", e.message));
  const targetId = channelId || cfg.staffTeams.channel;
  const saved = await getState(guild.id, 'staffTeamsMessage');
  // Si ya existe un mensaje en ese canal, se edita
  if (saved && saved.channelId === targetId) {
    const ch = await getTextChannel(guild, saved.channelId);
    const msg = ch ? await ch.messages.fetch(saved.messageId).catch(() => null) : null;
    if (msg) {
      await msg.edit(keepBanner(msg, staffTeamsPayload(guild)));
      return ch;
    }
  }
  const channel = await getTextChannel(guild, targetId);
  if (!channel) throw new Error('No hay canal de equipos de staff configurado.');
  const msg = await channel.send(await withBanner(guild, staffTeamsPayload(guild), { kind: 'staff', subtitle: 'Conoce al equipo que cuida del servidor' }));
  await setState(guild.id, 'staffTeamsMessage', { channelId: channel.id, messageId: msg.id });
  return channel;
}

async function refreshStaffTeams(guild) {
  const cfg = getConfig(guild.id);
  if (!cfg.staffTeams.autoUpdate) return;
  const saved = await getState(guild.id, 'staffTeamsMessage');
  if (!saved) return;
  const ch = await getTextChannel(guild, saved.channelId);
  const msg = ch ? await ch.messages.fetch(saved.messageId).catch(() => null) : null;
  if (msg) await msg.edit(keepBanner(msg, staffTeamsPayload(guild))).catch(() => {});
}

/** Al cambiar roles de alguien, se actualiza el panel si afecta a algún equipo. */
function onMemberRolesChanged(oldMember, newMember) {
  const cfg = getConfig(newMember.guild.id);
  if (!cfg.staffTeams.autoUpdate) return;
  const teamRoles = cfg.staffTeams.teams.map((t) => t.roleId).filter(Boolean);
  const changed = teamRoles.some((r) => oldMember.roles?.cache?.has(r) !== newMember.roles.cache.has(r));
  if (changed) debounce(`staffteams:${newMember.guild.id}`, 15_000, () => refreshStaffTeams(newMember.guild));
}

// ───────────────────────── ASCENSOS / DESCENSOS ─────────────────────────
async function promote({ guild, moderator, member, type, newRole, oldRole, reason }) {
  const cfg = getConfig(guild.id);
  const c = cfg.promotions;
  const warnings = [];
  if (type === 'ascenso') {
    if (!botCanManageRole(guild, newRole.id)) throw new Error(`No puedo dar el rol ${newRole}. Mi rol debe estar por encima.`);
    await member.roles.add(newRole, `Ascenso por ${moderator.user.tag}: ${reason}`);
    if (oldRole && oldRole.id !== newRole.id) {
      if (botCanManageRole(guild, oldRole.id)) await member.roles.remove(oldRole, `Ascenso por ${moderator.user.tag}`).catch(() => warnings.push('No se pudo quitar el rol anterior.'));
      else warnings.push(`No puedo quitar el rol ${oldRole}.`);
    }
  } else {
    if (!botCanManageRole(guild, oldRole.id)) throw new Error(`No puedo quitar el rol ${oldRole}. Mi rol debe estar por encima.`);
    await member.roles.remove(oldRole, `Descenso por ${moderator.user.tag}: ${reason}`);
    if (newRole) {
      if (botCanManageRole(guild, newRole.id)) await member.roles.add(newRole, `Descenso por ${moderator.user.tag}`).catch(() => warnings.push('No se pudo dar el nuevo rol.'));
      else warnings.push(`No puedo dar el rol ${newRole}.`);
    }
  }
  (await db.run('INSERT INTO promotions (guild_id, user_id, moderator_id, type, from_role, to_role, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', guild.id, member.id, moderator.id, type, oldRole?.id || null, newRole?.id || null, reason, Date.now()));

  const vars = {
    ...userVars(member, guild, cfg),
    role: newRole ? `<@&${newRole.id}>` : '—',
    oldRole: oldRole ? `<@&${oldRole.id}>` : '—',
    reason,
    moderator: `<@${moderator.id}>`,
  };
  const isUp = type === 'ascenso';
  const embed = makeEmbed(cfg, {
    title: fill(isUp ? c.ascensoTitle : c.descensoTitle, vars),
    description: fill(isUp ? c.ascensoMessage : c.descensoMessage, vars),
    color: isUp ? c.ascensoColor : c.descensoColor,
    image: isUp ? c.ascensoImage : c.descensoImage,
    thumbnail: member.displayAvatarURL({ size: 256 }),
    fields: [
      ...(oldRole ? [{ name: isUp ? '⬅️ Rol anterior' : '⬇️ Rol retirado', value: `<@&${oldRole.id}>`, inline: true }] : []),
      ...(newRole ? [{ name: isUp ? '⬆️ Nuevo rol' : '➡️ Nuevo rol', value: `<@&${newRole.id}>`, inline: true }] : []),
      { name: '🛡️ Por', value: `<@${moderator.id}>`, inline: true },
    ],
  });
  const channel = await getTextChannel(guild, c.channel);
  if (channel) {
    const image = isUp ? c.ascensoImage : c.descensoImage;
    const payload = { content: `<@${member.id}>`, embeds: [new embed.constructor(embed.toJSON())], allowedMentions: { users: [member.id] } };
    if (image) payload.embeds = [embed];
    await channel.send(image ? payload : await withBanner(guild, payload, {
      kind: isUp ? 'promo' : 'demote', title: member.displayName, auto: true,
      subtitle: (isUp ? newRole : oldRole || newRole)?.name ? `${isUp ? 'Nuevo rol' : 'Deja el rol'}: ${(isUp ? newRole : oldRole || newRole).name}` : undefined,
    }));
  }
  else warnings.push('No hay canal de ascensos configurado: no se ha anunciado.');
  if (c.dmUser) await dm(member.user, { embeds: [embed] });
  return { embed, warnings };
}

// ───────────────────────── INACTIVIDAD ─────────────────────────
const STATUS = {
  pendiente: { label: '🟡 Pendiente', color: '#F59E0B' },
  aprobada: { label: '🟢 Aprobada', color: '#22C55E' },
  denegada: { label: '🔴 Denegada', color: '#EF4444' },
  finalizada: { label: '⚪ Finalizada', color: '#94A3B8' },
};

function inactivityEmbed(cfg, r) {
  const st = STATUS[r.status] || STATUS.pendiente;
  return makeEmbed(cfg, {
    title: `💤 Solicitud de inactividad #${r.id}`,
    color: r.status === 'pendiente' ? cfg.inactivity.color : st.color,
    fields: [
      { name: '👤 Miembro', value: `<@${r.user_id}>`, inline: true },
      { name: '📅 Desde', value: isoToEs(r.start_date), inline: true },
      { name: '📅 Hasta', value: isoToEs(r.end_date), inline: true },
      { name: '📝 Motivo', value: r.reason },
      { name: '📌 Estado', value: `${st.label}${r.reviewed_by ? ` por <@${r.reviewed_by}>` : ''}${r.review_note ? `\n*${r.review_note}*` : ''}` },
    ],
  });
}

async function getInactivity(id) {
  return (await db.get('SELECT * FROM inactivity WHERE id = ?', id)) || null;
}

async function updateInactivityMessage(guild, r) {
  const cfg = getConfig(guild.id);
  if (!r.channel_id || !r.message_id) return;
  const ch = await getTextChannel(guild, r.channel_id);
  const msg = ch ? await ch.messages.fetch(r.message_id).catch(() => null) : null;
  if (msg) await msg.edit({ embeds: [inactivityEmbed(cfg, r)], components: r.status === 'pendiente' ? msg.components : [] }).catch(() => {});
}

async function applyInactiveRole(guild, r, add) {
  const cfg = getConfig(guild.id);
  const roleId = cfg.inactivity.inactiveRole;
  if (!roleId || !botCanManageRole(guild, roleId)) return;
  const member = await guild.members.fetch(r.user_id).catch(() => null);
  if (!member) return;
  if (add) await member.roles.add(roleId, `Inactividad #${r.id}`).catch(() => {});
  else await member.roles.remove(roleId, `Fin de inactividad #${r.id}`).catch(() => {});
}

async function requestInactivity({ guild, member, start, end, reason }) {
  const cfg = getConfig(guild.id);
  const c = cfg.inactivity;
  if (c.onlyStaff && !isStaff(member, cfg)) throw new Error('Solo el staff puede solicitar inactividad.');
  const existing = (await db.get("SELECT id FROM inactivity WHERE guild_id = ? AND user_id = ? AND status IN ('pendiente','aprobada')", guild.id, member.id));
  if (existing) throw new Error(`Ya tienes una inactividad pendiente o activa (#${existing.id}). Usa \`/inactividad finalizar\` si quieres terminarla.`);
  const channel = await getTextChannel(guild, c.channel);
  if (!channel && !c.autoApprove) throw new Error('No hay canal de inactividad configurado. Avisa a la administración.');

  const info = (await db.run('INSERT INTO inactivity (guild_id, user_id, start_date, end_date, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id', guild.id, member.id, start, end, reason, c.autoApprove ? 'aprobada' : 'pendiente', Date.now()));
  let r = await getInactivity(info.lastId);
  if (channel) {
    const msg = await channel.send({
      embeds: [inactivityEmbed(cfg, r)],
      components: r.status === 'pendiente' ? [row(
        button(`inact:approve:${r.id}`, 'Aprobar', ButtonStyle.Success, '✅'),
        button(`inact:deny:${r.id}`, 'Denegar', ButtonStyle.Danger, '✖️'),
      )] : [],
    });
    (await db.run('UPDATE inactivity SET channel_id = ?, message_id = ? WHERE id = ?', channel.id, msg.id, r.id));
  }
  r = await getInactivity(r.id);
  if (r.status === 'aprobada' && r.start_date <= todayIn(cfg.general.timezone)) {
    await applyInactiveRole(guild, r, true);
    (await db.run('UPDATE inactivity SET role_applied = 1 WHERE id = ?', r.id));
  }
  return r;
}

async function finishInactivity(guild, r, note) {
  (await db.run("UPDATE inactivity SET status = 'finalizada', review_note = COALESCE(?, review_note) WHERE id = ?", note || null, r.id));
  await applyInactiveRole(guild, r, false);
  const updated = await getInactivity(r.id);
  await updateInactivityMessage(guild, updated);
  return updated;
}

/** Tareas periódicas: aplicar/quitar el rol de inactivo según las fechas. */
async function processInactivity(client) {
  const rows = (await db.all("SELECT * FROM inactivity WHERE status = 'aprobada'"));
  for (const r of rows) {
    const guild = await fetchGuild(client, r.guild_id).catch(() => null);
    if (!guild) continue;
    const cfg = getConfig(guild.id);
    const today = todayIn(cfg.general.timezone);
    if (r.end_date < today) {
      await finishInactivity(guild, r, 'Finalizada automáticamente');
      const user = await client.users.fetch(r.user_id).catch(() => null);
      if (user) await dm(user, { embeds: [makeEmbed(cfg, { title: '💤 Tu inactividad ha terminado', description: `Tu periodo de inactividad en **${guild.name}** ha finalizado. ¡Bienvenido/a de vuelta! 👋`, color: '#22C55E' })] });
    } else if (!r.role_applied && r.start_date <= today) {
      await applyInactiveRole(guild, r, true);
      (await db.run('UPDATE inactivity SET role_applied = 1 WHERE id = ?', r.id));
    }
  }
}

function canReviewInactivity(member, cfg) {
  return canUse(member, cfg, cfg.inactivity.reviewRoles, 'admin');
}

async function handleInactivity(interaction, action, args) {
  const cfg = getConfig(interaction.guildId);
  const id = Number(args[0]);
  const r = await getInactivity(id);
  if (!r || r.guild_id !== interaction.guildId) return reply.error(interaction, 'No se encontró la solicitud.');
  if (!canReviewInactivity(interaction.member, cfg)) return reply.error(interaction, 'No tienes permiso para revisar inactividades.');
  if (r.status !== 'pendiente') return reply.info(interaction, 'Esta solicitud ya fue revisada.');

  if (action === 'approve') {
    (await db.run("UPDATE inactivity SET status = 'aprobada', reviewed_by = ? WHERE id = ?", interaction.user.id, id));
    let updated = await getInactivity(id);
    if (updated.start_date <= todayIn(cfg.general.timezone)) {
      await applyInactiveRole(interaction.guild, updated, true);
      (await db.run('UPDATE inactivity SET role_applied = 1 WHERE id = ?', id));
      updated = await getInactivity(id);
    }
    await interaction.update({ embeds: [inactivityEmbed(cfg, updated)], components: [] });
    const user = await interaction.client.users.fetch(r.user_id).catch(() => null);
    if (user) await dm(user, { embeds: [makeEmbed(cfg, { title: '✅ Inactividad aprobada', description: `Tu inactividad del **${isoToEs(r.start_date)}** al **${isoToEs(r.end_date)}** ha sido aprobada por <@${interaction.user.id}>.`, color: '#22C55E' })] });
    return null;
  }
  if (action === 'deny') {
    return interaction.showModal(buildModal(`inact:denymodal:${id}`, 'Denegar inactividad', [
      { id: 'reason', label: 'Motivo de la denegación', style: 'paragraph', required: false, max: 500 },
    ]));
  }
  if (action === 'denymodal') {
    const note = getModalValue(interaction, 'reason') || null;
    (await db.run("UPDATE inactivity SET status = 'denegada', reviewed_by = ?, review_note = ? WHERE id = ?", interaction.user.id, note, id));
    const updated = await getInactivity(id);
    await updateInactivityMessage(interaction.guild, updated);
    const user = await interaction.client.users.fetch(r.user_id).catch(() => null);
    if (user) await dm(user, { embeds: [makeEmbed(cfg, { title: '❌ Inactividad denegada', description: `Tu solicitud de inactividad #${id} ha sido denegada.${note ? `\n**Motivo:** ${note}` : ''}`, color: '#EF4444' })] });
    return reply.success(interaction, `Inactividad #${id} denegada.`);
  }
  return null;
}

module.exports = {
  stars,
  rateStaff,
  rateTicket,
  ticketStars,
  ratingStats,
  ratingRanking,
  ratingStatsEmbed,
  staffTeamsPayload,
  publishStaffTeams,
  refreshStaffTeams,
  onMemberRolesChanged,
  promote,
  requestInactivity,
  finishInactivity,
  processInactivity,
  inactivityEmbed,
  canReviewInactivity,
  hasAnyRole,
  components: {
    inact: handleInactivity,
    rate: (i, action, [gid, id, n]) => (action === 'ticket' && gid === i.guildId ? rateTicket(i, i.guild, Number(id), Math.min(5, Math.max(1, Number(n) || 5))) : null),
  },
};
