/**
 * Eliminar todos los canales, o todos los roles (panel → «Plantillas» → abajo del todo). Para empezar el servidor de cero.
 *
 *  - Roles: solo el DUEÑO del servidor en Discord.
 *  - Canales: el dueño, sus personas de confianza y los roles que haya elegido en Seguridad → «Borrar canales».
 *    Un administrador sin eso no puede, ni el creador del bot por serlo. Si no es el dueño, al dueño le llega un privado.
 *  - Antes de borrar nada se guarda una copia, y se comprueba que se puede leer. Sin copia no se borra.
 *  - Solo se borra lo que había al confirmar: lo que se cree después no se toca.
 *  - Roles: no se tocan @everyone, los que lleva ASTRIX, los de otros bots y Boosters (Discord no deja) ni los que están por encima de ASTRIX.
 *  - Va por tandas (Vercel corta las peticiones largas) y se puede parar.
 */
const { Routes, PermissionFlagsBits: P } = require('discord.js');
const db = require('../../database');
const templates = require('./templates');
const backup = require('./backup');

const REASON = 'ASTRIX · Eliminar todos los canales';
const ROLES_REASON = 'ASTRIX · Eliminar todos los roles';
const WORD = 'BORRAR';
const TTL = 3_600_000; // si se deja a medias más de una hora, hay que volver a confirmar
const CATEGORY = 4;
const KINDS = {
  channels: { key: (gid) => `wipe:${gid}`, what: 'todos los canales', reason: REASON, copy: 'wipe', perm: P.ManageChannels, need: 'Gestionar canales', route: (gid, id) => Routes.channel(id) },
  roles: { key: (gid) => `wipe:roles:${gid}`, what: 'todos los roles', reason: ROLES_REASON, copy: 'wiperoles', perm: P.ManageRoles, need: 'Gestionar roles', route: (gid, id) => Routes.guildRole(gid, id) },
};
const kindOf = (what) => (what === 'roles' ? KINDS.roles : KINDS.channels);
const getJob = (gid, what) => db.kvGet(kindOf(what).key(gid));
const publicJob = (j) => j && { total: j.total, left: j.ids.length, gone: j.gone || 0, failed: j.failed.slice(0, 10), done: !j.ids.length, wait: j.wait || 0, copy: j.copy };

/** ¿Puede eliminar todos los canales? El dueño, las personas de confianza y los roles elegidos en Seguridad. */
async function canChannels(client, gid, uid, ownerId) {
  if (uid === ownerId) return true;
  const guard = require('./guard');
  const cfg = await require('../../config').loadConfig(gid);
  return guard.canEditSecurity(cfg, uid, ownerId) || guard.canDeleteChannels(client, gid, cfg, uid);
}

/** Devuelve el servidor recién leído (el dueño puede haber cambiado), o falla si esa persona no puede. */
async function allowed(client, gid, uid, k) {
  const g = await client.rest.get(Routes.guild(gid));
  if (g.owner_id === uid) return g;
  if (k === KINDS.roles) throw new Error('Solo el dueño del servidor en Discord puede eliminar todos los roles.');
  if (!(await canChannels(client, gid, uid, g.owner_id))) throw new Error('Solo pueden eliminar todos los canales el dueño, las personas de confianza y los roles elegidos en Seguridad → «Borrar canales».');
  return g;
}

