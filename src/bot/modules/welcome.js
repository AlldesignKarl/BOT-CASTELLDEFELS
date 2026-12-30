const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { getConfig } = require('../../config');
const { makeEmbed, fill, userVars } = require('../utils/embeds');
const { getTextChannel, sendLog, row, linkButton } = require('../utils/helpers');
const { memberCard, withBanner } = require('../utils/premium');
const { publicBase } = require('../utils/storedImages');
const { ANIM_PATH } = require('../utils/anim');
const { botCanManageRole } = require('../utils/permissions');
const moderation = require('./moderation');

/** Construye el mensaje de bienvenida o despedida para un miembro. kind: 'welcome' | 'goodbye' */
async function buildMemberMessage(member, kind) {
  const cfg = getConfig(member.guild.id);
  const c = cfg[kind];
  const user = member.user || member;
  const vars = userVars(member.user ? member : user, member.guild, cfg);
  const files = [];
  let image = c.image || null;

  // Animación del logo: siempre debajo del mensaje, que es donde se ve quién entra o sale
  const anim = c.mode !== 'embed' && !c.image && c.cardStyle === 'astrix' ? animationImage() : null;
  if (anim) {
    image = anim.url;
    if (anim.file) files.push(anim.file);
  } else if (c.mode !== 'embed' && !c.image) {
    const buf = await memberCard({
      kind,
      avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
      title: fill(c.cardTitle, vars),
      name: vars['user.name'],
      subtitle: fill(c.cardSubtitle, vars),
      background: c.cardBackground,
      style: c.cardStyle === 'pase' ? 'pase' : 'foto',
      accent: c.color,
      serverName: vars.server || member.guild.name,
      serverIcon: member.guild.iconURL?.({ extension: 'png', size: 256 }),
      memberCount: member.guild.memberCount,
      date: vars.date,
      userId: user.id,
    }).catch((e) => { console.error('[tarjeta]', e?.message || e); return null; });
    if (buf) {
      const name = kind === 'welcome' ? 'bienvenida.jpg' : 'despedida.jpg';
      files.push(new AttachmentBuilder(buf, { name }));
      image = `attachment://${name}`;
    }
  }

  const content = kind === 'welcome' && c.mention ? `<@${user.id}>` : undefined;

  if (c.mode === 'card' && files.length && !anim) {
    return { content, files, allowedMentions: { users: [user.id] } };
  }
  const embed = makeEmbed(cfg, {
    title: fill(c.title, vars),
    description: fill(c.message, vars),
    color: c.color,
    image,
    thumbnail: c.thumbnail ? user.displayAvatarURL({ extension: 'png', size: 256 }) : null,
  });
  return { content, embeds: [embed], files, allowedMentions: { users: [user.id] } };
}

// Logo de ASTRIX que se rompe en píxeles y se vuelve a formar (un GIF: Discord no deja vídeos dentro del mensaje)
let animation;
function glitchGif() {
  if (animation === undefined) {
    try { animation = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'assets', 'anim', 'astrix-glitch.gif')); } catch { animation = null; }
  }
  return animation;
}

/** La animación para un mensaje: { url, file? }. Por enlace fijo; sin web pública (bot en local), adjunta. */
function animationImage() {
  const base = publicBase();
  if (base) return { url: base + ANIM_PATH };
  const gif = glitchGif();
  return gif ? { url: 'attachment://astrix.gif', file: new AttachmentBuilder(gif, { name: 'astrix.gif' }) } : null;
}

/** Mensaje privado con la animación del logo debajo y el botón para ir al servidor. Por enlace: subirla en cada privado cargaría el bot en una avalancha de entradas. */
function animatedDm(guild, cfg, { title, description, color, animation: on = true }) {
  const anim = on !== false ? animationImage() : null;
  const embed = makeEmbed(cfg, {
    title, description, color,
    thumbnail: guild.iconURL?.({ extension: 'png', size: 256 }) || null,
    image: anim?.url || null,
  });
  return {
    embeds: [embed],
    files: anim?.file ? [anim.file] : [],
    components: [row(linkButton(`https://discord.com/channels/${guild.id}`, 'Ir al servidor', '🏠'))],
  };
}

/** Mensaje privado de bienvenida. */
function buildDm(member) {
  const { guild } = member;
  const cfg = getConfig(guild.id);
  const c = cfg.welcome;
  const vars = userVars(member, guild, cfg);
  return animatedDm(guild, cfg, { title: fill(c.dmTitle, vars), description: fill(c.dmMessage, vars), color: c.color, animation: c.dmAnimation });
}

/** Lista negra y roles de entrada. Devuelve false si no puede pasar. */
async function admit(member) {
  const cfg = getConfig(member.guild.id);

  // 1) Blacklist: si está en la lista negra se aplica la acción y no se da la bienvenida
  const blocked = await moderation.enforceBlacklistOnJoin(member).catch((e) => {
    console.error('[blacklist]', e?.message);
    return false;
  });
  if (blocked) return false;

  // 2) Rol de no verificado + roles automáticos
  const roles = [...cfg.welcome.autoRoles];
  if (cfg.verification.enabled && cfg.verification.unverifiedRole) roles.push(cfg.verification.unverifiedRole);
  const valid = roles.filter((r) => botCanManageRole(member.guild, r));
  if (valid.length) await member.roles.add(valid, 'Roles automáticos de entrada').catch((e) => console.error('[autoroles]', e?.message));

  return true;
}

