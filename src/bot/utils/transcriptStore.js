/**
 * Transcripciones de tickets guardadas en la web del bot.
 *
 * Discord enseña los archivos .html adjuntos como código, así que en vez de adjuntarlas se guardan
 * (comprimidas) y se abren con un botón «Ver transcripción». El enlace lleva una clave aleatoria
 * imposible de adivinar: solo lo tiene quien recibe el mensaje (el usuario y el canal de registros).
 */
const crypto = require('crypto');
const zlib = require('zlib');
const db = require('../../database');
const { publicBase } = require('./storedImages');

const MAX_BYTES = 4 * 1024 * 1024;

/** Guarda la transcripción y devuelve { url } o null si no hay web pública (entonces se adjunta). */
async function saveTranscript(guildId, buffer) {
  const base = publicBase();
  if (!base || !/^\d{16,21}$/.test(String(guildId)) || !Buffer.isBuffer(buffer) || buffer.length > MAX_BYTES) return null;
  const token = crypto.randomBytes(18).toString('base64url');
  await db.kvSet(`tr:${guildId}:${token}`, { z: zlib.gzipSync(buffer).toString('base64'), at: Date.now() });
  return { url: `${base}/transcripcion/${guildId}/${token}`, token };
}

/** HTML de una transcripción guardada, o null. */
async function loadTranscript(guildId, token) {
  if (!/^\d{16,21}$/.test(String(guildId)) || !/^[A-Za-z0-9_-]{24}$/.test(String(token))) return null;
  const row = await db.kvGet(`tr:${guildId}:${token}`);
  if (!row?.z) return null;
  try {
    return zlib.gunzipSync(Buffer.from(row.z, 'base64'));
  } catch {
    return null;
  }
}

module.exports = { saveTranscript, loadTranscript };
