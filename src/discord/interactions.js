/**
 * Endpoint de interacciones de Discord (modo Vercel).
 *
 * Discord envía cada comando / botón / formulario como una petición POST firmada a
 * https://TU-PROYECTO.vercel.app/interactions. Aquí:
 *  1. Se comprueba la firma Ed25519 con la PUBLIC_KEY de la aplicación (si no es válida → 401).
 *  2. Se carga el servidor por REST y se crea la interacción de discord.js.
 *  3. Se ejecuta el mismo código del bot; la primera respuesta (reply, deferReply, update,
 *     showModal...) se devuelve como respuesta HTTP. Si tarda demasiado se "difiere" sola.
 */
const crypto = require('crypto');
const {
  Events, Routes, InteractionType, InteractionResponseType, MessageFlags,
} = require('discord.js');
const { getRestClient, ensureUser, hydrateGuild } = require('./client');

const MAX_SKEW_S = 5 * 60; // firmas con más de 5 minutos se rechazan (evita reenvíos)
let keyCache = null;

const HEX64 = /^[0-9a-f]{64}$/i;

/** Clave pública de Discord: PUBLIC_KEY, DISCORD_PUBLIC_KEY o cualquier variable con «PUBLIC» en el nombre (p. ej. PUBLICKEYY). */
function publicKeyHex(env = process.env) {
  for (const k of ['PUBLIC_KEY', 'DISCORD_PUBLIC_KEY']) {
    const v = (env[k] || '').trim();
    if (HEX64.test(v)) return v;
  }
  for (const k of Object.keys(env).sort()) {
    const v = (env[k] || '').trim();
    if (/PUBLIC/i.test(k) && HEX64.test(v)) return v;
  }
  return '';
}

function publicKey() {
  const hex = publicKeyHex();
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  if (keyCache?.hex !== hex) {
    keyCache = {
      hex,
      key: crypto.createPublicKey({
        key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(hex, 'hex')]),
        format: 'der',
        type: 'spki',
      }),
    };
  }
  return keyCache.key;
}

