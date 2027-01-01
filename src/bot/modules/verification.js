const crypto = require('crypto');
const { AttachmentBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits: P, Routes } = require('discord.js');
const db = require('../../database');
const brand = require('../../brand');
const { getConfig, modules, setModule, peek } = require('../../config');
const { makeEmbed, fill, userVars, reply, respond } = require('../utils/embeds');
const {
  getTextChannel, buildModal, getModalValue, button, linkButton, row, sendLog, dm,
} = require('../utils/helpers');
const { captchaImage, randomCode } = require('../utils/images');
const { botCanManageRole, canUse } = require('../utils/permissions');
const { ts } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');
const { verifyCard } = require('../utils/verifyCard');
const { storeImage } = require('../utils/storedImages');

// Captchas pendientes y bloqueos: se guardan en la base de datos (válido con varias instancias en Vercel)
const CAPTCHA_TTL = 5 * 60_000;
const LOCK_MS = 10 * 60_000;
const pending = {
  get: (key) => db.kvGet(`captcha:${key}`),
  set: (key, v) => db.kvSet(`captcha:${key}`, v, CAPTCHA_TTL + 60_000),
  delete: (key) => db.kvDel(`captcha:${key}`),
};
const locked = {
  get: (key) => db.kvGet(`captchalock:${key}`),
  set: (key, until) => db.kvSet(`captchalock:${key}`, until, LOCK_MS),
};

function panelPayload(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.verification;
  const vars = userVars(null, guild, cfg);
  // Con el modo de preguntas, si no se ha cambiado el texto por defecto (que habla del captcha), se explica el proceso real
  const defDesc = modules.find((m) => m.key === 'verification').fields.find((f) => f.key === 'description').default;
  const desc = c.captcha === 'questions' && c.description === defDesc
    ? 'Para acceder a **{server}** tienes que pasar una pequeña entrevista.\n\n**1.** Pulsa el botón **' + (c.buttonLabel || 'Verificarme') + '**.\n**2.** Te llegarán unas preguntas por mensaje privado.\n**3.** El staff revisará tus respuestas y te avisaremos por privado.\n\n🔒 Solo el staff verá tus respuestas.'
    : c.description;
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: fill(desc, vars),
    color: c.color,
    image: c.image,
    thumbnail: guild.iconURL({ size: 256 }),
  });
  return { embeds: [embed], components: [row(button('verify:start', c.buttonLabel || 'Verificarme', ButtonStyle.Success, '✅'))] };
}

async function publishPanel(guild, channelId) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, channelId || cfg.verification.channel);
  if (!channel) throw new Error('No hay canal de verificación configurado o el bot no puede verlo.');
  const payload = panelPayload(guild);
  const c = cfg.verification;
  // Abajo del mensaje (si no se ha puesto una imagen propia): la animación del logo o la imagen decorada
  if (!c.image && c.autoImage !== false) {
    const anim = c.imageStyle === 'decorada' ? null : require('./welcome').animationImage();
    if (anim) {
      payload.embeds[0].setImage(anim.url);
      if (anim.file) payload.files = [anim.file];
      await channel.send(payload);
      return channel;
    }
    const buf = await verifyImage(guild, cfg).catch((e) => { console.error('[verificacion] imagen', e.message); return null; });
    if (buf) {
      const stored = await storeImage(guild.id, buf).catch(() => null);
      if (stored?.url) payload.embeds[0].setImage(stored.url);
      else {
        payload.embeds[0].setImage('attachment://verificacion.jpg');
        payload.files = [new AttachmentBuilder(buf, { name: 'verificacion.jpg' })];
      }
      await channel.send(payload);
      return channel;
    }
  }
  await channel.send(c.image ? payload : await withBanner(guild, payload, { kind: 'verify', subtitle: 'Pulsa el botón para acceder al servidor' }));
  return channel;
}

/** Imagen del panel de verificación con la configuración actual (o la que se esté probando en el panel). */
function verifyImage(guild, cfg, over = {}) {
  const c = cfg.verification;
  return verifyCard({
    serverName: cfg.general?.serverName || guild.name,
    logoUrl: over.logoUrl || c.logoUrl || cfg.general?.logoUrl || guild.iconURL?.({ extension: 'png', size: 512 }) || null,
    accent: over.color ?? c.color,
    mode: over.mode ?? c.captcha,
    buttonLabel: over.buttonLabel ?? c.buttonLabel,
  });
}

async function logVerification(guild, text, color) {
  const cfg = getConfig(guild.id);
  await sendLog(guild, cfg.verification.logChannel, { embeds: [makeEmbed(cfg, { title: '🛡️ Verificación', description: text, color, footer: false })] });
}

/** Privado para quien se acaba de verificar (con preguntas, el de solicitud aceptada). */
function buildDm(member, guild, cfg) {
  const c = cfg.verification;
  const vars = userVars(member, guild, cfg);
  const asked = c.captcha === 'questions';
  return require('./welcome').animatedDm(guild, cfg, {
    title: asked ? '✅ Solicitud aceptada' : fill(c.dmTitle, vars),
    description: fill(asked ? c.acceptMessage : c.dmMessage, vars),
    color: '#22C55E',
    animation: c.dmAnimation,
  });
}

