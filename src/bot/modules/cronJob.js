/**
 * Aviso de cada minuto automático con cron-job.org (gratis).
 *
 * En Vercel el bot no está siempre encendido: alguien tiene que abrir /api/cron cada minuto para que
 * salgan las bienvenidas, los registros, la seguridad, ER:LC... En vez de crear la tarea a mano, el
 * creador del bot pega en el panel una clave de la API de cron-job.org y el bot crea (o arregla) la
 * tarea él solo con la API REST de cron-job.org (https://docs.cron-job.org/rest-api.html):
 *   - Autenticación: cabecera «Authorization: Bearer <clave>».
 *   - GET /jobs (lista), PUT /jobs (crear), PATCH /jobs/<id> (cambiar), GET /jobs/<id> (detalle).
 *   - Límite: 100 peticiones al día por clave; por eso el estado se guarda en memoria unos minutos.
 *
 * El secreto CRON_SECRET (si está puesto en Vercel) va en una cabecera de la tarea, nunca en la dirección,
 * y la clave de cron-job.org se guarda en la base de datos y nunca se devuelve al panel.
 */
const db = require('../../database');

const KV = 'cronjob:cfg';
const LAST = 'cronjob:last'; // lo último que dijo cron-job.org de la tarea
const TITLE = 'ASTRIX · aviso de cada minuto';
const STATUS_MS = 5 * 60_000;
const apiBase = () => String(process.env.CRONJOB_API_URL || 'https://api.cron-job.org').replace(/\/+$/, '');

const LAST_STATUS = {
  0: 'Todavía no se ha ejecutado',
  1: 'Funciona',
  2: 'Falla: no encuentra la dirección (DNS)',
  3: 'Falla: no puede conectar con el bot',
  4: 'Falla: el bot respondió con un error',
  5: 'Falla: el bot tardó demasiado',
  6: 'Falla: respuesta demasiado grande',
  7: 'Falla: dirección no válida',
  8: 'Falla: error interno de cron-job.org',
  9: 'Falla: motivo desconocido',
  10: 'Falla: página de comprobación (anti-bots)',
};

let statusMemo = { at: 0, value: null };

function friendlyError(status, body) {
  if (status === 401) return 'cron-job.org dice que la clave no es válida. Cópiala otra vez desde cron-job.org → Settings → API.';
  if (status === 403) return 'Esa clave de cron-job.org solo funciona desde ciertas IP. En cron-job.org → Settings → API, quita la restricción de IP de la clave.';
  if (status === 429) return 'cron-job.org dice que se ha pasado el límite de peticiones de hoy (100 al día). Prueba otra vez mañana.';
  if (status === 404) return 'cron-job.org no encuentra la tarea.';
  const msg = body && typeof body === 'object' ? (body.error || body.message) : null;
  return `cron-job.org respondió con un error (${status}${msg ? `: ${String(msg).slice(0, 120)}` : ''}).`;
}

async function call(apiKey, method, path, body) {
  let res;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    throw new Error(`No se pudo hablar con cron-job.org (${err?.name === 'TimeoutError' ? 'tardó demasiado' : err?.message || err}).`);
  }
  const text = await res.text().catch(() => '');
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!res.ok) {
    const e = new Error(friendlyError(res.status, data));
    e.status = res.status;
    throw e;
  }
  return data;
}

function cleanKey(k) {
  const key = String(k || '').trim();
  if (!key) return null;
  if (key.length < 10 || key.length > 200 || /\s/.test(key)) throw new Error('Esa no parece una clave de cron-job.org. Cópiala entera desde cron-job.org → Settings → API.');
  return key;
}

