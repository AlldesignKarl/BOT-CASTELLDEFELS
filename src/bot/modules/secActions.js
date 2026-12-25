/**
 * Botones debajo de los avisos de seguridad: responder sin salir de Discord (banear, expulsar, aislar,
 * deshacer un castigo equivocado o marcar a alguien como de confianza).
 *
 * Cada botón comprueba los permisos de quien lo pulsa y que no toque a nadie por encima. Todo queda en el
 * historial de sanciones. El aviso no cambia: el botón usado se queda con lo que se ha hecho y por quién.
 */
const { PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const db = require('../../database');

const SECONDARY = 2;
const SUCCESS = 3;
const DANGER = 4;
const ACTS = {
  ban: { label: 'Banear', emoji: '⛔', style: DANGER, perm: P.BanMembers, need: 'Banear miembros', done: 'Baneado' },
  kick: { label: 'Expulsar', emoji: '👢', style: SECONDARY, perm: P.KickMembers, need: 'Expulsar miembros', done: 'Expulsado' },
  mute: { label: 'Aislar 24 h', emoji: '🔇', style: SECONDARY, perm: P.ModerateMembers, need: 'Aislar miembros', done: 'Aislado 24 h' },
  unban: { label: 'Quitar el baneo', emoji: '🔓', style: SECONDARY, perm: P.BanMembers, need: 'Banear miembros', done: 'Baneo quitado' },
  unmute: { label: 'Quitar el aislamiento', emoji: '🔊', style: SECONDARY, perm: P.ModerateMembers, need: 'Aislar miembros', done: 'Aislamiento quitado' },
  roles: { label: 'Devolverle los roles', emoji: '↩️', style: SECONDARY, owner: true, done: 'Roles devueltos' },
  trust: { label: 'Es de confianza', emoji: '🤝', style: SUCCESS, owner: true, done: 'De confianza' },
};
const undoKey = (gid, uid) => `guard:undo:${gid}:${uid}`;

/** Fila de botones para un aviso sobre `uid` (null si están apagados o no hay nada que hacer). */
function buttons(cfg, uid, acts) {
  if (!/^\d{16,21}$/.test(String(uid || '')) || cfg.security?.alertButtons === false) return undefined;
  const list = (acts || []).filter((a) => ACTS[a]).slice(0, 5);
  if (!list.length) return undefined;
  return [{ type: 1, components: list.map((a) => ({ type: 2, style: ACTS[a].style, custom_id: `sec:${a}:${uid}`, label: ACTS[a].label, emoji: { name: ACTS[a].emoji } })) }];
}

/** Guarda los roles que ha quitado el antinuke, por si había que devolverlos. */
const saveRoles = (gid, uid, roles) => (roles.length ? db.kvSet(undoKey(gid, uid), { roles }, 7 * 86_400_000) : null);

async function run(act, interaction, uid, cfg) {
  const { guild, user } = interaction;
  const moderation = require('./moderation');
  const reason = `Desde un aviso de seguridad (por ${user.username})`;
  const member = await guild.members.fetch({ user: uid, force: true }).catch(() => null);
  if (act === 'trust') {
    const { patchModule } = require('../../config');
    const cur = cfg.security.trustedUsers || [];
    if (cur.length >= 25 && !cur.includes(uid)) throw new Error('Ya hay 25 personas de confianza: quita a alguien en el panel.');
    await patchModule(guild.id, 'security', { trustedUsers: [...new Set([...cur, uid])] });
    return;
  }
  if (act === 'unban') { await moderation.unbanUser({ guild, moderator: user, userId: uid, reason }); return; }
  if (act === 'ban') {
    const target = member?.user || await interaction.client.users.fetch(uid);
    await moderation.banUser({ guild, moderator: user, user: target, reason, deleteDays: 1 });
    return;
  }
  if (!member) throw new Error('Esa persona ya no está en el servidor.');
  if (act === 'unmute') { await member.timeout(null, reason); return; }
  if (act === 'roles') {
    const saved = (await db.kvGet(undoKey(guild.id, uid)))?.roles || [];
    const back = saved.filter((r) => guild.roles.cache.has(r));
    if (!back.length) throw new Error('No quedan roles guardados para devolver (se guardan 7 días).');
    await member.roles.add(back, reason);
    return;
  }
  const type = act === 'kick'
    ? { key: 'expulsion', name: 'Expulsión', emoji: '👢', action: 'kick' }
    : { key: 'aislamiento', name: 'Aislamiento', emoji: '🔇', action: 'timeout' };
  const r = await moderation.applySanction({ guild, moderator: user, target: { user: member.user, member }, type, reason, durationMs: act === 'mute' ? 86_400_000 : 0 });
  const bad = r.warnings.find((w) => /^Error al aplicar/.test(w));
  if (bad) throw new Error(bad);
}

/** ¿Puede esta persona usar el botón sobre `uid`? Devuelve el motivo si no. */
async function denied(act, interaction, uid, cfg) {
  const a = ACTS[act];
  const { guild, member, user } = interaction;
  const guard = require('./guard');
  const boss = guard.canEditSecurity(cfg, user.id, guild.ownerId);
  if (a.owner && !boss) return 'Solo el dueño del servidor y las personas de confianza pueden usar este botón.';
  if (uid === user.id) return 'No puedes usar este botón contigo.';
  if (!boss && !(interaction.memberPermissions || member.permissions)?.has?.(a.perm)) return `Te falta el permiso «${a.need}».`;
  if (['trust', 'roles', 'unban', 'unmute'].includes(act)) return null;
  if (uid === guild.ownerId) return 'Es el dueño del servidor.';
  if (uid === interaction.client.user?.id) return 'Ese soy yo.';
  if (boss) return null;
  const target = await guild.members.fetch({ user: uid, force: true }).catch(() => null);
  if (!target) return null;
  if ((cfg.security?.trustedUsers || []).includes(uid)) return 'Es una persona de confianza: solo puede hacerlo el dueño.';
  if (target.roles.highest.position >= member.roles.highest.position) return 'Esa persona tiene un rol igual o más alto que el tuyo.';
  return null;
}

const components = {
  sec: async (interaction, act, [uid], { cfg }) => {
    const say = (content) => interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    if (!ACTS[act] || !/^\d{16,21}$/.test(String(uid || ''))) return interaction.deferUpdate();
    await interaction.deferUpdate();
    const no = await denied(act, interaction, uid, cfg);
    if (no) return say(`🔒 ${no}`);
    try {
      await run(act, interaction, uid, cfg);
    } catch (err) {
      return say(`❌ ${err?.code === 50013 ? 'Al bot le falta permiso: sube su rol por encima del de esa persona.' : String(err?.message || err).slice(0, 300)}`);
    }
    console.log(`[seguridad] ${interaction.user.username} (${interaction.user.id}) usó «${act}» sobre ${uid} en ${interaction.guildId}`);
    // Solo se cambian los botones (el aviso y su imagen se quedan igual)
    const used = `${ACTS[act].done} · ${interaction.user.globalName || interaction.user.username}`.slice(0, 80);
    const id = `sec:${act}:${uid}`;
    const rows = (interaction.message?.components || []).map((r) => {
      const row = typeof r.toJSON === 'function' ? r.toJSON() : r;
      return { type: 1, components: (row.components || []).map((c) => (c.custom_id === id ? { type: 2, style: SECONDARY, custom_id: c.custom_id, label: used, emoji: { name: '✅' }, disabled: true } : c)) };
    });
    await interaction.editReply({ components: rows }).catch(() => {});
    return say(`✅ ${ACTS[act].done}: <@${uid}>`);
  },
};

module.exports = { components, buttons, saveRoles, ACTS };
