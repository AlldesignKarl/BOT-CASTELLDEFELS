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
/**
 * Tarjeta de bienvenida o despedida (1200×480).
 * opts: { kind: 'welcome'|'goodbye', avatarUrl, title, name, subtitle, background, accent, serverName, serverIcon, memberCount, date }
 */
async function memberCard(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const goodbye = opts.kind === 'goodbye';
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : (goodbye ? '#F43F5E' : BRAND.orange);
  const W = 1200;
  const H = 480;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const bg = await fetchImage(opts.background);
  if (bg) {
    drawCover(ctx, bg, 0, 0, W, H);
    const shadeG = ctx.createLinearGradient(0, 0, W, 0);
    shadeG.addColorStop(0, 'rgba(5,5,8,0.88)');
    shadeG.addColorStop(1, 'rgba(5,5,8,0.55)');
    ctx.fillStyle = shadeG;
    ctx.fillRect(0, 0, W, H);
  } else premiumBackground(ctx, W, H, accent, goodbye ? '#6366F1' : BRAND.sea);

  // Panel de cristal
  roundRect(ctx, 28, 28, W - 56, H - 56, 34);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Avatar con aro de degradado
  const ax = 250;
  const ay = H / 2;
  const r = 132;
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.85);
  ctx.shadowBlur = 60;
  const ring = ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
  ring.addColorStop(0, goodbye ? '#F43F5E' : BRAND.orange);
  ring.addColorStop(0.5, goodbye ? '#A855F7' : BRAND.amber);
  ring.addColorStop(1, goodbye ? '#6366F1' : BRAND.sea);
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(ax, ay, r + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#060608';
  ctx.beginPath();
  ctx.arc(ax, ay, r + 4, 0, Math.PI * 2);
  ctx.fill();
  const avatar = await fetchImage(opts.avatarUrl);
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, r, 0, Math.PI * 2);
  ctx.clip();
  if (avatar) {
    ctx.drawImage(avatar, ax - r, ay - r, r * 2, r * 2);
    if (goodbye) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(ax - r, ay - r, r * 2, r * 2); }
  } else {
    const ag = ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
    ag.addColorStop(0, '#1A1A22');
    ag.addColorStop(1, '#0B0B10');
    ctx.fillStyle = ag;
    ctx.fillRect(ax - r, ay - r, r * 2, r * 2);
    ctx.font = '120px CastBlack';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(cleanText(opts.name).charAt(0).toUpperCase() || '?', ax, ay + 6);
  }
  ctx.restore();
  // Punto de estado
  ctx.save();
  ctx.fillStyle = '#060608';
  ctx.beginPath(); ctx.arc(ax + r * 0.72, ay + r * 0.72, 26, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = goodbye ? '#94A3B8' : '#22C55E';
  ctx.shadowBlur = 16;
  ctx.fillStyle = goodbye ? '#64748B' : '#22C55E';
  ctx.beginPath(); ctx.arc(ax + r * 0.72, ay + r * 0.72, 17, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Textos
  const tx = 450;
  const maxW = W - tx - 80;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Servidor (arriba)
  await serverBadge(ctx, tx, 70, 46, { iconUrl: opts.serverIcon, name: opts.serverName, accent });
  ctx.font = '24px CastBold';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const sName = cleanText(opts.serverName).toUpperCase();
  fitText(ctx, sName, 'CastBold', 24, maxW - 70, 14);
  ctx.fillText(sName, tx + 62, 102);

  // Rótulo
  const eyebrow = cleanText(opts.title).toUpperCase() || (goodbye ? 'HASTA PRONTO' : 'BIENVENIDO/A');
  fitText(ctx, eyebrow, 'CastBlack', 30, maxW, 16);
  ctx.fillStyle = goodbye ? '#FDA4AF' : '#FFB27A';
  ctx.fillText(eyebrow.split('').join(String.fromCharCode(8202)), tx, 182);

  // Nombre grande con degradado
  const name = cleanText(opts.name) || 'Usuario';
  const size = fitText(ctx, name, 'CastBlack', 84, maxW, 34);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 18;
  gradientText(ctx, name, tx, 182 + size + 8, ctx.measureText(name).width);
  ctx.restore();

  // Subtítulo
  const sub = cleanText(opts.subtitle);
  if (sub) {
    fitText(ctx, sub, 'CastSemi', 28, maxW, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillText(sub, tx, 182 + size + 60);
  }

  // Pastillas inferiores
  let px = tx;
  const py = H - 110;
  if (opts.memberCount) px += pill(ctx, px, py, goodbye ? `Quedan ${Number(opts.memberCount).toLocaleString('es-ES')} miembros` : `Miembro nº ${Number(opts.memberCount).toLocaleString('es-ES')}`, { dot: goodbye ? '#94A3B8' : '#22C55E' }) + 12;
  if (opts.date) pill(ctx, px, py, cleanText(opts.date), { color: 'rgba(255,255,255,0.8)' });

  brandLine(ctx, 28 + 34, H - 30, W - 56 - 68, 4);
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
  default: { eyebrow: 'Castelldefels RP', accent: BRAND.orange },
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
  const sName = cleanText(opts.serverName || 'Castelldefels RP').toUpperCase();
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

module.exports = { memberCard, bannerImage, withBanner, keepBanner, KINDS };
