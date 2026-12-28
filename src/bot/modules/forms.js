/**
 * Formularios (ASTRIX Premium): solicitudes de staff, alianzas, facciones… con las preguntas que se quieran.
 * Se publica un panel con un botón (o un menú) por formulario; las respuestas llegan al canal del equipo
 * con «Aceptar» y «Rechazar», se guardan en el panel y la persona recibe la respuesta por privado.
 */
const { ButtonStyle, AttachmentBuilder, StringSelectMenuBuilder, ActionRowBuilder, PermissionFlagsBits, Routes } = require('discord.js');
const db = require('../../database');
const { getConfig, setModule, nextCounter } = require('../../config');
const { makeEmbed, reply, truncate } = require('../utils/embeds');
const { getTextChannel, button, row, buildModal, getModalValue, dm } = require('../utils/helpers');
const { canUse, isAdmin, botCanManageRole } = require('../utils/permissions');
const { ts } = require('../utils/time');
const { withBanner } = require('../utils/premium');
const premium = require('./premium');

const PAGE = 5; // preguntas por ventana (tope de Discord)
const MAX_QUESTIONS = 15;
const DRAFT_MS = 45 * 60_000;
const STATUS = {
  pendiente: { label: '⏳ Pendiente', color: null },
  aceptada: { label: '✅ Aceptada', color: '#22C55E' },
  rechazada: { label: '❌ Rechazada', color: '#EF4444' },
};
const LOCKED = 'Los formularios';

const get = (id) => db.get('SELECT * FROM form_answers WHERE id = ?', id);
const formOf = (cfg, key) => (cfg.forms.forms || []).find((f) => f.key === key);
const usable = (cfg) => (cfg.forms.forms || []).filter((f) => f.open !== false && questionsOf(f).length);
const canReview = (member, cfg) => canUse(member, cfg, cfg.forms.reviewRoles, 'staff');
const draftKey = (gid, uid, key) => `form:${gid}:${uid}:${key}`;

/** Una pregunta por línea. «(corta)» y «(opcional)» al final cambian la casilla. */
function questionsOf(form) {
  return String(form?.questions || '').split('\n').map((line) => {
    let q = line.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s+/, '').trim();
    const o = { short: false, optional: false };
    for (let m; (m = /\s*\((corta|opcional)\)\s*$/i.exec(q));) {
      o[m[1].toLowerCase() === 'corta' ? 'short' : 'optional'] = true;
      q = q.slice(0, m.index);
    }
    return { q: q.trim().slice(0, 100), ...o };
  }).filter((x) => x.q).slice(0, MAX_QUESTIONS);
}

/** Ventana con las preguntas de una página. */
function pageModal(form, qs, page) {
  const pages = Math.ceil(qs.length / PAGE);
  const title = `${form.name}${pages > 1 ? ` (${page + 1}/${pages})` : ''}`;
  return buildModal(`form:send:${form.key}:${page}`, title, qs.slice(page * PAGE, (page + 1) * PAGE).map((x, i) => ({
    id: `q${page * PAGE + i}`,
    label: x.q.length > 45 ? `${x.q.slice(0, 44).trimEnd()}…` : x.q,
    description: x.q.length > 45 ? x.q : undefined,
    style: x.short ? 'short' : 'paragraph',
    max: x.short ? 200 : 1000,
    required: !x.optional,
  })));
}

/** Por qué esta persona no puede rellenarlo ahora (o null si puede). */
async function blocked(guild, userId, cfg, form) {
  if (!cfg.forms.enabled) return 'Los formularios están desactivados en este servidor.';
  if (!form) return 'Este formulario ya no existe.';
  if (form.open === false) return `**${form.name}** está cerrado ahora mismo. Prueba más adelante.`;
  if (!questionsOf(form).length) return 'Este formulario todavía no tiene preguntas. Avisa al staff.';
  if (!(form.channel || cfg.forms.channel)) return 'Falta elegir el canal donde llegan las respuestas. Avisa al staff.';
  const last = await db.get('SELECT status, updated_at FROM form_answers WHERE guild_id = ? AND user_id = ? AND form_key = ? ORDER BY id DESC LIMIT 1', guild.id, userId, form.key);
  if (last?.status === 'pendiente') return `Ya has enviado **${form.name}** y el equipo todavía la está mirando. Te avisaremos cuando haya respuesta.`;
  const wait = (Number(cfg.forms.cooldownHours) || 0) * 3_600_000;
  if (last && Date.now() - Number(last.updated_at) < wait) return `Podrás volver a enviar **${form.name}** ${ts(Number(last.updated_at) + wait, 'R')}.`;
  return null;
}

