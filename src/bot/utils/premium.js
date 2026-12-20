/**
 * Diseño «premium» de lo que el bot publica en Discord:
 *  - Tarjeta de bienvenida / despedida.
 *  - Cabeceras (banners) para los paneles: verificación, normativa, tickets, estado del servidor...
 * Todo se dibuja con @napi-rs/canvas. Si no está disponible, se devuelve null y el bot usa el embed sin imagen.
 */
const { AttachmentBuilder } = require('discord.js');
const {
  lib, fetchImage, roundRect, drawCover, fitText, cleanText, rgba,
} = require('./images');

const BRAND = { orange: '#FF6A1F', amber: '#FFB020', sea: '#38BDF8' };

// ───────────────────────── Piezas comunes ─────────────────────────
/** Fondo negro con brillos de color, rejilla fina y viñeta. */
function premiumBackground(ctx, W, H, accent, second = BRAND.sea) {
  ctx.fillStyle = '#060608';
  ctx.fillRect(0, 0, W, H);
  for (const [cx, cy, r, col, a] of [[W * 0.08, -H * 0.15, W * 0.55, accent, 0.42], [W * 0.98, H * 1.1, W * 0.5, second, 0.3], [W * 0.62, H * 0.1, W * 0.28, accent, 0.12]]) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rgba(col, a));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // Rejilla que se desvanece hacia la izquierda
  const grid = ctx.createLinearGradient(0, 0, W, 0);
  grid.addColorStop(0, 'rgba(255,255,255,0)');
  grid.addColorStop(1, 'rgba(255,255,255,0.045)');
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 34) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 34) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke(); }
  // Haz de luz diagonal
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const beam = ctx.createLinearGradient(W * 0.35, 0, W * 0.65, H);
  beam.addColorStop(0, 'rgba(255,255,255,0)');
  beam.addColorStop(0.5, 'rgba(255,255,255,0.035)');
  beam.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = beam;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // Viñeta
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

/** Línea de degradado de marca (naranja → ámbar → azul). */
function brandLine(ctx, x, y, w, h = 4) {
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, BRAND.orange);
  g.addColorStop(0.45, BRAND.amber);
  g.addColorStop(1, BRAND.sea);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
}

/** Texto con degradado de marca. */
function gradientText(ctx, text, x, y, width) {
  const g = ctx.createLinearGradient(x, 0, x + Math.max(width, 1), 0);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(0.55, '#FFE3C7');
  g.addColorStop(1, '#BDE9FF');
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
}

/** Pastilla redondeada con texto. */
function pill(ctx, x, y, text, { color = '#FFFFFF', bg = 'rgba(255,255,255,0.08)', border = 'rgba(255,255,255,0.16)', size = 22, dot = null } = {}) {
  ctx.font = `${size}px CastBold`;
  const tw = ctx.measureText(text).width;
  const padX = 18;
  const dotW = dot ? 20 : 0;
  const w = tw + padX * 2 + dotW;
  const h = size + 22;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (dot) {
    ctx.save();
    ctx.shadowColor = dot;
    ctx.shadowBlur = 12;
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(x + padX + 5, y + h / 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX + dotW, y + h / 2 + 1);
  return w;
}

/** Icono del servidor (o monograma) en un cuadrado redondeado con brillo. */
async function serverBadge(ctx, x, y, size, { iconUrl, name, accent }) {
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.75);
  ctx.shadowBlur = 34;
  roundRect(ctx, x, y, size, size, size * 0.26);
  const g = ctx.createLinearGradient(x, y, x + size, y + size);
  g.addColorStop(0, BRAND.orange);
  g.addColorStop(0.5, BRAND.amber);
  g.addColorStop(1, BRAND.sea);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  const inset = Math.max(4, size * 0.045);
  const img = await fetchImage(iconUrl);
  ctx.save();
  roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, size * 0.22);
  ctx.clip();
  if (img) drawCover(ctx, img, x + inset, y + inset, size - inset * 2, size - inset * 2);
  else {
    ctx.fillStyle = '#0B0B0F';
    ctx.fillRect(x, y, size, size);
    const initials = cleanText(name).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'RP';
    ctx.font = `${Math.round(size * 0.36)}px CastBlack`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const iw = ctx.measureText(initials).width;
    gradientText(ctx, initials, x + (size - iw) / 2, y + size / 2 + 2, iw);
  }
  ctx.restore();
}

