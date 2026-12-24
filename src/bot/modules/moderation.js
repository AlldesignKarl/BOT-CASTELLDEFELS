/** Sanciones, baneos y blacklist. */
const db = require('../../database');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars } = require('../utils/embeds');
const { fetchGuild, fetchAllMembers } = require('../utils/guilds');
const { sendLog, getTextChannel, dm } = require('../utils/helpers');
const { botCanManageRole, isAdmin, hasAnyRole, canUse } = require('../utils/permissions');
const { formatDuration, ts } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');

const MAX_TIMEOUT = 28 * 86_400_000;

// ───────────────────────── SANCIONES ─────────────────────────
function getType(cfg, key) {
  return cfg.sanctions.types.find((t) => t.key === key) || null;
}

/** ¿Puede este miembro aplicar/retirar sanciones de este tipo? */
function canSanction(member, cfg, type) {
  if (!canUse(member, cfg, cfg.sanctions.allowedRoles, 'staff')) return false;
  if (type?.category === 'administrativa') {
    if (member.guild.ownerId === member.id || hasAnyRole(member, cfg.general.fundacionRoles)) return true;
    if (cfg.sanctions.adminSanctionRoles.length) return hasAnyRole(member, cfg.sanctions.adminSanctionRoles);
    return isAdmin(member, cfg);
  }
  return true;
}

async function getSanction(guildId, id) {
  return (await db.get('SELECT * FROM sanctions WHERE guild_id = ? AND id = ?', guildId, id)) || null;
}

async function listSanctions(guildId, userId, { onlyActive = false, limit = 25 } = {}) {
  return (await db.all(`SELECT * FROM sanctions WHERE guild_id = ? AND user_id = ? ${onlyActive ? 'AND active = 1' : ''} ORDER BY id DESC LIMIT ?`, guildId, userId, limit));
}

async function countSanctions(guildId, userId) {
  return (await db.get('SELECT COUNT(*) AS total, SUM(active) AS active FROM sanctions WHERE guild_id = ? AND user_id = ?', guildId, userId));
}

function sanctionEmbed(cfg, s, { title, forUser = false } = {}) {
  const type = getType(cfg, s.type);
  const emoji = s.type === 'ban' ? '⛔' : type?.emoji || '⚠️';
  const fields = [
    { name: '👤 Usuario', value: `<@${s.user_id}>`, inline: true },
    { name: '🛡️ Staff', value: `<@${s.moderator_id}>`, inline: true },
    { name: '🏷️ Tipo', value: `${emoji} ${s.type_name}${s.category === 'administrativa' ? ' · *Administrativa*' : ''}`, inline: true },
    { name: '📝 Motivo', value: `> ${String(s.reason || 'Sin motivo').slice(0, 990).replace(/\n/g, '\n> ')}` },
    { name: '⏱️ Duración', value: s.duration_ms ? `${formatDuration(s.duration_ms)}\nTermina ${ts(s.expires_at, 'R')}` : 'Permanente', inline: true },
    { name: '📌 Estado', value: s.active ? '🟢 Activa' : `⚪ Retirada${s.removed_reason ? `\n*${s.removed_reason}*` : ''}`, inline: true },
    { name: '📅 Fecha', value: ts(s.created_at, 'R'), inline: true },
  ];
  if (forUser) fields.splice(1, 1);
  const embed = makeEmbed(cfg, {
    title: title || `${emoji} Sanción #${s.id}`,
    color: s.type === 'ban' ? cfg.bans.color : type?.color || '#F59E0B',
    fields,
    footer: forUser ? undefined : `ID de la persona: ${s.user_id}`,
    timestamp: Number(s.created_at) || undefined,
  });
  if (s.evidence) {
    if (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(s.evidence)) embed.setImage(s.evidence);
    embed.addFields({ name: '📎 Pruebas', value: s.evidence.slice(0, 1000) });
  }
  return embed;
}

/** Fecha y hora completas en la zona del servidor: «20/12/2026, 15:54:22». */
function fullDate(ms, tz = 'Europe/Madrid') {
  try {
    return new Intl.DateTimeFormat('es-ES', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(Number(ms)));
  } catch {
    return new Date(Number(ms)).toLocaleString('es-ES');
  }
}