/** Mensaje de bienvenida (y privado) para una persona. */
async function greet(member) {
  const cfg = getConfig(member.guild.id);
  if (await require('./memberLimit').paused(member.guild.id)) return;
  // 3) Mensaje de bienvenida
  if (cfg.welcome.enabled && cfg.welcome.channel) {
    const channel = await getTextChannel(member.guild, cfg.welcome.channel);
    if (channel) await channel.send(await buildMemberMessage(member, 'welcome')).catch((e) => console.error('[bienvenida]', e?.message));
  }

  // 4) Mensaje privado
  if (cfg.welcome.enabled && cfg.welcome.dmEnabled && cfg.welcome.dmMessage) {
    await require('../utils/bitmaps').sendInTurn(() => member.user.send(buildDm(member))).then(() => { dmStats.sent++; dmStats.last = 'enviado'; }, (e) => {
      dmStats.failed++;
      dmStats.last = e?.code === 50007 ? 'privados cerrados' : `error ${e?.code || e?.status || e?.name || ''}`.trim();
      if (e?.code !== 50007) console.error('[bienvenida] privado', e?.message);
    });
  }
}

// Cómo van los privados desde que se encendió este proceso (sin datos de nadie)
const dmStats = { sent: 0, failed: 0, last: null };
/** Resumen de los privados de bienvenida: en cuántos servidores están encendidos y si están saliendo. */
function dmReport(guildIds) {
  const { peek } = require('../../config');
  const list = guildIds.map((id) => peek(id)?.welcome).filter(Boolean);
  return { on: list.filter((c) => c.enabled && c.dmEnabled).length, moduleOff: list.filter((c) => !c.enabled && c.dmEnabled).length, known: list.length, ...dmStats };
}

async function onMemberJoin(member) {
  if (await admit(member)) await greet(member);
}

/**
 * Entra mucha gente de golpe (una mudanza): un solo mensaje para todos en vez de decenas de imágenes,
 * que Discord frenaría. Sin privados: mandar muchos seguidos hace que Discord marque al bot como spam.
 */
async function greetMany(guild, ids) {
  const cfg = getConfig(guild.id);
  const c = cfg.welcome;
  if (!c.enabled || !c.channel || !ids.length || await require('./memberLimit').paused(guild.id)) return 0;
  const channel = await getTextChannel(guild, c.channel);
  if (!channel) return 0;
  const vars = { ...userVars(null, guild, cfg), user: '**todos**', 'user.name': 'todos', 'user.tag': 'todos', 'user.id': '' };
  const anim = c.mode !== 'embed' && !c.image && c.cardStyle === 'astrix' ? animationImage() : null;
  let sent = 0;
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    const embed = makeEmbed(cfg, {
      title: `👋 ¡Bienvenidos! ${part.length === 1 ? 'Una persona nueva' : `${part.length} personas nuevas`}`,
      description: fill(c.message, vars),
      color: c.color,
      image: c.image || anim?.url || null,
    });
    const payload = { content: c.mention ? part.map((id) => `<@${id}>`).join(' ') : undefined, embeds: [embed], allowedMentions: { users: part } };
    if (anim?.file) payload.files = [anim.file];
    const full = c.mode === 'embed' || anim ? payload : await withBanner(guild, payload, { kind: 'verify', eyebrow: 'Nuevos miembros', title: '¡Bienvenidos!', subtitle: `Ya somos ${guild.memberCount} personas` });
    await channel.send(full).then(() => { sent += part.length; }).catch((e) => console.error('[bienvenida]', e?.message));
  }
  return sent;
}

async function onMemberLeave(member) {
  const cfg = getConfig(member.guild.id);
  if (!cfg.goodbye.enabled || !cfg.goodbye.channel) return;
  if (!member.user || await require('./memberLimit').paused(member.guild.id)) return;
  // Si el usuario está en la blacklist no se despide
  if (await moderation.isBlacklisted(member.guild.id, member.id)) return;
  const channel = await getTextChannel(member.guild, cfg.goodbye.channel);
  if (channel) await channel.send(await buildMemberMessage(member, 'goodbye')).catch((e) => console.error('[despedida]', e?.message));
}

/** Envía una prueba de bienvenida/despedida al canal configurado. */
async function sendTest(guild, member, kind) {
  const cfg = getConfig(guild.id);
  const channel = await getTextChannel(guild, cfg[kind].channel);
  if (!channel) throw new Error(`No hay canal de ${kind === 'welcome' ? 'bienvenida' : 'despedida'} configurado o el bot no puede verlo.`);
  const payload = await buildMemberMessage(member, kind);
  await channel.send({ ...payload, content: `🧪 **Prueba** ${payload.content || ''}`.trim() });
  return channel;
}

module.exports = { dmReport, animatedDm, buildDm, glitchGif, animationImage, buildMemberMessage, admit, greet, greetMany, onMemberJoin, onMemberLeave, sendTest, sendLog };
