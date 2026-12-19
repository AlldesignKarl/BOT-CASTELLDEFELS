/** Solicitudes de roles, accesorios y texturas; donaciones; horarios. */
const { ButtonStyle, AttachmentBuilder } = require('discord.js');
const db = require('../../database');
const { getConfig } = require('../../config');
const { DAYS, DAY_LABELS } = require('../../config/schema');
const { makeEmbed, fill, userVars, reply, truncate } = require('../utils/embeds');
const { getTextChannel, dm, sendLog, button, linkButton, row, buildModal, getModalValue } = require('../utils/helpers');
const { canUse, botCanManageRole } = require('../utils/permissions');
const { ts } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');
const { donationCard } = require('../utils/donationCard');
const { storeImage } = require('../utils/storedImages');

// ═════════════════════════ SOLICITUD DE ROLES ═════════════════════════
const getRoleRequest = async (id) => (await db.get('SELECT * FROM role_requests WHERE id = ?', id)) || null;
const RR_STATUS = { pendiente: ['🟡 Pendiente', '#F59E0B'], aprobada: ['🟢 Aprobada', '#22C55E'], denegada: ['🔴 Denegada', '#EF4444'] };

function roleRequestEmbed(cfg, r) {
  const [label, color] = RR_STATUS[r.status] || RR_STATUS.pendiente;
  return makeEmbed(cfg, {
    title: `🎭 Solicitud ${r.action === 'add' ? 'de rol' : 'para quitar rol'} #${r.id}`,
    color,
    fields: [
      { name: '👤 Usuario', value: `<@${r.user_id}>`, inline: true },
      { name: r.action === 'add' ? '➕ Rol solicitado' : '➖ Rol a quitar', value: `<@&${r.role_id}>`, inline: true },
      { name: '📅 Fecha', value: ts(r.created_at, 'R'), inline: true },
      { name: '📝 Motivo', value: r.reason || '*Sin motivo*' },
      { name: '📌 Estado', value: `${label}${r.reviewed_by ? ` por <@${r.reviewed_by}>` : ''}${r.review_note ? `\n*${r.review_note}*` : ''}` },
    ],
  });
}

async function createRoleRequest({ guild, member, role, action, reason }) {
  const cfg = getConfig(guild.id);
  const c = cfg.roleRequests;
  if (action === 'add') {
    if (!c.requestableRoles.includes(role.id)) {
      const list = c.requestableRoles.filter((r) => guild.roles.cache.has(r)).map((r) => `<@&${r}>`).join(', ');
      throw new Error(list ? `Ese rol no se puede solicitar. Roles disponibles: ${list}` : 'No hay roles configurados para solicitar.');
    }
    if (member.roles.cache.has(role.id)) throw new Error('Ya tienes ese rol.');
  } else {
    if (!member.roles.cache.has(role.id)) throw new Error('No tienes ese rol.');
    if (role.managed || role.id === guild.id) throw new Error('Ese rol no se puede quitar.');
  }
  const dup = (await db.get("SELECT id FROM role_requests WHERE guild_id = ? AND user_id = ? AND role_id = ? AND status = 'pendiente'", guild.id, member.id, role.id));
  if (dup) throw new Error(`Ya tienes una solicitud pendiente para ese rol (#${dup.id}).`);
  const channel = await getTextChannel(guild, c.channel);
  if (!channel) throw new Error('No hay canal de solicitudes de roles configurado. Avisa al staff.');
  const info = (await db.run('INSERT INTO role_requests (guild_id, user_id, role_id, action, reason, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', guild.id, member.id, role.id, action, reason || null, Date.now()));
  const r = await getRoleRequest(info.lastId);
  const msg = await channel.send({
    embeds: [roleRequestEmbed(cfg, r)],
    components: [row(button(`rolereq:approve:${r.id}`, 'Aprobar', ButtonStyle.Success, '✅'), button(`rolereq:deny:${r.id}`, 'Denegar', ButtonStyle.Danger, '✖️'))],
  });
  (await db.run('UPDATE role_requests SET channel_id = ?, message_id = ? WHERE id = ?', channel.id, msg.id, r.id));
  return r;
}

