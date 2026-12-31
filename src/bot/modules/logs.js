/**
 * Registros (logs): qué ha pasado en el servidor y quién lo ha hecho.
 *
 * Funciona igual en Vercel (sin conexión permanente) y con la pieza 24/7:
 *  - Lo que hace el staff y Discord (baneos, roles, canales, mensajes borrados, automoderación…) sale del
 *    registro de auditoría de Discord, que se lee cada minuto (ver modWatch.js).
 *  - Entradas y salidas: las detecta el vigía de miembros (memberWatch.js) o la pieza 24/7.
 *  - Comandos del bot y cambios del panel: se apuntan en el momento, porque pasan por el propio bot.
 *
 * Todo se envía por REST (client.rest), así que no depende de la caché de discord.js.
 */
const { Routes } = require('discord.js');
const { getConfig } = require('../../config');

const COLORS = {
  ban: 0xDC2626, unban: 0x22C55E, kick: 0xF97316, timeout: 0xF59E0B, untimeout: 0x22C55E,
  join: 0x22C55E, leave: 0x94A3B8, roles: 0x3B82F6, nick: 0x8B5CF6,
  messages: 0x64748B, server: 0x0EA5E9, automod: 0xE11D48, voice: 0x14B8A6,
  command: 0x5865F2, panel: 0xA855F7,
};

const TRIGGER_NAMES = { 1: 'palabras prohibidas', 3: 'spam', 4: 'lista de Discord', 5: 'spam de menciones', 6: 'perfil' };
const CHANNEL_TYPES = { 0: 'texto', 2: 'voz', 4: 'categoría', 5: 'anuncios', 13: 'escenario', 15: 'foro', 16: 'multimedia' };

const user = (id) => (id ? `<@${id}>` : 'Alguien');
const chan = (id) => (id ? `<#${id}>` : 'un canal');
const role = (id) => (id ? `<@&${id}>` : 'un rol');
const clip = (s, n = 1000) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const ts = (ms, f = 'R') => `<t:${Math.floor(ms / 1000)}:${f}>`;

/** Valor nuevo y anterior de un cambio del registro de auditoría. */
function change(entry, key) {
  const c = (entry.changes || []).find((x) => x.key === key);
  return c ? { old: c.old_value, new: c.new_value, has: true } : { has: false };
}

function isOn(cfg) {
  const l = cfg?.logs;
  return !!(l?.enabled && (l.channel || l.modChannel || l.memberChannel || cfg.general?.logChannel));
}

/** Canal destino según la categoría. */
function destination(cfg, cat) {
  const l = cfg.logs;
  const base = l.channel || cfg.general.logChannel || null;
  if ((cat === 'moderation' || cat === 'automod') && l.modChannel) return l.modChannel;
  if (cat === 'members' && l.memberChannel) return l.memberChannel;
  return base;
}

const CATEGORY_TOGGLE = {
  moderation: 'logModeration', automod: 'logAutomod', members: 'logMembers', messages: 'logMessages',
  server: 'logServer', voice: 'logVoice', commands: 'logCommands', panel: 'logPanel',
};

function wants(cfg, cat) {
  return isOn(cfg) && cfg.logs[CATEGORY_TOGGLE[cat]] !== false;
}

/** Construye un embed de registro. */
function card({ color, title, lines = [], who, target, footer, at }) {
  const desc = lines.filter(Boolean).join('\n');
  const e = { color, title: clip(title, 256), description: clip(desc || '\u200b', 4000), timestamp: new Date(at || Date.now()).toISOString() };
  const f = [target ? `Afectado: ${target}` : null, who ? `Por: ${who}` : null, footer].filter(Boolean).join(' · ');
  if (f) e.footer = { text: clip(f, 2048) };
  return e;
}

/**
 * Envía registros agrupados por canal (hasta 10 por mensaje).
 * items: [{ cat, embed }]
 */
