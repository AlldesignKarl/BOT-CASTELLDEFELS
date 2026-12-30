/**
 * Lo que solo puede hacer la cuenta creadora desde Discord (/creador) y el privado que le llega cuando ASTRIX
 * entra en un servidor o sale de él.
 *
 * El comando no se registra en todos los servidores: sale en los que son de la cuenta creadora y en los que ella
 * encienda en el Centro de mando. Además, cada uso y cada botón comprueban la cuenta: verlo no basta para usarlo.
 */
const crypto = require('crypto');
const { Routes } = require('discord.js');
const db = require('../../database');
const { loadConfig } = require('../../config');
const premium = require('./premium');

const KEY = 'creator:cmds'; // { on: { servidor: true|false }, notify }
const DRAFT = 'creator:say:';
const COLOR = 0x8b5cf6;
const ID = /^\d{16,21}$/;
const HOUR = 3_600_000;

const isCreator = (client, userId) => premium.isOwner(client, userId).catch(() => false);
const settings = async () => ({ on: {}, notify: true, ...((await db.kvGet(KEY).catch(() => null)) || {}) });
const n = (v) => Number(v || 0).toLocaleString('es-ES', { useGrouping: 'always' });

// ───── Dónde sale el comando ─────
const owners = new Map(); // servidor → { id, at }
async function ownerOf(client, gid) {
  const known = client.guilds?.cache?.get?.(gid)?.ownerId;
  if (known) return known;
  const m = owners.get(gid);
  if (m && Date.now() - m.at < 6 * HOUR) return m.id;
  const g = await client.rest.get(Routes.guild(gid)).catch(() => null);
  if (g?.owner_id) owners.set(gid, { id: g.owner_id, at: Date.now() });
  return g?.owner_id || null;
}
/** ¿Se registra /creador en este servidor? */
async function here(client, gid, s) {
  const { on } = s || await settings();
  if (typeof on[gid] === 'boolean') return on[gid];
  const owner = await ownerOf(client, gid);
  return !!owner && isCreator(client, owner);
}

/** Lo que se ve en el Centro de mando. */
async function view(client, guilds) {
  const s = await settings();
  const list = [...guilds];
  const out = [];
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let g = list.shift(); g; g = list.shift()) {
      const owner = await ownerOf(client, g.id);
      out.push({ id: g.id, name: g.name, own: !!owner && await isCreator(client, owner), on: await here(client, g.id, s) });
    }
  }));
  return { notify: s.notify !== false, servers: out.sort((a, b) => b.own - a.own || a.name.localeCompare(b.name, 'es')) };
}
async function setServer(gid, on) {
  if (!ID.test(String(gid))) throw new Error('Ese servidor no es válido.');
  const s = await settings();
  s.on[gid] = !!on;
  await db.kvSet(KEY, s);
}
async function setNotify(on) {
  await db.kvSet(KEY, { ...(await settings()), notify: !!on });
}

// ───── Privados a la cuenta creadora ─────
async function tell(client, embed, components) {
  const ids = (await premium.ownerIds(client).catch(() => [])).slice(0, 3);
  const sent = await Promise.all(ids.map(async (id) => {
    try {
      const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: id } });
      await client.rest.post(Routes.channelMessages(ch.id), { body: { embeds: [embed], components, allowed_mentions: { parse: [] } } });
      return true;
    } catch { return false; }
  }));
  return sent.some(Boolean);
}
const panelRow = (path, label) => {
  const base = premium.panelUrl();
  return base ? [{ type: 1, components: [{ type: 2, style: 5, label, url: `${base}/panel#${path}` }] }] : undefined;
};

