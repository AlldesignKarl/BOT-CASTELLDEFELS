/**
 * Tarjetas de roleplay con el diseño de la PDA del servidor:
 *  - dniCard:    DNI (diseño "ESPAÑA · DOCUMENTO NACIONAL DE IDENTIDAD")
 *  - carnetCard: Permiso de conducción con círculo de puntos
 * Son documentos ficticios: siempre llevan la marca "<SERVIDOR> · DOCUMENTO DE ROL".
 */
const path = require('path');
const images = require('./images');

const { fetchImage, roundRect, drawCover, cleanText } = images;

let fontsReady = false;
function ensureFonts() {
  const lib = images.lib();
  if (!lib) return null;
  if (!fontsReady) {
    const dir = path.join(__dirname, '..', '..', '..', 'assets', 'fonts');
    lib.GlobalFonts.registerFromPath(path.join(dir, 'Arimo-400.ttf'), 'CardSans');
    lib.GlobalFonts.registerFromPath(path.join(dir, 'Arimo-700.ttf'), 'CardSansBold');
    lib.GlobalFonts.registerFromPath(path.join(dir, 'DancingScript-500.ttf'), 'CardSign');
    fontsReady = true;
  }
  return lib;
}

const fs = require('fs');

const LOCAL_LOGO = path.join(__dirname, '..', '..', '..', 'assets', 'logo.png');
let localLogoCache = { mtime: 0, img: null };

/** Carga el logo para la marca de agua: assets/logo.png o una URL configurada en el panel. */
async function loadWatermark(lib, url) {
  try {
    if (fs.existsSync(LOCAL_LOGO)) {
      const mtime = fs.statSync(LOCAL_LOGO).mtimeMs;
      if (localLogoCache.mtime !== mtime) localLogoCache = { mtime, img: await lib.loadImage(fs.readFileSync(LOCAL_LOGO)) };
      return localLogoCache.img;
    }
  } catch (err) {
    console.error('[marca de agua]', err?.message);
  }
  return url ? fetchImage(url) : null;
}

/** Dibuja el logo semitransparente como marca de agua. */
async function watermark(ctx, lib, url, cx, cy, size, alpha = 0.13) {
  const img = await loadWatermark(lib, url);
  if (!img) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.filter = 'saturate(60%)';
  const scale = size / Math.max(img.width, img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  ctx.filter = 'none';
  ctx.restore();
}

const W = 1224;
const H = 780;

// ───────────────────────── Elementos comunes ─────────────────────────
function text(ctx, str, x, y, { font, color = '#111', align = 'left', spacing = 0, maxWidth } = {}) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.letterSpacing = `${spacing}px`;
  const s = cleanText(str);
  if (maxWidth) {
    // reduce el tamaño si no cabe
    let size = parseInt(font, 10);
    const family = font.replace(/^\d+px\s*/, '');
    while (ctx.measureText(s).width > maxWidth && size > 10) {
      size -= 1;
      ctx.font = `${size}px ${family}`;
    }
  }
  ctx.fillText(s, x, y);
  ctx.letterSpacing = '0px';
}

function background(ctx, stops) {
  roundRect(ctx, 0, 0, W, H, 34);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, H * 0.6);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // brillo suave
  const r = ctx.createRadialGradient(W * 0.75, H * 0.2, 10, W * 0.75, H * 0.2, W * 0.6);
  r.addColorStop(0, 'rgba(255,255,255,0.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
}