async function send(client, guildId, items, cfg = getConfig(guildId)) {
  const byChannel = new Map();
  for (const it of items) {
    if (!it || !wants(cfg, it.cat)) continue;
    const ch = destination(cfg, it.cat);
    if (!ch) continue;
    if (!byChannel.has(ch)) byChannel.set(ch, []);
    byChannel.get(ch).push(it.embed);
  }
  let sent = 0;
  for (const [ch, embeds] of byChannel) {
    for (let i = 0; i < embeds.length; i += 10) {
      try {
        await client.rest.post(Routes.channelMessages(ch), { body: { embeds: embeds.slice(i, i + 10), allowed_mentions: { parse: [] } } });
        sent += Math.min(10, embeds.length - i);
      } catch (err) {
        console.error('[registros]', guildId, ch, err?.code || '', err?.message || err);
        break;
      }
    }
  }
  return sent;
}

// ───────────────────────── Registro de auditoría → texto ─────────────────────────
/** Nombre legible de un usuario a partir de la lista `users` que acompaña al registro de auditoría. */
function nameOf(users, id) {
  const u = users?.get?.(id);
  if (!u) return id ? `ID ${id}` : 'desconocido';
  return u.global_name ? `${u.global_name} (@${u.username})` : `@${u.username}`;
}

/**
 * Traduce una entrada del registro de auditoría. Devuelve { cat, embed } o null si no se registra.
 * ctx: { users: Map, botId, cfg }
 */
