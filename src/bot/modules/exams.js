/**
 * Notas de oposiciones: el equipo pone la nota de cada persona (desde el panel o con /nota) y el bot la publica en su
 * canal, en una tarjeta por persona o en una lista. Al aprobar puede dar un rol y a cada uno le llega su nota por privado.
 * Las notas quedan guardadas: se pueden corregir o anular y el mensaje publicado se actualiza solo.
 */
const crypto = require('crypto');
const { AttachmentBuilder, PermissionFlagsBits, Routes } = require('discord.js');
const db = require('../../database');
const { getConfig, setModule, nextCounter } = require('../../config');
const { makeEmbed, fill, truncate, userVars } = require('../utils/embeds');
const { getTextChannel, dm, linkButton, row } = require('../utils/helpers');
const { canUse, isAdmin, botCanManageRole } = require('../utils/permissions');
const { photoMemberCard, withBanner } = require('../utils/premium');

const MAX_PEOPLE = 40; // por envío
const MAX_CARDS = 10; // tarjetas sueltas seguidas en un canal
const GREEN = '#22C55E';
const RED = '#EF4444';
const SNOW = /^\d{16,21}$/;

const examsOf = (cfg) => (cfg.exams.exams || []).filter((e) => e.key);
const examOf = (cfg, key) => examsOf(cfg).find((e) => e.key === key);
const canGrade = (member, cfg) => canUse(member, cfg, cfg.exams.graderRoles, 'staff');
const show = (v) => Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2, useGrouping: false });
const oneLine = (v, max) => truncate(String(v || '').replace(/\s+/g, ' ').trim(), max);

/** «8,5», «8.5», «8,5/10»… → número entre 0 y la nota máxima. */
function parseGrade(raw, max) {
  const m = /^(\d{1,4}(?:[.,]\d{1,2})?)(?:\s*\/\s*\d+)?$/.exec(String(raw ?? '').trim());
  const v = m ? Number(m[1].replace(',', '.')) : NaN;
  if (!Number.isFinite(v)) throw new Error('Escribe la nota con números, por ejemplo 8 u 8,5.');
  if (v > max) throw new Error(`La nota máxima de esta oposición es ${show(max)}.`);
  return v;
}
const limits = (exam) => {
  const max = Math.max(1, Number(exam.max) || 10);
  return { max, pass: Math.min(max, Math.max(0, Number(exam.pass ?? max / 2))) };
};

// ───── Cómo se ve ─────
const varsOf = (cfg, guild, r, member) => ({
  ...userVars(member || { id: r.user_id, username: r.user_name }, guild, cfg),
  user: `<@${r.user_id}>`, 'user.name': r.user_name, oposicion: r.exam_name, nota: show(r.grade), maximo: show(r.max), minimo: show(r.pass), convocatoria: r.call || '', resultado: r.passed ? 'APTO' : 'NO APTO',
});
async function cardImage(cfg, guild, r, avatarUrl) {
  const c = cfg.exams;
  const accent = r.passed ? GREEN : RED;
  return photoMemberCard({
    kind: 'welcome', accent, second: r.passed ? '#0EA5E9' : '#7C3AED', avatarUrl, background: c.cardBackground || undefined,
    badge: 'Oposiciones', title: r.exam_name, name: r.user_name,
    subtitle: c.showGrade === false ? r.call || '' : `Nota: ${show(r.grade)} de ${show(r.max)}`,
    pills: [[r.passed ? 'APTO' : 'NO APTO', accent], ...(r.call && c.showGrade !== false ? [[truncate(r.call.toUpperCase(), 26)]] : [])],
    serverName: cfg.general?.serverName || guild.name, serverIcon: guild.iconURL?.({ extension: 'png', size: 256 }),
  }).catch((e) => { console.error('[oposiciones]', e?.message || e); return null; });
}
const mark = (cfg, r) => (cfg.exams.showGrade === false ? '' : `**${show(r.grade)}** / ${show(r.max)}`);

