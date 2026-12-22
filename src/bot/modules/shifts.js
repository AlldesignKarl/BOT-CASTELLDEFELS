/**
 * Turnos de servicio: la gente «ficha» al entrar y salir de servicio (Policía, Sanitarios, Bomberos...).
 *  - Panel con botones que muestra en directo quién está de servicio.
 *  - Rol «En servicio» mientras dura el turno (opcional, por departamento).
 *  - Pausas, horas de cada persona, ranking y cierre automático si alguien se olvida de salir.
 */
const { ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const db = require('../../database');
const { getConfig, getState, setState } = require('../../config');
const { makeEmbed, reply, truncate } = require('../utils/embeds');
const { getTextChannel, sendLog, button, row } = require('../utils/helpers');
const { canUse, hasAnyRole, botCanManageRole } = require('../utils/permissions');
const { ts } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');
const { bar: progress } = require('../utils/emojis');

const H = 3_600_000;
const PERIODS = { semana: [7, 'los últimos 7 días'], mes: [30, 'los últimos 30 días'], total: [0, 'siempre'] };

/** «3 h 25 min» */
function hm(ms) {
  const m = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}
/** Tiempo trabajado de un turno (sin pausas), hasta `now` si sigue abierto. */
function worked(s, now = Date.now()) {
  const end = s.ended_at ? Number(s.ended_at) : now;
  const pausing = !s.ended_at && s.pause_started ? now - Number(s.pause_started) : 0;
  return Math.max(0, end - Number(s.started_at) - Number(s.paused_ms || 0) - pausing);
}

const departments = (cfg) => (cfg.shifts?.departments || []).filter((d) => d.key && d.name);
const dept = (cfg, key) => departments(cfg).find((d) => d.key === key) || null;
const label = (d) => `${d?.emoji ? `${d.emoji} ` : ''}${d?.name || 'Servicio'}`;

const openShift = (guildId, userId) => db.get('SELECT * FROM shifts WHERE guild_id = ? AND user_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1', guildId, userId);
const openShifts = (guildId) => db.all('SELECT * FROM shifts WHERE guild_id = ? AND ended_at IS NULL ORDER BY started_at ASC', guildId);

function canClockIn(member, cfg, d) {
  if (!d) return false;
  if (Array.isArray(d.roles) && d.roles.length) return hasAnyRole(member, d.roles) || canUse(member, cfg, [], 'admin');
  const general = cfg.shifts.allowedRoles || [];
  return general.length ? hasAnyRole(member, general) || canUse(member, cfg, [], 'admin') : true;
}
const isManager = (member, cfg) => canUse(member, cfg, cfg.shifts.managerRoles, 'staff');

async function dutyRole(guild, d, member, add) {
  if (!d?.dutyRole || !member) return null;
  if (!botCanManageRole(guild, d.dutyRole)) return `No puedo dar el rol <@&${d.dutyRole}>: mi rol tiene que estar por encima.`;
  try {
    if (add) await member.roles.add(d.dutyRole, 'Entra de servicio');
    else await member.roles.remove(d.dutyRole, 'Sale de servicio');
    return null;
  } catch {
    return 'No he podido cambiar el rol de servicio.';
  }
}

// ───────────────────────── Acciones ─────────────────────────
async function start(guild, member, deptKey) {
  const cfg = getConfig(guild.id);
  if (!cfg.shifts.enabled) throw new Error('Los turnos de servicio están desactivados en este servidor.');
  const list = departments(cfg);
  const d = dept(cfg, deptKey) || (list.length === 1 ? list[0] : null);
  if (!d) throw new Error(list.length ? `Elige un departamento: ${list.map(label).join(', ')}.` : 'No hay departamentos configurados. Avisa al staff.');
  if (!canClockIn(member, cfg, d)) throw new Error(`No puedes entrar de servicio en **${label(d)}**: te falta el rol del departamento.`);
  const cur = await openShift(guild.id, member.id);
  if (cur) throw new Error(`Ya estás de servicio en **${label(dept(cfg, cur.dept))}** desde ${ts(cur.started_at, 'R')}. Sal primero.`);
  const now = Date.now();
  const r = await db.run('INSERT INTO shifts (guild_id, user_id, dept, started_at) VALUES (?, ?, ?, ?) RETURNING id', guild.id, member.id, d.key, now);
  const warn = await dutyRole(guild, d, member, true);
  await sendLog(guild, cfg.shifts.logChannel, { embeds: [makeEmbed(cfg, {
    author: { name: member.displayName || member.user?.username, iconURL: member.displayAvatarURL?.({ size: 64 }) },
    title: `🟢 Entra de servicio · ${label(d)}`,
    description: `<@${member.id}> ha entrado de servicio ${ts(now, 'R')}.`,
    color: '#22C55E',
  })] });
  refreshPanelSoon(guild);
  return { id: r.lastId, dept: d, warn };
}

async function togglePause(guild, member) {
  const cfg = getConfig(guild.id);
  const s = await openShift(guild.id, member.id);
  if (!s) throw new Error('No estás de servicio.');
  const now = Date.now();
  if (s.pause_started) {
    await db.run('UPDATE shifts SET paused_ms = paused_ms + ?, pause_started = NULL WHERE id = ?', now - Number(s.pause_started), s.id);
    refreshPanelSoon(guild);
    return { paused: false, dept: dept(cfg, s.dept) };
  }
  await db.run('UPDATE shifts SET pause_started = ? WHERE id = ?', now, s.id);
  refreshPanelSoon(guild);
  return { paused: true, dept: dept(cfg, s.dept) };
}

/** Cierra el turno abierto de alguien. by = quien lo cierra (si no es la propia persona). */
async function end(guild, userId, { by = null, reason = null, auto = false } = {}) {
  const cfg = getConfig(guild.id);
  const s = await openShift(guild.id, userId);
  if (!s) throw new Error(by && by !== userId ? 'Esa persona no está de servicio.' : 'No estás de servicio.');
  const now = Date.now();
  const extraPause = s.pause_started ? now - Number(s.pause_started) : 0;
  const changed = await db.run('UPDATE shifts SET ended_at = ?, paused_ms = paused_ms + ?, pause_started = NULL, closed_by = ?, note = ? WHERE id = ? AND ended_at IS NULL',
    now, extraPause, auto ? 'auto' : (by && by !== userId ? by : null), reason, s.id);
  if (!changed.changes) throw new Error('Ese turno ya estaba cerrado.');
  const closed = { ...s, ended_at: now, paused_ms: Number(s.paused_ms) + extraPause, pause_started: null };
  const d = dept(cfg, s.dept);
  const member = await guild.members.fetch(userId).catch(() => null);
  await dutyRole(guild, d, member, false);
  const total = await hours(guild.id, userId, 'semana');
  await sendLog(guild, cfg.shifts.logChannel, { embeds: [makeEmbed(cfg, {
    author: member ? { name: member.displayName, iconURL: member.displayAvatarURL({ size: 64 }) } : undefined,
    title: `🔴 Sale de servicio · ${label(d)}`,
    color: auto ? '#F59E0B' : '#EF4444',
    fields: [
      { name: '👤 Persona', value: `<@${userId}>`, inline: true },
      { name: '⏱️ Duración', value: hm(worked(closed, now)), inline: true },
      { name: '📅 Esta semana', value: hm(total), inline: true },
      ...(auto ? [{ name: '⚠️ Cierre automático', value: `Llevaba más de ${cfg.shifts.maxHours} h de servicio.` }] : []),
      ...(by && by !== userId && !auto ? [{ name: '🛡️ Cerrado por', value: `<@${by}>${reason ? ` · ${truncate(reason, 300)}` : ''}` }] : []),
    ],
  })] });
  refreshPanelSoon(guild);
  return { shift: closed, worked: worked(closed, now), dept: d, week: total };
}

/** Milisegundos trabajados por una persona en un periodo (semana, mes o total). */
async function hours(guildId, userId, period = 'semana') {
  const days = PERIODS[period]?.[0] ?? 7;
  const since = days ? Date.now() - days * 86_400_000 : 0;
  const rows = await db.all('SELECT * FROM shifts WHERE guild_id = ? AND user_id = ? AND (ended_at IS NULL OR ended_at >= ?)', guildId, userId, since);
  return rows.reduce((sum, s) => sum + Math.max(0, worked(s) - (Number(s.started_at) < since ? since - Number(s.started_at) : 0)), 0);
}

async function ranking(guildId, period = 'semana', limit = 10) {
  const days = PERIODS[period]?.[0] ?? 7;
  const since = days ? Date.now() - days * 86_400_000 : 0;
  const rows = await db.all('SELECT * FROM shifts WHERE guild_id = ? AND (ended_at IS NULL OR ended_at >= ?)', guildId, since);
  const per = new Map();
  for (const s of rows) {
    const ms = Math.max(0, worked(s) - (Number(s.started_at) < since ? since - Number(s.started_at) : 0));
    const cur = per.get(s.user_id) || { userId: s.user_id, ms: 0, shifts: 0 };
    cur.ms += ms;
    cur.shifts += 1;
    per.set(s.user_id, cur);
  }
  return [...per.values()].sort((a, b) => b.ms - a.ms).slice(0, limit);
}

// ───────────────────────── Panel ─────────────────────────
async function panelPayload(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.shifts;
  const list = departments(cfg);
  const open = await openShifts(guild.id);
  const now = Date.now();
  const groups = list.map((d) => {
    const people = open.filter((s) => s.dept === d.key);
    const lines = people.slice(0, 15).map((s) => `> ${s.pause_started ? '⏸️' : '🟢'} <@${s.user_id}> · desde ${ts(s.started_at, 't')} (${hm(worked(s, now))})`);
    if (people.length > 15) lines.push(`> …y ${people.length - 15} más`);
    return `**${label(d)}** · ${people.length}\n${lines.join('\n') || '> *Nadie de servicio*'}`;
  });
  const embed = makeEmbed(cfg, {
    title: c.panelTitle || '⏱️ Control de servicio',
    description: `${c.panelDescription || ''}\n\n${groups.join('\n\n')}\n\n👥 **${open.length}** de servicio ahora · actualizado ${ts(now, 'R')}`.trim(),
    color: c.color,
  });
  const rows = [];
  if (list.length && list.length <= 5) {
    rows.push(row(...list.map((d) => button(`shift:start:${d.key}`, truncate(`Entrar · ${d.name}`, 80), ButtonStyle.Success, d.emoji || '🟢'))));
  } else if (list.length) {
    rows.push(row(new StringSelectMenuBuilder().setCustomId('shift:pick').setPlaceholder('🟢 Entrar de servicio en…')
      .addOptions(list.slice(0, 25).map((d) => ({ label: truncate(d.name, 100), value: d.key, emoji: d.emoji || undefined })))));
  }
  rows.push(row(
    button('shift:pause', 'Pausa / Reanudar', ButtonStyle.Secondary, '⏸️'),
    button('shift:end', 'Salir de servicio', ButtonStyle.Danger, '🔴'),
    button('shift:me', 'Mis horas', ButtonStyle.Primary, '📊'),
  ));
  return { embeds: [embed], components: rows, allowedMentions: { parse: [] } };
}

async function publishPanel(guild, channelId) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, channelId || cfg.shifts.panelChannel);
  if (!channel) throw new Error('No hay canal del panel de servicio configurado o el bot no puede verlo.');
  const msg = await channel.send(await withBanner(guild, await panelPayload(guild), { kind: 'shifts', subtitle: 'Ficha al entrar y al salir', auto: true }));
  await setState(guild.id, 'shiftPanel', { channelId: channel.id, messageId: msg.id });
  return channel;
}

