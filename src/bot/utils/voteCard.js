/**
 * Imagen de la votación de apertura: el logo del servidor con halo y órbitas, una urna,
 * la pregunta, los votos que hacen falta y cómo funciona. Va abajo del mensaje (imagen del embed).
 * Es fija durante la votación (el recuento en directo va en el texto del mensaje) y se vuelve a
 * dibujar una sola vez al terminar, con el sello del resultado.
 */
const { lib, roundRect, fitText, cleanText, rgba, fetchImage, drawCover } = require('./images');
const { BRAND, premiumBackground, brandLine, gradientText, pill, spacedText, serverBadge, loadDefaultPhoto, mix } = require('./premium');
const { loadLogo, sparkles, corners } = require('./verifyCard');

const RESULTS = {
  success: { label: '¡SUPERADA!', sub: 'EL SERVIDOR SE ABRE', color: '#22C55E', pill: 'VOTACIÓN SUPERADA' },
  failed: { label: 'NO SUPERADA', sub: 'NO SE LLEGÓ A LOS VOTOS', color: '#94A3B8', pill: 'VOTACIÓN CERRADA' },
  cancelled: { label: 'CANCELADA', sub: 'POR EL STAFF', color: '#F43F5E', pill: 'VOTACIÓN CANCELADA' },
};

/** Urna con una papeleta marcada entrando por la ranura. */
function ballotBadge(ctx, cx, cy, s, accent) {
  ctx.save();
  // Papeleta
  ctx.save();
  ctx.translate(cx + s * 0.05, cy - s * 0.42);
  ctx.rotate(-0.12);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  roundRect(ctx, -s * 0.38, -s * 0.5, s * 0.76, s * 0.7, s * 0.08);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = accent;
  ctx.lineWidth = s * 0.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-s * 0.17, -s * 0.17);
  ctx.lineTo(-s * 0.03, -s * 0.03);
  ctx.lineTo(s * 0.2, -s * 0.3);
  ctx.stroke();
  ctx.restore();
  // Caja
  ctx.shadowColor = rgba(accent, 0.9);
  ctx.shadowBlur = 24;
  const g = ctx.createLinearGradient(cx - s, cy - s * 0.2, cx + s, cy + s);
  g.addColorStop(0, BRAND.amber);
  g.addColorStop(0.5, BRAND.orange);
  g.addColorStop(1, accent);
  roundRect(ctx, cx - s * 0.62, cy - s * 0.18, s * 1.24, s * 0.86, s * 0.16);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke();
  // Ranura
  roundRect(ctx, cx - s * 0.38, cy - s * 0.06, s * 0.76, s * 0.12, s * 0.06);
  ctx.fillStyle = 'rgba(10,10,13,0.85)';
  ctx.fill();
  // Franja
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(cx - s * 0.62, cy + s * 0.3, s * 1.24, s * 0.08);
  ctx.restore();
}

