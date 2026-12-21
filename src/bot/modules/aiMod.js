/**
 * Moderación inteligente con IA (módulo «IA de ASTRIX» → «Moderación inteligente»).
 *
 * Usa la IA (con Mistral, su modelo de moderación), que entiende el contexto y el rol (no solo palabras sueltas):
 *  - odio y discriminación, amenazas y violencia, contenido sexual → se borra y se aplica la medida elegida;
 *  - datos personales → se borra (para proteger a quien los ha escrito) y se le avisa, sin sanción;
 *  - contenido peligroso o delitos reales → aviso al staff;
 *  - alguien que habla de hacerse daño → aviso al staff en privado para que le ayuden (nunca se sanciona).
 * Lo llama el vigía de cada minuto (Vercel) o, con la pieza 24/7, cada mensaje al instante.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const brand = require('../../brand');
const ai = require('./ai');

const THRESH = { baja: 0.95, normal: 0.88, alta: 0.75 };
const CATS = {
  hate_and_discrimination: { key: 'modHate', label: 'odio o discriminación', type: 'punish' },
  violence_and_threats: { key: 'modThreats', label: 'amenazas o violencia', type: 'punish' },
  sexual: { key: 'modSexual', label: 'contenido sexual', type: 'punish' },
  pii: { key: 'modPii', label: 'datos personales', type: 'pii' },
  dangerous_and_criminal_content: { key: 'modDangerous', label: 'contenido peligroso o delitos', type: 'alert' },
  selfharm: { key: 'modSelfharm', label: 'posible riesgo para la persona', type: 'care' },
};
const ACTIONS = {
  delete: { text: '🗑️ Mensaje borrado y aviso por privado' },
  timeout10m: { text: '🔇 Aislado 10 minutos', ms: 10 * 60_000 },
  timeout1h: { text: '🔇 Aislado 1 hora', ms: 3_600_000 },
  timeout1d: { text: '🔇 Aislado 1 día', ms: 86_400_000 },
  ban: { text: '⛔ Baneado' },
};
const MAX_PER_ROUND = 30;
const seen = new Set(); // mensajes ya revisados en esta instancia
const remember = (id) => { seen.add(id); if (seen.size > 5000) seen.delete(seen.values().next().value); };

/** Qué ha encontrado la IA en un mensaje (solo lo que está activado en el panel). */
function verdict(result, cfg) {
  const a = cfg.ai;
  const need = THRESH[a.modSensitivity] || THRESH.normal;
  const hits = [];
  for (const [cat, def] of Object.entries(CATS)) {
    if (a[def.key] === false) continue;
    const score = Number(result.scores?.[cat] ?? (result.categories?.[cat] ? 1 : 0));
    if (score >= need) hits.push({ cat, score, ...def });
  }
  if (!hits.length) return null;
  const order = ['punish', 'pii', 'alert', 'care'];
  hits.sort((x, y) => order.indexOf(x.type) - order.indexOf(y.type) || y.score - x.score);
  return { type: hits[0].type, hits };
}

async function dm(client, uid, text) {
  try {
    const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
    await client.rest.post(Routes.channelMessages(ch.id), { body: { content: text.slice(0, 1900), allowed_mentions: { parse: [] } } });
    return true;
  } catch { return false; }
}

/**
 * Revisa mensajes (formato de la API de Discord). `isExemptUser(uid, roles)` decide quién no se revisa
 * (staff, confianza, dueño) y `memberRoles(uid)` da los roles.
 */
async function scan(client, gid, cfg, messages, { isExemptUser = () => false, memberRoles = async () => null, now = Date.now() } = {}) {
  const a = cfg.ai;
  if (!a?.moderation || !(await ai.usable(gid, cfg))) return { skipped: 'desactivada' };
  const skipCh = new Set([...(a.modExemptChannels || []), cfg.honeypot?.channel, cfg.shield?.alertChannel, cfg.security?.alertChannel, cfg.logs?.channel, cfg.logs?.modChannel].filter(Boolean));
  const cand = [];
  for (const m of messages) {
    if (seen.has(m.id)) continue;
    remember(m.id);
    if (!m.author || m.author.bot || m.webhook_id || ![0, 19].includes(m.type ?? 0)) continue;
    if (skipCh.has(m.channel_id) || (m.parent_id && skipCh.has(m.parent_id))) continue;
    const text = String(m.content || '').trim();
    if (text.length < 3 || /^[\p{P}\p{S}\s\d]+$/u.test(text)) continue;
    cand.push(m);
  }
  if (!cand.length) return { checked: 0 };
  // Al staff no se le revisa
  const list = [];
  for (const m of cand.slice(-MAX_PER_ROUND * 2)) {
    if (isExemptUser(m.author.id, await memberRoles(m.author.id))) continue;
    list.push(m);
  }
  const batch = list.slice(-MAX_PER_ROUND);
  if (!batch.length) return { checked: 0 };
  let results;
  try {
    results = await ai.moderate(batch.map((m) => m.content), { gid, cfg });
  } catch (err) {
    return { skipped: err.code || 'error', error: err.message };
  }
  const acted = [];
  for (let i = 0; i < batch.length; i++) {
    const m = batch[i];
    const v = results[i] && verdict(results[i], cfg);
    if (!v) continue;
    if (!(await db.lock(`ai:mod:${gid}:${m.id}`, 6 * 3_600_000))) continue;
    acted.push(await act(client, gid, cfg, m, v, now));
  }
  return { checked: batch.length, flagged: acted.length, acted };
}

