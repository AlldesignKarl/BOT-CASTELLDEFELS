/**
 * Imagen del panel de donaciones (1280×720): foto de fondo, el nombre del servidor arriba,
 * «DONACIONES» en grande, «APOYA EL SERVIDOR», tres ventajas con iconos en 3D,
 * el botón «¡DONA AHORA!» y un regalo. Va abajo del mensaje (imagen del embed).
 */
const fs = require('fs');
const path = require('path');
const { lib, fetchImage, drawCover, fitText, cleanText, rgba } = require('./images');
const { premiumBackground, serverBadge, spacedText, loadDefaultPhoto, mix, BRAND } = require('./premium');

const ASSETS = path.join(__dirname, '..', '..', '..', 'assets');
const cache = require('./bitmaps').bitmapCache();
async function asset(canvasLib, name) {
  if (cache.has(name)) return cache.get(name);
  let img = null;
  try { img = await canvasLib.loadImage(fs.readFileSync(path.join(ASSETS, name))); } catch { img = null; }
  cache.set(name, img);
  return img;
}

/** Tono (0-360) de un color #rrggbb. */
function hueOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
  if (!d) return 210;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

const DEFAULT_PERKS = ['Beneficios exclusivos', 'Apoyo al desarrollo', 'Un servidor mejor'];

/** Línea fina que se desvanece hacia un lado. */
function fadeLine(ctx, x1, x2, y, color, h = 2) {
  const g = ctx.createLinearGradient(x1, 0, x2, 0);
  g.addColorStop(0, rgba(color, 0.9));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(Math.min(x1, x2), y - h / 2, Math.abs(x2 - x1), h);
}

/** Corazón de contorno. */
function heart(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s * 0.95, -s * 0.25, -s * 0.5, -s * 0.95, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.5, -s * 0.95, s * 0.95, -s * 0.25, 0, s * 0.35);
  ctx.closePath();
  ctx.lineWidth = s * 0.13;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

