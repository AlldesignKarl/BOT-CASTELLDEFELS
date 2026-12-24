/**
 * Arranque de ASTRIX en un hosting de bots (Wispbyte, FadeHost, Pterodactyl…), donde solo se puede subir un archivo.
 *
 * El «index.js» que da el panel (Creador · Premium → «Bot encendido 24 horas») descarga este archivo y lo ejecuta.
 * Aquí no hay ninguna clave. Hace esto:
 *   1. Cambia el código de un solo uso por la configuración y la guarda en astrix/astrix.env (solo la primera vez).
 *   2. Descarga el bot de GitHub, instala lo que necesita y lo enciende en un proceso aparte.
 *   3. Lo vuelve a encender si se cae y lo pone al día solo; si una versión nueva no conecta, vuelve a la anterior.
 * No usa git, tar ni nada más que Node: estos sitios no siempre los tienen.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = process.env.ASTRIX_REPO || 'https://github.com/alldesignkarl/bot-castelldefels';
const TARBALL = process.env.ASTRIX_TARBALL || 'https://codeload.github.com/alldesignkarl/bot-castelldefels/tar.gz/';
const UPDATE_MS = Number(process.env.ASTRIX_UPDATE_MS) || 10 * 60_000;
const READY_MS = Number(process.env.ASTRIX_READY_MS) || 150_000;
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const say = (m) => console.log(`[ASTRIX] ${m}`);

async function again(fn, times = 6) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (err) {
      if (err.final || i >= times) throw err;
      await sleep(Math.min(30_000, i * 3000));
    }
  }
}
async function get(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(90_000) });
  if (!r.ok) { await r.body?.cancel(); throw Object.assign(new Error(`Respuesta ${r.status} de ${new URL(url).host}`), { status: r.status }); }
  return r;
}

/** Saca un .tar.gz de GitHub (quitando la primera carpeta). Nunca escribe fuera de `dir`. */
function untar(gz, dir) {
  const buf = zlib.gunzipSync(gz);
  const text = (a, b) => { const s = buf.toString('utf8', a, b); const z = s.indexOf('\0'); return z < 0 ? s : s.slice(0, z); };
  const root = path.resolve(dir) + path.sep;
  let long = null;
  for (let at = 0; at + 512 <= buf.length && buf[at];) {
    const size = parseInt(text(at + 124, at + 136).trim() || '0', 8);
    const type = String.fromCharCode(buf[at + 156] || 48);
    const prefix = text(at + 345, at + 500);
    const from = at + 512;
    if (type === 'x') long = /\d+ path=([^\n]+)\n/.exec(buf.toString('utf8', from, from + size))?.[1] || null;
    else if (type !== 'g') {
      const name = long || (prefix ? `${prefix}/` : '') + text(at, at + 100);
      long = null;
      const rel = name.split('/').slice(1).join('/');
      const to = path.resolve(dir, rel);
      if (rel && (to + path.sep).startsWith(root)) {
        if (type === '5') fs.mkdirSync(to, { recursive: true });
        else if (type === '0') { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, buf.subarray(from, from + size)); }
      }
    }
    at = from + Math.ceil(size / 512) * 512;
  }
}

function readEnv(file) {
  const env = {};
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)="(.*)"$/.exec(l);
    if (m) env[m[1]] = m[2].replace(/\\(.)/g, '$1');
  }
  return env;
}

