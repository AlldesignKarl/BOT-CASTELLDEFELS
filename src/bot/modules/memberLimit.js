/**
 * Máximo de miembros del plan gratis (1.000 por servidor).
 *
 *  - Si se pasa, el dueño recibe un aviso y tiene 7 días. Después se paran SOLO los extras (`EXTRAS`).
 *  - La seguridad, la moderación, los tickets, la verificación y los registros no se paran nunca: un raid no puede
 *    dejar a nadie sin protección por hacerlo pasar del máximo.
 *  - Sin máximo: los servidores con Premium, los del creador del bot, los que ya tenían ASTRIX cuando se puso el máximo
 *    y los que el creador elija a mano.
 *  - Al bajar del máximo o activar Premium, todo vuelve solo.
 *
 * Todo va en una sola clave (`limit:map`): { servidor: { since, paused, free, keep, n, name } }.
 */
const { Routes } = require('discord.js');
const db = require('../../database');
const link = require('./link');

const MAX = 1000;
const DAY = 86_400_000;
const GRACE = 7 * DAY;
const EVERY = 6 * 3_600_000;
const SINCE = Date.UTC(2026, 11, 27, 12); // los que ya tenían ASTRIX antes de esta fecha se quedan sin máximo
const MAP = 'limit:map';
const EXTRAS = { welcome: 'Bienvenida', goodbye: 'Despedida', birthdays: 'Cumpleaños', voice: 'Avisos de voz', giveaways: 'Sorteos', polls: 'Encuestas', suggestions: 'Sugerencias' };
/** Comandos que crean algo nuevo de los extras. Lo que ya estaba en marcha se puede terminar. */
const COMMANDS = { sorteo: ['Los sorteos', 'crear'], encuesta: ['Las encuestas', 'crear'], sugerencia: ['Las sugerencias', 'nueva'] };

let memo = { at: 0, map: {} };
let ran = 0;
const read = async () => (await db.kvGet(MAP)) || {};
async function load() {
  // El bot 24 h se entera de los cambios por el panel: no pregunta cada 5 min (la base de datos no dormiría)
  if (Date.now() - memo.at > (link.linked() ? 3_600_000 : 5 * 60_000)) memo = { at: Date.now(), map: await read().catch(() => memo.map) };
  return memo.map;
}
const drop = () => { memo.at = 0; };

/** Cambia el mapa sin pisar lo que haya cambiado otro proceso a la vez. */
async function write(fn) {
  for (let i = 0; i < 20 && !(await db.lock('limit:lock', 10_000)); i++) await new Promise((r) => { setTimeout(r, 150); });
  try {
    const map = await read();
    fn(map);
    for (const [k, v] of Object.entries(map)) if (!v.since && !v.free && !v.keep) delete map[k];
    await db.kvSet(MAP, map);
    memo = { at: Date.now(), map };
  } finally { await db.kvDel('limit:lock').catch(() => {}); }
}

/** ¿Están parados los extras de este servidor? Ante la duda (sin base de datos, por ejemplo), no. */
async function paused(gid) {
  try {
    const x = (await load())[gid];
    return !!x?.paused && !x.free && !(await require('./premium').isPremium(gid));
  } catch { return false; }
}
const text = (what) => `⏸️ **${what}** están en pausa: este servidor pasa de **${MAX.toLocaleString('es-ES')} miembros**, el máximo del plan gratis.\nCon **ASTRIX Premium** no hay máximo: el dueño lo activa en el panel → ⭐ Premium. La seguridad sigue funcionando.`;
/** Texto si ese comando está parado, o null. */
async function commandPaused(interaction) {
  const c = COMMANDS[interaction.commandName];
  if (!c || interaction.options.getSubcommand(false) !== c[1]) return null;
  return (await paused(interaction.guildId)) ? text(c[0]) : null;
}

/** Por qué no tiene máximo: 'free' (lo quitó el creador), 'before' (ya tenía ASTRIX), 'owner' (es del creador) o null. */
async function exempt(client, x, { ownerId, joinedAt }) {
  if (x?.free) return 'free';
  if (x?.keep || (joinedAt && joinedAt < SINCE)) return 'before';
  return (await require('./premium').ownerIds(client).catch(() => [])).includes(String(ownerId)) ? 'owner' : null;
}

/** Lo que enseña el panel. */
async function view(client, gid, { count, ownerId, joinedAt }) {
  const x = (await read())[gid] || {};
  const why = (await require('./premium').isPremium(gid)) ? 'premium' : await exempt(client, x, { ownerId, joinedAt });
  const over = !why && count > MAX;
  return { max: MAX, count, why, over, paused: over && !!x.paused, until: over && x.since ? x.since + GRACE : null, extras: Object.keys(EXTRAS) };
}

