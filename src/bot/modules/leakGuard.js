/**
 * Claves pegadas en un chat: el token de un bot o la dirección de un webhook. Con eso cualquiera puede atacar el
 * servidor, así que el mensaje se borra al momento. Un webhook de este servidor se elimina; el token de un bot solo
 * lo puede cambiar su dueño, y se le avisa. La clave no se guarda ni se enseña en ningún sitio.
 */
const { Routes } = require('discord.js');

const HOOK_RE = /https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/(\d{17,20})\/([\w-]{60,90})/gi;
const TOKEN_RE = /(?<![\w-])([\w-]{23,30})\.[\w-]{6,7}\.[\w-]{27,45}(?![\w-])/g;

/** El primer trozo de un token es la ID del bot en base64: así no se confunde con otro texto. */
const botOf = (part) => { const id = Buffer.from(part, 'base64url').toString('latin1'); return /^\d{17,20}$/.test(id) ? id : null; };

function find(text) {
  const t = String(text || '');
  if (t.length < 50) return null;
  const hooks = [...t.matchAll(HOOK_RE)].map((m) => ({ id: m[1], token: m[2] }));
  const bots = [...t.matchAll(TOKEN_RE)].map((m) => botOf(m[1])).filter(Boolean);
  return hooks.length || bots.length ? { hooks, bots } : null;
}

async function onMessage(client, msg, cfg) {
  const s = cfg.security;
  if (!s?.enabled || s.leakGuard === false || msg.webhookId) return null;
  const hit = find(msg.content);
  if (!hit) return null;
  const guard = require('./guard');
  const gid = msg.guildId;
  const reason = 'ASTRIX · Seguridad: clave publicada en un chat';
  const deleted = await client.rest.delete(Routes.channelMessage(msg.channelId, msg.id), { reason }).then(() => true, (e) => e?.status === 404);
  let gone = 0;
  for (const h of hit.hooks.slice(0, 5)) {
    // Solo los de este servidor: los de otros no son cosa nuestra
    const w = await client.rest.get(Routes.webhook(h.id)).catch(() => null);
    if (w?.guild_id === gid) await client.rest.delete(Routes.webhook(h.id), { reason }).then(() => { gone++; }).catch(() => {});
  }
  const what = [hit.bots.length ? 'el token de un bot' : null, hit.hooks.length ? 'la dirección de un webhook' : null].filter(Boolean).join(' y ');
  const fix = hit.bots.length ? 'Cámbialo ya en discord.com/developers → tu bot → Bot → «Reset Token»: quien lo haya copiado puede controlar el bot.' : null;
  try {
    const dm = await client.rest.post(Routes.userChannels(), { body: { recipient_id: msg.author.id } });
    await client.rest.post(Routes.channelMessages(dm.id), { body: { content: `🔑 Has escrito **${what}** en un chat y he borrado el mensaje para que nadie lo use.${fix ? `\n👉 ${fix}` : ''}` } });
  } catch { /* privados cerrados */ }
  await guard.alert(client, cfg, {
    gid,
    title: '🔑 Clave publicada en un chat',
    kind: 'perm',
    head: guard.head('CLAVE EXPUESTA', `ID ${msg.author.id}`, deleted ? 'MENSAJE BORRADO' : 'NO SE HA PODIDO BORRAR', deleted),
    lines: [
      `<@${msg.author.id}> ha escrito **${what}** en <#${msg.channelId}>.`,
      '',
      `➜ ⚡ **Mensaje:** ${deleted ? '✅ Borrado' : '❌ No he podido borrarlo: bórralo tú ya'}`,
      hit.hooks.length ? `➜ 🪝 **Webhook:** ${gone ? '✅ Eliminado (crea otro si lo necesitas)' : 'no es de este servidor'}` : null,
      hit.bots.length ? `➜ 🤖 **Bot:** ${[...new Set(hit.bots)].slice(0, 5).map((id) => `<@${id}>`).join(' ')}\n👉 ${fix}` : null,
    ],
  });
  return { deleted, hooks: gone, bots: hit.bots.length };
}

module.exports = { onMessage, find };