/** Lo manda una sola vez por persona y día. En plena mudanza no: Discord marca como spam a los bots que mandan muchos seguidos. */
async function dmVerified(member, guild, cfg) {
  const c = cfg.verification;
  if (c.dmVerified === false || !c.dmMessage) return false;
  if (await require('./guard').movingUntil(guild.id)) return false;
  if (!(await db.lock(`verifydm:${guild.id}:${member.id}`, 24 * 3_600_000))) return false;
  return dm(member.user, buildDm(member, guild, cfg));
}

async function completeVerification(interaction, cfg) {
  const c = cfg.verification;
  const member = interaction.member;
  const errors = [];
  const err = await giveRoles(interaction.guild, member, c.verifiedRoles, 'Verificación completada');
  if (err) errors.push(err);
  if (c.unverifiedRole && member.roles.cache.has(c.unverifiedRole)) {
    if (botCanManageRole(interaction.guild, c.unverifiedRole)) await member.roles.remove(c.unverifiedRole, 'Verificación completada').catch((e) => errors.push(e.message));
  }
  pending.delete(`${interaction.guildId}:${interaction.user.id}`);
  const vars = userVars(member, interaction.guild, cfg);
  await logVerification(interaction.guild, `✅ <@${member.id}> (\`${member.user.tag}\`) se ha verificado.\nCuenta creada ${ts(member.user.createdAt, 'R')}.`, '#22C55E');
  if (errors.length) {
    console.error('[verificacion]', errors.join(' | '));
    return reply.warning(interaction, `Has superado el captcha, pero hubo un problema al darte los roles. Avisa al staff.\n\`${errors[0]}\``);
  }
  const done = await reply.success(interaction, fill(c.successMessage, vars));
  // El privado va después, sin hacer esperar a quien se verifica
  require('../../web/keepalive')(dmVerified(member, interaction.guild, cfg).catch((e) => console.error('[verificacion] privado', e?.message)));
  return done;
}

function isVerified(member, cfg) {
  const c = cfg.verification;
  // Con varios, hacen falta todos: alguno puede conseguirse por otro lado (avisos, niveles…) y no demuestra nada.
  // Los que ya no existen no cuentan.
  if (c.verifiedRoles.length) {
    const roles = c.verifiedRoles.filter((id) => member.guild.roles.cache.has(id));
    return roles.length > 0 && roles.every((id) => member.roles.cache.has(id));
  }
  if (c.unverifiedRole) return !member.roles.cache.has(c.unverifiedRole);
  return false;
}

async function sendImageCaptcha(interaction, key, cfg, notice) {
  const code = randomCode(6);
  const prev = await pending.get(key);
  await pending.set(key, { answer: code, attempts: prev?.attempts || 0, expires: Date.now() + CAPTCHA_TTL });
  const img = captchaImage(code);
  if (!img) {
    // Sin canvas: usamos captcha matemático
    return sendMathCaptcha(interaction, key, cfg);
  }
  const file = new AttachmentBuilder(img, { name: 'captcha.png' });
  const embed = makeEmbed(cfg, {
    title: '🔐 Captcha de verificación',
    description: `${notice ? `${notice}\n\n` : ''}Escribe el **código de 6 caracteres** que ves en la imagen.\nPulsa **Introducir código** para escribirlo.\n\n⏱️ Caduca ${ts(Date.now() + CAPTCHA_TTL, 'R')}.`,
    color: cfg.verification.color,
    image: 'attachment://captcha.png',
    footer: false,
  });
  const payload = {
    embeds: [embed],
    files: [file],
    components: [row(button('verify:enter', 'Introducir código', ButtonStyle.Primary, '⌨️'), button('verify:new', 'Otra imagen', ButtonStyle.Secondary, '🔄'))],
  };
  if (interaction.isButton() && interaction.customId === 'verify:new') return interaction.update({ ...payload, attachments: [] });
  return respond(interaction, payload);
}

async function sendMathCaptcha(interaction, key, cfg) {
  const a = crypto.randomInt(2, 15);
  const b = crypto.randomInt(2, 15);
  const ops = [['+', a + b], ['×', a * b], ['-', Math.max(a, b) - Math.min(a, b)]];
  const [op, result] = ops[crypto.randomInt(ops.length)];
  const [x, y] = op === '-' ? [Math.max(a, b), Math.min(a, b)] : [a, b];
  const prev = await pending.get(key);
  await pending.set(key, { answer: String(result), attempts: prev?.attempts || 0, expires: Date.now() + CAPTCHA_TTL });
  return interaction.showModal(buildModal('verify:modal', 'Verificación', [
    { id: 'answer', label: `¿Cuánto es ${x} ${op} ${y}?`, placeholder: 'Escribe solo el número', max: 6 },
  ]));
}

