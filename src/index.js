require('dotenv').config({ quiet: true });
const host = require('./host');
host.fixAddress();

process.on('unhandledRejection', (err) => console.error('[error no controlado]', err));
process.on('uncaughtException', (err) => console.error('[excepción]', err));

/**
 * Arranque fuera de Vercel.
 *   npm start            → solo la web y el panel (DigitalOcean); el bot 24 h va aparte y atiende los comandos
 *   npm run companion    → solo el bot 24/7 (Wispbyte)
 *   npm run todo         → bot 24/7 y web en el mismo proceso (un PC o servidor propio)
 */
const companion = process.argv.includes('--companion') || process.env.MODE === 'companion';

(async () => {
  if (host.web && !companion) return require('./web/server').startWeb();
  console.log(companion ? '🤝 Iniciando la pieza 24/7 de ASTRIX...' : '🚀 Iniciando ASTRIX...');
  const { startBot } = require('./bot');
  await startBot();
  if (!companion && process.env.DISABLE_DASHBOARD !== 'true') require('./web/server').startWeb();
})();