function describe(entry, ctx) {
  const { users } = ctx;
  const by = entry.user_id;
  const target = entry.target_id;
  const o = entry.options || {};
  const reason = entry.reason ? `📝 **Motivo:** ${clip(entry.reason, 500)}` : null;
  const at = snowflakeTime(entry.id);
  const who = by ? nameOf(users, by) : null;
  const make = (cat, color, title, lines, extra = {}) => ({ cat, by, channelId: extra.channelId || null, embed: card({ color, title, lines, who, at, ...extra }) });

  switch (entry.action_type) {
    // ── Moderación ──
    case 20: return make('moderation', COLORS.kick, '👢 Miembro expulsado', [`${user(target)} fue expulsado por ${user(by)}.`, reason], { target: nameOf(users, target) });
    case 22: return make('moderation', COLORS.ban, '⛔ Miembro baneado', [`${user(target)} fue baneado por ${user(by)}.`, reason], { target: nameOf(users, target) });
    case 23: return make('moderation', COLORS.unban, '✅ Baneo retirado', [`${user(by)} desbaneó a ${user(target)}.`, reason], { target: nameOf(users, target) });
    case 21: return make('moderation', COLORS.kick, '🧹 Limpieza de miembros', [`${user(by)} expulsó a **${o.members_removed || '?'}** miembros inactivos (más de ${o.delete_member_days || '?'} días).`, reason]);
    case 24: {
      const to = change(entry, 'communication_disabled_until');
      if (to.has) {
        if (to.new) return make('moderation', COLORS.timeout, '🔇 Miembro aislado', [`${user(by)} aisló a ${user(target)} hasta ${ts(Date.parse(to.new), 'f')} (${ts(Date.parse(to.new))}).`, reason], { target: nameOf(users, target) });
        return make('moderation', COLORS.untimeout, '🔊 Aislamiento retirado', [`${user(by)} quitó el aislamiento a ${user(target)}.`, reason], { target: nameOf(users, target) });
      }
      const nick = change(entry, 'nick');
      if (nick.has) {
        if (by === ctx.botId && entry.reason === require('./roleNames').REASON) return null; // serían cientos
        const self = by === target;
        return make('members', COLORS.nick, '✏️ Apodo cambiado', [
          self ? `${user(target)} se cambió el apodo.` : `${user(by)} cambió el apodo de ${user(target)}.`,
          `**Antes:** ${nick.old ? clip(nick.old, 100) : '*sin apodo*'}`,
          `**Ahora:** ${nick.new ? clip(nick.new, 100) : '*sin apodo*'}`,
        ], { target: nameOf(users, target) });
      }
      const mute = change(entry, 'mute');
      const deaf = change(entry, 'deaf');
      if (mute.has || deaf.has) {
        const parts = [];
        if (mute.has) parts.push(mute.new ? 'silenciado (micro)' : 'sin silenciar (micro)');
        if (deaf.has) parts.push(deaf.new ? 'ensordecido' : 'ya no ensordecido');
        return make('voice', COLORS.voice, '🎙️ Voz del miembro cambiada', [`${user(by)} dejó a ${user(target)} ${parts.join(' y ')} en voz.`, reason], { target: nameOf(users, target) });
      }
      return null;
    }
    case 25: {
      const add = change(entry, '$add');
      const rem = change(entry, '$remove');
      const added = (add.new || []).map((r) => role(r.id)).join(' ');
      const removed = (rem.new || []).map((r) => role(r.id)).join(' ');
      if (!added && !removed) return null;
      return make('members', COLORS.roles, '🎭 Roles cambiados', [
        `${user(by)} cambió los roles de ${user(target)}.`,
        added ? `➕ **Añadidos:** ${added}` : null,
        removed ? `➖ **Quitados:** ${removed}` : null,
        reason,
      ], { target: nameOf(users, target) });
    }
    case 26: return make('voice', COLORS.voice, '🔀 Movidos de canal de voz', [`${user(by)} movió a **${o.count || 1}** persona(s) a ${chan(o.channel_id)}.`]);
    case 27: return make('voice', COLORS.voice, '📴 Desconectados de voz', [`${user(by)} desconectó a **${o.count || 1}** persona(s) de los canales de voz.`]);

    // ── Mensajes ──
    case 72: return make('messages', COLORS.messages, '🗑️ Mensaje borrado', [`${user(by)} borró ${Number(o.count) > 1 ? `**${o.count}** mensajes` : 'un mensaje'} de ${user(target)} en ${chan(o.channel_id)}.`], { target: nameOf(users, target), channelId: o.channel_id });
    case 73: return make('messages', COLORS.messages, '🧹 Borrado masivo', [`${user(by)} borró **${o.count || '?'}** mensajes de golpe en ${chan(target)}.`], { channelId: target });
    case 74: return make('messages', COLORS.messages, '📌 Mensaje fijado', [`${user(by)} fijó un [mensaje](https://discord.com/channels/${ctx.guildId}/${o.channel_id}/${o.message_id}) de ${user(target)} en ${chan(o.channel_id)}.`], { channelId: o.channel_id });
    case 75: return make('messages', COLORS.messages, '📍 Mensaje desfijado', [`${user(by)} quitó un mensaje fijado de ${chan(o.channel_id)}.`], { channelId: o.channel_id });

    // ── Automoderación de Discord ──
    case 143: {
      const offender = target || by;
      return {
        cat: 'automod', by: null, offender, channelId: o.channel_id, strike: true, rule: o.auto_moderation_rule_name, trigger: o.auto_moderation_rule_trigger_type,
        embed: card({ color: COLORS.automod, at, title: '🛡️ Mensaje bloqueado', target: nameOf(users, offender),
          lines: [`Se bloqueó un mensaje de ${user(offender)} en ${chan(o.channel_id)}.`, `**Regla:** ${clip(o.auto_moderation_rule_name || '—', 100)} · ${TRIGGER_NAMES[o.auto_moderation_rule_trigger_type] || 'automoderación'}`] }),
      };
    }
    case 145: {
      const offender = target || by;
      return { cat: 'automod', by: null, offender, embed: card({ color: COLORS.automod, at, title: '🔇 Aislado por la automoderación', target: nameOf(users, offender), lines: [`Discord aisló a ${user(offender)} al saltarse la regla **${clip(o.auto_moderation_rule_name || '—', 100)}**.`] }) };
    }
    case 146: {
      const offender = target || by;
      return { cat: 'automod', by: null, offender, embed: card({ color: COLORS.automod, at, title: '🚧 Miembro en cuarentena', target: nameOf(users, offender), lines: [`Discord puso en cuarentena a ${user(offender)} (regla **${clip(o.auto_moderation_rule_name || '—', 100)}**).`] }) };
    }

    // ── Servidor ──
    case 1: {
      const keys = (entry.changes || []).map((c) => c.key);
      const nm = change(entry, 'name');
      return make('server', COLORS.server, '⚙️ Ajustes del servidor cambiados', [
        `${user(by)} cambió los ajustes del servidor.`,
        nm.has ? `**Nombre:** ${clip(nm.old, 100)} → ${clip(nm.new, 100)}` : null,
        keys.length ? `**Cambios:** ${keys.map((k) => `\`${k}\``).join(', ').slice(0, 900)}` : null,
        reason,
      ]);
    }
    case 10: {
      const nm = change(entry, 'name');
      const type = change(entry, 'type');
      return make('server', COLORS.server, '➕ Canal creado', [`${user(by)} creó ${chan(target)} (**${clip(nm.new || '?', 100)}**${type.has ? `, ${CHANNEL_TYPES[type.new] || 'canal'}` : ''}).`, reason]);
    }
    case 11: {
      const nm = change(entry, 'name');
      const keys = (entry.changes || []).map((c) => c.key).filter((k) => k !== 'name');
      return make('server', COLORS.server, '🛠️ Canal editado', [
        `${user(by)} editó ${chan(target)}.`,
        nm.has ? `**Nombre:** ${clip(nm.old, 100)} → ${clip(nm.new, 100)}` : null,
        keys.length ? `**Cambios:** ${keys.map((k) => `\`${k}\``).join(', ').slice(0, 600)}` : null,
        reason,
      ]);
    }
    case 12: {
      const nm = change(entry, 'name');
      return make('server', COLORS.ban, '❌ Canal borrado', [`${user(by)} borró el canal **#${clip(nm.old || '?', 100)}**.`, reason]);
    }
    case 13: case 14: case 15: {
      const what = o.type === '0' || o.type === 0 ? (o.role_name === '@everyone' ? '@everyone' : role(o.id)) : user(o.id);
      const verb = { 13: 'añadió permisos', 14: 'cambió los permisos', 15: 'quitó los permisos' }[entry.action_type];
      return make('server', COLORS.server, '🔐 Permisos de canal', [`${user(by)} ${verb} de ${what} en ${chan(target)}.`, reason]);
    }
    case 28: return make('server', COLORS.server, '🤖 Bot añadido', [`${user(by)} añadió el bot ${user(target)} al servidor.`], { target: nameOf(users, target) });
    case 30: {
      const nm = change(entry, 'name');
      return make('server', COLORS.server, '➕ Rol creado', [`${user(by)} creó el rol ${role(target)} (**${clip(nm.new || '?', 100)}**).`, reason]);
    }
    case 31: {
      const nm = change(entry, 'name');
      const perms = change(entry, 'permissions');
      const keys = (entry.changes || []).map((c) => c.key).filter((k) => !['name', 'permissions'].includes(k));
      return make('server', COLORS.server, '🛠️ Rol editado', [
        `${user(by)} editó el rol ${role(target)}.`,
        nm.has ? `**Nombre:** ${clip(nm.old, 100)} → ${clip(nm.new, 100)}` : null,
        perms.has ? '**Permisos cambiados**' : null,
        keys.length ? `**Otros cambios:** ${keys.map((k) => `\`${k}\``).join(', ')}` : null,
        reason,
      ]);
    }
    case 32: {
      const nm = change(entry, 'name');
      return make('server', COLORS.ban, '❌ Rol borrado', [`${user(by)} borró el rol **${clip(nm.old || '?', 100)}**.`, reason]);
    }
    case 40: {
      const code = change(entry, 'code');
      const ch = change(entry, 'channel_id');
      const uses = change(entry, 'max_uses');
      return make('server', COLORS.server, '✉️ Invitación creada', [`${user(by)} creó la invitación \`${clip(code.new || '?', 40)}\`${ch.new ? ` para ${chan(ch.new)}` : ''}${uses.new ? ` (máx. ${uses.new} usos)` : ''}.`]);
    }
    case 42: {
      const code = change(entry, 'code');
      return make('server', COLORS.server, '✉️ Invitación borrada', [`${user(by)} borró la invitación \`${clip(code.old || '?', 40)}\`.`]);
    }
    case 50: case 51: case 52: {
      const nm = change(entry, 'name');
      const t = { 50: ['🪝 Webhook creado', 'creó'], 51: ['🪝 Webhook editado', 'editó'], 52: ['🪝 Webhook borrado', 'borró'] }[entry.action_type];
      return make('server', COLORS.server, t[0], [`${user(by)} ${t[1]} el webhook **${clip(nm.new || nm.old || '?', 80)}**.`, reason]);
    }
    case 60: case 61: case 62: case 90: case 91: case 92: {
      const nm = change(entry, 'name');
      const kind = entry.action_type < 90 ? 'emoji' : 'sticker';
      const verb = { 0: 'añadió', 1: 'renombró', 2: 'borró' }[entry.action_type % 10];
      return make('server', COLORS.server, `😀 ${kind === 'emoji' ? 'Emoji' : 'Sticker'} ${{ 0: 'añadido', 1: 'editado', 2: 'borrado' }[entry.action_type % 10]}`, [`${user(by)} ${verb} el ${kind} **${clip(nm.new || nm.old || '?', 80)}**.`]);
    }
    case 80: case 82: {
      const nm = change(entry, 'name');
      return make('server', COLORS.server, entry.action_type === 80 ? '🧩 App añadida' : '🧩 App quitada', [`${user(by)} ${entry.action_type === 80 ? 'añadió' : 'quitó'} la app **${clip(nm.new || nm.old || '?', 80)}**.`]);
    }
    case 100: case 102: {
      const nm = change(entry, 'name');
      return make('server', COLORS.server, entry.action_type === 100 ? '📅 Evento creado' : '📅 Evento cancelado', [`${user(by)} ${entry.action_type === 100 ? 'creó' : 'canceló'} el evento **${clip(nm.new || nm.old || '?', 100)}**.`]);
    }
    case 140: case 141: case 142: {
      const nm = change(entry, 'name');
      const verb = { 140: 'creó', 141: 'cambió', 142: 'borró' }[entry.action_type];
      return make('server', COLORS.server, '🛡️ Regla de automoderación', [`${user(by)} ${verb} la regla **${clip(nm.new || nm.old || '?', 100)}**.`]);
    }
    default:
      return null;
  }
}

