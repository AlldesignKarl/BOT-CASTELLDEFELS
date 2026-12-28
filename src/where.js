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
  OTP: ['Bucarest', 44.43, 26.1], SOF: ['Sofía', 42.7, 23.32], BUD: ['Budapest', 47.5, 19.04], VIE: ['Viena', 48.21, 16.37], PRG: ['Praga', 50.08, 14.44], ZRH: ['Zúrich', 47.38, 8.54],
};
// El país es el del centro, no el del registro de la IP (`loc`), que es justo lo que puede estar mal
const LAND_OF = {
  YUL: 'CA', YYZ: 'CA', YVR: 'CA', IAD: 'US', EWR: 'US', ORD: 'US', DFW: 'US', ATL: 'US', MIA: 'US', LAX: 'US', SJC: 'US', SEA: 'US', GRU: 'BR', MAD: 'ES', BCN: 'ES', CDG: 'FR', MRS: 'FR', LHR: 'GB',
  AMS: 'NL', FRA: 'DE', DUS: 'DE', MUC: 'DE', HEL: 'FI', WAW: 'PL', ARN: 'SE', MXP: 'IT', SIN: 'SG', NRT: 'JP', SYD: 'AU', BOM: 'IN', OTP: 'RO', SOF: 'BG', BUD: 'HU', VIE: 'AT', PRG: 'CZ', ZRH: 'CH',
};
const colo = (raw) => {
  const v = Object.fromEntries(String(raw || '').split('\n').map((l) => l.split('=')).filter((x) => x.length === 2));
  if (!/^[A-Z]{3}$/.test(v.colo || '')) return null;
  const c = COLO[v.colo];
  return c ? { pop: v.colo, city: c[0], country: LAND_OF[v.colo], lat: c[1], lon: c[2], near: true } : { pop: v.colo };
};

let mine = null;
let triedAt = 0;
let asking = null;
/** Pregunta a Discord por qué centro de Cloudflare entra este proceso: en la cabecera `cf-ray` (`…-OTP`) o, si no viene, en su página de diagnóstico. */
async function ask(get = fetch) {
  const why = [];
  try {
    const r = await get('https://discord.com/api/v10/gateway', { signal: AbortSignal.timeout(15_000) });
    const pop = /-([A-Z]{3})$/.exec(r.headers.get('cf-ray') || '')?.[1];
    await r.text();
    if (pop) return colo(`colo=${pop}`);
    why.push(`api ${r.status}`);
  } catch (err) { why.push(`api ${err?.cause?.code || err?.name}`); }
  try {
    const r = await get('https://discord.com/cdn-cgi/trace', { signal: AbortSignal.timeout(15_000) });
    const at = colo(await r.text());
    if (at) return at;
    why.push(`trace ${r.status}`);
  } catch (err) { why.push(`trace ${err?.cause?.code || err?.name}`); }
  return { why: why.join(', ') };
}
/** Dónde está este proceso. Se pregunta al encenderse; si falla, otra vez a los 5 minutos. */
function self() {
  if (!mine?.pop && !asking && Date.now() - triedAt > 300_000 && !process.env.DISCORD_API_URL) {
    triedAt = Date.now();
    asking = ask().then((at) => { mine = at; }).finally(() => { asking = null; });
  }
  return mine;
}

const km = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
/**
 * De lo que se sabe del bot, lo más fiable. El registro de la IP (`place`) da la ciudad, pero a veces es la de la empresa que la
 * alquila; el centro de datos al que llega (`at`) depende de dónde está de verdad. Si se contradicen, vale el centro.
 */
function best(place, at) {
  const real = at && Number.isFinite(at.lat) && Number.isFinite(at.lon) ? { city: text(at.city), country: at.country, lat: at.lat, lon: at.lon, near: true } : null;
  if (!place) return real;
  return real && km(place, real) > 1200 ? real : place;
}

// Dónde enciende Vercel la web (VERCEL_REGION)
const REGION = {
  iad1: ['Washington', 'US', 38.9, -77.04], cle1: ['Cleveland', 'US', 41.5, -81.69], pdx1: ['Portland', 'US', 45.52, -122.68], sfo1: ['San Francisco', 'US', 37.77, -122.42],
  cdg1: ['París', 'FR', 48.86, 2.35], fra1: ['Fráncfort', 'DE', 50.11, 8.68], lhr1: ['Londres', 'GB', 51.51, -0.13], dub1: ['Dublín', 'IE', 53.35, -6.26], arn1: ['Estocolmo', 'SE', 59.33, 18.07],
};
/** Dónde está la web, si no está en el mismo servidor que el bot. */
const web = () => { const r = process.env.VERCEL && REGION[process.env.VERCEL_REGION]; return r ? { city: r[0], country: r[1], lat: r[2], lon: r[3] } : null; };

module.exports = { ask, best, fromHeaders, colo, self, web };