/** ASTRIX ha entrado en un servidor o ha salido de él. Lo llama el bot 24 h, que es quien se entera al momento. */
async function moved(client, guild, kind) {
  if ((await settings()).notify === false) return false;
  // Una vez por servidor: si lo echan y lo meten seguido, no llegan diez privados
  if (!(await db.lock(`creator:${kind}:${guild.id}`, HOUR))) return false;
  const came = kind === 'in';
  const total = client.guilds.cache.size;
  const owner = guild.ownerId ? await client.rest.get(Routes.user(guild.ownerId)).catch(() => null) : null;
  const icon = guild.iconURL?.({ extension: 'png', size: 128 });
  const members = guild.memberCount || 0;
  return tell(client, {
    color: came ? 0x22c55e : 0xef4444,
    title: came ? '🎉 ASTRIX ha entrado en un servidor' : '👋 ASTRIX ha salido de un servidor',
    description: `**${guild.name || 'Servidor'}**\n\`${guild.id}\``,
    ...(icon ? { thumbnail: { url: icon } } : {}),
    fields: [
      { name: '👥 Miembros', value: n(members), inline: true },
      { name: '👑 Dueño', value: owner ? `${owner.global_name || owner.username} (\`${owner.id}\`)` : guild.ownerId ? `\`${guild.ownerId}\`` : '—', inline: true },
      { name: '🏰 Ahora estás en', value: total === 1 ? '1 servidor' : `${n(total)} servidores`, inline: true },
      ...(came && members > require('./memberLimit').MAX ? [{ name: '⚠️ Pasa del máximo gratis', value: 'Si quieres quitárselo: `/creador sin-maximo`.' }] : []),
    ],
    footer: { text: 'ASTRIX · Aviso solo para ti. Se apaga en el Centro de mando.' },
    timestamp: new Date().toISOString(),
  }, came ? panelRow(`/g/${guild.id}/overview`, 'Abrir su panel') : undefined);
}

// ───── Aviso a todos los servidores ─────
/** Los canales donde el staff de cada servidor recibe las alertas. Los que no tienen, no lo reciben. */
async function targets(client, guilds) {
  const { alertChannel } = require('./guard');
  const list = [...guilds];
  const out = [];
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let g = list.shift(); g; g = list.shift()) {
      const cfg = await loadConfig(g.id).catch(() => null);
      out.push({ gid: g.id, name: g.name, channel: (cfg && alertChannel(cfg)) || null });
    }
  }));
  return out;
}
const noticeEmbed = (d) => ({
  color: COLOR, title: d.title || '📣 Aviso de ASTRIX', description: d.text,
  footer: { text: 'ASTRIX · Mensaje del creador del bot' }, timestamp: new Date().toISOString(),
});
async function draft(d) {
  const id = crypto.randomBytes(8).toString('hex');
  await db.kvSet(DRAFT + id, d, 15 * 60_000);
  return id;
}
const readDraft = (id) => (/^[a-f0-9]{16}$/.test(String(id)) ? db.kvGet(DRAFT + id) : null);
const dropDraft = (id) => db.kvDel(DRAFT + id).catch(() => {});
/** Lo manda y devuelve { sent, none, failed } con los nombres de los servidores. */
async function broadcast(client, d, guilds) {
  const list = await targets(client, guilds);
  const out = { sent: [], none: [], failed: [] };
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let t = list.shift(); t; t = list.shift()) {
      if (!t.channel) { out.none.push(t.name); continue; }
      try {
        await client.rest.post(Routes.channelMessages(t.channel), { body: { embeds: [noticeEmbed(d)], allowed_mentions: { parse: [] } } });
        out.sent.push(t.name);
      } catch { out.failed.push(t.name); }
    }
  }));
  return out;
}

// ───── Buscar a una persona ─────
/** Cuenta de Discord, lista negra y en qué servidores con ASTRIX está (se miran 60 como mucho). */
async function person(client, id, guilds) {
  const uid = String(id || '').trim().replace(/^<@!?(\d+)>$/, '$1');
  if (!ID.test(uid)) throw new Error('Ese ID no es válido. Son solo números (17 a 20).');
  const u = await client.rest.get(Routes.user(uid)).catch((e) => { if (e?.status === 404) return null; throw new Error('Discord no contesta ahora mismo. Prueba en un momento.'); });
  if (!u) throw new Error('No hay ninguna cuenta con ese ID.');
  const list = guilds.slice(0, 60);
  const seen = [];
  await Promise.all([0, 1, 2, 3, 4].map(async () => {
    for (let g = list.shift(); g; g = list.shift()) {
      const m = await client.rest.get(Routes.guildMember(g.id, uid)).catch(() => null);
      if (m) seen.push({ id: g.id, name: g.name, joined: Date.parse(m.joined_at) || null, owner: (await ownerOf(client, g.id)) === uid });
    }
  }));
  return { user: u, created: Number((BigInt(uid) >> 22n) + 1420070400000n), black: await require('./blacklist').get(uid).catch(() => null), servers: seen, more: guilds.length > 60 };
}

module.exports = {
  COLOR, isCreator, settings, here, view, setServer, setNotify, ownerOf, tell, panelRow, moved, targets, noticeEmbed, draft, readDraft, dropDraft, broadcast, person,
  _reset() { owners.clear(); },
};
