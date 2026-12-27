/**
 * Escáner de seguridad: revisa el servidor entero y da una nota de 0 a 100 con lo que hay que arreglar.
 *
 *  - Permisos: @everyone con permisos peligrosos, roles con Administrador y cuánta gente los tiene,
 *    bots con Administrador, el rol del bot por debajo de otros, permisos que le faltan al bot.
 *  - Ajustes de Discord: nivel de verificación, filtro de contenido, 2FA para moderar, notificaciones.
 *  - Webhooks: cuántos hay (con un webhook robado se puede escribir como si fuera el servidor).
 *  - ASTRIX: qué protecciones están apagadas (antinuke, antirraid, escudo, canal trampa, automoderación…).
 *
 * `autoFix` arregla lo que se puede arreglar solo sin romper nada: quita los permisos peligrosos de
 * @everyone y sube la verificación y el filtro de contenido.
 *
 * Todo va por la API REST (funciona igual en Vercel). No toca la base de datos.
 */
const { Routes, PermissionFlagsBits: P } = require('discord.js');
const guard = require('./guard');

const big = (v) => { try { return BigInt(v); } catch { return 0n; } };
const has = (bits, flag) => (bits & flag) === flag;
const VERIF = ['Ninguna', 'Baja', 'Media', 'Alta', 'Muy alta'];

const BOT_NEEDS = [
  [P.ViewAuditLog, 'Ver el registro de auditoría'], [P.ManageRoles, 'Gestionar roles'], [P.KickMembers, 'Expulsar miembros'],
  [P.BanMembers, 'Banear miembros'], [P.ModerateMembers, 'Aislar temporalmente'], [P.ManageChannels, 'Gestionar canales'],
  [P.ManageMessages, 'Gestionar mensajes'], [P.ManageWebhooks, 'Gestionar webhooks'], [P.ManageGuild, 'Gestionar servidor'],
  [P.ManageNicknames, 'Gestionar apodos'],
];

// Cuánto resta cada tipo de problema
const WEIGHT = { critical: 18, risk: 8, tip: 3 };

/**
 * Revisa el servidor. Devuelve { score, grade, counts, items: [{ level, icon, title, text, fix? }] }.
 * level: critical (🔴), risk (🟠), tip (🟡), ok (🟢).
 */
