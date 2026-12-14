require('dotenv').config({ quiet: true });

process.on('unhandledRejection', (err) => console.error('[error no controlado]', err));
process.on('uncaughtException', (err) => console.error('[excepción]', err));

const { startBot } = require('./bot');
const { startWeb } = require('./web/server');

(async () => {
  console.log('🚀 Iniciando el bot de Castelldefels RP...');
  const client = await startBot();
  if (process.env.DISABLE_DASHBOARD !== 'true') startWeb(client);
})();