/** Mensaje para el equipo. Si las respuestas no caben enteras, van además en un archivo. */
async function payload(guild, r, { files = false } = {}) {
  const cfg = getConfig(guild.id);
  const c = cfg.forms;
  const answers = JSON.parse(r.answers);
  const st = STATUS[r.status] || STATUS.pendiente;
  const user = await guild.client.users.fetch(r.user_id).catch(() => null);
  const room = Math.min(1000, Math.floor(4300 / Math.max(1, answers.length)) - 100);
  const long = answers.some((x) => x.a.length > room);
  const embed = makeEmbed(cfg, {
    author: { name: user ? `${user.globalName || user.username} (@${user.username})` : 'Usuario', iconURL: user?.displayAvatarURL?.({ size: 128 }) },
    title: `${r.form_emoji || '📝'} ${r.form_name} · #${r.number}`,
    description: `👤 <@${r.user_id}>${user?.createdTimestamp ? ` · cuenta creada ${ts(user.createdTimestamp, 'R')}` : ''}\n📌 **${st.label}**${r.reviewed_by ? ` por <@${r.reviewed_by}>` : ''}${r.review_note ? `\n> ${truncate(r.review_note, 600).replace(/\n/g, '\n> ')}` : ''}`,
    color: st.color || c.color,
    fields: answers.map((x) => ({ name: x.q, value: x.a ? truncate(x.a, room) : '*Sin responder*' })),
    footer: `Solicitud #${r.number}${long ? ' · respuestas completas en el archivo' : ''}`,
    timestamp: Number(r.created_at),
  });
  const out = {
    embeds: [embed],
    components: r.status === 'pendiente' ? [row(button(`form:ok:${r.id}`, 'Aceptar', ButtonStyle.Success, '✅'), button(`form:no:${r.id}`, 'Rechazar', ButtonStyle.Danger, '✖️'))] : [],
    allowedMentions: { parse: [] },
  };
  if (files && long) out.files = [new AttachmentBuilder(Buffer.from(answers.map((x) => `${x.q}\n${x.a || '(sin responder)'}`).join('\n\n')), { name: `solicitud-${r.number}.txt` })];
  return out;
}

