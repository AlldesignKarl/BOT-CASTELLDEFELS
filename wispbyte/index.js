// ASTRIX (bot y web) en un servidor nuevo de Wispbyte. Aquí no hay ninguna clave.
// Al lado va el archivo «astrix.env» del servidor anterior (allí está en la carpeta «astrix»).
const fs = require('fs');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
(async () => {
  fs.mkdirSync('astrix', { recursive: true });
  for (let told = false; !fs.existsSync('astrix/astrix.env'); told = true) {
    if (fs.existsSync('astrix.env')) { fs.renameSync('astrix.env', 'astrix/astrix.env'); break; }
    if (!told) console.log('[ASTRIX] Falta el archivo «astrix.env» de tu servidor anterior. Súbelo aquí, al lado de index.js: sigo solo en cuanto llegue.');
    await wait(5000);
  }
  try {
    const r = await fetch('https://raw.githubusercontent.com/alldesignkarl/bot-castelldefels/HEAD/src/web/public/arranque.js');
    if (!r.ok) throw new Error('Respuesta ' + r.status);
    fs.writeFileSync('./arranque.js', await r.text());
  } catch (e) {
    if (!fs.existsSync('./arranque.js')) { console.log('[ASTRIX] No se puede descargar de GitHub:', e.message); process.exit(1); }
  }
  await require('./arranque.js')({ url: '', code: '' });
})();
