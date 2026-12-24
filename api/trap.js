// Mirada rápida a los canales trampa. Solo la llama la cola de Vercel (vercel.json → experimentalTriggers): no es una
// dirección pública. No carga el resto del bot hasta que hay algo nuevo (ver src/bot/modules/trapWatch.js).
const { QueueClient } = require('@vercel/queue');
const { look } = require('../src/bot/modules/trapWatch');

module.exports = new QueueClient().handleNodeCallback(async (message) => { await look(message); });