/** Guarda la solicitud y la manda al equipo. */
async function create(guild, userId, form, answers) {
  const cfg = getConfig(guild.id);
  const c = cfg.forms;
  const channel = await getTextChannel(guild, form.channel || c.channel);
  if (!channel) throw new Error('El bot no puede ver el canal donde llegan las respuestas. Avisa al staff.');
  // Dos envíos seguidos (doble clic): solo cuenta uno
  if (!(await db.lock(`form:once:${guild.id}:${userId}:${form.key}`, 15_000))) throw new Error('Ya se está enviando tu solicitud.');
  const now = Date.now();
  const number = await nextCounter(guild.id, 'formNumber');
  const ins = await db.run('INSERT INTO form_answers (guild_id, number, form_key, form_name, form_emoji, user_id, answers, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    guild.id, number, form.key, form.name, form.emoji || null, userId, JSON.stringify(answers), now, now);
  const r = await get(ins.lastId);
  const ping = (c.pingRoles || []).filter((id) => guild.roles.cache.has(id));
  let msg;
  try {
    msg = await channel.send({ ...(await payload(guild, r, { files: true })), ...(ping.length ? { content: ping.map((id) => `<@&${id}>`).join(' '), allowedMentions: { roles: ping } } : {}) });
  } catch (err) {
    // Si no ha llegado al equipo, no se queda como «pendiente» para siempre
    await db.run('DELETE FROM form_answers WHERE id = ?', r.id).catch(() => {});
    await db.kvDel(`form:once:${guild.id}:${userId}:${form.key}`).catch(() => {});
    console.error('[formularios] enviar', guild.id, err?.message || err);
    throw new Error('No se ha podido enviar: el bot no puede escribir en el canal de las respuestas. Avisa al staff.');
  }
  await db.run('UPDATE form_answers SET channel_id = ?, message_id = ? WHERE id = ?', channel.id, msg.id, r.id);
  return { ...r, channel_id: channel.id, message_id: msg.id };
}

/** Aceptar o rechazar. Devuelve { r, warnings }. */
async function review(guild, id, reviewer, status, note) {
  const cfg = getConfig(guild.id);
  const cur = await get(id);
  if (!cur || cur.guild_id !== guild.id) throw new Error('No existe esa solicitud.');
  if (cur.user_id === reviewer.id && !isAdmin(reviewer, cfg)) throw new Error('No puedes responder a tu propia solicitud.');
  // Solo la primera respuesta cuenta, aunque dos personas pulsen a la vez
  const done = (await db.run("UPDATE form_answers SET status = ?, reviewed_by = ?, review_note = ?, updated_at = ? WHERE id = ? AND status = 'pendiente'", status, reviewer.id, note ? truncate(note, 1000) : null, Date.now(), id)).changes;
  if (!done) throw new Error('Esa solicitud ya tiene respuesta.');
  const r = await get(id);
  const form = formOf(cfg, r.form_key);
  const warnings = [];
  if (status === 'aceptada' && form?.role) {
    const member = await guild.members.fetch(r.user_id).catch(() => null);
    if (!member) warnings.push('ya no está en el servidor y no se le ha dado el rol');
    else if (!botCanManageRole(guild, form.role)) warnings.push('no puedo dar el rol: sube el rol de ASTRIX por encima');
    else await member.roles.add(form.role, `${form.name} #${r.number} aceptada`).catch(() => warnings.push('Discord no me ha dejado dar el rol'));
  }
  const ch = await getTextChannel(guild, r.channel_id);
  const msg = ch ? await ch.messages.fetch(r.message_id).catch(() => null) : null;
  if (msg) await msg.edit(await payload(guild, r)).catch(() => {});
  if (cfg.forms.dmResult) {
    const user = await guild.client.users.fetch(r.user_id).catch(() => null);
    const own = status === 'aceptada' ? form?.acceptMessage : form?.rejectMessage;
    const sent = user && await dm(user, { embeds: [makeEmbed(cfg, {
      title: status === 'aceptada' ? `✅ ${r.form_name}: aceptada` : `❌ ${r.form_name}: rechazada`,
      description: `${own || (status === 'aceptada' ? '¡Enhorabuena! Tu solicitud ha sido aceptada.' : 'Gracias por tu interés. Esta vez no ha podido ser.')}\n\n🏠 **${guild.name}**${note ? `\n\n**Mensaje del equipo**\n> ${truncate(note, 1000).replace(/\n/g, '\n> ')}` : ''}`,
      color: STATUS[status].color,
    })] });
    if (!sent) warnings.push('tiene los privados cerrados y no le ha llegado el aviso');
  }
  return { r, warnings };
}

/** Panel fijo con los formularios abiertos. */
async function publishPanel(guild, channelId) {
  if (!(await premium.isPremium(guild.id))) throw new Error('Los formularios son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
  const cfg = getConfig(guild.id);
  const c = cfg.forms;
  const channel = await getTextChannel(guild, channelId || c.panelChannel);
  if (!channel) throw new Error('Elige el canal del panel (o créalo con el botón) y guarda.');
  const list = usable(cfg).slice(0, 25);
  if (!list.length) throw new Error('No hay ningún formulario abierto con preguntas. Añade uno abajo y guarda.');
  const answers = await Promise.all([...new Set(list.map((f) => f.channel || c.channel))].map((id) => getTextChannel(guild, id)));
  if (answers.some((x) => !x)) throw new Error('Falta el canal donde llegan las respuestas. Elígelo y guarda.');
  let components;
  if (c.panelStyle === 'menu' || list.length > 10) {
    components = [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('form:pick').setPlaceholder('Elige un formulario…')
      .addOptions(list.map((f) => ({ label: truncate(f.name || 'Formulario', 100), value: f.key, ...(f.description ? { description: truncate(f.description, 100) } : {}), ...(f.emoji ? { emoji: f.emoji } : {}) }))))];
  } else {
    components = [];
    for (let i = 0; i < list.length; i += 5) components.push(row(...list.slice(i, i + 5).map((f) => button(`form:open:${f.key}`, truncate(f.name || 'Formulario', 80), ButtonStyle.Primary, f.emoji || undefined))));
  }
  await channel.send(await withBanner(guild, {
    embeds: [makeEmbed(cfg, {
      title: c.panelTitle || '📝 Formularios',
      description: `${c.panelDescription || ''}\n\n${list.map((f) => `${f.emoji || '📝'} **${f.name}**${f.description ? ` · ${f.description}` : ''}`).join('\n')}`.trim(),
      color: c.color,
    })],
    components,
  }, { kind: 'forms', subtitle: 'Rellénalo en un minuto', accent: c.color, auto: true }));
  return channel;
}

/** Crea lo que falte: el canal público del panel y el privado donde llegan las respuestas. */
async function createChannels(guild) {
  if (!(await premium.isPremium(guild.id))) throw new Error('Los formularios son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
  const P = PermissionFlagsBits;
  const cfg = getConfig(guild.id);
  const c = cfg.forms;
  const has = async (id) => !!(await getTextChannel(guild, id));
  const talk = String(P.ViewChannel | P.SendMessages | P.EmbedLinks | P.AttachFiles | P.ReadMessageHistory);
  const me = { id: guild.client.user.id, type: 1, allow: talk, deny: '0' };
  const make = (body) => guild.client.rest.post(Routes.guildChannels(guild.id), { body: { type: 0, ...body }, reason: 'Formularios de ASTRIX' });
  const out = { panelChannel: c.panelChannel, channel: c.channel };
  const made = [];
  if (!(await has(c.channel))) {
    const see = (c.reviewRoles || []).length ? c.reviewRoles : [...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])];
    const staff = [...new Set(see)].filter((r) => guild.roles.cache.has(r)).slice(0, 20);
    const ch = await make({
      name: '📥・respuestas-formularios', topic: 'Aquí llegan las solicitudes. Solo lo ve el equipo.',
      permission_overwrites: [{ id: guild.id, type: 0, allow: '0', deny: String(P.ViewChannel) }, ...staff.map((id) => ({ id, type: 0, allow: String(P.ViewChannel | P.ReadMessageHistory), deny: '0' })), me],
    });
    out.channel = ch.id;
    made.push(`#${ch.name}`);
  }
  if (!(await has(c.panelChannel))) {
    const ch = await make({
      name: '📝・formularios', topic: 'Pulsa un botón para rellenar un formulario.',
      permission_overwrites: [{ id: guild.id, type: 0, allow: '0', deny: String(P.SendMessages | P.AddReactions | P.CreatePublicThreads | P.CreatePrivateThreads) }, me],
    });
    out.panelChannel = ch.id;
    made.push(`#${ch.name}`);
  }
  const config = await setModule(guild.id, 'forms', { ...c, ...out, enabled: true });
  return { made, config };
}

