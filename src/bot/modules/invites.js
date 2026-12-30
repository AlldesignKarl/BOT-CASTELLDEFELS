/**
 * «Gana Premium»: cada servidor tiene un enlace. Si otro servidor añade ASTRIX con él, el que lo trajo gana 7 días.
 * Tope: 14 días por servidor en total (`MAX`). Después, los que traiga quedan como `full` y no suman.
 *
 * Solo cuentan servidores de verdad, para que nadie fabrique Premium:
 *  - que no hayan tenido ASTRIX antes y que no sean del mismo dueño,
 *  - que lo mantengan 3 días y tengan 10 personas (bots y cuentas de menos de un mes no cuentan).
 * Cada servidor nuevo cuenta una sola vez en la vida (estado `inviteFrom` de ese servidor).
 *
 * Al abrir el enlace solo se guarda una cookie: la base de datos no se toca hasta que alguien añade el bot.
 */
const crypto = require('crypto');
const { Routes } = require('discord.js');
const db = require('../../database');
const { getState, setState } = require('../../config');

const DAYS = 7;
const MAX = 14;
const KEEP = 3;
const PEOPLE = 10;
const DAY = 86_400_000;
const LATE = 30 * DAY;
const KEY = 'inviteFrom'; // { from, at, by, name, state: wait | ok | gone | late | full, people, paid }
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = /^[A-HJ-NP-Z2-9]{8}$/;
const codeKey = (c) => `invite:code:${c}`;
const born = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
let lookAt = 0;

/** El código de este servidor (se crea la primera vez que alguien mira la página). */
async function codeOf(gid) {
  const old = await getState(gid, 'inviteCode').catch(() => null);
  if (old) return old;
  const code = [...crypto.randomBytes(8)].map((b) => ALPHA[b % ALPHA.length]).join('');
  await db.kvSet(codeKey(code), gid);
  // Si dos personas abren la página a la vez, vale el primero
  await db.run("INSERT INTO guild_state (guild_id, key, value) VALUES (?, 'inviteCode', ?) ON CONFLICT(guild_id, key) DO NOTHING", gid, JSON.stringify(code));
  return getState(gid, 'inviteCode');
}

/** ¿Ya había tenido ASTRIX? Ajustes guardados, cifras de otro día o una entrada anterior. */
async function knew(gid, joined) {
  if (await db.get('SELECT 1 AS x FROM guild_config WHERE guild_id = ?', gid)) return true;
  if (await db.get('SELECT 1 AS x FROM guild_days WHERE guild_id = ? AND day < ?', gid, require('./history').dayOf(joined))) return true;
  const f = ((await db.kvGet('fleet:servers')) || {})[gid];
  return !!f && (!!f.out || f.j < joined - 60_000);
}

/** Alguien acaba de añadir ASTRIX viniendo de un enlace. Devuelve si cuenta y, si no, por qué. */
async function arrive(client, { code, guildId, now = Date.now() }) {
  if (!CODE.test(String(code || ''))) return 'code';
  const from = await db.kvGet(codeKey(code));
  if (!from) return 'code';
  if (from === guildId) return 'same';
  const me = await require('../../discord/client').ensureUser();
  const [guild, home, member] = await Promise.all([
    client.rest.get(Routes.guild(guildId)),
    client.rest.get(Routes.guild(from)).catch(() => null),
    client.rest.get(Routes.guildMember(guildId, me.id)),
  ]);
  const joined = Date.parse(member.joined_at);
  if (!(joined > now - 15 * 60_000)) return 'old'; // ya estaba dentro: solo han repetido el permiso
  if (!home) return 'code';
  if (home.owner_id === guild.owner_id) return 'same';
  if (await knew(guildId, joined)) return 'old';
  const r = await db.run('INSERT INTO guild_state (guild_id, key, value) VALUES (?, ?, ?) ON CONFLICT(guild_id, key) DO NOTHING',
    guildId, KEY, JSON.stringify({ from, at: joined, name: String(guild.name || '').slice(0, 100), state: 'wait' }));
  return r.changes > 0 ? 'ok' : 'old';
}

/** Personas de verdad (hasta 100 cuentas miradas: de sobra para saber si llegan a 10). */
async function people(client, gid, now) {
  const list = await client.rest.get(Routes.guildMembers(gid), { query: new URLSearchParams({ limit: '100' }) });
  return list.filter((m) => !m.user.bot && born(m.user.id) < now - 30 * DAY).length;
}