async function refreshPanel(guild) {
  const p = await getState(guild.id, 'shiftPanel').catch(() => null);
  if (!p?.messageId) return;
  const ch = await getTextChannel(guild, p.channelId);
  const msg = ch ? await ch.messages.fetch(p.messageId).catch(() => null) : null;
  if (msg) await msg.edit(keepBanner(msg, await panelPayload(guild))).catch(() => {});
}
// En Vercel la función se congela al responder: el refresco se registra con keepAlive para que termine.
const refreshing = new Map();
function refreshPanelSoon(guild) {
  if (refreshing.has(guild.id)) { refreshing.set(guild.id, true); return; }
  refreshing.set(guild.id, false);
  const job = (async () => {
    try {
      do {
        refreshing.set(guild.id, false);
        await new Promise((r) => { setTimeout(r, 600); });
        await refreshPanel(guild).catch(() => {});
      } while (refreshing.get(guild.id));
    } finally {
      refreshing.delete(guild.id);
    }
  })();
  require('../../web/keepalive')(job);
}

/** Tarea programada: cierra los turnos que pasan del máximo de horas. */
async function processShifts(client) {
  const rows = await db.all('SELECT * FROM shifts WHERE ended_at IS NULL');
  const byGuild = new Map();
  for (const s of rows) byGuild.set(s.guild_id, [...(byGuild.get(s.guild_id) || []), s]);
  for (const [guildId, list] of byGuild) {
    const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) continue;
    const cfg = await require('../../config').loadConfig(guildId, 60_000);
    const max = Number(cfg.shifts?.maxHours) || 0;
    if (!max) continue;
    for (const s of list) {
      if (worked(s) > max * H) await end(guild, s.user_id, { auto: true }).catch(() => {});
    }
  }
}

