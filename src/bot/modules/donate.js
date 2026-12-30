/**
 * Donaciones a ASTRIX: quien usa el bot puede apoyar a su creador con la cantidad que quiera.
 *
 * El bot no toca dinero: el botón abre la página de pago del creador. Quien dona pulsa «Ya he donado», al
 * creador le llega un privado y lo aprueba en el panel cuando ve el pago. A cambio, detalles que no cuestan
 * nada: insignia y marco para su servidor en el panel, y su nombre en el muro. Ninguna función se bloquea.
 */
const crypto = require('crypto');
const { Routes } = require('discord.js');
const db = require('../../database');

const DAY = 86_400_000;
const CFG = 'donate:cfg';
const PRE = 'donate:c:';
const PAY_HOSTS = /^https:\/\/(www\.)?(paypal\.(me|com)|ko-fi\.com|buymeacoffee\.com|tipeee\.com|revolut\.me|patreon\.com)\//i;

/** Lo que se consigue, por el total donado. Cada nivel incluye los de antes. */
const LEVELS = [
  { key: 'colaborador', min: 0, icon: '💙', name: 'Colaborador', color: '#38BDF8', perks: ['Insignia de colaborador en tu servidor', 'Tu nombre en el muro de donadores'] },
  { key: 'bronce', min: 5, icon: '🥉', name: 'Bronce', color: '#D08A4E', perks: ['Todo lo de Colaborador', 'Marco animado alrededor de tu servidor en el panel'] },
  { key: 'oro', min: 15, icon: '🥇', name: 'Oro', color: '#FACC15', perks: ['Todo lo de Bronce', 'Marco dorado y una frase tuya en el muro'] },
  { key: 'diamante', min: 30, icon: '💎', name: 'Diamante', color: '#A78BFA', perks: ['Todo lo de Oro', 'Marco diamante y tu idea para ASTRIX, de las primeras en mirarse'] },
];
const levelOf = (total) => (total > 0 ? [...LEVELS].reverse().find((l) => total >= l.min) : null);
const brief = (l) => (l ? { key: l.key, icon: l.icon, name: l.name, color: l.color } : null);
const cents = (n) => Math.round(n * 100) / 100;