function snowflakeTime(id) {
  try {
    return Number((BigInt(id) >> 22n) + 1420070400000n);
  } catch {
    return Date.now();
  }
}

/** ¿Se registra esta entrada según las excepciones? */
function allowed(item, ctx) {
  const l = ctx.cfg.logs;
  if (!item) return false;
  if (item.channelId && l.ignoreChannels?.includes(item.channelId)) return false;
  // Lo que hace el propio bot ya lo registra cada módulo (sanciones, baneos, tickets…)
  if (item.by && item.by === ctx.botId && item.cat !== 'server') return false;
  if (item.by && item.cat !== 'moderation' && ctx.ignoredUsers?.has(item.by)) return false;
  return true;
}

// ───────────────────────── Eventos que pasan por el bot ─────────────────────────
function accountAge(id) {
  return snowflakeTime(id);
}

/** Alguien ha entrado. raw: miembro tal cual lo da Discord ({ user, joined_at, ... }). */
function joinItem(raw) {
  const u = raw.user || raw;
  const created = accountAge(u.id);
  const young = Date.now() - created < 7 * 86_400_000;
  return {
    cat: 'members',
    embed: {
      ...card({ color: COLORS.join, title: '📥 Ha entrado', lines: [
        `${user(u.id)} · **${clip(u.global_name || u.username, 80)}** (@${clip(u.username, 40)})`,
        `🗓️ Cuenta creada ${ts(created, 'D')} (${ts(created)})${young ? ' · ⚠️ **cuenta nueva**' : ''}`,
        u.bot ? '🤖 Es un bot' : null,
      ], footer: `ID ${u.id}`, at: raw.joined_at ? Date.parse(raw.joined_at) : Date.now() }),
      thumbnail: u.avatar ? { url: `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` } : undefined,
    },
  };
}