async function scan(client, gid, cfg, { premium = null } = {}) {
  const items = [];
  const add = (level, icon, title, text = null, fix = null) => items.push({ level, icon, title, text, fix });
  const botId = client.user?.id || process.env.CLIENT_ID;

  const guild = await client.rest.get(Routes.guild(gid));
  const roles = guild.roles || await client.rest.get(Routes.guildRoles(gid));
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const everyone = roleById.get(gid);
  let members = [];
  let membersOk = true;
  try {
    members = await client.rest.get(Routes.guildMembers(gid), { query: new URLSearchParams({ limit: '1000' }) });
  } catch { membersOk = false; }
  const webhooks = await client.rest.get(Routes.guildWebhooks(gid)).catch(() => null);
  const perms = (m) => (m.roles || []).reduce((a, r) => a | big(roleById.get(r)?.permissions), big(everyone?.permissions));
  const botMember = members.find((m) => m.user?.id === botId) || await client.rest.get(Routes.guildMember(gid, botId)).catch(() => null);

  // ── @everyone ──
  const evBits = big(everyone?.permissions);
  const evBad = guard.permList(evBits & guard.DANGER_EVERYONE);
  if (evBad.length) add('critical', '🚨', '@everyone tiene permisos peligrosos', `Cualquiera del servidor puede: ${evBad.join(', ')}. Quítaselos ya (o pulsa «Arreglar»).`, 'everyone');
  else add('ok', '✅', '@everyone no tiene permisos peligrosos');

  // ── Apps externas: bots que no están en el servidor y que trae cualquiera ──
  const extRoles = roles.filter((r) => r.id !== gid && !r.managed && big(r.permissions) & P.UseExternalApps && !(big(r.permissions) & P.Administrator));
  if (evBits & P.UseExternalApps) add('risk', '🧩', 'Cualquiera puede usar bots de fuera', 'Con «Usar aplicaciones externas», una persona puede hacer spam con un bot que no está en el servidor. Pulsa «Arreglar» para quitárselo a @everyone.', 'extapps');
  else if (extRoles.length) add('tip', '🧩', `${extRoles.length} rol(es) pueden usar bots de fuera`, `Quítales «Usar aplicaciones externas» si no lo necesitan: ${extRoles.slice(0, 6).map((r) => r.name).join(', ')}.`);
  else add('ok', '✅', 'Nadie puede hacer spam con bots de fuera');

  // ── Roles con Administrador ──
  const adminRoles = roles.filter((r) => r.id !== gid && !r.managed && has(big(r.permissions), P.Administrator));
  const humans = members.filter((m) => !m.user?.bot);
  const admins = humans.filter((m) => has(perms(m), P.Administrator));
  const trusted = new Set([guild.owner_id, ...(cfg.security?.trustedUsers || [])]);
  if (membersOk) {
    const untrustedAdmins = admins.filter((m) => !trusted.has(m.user.id));
    if (untrustedAdmins.length > 3) add('risk', '👑', `${untrustedAdmins.length} personas tienen Administrador sin estar en «Personas de confianza»`, `Con Administrador se salta todo. Dáselo solo a quien de verdad lo necesite: ${untrustedAdmins.slice(0, 8).map((m) => m.user.global_name || m.user.username).join(', ')}${untrustedAdmins.length > 8 ? '…' : ''}.`);
    else if (untrustedAdmins.length) add('tip', '👑', `${untrustedAdmins.length} persona(s) con Administrador que no están en «Personas de confianza»`, 'El antinuke sí las frena, pero revisa que de verdad lo necesitan.');
    else add('ok', '✅', 'Solo el dueño y la gente de confianza tienen Administrador');
  }
  if (adminRoles.length > 3) add('tip', '🏷️', `${adminRoles.length} roles tienen Administrador`, `Cuantos menos, mejor: ${adminRoles.slice(0, 8).map((r) => r.name).join(', ')}.`);

  // ── Bots con Administrador ──
  const adminBots = members.filter((m) => m.user?.bot && m.user.id !== botId && has(perms(m), P.Administrator));
  if (adminBots.length) add('risk', '🤖', `${adminBots.length} bot(s) con Administrador`, `Si alguno de estos bots se hackea, puede destrozar el servidor: ${adminBots.slice(0, 6).map((m) => m.user.username).join(', ')}. Dales solo los permisos que usan.`);
  else if (membersOk) add('ok', '✅', 'Ningún otro bot tiene Administrador');

  // ── El bot: permisos y posición del rol ──
  if (botMember) {
    const botBits = perms(botMember);
    const missing = has(botBits, P.Administrator) ? [] : BOT_NEEDS.filter(([f]) => !has(botBits, f)).map(([, n]) => n);
    if (missing.length) add(missing.some((n) => /auditoría|roles|Banear/.test(n)) ? 'critical' : 'risk', '🔑', 'Al bot le faltan permisos', `Sin ellos algunas protecciones no funcionan: ${missing.join(', ')}.`);
    else add('ok', '✅', 'El bot tiene todos los permisos que necesita');
    const top = Math.max(0, ...(botMember.roles || []).map((r) => roleById.get(r)?.position || 0));
    const above = roles.filter((r) => r.id !== gid && !r.managed && r.position > top).sort((a, b) => b.position - a.position);
    const dangerousAbove = above.filter((r) => big(r.permissions) & (P.Administrator | P.ManageGuild | P.ManageRoles | P.BanMembers | P.ManageChannels));
    if (dangerousAbove.length) add('critical', '⬆️', 'Hay roles con poder por encima del bot', `A quien tenga ${dangerousAbove.slice(0, 6).map((r) => `@${r.name}`).join(', ')} el bot no le puede frenar si destroza el servidor. Ajustes del servidor → Roles → arrastra el rol del bot arriba del todo.`);
    else if (above.length) add('tip', '⬆️', `${above.length} rol(es) por encima del bot`, 'No tienen permisos peligrosos, pero lo ideal es que el rol del bot esté arriba del todo.');
    else add('ok', '✅', 'El rol del bot está arriba del todo');
  }

  // ── Ajustes de Discord ──
  if ((guild.verification_level ?? 0) < 2) add('risk', '🛡️', `Nivel de verificación: ${VERIF[guild.verification_level ?? 0]}`, 'Ponlo al menos en «Media» (cuenta registrada hace más de 5 minutos). Frena muchas cuentas de raid.', 'verification');
  else add('ok', '✅', `Nivel de verificación: ${VERIF[guild.verification_level]}`);
  if ((guild.explicit_content_filter ?? 0) < 2) add('tip', '🔞', 'El filtro de contenido explícito no revisa a todos', 'Ponlo en «Todos los miembros» para que Discord borre imágenes explícitas.', 'filter');
  else add('ok', '✅', 'El filtro de contenido revisa a todos');
  if (!guild.mfa_level) add('risk', '🔐', 'No se pide verificación en 2 pasos (2FA) para moderar', 'Si a alguien del staff le roban la cuenta, no podrá usarla para banear ni borrar canales sin 2FA. Solo lo puede activar el dueño: Ajustes del servidor → Seguridad → «Requerir 2FA para moderar».');
  else add('ok', '✅', 'Se pide 2FA para moderar');
  if (guild.default_message_notifications === 0 && (guild.approximate_member_count || members.length) > 50) add('tip', '🔔', 'Las notificaciones avisan de todos los mensajes', 'Ponlas en «Solo @menciones»: así un raid no revienta los móviles de todo el servidor.');

  // ── Webhooks ──
  if (Array.isArray(webhooks)) {
    const others = webhooks.filter((w) => w.user?.id !== botId && w.application_id !== botId);
    if (others.length > 10) add('risk', '🪝', `Hay ${others.length} webhooks`, 'Con un webhook robado se puede escribir en el canal como si fuera el servidor (estafas, @everyone). Borra los que no uses: Ajustes del servidor → Integraciones → Webhooks.');
    else if (others.length) add('tip', '🪝', `Hay ${others.length} webhook(s)`, 'Revisa que todos los uséis. El escudo borra los que mandan estafas.');
    else add('ok', '✅', 'No hay webhooks de terceros');
  }

  // ── ASTRIX ──
  const s = cfg.security || {};
  const isPremium = premium ?? await guard.premiumOk(gid);
  if (!isPremium) add('tip', '⭐', 'Escudo antirraid e IA: con ASTRIX Premium', 'La seguridad (antinuke, antirraid, permisos, bots, antisuplantación) funciona gratis. Con Premium se suman el escudo contra estafas y spam masivo y la IA.');
  if (!s.enabled) add('critical', '🔐', 'La seguridad de ASTRIX está desactivada', 'Actívala en el panel: Seguridad.');
  else {
    const off = [];
    if (!s.antinuke) off.push('antinuke');
    if (!s.antiraid) off.push('antirraid');
    if (!s.blockBots) off.push('bloqueo de bots');
    if (!s.adminGuard) off.push('protección del Administrador');
    if (!s.dangerPerms) off.push('permisos peligrosos');
    if (!s.serverGuard) off.push('ajustes del servidor');
    if (!s.impersonation) off.push('antisuplantación');
    if (s.leakGuard === false) off.push('borrado de claves');
    if (s.raidClones === false) off.push('raids lentos');
    if (off.length) add(off.some((x) => /antinuke|bots|Administrador/.test(x)) ? 'critical' : 'risk', '🧩', 'Hay protecciones apagadas', `Apagadas: ${off.join(', ')}.`);
    else add('ok', '✅', 'Todas las protecciones de Seguridad están encendidas');
    if (!guard.alertChannel(cfg)) add('risk', '📍', 'No hay canal de alertas', 'Sin él no te enteras de lo que hace el bot. Elige uno en Seguridad.');
    if (!(s.minAccountAge > 0)) add('tip', '🧒', 'Sin edad mínima de cuenta', 'Pon 3 días en Seguridad → Antirraid: frena multicuentas y trolls.');
  }
  if (!cfg.shield?.enabled) add('risk', '🛡️', 'El escudo antirraid está apagado', 'Caza estafas de Nitro, phishing, archivos peligrosos y cuentas hackeadas.');
  if (!(cfg.honeypot?.enabled && cfg.honeypot?.channel)) add('tip', '🍯', 'No hay canal trampa', 'Los bots de spam escriben en todos los canales: el canal trampa los caza al primer mensaje.');
  if (!cfg.automod?.enabled) add('risk', '🤬', 'La automoderación está apagada', 'Bloquea insultos, spam, invitaciones y menciones masivas al instante.');
  if (!cfg.verification?.enabled) add('tip', '✅', 'Sin verificación de entrada', 'Un captcha al entrar frena a los bots de raid.');
  if (!cfg.logs?.enabled) add('tip', '📋', 'Los registros están apagados', 'Sin registros no hay forma de saber quién borró qué.');

  // ── Nota ──
  const counts = { critical: 0, risk: 0, tip: 0, ok: 0 };
  for (const it of items) counts[it.level]++;
  const score = Math.max(0, Math.min(100, 100 - counts.critical * WEIGHT.critical - counts.risk * WEIGHT.risk - counts.tip * WEIGHT.tip));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : score >= 35 ? 'D' : 'F';
  const order = { critical: 0, risk: 1, tip: 2, ok: 3 };
  items.sort((a, b) => order[a.level] - order[b.level]);
  return { score, grade, counts, items, guildName: guild.name, at: Date.now(), fixable: items.filter((x) => x.fix).map((x) => x.fix) };
}

