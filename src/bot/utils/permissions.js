const { PermissionFlagsBits } = require('discord.js');

function hasAnyRole(member, roles) {
  if (!member?.roles?.cache || !Array.isArray(roles) || !roles.length) return false;
  return roles.some((r) => member.roles.cache.has(r));
}

function isOwner(member) {
  return !!member?.id && member.guild?.ownerId === member.id;
}

function hasAdminPerm(member) {
  const ip = member?.interactionPerms;
  if (ip && Date.now() - ip.at < 60_000 && ip.bits?.has?.(PermissionFlagsBits.Administrator)) return true;
  return !!member?.permissions?.has?.(PermissionFlagsBits.Administrator);
}

function isFundacion(member, cfg) {
  return isOwner(member) || hasAnyRole(member, cfg.general.fundacionRoles);
}

/** Administración: Fundación, rol de administración, permiso de Administrador o Gestionar servidor. */
function isAdmin(member, cfg) {
  if (!member) return false;
  return isOwner(member)
    || hasAdminPerm(member)
    || member.permissions?.has?.(PermissionFlagsBits.ManageGuild)
    || hasAnyRole(member, cfg.general.fundacionRoles)
    || hasAnyRole(member, cfg.general.adminRoles);
}

function isStaff(member, cfg) {
  return isAdmin(member, cfg) || hasAnyRole(member, cfg.general.staffRoles);
}

/**
 * ¿Puede este miembro usar una función?
 * - Administración y Fundación siempre pueden.
 * - Si hay roles configurados para la función, se exige uno de ellos.
 * - Si no hay roles, se usa el nivel por defecto (staff / admin / everyone).
 */
function canUse(member, cfg, roles, fallback = 'staff') {
  if (!member) return false;
  if (isAdmin(member, cfg)) return true;
  if (Array.isArray(roles) && roles.length) return hasAnyRole(member, roles);
  if (fallback === 'everyone') return true;
  if (fallback === 'admin') return false;
  return isStaff(member, cfg);
}

/** Comprueba que `actor` está por encima de `target` en la jerarquía de roles. */
function outranks(actor, target) {
  if (!actor || !target) return true;
  if (isOwner(actor)) return true;
  if (isOwner(target)) return false;
  return actor.roles.highest.comparePositionTo(target.roles.highest) > 0;
}

/** ¿Puede el bot gestionar este rol? */
function botCanManageRole(guild, roleId) {
  const role = guild.roles.cache.get(roleId);
  if (!role || role.managed || role.id === guild.id) return false;
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) return false;
  return me.roles.highest.comparePositionTo(role) > 0;
}

/** ¿Puede el miembro asignar este rol (está por debajo de su rol más alto)? */
function memberCanAssignRole(member, role, cfg) {
  if (isOwner(member) || hasAdminPerm(member) || isFundacion(member, cfg)) return true;
  return member.roles.highest.comparePositionTo(role) > 0;
}

module.exports = {
  hasAnyRole,
  isOwner,
  isAdmin,
  isStaff,
  isFundacion,
  canUse,
  outranks,
  botCanManageRole,
  memberCanAssignRole,
  hasAdminPerm,
};