/** Que el dueño se entere si lo hace otra persona. */
async function tellOwner(client, g, uid, by, total) {
  const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: g.owner_id } });
  await client.rest.post(Routes.channelMessages(ch.id), { body: { allowed_mentions: { parse: [] }, embeds: [{ color: 0xF43F5E, title: '🗑️ Están eliminando todos los canales',
    description: `<@${uid}>${by ? ` (\`${by}\`)` : ''} ha empezado a eliminar los **${total}** canales de **${g.name}** desde el panel.\n\nAntes se ha guardado una copia: puedes recuperarlos en Panel → Plantillas, abajo del todo.` }] } });
}

/** Los roles que se pueden borrar, de abajo arriba, y los que quedan por encima de ASTRIX. */
function rolesOf(gid, roles, bot) {
  const under = (a, b) => a.position < b.position || (a.position === b.position && BigInt(a.id) > BigInt(b.id));
  const top = roles.filter((r) => bot.mine.has(r.id)).reduce((m, r) => (under(m, r) ? r : m));
  const mine = roles.filter((r) => r.id !== gid && !r.managed && !bot.mine.has(r.id));
  return { list: mine.filter((r) => under(r, top)).sort((a, b) => a.position - b.position), above: mine.filter((r) => !under(r, top)) };
}

/** Una tanda. Con `word` empieza; sin ella sigue la que estaba a medias. */
async function run(client, gid, { uid, by = null, word = null, what = 'channels', ms = 4500 } = {}) {
  const k = kindOf(what);
  const until = Date.now() + ms;
  const g = await allowed(client, gid, uid, k);
  if ((await require('./lockdown').status(gid)).guild) throw new Error('El servidor está cerrado por el modo de emergencia. Ábrelo antes.');
  // El mismo cerrojo que las plantillas: no se puede montar y borrar a la vez
  if (!(await db.lock(templates.lockKey(gid), ms + 30_000))) throw new Error('Se está montando o borrando algo ahora mismo. Espera unos segundos.');
  try {
    let job = await getJob(gid, what);
    if (!job && word !== WORD) throw new Error(`Para confirmar, escribe ${WORD}.`);
    await require('./botOrder').ensure(client, gid, { fresh: !job });
    if (!job) {
      const tpl = await templates.getJob(gid);
      if (tpl && tpl.status !== 'done') throw new Error('Hay una plantilla a medias. Termínala o deshazla antes.');
      const { channels, roles } = await templates.live(client, gid);
      const bot = await templates.botPerms(client, gid, roles);
      const { list, above } = k === KINDS.roles ? rolesOf(gid, roles, bot) : { list: channels, above: [] };
      if (!list.length) throw new Error(k === KINDS.channels ? 'El servidor ya no tiene canales.' : above.length ? 'Los roles que quedan están por encima del de ASTRIX. Sube el rol de ASTRIX arriba del todo y vuelve a probar.' : 'No queda ningún rol que se pueda eliminar.');
      if (!bot.admin && !(bot.bits & k.perm)) throw new Error(`A ASTRIX le falta «${k.need}». Dale ese permiso (o Administrador) a su rol y vuelve a probar.`);
      const copy = await backup.take(client, gid, { by: by || 'dueño', kind: k.copy });
      const saved = await backup.load(gid, copy.id);
      const inCopy = new Set((k === KINDS.roles ? saved.roles : saved.channels).map((c) => c.id));
      // Primero los canales y al final las categorías. Solo lo que está en la copia
      const ids = [...list].filter((c) => inCopy.has(c.id)).sort((a, b) => (a.type === CATEGORY) - (b.type === CATEGORY)).map((c) => [c.id, c.name]);
      job = { at: Date.now(), by, copy: copy.id, total: ids.length, ids, gone: 0, failed: above.map((r) => ({ name: r.name, why: 'Está por encima del rol de ASTRIX' })) };
      await db.kvSet(k.key(gid), job, TTL);
      if (g.owner_id !== uid) await tellOwner(client, g, uid, by, job.total).catch(() => {}); // con los privados cerrados no llega
    }
    job.wait = 0;
    const rest = templates.restFor(client);
    let bad = 0;
    try {
      while (job.ids.length && Date.now() < until) {
        const [id, name] = job.ids[0];
        try {
          await rest.delete(k.route(gid, id), { reason: k.reason + (by ? ` (${by})` : '') });
          bad = 0;
          job.gone = (job.gone || 0) + 1;
        } catch (err) {
          const wait = templates.waitOf(err);
          if (wait) {
            if (Date.now() + wait > until) { job.wait = Math.ceil(wait / 1000); break; }
            await new Promise((r) => { setTimeout(r, wait); });
            continue;
          }
          if (err?.status === 404) job.gone = (job.gone || 0) + 1; // ya lo habían borrado
          else {
            if (++bad >= 4) throw new Error(`No puedo seguir: ${templates.errText(err)}. Revisa que ASTRIX tenga Administrador y vuelve a probar.`);
            job.failed.push({ name, why: err?.code === 50074 ? 'Discord no lo deja borrar mientras el servidor sea de Comunidad' : templates.errText(err) });
          }
        }
        job.ids.shift();
      }
    } finally {
      if (job.ids.length) await db.kvSet(k.key(gid), job, TTL); else await db.kvDel(k.key(gid));
    }
    return publicJob(job);
  } finally {
    await db.kvDel(templates.lockKey(gid)).catch(() => {});
  }
}

/** Parar: lo que queda no se borra. */
async function stop(client, gid, { uid, what } = {}) {
  await allowed(client, gid, uid, kindOf(what));
  await db.kvDel(kindOf(what).key(gid));
}

module.exports = { canChannels, run, stop, getJob, publicJob, REASON, ROLES_REASON, WORD };