async function start(interaction, key) {
  const guild = interaction.guild;
  const cfg = getConfig(guild.id);
  const form = formOf(cfg, key);
  const why = await blocked(guild, interaction.user.id, cfg, form);
  if (why) return reply.info(interaction, why);
  return interaction.showModal(pageModal(form, questionsOf(form), 0));
}

async function send(interaction, key, page) {
  const guild = interaction.guild;
  const uid = interaction.user.id;
  const cfg = getConfig(guild.id);
  const form = formOf(cfg, key);
  const dk = draftKey(guild.id, uid, key);
  const why = await blocked(guild, uid, cfg, form);
  if (why) return reply.info(interaction, why);
  // Las preguntas son las que vio al empezar, aunque alguien las cambie a mitad
  const draft = page ? await db.kvGet(dk) : { qs: questionsOf(form), a: [] };
  if (!draft) return reply.error(interaction, 'Ha pasado demasiado tiempo. Vuelve a empezar el formulario.');
  const { qs } = draft;
  const answers = draft.a.slice(0, page * PAGE);
  for (let i = page * PAGE; i < Math.min(qs.length, (page + 1) * PAGE); i++) answers[i] = getModalValue(interaction, `q${i}`) || '';
  if ((page + 1) * PAGE < qs.length) {
    await db.kvSet(dk, { qs, a: answers }, DRAFT_MS);
    const left = qs.length - (page + 1) * PAGE;
    const next = {
      embeds: [makeEmbed(cfg, { title: `${form.emoji || '📝'} ${form.name}`, description: `Guardado. ${left === 1 ? 'Queda **1 pregunta**' : `Quedan **${left} preguntas**`}: pulsa **Seguir** para terminar.`, color: cfg.forms.color })],
      components: [row(button(`form:next:${key}:${page + 1}`, 'Seguir', ButtonStyle.Primary, '➡️'))],
    };
    return page ? interaction.update(next) : interaction.reply({ ...next, flags: 64 });
  }
  const r = await create(guild, uid, form, qs.map((x, i) => ({ q: x.q, a: String(answers[i] || '').slice(0, 1000) })));
  if (page) await db.kvDel(dk).catch(() => {});
  const ok = `¡Enviado! Tu solicitud **#${r.number}** (${form.name}) ya la tiene el equipo.${cfg.forms.dmResult ? ' Te llegará la respuesta por privado.' : ''}`;
  if (!page) return reply.success(interaction, ok);
  return interaction.update({ embeds: [makeEmbed(cfg, { title: '✅ Solicitud enviada', description: ok, color: '#22C55E' })], components: [] });
}

