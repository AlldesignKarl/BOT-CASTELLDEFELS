/**
 * Imagen de «¡Premium desbloqueado!»: va abajo del anuncio que se publica en el servidor cuando consigue
 * ASTRIX Premium (código canjeado o regalo del creador). Logo del servidor con aro dorado, estrellas,
 * nombre del servidor, duración del plan y las ventajas.
 */
const { lib, roundRect, fitText, cleanText, rgba } = require('./images');
const { BRAND, premiumBackground, brandLine, gradientText, pill, spacedText } = require('./premium');
const { loadLogo, corners } = require('./verifyCard');

const GOLD = '#FFC53D';

function starPath(ctx, cx, cy, outer, inner, points = 5, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rot + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

function goldStar(ctx, cx, cy, r, glow = 26) {
  ctx.save();
  starPath(ctx, cx, cy, r, r * 0.46);
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, '#FFF3C4');
  g.addColorStop(0.45, GOLD);
  g.addColorStop(1, BRAND.orange);
  ctx.shadowColor = rgba(GOLD, 0.9);
  ctx.shadowBlur = glow;
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1.5, r * 0.06);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();
  ctx.restore();
}

function sparkle(ctx, x, y, s, a) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = GOLD;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x, y, x + s, y); ctx.quadraticCurveTo(x, y, x, y + s); ctx.quadraticCurveTo(x, y, x - s, y); ctx.quadraticCurveTo(x, y, x, y - s);
  ctx.fill();
  ctx.restore();
}

/**
 * @param {{ serverName, logoUrl, lifetime, until, days, perks: string[] }} opts
 */
