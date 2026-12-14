/** Punto de entrada en Vercel: todo (panel, API, /interactions y /api/cron) lo sirve la app de Express. */
const { createApp } = require('../src/web/server');

module.exports = createApp();