/** Lo que se hace con un mensaje marcado. */
async function act(client, gid, cfg, m, v, now) {
  const a = cfg.ai;
  const uid = m.author.id;
  const name = m.author.global_name || m.author.username;
  const labels = v.hits.map((h) => `${h.label} (${Math.round(h.score * 100)} %)`).join(', ');
  const server = cfg.general?.serverName || 'el servidor';
  const preview = String(m.content || '').replace(/`/g, "'").slice(0, 300);
  let measure = null;
  let deleted = false;
  if (v.type !== 'care' && v.type !== 'alert') {
    deleted = await client.rest.delete(Routes.channelMessage(m.channel_id, m.id), { reason: `IA de ${brand.name}: ${v.hits[0].label}` }).then(() => true).catch(() => false);
  }
  if (v.type === 'pii') {
    await dm(client, uid, `🔒 He borrado tu mensaje en **${server}** porque parecía tener **datos personales** (teléfono, dirección, DNI…). Es para protegerte: no compartas esos datos en público. No tienes ninguna sanción.`);
    measure = '🔒 Mensaje borrado para proteger sus datos (sin sanción)';
  } else if (v.type === 'punish') {
    const actDef = ACTIONS[a.modAction] || ACTIONS.timeout10m;
    await dm(client, uid, `🛡️ He borrado tu mensaje en **${server}** porque la IA de moderación ha detectado **${v.hits[0].label}**.${a.modAction !== 'delete' ? `\nMedida: ${actDef.text}.` : ''}\nSi crees que es un error, abre un ticket.`);
    measure = deleted ? '🗑️ Mensaje borrado' : '⚠️ No se ha podido borrar el mensaje';
    try {
      if (actDef.ms) {
        await client.rest.patch(Routes.guildMember(gid, uid), { body: { communication_disabled_until: new Date(now + actDef.ms).toISOString() }, reason: `IA de ${brand.name}: ${v.hits[0].label}` });
        measure += ` · ${actDef.text}`;
      } else if (a.modAction === 'ban') {
        await client.rest.put(Routes.guildBan(gid, uid), { body: { delete_message_seconds: 3600 }, reason: `IA de ${brand.name}: ${v.hits[0].label}` });
        measure += ` · ${actDef.text}`;
      }
      if (actDef.ms || a.modAction === 'ban') {
        await require('./moderation').recordAuto(client, gid, cfg, {
          userId: uid, userName: name, kind: a.modAction === 'ban' ? 'ban' : 'timeout', durationMs: actDef.ms || 0,
          reason: `Moderación con IA: ${v.hits[0].label}`,
        }).catch(() => {});
      }
    } catch (err) {
      measure += ` · ❌ No se ha podido aplicar la medida (${err?.code === 50013 ? 'sin permiso: sube el rol del bot' : 'error'})`;
    }
    await require('./brain').signal(client, gid, cfg, { kind: 'ai', actor: uid, detail: v.hits[0].label }, { now }).catch(() => null);
  } else if (v.type === 'alert') {
    measure = '👀 Solo aviso al staff (revisadlo)';
  } else {
    measure = '💙 Sin sanción: alguien del staff debería hablar con esta persona con calma';
  }
  const care = v.type === 'care';
  await require('./guard').alert(client, cfg, {
    gid,
    title: care ? '💙 IA: posible persona en riesgo' : `🧠 IA: ${v.hits[0].label}`,
    kind: care ? null : 'threatMedium',
    head: care ? null : [
      ['rojo', '█▓▒░ MODERACIÓN CON IA ░▒▓█'],
      ['amarillo', `▶ DETECCIÓN: ${v.hits[0].label.toUpperCase()}`],
      ['verde', `▶ MEDIDA: ${measure.replace(/[^\p{L}\p{N}\s·:()%,.-]/gu, '').trim().toUpperCase().slice(0, 60)}`],
    ],
    lines: [
      `👤 <@${uid}> (\`${m.author.username}\`) en <#${m.channel_id}>`,
      preview ? `💬 ${care ? 'Ha escrito' : 'Mensaje'}:\n> ${preview.replace(/\n/g, '\n> ')}` : null,
      `🔎 **La IA ha visto:** ${labels}`,
      `⚖️ **Medida:** ${measure}`,
      care ? '\nℹ️ Si crees que está en peligro, en España puede llamar al **024** (línea de atención a la conducta suicida), gratis y a cualquier hora.' : null,
    ],
  }).catch(() => false);
  if (!care) {
    const logs = require('./logs');
    await logs.send(client, gid, [logs.automodItem(`🧠 IA: ${v.hits[0].label}`, [`<@${uid}> en <#${m.channel_id}>`, `🔎 ${labels}`, `⚖️ ${measure}`], uid)], cfg).catch(() => {});
  }
  return { id: m.id, uid, type: v.type, measure };
}

/** Pasa un mensaje de discord.js (pieza 24/7) al formato de la API. */
function fromGateway(msg) {
  return {
    id: msg.id, channel_id: msg.channelId, parent_id: msg.channel?.parentId || null, content: msg.content, type: msg.type, webhook_id: msg.webhookId || null,
    author: msg.author ? { id: msg.author.id, username: msg.author.username, global_name: msg.author.globalName, bot: msg.author.bot, avatar: msg.author.avatar } : null,
    timestamp: new Date(msg.createdTimestamp).toISOString(), attachments: [...(msg.attachments?.values?.() || [])].map((x) => ({ filename: x.name, url: x.url })),
    mentions: [...(msg.mentions?.users?.values?.() || [])].map((u) => ({ id: u.id })), mention_everyone: !!msg.mentions?.everyone,
  };
}

module.exports = { scan, verdict, fromGateway, CATS, _seen: seen };