/** Iconos vectoriales grandes para la parte derecha de las cabeceras. */
function drawGlyph(ctx, kind, cx, cy, s, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.07;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = (pts) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px * s, py * s) : ctx.moveTo(px * s, py * s))); };
  switch (kind) {
    case 'verify': // escudo con check
      ctx.beginPath();
      ctx.moveTo(0, -0.5 * s);
      ctx.bezierCurveTo(0.22 * s, -0.38 * s, 0.38 * s, -0.36 * s, 0.42 * s, -0.34 * s);
      ctx.bezierCurveTo(0.44 * s, 0.05 * s, 0.32 * s, 0.34 * s, 0, 0.52 * s);
      ctx.bezierCurveTo(-0.32 * s, 0.34 * s, -0.44 * s, 0.05 * s, -0.42 * s, -0.34 * s);
      ctx.bezierCurveTo(-0.38 * s, -0.36 * s, -0.22 * s, -0.38 * s, 0, -0.5 * s);
      ctx.stroke();
      path([[-0.17, 0.02], [-0.04, 0.15], [0.2, -0.12]]);
      ctx.stroke();
      break;
    case 'rules': // documento con líneas
      roundRect(ctx, -0.34 * s, -0.46 * s, 0.68 * s, 0.92 * s, 0.08 * s);
      ctx.stroke();
      for (const y of [-0.22, -0.04, 0.14]) { path([[-0.18, y], [0.18, y]]); ctx.stroke(); }
      path([[-0.18, 0.3], [0.04, 0.3]]); ctx.stroke();
      break;
    case 'tickets': // ticket con muescas
      ctx.beginPath();
      ctx.moveTo(-0.5 * s, -0.28 * s);
      ctx.lineTo(0.5 * s, -0.28 * s);
      ctx.lineTo(0.5 * s, -0.08 * s);
      ctx.arc(0.5 * s, 0, 0.08 * s, -Math.PI / 2, Math.PI / 2, true);
      ctx.lineTo(0.5 * s, 0.28 * s);
      ctx.lineTo(-0.5 * s, 0.28 * s);
      ctx.lineTo(-0.5 * s, 0.08 * s);
      ctx.arc(-0.5 * s, 0, 0.08 * s, Math.PI / 2, -Math.PI / 2, true);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([0.06 * s, 0.07 * s]);
      path([[0.18, -0.22], [0.18, 0.22]]); ctx.stroke();
      ctx.setLineDash([]);
      break;
    case 'open': // botón de encendido
    case 'closed':
    case 'restart':
    case 'maintenance':
      ctx.beginPath();
      ctx.arc(0, 0.04 * s, 0.38 * s, -Math.PI * 0.32, Math.PI * 1.32);
      ctx.stroke();
      path([[0, -0.5], [0, -0.04]]); ctx.stroke();
      break;
    case 'vote': // urna
      roundRect(ctx, -0.42 * s, -0.08 * s, 0.84 * s, 0.52 * s, 0.07 * s);
      ctx.stroke();
      path([[-0.2, -0.08], [-0.2, -0.46], [0.2, -0.46], [0.2, -0.08]]); ctx.stroke();
      path([[-0.12, -0.26], [-0.02, -0.16], [0.12, -0.34]]); ctx.stroke();
      break;
    case 'sanctions': // martillo de juez
      ctx.rotate(-0.6);
      roundRect(ctx, -0.32 * s, -0.42 * s, 0.64 * s, 0.24 * s, 0.05 * s); ctx.stroke();
      path([[0, -0.18], [0, 0.42]]); ctx.stroke();
      ctx.rotate(0.6);
      path([[-0.44, 0.48], [0.1, 0.48]]); ctx.stroke();
      break;
    case 'staff': // dos personas
    case 'donations':
      ctx.beginPath(); ctx.arc(-0.14 * s, -0.18 * s, 0.15 * s, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(-0.14 * s, 0.42 * s, 0.3 * s, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(0.22 * s, -0.08 * s, 0.12 * s, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0.26 * s, 0.42 * s, 0.24 * s, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      break;
    case 'schedule': // reloj
      ctx.beginPath(); ctx.arc(0, 0, 0.44 * s, 0, Math.PI * 2); ctx.stroke();
      path([[0, -0.24], [0, 0], [0.18, 0.12]]); ctx.stroke();
      break;
    default: // estrella
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = (i % 2 ? 0.2 : 0.48) * s;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.stroke();
  }
  ctx.restore();
}

// ───────────────────────── Bienvenida / despedida ─────────────────────────
/** Texto con espaciado entre letras (canvas no lo trae en todas las versiones). */
function spacedText(ctx, text, x, y, spacing, align = 'left') {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i] + spacing; });
  ctx.textAlign = prev;
  return total;
}

/** Ajusta el tamaño y, si aun así no cabe, recorta con «…». Devuelve el texto final. */
function fitLine(ctx, text, font, size, maxW, min) {
  fitText(ctx, text, font, size, maxW, min);
  let t = text;
  while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -1);
  return t === text ? t : `${t.trimEnd().slice(0, -1)}…`;
}

