/**
 * Cumpleaños (gratis): cada miembro guarda su día y, cuando llega, el bot lo felicita en el canal
 * elegido con una imagen y le da un rol especial solo durante ese día (en la hora del servidor).
 */
const { AttachmentBuilder } = require('discord.js');
const db = require('../../database');
const { getConfig, loadConfig } = require('../../config');
const { makeEmbed, fill, userVars } = require('../utils/embeds');
const { getTextChannel } = require('../utils/helpers');
const { botCanManageRole } = require('../utils/permissions');
const { birthdayCard } = require('../utils/birthdayCard');

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (month, year = 2000) => [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
const pad = (n) => String(n).padStart(2, '0');

/** Fecha y hora de ahora en la zona horaria del servidor: { y, m, d, h, key: 'AAAA-MM-DD' }. */
function localNow(tz, now = new Date()) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  }
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  const y = get('year'); const m = get('month'); const d = get('day'); const h = get('hour') % 24;
  return { y, m, d, h, key: `${y}-${pad(m)}-${pad(d)}` };
}

/** Comprueba la fecha. Devuelve un mensaje de error o null si es válida. */
function validate(day, month, year, nowYear = new Date().getUTCFullYear()) {
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'El mes no es válido.';
  if (!Number.isInteger(day) || day < 1 || day > daysIn(month)) return `${MONTHS[month - 1][0].toUpperCase()}${MONTHS[month - 1].slice(1)} no tiene día ${day}.`;
  if (year != null) {
    if (!Number.isInteger(year) || year < 1900 || year > nowYear) return `El año tiene que estar entre 1900 y ${nowYear}.`;
    if (day > daysIn(month, year)) return `En ${year} febrero no tuvo día 29.`;
  }
  return null;
}

const formatDate = (day, month) => `${day} de ${MONTHS[month - 1]}`;

/** Años que cumple este año (o null si no dejó el año). */
const ageOn = (row, y) => (row?.year ? y - Number(row.year) : null);

async function setBirthday(guildId, userId, day, month, year = null) {
  const err = validate(day, month, year);
  if (err) throw new Error(err);
  await db.run(`INSERT INTO birthdays (guild_id, user_id, day, month, year, created_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (guild_id, user_id) DO UPDATE SET day = excluded.day, month = excluded.month, year = excluded.year`,
  guildId, userId, day, month, year, Date.now());
  return { day, month, year };
}

async function getBirthday(guildId, userId) {
  const r = await db.get('SELECT day, month, year FROM birthdays WHERE guild_id = ? AND user_id = ?', guildId, userId);
  return r ? { day: Number(r.day), month: Number(r.month), year: r.year == null ? null : Number(r.year) } : null;
}

async function removeBirthday(guildId, userId) {
  const r = await db.run('DELETE FROM birthdays WHERE guild_id = ? AND user_id = ?', guildId, userId);
  return r.changes > 0;
}

/** Próximos cumpleaños desde hoy (hora del servidor): [{ userId, day, month, inDays }]. */
async function upcoming(guildId, tz, limit = 10, now = new Date()) {
  const t = localNow(tz, now);
  const rows = await db.all('SELECT user_id, day, month FROM birthdays WHERE guild_id = ?', guildId);
  const today = Date.UTC(t.y, t.m - 1, t.d);
  const next = (day, month) => {
    for (let y = t.y; y <= t.y + 4; y++) {
      // Quien nació el 29 de febrero lo celebra el 28 los años que no son bisiestos
      const d = month === 2 && day === 29 && !isLeap(y) ? 28 : day;
      const at = Date.UTC(y, month - 1, d);
      if (at >= today) return Math.round((at - today) / 86_400_000);
    }
    return 9999;
  };
  return rows
    .map((r) => ({ userId: r.user_id, day: Number(r.day), month: Number(r.month), inDays: next(Number(r.day), Number(r.month)) }))
    .sort((a, b) => a.inDays - b.inDays || a.month - b.month || a.day - b.day)
    .slice(0, limit);
}

/** Cumpleaños de hoy en un servidor (con el 29 de febrero el 28 si el año no es bisiesto). */
async function todays(guildId, t) {
  const rows = await db.all('SELECT user_id, day, month, year FROM birthdays WHERE guild_id = ? AND month = ? AND day = ?', guildId, t.m, t.d);
  if (t.m === 2 && t.d === 28 && !isLeap(t.y)) {
    rows.push(...await db.all('SELECT user_id, day, month, year FROM birthdays WHERE guild_id = ? AND month = 2 AND day = 29', guildId));
  }
  return rows;
}

/** El mensaje de felicitación (embed con la imagen generada). */
async function buildMessage(member, row, { year = new Date().getUTCFullYear(), test = false } = {}) {
  const guild = member.guild;
  const cfg = getConfig(guild.id);
  const c = cfg.birthdays;
  const user = member.user || member;
  const age = c.showAge !== false ? ageOn(row, year) : null;
  const vars = { ...userVars(member, guild, cfg), age: age ? String(age) : '' };
  const files = [];
  let image = null;
  if (c.card !== false) {
    const buf = await birthdayCard({
      avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
      name: vars['user.name'],
      age,
      title: c.cardTitle ? fill(c.cardTitle, vars) : undefined,
      accent: c.color,
      background: c.cardBackground || null,
      serverName: cfg.general?.serverName || guild.name,
      serverIcon: cfg.general?.logoUrl || guild.iconURL?.({ extension: 'png', size: 256 }),
      userId: user.id,
    }).catch((e) => { console.error('[cumpleaños] imagen', e?.message || e); return null; });
    if (buf) {
      files.push(new AttachmentBuilder(buf, { name: 'cumpleanos.jpg' }));
      image = 'attachment://cumpleanos.jpg';
    }
  }
  // Sin edad, «cumple {age} años» no tiene sentido: se quita la frase entera
  let text = c.message || '';
  if (!age) text = text.replace(/[^\n.!¡]*\{age\}[^\n.!]*[.!]?/g, '').replace(/\n{3,}/g, '\n\n').trim();
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: fill(text, vars) || `🎉 ¡Feliz cumpleaños, <@${user.id}>!`,
    color: c.color,
    image,
  });
  const mention = c.mention !== false ? `<@${user.id}>` : '';
  const content = `${test ? '🧪 **Prueba** ' : ''}${mention}`.trim() || undefined;
  return { content, embeds: [embed], files, allowedMentions: { users: [user.id] } };
}