/**
 * Aviso público de una sanción (para el canal público): quién, tipo, motivo, notas, si se puede apelar,
 * quién la puso y cuándo. Sin menciones, para no molestar a nadie.
 */
function publicSanctionEmbed(guild, cfg, s, { userName, staffName, avatar } = {}) {
  const c = cfg.sanctions;
  const type = getType(cfg, s.type);
  const isBan = s.type === 'ban';
  const typeName = s.type_name || type?.name || 'Sanción';
  const server = cfg.general.serverName || guild?.name || '';
  const color = isBan ? cfg.bans.color : type?.color || '#EF4444';
  const logo = cfg.general.logoUrl || guild?.iconURL?.({ extension: 'png', size: 128 }) || undefined;
  const arrow = c.publicArrow || '➜';
  const notes = [];
  if (s.duration_ms) notes.push(`Duración: ${formatDuration(s.duration_ms)} (termina ${ts(s.expires_at, 'R')})`);
  if (s.evidence) notes.push(`Pruebas: ${String(s.evidence).slice(0, 500)}`);
  const appealable = isBan ? !!c.publicBanAppealable : s.category !== 'administrativa';
  const auto = s.category === 'automatica';
  const typeEmoji = isBan ? '⛔' : auto ? '🛡️' : type?.emoji || '⚠️';
  const fields = [
    { name: `${arrow} 📋 Tipo`, value: `${typeEmoji} ${typeName}`, inline: true },
    { name: `${arrow} 🆔 Caso`, value: `\`#${s.id}\``, inline: true },
    { name: `${arrow} 📝 Motivo`, value: String(s.reason || 'Sin motivo').slice(0, 1024) },
    { name: `${arrow} 🗒️ Notas`, value: notes.length ? notes.join('\n').slice(0, 1024) : 'N/A' },
    { name: `${arrow} ⚖️ Apelable`, value: appealable ? '✅ Sí' : '❌ No', inline: true },
  ];
  if (c.publicShowStaff !== false) fields.push({ name: `${arrow} 👮 Staff`, value: staffName || `<@${s.moderator_id}>`, inline: true });
  fields.push({ name: `${arrow} 📅 Fecha`, value: fullDate(s.created_at, cfg.general.timezone), inline: true });
  const title = fill(c.publicTitle || 'Nueva sanción — {server}', { server });
  return {
    author: { name: title.slice(0, 256), icon_url: logo },
    description: `${require('../utils/secStyle').terminal([[isBan ? 'rojo' : auto ? 'rojo' : 'amarillo', `█▓▒░ ${isBan ? 'BANEO' : auto ? 'SANCIÓN AUTOMÁTICA' : 'SANCIÓN'} REGISTRADA · CASO #${s.id} ░▒▓█`]])}\n${isBan ? '🔨' : auto ? '🤖' : '📢'} **${userName || `<@${s.user_id}>`}** ha recibido ${isBan ? 'un **baneo**' : `una **${typeName.toLowerCase()}**`} por parte ${auto ? 'del sistema de seguridad' : 'del staff'}.`,
    thumbnail: avatar ? { url: avatar } : undefined,
    footer: { text: `🛡️ ${require('../../brand').name} Security · Registro público de sanciones` },
    color: 0x010101,
    fields,
    timestamp: new Date(Number(s.created_at)).toISOString(),
  };
}

/** Animación del logo, si es la imagen elegida para las sanciones: { url, file?, rest? }. */
function sanctionAnimation(cfg) {
  if (cfg.sanctions?.imageStyle === 'aviso') return null;
  const welcome = require('./welcome');
  const anim = welcome.animationImage();
  return anim?.file ? { ...anim, rest: { name: 'astrix.gif', data: welcome.glitchGif() } } : anim;
}