/** Arregla lo que se puede arreglar solo. Devuelve { done: [...], failed: [...] }. */
async function autoFix(client, gid, { by = null } = {}) {
  const done = [];
  const failed = [];
  const reason = `ASTRIX · Escáner de seguridad${by ? ` (pedido por ${by})` : ''}`;
  const guild = await client.rest.get(Routes.guild(gid));
  const everyone = (guild.roles || []).find((r) => r.id === gid);
  const evBits = big(everyone?.permissions);
  const bad = evBits & (guard.DANGER_EVERYONE | P.UseExternalApps);
  if (bad) {
    try {
      await client.rest.patch(Routes.guildRole(gid, gid), { body: { permissions: String(evBits & ~bad) }, reason });
      done.push(`Quitados a @everyone: ${[...guard.permList(bad), bad & P.UseExternalApps ? 'Usar aplicaciones externas' : null].filter(Boolean).join(', ')}`);
    } catch (err) { failed.push(`@everyone: ${err?.message || err}`); }
  }
  const body = {};
  if ((guild.verification_level ?? 0) < 2) body.verification_level = 2;
  if ((guild.explicit_content_filter ?? 0) < 2) body.explicit_content_filter = 2;
  if (Object.keys(body).length) {
    try {
      await client.rest.patch(Routes.guild(gid), { body, reason });
      if (body.verification_level) done.push('Verificación subida a «Media»');
      if (body.explicit_content_filter) done.push('Filtro de contenido para todos');
    } catch (err) { failed.push(`Ajustes: ${err?.message || err}`); }
  }
  return { done, failed };
}