/** Alguien ha salido. */
function leaveItem(u, joinedAt) {
  return {
    cat: 'members',
    embed: {
      ...card({ color: COLORS.leave, title: '📤 Ha salido', lines: [
        `${user(u.id)} · **${clip(u.global_name || u.username, 80)}** (@${clip(u.username, 40)})`,
        joinedAt ? `⏱️ Estuvo desde ${ts(Date.parse(joinedAt), 'D')} (${ts(Date.parse(joinedAt))})` : null,
      ], footer: `ID ${u.id}` }),
      thumbnail: u.avatar ? { url: `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` } : undefined,
    },
  };
}

async function onJoin(client, guildId, raw) {
  const cfg = getConfig(guildId);
  if (!wants(cfg, 'members')) return 0;
  return send(client, guildId, [joinItem(raw)], cfg);
}

/** Muchas entradas a la vez: una sola tarjeta con la lista (y las cuentas nuevas marcadas). */
async function onJoinMany(client, guildId, raws) {
  const cfg = getConfig(guildId);
  if (!wants(cfg, 'members') || !raws.length) return 0;
  const items = [];
  for (let i = 0; i < raws.length; i += 40) {
    const part = raws.slice(i, i + 40);
    const young = part.filter((r) => Date.now() - accountAge(r.user.id) < 7 * 86_400_000).length;
    items.push({ cat: 'members', embed: card({ color: COLORS.join, title: `📥 Han entrado ${part.length}`, lines: [
      part.map((r) => `${user(r.user.id)}${Date.now() - accountAge(r.user.id) < 7 * 86_400_000 ? ' ⚠️' : ''}`).join(' · '),
      young ? `⚠️ **${young}** con cuenta de menos de 7 días` : null,
    ], at: Date.now() }) });
  }
  return send(client, guildId, items, cfg);
}

