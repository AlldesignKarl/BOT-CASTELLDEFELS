/**
 * Finanzas de ASTRIX (Centro de mando, solo la cuenta creadora). Todo se apunta a mano: lo que paga cada persona y
 * lo que cuesta el bot, para ver si sobra. No se conecta con PayPal ni con las donaciones.
 *
 * Cada apunte es una fila de kv (`money:<id>`), en céntimos. Un gasto puede repetirse cada mes o cada año: cuenta solo
 * hasta hoy o hasta el día en que se terminó. Los cobros no se repiten solos: contarían dinero que quizá no ha llegado.
 */
const crypto = require('crypto');
const db = require('../../database');

const PRE = 'money:';
const MAX = 2000;
const ID = /^[a-f0-9]{12}$/;
const clean = (v, n) => String(v ?? '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const today = (now = Date.now()) => new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

/** «20», «4,50», «1.234,56 €» → céntimos. */
function centsOf(v) {
  let t = String(v ?? '').replace(/[€\s]|eur(os?)?/gi, '');
  if (t.includes(',')) t = t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) throw new Error('Escribe la cantidad en euros, por ejemplo 20 o 4,50.');
  const c = Math.round(Number(t) * 100);
  if (c < 1 || c > 100_000_00) throw new Error('La cantidad tiene que estar entre 0,01 € y 100.000 €.');
  return c;
}
function dateOf(v) {
  const t = String(v || '');
  const d = new Date(`${t}T00:00:00Z`);
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(t) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) throw new Error('Esa fecha no es válida.');
  return t;
}

/** Los días en que cuenta un apunte, hasta `until`. El que empieza un 31 cuenta el último día en los meses cortos. */
function timesOf(x, until) {
  if (!x.every) return x.date <= until ? [x.date] : [];
  const [y, m, d] = x.date.split('-').map(Number);
  const stop = x.end && x.end < until ? x.end : until;
  const out = [];
  for (let i = 0; i < 1200; i++) {
    const k = m - 1 + i * (x.every === 'year' ? 12 : 1);
    const last = new Date(Date.UTC(y, k + 1, 0)).getUTCDate();
    const day = new Date(Date.UTC(y, k, Math.min(d, last))).toISOString().slice(0, 10);
    if (day > stop) break;
    out.push(day);
  }
  return out;
}

const all = async () => (await db.all("SELECT v FROM kv WHERE k LIKE 'money:%'"))
  .map((r) => { try { return JSON.parse(r.v); } catch { return null; } }).filter((x) => x?.id);

function read(b, old = {}) {
  const kind = b.kind === 'out' ? 'out' : 'in';
  const who = clean(b.who, 60);
  if (!who) throw new Error(kind === 'in' ? 'Escribe quién te ha pagado.' : 'Escribe en qué se ha gastado.');
  const every = kind === 'out' && ['month', 'year'].includes(b.every) ? b.every : '';
  const date = dateOf(b.date);
  const end = every && b.end ? dateOf(b.end) : '';
  if (end && end < date) throw new Error('No puede terminar antes de empezar.');
  return { id: old.id || crypto.randomBytes(6).toString('hex'), at: old.at || Date.now(), kind, who, note: clean(b.note, 120), cents: centsOf(b.amount), date, every, end };
}

async function save(b) {
  let old;
  if (b.id) {
    old = ID.test(String(b.id)) ? await db.kvGet(PRE + b.id) : null;
    if (!old) throw new Error('Ese apunte ya no existe.');
  } else if ((await all()).length >= MAX) throw new Error('Has llegado al máximo de apuntes. Borra alguno antiguo.');
  const x = read(b, old);
  await db.kvSet(PRE + x.id, x);
}
async function remove(id) {
  if (!ID.test(String(id))) throw new Error('Ese apunte ya no existe.');
  await db.kvDel(PRE + id);
}

async function view(now = Date.now()) {
  const day = today(now);
  const rows = (await all()).map((x) => { const t = timesOf(x, day); return { ...x, times: t.length, total: t.length * x.cents, days: t, soon: x.date > day, ended: !!x.end && x.end < day }; });
  const sum = (l, f = (x) => x.total) => l.reduce((a, x) => a + f(x), 0);
  const ins = rows.filter((x) => x.kind === 'in'); const outs = rows.filter((x) => x.kind === 'out');
  const people = new Map();
  for (const x of ins) {
    if (!x.times) continue;
    const k = x.who.toLocaleLowerCase('es'); const p = people.get(k) || { name: x.who, total: 0, times: 0, last: '' };
    p.total += x.total; p.times += 1; if (x.date > p.last) { p.last = x.date; p.name = x.who; }
    people.set(k, p);
  }
  const [y, m] = day.split('-').map(Number);
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(y, m - 6 + i, 1)).toISOString().slice(0, 7));
  const per = (list) => months.map((k) => sum(list, (x) => x.days.filter((d) => d.startsWith(k)).length * x.cents));
  // Lo fijo: gastos que se repiten y siguen en marcha, también los que empiezan más adelante
  const fixed = Math.round(sum(outs.filter((x) => x.every && !x.ended), (x) => (x.every === 'year' ? x.cents / 12 : x.cents)));
  const got = sum(ins); const spent = sum(outs); const over = got - spent;
  return {
    today: day, got, spent, left: over, fixed, lasts: fixed > 0 && over > 0 ? Math.floor(over / fixed) : null,
    soon: { in: sum(ins.filter((x) => x.soon), (x) => x.cents), out: sum(outs.filter((x) => x.soon), (x) => x.cents) },
    months: { keys: months, in: per(ins), out: per(outs) },
    people: [...people.values()].sort((a, b) => b.total - a.total),
    rows: rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at)).map(({ days, at, ...x }) => x),
  };
}

module.exports = { view, save, remove, centsOf, dateOf, timesOf, today };