async function canUseRole(guild, roleId) {
  if (!roleId) return false;
  if (!guild.roles.cache.has(roleId)) await guild.roles.fetch().catch(() => {});
  if (!guild.members.me) await guild.members.fetchMe?.().catch(() => {});
  return botCanManageRole(guild, roleId);
}

/** Quita el rol de cumpleaños a quien lo tenía de un día que ya no es hoy. */
async function clearOldRoles(guild, roleId, todayKey) {
  const key = `bday:role:${guild.id}`;
  const held = await db.kvGet(key);
  if (!held || held.date === todayKey) return held;
  const role = held.role || roleId;
  if (role && await canUseRole(guild, role)) {
    for (const uid of held.users || []) {
      const m = await guild.members.fetch(uid).catch(() => null);
      if (m) await m.roles.remove(role, 'Terminó su día de cumpleaños').catch((e) => console.error('[cumpleaños] quitar rol', e?.message));
    }
  }
  await db.kvDel(key);
  return null;
}

/** Felicita a quien cumpla hoy en un servidor (una sola vez al año por persona). */
async function processGuild(guild, cfg, now = new Date()) {
  const c = cfg.birthdays || {};
  const t = localNow(cfg.general?.timezone, now);
  const held = await clearOldRoles(guild, c.role, t.key);
  if (!c.enabled || (!c.channel && !c.role)) return 0;
  const hour = Math.min(23, Math.max(0, Number(c.hour ?? 9) || 0));
  if (t.h < hour) return 0;
  const rows = await todays(guild.id, t);
  if (!rows.length || await require('./memberLimit').paused(guild.id)) return 0;
  const channel = c.channel ? await getTextChannel(guild, c.channel) : null;
  const roleOk = await canUseRole(guild, c.role);
  const given = new Set(held?.users || []);
  let sent = 0;
  for (const row of rows) {
    if (!(await db.lock(`bday:${guild.id}:${row.user_id}:${t.y}`, 3 * 86_400_000))) continue;
    const member = await guild.members.fetch(row.user_id).catch(() => null);
    if (!member) continue; // ya no está en el servidor
    if (channel) {
      try {
        await channel.send(await buildMessage(member, row, { year: t.y }));
        sent++;
      } catch (e) { console.error('[cumpleaños] mensaje', e?.message || e); }
    }
    if (roleOk) {
      const ok = await member.roles.add(c.role, '¡Hoy es su cumpleaños!').then(() => true).catch((e) => { console.error('[cumpleaños] rol', e?.message); return false; });
      if (ok) given.add(member.id);
    }
  }
  if (given.size) await db.kvSet(`bday:role:${guild.id}`, { date: t.key, role: c.role, users: [...given] }, 3 * 86_400_000);
  return sent;
}

/** Tarea programada: recorre los servidores que tienen algún cumpleaños guardado. */
async function processBirthdays(client, now = new Date()) {
  const guilds = await db.all('SELECT DISTINCT guild_id FROM birthdays');
  let total = 0;
  for (const { guild_id: gid } of guilds) {
    try {
      const guild = client.guilds.cache.get(gid) || await client.guilds.fetch(gid).catch(() => null);
      if (!guild) continue;
      const cfg = await loadConfig(gid, 60_000);
      total += await processGuild(guild, cfg, now);
    } catch (e) {
      console.error('[cumpleaños]', gid, e?.message || e);
    }
  }
  return total;
}

/** Envía una felicitación de prueba al canal configurado. */
async function sendTest(guild, member) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, cfg.birthdays.channel);
  if (!channel) throw new Error('No hay canal de cumpleaños configurado o el bot no puede verlo.');
  const t = localNow(cfg.general?.timezone);
  const row = (await getBirthday(guild.id, member.id)) || { day: t.d, month: t.m, year: t.y - 18 };
  await channel.send(await buildMessage(member, row, { year: t.y, test: true }));
  return channel;
}

/** Imagen de ejemplo para la vista previa del panel. */
async function previewImage(guild, cfg, over = {}, viewer = null) {
  const c = { ...cfg.birthdays, ...Object.fromEntries(Object.entries(over).filter(([, v]) => v !== undefined)) };
  return birthdayCard({
    avatarUrl: viewer?.avatarUrl || null,
    name: viewer?.name || 'Tu nombre',
    age: c.showAge !== false ? 18 : null,
    title: c.cardTitle || undefined,
    accent: c.color,
    background: c.cardBackground || null,
    serverName: cfg.general?.serverName || guild.name,
    serverIcon: cfg.general?.logoUrl || guild.iconURL?.({ extension: 'png', size: 256 }),
    userId: viewer?.id || 'preview',
  });
}

module.exports = {
  MONTHS, isLeap, daysIn, validate, formatDate, localNow,
  setBirthday, getBirthday, removeBirthday, upcoming, todays,
  buildMessage, processGuild, processBirthdays, sendTest, previewImage,
};