/** Comprueba la firma de Discord. */
function verifySignature(rawBody, signature, timestamp) {
  const key = publicKey();
  if (!key || !signature || !timestamp) return false;
  if (!/^[0-9a-f]{128}$/i.test(signature) || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_SKEW_S) return false;
  try {
    return crypto.verify(null, Buffer.concat([Buffer.from(timestamp, 'utf8'), rawBody]), key, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

// ───────────────────── Interceptar la respuesta a la interacción ─────────────────────
const pending = new Map(); // interactionId -> controlador
let patched = false;

function patchRest(client) {
  if (patched) return;
  patched = true;
  const rest = client.rest;
  const original = rest.request.bind(rest);
  rest.originalRequest = original;
  rest.request = (options) => {
    const m = /^\/interactions\/(\d+)\/[^/]+\/callback$/.exec(options.fullRoute || '');
    const ctl = m && pending.get(m[1]);
    if (ctl) return ctl.callback(options);
    return original(options);
  };
}

function controller({ client, raw, send, startedAt }) {
  const rest = client.rest;
  const appId = raw.application_id;
  const original = (opts) => rest.originalRequest(opts);
  const webhook = (method, path, body, files) => original({
    method, fullRoute: path, body, files, auth: false,
  });
  const originalMsg = Routes.webhookMessage(appId, raw.token, '@original');
  const isComponent = raw.type === InteractionType.MessageComponent || (raw.type === InteractionType.ModalSubmit && raw.message);

  const ctl = {
    httpSent: false,
    autoDeferred: false,
    sendHttp(payload) {
      if (ctl.httpSent) return;
      ctl.httpSent = true;
      clearTimeout(ctl.timer);
      send(payload);
    },
    async callback(options) {
      const body = options.body || {};
      const files = options.files?.length ? options.files : undefined;
      const { type } = body;
      const data = body.data || {};

      if (!ctl.httpSent) {
        if (!files) {
          ctl.sendHttp(body);
          return undefined;
        }
        // Con archivos: se difiere y luego se edita el mensaje con los adjuntos
        if (type === InteractionResponseType.UpdateMessage) {
          ctl.sendHttp({ type: InteractionResponseType.DeferredMessageUpdate });
        } else {
          ctl.sendHttp({ type: InteractionResponseType.DeferredChannelMessageWithSource, data: { flags: (data.flags || 0) & MessageFlags.Ephemeral } });
        }
        await new Promise((r) => { setTimeout(r, 300); });
        await webhook('PATCH', originalMsg, data, files);
        return undefined;
      }

      // La respuesta HTTP ya se envió sola (auto-diferida, siempre efímera "pensando...")
      switch (type) {
        case InteractionResponseType.DeferredChannelMessageWithSource:
        case InteractionResponseType.DeferredMessageUpdate:
          return undefined;
        case InteractionResponseType.ChannelMessageWithSource:
          await webhook('PATCH', originalMsg, data, files);
          return undefined;
        case InteractionResponseType.UpdateMessage: {
          // Editar el mensaje del botón directamente; si no se puede (efímero), se muestra en el "pensando..."
          const msg = raw.message;
          const ok = msg && !(msg.flags & MessageFlags.Ephemeral)
            ? await original({ method: 'PATCH', fullRoute: Routes.channelMessage(msg.channel_id, msg.id), body: data, files }).then(() => true).catch(() => false)
            : false;
          if (ok) await webhook('DELETE', originalMsg).catch(() => {});
          else await webhook('PATCH', originalMsg, data, files);
          return undefined;
        }
        case InteractionResponseType.Modal:
          await webhook('PATCH', originalMsg, { content: '⏱️ Discord tardó demasiado en abrir el formulario. Vuelve a pulsarlo, por favor.' });
          return undefined;
        case InteractionResponseType.ApplicationCommandAutocompleteResult:
          return undefined;
        default:
          return undefined;
      }
    },
    /** Si el código tarda, se responde "pensando..." para que Discord no dé error. */
    armTimer() {
      // En un arranque en frío ya se ha gastado parte de los 3 s de Discord
      const delay = process.uptime() < 8 ? 900 : 2000;
      const remaining = Math.max(100, delay - (Date.now() - startedAt));
      ctl.timer = setTimeout(() => {
        if (ctl.httpSent) return;
        ctl.autoDeferred = true;
        if (raw.type === InteractionType.ApplicationCommandAutocomplete) {
          ctl.sendHttp({ type: InteractionResponseType.ApplicationCommandAutocompleteResult, data: { choices: [] } });
        } else {
          ctl.sendHttp({ type: InteractionResponseType.DeferredChannelMessageWithSource, data: { flags: MessageFlags.Ephemeral } });
        }
      }, remaining);
    },
    /** Al terminar sin haber respondido: se confirma en silencio. */
    finish() {
      clearTimeout(ctl.timer);
      if (ctl.httpSent) {
        if (ctl.autoDeferred && !ctl.usedAfterDefer) webhook('DELETE', originalMsg).catch(() => {});
        return;
      }
      if (raw.type === InteractionType.ApplicationCommandAutocomplete) {
        ctl.sendHttp({ type: InteractionResponseType.ApplicationCommandAutocompleteResult, data: { choices: [] } });
      } else if (isComponent) {
        ctl.sendHttp({ type: InteractionResponseType.DeferredMessageUpdate });
      } else {
        ctl.sendHttp({ type: InteractionResponseType.ChannelMessageWithSource, data: { content: 'Hecho.', flags: MessageFlags.Ephemeral } });
      }
    },
  };
  // Marca si el código respondió algo después de la auto-diferida (para no borrar su respuesta)
  const cb = ctl.callback;
  ctl.callback = (options) => {
    if (ctl.httpSent) ctl.usedAfterDefer = true;
    return cb(options);
  };
  return ctl;
}

/** Crea el objeto de interacción de discord.js a partir de los datos crudos. */
function buildInteraction(client, raw) {
  let created = null;
  const listener = (i) => { created = i; };
  client.on(Events.InteractionCreate, listener);
  try {
    client.actions.InteractionCreate.handle(raw);
  } finally {
    client.off(Events.InteractionCreate, listener);
  }
  return created;
}

/**
 * Procesa una petición de Discord.
 * @param {Buffer} rawBody cuerpo sin procesar (necesario para la firma)
 * @param {object} headers cabeceras de la petición
 * @param {(status:number, payload:object) => void} respond envía la respuesta HTTP
 * @param {(p:Promise) => void} keepAlive mantiene viva la función mientras se termina el trabajo
 * @param {(interaction) => Promise} run ejecuta la interacción (core.dispatch)
 */
async function handleRequest({ rawBody, headers, respond, keepAlive, run, onGuild }) {
  const startedAt = Date.now();
  if (!verifySignature(rawBody, headers['x-signature-ed25519'], headers['x-signature-timestamp'])) {
    respond(401, { error: 'Firma no válida' });
    return;
  }
  let raw;
  try {
    raw = JSON.parse(rawBody.toString('utf8'));
  } catch {
    respond(400, { error: 'JSON no válido' });
    return;
  }
  if (raw.type === InteractionType.Ping) {
    respond(200, { type: InteractionResponseType.Pong });
    return;
  }
  if (process.env.CLIENT_ID && raw.application_id !== process.env.CLIENT_ID) {
    respond(401, { error: 'Aplicación incorrecta' });
    return;
  }

  const client = getRestClient();
  patchRest(client);

  let sent = false;
  const send = (payload) => {
    if (sent) return;
    sent = true;
    respond(200, payload);
  };
  const ctl = controller({ client, raw, send, startedAt });
  ctl.armTimer();

  const work = (async () => {
    try {
      await ensureUser();
      if (!raw.guild_id) {
        ctl.sendHttp({ type: InteractionResponseType.ChannelMessageWithSource, data: { content: 'Este bot solo funciona dentro de un servidor.', flags: MessageFlags.Ephemeral } });
        return;
      }
      const guild = await hydrateGuild(raw.guild_id);
      if (!guild) {
        ctl.sendHttp({ type: InteractionResponseType.ChannelMessageWithSource, data: { content: 'No tengo acceso a este servidor.', flags: MessageFlags.Ephemeral } });
        return;
      }
      if (onGuild) onGuild(guild).catch?.(() => {});
      const interaction = buildInteraction(client, raw);
      if (!interaction) {
        ctl.finish();
        return;
      }
      pending.set(raw.id, ctl);
      await run(interaction);
    } catch (err) {
      console.error('[interacciones]', err);
      ctl.sendHttp({ type: InteractionResponseType.ChannelMessageWithSource, data: { content: '❌ Ha ocurrido un error. Inténtalo de nuevo en unos segundos.', flags: MessageFlags.Ephemeral } });
    } finally {
      ctl.finish();
      pending.delete(raw.id);
    }
  })();
  keepAlive(work);
}

module.exports = { handleRequest, verifySignature, publicKeyHex };