async function handle(interaction, action) {
  const cfg = getConfig(interaction.guildId);
  const c = cfg.verification;
  const key = `${interaction.guildId}:${interaction.user.id}`;

  if (!c.enabled) return reply.error(interaction, 'La verificación está desactivada.');

  if (action === 'start' || action === 'new') {
    const member = interaction.member;
    if (isVerified(member, cfg)) return reply.info(interaction, 'Ya estás verificado/a. 😉');
    const lockUntil = await locked.get(key);
    if (lockUntil && lockUntil > Date.now()) return reply.error(interaction, `Has fallado demasiadas veces. Podrás intentarlo de nuevo ${ts(lockUntil, 'R')}.`);
    const ageDays = (Date.now() - member.user.createdTimestamp) / 86_400_000;
    if (c.minAccountAgeDays > 0 && ageDays < c.minAccountAgeDays) {
      await logVerification(interaction.guild, `⛔ <@${member.id}> intentó verificarse con una cuenta demasiado nueva (creada ${ts(member.user.createdAt, 'R')}).`, '#EF4444');
      return reply.error(interaction, `Tu cuenta de Discord es demasiado nueva. Debe tener al menos **${c.minAccountAgeDays} días** para verificarte. Si crees que es un error, contacta con el staff.`);
    }
    if (c.captcha === 'questions') return startQuestions(interaction, cfg);
    if (c.captcha === 'button') return completeVerification(interaction, cfg);
    if (c.captcha === 'math') return sendMathCaptcha(interaction, key, cfg);
    return sendImageCaptcha(interaction, key, cfg);
  }

  if (action === 'enter') {
    const p = await pending.get(key);
    if (!p || p.expires < Date.now()) return reply.error(interaction, 'El captcha ha caducado. Pulsa de nuevo **Verificarme**.');
    return interaction.showModal(buildModal('verify:modal', 'Verificación', [
      { id: 'answer', label: 'Código de la imagen', placeholder: 'Ej: AB3K9Z', min: 6, max: 6 },
    ]));
  }

  if (action === 'modal') {
    const p = await pending.get(key);
    if (!p || p.expires < Date.now()) return reply.error(interaction, 'El captcha ha caducado. Pulsa de nuevo **Verificarme**.');
    const answer = getModalValue(interaction, 'answer').toUpperCase().replace(/\s/g, '');
    if (answer === p.answer) {
      await pending.delete(key);
      return completeVerification(interaction, cfg);
    }

    p.attempts += 1;
    await pending.set(key, p);
    const left = c.maxAttempts - p.attempts;
    if (left <= 0) {
      await pending.delete(key);
      const until = Date.now() + LOCK_MS;
      await locked.set(key, until);
      await logVerification(interaction.guild, `⚠️ <@${interaction.user.id}> ha fallado el captcha ${c.maxAttempts} veces y ha sido bloqueado/a 10 minutos.`, '#F59E0B');
      return reply.error(interaction, `Respuesta incorrecta. Has agotado los intentos; podrás volver a intentarlo ${ts(until, 'R')}.`);
    }
    if (c.captcha === 'math') {
      return reply.error(interaction, `Respuesta incorrecta. Te quedan **${left}** intento(s). Pulsa **Verificarme** para otra operación.`);
    }
    return sendImageCaptcha(interaction, key, cfg, `❌ Código incorrecto. Te quedan **${left}** intento(s). Aquí tienes una imagen nueva:`);
  }
  return null;
}


// ═════════════════════════ PREGUNTAS + REVISIÓN DEL STAFF ═════════════════════════
const PER_PAGE = 5; // Discord admite 5 casillas por formulario
const AI = 'ia'; // quién revisó la solicitud, cuando ha sido la IA sola
const DRAFT_TTL = 60 * 60_000;
const APP_TTL = 60 * 86_400_000;
const appKey = (gid, uid) => `vapp:${gid}:${uid}`;
const draftKey = (gid, uid) => `vqdraft:${gid}:${uid}`;
const coolKey = (gid, uid) => `vqcool:${gid}:${uid}`;

function questionList(c) {
  return (c.questions || []).filter((q) => q && String(q.label || '').trim()).slice(0, 15);
}
function pagesOf(c) {
  const qs = questionList(c);
  const pages = [];
  for (let i = 0; i < qs.length; i += PER_PAGE) pages.push(qs.slice(i, i + PER_PAGE).map((q, j) => ({ ...q, index: i + j })));
  return pages;
}