/** Sello inclinado del resultado. */
function stamp(ctx, x, y, res, maxW) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.13);
  const big = fitText(ctx, res.label, 'CastBlack', 60, maxW - 70, 30);
  const tw = ctx.measureText(res.label).width;
  ctx.font = '19px CastBold';
  const sw = ctx.measureText(res.sub).width + 4 * res.sub.length;
  const w = Math.max(tw, sw) + 70;
  const h = 128;
  ctx.shadowColor = rgba(res.color, 0.8);
  ctx.shadowBlur = 30;
  roundRect(ctx, -w / 2, -h / 2, w, h, 20);
  ctx.fillStyle = 'rgba(6,6,8,0.82)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 5;
  ctx.strokeStyle = res.color;
  ctx.stroke();
  roundRect(ctx, -w / 2 + 9, -h / 2 + 9, w - 18, h - 18, 13);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = rgba(res.color, 0.6);
  ctx.stroke();
  ctx.fillStyle = res.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${big}px CastBlack`;
  ctx.fillText(res.label, 0, 14);
  ctx.font = '19px CastBold';
  ctx.fillStyle = '#FFFFFF';
  spacedText(ctx, res.sub, 0, 46, 4, 'center');
  ctx.restore();
}

/** Parte un título en dos líneas equilibradas si no cabe en una. */
function splitTitle(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return [text];
  const words = text.split(' ');
  let best = [text];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const diff = Math.abs(ctx.measureText(a).width - ctx.measureText(b).width);
    if (diff < bestDiff) { bestDiff = diff; best = [a, b]; }
  }
  return best;
}

function durationText(min) {
  const m = Math.max(1, Math.round(Number(min) || 60));
  if (m < 60) return `${m} MIN`;
  if (m % 60 === 0) return `${m / 60} ${m === 60 ? 'HORA' : 'HORAS'}`;
  return `${Math.floor(m / 60)} H ${m % 60} MIN`;
}

/**
 * opts: { serverName, logoUrl, accent, title, required, durationMinutes, autoOpen, buttonLabel, result }
 */
async function voteCard(opts = {}) {
  if (opts.style !== 'clasico') return photoVoteCard(opts);
  const canvasLib = lib();
  if (!canvasLib) return null;
  const res = RESULTS[opts.result] || null;
  const base = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : '#3B82F6';
  const accent = res ? res.color : base;
  const W = 1200;
  const H = 640;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const logo = await loadLogo(opts.logoUrl, opts.serverName, accent);
  premiumBackground(ctx, W, H, accent, BRAND.orange);

  const cx = 300;
  const cy = 300;
  const R = 122;

  // Rayos de luz
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    const g = ctx.createRadialGradient(cx, cy, R, cx, cy, 520);
    g.addColorStop(0, rgba(i % 2 ? accent : BRAND.amber, 0.12));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 520, a - 0.05, a + 0.05);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  sparkles(ctx, W, H, `${opts.serverName || 'crp'}:vote`, { x: cx, y: cy, r: R + 70 });

  // Halo
  const halo = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 2.5);
  halo.addColorStop(0, rgba(accent, 0.5));
  halo.addColorStop(0.45, rgba(BRAND.orange, 0.13));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // Órbitas, arcos de color y satélites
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
  for (const [a0, a1, col] of [[-2.7, -1.6, BRAND.orange], [-1.1, -0.1, accent], [0.5, 1.2, BRAND.sea], [2.0, 2.8, BRAND.amber]]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.shadowColor = col;
    ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(cx, cy, R + 58, a0, a1); ctx.stroke();
  }
  for (const [a, col, r] of [[-1.6, BRAND.orange, 6], [-0.1, accent, 7], [1.2, BRAND.sea, 5], [2.8, BRAND.amber, 5]]) {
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
    const gl = ctx.createLinearGradient(0, cy - R, 0, cy);
    gl.addColorStop(0, 'rgba(255,255,255,0.16)');
    gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(cx - R, cy - R, R * 2, R);
    ctx.restore();
  }
  ballotBadge(ctx, cx + R * 0.86, cy + R * 0.8, 46, accent);

  // Pastillas de arriba
  pill(ctx, 46, 44, res ? res.pill : 'VOTACIÓN ABIERTA', { size: 18, dot: accent, bg: 'rgba(0,0,0,0.35)', border: rgba(accent, 0.55), color: '#FFFFFF' });
  const right = 'TU VOTO CUENTA';
  ctx.font = '18px CastBold';
  const pw = ctx.measureText(right).width + 36 + 20;
  pill(ctx, W - 46 - pw, 44, right, { size: 18, dot: BRAND.amber, bg: 'rgba(0,0,0,0.35)', border: 'rgba(255,176,32,0.45)', color: '#FFF1D6' });
  corners(ctx, W, H, 22, 44, 'rgba(255,255,255,0.28)');

  // Textos (lado derecho)
  const tx = 560;
  const tw = W - tx - 70;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const title = (cleanText(opts.title || '').toUpperCase() || '¿ABRIMOS EL SERVIDOR?').slice(0, 60);
  ctx.font = '76px CastBlack';
  const lines = splitTitle(ctx, title, tw);
  let size = 76;
  for (const l of lines) size = Math.min(size, fitText(ctx, l, 'CastBlack', 76, tw, 34));
  // Bloque centrado en vertical entre las pastillas y los pasos
  const blockH = 38 + size + (lines.length - 1) * size * 1.02 + 200;
  const eyebrowY = Math.max(130, 100 + (430 - blockH) / 2 + 20);
  ctx.font = '20px CastSemi';
  ctx.fillStyle = accent;
  spacedText(ctx, 'VOTACIÓN DE APERTURA', tx, eyebrowY, 7, 'left');
  ctx.font = `${size}px CastBlack`;
  let y = eyebrowY + 18 + size;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 24;
  lines.forEach((l, i) => {
    const lw = ctx.measureText(l).width;
    if (i === lines.length - 1) gradientText(ctx, l, tx, y, lw);
    else { ctx.fillStyle = '#FFFFFF'; ctx.fillText(l, tx, y); }
    if (i < lines.length - 1) y += size * 1.02;
  });
  ctx.restore();

  const server = cleanText(opts.serverName || 'Servidor de rol').toUpperCase() || 'SERVIDOR DE ROL';
  ctx.font = '21px CastBold';
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  fitText(ctx, server, 'CastBold', 21, tw, 14);
  spacedText(ctx, server, tx, y + 44, 4, 'left');
  brandLine(ctx, tx, y + 64, 120, 4);

  // Tres datos en cristal
  const tiles = [
    ['VOTOS', String(Math.max(1, Number(opts.required) || 10)), BRAND.orange],
    ['DURACIÓN', durationText(opts.durationMinutes), BRAND.amber],
    ['AL LLEGAR', opts.autoOpen === false ? 'AVISO STAFF' : 'SE ABRE', accent],
  ];
  const tTop = y + 96;
  const gap = 14;
  const tW = (tw - gap * 2) / 3;
  const tH = 104;
  // Mismo tamaño de cifra en los tres recuadros
  let vSize = 34;
  for (const [, value] of tiles) vSize = Math.min(vSize, fitText(ctx, value, 'CastBlack', 34, tW - 36, 16));
  tiles.forEach(([label, value, col], i) => {
    const x = tx + i * (tW + gap);
    roundRect(ctx, x, tTop, tW, tH, 18);
    const g = ctx.createLinearGradient(0, tTop, 0, tTop + tH);
    g.addColorStop(0, 'rgba(255,255,255,0.09)');
    g.addColorStop(1, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Raya de color arriba
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.fillStyle = col;
    roundRect(ctx, x + 18, tTop, 44, 4, 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '15px CastBold';
    spacedText(ctx, label, x + 18, tTop + 36, 2, 'left');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `${vSize}px CastBlack`;
    ctx.fillText(value, x + 18, tTop + 82);
  });

  // Pasos de abajo
  const label = cleanText(opts.buttonLabel || 'Votar').toUpperCase().slice(0, 16) || 'VOTAR';
  const steps = [`PULSA «${label}»`, `LLEGAMOS A ${Math.max(1, Number(opts.required) || 10)} VOTOS`, '¡A ROLEAR!'];
  const top = 548;
  const sgap = 18;
  ctx.font = '19px CastBold';
  const widths = steps.map((t) => ctx.measureText(t).width + 92);
  const total = widths.reduce((a, b) => a + b, 0) + sgap * (steps.length - 1);
  const scale = Math.min(1, (W - 120) / total);
  let x = W / 2 - (total * scale) / 2;
  steps.forEach((t, i) => {
    const w = widths[i] * scale;
    const h = 50;
    roundRect(ctx, x, top, w, h, h / 2);
    ctx.fillStyle = i === steps.length - 1 ? rgba(accent, 0.16) : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = i === steps.length - 1 ? rgba(accent, 0.6) : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const nx = x + 25 * scale + 6;
    const col = [BRAND.orange, BRAND.amber, accent][i];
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
    if (i < steps.length - 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      const ax = x + w + sgap / 2;
      ctx.moveTo(ax - 4, top + h / 2 - 6); ctx.lineTo(ax + 4, top + h / 2); ctx.lineTo(ax - 4, top + h / 2 + 6);
      ctx.closePath(); ctx.fill();
    }
    x += w + sgap * scale;
  });
  ctx.textBaseline = 'alphabetic';

  if (res) stamp(ctx, tx + tw / 2, tTop + tH / 2 - 10, res, tw - 30);
  brandLine(ctx, W / 2 - 110, H - 22, 220, 5);
  return canvas.toBuffer('image/png');
}

// ───────────────────────── Diseño con foto de fondo ─────────────────────────
/** Urna fina y elegante (blanca, con el color del módulo en la papeleta). */
function ballotIcon(ctx, cx, cy, s, accent) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Papeleta saliendo de la ranura
  ctx.save();
  ctx.translate(cx + s * 0.04, cy - s * 0.3);
  ctx.rotate(-0.1);
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 8;
  roundRect(ctx, -s * 0.3, -s * 0.42, s * 0.6, s * 0.56, s * 0.06);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = mix(accent, '#000000', 0.1);
  ctx.lineWidth = s * 0.075;
  ctx.beginPath();
  ctx.moveTo(-s * 0.13, -s * 0.15);
  ctx.lineTo(-s * 0.02, -s * 0.04);
  ctx.lineTo(s * 0.16, -s * 0.26);
  ctx.stroke();
  ctx.restore();
  // Caja
  const g = ctx.createLinearGradient(0, cy - s * 0.1, 0, cy + s * 0.62);
  g.addColorStop(0, 'rgba(255,255,255,0.96)');
  g.addColorStop(1, mix(accent, '#FFFFFF', 0.55));
  roundRect(ctx, cx - s * 0.52, cy - s * 0.1, s * 1.04, s * 0.72, s * 0.12);
  ctx.fillStyle = g;
  ctx.fill();
  roundRect(ctx, cx - s * 0.32, cy - s * 0.02, s * 0.64, s * 0.08, s * 0.04);
  ctx.fillStyle = 'rgba(8,10,18,0.85)';
  ctx.fill();
  ctx.fillStyle = rgba(mix(accent, '#000000', 0.2), 0.55);
  ctx.fillRect(cx - s * 0.52, cy + s * 0.32, s * 1.04, s * 0.05);
  ctx.restore();
}

/** Cristal oscuro redondeado (recuadros de datos y del resultado). */
function glass(ctx, x, y, w, h, r, border = 'rgba(255,255,255,0.2)') {
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(10,14,24,0.62)');
  g.addColorStop(1, 'rgba(6,8,14,0.72)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** Texto en mayúsculas espaciadas que se encoge hasta caber. Devuelve el ancho final. */
function spacedFit(ctx, text, font, size, spacing, maxW, min = 11) {
  let sz = size;
  const width = () => ctx.measureText(text).width + spacing * Math.max(0, [...text].length - 1);
  ctx.font = `${sz}px ${font}`;
  while (width() > maxW && sz > min) { sz -= 1; ctx.font = `${sz}px ${font}`; }
  return width();
}

/**
 * Votación con la foto de fondo (la misma que la bienvenida), una urna en el centro y debajo
 * «VOTACIÓN DE APERTURA», la pregunta y los datos. Al terminar, los datos se cambian por el resultado.
 */
async function photoVoteCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const res = RESULTS[opts.result] || null;
  const base = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : '#3B82F6';
  const accent = res ? res.color : base;
  const soft = mix(accent, '#FFFFFF', 0.6);
  const W = 1280;
  const H = 640;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const custom = opts.background ? await fetchImage(opts.background) : null;
  const bg = custom || await loadDefaultPhoto(canvasLib);

  // ── Fondo: la foto entera, con los bordes y la parte de abajo más oscuros para leer el texto ──
  ctx.fillStyle = '#05060A';
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    if (res && opts.result !== 'success') ctx.filter = 'grayscale(0.5) brightness(0.85)';
    drawCover(ctx, bg, 0, 0, W, H);
    ctx.filter = 'none';
  } else premiumBackground(ctx, W, H, accent, BRAND.sea);
  ctx.fillStyle = 'rgba(4,6,14,0.22)';
  ctx.fillRect(0, 0, W, H);
  const vig = ctx.createRadialGradient(W / 2, H * 0.4, H * 0.25, W / 2, H * 0.5, W * 0.7);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  const low = ctx.createLinearGradient(0, H * 0.42, 0, H);
  low.addColorStop(0, 'rgba(0,0,0,0)');
  low.addColorStop(1, 'rgba(0,0,0,0.82)');
  ctx.fillStyle = low;
  ctx.fillRect(0, H * 0.42, W, H * 0.58);

  const ax = W / 2;
  const ay = 196;
  const r = 84;
  const halo = ctx.createRadialGradient(ax, ay, r * 0.6, ax, ay, r * 2.8);
  halo.addColorStop(0, rgba(accent, 0.12));
  halo.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // ── Servidor (arriba a la izquierda) ──
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  await serverBadge(ctx, 34, 30, 44, { iconUrl: opts.logoUrl, name: opts.serverName, accent });
  const sName = cleanText(opts.serverName || 'Servidor de rol').toUpperCase() || 'SERVIDOR DE ROL';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 10;
  fitText(ctx, sName, 'CastBlack', 22, 420, 13);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(sName, 92, 58);
  ctx.font = '13px CastBold';
  ctx.fillStyle = soft;
  spacedText(ctx, res ? res.pill : 'VOTACIÓN ABIERTA', 92, 79, 3);
  ctx.restore();
  // Arriba a la derecha
  const tag = res ? 'GRACIAS POR VOTAR' : 'TU VOTO CUENTA';
  ctx.font = '17px CastBold';
  const tagW = ctx.measureText(tag).width + 2 * (tag.length - 1) + 40;
  roundRect(ctx, W - 34 - tagW, 34, tagW, 42, 21);
  ctx.fillStyle = 'rgba(8,10,18,0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  spacedText(ctx, tag, W - 34 - tagW / 2, 61, 2, 'center');

  // ── Emblema: aro de luz con la urna dentro ──
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(ax, ay, r + 24, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([2, 9]);
  ctx.strokeStyle = rgba(soft, 0.35);
  ctx.beginPath(); ctx.arc(ax, ay, r + 40, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.35);
  ctx.shadowBlur = 22;
  const ring = ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
  ring.addColorStop(0, mix(accent, '#FFFFFF', 0.7));
  ring.addColorStop(0.5, mix(accent, '#FFFFFF', 0.35));
  ring.addColorStop(1, mix(accent, '#000000', 0.2));
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.arc(ax, ay, r + 7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const inner = ctx.createRadialGradient(ax, ay - r * 0.4, r * 0.1, ax, ay, r);
  inner.addColorStop(0, mix(accent, '#0A0C14', 0.6));
  inner.addColorStop(1, '#07080D');
  ctx.fillStyle = inner;
  ctx.beginPath(); ctx.arc(ax, ay, r + 2, 0, Math.PI * 2); ctx.fill();
  ballotIcon(ctx, ax, ay + 4, 74, accent);
  const gl = ctx.createLinearGradient(ax - r, ay - r, ax + r * 0.2, ay + r * 0.3);
  gl.addColorStop(0, 'rgba(255,255,255,0.12)');
  gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = gl;
  ctx.fillRect(ax - r, ay - r, r * 2, r * 2);
  ctx.restore();

  // ── «VOTACIÓN DE APERTURA» con líneas finas a los lados ──
  const eyebrow = 'VOTACIÓN DE APERTURA';
  const spacing = 9;
  const ty = 352;
  const eW = spacedFit(ctx, eyebrow, 'CastBold', 30, spacing, W - 400, 16);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = soft;
  spacedText(ctx, eyebrow, ax, ty, spacing, 'center');
  ctx.restore();
  for (const dir of [-1, 1]) {
    const x1 = ax + dir * (eW / 2 + 22);
    const x2 = ax + dir * (eW / 2 + 22 + 90);
    const lg = ctx.createLinearGradient(x1, 0, x2, 0);
    lg.addColorStop(0, rgba(mix(accent, '#FFFFFF', 0.4), 0.6));
    lg.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(Math.min(x1, x2), ty - 11, Math.abs(x2 - x1), 2);
  }

  // ── La pregunta ──
  ctx.textAlign = 'center';
  const question = cleanText(opts.title || '') || '¿Abrimos el servidor?';
  const qs = fitText(ctx, question, 'CastSemi', 52, W - 320, 24);
  const top = 451;
  const qy = Math.round((ty + top) / 2 + qs * 0.35);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 3;
  const qg = ctx.createLinearGradient(0, qy - qs, 0, qy);
  qg.addColorStop(0, '#FFFFFF');
  qg.addColorStop(1, mix(accent, '#FFFFFF', 0.88));
  ctx.fillStyle = qg;
  ctx.fillText(question, ax, qy);
  ctx.restore();

  // ── Datos (o el resultado al terminar) ──
  const required = Math.max(1, Number(opts.required) || 10);
  if (!res) {
    const tiles = [
      ['VOTOS', String(required)],
      ['DURACIÓN', durationText(opts.durationMinutes)],
      ['AL LLEGAR', opts.autoOpen === false ? 'AVISO AL STAFF' : 'SE ABRE'],
    ];
    const tW = 236;
    const tH = 84;
    const gap = 18;
    const x0 = ax - (tW * 3 + gap * 2) / 2;
    let vSize = 30;
    for (const [, value] of tiles) vSize = Math.min(vSize, fitText(ctx, value, 'CastSemi', 30, tW - 36, 16));
    tiles.forEach(([label, value], i) => {
      const x = x0 + i * (tW + gap);
      glass(ctx, x, top, tW, tH, 16);
      ctx.fillStyle = rgba(soft, 0.9);
      ctx.fillRect(x + tW / 2 - 16, top, 32, 2);
      ctx.textAlign = 'left';
      ctx.font = '13px CastBold';
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      spacedText(ctx, label, x + tW / 2, top + 30, 3, 'center');
      ctx.textAlign = 'center';
      ctx.font = `${vSize}px CastSemi`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(value, x + tW / 2, top + 66);
    });
    const label = cleanText(opts.buttonLabel || 'Votar').toUpperCase().slice(0, 16) || 'VOTAR';
    const hint = `PULSA «${label}»   ·   LLEGAMOS A ${required} VOTOS   ·   ¡A ROLEAR!`;
    ctx.textAlign = 'left';
    spacedFit(ctx, hint, 'CastRegular', 16, 2, W - 300, 11);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    spacedText(ctx, hint, ax, Math.min(H - 22, top + tH + 36), 2, 'center');
    ctx.restore();
  } else {
    const bW = 560;
    const bH = 104;
    const bx = ax - bW / 2;
    glass(ctx, bx, top, bW, bH, 20, rgba(accent, 0.55));
    ctx.fillStyle = rgba(soft, 0.9);
    ctx.fillRect(ax - 22, top, 44, 2);
    ctx.textAlign = 'center';
    const ls = fitText(ctx, res.label, 'CastSemi', 42, bW - 60, 22);
    ctx.fillStyle = mix(accent, '#FFFFFF', 0.25);
    ctx.font = `${ls}px CastSemi`;
    ctx.fillText(res.label, ax, top + 54);
    ctx.textAlign = 'left';
    ctx.font = '15px CastBold';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    spacedText(ctx, res.sub, ax, top + 84, 4, 'center');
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

module.exports = { voteCard, photoVoteCard, RESULTS };