/** Tarjeta de una persona (la del canal y la del privado). */
async function cardPayload(guild, r, { priv = false, fixed = false } = {}) {
  const cfg = getConfig(guild.id);
  const c = cfg.exams;
  const member = await guild.members.fetch(r.user_id).catch(() => null);
  const vars = varsOf(cfg, guild, r, member);
  const text = fill(r.passed ? c.passText : c.failText, vars);
  const embed = makeEmbed(cfg, {
    title: `${r.passed ? '✅' : '❌'} ${r.passed ? 'APTO' : 'NO APTO'} · ${r.exam_name}`,
    description: `${fixed ? '✏️ **Tu nota se ha corregido.**\n\n' : ''}${text}${r.comment ? `\n\n**Comentario del tribunal**\n${r.comment.split('\n').map((l) => `> ${l}`).join('\n')}` : ''}${priv ? `\n\n🏠 **${guild.name}**` : ''}`,
    color: r.passed ? GREEN : RED,
    fields: [
      ...(c.showGrade === false ? [] : [{ name: '📝 Nota', value: mark(cfg, r), inline: true }, { name: '🎯 Para aprobar', value: show(r.pass), inline: true }]),
      ...(r.call ? [{ name: '📅 Convocatoria', value: r.call, inline: true }] : []),
      ...(c.showGrader ? [{ name: '🧑‍⚖️ Evalúa', value: `<@${r.by_id}>`, inline: true }] : []),
    ],
    footer: `Nota n.º ${r.number}`, timestamp: Number(r.created_at),
  });
  const files = [];
  if (c.image !== false) {
    const buf = await cardImage(cfg, guild, r, (member?.user || member)?.displayAvatarURL?.({ extension: 'png', size: 256 }));
    if (buf) { files.push(new AttachmentBuilder(buf, { name: 'nota.jpg' })); embed.setImage('attachment://nota.jpg'); }
  }
  return { content: !priv && c.mention !== false ? `<@${r.user_id}>` : priv ? undefined : '', embeds: [embed], files, allowedMentions: { users: [r.user_id] } };
}