function introPayload(guild, cfg) {
  const c = cfg.verification;
  const total = questionList(c).length;
  const pages = Math.ceil(total / PER_PAGE);
  const embed = makeEmbed(cfg, {
    title: `📝 Solicitud de acceso · ${guild.name}`,
    description: `Para entrar en **${guild.name}** tienes que responder **${total} pregunta${total === 1 ? '' : 's'}**`
      + `${pages > 1 ? ` (en ${pages} partes)` : ''}.\n\n`
      + '**1.** Pulsa **Empezar** y responde con calma.\n**2.** Al terminar, el staff revisará tus respuestas.\n**3.** Te avisaremos por aquí cuando la acepten o la rechacen.\n\n'
      + '⏱️ Tienes **1 hora** para terminarlas. 🔒 Solo el staff verá tus respuestas.',
    color: c.color,
    thumbnail: guild.iconURL({ size: 256 }),
    footer: false,
  });
  return { embeds: [embed], components: [row(button(`vq:begin:${guild.id}`, 'Empezar', ButtonStyle.Primary, '📝'))] };
}

/** Pulsa «Verificarme» con el modo de preguntas: se le mandan por privado (o aquí si tiene los MD cerrados). */
async function startQuestions(interaction, cfg) {
  const c = cfg.verification;
  const { guild, user } = interaction;
  // Discord solo espera 3 segundos: se contesta ya y luego se abre el privado, aunque tarde
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!c.reviewChannel) {
    await noteLast(guild.id, 'sin canal');
    return reply.error(interaction, 'El staff aún no ha elegido el canal donde llegan las solicitudes. Avisa a un administrador.');
  }
  if (!questionList(c).length) return reply.error(interaction, 'No hay preguntas configuradas. Avisa a un administrador.');
  const blocked = await applicationBlock(guild.id, user.id);
  if (blocked) return reply.info(interaction, blocked);
  const intro = introPayload(guild, cfg);
  if (c.dmQuestions) {
    const { sent } = await sendQuestions(user, intro, guild.id);
    if (sent) {
      return respond(interaction, {
        embeds: [makeEmbed(cfg, { title: '📩 Mira tus mensajes privados', description: 'Te he enviado las preguntas por privado. Cuando las termines, se revisarán.', color: '#22C55E', footer: false })],
        components: [row(linkButton(`https://discord.com/channels/@me/${sent.channelId}`, 'Ir a las preguntas', '📨'))],
      });
    }
    return respond(interaction, { ...intro, content: '🔒 No te puedo escribir por privado (suele ser porque tienes los **mensajes privados cerrados**), así que puedes responder aquí mismo (solo lo ves tú):' });
  }
  return respond(interaction, intro);
}

// Cómo fue el último envío: por servidor (para el panel) y en total (para /api/health, sin datos de nadie)
const lastKey = (gid) => `vqlast:${gid}`;
async function noteLast(gid, why = null) {
  const at = Date.now();
  await Promise.all([db.kvSet(lastKey(gid), { at, why }, 30 * 86_400_000), db.kvSet('vqlast', { at, why }, 30 * 86_400_000)]).catch(() => {});
}

/** Manda las preguntas por privado. Si no se puede, devuelve el motivo tal como lo da Discord. */
async function sendQuestions(user, payload, gid) {
  let why = null;
  const sent = await user.send(payload).catch((e) => {
    why = e?.code === 50007 ? 'privados cerrados' : `error ${e?.code || e?.status || e?.name || ''}`.trim();
    if (e?.code !== 50007) console.error('[verificacion] preguntas', e?.code || '', e?.message);
    return null;
  });
  await noteLast(gid, why);
  return { sent, why };
}

/** Por qué ASTRIX no puede escribir en un canal (null si puede). */
async function channelWhy(guild, id) {
  if (!id) return 'none';
  const ch = await getTextChannel(guild, id);
  if (!ch) return 'gone';
  const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
  const can = me && ch.permissionsFor(me);
  return !can || can.has([P.ViewChannel, P.SendMessages, P.EmbedLinks]) ? null : 'perm';
}

/** Estado de las preguntas por privado, para el panel: si se mandan y, si no, qué falta. */
async function questionsStatus(guild) {
  const c = getConfig(guild.id).verification;
  const [panel, review, last] = await Promise.all([channelWhy(guild, c.channel), channelWhy(guild, c.reviewChannel), db.kvGet(lastKey(guild.id))]);
  return {
    enabled: !!c.enabled, mode: c.captcha, dm: !!c.dmQuestions, count: questionList(c).length, panel, review,
    role: (c.verifiedRoles || []).some((id) => guild.roles.cache.has(id)) || !!c.unverifiedRole, last: last || null,
  };
}

