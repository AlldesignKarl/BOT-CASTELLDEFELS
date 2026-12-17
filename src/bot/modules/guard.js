/**
 * Seguridad del servidor (módulo «security» del panel).
 *
 * - Antinuke: si alguien que no es de confianza borra canales o roles, banea/expulsa, crea canales o webhooks
 *   en masa, se le quitan los roles (o se le expulsa/banea), se deshacen sus baneos y se avisa.
 * - Bots: un bot añadido por alguien que no es de confianza se expulsa.
 * - Administrador: si alguien que no es de confianza da un rol con Administrador o se lo pone a un rol, se deshace.
 * - Antirraid: muchas entradas seguidas → cierre unos minutos (expulsar/aislar a quien entra) y aviso.
 *   También edad mínima de la cuenta.
 * - Comandos: límite de comandos por persona.
 *
 * Todo sale del registro de auditoría (que ya lee modWatch cada minuto) y de las entradas (memberWatch o la
 * pieza 24/7). La base de datos solo se toca cuando pasa algo.
 */
const { Routes, PermissionFlagsBits } = require('discord.js');
const db = require('../../database');
const { isStaff } = require('../utils/permissions');

const FRESH_MS = 15 * 60_000; // solo se reacciona a lo que ha pasado hace menos de 15 min
const ADMIN = 0x8n;
const KINDS = {
  12: 'channelDelete',
  32: 'roleDelete',
  20: 'bans', // expulsión
  21: 'bans', // purga de miembros
  22: 'bans', // baneo
  10: 'channelCreate',
  50: 'webhooks',
};
const KIND_LABEL = {
  channelDelete: 'canales borrados',
  roleDelete: 'roles borrados',
  bans: 'baneos/expulsiones',
  channelCreate: 'canales creados',
  webhooks: 'webhooks creados',
};
const THRESHOLD_KEY = {
  channelDelete: 'nukeChannelDelete',
  roleDelete: 'nukeRoleDelete',
  bans: 'nukeBans',
  channelCreate: 'nukeChannelCreate',
  webhooks: 'nukeWebhooks',
};

const big = (v) => { try { return BigInt(v); } catch { return 0n; } };
const snowflakeTime = (id) => { try { return Number((BigInt(id) >> 22n) + 1420070400000n); } catch { return Date.now(); } };
const reasonText = (t) => `Castell Bot · Seguridad: ${t}`.slice(0, 500);

function on(cfg) {
  return !!cfg?.security?.enabled;
}

/** La seguridad es de ⭐ ASTRIX Premium: sin Premium no actúa (aunque esté activada en el panel). */
async function premiumOk(gid) {
  return require('./premium').isPremium(gid).catch(() => false);
}

/** ¿Es de confianza? El dueño, el propio bot y la lista de confianza. */
function trusted(cfg, uid, { ownerId, botId }) {
  if (!uid) return true;
  if (uid === ownerId || uid === botId) return true;
  return (cfg.security?.trustedUsers || []).includes(uid);
}

/** ¿Hace falta leer el registro de auditoría por la seguridad? */
function wantsAudit(cfg) {
  const s = cfg?.security;
  return !!(s?.enabled && (s.antinuke || s.blockBots || s.adminGuard));
}

/** ¿Hace falta vigilar las entradas? */
function wantsJoins(cfg) {
  const s = cfg?.security;
  return !!(s?.enabled && (s.antiraid || s.minAccountAge > 0));
}

/** Canal de alertas: el suyo o, si no hay, el de moderación de los registros, el de automoderación… */
function alertChannel(cfg) {
  return cfg.security?.alertChannel || cfg.logs?.modChannel || cfg.automod?.alertChannel || cfg.logs?.channel || cfg.general?.logChannel || null;
}

async function alert(client, cfg, { title, lines, color = 0xED4245, fields }) {
  const ch = alertChannel(cfg);
  if (!ch) return false;
  const roles = (cfg.security?.alertRoles || []).slice(0, 5);
  try {
    await client.rest.post(Routes.channelMessages(ch), {
      body: {
        content: roles.length ? roles.map((r) => `<@&${r}>`).join(' ') : undefined,
        embeds: [{ title, description: lines.filter(Boolean).join('\n').slice(0, 4000), color, fields, timestamp: new Date().toISOString(), footer: { text: 'Castell Bot · Seguridad' } }],
        allowed_mentions: { parse: [], roles },
      },
    });
    return true;
  } catch (err) {
    console.error('[seguridad] aviso', err?.message || err);
    return false;
  }
}

