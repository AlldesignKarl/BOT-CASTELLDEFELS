/**
 * Imagen del panel de verificación: el logo del servidor en el escenario 3D con el escudo, el nombre del
 * servidor y los pasos para verificarse. Va abajo del mensaje (como imagen del embed).
 */
const { lib, fetchImage, roundRect, fitText, cleanText, rgba } = require('./images');
const { BRAND } = require('./premium');

const GREEN = '#22C55E';

const STEPS = {
  image: ['PULSA «VERIFICARME»', 'ESCRIBE EL CÓDIGO', '¡YA ESTÁS DENTRO!'],
  math: ['PULSA «VERIFICARME»', 'RESUELVE LA OPERACIÓN', '¡YA ESTÁS DENTRO!'],
  button: ['PULSA «VERIFICARME»', 'CONFIRMA TU ACCESO', '¡YA ESTÁS DENTRO!'],
  questions: ['PULSA «VERIFICARME»', 'RESPONDE POR PRIVADO', 'EL STAFF TE ACEPTA'],
};

/** Logo del servidor; si no hay (o no carga), un emblema con sus iniciales. */
async function loadLogo(url, serverName = '', accent = BRAND.orange) {
  if (url) {
    const img = await fetchImage(url);
    if (img) return img;
  }
  return initialsLogo(serverName, accent);
}