async function handle(interaction, action, args) {
  const guild = interaction.guild;
  const cfg = getConfig(guild.id);
  try {
    if (['open', 'pick', 'next', 'send'].includes(action)) {
      if (!(await premium.isPremium(guild.id))) return reply.info(interaction, premium.lockedText(LOCKED));
      if (action === 'open') return await start(interaction, args[0]);
      if (action === 'pick') return await start(interaction, interaction.values[0]);
      if (action === 'send') return await send(interaction, args[0], Number(args[1]) || 0);
      const form = formOf(cfg, args[0]);
      const draft = form && await db.kvGet(draftKey(guild.id, interaction.user.id, args[0]));
      if (!draft) return reply.error(interaction, 'Ha pasado demasiado tiempo. Vuelve a empezar el formulario.');
      return await interaction.showModal(pageModal(form, draft.qs, Number(args[1]) || 0));
    }
    // Responder se puede siempre, aunque el Premium haya caducado: nadie se queda sin contestación
    if (!canReview(interaction.member, cfg)) return reply.error(interaction, 'Solo el equipo puede responder a las solicitudes.');
    const id = Number(args[0]);
    if (action === 'ok' || action === 'no') {
      return await interaction.showModal(buildModal(`form:${action}do:${id}`, action === 'ok' ? 'Aceptar solicitud' : 'Rechazar solicitud', [
        { id: 'note', label: 'Mensaje para la persona (opcional)', style: 'paragraph', required: false, max: 1000 },
      ]));
    }
    if (action === 'okdo' || action === 'nodo') {
      await interaction.deferReply({ flags: 64 });
      const { r, warnings } = await review(guild, id, interaction.member, action === 'okdo' ? 'aceptada' : 'rechazada', getModalValue(interaction, 'note') || null);
      const text = `Solicitud **#${r.number}** de <@${r.user_id}>: **${STATUS[r.status].label}**.`;
      return warnings.length ? reply.warning(interaction, `${text}\nAviso: ${warnings.join('; ')}.`) : reply.success(interaction, text);
    }
  } catch (err) {
    return reply.error(interaction, err.message);
  }
  return null;
}

module.exports = { STATUS, questionsOf, pageModal, payload, create, review, publishPanel, createChannels, get, components: { form: handle } };
