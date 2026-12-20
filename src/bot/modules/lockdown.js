/**
 * Cierre de emergencia: nadie (menos el staff) puede escribir en un canal o en todo el servidor.
 * Se guardan los permisos que había y al desbloquear se dejan exactamente como estaban.
 * Se cierran @everyone y los roles que tenían permiso propio para escribir (p. ej. «Verificado»);
 * los roles del staff reciben permiso para escribir mientras dure el cierre.
 */
const { Routes, PermissionFlagsBits } = require('discord.js');
const db = require('../../database');
const { loadConfig } = require('../../config');

const SEND = PermissionFlagsBits.SendMessages | PermissionFlagsBits.SendMessagesInThreads | PermissionFlagsBits.CreatePublicThreads
  | PermissionFlagsBits.CreatePrivateThreads | PermissionFlagsBits.AddReactions;
const LOCKABLE = new Set([0, 2, 5, 13, 15, 16]); // texto, voz, anuncios, escenario, foros, multimedia
const key = (gid) => `lockdown:${gid}`;
const B = (v) => BigInt(v || 0);

async function getState(gid) {
  return (await db.kvGet(key(gid)).catch(() => null)) || { channels: {} };
}
async function saveState(gid, st) {
  if (!Object.keys(st.channels).length) return db.kvDel(key(gid)).catch(() => {});
  return db.kvSet(key(gid), st).catch(() => {});
}

function staffRoleIds(cfg) {
  return [...new Set([...(cfg.general.fundacionRoles || []), ...(cfg.general.adminRoles || []), ...(cfg.general.staffRoles || [])])];
}

/** Cierra un canal (devuelve false si ya estaba cerrado o no se puede). */
async function lockOne(client, gid, ch, cfg, st, reason) {
  if (st.channels[ch.id]) return false;
  const staff = staffRoleIds(cfg);
  const overwrites = ch.permission_overwrites || [];
  const saved = [];
  const targets = new Map();
  const everyone = overwrites.find((o) => o.id === gid) || { id: gid, type: 0, allow: '0', deny: '0', missing: true };
  targets.set(gid, everyone);
  for (const o of overwrites) {
    if (o.type === 0 && o.id !== gid && !staff.includes(o.id) && (B(o.allow) & PermissionFlagsBits.SendMessages)) targets.set(o.id, o);
  }
  for (const [id, o] of targets) {
    saved.push({ id, type: o.type, allow: String(o.allow || '0'), deny: String(o.deny || '0'), existed: !o.missing });
    await client.rest.put(Routes.channelPermission(ch.id, id), { body: { type: o.type, allow: String(B(o.allow) & ~SEND), deny: String(B(o.deny) | SEND) }, reason });
  }
  for (const id of staff.slice(0, 10)) {
    const o = overwrites.find((x) => x.id === id);
    saved.push({ id, type: 0, allow: String(o?.allow || '0'), deny: String(o?.deny || '0'), existed: !!o });
    await client.rest.put(Routes.channelPermission(ch.id, id), { body: { type: 0, allow: String(B(o?.allow) | PermissionFlagsBits.SendMessages), deny: String(B(o?.deny) & ~PermissionFlagsBits.SendMessages) }, reason }).catch(() => {});
  }
  st.channels[ch.id] = saved;
  return true;
}

async function unlockOne(client, chId, saved, reason) {
  for (const o of saved) {
    if (o.existed) await client.rest.put(Routes.channelPermission(chId, o.id), { body: { type: o.type, allow: o.allow, deny: o.deny }, reason }).catch(() => {});
    else await client.rest.delete(Routes.channelPermission(chId, o.id), { reason }).catch(() => {});
  }
}

async function lockChannel(client, gid, channelId, { reason = 'Cierre de emergencia', by } = {}) {
  const cfg = await loadConfig(gid, 60_000);
  const st = await getState(gid);
  const ch = await client.rest.get(Routes.channel(channelId));
  if (!LOCKABLE.has(ch.type)) throw new Error('Ese canal no se puede cerrar.');
  const done = await lockOne(client, gid, ch, cfg, st, `${reason}${by ? ` · por ${by}` : ''}`.slice(0, 400));
  if (!done) throw new Error('Ese canal ya está cerrado.');
  st.at = st.at || Date.now();
  await saveState(gid, st);
  return true;
}

async function unlockChannel(client, gid, channelId, { reason = 'Fin del cierre' } = {}) {
  const st = await getState(gid);
  const saved = st.channels[channelId];
  if (!saved) throw new Error('Ese canal no está cerrado por el bot.');
  await unlockOne(client, channelId, saved, reason);
  delete st.channels[channelId];
  if (st.guild && !Object.keys(st.channels).length) st.guild = null;
  await saveState(gid, st);
  return true;
}

/** Cierra todos los canales en los que se puede escribir. */
async function lockGuild(client, gid, { reason = 'Cierre de emergencia del servidor', by } = {}) {
  const cfg = await loadConfig(gid, 60_000);
  const st = await getState(gid);
  const channels = await client.rest.get(Routes.guildChannels(gid));
  const skip = new Set([cfg.shield?.alertChannel, cfg.security?.alertChannel, cfg.logs?.channel, cfg.logs?.modChannel, cfg.general?.logChannel, cfg.honeypot?.channel].filter(Boolean));
  const list = channels.filter((c) => LOCKABLE.has(c.type) && !skip.has(c.id)).slice(0, 150);
  let locked = 0;
  let failed = 0;
  const why = `${reason}${by ? ` · ${by}` : ''}`.slice(0, 400);
  for (let i = 0; i < list.length; i += 5) {
    await Promise.all(list.slice(i, i + 5).map((c) => lockOne(client, gid, c, cfg, st, why).then((ok) => { if (ok) locked++; }).catch(() => { failed++; })));
  }
  st.guild = { at: Date.now(), reason, by: by || null };
  st.at = st.at || Date.now();
  await saveState(gid, st);
  await require('./secEvents').push(gid, { title: `Servidor cerrado · ${reason}`, kind: 'locked', level: 'high' });
  return { locked, failed, total: list.length };
}

async function unlockGuild(client, gid, { reason = 'Fin del cierre de emergencia' } = {}) {
  const st = await getState(gid);
  const ids = Object.keys(st.channels);
  if (!ids.length) throw new Error('El servidor no está cerrado.');
  for (let i = 0; i < ids.length; i += 5) {
    await Promise.all(ids.slice(i, i + 5).map((id) => unlockOne(client, id, st.channels[id], reason)));
  }
  await db.kvDel(key(gid)).catch(() => {});
  await require('./secEvents').push(gid, { title: 'Servidor abierto de nuevo', kind: 'unlocked', level: 'ok' });
  return { unlocked: ids.length };
}

async function status(gid) {
  const st = await getState(gid);
  return { guild: st.guild || null, channels: Object.keys(st.channels) };
}

module.exports = { lockChannel, unlockChannel, lockGuild, unlockGuild, status, SEND };