async function giveOrTakeRole({ guild, moderator, member, role, add, reason }) {
  const cfg = getConfig(guild.id);
  if (!botCanManageRole(guild, role.id)) throw new Error(`No puedo gestionar el rol ${role}. Mi rol debe estar por encima.`);
  if (add) await member.roles.add(role, `${moderator.user?.tag || moderator.tag}: ${reason || 'Sin motivo'}`);
  else await member.roles.remove(role, `${moderator.user?.tag || moderator.tag}: ${reason || 'Sin motivo'}`);
  await sendLog(guild, cfg.roleRequests.logChannel, {
    embeds: [makeEmbed(cfg, {
      title: add ? '➕ Rol añadido' : '➖ Rol retirado',
      color: add ? '#22C55E' : '#EF4444',
      fields: [
        { name: 'Usuario', value: `<@${member.id}>`, inline: true },
        { name: 'Rol', value: `<@&${role.id}>`, inline: true },
        { name: 'Staff', value: `<@${moderator.id}>`, inline: true },
        ...(reason ? [{ name: 'Motivo', value: reason }] : []),
      ],
    })],
  });
}

async function handleRoleRequest(interaction, action, args) {
  const cfg = getConfig(interaction.guildId);
  const id = Number(args[0]);
  const r = await getRoleRequest(id);
  if (!r || r.guild_id !== interaction.guildId) return reply.error(interaction, 'No se encontró la solicitud.');
  if (!canUse(interaction.member, cfg, cfg.roleRequests.reviewRoles, 'staff')) return reply.error(interaction, 'No tienes permiso para revisar solicitudes de roles.');
  if (r.status !== 'pendiente') return reply.info(interaction, 'Esta solicitud ya fue revisada.');

  if (action === 'approve') {
    const member = await interaction.guild.members.fetch(r.user_id).catch(() => null);
    const role = interaction.guild.roles.cache.get(r.role_id);
    if (!member || !role) return reply.error(interaction, 'El usuario ya no está en el servidor o el rol ya no existe.');
    try {
      await giveOrTakeRole({ guild: interaction.guild, moderator: interaction.member, member, role, add: r.action === 'add', reason: `Solicitud #${id}` });
    } catch (err) {
      return reply.error(interaction, err.message);
    }
    (await db.run("UPDATE role_requests SET status = 'aprobada', reviewed_by = ? WHERE id = ?", interaction.user.id, id));
    await interaction.update({ embeds: [roleRequestEmbed(cfg, await getRoleRequest(id))], components: [] });
    if (cfg.roleRequests.dmUser) await dm(member.user, { embeds: [makeEmbed(cfg, { title: '✅ Solicitud de rol aprobada', description: `Tu solicitud ${r.action === 'add' ? 'del rol' : 'para quitar el rol'} **${role.name}** en **${interaction.guild.name}** ha sido aprobada.`, color: '#22C55E' })] });
    return null;
  }
  if (action === 'deny') {
    return interaction.showModal(buildModal(`rolereq:denymodal:${id}`, 'Denegar solicitud', [
      { id: 'reason', label: 'Motivo (opcional)', style: 'paragraph', required: false, max: 500 },
    ]));
  }
  if (action === 'denymodal') {
    const note = getModalValue(interaction, 'reason') || null;
    (await db.run("UPDATE role_requests SET status = 'denegada', reviewed_by = ?, review_note = ? WHERE id = ?", interaction.user.id, note, id));
    const updated = await getRoleRequest(id);
    const ch = await getTextChannel(interaction.guild, r.channel_id);
    const msg = ch ? await ch.messages.fetch(r.message_id).catch(() => null) : null;
    if (msg) await msg.edit({ embeds: [roleRequestEmbed(cfg, updated)], components: [] }).catch(() => {});
    const user = await interaction.client.users.fetch(r.user_id).catch(() => null);
    const role = interaction.guild.roles.cache.get(r.role_id);
    if (user && cfg.roleRequests.dmUser) await dm(user, { embeds: [makeEmbed(cfg, { title: '❌ Solicitud de rol denegada', description: `Tu solicitud del rol **${role?.name || r.role_id}** ha sido denegada.${note ? `\n**Motivo:** ${note}` : ''}`, color: '#EF4444' })] });
    return reply.success(interaction, `Solicitud #${id} denegada.`);
  }
  return null;
}

