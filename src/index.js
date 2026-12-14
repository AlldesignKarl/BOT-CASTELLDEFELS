require('dotenv').config({ quiet: true });

process.on('unhandledRejection', (err) => console.error('[error no controlado]', err));
process.on('uncaughtException', (err) => console.error('[excepción]', err));

/**
 * Arranque fuera de Vercel.
 *   npm start            → bot conectado 24/7 + panel web (todo en uno, o pieza compañera con panel)
 *   npm run companion    → solo el bot 24/7 (bienvenidas, despedidas, tareas) para usar junto a Vercel
 */
const companion = process.argv.includes('--companion') || process.env.MODE === 'companion';

(async () => {
  console.log(companion ? '🤝 Iniciando la pieza 24/7 de Castelldefels RP...' : '🚀 Iniciando el bot de Castelldefels RP...');
  const { startBot } = require('./bot');
  await startBot();
  if (!companion && process.env.DISABLE_DASHBOARD !== 'true') require('./web/server').startWeb();
})();