async function onLeave(client, guildId, u, joinedAt) {
  const cfg = getConfig(guildId);
  if (!wants(cfg, 'members')) return 0;
  return send(client, guildId, [leaveItem(u, joinedAt)], cfg);
}

/** Texto de las opciones de un comando: «usuario: @x · motivo: …». */
function optionsText(options = [], depth = 0) {
  const out = [];
  for (const o of options) {
    if (o.options?.length && depth < 2) {
      out.push(...optionsText(o.options, depth + 1));
      continue;
    }
    if (o.value === undefined) continue;
    let v = o.value;
    if (o.type === 6) v = user(o.value);
    else if (o.type === 7) v = chan(o.value);
    else if (o.type === 8) v = role(o.value);
    else if (o.type === 9) v = `<@${o.value}>`;
    else if (o.type === 11) v = '📎 archivo';
    else v = `\`${clip(String(v).replace(/`/g, "'"), 200)}\``;
    out.push(`**${o.name}:** ${v}`);
  }
  return out;
}

/** Comando del bot usado (cualquier modo). */
async function onCommand(interaction) {
  if (!interaction.guildId || !interaction.isChatInputCommand?.()) return 0;
  const cfg = getConfig(interaction.guildId);
  if (!wants(cfg, 'commands')) return 0;
  const l = cfg.logs;
  if (l.ignoreChannels?.includes(interaction.channelId)) return 0;
  const roles = interaction.member?.roles?.cache ? [...interaction.member.roles.cache.keys()] : interaction.member?.roles || [];
  if (l.ignoreRoles?.some((r) => roles.includes(r))) return 0;
  const sub = [interaction.options.getSubcommandGroup?.(false), interaction.options.getSubcommand?.(false)].filter(Boolean).join(' ');
  const opts = optionsText(interaction.options.data || []);
  const u = interaction.user;
  return send(interaction.client, interaction.guildId, [{
    cat: 'commands',
    embed: card({ color: COLORS.command, title: '⌨️ Comando usado', lines: [
      `${user(u.id)} usó **/${interaction.commandName}${sub ? ` ${sub}` : ''}** en ${chan(interaction.channelId)}.`,
      ...opts.slice(0, 10),
    ], footer: `${u.globalName || u.username} · ID ${u.id}` }),
  }], cfg);
}

/** Cambio de configuración desde el panel web. */
async function onPanelChange(client, guildId, sessionUser, moduleName, what = 'guardó la configuración de') {
  const cfg = getConfig(guildId);
  if (!wants(cfg, 'panel')) return 0;
  return send(client, guildId, [{
    cat: 'panel',
    embed: card({ color: COLORS.panel, title: '🖥️ Cambio en el panel web', lines: [`${user(sessionUser.id)} ${what} **${moduleName}** desde el panel.`], footer: `${sessionUser.globalName || sessionUser.username} · ID ${sessionUser.id}` }),
  }], cfg);
}

/** Registro de la automoderación del propio bot (flood, castigos). */
function automodItem(title, lines, offender) {
  return { cat: 'automod', embed: card({ color: COLORS.automod, title, lines, footer: offender ? `ID ${offender}` : null }) };
}

module.exports = {
  COLORS, isOn, wants, destination, send, describe, allowed, card, automodItem,
  joinItem, leaveItem, onJoin, onJoinMany, onLeave, onCommand, onPanelChange, optionsText, snowflakeTime,
};