// ═════════════════════════ ACCESORIOS / TEXTURAS ═════════════════════════
const REQ_TYPES = {
  accesorio: {
    name: 'Accesorio', emoji: '🧢',
    fields: [
      { id: 'nombre', label: 'Nombre del accesorio', placeholder: 'Ej: Gorra negra con logo', max: 80 },
      { id: 'tipo', label: 'Tipo', placeholder: 'Gorra, gafas, collar, reloj, mochila...', max: 60 },
      { id: 'descripcion', label: 'Descripción detallada', style: 'paragraph', placeholder: 'Colores, estilo, detalles...', max: 1000 },
      { id: 'referencia', label: 'Imagen de referencia (enlace, opcional)', required: false, placeholder: 'https://...', max: 500 },
      { id: 'personaje', label: 'Personaje / para quién (opcional)', required: false, max: 80 },
    ],
  },
  textura: {
    name: 'Textura', emoji: '🎨',
    fields: [
      { id: 'nombre', label: 'Nombre de la textura', placeholder: 'Ej: Vinilo policía local', max: 80 },
      { id: 'elemento', label: 'Elemento (vehículo, ropa, edificio...)', placeholder: 'Ej: Seat León patrulla', max: 80 },
      { id: 'descripcion', label: 'Descripción detallada', style: 'paragraph', placeholder: 'Colores, logos, textos...', max: 1000 },
      { id: 'referencia', label: 'Imagen de referencia (enlace, opcional)', required: false, placeholder: 'https://...', max: 500 },
      { id: 'faccion', label: 'Facción / empresa (opcional)', required: false, max: 80 },
    ],
  },
};
const REQ_STATUS = {
  pendiente: ['🟡 Pendiente', '#F59E0B'],
  aceptada: ['🔵 Aceptada', '#3B82F6'],
  proceso: ['🛠️ En proceso', '#8B5CF6'],
  completada: ['🟢 Completada', '#22C55E'],
  rechazada: ['🔴 Rechazada', '#EF4444'],
};
const getRequest = async (id) => {
  const r = (await db.get('SELECT * FROM requests WHERE id = ?', id));
  return r ? { ...r, data: JSON.parse(r.data) } : null;
};

function requestEmbed(cfg, r) {
  const t = REQ_TYPES[r.type];
  const [label, color] = REQ_STATUS[r.status] || REQ_STATUS.pendiente;
  const fields = [{ name: '👤 Solicitante', value: `<@${r.user_id}>`, inline: true }, { name: '📌 Estado', value: `${label}${r.reviewed_by ? ` · <@${r.reviewed_by}>` : ''}`, inline: true }];
  for (const f of t.fields) {
    const v = r.data[f.id];
    if (v) fields.push({ name: f.label.replace(/\s*\(.*\)$/, ''), value: truncate(v, 1024), inline: f.style !== 'paragraph' && f.id !== 'referencia' });
  }
  if (r.review_note) fields.push({ name: '💬 Nota del staff', value: r.review_note });
  const ref = r.data.referencia;
  return makeEmbed(cfg, {
    title: `${t.emoji} Solicitud de ${t.name.toLowerCase()} #${r.id}`,
    color: r.status === 'pendiente' ? cfg.requests[`${r.type}Color`] : color,
    fields,
    image: ref && /^https?:\/\/\S+\.(png|jpe?g|gif|webp)(\?\S*)?$/i.test(ref) ? ref : null,
  });
}

