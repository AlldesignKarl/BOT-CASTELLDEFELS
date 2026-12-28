/**
 * En qué parte del mundo está encendido ASTRIX (para la bola del mundo del «Resumen»). Nunca guarda ni enseña la IP.
 *  - Con la web en Vercel: Vercel dice de qué ciudad llega el aviso del bot 24 h (`fromHeaders`).
 *  - Con todo en el mismo servidor: Cloudflare, por donde pasa Discord, dice el país y su centro más cercano (`self`).
 */
const num = (v, max) => { const n = Number.parseFloat(v); return Number.isFinite(n) && Math.abs(n) <= max ? Math.round(n * 100) / 100 : null; };
const text = (v) => { let s = String(v || ''); try { s = decodeURIComponent(s); } catch { /* tal cual */ } return s.replace(/[^\p{L}\p{N} .,'’()-]/gu, '').trim().slice(0, 60) || null; };

/** Lo que dice Vercel de quien llama. null si no se sabe. */
function fromHeaders(get) {
  const lat = num(get('x-vercel-ip-latitude'), 90);
  const lon = num(get('x-vercel-ip-longitude'), 180);
  const country = /^[A-Z]{2}$/.test(get('x-vercel-ip-country') || '') ? get('x-vercel-ip-country') : null;
  return lat === null || lon === null || !country ? null : { city: text(get('x-vercel-ip-city')), country, lat, lon };
}

// Centros de Cloudflare cerca de los hostings habituales: [ciudad, latitud, longitud]
const COLO = {
  YUL: ['Montreal', 45.5, -73.57], YYZ: ['Toronto', 43.65, -79.38], YVR: ['Vancouver', 49.28, -123.12], IAD: ['Washington', 38.9, -77.04], EWR: ['Nueva York', 40.71, -74.0],
  ORD: ['Chicago', 41.88, -87.63], DFW: ['Dallas', 32.78, -96.8], ATL: ['Atlanta', 33.75, -84.39], MIA: ['Miami', 25.76, -80.19], LAX: ['Los Ángeles', 34.05, -118.24],
  SJC: ['San José', 37.34, -121.89], SEA: ['Seattle', 47.61, -122.33], GRU: ['São Paulo', -23.55, -46.63], MAD: ['Madrid', 40.42, -3.7], BCN: ['Barcelona', 41.39, 2.17],
  CDG: ['París', 48.86, 2.35], MRS: ['Marsella', 43.3, 5.37], LHR: ['Londres', 51.51, -0.13], AMS: ['Ámsterdam', 52.37, 4.9], FRA: ['Fráncfort', 50.11, 8.68],
  DUS: ['Düsseldorf', 51.23, 6.77], MUC: ['Múnich', 48.14, 11.58], HEL: ['Helsinki', 60.17, 24.94], WAW: ['Varsovia', 52.23, 21.01], ARN: ['Estocolmo', 59.33, 18.07],
  MXP: ['Milán', 45.46, 9.19], SIN: ['Singapur', 1.35, 103.82], NRT: ['Tokio', 35.68, 139.69], SYD: ['Sídney', -33.87, 151.21], BOM: ['Bombay', 19.08, 72.88],
};
const colo = (raw) => {
  const v = Object.fromEntries(String(raw || '').split('\n').map((l) => l.split('=')).filter((x) => x.length === 2));
  const c = COLO[v.colo];
  return c && /^[A-Z]{2}$/.test(v.loc || '') ? { city: c[0], country: v.loc, lat: c[1], lon: c[2], near: true } : null;
};

let mine = null;
let triedAt = 0;
/** Dónde está este proceso. Se pregunta una vez al encenderse; si falla, se repite cada hora. */
function self() {
  if (!mine && Date.now() - triedAt > 3_600_000 && !process.env.DISCORD_API_URL) {
    triedAt = Date.now();
    fetch('https://discord.com/cdn-cgi/trace', { signal: AbortSignal.timeout(8000) }).then((r) => r.text()).then((t) => { mine = colo(t); }).catch(() => {});
  }
  return mine;
}

// Dónde enciende Vercel la web (VERCEL_REGION)
const REGION = {
  iad1: ['Washington', 'US', 38.9, -77.04], cle1: ['Cleveland', 'US', 41.5, -81.69], pdx1: ['Portland', 'US', 45.52, -122.68], sfo1: ['San Francisco', 'US', 37.77, -122.42],
  cdg1: ['París', 'FR', 48.86, 2.35], fra1: ['Fráncfort', 'DE', 50.11, 8.68], lhr1: ['Londres', 'GB', 51.51, -0.13], dub1: ['Dublín', 'IE', 53.35, -6.26], arn1: ['Estocolmo', 'SE', 59.33, 18.07],
};
/** Dónde está la web, si no está en el mismo servidor que el bot. */
const web = () => { const r = process.env.VERCEL && REGION[process.env.VERCEL_REGION]; return r ? { city: r[0], country: r[1], lat: r[2], lon: r[3] } : null; };

module.exports = { fromHeaders, colo, self, web };
