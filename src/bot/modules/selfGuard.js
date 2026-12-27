/**
 * ¿Puede ASTRIX seguir protegiendo el servidor? Se mira cuando cambia un rol o los suyos: si pierde permisos o le ponen
 * por encima un rol capaz de destrozarlo todo, avisa. Solo cuando pasa de estar bien a estar mal, no en cada cambio.
 * No gasta nada en reposo: sale de lo que el bot 24 h ya sabe.
 */
const { PermissionFlagsBits: P } = require('discord.js');
const { loadConfig } = require('../../config');

const NEED = [[P.ViewAuditLog, 'Ver el registro de auditoría'], [P.BanMembers, 'Banear'], [P.KickMembers, 'Expulsar'], [P.ManageRoles, 'Gestionar roles'],
  [P.ManageChannels, 'Gestionar canales'], [P.ManageMessages, 'Gestionar mensajes'], [P.ManageWebhooks, 'Gestionar webhooks'], [P.ModerateMembers, 'Aislar']];
const STRONG = P.Administrator | P.BanMembers | P.ManageRoles | P.ManageChannels | P.ManageGuild;
const WAIT_MS = Number(process.env.SELF_GUARD_MS || 5000);

const last = new Map(); // servidor → lo que le faltaba la última vez
const timers = new Map();

function weak(guild) {
  const me = guild.members.me;
  if (!me) return null;
  const top = me.roles.highest;
  return {
    perms: NEED.filter(([bit]) => !me.permissions.has(bit)).map(([, n]) => n),
    above: [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && r.comparePositionTo(top) > 0 && r.permissions.any(STRONG)).map((r) => r.id),
  };
}

/** Al arrancar se apunta cómo está cada servidor: lo que ya estaba mal lo cuenta el escáner, no un aviso. */
function remember(guild) {
  const w = weak(guild);
  if (w) last.set(guild.id, w);
}

/** Mover roles manda un aviso por cada rol: se espera a que terminen. */
function check(client, guild) {
  if (!last.has(guild.id)) return;
  clearTimeout(timers.get(guild.id));
  const t = setTimeout(() => {
    timers.delete(guild.id);
    run(client, guild).catch((e) => console.error('[autoprotección]', e?.message || e));
  }, WAIT_MS);
  t.unref?.();
  timers.set(guild.id, t);
}

async function run(client, guild) {
  const before = last.get(guild.id) || { perms: [], above: [] };
  const now = weak(guild);
  if (!now) return null;
  last.set(guild.id, now);
  const perms = now.perms.filter((x) => !before.perms.includes(x));
  const above = now.above.filter((x) => !before.above.includes(x));
  if (!perms.length && !above.length) return null;
  const cfg = await loadConfig(guild.id);
  if (!cfg.security?.enabled || cfg.security.selfGuard === false) return null;
  const guard = require('./guard');
  await guard.alert(client, cfg, {
    gid: guild.id,
    title: '🛡️ ASTRIX ha perdido fuerza',
    kind: 'perm',
    head: guard.head('PROTECCIÓN DEBILITADA', null, 'HACE FALTA QUE LO ARREGLES', false),
    lines: [
      above.length ? `Estos roles han quedado **por encima** de ASTRIX: ${above.slice(0, 10).map((id) => `<@&${id}>`).join(' ')}${above.length > 10 ? ` y ${above.length - 10} más` : ''}` : null,
      above.length ? 'Si alguien con uno de esos roles ataca, no podré quitárselo ni expulsarle.' : null,
      perms.length ? `Me han quitado permisos: **${perms.join(', ')}**.` : null,
      '',
      above.length ? '👉 Ajustes del servidor → Roles: arrastra el rol de ASTRIX **arriba del todo**.' : null,
      perms.length ? '👉 Ajustes del servidor → Roles → ASTRIX → Permisos: vuelve a activarlos (o «Administrador»).' : null,
    ],
  });
  return { perms, above };
}

module.exports = { check, remember, run, weak };
