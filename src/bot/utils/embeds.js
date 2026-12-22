const { EmbedBuilder, MessageFlags } = require('discord.js');
const { isValidUrl } = require('../../config');

const COLORS = {
  success: 0x22c55e,
  error: 0xef4444,
  warning: 0xf59e0b,
  info: 0x3b82f6,
};

function toColor(hex, fallback = 0x5865f2) {
  if (typeof hex === 'number') return hex;
  if (typeof hex === 'string' && /^#?[0-9a-f]{6}$/i.test(hex)) return parseInt(hex.replace('#', ''), 16);
  return fallback;
}

/** Sustituye {variables} en un texto. */
function fill(text, vars = {}) {
  return String(text ?? '').replace(/\{([\w.]+)\}/g, (match, key) => (vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : match));
}

function formatDate(date = new Date(), tz = 'Europe/Madrid') {
  try {
    return new Intl.DateTimeFormat('es-ES', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  } catch {
    return date.toLocaleDateString('es-ES');
  }
}

/** Variables disponibles para un miembro/usuario. */
function userVars(user, guild, cfg) {
  const member = user?.user ? user : null;
  const u = member ? member.user : user;
  return {
    user: u ? `<@${u.id}>` : '',
    'user.name': member?.displayName || u?.globalName || u?.username || '',
    'user.tag': u?.tag || u?.username || '',
    'user.id': u?.id || '',
    'user.avatar': u?.displayAvatarURL?.({ extension: 'png', size: 256 }) || '',
    server: cfg?.general?.serverName || guild?.name || require('./guildNames').get(cfg?._guildId) || '',
    'server.name': guild?.name || '',
    memberCount: guild?.memberCount ?? '',
    date: formatDate(new Date(), cfg?.general?.timezone),
  };
}

function truncate(str, max) {
  const s = String(str ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * Crea un embed con el estilo del servidor.
 * opts: { title, description, color, image, thumbnail, footer, timestamp, author, fields, url }
 */
function makeEmbed(cfg, opts = {}) {
  const e = new EmbedBuilder().setColor(toColor(opts.color, toColor(cfg?.general?.embedColor)));
  if (opts.author) e.setAuthor(opts.author);
  if (opts.title) e.setTitle(truncate(opts.title, 256));
  if (opts.url && isValidUrl(opts.url)) e.setURL(opts.url);
  if (opts.description) e.setDescription(truncate(opts.description, 4096));
  if (opts.image && (isValidUrl(opts.image) || String(opts.image).startsWith('attachment://'))) e.setImage(opts.image);
  if (opts.thumbnail && (isValidUrl(opts.thumbnail) || String(opts.thumbnail).startsWith('attachment://'))) e.setThumbnail(opts.thumbnail);
  if (opts.fields?.length) {
    e.addFields(opts.fields.slice(0, 25).map((f) => ({
      name: truncate(f.name || '​', 256),
      value: truncate(f.value || '​', 1024),
      inline: !!f.inline,
    })));
  }
  if (opts.footer !== false) {
    const text = opts.footer || cfg?.general?.footerText || cfg?.general?.serverName || require('./guildNames').get(cfg?._guildId);
    if (text) {
      const icon = cfg?.general?.footerIcon;
      e.setFooter({ text: truncate(text, 2048), iconURL: icon && isValidUrl(icon) ? icon : undefined });
    }
  }
  if (opts.timestamp !== false) e.setTimestamp(opts.timestamp instanceof Date || typeof opts.timestamp === 'number' ? opts.timestamp : new Date());
  return e;
}

function simpleEmbed(type, text, title) {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  // Si el texto ya empieza por un emoji, no se pone otro delante
  const own = /^\s*(\p{Extended_Pictographic}|<a?:\w+:\d+>)/u.test(String(text));
  const e = new EmbedBuilder().setColor(COLORS[type] || COLORS.info).setDescription(`${own ? '' : icons[type] || ''} ${text}`.trim());
  if (title) e.setTitle(title);
  return e;
}

/** Responde (o edita la respuesta) de forma segura, siempre en privado por defecto. */
async function respond(interaction, payload, { ephemeral = true } = {}) {
  const data = typeof payload === 'string' ? { content: payload } : { ...payload };
  try {
    if (interaction.deferred && !interaction.replied) return await interaction.editReply(data);
    if (interaction.replied) return await interaction.followUp({ ...data, flags: ephemeral ? MessageFlags.Ephemeral : undefined });
    return await interaction.reply({ ...data, flags: ephemeral ? MessageFlags.Ephemeral : undefined });
  } catch (err) {
    console.error('[respond]', err?.message || err);
    return null;
  }
}

const reply = {
  success: (i, text, title) => respond(i, { embeds: [simpleEmbed('success', text, title)] }),
  error: (i, text, title) => respond(i, { embeds: [simpleEmbed('error', text, title)] }),
  warning: (i, text, title) => respond(i, { embeds: [simpleEmbed('warning', text, title)] }),
  info: (i, text, title) => respond(i, { embeds: [simpleEmbed('info', text, title)] }),
};

/** Divide un texto largo en trozos de como máximo `size` caracteres respetando saltos de línea. */
function chunkText(text, size = 4000) {
  const out = [];
  let rest = String(text || '');
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(' ', size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  if (rest.length) out.push(rest);
  return out;
}

function money(cfg, amount) {
  const n = Math.round(Number(amount) || 0);
  const s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${n < 0 ? '-' : ''}${s} ${cfg.economy.currency}`.trim();
}

module.exports = {
  COLORS,
  toColor,
  fill,
  userVars,
  makeEmbed,
  simpleEmbed,
  respond,
  reply,
  truncate,
  chunkText,
  formatDate,
  money,
};
