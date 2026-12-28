require('dotenv').config({ quiet: true });
const companion = process.argv.includes('--companion') || process.env.MODE === 'companion';
if (companion) require('./together').readExtra();
const host = require('./host');
host.fixAddress();

process.on('unhandledRejection', (err) => console.error('[error no controlado]', err));
process.on('uncaughtException', (err) => console.error('[excepción]', err));

/**
 * Arranque fuera de Vercel.
 *   npm run companion    → bot 24/7 (Wispbyte); si tiene CLIENT_SECRET y un puerto, enciende también la web al lado (together.js)
 *   npm start            → solo la web y el panel, en otro hosting; el bot 24 h va aparte y atiende los comandos
 *   npm run todo         → bot 24/7 y web en el mismo proceso (un PC o servidor propio)
 */
(async () => {
  if (host.web && !companion) return require('./web/server').startWeb();
  console.log(companion ? '🤝 Iniciando la pieza 24/7 de ASTRIX...' : '🚀 Iniciando ASTRIX...');
  const { startBot } = require('./bot');
  if (companion) require('./together').start();
  await startBot();
  if (!companion && process.env.DISABLE_DASHBOARD !== 'true') require('./web/server').startWeb();
})();