/** Deja las preguntas funcionando: las enciende y, si falta el canal de las respuestas, crea uno que solo ve el equipo. */
async function setupQuestions(guild) {
  const cfg = getConfig(guild.id);
  const c = cfg.verification;
  const next = { ...c, enabled: true, captcha: 'questions', dmQuestions: true };
  if (!questionList(c).length) next.questions = modules.find((m) => m.key === 'verification').fields.find((f) => f.key === 'questions').default;
  let made = null;
  if (['none', 'gone'].includes(await channelWhy(guild, c.reviewChannel))) {
    const see = (c.reviewRoles || []).length ? c.reviewRoles : [...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])];
    const staff = [...new Set(see)].filter((id) => id !== guild.id && guild.roles.cache.has(id)).slice(0, 20);
    const ch = await guild.client.rest.post(Routes.guildChannels(guild.id), { reason: 'Respuestas de la verificación', body: {
      type: 0, name: '📥・respuestas-verificacion', topic: 'Aquí llegan las respuestas de quien se verifica. Solo lo ve el equipo.',
      permission_overwrites: [
        { id: guild.id, type: 0, allow: '0', deny: String(P.ViewChannel) },
        ...staff.map((id) => ({ id, type: 0, allow: String(P.ViewChannel | P.ReadMessageHistory), deny: '0' })),
        { id: guild.client.user.id, type: 1, allow: String(P.ViewChannel | P.SendMessages | P.EmbedLinks | P.AttachFiles | P.ReadMessageHistory), deny: '0' },
      ],
    } });
    next.reviewChannel = ch.id;
    made = ch.name;
  }
  return { made, config: await setModule(guild.id, 'verification', next) };
}

/** Le manda las preguntas a quien está en el panel, tal como le llegan a la gente. */
async function testQuestions(user, guild) {
  const cfg = getConfig(guild.id);
  if (!questionList(cfg.verification).length) throw new Error('No hay preguntas escritas: añade alguna y guarda.');
  const intro = introPayload(guild, cfg);
  const { sent, why } = await sendQuestions(user, { ...intro, content: '🧪 Es una prueba desde el panel: así le llega a la gente.' }, guild.id);
  if (!sent) throw new Error(why === 'privados cerrados' ? 'No te ha podido llegar: tienes los mensajes privados cerrados. En Discord: clic derecho en el servidor → Ajustes de privacidad → Mensajes directos.' : `Discord no ha dejado mandarlo (${why}). Prueba otra vez en un minuto.`);
}

/** Cuántos servidores usan cada tipo de verificación y cuántos tienen las preguntas a medias (sin datos de nadie). */
function report(ids) {
  const list = ids.map((id) => peek(id)?.verification).filter((c) => c?.enabled);
  const qs = list.filter((c) => c.captcha === 'questions');
  return { questions: qs.length, other: list.length - qs.length, noChannel: qs.filter((c) => !c.reviewChannel).length, noPanel: qs.filter((c) => !c.channel).length, dmOff: qs.filter((c) => !c.dmQuestions).length };
}

/** Motivo por el que no puede enviar otra solicitud ahora (o null). */
async function applicationBlock(gid, uid) {
  const app = await db.kvGet(appKey(gid, uid));
  if (app?.status === 'pending') return '📨 Tu solicitud ya está enviada y el staff la está revisando. Te avisaremos por privado.';
  const cool = await db.kvGet(coolKey(gid, uid));
  if (cool && cool > Date.now()) return `Tu última solicitud fue rechazada. Podrás enviar otra ${ts(cool, 'R')}.`;
  return null;
}

function pageModal(guild, c, n, draft) {
  const pages = pagesOf(c);
  const page = pages[n];
  const title = pages.length > 1 ? `Solicitud · parte ${n + 1} de ${pages.length}` : 'Solicitud de acceso';
  return buildModal(`vq:page:${guild.id}:${n}`, title, page.map((q) => ({
    id: `q${q.index}`,
    label: q.label,
    placeholder: q.placeholder || undefined,
    style: q.long ? 'paragraph' : 'short',
    required: q.required !== false,
    max: q.long ? 1500 : 200,
    value: draft?.answers?.[q.index] || undefined,
  })));
}