/** Pincelada de color bajo el subtítulo (más gruesa en el centro). */
function brush(ctx, cx, y, w, color) {
  ctx.save();
  ctx.shadowColor = rgba(color, 0.6);
  ctx.shadowBlur = 14;
  const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(0.25, color);
  g.addColorStop(0.75, mix(color, '#FFFFFF', 0.25));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, y);
  ctx.quadraticCurveTo(cx, y - 7, cx + w / 2, y - 2);
  ctx.quadraticCurveTo(cx, y + 5, cx - w / 2, y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Nieve cayendo (siempre igual para el mismo servidor). */
function snowfall(ctx, W, H, seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
  ctx.save();
  for (let i = 0; i < 170; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = rnd() < 0.85 ? 0.8 + rnd() * 1.6 : 2.4 + rnd() * 2.2;
    ctx.globalAlpha = 0.35 + rnd() * 0.55;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(255,255,255,0.8)';
    ctx.shadowBlur = r > 2.4 ? 6 : 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Guirnalda de luces de colores colgando de arriba. */
function garland(ctx, W) {
  const cols = ['#FF3B3B', '#FFC43D', '#3BD16F', '#3B9CFF', '#FF6AD5'];
  const spans = 6;
  const sw = W / spans;
  ctx.save();
  ctx.strokeStyle = 'rgba(20,40,24,0.95)';
  ctx.lineWidth = 3;
  let n = 0;
  for (let i = 0; i < spans; i++) {
    const x0 = i * sw;
    const x1 = x0 + sw;
    const sag = 26;
    ctx.beginPath();
    ctx.moveTo(x0, -4);
    ctx.quadraticCurveTo(x0 + sw / 2, sag * 2 - 4, x1, -4);
    ctx.stroke();
    for (let k = 1; k <= 5; k++) {
      const t = k / 6;
      const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (x0 + sw / 2) + t * t * x1;
      const y = (1 - t) * (1 - t) * -4 + 2 * (1 - t) * t * (sag * 2 - 4) + t * t * -4;
      const c = cols[n++ % cols.length];
      ctx.save();
      ctx.translate(x, y + 9);
      ctx.fillStyle = '#2A3A2E';
      ctx.fillRect(-3, -9, 6, 6);
      ctx.shadowColor = c;
      ctx.shadowBlur = 18;
      const g = ctx.createRadialGradient(-2, 0, 1, 0, 3, 9);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.35, c);
      g.addColorStop(1, mix(c, '#000000', 0.35));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 4, 6, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * opts: { serverName, logoUrl, accent, background, subtitle, button, perks: [3 textos], title, christmas, titleStyle: 'moderna'|'cursiva' }
 */
async function donationCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : '#A855F7';
  const light = mix(accent, '#FFFFFF', 0.35);
  const W = 1280;
  const H = 720;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const custom = opts.background ? await fetchImage(opts.background) : null;
  const xmas = opts.christmas !== false;
  // Objetos 3D propios; si falta alguno, el dibujo de antes
  const pick = async (name, file) => (await require('./scene').hero(name)) || asset(canvasLib, file);
  const [bg, gift, diamond, rocket, star, tree, flake] = await Promise.all([
    custom || loadDefaultPhoto(canvasLib), pick('giveaway', 'gift-3d.png'),
    pick('donations', 'diamond-3d.png'), pick('rocket', 'rocket-3d.png'), pick('star', 'star-3d.png'),
    xmas ? pick('tree', 'xmas-tree-3d.png') : null, xmas ? asset(canvasLib, 'snowflake-3d.png') : null,
  ]);
  const cx = W / 2;
  // Tono del diamante: el 3D es rosa (330) y el dibujo antiguo celeste (205)
  const gemFilter = `hue-rotate(${Math.round(hueOf(accent) - (diamond?.width === 512 ? 330 : 205))}deg) saturate(1.15) brightness(1.15)`;

  // ── Fondo: la foto con un tono del color, centro más oscuro para que se lea ──
  ctx.fillStyle = '#04060C';
  ctx.fillRect(0, 0, W, H);
  if (bg) drawCover(ctx, bg, 0, 0, W, H);
  else premiumBackground(ctx, W, H, accent, BRAND.sea);
  ctx.fillStyle = 'rgba(3,6,16,0.35)';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = rgba(accent, 0.35);
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  const center = ctx.createRadialGradient(cx, H * 0.45, 40, cx, H * 0.45, W * 0.42);
  center.addColorStop(0, 'rgba(2,4,12,0.62)');
  center.addColorStop(1, 'rgba(2,4,12,0)');
  ctx.fillStyle = center;
  ctx.fillRect(0, 0, W, H);
  const vig = ctx.createRadialGradient(cx, H / 2, H * 0.35, cx, H / 2, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  if (xmas) snowfall(ctx, W, H, opts.serverName || 'astrix');

  // ── Nombre del servidor (la última palabra en color), con el logo encima ──
  const name = (cleanText(opts.serverName) || 'Servidor de rol').toUpperCase();
  const words = name.split(' ');
  const last = words.length > 1 ? words.pop() : '';
  const first = words.join(' ');
  const logoY = 50;
  await serverBadge(ctx, cx - 30, logoY, 60, { iconUrl: opts.logoUrl, name: opts.serverName, accent });
  const nameSp = 6;
  let ns = 40;
  const full = last ? `${first} ${last}` : first;
  const measure = () => { ctx.font = `${ns}px CastSemi`; return ctx.measureText(full).width + nameSp * (full.length - 1); };
  while (measure() > W - 560 && ns > 20) ns -= 2;
  const nW = measure();
  const ny = 168;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 12;
  const nx = cx - nW / 2;
  ctx.fillStyle = '#FFFFFF';
  const firstW = spacedText(ctx, first, nx, ny, nameSp, 'left');
  if (last) {
    ctx.shadowColor = rgba(accent, 0.6);
    ctx.fillStyle = light;
    spacedText(ctx, last, nx + firstW + ctx.measureText(' ').width + nameSp * 2, ny, nameSp, 'left');
  }
  ctx.restore();
  fadeLine(ctx, cx - nW / 2 - 24, cx - nW / 2 - 250, ny - ns * 0.34, light);
  fadeLine(ctx, cx + nW / 2 + 24, cx + nW / 2 + 250, ny - ns * 0.34, light);

  // ── «DONACIONES»: letra moderna (fina y espaciada) o cursiva elegante ──
  const script = opts.titleStyle !== 'moderna';
  const ty = 318;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  if (script) {
    const raw = cleanText(opts.title) || 'Donaciones';
    const title = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
    ctx.textAlign = 'center';
    const ts = fitText(ctx, title, 'CastScript', 170, W - 300, 70);
    ctx.shadowColor = rgba(accent, 0.9);
    ctx.shadowBlur = 34;
    ctx.fillStyle = rgba(accent, 0.75);
    ctx.fillText(title, cx, ty + 4);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 8;
    const tg = ctx.createLinearGradient(0, ty - ts * 0.8, 0, ty + ts * 0.1);
    tg.addColorStop(0, '#FFFFFF');
    tg.addColorStop(0.6, '#F3EEFF');
    tg.addColorStop(1, mix(accent, '#FFFFFF', 0.55));
    ctx.fillStyle = tg;
    ctx.fillText(title, cx, ty);
  } else {
    const title = (cleanText(opts.title) || 'Donaciones').toUpperCase();
    const spacing = 16;
    let ts = 112;
    const tw = () => { ctx.font = `${ts}px CastSemi`; return ctx.measureText(title).width + spacing * (title.length - 1); };
    while (tw() > W - 300 && ts > 50) ts -= 2;
    ctx.shadowColor = rgba(accent, 0.85);
    ctx.shadowBlur = 36;
    ctx.fillStyle = rgba(accent, 0.6);
    spacedText(ctx, title, cx, ty, spacing, 'center');
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 8;
    const tg = ctx.createLinearGradient(0, ty - ts * 0.75, 0, ty);
    tg.addColorStop(0, '#FFFFFF');
    tg.addColorStop(0.55, '#F1ECFA');
    tg.addColorStop(1, mix(accent, '#FFFFFF', 0.5));
    ctx.fillStyle = tg;
    spacedText(ctx, title, cx, ty, spacing, 'center');
  }
  ctx.restore();

  // ── «APOYA EL SERVIDOR» y pincelada ──
  const sub = (cleanText(opts.subtitle) || 'Apoya el servidor').toUpperCase();
  ctx.save();
  ctx.font = '26px CastRegular';
  let ss = 26;
  while (ctx.measureText(sub).width + 14 * (sub.length - 1) > W - 420 && ss > 14) { ss -= 1; ctx.font = `${ss}px CastRegular`; }
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#FFFFFF';
  spacedText(ctx, sub, cx, ty + 58, 14, 'center');
  ctx.restore();
  brush(ctx, cx, ty + 86, 420, accent);

  // ── Tres ventajas con iconos ──
  const perks = (Array.isArray(opts.perks) ? opts.perks : DEFAULT_PERKS).map((t) => cleanText(t)).filter(Boolean).slice(0, 3);
  while (perks.length < 3) perks.push(DEFAULT_PERKS[perks.length]);
  const icons = [diamond, rocket, star];
  const colW = 240;
  const py = 470;
  perks.forEach((p, i) => {
    const x = cx + (i - 1) * colW;
    const ic = icons[i];
    if (ic) {
      ctx.save();
      ctx.shadowColor = rgba(accent, 0.7);
      ctx.shadowBlur = 18;
      if (ic === diamond) ctx.filter = gemFilter;
      ctx.drawImage(ic, x - 48, py - 58, 96, 96);
      ctx.filter = 'none';
      ctx.restore();
    }
    const ws = p.toUpperCase().split(' ');
    const l2 = ws.length > 1 ? ws.pop() : '';
    const l1 = ws.join(' ');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 8;
    fitText(ctx, l1, 'CastSemi', 19, colW - 30, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(l1, x, py + 62);
    if (l2) {
      fitText(ctx, l2, 'CastSemi', 19, colW - 30, 12);
      ctx.fillStyle = light;
      ctx.fillText(l2, x, py + 88);
    }
    ctx.restore();
    if (i < 2) {
      const sx = x + colW / 2;
      const g = ctx.createLinearGradient(0, py - 40, 0, py + 100);
      g.addColorStop(0, rgba(light, 0));
      g.addColorStop(0.5, rgba(light, 0.85));
      g.addColorStop(1, rgba(light, 0));
      ctx.fillStyle = g;
      ctx.fillRect(sx - 1, py - 40, 2, 140);
    }
  });

  // ── Botón «¡DONA AHORA!» ──
  const btn = (cleanText(opts.button) || '¡Dona ahora!').toUpperCase();
  const by = 640;
  const bh = 78;
  ctx.save();
  ctx.font = '30px CastSemi';
  let bs = 30;
  const bw0 = () => ctx.measureText(btn).width + 8 * (btn.length - 1);
  while (bw0() > 440 && bs > 18) { bs -= 1; ctx.font = `${bs}px CastSemi`; }
  const textW = bw0();
  const bw = Math.max(420, textW + 150);
  const bx = cx - bw / 2;
  fadeLine(ctx, bx - 12, bx - 200, by, light);
  fadeLine(ctx, bx + bw + 12, bx + bw + 200, by, light);
  ctx.beginPath();
  ctx.roundRect(bx, by - bh / 2, bw, bh, bh / 2);
  const bgG = ctx.createLinearGradient(0, by - bh / 2, 0, by + bh / 2);
  bgG.addColorStop(0, 'rgba(10,18,40,0.88)');
  bgG.addColorStop(1, 'rgba(4,8,20,0.92)');
  ctx.fillStyle = bgG;
  ctx.shadowColor = rgba(accent, 0.75);
  ctx.shadowBlur = 26;
  ctx.fill();
  ctx.shadowBlur = 12;
  ctx.lineWidth = 3;
  ctx.strokeStyle = light;
  ctx.stroke();
  ctx.restore();
  const hx = cx - (textW + 64) / 2 + 22;
  heart(ctx, hx, by + 4, 40, '#FFFFFF');
  ctx.save();
  ctx.font = `${bs}px CastSemi`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = rgba(accent, 0.6);
  ctx.shadowBlur = 8;
  spacedText(ctx, btn, hx + 42, by + 2, 8, 'left');
  ctx.restore();

  // ── Regalo abajo a la derecha y diamantes flotando arriba a la derecha ──
  if (gift) {
    ctx.save();
    ctx.translate(W - 130, H - 120);
    ctx.rotate(-0.12);
    ctx.shadowColor = rgba(accent, 0.7);
    ctx.shadowBlur = 40;
    ctx.drawImage(gift, -125, -125, 250, 250);
    ctx.restore();
  }
  if (diamond) {
    for (const [x, y, s, r, a] of [[W - 160, 138, 170, 0.2, 1]]) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y);
      ctx.rotate(r);
      ctx.shadowColor = rgba(accent, 0.8);
      ctx.shadowBlur = 24;
      ctx.filter = gemFilter;
      ctx.drawImage(diamond, -s / 2, -s / 2, s, s);
      ctx.filter = 'none';
      ctx.restore();
    }
  }
  if (xmas) {
    if (tree) {
      ctx.save();
      ctx.shadowColor = 'rgba(255,214,120,0.55)';
      ctx.shadowBlur = 36;
      ctx.drawImage(tree, 26, H - 262, 240, 240);
      ctx.restore();
    }
    if (flake) {
      for (const [x, y, sz, r, a] of [[W - 350, 92, 46, 0.3, 0.9], [W - 40, 150, 38, -0.4, 0.8], [150, 210, 40, 0.2, 0.75], [70, 330, 30, -0.5, 0.6], [W - 210, 300, 30, 0.6, 0.6]]) {
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(x, y);
        ctx.rotate(r);
        ctx.shadowColor = 'rgba(190,225,255,0.9)';
        ctx.shadowBlur = 16;
        ctx.drawImage(flake, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }
    }
    garland(ctx, W);
  }
  return canvas.toBuffer('image/jpeg', 90);
}

module.exports = { donationCard, DEFAULT_PERKS };