/** La tarea que queremos: abrir /api/cron cada minuto, con el secreto en una cabecera. */
function wantedJob(cronUrl) {
  const secret = process.env.CRON_SECRET;
  return {
    url: cronUrl,
    enabled: true,
    title: TITLE,
    saveResponses: false,
    requestTimeout: 30,
    requestMethod: 0,
    schedule: { timezone: 'Europe/Madrid', expiresAt: 0, hours: [-1], mdays: [-1], minutes: [-1], months: [-1], wdays: [-1] },
    extendedData: { headers: secret ? { Authorization: `Bearer ${secret}` } : {}, body: '' },
    // Que cron-job.org avise por correo si deja de funcionar
    notification: { onFailure: true, onFailureCount: 10, onSuccess: true, onDisable: true },
  };
}

/** ¿Esta tarea abre nuestra dirección de /api/cron? (con o sin ?key=..., con o sin / final) */
function sameTarget(jobUrl, cronUrl) {
  const norm = (u) => String(u || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
  return norm(jobUrl) === norm(cronUrl);
}

/**
 * Crea o arregla la tarea. Si no se da clave, usa la guardada.
 * Devuelve { jobId, created, disabledDuplicates, status }.
 */
async function setup({ apiKey, cronUrl, by }) {
  if (!/^https?:\/\//.test(String(cronUrl || ''))) throw new Error('No sé la dirección pública del bot.');
  const saved = await db.kvGet(KV).catch(() => null);
  const key = cleanKey(apiKey) || saved?.apiKey;
  if (!key) throw new Error('Pega primero la clave de la API de cron-job.org.');

  const { jobs = [] } = await call(key, 'GET', '/jobs');
  const ours = jobs.filter((j) => sameTarget(j.url, cronUrl));
  // Preferimos la que ya creamos antes, luego la que tenga nuestro título, luego cualquiera con la misma dirección
  const main = ours.find((j) => j.jobId === saved?.jobId) || ours.find((j) => j.title === TITLE) || ours[0];
  const job = wantedJob(cronUrl);
  let jobId;
  let created = false;
  if (main) {
    jobId = main.jobId;
    await call(key, 'PATCH', `/jobs/${jobId}`, { job });
  } else {
    const r = await call(key, 'PUT', '/jobs', { job });
    jobId = r.jobId;
    created = true;
  }
  if (!jobId) throw new Error('cron-job.org no devolvió el número de la tarea.');
  // Si había otras tareas a mano con la misma dirección (por ejemplo con una clave mal puesta), se pausan para no duplicar
  let disabledDuplicates = 0;
  for (const j of ours) {
    if (j.jobId === jobId || !j.enabled) continue;
    await call(key, 'PATCH', `/jobs/${j.jobId}`, { job: { enabled: false } }).then(() => { disabledDuplicates += 1; }).catch(() => {});
  }
  await db.kvSet(KV, { apiKey: key, jobId, cronUrl, at: Date.now(), by: by || null, withSecret: !!process.env.CRON_SECRET });
  statusMemo = { at: 0, value: null };
  return { jobId, created, disabledDuplicates, status: await status({ fresh: true }).catch(() => null) };
}

/** Estado para el panel (sin la clave). Se pregunta a cron-job.org como mucho cada 5 minutos. */
async function status({ fresh = false } = {}) {
  const saved = await db.kvGet(KV).catch(() => null);
  if (!saved?.apiKey) return { connected: false };
  const base = {
    connected: true,
    jobId: saved.jobId,
    since: saved.at,
    // Si CRON_SECRET se ha cambiado o puesto después, hay que volver a pulsar «Activar»
    secretChanged: saved.withSecret !== !!process.env.CRON_SECRET,
  };
  if (!fresh && statusMemo.value && Date.now() - statusMemo.at < STATUS_MS) return { ...base, ...statusMemo.value };
  try {
    const { jobDetails: j } = await call(saved.apiKey, 'GET', `/jobs/${saved.jobId}`);
    const value = {
      enabled: !!j?.enabled,
      lastStatus: j?.lastStatus ?? 0,
      lastStatusText: LAST_STATUS[j?.lastStatus ?? 0] || 'Desconocido',
      lastExecution: j?.lastExecution ? j.lastExecution * 1000 : null,
      nextExecution: j?.nextExecution ? j.nextExecution * 1000 : null,
    };
    statusMemo = { at: Date.now(), value };
    return { ...base, ...value };
  } catch (err) {
    const value = { error: err.message, missing: err.status === 404 };
    statusMemo = { at: Date.now(), value };
    return { ...base, ...value };
  }
}

/**
 * La dirección del bot ha cambiado: la tarea guardada pasa a la nueva (misma ruta y misma clave ?key=).
 * Devuelve null si no hay nada que hacer o la tarea no la creó el bot (entonces hay que cambiarla a mano).
 */
async function moveTo(cronUrl) {
  const saved = await db.kvGet(KV).catch(() => null);
  if (!saved?.apiKey || !saved.jobId) return { manual: true };
  if (sameTarget(saved.cronUrl, cronUrl)) return null;
  const { jobDetails: j } = await call(saved.apiKey, 'GET', `/jobs/${saved.jobId}`);
  const old = new URL(j?.url || saved.cronUrl);
  const next = new URL(cronUrl);
  if (old.origin === next.origin) { await db.kvSet(KV, { ...saved, cronUrl }); return null; }
  const url = `${next.origin}${old.pathname}${old.search}`;
  // Si la dirección vieja fallaba, cron-job.org la habrá apagado: al moverla se vuelve a encender
  const wake = j && !j.enabled && failing(j.lastStatus);
  await call(saved.apiKey, 'PATCH', `/jobs/${saved.jobId}`, { job: { url, ...(wake ? { enabled: true } : {}) } });
  await db.kvSet(KV, { ...saved, cronUrl, at: Date.now() });
  statusMemo = { at: 0, value: null };
  return { moved: true, from: old.origin, to: next.origin };
}

/** cron-job.org apaga las tareas que fallan muchas veces; si la apagó alguien a mano, la última vez había ido bien. */
const failing = (st) => Number(st) > 1;

/**
 * Vigila la propia tarea de cada minuto y la vuelve a encender si cron-job.org la apagó por errores.
 * Pregunta como mucho cada 30 min (límite de 100 peticiones al día) y la enciende como mucho cada 3 h.
 */
async function selfCheck(cronUrl) {
  if (cronUrl && (await db.lock('cronjob:check', 30 * 60_000).catch(() => false))) {
    const saved = await db.kvGet(KV).catch(() => null);
    if (saved?.apiKey && saved.jobId) {
      let last;
      try {
        const { jobDetails: j } = await call(saved.apiKey, 'GET', `/jobs/${saved.jobId}`);
        last = { at: Date.now(), enabled: !!j?.enabled, lastStatus: j?.lastStatus ?? 0, lastExecution: j?.lastExecution ? j.lastExecution * 1000 : null };
        if (j && !j.enabled && failing(j.lastStatus) && (await db.lock('cronjob:wake', 3 * 3_600_000))) {
          const url = sameTarget(j.url, cronUrl) ? j.url : cronUrl;
          await call(saved.apiKey, 'PATCH', `/jobs/${saved.jobId}`, { job: { url, enabled: true } });
          Object.assign(last, { enabled: true, revivedAt: Date.now() });
          statusMemo = { at: 0, value: null };
          console.log('[cron] cron-job.org había apagado la tarea por errores: encendida otra vez');
        }
      } catch (err) {
        last = { at: Date.now(), error: true };
        console.error('[cron] revisar la tarea', err?.message || err);
      }
      await db.kvSet(LAST, last).catch(() => {});
    }
  }
  return db.kvGet(LAST).catch(() => null);
}

/** Olvida la clave (la tarea sigue en cron-job.org; se puede borrar allí). */
async function forget() {
  await db.kvDel(KV).catch(() => {});
  statusMemo = { at: 0, value: null };
}

function _reset() { statusMemo = { at: 0, value: null }; }

module.exports = { selfCheck, setup, status, forget, moveTo, wantedJob, sameTarget, TITLE, _reset };