const errText = (err) => (err?.code === 50013 || err?.status === 403 ? 'sin permiso (sube el rol del bot por encima)' : String(err?.message || err).slice(0, 80));

// ───────────────────────── Antinuke, bots y administrador (registro de auditoría) ─────────────────────────

/** Le aplica a alguien el castigo del antinuke. */
async function neutralize(client, guild, cfg, uid, why) {
  const action = cfg.security.nukeAction;
  const reason = { reason: reasonText(why) };
  try {
    if (action === 'ban') {
      await client.rest.put(Routes.guildBan(guild.id, uid), { body: { delete_message_seconds: 0 }, ...reason });
      return { ok: true, text: '⛔ Baneado' };
    }
    if (action === 'kick') {
      await client.rest.delete(Routes.guildMember(guild.id, uid), reason);
      return { ok: true, text: '👢 Expulsado' };
    }
    // Quitar todos los roles (los de bots/integraciones no se pueden quitar: se dejan)
    const raw = await client.rest.get(Routes.guildMember(guild.id, uid));
    const keep = (raw.roles || []).filter((r) => guild.roles.cache.get(r)?.managed);
    const removed = (raw.roles || []).length - keep.length;
    await client.rest.patch(Routes.guildMember(guild.id, uid), { body: { roles: keep }, ...reason });
    return { ok: true, text: `🧹 Le he quitado ${removed} rol(es)` };
  } catch (err) {
    return { ok: false, text: `❌ No he podido castigarle: ${errText(err)}` };
  }
}

/**
 * Revisa las entradas nuevas del registro de auditoría (ya reclamadas: cada una llega una sola vez).
 * `getGuild` carga el servidor (para saber el dueño y los roles) solo si hace falta.
 */
