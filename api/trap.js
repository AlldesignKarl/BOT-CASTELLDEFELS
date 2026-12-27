// Mirada rápida a los canales trampa. Solo la llama la cola de Vercel (vercel.json → experimentalTriggers): no es una
// dirección pública. No carga el resto del bot hasta que hay algo nuevo (ver src/bot/modules/trapWatch.js).
const { Agent, setGlobalDispatcher } = require('undici');
const { QueueClient } = require('@vercel/queue');
const { look } = require('../src/bot/modules/trapWatch');

// Las conexiones con Discord y con la cola se reutilizan de una mirada a otra: abrirlas es lo que más CPU gasta
setGlobalDispatcher(new Agent({ keepAliveTimeout: 50_000, keepAliveMaxTimeout: 60_000, connections: 4 }));

module.exports = new QueueClient().handleNodeCallback(async (message) => { if (!require('../src/host').moved) await look(message); });
