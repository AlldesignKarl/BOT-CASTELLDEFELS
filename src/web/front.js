/**
 * Puerta de entrada de la web cuando vive junto al bot 24 h en un hosting de bots (Wispbyte), con un solo puerto,
 * un dominio propio y Cloudflare delante (Cloudflare da el candado y manda las visitas a este puerto).
 *
 *  - Por el mismo puerto entiende HTTPS y HTTP. La web solo se sirve por HTTPS, con un certificado que se hace él mismo
 *    (Cloudflare en modo «Full» lo acepta): así ni las sesiones ni los inicios de sesión viajan sin cifrar.
 *  - Por HTTP: a quien viene por Cloudflare lo pasa a https://; a quien abre la dirección del servidor le dice que funciona.
 *  - La IP de la visita que manda Cloudflare solo se cree si la conexión viene de Cloudflare: el puerto está abierto
 *    y cualquiera podría inventársela para saltarse los límites.
 */
const net = require('net');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// https://www.cloudflare.com/ips/ (casi nunca cambian; si faltara una, esas visitas compartirían límite y nada más)
const CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20',
  '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];
const list = (ranges) => {
  const b = new net.BlockList();
  for (const r of ranges) { const [ip, bits] = r.split('/'); b.addSubnet(ip, Number(bits), ip.includes(':') ? 'ipv6' : 'ipv4'); }
  return (ip) => net.isIP(ip) > 0 && b.check(ip, net.isIP(ip) === 6 ? 'ipv6' : 'ipv4');
};
const fromCloudflare = list(CLOUDFLARE);
// Algunos hostings meten las conexiones por su red interna y se pierde de dónde vienen
const internal = list(['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '::1/128', 'fc00::/7']);
const plain = (ip) => String(ip || '').replace(/^::ffff:(?=\d+\.)/i, '');

let told = false;
/** Deja en la petición la IP de verdad y quita lo que podría haberse inventado quien visita. Devuelve si viene por Cloudflare. */
function clean(req, remote = plain(req.socket.remoteAddress)) {
  const cf = plain(req.headers['cf-connecting-ip']);
  const inside = internal(remote);
  const via = net.isIP(cf) > 0 && (fromCloudflare(remote) || inside);
  if (via && inside && !told) { told = true; console.log('[web] Las visitas llegan por la red interna del hosting: se usa la IP que dice Cloudflare'); }
  for (const h of ['forwarded', 'x-forwarded-host', 'x-forwarded-port', 'x-real-ip', 'do-connecting-ip']) delete req.headers[h];
  req.headers['x-forwarded-for'] = via ? cf : remote;
  req.headers['x-forwarded-proto'] = req.socket.encrypted ? 'https' : 'http';
  return via;
}

// ───────── Certificado propio (Node no trae cómo hacerlo; es un X.509 mínimo) ─────────
function der(tag, ...parts) {
  const body = Buffer.concat(parts);
  const size = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 255];
  return Buffer.concat([Buffer.from([tag, ...size]), body]);
}
function certificate() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const alg = der(0x30, Buffer.from('06082a8648ce3d040302', 'hex')); // ecdsa-with-SHA256
  const name = der(0x30, der(0x31, der(0x30, Buffer.from('0603550403', 'hex'), der(0x0c, Buffer.from('ASTRIX')))));
  const when = (t) => der(0x18, Buffer.from(`${new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`));
  const serial = crypto.randomBytes(12); serial[0] = (serial[0] & 0x7f) | 0x40;
  const names = der(0x30, der(0x82, Buffer.from('astrix.invalid')));
  const ext = der(0xa3, der(0x30, der(0x30, Buffer.from('0603551d11', 'hex'), der(0x04, names))));
  const body = der(0x30, der(0xa0, Buffer.from('020102', 'hex')), der(0x02, serial), alg, name,
    der(0x30, when(Date.now() - 2 * 86_400_000), when(Date.now() + 3650 * 86_400_000)), name, publicKey.export({ type: 'spki', format: 'der' }), ext);
  const cert = der(0x30, body, alg, der(0x03, Buffer.from([0]), crypto.sign('sha256', body, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n` };
}
/** Si junto a astrix.env hay un certificado de Cloudflare (certificado.pem y clave.pem), se usa ese: permite el modo «Full (strict)». */
function identity(dir = path.join(process.cwd(), '..')) {
  try {
    const own = { cert: fs.readFileSync(path.join(dir, 'certificado.pem')), key: fs.readFileSync(path.join(dir, 'clave.pem')) };
    require('tls').createSecureContext(own);
    return own;
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[web] El certificado de certificado.pem y clave.pem no vale; se usa uno propio:', err.message);
    return certificate();
  }
}

// ───────── Página de aviso ─────────
const page = (title, text) => `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title translate="no">ASTRIX</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050506;color:#eceef2;font:17px/1.5 system-ui,sans-serif;text-align:center}main{padding:24px;max-width:460px}b{display:block;font-size:44px;letter-spacing:.18em;margin-bottom:18px}h1{font-size:22px;margin:0 0 8px}p{color:#a9b0bd;margin:0}</style>
<main><b translate="no">ASTRIX</b><h1>${title}</h1><p>${text}</p></main></html>`;
function notice(res, title, text, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
  res.end(page(title, text));
}
/** Lo que se contesta sin cifrar: nunca la web. */
function unsafe(ready) {
  return (req, res) => {
    req.resume();
    const via = clean(req);
    const at = String(req.headers.host || '');
    if (via && /^[a-z0-9.-]+$/i.test(at)) {
      if (/"scheme":"http"/.test(req.headers['cf-visitor'] || '')) { res.writeHead(301, { Location: `https://${at}${req.url.startsWith('/') ? req.url : '/'}` }); return res.end(); }
      return notice(res, 'Falta un ajuste en Cloudflare', 'En SSL/TLS → Overview, elige el modo «Full».', 503);
    }
    return notice(res, 'Funciona', ready ? 'La web está encendida en este servidor. Se entra por su dirección con https://.' : 'Este servidor recibe visitas. Falta poner la web en marcha.');
  };
}

/**
 * Abre el puerto. `app` es la web (Express) o nada: entonces solo contesta «Funciona».
 * Si el puerto sigue ocupado por la versión anterior, espera a que quede libre.
 */
function open({ port, app = null, onError } = {}) {
  const say = unsafe(!!app);
  const plainServer = http.createServer(say);
  const safeServer = app ? https.createServer({ ...identity(), minVersion: 'TLSv1.2', handshakeTimeout: 15_000 }, (req, res) => { clean(req); app(req, res); }) : null;
  safeServer?.on('tlsClientError', (_e, sock) => sock.destroy()); // si no, una conexión a medias se quedaría abierta para siempre
  for (const s of [plainServer, safeServer]) s?.on('clientError', (_e, sock) => { if (sock.writable) sock.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); else sock.destroy(); });
  const socks = new Set();
  const door = net.createServer((sock) => {
    socks.add(sock);
    sock.on('close', () => socks.delete(sock));
    sock.on('error', () => {});
    sock.setNoDelay(true);
    const quiet = setTimeout(() => sock.destroy(), 15_000); // conecta y no dice nada
    sock.once('close', () => clearTimeout(quiet));
    sock.once('data', (first) => {
      clearTimeout(quiet);
      const target = first[0] === 22 ? safeServer : plainServer; // 22: empieza una conexión HTTPS
      if (!target) return sock.destroy();
      sock.pause();
      sock.unshift(first);
      target.emit('connection', sock);
      if (target === plainServer) process.nextTick(() => sock.resume());
    });
  });
  let tries = 0;
  door.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && tries < 60) { tries += 1; return setTimeout(() => door.listen(port), 1000); }
    console.error(`[web] No se puede abrir el puerto ${port}:`, err.message);
    return onError?.(err);
  });
  door.listen(port);
  door.finish = () => new Promise((ok) => {
    door.close(() => ok());
    plainServer.closeIdleConnections(); safeServer?.closeIdleConnections();
  });
  door.drop = () => { for (const s of socks) s.destroy(); };
  return door;
}

module.exports = { open, clean, certificate, fromCloudflare };
