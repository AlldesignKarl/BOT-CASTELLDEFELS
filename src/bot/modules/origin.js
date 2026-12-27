/**
 * De dónde sale un bot que ataca: quién lo metió y quién le dio la orden. Solo hechos, nada a ojo:
 *  - quién lo metió lo dice el registro de auditoría de Discord (lo guarda 45 días),
 *  - quién le dio la orden solo se ve si usó un comando de barra con respuesta visible, o si el bot lo dejó escrito,
 *  - un comando escrito en el chat justo antes («!nuke») se enseña como pista, no como prueba.
 * Lo que se ve en el chat va en memoria (bot 24 h): no toca la base de datos ni se guarda si no hay ataque.
 */
const { Routes } = require('discord.js');

const BEFORE_MS = 3 * 60_000;
const orders = new Map(); // «servidor:bot» → últimos comandos de barra
const typed = new Map(); // servidor → últimos comandos escritos
const clean = (s, max) => String(s ?? '').replace(/[`*_~|<>@#\\«»]/g, '').replace(/[\u200b-\u200f\u202a-\u202e\u2060]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const keep = (map, key, x) => {
  map.set(key, [...(map.get(key) || []).filter((o) => x.at - o.at < BEFORE_MS), x].slice(-5));
  if (map.size > 1000) for (const [k, l] of map) if (x.at - l.at(-1).at > BEFORE_MS) map.delete(k);
};

/** Cada mensaje que ve el bot 24 h. */
function note(msg, now = Date.now()) {
  if (!msg?.guildId || !msg.author || msg.webhookId && !msg.interactionMetadata) return;
  const u = msg.interactionMetadata?.user;
  if (u && msg.author.bot) {
    const cmd = msg.interaction?.commandName;
    keep(orders, `${msg.guildId}:${msg.author.id}`, { id: u.id, name: clean(u.globalName || u.username, 40), cmd: cmd ? `/${clean(cmd, 40)}` : null, at: now });
  } else if (!msg.author.bot && /^[!.?$%&+=;,>^/-]{1,2}\p{L}/u.test(msg.content || '')) {
    keep(typed, msg.guildId, { id: msg.author.id, name: clean(msg.author.globalName || msg.author.username, 40), cmd: clean(msg.content, 40), at: now });
  }
}

/** Lo último que se le mandó antes de que empezara el ataque (`t0`). */
function order(gid, botId, t0) {
  const last = (l) => (l || []).filter((x) => x.at <= t0 + 2000 && t0 - x.at < BEFORE_MS).at(-1);
  const sure = last(orders.get(`${gid}:${botId}`));
  const hint = sure ? null : last(typed.get(gid));
  const x = sure || hint;
  return x ? { id: x.id, name: x.name, cmd: x.cmd, sure: !!sure } : null;
}

/** Quién metió al bot, según Discord. `null` si ya no lo guarda; `denied` si ASTRIX no puede leerlo. */
async function adder(client, gid, botId) {
  try {
    const r = await client.rest.get(Routes.guildAuditLog(gid), { query: new URLSearchParams({ action_type: '28', limit: '100' }) });
    const e = (r.audit_log_entries || []).find((x) => x.action_type === 28 && x.target_id === botId);
    if (!e?.user_id) return { by: null };
    const u = (r.users || []).find((x) => x.id === e.user_id);
    return { by: { id: e.user_id, name: clean(u?.global_name || u?.username, 40) || 'Cuenta', at: Number((BigInt(e.id) >> 22n) + 1420070400000n) } };
  } catch (err) { return { by: null, denied: err?.status === 403 }; }
}

/** Cómo está ahora en ese servidor: 'ban', 'out' (no está), 'in' (sigue dentro) o null si no se sabe. */
async function where(client, gid, id) {
  const has = (route) => client.rest.get(route).then(() => true, (err) => { if (err?.status === 404 && [10007, 10013, 10026].includes(err.code)) return false; throw err; });
  try {
    if (await has(Routes.guildBan(gid, id)).catch(() => false)) return 'ban';
    return (await has(Routes.guildMember(gid, id))) ? 'in' : 'out';
  } catch { return null; }
}

/** Motivo que dejó el bot al borrar cosas (muchos escriben ahí quién se lo pidió). */
async function saidBy(client, gid, id) {
  const r = await client.rest.get(Routes.guildAuditLog(gid), { query: new URLSearchParams({ user_id: id, limit: '100' }) }).catch(() => null);
  return (r?.audit_log_entries || []).find((x) => x.user_id === id && x.reason)?.reason || null;
}

/** Todo lo que se sabe del bot `id` en `gid`. `said`: motivo que dejó el propio bot en el registro de auditoría. */
async function trace(client, gid, id, { t0 = Date.now(), said = null } = {}) {
  return { ...(await adder(client, gid, id)), order: order(gid, id, t0), said: clean(said || await saidBy(client, gid, id), 120) || null };
}

/** Líneas para los avisos de Discord. */
function lines(o) {
  if (!o) return [];
  return [
    o.by ? `➜ 👤 **Quién metió al bot:** <@${o.by.id}> (**${o.by.name}** · \`${o.by.id}\`), <t:${Math.floor(o.by.at / 1000)}:f>`
      : `➜ 👤 **Quién metió al bot:** ${o.denied ? 'no puedo verlo, me falta el permiso «Ver el registro de auditoría»' : 'Discord ya no lo guarda (solo 45 días)'}`,
    o.order?.sure ? `➜ 🎮 **Quién le dio la orden:** <@${o.order.id}> (**${o.order.name}** · \`${o.order.id}\`)${o.order.cmd ? ` con \`${o.order.cmd}\`` : ''}` : null,
    o.order && !o.order.sure ? `➜ 🔎 **Pista:** justo antes, <@${o.order.id}> (**${o.order.name}** · \`${o.order.id}\`) escribió \`${o.order.cmd}\`` : null,
    o.said ? `➜ 📝 **El bot dejó escrito:** ${o.said}` : null,
  ].filter(Boolean);
}

module.exports = { note, order, trace, where, lines, _reset() { orders.clear(); typed.clear(); } };
