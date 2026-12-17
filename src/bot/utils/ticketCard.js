/**
 * Tarjeta del ticket recién abierto (con el mismo diseño premium que la bienvenida):
 * logo del servidor, categoría con su emoji, número del ticket, quién lo ha abierto y cuándo.
 * Si no se puede dibujar devuelve null y el ticket sale igual, sin imagen.
 */
const { lib, fetchImage, roundRect, drawCover, fitText, cleanText, rgba } = require('./images');
const { BRAND, premiumBackground, brandLine, gradientText, pill, serverBadge, spacedText, barcode, drawGlyph, fitLine } = require('./premium');

const CUSTOM_EMOJI = /^<(a?):\w{2,32}:(\d{16,21})>$/;

/** Imagen del emoji de la categoría: emoji del servidor (CDN de Discord) o Twemoji. */
function emojiUrl(emoji) {
  const s = String(emoji || '').trim();
  if (!s) return null;
  const m = s.match(CUSTOM_EMOJI);
  if (m) return `https://cdn.discordapp.com/emojis/${m[2]}.png?size=128`;
  if (s.length > 16) return null;
  const raw = s.includes('\u200D') ? s : s.replace(/\uFE0F/g, '');
  const cps = [...raw].map((c) => c.codePointAt(0).toString(16)).join('-');
  return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/72x72/${cps}.png`;
}

/** Nombre para la tarjeta: sin emojis (la fuente no los tiene) ni los adornos que se quedan vacíos (『』, [], ||...). */
function tidyName(raw) {
  let t = cleanText(raw);
  for (let i = 0; i < 3; i++) t = t.replace(/[『「《【〖\[(｢⟦]\s*[』」》】〗\])｣⟧]/gu, '').replace(/\|\s*\|/g, '');
  return t.replace(/^[\s•·|\-_~:.]+|[\s•·|\-_~:.]+$/g, '').replace(/\s{2,}/g, ' ').trim();
}

function whenText(ms, timeZone) {
  const opts = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false };
  try { return new Intl.DateTimeFormat('es-ES', { ...opts, timeZone: timeZone || 'Europe/Madrid' }).format(new Date(ms)).replace(',', ' ·'); } catch { return new Intl.DateTimeFormat('es-ES', opts).format(new Date(ms)).replace(',', ' ·'); }
}

/**
 * opts: { number, category, emoji, userName, userTag, avatarUrl, serverName, serverIcon, accent, createdAt, timeZone, fundacion }
 */
async function ticketCard(opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : BRAND.sea;
  const W = 1200;
  const H = 440;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const [avatar, emojiImg] = await Promise.all([fetchImage(opts.avatarUrl), fetchImage(emojiUrl(opts.emoji))]);
  premiumBackground(ctx, W, H, accent, BRAND.orange);

  // ── Ticket de cristal con resguardo troquelado ──
  const X0 = 28;
  const Y0 = 28;
  const PW = W - 56;
  const PH = H - 56;
  const SX = X0 + PW - 300;
  const layer = canvasLib.createCanvas(W, H);
  const l = layer.getContext('2d');
  roundRect(l, X0, Y0, PW, PH, 28);
  const glass = l.createLinearGradient(X0, Y0, X0 + PW, Y0 + PH);
  glass.addColorStop(0, 'rgba(24,24,30,0.84)');
  glass.addColorStop(1, 'rgba(9,9,13,0.9)');
  l.fillStyle = glass;
  l.fill();
  l.save();
  roundRect(l, X0, Y0, PW, PH, 28);
  l.clip();
  const holo = l.createLinearGradient(SX, Y0, X0 + PW, Y0 + PH);
  holo.addColorStop(0, rgba(accent, 0.22));
  holo.addColorStop(0.5, rgba(BRAND.amber, 0.1));
  holo.addColorStop(1, rgba(BRAND.orange, 0.2));
  l.fillStyle = holo;
  l.fillRect(SX, Y0, X0 + PW - SX, PH);
  l.restore();
  // Muescas del troquel
  l.globalCompositeOperation = 'destination-out';
  for (const cy of [Y0, Y0 + PH]) { l.beginPath(); l.arc(SX, cy, 22, 0, Math.PI * 2); l.fill(); }
  l.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  // Borde con degradado de marca
  ctx.save();
  roundRect(ctx, X0 + 0.75, Y0 + 0.75, PW - 1.5, PH - 1.5, 28);
  const edge = ctx.createLinearGradient(X0, Y0, X0 + PW, Y0 + PH);
  edge.addColorStop(0, rgba(accent, 0.75));
  edge.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  edge.addColorStop(1, rgba(BRAND.orange, 0.7));
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  // Línea de corte punteada
  ctx.save();
  ctx.setLineDash([3, 9]);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(SX, Y0 + 32);
  ctx.lineTo(SX, Y0 + PH - 32);
  ctx.stroke();
  ctx.restore();

  // ── Lado izquierdo ──
  const x = 72;
  const maxW = SX - x - 44;
  await serverBadge(ctx, x, 64, 56, { iconUrl: opts.serverIcon, name: opts.serverName, accent });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const sName = fitLine(ctx, cleanText(opts.serverName || 'Castelldefels RP').toUpperCase(), 'CastBold', 23, maxW - 80, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText(sName, x + 74, 92);
  ctx.font = '17px CastSemi';
  ctx.fillStyle = accent;
  spacedText(ctx, opts.fundacion ? 'CENTRO DE SOPORTE · FUNDACIÓN' : 'CENTRO DE SOPORTE', x + 74, 116, 2.5);

  ctx.font = '21px CastSemi';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  spacedText(ctx, 'TICKET DE', x, 178, 5);
  const cat = cleanText(opts.category || 'Soporte').toUpperCase();
  const catText = fitLine(ctx, cat, 'CastBlack', 66, maxW, 30);
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.55);
  ctx.shadowBlur = 26;
  gradientText(ctx, catText, x - 2, 244, ctx.measureText(catText).width);
  ctx.restore();

  // Quién lo ha abierto
  const ay = 282;
  const as = 78;
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.7);
  ctx.shadowBlur = 22;
  const ring = ctx.createLinearGradient(x, ay, x + as, ay + as);
  ring.addColorStop(0, BRAND.orange);
  ring.addColorStop(0.5, BRAND.amber);
  ring.addColorStop(1, accent);
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(x + as / 2, ay + as / 2, as / 2 + 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + as / 2, ay + as / 2, as / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  if (avatar) drawCover(ctx, avatar, x, ay, as, as);
  else {
    ctx.fillStyle = '#15151B';
    ctx.fillRect(x, ay, as, as);
    ctx.font = '34px CastBlack';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText((tidyName(opts.userName)[0] || '?').toUpperCase(), x + as / 2, ay + as / 2 + 2);
  }
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const tx = x + as + 24;
  ctx.font = '16px CastSemi';
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  spacedText(ctx, 'ABIERTO POR', tx, ay + 22, 3);
  const name = fitLine(ctx, tidyName(opts.userName) || cleanText(opts.userTag) || 'Usuario', 'CastBold', 32, maxW - as - 24, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(name, tx, ay + 58);
  if (opts.userTag) {
    const tag = fitLine(ctx, `@${cleanText(opts.userTag)}`, 'CastSemi', 19, maxW - as - 24, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(tag, tx, ay + 84);
  }
  brandLine(ctx, x, H - 62, 200, 5);

  // ── Resguardo (derecha) ──
  const cx = SX + (X0 + PW - SX) / 2;
  const halo = ctx.createRadialGradient(cx, 150, 0, cx, 150, 150);
  halo.addColorStop(0, rgba(accent, 0.35));
  halo.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(SX, Y0, X0 + PW - SX, 300);
  if (emojiImg) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    ctx.drawImage(emojiImg, cx - 52, 92, 104, 104);
    ctx.restore();
  } else {
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.9);
    ctx.shadowBlur = 24;
    drawGlyph(ctx, 'tickets', cx, 144, 120, rgba(accent, 0.95));
    ctx.restore();
    drawGlyph(ctx, 'tickets', cx, 144, 120, 'rgba(255,255,255,0.92)');
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '16px CastSemi';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  spacedText(ctx, 'Nº DE TICKET', cx, 240, 4, 'center');
  const num = `#${String(opts.number || 0).padStart(4, '0')}`;
  const size = fitText(ctx, num, 'CastBlack', 62, 230, 30);
  const nw = ctx.measureText(num).width;
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.6);
  ctx.shadowBlur = 22;
  gradientText(ctx, num, cx - nw / 2, 240 + size + 10, nw);
  ctx.restore();
  ctx.font = '17px CastSemi';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  const when = whenText(opts.createdAt || Date.now(), opts.timeZone);
  ctx.textAlign = 'center';
  ctx.fillText(when, cx, 346);
  ctx.textAlign = 'left';
  barcode(ctx, cx - 105, 362, 210, 22, `${opts.serverName}-${num}`, 'rgba(255,255,255,0.5)');

  // Estado: abierto (abajo a la derecha del lado izquierdo)
  ctx.font = '20px CastBold';
  const label = 'ABIERTO';
  const pw = ctx.measureText(label).width + 36 + 20;
  pill(ctx, SX - 44 - pw, H - 84, label, { size: 20, dot: '#22C55E', bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.45)', color: '#BBF7D0' });

  return canvas.toBuffer('image/png');
}

module.exports = { ticketCard, _emojiUrl: emojiUrl, _tidyName: tidyName };