function requestButtons(r) {
  if (['completada', 'rechazada'].includes(r.status)) return [];
  return [row(
    button(`req:aceptada:${r.id}`, 'Aceptar', ButtonStyle.Primary, '👍', r.status !== 'pendiente'),
    button(`req:proceso:${r.id}`, 'En proceso', ButtonStyle.Secondary, '🛠️', r.status === 'proceso'),
    button(`req:completada:${r.id}`, 'Completada', ButtonStyle.Success, '✅'),
    button(`req:rechazar:${r.id}`, 'Rechazar', ButtonStyle.Danger, '✖️'),
  )];
}

function requestModal(type) {
  const t = REQ_TYPES[type];
  return buildModal(`req:modal:${type}`, `Solicitar ${t.name.toLowerCase()}`, t.fields);
}

async function submitRequest(interaction, type) {
  const cfg = getConfig(interaction.guildId);
  const t = REQ_TYPES[type];
  const channel = await getTextChannel(interaction.guild, cfg.requests[`${type}Channel`]);
  if (!channel) return reply.error(interaction, `No hay canal de solicitudes de ${t.name.toLowerCase()}s configurado.`);
  const data = {};
  for (const f of t.fields) data[f.id] = getModalValue(interaction, f.id);
  if (data.referencia && !/^https?:\/\//i.test(data.referencia)) data.referencia = '';
  const now = Date.now();
  const info = (await db.run('INSERT INTO requests (guild_id, user_id, type, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', interaction.guildId, interaction.user.id, type, JSON.stringify(data), now, now));
  const r = await getRequest(info.lastId);
  const msg = await channel.send({ embeds: [requestEmbed(cfg, r)], components: requestButtons(r) });
  (await db.run('UPDATE requests SET channel_id = ?, message_id = ? WHERE id = ?', channel.id, msg.id, r.id));
  return reply.success(interaction, `Tu solicitud de ${t.name.toLowerCase()} **#${r.id}** se ha enviado. Te avisaremos por privado de cada cambio. 📬`);
}

async function setRequestStatus(interaction, r, status, note) {
  const cfg = getConfig(interaction.guildId);
  (await db.run('UPDATE requests SET status = ?, reviewed_by = ?, review_note = COALESCE(?, review_note), updated_at = ? WHERE id = ?', status, interaction.user.id, note || null, Date.now(), r.id));
  const updated = await getRequest(r.id);
  const payload = { embeds: [requestEmbed(cfg, updated)], components: requestButtons(updated) };
  if (interaction.isButton()) await interaction.update(payload);
  else {
    const ch = await getTextChannel(interaction.guild, r.channel_id);
    const msg = ch ? await ch.messages.fetch(r.message_id).catch(() => null) : null;
    if (msg) await msg.edit(payload).catch(() => {});
    await reply.success(interaction, `Solicitud #${r.id} actualizada.`);
  }
  if (cfg.requests.dmUser) {
    const user = await interaction.client.users.fetch(r.user_id).catch(() => null);
    const [label, color] = REQ_STATUS[status];
    if (user) await dm(user, { embeds: [makeEmbed(cfg, { title: `${REQ_TYPES[r.type].emoji} Tu solicitud #${r.id} ha cambiado`, description: `**${REQ_TYPES[r.type].name}:** ${updated.data.nombre}\n**Nuevo estado:** ${label}${note ? `\n**Nota:** ${note}` : ''}`, color })] });
  }
}

async function handleRequest(interaction, action, args) {
  if (action === 'modal') return submitRequest(interaction, args[0]);
  const cfg = getConfig(interaction.guildId);
  const id = Number(args[0]);
  const r = await getRequest(id);
  if (!r || r.guild_id !== interaction.guildId) return reply.error(interaction, 'No se encontró la solicitud.');
  if (!canUse(interaction.member, cfg, cfg.requests.reviewRoles, 'staff')) return reply.error(interaction, 'No tienes permiso para gestionar solicitudes.');
  if (['completada', 'rechazada'].includes(r.status)) return reply.info(interaction, 'Esta solicitud ya está cerrada.');
  if (['aceptada', 'proceso', 'completada'].includes(action)) return setRequestStatus(interaction, r, action);
  if (action === 'rechazar') {
    return interaction.showModal(buildModal(`req:rechazomodal:${id}`, 'Rechazar solicitud', [
      { id: 'reason', label: 'Motivo del rechazo', style: 'paragraph', max: 500 },
    ]));
  }
  if (action === 'rechazomodal') return setRequestStatus(interaction, r, 'rechazada', getModalValue(interaction, 'reason'));
  return null;
}

// ═════════════════════════ DONACIONES ═════════════════════════
function donationsPayload(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.donations;
  const vars = userVars(null, guild, cfg);
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: fill(c.description, vars),
    color: c.color,
    image: c.image,
    thumbnail: guild.iconURL({ size: 256 }),
    fields: c.tiers.map((t) => ({
      name: `${t.emoji || '💎'} ${t.name} — ${t.price}`,
      value: `${t.benefits || '—'}${t.roleId ? `\n🎭 Rol: <@&${t.roleId}>` : ''}`,
      inline: c.tiers.length > 2,
    })),
  });
  return { embeds: [embed], components: c.paymentLink ? [row(linkButton(c.paymentLink, c.paymentLabel || 'Donar', '💳'))] : [] };
}