/** Imagen del aviso público: la animación o la de ASTRIX Security (baneo, sanción automática o sanción del staff). */
async function publicBanner(cfg, s) {
  const anim = sanctionAnimation(cfg);
  if (anim) return anim;
  const { securityAttachment } = require('../utils/securityCard');
  if (s.type === 'ban') return securityAttachment('ban', { sub: s.type_name || 'Expulsado del servidor', accent: /^#[0-9a-f]{6}$/i.test(cfg.bans.color || '') ? cfg.bans.color : undefined });
  if (s.category === 'automatica') return securityAttachment('autoSanction', { sub: s.type_name || 'Aplicada por el sistema de seguridad' });
  const color = getType(cfg, s.type)?.color;
  return securityAttachment('sanction', { sub: s.type_name || 'Sanción', accent: /^#[0-9a-f]{6}$/i.test(color || '') ? color : undefined });
}

/** Publica el aviso en el canal público de sanciones (si hay uno configurado). */
async function postPublic(guild, cfg, record, { user, moderator }) {
  if (!cfg.sanctions.publicChannel) return false;
  const ch = await getTextChannel(guild, cfg.sanctions.publicChannel);
  if (!ch) return false;
  const name = (u) => (u ? (u.globalName && u.globalName !== u.username ? `${u.globalName} (${u.username})` : u.username) : null);
  const avatar = user?.displayAvatarURL?.({ extension: 'png', size: 128 }) || null;
  const embed = publicSanctionEmbed(guild, cfg, record, { userName: name(user), staffName: name(moderator), avatar });
  const banner = await publicBanner(cfg, record);
  if (banner) embed.image = { url: banner.url };
  await require('../utils/emojis').ensure(guild.client);
  require('../utils/emojis').swap(embed);
  return ch.send({ embeds: [embed], files: banner?.file ? [banner.file] : [], allowedMentions: { parse: [] } }).then(() => true).catch(() => false);
}

const AUTO_KINDS = {
  ban: { type: 'ban', name: 'Baneo permanente', action: 'ban', active: 1 },
  softban: { type: 'auto', name: 'Expulsión (softban)', action: 'kick', active: 0 },
  kick: { type: 'auto', name: 'Expulsión', action: 'kick', active: 0 },
  timeout: { type: 'auto', name: 'Aislamiento', action: 'timeout', active: 1 },
};

/**
 * Registra una sanción puesta por el propio bot (canal trampa, escudo antirraid…) en el historial
 * y la publica en el canal público de sanciones. Funciona solo con REST (sin servidor cargado).
 */
async function recordAuto(client, gid, cfg, { userId, userName, avatar, kind, reason, durationMs = 0, by, guild = null }) {
  const k = AUTO_KINDS[kind];
  if (!k || !userId) return null;
  try {
    const now = Date.now();
    const botId = client.user?.id || 'bot';
    const info = await db.run(`INSERT INTO sanctions (guild_id, user_id, moderator_id, type, type_name, category, action, reason, duration_ms, expires_at, active, created_at)
      VALUES (?, ?, ?, ?, ?, 'automatica', ?, ?, ?, ?, ?, ?) RETURNING id`, gid, userId, botId, k.type, k.name, k.action, String(reason).slice(0, 1000),
    durationMs || null, durationMs ? now + durationMs : null, k.active, now);
    const record = await getSanction(gid, info.lastId);
    const showPublic = cfg.sanctions?.publicChannel && (k.type !== 'ban' || cfg.bans?.publicBans !== false);
    if (record && showPublic) {
      const brand = require('../../brand');
      const embed = publicSanctionEmbed(guild, cfg, record, { userName, avatar, staffName: by || `🤖 ${brand.name} (automático)` });
      const banner = await publicBanner(cfg, record);
      if (banner) embed.image = { url: banner.url };
      await require('../utils/emojis').ensure(client);
      require('../utils/emojis').swap(embed);
      await client.rest.post(require('discord.js').Routes.channelMessages(cfg.sanctions.publicChannel), { body: { embeds: [embed], allowed_mentions: { parse: [] } }, files: banner?.rest ? [banner.rest] : undefined }).catch(() => {});
    }
    return record;
  } catch (err) {
    console.error('[sanciones] automática', err?.message);
    return null;
  }
}

/** Lo mismo para un ataque en masa: todas al historial de una vez y un solo aviso público. */
async function recordMany(client, gid, cfg, { users, kind, reason, durationMs = 0, guild = null }) {
  const k = AUTO_KINDS[kind];
  if (!k || !users.length) return 0;
  try {
    const now = Date.now();
    const botId = client.user?.id || 'bot';
    for (let i = 0; i < users.length; i += 200) {
      const part = users.slice(i, i + 200);
      await db.run(`INSERT INTO sanctions (guild_id, user_id, moderator_id, type, type_name, category, action, reason, duration_ms, expires_at, active, created_at)
        VALUES ${part.map(() => "(?, ?, ?, ?, ?, 'automatica', ?, ?, ?, ?, ?, ?)").join(', ')}`,
      ...part.flatMap((uid) => [gid, uid, botId, k.type, k.name, k.action, reason, durationMs || null, durationMs ? now + durationMs : null, k.active, now]));
    }
    if (cfg.sanctions?.publicChannel && (k.type !== 'ban' || cfg.bans?.publicBans !== false)) {
      const brand = require('../../brand');
      const emojis = require('../utils/emojis');
      const banner = await publicBanner(cfg, { type: k.type, type_name: k.name, action: k.action, guild_id: gid });
      const embed = {
        title: `⛔ ${users.length} sanciones automáticas`, color: 0xED4245,
        description: `**${cfg.general.serverName || guild?.name || 'El servidor'}** ha frenado un ataque en masa.`,
        fields: [{ name: '⚖️ Sanción', value: k.name, inline: true }, { name: '👥 Personas', value: String(users.length), inline: true }, { name: '📝 Motivo', value: reason }],
        footer: { text: `🤖 ${brand.name} (automático)` }, timestamp: new Date(now).toISOString(),
      };
      if (banner) embed.image = { url: banner.url };
      await emojis.ensure(client);
      emojis.swap(embed);
      await client.rest.post(require('discord.js').Routes.channelMessages(cfg.sanctions.publicChannel), { body: { embeds: [embed], allowed_mentions: { parse: [] } }, files: banner?.rest ? [banner.rest] : undefined });
    }
  } catch (err) { console.error('[sanciones] en masa', err?.message); }
  return users.length;
}

/**
 * Aplica una sanción. Devuelve { record, warnings }.
 * target: { user, member }
 */
async function applySanction({ guild, moderator, target, type, reason, durationMs, evidence, dmUser }) {
  const cfg = getConfig(guild.id);
  const warnings = [];
  let duration = durationMs || 0;
  const member = target.member;

  if (type.action === 'timeout') {
    if (!member) throw new Error('El usuario no está en el servidor: no se puede aislar.');
    if (!duration) duration = 3_600_000;
    if (duration > MAX_TIMEOUT) duration = MAX_TIMEOUT;
    if (!member.moderatable) throw new Error('No puedo aislar a este usuario (tiene un rol superior al mío o es administrador).');
  }
  if (type.action === 'kick') {
    if (!member) throw new Error('El usuario no está en el servidor: no se puede expulsar.');
    if (!member.kickable) throw new Error('No puedo expulsar a este usuario (tiene un rol superior al mío).');
    duration = 0;
  }
  if (type.action === 'role') {
    if (!type.roleId) warnings.push('Este tipo de sanción no tiene rol configurado en el panel: solo se ha registrado.');
    else if (!botCanManageRole(guild, type.roleId)) warnings.push('No puedo dar el rol de sanción (mi rol debe estar por encima).');
  }

  const now = Date.now();
  const info = (await db.run(`INSERT INTO sanctions (guild_id, user_id, moderator_id, type, type_name, category, action, role_id, reason, evidence, duration_ms, expires_at, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, guild.id, target.user.id, moderator.id, type.key, type.name, type.category || 'normal', type.action, type.roleId || null,
    reason, evidence || null, duration || null, duration ? now + duration : null, type.action === 'kick' ? 0 : 1, now,));
  const record = await getSanction(guild.id, info.lastId);

  // Aviso por privado (antes de expulsar)
  if (dmUser ?? cfg.sanctions.dmUser) {
    const e = sanctionEmbed(cfg, record, { title: `${type.emoji || '⚠️'} Has recibido una sanción en ${guild.name}`, forUser: true });
    if (cfg.sanctions.appealText) e.addFields({ name: '⚖️ Apelación', value: cfg.sanctions.appealText });
    const ok = await dm(target.user, { embeds: [e] });
    if (!ok) warnings.push('No se pudo avisar al usuario por privado (los tiene cerrados).');
  }

  // Acción
  try {
    if (type.action === 'timeout') await member.timeout(duration, `[#${record.id}] ${reason}`);
    if (type.action === 'kick') await member.kick(`[#${record.id}] ${reason}`);
    if (type.action === 'role' && type.roleId && member && botCanManageRole(guild, type.roleId)) await member.roles.add(type.roleId, `[#${record.id}] ${reason}`);
  } catch (err) {
    warnings.push(`Error al aplicar la acción: ${err.message}`);
  }

  // Registros
  await sendLog(guild, cfg.sanctions.logChannel, { embeds: [sanctionEmbed(cfg, record, { title: `${type.emoji || '⚠️'} Nueva sanción #${record.id}` })] });
  await postPublic(guild, cfg, record, { user: target.user, moderator });
  return { record, warnings };
}

async function revokeSanction(guild, id, moderator, reason = 'Retirada por el staff') {
  const cfg = getConfig(guild.id);
  const s = await getSanction(guild.id, id);
  if (!s) throw new Error('No existe ninguna sanción con ese ID.');
  if (!s.active) throw new Error('Esa sanción ya no está activa.');
  const upd = await db.run('UPDATE sanctions SET active = 0, removed_by = ?, removed_reason = ?, removed_at = ? WHERE id = ? AND active = 1', moderator?.id || 'sistema', reason, Date.now(), s.id);
  if (!upd.changes) throw new Error('Esa sanción ya no está activa.');
  await undoAction(guild, s, reason);
  const updated = await getSanction(guild.id, id);
  await sendLog(guild, s.type === 'ban' ? cfg.bans.logChannel : cfg.sanctions.logChannel, {
    embeds: [sanctionEmbed(cfg, updated, { title: `✅ Sanción #${s.id} retirada` }).addFields({ name: '🛡️ Retirada por', value: moderator ? `<@${moderator.id}>` : 'Sistema (expirada)' })],
  });
  return updated;
}

async function undoAction(guild, s, reason) {
  try {
    if (s.action === 'role' && s.role_id) {
      const member = await guild.members.fetch(s.user_id).catch(() => null);
      // Solo se quita el rol si no tiene otra sanción activa con el mismo rol
      const other = (await db.get('SELECT 1 FROM sanctions WHERE guild_id = ? AND user_id = ? AND role_id = ? AND active = 1 AND id != ?', guild.id, s.user_id, s.role_id, s.id));
      if (member && !other && botCanManageRole(guild, s.role_id)) await member.roles.remove(s.role_id, reason);
    }
    if (s.action === 'timeout') {
      const member = await guild.members.fetch(s.user_id).catch(() => null);
      if (member?.isCommunicationDisabled()) await member.timeout(null, reason);
    }
    if (s.action === 'ban') {
      await guild.members.unban(s.user_id, reason).catch(() => {});
    }
  } catch (err) {
    console.error('[sanciones] undo', err?.message);
  }
}

/** Retira automáticamente las sanciones caducadas. */
async function expireDue(client) {
  const due = (await db.all('SELECT * FROM sanctions WHERE active = 1 AND expires_at IS NOT NULL AND expires_at <= ? LIMIT 50', Date.now()));
  for (const s of due) {
    const guild = await fetchGuild(client, s.guild_id).catch(() => null);
    if (!guild) continue;
    try {
      await revokeSanction(guild, s.id, null, 'Sanción expirada');
    } catch (err) {
      console.error('[sanciones] expirar', err?.message);
    }
  }
}

function sanctionsInfoPayload(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.sanctions;
  const vars = userVars(null, guild, cfg);
  const anim = c.infoImage ? null : sanctionAnimation(cfg);
  return {
    embeds: [makeEmbed(cfg, {
      title: fill(c.infoTitle, vars),
      description: fill(c.infoContent, vars),
      color: c.infoColor,
      image: c.infoImage || anim?.url,
      thumbnail: guild.iconURL({ size: 256 }),
    })],
    files: anim?.file ? [anim.file] : [],
  };
}

async function publishSanctionsInfo(guild, channelId) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, channelId || cfg.sanctions.infoChannel);
  if (!channel) throw new Error('No hay canal de información de sanciones configurado.');
  await channel.send(await withBanner(guild, sanctionsInfoPayload(guild), { kind: 'sanctions', subtitle: 'Conoce las sanciones y cómo se aplican' }));
  return channel;
}

// ───────────────────────── BANEOS ─────────────────────────
async function banUser({ guild, moderator, user, reason, durationMs = 0, deleteDays = 0, dmUser }) {
  const cfg = getConfig(guild.id);
  const warnings = [];
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (member && !member.bannable) throw new Error('No puedo banear a este usuario (tiene un rol superior al mío).');

  const now = Date.now();
  const info = (await db.run(`INSERT INTO sanctions (guild_id, user_id, moderator_id, type, type_name, category, action, reason, duration_ms, expires_at, active, created_at)
    VALUES (?, ?, ?, 'ban', ?, 'administrativa', 'ban', ?, ?, ?, 1, ?) RETURNING id`, guild.id, user.id, moderator.id, durationMs ? 'Baneo temporal' : 'Baneo permanente', reason, durationMs || null, durationMs ? now + durationMs : null, now,));
  const record = await getSanction(guild.id, info.lastId);

  if ((dmUser ?? cfg.bans.dmUser) && member) {
    const e = sanctionEmbed(cfg, record, { title: `⛔ Has sido baneado/a de ${guild.name}`, forUser: true });
    if (cfg.bans.appealText) e.addFields({ name: '⚖️ Apelación', value: cfg.bans.appealText });
    if (!(await dm(user, { embeds: [e] }))) warnings.push('No se pudo avisar por privado.');
  }
  try {
    await guild.members.ban(user.id, { reason: `[#${record.id}] ${moderator.tag || moderator.username}: ${reason}`.slice(0, 500), deleteMessageSeconds: Math.min(7, deleteDays) * 86400 });
  } catch (err) {
    (await db.run('DELETE FROM sanctions WHERE id = ?', record.id));
    throw new Error(`No se pudo banear: ${err.message}`);
  }
  await sendLog(guild, cfg.bans.logChannel || cfg.sanctions.logChannel, { embeds: [sanctionEmbed(cfg, record, { title: `⛔ Baneo #${record.id}` })] });
  if (cfg.bans.publicBans !== false) await postPublic(guild, cfg, record, { user, moderator });
  return { record, warnings };
}

async function unbanUser({ guild, moderator, userId, reason }) {
  const cfg = getConfig(guild.id);
  const ban = await guild.bans.fetch(userId).catch(() => null);
  if (!ban) throw new Error('Ese usuario no está baneado.');
  await guild.members.unban(userId, `${moderator.tag || moderator.username}: ${reason}`.slice(0, 500));
  (await db.run("UPDATE sanctions SET active = 0, removed_by = ?, removed_reason = ?, removed_at = ? WHERE guild_id = ? AND user_id = ? AND type = 'ban' AND active = 1", moderator.id, reason, Date.now(), guild.id, userId));
  await sendLog(guild, cfg.bans.logChannel || cfg.sanctions.logChannel, {
    embeds: [makeEmbed(cfg, {
      title: '✅ Usuario desbaneado',
      color: '#22C55E',
      fields: [
        { name: '👤 Usuario', value: `${ban.user.tag}\n\`${userId}\``, inline: true },
        { name: '🛡️ Staff', value: `<@${moderator.id}>`, inline: true },
        { name: '📝 Motivo', value: reason },
      ],
    })],
  });
  return ban.user;
}

// ───────────────────────── BLACKLIST ─────────────────────────
async function isBlacklisted(guildId, userId) {
  return (await db.get('SELECT * FROM blacklist WHERE guild_id = ? AND user_id = ?', guildId, userId)) || null;
}

async function listBlacklist(guildId) {
  return (await db.all('SELECT * FROM blacklist WHERE guild_id = ? ORDER BY created_at DESC', guildId));
}

async function applyBlacklistAction(member, entry) {
  const cfg = getConfig(member.guild.id);
  const reason = `Blacklist: ${entry.reason}`.slice(0, 500);
  if (cfg.blacklist.action === 'ban' && member.bannable) {
    await dm(member.user, { embeds: [makeEmbed(cfg, { title: `🚫 No puedes acceder a ${member.guild.name}`, description: `Estás en la blacklist del servidor.\n**Motivo:** ${entry.reason}`, color: '#111827' })] });
    await member.ban({ reason });
    return 'baneado';
  }
  if (cfg.blacklist.action === 'kick' && member.kickable) {
    await dm(member.user, { embeds: [makeEmbed(cfg, { title: `🚫 No puedes acceder a ${member.guild.name}`, description: `Estás en la blacklist del servidor.\n**Motivo:** ${entry.reason}`, color: '#111827' })] });
    await member.kick(reason);
    return 'expulsado';
  }
  if (cfg.blacklist.action === 'role' && cfg.blacklist.role && botCanManageRole(member.guild, cfg.blacklist.role)) {
    await member.roles.set([cfg.blacklist.role], reason).catch(() => member.roles.add(cfg.blacklist.role, reason));
    return 'aislado con el rol de blacklist';
  }
  return null;
}

async function addToBlacklist({ guild, moderator, userId, reason }) {
  const cfg = getConfig(guild.id);
  const user = await guild.client.users.fetch(userId).catch(() => null);
  (await db.run(`INSERT INTO blacklist (guild_id, user_id, username, reason, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET reason = excluded.reason, added_by = excluded.added_by, username = excluded.username, created_at = excluded.created_at`, guild.id, userId, user?.tag || null, reason, moderator.id, Date.now()));
  const entry = await isBlacklisted(guild.id, userId);

  let result = null;
  if (cfg.blacklist.applyOnAdd) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (member) result = await applyBlacklistAction(member, entry).catch((e) => `error: ${e.message}`);
    else if (cfg.blacklist.action === 'ban') {
      await guild.members.ban(userId, { reason: `Blacklist: ${reason}`.slice(0, 500) }).then(() => { result = 'baneado (por ID)'; }).catch(() => {});
    }
  }
  await sendLog(guild, cfg.blacklist.logChannel, {
    embeds: [makeEmbed(cfg, {
      title: '🚫 Añadido a la blacklist',
      color: '#111827',
      fields: [
        { name: '👤 Usuario', value: `${user ? user.tag : 'Desconocido'}\n\`${userId}\``, inline: true },
        { name: '🛡️ Staff', value: `<@${moderator.id}>`, inline: true },
        { name: '⚙️ Acción', value: result || 'Solo registrado', inline: true },
        { name: '📝 Motivo', value: reason },
      ],
    })],
  });
  return { entry, user, result };
}

async function removeFromBlacklist({ guild, moderator, userId, unban = false }) {
  const cfg = getConfig(guild.id);
  const entry = await isBlacklisted(guild.id, userId);
  if (!entry) throw new Error('Ese usuario no está en la blacklist.');
  (await db.run('DELETE FROM blacklist WHERE guild_id = ? AND user_id = ?', guild.id, userId));
  let unbanned = false;
  if (unban) unbanned = await guild.members.unban(userId, 'Retirado de la blacklist').then(() => true).catch(() => false);
  await sendLog(guild, cfg.blacklist.logChannel, {
    embeds: [makeEmbed(cfg, {
      title: '✅ Retirado de la blacklist',
      color: '#22C55E',
      fields: [
        { name: '👤 Usuario', value: `${entry.username || 'Desconocido'}\n\`${userId}\``, inline: true },
        { name: '🛡️ Staff', value: `<@${moderator.id}>`, inline: true },
        { name: '🔓 Desbaneado', value: unbanned ? 'Sí' : 'No', inline: true },
      ],
    })],
  });
  return { entry, unbanned };
}

/** Se llama cuando alguien entra. Devuelve true si se ha aplicado la blacklist. */
async function enforceBlacklistOnJoin(member) {
  const cfg = getConfig(member.guild.id);
  if (!cfg.blacklist.enabled) return false;
  const entry = await isBlacklisted(member.guild.id, member.id);
  if (!entry) return false;
  const result = await applyBlacklistAction(member, entry);
  await sendLog(member.guild, cfg.blacklist.logChannel, {
    embeds: [makeEmbed(cfg, {
      title: '🚫 Usuario de la blacklist ha intentado entrar',
      color: '#111827',
      description: `<@${member.id}> (\`${member.user.tag}\` · \`${member.id}\`)\n**Motivo de blacklist:** ${entry.reason}\n**Acción:** ${result || 'ninguna (revisa permisos del bot)'}`,
    })],
  });
  return result === 'baneado' || result === 'expulsado';
}

module.exports = {
  publicSanctionEmbed, postPublic, fullDate, recordAuto, recordMany,
  getType,
  canSanction,
  getSanction,
  listSanctions,
  countSanctions,
  sanctionEmbed,
  applySanction,
  revokeSanction,
  expireDue,
  publishSanctionsInfo,
  sanctionsInfoPayload,
  banUser,
  unbanUser,
  isBlacklisted,
  listBlacklist,
  addToBlacklist,
  removeFromBlacklist,
  enforceBlacklistOnJoin,
};