function initialsLogo(serverName, accent) {
  const canvasLib = lib();
  const S = 512;
  const cv = canvasLib.createCanvas(S, S);
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#16161c');
  g.addColorStop(1, '#0a0a0d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const glow = ctx.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S / 2);
  glow.addColorStop(0, rgba(/^#[0-9a-f]{6}$/i.test(accent) ? accent : BRAND.orange, 0.35));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);
  const words = cleanText(serverName || '').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const ini = (words.length > 1 ? words.slice(0, 2).map((w) => w[0]).join('') : (words[0] || 'RP').slice(0, 2)).toUpperCase();
  ctx.font = `${ini.length > 1 ? 210 : 260}px CastBlack`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tg = ctx.createLinearGradient(S * 0.2, 0, S * 0.8, 0);
  tg.addColorStop(0, '#FFFFFF');
  tg.addColorStop(0.55, '#FFE3C7');
  tg.addColorStop(1, '#BDE9FF');
  ctx.fillStyle = tg;
  ctx.fillText(ini, S / 2, S / 2 + 12);
  return cv;
}

/** Marca de verificado (escudo verde con ✓). */
function checkBadge(ctx, cx, cy, r) {
  ctx.save();
  ctx.shadowColor = rgba(GREEN, 0.9);
  ctx.shadowBlur = 26;
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, '#4ADE80');
  g.addColorStop(1, '#15803D');
  ctx.fillStyle = g;
  // Escudo
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.bezierCurveTo(cx + r * 0.55, cy - r * 0.72, cx + r * 0.95, cy - r * 0.78, cx + r * 0.95, cy - r * 0.78);
  ctx.bezierCurveTo(cx + r * 0.98, cy + r * 0.15, cx + r * 0.7, cy + r * 0.7, cx, cy + r * 1.02);
  ctx.bezierCurveTo(cx - r * 0.7, cy + r * 0.7, cx - r * 0.98, cy + r * 0.15, cx - r * 0.95, cy - r * 0.78);
  ctx.bezierCurveTo(cx - r * 0.95, cy - r * 0.78, cx - r * 0.55, cy - r * 0.72, cx, cy - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = r * 0.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.4, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.32);
  ctx.lineTo(cx + r * 0.45, cy - r * 0.28);
  ctx.stroke();
  ctx.restore();
}

/** Esquinas de visor en las cuatro esquinas. */
function corners(ctx, W, H, m, len, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const [x, y, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * len, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Puntitos de luz (siempre iguales para el mismo servidor). */
function sparkles(ctx, W, H, seed, avoid) {
  let s = 2166136261;
  for (const ch of String(seed)) { s ^= ch.charCodeAt(0); s = Math.imul(s, 16777619) >>> 0; }
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  ctx.save();
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 0.6 + rnd() * 1.8;
    if (Math.hypot(x - avoid.x, y - avoid.y) < avoid.r) continue;
    ctx.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Destellos en cruz
  for (let i = 0; i < 6; i++) {
    const x = rnd() * W;
    const y = rnd() * H * 0.75;
    if (Math.hypot(x - avoid.x, y - avoid.y) < avoid.r + 20) continue;
    const L = 6 + rnd() * 9;
    ctx.strokeStyle = `rgba(255,255,255,${0.45 + rnd() * 0.4})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - L, y); ctx.lineTo(x + L, y);
    ctx.moveTo(x, y - L); ctx.lineTo(x, y + L);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Imagen de verificación (1280×640): escenario 3D con el logo del servidor dentro del aro, el escudo 3D
 * delante y los tres pasos a la izquierda.
 * opts: { serverName, logoUrl, accent, mode ('image'|'math'|'button'|'questions'), buttonLabel }
 */
async function verifyCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const S = require('./scene');
  const accent = S.readable(/^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : GREEN);
  const logo = await loadLogo(opts.logoUrl, opts.serverName, accent);
  const { canvas, ctx } = await S.photoStage(canvasLib, { photo: null, accent, second: BRAND.orange });
  const { cx, cy } = S.CARD;
  S.portrait(ctx, logo, cx, cy - 6, 178, accent);
  if (!await S.drawHero(ctx, 'verify', cx + 158, cy + 140, 250)) checkBadge(ctx, cx + 140, cy + 130, 52);

  const x = 60;
  const maxW = 560;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  S.kicker(ctx, 'VERIFICACIÓN', x, 96, accent, maxW, 28);
  const name = cleanText(opts.serverName || 'Servidor de rol').toUpperCase() || 'SERVIDOR DE ROL';
  const t = S.layoutTitle(ctx, name, maxW, { one: 84, two: 70, min: 32 });
  const block = t.size * 0.78 + (t.lines.length - 1) * t.size * 1.04;
  S.bigTitle(ctx, t.lines, x - 3, 118 + (190 - block) / 2 + t.size * 0.76, t.size, accent);

  // Los tres pasos, uno debajo de otro y unidos por una línea de luz
  const steps = [...(STEPS[opts.mode] || STEPS.image)];
  if (opts.buttonLabel && opts.buttonLabel !== 'Verificarme') steps[0] = `PULSA «${cleanText(opts.buttonLabel).toUpperCase().slice(0, 18)}»`;
  const top = 342;
  const h = 68;
  const gap = 16;
  const line = ctx.createLinearGradient(0, top, 0, top + (h + gap) * 2 + h);
  line.addColorStop(0, rgba(accent, 0.25));
  line.addColorStop(1, accent);
  ctx.fillStyle = line;
  ctx.fillRect(x + 33, top + h / 2, 2, (h + gap) * 2);
  steps.forEach((text, i) => {
    const y = top + i * (h + gap);
    const last = i === steps.length - 1;
    ctx.save();
    roundRect(ctx, x, y, 500, h, 18);
    ctx.fillStyle = 'rgba(9,10,15,0.92)';
    ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + 500, 0);
    g.addColorStop(0, last ? rgba(accent, 0.34) : 'rgba(255,255,255,0.1)');
    g.addColorStop(1, last ? rgba(accent, 0.08) : 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = last ? rgba(accent, 0.85) : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.shadowColor = accent;
    ctx.shadowBlur = last ? 22 : 10;
    const ng = ctx.createLinearGradient(0, y + 14, 0, y + 54);
    ng.addColorStop(0, S.mix(accent, '#FFFFFF', 0.5));
    ng.addColorStop(1, accent);
    ctx.fillStyle = ng;
    ctx.beginPath(); ctx.arc(x + 34, y + h / 2, 20, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#07080D';
    ctx.font = '22px CastBlack';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x + 34, y + h / 2 + 1);
    ctx.textAlign = 'left';
    fitText(ctx, text, 'CastBold', 25, 410, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, x + 72, y + h / 2 + 1);
    ctx.restore();
  });
  return canvas.toBuffer('image/jpeg', 90);
}

module.exports = { verifyCard, STEPS, loadLogo, initialsLogo, sparkles, corners };