// ───────────────────────── Botones ─────────────────────────
async function handle(interaction, action, args) {
  const guild = interaction.guild;
  const cfg = getConfig(guild.id);
  try {
    if (action === 'start' || action === 'pick') {
      const key = action === 'pick' ? interaction.values[0] : args[0];
      const r = await start(guild, interaction.member, key);
      return reply.success(interaction, `Has entrado de servicio en **${label(r.dept)}**. ¡Buen turno! 🫡${r.warn ? `\n⚠️ ${r.warn}` : ''}`);
    }
    if (action === 'pause') {
      const r = await togglePause(guild, interaction.member);
      return reply.info(interaction, r.paused ? '⏸️ Turno en **pausa**. El tiempo de pausa no cuenta. Pulsa otra vez para seguir.' : '▶️ Has vuelto al servicio.');
    }
    if (action === 'end') {
      const r = await end(guild, interaction.user.id);
      return reply.success(interaction, `Has salido de servicio de **${label(r.dept)}**.\n⏱️ Turno: **${hm(r.worked)}** · 📅 Esta semana: **${hm(r.week)}**`);
    }
    if (action === 'me') return interaction.reply({ ...await myHoursPayload(guild, interaction.user.id), flags: 64 });
  } catch (err) {
    return reply.error(interaction, err.message);
  }
  return null;
}