module.exports = async function start({ url, code, dir = process.cwd() }) {
  const home = path.join(dir, 'astrix');
  const file = (n) => path.join(home, n);
  const ENV = file('astrix.env');
  fs.mkdirSync(home, { recursive: true });
  const auth = { Authorization: `Bearer ${code}` };
  let done = fs.existsSync(ENV); // ya instalado: no hace falta contar los pasos
  const report = (step, error) => (done && !error ? null : fetch(`${url}/api/companion/report`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ step, error }), signal: AbortSignal.timeout(15_000) }).catch(() => {}));
  let now = 'empezando';
  const step = async (s) => { now = s; say(`${s}…`); await report(s); };

  let child = null;
  let closing = false;
  const stop = () => new Promise((ok) => {
    if (!child) return ok();
    const c = child;
    const t = setTimeout(() => c.kill('SIGKILL'), 8000);
    c.wanted = true;
    c.once('exit', () => { clearTimeout(t); ok(); });
    c.kill('SIGTERM');
  });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { if (closing) return; closing = true; await stop(); process.exit(0); });

  /** Enciende una versión. Se resuelve con true si llega a conectar con Discord. */
  let fails = 0;
  const run = (sha) => new Promise((ok) => {
    const c = spawn(process.execPath, ['--max-old-space-size=320', 'src/index.js', '--companion'], {
      cwd: file(`v-${sha}`), env: { ...process.env, ...readEnv(ENV), NODE_ENV: 'production', ASTRIX_VERSION: sha.slice(0, 7) }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    child = c;
    const timer = setTimeout(() => ok(false), READY_MS);
    let tail = '';
    const out = (d) => {
      process.stdout.write(d);
      if (c.ready) return;
      tail = (tail + d).slice(-4000);
      if (/Conectado como/.test(tail)) { c.ready = true; fails = 0; clearTimeout(timer); ok(true); }
    };
    c.stdout.on('data', out);
    c.stderr.on('data', out);
    c.on('error', () => {});
    c.on('close', () => {
      clearTimeout(timer);
      if (child === c) child = null;
      ok(false);
      // Se ha caído solo: se vuelve a encender, cada vez con más calma
      if (c.ready && !c.wanted && !closing) { fails += 1; const wait = Math.min(300, 5 * 2 ** Math.min(fails, 6)); say(`Se ha apagado. Se vuelve a encender en ${wait} s.`); setTimeout(() => { if (!child && !closing && !busy) run(sha); }, wait * 1000); }
    });
  });

  const latest = async () => {
    const t = await (await get(`${REPO}.git/info/refs?service=git-upload-pack`)).text();
    const sha = /([0-9a-f]{40}) HEAD/.exec(t)?.[1];
    if (!sha) throw new Error('GitHub no dice cuál es la última versión');
    return sha;
  };

  /** Deja lista una versión (código y dependencias). Las dependencias se comparten entre versiones si no han cambiado. */
  const prepare = async (sha) => {
    const to = file(`v-${sha}`);
    if (!fs.existsSync(path.join(to, 'package-lock.json'))) {
      const gz = Buffer.from(await (await again(() => get(TARBALL + sha))).arrayBuffer());
      const tmp = file('nuevo');
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.mkdirSync(tmp);
      untar(gz, tmp);
      fs.rmSync(to, { recursive: true, force: true });
      fs.renameSync(tmp, to);
    }
    const lock = fs.readFileSync(path.join(to, 'package-lock.json'));
    const mods = file(`m-${crypto.createHash('sha256').update(lock).update(process.versions.modules).digest('hex').slice(0, 16)}`);
    if (!fs.existsSync(path.join(mods, 'listo'))) {
      await step('instalando el bot');
      if (child) await stop(); // con poca memoria no caben las dos cosas; mientras, Vercel se encarga
      await again(() => npm(mods, to), 3);
    }
    const link = path.join(to, 'node_modules');
    fs.rmSync(link, { recursive: true, force: true });
    fs.symlinkSync(path.join('..', path.basename(mods), 'node_modules'), link);
    return path.basename(mods);
  };
  const npm = (mods, from) => new Promise((ok, no) => {
    fs.rmSync(mods, { recursive: true, force: true });
    fs.mkdirSync(mods);
    for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(from, f), path.join(mods, f));
    const cache = file('npm');
    const args = ['ci', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error', `--cache=${cache}`, '--maxsockets=4'];
    const cli = path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const c = fs.existsSync(cli) ? spawn(process.execPath, [cli, ...args], { cwd: mods }) : spawn('npm', args, { cwd: mods });
    let err = '';
    c.stderr.on('data', (d) => { err = (err + d).slice(-300); });
    c.stdout.resume();
    c.on('error', no);
    c.on('close', (n, sig) => {
      fs.rmSync(cache, { recursive: true, force: true });
      if (n === 0) { fs.writeFileSync(path.join(mods, 'listo'), ''); ok(); } else no(new Error(`npm ha fallado (${sig || n}) ${err.trim()}`));
    });
  });
  const clean = (keep) => { for (const f of fs.readdirSync(home)) if (/^[vm]-/.test(f) && !keep.includes(f)) fs.rmSync(file(f), { recursive: true, force: true }); };
  const read = (n) => { try { return fs.readFileSync(file(n), 'utf8').trim(); } catch { return null; } };

  let busy = true;
  let sha = null;
  try {
    if (Number(process.versions.node.split('.')[0]) < 20) {
      await report('comprobando Node.js', `Este servidor usa Node ${process.versions.node}. Elige Node.js 22 en sus ajustes y vuelve a encenderlo.`);
      throw Object.assign(new Error('Hace falta Node.js 20 o superior (mejor 22). Cámbialo en los ajustes del servidor.'), { told: true });
    }
    if (!done) {
      say('Pidiendo la configuración al panel…');
      const conf = await again(() => get(`${url}/api/companion/claim`, { method: 'POST', headers: auth }).then((r) => r.text()).catch((e) => { if (e.status === 403) Object.assign(e, { final: true, told: true, message: 'El código no vale, ha caducado o ya se ha usado. Crea otro en el panel y cambia este archivo.' }); throw e; }));
      if (!/^DISCORD_TOKEN=/m.test(conf)) throw new Error('La configuración ha llegado incompleta');
      fs.writeFileSync(`${ENV}.nuevo`, conf, { mode: 0o600 });
      fs.renameSync(`${ENV}.nuevo`, ENV);
    }
    await step('descargando el bot');
    const good = read('version');
    const bad = read('mala');
    const newest = await again(latest, good ? 2 : 6).catch((e) => { if (good) return good; throw e; });
    sha = newest === bad && good ? good : newest;
    let mods = await prepare(sha);
    await step('encendiendo el bot');
    if (!(await run(sha))) {
      await stop();
      if (!good || good === sha) throw new Error('El bot no llega a conectar con Discord');
      say('La última versión no conecta: vuelvo a la anterior.');
      const broken = sha;
      sha = good;
      mods = await prepare(sha);
      if (!(await run(sha))) throw new Error('El bot no llega a conectar con Discord');
      fs.writeFileSync(file('mala'), broken);
    }
    fs.writeFileSync(file('version'), sha);
    clean([`v-${sha}`, mods]);
    await step('instalado');
    done = true;
    say('✅ Encendido. Ya puedes cerrar esta página.');
  } catch (err) {
    say(`❌ ${err.message}`);
    if (!err.told) await report(now, String(err.message).slice(0, 300));
    await stop();
    process.exit(1);
  }
  busy = false;

  // Al día solo, sin tocar nada
  for (;;) {
    await sleep(UPDATE_MS);
    if (closing) return;
    busy = true;
    try {
      const next = await latest();
      if (next !== sha && next !== read('mala')) {
        say('Hay una versión nueva: la pongo.');
        const mods = await prepare(next);
        await stop();
        if (await run(next)) {
          sha = next;
          fs.writeFileSync(file('version'), sha);
          clean([`v-${sha}`, mods]);
          say('Versión nueva puesta.');
        } else {
          await stop();
          say('La versión nueva no conecta: vuelvo a la anterior.');
          await prepare(sha);
          if (await run(sha)) fs.writeFileSync(file('mala'), next);
        }
      }
    } catch (err) { say(`No se ha podido poner al día: ${err.message}`); }
    if (!child && !closing) await run(sha).catch(() => {});
    busy = false;
  }
};