async function tell(client, uid, { name, n, stop, until }) {
  const url = require('./premium').panelUrl();
  const list = Object.values(EXTRAS).join(', ').toLowerCase();
  const num = (v) => Number(v).toLocaleString('es-ES');
  const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
  await client.rest.post(Routes.channelMessages(ch.id), { body: {
    embeds: [{
      color: stop ? 0xF59E0B : 0x38BDF8,
      title: stop ? '⏸️ Los extras de ASTRIX están en pausa' : '🎉 ¡Tu servidor ha crecido!',
      description: [
        `**${String(name).slice(0, 90)}** tiene **${num(n)} miembros** y el plan gratis de ASTRIX llega hasta **${num(MAX)}**.`, '',
        stop ? `Se ha parado: ${list}.` : `Tienes hasta el <t:${Math.floor(until / 1000)}:D> para activar Premium. Si no, se paran los extras: ${list}.`,
        '🛡️ **La seguridad, la moderación, los tickets y la verificación siguen funcionando igual.** No se borra nada de lo que has configurado.', '',
        '⭐ Con **ASTRIX Premium** no hay máximo de miembros. Al activarlo, o si bajas del máximo, todo vuelve solo.',
      ].join('\n'),
    }],
    components: url ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Ver Premium', url: `${url}/panel` }] }] : [],
    allowed_mentions: { parse: [] },
  } });
}

/** Repasa todos los servidores, como mucho cada 6 h. Lo llaman las tareas programadas. */
async function check(client, { now = Date.now(), force = false } = {}) {
  if (!force) {
    if (now - ran < EVERY) return null;
    ran = now;
    if (!(await db.lock('limit:every', EVERY - 60_000))) return null;
  }
  const premium = require('./premium');
  const live = client.guilds?.cache?.size && client.ws?.ping >= 0;
  const list = live
    ? [...client.guilds.cache.values()].map((g) => ({ id: g.id, name: g.name, n: g.memberCount || 0 }))
    : (await require('../../discord/client').listBotGuilds()).map((g) => ({ id: g.id, name: g.name, n: g.approximate_member_count || 0 }));
  if (!list.length) return null;
  const map = await read();
  const next = {}; // servidor → lo que cambia (null: vuelve a estar dentro del máximo)
  for (const g of list) {
    const x = map[g.id] || {};
    if (g.n <= MAX || x.free || x.keep || await premium.isPremium(g.id)) { if (x.since) next[g.id] = null; continue; }
    try {
      const raw = await client.rest.get(Routes.guild(g.id));
      if (!x.since) {
        const me = await client.rest.get(Routes.guildMember(g.id, client.user.id));
        const why = await exempt(client, x, { ownerId: raw.owner_id, joinedAt: Date.parse(me.joined_at) || 0 });
        if (why === 'before') { next[g.id] = { keep: true }; continue; }
        if (why) continue;
        next[g.id] = { since: now, n: g.n, name: g.name };
      } else if ((await exempt(client, x, { ownerId: raw.owner_id })) === 'owner') { next[g.id] = null; continue; } else {
        next[g.id] = { since: x.since, n: g.n, name: g.name, paused: !!x.paused || now - x.since >= GRACE };
      }
      const y = next[g.id];
      if (!x.since || (y.paused && !x.paused)) {
        await tell(client, raw.owner_id, { name: g.name, n: g.n, stop: !!y.paused, until: y.since + GRACE })
          .catch((e) => console.warn('[máximo] aviso al dueño', g.id, e?.message || e)); // privados cerrados: lo ve en el panel
      }
    } catch (e) { console.error('[máximo]', g.id, e?.message || e); }
  }
  if (Object.keys(next).length) {
    await write((m) => {
      for (const [gid, v] of Object.entries(next)) m[gid] = { ...(m[gid]?.free ? { free: true } : {}), ...(m[gid]?.free ? {} : v) };
    });
  }
  return next;
}

/** El creador quita (o vuelve a poner) el máximo a un servidor. */
async function setFree(gid, free, name = '') {
  await write((m) => {
    if (free) m[gid] = { free: true, name: String(name).slice(0, 100) };
    else if (m[gid]) delete m[gid].free;
  });
  await link.changed(gid).catch(() => {});
}
/** Para la página del creador: los que se pasan y los que no tienen máximo por decisión suya. */
async function listAll() {
  return Object.entries(await read()).filter(([, x]) => x.free || x.since).map(([gid, x]) => ({ gid, name: x.name || null, free: !!x.free, n: x.n || null, paused: !!x.paused, until: x.since ? x.since + GRACE : null }));
}

module.exports = { MAX, GRACE, SINCE, EXTRAS, paused, commandPaused, text, view, check, setFree, listAll, drop, _reset() { drop(); ran = 0; } };