async function premiumCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const W = 1200;
  const H = 600;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  premiumBackground(ctx, W, H, GOLD, BRAND.orange);
  corners(ctx, W, H, 22, 44, 'rgba(255,214,120,0.35)');

  // Destellos repartidos (siempre en el mismo sitio: la imagen no cambia de una vez a otra)
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let i = 0; i < 26; i++) sparkle(ctx, rnd() * W, rnd() * H, 3 + rnd() * 7, 0.15 + rnd() * 0.5);

  // Pastillas de arriba
  pill(ctx, 46, 40, 'ASTRIX PREMIUM', { size: 18, dot: GOLD, bg: 'rgba(0,0,0,0.35)', border: rgba(GOLD, 0.6) });
  ctx.font = '18px CastBold';
  const tag = opts.lifetime ? 'PARA SIEMPRE' : 'DESBLOQUEADO';
  const pw = ctx.measureText(tag).width + 36;
  pill(ctx, W - 46 - pw, 40, tag, { size: 18, bg: rgba(GOLD, 0.16), border: rgba(GOLD, 0.55), color: '#FFE8A8' });

  // ── Emblema: logo del servidor con aro dorado y estrella
  const cx = 262;
  const cy = 330;
  const R = 150;
  ctx.save();
  const halo = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.7);
  halo.addColorStop(0, rgba(GOLD, 0.35));
  halo.addColorStop(1, rgba(GOLD, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(cx - R * 2, cy - R * 2, R * 4, R * 4);
  ctx.restore();
  // Rayos
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    const g = ctx.createLinearGradient(0, R, 0, R + 70);
    g.addColorStop(0, rgba(GOLD, 0.35));
    g.addColorStop(1, rgba(GOLD, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-7, R + 4); ctx.lineTo(7, R + 4); ctx.lineTo(0, R + 70); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const logo = await loadLogo(opts.logoUrl, opts.serverName, GOLD);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R - 12, 0, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = '#0b0b0f';
  ctx.fill();
  if (logo) {
    ctx.clip();
    const s = Math.max(((R - 12) * 2) / logo.width, ((R - 12) * 2) / logo.height);
    ctx.drawImage(logo, cx - (logo.width * s) / 2, cy - (logo.height * s) / 2, logo.width * s, logo.height * s);
  }
  ctx.restore();
  ctx.save();
  const ring = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  ring.addColorStop(0, '#FFF3C4');
  ring.addColorStop(0.4, GOLD);
  ring.addColorStop(0.75, BRAND.orange);
  ring.addColorStop(1, '#FFF3C4');
  ctx.shadowColor = rgba(GOLD, 0.9);
  ctx.shadowBlur = 34;
  ctx.lineWidth = 14;
  ctx.strokeStyle = ring;
  ctx.beginPath(); ctx.arc(cx, cy, R - 6, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // Estrella grande abajo a la derecha del emblema
  ctx.save();
  ctx.beginPath(); ctx.arc(cx + R * 0.72, cy + R * 0.72, 50, 0, Math.PI * 2);
  ctx.fillStyle = '#0b0b0f';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = rgba(GOLD, 0.8);
  ctx.stroke();
  ctx.restore();
  goldStar(ctx, cx + R * 0.72, cy + R * 0.72 + 2, 34, 22);

  // ── Texto a la derecha
  const tx = 490;
  const tw = W - tx - 60;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '20px CastSemi';
  ctx.fillStyle = GOLD;
  const y0 = 172;
  spacedText(ctx, '¡PREMIUM DESBLOQUEADO!', tx, y0, 6, 'left');
  const name = (cleanText(opts.serverName || 'Tu servidor').toUpperCase() || 'TU SERVIDOR').slice(0, 40);
  const size = fitText(ctx, name, 'CastBlack', 62, tw, 28);
  ctx.font = `${size}px CastBlack`;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 20;
  gradientText(ctx, name, tx, y0 + 18 + size, ctx.measureText(name).width);
  ctx.restore();
  brandLine(ctx, tx, y0 + 36 + size, 120, 4);

  // Plan
  const planTop = y0 + 70 + size;
  let plan;
  if (opts.lifetime) plan = 'PREMIUM PARA SIEMPRE';
  else {
    const until = opts.until ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' }).format(opts.until).toUpperCase() : '';
    plan = until ? `ACTIVO HASTA EL ${until}` : `${opts.days || 30} DÍAS DE PREMIUM`;
  }
  ctx.font = '26px CastBlack';
  ctx.fillStyle = '#FFFFFF';
  const ps = fitText(ctx, plan, 'CastBlack', 26, tw, 16);
  ctx.font = `${ps}px CastBlack`;
  ctx.fillText(plan, tx, planTop);

  // Ventajas en cristal (2 × 2)
  const perks = (opts.perks || ['ER:LC EN DIRECTO', 'ECONOMÍA COMPLETA', 'CONEXIÓN CON TU PDA', 'BOT CON TU MARCA']).slice(0, 6);
  const cols = [BRAND.sea, '#22C55E', BRAND.orange, GOLD, '#A855F7', '#EC4899'];
  const many = perks.length > 4;
  const gap = many ? 10 : 14;
  const cW = (tw - gap) / 2;
  const cH = many ? 50 : 62;
  const top = planTop + 30;
  perks.forEach((p, i) => {
    const x = tx + (i % 2) * (cW + gap);
    const y = top + Math.floor(i / 2) * (cH + gap);
    roundRect(ctx, x, y, cW, cH, 16);
    const g = ctx.createLinearGradient(0, y, 0, y + cH);
    g.addColorStop(0, 'rgba(255,255,255,0.09)');
    g.addColorStop(1, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    goldStar(ctx, x + 32, y + cH / 2 + 1, 13, 10);
    ctx.save();
    ctx.shadowColor = cols[i];
    ctx.shadowBlur = 10;
    ctx.fillStyle = cols[i];
    roundRect(ctx, x + 18, y, 40, 4, 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#FFFFFF';
    const label = cleanText(String(p)).toUpperCase();
    const ls = fitText(ctx, label, 'CastBold', 17, cW - 72, 11);
    ctx.font = `${ls}px CastBold`;
    ctx.textBaseline = 'middle';
    spacedText(ctx, label, x + 58, y + cH / 2 + 1, 1, 'left');
    ctx.textBaseline = 'alphabetic';
  });

  // Pie
  ctx.font = '16px CastSemi';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  spacedText(ctx, 'GRACIAS POR APOYAR A ASTRIX', W - 60, H - 42, 3, 'right');
  return canvas.encode('png');
}

module.exports = { premiumCard };
