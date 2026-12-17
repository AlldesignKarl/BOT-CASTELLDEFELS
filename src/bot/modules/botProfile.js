/**
 * Perfil del bot en cada servidor: nombre, foto, banner y descripción que SOLO se ven en ese servidor
 * (Discord lo permite de forma nativa: «Modify Current Member»). En el resto de servidores el bot
 * sigue con su perfil normal.
 *
 * Solo se manda a Discord lo que ha cambiado desde la última vez (Discord limita los cambios de foto).
 */
const crypto = require('crypto');
const { Routes } = require('discord.js');
const { getConfig, getState, setState } = require('../../config');
const { loadImage, sniff } = require('../utils/storedImages');
const { _publicUrl: publicUrl } = require('../utils/images');

const MAX_BYTES = 8 * 1024 * 1024;
const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** Bytes de una imagen: las subidas al panel se leen directamente; las de fuera, con cuidado. */
async function imageBytes(guildId, url) {
  const own = /\/img\/(\d{16,21})\/([a-f0-9]{24}\.(?:png|jpg|gif|webp))$/.exec(String(url));
  if (own && own[1] === String(guildId)) {
    const img = await loadImage(own[1], own[2]);
    if (img) return img.buf;
  }
  let target = String(url);
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https:\/\//.test(target) || !(await publicUrl(target))) throw new Error('La dirección de la imagen no es válida (tiene que empezar por https://).');
    const res = await fetch(target, { signal: AbortSignal.timeout(8000), redirect: 'manual' });
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (loc) { target = new URL(loc, target).toString(); continue; }
    if (!res.ok) throw new Error(`No se ha podido descargar la imagen (${res.status}).`);
    if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('La imagen pesa demasiado (máximo 8 MB).');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('La imagen pesa demasiado (máximo 8 MB).');
    return buf;
  }
  throw new Error('La imagen redirige demasiadas veces.');
}

async function dataUri(guildId, url) {
  const buf = await imageBytes(guildId, url);
  const ext = sniff(buf);
  if (!ext) throw new Error('Formato de imagen no admitido: usa PNG, JPG, GIF o WEBP.');
  return `data:${MIME[ext]};base64,${buf.toString('base64')}`;
}

const fp = (v) => crypto.createHash('sha1').update(String(v ?? '')).digest('hex').slice(0, 12);

function discordError(err) {
  const code = err?.code ?? err?.rawError?.code;
  const raw = JSON.stringify(err?.rawError?.errors || {});
  if (err?.status === 429 || /too fast|rate/i.test(raw + (err?.message || ''))) return 'Discord no deja cambiar el perfil tan seguido. Espera unos minutos y vuelve a guardar.';
  if (code === 50013) return 'Me falta el permiso «Cambiar apodo» en este servidor.';
  if (/BANNER|banner/.test(raw)) return 'Discord no ha aceptado el banner (prueba con otra imagen, mejor horizontal).';
  if (/AVATAR|avatar/.test(raw)) return 'Discord no ha aceptado la foto (prueba con otra imagen).';
  if (/bio/.test(raw)) return 'Discord no ha aceptado la descripción (máximo 190 caracteres).';
  if (/nick/.test(raw)) return 'Discord no ha aceptado el nombre (máximo 32 caracteres).';
  return `Discord no ha aceptado el cambio (${String(err?.rawError?.message || err?.message || err).slice(0, 160)}).`;
}

/**
 * Pone en Discord el perfil configurado para este servidor. Devuelve { ok, changed: [...], message }.
 * Con force se manda todo aunque no haya cambiado.
 */
async function applyBotProfile(guild, { force = false, profile } = {}) {
  const c = profile || getConfig(guild.id).botProfile || {};
  const last = force ? {} : ((await getState(guild.id, 'botProfileApplied').catch(() => null)) || {});
  const want = { nick: (c.nick || '').trim(), avatar: (c.avatarImage || '').trim(), banner: (c.bannerImage || '').trim(), bio: (c.bio || '').trim() };
  const body = {};
  const changed = [];
  if (last.nick !== fp(want.nick)) { body.nick = want.nick || null; changed.push('nombre'); }
  if (last.bio !== fp(want.bio)) { body.bio = want.bio || null; changed.push('descripción'); }
  try {
    if (last.avatar !== fp(want.avatar)) { body.avatar = want.avatar ? await dataUri(guild.id, want.avatar) : null; changed.push('foto'); }
    if (last.banner !== fp(want.banner)) { body.banner = want.banner ? await dataUri(guild.id, want.banner) : null; changed.push('banner'); }
  } catch (err) {
    return { ok: false, changed: [], message: err.message };
  }
  if (!changed.length) return { ok: true, changed, message: 'El perfil del bot en este servidor ya estaba al día.' };
  try {
    await guild.client.rest.patch(Routes.guildMember(guild.id, '@me'), { body, reason: 'Perfil del bot cambiado desde el panel', signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    return { ok: false, changed: [], message: discordError(err) };
  }
  await setState(guild.id, 'botProfileApplied', { nick: fp(want.nick), bio: fp(want.bio), avatar: fp(want.avatar), banner: fp(want.banner), at: Date.now() }).catch(() => {});
  return { ok: true, changed, message: `Perfil del bot actualizado en este servidor: ${changed.join(', ')}. Solo se ve aquí; en los demás servidores sigue igual.` };
}

module.exports = { applyBotProfile, _imageBytes: imageBytes };