/** Imagen decorada del panel de donaciones. `over` = valores que se están editando en el panel (vista previa). */
function donationImage(guild, cfg, over = {}) {
  const c = { ...cfg.donations, ...Object.fromEntries(Object.entries(over).filter(([, v]) => v !== undefined)) };
  return donationCard({
    serverName: cfg.general?.serverName || guild.name,
    logoUrl: cfg.general?.logoUrl || guild.iconURL?.({ extension: 'png', size: 256 }) || null,
    accent: c.cardColor,
    christmas: c.christmas !== false,
    titleStyle: c.titleStyle,
    subtitle: c.cardSubtitle,
    perks: String(c.cardPerks || '').split('\n'),
    button: c.cardButton,
    background: c.cardBackground || null,
  });
}

async function publishDonations(guild, channelId) {
  const cfg = getConfig(guild.id);
  const c = cfg.donations;
  const channel = await getTextChannel(guild, channelId || c.channel);
  if (!channel) throw new Error('No hay canal de donaciones configurado.');
  const payload = donationsPayload(guild);
  if (!c.image && c.autoImage !== false) {
    const buf = await donationImage(guild, cfg).catch((e) => { console.error('[donaciones] imagen', e.message); return null; });
    if (buf) {
      const stored = await storeImage(guild.id, buf).catch(() => null);
      if (stored?.url) {
        payload.embeds[0].setImage(stored.url);
        await channel.send(payload);
      } else {
        payload.embeds[0].setImage('attachment://donaciones.png');
        await channel.send({ ...payload, files: [new AttachmentBuilder(buf, { name: 'donaciones.png' })] });
      }
      return channel;
    }
  }
  await channel.send(await withBanner(guild, payload, { kind: 'donations', subtitle: 'Gracias por apoyar al servidor' }));
  return channel;
}

