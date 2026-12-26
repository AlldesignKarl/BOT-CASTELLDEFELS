/**
 * Eliminar todos los canales (panel → «Plantillas» → abajo del todo). Para empezar el servidor de cero.
 *
 *  - Solo el DUEÑO del servidor en Discord: ni administradores, ni personas de confianza, ni el creador del bot.
 *  - Antes de borrar nada se guarda una copia, y se comprueba que se puede leer. Sin copia no se borra.
 *  - Solo se borran los canales que había al confirmar: lo que se cree después no se toca.
 *  - Va por tandas (Vercel corta las peticiones largas) y se puede parar.
 */
const { Routes, PermissionFlagsBits: P } = require('discord.js');
const db = require('../../database');
const templates = require('./templates');
const backup = require('./backup');

const REASON = 'ASTRIX · Eliminar todos los canales';
const WORD = 'BORRAR';
const TTL = 3_600_000; // si se deja a medias más de una hora, hay que volver a confirmar
const CATEGORY = 4;
const key = (gid) => `wipe:${gid}`;
const getJob = (gid) => db.kvGet(key(gid));
const publicJob = (j) => j && { total: j.total, left: j.ids.length, failed: j.failed.slice(0, 10), done: !j.ids.length, wait: j.wait || 0, copy: j.copy };

async function onlyOwner(client, gid, uid) {
  const g = await client.rest.get(Routes.guild(gid)); // siempre recién leído: el dueño puede haber cambiado
  if (g.owner_id !== uid) throw new Error('Solo el dueño del servidor en Discord puede eliminar todos los canales.');
}

/** Una tanda. Con `word` empieza; sin ella sigue la que estaba a medias. */
async function run(client, gid, { uid, by = null, word = null, ms = 4500, okBots = false } = {}) {
  const until = Date.now() + ms;
  await onlyOwner(client, gid, uid);
  if ((await require('./lockdown').status(gid)).guild) throw new Error('El servidor está cerrado por el modo de emergencia. Ábrelo antes.');
  // El mismo cerrojo que las plantillas: no se puede montar y borrar a la vez
  if (!(await db.lock(templates.lockKey(gid), ms + 30_000))) throw new Error('Se está montando o borrando algo ahora mismo. Espera unos segundos.');
  try {
    let job = await getJob(gid);
    if (!job) {
      if (word !== WORD) throw new Error(`Para confirmar, escribe ${WORD}.`);
      const tpl = await templates.getJob(gid);
      if (tpl && tpl.status !== 'done') throw new Error('Hay una plantilla a medias. Termínala o deshazla antes.');
      const { channels, roles } = await templates.live(client, gid);
      if (!channels.length) throw new Error('El servidor ya no tiene canales.');
      const bot = await templates.botPerms(client, gid, roles);
      if (!bot.admin && !(bot.bits & P.ManageChannels)) throw new Error('A ASTRIX le falta «Gestionar canales». Dale ese permiso (o Administrador) a su rol y vuelve a probar.');
      templates.checkRivals(templates.rivalsIn(roles, bot.id), okBots);
      const copy = await backup.take(client, gid, { by: by || 'dueño', kind: 'wipe' });
      const saved = await backup.load(gid, copy.id);
      const inCopy = new Set(saved.channels.map((c) => c.id));
      // Primero los canales y al final las categorías. Solo lo que está en la copia
      const ids = [...channels].filter((c) => inCopy.has(c.id)).sort((a, b) => (a.type === CATEGORY) - (b.type === CATEGORY)).map((c) => [c.id, c.name]);
      job = { at: Date.now(), by, copy: copy.id, total: ids.length, ids, failed: [] };
      await db.kvSet(key(gid), job, TTL);
    }
    job.wait = 0;
    const rest = templates.restFor(client);
    let bad = 0;
    try {
      while (job.ids.length && Date.now() < until) {
        const [id, name] = job.ids[0];
        try {
          await rest.delete(Routes.channel(id), { reason: REASON + (by ? ` (${by})` : '') });
          bad = 0;
        } catch (err) {
          const wait = templates.waitOf(err);
          if (wait) {
            if (Date.now() + wait > until) { job.wait = Math.ceil(wait / 1000); break; }
            await new Promise((r) => { setTimeout(r, wait); });
            continue;
          }
          if (err?.status !== 404) { // 404: ya lo habían borrado
            if (++bad >= 4) throw new Error(`No puedo seguir: ${templates.errText(err)}. Revisa que ASTRIX tenga Administrador y vuelve a probar.`);
            job.failed.push({ name, why: err?.code === 50074 ? 'Discord no lo deja borrar mientras el servidor sea de Comunidad' : templates.errText(err) });
          }
        }
        job.ids.shift();
      }
    } finally {
      if (job.ids.length) await db.kvSet(key(gid), job, TTL); else await db.kvDel(key(gid));
    }
    return publicJob(job);
  } finally {
    await db.kvDel(templates.lockKey(gid)).catch(() => {});
  }
}

/** Parar: lo que queda no se borra. */
async function stop(client, gid, { uid } = {}) {
  await onlyOwner(client, gid, uid);
  await db.kvDel(key(gid));
}

module.exports = { run, stop, getJob, publicJob, REASON, WORD };
