// Punto de entrada para Vercel: toda la web, el panel y las interacciones de Discord.
const host = require('../src/host');
host.fixAddress();
let app;
// La web se ha mudado: aquí solo se reenvía a la dirección nueva, sin cargar nada más
const moved = (req, res) => {
  const page = ['GET', 'HEAD'].includes(req.method) && !req.url.startsWith('/api/');
  res.statusCode = page ? 308 : 410;
  if (page) res.setHeader('Location', new URL(host.HOME).origin + (req.url.startsWith('/') ? req.url : '/'));
  res.setHeader('Cache-Control', page ? 'public, max-age=3600, s-maxage=86400' : 'no-store');
  res.end();
};
if (host.moved) app = moved;
else try {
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
