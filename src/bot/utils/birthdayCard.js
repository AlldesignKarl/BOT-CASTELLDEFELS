/**
 * Imagen de cumpleaños (1280×640): la misma base que la bienvenida (foto y escenario 3D con el avatar)
 * con «FELIZ CUMPLEAÑOS», el nombre, la edad si se quiere enseñar, globos, tarta y confeti.
 */
const fs = require('fs');
const path = require('path');
const { lib, rgba } = require('./images');
const { photoMemberCard } = require('./premium');

const ASSETS = path.join(__dirname, '..', '..', '..', 'assets');
const cache = require('./bitmaps').bitmapCache();
async function asset(canvasLib, name) {
  if (cache.has(name)) return cache.get(name);
  let img = null;
  try { img = await canvasLib.loadImage(fs.readFileSync(path.join(ASSETS, name))); } catch { img = null; }
  cache.set(name, img);
  return img;
}

/** Confeti por los bordes (nunca encima del avatar ni del texto). Siempre igual para la misma persona. */
function confetti(ctx, W, H, seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
  const cols = ['#FF4D8D', '#FFC83D', '#4DD0FF', '#7CFF6B', '#B57BFF', '#FF8A3D'];
  ctx.save();
  let placed = 0;
  for (let i = 0; i < 400 && placed < 90; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    if (x < W * 0.5 && y > H * 0.16) continue; // zona del texto
    placed++;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd() * Math.PI);
    ctx.globalAlpha = 0.75 + rnd() * 0.25;
    ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 3;
    if (rnd() < 0.6) ctx.fillRect(-6, -2.5, 12, 5);
    else { ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * opts: { avatarUrl, name, age, title, subtitle, accent, background, serverName, serverIcon, userId }
 */
async function birthdayCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : '#EC4899';
  const age = Number(opts.age) > 0 ? Number(opts.age) : null;
  const S = require('./scene');
  const seed = opts.userId || opts.name || 'astrix';
  return photoMemberCard({
    kind: 'welcome',
    avatarUrl: opts.avatarUrl,
    title: opts.title || '¡FELIZ CUMPLEAÑOS!',
    name: opts.name,
    subtitle: opts.subtitle ?? (age ? `Cumple ${age} años` : 'Que cumplas muchos más'),
    background: opts.background,
    accent,
    second: '#FFB020',
    serverName: opts.serverName,
    serverIcon: opts.serverIcon,
    badge: 'Cumpleaños',
    pills: [['HOY ES SU DÍA', accent], ...(age ? [[`${age} AÑOS`, '#FFB020']] : [])],
    decorateBack: async (ctx, C) => {
      confetti(ctx, C.W, C.H, seed);
      const balloon = await asset(canvasLib, 'balloon-3d.png');
      if (!balloon) return;
      for (const [x, y, s, r] of [[C.cx - 235, 150, 128, -0.2], [C.cx + 232, 165, 136, 0.18], [C.cx + 262, 330, 92, 0.05]]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(r);
        ctx.shadowColor = rgba(accent, 0.6);
        ctx.shadowBlur = 26;
        ctx.drawImage(balloon, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    },
    decorate: async (ctx, C) => { await S.drawHero(ctx, 'cake', C.cx + 150, 480, 270); },
  });
}

module.exports = { birthdayCard };