async function addDonor({ guild, moderator, member, tierKey, amount, note }) {
  const cfg = getConfig(guild.id);
  const c = cfg.donations;
  const tier = c.tiers.find((t) => t.key === tierKey);
  if (!tier) throw new Error('Ese nivel de donación no existe.');
  const warnings = [];
  if (tier.roleId) {
    if (botCanManageRole(guild, tier.roleId)) await member.roles.add(tier.roleId, `Donador ${tier.name}`);
    else warnings.push('No pude dar el rol del nivel (revisa la jerarquía de roles).');
  }
  (await db.run('INSERT INTO donors (guild_id, user_id, tier_key, tier_name, amount, note, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', guild.id, member.id, tier.key, tier.name, amount || null, note || null, moderator.id, Date.now()));
  const vars = { ...userVars(member, guild, cfg), tier: `${tier.emoji || ''} ${tier.name}`.trim() };
  const thanks = makeEmbed(cfg, { title: '💖 ¡Nueva donación!', description: fill(c.thanksMessage, vars), color: c.color, thumbnail: member.displayAvatarURL({ size: 256 }) });
  const ch = await getTextChannel(guild, c.announceChannel);
  if (ch) await ch.send({ content: `<@${member.id}>`, embeds: [thanks], allowedMentions: { users: [member.id] } });
  await dm(member.user, { embeds: [thanks] });
  await sendLog(guild, null, { embeds: [makeEmbed(cfg, { title: '💎 Donador añadido', color: c.color, fields: [{ name: 'Usuario', value: `<@${member.id}>`, inline: true }, { name: 'Nivel', value: tier.name, inline: true }, { name: 'Por', value: `<@${moderator.id}>`, inline: true }, ...(amount ? [{ name: 'Cantidad', value: amount, inline: true }] : []), ...(note ? [{ name: 'Nota', value: note }] : [])] })] });
  return { tier, warnings };
}

async function removeDonor({ guild, member, tierKey }) {
  const cfg = getConfig(guild.id);
  const rows = (await db.all(`SELECT * FROM donors WHERE guild_id = ? AND user_id = ? AND active = 1 ${tierKey ? 'AND tier_key = ?' : ''}`, ...(tierKey ? [guild.id, member.id, tierKey] : [guild.id, member.id])));
  if (!rows.length) throw new Error('Ese usuario no tiene donaciones activas.');
  for (const r of rows) {
    const tier = cfg.donations.tiers.find((t) => t.key === r.tier_key);
    if (tier?.roleId && botCanManageRole(guild, tier.roleId)) await member.roles.remove(tier.roleId, 'Donación retirada').catch(() => {});
  }
  (await db.run(`UPDATE donors SET active = 0 WHERE guild_id = ? AND user_id = ? ${tierKey ? 'AND tier_key = ?' : ''}`, ...(tierKey ? [guild.id, member.id, tierKey] : [guild.id, member.id])));
  return rows.length;
}

async function listDonors(guildId) {
  return (await db.all('SELECT * FROM donors WHERE guild_id = ? AND active = 1 ORDER BY created_at DESC', guildId));
}

// ═════════════════════════ HORARIOS ═════════════════════════
function schedulePayload(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.schedule;
  const vars = userVars(null, guild, cfg);
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: `${fill(c.description, vars)}\n\n${DAYS.map((d) => `**${DAY_LABELS[d]}**\n> 🕒 ${c[d] || 'Cerrado'}`).join('\n')}\n\n🌍 *${c.timezoneLabel}*${c.notes ? `\n\n${fill(c.notes, vars)}` : ''}`,
    color: c.color,
    image: c.image,
    thumbnail: guild.iconURL({ size: 256 }),
  });
  return { embeds: [embed] };
}

async function publishSchedule(guild, channelId) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, channelId || cfg.schedule.channel);
  if (!channel) throw new Error('No hay canal de horarios configurado.');
  await channel.send(await withBanner(guild, schedulePayload(guild), { kind: 'schedule', subtitle: 'Consulta cuándo está abierto el servidor' }));
  return channel;
}

module.exports = {
  createRoleRequest, giveOrTakeRole,
  REQ_TYPES, requestModal, getRequest,
  donationsPayload, donationImage, publishDonations, addDonor, removeDonor, listDonors,
  schedulePayload, publishSchedule,
  components: { rolereq: handleRoleRequest, req: handleRequest },
};
