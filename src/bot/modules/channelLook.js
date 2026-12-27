/**
 * Aspecto del bot por canal: en los canales elegidos el bot publica con otro nombre y otra foto.
 * Discord no deja cambiar el perfil de un bot por canal, así que en esos canales los mensajes salen por un
 * webhook del propio bot (con botones y menús funcionando igual). Las respuestas a comandos (/…) siempre
 * salen con el perfil normal del bot: eso no se puede cambiar.
 *
 * Se engancha a client.rest: cualquier mensaje nuevo a un canal con aspecto propio se manda por el webhook,
 * y si luego hay que editarlo se edita por el webhook. Si algo falla, se manda como siempre.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const brand = require('../../brand');

const MEMO_MS = 2 * 60_000;
const memo = new Map(); // canal → { look|null, at }
const kvLook = (ch) => `look:ch:${ch}`;
const kvList = (gid) => `look:g:${gid}`;
const kvHook = (ch) => `look:wh:${ch}`;

function publicBase() {
  try { return require('../utils/storedImages').publicBase({ always: true }); } catch { return null; }
}

/** Nombre válido para un webhook (Discord no deja «discord» ni «clyde»). */
function cleanName(name) {
  const n = String(name || '').replace(/discord/gi, 'Dlscord').replace(/clyde/gi, 'Clyd3').trim().slice(0, 80);
  return n || brand.name;
}

/** Aspectos configurados en un servidor: { canal: { name, avatar } }. */
function looksFromConfig(cfg) {
  const out = {};
  const base = publicBase();
  // Canal trampa: por defecto sale como ASTRIX Security con el logo de ASTRIX
  if (cfg.honeypot?.enabled && cfg.honeypot.channel && cfg.honeypot.astrixLook !== false) {
    out[cfg.honeypot.channel] = { name: `${brand.name} Security`, avatar: base ? `${base}/brand-logo` : null };
  }
  const c = cfg.channelLook;
  if (c?.enabled !== false) {
    for (const p of c?.profiles || []) {
      if (!p?.channel || (!p.name && !p.avatarImage)) continue;
      out[p.channel] = { name: cleanName(p.name || brand.name), avatar: p.avatarImage || null };
    }
  }
  return out;
}

/** Guarda el índice canal → aspecto (se llama al guardar la configuración). */
async function reindex(gid, cfg) {
  const looks = looksFromConfig(cfg);
  const before = (await db.kvGet(kvList(gid)).catch(() => null)) || [];
  for (const ch of before) if (!looks[ch]) { await db.kvDel(kvLook(ch)).catch(() => {}); memo.delete(ch); }
  for (const [ch, look] of Object.entries(looks)) { await db.kvSet(kvLook(ch), { ...look, gid }).catch(() => {}); memo.set(ch, { look, at: Date.now() }); }
  await db.kvSet(kvList(gid), Object.keys(looks)).catch(() => {});
  return looks;
}

async function lookFor(ch) {
  const m = memo.get(ch);
  if (m && Date.now() - m.at < MEMO_MS) return m.look;
  const look = (await db.kvGet(kvLook(ch)).catch(() => null)) || null;
  memo.set(ch, { look, at: Date.now() });
  if (memo.size > 5000) memo.delete(memo.keys().next().value);
  return look;
}

/** Webhook del bot en ese canal (lo reutiliza o lo crea). */
async function webhookFor(client, ch, post, { fresh = false } = {}) {
  if (!fresh) {
    const saved = await db.kvGet(kvHook(ch)).catch(() => null);
    if (saved?.id && saved.token) return saved;
  }
  const appId = client.application?.id || client.user?.id || process.env.CLIENT_ID;
  const list = await client.rest.get(Routes.channelWebhooks(ch)).catch(() => []);
  let hook = (list || []).find((w) => w.token && (w.application_id === appId || w.user?.id === client.user?.id) && w.name === brand.name);
  if (!hook) hook = await post(Routes.channelWebhooks(ch), { body: { name: brand.name }, reason: 'Aspecto del bot en este canal' });
  const saved = { id: hook.id, token: hook.token };
  await db.kvSet(kvHook(ch), saved).catch(() => {});
  return saved;
}

/** ¿Es un mensaje de nuestro propio webhook? (para que la seguridad no lo trate como sospechoso) */
async function isOwnWebhook(ch, webhookId) {
  const saved = await db.kvGet(kvHook(ch)).catch(() => null);
  return !!saved && saved.id === webhookId;
}

function webhookSafe(body) {
  return body && !body.message_reference && !body.sticker_ids?.length;
}

function install(client) {
  if (!client?.rest || client.rest.__lookInstalled) return client;
  client.rest.__lookInstalled = true;
  const post = client.rest.post.bind(client.rest);
  const patch = client.rest.patch.bind(client.rest);

  client.rest.post = async (route, opts = {}) => {
    const m = typeof route === 'string' && /^\/channels\/(\d+)\/messages$/.exec(route);
    if (!m || !webhookSafe(opts.body)) return post(route, opts);
    const look = await lookFor(m[1]).catch(() => null);
    if (!look) return post(route, opts);
    const { nonce, enforce_nonce: _e, ...rest } = opts.body || {};
    const body = { ...rest, username: cleanName(look.name), avatar_url: look.avatar || undefined };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const hook = await webhookFor(client, m[1], post, { fresh: attempt > 0 });
        return await post(Routes.webhook(hook.id, hook.token), { body, files: opts.files, query: new URLSearchParams({ wait: 'true' }), auth: false });
      } catch (err) {
        // Webhook borrado: se crea otro una vez. Sin permiso para webhooks: se manda normal.
        if (attempt === 0 && (err?.code === 10015 || err?.status === 404)) { await db.kvDel(kvHook(m[1])).catch(() => {}); continue; }
        break;
      }
    }
    return post(route, { ...opts, body: opts.body });
  };

  client.rest.patch = async (route, opts = {}) => {
    try {
      return await patch(route, opts);
    } catch (err) {
      const m = typeof route === 'string' && /^\/channels\/(\d+)\/messages\/(\d+)$/.exec(route);
      if (!m || err?.code !== 50005) throw err; // 50005: el mensaje es del webhook, no del bot
      const hook = await db.kvGet(kvHook(m[1])).catch(() => null);
      if (!hook?.id) throw err;
      return patch(Routes.webhookMessage(hook.id, hook.token, m[2]), { ...opts, auth: false });
    }
  };
  return client;
}

module.exports = { install, reindex, looksFromConfig, lookFor, isOwnWebhook, cleanName, _memo: memo };
