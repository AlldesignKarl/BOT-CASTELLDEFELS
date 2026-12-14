const UNITS = {
  s: 1000, seg: 1000, segundo: 1000, segundos: 1000,
  m: 60_000, min: 60_000, minuto: 60_000, minutos: 60_000,
  h: 3_600_000, hora: 3_600_000, horas: 3_600_000,
  d: 86_400_000, dia: 86_400_000, dias: 86_400_000,
  w: 604_800_000, sem: 604_800_000, semana: 604_800_000, semanas: 604_800_000,
  mes: 2_592_000_000, meses: 2_592_000_000,
};

/**
 * Convierte "1d 2h 30m" en milisegundos.
 * Devuelve 0 si es permanente ("", "perm", "permanente") y NaN si no es válido.
 */
function parseDuration(input) {
  if (input === undefined || input === null) return 0;
  const str = String(input).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!str || ['0', 'perm', 'permanente', 'nunca', 'indefinido'].includes(str)) return 0;
  const re = /(\d+(?:[.,]\d+)?)\s*([a-z]+)/g;
  let total = 0;
  let matched = '';
  let m;
  while ((m = re.exec(str))) {
    const unit = UNITS[m[2]];
    if (!unit) return NaN;
    total += parseFloat(m[1].replace(',', '.')) * unit;
    matched += m[0];
  }
  if (!total || matched.replace(/\s/g, '') !== str.replace(/\s/g, '')) return NaN;
  return Math.round(total);
}

function formatDuration(ms) {
  if (!ms || ms <= 0) return 'Permanente';
  const parts = [];
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  if (d) parts.push(`${d} ${d === 1 ? 'día' : 'días'}`);
  if (h) parts.push(`${h} ${h === 1 ? 'hora' : 'horas'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'minuto' : 'minutos'}`);
  if (!parts.length && s) parts.push(`${s} ${s === 1 ? 'segundo' : 'segundos'}`);
  return parts.slice(0, 3).join(', ') || 'menos de un segundo';
}

/** Marca de tiempo de Discord (<t:...:F>) */
function ts(date, style = 'f') {
  const t = Math.floor((date instanceof Date ? date.getTime() : Number(date)) / 1000);
  return `<t:${t}:${style}>`;
}

/** Fecha "dd/mm/aaaa" -> "aaaa-mm-dd" (o null si no es válida). */
function parseDate(input) {
  const m = String(input || '').trim().match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "aaaa-mm-dd" -> "dd/mm/aaaa" */
function isoToEs(iso) {
  const [y, m, d] = String(iso || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : String(iso || '');
}

/** Fecha de hoy (aaaa-mm-dd) en la zona horaria indicada. */
function todayIn(tz = 'Europe/Madrid') {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function addDaysIso(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetweenIso(a, b) {
  return Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Convierte fecha y hora local de una zona horaria a un timestamp UTC. */
function zonedToUtc(isoDate, hhmm, tz = 'Europe/Madrid') {
  const [y, mo, d] = isoDate.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offsetAt = (t) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(t)).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return asUtc - t;
  };
  try {
    let t = guess - offsetAt(guess);
    t = guess - offsetAt(t);
    return t;
  } catch {
    return guess;
  }
}

function parseTime(input) {
  const m = String(input || '').trim().match(/^(\d{1,2})[:.h](\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

module.exports = {
  parseDuration,
  formatDuration,
  ts,
  parseDate,
  isoToEs,
  todayIn,
  addDaysIso,
  daysBetweenIso,
  zonedToUtc,
  parseTime,
};