/** Lista con las notas de todos los de un envío. */
async function listPayload(guild, rows) {
  const cfg = getConfig(guild.id);
  const c = cfg.exams;
  const f = rows[0];
  const sorted = [...rows].sort((a, b) => b.grade - a.grade || a.number - b.number);
  // Que quepan todos: los comentarios se acortan según cuánta gente haya
  const room = Math.max(0, Math.floor(3400 / rows.length) - 75);
  const lines = (list) => list.map((r) => `${r.passed ? '✅' : '❌'} <@${r.user_id}>${mark(cfg, r) ? ` · ${mark(cfg, r)}` : ''}${r.comment && room > 20 ? `\n-# ${oneLine(r.comment, Math.min(room, 160))}` : ''}`).join('\n');
  const ok = sorted.filter((r) => r.passed);
  const no = sorted.filter((r) => !r.passed);
  const pass = c.showGrade === false ? '' : `Se aprueba con un **${show(f.pass)}** sobre ${show(f.max)}.`;
  const payload = await (c.image === false ? (x) => x : (x) => withBanner(guild, x, { kind: 'exams', title: f.exam_name, subtitle: f.call || 'Ya están las notas', eyebrow: 'Notas de oposiciones', accent: c.color }))({
    content: c.mention !== false ? truncate(rows.map((r) => `<@${r.user_id}>`).join(' '), 1900) : '',
    embeds: [makeEmbed(cfg, {
      title: `${f.exam_emoji || '📊'} Notas · ${f.exam_name}`,
      description: [`${f.call ? `📅 ${f.call}\n` : ''}${pass}`.trim(), ok.length ? `**Aptos**\n${lines(ok)}` : '', no.length ? `**No aptos**\n${lines(no)}` : ''].filter(Boolean).join('\n\n'),
      color: c.color, footer: `${ok.length} de ${rows.length} ${rows.length === 1 ? 'aprobado' : 'aprobados'}`, timestamp: Number(f.created_at),
    })],
    allowedMentions: { users: rows.map((r) => r.user_id) },
  });
  return { files: [], ...payload };
}

/** Imagen de ejemplo para el panel. */
function previewImage(guild, cfg, over, viewer) {
  const c = { ...cfg, exams: { ...cfg.exams, ...Object.fromEntries(Object.entries(over).filter(([, v]) => v !== undefined)) } };
  const exam = examsOf(cfg)[0] || { name: 'Oposición' };
  const { max, pass } = limits(exam);
  return cardImage(c, guild, { exam_name: exam.name, user_name: viewer.name, grade: Math.round(max * 8.5) / 10, max, pass, passed: 1, call: '' }, viewer.avatarUrl);
}

// ───── Roles y privados ─────
async function giveRole(guild, cfg, r, on) {
  const role = examOf(cfg, r.exam_key)?.role;
  if (!role) return null;
  const member = await guild.members.fetch(r.user_id).catch(() => null);
  if (!member) return 'ya no está en el servidor';
  if (member.roles.cache.has(role) === on) return null;
  if (!botCanManageRole(guild, role)) return `no puedo ${on ? 'darle' : 'quitarle'} el rol: sube el rol de ASTRIX por encima`;
  return member.roles[on ? 'add' : 'remove'](role, `Oposición ${r.exam_name} · nota n.º ${r.number}`).then(() => null, () => `Discord no me ha dejado ${on ? 'darle' : 'quitarle'} el rol`);
}
async function tell(guild, r, fixed = false) {
  const user = await guild.client.users.fetch(r.user_id).catch(() => null);
  if (!user) return 'no le ha llegado el privado';
  const payload = await cardPayload(guild, r, { priv: true, fixed });
  if (r.message_id) payload.components = [row(linkButton(`https://discord.com/channels/${guild.id}/${r.channel_id}/${r.message_id}`, 'Ver las notas', '📊'))];
  return (await dm(user, payload)) ? null : 'tiene los privados cerrados';
}
/** De cuatro en cuatro, para no saturar a Discord ni tardar una vida. */
async function each(list, fn) {
  const q = [...list];
  await Promise.all([0, 1, 2, 3].map(async () => { for (let x = q.shift(); x; x = q.shift()) await fn(x); }));
}

const all = (sql, ...p) => db.all(`SELECT * FROM exam_results WHERE ${sql}`, ...p);
const byNumber = (gid, number) => db.get('SELECT * FROM exam_results WHERE guild_id = ? AND number = ?', gid, Number(number) || 0);
async function channelFor(guild, cfg, exam) {
  const id = exam?.channel || cfg.exams.channel;
  const ch = id ? await getTextChannel(guild, id) : null;
  if (!ch) throw new Error(id ? 'No encuentro el canal de las notas. Elige otro en «Notas de oposiciones» y guarda.' : 'Falta el canal de las notas. Créalo con el botón «Crear el canal» de la página «Notas de oposiciones» del panel.');
  return ch;
}

/**
 * Publica las notas. people: [{ id, grade, comment }]; mode: 'list' (un mensaje) | 'cards' (uno por persona).
 * Devuelve { rows, channel, hidden, warnings }.
 */
async function publish(guild, { key, people, call = '', mode, by }) {
  const cfg = getConfig(guild.id);
  const c = cfg.exams;
  if (!c.enabled) throw new Error('Las notas de oposiciones están desactivadas en este servidor.');
  const exam = examOf(cfg, key);
  if (!exam) throw new Error('Elige la oposición. Si no sale, añádela en la página «Notas de oposiciones» y guarda.');
  const list = (Array.isArray(people) ? people : []).filter((p) => p && (p.id || p.grade));
  if (!list.length) throw new Error('Añade al menos a una persona con su nota.');
  if (list.length > MAX_PEOPLE) throw new Error(`Como mucho ${MAX_PEOPLE} personas a la vez. Manda el resto en otro envío.`);
  const { max, pass } = limits(exam);
  const seen = new Set();
  const clean = [];
  for (const p of list) {
    const id = String(p.id || '').trim();
    if (!SNOW.test(id)) throw new Error('Falta elegir a una persona de la lista.');
    if (seen.has(id)) throw new Error(`${p.name ? `«${oneLine(p.name, 40)}»` : 'Una persona'} está dos veces en la lista.`);
    seen.add(id);
    clean.push({ id, grade: parseGrade(p.grade, max), comment: truncate(String(p.comment || '').trim(), 600) });
  }
  const members = await Promise.all(clean.map((p) => guild.members.fetch(p.id).catch(() => null)));
  members.forEach((m, i) => {
    if (!m) throw new Error(`${list[i].name ? `«${oneLine(list[i].name, 40)}»` : `La persona con ID ${clean[i].id}`} no está en el servidor.`);
    if (m.user?.bot) throw new Error('Los bots no se presentan a oposiciones.');
  });
  const channel = await channelFor(guild, cfg, exam);
  // Dos clics seguidos no publican las notas dos veces
  const hash = crypto.createHash('sha1').update(JSON.stringify([key, call, clean])).digest('hex').slice(0, 16);
  const lockKey = `exam:${guild.id}:${hash}`;
  if (!(await db.lock(lockKey, 30_000))) throw new Error('Esas mismas notas se acaban de enviar. Espera medio minuto si quieres repetirlas.');

  const batch = crypto.randomBytes(6).toString('hex');
  const now = Date.now();
  const layout = clean.length > MAX_CARDS || (clean.length > 1 && mode !== 'cards') ? 'list' : 'card';
  const rows = [];
  for (const [i, p] of clean.entries()) {
    const m = members[i];
    rows.push(await db.get(`INSERT INTO exam_results (guild_id, number, batch, layout, exam_key, exam_name, exam_emoji, call, user_id, user_name, grade, max, pass, passed, comment, by_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    guild.id, await nextCounter(guild.id, 'exam'), batch, layout, exam.key, exam.name, exam.emoji || '', oneLine(call, 60), p.id, truncate(m.displayName || m.user.username, 60),
    p.grade, max, pass, p.grade >= pass ? 1 : 0, p.comment, by, now, now));
  }
  const visible = rows.filter((r) => r.passed || c.showFails !== false);
  const posted = [];
  try {
    if (layout === 'list' && visible.length) {
      const msg = await channel.send(await listPayload(guild, visible));
      posted.push(...visible.map((r) => [r, msg.id]));
    } else for (const r of visible) posted.push([r, (await channel.send(await cardPayload(guild, r))).id]);
  } catch (err) {
    // Lo que no ha salido no se queda guardado; lo que sí, sí
    const out = new Set(posted.map(([r]) => r.id));
    for (const r of rows) if (!out.has(r.id)) await db.run('DELETE FROM exam_results WHERE id = ?', r.id);
    await db.kvDel(lockKey).catch(() => {});
    if (!posted.length) {
      if ([50013, 50001].includes(err?.code)) throw new Error(`ASTRIX no puede escribir en #${channel.name}. Dale permiso para ver el canal, escribir y adjuntar archivos.`);
      throw err;
    }
    rows.splice(0, rows.length, ...posted.map(([r]) => r));
  }
  for (const [r, id] of posted) {
    r.channel_id = channel.id; r.message_id = id;
    await db.run('UPDATE exam_results SET channel_id = ?, message_id = ? WHERE id = ?', channel.id, id, r.id);
  }
  const warnings = [];
  await each(rows, async (r) => {
    const w = [r.passed ? await giveRole(guild, cfg, r, true) : null, c.dm !== false ? await tell(guild, r) : null].filter(Boolean);
    if (w.length) warnings.push(`${r.user_name}: ${w.join(' y ')}`);
  });
  return { rows, channel, hidden: rows.length - posted.length, warnings };
}

/** Vuelve a dibujar el mensaje de un envío (o lo borra si ya no queda nadie). */
async function redraw(guild, r) {
  const cfg = getConfig(guild.id);
  const seen = (x) => x.passed || cfg.exams.showFails !== false;
  if (!r.message_id) return;
  const ch = await getTextChannel(guild, r.channel_id);
  const msg = ch ? await ch.messages.fetch(r.message_id).catch(() => null) : null;
  if (!msg) return;
  const rows = (await all('guild_id = ? AND message_id = ? ORDER BY number', guild.id, r.message_id)).filter(seen);
  if (!rows.length) {
    await msg.delete().catch(() => {});
    await db.run('UPDATE exam_results SET message_id = NULL WHERE guild_id = ? AND message_id = ?', guild.id, r.message_id);
    return;
  }
  const payload = rows[0].layout === 'list' ? await listPayload(guild, rows) : await cardPayload(guild, rows[0]);
  await msg.edit({ ...payload, attachments: [] });
}

async function correct(guild, number, { grade, comment, by }) {
  const r = await byNumber(guild.id, number);
  if (!r) throw new Error('No existe esa nota.');
  const cfg = getConfig(guild.id);
  const g = parseGrade(grade, r.max);
  const next = { ...r, grade: g, passed: g >= r.pass ? 1 : 0, comment: comment === undefined || comment === null ? r.comment : truncate(String(comment).trim(), 600) };
  await db.run('UPDATE exam_results SET grade = ?, passed = ?, comment = ?, by_id = ?, updated_at = ? WHERE id = ?', next.grade, next.passed, next.comment, by, Date.now(), r.id);
  const warnings = [];
  await redraw(guild, r).catch(() => warnings.push('no he podido cambiar el mensaje publicado'));
  if (!!r.passed !== !!next.passed) { const w = await giveRole(guild, cfg, next, !!next.passed); if (w) warnings.push(w); }
  if (cfg.exams.dm !== false && (g !== Number(r.grade) || next.comment !== r.comment)) { const w = await tell(guild, await byNumber(guild.id, number), true); if (w) warnings.push(w); }
  return { r: next, warnings };
}

async function annul(guild, number) {
  const r = await byNumber(guild.id, number);
  if (!r) throw new Error('No existe esa nota.');
  await db.run('DELETE FROM exam_results WHERE id = ?', r.id);
  const warnings = [];
  if (r.message_id) {
    const rest = await all('guild_id = ? AND message_id = ?', guild.id, r.message_id);
    if (rest.length) await redraw(guild, r).catch(() => warnings.push('no he podido cambiar el mensaje publicado'));
    else {
      const ch = await getTextChannel(guild, r.channel_id);
      await (await ch?.messages.fetch(r.message_id).catch(() => null))?.delete().catch(() => warnings.push('no he podido borrar el mensaje publicado'));
    }
  }
  // El rol se quita solo si no lo tiene ganado con otra nota de la misma oposición
  if (r.passed && !(await db.get('SELECT 1 AS ok FROM exam_results WHERE guild_id = ? AND user_id = ? AND exam_key = ? AND passed = 1 LIMIT 1', guild.id, r.user_id, r.exam_key))) {
    const w = await giveRole(guild, getConfig(guild.id), r, false);
    if (w && !/no está/.test(w)) warnings.push(w);
  }
  return { r, warnings };
}

const ofUser = (gid, uid, limit = 15) => all('guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?', gid, uid, limit);

/** Canal donde todos leen y solo escribe el bot. */
async function createChannel(guild) {
  const P = PermissionFlagsBits;
  const c = getConfig(guild.id).exams;
  if (c.channel && await getTextChannel(guild, c.channel)) return { made: null, config: c };
  const ch = await guild.client.rest.post(Routes.guildChannels(guild.id), {
    body: {
      type: 0, name: '📊・notas-oposiciones', topic: 'Aquí salen las notas de las oposiciones.',
      permission_overwrites: [
        { id: guild.id, type: 0, allow: '0', deny: String(P.SendMessages | P.CreatePublicThreads | P.CreatePrivateThreads) },
        { id: guild.client.user.id, type: 1, allow: String(P.ViewChannel | P.SendMessages | P.EmbedLinks | P.AttachFiles | P.ReadMessageHistory), deny: '0' },
      ],
    },
    reason: 'Notas de oposiciones de ASTRIX',
  });
  return { made: `#${ch.name}`, config: await setModule(guild.id, 'exams', { ...c, channel: ch.id, enabled: true }) };
}

module.exports = { MAX_PEOPLE, MAX_CARDS, examsOf, examOf, canGrade, isAdmin, show, publish, correct, annul, byNumber, ofUser, createChannel, previewImage, parseGrade };
