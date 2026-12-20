/**
 * Imagen de cumpleaños (1280×640): la misma base que la bienvenida (foto de fondo y avatar en el centro)
 * con «FELIZ CUMPLEAÑOS», el nombre, la edad si se quiere enseñar, globos, tarta y confeti.
 */
const fs = require('fs');
const path = require('path');
const { lib, rgba } = require('./images');
const { photoMemberCard } = require('./premium');

const ASSETS = path.join(__dirname, '..', '..', '..', 'assets');
const cache = new Map();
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
    const nx = (x - W / 2) / (W * 0.33);
    const ny = (y - H * 0.5) / (H * 0.55);
    if (nx * nx + ny * ny < 1) continue; // zona del avatar y el texto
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
  const base = await photoMemberCard({
    kind: 'welcome',
    avatarUrl: opts.avatarUrl,
    title: opts.title || '¡FELIZ CUMPLEAÑOS!',
    name: opts.name,
    subtitle: opts.subtitle ?? (age ? `CUMPLE ${age} AÑOS` : 'QUE CUMPLAS MUCHOS MÁS'),
    background: opts.background,
    accent,
    serverName: opts.serverName,
    serverIcon: opts.serverIcon,
    badge: 'CUMPLEAÑOS',
  });
  if (!base) return null;
  const [img, balloon, cake, party] = await Promise.all([
    canvasLib.loadImage(base), asset(canvasLib, 'balloon-3d.png'), asset(canvasLib, 'cake-3d.png'), asset(canvasLib, 'party-3d.png'),
  ]);
  const W = img.width;
  const H = img.height;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  confetti(ctx, W, H, opts.userId || opts.name || 'astrix');

  const put = (im, x, y, s, rot = 0, glow = accent) => {
    if (!im) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.shadowColor = rgba(glow, 0.55);
    ctx.shadowBlur = 28;
    ctx.drawImage(im, -s / 2, -s / 2, s, s);
    ctx.restore();
  };
  // Globos a los lados del avatar, tarta abajo a la izquierda, confeti de fiesta arriba a la derecha
  put(balloon, 330, 230, 150, -0.18);
  put(balloon, 205, 330, 108, 0.12);
  put(balloon, W - 330, 240, 150, 0.16);
  put(balloon, W - 200, 345, 104, -0.1);
  put(cake, 150, H - 130, 190, -0.05, '#FFC83D');
  put(party, W - 150, H - 135, 170, 0.08, '#FFC83D');
  return canvas.toBuffer('image/png');
}

module.exports = { birthdayCard };