async function myHoursPayload(guild, userId, period = 'semana') {
  const cfg = getConfig(guild.id);
  const [week, month, total, cur] = await Promise.all([hours(guild.id, userId, 'semana'), hours(guild.id, userId, 'mes'), hours(guild.id, userId, 'total'), openShift(guild.id, userId)]);
  const goal = Number(cfg.shifts.weeklyGoal) || 0;
  const pct = goal ? Math.min(1, week / (goal * H)) : 0;
  const bar = goal ? `\n\n${progress(pct, 10, pct >= 1 ? 'verde' : 'azul')} **${Math.round(pct * 100)} %** del objetivo semanal (${goal} h)` : '';
  const pos = (await ranking(guild.id, period, 1000)).findIndex((r) => r.userId === userId);
  return {
    embeds: [makeEmbed(cfg, {
      title: '📊 Horas de servicio',
      description: `<@${userId}>${cur ? `\n🟢 De servicio ahora en **${label(dept(cfg, cur.dept))}** · ${hm(worked(cur))}${cur.pause_started ? ' (en pausa)' : ''}` : '\n⚪ Fuera de servicio'}${bar}`,
      color: cfg.shifts.color,
      fields: [
        { name: '📅 Últimos 7 días', value: `**${hm(week)}**`, inline: true },
        { name: '🗓️ Últimos 30 días', value: `**${hm(month)}**`, inline: true },
        { name: '♾️ Total', value: `**${hm(total)}**`, inline: true },
        ...(pos >= 0 ? [{ name: '🏆 Puesto esta semana', value: `#${pos + 1}`, inline: true }] : []),
      ],
    })],
  };
}

async function rankingPayload(guild, period = 'semana') {
  const cfg = getConfig(guild.id);
  const list = await ranking(guild.id, period, 15);
  const medals = ['🥇', '🥈', '🥉'];
  return withBanner(guild, {
    embeds: [makeEmbed(cfg, {
      title: `🏆 Ranking de servicio · ${PERIODS[period]?.[1] || 'los últimos 7 días'}`,
      description: list.length ? list.map((r, i) => `${medals[i] || `**${i + 1}.**`} <@${r.userId}> — **${hm(r.ms)}** · ${r.shifts} ${r.shifts === 1 ? 'turno' : 'turnos'}`).join('\n') : '*Todavía no hay horas registradas.*',
      color: cfg.shifts.color,
    })],
    allowedMentions: { parse: [] },
  }, { kind: 'trophy', title: 'Horas de servicio', subtitle: `Ranking de ${PERIODS[period]?.[1] || 'los últimos 7 días'}`, auto: true });
}

module.exports = {
  start, togglePause, end, hours, ranking, worked, hm, departments, dept, label, openShift, openShifts, isManager,
  panelPayload, publishPanel, refreshPanel, processShifts, myHoursPayload, rankingPayload, PERIODS,
  components: { shift: handle },
};
