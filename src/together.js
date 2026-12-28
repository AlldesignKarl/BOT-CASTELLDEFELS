/**
 * La web junto al bot 24 h, en el mismo servidor (Wispbyte). La enciende el propio bot, en un proceso aparte:
 * si la web se satura o se cae, la seguridad de los servidores ni se entera, y se vuelve a encender sola.
 *
 *  - Hace falta CLIENT_SECRET en astrix.env (no viaja con el código de instalación: se pone a mano).
 *  - Sin él, el puerto solo contesta «Funciona»: sirve para comprobar que el hosting deja entrar visitas.
 *  - El puerto lo da el hosting (SERVER_PORT). Si no lo dice, se pone ASTRIX_PORT en astrix.env.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

/** Lo añadido a mano a astrix.env, aunque esté sin comillas o con espacios (el arranque solo entiende CLAVE="valor"). */
function readExtra(env = process.env, file = path.join(process.cwd(), '..', 'astrix.env')) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const l of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*[=:]\s*(.*?)\s*$/.exec(l);
    const v = m && m[2].replace(/^["'“”](.*)["'“”]$/, '$1').trim();
    if (v && !env[m[1]]) env[m[1]] = v;
  }
}

/** Memoria del servidor en MB (0 si no se sabe). */
function memory() {
  const said = Number(process.env.SERVER_MEMORY);
  if (said > 0) return said;
  try { return Math.round(Number(fs.readFileSync('/sys/fs/cgroup/memory.max', 'utf8')) / 1048576) || 0; } catch { return 0; }
}

function start() {
  const port = Number(process.env.ASTRIX_PORT || process.env.SERVER_PORT || process.env.PORT);
  if (!(port > 0 && port < 65536)) { if (process.env.CLIENT_SECRET) console.warn('[web] El hosting no dice qué puerto usar: añade ASTRIX_PORT="número" a astrix.env'); return; }
  if (!process.env.CLIENT_SECRET) {
    require('./web/front').open({ port }).on('listening', () => console.log(`🌐 Puerto ${port} abierto. La web aún no: falta CLIENT_SECRET en astrix.env`));
    return;
  }
  const link = require('./bot/modules/link');
  const mb = memory();
  const heap = mb && mb < 900 ? 160 : 320;
  let fails = 0;
  const run = () => {
    const at = Date.now();
    const c = spawn(process.execPath, [`--max-old-space-size=${heap}`, '--max-semi-space-size=8', path.join(__dirname, 'index.js'), '--web'], {
      env: { ...process.env, MODE: '', ASTRIX_FRONT: String(port) }, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    c.on('message', (m) => {
      if (m?.port) link.local(`http://127.0.0.1:${m.port}`);
      if (m?.changed) link.apply(m.changed); // lo que se cambia en el panel, al momento
      if (m?.power) require('./bot/modules/power').load().catch(() => {}); // interruptor general
    });
    c.on('error', (err) => console.error('[web]', err.message));
    c.on('close', (code, sig) => {
      link.local(null);
      fails = Date.now() - at > 10 * 60_000 ? 1 : fails + 1;
      const wait = Math.min(300, 5 * 2 ** Math.min(fails - 1, 6));
      console.error(`[web] Se ha apagado (${sig || code}). Se vuelve a encender en ${wait} s; el bot sigue.`);
      setTimeout(run, wait * 1000);
    });
  };
  run();
}

module.exports = { start, readExtra, memory };
