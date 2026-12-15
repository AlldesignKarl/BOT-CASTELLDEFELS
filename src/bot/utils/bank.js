/**
 * Diseño «premium» de la economía: tarjeta bancaria (/saldo), recibos de movimientos y ranking.
 * Si el lienzo no está disponible devuelven null y el bot responde solo con el embed.
 */
const { lib, fetchImage, roundRect, drawCover, fitText, cleanText, rgba } = require('./images');
const {
  BRAND, premiumBackground, brandLine, gradientText, serverBadge, spacedText, fitLine,
} = require('./premium');

const GOLD = '#F5C451';
/** 2500 → «2.500 €» (con punto de miles siempre). */
const fmt = (n, currency = '€') => {
  const v = Math.round(Number(n) || 0);
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${v < 0 ? '−' : ''}${s}${currency ? ` ${currency}` : ''}`;
};

/** Nivel de la tarjeta según el dinero total. */
function tierOf(total) {
  if (total >= 1_000_000) return { name: 'BLACK', accent: GOLD, metal: ['#141414', '#050505'], ink: GOLD };
  if (total >= 100_000) return { name: 'PLATINUM', accent: '#CBD5E1', metal: ['#2A2F3A', '#0D0F14'], ink: '#E2E8F0' };
  if (total >= 10_000) return { name: 'GOLD', accent: GOLD, metal: ['#2B2210', '#0E0B05'], ink: '#FDE7A9' };
  return { name: 'CLASSIC', accent: BRAND.sea, metal: ['#0F2236', '#070D16'], ink: '#BDE9FF' };
}

/** Número de tarjeta decorativo y estable para cada usuario. */
function cardDigits(userId) {
  const d = String(userId || '0000').replace(/\D/g, '').padStart(4, '0');
  return `4${d.slice(1, 4).padEnd(3, '0')} •••• •••• ${d.slice(-4)}`;
}

function avatarCircle(ctx, img, x, y, r, name, ring) {
  if (ring) {
    ctx.save();
    ctx.shadowColor = rgba(ring, 0.7);
    ctx.shadowBlur = 20;
    ctx.fillStyle = ring;
    ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  if (img) ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  else {
    const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    g.addColorStop(0, '#262632');
    g.addColorStop(1, '#0E0E14');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    const ch = cleanText(name).charAt(0).toUpperCase() || '?';
    ctx.font = `${Math.round(r * 1.05)}px CastBlack`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const w = ctx.measureText(ch).width;
    gradientText(ctx, ch, x - w / 2, y + r * 0.06, w);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

/** Símbolo «sin contacto» (ondas). */
function contactless(ctx, x, y, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.09;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(x - s * 0.35, y, s * (0.18 + i * 0.17), -Math.PI / 4, Math.PI / 4);
    ctx.stroke();
  }
  ctx.restore();
}

/** Chip dorado de la tarjeta. */
function chip(ctx, x, y, w, h) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#FBE3A1');
  g.addColorStop(0.45, '#D4A63F');
  g.addColorStop(1, '#8E6A1E');
  roundRect(ctx, x, y, w, h, 9);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,55,10,0.7)';
  ctx.lineWidth = 1.5;
  for (const yy of [0.33, 0.66]) { ctx.beginPath(); ctx.moveTo(x, y + h * yy); ctx.lineTo(x + w, y + h * yy); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.5, y + h * 0.33); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w * 0.5, y + h * 0.66); ctx.lineTo(x + w * 0.5, y + h); ctx.stroke();
  roundRect(ctx, x + w * 0.32, y + h * 0.33, w * 0.36, h * 0.33, 4);
  ctx.stroke();
}

/** Dibuja la tarjeta bancaria (girada un poco) con su brillo. */
function drawBankCard(ctx, { x, y, w, h, angle = -0.05, tier, holder, userId, serverName }) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(angle);
  ctx.translate(-w / 2, -h / 2);
  // Sombra y halo
  ctx.save();
  ctx.shadowColor = rgba(tier.accent, 0.45);
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 24;
  roundRect(ctx, 0, 0, w, h, 26);
  ctx.fillStyle = tier.metal[1];
  ctx.fill();
  ctx.restore();
  // Metal
  ctx.save();
  roundRect(ctx, 0, 0, w, h, 26);
  ctx.clip();
  const m = ctx.createLinearGradient(0, 0, w, h);
  m.addColorStop(0, tier.metal[0]);
  m.addColorStop(1, tier.metal[1]);
  ctx.fillStyle = m;
  ctx.fillRect(0, 0, w, h);
  // Cepillado
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#FFFFFF';
  for (let yy = 0; yy < h; yy += 3) ctx.fillRect(0, yy, w, 1);
  ctx.globalAlpha = 1;
  // Ondas de fondo
  ctx.strokeStyle = rgba(tier.accent, 0.12);
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.ellipse(w * 0.95, h * 1.05, 90 + i * 26, 60 + i * 20, -0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Reflejo holográfico
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.42, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(0.58, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  // Borde
  roundRect(ctx, 1, 1, w - 2, h - 2, 25);
  const b = ctx.createLinearGradient(0, 0, w, h);
  b.addColorStop(0, 'rgba(255,255,255,0.35)');
  b.addColorStop(0.5, rgba(tier.accent, 0.5));
  b.addColorStop(1, 'rgba(255,255,255,0.08)');
  ctx.strokeStyle = b;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Contenido
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const bank = `BANCO ${cleanText(serverName || 'Castelldefels RP').toUpperCase()}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitLine(ctx, bank, 'CastBlack', 22, w * 0.62, 12), 34, 52);
  ctx.font = '13px CastBold';
  ctx.fillStyle = tier.ink;
  spacedText(ctx, 'BANCA PRIVADA', 34, 74, 3);
  // Nivel
  ctx.font = '20px CastBlack';
  const g = ctx.createLinearGradient(w - 200, 0, w - 34, 0);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(1, tier.ink);
  ctx.fillStyle = g;
  spacedText(ctx, tier.name, w - 34, 52, 4, 'right');
  chip(ctx, 34, h * 0.36, 66, 50);
  contactless(ctx, 140, h * 0.36 + 25, 40, 'rgba(255,255,255,0.75)');
  // Número
  ctx.font = '30px CastMono';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  spacedText(ctx, cardDigits(userId), 34, h * 0.36 + 106, 2);
  ctx.restore();
  // Titular y caducidad
  ctx.font = '12px CastBold';
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  spacedText(ctx, 'TITULAR', 34, h - 58, 2.5);
  spacedText(ctx, 'VÁLIDA HASTA', w - 180, h - 58, 2.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitLine(ctx, cleanText(holder).toUpperCase() || 'TITULAR', 'CastBold', 22, w - 250, 13), 34, h - 30);
  ctx.font = '22px CastMono';
  const exp = new Date();
  ctx.fillText(`${String(exp.getMonth() + 1).padStart(2, '0')}/${String((exp.getFullYear() + 4) % 100).padStart(2, '0')}`, w - 180, h - 30);
  ctx.restore();
}