/** Código de barras decorativo (siempre igual para el mismo texto). */
function barcode(ctx, x, y, w, h, seed, color) {
  let hsh = 2166136261;
  for (const ch of String(seed)) { hsh ^= ch.charCodeAt(0); hsh = Math.imul(hsh, 16777619) >>> 0; }
  const rnd = () => { hsh ^= hsh << 13; hsh >>>= 0; hsh ^= hsh >> 17; hsh ^= hsh << 5; hsh >>>= 0; return hsh / 4294967296; };
  ctx.fillStyle = color;
  let cx = x;
  while (cx < x + w) {
    const bw = 2 + Math.floor(rnd() * 4);
    if (rnd() > 0.32) ctx.fillRect(cx, y, Math.min(bw, x + w - cx), h);
    cx += bw + 2 + Math.floor(rnd() * 3);
  }
}

/** Fondo a partir de una foto difuminada (como el perfil de Discord). */
function photoBackdrop(ctx, img, W, H, accent, { gray = false } = {}) {
  ctx.fillStyle = '#060608';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.filter = `blur(46px) saturate(1.5)${gray ? ' grayscale(1)' : ''}`;
  drawCover(ctx, img, -80, -80, W + 160, H + 160);
  ctx.restore();
  ctx.fillStyle = 'rgba(6,6,8,0.55)';
  ctx.fillRect(0, 0, W, H);
  for (const [cx, cy, r, a] of [[W * 0.1, 0, W * 0.5, 0.32], [W, H, W * 0.45, 0.22]]) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rgba(accent, a));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

/**
 * Tarjeta de bienvenida o despedida con forma de «pase» premium (1280×520).
 * opts: { kind: 'welcome'|'goodbye', avatarUrl, title, name, subtitle, background, accent,
 *         serverName, serverIcon, memberCount, date, userId }
 */
