// Punto de entrada para Vercel: toda la web, el panel y las interacciones de Discord.
let app;
try {
  app = require('../src/web/server').createApp();
} catch (err) {
  console.error('[arranque]', err);
  app = (req, res) => {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('El panel no ha podido arrancar. Revisa los registros (Logs) del proyecto en Vercel.');
  };
}
module.exports = app;
