/**
 * Generación de imágenes: tarjetas de bienvenida, captchas y documentos de roleplay.
 * Si @napi-rs/canvas no está disponible, todas las funciones devuelven null
 * y el bot usa embeds normales.
 */
const path = require('path');
const crypto = require('crypto');

let canvasLib = null;
try {
  canvasLib = require('@napi-rs/canvas');
  const fontsDir = path.join(__dirname, '..', '..', '..', 'assets', 'fonts');
  const { GlobalFonts } = canvasLib;
  GlobalFonts.registerFromPath(path.join(fontsDir, 'Montserrat-400.ttf'), 'CastRegular');
  GlobalFonts.registerFromPath(path.join(fontsDir, 'Montserrat-600.ttf'), 'CastSemi');
  GlobalFonts.registerFromPath(path.join(fontsDir, 'Montserrat-700.ttf'), 'CastBold');
  GlobalFonts.registerFromPath(path.join(fontsDir, 'Montserrat-800.ttf'), 'CastBlack');
  GlobalFonts.registerFromPath(path.join(fontsDir, 'RobotoMono-500.ttf'), 'CastMono');
  GlobalFonts.registerFromPath(path.join(fontsDir, 'DancingScript-500.ttf'), 'CastScript');
} catch (err) {
  console.warn('[imagenes] No se pudo cargar @napi-rs/canvas. Se usarán embeds sin imagen generada.', err?.message || '');
  canvasLib = null;
}

const available = () => !!canvasLib;

/**
 * ¿Es una dirección de internet normal? Evita que una URL del panel apunte a direcciones internas
 * (localhost, red privada, metadatos del servidor…).
 */
function privateIp(ip) {
  const v = String(ip).toLowerCase().replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v)) {
    const [a, b] = v.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}
async function publicUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return false; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return false;
  if (process.env.IMAGE_FETCH_ALLOW_PRIVATE === '1') return true; // solo para pruebas locales
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) return false;
  try {
    const addrs = await require('dns').promises.lookup(host, { all: true });
    return addrs.length > 0 && !addrs.some((x) => privateIp(x.address));
  } catch {
    return false;
  }
}

async function fetchImage(url) {
  if (!canvasLib || !url) return null;
  try {
    // Se siguen como mucho 3 redirecciones, comprobando cada destino
    let res = null;
    let target = String(url);
    for (let hop = 0; hop < 4; hop++) {
      if (!(await publicUrl(target))) return null;
      res = await fetch(target, { signal: AbortSignal.timeout(8000), redirect: 'manual' });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!loc) break;
      target = new URL(loc, target).toString();
      res = null;
    }
    if (!res || !res.ok) return null;
    const len = Number(res.headers.get('content-length') || 0);
    if (len > 8 * 1024 * 1024) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 8 * 1024 * 1024) return null;
    return await canvasLib.loadImage(buf);
  } catch {
    return null;
  }
}

