/**
 * Imagen del panel de verificación: el logo del servidor en grande, con halo, órbitas y escudo,
 * el nombre del servidor y los pasos para verificarse. Va abajo del mensaje (como imagen del embed).
 */
const { lib, fetchImage, roundRect, fitText, cleanText, rgba } = require('./images');
const { BRAND, premiumBackground, brandLine, gradientText, pill, spacedText } = require('./premium');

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
 * opts: { serverName, logoUrl, accent, mode ('image'|'math'|'button'|'questions'), buttonLabel }
 */
async function verifyCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : GREEN;
  const W = 1200;
  const H = 640;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const logo = await loadLogo(opts.logoUrl, opts.serverName, accent);
  premiumBackground(ctx, W, H, accent, BRAND.orange);

  const cx = W / 2;
  const cy = 236;
  const R = 118;

  // Rayos de luz que salen del logo
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.12;
    const g = ctx.createRadialGradient(cx, cy, R, cx, cy, 560);
    g.addColorStop(0, rgba(i % 2 ? accent : BRAND.amber, 0.13));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 560, a - 0.05, a + 0.05);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  sparkles(ctx, W, H, opts.serverName || 'crp', { x: cx, y: cy, r: R + 70 });

  // Halo
  const halo = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 2.4);
  halo.addColorStop(0, rgba(accent, 0.5));
  halo.addColorStop(0.45, rgba(BRAND.orange, 0.14));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // Órbitas
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.arc(cx, cy, R + 58, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([2, 10]);
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = rgba(accent, 0.6);
  ctx.beginPath(); ctx.arc(cx, cy, R + 32, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // Arcos de color en la órbita exterior
  for (const [a0, a1, col] of [[-2.6, -1.4, BRAND.orange], [-0.9, 0.3, accent], [1.0, 1.9, BRAND.sea], [2.4, 2.9, BRAND.amber]]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.shadowColor = col;
    ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(cx, cy, R + 58, a0, a1); ctx.stroke();
  }
  // Satélites
  for (const [a, col, r] of [[-1.4, BRAND.orange, 6], [0.3, accent, 7], [1.9, BRAND.sea, 5], [2.9, BRAND.amber, 5]]) {
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * (R + 58), cy + Math.sin(a) * (R + 58), r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Aro de marca + logo
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.85);
  ctx.shadowBlur = 50;
  const ring = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  ring.addColorStop(0, BRAND.orange);
  ring.addColorStop(0.5, BRAND.amber);
  ring.addColorStop(1, accent);
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#07070A';
  ctx.beginPath(); ctx.arc(cx, cy, R + 1, 0, Math.PI * 2); ctx.fill();
  if (logo) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    const s = Math.max((R * 2) / logo.width, (R * 2) / logo.height);
    ctx.drawImage(logo, cx - (logo.width * s) / 2, cy - (logo.height * s) / 2, logo.width * s, logo.height * s);
    // Brillo de cristal arriba
    const gl = ctx.createLinearGradient(0, cy - R, 0, cy);
    gl.addColorStop(0, 'rgba(255,255,255,0.16)');
    gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(cx - R, cy - R, R * 2, R);
    ctx.restore();
  }
  checkBadge(ctx, cx + R * 0.74, cy + R * 0.7, 34);

  // Pastillas de arriba
  ctx.font = '18px CastBold';
  pill(ctx, 46, 44, 'SISTEMA DE ACCESO', { size: 18, dot: accent, bg: 'rgba(0,0,0,0.35)', border: rgba(accent, 0.5), color: '#E7FBEF' });
  const priv = 'PRIVADO Y SEGURO';
  ctx.font = '18px CastBold';
  const pw = ctx.measureText(priv).width + 36 + 20;
  pill(ctx, W - 46 - pw, 44, priv, { size: 18, dot: BRAND.amber, bg: 'rgba(0,0,0,0.35)', border: 'rgba(255,176,32,0.45)', color: '#FFF1D6' });
  corners(ctx, W, H, 22, 44, 'rgba(255,255,255,0.28)');

  // Textos
  ctx.textBaseline = 'alphabetic';
  ctx.font = '20px CastSemi';
  ctx.fillStyle = accent;
  spacedText(ctx, 'VERIFICACIÓN', cx, 430, 9, 'center');
  const name = cleanText(opts.serverName || 'Servidor de rol').toUpperCase() || 'SERVIDOR DE ROL';
  const size = fitText(ctx, name, 'CastBlack', 66, W - 220, 30);
  const nw = ctx.measureText(name).width;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 24;
  gradientText(ctx, name, cx - nw / 2, 430 + size + 14, nw);
  ctx.restore();

  // Pasos
  const steps = STEPS[opts.mode] || STEPS.image;
  if (opts.buttonLabel && opts.buttonLabel !== 'Verificarme') steps[0] = `PULSA «${cleanText(opts.buttonLabel).toUpperCase().slice(0, 18)}»`;
  const top = 548;
  const gap = 18;
  ctx.font = '19px CastBold';
  const widths = steps.map((t) => ctx.measureText(t).width + 92);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (steps.length - 1);
  const scale = Math.min(1, (W - 120) / total);
  let x = cx - (total * scale) / 2;
  steps.forEach((t, i) => {
    const w = widths[i] * scale;
    const h = 50;
    roundRect(ctx, x, top, w, h, h / 2);
    ctx.fillStyle = i === steps.length - 1 ? rgba(accent, 0.16) : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = i === steps.length - 1 ? rgba(accent, 0.6) : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Número
    const nx = x + 25 * scale + 6;
    const col = [BRAND.orange, BRAND.amber, accent][i] || accent;
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(nx, top + h / 2, 15, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#0A0A0D';
    ctx.font = '17px CastBlack';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), nx, top + h / 2 + 1);
    ctx.textAlign = 'left';
    ctx.font = `${Math.round(19 * scale)}px CastBold`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(t, nx + 26, top + h / 2 + 1);
    // Flecha entre pasos
    if (i < steps.length - 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      const ax = x + w + gap / 2;
      ctx.moveTo(ax - 4, top + h / 2 - 6); ctx.lineTo(ax + 4, top + h / 2); ctx.lineTo(ax - 4, top + h / 2 + 6);
      ctx.closePath(); ctx.fill();
    }
    x += w + gap * scale;
  });
  ctx.textBaseline = 'alphabetic';
  brandLine(ctx, cx - 110, H - 22, 220, 5);
  return canvas.toBuffer('image/png');
}

module.exports = { verifyCard, STEPS, loadLogo, initialsLogo, sparkles, corners };
