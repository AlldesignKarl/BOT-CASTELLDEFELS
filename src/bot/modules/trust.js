/**
 * «Pedir permiso al dueño» (panel → Plantillas): alguien que ya entra al panel pide ser persona de confianza.
 * El dueño acepta con un botón, en su privado o en el panel → «Equipo del panel». Así nadie tiene que copiar ningún ID.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const { loadConfig, patchModule } = require('../../config');

const MAX = 25;
const KEEP = 30 * 86_400_000;
const key = (gid) => `trust:req:${gid}`;
const isId = (x) => /^\d{16,21}$/.test(String(x || ''));

async function list(gid) {
  const l = await db.kvGet(key(gid)).catch(() => null);
  return Array.isArray(l) ? l : [];
}
async function drop(gid, uid) {
  const l = await list(gid);
  if (l.some((r) => r.id === uid)) await db.kvSet(key(gid), l.filter((r) => r.id !== uid), KEEP);
}

/** Solo el dueño y quien ya es de confianza lo decide (el creador del bot, no). */
async function canDecide(gid, uid, ownerId) {
  return require('./guard').canEditSecurity(await loadConfig(gid), uid, ownerId);
}

async function set(gid, uid, on) {
  if (!isId(uid)) throw new Error('Pon un ID de Discord válido');
  const cur = (await loadConfig(gid)).security.trustedUsers || [];
  if (on && !cur.includes(uid)) {
    if (cur.length >= MAX) throw new Error('Ya hay 25 personas de confianza: quita a alguien en el panel.');
    await patchModule(gid, 'security', { trustedUsers: [...cur, uid] });
  } else if (!on && cur.includes(uid)) await patchModule(gid, 'security', { trustedUsers: cur.filter((x) => x !== uid) });
  await drop(gid, uid);
}

/** Apunta la petición y se la manda al dueño por privado. `sent`: si le ha llegado. */
async function ask(client, guild, who) {
  const l = await list(guild.id);
  await db.kvSet(key(guild.id), [{ ...who, at: Date.now() }, ...l.filter((r) => r.id !== who.id)].slice(0, 20), KEEP);
  if (!(await db.lock(`trust:dm:${guild.id}:${who.id}`, 12 * 3_600_000))) return { sent: true }; // un privado cada 12 h como mucho
  try {
    const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: guild.ownerId } });
    await client.rest.post(Routes.channelMessages(ch.id), { body: {
      allowed_mentions: { parse: [] },
      embeds: [{ color: 0xF59E0B, title: '🤝 Te piden permiso', description: `<@${who.id}> (\`${who.username}\`) pide ser **persona de confianza** en **${guild.name}**.\n\nSi aceptas, podrá **eliminar todos los canales** desde el panel y **cambiar la seguridad**, y ASTRIX no le frenará. Acepta solo si le conoces y te fías.` }],
      components: [{ type: 1, components: [
        { type: 2, style: 3, custom_id: `trq:ok:${guild.id}:${who.id}`, label: 'Aceptar', emoji: { name: '✅' } },
        { type: 2, style: 2, custom_id: `trq:no:${guild.id}:${who.id}`, label: 'Rechazar' }] }],
    } });
    return { sent: true };
  } catch {
    await db.kvDel(`trust:dm:${guild.id}:${who.id}`).catch(() => {}); // tiene los privados cerrados: lo verá en el panel
    return { sent: false };
  }
}

/** Botones del privado. */
async function handle(interaction, action, [gid, uid]) {
  const guild = interaction.guild;
  if (!guild || guild.id !== gid || !isId(uid)) return null;
  if (!(await canDecide(gid, interaction.user.id, guild.ownerId))) return interaction.reply({ content: 'Solo puede decidirlo el dueño del servidor.', flags: 64 });
  const done = (color, title, description) => interaction.update({ embeds: [{ color, title, description }], components: [], allowedMentions: { parse: [] } });
  if (action === 'no') {
    await drop(gid, uid);
    return done(0x64748B, 'Petición rechazada', `<@${uid}> no es persona de confianza en **${guild.name}**.`);
  }
  if (action !== 'ok') return null;
  try { await set(gid, uid, true); } catch (e) { return interaction.reply({ content: `❌ ${e.message}`, flags: 64 }); }
  return done(0x22C55E, '✅ Ya es persona de confianza', `<@${uid}> ya puede eliminar todos los canales de **${guild.name}** desde el panel.\n\nPara quitárselo: Panel → Equipo del panel.`);
}

module.exports = { MAX, list, drop, canDecide, set, ask, components: { trq: handle } };
