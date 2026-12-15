const crypto = require('crypto');
const { AttachmentBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const db = require('../../database');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars, reply, respond } = require('../utils/embeds');
const { getTextChannel, buildModal, getModalValue, button, row, sendLog } = require('../utils/helpers');
const { captchaImage, randomCode } = require('../utils/images');
const { botCanManageRole } = require('../utils/permissions');
const { ts } = require('../utils/time');
const { withBanner, keepBanner } = require('../utils/premium');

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
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: fill(c.description, vars),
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
  await channel.send(await withBanner(guild, panelPayload(guild), { kind: 'verify', subtitle: 'Pulsa el botón para acceder al servidor' }));
  return channel;
}

async function logVerification(guild, text, color) {
  const cfg = getConfig(guild.id);
  await sendLog(guild, cfg.verification.logChannel, { embeds: [makeEmbed(cfg, { title: '🛡️ Verificación', description: text, color, footer: false })] });
}

async function completeVerification(interaction, cfg) {
  const c = cfg.verification;
  const member = interaction.member;
  const errors = [];
  if (c.verifiedRole) {
    if (botCanManageRole(interaction.guild, c.verifiedRole)) await member.roles.add(c.verifiedRole, 'Verificación completada').catch((e) => errors.push(e.message));
    else errors.push('No puedo dar el rol de verificado (revisa que mi rol esté por encima).');
  }
  if (c.unverifiedRole && member.roles.cache.has(c.unverifiedRole)) {
    if (botCanManageRole(interaction.guild, c.unverifiedRole)) await member.roles.remove(c.unverifiedRole, 'Verificación completada').catch((e) => errors.push(e.message));
  }
  pending.delete(`${interaction.guildId}:${interaction.user.id}`);
  const vars = userVars(member, interaction.guild, cfg);
  await logVerification(interaction.guild, `✅ <@${member.id}> (\`${member.user.tag}\`) se ha verificado.\nCuenta creada ${ts(member.user.createdAt, 'R')}.`, '#22C55E');
  if (errors.length) {
    console.error('[verificacion]', errors.join(' | '));
    return reply.warning(interaction, `Has superado el captcha, pero hubo un problema al darte el rol. Avisa al staff.\n\`${errors[0]}\``);
  }
  return reply.success(interaction, fill(c.successMessage, vars));
}

function isVerified(member, cfg) {
  const c = cfg.verification;
  if (c.verifiedRole) return member.roles.cache.has(c.verifiedRole);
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

module.exports = { publishPanel, panelPayload, components: { verify: handle }, MessageFlags };