/** «5», «5,50 €» → número entre 0,5 y 10.000. null si no vale. */
function amountOf(v) {
  const s = String(v ?? '').replace(/[€\s]/g, '').replace(',', '.');
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0.5 && n <= 10_000 ? n : null;
}
const money = (n) => `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')} €`;
const clean = (s, max) => String(s ?? '').replace(/[`*_~|<>@#\\]/g, '').replace(/[\u200b-\u200f\u202a-\u202e\u2060]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

async function config() {
  const saved = (await db.kvGet(CFG)) || {};
  let link = saved.link || '';
  let inherited = false;
  if (!('link' in saved)) {
    // Si en «Creador · Premium» ya hay un enlace de pago, sirve el mismo
    const shop = await require('./premium').shop().catch(() => ({}));
    if (PAY_HOSTS.test(shop.link || '')) { link = shop.link; inherited = true; }
  }
  return { link, goal: Number(saved.goal) || 0, inherited };
}
async function setConfig({ link, goal }) {
  const l = String(link || '').trim();
  if (l && !/^https:\/\/[^\s"'<>]{4,300}$/.test(l)) throw new Error('El enlace tiene que empezar por https://');
  const g = Number(String(goal ?? '').replace(',', '.')) || 0;
  if (g < 0 || g > 100_000) throw new Error('Esa meta no es válida.');
  await db.kvSet(CFG, { link: l, goal: cents(g) });
  return config();
}

// ───── Donaciones guardadas ─────
let memo = null; // { at, list } — se lee como mucho una vez por minuto
async function all(fresh = false) {
  if (!fresh && memo && Date.now() - memo.at < 60_000) return memo.list;
  const rows = await db.all("SELECT v FROM kv WHERE k LIKE 'donate:c:%' AND (expires IS NULL OR expires > ?)", Date.now());
  const list = rows.map((r) => { try { return JSON.parse(r.v); } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at);
  memo = { at: Date.now(), list };
  return list;
}
const put = async (c, ttl) => { await db.kvSet(PRE + c.id, c, ttl); memo = null; };
const sum = (list) => cents(list.reduce((a, c) => a + (c.amount || 0), 0));

/** Insignia de cada servidor: Map(guildId → nivel). */
async function badges() {
  const by = new Map();
  for (const c of await all()) if (c.status === 'ok' && c.gid) by.set(c.gid, cents((by.get(c.gid) || 0) + c.amount));
  return new Map([...by].map(([gid, n]) => [gid, brief(levelOf(n))]));
}

function wallOf(list) {
  const by = new Map();
  for (const c of list) { // de la más nueva a la más antigua: mandan el nombre y la frase más recientes
    if (c.status !== 'ok') continue;
    const cur = by.get(c.uid) || { total: 0, first: c.at, name: c.name, show: c.show, phrase: '' };
    cur.total = cents(cur.total + c.amount);
    cur.first = Math.min(cur.first, c.at);
    cur.phrase ||= c.phrase || '';
    by.set(c.uid, cur);
  }
  return [...by.values()].sort((a, b) => b.total - a.total || a.first - b.first).map((p) => {
    const l = levelOf(p.total);
    return { name: p.show ? p.name : null, level: brief(l), phrase: p.show && l.min >= 15 ? p.phrase : '' };
  });
}

async function view(uid, { creator = false } = {}) {
  const [cfg, list] = await Promise.all([config(), all(true)]);
  const own = list.filter((c) => c.uid === uid);
  const total = sum(own.filter((c) => c.status === 'ok'));
  const next = LEVELS.find((l) => l.min > total);
  const now = new Date();
  const month = sum(list.filter((c) => c.status === 'ok' && new Date(c.doneAt).getUTCMonth() === now.getUTCMonth() && new Date(c.doneAt).getUTCFullYear() === now.getUTCFullYear()));
  const wall = wallOf(list);
  return {
    link: cfg.link, goal: cfg.goal, month: cfg.goal ? month : null, levels: LEVELS,
    wall: wall.slice(0, 50), donors: wall.length,
    mine: { total, level: brief(levelOf(total)), next: next ? { name: next.name, icon: next.icon, left: cents(next.min - total) } : null, pending: own.some((c) => !c.status), rejected: own[0]?.status === 'no' ? { reason: own[0].reason || '' } : null },
    creator,
    admin: creator ? { link: cfg.link, goal: cfg.goal, inherited: cfg.inherited, month, total: sum(list.filter((c) => c.status === 'ok')), claims: list.filter((c) => c.status !== 'no').slice(0, 100) } : undefined,
  };
}

async function sendDm(client, uid, embed, components) {
  const ch = await client.rest.post(Routes.userChannels(), { body: { recipient_id: uid } });
  return client.rest.post(Routes.channelMessages(ch.id), { body: { embeds: [embed], components, allowed_mentions: { parse: [] } } });
}
const ANIM = (base) => (/^https:/.test(base || '') ? { image: { url: base + require('../utils/anim').ANIM_PATH } } : {});

/** «Ya he donado»: se guarda y se avisa al creador. */
async function claim(client, { user, guild, body, base }) {
  const said = amountOf(body.amount);
  if (!said) throw new Error('Escribe la cantidad con números, por ejemplo 5.');
  const who = clean(body.who, 80);
  if (!who) throw new Error('Pon el nombre con el que has pagado, para poder encontrarlo.');
  if (!(await config()).link) throw new Error('Las donaciones todavía no están abiertas.');
  // De uno en uno: nadie puede llenar de avisos al creador
  if (!(await db.lock(`donate:pend:${user.id}`, 30 * DAY))) throw new Error('Ya tienes una donación pendiente de comprobar. Te avisamos en cuanto esté.');
  const c = { id: crypto.randomBytes(6).toString('hex'), uid: user.id, name: clean(user.globalName || user.username, 40) || 'Alguien', gid: guild.id, gname: String(guild.name).slice(0, 100), said, who, idea: clean(body.idea, 400), phrase: clean(body.phrase, 80), show: body.show !== false, at: Date.now() };
  try { await put(c, 30 * DAY); } catch (e) { await db.kvDel(`donate:pend:${user.id}`); throw e; }
  const owners = (await require('./premium').ownerIds(client).catch(() => [])).slice(0, 3);
  await Promise.all(owners.map((id) => sendDm(client, id, {
    color: 0x38BDF8, title: '💙 Alguien dice que te ha donado',
    description: `**Mira primero en tu cuenta que el pago ha llegado** y luego apruébalo en el panel, en «Donaciones».`,
    fields: [{ name: '👤 Quién', value: `${c.name} (<@${c.uid}>)`, inline: true }, { name: '💶 Cuánto', value: money(said), inline: true }, { name: '🧾 Pagó como', value: who, inline: true }, { name: '🏰 Servidor', value: clean(c.gname, 100) || '—' }, ...(c.idea ? [{ name: '💡 Su idea', value: c.idea }] : [])],
  }, /^https:/.test(base || '') ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Abrir y aprobar', url: `${base}/panel#/donaciones` }] }] : undefined).catch((e) => console.error('[donaciones] aviso al creador', e.message))));
  return c;
}

/** El creador aprueba (con la cantidad que ha llegado de verdad) o dice que no ha llegado. */
async function decide(client, id, { ok, amount, reason, base }) {
  const key = PRE + id;
  if (!(await db.lock(`donate:lock:${id}`, 30_000))) throw new Error('Se está guardando. Espera un momento.');
  try {
    const c = await db.kvGet(key);
    if (!c) throw new Error('Esa donación ya no existe.');
    if (c.status) throw new Error('Esa donación ya está resuelta.');
    if (ok) {
      const n = amountOf(amount ?? c.said);
      if (!n) throw new Error('Escribe la cantidad con números, por ejemplo 5.');
      Object.assign(c, { status: 'ok', amount: n, doneAt: Date.now() });
      await put(c);
      const total = sum((await all(true)).filter((x) => x.uid === c.uid && x.status === 'ok'));
      const l = levelOf(total);
      await sendDm(client, c.uid, { color: parseInt(l.color.slice(1), 16), title: '💙 ¡Gracias por apoyar a ASTRIX!', description: `Tu donación de **${money(n)}** ha llegado y servirá para seguir mejorando el bot.\n\nTu nivel: **${l.icon} ${l.name}**\n${l.perks.map((p) => `• ${p}`).join('\n')}`, ...ANIM(base) }).catch(() => {});
    } else {
      Object.assign(c, { status: 'no', reason: clean(reason, 200), doneAt: Date.now() });
      await put(c, 14 * DAY);
      await sendDm(client, c.uid, { color: 0xF59E0B, title: '💳 No encontramos tu donación', description: `No hemos visto llegar tu donación de **${money(c.said)}** a ASTRIX.${c.reason ? `\n\n💬 ${c.reason}` : ''}\n\nRevisa el pago y vuelve a avisar desde el panel, en «Donaciones».` }).catch(() => {});
    }
    await db.kvDel(`donate:pend:${c.uid}`);
    return c;
  } finally {
    await db.kvDel(`donate:lock:${id}`);
  }
}

async function remove(id) {
  const c = await db.kvGet(PRE + id);
  if (!c) throw new Error('Esa donación ya no existe.');
  await db.kvDel(PRE + id);
  if (!c.status) await db.kvDel(`donate:pend:${c.uid}`);
  memo = null;
}

module.exports = { LEVELS, levelOf, amountOf, config, setConfig, badges, view, claim, decide, remove, _reset() { memo = null; } };