function waves(ctx, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  for (let k = 0; k < 18; k++) {
    ctx.beginPath();
    const base = 40 + k * 44;
    for (let x = 0; x <= W; x += 8) {
      const y = base + Math.sin(x / 140 + k * 0.7) * 18 + Math.sin(x / 47 + k) * 4;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function star(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.42;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + rr * Math.cos(a);
    const y = cy + rr * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/** Bandera azul con estrellas y letras (ES / E) */
function flag(ctx, x, y, w, h, letters) {
  roundRect(ctx, x, y, w, h, 6);
  ctx.fillStyle = '#0B3D91';
  ctx.fill();
  ctx.fillStyle = '#FFCC00';
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rad = h * 0.34;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    star(ctx, cx + rad * Math.cos(a), cy + rad * Math.sin(a), h * 0.055);
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 4;
  text(ctx, letters, cx, cy + h * 0.17, { font: `${Math.round(h * 0.46)}px CardSansBold`, color: '#FFFFFF', align: 'center' });
  ctx.restore();
}

async function photo(ctx, url, x, y, w, h, { radius = 12, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = '#D9DCE1';
  ctx.fillRect(x, y, w, h);
  const img = await fetchImage(url);
  if (img) {
    ctx.filter = 'grayscale(100%) contrast(1.08)';
    drawCover(ctx, img, x, y, w, h);
    ctx.filter = 'none';
  } else {
    ctx.fillStyle = '#A3A9B3';
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h * 0.38, w * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h * 1.02, w * 0.42, h * 0.38, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

/** Mancha holográfica (arcoíris) */
function hologram(ctx, cx, cy, r) {
  ctx.save();
  ctx.globalAlpha = 0.45;
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, '#ff9ad5');
  g.addColorStop(0.35, '#fff59d');
  g.addColorStop(0.65, '#9df5d0');
  g.addColorStop(1, '#9ec5ff');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.75, r, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function microtext(ctx, str, y, color) {
  ctx.font = '12px CardSansBold';
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.letterSpacing = '2px';
  const unit = `${cleanText(str).toUpperCase()} · `;
  let line = '';
  while (ctx.measureText(line).width < W) line += unit;
  ctx.fillText(line, 0, y);
  ctx.letterSpacing = '0px';
}

function stamp(ctx, status) {
  if (!status || status === 'valido') return;
  ctx.save();
  ctx.translate(W / 2 + 150, H / 2 + 30);
  ctx.rotate(-0.22);
  ctx.strokeStyle = 'rgba(220, 38, 38, 0.85)';
  ctx.fillStyle = 'rgba(220, 38, 38, 0.85)';
  ctx.lineWidth = 9;
  const st = cleanText(status).toUpperCase();
  ctx.font = '78px CardSansBold';
  const sw = ctx.measureText(st).width + 70;
  roundRect(ctx, -sw / 2, -66, sw, 118, 18);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillText(st, 0, 24);
  ctx.restore();
}

function signature(ctx, str, x, y, maxWidth) {
  ctx.save();
  text(ctx, str, x, y, { font: '48px CardSign', color: '#2B3A78', maxWidth });
  ctx.restore();
}

/** Fecha "aaaa-mm-dd" o "dd/mm/aaaa" -> "DD MM AAAA" */
function spacedDate(d) {
  const s = String(d || '');
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]} ${m[2]} ${m[1]}`;
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  return s;
}

// ───────────────────────── DNI ─────────────────────────
/**
 * d: { watermarkUrl, serverName, number, surname1, surname2, name, sex, nationality, birth, support, expiry, can, signature, photoUrl, status }
 */
async function dniCard(d) {
  const lib = ensureFonts();
  if (!lib) return null;
  const canvas = lib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  background(ctx, [[0, '#F7DDEA'], [0.35, '#F4F1D9'], [0.65, '#DCEFE6'], [1, '#D6E6F7']]);
  waves(ctx, 'rgba(90, 100, 130, 0.10)');
  await watermark(ctx, lib, d.watermarkUrl, 860, 400, 520);

  // Cabecera
  flag(ctx, 30, 36, 108, 72, 'ES');
  text(ctx, 'ESPAÑA', 162, 88, { font: '54px CardSansBold', color: '#1E2648', spacing: 9 });
  text(ctx, 'DOCUMENTO NACIONAL DE IDENTIDAD', 164, 122, { font: '22px CardSansBold', color: '#2A3352', spacing: 1 });
  text(ctx, 'IDENTITY CARD', 164, 146, { font: '17px CardSans', color: '#4A5270', spacing: 1 });

  text(ctx, 'DNI', 1176, 56, { font: '18px CardSansBold', color: '#2A3352', align: 'right', spacing: 1 });
  text(ctx, d.number, 1176, 120, { font: '58px CardSansBold', color: '#14161F', align: 'right', spacing: 3, maxWidth: 420 });

  // Foto + holograma
  await photo(ctx, d.photoUrl, 32, 166, 314, 396, { radius: 14 });
  hologram(ctx, 300, 480, 60);

  // Campos
  const L = { font: '18px CardSansBold', color: '#2F3A5E', spacing: 0.5 };
  const V = { font: '32px CardSansBold', color: '#101218', spacing: 1, maxWidth: 520 };
  text(ctx, 'APELLIDOS / SURNAMES', 384, 182, L);
  text(ctx, (d.surname1 || '').toUpperCase(), 384, 218, V);
  if (d.surname2) text(ctx, d.surname2.toUpperCase(), 384, 254, V);
  text(ctx, 'NOMBRE / NAME', 384, 308, L);
  text(ctx, (d.name || '').toUpperCase(), 384, 344, V);
  text(ctx, 'SEXO / SEX', 384, 390, L);
  text(ctx, (d.sex || '').toUpperCase(), 384, 426, { ...V, maxWidth: 160 });
  text(ctx, 'NACIONALIDAD / NATIONALITY', 574, 390, L);
  text(ctx, (d.nationality || '').toUpperCase(), 574, 426, { ...V, maxWidth: 300 });
  text(ctx, 'FECHA DE NACIMIENTO / DATE OF BIRTH', 384, 470, L);
  text(ctx, spacedDate(d.birth), 384, 506, V);
  text(ctx, 'NUM SOPORT / DOC. Nº', 384, 548, L);
  text(ctx, d.support, 384, 584, { ...V, maxWidth: 300 });
  text(ctx, 'VALIDEZ / EXPIRY', 700, 548, L);
  text(ctx, spacedDate(d.expiry), 700, 584, { ...V, maxWidth: 300 });

  // Mini foto fantasma
  await photo(ctx, d.photoUrl, 1058, 520, 116, 138, { radius: 8, alpha: 0.55 });

  // Firma
  signature(ctx, d.signature, 50, 660, 300);

  // CAN
  text(ctx, 'CAN', 1028, 726, { font: '19px CardSansBold', color: '#2A3352', align: 'right' });
  text(ctx, d.can, 1176, 728, { font: '34px CardSansBold', color: '#14161F', align: 'right', spacing: 2 });

  // Pie (marca de documento de rol)
  text(ctx, `${d.serverName} · DOCUMENTO DE ROL`.toUpperCase(), W / 2, 744, { font: '16px CardSansBold', color: 'rgba(60, 66, 90, 0.55)', align: 'center', spacing: 3 });
  microtext(ctx, d.serverName, 770, 'rgba(60, 66, 90, 0.35)');

  stamp(ctx, d.status);
  return canvas.toBuffer('image/png');
}

// ───────────────────────── PERMISO DE CONDUCCIÓN ─────────────────────────
/**
 * d: { watermarkUrl, serverName, city, surnames, name, birth, issued, expiry, authority, number, categories: [], points, maxPoints, signature, photoUrl, status }
 */
async function carnetCard(d) {
  const lib = ensureFonts();
  if (!lib) return null;
  const canvas = lib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const MAROON = '#7A1E3E';

  background(ctx, [[0, '#F6D3DF'], [0.45, '#EFE0EC'], [1, '#D9E2F3']]);
  waves(ctx, 'rgba(120, 70, 110, 0.10)');
  await watermark(ctx, lib, d.watermarkUrl, 800, 440, 500);

  // Cabecera
  flag(ctx, 38, 56, 106, 76, 'E');
  text(ctx, 'PERMISO DE CONDUCCIÓN', 178, 92, { font: '54px CardSansBold', color: MAROON, spacing: 6, maxWidth: 1010 });
  text(ctx, 'REINO DE ESPAÑA', 180, 130, { font: '26px CardSansBold', color: '#2A2440', spacing: 4 });
  text(ctx, `DRIVING LICENCE · ${d.serverName}`.toUpperCase(), 180, 154, { font: '16px CardSansBold', color: 'rgba(60,50,80,0.6)', spacing: 1 });

  // Foto
  await photo(ctx, d.photoUrl, 40, 180, 314, 404, { radius: 14 });
  hologram(ctx, 310, 520, 50);

  // Firma (campo 7)
  text(ctx, '7.', 44, 650, { font: '22px CardSansBold', color: MAROON });
  signature(ctx, d.signature, 80, 656, 280);

  // Campos numerados
  const N = { font: '21px CardSansBold', color: MAROON };
  const V = { font: '31px CardSansBold', color: '#14121C', spacing: 2, maxWidth: 560 };
  const rows = [
    ['1.', (d.surnames || '').toUpperCase(), 216],
    ['2.', (d.name || '').toUpperCase(), 268],
    ['3.', `${spacedDate(d.birth)} · ${(d.city || '').toUpperCase()}`, 324],
    ['4a.', spacedDate(d.issued), 378],
    ['4b.', spacedDate(d.expiry), 430],
    ['5.', d.number, 486],
  ];
  for (const [n, v, y] of rows) {
    text(ctx, n, 392, y, N);
    text(ctx, v, 452, y, V);
  }
  text(ctx, '4c.', 676, 378, N);
  text(ctx, (d.authority || 'DGT').toUpperCase(), 736, 378, { ...V, maxWidth: 220 });

  // 9. Categorías (la última resaltada)
  text(ctx, '9.', 392, 546, N);
  ctx.letterSpacing = '2px';
  let x = 452;
  const cats = (d.categories || []).map((c) => cleanText(c).toUpperCase());
  cats.forEach((c, i) => {
    ctx.font = '31px CardSansBold';
    ctx.fillStyle = i === cats.length - 1 && cats.length > 1 ? MAROON : '#14121C';
    ctx.textAlign = 'left';
    if (x + ctx.measureText(c).width > 1000) return;
    ctx.fillText(c, x, 546);
    x += ctx.measureText(c).width + 22;
  });
  ctx.letterSpacing = '0px';

  // Círculo de puntos
  const pts = Number(d.points) || 0;
  const ring = pts >= 8 ? '#16A34A' : pts >= 4 ? '#D97706' : '#DC2626';
  const cx = 1084;
  const cy = 300;
  const r = 96;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 14;
  const pg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  pg.addColorStop(0, '#FFFFFF');
  pg.addColorStop(0.5, '#EFFAF3');
  pg.addColorStop(1, '#E3ECFA');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 7;
  ctx.strokeStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, String(pts), cx, cy + 26, { font: '96px CardSansBold', color: ring, align: 'center', maxWidth: 150 });
  text(ctx, 'PUNTOS', cx, cy + 58, { font: '18px CardSansBold', color: '#2A2440', align: 'center', spacing: 3 });

  // Microtexto inferior
  microtext(ctx, `Permiso de conducción · ${d.serverName}`, 752, 'rgba(90, 60, 90, 0.40)');

  stamp(ctx, d.status);
  return canvas.toBuffer('image/png');
}

module.exports = { dniCard, carnetCard, spacedDate };
