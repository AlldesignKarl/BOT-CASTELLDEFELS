/**
 * Dónde está corriendo este proceso.
 *
 *  - Vercel: la web se enciende con cada visita (y allí Discord manda los comandos a /interactions).
 *  - Web aparte (`npm start`, DigitalOcean): la web siempre encendida; los comandos los atiende el bot 24 h.
 *  - Bot 24 h (`npm run companion`, Wispbyte) o todo junto (`npm run todo`).
 */
const vercel = !!process.env.VERCEL;
const web = !vercel && (process.argv.includes('--web') || process.env.MODE === 'web');

/** Direcciones antiguas de la web y la actual. Al cambiarla aquí, el bot 24 h la coge solo y la antigua reenvía a la nueva. */
const OLD = ['astrix-bot.vercel.app', 'castelldefels-bot.vercel.app'];
const HOME = process.env.ASTRIX_HOME || '';

const hostOf = (u) => { try { return new URL(u).host.toLowerCase(); } catch { return ''; } };

/** Pone DASHBOARD_URL al día si apunta a una dirección antigua (o si a la web no se le ha puesto ninguna). */
function fixAddress(env = process.env) {
  // Las claves copiadas del bot 24 h (astrix.env) vienen entre comillas: si el hosting las deja puestas, se quitan
  if (web) for (const [k, v] of Object.entries(env)) if (/^[A-Z][A-Z0-9_]*$/.test(k) && /^\s*"[^\n]*"\s*$/.test(v)) env[k] = v.trim().slice(1, -1).replace(/\\(["\\$`])/g, '$1');
  if (env.DASHBOARD_URL ? !OLD.includes(hostOf(env.DASHBOARD_URL)) : !web) return;
  if (HOME) env.DASHBOARD_URL = HOME;
  else if (web) delete env.DASHBOARD_URL; // aún no se sabe la nueva: vale la dirección por la que se entra
}

module.exports = {
  vercel, web, HOME, fixAddress,
  /** ¿La web y el bot 24 h son procesos separados y este es la web? */
  remote: vercel || web,
  /** ¿Se ha mudado la web y esto es la dirección antigua? Entonces solo reenvía. */
  moved: vercel && !!HOME && hostOf(HOME) !== hostOf(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || ''}`),
};