async function tell(client, uid, days, st) {
  const url = require('./premium').panelUrl();
  const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
  await client.rest.post(Routes.channelMessages(ch.id), { body: {
    embeds: [{
      color: 0xFFC53D, title: `🎁 Has ganado ${days} días de Premium`,
      description: ['Un servidor ha añadido ASTRIX con tu enlace y se ha quedado. ¡Gracias por recomendarlo!', '',
        st.lifetime ? 'Tu servidor ya tiene Premium **para siempre**, así que no cambia nada.' : `Tu servidor tiene **ASTRIX Premium** hasta el <t:${Math.floor(st.until / 1000)}:D>.`, '',
        st.full ? `Has llegado al máximo: ${MAX} días gratis por servidor.` : `Usa el mismo enlace para traer otro: puedes ganar hasta ${MAX} días.`].join('\n'),
      ...(url ? { image: { url: url + require('../utils/anim').ANIM_PATH } } : {}), footer: { text: 'ASTRIX Premium' },
    }],
    components: url ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Ver mis invitaciones', url: `${url}/panel#/g/${st.gid}/gana` }] }] : undefined,
    allowed_mentions: { parse: [] },
  } });
}

const all = async () => (await db.all('SELECT guild_id, value FROM guild_state WHERE key = ?', KEY))
  .map((r) => { try { return { gid: r.guild_id, ...JSON.parse(r.value) }; } catch { return null; } }).filter((x) => x?.from);
const save = ({ gid, ...x }) => setState(gid, KEY, x);

async function settle(client, x, now) {
  const me = await require('../../discord/client').ensureUser();
  let m;
  try { m = await client.rest.get(Routes.guildMember(x.gid, me.id)); } catch (e) {
    if (![403, 404].includes(e?.status)) throw e; // Discord falla: se mira en la siguiente vuelta
    return save({ ...x, state: 'gone' });
  }
  // Lo quitaron y lo volvieron a poner: los 3 días empiezan otra vez
  const joined = Date.parse(m.joined_at);
  if (joined > x.at + 60_000) { x.at = joined; if (joined > now - KEEP * DAY) return save(x); }
  const n = await people(client, x.gid, now);
  if (n < PEOPLE) return save({ ...x, people: n, state: now - x.at > LATE ? 'late' : 'wait' });
  const premium = require('./premium');
  let home;
  try { home = await client.rest.get(Routes.guild(x.from)); } catch (e) {
    if (![403, 404].includes(e?.status)) throw e;
    return save({ ...x, people: n, state: 'late' }); // quien lo trajo ya no tiene ASTRIX
  }
  const won = (await all()).filter((y) => y.from === x.from && y.state === 'ok').length * DAYS;
  if (won >= MAX) return save({ ...x, people: n, state: 'full' });
  await save({ ...x, people: n, state: 'ok', paid: now }); // primero se apunta: nunca se paga dos veces
  let st;
  try { st = await premium.grant(x.from, { days: DAYS, by: 'invitación' }); } catch (e) { await save({ ...x, people: n }); throw e; }
  await premium.rememberServer(x.from).catch(() => {});
  return tell(client, home.owner_id, DAYS, { ...st, gid: x.from, full: won + DAYS >= MAX }).catch(() => {}); // con los privados cerrados no llega
}

/** Con las tareas de cada minuto; de verdad solo mira una vez por hora. */
async function processDue(client, { now = Date.now(), force = false } = {}) {
  if (!force && now < lookAt) return;
  lookAt = now + 3_600_000;
  if (!(await db.lock('invite:due', force ? 1 : 50 * 60_000))) return;
  const due = (await all()).filter((x) => x.state === 'wait' && now - x.at >= KEEP * DAY).slice(0, 25);
  for (const x of due) await settle(client, x, now).catch((e) => console.error('[invitaciones]', e?.message || e));
}

/** Lo que ve quien invita. Sin nombres: el otro servidor no ha dado permiso para enseñarlo. */
async function view(gid, base) {
  const [code, list] = await Promise.all([codeOf(gid), all()]);
  const mine = list.filter((x) => x.from === gid).sort((a, b) => b.at - a.at);
  return {
    url: `${base}/r/${code}`, days: DAYS, max: MAX, keep: KEEP, people: PEOPLE,
    ok: mine.filter((x) => x.state === 'ok').length, wait: mine.filter((x) => x.state === 'wait').length,
    list: mine.slice(0, 20).map((x) => ({ at: x.at, state: x.state, ready: x.at + KEEP * DAY, people: x.people ?? null })),
  };
}

module.exports = { DAYS, MAX, KEEP, PEOPLE, CODE, codeOf, arrive, processDue, view, all, _reset() { lookAt = 0; } };
