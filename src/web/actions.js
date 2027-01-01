/** Acciones y datos que usa el panel web. */
const db = require('../database');
const { getConfig } = require('../config');
const welcome = require('../bot/modules/welcome');
const verification = require('../bot/modules/verification');
const rules = require('../bot/modules/rules');
const moderation = require('../bot/modules/moderation');
const staff = require('../bot/modules/staff');
const tickets = require('../bot/modules/tickets');
const community = require('../bot/modules/community');
const requests = require('../bot/modules/requests');
const docs = require('../bot/modules/documents');
const eco = require('../bot/modules/economy');
const pda = require('../bot/modules/pda');
const { fetchAllMembers } = require('../bot/utils/guilds');

const SNOWFLAKE = /^\d{16,21}$/;

async function actor(guild, userId) {
  const user = await guild.client.users.fetch(userId);
  const member = await guild.members.fetch(userId).catch(() => null);
  return { user, member };
}

const ACTIONS = {
  'apply-bot-profile': async ({ guild }) => {
    if (!(await require('../bot/modules/premium').isPremium(guild.id))) throw new Error('El perfil del bot propio es de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    const r = await require('../bot/modules/botProfile').applyBotProfile(guild, { force: true });
    if (!r.ok) throw new Error(r.message);
    return { message: r.message };
  },
  'reset-bot-profile': async ({ guild }) => {
    const { setModule } = require('../config');
    const empty = { nick: '', avatarImage: '', bannerImage: '', bio: '' };
    await setModule(guild.id, 'botProfile', empty);
    const r = await require('../bot/modules/botProfile').applyBotProfile(guild, { force: true, profile: empty });
    if (!r.ok) throw new Error(r.message);
    return { message: 'Listo: en este servidor el bot vuelve a tener su nombre, foto y descripción normales.', config: empty };
  },
  'sync-commands': async ({ guild }) => {
    const core = require('../bot/core');
    let uploaded;
    try {
      uploaded = await core.registerCommands(guild.client, guild.id, { force: true });
    } catch (err) {
      const why = err?.status === 403 || err?.code === 50001 ? 'el bot no tiene permiso para crear comandos aquí (vuelve a invitarlo con el permiso «applications.commands»)'
        : err?.status === 401 ? 'Discord no acepta el token del bot' : String(err?.rawError?.message || err?.message || err).slice(0, 200);
      throw new Error(`Discord no ha aceptado los comandos: ${why}`);
    }
    const st = await core.commandsStatus(guild.client, guild.id);
    if (!st.upToDate) throw new Error(`Discord ha respondido, pero algunos comandos no coinciden todavía: ${[...st.changed, ...st.extra].map((n) => `/${n}`).join(', ')}. Vuelve a pulsar en un minuto.`);
    // De paso, el icono de la aplicación (lo que sale junto a los comandos) y la descripción del bot
    const profile = await require('../discord/avatar').syncAppProfile(guild.client, { force: true }).catch((e) => ({ ok: false, error: e.message }));
    const prof = profile.ok ? ' Icono y descripción del bot puestos.' : ` (El icono y la descripción no se han podido poner ahora: ${profile.error || 'Discord está ocupado'}; se reintentará solo.)`;
    return { message: `✅ ${uploaded ? 'Comandos subidos' : 'Comandos comprobados'}: Discord tiene los ${st.remote} comandos al día.${prof} Si aún ves lo antiguo, recarga Discord (Ctrl + R en PC, o cierra y abre la app en el móvil).` };
  },
  'test-welcome': async ({ guild, userId }) => {
    const { member } = await actor(guild, userId);
    if (!member) throw new Error('Tienes que estar en el servidor para enviar la prueba.');
    const ch = await welcome.sendTest(guild, member, 'welcome');
    return { message: `Prueba enviada a #${ch.name}` };
  },
  'test-welcome-dm': async ({ guild, userId }) => {
    const { member } = await actor(guild, userId);
    if (!member) throw new Error('Tienes que estar en el servidor para enviar la prueba.');
    const ok = await require('../bot/utils/helpers').dm(member.user, welcome.buildDm(member));
    if (!ok) throw new Error('No te ha podido llegar: tienes los mensajes privados cerrados. En Discord: clic derecho en el servidor → Ajustes de privacidad → Mensajes directos.');
    const on = getConfig(guild.id).welcome;
    return { message: on.enabled && on.dmEnabled ? 'Mira tus privados: te acaba de escribir el bot.' : 'Mira tus privados: te acaba de escribir el bot. Ojo: el mensaje privado está apagado, actívalo y guarda para que le llegue a la gente.' };
  },
  'test-verify-dm': async ({ guild, userId }) => {
    const { member } = await actor(guild, userId);
    if (!member) throw new Error('Tienes que estar en el servidor para enviar la prueba.');
    const cfg = getConfig(guild.id);
    const ok = await require('../bot/utils/helpers').dm(member.user, verification.buildDm(member, guild, cfg));
    if (!ok) throw new Error('No te ha podido llegar: tienes los mensajes privados cerrados. En Discord: clic derecho en el servidor → Ajustes de privacidad → Mensajes directos.');
    const on = cfg.verification;
    return { message: on.enabled && (on.dmVerified || on.captcha === 'questions') ? 'Mira tus privados: te acaba de escribir el bot.' : 'Mira tus privados: te acaba de escribir el bot. Ojo: el mensaje privado está apagado, actívalo y guarda para que le llegue a la gente.' };
  },
  'test-birthday': async ({ guild, userId }) => {
    const { member } = await actor(guild, userId);
    if (!member) throw new Error('Tienes que estar en el servidor para enviar la prueba.');
    const ch = await require('../bot/modules/birthdays').sendTest(guild, member);
    return { message: `Prueba enviada a #${ch.name}` };
  },
  'test-goodbye': async ({ guild, userId }) => {
    const { member } = await actor(guild, userId);
    if (!member) throw new Error('Tienes que estar en el servidor para enviar la prueba.');
    const ch = await welcome.sendTest(guild, member, 'goodbye');
    return { message: `Prueba enviada a #${ch.name}` };
  },
  'setup-questions': async ({ guild }) => {
    const { made, config } = await verification.setupQuestions(guild).catch((e) => { throw new Error(e?.code === 50013 ? 'El bot no tiene permiso para crear canales (necesita «Gestionar canales»).' : e.message); });
    return { message: made ? `Preguntas encendidas. Las respuestas llegarán a #${made}, que solo ve el equipo.` : 'Preguntas encendidas: se mandan por privado al pulsar el botón de verificación.', config };
  },
  'test-questions': async ({ guild, userId }) => {
    const { user } = await actor(guild, userId);
    await verification.testQuestions(user, guild);
    return { message: 'Mira tus privados: ahí tienes las preguntas.' };
  },
  'publish-verification': async ({ guild }) => ({ message: `Panel publicado en #${(await verification.publishPanel(guild)).name}` }),
  'publish-rules': async ({ guild }) => ({ message: `Normativa publicada en #${(await rules.publishRules(guild)).name}` }),
  'grant-channel-roles': async ({ guild }) => ({ message: await require('../bot/modules/guard').grantChannelRoles(guild) }),
  'create-honeypot': async ({ guild }) => {
    const { setModule } = require('../config');
    const honeypot = require('../bot/modules/honeypot');
    const cfg = getConfig(guild.id);
    const ch = await honeypot.createChannel(guild, cfg).catch((e) => { throw new Error(e?.code === 50013 ? 'El bot no tiene permiso para crear canales (necesita «Gestionar canales»).' : `No se ha podido crear el canal: ${e.message}`); });
    const next = await setModule(guild.id, 'honeypot', { ...cfg.honeypot, enabled: true, channel: ch.id });
    await honeypot.publishWarning(guild, getConfig(guild.id), ch.id).catch(() => {});
    return { message: `Canal trampa creado: #${ch.name}, con el aviso publicado y fijado. Ya está vigilado: quien escriba ahí será sancionado.`, config: next };
  },
  'create-voice-channel': async ({ guild }) => {
    if (!(await require('../bot/modules/premium').isPremium(guild.id))) throw new Error('Los avisos de voz son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    const { setModule } = require('../config');
    const cfg = getConfig(guild.id);
    const ch = await require('../bot/modules/voiceWatch').createChannel(guild.client, guild, cfg).catch((e) => { throw new Error(e?.code === 50013 ? 'El bot no tiene permiso para crear canales (necesita «Gestionar canales»).' : `No se ha podido crear el canal: ${e.message}`); });
    const next = await setModule(guild.id, 'voice', { ...cfg.voice, enabled: true, channel: ch.id });
    return { message: `Canal creado: #${ch.name} (solo lo ven el staff y el bot).`, config: next };
  },
  'check-voice': async ({ guild }) => {
    if (!(await require('../bot/modules/premium').isPremium(guild.id))) throw new Error('Los avisos de voz son de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    const voice = require('../bot/modules/voiceWatch');
    if (!voice.wants(getConfig(guild.id))) throw new Error('Primero elige el canal de los avisos (o créalo con el botón) y guarda.');
    const r = await voice.tick(guild.client, { listBotGuilds: require('../discord/client').listBotGuilds, force: true });
    if (r.error) throw new Error(`No se ha podido conectar con la voz de Discord: ${r.error}. Prueba otra vez en un minuto.`);
    if (r.limited) throw new Error('El bot ha agotado las conexiones de hoy con Discord. Volverá a avisar solo cuando se renueven.');
    if (r.waiting) throw new Error('Se está preparando la conexión. Prueba otra vez en unos minutos.');
    if (r.companion) return { message: 'La pieza 24/7 está encendida: los avisos salen al instante.' };
    const n = voice.inVoice(guild.id);
    return { message: `Conectado: ahora mismo hay ${n} ${n === 1 ? 'persona' : 'personas'} en voz. Avisos enviados: ${r.sent}.` };
  },
  // Mudanza: durante 24 h puede entrar mucha gente de golpe sin que el antirraid la eche
  'moving-on': async ({ guild, userId }) => {
    const guard = require('../bot/modules/guard');
    const until = await guard.setMoving(guild.id, 24, userId);
    await guard.alert(guild.client, getConfig(guild.id), { title: '🚚 Modo mudanza activado', head: guard.head('MODO MUDANZA', '24 HORAS', 'ENTRADAS MASIVAS PERMITIDAS', false), lines: [`Activado por <@${userId}>. Se apaga solo <t:${Math.floor(until / 1000)}:R>.`, '', '➜ Las cuentas de menos de 7 días sí cuentan como raid.'] }).catch(() => {});
    return { message: 'Modo mudanza activado 24 horas: puede entrar mucha gente de golpe. El resto de la seguridad sigue encendida y las cuentas de menos de 7 días se vigilan igual.' };
  },
  'moving-off': async ({ guild }) => {
    await require('../bot/modules/guard').setMoving(guild.id, 0);
    return { message: 'Modo mudanza terminado: el antirraid vuelve a la normalidad.' };
  },
  'create-lockdown-channel': async ({ guild }) => {
    const { setModule } = require('../config');
    const lockdown = require('../bot/modules/lockdown');
    const ch = await lockdown.createNoticeChannel(guild.client, guild.id).catch((e) => { throw new Error(e?.code === 50013 ? 'El bot no tiene permiso para crear canales (necesita «Gestionar canales»).' : `No se ha podido crear el canal: ${e.message}`); });
    const next = await setModule(guild.id, 'security', { ...getConfig(guild.id).security, lockdownChannel: ch.id });
    return { message: `Canal creado: #${ch.name}. Aquí saldrá el aviso cuando cerréis o abráis el servidor. Cambia el texto abajo, en «📢 Aviso de cierre».`, config: next };
  },
  'test-lockdown-notice': async ({ guild, userId }) => {
    const ch = await require('../bot/modules/lockdown').sendPreview(guild.client, guild.id, getConfig(guild.id), { by: userId });
    return { message: `Vista previa enviada a #${ch?.name || 'el canal'} (no se ha cerrado nada).` };
  },
  'publish-honeypot': async ({ guild }) => {
    const ch = await require('../bot/modules/honeypot').publishWarning(guild, getConfig(guild.id));
    return { message: `Aviso publicado y fijado en #${ch.name}.` };
  },
  'create-shield-channel': async ({ guild }) => {
    if (!(await require('../bot/modules/premium').isPremium(guild.id))) throw new Error('El escudo antirraid es de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    const { setModule } = require('../config');
    const cfg = getConfig(guild.id);
    const ch = await require('../bot/modules/shield').createChannel(guild, cfg).catch((e) => { throw new Error(e?.code === 50013 ? 'El bot no tiene permiso para crear canales (necesita «Gestionar canales»).' : `No se ha podido crear el canal: ${e.message}`); });
    const next = await setModule(guild.id, 'shield', { ...cfg.shield, alertChannel: ch.id });
    return { message: `Canal antirraid creado: #${ch.name} (solo lo ven el staff y el bot).`, config: next };
  },
  'shield-max': async ({ guild }) => {
    if (!(await require('../bot/modules/premium').isPremium(guild.id))) throw new Error('El escudo antirraid es de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    const changes = await require('../bot/modules/shield').maxMode(guild);
    return { message: `🔥 Modo máximo activado:\n${changes.join('\n')}`, config: getConfig(guild.id).shield };
  },
  'publish-reports': async ({ guild }) => ({ message: `Panel de reportes publicado en #${(await require('../bot/modules/reports').publishPanel(guild)).name}` }),
  'publish-sanctions-info': async ({ guild }) => ({ message: `Información publicada en #${(await moderation.publishSanctionsInfo(guild)).name}` }),
  'publish-staff-teams': async ({ guild }) => ({ message: `Panel de staff publicado/actualizado en #${(await staff.publishStaffTeams(guild)).name}` }),
  'publish-shifts': async ({ guild }) => ({ message: `Panel de servicio publicado en #${(await require('../bot/modules/shifts').publishPanel(guild)).name}` }),
  'publish-suggestions': async ({ guild }) => ({ message: `Buzón de sugerencias publicado en #${(await require('../bot/modules/suggestions').publishPanel(guild)).name}` }),
  'publish-forms': async ({ guild }) => ({ message: `Formularios publicados en #${(await require('../bot/modules/forms').publishPanel(guild)).name}` }),
  'create-forms-channel': async ({ guild }) => {
    const { made, config } = await require('../bot/modules/forms').createChannels(guild).catch((e) => { throw new Error(e?.code === 50013 ? 'El bot no tiene permiso para crear canales (necesita «Gestionar canales»).' : e.message); });
    return { message: made.length ? `Creado: ${made.join(' y ')}. Revisa las preguntas, guarda y pulsa «Publicar formularios».` : 'Los dos canales ya existen. Pulsa «Publicar formularios».', config };
  },
  'create-exams-channel': async ({ guild }) => {
    const { made, config } = await require('../bot/modules/exams').createChannel(guild).catch((e) => { throw new Error(e?.code === 50013 ? 'El bot no tiene permiso para crear canales (necesita «Gestionar canales»).' : e.message); });
    return { message: made ? `Creado: ${made}. Todos lo leen y solo escribe el bot.` : 'El canal ya existe.', config };
  },
  'publish-exams': async ({ guild, userId, body }) => {
    const r = await require('../bot/modules/exams').publish(guild, { key: String(body.exam || ''), people: body.people, call: body.call, mode: body.mode, by: userId });
    const n = r.rows.length;
    return { message: r.hidden === n ? 'Guardado. No sale en el canal porque nadie ha aprobado y así lo tienes puesto.' : `${n === 1 ? 'Nota publicada' : `${n} notas publicadas`} en #${r.channel.name}.${r.hidden ? ` ${r.hidden === 1 ? 'Una no sale' : `${r.hidden} no salen`} porque no ha aprobado.` : ''}`, warnings: r.warnings };
  },
  'fix-exam': async ({ guild, userId, body }) => {
    const r = await require('../bot/modules/exams').correct(guild, body.number, { grade: body.grade, comment: body.comment, by: userId });
    return { message: 'Nota corregida.', warnings: r.warnings };
  },
  'delete-exam': async ({ guild, body }) => {
    const r = await require('../bot/modules/exams').annul(guild, body.number);
    return { message: 'Nota anulada.', warnings: r.warnings };
  },
  'erlc-test': async ({ guild }) => {
    if (!(await require('../bot/modules/premium').isPremium(guild.id))) throw new Error('ER:LC en directo es de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    return { message: await require('../bot/modules/erlc').test(guild) };
  },
  'erlc-refresh': async ({ guild }) => {
    if (!(await require('../bot/modules/premium').isPremium(guild.id))) throw new Error('ER:LC en directo es de ⭐ ASTRIX Premium. Actívalo en la página Premium.');
    const cfg = getConfig(guild.id);
    if (!cfg.erlc.enabled || !cfg.erlc.key) throw new Error('Activa «Conectado», pega la clave y guarda primero.');
    const r = await require('../bot/modules/erlc').refreshNow(guild);
    if (r.skipped === 'off') throw new Error('Elige al menos un canal (estado, contador o registros) y guarda.');
    if (r.error && !r.ok) throw new Error(r.error);
    return { message: r.ok ? `Estado actualizado: ${r.players} jugadores${r.status === 'updated' ? ' · mensaje de estado puesto al día' : ''}.` : 'El servidor de ER:LC está apagado: el estado lo muestra así.' };
  },
  'publish-tickets': async ({ guild }) => ({ message: `Panel de tickets publicado en #${(await tickets.publishPanel(guild)).name}` }),
  'publish-donations': async ({ guild }) => ({ message: `Panel de donaciones publicado en #${(await requests.publishDonations(guild)).name}` }),
  'publish-schedule': async ({ guild }) => ({ message: `Horarios publicados en #${(await requests.publishSchedule(guild)).name}` }),
  'server-vote': async ({ guild, userId }) => {
    const { user } = await actor(guild, userId);
    return { message: `Votación publicada en #${(await community.startVote(guild, user)).name}` };
  },
  'server-open': async ({ guild }) => ({ message: `Anuncio publicado en #${(await community.announceStatus(guild, 'abierto')).name}` }),
  'server-closed': async ({ guild }) => ({ message: `Anuncio publicado en #${(await community.announceStatus(guild, 'cerrado')).name}` }),
  'server-restart': async ({ guild }) => ({ message: `Anuncio publicado en #${(await community.announceStatus(guild, 'reinicio')).name}` }),
  'server-maintenance': async ({ guild }) => ({ message: `Anuncio publicado en #${(await community.announceStatus(guild, 'mantenimiento')).name}` }),

  // Gestión de datos
  'blacklist-add': async ({ guild, userId, body }) => {
    const target = String(body.userId || '').trim();
    if (!SNOWFLAKE.test(target)) throw new Error('ID de usuario no válido.');
    const reason = String(body.reason || '').trim().slice(0, 500);
    if (!reason) throw new Error('Indica un motivo.');
    if (target === guild.ownerId) throw new Error('No puedes añadir al dueño del servidor.');
    const { user } = await actor(guild, userId);
    const r = await moderation.addToBlacklist({ guild, moderator: user, userId: target, reason });
    return { message: `${r.user?.tag || target} añadido a la blacklist${r.result ? ` (${r.result})` : ''}` };
  },
  'blacklist-remove': async ({ guild, userId, body }) => {
    const target = String(body.userId || '');
    if (!SNOWFLAKE.test(target)) throw new Error('ID de usuario no válido.');
    const { user } = await actor(guild, userId);
    await moderation.removeFromBlacklist({ guild, moderator: user, userId: target, unban: !!body.unban });
    return { message: 'Retirado de la blacklist' };
  },
  'sanction-revoke': async ({ guild, userId, body }) => {
    const { user } = await actor(guild, userId);
    const s = await moderation.getSanction(guild.id, Number(body.id));
    if (!s) throw new Error('No existe esa sanción.');
    await moderation.revokeSanction(guild, s.id, user, String(body.reason || 'Retirada desde el panel web').slice(0, 300));
    return { message: `Sanción #${s.id} retirada` };
  },
  'document-delete': async ({ guild, userId, body }) => {
    const target = String(body.userId || '');
    if (!SNOWFLAKE.test(target) || !['dni', 'carnet', 'armas'].includes(body.type)) throw new Error('Datos no válidos.');
    if (!await docs.deleteDoc(guild.id, target, body.type)) throw new Error('Ese documento no existe.');
    await docs.logDoc(guild, `🗑️ ${docs.TYPE_NAMES[body.type]} de <@${target}> eliminado desde el panel web por <@${userId}>.`, '#EF4444');
    return { message: 'Documento eliminado' };
  },
  'economy-set': async ({ guild, userId, body }) => {
    const target = String(body.userId || '');
    if (!SNOWFLAKE.test(target)) throw new Error('ID de usuario no válido.');
    const cash = Math.max(0, Math.min(1e12, Math.floor(Number(body.cash))));
    const bank = Math.max(0, Math.min(1e12, Math.floor(Number(body.bank))));
    if (!Number.isFinite(cash) || !Number.isFinite(bank)) throw new Error('Cantidades no válidas.');
    await eco.setAccount(guild.id, target, { cash, bank });
    return { message: 'Saldo actualizado' };
  },
  'pda-test': async ({ guild }) => {
    const r = await pda.ping(guild.id);
    return { message: `✅ Conectado con ${r.name}${r.citizens != null ? ` · ${r.citizens} ciudadanos con DNI` : ''}` };
  },
  'pda-sync': async ({ guild }) => {
    const { total, count } = await pda.syncAll(guild, await docs.listDocs(guild.id, 'dni'));
    if (!total) return { message: 'No hay ningún DNI hecho con el bot todavía.' };
    const parts = [`${count.creado} nuevos en la PDA`];
    if (count.actualizado) parts.push(`${count.actualizado} actualizados`);
    if (count['ya-tenia']) parts.push(`${count['ya-tenia']} ya lo tenían completo en la PDA`);
    if (count.bloqueado) parts.push(`${count.bloqueado} bloqueados en la PDA`);
    if (count.error) parts.push(`${count.error} con error`);
    return { message: `📤 ${total} DNI enviados: ${parts.join(' · ')}` };
  },
};

async function run(action, ctx) {
  const fn = ACTIONS[action];
  if (!fn) throw new Error('Acción desconocida');
  return fn(ctx);
}

// ───────────────────────── Datos ─────────────────────────
function userInfo(guild, id) {
  const m = guild.members.cache.get(id);
  const u = m?.user || guild.client.users.cache.get(id);
  return { id, name: m?.displayName || u?.globalName || u?.username || id, tag: u?.username || null, avatar: u?.displayAvatarURL({ size: 64 }) || null, inServer: !!m };
}

async function withUsers(guild, rows, keys) {
  await fetchAllMembers(guild).catch(() => {});
  const ids = new Set();
  for (const r of rows) for (const k of keys) if (r[k] && SNOWFLAKE.test(r[k])) ids.add(r[k]);
  const users = {};
  for (const id of ids) users[id] = userInfo(guild, id);
  return { rows, users };
}

const DATASETS = {
  sanctions: async ({ guild, query }) => {
    const user = SNOWFLAKE.test(query.user || '') ? query.user : null;
    const rows = (await db.all(`SELECT * FROM sanctions WHERE guild_id = ? ${user ? 'AND user_id = ?' : ''} ORDER BY id DESC LIMIT 300`, ...(user ? [guild.id, user] : [guild.id])));
    return withUsers(guild, rows, ['user_id', 'moderator_id', 'removed_by']);
  },
  blacklist: async ({ guild }) => withUsers(guild, await moderation.listBlacklist(guild.id), ['user_id', 'added_by']),
  tickets: async ({ guild }) => withUsers(guild, (await db.all('SELECT * FROM tickets WHERE guild_id = ? ORDER BY id DESC LIMIT 300', guild.id)), ['user_id', 'claimed_by', 'closed_by']),
  documents: async ({ guild }) => withUsers(guild, await docs.listDocs(guild.id), ['user_id', 'issued_by']),
  economy: async ({ guild }) => withUsers(guild, await eco.leaderboard(guild.id, 200), ['user_id']),
  ratings: async ({ guild }) => {
    const ranking = await staff.ratingRanking(guild.id, 50);
    const latest = (await db.all('SELECT * FROM staff_ratings WHERE guild_id = ? ORDER BY id DESC LIMIT 100', guild.id));
    const { users } = await withUsers(guild, [...ranking, ...latest], ['staff_id', 'user_id']);
    return { rows: latest, ranking, users };
  },
  promotions: async ({ guild }) => {
    const rows = (await db.all('SELECT * FROM promotions WHERE guild_id = ? ORDER BY id DESC LIMIT 200', guild.id))
      .map((r) => ({ ...r, from_role_name: guild.roles.cache.get(r.from_role)?.name || null, to_role_name: guild.roles.cache.get(r.to_role)?.name || null }));
    return withUsers(guild, rows, ['user_id', 'moderator_id']);
  },
  inactivity: async ({ guild }) => withUsers(guild, (await db.all('SELECT * FROM inactivity WHERE guild_id = ? ORDER BY id DESC LIMIT 200', guild.id)), ['user_id', 'reviewed_by']),
  giveaways: async ({ guild }) => {
    const rows = (await db.all('SELECT g.*, (SELECT COUNT(*) FROM giveaway_entries e WHERE e.giveaway_id = g.id) AS entries FROM giveaways g WHERE guild_id = ? ORDER BY id DESC LIMIT 100', guild.id));
    return withUsers(guild, rows, ['host_id']);
  },
  donors: async ({ guild }) => withUsers(guild, (await db.all('SELECT * FROM donors WHERE guild_id = ? ORDER BY id DESC LIMIT 300', guild.id)), ['user_id', 'added_by']),
  requests: async ({ guild }) => {
    const rows = (await db.all('SELECT * FROM requests WHERE guild_id = ? ORDER BY id DESC LIMIT 300', guild.id)).map((r) => ({ ...r, data: JSON.parse(r.data) }));
    return withUsers(guild, rows, ['user_id', 'reviewed_by']);
  },
  forms: async ({ guild }) => {
    const rows = (await db.all('SELECT * FROM form_answers WHERE guild_id = ? ORDER BY id DESC LIMIT 300', guild.id)).map((r) => ({ ...r, answers: JSON.parse(r.answers) }));
    return withUsers(guild, rows, ['user_id', 'reviewed_by']);
  },
  exams: async ({ guild }) => withUsers(guild, (await db.all('SELECT * FROM exam_results WHERE guild_id = ? ORDER BY id DESC LIMIT 300', guild.id)), ['user_id', 'by_id']),
  roleRequests: async ({ guild }) => {
    const rows = (await db.all('SELECT * FROM role_requests WHERE guild_id = ? ORDER BY id DESC LIMIT 300', guild.id))
      .map((r) => ({ ...r, role_name: guild.roles.cache.get(r.role_id)?.name || r.role_id }));
    return withUsers(guild, rows, ['user_id', 'reviewed_by']);
  },
  stats: async ({ guild }) => {
    const r = await db.get(`SELECT
      (SELECT COUNT(*) FROM sanctions WHERE guild_id = ? AND active = 1) AS "sanctionsActive",
      (SELECT COUNT(*) FROM sanctions WHERE guild_id = ?) AS "sanctionsTotal",
      (SELECT COUNT(*) FROM tickets WHERE guild_id = ? AND status = 'open') AS "ticketsOpen",
      (SELECT COUNT(*) FROM tickets WHERE guild_id = ?) AS "ticketsTotal",
      (SELECT COUNT(*) FROM blacklist WHERE guild_id = ?) AS blacklist,
      (SELECT COUNT(*) FROM documents WHERE guild_id = ? AND type = 'dni') AS dni,
      (SELECT COUNT(*) FROM staff_ratings WHERE guild_id = ?) AS ratings,
      (SELECT COUNT(DISTINCT user_id) FROM donors WHERE guild_id = ? AND active = 1) AS donors,
      (SELECT COUNT(*) FROM requests WHERE guild_id = ? AND status IN ('pendiente','aceptada','proceso')) AS "pendingRequests",
      (SELECT COALESCE(SUM(cash + bank), 0) FROM economy WHERE guild_id = ?) AS money`, ...Array(10).fill(guild.id));
    return { members: guild.memberCount, ...r, currency: getConfig(guild.id).economy.currency };
  },
};

async function dataset(name, ctx) {
  const fn = DATASETS[name];
  if (!fn) throw new Error('Datos desconocidos');
  return fn(ctx);
}

module.exports = { run, dataset, ACTIONS };
