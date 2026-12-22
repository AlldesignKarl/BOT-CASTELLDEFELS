/**
 * Tarjeta del ticket recién abierto (con el mismo diseño premium que la bienvenida):
 * logo del servidor, categoría con su emoji, número del ticket, quién lo ha abierto y cuándo.
 * Si no se puede dibujar devuelve null y el ticket sale igual, sin imagen.
 */
const { lib, fetchImage, cleanText, rgba } = require('./images');
const { BRAND, spacedText, fitLine } = require('./premium');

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
  const S = require('./scene');
  const wanted = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : BRAND.sea;
  const accent = S.readable(wanted);
  const W = 1400;
  const H = 560;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const [avatar, emojiImg] = await Promise.all([fetchImage(opts.avatarUrl), fetchImage(emojiUrl(opts.emoji))]);
  await S.backdrop(ctx, W, H, 'tickets', wanted);

  const x = 70;
  const maxW = 680;
  await S.brandRow(ctx, x, 50, { name: opts.serverName || 'Servidor de rol', icon: opts.serverIcon, accent, eyebrow: opts.fundacion ? 'Soporte · Fundación' : 'Centro de soporte' });

  // Categoría (con su emoji) en grande
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  S.kicker(ctx, 'TICKET DE', x, 174, accent, maxW, 24);
  const cat = cleanText(opts.category || 'Soporte').toUpperCase() || 'SOPORTE';
  const off = emojiImg ? 92 : 0;
  const t = S.layoutTitle(ctx, cat, maxW - off, { one: 88, two: 60, min: 30 });
  const block = t.size * 0.76 + (t.lines.length - 1) * t.size * 1.04;
  const mid = 252;
  if (emojiImg) {
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.6);
    ctx.shadowBlur = 22;
    ctx.drawImage(emojiImg, x, mid - 38, 76, 76);
    ctx.restore();
  }
  S.bigTitle(ctx, t.lines, x + off - 3, mid - block / 2 + t.size * 0.76, t.size, accent);

  // Quién lo ha abierto
  const r = 45;
  const ay = 378;
  const who = tidyName(opts.userName) || cleanText(opts.userTag) || 'Usuario';
  S.portrait(ctx, avatar, x + r + 8, ay, r, accent, { letter: who[0].toUpperCase() });
  const tx = x + r * 2 + 44;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 10;
  ctx.font = '16px CastBold';
  ctx.fillStyle = S.mix(accent, '#FFFFFF', 0.45);
  spacedText(ctx, 'ABIERTO POR', tx, ay - 24, 3);
  const name = fitLine(ctx, who, 'CastBlack', 38, maxW - (tx - x), 17);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(name, tx, ay + 14);
  if (opts.userTag) {
    const tag = fitLine(ctx, `@${cleanText(opts.userTag)}`, 'CastSemi', 21, maxW - (tx - x), 12);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText(tag, tx, ay + 44);
  }
  ctx.restore();

  S.chips(ctx, x, H - 96, [
    ['ABIERTO', '#22C55E'],
    [`Nº ${String(opts.number || 0).padStart(4, '0')}`, accent],
    [whenText(opts.createdAt || Date.now(), opts.timeZone)],
  ], maxW);
  return canvas.toBuffer('image/jpeg', 90);
}

module.exports = { ticketCard, _emojiUrl: emojiUrl, _tidyName: tidyName };