async function onAuditEntries(client, gid, cfg, entries, { getGuild, now = Date.now() } = {}) {
  if (!wantsAudit(cfg) || !entries?.length) return [];
  if (!(await premiumOk(gid))) return [];
  const s = cfg.security;
  const botId = client.user?.id;
  const fresh = entries.filter((e) => e.user_id && e.user_id !== botId && now - snowflakeTime(e.id) < FRESH_MS);
  const relevant = fresh.filter((e) => (s.antinuke && KINDS[e.action_type])
    || (s.blockBots && e.action_type === 28)
    || (s.adminGuard && [25, 30, 31].includes(e.action_type)));
  if (!relevant.length) return [];
  const guild = await getGuild(gid);
  if (!guild) return [];
  const who = { ownerId: guild.ownerId, botId };
  const out = [];
  const nukeEvents = new Map(); // uid → [{ kind, t, target, n }]

  for (const e of relevant) {
    const uid = e.user_id;
    if (trusted(cfg, uid, who)) continue;
    const t = snowflakeTime(e.id);

    // 🤖 Bot añadido por alguien que no es de confianza → fuera
    if (e.action_type === 28 && s.blockBots && e.target_id && e.target_id !== botId) {
      let res;
      try {
        await client.rest.delete(Routes.guildMember(gid, e.target_id), { reason: reasonText(`bot añadido por ${uid}, que no es de confianza`) });
        res = '👢 Bot expulsado';
      } catch (err) {
        res = err?.status === 404 ? 'El bot ya no estaba' : `❌ No he podido expulsarlo: ${errText(err)}`;
      }
      await alert(client, cfg, {
        title: '🤖 Bot no autorizado',
        lines: [`<@${uid}> ha añadido el bot <@${e.target_id}>.`, `**Resultado:** ${res}`, 'Si era de fiar, añade a esa persona a «Personas de confianza» y vuelve a invitarlo.'],
      });
      out.push({ type: 'bot', uid, target: e.target_id, res });
      continue;
    }

    // 👑 Administrador dado por alguien que no es de confianza → se deshace
    if (s.adminGuard && e.action_type === 25) {
      const added = (e.changes || []).find((c) => c.key === '$add')?.new_value || [];
      const adminRoles = added.filter((r) => guild.roles.cache.get(r.id)?.permissions.has(PermissionFlagsBits.Administrator));
      if (!adminRoles.length) continue;
      const results = [];
      for (const r of adminRoles) {
        try {
          await client.rest.delete(Routes.guildMemberRole(gid, e.target_id, r.id), { reason: reasonText(`Administrador dado por ${uid}, que no es de confianza`) });
          results.push(`✅ Quitado @${r.name}`);
        } catch (err) {
          results.push(`❌ @${r.name}: ${errText(err)}`);
        }
      }
      await alert(client, cfg, {
        title: '👑 Administrador dado sin permiso',
        lines: [`<@${uid}> le ha dado a <@${e.target_id}> un rol con **Administrador**.`, `**Resultado:** ${results.join(' · ')}`],
      });
      out.push({ type: 'admin-grant', uid, target: e.target_id, res: results });
      continue;
    }
    if (s.adminGuard && (e.action_type === 30 || e.action_type === 31)) {
      const perm = (e.changes || []).find((c) => c.key === 'permissions');
      if (!perm) continue;
      const nowP = big(perm.new_value);
      const before = e.action_type === 31 ? big(perm.old_value) : 0n;
      if (!(nowP & ADMIN) || (before & ADMIN)) continue;
      const role = guild.roles.cache.get(e.target_id);
      let res;
      try {
        await client.rest.patch(Routes.guildRole(gid, e.target_id), { body: { permissions: String(nowP & ~ADMIN) }, reason: reasonText(`Administrador puesto por ${uid}, que no es de confianza`) });
        res = '✅ Le he quitado el Administrador al rol';
      } catch (err) {
        res = `❌ No he podido quitarlo: ${errText(err)}`;
      }
      await alert(client, cfg, {
        title: '👑 Administrador puesto a un rol sin permiso',
        lines: [`<@${uid}> le ha puesto **Administrador** al rol ${role ? `<@&${role.id}>` : `\`${e.target_id}\``}.`, `**Resultado:** ${res}`],
      });
      out.push({ type: 'admin-role', uid, target: e.target_id, res });
      continue;
    }

    // 💣 Acciones destructivas: se cuentan
    const kind = s.antinuke && KINDS[e.action_type];
    if (!kind) continue;
    const n = e.action_type === 21 ? Math.max(1, Number(e.options?.members_removed) || 1) : 1;
    if (!nukeEvents.has(uid)) nukeEvents.set(uid, []);
    nukeEvents.get(uid).push({ kind, t, n, target: e.action_type === 22 ? e.target_id : null });
  }

  // Se suma a lo que ya llevaba (puede venir de revisiones anteriores) y se mira si pasa algún límite
  const windowMs = s.nukeMinutes * 60_000;
  for (const [uid, evs] of nukeEvents) {
    const key = `guard:nuke:${gid}:${uid}`;
    const prev = (await db.kvGet(key).catch(() => null))?.events || [];
    const all = [...prev, ...evs].filter((x) => now - x.t < windowMs).slice(-300);
    await db.kvSet(key, { events: all }, windowMs + 60_000).catch(() => {});
    const counts = {};
    for (const x of all) counts[x.kind] = (counts[x.kind] || 0) + x.n;
    const over = Object.keys(counts).filter((k) => counts[k] >= s[THRESHOLD_KEY[k]]);
    if (!over.length) continue;
    // Una sola reacción por persona aunque haya dos instancias o siga haciendo cosas
    if (!(await db.lock(`guard:act:${gid}:${uid}`, 30 * 60_000))) continue;
    const summary = Object.entries(counts).map(([k, v]) => `${v} ${KIND_LABEL[k]}`).join(', ');
    const res = await neutralize(client, guild, cfg, uid, `antinuke (${summary} en ${s.nukeMinutes} min)`);
    const lines = [`<@${uid}> ha hecho **${summary}** en menos de ${s.nukeMinutes} min.`, `**Resultado:** ${res.text}`];
    if (s.nukeUndoBans) {
      const banned = [...new Set(all.filter((x) => x.target).map((x) => x.target))].slice(0, 50);
      let undone = 0;
      for (const target of banned) {
        try {
          await client.rest.delete(Routes.guildBan(gid, target), { reason: reasonText(`se deshace un baneo del antinuke (${uid})`) });
          undone++;
        } catch { /* ya no estaba baneado */ }
      }
      if (banned.length) lines.push(`**Baneos deshechos:** ${undone} de ${banned.length}`);
    }
    if (over.includes('channelDelete') || over.includes('roleDelete')) lines.push('⚠️ Los canales y roles borrados no se pueden recuperar solos: revisa el registro de auditoría.');
    if (!res.ok) lines.push('👉 El rol del bot tiene que estar **por encima** de los roles de esa persona (Ajustes del servidor → Roles: arrastra el rol del bot arriba del todo).');
    await alert(client, cfg, { title: '🚨 Antinuke: alguien está destrozando el servidor', lines });
    out.push({ type: 'nuke', uid, counts, res });
  }
  return out;
}

// ───────────────────────── Antirraid y edad de la cuenta (entradas) ─────────────────────────

/**
 * Revisa a quien acaba de entrar. `members` son datos de Discord ({ user, joined_at }).
 * Devuelve el conjunto de IDs que se han expulsado (para no darles la bienvenida).
 */
async function onJoins(client, gid, cfg, members, { now = Date.now() } = {}) {
  const removed = new Set();
  if (!wantsJoins(cfg) || !members?.length) return removed;
  if (!(await premiumOk(gid))) return removed;
  const s = cfg.security;
  const humans = members.filter((m) => m?.user?.id && !m.user.bot);
  if (!humans.length) return removed;
  const results = [];

  // 🧒 Cuentas demasiado nuevas
  if (s.minAccountAge > 0) {
    for (const m of humans) {
      const ageDays = (now - snowflakeTime(m.user.id)) / 86_400_000;
      if (ageDays >= s.minAccountAge) continue;
      if (!(await db.lock(`guard:age:${gid}:${m.user.id}:${m.joined_at || ''}`, 86_400_000))) continue;
      try {
        const dm = await client.rest.post(Routes.userChannels(), { body: { recipient_id: m.user.id } });
        await client.rest.post(Routes.channelMessages(dm.id), { body: { content: `🔐 Tu cuenta de Discord es demasiado nueva para entrar en este servidor (mínimo ${s.minAccountAge} día(s)). Vuelve a intentarlo más adelante.` } });
      } catch { /* privados cerrados */ }
      try {
        await client.rest.delete(Routes.guildMember(gid, m.user.id), { reason: reasonText(`cuenta con menos de ${s.minAccountAge} día(s)`) });
        removed.add(m.user.id);
        results.push(`👢 <@${m.user.id}> (cuenta de ${Math.max(0, Math.floor(ageDays))} día(s))`);
      } catch (err) {
        results.push(`❌ <@${m.user.id}>: ${errText(err)}`);
      }
    }
    if (results.length) {
      await alert(client, cfg, { title: '🧒 Cuentas demasiado nuevas', color: 0xFEE75C, lines: [`Mínimo: ${s.minAccountAge} día(s).`, ...results.slice(0, 25)] });
    }
  }

  if (!s.antiraid) return removed;
  const rest = humans.filter((m) => !removed.has(m.user.id));
  // Se guardan las entradas recientes (de esta y de revisiones anteriores) para ver si hay un raid
  const key = `guard:joins:${gid}`;
  const windowMs = s.raidSeconds * 1000;
  const prev = (await db.kvGet(key).catch(() => null))?.list || [];
  const seen = new Set(prev.map((x) => x.id));
  const list = [...prev];
  for (const m of rest) {
    if (seen.has(m.user.id)) continue;
    list.push({ id: m.user.id, t: Date.parse(m.joined_at || '') || now });
  }
  const kept = list.filter((x) => now - x.t < Math.max(windowMs, 10 * 60_000)).sort((a, b) => a.t - b.t).slice(-500);
  await db.kvSet(key, { list: kept }, 15 * 60_000).catch(() => {});

  // ¿Hay algún tramo de `raidSeconds` con `raidJoins` entradas o más?
  let raidGroup = null;
  for (let i = 0, j = 0; j < kept.length; j++) {
    while (kept[j].t - kept[i].t > windowMs) i++;
    if (j - i + 1 >= s.raidJoins) raidGroup = kept.slice(i, j + 1);
  }
  const lockKey = `guard:lockdown:${gid}`;
  let lock = await db.kvGet(lockKey).catch(() => null);
  let started = false;
  if (raidGroup && !(lock?.until > now)) {
    lock = { until: now + s.lockdownMinutes * 60_000, at: now };
    await db.kvSet(lockKey, lock, s.lockdownMinutes * 60_000).catch(() => {});
    // Una sola alerta por raid aunque haya dos instancias a la vez (se identifica por la primera cuenta)
    started = await db.lock(`guard:raidalert:${gid}:${raidGroup[0].id}`, 30 * 60_000);
  }
  if (!(lock?.until > now)) return removed;

  // Cierre activo: a quien ha entrado en el raid y a quien entra ahora
  const targets = new Set([...(raidGroup || []).map((x) => x.id), ...rest.map((m) => m.user.id)]);
  let done = 0;
  const failed = [];
  if (s.raidAction !== 'alert') {
    for (const id of [...targets].slice(0, 60)) {
      if (!(await db.lock(`guard:raidhit:${gid}:${id}`, 60 * 60_000))) continue;
      try {
        if (s.raidAction === 'timeout') {
          await client.rest.patch(Routes.guildMember(gid, id), { body: { communication_disabled_until: new Date(now + 3_600_000).toISOString() }, reason: reasonText('antirraid') });
        } else {
          await client.rest.delete(Routes.guildMember(gid, id), { reason: reasonText('antirraid') });
          removed.add(id);
        }
        done++;
      } catch (err) {
        if (err?.status !== 404) failed.push(errText(err));
      }
    }
  }
  if (started) {
    const verb = s.raidAction === 'kick' ? 'expulsado' : s.raidAction === 'timeout' ? 'aislado 1 h' : null;
    await alert(client, cfg, {
      title: '🚪 Raid detectado',
      lines: [
        `Han entrado **${raidGroup.length} cuentas** en menos de ${s.raidSeconds} s.`,
        `🔒 Cierre durante **${s.lockdownMinutes} min**: ${verb ? `a quien entre se le ${verb === 'expulsado' ? 'expulsa' : 'aísla 1 h'}` : 'solo aviso'}.`,
        verb ? `**Por ahora:** ${done} ${verb}${failed.length ? ` · ${failed.length} sin poder (${failed[0]})` : ''}` : null,
        `Cuentas: ${raidGroup.slice(-20).map((x) => `<@${x.id}>`).join(' ')}`,
      ],
    });
  } else if (done || failed.length) {
    console.log(`[seguridad] cierre por raid en ${gid}: ${done} más`);
  }
  return removed;
}

/** ¿Hay un cierre por raid ahora mismo? (para el panel) */
async function lockdownStatus(gid) {
  const lock = await db.kvGet(`guard:lockdown:${gid}`).catch(() => null);
  return lock?.until > Date.now() ? lock.until : null;
}

// ───────────────────────── Límite de comandos ─────────────────────────

const cmdHits = new Map(); // gid:uid → [tiempos]
/** true si puede usar el comando; false si va demasiado rápido. */
function commandAllowed(interaction, cfg, now = Date.now()) {
  const s = cfg?.security;
  if (!s?.enabled || !s.cmdLimit || !interaction.guildId) return true;
  const uid = interaction.user?.id;
  if (!uid || uid === interaction.guild?.ownerId || (s.trustedUsers || []).includes(uid)) return true;
  if (interaction.member && isStaff(interaction.member, cfg)) return true;
  const k = `${interaction.guildId}:${uid}`;
  const win = s.cmdSeconds * 1000;
  const list = (cmdHits.get(k) || []).filter((t) => now - t < win);
  if (list.length >= s.cmdMax) {
    cmdHits.set(k, list);
    return false;
  }
  list.push(now);
  cmdHits.set(k, list);
  if (cmdHits.size > 5000) for (const [key, v] of cmdHits) if (!v.length || now - v[v.length - 1] > 300_000) cmdHits.delete(key);
  return true;
}

// ───────────────────────── Panel web ─────────────────────────

/** ¿Puede esta persona cambiar la sección de seguridad? */
function canEditSecurity(cfg, uid, ownerId) {
  return uid === ownerId || (cfg.security?.trustedUsers || []).includes(uid);
}

/** Con «Panel solo para el dueño», ¿puede entrar? */
function panelAllowed(cfg, uid, ownerId) {
  if (!cfg.security?.panelOwnerOnly) return true;
  return canEditSecurity(cfg, uid, ownerId);
}

module.exports = {
  on, premiumOk, trusted, wantsAudit, wantsJoins, alertChannel, onAuditEntries, onJoins, lockdownStatus,
  commandAllowed, canEditSecurity, panelAllowed, _cmdHits: cmdHits,
};