/**
 * Tarjeta de /saldo (1280×560).
 * opts: { name, avatarUrl, userId, cash, bank, rank, currency, serverName, serverIcon }
 */
async function balanceCard(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const W = 1280;
  const H = 560;
  const cash = Number(opts.cash) || 0;
  const bankAmt = Number(opts.bank) || 0;
  const total = cash + bankAmt;
  const tier = tierOf(total);
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  premiumBackground(ctx, W, H, tier.name === 'CLASSIC' ? '#10B981' : tier.accent, '#10B981');

  drawBankCard(ctx, { x: 60, y: 120, w: 540, h: 340, tier, holder: opts.name, userId: opts.userId, serverName: opts.serverName });

  // Panel derecho
  const px = 670;
  const pw = W - px - 50;
  roundRect(ctx, px, 50, pw, H - 100, 28);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const ix = px + 36;
  const iw = pw - 72;

  const avatar = await fetchImage(opts.avatarUrl);
  avatarCircle(ctx, avatar, ix + 30, 112, 30, opts.name, tier.accent);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitLine(ctx, cleanText(opts.name) || 'Usuario', 'CastBlack', 26, iw - 230, 14), ix + 78, 108);
  ctx.font = '15px CastSemi';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText(`Cuenta personal · Tarjeta ${tier.name.charAt(0)}${tier.name.slice(1).toLowerCase()}`, ix + 78, 134);
  // Pastilla del ranking
  if (opts.rank) {
    const t = `#${opts.rank} RANKING`;
    ctx.font = '16px CastBlack';
    const w = ctx.measureText(t).width + 40 + 2 * t.length;
    roundRect(ctx, ix + iw - w, 92, w, 40, 20);
    const pg = ctx.createLinearGradient(ix + iw - w, 0, ix + iw, 0);
    pg.addColorStop(0, rgba(GOLD, 0.28));
    pg.addColorStop(1, rgba(BRAND.orange, 0.22));
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = rgba(GOLD, 0.6);
    ctx.stroke();
    ctx.fillStyle = '#FDE7A9';
    spacedText(ctx, t, ix + iw - w / 2, 118, 2, 'center');
  }

  // Saldo total
  ctx.font = '14px CastBold';
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  spacedText(ctx, 'SALDO TOTAL', ix, 200, 3);
  const totalTxt = fmt(total, opts.currency);
  const ts = fitText(ctx, totalTxt, 'CastBlack', 76, iw, 34);
  ctx.save();
  ctx.shadowColor = rgba(GOLD, 0.45);
  ctx.shadowBlur = 30;
  const tg = ctx.createLinearGradient(ix, 0, ix + ctx.measureText(totalTxt).width, 0);
  tg.addColorStop(0, '#FFFFFF');
  tg.addColorStop(0.6, '#FDE7A9');
  tg.addColorStop(1, GOLD);
  ctx.fillStyle = tg;
  ctx.fillText(totalTxt, ix, 206 + ts * 0.9);
  ctx.restore();

  // Desglose
  const rows = [
    ['EFECTIVO', cash, '#34D399'],
    ['BANCO', bankAmt, BRAND.sea],
  ];
  let ry = 330;
  for (const [label, value, col] of rows) {
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 10;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(ix + 7, ry - 6, 6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.font = '15px CastBold';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    spacedText(ctx, label, ix + 24, ry, 2.5);
    ctx.font = '26px CastBlack';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'right';
    ctx.fillText(fmt(value, opts.currency), ix + iw, ry + 2);
    ctx.textAlign = 'left';
    // Barra de proporción
    const share = total > 0 ? Math.max(0, value) / total : 0;
    roundRect(ctx, ix, ry + 18, iw, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    if (share > 0) {
      const bg = ctx.createLinearGradient(ix, 0, ix + iw, 0);
      bg.addColorStop(0, col);
      bg.addColorStop(1, rgba(col, 0.55));
      roundRect(ctx, ix, ry + 18, Math.max(12, iw * share), 10, 5);
      ctx.fillStyle = bg;
      ctx.fill();
    }
    ctx.font = '13px CastSemi';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(share * 100)} %`, ix + iw, ry + 50);
    ctx.textAlign = 'left';
    ry += 84;
  }
  ctx.font = '13px CastSemi';
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fillText(`Actualizado ${new Date().toLocaleDateString('es-ES')}`, ix, H - 78);
  brandLine(ctx, ix, H - 66, 160, 4);
  return canvas.toBuffer('image/png');
}

// ───────────────────────── Recibos ─────────────────────────
const RECEIPTS = {
  deposit: { label: 'INGRESO EN EL BANCO', sign: '', accent: '#22C55E', glyph: 'in' },
  withdraw: { label: 'RETIRADA DEL BANCO', sign: '', accent: '#F59E0B', glyph: 'out' },
  pay: { label: 'PAGO EN EFECTIVO', sign: '−', accent: '#F43F5E', glyph: 'send' },
  transfer: { label: 'TRANSFERENCIA BANCARIA', sign: '−', accent: '#38BDF8', glyph: 'send' },
  work: { label: 'SALARIO POR TRABAJO', sign: '+', accent: '#22C55E', glyph: 'work' },
  daily: { label: 'RECOMPENSA DIARIA', sign: '+', accent: '#A855F7', glyph: 'gift' },
  salary: { label: 'NÓMINA COBRADA', sign: '+', accent: '#22C55E', glyph: 'work' },
  buy: { label: 'COMPRA EN LA TIENDA', sign: '−', accent: '#0EA5E9', glyph: 'bag' },
  admin: { label: 'AJUSTE DE ADMINISTRACIÓN', sign: '', accent: '#EAB308', glyph: 'in' },
};

function receiptGlyph(ctx, kind, cx, cy, s, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.08;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s))); ctx.stroke(); };
  switch (kind) {
    case 'in': line([[0, -0.4], [0, 0.12]]); line([[-0.2, -0.08], [0, 0.12], [0.2, -0.08]]); line([[-0.4, 0.1], [-0.4, 0.38], [0.4, 0.38], [0.4, 0.1]]); break;
    case 'out': line([[0, 0.14], [0, -0.4]]); line([[-0.2, -0.2], [0, -0.4], [0.2, -0.2]]); line([[-0.4, 0.1], [-0.4, 0.38], [0.4, 0.38], [0.4, 0.1]]); break;
    case 'send': line([[-0.38, 0], [0.36, 0]]); line([[0.14, -0.22], [0.36, 0], [0.14, 0.22]]); break;
    case 'gift':
      roundRect(ctx, -0.36 * s, -0.08 * s, 0.72 * s, 0.46 * s, 0.05 * s); ctx.stroke();
      line([[-0.42, -0.08], [0.42, -0.08]]); line([[0, -0.08], [0, 0.38]]);
      ctx.beginPath(); ctx.ellipse(-0.12 * s, -0.2 * s, 0.12 * s, 0.08 * s, 0.4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0.12 * s, -0.2 * s, 0.12 * s, 0.08 * s, -0.4, 0, Math.PI * 2); ctx.stroke();
      break;
    case 'bag':
      roundRect(ctx, -0.34 * s, -0.14 * s, 0.68 * s, 0.52 * s, 0.07 * s); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -0.14 * s, 0.16 * s, Math.PI, 0); ctx.stroke();
      break;
    default: // maletín
      roundRect(ctx, -0.4 * s, -0.16 * s, 0.8 * s, 0.52 * s, 0.07 * s); ctx.stroke();
      roundRect(ctx, -0.15 * s, -0.34 * s, 0.3 * s, 0.18 * s, 0.04 * s); ctx.stroke();
      line([[-0.4, 0.06], [0.4, 0.06]]);
  }
  ctx.restore();
}

/**
 * Recibo de un movimiento (1280×420).
 * opts: { kind, amount, fee, name, counterpart, concept, detail, cash, bank, currency, userId, serverName }
 */
async function receiptCard(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const r = RECEIPTS[opts.kind] || RECEIPTS.admin;
  const W = 1280;
  const H = 420;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  premiumBackground(ctx, W, H, r.accent, BRAND.sea);

  roundRect(ctx, 30, 30, W - 60, H - 60, 28);
  ctx.fillStyle = 'rgba(12,12,16,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Icono
  const cx = 150;
  const cy = H / 2;
  ctx.save();
  ctx.shadowColor = rgba(r.accent, 0.8);
  ctx.shadowBlur = 40;
  const ig = ctx.createLinearGradient(cx - 70, cy - 70, cx + 70, cy + 70);
  ig.addColorStop(0, rgba(r.accent, 0.4));
  ig.addColorStop(1, rgba(r.accent, 0.12));
  ctx.fillStyle = ig;
  ctx.beginPath(); ctx.arc(cx, cy, 72, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = rgba(r.accent, 0.8);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 72, 0, Math.PI * 2); ctx.stroke();
  receiptGlyph(ctx, r.glyph, cx, cy, 82, '#FFFFFF');

  // Texto central
  const tx = 270;
  const rx = W - 30 - 360; // panel del recibo
  const maxW = rx - tx - 30;
  ctx.textAlign = 'left';
  ctx.font = '15px CastBold';
  ctx.fillStyle = rgba(r.accent, 1);
  spacedText(ctx, r.label, tx, 112, 3);
  const amountTxt = `${r.sign}${fmt(opts.amount, opts.currency)}`;
  const size = fitText(ctx, amountTxt, 'CastBlack', 84, maxW, 40);
  ctx.save();
  ctx.shadowColor = rgba(r.accent, 0.6);
  ctx.shadowBlur = 28;
  const ag = ctx.createLinearGradient(tx, 0, tx + ctx.measureText(amountTxt).width, 0);
  ag.addColorStop(0, '#FFFFFF');
  ag.addColorStop(1, rgba(r.accent, 1));
  ctx.fillStyle = ag;
  ctx.fillText(amountTxt, tx, 118 + size * 0.9);
  ctx.restore();
  let line = '';
  if (opts.counterpart) line = `${cleanText(opts.name)}  →  ${cleanText(opts.counterpart)}`;
  else if (opts.detail) line = cleanText(opts.detail);
  else line = cleanText(opts.name);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(fitLine(ctx, line, 'CastBold', 26, maxW, 14), tx, 250);
  if (opts.concept) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(fitLine(ctx, `«${cleanText(opts.concept)}»`, 'CastSemi', 21, maxW, 13), tx, 288);
  }
  if (opts.fee) {
    ctx.font = '17px CastSemi';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText(`Comisión ${fmt(opts.fee, opts.currency)} · Recibe ${fmt(opts.amount - opts.fee, opts.currency)}`, tx, opts.concept ? 320 : 288);
  }
  brandLine(ctx, tx, H - 74, 150, 4);

  // Recibo impreso
  const rw = 330;
  const ry = 56;
  const rh = H - 112;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 30;
  ctx.beginPath();
  ctx.moveTo(rx, ry + 14);
  ctx.arcTo(rx, ry, rx + 14, ry, 14);
  ctx.lineTo(rx + rw - 14, ry);
  ctx.arcTo(rx + rw, ry, rx + rw, ry + 14, 14);
  ctx.lineTo(rx + rw, ry + rh);
  for (let x = rx + rw; x > rx; x -= 22) { ctx.lineTo(x - 11, ry + rh - 10); ctx.lineTo(Math.max(rx, x - 22), ry + rh); }
  ctx.closePath();
  ctx.fillStyle = '#F7F5EF';
  ctx.fill();
  ctx.restore();
  const lx = rx + 26;
  const lw = rw - 52;
  ctx.fillStyle = '#121218';
  ctx.fillText(fitLine(ctx, `BANCO ${cleanText(opts.serverName || 'Castelldefels RP').toUpperCase()}`, 'CastBlack', 18, lw, 11), lx, ry + 40);
  ctx.font = '13px CastMono';
  ctx.fillStyle = '#5B5B66';
  const now = new Date();
  ctx.fillText(`${now.toLocaleDateString('es-ES')}  ${now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`, lx, ry + 64);
  const dash = (y) => { ctx.save(); ctx.strokeStyle = '#B9B7AE'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(lx + lw, y); ctx.stroke(); ctx.restore(); };
  dash(ry + 82);
  const rowsR = [];
  if (opts.cash !== undefined) rowsR.push(['Efectivo', fmt(opts.cash, opts.currency)]);
  if (opts.bank !== undefined) rowsR.push(['Banco', fmt(opts.bank, opts.currency)]);
  if (opts.cash !== undefined && opts.bank !== undefined) rowsR.push(['Total', fmt(Number(opts.cash) + Number(opts.bank), opts.currency)]);
  let yy = ry + 114;
  for (const [k, v] of rowsR) {
    const bold = k === 'Total';
    ctx.font = `${bold ? 18 : 17}px ${bold ? 'CastBlack' : 'CastSemi'}`;
    ctx.fillStyle = bold ? '#121218' : '#3B3B45';
    ctx.textAlign = 'left';
    ctx.fillText(k, lx, yy);
    ctx.textAlign = 'right';
    ctx.font = `${bold ? 18 : 17}px ${bold ? 'CastBlack' : 'CastMono'}`;
    ctx.fillText(v, lx + lw, yy);
    ctx.textAlign = 'left';
    yy += 32;
  }
  dash(yy - 12);
  const ref = `REF ${Date.now().toString(36).toUpperCase().slice(-6)}-${String(opts.userId || '0').slice(-4)}`;
  ctx.font = '13px CastMono';
  ctx.fillStyle = '#5B5B66';
  ctx.fillText(ref, lx, yy + 16);
  ctx.font = '13px CastBold';
  ctx.fillStyle = '#16A34A';
  ctx.textAlign = 'right';
  ctx.fillText('✓ OPERACIÓN OK', lx + lw, yy + 16);
  ctx.textAlign = 'left';
  return canvas.toBuffer('image/png');
}

// ───────────────────────── Ranking ─────────────────────────
/**
 * Ranking de riqueza (1280 × alto variable).
 * opts: { rows: [{ name, avatarUrl, total }], mine, currency, serverName, serverIcon }
 */
async function leaderboardCard(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const rows = (opts.rows || []).slice(0, 10);
  const W = 1280;
  const rowH = 74;
  const H = 210 + Math.max(1, rows.length) * rowH + 40;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  premiumBackground(ctx, W, H, GOLD, BRAND.orange);

  // Cabecera
  await serverBadge(ctx, 60, 54, 64, { iconUrl: opts.serverIcon, name: opts.serverName, accent: GOLD });
  ctx.textAlign = 'left';
  ctx.font = '15px CastBold';
  ctx.fillStyle = GOLD;
  spacedText(ctx, `${cleanText(opts.serverName || 'Castelldefels RP').toUpperCase()} · ECONOMÍA`, 144, 76, 3);
  ctx.save();
  ctx.font = '50px CastBlack';
  ctx.shadowColor = rgba(GOLD, 0.45);
  ctx.shadowBlur = 24;
  gradientText(ctx, 'RANKING DE RIQUEZA', 144, 126, ctx.measureText('RANKING DE RIQUEZA').width);
  ctx.restore();
  if (opts.mine) {
    const t = `TU POSICIÓN  #${opts.mine}`;
    ctx.font = '17px CastBlack';
    const w = ctx.measureText(t).width + 44 + 2 * t.length;
    roundRect(ctx, W - 60 - w, 70, w, 46, 23);
    ctx.fillStyle = rgba(GOLD, 0.16);
    ctx.fill();
    ctx.strokeStyle = rgba(GOLD, 0.55);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FDE7A9';
    spacedText(ctx, t, W - 60 - w / 2, 99, 2, 'center');
  }
  brandLine(ctx, 60, 160, 180, 4);

  if (!rows.length) {
    ctx.font = '26px CastSemi';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('Nadie tiene dinero todavía.', 60, 240);
    return canvas.toBuffer('image/png');
  }
  const avatars = await Promise.all(rows.map((r) => fetchImage(r.avatarUrl)));
  const max = Math.max(1, ...rows.map((r) => Number(r.total) || 0));
  const medal = ['#F5C451', '#D7DEE8', '#E08A4B'];
  rows.forEach((row, i) => {
    const y = 196 + i * rowH;
    const top3 = i < 3;
    roundRect(ctx, 50, y, W - 100, rowH - 12, 18);
    ctx.fillStyle = top3 ? rgba(medal[i], 0.09) : 'rgba(255,255,255,0.035)';
    ctx.fill();
    ctx.strokeStyle = top3 ? rgba(medal[i], 0.45) : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const cy = y + (rowH - 12) / 2;
    // Posición
    ctx.textAlign = 'center';
    if (top3) {
      ctx.save();
      ctx.shadowColor = medal[i];
      ctx.shadowBlur = 14;
      ctx.fillStyle = medal[i];
      ctx.beginPath(); ctx.arc(100, cy, 21, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.font = '20px CastBlack';
      ctx.fillStyle = '#121218';
      ctx.fillText(String(i + 1), 100, cy + 7);
    } else {
      ctx.font = '22px CastBlack';
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText(String(i + 1), 100, cy + 8);
    }
    ctx.textAlign = 'left';
    avatarCircle(ctx, avatars[i], 164, cy, 24, row.name, top3 ? medal[i] : null);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fitLine(ctx, cleanText(row.name) || 'Usuario', 'CastBold', 24, 380, 13), 206, cy + 9);
    // Barra
    const bx = 620;
    const bw = 330;
    roundRect(ctx, bx, cy - 5, bw, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    const share = Math.max(0.03, Math.sqrt(Math.max(0, Number(row.total) || 0) / max));
    const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    bg.addColorStop(0, top3 ? medal[i] : BRAND.orange);
    bg.addColorStop(1, top3 ? rgba(medal[i], 0.5) : rgba(BRAND.sea, 0.8));
    roundRect(ctx, bx, cy - 5, bw * share, 10, 5);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.font = '26px CastBlack';
    ctx.fillStyle = top3 ? '#FFF4D6' : '#FFFFFF';
    ctx.fillText(fmt(row.total, opts.currency), W - 84, cy + 9);
    ctx.textAlign = 'left';
  });
  return canvas.toBuffer('image/png');
}

module.exports = { balanceCard, receiptCard, leaderboardCard, tierOf, fmt };
