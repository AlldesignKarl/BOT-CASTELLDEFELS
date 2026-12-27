/** Manda comprimidos el JavaScript, los estilos y las traducciones (Vercel lo hacía solo). Se comprimen una vez y se guardan. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const TYPE = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };

module.exports = (dir) => {
  const files = new Map(); // ruta → { br, gz, etag }
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (TYPE[path.extname(f.name)]) files.set(`/${path.relative(dir, p).split(path.sep).join('/')}`, { p }); } };
  walk(dir);
  return (req, res, next) => {
    const f = ['GET', 'HEAD'].includes(req.method) && files.get(req.path);
    const enc = f && ['br', 'gzip'].find((e) => req.acceptsEncodings(e)); // br ocupa menos: se prefiere siempre
    if (!enc) return next();
    if (!f[enc]) {
      const buf = fs.readFileSync(f.p);
      f[enc] = enc === 'br' ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }) : zlib.gzipSync(buf, { level: 9 });
    }
    res.set({ 'Content-Type': TYPE[path.extname(f.p)], 'Content-Encoding': enc, Vary: 'Accept-Encoding', 'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache' });
    return res.send(f[enc]); // con ETag: si no ha cambiado, contesta 304
  };
};