function hexToRgb(hex) {
  const h = String(hex || '#5865F2').replace('#', '');
  const n = parseInt(h.length === 6 ? h : '5865F2', 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const f = (c) => Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

function rgba(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Ajusta el tamaño de fuente para que el texto quepa en maxWidth. */
function fitText(ctx, text, family, size, maxWidth, minSize = 12) {
  let s = size;
  ctx.font = `${s}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 1;
    ctx.font = `${s}px ${family}`;
  }
  return s;
}

function cleanText(t) {
  // Quita emojis y caracteres que las fuentes no pueden dibujar
  return String(t ?? '').replace(/[\p{Extended_Pictographic}‍️]/gu, '').replace(/\s+/g, ' ').trim();
}

// ───────────────────────── BIENVENIDA / DESPEDIDA ─────────────────────────
async function welcomeCard({ avatarUrl, title, name, subtitle, background, accent = '#5865F2' }) {
  if (!canvasLib) return null;
  const { createCanvas } = canvasLib;
  const W = 1100;
  const H = 500;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const bg = await fetchImage(background);
  if (bg) {
    drawCover(ctx, bg, 0, 0, W, H);
    ctx.fillStyle = 'rgba(8, 10, 20, 0.55)';
    ctx.fillRect(0, 0, W, H);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, shade(accent, -0.55));
    g.addColorStop(0.55, '#0f172a');
    g.addColorStop(1, shade(accent, -0.35));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Círculos decorativos
    for (const [cx, cy, r, a] of [[90, 80, 220, 0.18], [1020, 440, 260, 0.16], [980, 60, 120, 0.1], [140, 470, 140, 0.1]]) {
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, rgba(accent, a * 2));
      rg.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Líneas diagonales sutiles
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 2;
    for (let i = -H; i < W; i += 28) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + H, H);
      ctx.stroke();
    }
  }

  // Marco interior
  roundRect(ctx, 22, 22, W - 44, H - 44, 28);
  ctx.strokeStyle = rgba(accent, 0.75);
  ctx.lineWidth = 3;
  ctx.stroke();

  // Avatar
  const cx = W / 2;
  const cy = 170;
  const r = 102;
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.9);
  ctx.shadowBlur = 40;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  const avatar = await fetchImage(avatarUrl);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (avatar) ctx.drawImage(avatar, cx - r, cy - r, r * 2, r * 2);
  else {
    ctx.fillStyle = shade(accent, -0.2);
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = '#fff';
    ctx.font = '96px CastBlack';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanText(name).charAt(0).toUpperCase() || '?', cx, cy + 4);
  }
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;

  const t = cleanText(title).toUpperCase();
  fitText(ctx, t, 'CastBlack', 60, W - 140, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(t, cx, 350);

  const n = cleanText(name);
  fitText(ctx, n, 'CastBold', 38, W - 180, 18);
  ctx.fillStyle = shade(accent, 0.55);
  ctx.fillText(n, cx, 402);

  const s = cleanText(subtitle);
  fitText(ctx, s, 'CastSemi', 24, W - 200, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.fillText(s, cx, 446);
  ctx.shadowBlur = 0;

  return canvas.toBuffer('image/png');
}

// ───────────────────────── CAPTCHA ─────────────────────────
const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(len = 6) {
  let out = '';
  for (let i = 0; i < len; i++) out += CAPTCHA_CHARS[crypto.randomInt(CAPTCHA_CHARS.length)];
  return out;
}

function captchaImage(code) {
  if (!canvasLib) return null;
  const { createCanvas } = canvasLib;
  const W = 420;
  const H = 150;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rnd = (a, b) => a + Math.random() * (b - a);

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#e0e7ff');
  g.addColorStop(1, '#fce7f3');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Ruido de fondo
  for (let i = 0; i < 350; i++) {
    ctx.fillStyle = `hsla(${rnd(0, 360)}, 60%, 50%, ${rnd(0.1, 0.35)})`;
    ctx.beginPath();
    ctx.arc(rnd(0, W), rnd(0, H), rnd(0.5, 2.5), 0, Math.PI * 2);
    ctx.fill();
  }
  // Curvas de interferencia
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = `hsla(${rnd(0, 360)}, 70%, 40%, ${rnd(0.35, 0.6)})`;
    ctx.lineWidth = rnd(1.5, 3.5);
    ctx.beginPath();
    ctx.moveTo(rnd(-20, 40), rnd(0, H));
    ctx.bezierCurveTo(rnd(60, 180), rnd(-40, H + 40), rnd(220, 360), rnd(-40, H + 40), rnd(380, W + 20), rnd(0, H));
    ctx.stroke();
  }
  // Caracteres
  const step = (W - 60) / code.length;
  for (let i = 0; i < code.length; i++) {
    ctx.save();
    const x = 40 + i * step + rnd(-4, 4);
    const y = H / 2 + rnd(-12, 12);
    ctx.translate(x, y);
    ctx.rotate(rnd(-0.45, 0.45));
    ctx.font = `${Math.round(rnd(52, 66))}px ${Math.random() > 0.5 ? 'CastBlack' : 'CastBold'}`;
    ctx.fillStyle = `hsl(${rnd(200, 340)}, 65%, ${rnd(22, 38)}%)`;
    ctx.textBaseline = 'middle';
    ctx.fillText(code[i], 0, 0);
    ctx.restore();
  }
  // Línea que tacha
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(10, rnd(50, 100));
  for (let x = 10; x < W; x += 20) ctx.lineTo(x, H / 2 + Math.sin(x / 25) * 18 + rnd(-5, 5));
  ctx.stroke();

  return canvas.toBuffer('image/png');
}

// ───────────────────────── DOCUMENTOS ─────────────────────────
const THEMES = {
  dni: { bg1: '#EEF4FC', bg2: '#C9DCF3', text: '#0F172A', label: '#475569', band: 'rgba(15, 23, 42, 0.06)' },
  carnet: { bg1: '#FDF2F8', bg2: '#F5C8DF', text: '#1F0A14', label: '#6B2142', band: 'rgba(80, 7, 36, 0.07)', accent: '#BE185D' },
  armas: { bg1: '#EEF2EE', bg2: '#C7D3C7', text: '#0B1A10', label: '#36503C', band: 'rgba(5, 46, 22, 0.07)', accent: '#166534' },
};

/**
 * Dibuja una tarjeta de documento.
 * opts: { kind, accent, title, subtitle, issuer, photoUrl, fields: [{label, value, wide}], number, badge, mrz: [l1, l2], status }
 */
async function documentCard(opts) {
  if (!canvasLib) return null;
  const { createCanvas } = canvasLib;
  const theme = THEMES[opts.kind] || THEMES.dni;
  const accent = theme.accent && opts.kind !== 'dni' ? theme.accent : (opts.accent || '#1D4ED8');
  const W = 1012;
  const H = 638;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Fondo de la tarjeta
  roundRect(ctx, 0, 0, W, H, 36);
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, theme.bg1);
  g.addColorStop(1, theme.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Patrón de seguridad (guilloché)
  ctx.strokeStyle = rgba(accent, 0.07);
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 26; k++) {
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.02) {
      const rr = 150 + 40 * Math.sin(a * 6 + k * 0.4) + k * 9;
      const x = 760 + rr * Math.cos(a);
      const y = 380 + rr * 0.62 * Math.sin(a);
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = -H; i < W; i += 14) {
    ctx.strokeStyle = rgba(accent, 0.025);
    ctx.beginPath();
    ctx.moveTo(i, H);
    ctx.lineTo(i + H, 0);
    ctx.stroke();
  }

  // Cabecera
  const hg = ctx.createLinearGradient(0, 0, W, 0);
  hg.addColorStop(0, shade(accent, -0.25));
  hg.addColorStop(1, shade(accent, 0.1));
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, W, 112);
  ctx.fillStyle = rgba('#FFFFFF', 0.12);
  ctx.fillRect(0, 112, W, 5);

  // Emblema
  ctx.beginPath();
  ctx.arc(70, 56, 36, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke();
  const initials = cleanText(opts.emblem || opts.issuer || 'RP').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase() || 'RP';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitText(ctx, initials, 'CastBlack', 26, 56, 12);
  ctx.fillText(initials, 70, 58);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  fitText(ctx, cleanText(opts.title).toUpperCase(), 'CastBlack', 34, 600, 18);
  ctx.fillText(cleanText(opts.title).toUpperCase(), 124, 55);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  fitText(ctx, cleanText(opts.subtitle).toUpperCase(), 'CastSemi', 17, 600, 10);
  ctx.fillText(cleanText(opts.subtitle).toUpperCase(), 126, 86);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  fitText(ctx, cleanText(opts.issuer).toUpperCase(), 'CastBold', 15, 250, 9);
  ctx.fillText(cleanText(opts.issuer).toUpperCase(), W - 36, 50);
  ctx.font = '15px CastMono';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(`Nº ${cleanText(opts.number)}`, W - 36, 80);

  // Foto
  const px = 40;
  const py = 145;
  const pw = 250;
  const ph = 310;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 18;
  roundRect(ctx, px - 6, py - 6, pw + 12, ph + 12, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 16);
  ctx.clip();
  const photo = await fetchImage(opts.photoUrl);
  if (photo) drawCover(ctx, photo, px, py, pw, ph);
  else {
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(px + pw / 2, py + 120, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(px + pw / 2, py + ph + 20, 115, 125, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();

  // Firma
  ctx.strokeStyle = rgba(theme.text, 0.35);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px + 10, 505);
  ctx.lineTo(px + pw - 10, 505);
  ctx.stroke();
  ctx.fillStyle = theme.label;
  ctx.font = '13px CastSemi';
  ctx.textAlign = 'center';
  ctx.fillText('FIRMA DEL TITULAR', px + pw / 2, 524);
  ctx.fillStyle = rgba(accent, 0.9);
  const sig = cleanText(opts.signature || '');
  fitText(ctx, sig, 'CastBold', 28, pw - 20, 12);
  ctx.save();
  ctx.translate(px + pw / 2, 495);
  ctx.transform(1, 0, -0.25, 1, 0, 0);
  ctx.fillText(sig, 0, 0);
  ctx.restore();

  // Campos
  ctx.textAlign = 'left';
  const colX = [330, 670];
  let y = 168;
  let col = 0;
  for (const f of opts.fields || []) {
    const x = f.wide ? colX[0] : colX[col];
    const maxW = f.wide ? 640 : 310;
    ctx.fillStyle = theme.label;
    ctx.font = '14px CastBold';
    ctx.fillText(cleanText(f.label).toUpperCase(), x, y);
    ctx.fillStyle = theme.text;
    const val = cleanText(f.value) || '—';
    fitText(ctx, val, f.mono ? 'CastMono' : 'CastBold', f.big ? 30 : 25, maxW, 12);
    ctx.fillText(val, x, y + 32);
    if (f.wide || col === 1) {
      col = 0;
      y += 74;
    } else col = 1;
  }

  // Insignia (categorías, puntos...)
  if (opts.badge) {
    const text = cleanText(opts.badge).toUpperCase();
    ctx.font = '22px CastBlack';
    const bw = Math.min(360, ctx.measureText(text).width + 40);
    roundRect(ctx, W - 40 - bw, 145, bw, 44, 22);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    fitText(ctx, text, 'CastBlack', 22, bw - 24, 10);
    ctx.fillText(text, W - 40 - bw / 2, 175);
    ctx.textAlign = 'left';
  }

  // Banda inferior tipo MRZ
  ctx.fillStyle = theme.band;
  ctx.fillRect(0, 548, W, 90);
  ctx.fillStyle = rgba(theme.text, 0.78);
  ctx.font = '23px CastMono';
  (opts.mrz || []).slice(0, 2).forEach((line, i) => ctx.fillText(String(line).slice(0, 44), 330, 578 + i * 30));
  ctx.fillStyle = theme.label;
  ctx.font = '12px CastSemi';
  ctx.save();
  ctx.translate(26, 628);
  ctx.fillText('DOCUMENTO FICTICIO · SOLO VÁLIDO DENTRO DEL ROLEPLAY', 0, 0);
  ctx.restore();

  // Sello de estado
  if (opts.status && opts.status !== 'valido') {
    ctx.save();
    ctx.translate(W / 2 + 120, H / 2 + 20);
    ctx.rotate(-0.25);
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.85)';
    ctx.fillStyle = 'rgba(220, 38, 38, 0.85)';
    ctx.lineWidth = 8;
    const st = cleanText(opts.status).toUpperCase();
    ctx.font = '64px CastBlack';
    const sw = ctx.measureText(st).width + 60;
    roundRect(ctx, -sw / 2, -55, sw, 100, 16);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillText(st, 0, 20);
    ctx.restore();
  }

  ctx.restore();
  // Borde
  roundRect(ctx, 1.5, 1.5, W - 3, H - 3, 35);
  ctx.strokeStyle = rgba(accent, 0.45);
  ctx.lineWidth = 3;
  ctx.stroke();

  return canvas.toBuffer('image/png');
}

module.exports = {
  _publicUrl: publicUrl,
  available, welcomeCard, captchaImage, randomCode, documentCard,
  // utilidades compartidas con rpCards.js
  lib: () => canvasLib, fetchImage, roundRect, drawCover, fitText, cleanText, rgba, shade,
};
