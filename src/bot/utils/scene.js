/**
 * Escenas 3D del bot. Cada tipo de mensaje tiene su propia escena (un objeto sobre una peana de neón, con
 * reflejos y luz de verdad), renderizada una vez con Blender y guardada en assets/scenes (fondo ancho) y
 * assets/heroes (solo el objeto, con transparencia). Aquí se les pone encima el texto de cada servidor.
 */
const fs = require('fs');
const path = require('path');
const { lib, rgba, fitText, cleanText, roundRect, drawCover } = require('./images');

const ROOT = path.join(__dirname, '..', '..', '..', 'assets');
const W = 1400;
const H = 560;

/** Color con el que se renderizó cada escena (si el staff elige otro, se vuelve a colorear). */
const SCENES = {
  verify: '#22C55E', rules: '#FFB020', tickets: '#38BDF8', open: '#22FF7A', closed: '#FF2B4E', restart: '#FFB020', maintenance: '#60A5FA',
  vote: '#A855F7', sanctions: '#FF2B4E', staff: '#A855F7', donations: '#EC4899', schedule: '#38BDF8', giveaway: '#EC4899', poll: '#A855F7',
  suggestions: '#FFB020', shifts: '#2F6BFF', announce: '#FF6A1F', event: '#FF6A1F', help: '#FF6A1F', locked: '#FF2B4E', unlocked: '#22C55E',
  ban: '#FF1F3D', scales: '#FFB020', robot: '#FF2B4E', siren: '#FF1F3D', bomb: '#FF2B4E', scan: '#22C55E', threat: '#FF2B4E', trap: '#FFC400',
  mask: '#A855F7', hourglass: '#FFB020', trophy: '#FFB020', coins: '#FFB020', idcard: '#3B82F6', gear: '#FF6A1F', perm: '#FF6A1F',
  stage: '#FFFFFF', cake: '#EC4899', tree: '#22C55E', rocket: '#38BDF8', star: '#FFB020', heart: '#EC4899', voice: '#22C55E',
};

const cache = new Map();
async function asset(file) {
  if (cache.has(file)) return cache.get(file);
  const canvasLib = lib();
  let img = null;
  try { if (canvasLib) img = await canvasLib.loadImage(fs.readFileSync(path.join(ROOT, file))); } catch { img = null; }
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(file, img);
  return img;
}
const scene = (name) => (SCENES[name] ? asset(`scenes/${name}.webp`) : Promise.resolve(null));
const hero = (name) => (SCENES[name] ? asset(`heroes/${name}.webp`) : Promise.resolve(null));

const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
function hsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (!d) return { h: 0, s: 0 };
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d / mx };
}
/** ¿Se nota la diferencia entre el color pedido y el de la escena? */
function farHue(a, b) {
  const x = hsl(a);
  const y = hsl(b);
  if (x.s < 0.12) return true;
  const d = Math.abs(x.h - y.h);
  return Math.min(d, 360 - d) > 22;
}
function mix(hex, to, t) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  return `#${[16, 8, 0].map((s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t).toString(16).padStart(2, '0')).join('')}`;
}
/** Color que se lee bien sobre negro (los muy oscuros se aclaran). */
function readable(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum < 0.42 ? mix(hex, '#FFFFFF', 0.42 - lum + 0.12) : hex;
}

function spaced(ctx, text, x, y, gap, align = 'left') {
  const chars = [...text];
  const ws = chars.map((c) => ctx.measureText(c).width);
  const total = ws.reduce((a, b) => a + b, 0) + gap * Math.max(0, chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += ws[i] + gap; });
  ctx.textAlign = prev;
  return total;
}