const LEVEL = {
  critical: { emoji: '🔴', label: 'CRÍTICO' },
  risk: { emoji: '🟠', label: 'RIESGO' },
  tip: { emoji: '🟡', label: 'MEJORABLE' },
  ok: { emoji: '🟢', label: 'BIEN' },
};

/** Mensaje de Discord con el resultado (embed negro + banner con la nota). */
async function scanPayload(client, result, { canFix = false } = {}) {
  const { terminal, BLACK } = require('../utils/secStyle');
  const { securityAttachment } = require('../utils/securityCard');
  const emojis = require('../utils/emojis');
  const color = result.score >= 75 ? '#22C55E' : result.score >= 55 ? '#EAB308' : result.score >= 35 ? '#F97316' : '#EF4444';
  const banner = await securityAttachment('scan', {
    accent: color,
    title: `NOTA ${result.score}/100 · ${result.grade}`,
    sub: `Escáner de seguridad · ${String(result.guildName || '').slice(0, 40)}`,
    pills: [[`${result.counts.critical} CRÍTICOS`, '#EF4444'], [`${result.counts.risk} RIESGOS`, '#F97316'], [`${result.counts.ok} BIEN`, '#22C55E']],
  }).catch(() => null);
  const bar = '█'.repeat(Math.round(result.score / 10)) + '░'.repeat(10 - Math.round(result.score / 10));
  const head = terminal([
    ['cian', '▌ ASTRIX SECURITY ▸ ESCÁNER DEL SERVIDOR'],
    [result.score >= 75 ? 'verde' : result.score >= 55 ? 'amarillo' : 'rojo', `▌ NOTA ▸ ${result.score}/100 [${bar}] ${result.grade}`],
    ['gris', `▌ ${result.counts.critical} crítico(s) · ${result.counts.risk} riesgo(s) · ${result.counts.tip} mejorable(s) · ${result.counts.ok} bien`],
  ]);
  const fields = [];
  for (const level of ['critical', 'risk', 'tip', 'ok']) {
    const list = result.items.filter((x) => x.level === level);
    if (!list.length) continue;
    const L = LEVEL[level];
    const lines = list.map((x) => (level === 'ok' ? `${x.icon} ${x.title}` : `${x.icon} **${x.title}**${x.text ? `\n> ${x.text}` : ''}`));
    // Un campo admite 1024 caracteres: se reparte en varios si hace falta
    let chunk = '';
    let part = 0;
    for (const line of lines) {
      if ((chunk + '\n' + line).length > 1000) {
        fields.push({ name: `${L.emoji} ${L.label}${part ? ' (sigue)' : ''}`, value: chunk });
        chunk = '';
        part++;
      }
      chunk = chunk ? `${chunk}\n${line}` : line;
    }
    if (chunk) fields.push({ name: `${L.emoji} ${L.label}${part ? ' (sigue)' : ''}`, value: chunk.slice(0, 1024) });
  }
  const embed = {
    title: '🔍 Escáner de seguridad',
    description: `${head}\n${result.score >= 90 ? '🛡️ **El servidor está blindado.**' : result.counts.critical ? '🚨 **El servidor está expuesto.** Arregla lo rojo cuanto antes.' : result.score >= 55 ? '⚠️ **Bien, pero se puede mejorar.** Arregla primero lo naranja.' : '⚠️ **Hay bastante que mejorar.** Empieza por lo naranja.'}`,
    color: BLACK,
    fields: fields.slice(0, 24),
    image: banner ? { url: banner.url } : undefined,
    footer: { text: 'ASTRIX Security · Escáner' },
    timestamp: new Date(result.at).toISOString(),
  };
  await emojis.ensure(client);
  emojis.swap(embed);
  const components = canFix && result.fixable.length
    ? [{ type: 1, components: [{ type: 2, style: 4, custom_id: 'secscan:fix', label: 'Arreglar lo automático', emoji: { name: '🛠️' } }, { type: 2, style: 2, custom_id: 'secscan:again', label: 'Volver a escanear', emoji: { name: '🔄' } }] }]
    : [{ type: 1, components: [{ type: 2, style: 2, custom_id: 'secscan:again', label: 'Volver a escanear', emoji: { name: '🔄' } }] }];
  return { embeds: [embed], components, banner };
}

