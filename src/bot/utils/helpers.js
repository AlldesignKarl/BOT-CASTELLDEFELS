const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
  LabelBuilder, StringSelectMenuBuilder, ChannelType, parseEmoji,
} = require('discord.js');
const { getConfig } = require('../../config');

/** Envía un mensaje al canal de logs del módulo (o al general si no hay). */
async function sendLog(guild, channelId, payload) {
  try {
    const cfg = getConfig(guild.id);
    const id = channelId || cfg.general.logChannel;
    if (!id) return null;
    const channel = guild.channels.cache.get(id) || await guild.channels.fetch(id).catch(() => null);
    if (!channel?.isTextBased?.()) return null;
    return await channel.send(payload);
  } catch (err) {
    console.error('[log]', err?.message || err);
    return null;
  }
}

/** Obtiene un canal de texto del servidor por id (o null). */
async function getTextChannel(guild, id) {
  if (!id) return null;
  const ch = guild.channels.cache.get(id) || await guild.channels.fetch(id).catch(() => null);
  if (!ch) return null;
  // También los de voz y escenario: tienen chat de texto propio
  if (![ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread].includes(ch.type)) return null;
  return ch;
}

async function dm(user, payload) {
  try {
    await user.send(payload);
    return true;
  } catch {
    return false;
  }
}

/** Crea un modal. inputs: [{ id, label, style, required, placeholder, value, min, max, description }] */
function buildModal(customId, title, inputs) {
  const modal = new ModalBuilder().setCustomId(customId).setTitle(title.slice(0, 45));
  const labels = inputs.slice(0, 5).map((inp) => {
    const label = new LabelBuilder().setLabel(inp.label.slice(0, 45));
    if (inp.description) label.setDescription(inp.description.slice(0, 100));
    if (inp.type === 'select') {
      const select = new StringSelectMenuBuilder()
        .setCustomId(inp.id)
        .setRequired(inp.required !== false)
        .addOptions(inp.options.slice(0, 25).map((o) => ({ label: o.label, value: o.value, default: !!o.default })));
      if (inp.placeholder) select.setPlaceholder(inp.placeholder);
      label.setStringSelectMenuComponent(select);
    } else {
      const ti = new TextInputBuilder()
        .setCustomId(inp.id)
        .setStyle(inp.style === 'paragraph' ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setRequired(inp.required !== false);
      if (inp.placeholder) ti.setPlaceholder(inp.placeholder.slice(0, 100));
      if (inp.value) ti.setValue(String(inp.value).slice(0, inp.max || 4000));
      if (inp.min) ti.setMinLength(inp.min);
      if (inp.max) ti.setMaxLength(inp.max);
      label.setTextInputComponent(ti);
    }
    return label;
  });
  modal.addLabelComponents(...labels);
  return modal;
}

function getModalValue(interaction, id) {
  try {
    const field = interaction.fields.getField(id);
    if (Array.isArray(field?.values)) return field.values[0] ?? '';
    return (field?.value ?? '').trim();
  } catch {
    return '';
  }
}

function button(customId, label, style = ButtonStyle.Secondary, emoji, disabled = false) {
  const b = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);
  if (emoji) b.setEmoji(emoji);
  return b;
}

function linkButton(url, label, emoji) {
  const b = new ButtonBuilder().setURL(url).setLabel(label).setStyle(ButtonStyle.Link);
  if (emoji) b.setEmoji(emoji);
  return b;
}

function row(...components) {
  return new ActionRowBuilder().addComponents(...components.flat().filter(Boolean));
}

/** Desactiva todos los componentes de un mensaje. */
function disableComponents(message) {
  return (message?.components || []).map((r) => {
    const newRow = ActionRowBuilder.from(r);
    newRow.components.forEach((c) => c.setDisabled?.(true));
    return newRow;
  });
}

function safeEmoji(e) {
  if (!e) return undefined;
  const parsed = parseEmoji(e);
  if (!parsed) return undefined;
  if (parsed.id) return { id: parsed.id, name: parsed.name, animated: parsed.animated };
  return { name: parsed.name };
}

/** Lee un id de usuario de una mención o número. */
function parseUserId(input) {
  const m = String(input || '').match(/^(?:<@!?)?(\d{16,21})>?$/);
  return m ? m[1] : null;
}

/** Ejecuta `fn` como mucho una vez cada `wait` ms por clave. */
const timers = new Map();
function debounce(key, wait, fn) {
  if (timers.has(key)) return;
  timers.set(key, setTimeout(async () => {
    timers.delete(key);
    try {
      await fn();
    } catch (err) {
      console.error('[debounce]', key, err?.message || err);
    }
  }, wait));
}

function parseAmount(input, max) {
  const s = String(input || '').trim().toLowerCase().replace(/\./g, '').replace(',', '.');
  if (['todo', 'all', 'max', 'todo el dinero'].includes(s)) return max;
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return NaN;
  let n = parseFloat(m[1]);
  if (m[2] === 'k') n *= 1_000;
  if (m[2] === 'm') n *= 1_000_000;
  return Math.floor(n);
}

module.exports = {
  sendLog,
  getTextChannel,
  dm,
  buildModal,
  getModalValue,
  button,
  linkButton,
  row,
  disableComponents,
  safeEmoji,
  parseUserId,
  debounce,
  parseAmount,
  ButtonStyle,
};