/** Fondo: la escena entera, coloreada si hace falta y más oscura donde va el texto. */
async function backdrop(ctx, w, h, name, accent, { textSide = true } = {}) {
  const img = await scene(name);
  ctx.fillStyle = '#050609';
  ctx.fillRect(0, 0, w, h);
  if (img) {
    drawCover(ctx, img, 0, 0, w, h);
    if (isHex(accent) && farHue(accent, SCENES[name])) {
      ctx.save();
      ctx.globalCompositeOperation = hsl(accent).s < 0.12 ? 'saturation' : 'hue';
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  } else {
    const g = ctx.createRadialGradient(w * 0.76, h * 0.5, 0, w * 0.76, h * 0.5, w * 0.5);
    g.addColorStop(0, rgba(accent, 0.45));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  if (textSide) {
    const s = ctx.createLinearGradient(0, 0, w * 0.66, 0);
    s.addColorStop(0, 'rgba(4,5,9,0.82)');
    s.addColorStop(0.62, 'rgba(4,5,9,0.62)');
    s.addColorStop(1, 'rgba(4,5,9,0)');
    ctx.fillStyle = s;
    ctx.fillRect(0, 0, w, h);
  }
  return !!img;
}

/** Aro de neón: resplandor ancho, tubo de color y filamento blanco. */
function neonRing(ctx, cx, cy, r, color, width = 7) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  for (const [w, blur, col] of [[width * 1.5, width * 9, rgba(color, 0.55)], [width, width * 3, mix(color, '#FFFFFF', 0.25)], [width * 0.42, width, mix(color, '#FFFFFF', 0.85)]]) {
    ctx.shadowBlur = blur;
    ctx.lineWidth = w;
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** Objeto 3D suelto, con resplandor y sombra. */
async function drawHero(ctx, name, cx, cy, size, { glow = SCENES[name], rot = 0, alpha = 1 } = {}) {
  const img = await hero(name);
  if (!img) return false;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  if (glow) { ctx.shadowColor = rgba(glow, 0.55); ctx.shadowBlur = size * 0.16; }
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
  return true;
}

/** Escenario vacío (peana y aro de neón) teñido con un color, para ponerlo encima de una foto. */
const stageCache = new Map();
async function tintedStage(accent, second) {
  const key = `${accent}|${second}`;
  if (stageCache.has(key)) return stageCache.get(key);
  const canvasLib = lib();
  const img = await scene('stage');
  if (!img) return null;
  const cv = canvasLib.createCanvas(img.width, img.height);
  const c = cv.getContext('2d');
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = 'multiply';
  const g = c.createLinearGradient(img.width * 0.5, 0, img.width, img.height);
  g.addColorStop(0, accent);
  g.addColorStop(0.6, accent);
  g.addColorStop(1, second || accent);
  c.fillStyle = g;
  c.fillRect(0, 0, img.width, img.height);
  // Bajo el texto, más tenue (que los tubos de neón no crucen las letras); y sin la neblina de fondo
  const f = c.createLinearGradient(0, 0, img.width * 0.62, 0);
  f.addColorStop(0, 'rgb(70,70,70)');
  f.addColorStop(0.8, 'rgb(90,90,90)');
  f.addColorStop(1, 'rgb(255,255,255)');
  c.fillStyle = f;
  c.fillRect(0, 0, img.width, img.height);
  if (stageCache.size > 6) stageCache.delete(stageCache.keys().next().value);
  stageCache.set(key, cv);
  return cv;
}

/** Medidas de las tarjetas grandes con escenario a la derecha (1280×640). */
const CARD = { W: 1280, H: 640, cx: 952, cy: 292, ring: 326 };

/**
 * Fondo de las tarjetas grandes: la foto (la del servidor o la de siempre) con el escenario 3D encima.
 * Devuelve el lienzo listo para escribir a la izquierda.
 */
async function photoStage(canvasLib, { photo, accent, second, gray = 0 }) {
  const { W: w, H: h, cx, cy } = CARD;
  const canvas = canvasLib.createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#05060A';
  ctx.fillRect(0, 0, w, h);
  if (photo) {
    ctx.save();
    ctx.filter = `brightness(${gray ? 0.95 : 1.25}) contrast(1.05) saturate(${gray ? 1 - gray : 1.2})`;
    drawCover(ctx, photo, 0, 0, w, h);
    ctx.restore();
  }
  // Luz del color detrás del escenario y lado del texto más oscuro
  const halo = ctx.createRadialGradient(cx, cy, 60, cx, cy, 560);
  halo.addColorStop(0, rgba(accent, 0.34));
  halo.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  const disc = ctx.createRadialGradient(cx, cy, 40, cx, cy, CARD.ring);
  disc.addColorStop(0, 'rgba(4,5,10,0.7)');
  disc.addColorStop(0.9, 'rgba(4,5,10,0.42)');
  disc.addColorStop(1, 'rgba(4,5,10,0)');
  ctx.fillStyle = disc;
  ctx.fillRect(cx - CARD.ring, 0, CARD.ring * 2, h);
  const side = ctx.createLinearGradient(0, 0, w * 0.68, 0);
  side.addColorStop(0, 'rgba(4,5,10,0.8)');
  side.addColorStop(0.6, 'rgba(4,5,10,0.55)');
  side.addColorStop(1, 'rgba(4,5,10,0)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, w, h);
  const low = ctx.createLinearGradient(0, h * 0.62, 0, h);
  low.addColorStop(0, 'rgba(3,4,8,0)');
  low.addColorStop(1, 'rgba(3,4,8,0.82)');
  ctx.fillStyle = low;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  const stage = await tintedStage(accent, second);
  if (stage) {
    const k = h / H;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(stage, cx - 1057 * k, 0, stage.width * k, h);
    ctx.restore();
  } else neonRing(ctx, cx, cy, CARD.ring - 40, accent);
  return { canvas, ctx };
}

/**
 * Escenario 3D de fondo con el aro a la izquierda (tarjetas del banco, ER:LC y Premium), centrado en `cx`.
 */
async function stageLeft(ctx, w, h, cx, accent, second, scale = 1) {
  ctx.fillStyle = '#050609';
  ctx.fillRect(0, 0, w, h);
  for (const [x, y, r, col, a] of [[cx, h * 0.48, h, accent, 0.3], [w, h, h * 1.1, second || accent, 0.16]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const stage = await tintedStage(accent, second);
  if (!stage) return false;
  const k = (h / H) * scale;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(cx + 1057 * k, h - H * k);
  ctx.scale(-1, 1);
  ctx.drawImage(stage, 0, 0, stage.width * k, stage.height * k);
  ctx.restore();
  return true;
}

/** Foto redonda grande dentro del aro, con borde de cristal y neón. */
function portrait(ctx, img, cx, cy, r, accent, { letter = '?', gray = 0 } = {}) {
  neonRing(ctx, cx, cy, r + 14, accent, 8);
  ctx.save();
  const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rim.addColorStop(0, '#F8FAFC');
  rim.addColorStop(0.35, mix(accent, '#0A0C14', 0.35));
  rim.addColorStop(0.65, mix(accent, '#0A0C14', 0.65));
  rim.addColorStop(1, mix(accent, '#FFFFFF', 0.6));
  ctx.fillStyle = rim;
  ctx.beginPath(); ctx.arc(cx, cy, r + 7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  if (img) {
    if (gray) ctx.filter = `grayscale(${gray})`;
    drawCover(ctx, img, cx - r, cy - r, r * 2, r * 2);
    ctx.filter = 'none';
  } else {
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    g.addColorStop(0, mix(accent, '#0A0C14', 0.25));
    g.addColorStop(1, '#07080D');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.font = `${Math.round(r * 0.95)}px CastBlack`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(letter, cx, cy + r * 0.05);
  }
  const gl = ctx.createLinearGradient(cx - r, cy - r, cx + r * 0.1, cy + r * 0.2);
  gl.addColorStop(0, 'rgba(255,255,255,0.26)');
  gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.beginPath(); ctx.ellipse(cx - r * 0.2, cy - r * 0.55, r * 1.05, r * 0.6, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Marca del servidor (arriba a la izquierda) en las tarjetas grandes. */
async function brandRow(ctx, x, y, { name, icon, eyebrow, accent }) {
  await require('./premium').serverBadge(ctx, x, y, 58, { iconUrl: icon, name, accent });
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 10;
  const s = cleanText(name || 'Servidor de rol').toUpperCase() || 'SERVIDOR DE ROL';
  fitText(ctx, s, 'CastBlack', 25, 480, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(s, x + 76, y + 27);
  ctx.font = '16px CastBold';
  ctx.fillStyle = accent;
  spaced(ctx, cleanText(eyebrow).toUpperCase(), x + 76, y + 50, 3);
  ctx.restore();
}

/** Pastilla de cristal con punto de luz. Devuelve el ancho. */
function chip(ctx, x, y, text, { color = null, size = 22, h = 46, draw = true } = {}) {
  ctx.font = `${size}px CastBold`;
  const tw = ctx.measureText(text).width;
  const w = Math.round(tw + (color ? 62 : 40));
  if (!draw) return w;
  const c = color || '#CBD5E1';
  ctx.save();
  roundRect(ctx, x, y, w, h, h / 2);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,0.13)');
  g.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = 'rgba(8,9,14,0.66)';
  ctx.fill();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = rgba(c, color ? 0.7 : 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (color) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = mix(color, '#FFFFFF', 0.25);
    ctx.beginPath(); ctx.arc(x + 24, y + h / 2, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + (color ? 40 : 20), y + h / 2 + 1);
  ctx.restore();
  return w;
}
/** Fila de pastillas que nunca se sale de `maxW`. */
function chips(ctx, x, y, list, maxW) {
  const items = (list || []).filter((p) => p && p[0]).slice(0, 4);
  if (!items.length) return;
  let size = 22;
  const total = () => items.reduce((a, [t, c]) => a + chip(ctx, 0, 0, t, { color: c, size, draw: false }) + 12, -12);
  while (total() > maxW && size > 14) size -= 1;
  let cx = x;
  for (const [t, c] of items) cx += chip(ctx, cx, y, t, { color: c, size }) + 12;
}

/** Parte un texto en como mucho `max` líneas a un tamaño dado; null si no cabe. */
function wrap(ctx, text, font, size, maxW, max) {
  ctx.font = `${size}px ${font}`;
  const lines = [];
  let cur = '';
  for (const word of text.split(/\s+/)) {
    const t = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(t).width <= maxW) cur = t;
    else { if (cur) lines.push(cur); cur = word; }
    if (ctx.measureText(cur).width > maxW) return null;
  }
  if (cur) lines.push(cur);
  return lines.length <= max ? lines : null;
}
/** El tamaño de letra más grande con el que el título cabe (una o dos líneas). */
function layoutTitle(ctx, text, maxW, { one = 104, two = 76, min = 34 } = {}) {
  for (let s = one; s >= 66; s -= 2) { const l = wrap(ctx, text, 'CastBlack', s, maxW, 1); if (l) return { size: s, lines: l }; }
  for (let s = two; s >= min; s -= 2) { const l = wrap(ctx, text, 'CastBlack', s, maxW, 2); if (l) return { size: s, lines: l }; }
  fitText(ctx, text, 'CastBlack', min, maxW, 18);
  return { size: parseInt(ctx.font, 10) || 18, lines: [text] };
}

/** Título grande: blanco con reflejo y un toque del color de la escena abajo. */
function bigTitle(ctx, lines, x, y, size, accent) {
  const lh = Math.round(size * 1.04);
  lines.forEach((t, i) => {
    const by = y + i * lh;
    ctx.save();
    ctx.font = `${size}px CastBlack`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(t, x, by);
    ctx.shadowOffsetY = 0;
    ctx.shadowColor = rgba(accent, 0.5);
    ctx.shadowBlur = 46;
    const g = ctx.createLinearGradient(0, by - size * 0.76, 0, by + size * 0.06);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.58, '#FFFFFF');
    g.addColorStop(1, mix(accent, '#FFFFFF', 0.5));
    ctx.fillStyle = g;
    ctx.fillText(t, x, by);
    ctx.restore();
  });
  return y + (lines.length - 1) * lh;
}

/** Fila de datos en cristal: [[etiqueta, valor]]. */
function tiles(ctx, x, y, list, maxW, accent, h = 88) {
  const gap = 14;
  const w = (maxW - gap * (list.length - 1)) / list.length;
  let vs = 32;
  for (const [, v] of list) { fitText(ctx, v, 'CastBlack', 32, w - 28, 14); vs = Math.min(vs, parseInt(ctx.font, 10) || 14); }
  list.forEach(([label, value], i) => {
    const tx = x + i * (w + gap);
    ctx.save();
    roundRect(ctx, tx, y, w, h, 16);
    ctx.fillStyle = 'rgba(8,9,14,0.68)';
    ctx.fill();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0.13)');
    g.addColorStop(1, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.fillStyle = accent;
    roundRect(ctx, tx + 18, y - 2, 34, 4, 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.textBaseline = 'alphabetic';
    ctx.font = '14px CastBold';
    ctx.fillStyle = mix(accent, '#FFFFFF', 0.45);
    spaced(ctx, label, tx + 18, y + 32, 2);
    ctx.font = `${vs}px CastBlack`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(value, tx + 18, y + 68);
    ctx.restore();
  });
}

/** Texto pequeño en mayúsculas con una raya de luz delante (encima de los títulos). */
function kicker(ctx, text, x, y, accent, maxW, size = 30) {
  let s = size;
  const w = () => { ctx.font = `${s}px CastBold`; return ctx.measureText(text).width + 6 * ([...text].length - 1); };
  while (w() > maxW - 50 && s > 13) s -= 1;
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 16;
  ctx.fillStyle = accent;
  roundRect(ctx, x, y - s * 0.36 - 2, 34, 5, 2.5);
  ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.fillStyle = mix(accent, '#FFFFFF', 0.45);
  spaced(ctx, text, x + 50, y, 6);
  ctx.restore();
}

/** Marco fino con esquinas marcadas (avisos de seguridad). */
function hud(ctx, w, h, accent) {
  ctx.save();
  ctx.strokeStyle = rgba(accent, 0.28);
  ctx.lineWidth = 1.5;
  roundRect(ctx, 14, 14, w - 28, h - 28, 18);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const L = 44;
  for (const [x, y, dx, dy] of [[14, 14, 1, 1], [w - 14, 14, -1, 1], [14, h - 14, 1, -1], [w - 14, h - 14, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * L);
    ctx.lineTo(x, y + dy * 18);
    ctx.quadraticCurveTo(x, y, x + dx * 18, y);
    ctx.lineTo(x + dx * L, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Banda de peligro en el borde de abajo. */
function hazard(ctx, w, h, accent, t = 16) {
  ctx.save();
  ctx.beginPath(); ctx.rect(0, h - t, w, t); ctx.clip();
  ctx.fillStyle = '#0A0A0C';
  ctx.fillRect(0, h - t, w, t);
  ctx.fillStyle = accent;
  for (let x = -t; x < w + t; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, h); ctx.lineTo(x + 20, h); ctx.lineTo(x + 20 + t, h - t); ctx.lineTo(x + t, h - t);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/**
 * Banner ancho (1400×560, JPEG).
 * opts: { scene, title, subtitle, eyebrow, accent, serverName, serverIcon, pills: [[texto, color]], security, hazard }
 */
async function sceneBanner(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const name = SCENES[opts.scene] ? opts.scene : 'help';
  const base = isHex(opts.accent) ? opts.accent : SCENES[name];
  const accent = readable(base);
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  await backdrop(ctx, W, H, name, isHex(opts.accent) ? opts.accent : null);

  const x = 70;
  const maxW = 730;
  // Arriba: marca (servidor o ASTRIX Security)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const top = 62;
  if (opts.serverName) {
    await require('./premium').serverBadge(ctx, x, top, 62, { iconUrl: opts.serverIcon, name: opts.serverName, accent });
    const s = cleanText(opts.serverName).toUpperCase() || 'SERVIDOR DE ROL';
    fitText(ctx, s, 'CastBlack', 26, 560, 15);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(s, x + 82, top + 28);
    ctx.font = '18px CastBold';
    ctx.fillStyle = accent;
    spaced(ctx, cleanText(opts.eyebrow || '').toUpperCase(), x + 82, top + 54, 3);
  } else {
    const logo = await asset('brand-logo.png');
    if (logo) {
      ctx.save();
      ctx.shadowColor = rgba(accent, 0.7);
      ctx.shadowBlur = 24;
      ctx.drawImage(logo, x - 4, top - 3, 66, 66);
      ctx.restore();
    }
    ctx.font = '26px CastBlack';
    ctx.fillStyle = '#FFFFFF';
    spaced(ctx, cleanText(opts.label || 'ASTRIX SECURITY').toUpperCase(), x + 78, top + 28, 3);
    ctx.font = '18px CastBold';
    ctx.fillStyle = accent;
    spaced(ctx, cleanText(opts.eyebrow || 'Protección activa').toUpperCase(), x + 78, top + 54, 3);
  }

  // Centro: título y subtítulo, centrados en vertical entre la marca y las pastillas
  const title = cleanText(opts.title).toUpperCase() || cleanText(opts.eyebrow).toUpperCase() || 'ASTRIX';
  const t = layoutTitle(ctx, title, maxW);
  const sub = cleanText(opts.subtitle);
  let subSize = 0;
  if (sub) { fitText(ctx, sub, 'CastSemi', 32, maxW, 18); subSize = parseInt(ctx.font, 10) || 24; }
  const hasPills = (opts.pills || []).length > 0;
  const blockH = t.size * 0.76 + (t.lines.length - 1) * t.size * 1.04 + (sub ? 22 + subSize : 0);
  const areaTop = 160;
  const areaBottom = hasPills ? H - 134 : H - 92;
  let y = areaTop + (areaBottom - areaTop - blockH) / 2 + t.size * 0.76;
  y = bigTitle(ctx, t.lines, x - 3, y, t.size, accent);
  if (sub) {
    ctx.save();
    ctx.font = `${subSize}px CastSemi`;
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.fillText(sub, x, y + 24 + subSize);
    ctx.restore();
  }
  if (hasPills) chips(ctx, x, H - 118, opts.pills, maxW);
  else {
    const g = ctx.createLinearGradient(x, 0, x + 240, 0);
    g.addColorStop(0, accent);
    g.addColorStop(1, rgba(accent, 0));
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 16;
    ctx.fillStyle = g;
    roundRect(ctx, x, H - 66, 240, 6, 3);
    ctx.fill();
    ctx.restore();
  }
  if (opts.hazard) hazard(ctx, W, H, accent);
  if (opts.security) hud(ctx, W, H, accent);
  return canvas.toBuffer('image/jpeg', 90);
}

/** Barras de sonido (como un ecualizador). */
function soundBars(ctx, x, cy, n, h, accent, seed = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 12;
  for (let i = 0; i < n; i++) {
    const v = 0.25 + 0.75 * Math.abs(Math.sin((i + seed) * 1.7) * Math.cos((i + seed) * 0.6));
    roundRect(ctx, x + i * 13, cy - (h * v) / 2, 6, h * v, 3);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Aviso de voz (1400×560, JPEG): micrófono 3D a la derecha y, a la izquierda, quién y en qué canal.
 * opts: { people: [{ name, avatar }], total, kind: 'join'|'move'|'leave'|'mix', channel, count, accent, serverName, serverIcon }
 */
async function voiceBanner(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const base = isHex(opts.accent) ? opts.accent : SCENES.voice;
  const accent = readable(base);
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const people = (opts.people || []).slice(0, 5);
  const total = Math.max(opts.total || 0, people.length);
  const { fetchImage } = require('./images');
  const [, ...faces] = await Promise.all([
    backdrop(ctx, W, H, 'voice', isHex(opts.accent) ? opts.accent : null),
    ...people.map((p) => (p.avatar ? fetchImage(p.avatar).catch(() => null) : null)),
  ]);
  await brandRow(ctx, 70, 54, { name: opts.serverName, icon: opts.serverIcon, eyebrow: 'Canales de voz', accent });

  const verb = { join: 'Ha entrado en voz', move: 'Ha cambiado de canal', leave: 'Ha salido de voz', mix: 'Movimiento en voz' }[opts.kind] || 'Movimiento en voz';
  const many = { join: 'Han entrado en voz', move: 'Han cambiado de canal', leave: 'Han salido de voz' }[opts.kind] || verb;
  const letter = (p) => (cleanText(p.name || '?').trim()[0] || '?').toUpperCase();
  let x;
  let title;
  if (total <= 1) {
    portrait(ctx, faces[0], 180, 288, 96, accent, { letter: letter(people[0] || {}) });
    x = 322;
    title = cleanText(people[0]?.name || 'Alguien').toUpperCase() || 'ALGUIEN';
  } else {
    // Varias personas: fotos en fila, de derecha a izquierda para que la primera quede encima
    for (let i = people.length - 1; i >= 0; i--) portrait(ctx, faces[i], 122 + i * 92, 212, 46, accent, { letter: letter(people[i]) });
    if (total > people.length) {
      ctx.font = '34px CastBlack';
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${total - people.length}`, 122 + people.length * 92 - 22, 214);
    }
    x = 70;
    title = `${total} PERSONAS`;
  }
  const maxW = 752 - x;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const t = layoutTitle(ctx, title, maxW, { one: total > 1 ? 88 : 84, two: 56, min: 30 });
  const single = total <= 1;
  const blockTop = single ? 288 - (t.lines.length * t.size) / 2 - 18 : 320;
  kicker(ctx, (single ? verb : many).toUpperCase(), x, blockTop, accent, maxW - 24, 25);
  bigTitle(ctx, t.lines, x - 2, blockTop + 18 + t.size * 0.86, t.size, accent);

  // Abajo: canal (o canales) y cuánta gente hay ahora
  const channel = cleanText(opts.channel || '').replace(/^[\s·・|│┃–—\-:.]+/, '').trim() || (opts.kind === 'mix' || total > 1 ? 'Varios canales' : 'Canal de voz');
  const y = 440;
  let size = 26;
  const room = opts.count ? 480 : 680;
  ctx.font = `${size}px CastBlack`;
  while (ctx.measureText(channel).width > room - 104 && size > 20) { size -= 1; ctx.font = `${size}px CastBlack`; }
  let name = channel;
  while (ctx.measureText(name).width > room - 104 && name.length > 4) name = `${name.slice(0, -2).trimEnd()}…`;
  const w = Math.round(ctx.measureText(name).width + 104);
  ctx.save();
  roundRect(ctx, 70, y, w, 62, 31);
  ctx.fillStyle = 'rgba(8,9,14,0.72)';
  ctx.fill();
  ctx.fillStyle = rgba(accent, 0.16);
  ctx.fill();
  ctx.strokeStyle = rgba(accent, 0.8);
  ctx.lineWidth = 2;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.restore();
  soundBars(ctx, 96, y + 31, 4, 36, accent, 5);
  ctx.save();
  ctx.font = `${size}px CastBlack`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(name, 154, y + 33);
  ctx.restore();
  if (opts.count) chip(ctx, 70 + w + 14, y + 6, `${opts.count} ${opts.count === 1 ? 'conectado' : 'conectados'}`, { color: accent, size: 21, h: 50 });
  return canvas.toBuffer('image/jpeg', 90);
}

module.exports = { voiceBanner, stageLeft, tiles, kicker, asset, CARD, photoStage, portrait, brandRow, tintedStage, SCENES, scene, hero, backdrop, neonRing, drawHero, chip, chips, layoutTitle, bigTitle, wrap, spaced, hud, hazard, sceneBanner, mix, readable, isHex };