async function memberCard(opts) {
  if (opts.style !== 'pase') return photoMemberCard(opts);
  const canvasLib = lib();
  if (!canvasLib) return null;
  const goodbye = opts.kind === 'goodbye';
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : (goodbye ? '#F43F5E' : BRAND.orange);
  const ringCols = goodbye ? ['#F43F5E', '#A855F7', '#6366F1', '#EC4899', '#F43F5E'] : [BRAND.orange, BRAND.amber, BRAND.sea, '#A855F7', BRAND.orange];
  const W = 1280;
  const H = 520;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const [bg, avatar] = await Promise.all([fetchImage(opts.background), fetchImage(opts.avatarUrl)]);
  if (bg) {
    drawCover(ctx, bg, 0, 0, W, H);
    const shadeG = ctx.createLinearGradient(0, 0, W, 0);
    shadeG.addColorStop(0, 'rgba(5,5,8,0.86)');
    shadeG.addColorStop(1, 'rgba(5,5,8,0.6)');
    ctx.fillStyle = shadeG;
    ctx.fillRect(0, 0, W, H);
  } else if (avatar) photoBackdrop(ctx, avatar, W, H, accent, { gray: goodbye });
  else premiumBackground(ctx, W, H, accent, goodbye ? '#6366F1' : BRAND.sea);

  // ── El pase (se dibuja aparte para poder recortar las muescas) ──
  const X0 = 30;
  const Y0 = 30;
  const PW = W - 60;
  const PH = H - 60;
  const SX = X0 + PW - 300; // línea de corte del resguardo
  const layer = canvasLib.createCanvas(W, H);
  const l = layer.getContext('2d');
  roundRect(l, X0, Y0, PW, PH, 30);
  const glass = l.createLinearGradient(X0, Y0, X0 + PW, Y0 + PH);
  glass.addColorStop(0, 'rgba(22,22,28,0.82)');
  glass.addColorStop(1, 'rgba(10,10,14,0.88)');
  l.fillStyle = glass;
  l.fill();
  // Resguardo con brillo holográfico
  l.save();
  roundRect(l, X0, Y0, PW, PH, 30);
  l.clip();
  const holo = l.createLinearGradient(SX, Y0, X0 + PW, Y0 + PH);
  holo.addColorStop(0, rgba(ringCols[0], 0.2));
  holo.addColorStop(0.35, rgba(ringCols[1], 0.12));
  holo.addColorStop(0.7, rgba(ringCols[2], 0.16));
  holo.addColorStop(1, rgba(ringCols[3], 0.2));
  l.fillStyle = holo;
  l.fillRect(SX, Y0, X0 + PW - SX, PH);
  l.beginPath();
  l.rect(SX, Y0, X0 + PW - SX, PH);
  l.clip();
  l.globalAlpha = 0.07;
  l.strokeStyle = '#FFFFFF';
  l.lineWidth = 10;
  for (let i = -PH; i < 320; i += 26) { l.beginPath(); l.moveTo(SX + i, Y0 + PH); l.lineTo(SX + i + PH, Y0); l.stroke(); }
  l.globalAlpha = 1;
  // Brillo superior
  const top = l.createLinearGradient(0, Y0, 0, Y0 + 140);
  top.addColorStop(0, 'rgba(255,255,255,0.07)');
  top.addColorStop(1, 'rgba(255,255,255,0)');
  l.fillStyle = top;
  l.fillRect(X0, Y0, PW, 140);
  l.restore();
  // Borde con degradado
  roundRect(l, X0 + 1, Y0 + 1, PW - 2, PH - 2, 29);
  const border = l.createLinearGradient(X0, Y0, X0 + PW, Y0 + PH);
  border.addColorStop(0, 'rgba(255,255,255,0.28)');
  border.addColorStop(0.5, rgba(accent, 0.55));
  border.addColorStop(1, 'rgba(255,255,255,0.12)');
  l.strokeStyle = border;
  l.lineWidth = 2;
  l.stroke();
  // Muescas y línea perforada
  l.globalCompositeOperation = 'destination-out';
  for (const ny of [Y0, Y0 + PH]) { l.beginPath(); l.arc(SX, ny, 24, 0, Math.PI * 2); l.fill(); }
  l.globalCompositeOperation = 'source-over';
  l.strokeStyle = 'rgba(255,255,255,0.22)';
  l.lineWidth = 2;
  l.beginPath(); l.arc(SX, Y0, 24, 0, Math.PI); l.stroke();
  l.beginPath(); l.arc(SX, Y0 + PH, 24, Math.PI, Math.PI * 2); l.stroke();
  l.setLineDash([3, 11]);
  l.lineCap = 'round';
  l.lineWidth = 4;
  l.strokeStyle = 'rgba(255,255,255,0.28)';
  l.beginPath(); l.moveTo(SX, Y0 + 40); l.lineTo(SX, Y0 + PH - 40); l.stroke();
  l.setLineDash([]);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 14;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // ── Cabecera: servidor + estado ──
  const mx = X0 + 40;
  await serverBadge(ctx, mx, Y0 + 32, 46, { iconUrl: opts.serverIcon, name: opts.serverName, accent });
  const sName = cleanText(opts.serverName || 'Servidor de rol').toUpperCase();
  fitText(ctx, sName, 'CastBlack', 22, 380, 13);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(sName, mx + 62, Y0 + 54);
  ctx.font = '14px CastBold';
  ctx.fillStyle = rgba(accent, 1);
  spacedText(ctx, goodbye ? 'PASE DE SALIDA' : 'PASE DE ACCESO', mx + 62, Y0 + 75, 3);
  const status = goodbye ? 'HA SALIDO' : 'NUEVO MIEMBRO';
  ctx.font = '16px CastBold';
  const stW = ctx.measureText(status).width + 18 * 2 + 22 + 2 * (status.length - 1);
  const stX = SX - 34 - stW;
  roundRect(ctx, stX, Y0 + 36, stW, 38, 19);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.save();
  ctx.shadowColor = goodbye ? '#94A3B8' : '#22C55E';
  ctx.shadowBlur = 12;
  ctx.fillStyle = goodbye ? '#94A3B8' : '#22C55E';
  ctx.beginPath(); ctx.arc(stX + 24, Y0 + 55, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  spacedText(ctx, status, stX + 40, Y0 + 61, 2);

  // ── Avatar con aro holográfico ──
  const ax = X0 + 170;
  const ay = Y0 + 262;
  const r = 104;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 2;
  ctx.setLineDash([2, 10]);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(ax, ay, r + 30, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.9);
  ctx.shadowBlur = 55;
  const ring = typeof ctx.createConicGradient === 'function' ? ctx.createConicGradient(-Math.PI / 2, ax, ay) : ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
  ringCols.forEach((c, i) => ring.addColorStop(i / (ringCols.length - 1), c));
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.arc(ax, ay, r + 11, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#08080B';
  ctx.beginPath(); ctx.arc(ax, ay, r + 4, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.clip();
  if (avatar) {
    if (goodbye) ctx.filter = 'grayscale(0.85)';
    ctx.drawImage(avatar, ax - r, ay - r, r * 2, r * 2);
    ctx.filter = 'none';
  } else {
    const ag = ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
    ag.addColorStop(0, '#20202A');
    ag.addColorStop(1, '#0B0B10');
    ctx.fillStyle = ag;
    ctx.fillRect(ax - r, ay - r, r * 2, r * 2);
    ctx.font = '96px CastBlack';
    const ch = cleanText(opts.name).charAt(0).toUpperCase() || '?';
    const cw = ctx.measureText(ch).width;
    ctx.textBaseline = 'middle';
    gradientText(ctx, ch, ax - cw / 2, ay + 4, cw);
    ctx.textBaseline = 'alphabetic';
  }
  // Reflejo de cristal sobre el avatar
  const gl = ctx.createLinearGradient(ax - r, ay - r, ax + r * 0.2, ay + r * 0.3);
  gl.addColorStop(0, 'rgba(255,255,255,0.18)');
  gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(ax - r, ay - r, r * 2, r * 2);
  ctx.restore();
  // Punto de estado
  const dx = ax + r * 0.71;
  const dy = ay + r * 0.71;
  ctx.fillStyle = '#08080B';
  ctx.beginPath(); ctx.arc(dx, dy, 22, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.shadowColor = goodbye ? '#94A3B8' : '#22C55E';
  ctx.shadowBlur = 18;
  ctx.fillStyle = goodbye ? '#64748B' : '#22C55E';
  ctx.beginPath(); ctx.arc(dx, dy, 14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // ── Textos ──
  const tx = X0 + 330;
  const maxW = SX - 40 - tx;
  const eyebrow = cleanText(opts.title).toUpperCase() || (goodbye ? 'HASTA PRONTO' : '¡BIENVENIDO/A!');
  const eyCol = goodbye ? '#FDA4AF' : '#FFB27A';
  ctx.fillStyle = eyCol;
  roundRect(ctx, tx, Y0 + 158, 30, 4, 2);
  ctx.fill();
  spacedText(ctx, fitLine(ctx, eyebrow, 'CastBlack', 24, maxW - 44 - eyebrow.length * 3, 14), tx + 42, Y0 + 168, 3);

  const name = fitLine(ctx, cleanText(opts.name) || 'Usuario', 'CastBlack', 86, maxW, 40);
  const size = parseInt(ctx.font, 10) || 40;
  const nameY = Y0 + 186 + size * 0.86;
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.55);
  ctx.shadowBlur = 30;
  gradientText(ctx, name, tx, nameY, ctx.measureText(name).width);
  ctx.restore();

  const sub = cleanText(opts.subtitle);
  if (sub) {
    const subT = fitLine(ctx, sub, 'CastSemi', 26, maxW, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillText(subT, tx, nameY + 46);
  }

  // ── Datos inferiores ──
  const count = Number(opts.memberCount) || 0;
  const cols = [
    ['FECHA', cleanText(opts.date) || new Date().toLocaleDateString('es-ES')],
    [goodbye ? 'QUEDAN' : 'MIEMBROS', count ? count.toLocaleString('es-ES') : '—'],
    ['ID', opts.userId ? `…${String(opts.userId).slice(-6)}` : '—'],
  ];
  const iy = Y0 + PH - 78;
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(tx, iy - 22); ctx.lineTo(SX - 40, iy - 22); ctx.stroke();
  const colW = maxW / 3;
  cols.forEach(([label, value], i) => {
    const cx = tx + i * colW;
    if (i) { ctx.beginPath(); ctx.moveTo(cx - 16, iy - 4); ctx.lineTo(cx - 16, iy + 42); ctx.stroke(); }
    ctx.font = '13px CastBold';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    spacedText(ctx, label, cx, iy + 6, 2.5);
    ctx.font = i === 2 ? '22px CastMono' : '24px CastBold';
    ctx.fillStyle = '#FFFFFF';
    fitText(ctx, value, i === 2 ? 'CastMono' : 'CastBold', 24, colW - 30, 13);
    ctx.fillText(value, cx, iy + 38);
  });

  // ── Resguardo ──
  const scx = SX + (X0 + PW - SX) / 2;
  ctx.textAlign = 'left';
  ctx.font = '15px CastBold';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  spacedText(ctx, goodbye ? 'AHORA SOMOS' : 'MIEMBRO Nº', scx, Y0 + 86, 3, 'center');
  const big = count ? (goodbye ? count.toLocaleString('es-ES') : `#${count.toLocaleString('es-ES')}`) : '★';
  const bs = fitText(ctx, big, 'CastBlack', 92, 240, 36);
  const bw = ctx.measureText(big).width;
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.8);
  ctx.shadowBlur = 34;
  const ng = ctx.createLinearGradient(0, Y0 + 100, 0, Y0 + 100 + bs);
  ng.addColorStop(0, '#FFFFFF');
  ng.addColorStop(1, goodbye ? '#FBCFE8' : '#FFD7A8');
  ctx.fillStyle = ng;
  ctx.fillText(big, scx - bw / 2, Y0 + 104 + bs * 0.8);
  ctx.restore();
  ctx.font = '15px CastBold';
  ctx.fillStyle = goodbye ? '#FDA4AF' : '#4ADE80';
  spacedText(ctx, goodbye ? 'PASE CADUCADO' : 'ACCESO CONCEDIDO', scx, Y0 + 232, 2.5, 'center');
  // Código de barras
  const bcW = 220;
  const bcX = scx - bcW / 2;
  roundRect(ctx, bcX - 14, Y0 + 268, bcW + 28, 120, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();
  barcode(ctx, bcX, Y0 + 284, bcW, 64, `${opts.userId || opts.name}-${count}`, '#0B0B10');
  ctx.font = '14px CastMono';
  ctx.fillStyle = '#16161C';
  const code = `CRP-${String(count || 0).padStart(4, '0')}-${String(opts.userId || '000000').slice(-6)}`;
  spacedText(ctx, code, scx, Y0 + 374, 1.5, 'center');

  return canvas.toBuffer('image/png');
}

// ───────────────────────── Bienvenida / despedida con foto ─────────────────────────
const path = require('path');
const DEFAULT_PHOTO = path.join(__dirname, '..', '..', '..', 'assets', 'card-bg-default.jpg');
let defaultPhoto = null;
async function loadDefaultPhoto(canvasLib) {
  if (defaultPhoto) return defaultPhoto;
  try { defaultPhoto = await canvasLib.loadImage(require('fs').readFileSync(DEFAULT_PHOTO)); } catch { defaultPhoto = null; }
  return defaultPhoto;
}
const mix = (hex, to, t) => {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const ch = (sh) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return `#${[16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join('')}`;
};

/**
 * Foto de fondo a pantalla completa, el avatar en el centro con un aro de luz y el texto grande debajo
 * (1280×640). Sin fondo propio usa la foto de ASTRIX (assets/card-bg-default.jpg).
 */
async function photoMemberCard(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const goodbye = opts.kind === 'goodbye';
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : (goodbye ? '#F43F5E' : '#3B9CFF');
  const W = 1280;
  const H = 640;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const [custom, avatar] = await Promise.all([opts.background ? fetchImage(opts.background) : null, fetchImage(opts.avatarUrl)]);
  const bg = custom || await loadDefaultPhoto(canvasLib);

  // ── Fondo: la foto entera, un poco más oscura en los bordes y abajo para que se lea el texto ──
  ctx.fillStyle = '#05060A';
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    if (goodbye) ctx.filter = 'grayscale(0.55) brightness(0.85)';
    drawCover(ctx, bg, 0, 0, W, H);
    ctx.filter = 'none';
  } else premiumBackground(ctx, W, H, accent, BRAND.sea);
  ctx.fillStyle = goodbye ? 'rgba(8,6,10,0.30)' : 'rgba(4,6,14,0.18)';
  ctx.fillRect(0, 0, W, H);
  const vig = ctx.createRadialGradient(W / 2, H * 0.42, H * 0.25, W / 2, H * 0.5, W * 0.7);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  const low = ctx.createLinearGradient(0, H * 0.5, 0, H);
  low.addColorStop(0, 'rgba(0,0,0,0)');
  low.addColorStop(1, 'rgba(0,0,0,0.78)');
  ctx.fillStyle = low;
  ctx.fillRect(0, H * 0.5, W, H * 0.5);
  // Luz del color del módulo detrás del avatar
  const ax = W / 2;
  const ay = 238;
  const r = 128;
  const halo = ctx.createRadialGradient(ax, ay, r * 0.6, ax, ay, r * 2.6);
  halo.addColorStop(0, rgba(accent, 0.12));
  halo.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // ── Servidor (arriba a la izquierda) ──
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  await serverBadge(ctx, 34, 30, 44, { iconUrl: opts.serverIcon, name: opts.serverName, accent });
  const sName = cleanText(opts.serverName || 'Servidor de rol').toUpperCase();
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 10;
  fitText(ctx, sName, 'CastBlack', 22, 420, 13);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(sName, 92, 58);
  ctx.font = '13px CastBold';
  ctx.fillStyle = mix(accent, '#FFFFFF', 0.45);
  spacedText(ctx, cleanText(opts.badge || '').toUpperCase() || (goodbye ? 'HA SALIDO DEL SERVIDOR' : 'NUEVO MIEMBRO'), 92, 79, 3);
  ctx.restore();
  // Número de miembro (arriba a la derecha)
  const count = Number(opts.memberCount) || 0;
  if (count) {
    const txt = goodbye ? `AHORA SOMOS ${count.toLocaleString('es-ES')}` : `MIEMBRO #${count.toLocaleString('es-ES')}`;
    ctx.font = '17px CastBold';
    const tw = ctx.measureText(txt).width + 2 * (txt.length - 1) + 40;
    roundRect(ctx, W - 34 - tw, 34, tw, 42, 21);
    ctx.fillStyle = 'rgba(8,10,18,0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    spacedText(ctx, txt, W - 34 - tw / 2, 61, 2, 'center');
  }

  // ── Avatar con aro de luz ──
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(ax, ay, r + 26, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.35);
  ctx.shadowBlur = 22;
  const ring = ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
  ring.addColorStop(0, mix(accent, '#FFFFFF', 0.7));
  ring.addColorStop(0.5, mix(accent, '#FFFFFF', 0.35));
  ring.addColorStop(1, mix(accent, '#000000', 0.2));
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.arc(ax, ay, r + 8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#07080D';
  ctx.beginPath(); ctx.arc(ax, ay, r + 3, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.clip();
  if (avatar) {
    if (goodbye) ctx.filter = 'grayscale(0.8)';
    ctx.drawImage(avatar, ax - r, ay - r, r * 2, r * 2);
    ctx.filter = 'none';
  } else {
    const ag = ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
    ag.addColorStop(0, mix(accent, '#000000', 0.35));
    ag.addColorStop(1, '#0B0B10');
    ctx.fillStyle = ag;
    ctx.fillRect(ax - r, ay - r, r * 2, r * 2);
    ctx.font = '110px CastBlack';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(cleanText(opts.name).charAt(0).toUpperCase() || '?', ax, ay + 6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  const gl = ctx.createLinearGradient(ax - r, ay - r, ax + r * 0.2, ay + r * 0.3);
  gl.addColorStop(0, 'rgba(255,255,255,0.16)');
  gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(ax - r, ay - r, r * 2, r * 2);
  ctx.restore();

  // ── Textos: título en mayúsculas espaciadas, nombre elegante y subtítulo fino ──
  ctx.textAlign = 'left';
  const title = cleanText(opts.title).toUpperCase() || (goodbye ? 'HASTA PRONTO' : 'BIENVENIDO/A');
  const spacing = 9;
  let tSize = 34;
  ctx.font = `${tSize}px CastBold`;
  const spacedW = () => ctx.measureText(title).width + spacing * Math.max(0, title.length - 1);
  while (spacedW() > W - 360 && tSize > 16) { tSize -= 1; ctx.font = `${tSize}px CastBold`; }
  const tW = spacedW();
  const ty = 456;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = mix(accent, '#FFFFFF', 0.65);
  spacedText(ctx, title, ax, ty, spacing, 'center');
  ctx.restore();
  // Líneas finas a los lados del título
  for (const dir of [-1, 1]) {
    const x1 = ax + dir * (tW / 2 + 22);
    const x2 = ax + dir * (tW / 2 + 22 + 90);
    const lg = ctx.createLinearGradient(x1, 0, x2, 0);
    lg.addColorStop(0, rgba(mix(accent, '#FFFFFF', 0.4), 0.6));
    lg.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(Math.min(x1, x2), ty - tSize * 0.36, Math.abs(x2 - x1), 2);
  }

  ctx.textAlign = 'center';
  const name = cleanText(opts.name) || 'Usuario';
  const ns = fitText(ctx, name, 'CastSemi', 58, W - 300, 22);
  const ny = ty + 22 + ns * 0.95;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 3;
  const nameG = ctx.createLinearGradient(0, ny - ns, 0, ny);
  nameG.addColorStop(0, '#FFFFFF');
  nameG.addColorStop(1, mix(accent, '#FFFFFF', 0.9));
  ctx.fillStyle = nameG;
  ctx.fillText(name, ax, ny);
  ctx.restore();

  const sub = cleanText(opts.subtitle);
  if (sub) {
    ctx.textAlign = 'left';
    ctx.font = '19px CastRegular';
    let sSize = 19;
    while (ctx.measureText(sub).width + 2 * (sub.length - 1) > W - 360 && sSize > 12) { sSize -= 1; ctx.font = `${sSize}px CastRegular`; }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    spacedText(ctx, sub, ax, Math.min(H - 30, ny + 40), 2, 'center');
    ctx.restore();
  }
  // Línea de luz abajo
  const line = ctx.createLinearGradient(W * 0.3, 0, W * 0.7, 0);
  line.addColorStop(0, rgba(accent, 0));
  line.addColorStop(0.5, rgba(accent, 0.35));
  line.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = line;
  ctx.fillRect(W * 0.3, H - 6, W * 0.4, 3);
  return canvas.toBuffer('image/png');
}

// ───────────────────────── Cabeceras de paneles ─────────────────────────
const KINDS = {
  verify: { eyebrow: 'Verificación', accent: '#22C55E' },
  rules: { eyebrow: 'Normativa oficial', accent: BRAND.amber },
  tickets: { eyebrow: 'Centro de soporte', accent: BRAND.sea },
  open: { eyebrow: 'Estado del servidor', accent: '#22C55E' },
  closed: { eyebrow: 'Estado del servidor', accent: '#F43F5E' },
  restart: { eyebrow: 'Estado del servidor', accent: BRAND.amber },
  maintenance: { eyebrow: 'Estado del servidor', accent: '#64748B' },
  vote: { eyebrow: 'Votación de apertura', accent: '#A855F7' },
  sanctions: { eyebrow: 'Sistema de sanciones', accent: '#F43F5E' },
  staff: { eyebrow: 'Equipo de staff', accent: '#A855F7' },
  donations: { eyebrow: 'Donaciones', accent: '#EC4899' },
  schedule: { eyebrow: 'Horarios', accent: BRAND.sea },
  default: { eyebrow: 'Servidor de rol', accent: BRAND.orange },
};

/**
 * Cabecera ancha (1200×380) para un panel.
 * opts: { kind, title, subtitle, serverName, serverIcon, accent }
 */
async function bannerImage(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const k = KINDS[opts.kind] || KINDS.default;
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : k.accent;
  const W = 1200;
  const H = 380;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  premiumBackground(ctx, W, H, accent);

  // Icono grande a la derecha (con halo)
  const gx = W - 210;
  const gy = H / 2;
  const halo = ctx.createRadialGradient(gx, gy, 0, gx, gy, 220);
  halo.addColorStop(0, rgba(accent, 0.28));
  halo.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(gx - 240, 0, 480, H);
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.9);
  ctx.shadowBlur = 30;
  drawGlyph(ctx, opts.kind, gx, gy, 230, rgba(accent, 0.95));
  ctx.restore();
  drawGlyph(ctx, opts.kind, gx, gy, 230, 'rgba(255,255,255,0.9)');

  // Marca del servidor
  const x = 72;
  await serverBadge(ctx, x, 62, 58, { iconUrl: opts.serverIcon, name: opts.serverName, accent });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const sName = cleanText(opts.serverName || 'Servidor de rol').toUpperCase();
  fitText(ctx, sName, 'CastBold', 24, 560, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText(sName, x + 76, 92);
  ctx.font = '19px CastSemi';
  ctx.fillStyle = rgba(accent, 1);
  ctx.fillText(cleanText(opts.eyebrow || k.eyebrow).toUpperCase(), x + 76, 118);

  // Título y subtítulo (si no cabe en una línea, se parte en dos sin pisar el icono)
  const maxW = W - x - 400;
  const title = cleanText(opts.title).toUpperCase() || cleanText(k.eyebrow).toUpperCase();
  let lines = [title];
  let size = fitText(ctx, title, 'CastBlack', 72, maxW, 46);
  if (ctx.measureText(title).width > maxW) {
    const words = title.split(' ');
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const longest = l.reduce((m, t) => (t.length > m.length ? t : m), '');
      if (!best || longest.length < best.longest.length) best = { l, longest };
    }
    lines = best ? best.l : [title];
    size = fitText(ctx, best ? best.longest : title, 'CastBlack', 56, maxW, 26);
  }
  const lineH = Math.round(size * 1.08);
  const top = lines.length > 1 ? 148 : 160;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 20;
  lines.forEach((t, i) => gradientText(ctx, t, x, top + size + i * lineH, Math.min(maxW, ctx.measureText(t).width)));
  ctx.restore();
  const sub = cleanText(opts.subtitle);
  if (sub) {
    fitText(ctx, sub, 'CastSemi', 27, maxW, 15);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText(sub, x, top + size + (lines.length - 1) * lineH + 46);
  }
  brandLine(ctx, x, H - 40, 220, 5);
  return canvas.toBuffer('image/png');
}

/**
 * Añade la cabecera premium a un mensaje (si el primer embed no tiene ya una imagen puesta por el staff).
 * Devuelve el mismo payload con el archivo adjunto. Nunca falla: si algo va mal, se envía sin cabecera.
 */
async function withBanner(guild, payload, opts = {}) {
  try {
    const embed = payload?.embeds?.[0];
    if (!embed) return payload;
    const data = typeof embed.toJSON === 'function' ? embed.toJSON() : embed;
    if (data.image?.url) return payload;
    const buf = await bannerImage({
      kind: opts.kind,
      title: opts.title ?? data.title,
      subtitle: opts.subtitle,
      eyebrow: opts.eyebrow,
      accent: opts.accent,
      serverName: opts.serverName || guild?.name,
      serverIcon: guild?.iconURL?.({ extension: 'png', size: 256 }),
    });
    if (!buf) return payload;
    const name = `cabecera-${opts.kind || 'panel'}.png`;
    if (typeof embed.setImage === 'function') embed.setImage(`attachment://${name}`);
    else embed.image = { url: `attachment://${name}` };
    return { ...payload, files: [...(payload.files || []), new AttachmentBuilder(buf, { name })] };
  } catch (err) {
    console.error('[cabecera]', err?.message || err);
    return payload;
  }
}

/** Al editar un panel ya publicado, conserva la cabecera que ya tenía (sin volver a generarla). */
function keepBanner(msg, payload) {
  try {
    const url = msg?.embeds?.[0]?.image?.url;
    const embed = payload?.embeds?.[0];
    if (!url || !embed) return payload;
    const data = typeof embed.toJSON === 'function' ? embed.toJSON() : embed;
    if (data.image?.url) return payload;
    if (typeof embed.setImage === 'function') embed.setImage(url);
    else embed.image = { url };
  } catch { /* nada */ }
  return payload;
}

module.exports = {
  memberCard, photoMemberCard, bannerImage, withBanner, keepBanner, KINDS, loadDefaultPhoto, mix,
  // Piezas para otros diseños (banco, ranking...)
  BRAND, premiumBackground, photoBackdrop, brandLine, gradientText, pill, serverBadge, spacedText, barcode, drawGlyph, fitLine,
};
