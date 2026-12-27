/**
 * Comprobación de seguridad de la web: antes de entrar o de añadir el bot, el navegador tiene que resolver
 * unos cálculos (hashcash). A una persona le cuesta un momento, una vez cada 30 días; a un programa que
 * abre la web miles de veces, mucho. Todo va firmado: no se guarda nada en la base de datos ni de la persona.
 *
 * No frena a un programa hecho a medida para ASTRIX; para lo demás están los límites por IP y Discord.
 */
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');

const PARTS = 8; // varios cálculos pequeños: así siempre tarda parecido y la barra avanza de verdad
const BITS = 14;
const FRESH = 5 * 60_000;
const LASTS = 30 * 86_400_000;
const NEXT = /^\/(login|invite)(\?[^#]*)?$/;

const enabled = () => require('../host').remote || process.env.ASTRIX_CHECK === '1';

function create({ secret, secure }) {
  const key = crypto.createHmac('sha256', String(secret)).update('astrix-comprobacion-v1').digest();
  const mac = (t) => crypto.createHmac('sha256', key).update(t).digest('base64url');
  const NAME = secure ? '__Host-astrix-ok' : 'astrix-ok';
  const used = new Map(); // retos ya gastados (en esta copia; de todos modos caducan en 5 min)

  /** Comprueba «dato.dato.firma» y devuelve los datos, o null. */
  const open = (kind, token) => {
    const m = /^(\d{10,16})\.([\w-]{16,32})\.([\w-]{43})$/.exec(String(token || ''));
    if (!m) return null;
    const a = Buffer.from(m[3]);
    const b = Buffer.from(mac(`${kind}.${m[1]}.${m[2]}`));
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? { t: Number(m[1]), id: m[2] } : null;
  };
  const seal = (kind, t) => { const id = crypto.randomBytes(12).toString('base64url'); return `${t}.${id}.${mac(`${kind}.${t}.${id}`)}`; };

  const passed = (req) => {
    if (!enabled()) return true;
    const c = String(req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(`${NAME}=`));
    const ok = c && open('ok', c.slice(NAME.length + 1));
    return !!ok && ok.t > Date.now();
  };

  const solved = (token, nums) => Array.isArray(nums) && nums.length === PARTS && nums.every((n, i) => {
    if (!Number.isSafeInteger(n) || n < 0) return false;
    const d = crypto.createHash('sha256').update(`${token}.${i}.${n}`).digest();
    return d.readUInt32BE(0) >>> (32 - BITS) === 0;
  });

  function mount(app) {
    const limit = rateLimit({ windowMs: 60_000, limit: 30 });
    app.get('/api/check', limit, (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json({ c: seal('reto', Date.now()), parts: PARTS, bits: BITS });
    });
    app.post('/api/check', limit, (req, res) => {
      res.set('Cache-Control', 'no-store');
      if (req.get('X-Requested-With') !== 'castell-panel') return res.status(403).json({ error: 'Petición no permitida' });
      const now = Date.now();
      for (const [id, t] of used) if (now - t > FRESH) used.delete(id);
      const c = open('reto', req.body?.c);
      if (!c || now - c.t > FRESH || c.t > now + 60_000 || used.has(c.id) || !solved(req.body.c, req.body.s)) {
        return res.status(400).json({ error: 'La comprobación ha caducado. Vuelve a intentarlo.' });
      }
      used.set(c.id, c.t);
      res.cookie(NAME, seal('ok', now + LASTS), { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: LASTS });
      return res.json({ ok: true });
    });
  }

  /** Para /login y /invite: quien no la ha pasado va a la portada, la hace y sigue solo hacia donde iba. */
  const need = (req, res, next) => {
    if (passed(req)) return next();
    return res.redirect(302, `/inicio?ir=${encodeURIComponent(NEXT.test(req.originalUrl) ? req.originalUrl : '/login')}`);
  };

  return { passed, need, mount };
}

module.exports = { create, enabled, PARTS, BITS };