function clip(text, max) {
  const t = String(text || '').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Quién la revisó: una persona o la IA (con su nota). */
const who = (app) => (app.reviewer === AI ? `la IA de ${brand.name}${app.grade === undefined ? '' : ` · nota **${String(app.grade).replace('.', ',')}/10**`}` : `<@${app.reviewer}>`);

/** Mensaje que ve el staff con todas las respuestas. */
function reviewPayload(cfg, app, extra = {}) {
  const c = cfg.verification;
  const n = app.questions.length;
  const per = Math.max(150, Math.min(1024, Math.floor(4200 / Math.max(1, n))));
  let truncated = false;
  const fields = app.questions.map((q, i) => {
    const a = String(app.answers[i] || '').trim();
    if (a.length > per) truncated = true;
    return { name: clip(`${i + 1}. ${q}`, 256), value: clip(a, per) || '*Sin respuesta*' };
  });
  const st = {
    pending: { color: c.color || '#3B82F6', text: '🕐 **Pendiente de revisión**' },
    accepted: { color: '#22C55E', text: `✅ **Aceptada** por ${who(app)} ${app.reviewedAt ? ts(app.reviewedAt, 'R') : ''}` },
    rejected: { color: '#EF4444', text: `❌ **Rechazada** por ${who(app)} ${app.reviewedAt ? ts(app.reviewedAt, 'R') : ''}${app.reason ? `\n**Motivo:** ${clip(app.reason, 500)}` : ''}` },
    left: { color: '#64748B', text: '🚪 **Ya no está en el servidor**' },
  }[app.status] || { color: c.color, text: '' };
  const embed = makeEmbed(cfg, {
    title: '📝 Solicitud de verificación',
    description: `<@${app.userId}> · \`${app.tag}\`\n🗓️ Cuenta creada ${ts(app.createdAt, 'R')} · 📥 Entró ${app.joinedAt ? ts(app.joinedAt, 'R') : '—'}\n\n${st.text}`,
    color: st.color,
    thumbnail: app.avatar || undefined,
    fields,
    footer: truncated ? 'Algunas respuestas están recortadas: el texto completo va en el archivo adjunto.' : undefined,
  });
  const components = app.status === 'pending'
    ? [row(button(`vq:accept:${app.userId}`, 'Aceptar', ButtonStyle.Success, '✅'), button(`vq:reject:${app.userId}`, 'Rechazar', ButtonStyle.Danger, '✖️'))]
    // Lo que rechaza la IA lo puede corregir el staff
    : app.status === 'rejected' && app.reviewer === AI ? [row(button(`vq:accept:${app.userId}`, 'Aceptar igualmente', ButtonStyle.Secondary, '✅'))] : [];
  const payload = { embeds: [embed], components, ...extra };
  if (truncated && extra.withFile) {
    const txt = app.questions.map((q, i) => `${i + 1}. ${q}\n${app.answers[i] || '(sin respuesta)'}\n`).join('\n');
    payload.files = [new AttachmentBuilder(Buffer.from(txt, 'utf8'), { name: `respuestas-${app.userId}.txt` })];
  }
  delete payload.withFile;
  return payload;
}

/** Da los roles de verificado de una vez. Si alguno no se puede, da los demás y devuelve el motivo. */
async function giveRoles(guild, member, ids, why) {
  // Los roles del servidor se guardan medio minuto: uno recién creado puede no estar todavía
  if (ids.some((id) => !guild.roles.cache.has(id))) await guild.roles.fetch(undefined, { force: true }).catch(() => {});
  const want = ids.filter((id) => guild.roles.cache.has(id) && !member.roles.cache.has(id));
  const can = want.filter((id) => botCanManageRole(guild, id));
  const bad = want.filter((id) => !can.includes(id)).map((id) => `«${guild.roles.cache.get(id).name}»`);
  if (ids.length && !ids.some((id) => guild.roles.cache.has(id))) return 'El rol de verificado ya no existe: hay que elegir otro en el panel.';
  try {
    if (can.length) await member.roles.add(can.length > 1 ? can : can[0], why);
  } catch (e) { return e.message; }
  return bad.length ? `No puedo dar ${bad.join(', ')}: mi rol debe estar por encima.` : null;
}

async function setRole(guild, member, roleId, add, why) {
  if (!roleId || !member) return null;
  if (add === member.roles.cache.has(roleId)) return null;
  if (!botCanManageRole(guild, roleId)) return `No puedo ${add ? 'dar' : 'quitar'} el rol <@&${roleId}> (mi rol debe estar por encima).`;
  return (add ? member.roles.add(roleId, why) : member.roles.remove(roleId, why)).then(() => null).catch((e) => e.message);
}

async function submitApplication(interaction, cfg, guild, member, draft) {
  const c = cfg.verification;
  const qs = questionList(c);
  const channel = await getTextChannel(guild, c.reviewChannel);
  if (!channel) return reply.error(interaction, 'No encuentro el canal de solicitudes. Avisa a un administrador.');
  const user = member.user;
  const app = {
    status: 'pending',
    userId: user.id,
    tag: user.tag,
    avatar: user.displayAvatarURL({ size: 128 }),
    createdAt: user.createdTimestamp,
    joinedAt: member.joinedTimestamp || null,
    questions: qs.map((q) => q.label),
    answers: qs.map((q, i) => String(draft.answers?.[i] || '').slice(0, 1500)),
    at: Date.now(),
  };
  const ping = c.mentionReviewers && c.reviewRoles.length ? c.reviewRoles.map((r) => `<@&${r}>`).join(' ') : undefined;
  const msg = await channel.send({ ...reviewPayload(cfg, app, { withFile: true }), content: ping, allowedMentions: { roles: c.reviewRoles } }).catch((e) => {
    console.error('[verificacion] solicitud', e.message);
    return null;
  });
  if (!msg) return reply.error(interaction, 'No he podido enviar tu solicitud al staff (no puedo escribir en su canal). Avisa a un administrador.');
  app.channelId = msg.channelId;
  app.messageId = msg.id;
  await db.kvSet(appKey(guild.id, user.id), app, APP_TTL);
  await db.kvDel(draftKey(guild.id, user.id));
  // La IA da su opinión debajo de la solicitud (en segundo plano: el jugador no espera)
  const aiStaff = require('./aiStaff');
  const auto = c.aiReview && await require('./ai').usable(guild.id, cfg);
  const err = await setRole(guild, member, c.pendingRole, true, 'Solicitud de verificación enviada');
  if (err) console.error('[verificacion]', err);
  await logVerification(guild, `📨 <@${user.id}> (\`${user.tag}\`) ha enviado su solicitud de verificación → ${msg.url}`, '#3B82F6');
  // Después de poner el rol de espera: si la IA decide sola, lo quita ella
  aiStaff.later(aiStaff.interviewAdvice(guild.client, guild.id, cfg, app, auto ? { min: c.aiMin, decide: (r) => aiDecision(guild, cfg, app, r) } : {}));
  const done = {
    embeds: [makeEmbed(cfg, { title: '📨 ¡Solicitud enviada!', description: auto ? `Tus respuestas para **${guild.name}** se están corrigiendo ahora mismo. En un momento te llegará el resultado por privado. 🙌` : `Tus respuestas ya están en manos del staff de **${guild.name}**. Te avisaremos por privado en cuanto la revisen. 🙌`, color: '#22C55E', footer: false })],
    components: [],
  };
  return interaction.isFromMessage?.() ? interaction.update(done) : respond(interaction, done);
}

/**
 * Acepta o rechaza una solicitud: roles, aviso por privado, registro y ficha guardada. `by`: quien la revisa; sin él, la IA.
 * Devuelve los problemas que haya habido (roles que no se pueden dar…).
 */
async function review(guild, cfg, app, { accept, by = null, reason = '', grade }) {
  const c = cfg.verification;
  const target = app.userId;
  const member = await guild.members.fetch({ user: target, force: true }).catch(() => null);
  const user = member?.user || await guild.client.users.fetch(target).catch(() => null);
  const errors = [];
  app.reviewer = by?.id || AI;
  app.reviewedAt = Date.now();
  if (by) delete app.grade; else app.grade = grade;
  const name = by ? by.tag : `la IA de ${brand.name}`;

  if (accept) {
    delete app.reason;
    if (!member) {
      app.status = 'left';
    } else {
      app.status = 'accepted';
      for (const e of [
        await giveRoles(guild, member, c.verifiedRoles, `Solicitud aceptada por ${name}`),
        await setRole(guild, member, c.unverifiedRole, false, 'Verificación completada'),
        await setRole(guild, member, c.pendingRole, false, 'Solicitud revisada'),
      ]) if (e) errors.push(e);
      await db.kvDel(coolKey(guild.id, target));
      if (user) await dm(user, buildDm(member, guild, { ...cfg, verification: { ...c, captcha: 'questions' } }));
      await logVerification(guild, `✅ Solicitud de <@${target}> **aceptada** por ${who(app)}.`, '#22C55E');
    }
  } else {
    app.status = 'rejected';
    app.reason = reason;
    const e = await setRole(guild, member, c.pendingRole, false, 'Solicitud rechazada');
    if (e) errors.push(e);
    const until = c.retryHours > 0 ? Date.now() + c.retryHours * 3_600_000 : 0;
    if (until) await db.kvSet(coolKey(guild.id, target), until, c.retryHours * 3_600_000);
    if (user && member) {
      const button = c.buttonLabel || 'Verificarme';
      await dm(user, { embeds: [makeEmbed(cfg, {
        title: '❌ Solicitud rechazada',
        description: `${fill(c.rejectMessage, userVars(member, guild, cfg))}${by ? '' : `\n\n**Nota:** ${String(grade).replace('.', ',')}/10 (hace falta un ${c.aiMin})`}${reason ? `\n\n**Motivo:** ${reason}` : ''}\n\n${until ? `Podrás volver a intentarlo ${ts(until, 'R')} pulsando **${button}** en el servidor.` : `Puedes volver a intentarlo cuando quieras pulsando **${button}** en el servidor.`}`,
        color: '#EF4444',
        thumbnail: guild.iconURL({ size: 128 }),
      })] });
    }
    await logVerification(guild, `❌ Solicitud de <@${target}> **rechazada** por ${who(app)}.${reason ? `\n**Motivo:** ${clip(reason, 300)}` : ''}`, '#EF4444');
  }
  await db.kvSet(appKey(guild.id, target), app, APP_TTL);
  return errors;
}

/** La IA ha puesto nota y decide sola. Devuelve cómo queda la solicitud, o null si alguien del staff se ha adelantado. */
async function aiDecision(guild, cfg, sent, { ok, grade, reason }) {
  const key = `vqreview:${guild.id}:${sent.userId}`;
  if (!(await db.lock(key, 30_000))) return null;
  try {
    const app = await db.kvGet(appKey(guild.id, sent.userId));
    if (app?.status !== 'pending' || app.messageId !== sent.messageId) return null;
    const errors = await review(guild, cfg, app, { accept: ok, grade, reason: ok ? '' : reason });
    const channel = await getTextChannel(guild, app.channelId);
    await channel?.messages.edit(app.messageId, { ...reviewPayload(cfg, app), ...(errors.length ? { content: `⚠️ ${errors[0]}` } : {}) }).catch((e) => console.error('[verificacion] solicitud', e.message));
    if (errors.length) console.error('[verificacion]', errors.join(' | '));
    return app.status;
  } finally {
    await db.kvDel(key).catch(() => {});
  }
}

/** Botones y formularios de las preguntas (en privado o en el servidor) y la revisión del staff. */
async function handleQuestions(interaction, action, args, ctx = {}) {
  const guild = interaction.guild || ctx.guild;
  if (!guild) return null;
  const cfg = getConfig(guild.id);
  const c = cfg.verification;
  const uid = interaction.user.id;

  // ── Lado del usuario ──
  if (['begin', 'next', 'page'].includes(action)) {
    if (!c.enabled || c.captcha !== 'questions') return reply.error(interaction, 'Este formulario ya no está activo. Vuelve a pulsar **Verificarme** en el servidor.');
    const member = interaction.member || await guild.members.fetch(uid).catch(() => null);
    if (!member) return reply.error(interaction, `Ya no estás en **${guild.name}**.`);
    if (isVerified(member, cfg)) return reply.info(interaction, 'Ya estás verificado/a. 😉');
    const blocked = await applicationBlock(guild.id, uid);
    if (blocked) return reply.info(interaction, blocked);
    const pages = pagesOf(c);
    const draft = (await db.kvGet(draftKey(guild.id, uid))) || { answers: {} };

    if (action === 'begin' || action === 'next') {
      const n = action === 'begin' ? 0 : Math.max(0, Math.min(pages.length - 1, Number(args[1]) || 0));
      return interaction.showModal(pageModal(guild, c, n, draft));
    }
    // Formulario enviado
    const n = Number(args[1]) || 0;
    for (const q of pages[n] || []) draft.answers[q.index] = clip(getModalValue(interaction, `q${q.index}`), q.long ? 1500 : 200);
    if (n + 1 < pages.length) {
      await db.kvSet(draftKey(guild.id, uid), draft, DRAFT_TTL);
      const next = {
        embeds: [makeEmbed(cfg, { title: `✅ Parte ${n + 1} de ${pages.length} guardada`, description: 'Pulsa **Continuar** para seguir con las preguntas.', color: c.color, footer: false })],
        components: [row(button(`vq:next:${guild.id}:${n + 1}`, `Continuar (${n + 2}/${pages.length})`, ButtonStyle.Primary, '➡️'))],
      };
      return interaction.isFromMessage?.() ? interaction.update(next) : respond(interaction, next);
    }
    return submitApplication(interaction, cfg, guild, member, draft);
  }

  // ── Lado del staff ──
  if (!['accept', 'reject', 'rejectmodal'].includes(action)) return null;
  if (!canUse(interaction.member, cfg, c.reviewRoles, 'staff')) return reply.error(interaction, 'No tienes permiso para revisar solicitudes de verificación.');
  const target = /^\d{16,21}$/.test(args[0] || '') ? args[0] : null;
  const app = target ? await db.kvGet(appKey(guild.id, target)) : null;
  if (!app) return reply.error(interaction, 'No encuentro esta solicitud (puede que sea muy antigua).');
  // Un rechazo de la IA se puede corregir desde su propio mensaje (si no ha enviado otra después)
  const undo = action === 'accept' && app.status === 'rejected' && app.reviewer === AI && (!interaction.message?.id || interaction.message.id === app.messageId);
  if (app.status !== 'pending' && !undo) return reply.info(interaction, 'Esta solicitud ya fue revisada.');

  if (action === 'reject') {
    return interaction.showModal(buildModal(`vq:rejectmodal:${target}`, 'Rechazar solicitud', [
      { id: 'reason', label: 'Motivo (se le enviará por privado)', style: 'paragraph', required: false, max: 500, placeholder: 'Ej: Respuestas muy cortas sobre MG y PG' },
    ]));
  }
  // Que dos personas del staff no la revisen a la vez
  if (!(await db.lock(`vqreview:${guild.id}:${target}`, 30_000))) return reply.info(interaction, 'Otra persona del staff la está revisando ahora mismo.');
  try {
    const errors = await review(guild, cfg, app, { accept: action === 'accept', by: interaction.user, reason: action === 'accept' ? '' : getModalValue(interaction, 'reason') || '' });
    const updated = reviewPayload(cfg, app);
    if (interaction.isFromMessage?.() || interaction.isButton()) await interaction.update(updated);
    else await respond(interaction, updated);
    if (errors.length) {
      console.error('[verificacion]', errors.join(' | '));
      await interaction.followUp({ content: `⚠️ ${errors[0]}`, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  } finally {
    await db.kvDel(`vqreview:${guild.id}:${target}`).catch(() => {});
  }
  return null;
}

module.exports = { questionsStatus, setupQuestions, testQuestions, report, publishPanel, panelPayload, verifyImage, buildDm, dmVerified, components: { verify: handle, vq: handleQuestions }, handleQuestions, MessageFlags };