/** Responde a una interacción con el escaneo (privado: solo lo ve quien lo pide). */
async function replyScan(interaction, cfg, { note = null } = {}) {
  const canFix = guard.canEditSecurity(cfg, interaction.user.id, interaction.guild?.ownerId) || require('../utils/permissions').isOwner(interaction.member);
  const result = await scan(interaction.client, interaction.guildId, cfg);
  const p = await scanPayload(interaction.client, result, { canFix });
  if (note) p.embeds[0].description = `${note}\n\n${p.embeds[0].description}`.slice(0, 4096);
  const body = { embeds: p.embeds, components: p.components, files: p.banner ? [p.banner.file] : [], attachments: [] };
  return interaction.editReply(body);
}

const components = {
  /** Botones del escaneo: volver a escanear y arreglar lo automático. */
  secscan: async (interaction, action, _args, { cfg }) => {
    const { isStaff, isOwner } = require('../utils/permissions');
    const { MessageFlags } = require('discord.js');
    if (!isStaff(interaction.member, cfg)) return interaction.reply({ content: '🔒 Solo el staff puede usar el escáner.', flags: MessageFlags.Ephemeral });
    if (action === 'fix' && !(guard.canEditSecurity(cfg, interaction.user.id, interaction.guild?.ownerId) || isOwner(interaction.member))) {
      return interaction.reply({ content: '🔒 Solo el dueño del servidor y las personas de confianza pueden arreglar cosas desde aquí.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferUpdate();
    let note = null;
    if (action === 'fix') {
      const r = await autoFix(interaction.client, interaction.guildId, { by: interaction.user.username }).catch((err) => ({ done: [], failed: [err.message] }));
      note = [r.done.length ? `🛠️ **Arreglado:** ${r.done.join(' · ')}` : '🛠️ No había nada que se pudiera arreglar solo.', r.failed.length ? `❌ **Sin poder:** ${r.failed.join(' · ').slice(0, 300)}` : null].filter(Boolean).join('\n');
    }
    return replyScan(interaction, cfg, { note });
  },
};

module.exports = { scan, autoFix, scanPayload, replyScan, components, LEVEL };
