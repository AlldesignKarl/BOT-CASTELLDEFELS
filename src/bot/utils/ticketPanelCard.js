/**
 * Imagen del panel de tickets (1280×720): Castelldefels en la hora azul, dibujada con canvas
 * (castillo iluminado en la colina, el Garraf, la playa, farolas y palmeras, luna con rayos de luz),
 * con «TICKETS» grande, el nombre del servidor arriba y los iconos 3D de ticket y de soporte.
 * Con style 'foto' usa la foto azul de noche del servidor (la de las bienvenidas) de fondo.
 */
const fs = require('fs');
const path = require('path');
const { lib, rgba, fitText, cleanText, roundRect, fetchImage, drawCover } = require('./images');
const { spacedText, loadDefaultPhoto } = require('./premium');

const ASSETS = path.join(__dirname, '..', '..', '..', 'assets');
const cache = require('./bitmaps').bitmapCache();
async function asset(canvasLib, name) {
  if (cache.has(name)) return cache.get(name);
  let img = null;
  try { img = await canvasLib.loadImage(fs.readFileSync(path.join(ASSETS, name))); } catch { img = null; }
  cache.set(name, img);
  return img;
}

function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return () => { h ^= h << 13; h >>>= 0; h ^= h >> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
}

const BLUE = '#2F8CFF';
const CYAN = '#4FE3FF';
const GOLD = '#FFC94D';
const DEEP = '#061537';
const NIGHT = '#020713';
/** Foto real: «Castell i Església de Santa Maria de Castelldefels, vista general» (Wikimedia Commons). */
const SKYLINE_CREDIT = 'Foto: Segoviapaula · CC BY-SA 3.0 ES · modificada';

const quad = (t, a, b, c) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;

// ───────────────────────── Paisaje ─────────────────────────
function sky(ctx, W, HZ, rnd) {
  const g = ctx.createLinearGradient(0, 0, 0, HZ);
  g.addColorStop(0, '#01040F');
  g.addColorStop(0.3, '#051640');
  g.addColorStop(0.58, '#0B3685');
  g.addColorStop(0.82, '#1C6CCB');
  g.addColorStop(1, '#5CC8FF');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, HZ + 2);
  for (let i = 0; i < 190; i++) {
    const y = rnd() * HZ * 0.62;
    ctx.globalAlpha = (1 - y / (HZ * 0.62)) * (0.3 + rnd() * 0.7);
    ctx.fillStyle = rnd() < 0.2 ? '#BFE6FF' : '#FFFFFF';
    const r = rnd() < 0.08 ? 1.7 : 0.9;
    ctx.beginPath(); ctx.arc(rnd() * W, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Nubes finas iluminadas por la luna
  for (let i = 0; i < 11; i++) {
    const y = HZ * (0.5 + rnd() * 0.4);
    const x = rnd() * W;
    const w = 180 + rnd() * 360;
    const cg = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    cg.addColorStop(0, 'rgba(150,215,255,0)');
    cg.addColorStop(0.5, `rgba(170,225,255,${0.1 + rnd() * 0.14})`);
    cg.addColorStop(1, 'rgba(150,215,255,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(x, y, w / 2, 3 + rnd() * 6, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/** Luna grande detrás del título, con halo y rayos de luz. */
function moon(ctx, W, HZ, cx, cy, r) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Rayos
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.12;
    const spread = 0.045 + (i % 3) * 0.02;
    const len = W * 0.75;
    const rg = ctx.createRadialGradient(cx, cy, r, cx, cy, len);
    rg.addColorStop(0, `rgba(140,215,255,${i % 2 ? 0.12 : 0.2})`);
    rg.addColorStop(1, 'rgba(140,215,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a - spread) * len, cy + Math.sin(a - spread) * len);
    ctx.lineTo(cx + Math.cos(a + spread) * len, cy + Math.sin(a + spread) * len);
    ctx.closePath();
    ctx.fill();
  }
  const halo = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 3.2);
  halo.addColorStop(0, 'rgba(120,200,255,0.55)');
  halo.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, HZ);
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, HZ); ctx.clip();
  const mg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  mg.addColorStop(0, '#FFFFFF');
  mg.addColorStop(0.7, '#DDF3FF');
  mg.addColorStop(1, '#9ED8FF');
  ctx.shadowColor = 'rgba(160,220,255,1)';
  ctx.shadowBlur = 60;
  ctx.fillStyle = mg;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  // Cráteres suaves
  ctx.fillStyle = 'rgba(120,170,215,0.22)';
  for (const [dx, dy, rr] of [[-0.35, -0.2, 0.18], [0.25, 0.1, 0.13], [-0.05, 0.4, 0.1], [0.4, -0.35, 0.08], [-0.45, 0.25, 0.07]]) {
    ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, rr * r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function ridge(ctx, W, HZ, { color, base, amp, freq, phase, from = 0, to = W }) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(from, HZ + 2);
  for (let x = from; x <= to; x += 6) {
    const y = base - amp * (0.55 * Math.sin(x * freq + phase) + 0.3 * Math.sin(x * freq * 2.3 + phase * 1.7) + 0.15 * Math.sin(x * freq * 5.1 + phase * 0.4) + 0.6);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(to, HZ + 2);
  ctx.closePath();
  ctx.fill();
}

/** El castillo de Castelldefels sobre su colina, iluminado. */
function castle(ctx, W, HZ) {
  const sil = '#04102B';
  ctx.fillStyle = '#071A42';
  ctx.beginPath();
  ctx.moveTo(780, HZ + 2);
  ctx.bezierCurveTo(870, HZ - 40, 925, HZ - 112, 1010, HZ - 118);
  ctx.bezierCurveTo(1090, HZ - 122, 1150, HZ - 70, 1262, HZ - 20);
  ctx.lineTo(1280, HZ + 2);
  ctx.closePath();
  ctx.fill();
  const gy = HZ - 116;
  // Focos que iluminan el castillo desde abajo
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const up = ctx.createRadialGradient(1010, gy, 10, 1010, gy - 40, 190);
  up.addColorStop(0, 'rgba(255,190,90,0.35)');
  up.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = up;
  ctx.fillRect(820, gy - 230, 380, 260);
  ctx.restore();
  // Silueta con el borde de luz dorada
  ctx.save();
  ctx.shadowColor = 'rgba(255,190,90,0.75)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = sil;
  const crenel = (x, y, w, h, n) => {
    ctx.fillRect(x, y, w, h);
    const step = w / (n * 2 - 1);
    for (let i = 0; i < n; i++) ctx.fillRect(x + i * step * 2, y - step * 0.9, step, step * 0.9 + 1);
  };
  crenel(930, gy - 46, 160, 48, 9);
  crenel(912, gy - 88, 44, 90, 3);
  crenel(1062, gy - 74, 40, 76, 3);
  crenel(978, gy - 132, 58, 134, 4);
  ctx.fillRect(1102, gy - 34, 60, 36);
  ctx.beginPath(); ctx.moveTo(1098, gy - 34); ctx.lineTo(1132, gy - 54); ctx.lineTo(1166, gy - 34); ctx.closePath(); ctx.fill();
  ctx.fillRect(1146, gy - 82, 16, 50);
  ctx.beginPath(); ctx.moveTo(1143, gy - 82); ctx.lineTo(1154, gy - 100); ctx.lineTo(1165, gy - 82); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = sil; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(1007, gy - 140); ctx.lineTo(1007, gy - 170); ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(1008, gy - 170); ctx.lineTo(1030, gy - 163); ctx.lineTo(1008, gy - 156); ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.shadowColor = 'rgba(255,180,70,1)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#FFD27A';
  for (const [x, y, w, h] of [[996, gy - 110, 7, 12], [1012, gy - 110, 7, 12], [1004, gy - 76, 8, 14], [926, gy - 64, 6, 10], [1075, gy - 54, 6, 10], [955, gy - 28, 6, 9], [1045, gy - 28, 6, 9], [985, gy - 28, 6, 9], [1124, gy - 24, 5, 9], [1151, gy - 68, 5, 8]]) {
    roundRect(ctx, x, y, w, h, 2); ctx.fill();
  }
  ctx.restore();
}

/** Paseo marítimo: edificios bajos con luces en el horizonte. */
function town(ctx, W, HZ, rnd) {
  ctx.fillStyle = '#061639';
  const blocks = [];
  for (let x = 120; x < 880;) {
    const w = 16 + rnd() * 34;
    const h = 8 + rnd() * 32;
    blocks.push([x, w, h]);
    x += w + rnd() * 6;
  }
  for (const [x, w, h] of blocks) ctx.fillRect(x, HZ - h, w, h + 2);
  ctx.save();
  ctx.shadowBlur = 6;
  for (const [x, w, h] of blocks) {
    for (let yy = HZ - h + 4; yy < HZ - 3; yy += 6) {
      for (let xx = x + 3; xx < x + w - 3; xx += 6) {
        if (rnd() < 0.34) {
          const c = rnd();
          ctx.fillStyle = c < 0.55 ? '#FFD38A' : c < 0.8 ? '#FFFFFF' : '#8FE3FF';
          ctx.shadowColor = ctx.fillStyle;
          ctx.fillRect(xx, yy, 2, 2);
        }
      }
    }
  }
  ctx.restore();
}

function sea(ctx, W, HZ, BEACH, moonX, rnd) {
  const g = ctx.createLinearGradient(0, HZ, 0, BEACH);
  g.addColorStop(0, '#2A7FD6');
  g.addColorStop(0.22, '#0F3F8C');
  g.addColorStop(1, '#030C26');
  ctx.fillStyle = g;
  ctx.fillRect(0, HZ, W, BEACH - HZ + 4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Reflejo de la luna
  for (let y = HZ + 4; y < BEACH; y += 4 + (y - HZ) * 0.055) {
    const t = (y - HZ) / (BEACH - HZ);
    const w = 230 * (1 - t * 0.5) * (0.5 + rnd() * 0.65);
    const off = (rnd() - 0.5) * 46 * t;
    const lg = ctx.createLinearGradient(moonX - w, 0, moonX + w, 0);
    lg.addColorStop(0, 'rgba(170,230,255,0)');
    lg.addColorStop(0.5, `rgba(190,238,255,${0.7 * (1 - t) + 0.12})`);
    lg.addColorStop(1, 'rgba(170,230,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(moonX - w + off, y, w * 2, 1.6 + t * 2.2);
  }
  // Reflejos dorados del castillo y luces del pueblo
  for (let i = 0; i < 60; i++) {
    const x = 900 + rnd() * 240;
    const y = HZ + 4 + rnd() * (BEACH - HZ) * 0.55;
    ctx.fillStyle = `rgba(255,190,90,${0.12 + rnd() * 0.3})`;
    ctx.fillRect(x, y, 2, 3 + rnd() * 9);
  }
  for (let i = 0; i < 70; i++) {
    const x = 120 + rnd() * 760;
    const y = HZ + 4 + rnd() * (BEACH - HZ) * 0.45;
    ctx.fillStyle = `rgba(${rnd() < 0.6 ? '255,210,140' : '150,225,255'},${0.1 + rnd() * 0.28})`;
    ctx.fillRect(x, y, 1.5, 3 + rnd() * 7);
  }
  ctx.restore();
  const hl = ctx.createLinearGradient(0, 0, W, 0);
  hl.addColorStop(0, 'rgba(150,225,255,0)');
  hl.addColorStop(0.5, 'rgba(210,245,255,0.95)');
  hl.addColorStop(1, 'rgba(150,225,255,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, HZ, W, 2);
}

function beach(ctx, W, H, BEACH) {
  ctx.strokeStyle = 'rgba(180,235,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, BEACH - 4 + Math.sin(x / 55) * 4);
  ctx.stroke();
  const g = ctx.createLinearGradient(0, BEACH, 0, H);
  g.addColorStop(0, '#0B2350');
  g.addColorStop(1, '#020714');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, BEACH + 6);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, BEACH + Math.sin(x / 55) * 4 + 2);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
}

/** Farolas del paseo con su halo de luz. */
function lamps(ctx, W, BEACH) {
  for (let x = 330; x <= 960; x += 105) {
    const base = BEACH + 30;
    ctx.fillStyle = NIGHT;
    ctx.fillRect(x - 1.5, base - 44, 3, 44);
    ctx.fillRect(x - 7, base - 46, 14, 3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(x, base - 48, 1, x, base - 48, 34);
    hg.addColorStop(0, 'rgba(255,215,140,0.9)');
    hg.addColorStop(0.25, 'rgba(255,190,100,0.35)');
    hg.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(x, base - 48, 34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/** Palmera en silueta con un filo de luz azul. */
function palm(ctx, x, y, height, lean, size, rnd) {
  ctx.save();
  ctx.fillStyle = NIGHT;
  ctx.strokeStyle = NIGHT;
  ctx.shadowColor = 'rgba(80,190,255,0.6)';
  ctx.shadowBlur = 14;
  const tx = x + lean;
  const ty = y - height;
  const cx = x + lean * 0.15;
  const cy = y - height * 0.55;
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    pts.push([quad(t, x, cx, tx), quad(t, y, cy, ty), (1 - t) * 15 * size + 6 * size]);
  }
  ctx.beginPath();
  pts.forEach(([px, py, w], i) => (i ? ctx.lineTo(px - w / 2, py) : ctx.moveTo(px - w / 2, py)));
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0] + pts[i][2] / 2, pts[i][1]);
  ctx.closePath();
  ctx.fill();
  const fronds = 9;
  for (let f = 0; f < fronds; f++) {
    const ang = -Math.PI / 2 + (f / (fronds - 1) - 0.5) * Math.PI * 1.75 + (rnd() - 0.5) * 0.15;
    const len = (150 + rnd() * 60) * size;
    const ex = tx + Math.cos(ang) * len;
    const ey = ty + Math.sin(ang) * len * 0.55 + len * 0.42;
    const mx = tx + Math.cos(ang) * len * 0.55;
    const my = ty + Math.sin(ang) * len * 0.55 - 18 * size;
    ctx.lineWidth = 3.5 * size;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
    ctx.lineWidth = 2.6 * size;
    for (let i = 2; i <= 18; i++) {
      const t = i / 19;
      const px = quad(t, tx, mx, ex);
      const py = quad(t, ty, my, ey);
      const dx = 2 * (1 - t) * (mx - tx) + 2 * t * (ex - mx);
      const dy = 2 * (1 - t) * (my - ty) + 2 * t * (ey - my);
      const n = Math.hypot(dx, dy) || 1;
      const l = (1 - t * 0.7) * 34 * size;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + (-dy / n) * l * s * 0.8 + (dx / n) * l * 0.5, py + (dx / n) * l * s * 0.8 + (dy / n) * l * 0.5 + l * 0.35);
        ctx.stroke();
      }
    }
  }
  ctx.beginPath(); ctx.arc(tx - 6 * size, ty + 8 * size, 7 * size, 0, Math.PI * 2); ctx.arc(tx + 7 * size, ty + 9 * size, 7 * size, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Luces desenfocadas flotando (bokeh azul). */
function bokeh(ctx, W, H, rnd) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    if (Math.abs(x - W / 2) < 300 && y > 260 && y < 600) continue; // fuera del título
    const r = 3 + rnd() * rnd() * 26;
    const col = rnd() < 0.75 ? '90,200,255' : '255,205,120';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${col},${0.25 + rnd() * 0.35})`);
    g.addColorStop(0.7, `rgba(${col},0.08)`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Destello de 4 puntas. */
function sparkle(ctx, x, y, r, color = '#FFFFFF') {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
  ctx.restore();
}

/**
 * Convierte una foto en siluetas negras (edificios, castillo, palmeras) sobre un cielo azul:
 * lo oscuro pasa a negro y lo claro toma el degradado azul del cielo. Se adapta a cada foto.
 */
function silhouette(ctx, canvasLib, photo, W, H, alignY = 0.5) {
  const c = canvasLib.createCanvas(W, H);
  const x = c.getContext('2d');
  // Como «cover», pero eligiendo qué parte de la foto queda a la vista en vertical
  const sc = Math.max(W / photo.width, H / photo.height);
  const dw = photo.width * sc;
  const dh = photo.height * sc;
  x.drawImage(photo, (W - dw) / 2, (H - dh) * alignY, dw, dh);
  const data = x.getImageData(0, 0, W, H);
  const px = data.data;
  // Umbral según la propia foto (percentiles de luz)
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 16) hist[(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0]++;
  const total = hist.reduce((a, b) => a + b, 0);
  // Umbral de Otsu: separa el cielo (claro) de los edificios y árboles (oscuros)
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let sumB = 0; let wB = 0; let best = 0; let otsu = 128;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += v * hist[v];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; otsu = v; }
  }
  const lo = Math.max(0, otsu - 10);
  const hi = Math.min(255, otsu + 22);
  // Cielo: azul noche arriba, azul eléctrico y cian en el horizonte
  const stops = [[0, [2, 8, 32]], [0.3, [8, 36, 112]], [0.48, [28, 104, 220]], [0.6, [110, 205, 255]], [0.7, [175, 235, 255]], [0.8, [60, 150, 240]], [1, [10, 40, 110]]];
  const skyAt = (t) => {
    for (let k = 1; k < stops.length; k++) {
      if (t <= stops[k][0]) {
        const [t0, a] = stops[k - 1];
        const [t1, b] = stops[k];
        const f = (t - t0) / (t1 - t0);
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      }
    }
    return stops[stops.length - 1][1];
  };
  for (let yy = 0; yy < H; yy++) {
    const sk = skyAt(yy / H);
    for (let xx = 0; xx < W; xx++) {
      const i = (yy * W + xx) * 4;
      const l = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
      let t = (l - lo) / (hi - lo);
      t = t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
      px[i] = 1 + sk[0] * t;
      px[i + 1] = 2 + sk[1] * t;
      px[i + 2] = 6 + sk[2] * t;
    }
  }
  // Estrellas solo sobre el cielo (zonas claras de la mitad de arriba)
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 260; k++) {
    const sx = (r() * W) | 0;
    const sy = (r() * H * 0.42) | 0;
    const i = (sy * W + sx) * 4;
    if (px[i + 2] < 60) continue; // ahí hay silueta
    const a = (0.35 + r() * 0.65) * (1 - sy / (H * 0.42));
    const big = r() < 0.12;
    for (const [ox, oy, f] of big ? [[0, 0, 1], [1, 0, 0.5], [-1, 0, 0.5], [0, 1, 0.5], [0, -1, 0.5]] : [[0, 0, 1]]) {
      const j = ((sy + oy) * W + sx + ox) * 4;
      if (j < 0 || j >= px.length) continue;
      px[j] += (255 - px[j]) * a * f; px[j + 1] += (255 - px[j + 1]) * a * f; px[j + 2] += (255 - px[j + 2]) * a * f;
    }
  }
  x.putImageData(data, 0, 0);
  ctx.drawImage(c, 0, 0);
  // Brillo azul en el centro, detrás del título
  const glow = ctx.createRadialGradient(W / 2, 380, 40, W / 2, 380, 560);
  glow.addColorStop(0, 'rgba(80,180,255,0.35)');
  glow.addColorStop(1, 'rgba(80,180,255,0)');
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H); ctx.restore();
}

// ───────────────────────── Textos e iconos ─────────────────────────
function splitName(full) {
  const clean = cleanText(full) || 'Servidor';
  const m = clean.match(/^(.*?)[\s|·:-]*\b(rp|roleplay|role play)$/i);
  if (m && m[1].trim()) return { main: m[1].trim(), tag: 'Roleplay', full: clean };
  return { main: clean, tag: '', full: clean };
}

/** Pincelada azul irregular detrás de «TICKETS». */
function brush(ctx, x1, x2, y, h, rnd) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 28; i++) {
    const yy = y + (rnd() - 0.5) * h;
    const a = x1 + rnd() * 40;
    const b = x2 - rnd() * 60;
    const g = ctx.createLinearGradient(a, 0, b, 0);
    g.addColorStop(0, 'rgba(47,140,255,0)');
    g.addColorStop(0.15, `rgba(47,140,255,${0.25 + rnd() * 0.35})`);
    g.addColorStop(0.85, `rgba(79,227,255,${0.2 + rnd() * 0.35})`);
    g.addColorStop(1, 'rgba(79,227,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 4 + rnd() * 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a, yy + 6);
    ctx.quadraticCurveTo((a + b) / 2, yy - 10 - rnd() * 8, b, yy - 4);
    ctx.stroke();
  }
  ctx.restore();
}

const mixc = (a, b, t) => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

/**
 * Letras de metal cromado: sombra proyectada, canto con volumen, bisel con luz y cara
 * que refleja el cielo azul (como una pieza de metal pulido). El texto ya debe tener fuente y alineación.
 */
function chromeText(ctx, text, x, y, top, bottom, size, depth = 12) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = size * 0.16;
  ctx.shadowOffsetX = size * 0.03;
  ctx.shadowOffsetY = size * 0.08;
  ctx.fillStyle = '#000';
  ctx.fillText(text, x + depth * 0.5, y + depth);
  ctx.restore();
  for (let i = depth; i > 0; i--) {
    ctx.fillStyle = mixc('#6C8BB5', '#071022', i / depth);
    ctx.fillText(text, x + i * 0.5, y + i);
  }
  const bv = Math.max(1.2, size * 0.011);
  ctx.fillStyle = 'rgba(6,14,30,0.95)';
  ctx.fillText(text, x + bv, y + bv);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(text, x - bv, y - bv);
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(0.2, '#DCEAFF');
  g.addColorStop(0.43, '#8EA8CB');
  g.addColorStop(0.5, '#1E3150');
  g.addColorStop(0.55, '#8DB8EA');
  g.addColorStop(0.7, '#ECF5FF');
  g.addColorStop(0.86, '#B3C9E6');
  g.addColorStop(1, '#5F7799');
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
  // Reflejo brillante en la parte de arriba
  ctx.save();
  ctx.beginPath(); ctx.rect(x - 2000, top - 50, 4000, (bottom - top) * 0.3 + 50); ctx.clip();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Destello de luz realista (núcleo brillante y rayas finas, como un reflejo de cámara). */
function flare(ctx, x, y, r, warm = false) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const col = warm ? '255,215,150' : '170,220,255';
  const core = ctx.createRadialGradient(x, y, 0, x, y, r);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.15, `rgba(${col},0.8)`);
  core.addColorStop(1, `rgba(${col},0)`);
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  for (const [len, th, a] of [[r * 7, 1.6, 0.9], [r * 2.2, 1.2, 0.6]]) {
    for (const vertical of [false, true]) {
      if (vertical && len > r * 3) continue;
      const lg = vertical ? ctx.createLinearGradient(x, y - len, x, y + len) : ctx.createLinearGradient(x - len, y, x + len, y);
      lg.addColorStop(0, `rgba(${col},0)`);
      lg.addColorStop(0.5, `rgba(255,255,255,${a})`);
      lg.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = lg;
      if (vertical) ctx.fillRect(x - th / 2, y - len, th, len * 2);
      else ctx.fillRect(x - len, y - th / 2, len * 2, th);
    }
  }
  ctx.restore();
}

/** Haz de luz horizontal suave detrás del título. */
function lightStreak(ctx, cx, cy, w) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(cx, cy);
  ctx.scale(1, 0.16);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.62);
  g.addColorStop(0, 'rgba(110,190,255,0.55)');
  g.addColorStop(0.5, 'rgba(60,140,255,0.2)');
  g.addColorStop(1, 'rgba(60,140,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, w * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const lg = ctx.createLinearGradient(cx - w * 0.75, 0, cx + w * 0.75, 0);
  lg.addColorStop(0, 'rgba(150,210,255,0)');
  lg.addColorStop(0.5, 'rgba(220,240,255,0.8)');
  lg.addColorStop(1, 'rgba(150,210,255,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(cx - w * 0.75, cy - 1, w * 1.5, 2);
  ctx.restore();
}

function ticketsTitle(ctx, W, cy, text, rnd, script = true) {
  const family = script ? 'CastScript' : 'CastBlack';
  const size = script ? fitText(ctx, text, family, 236, 700, 110) : fitText(ctx, text, family, 200, 780, 90);
  ctx.font = `${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width;
  lightStreak(ctx, W / 2, cy + size * 0.1, w + 200);
  ctx.save();
  ctx.translate(W / 2, cy + (script ? size * 0.04 : 0));
  if (script) ctx.rotate(-0.05);
  else ctx.transform(1, 0, -0.2, 1, 0, 0);
  chromeText(ctx, text, 0, 0, -size * (script ? 0.42 : 0.38), size * (script ? 0.3 : 0.38), size, script ? 13 : 12);
  ctx.restore();
  flare(ctx, W / 2 + w * 0.28, cy - size * 0.33, 16);
  flare(ctx, W / 2 - w * 0.36, cy + size * 0.18, 9);
  return size;
}

/** Contorno de un ticket con las dos muescas redondas de la matriz. */
function ticketPath(ctx, w, h, r, stubX, notch) {
  const x0 = -w / 2;
  const y0 = -h / 2;
  const x1 = w / 2;
  const y1 = h / 2;
  const sx = x0 + stubX;
  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(sx - notch, y0);
  ctx.arc(sx, y0, notch, Math.PI, 0, true);
  ctx.lineTo(x1 - r, y0);
  ctx.arcTo(x1, y0, x1, y0 + r, r);
  ctx.lineTo(x1, y1 - r);
  ctx.arcTo(x1, y1, x1 - r, y1, r);
  ctx.lineTo(sx + notch, y1);
  ctx.arc(sx, y1, notch, 0, Math.PI, true);
  ctx.lineTo(x0 + r, y1);
  ctx.arcTo(x0, y1, x0, y1 - r, r);
  ctx.lineTo(x0, y0 + r);
  ctx.arcTo(x0, y0, x0 + r, y0, r);
  ctx.closePath();
}

/** Ticket de verdad: lámina dorada (o plateada) con relieve, borde, perforado, número de serie y código de barras. */
function realTicket(ctx, cx, cy, w, h, rot, { metal = 'gold', serial = '000127', label = 'SOPORTE', sub = '' } = {}, rnd = Math.random) {
  const gold = metal === 'gold';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  const stubX = w * 0.72;
  const notch = h * 0.12;
  const r = 12;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetX = 14;
  ctx.shadowOffsetY = 24;
  ticketPath(ctx, w, h, r, stubX, notch);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.restore();
  ticketPath(ctx, w, h, r, stubX, notch);
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  const stops = gold
    ? ['#7A4E0E', '#E3B145', '#FFF1BE', '#D29C34', '#F6D47A', '#A8721B', '#5E3A0C']
    : ['#4E5E78', '#BFCDE2', '#FFFFFF', '#93A8C6', '#E2ECF9', '#71859F', '#3A475C'];
  [0, 0.17, 0.33, 0.5, 0.67, 0.85, 1].forEach((p, i) => g.addColorStop(p, stops[i]));
  ctx.fillStyle = g;
  ctx.fillRect(-w, -h, w * 2, h * 2);
  // Textura de la lámina (grano fino)
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(-w / 2 + rnd() * w, -h / 2 + rnd() * h, 1.2, 1.2);
  }
  // Líneas de guilloché (como en las entradas impresas)
  ctx.strokeStyle = gold ? 'rgba(110,70,10,0.16)' : 'rgba(40,55,80,0.16)';
  ctx.lineWidth = 1;
  for (let k = -h; k < h; k += 7) {
    ctx.beginPath();
    for (let xx = -w / 2; xx <= -w / 2 + stubX; xx += 6) ctx.lineTo(xx, k + Math.sin(xx / 14) * 4);
    ctx.stroke();
  }
  const ink = gold ? '#4A2E05' : '#1C2A40';
  const inkSoft = gold ? 'rgba(74,46,5,0.55)' : 'rgba(28,42,64,0.55)';
  // Bordes interiores dobles
  ctx.strokeStyle = inkSoft;
  ctx.lineWidth = 1.5;
  roundRect(ctx, -w / 2 + 9, -h / 2 + 9, stubX - 18 - notch * 0.4, h - 18, 7); ctx.stroke();
  ctx.lineWidth = 0.8;
  roundRect(ctx, -w / 2 + 13, -h / 2 + 13, stubX - 26 - notch * 0.4, h - 26, 5); ctx.stroke();
  roundRect(ctx, -w / 2 + stubX + 9 + notch * 0.4, -h / 2 + 9, w - stubX - 18 - notch * 0.4, h - 18, 7); ctx.lineWidth = 1.5; ctx.stroke();
  // Perforado
  ctx.fillStyle = gold ? 'rgba(60,35,5,0.6)' : 'rgba(20,30,50,0.6)';
  for (let yy = -h / 2 + notch + 6; yy < h / 2 - notch - 4; yy += 9) {
    ctx.beginPath(); ctx.arc(-w / 2 + stubX, yy, 2, 0, Math.PI * 2); ctx.fill();
  }
  // Texto con relieve (estampado en la lámina)
  const embossed = (txt, x, y, font, spacing) => {
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,250,225,0.75)';
    spacedText(ctx, txt, x + 1, y + 1.2, spacing, 'center');
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    spacedText(ctx, txt, x - 0.8, y - 0.8, spacing, 'center');
    ctx.fillStyle = ink;
    spacedText(ctx, txt, x, y, spacing, 'center');
  };
  const mx = -w / 2 + (stubX - notch * 0.4) / 2;
  embossed('TICKET', mx, -h * 0.13, `${Math.round(h * 0.27)}px CastBlack`, 4);
  // Rombos decorativos
  ctx.fillStyle = ink;
  for (const dx of [-1, 1]) {
    ctx.save(); ctx.translate(mx + dx * stubX * 0.33, h * 0.066); ctx.rotate(Math.PI / 4); ctx.fillRect(-3, -3, 6, 6); ctx.restore();
  }
  ctx.fillStyle = inkSoft;
  ctx.fillRect(mx - stubX * 0.28, h * 0.06, stubX * 0.56, 1.2);
  embossed(label.toUpperCase(), mx, h * 0.17, `${Math.round(h * 0.1)}px CastBold`, 3);
  if (sub) embossed(sub.toUpperCase(), mx, h * 0.31, `${Math.round(h * 0.072)}px CastSemi`, 2);
  // Matriz: número de serie en vertical y código de barras
  const sx = -w / 2 + stubX + (w - stubX) / 2;
  ctx.save();
  ctx.translate(sx - (w - stubX) * 0.2, 0);
  ctx.rotate(-Math.PI / 2);
  ctx.font = `${Math.round(h * 0.085)}px CastBold`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  spacedText(ctx, `Nº ${serial}`, 0, 0, 2, 'center');
  ctx.restore();
  ctx.fillStyle = ink;
  let bx = sx + (w - stubX) * 0.02;
  const bw = (w - stubX) * 0.32;
  while (bx < sx + (w - stubX) * 0.02 + bw) {
    const t = 1 + Math.floor(rnd() * 3);
    ctx.fillRect(bx, -h * 0.3, t, h * 0.6);
    bx += t + 1 + Math.floor(rnd() * 2);
  }
  // Luz: brillo arriba, sombra abajo y un reflejo en diagonal
  const lg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  lg.addColorStop(0, 'rgba(255,255,255,0.32)');
  lg.addColorStop(0.45, 'rgba(255,255,255,0)');
  lg.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = lg;
  ctx.fillRect(-w, -h, w * 2, h * 2);
  ctx.save();
  ctx.rotate(-0.5);
  const sg = ctx.createLinearGradient(-w * 0.25, 0, w * 0.05, 0);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.5, 'rgba(255,255,255,0.38)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(-w * 0.25, -h * 2, w * 0.3, h * 4);
  ctx.restore();
  ctx.restore();
  // Canto fino con luz
  ticketPath(ctx, w, h, r, stubX, notch);
  const eg = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  eg.addColorStop(0, 'rgba(255,255,255,0.75)');
  eg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.strokeStyle = eg;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

/** Corta un texto en líneas que quepan en maxW. */
function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const wd of words) {
    const t = cur ? `${cur} ${wd}` : wd;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Ventana de chat realista: cristal oscuro, cabecera del soporte y burbujas de mensajes. */
function chatWindow(ctx, x, y, w, h, { logo = null, title = 'Soporte' } = {}) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(0.045);
  ctx.translate(-w / 2, -h / 2);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 22;
  roundRect(ctx, 0, 0, w, h, 22);
  ctx.fillStyle = '#0A1326';
  ctx.fill();
  ctx.restore();
  roundRect(ctx, 0, 0, w, h, 22);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1A2A4A');
  bg.addColorStop(1, '#0B1427');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  roundRect(ctx, 0, 0, w, h, 22);
  ctx.clip();
  // Reflejo del cristal
  const gl = ctx.createLinearGradient(0, 0, w, h);
  gl.addColorStop(0, 'rgba(255,255,255,0.14)');
  gl.addColorStop(0.35, 'rgba(255,255,255,0.02)');
  gl.addColorStop(0.36, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(0, 0, w, h);
  // Cabecera
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(0, 0, w, 52);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 52, w, 1);
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(30, 26, 15, 0, Math.PI * 2); ctx.clip();
  if (logo) drawCover(ctx, logo, 15, 11, 30, 30);
  else { ctx.fillStyle = BLUE; ctx.fillRect(15, 11, 30, 30); }
  ctx.restore();
  ctx.fillStyle = '#3BD16F';
  ctx.beginPath(); ctx.arc(41, 37, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#1A2A4A'; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '15px CastBold';
  ctx.fillText(title, 54, 24);
  ctx.fillStyle = 'rgba(190,210,235,0.8)';
  ctx.font = '11px CastRegular';
  ctx.fillText('En línea · responde rápido', 54, 40);
  // Burbujas
  const bubble = (text, side, top, colors) => {
    ctx.font = '13px CastSemi';
    const lines = wrap(ctx, text, w * 0.62);
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 22;
    const bh = lines.length * 17 + 14;
    const bx = side === 'left' ? 12 : w - 12 - bw;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    roundRect(ctx, bx, top, bw, bh, 14);
    const bgc = ctx.createLinearGradient(0, top, 0, top + bh);
    bgc.addColorStop(0, colors[0]);
    bgc.addColorStop(1, colors[1]);
    ctx.fillStyle = bgc;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#FFFFFF';
    lines.forEach((l, i) => ctx.fillText(l, bx + 11, top + 20 + i * 17));
    return top + bh;
  };
  let yy = bubble('Hola, necesito ayuda con una duda', 'left', 64, ['#2C3B58', '#243250']);
  yy = bubble('¡Abre un ticket y el staff te atiende enseguida!', 'right', yy + 8, ['#3A97FF', '#1F6BE0']);
  // Escribiendo...
  const ty = yy + 8;
  if (ty + 26 < h - 8) {
    roundRect(ctx, 12, ty, 50, 24, 12);
    ctx.fillStyle = '#2C3B58';
    ctx.fill();
    [0, 1, 2].forEach((i) => { ctx.fillStyle = `rgba(220,230,245,${0.9 - i * 0.25})`; ctx.beginPath(); ctx.arc(26 + i * 11, ty + 12, 3, 0, Math.PI * 2); ctx.fill(); });
  }
  // Borde del cristal
  roundRect(ctx, 0.5, 0.5, w - 1, h - 1, 22);
  const eg = ctx.createLinearGradient(0, 0, w, h);
  eg.addColorStop(0, 'rgba(255,255,255,0.45)');
  eg.addColorStop(0.5, 'rgba(140,200,255,0.25)');
  eg.addColorStop(1, 'rgba(255,255,255,0.08)');
  ctx.strokeStyle = eg;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function nameBlock(ctx, W, { main, tag }) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const up = main.toUpperCase();
  const size = fitText(ctx, up, 'CastBlack', 92, 820, 40);
  ctx.font = `${size}px CastBlack`;
  const y = 128;
  if (tag) {
    ctx.save();
    const top = y + 4;
    const half = 130;
    ctx.beginPath();
    ctx.moveTo(W / 2 - half, top); ctx.lineTo(W / 2 + half, top); ctx.lineTo(W / 2, top + 150); ctx.closePath();
    const tg = ctx.createLinearGradient(0, top, 0, top + 150);
    tg.addColorStop(0, 'rgba(47,140,255,0.95)');
    tg.addColorStop(1, 'rgba(20,40,140,0.6)');
    ctx.fillStyle = tg;
    ctx.shadowColor = rgba(CYAN, 0.95);
    ctx.shadowBlur = 26;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = CYAN;
    ctx.stroke();
    // Segundo filo dorado más fino, por dentro
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(W / 2 - half + 22, top + 12); ctx.lineTo(W / 2 + half - 22, top + 12); ctx.lineTo(W / 2, top + 128); ctx.closePath();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(GOLD, 0.8);
    ctx.stroke();
    ctx.restore();
  }
  chromeText(ctx, up, W / 2, y, y - size * 0.74, y + 2, size, 8);
  if (tag) {
    ctx.save();
    ctx.translate(W / 2, y + 52);
    ctx.rotate(-0.07);
    ctx.font = '60px CastScript';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,20,80,0.95)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(tag, 0, 0);
    ctx.restore();
  }
}

function subtitleBlock(ctx, W, y, full, subtitle) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = full.toUpperCase();
  ctx.font = `${fitText(ctx, label, 'CastBold', 24, 440, 14)}px CastBold`;
  const tw = ctx.measureText(label).width + label.length * 5;
  const pw = tw + 74;
  ctx.save();
  roundRect(ctx, W / 2 - pw / 2, y - 24, pw, 48, 24);
  const pg = ctx.createLinearGradient(W / 2 - pw / 2, 0, W / 2 + pw / 2, 0);
  pg.addColorStop(0, 'rgba(4,14,40,0.92)');
  pg.addColorStop(0.5, 'rgba(10,40,100,0.92)');
  pg.addColorStop(1, 'rgba(4,14,40,0.92)');
  ctx.fillStyle = pg;
  ctx.shadowColor = rgba(BLUE, 0.85);
  ctx.shadowBlur = 20;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(CYAN, 0.95);
  ctx.stroke();
  ctx.restore();
  // Rombos dorados a los lados de la píldora
  for (const s of [-1, 1]) {
    const dx = W / 2 + s * (pw / 2 + 22);
    ctx.save(); ctx.translate(dx, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = GOLD; ctx.shadowColor = GOLD; ctx.shadowBlur = 10;
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
    const lg = ctx.createLinearGradient(dx + s * 12, 0, dx + s * 110, 0);
    lg.addColorStop(0, rgba(CYAN, 0.8));
    lg.addColorStop(1, rgba(CYAN, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(Math.min(dx + s * 12, dx + s * 110), y - 1, 98, 2);
  }
  ctx.fillStyle = '#FFFFFF';
  spacedText(ctx, label, W / 2, y + 1, 5, 'center');
  const parts = cleanText(subtitle).split(/\s*[•·|]\s*/).filter(Boolean).slice(0, 5);
  if (!parts.length) return;
  ctx.font = '25px CastSemi';
  const gap = 46;
  const widths = parts.map((p) => {
    const chars = [...p];
    return chars.reduce((a, c) => a + ctx.measureText(c).width, 0) + 2 * (chars.length - 1);
  });
  const total = widths.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
  let x = W / 2 - total / 2;
  const yy = y + 56;
  ctx.save();
  ctx.shadowColor = 'rgba(0,10,40,0.9)';
  ctx.shadowBlur = 10;
  parts.forEach((p, i) => {
    ctx.fillStyle = '#FFFFFF';
    spacedText(ctx, p, x, yy, 2, 'left');
    x += widths[i];
    if (i < parts.length - 1) {
      ctx.fillStyle = CYAN;
      ctx.shadowColor = CYAN;
      ctx.beginPath(); ctx.arc(x + gap / 2, yy, 5, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = 'rgba(0,10,40,0.9)';
      x += gap;
    }
  });
  ctx.restore();
}

/** Marco fino de neón con esquinas marcadas. */
function frame(ctx, W, H) {
  ctx.save();
  roundRect(ctx, 12, 12, W - 24, H - 24, 22);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(120,210,255,0.35)';
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = CYAN;
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 12;
  const L = 46;
  for (const [x, y, dx, dy] of [[12, 12, 1, 1], [W - 12, 12, -1, 1], [12, H - 12, 1, -1], [W - 12, H - 12, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * L); ctx.lineTo(x, y + dy * 12);
    ctx.quadraticCurveTo(x, y, x + dx * 12, y);
    ctx.lineTo(x + dx * L, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * opts: { serverName, subtitle, title, titleStyle ('cursiva' | 'moderna'), logoUrl, logoBuffer, background, silhouette, style }
 * style: 'real' (foto real de Castelldefels en silueta, por defecto) | 'playa' (paisaje dibujado) | 'foto' (la foto azul del servidor).
 * background: foto propia de fondo (sustituye a las dos).
 */
async function ticketPanelCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const W = 1280;
  const H = 720;
  const HZ = 455;
  const BEACH = 648;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const name = splitName(opts.serverName);
  const rnd = rng(`tickets:${name.full}`);

  let photo = opts.background ? await fetchImage(opts.background) : null;
  if (!photo && opts.style === 'foto') photo = await loadDefaultPhoto(canvasLib);
  if (!photo && opts.style === 'real') photo = await asset(canvasLib, 'castelldefels-skyline.jpg');
  const tint = opts.background ? opts.silhouette === false : opts.style === 'foto';
  if (photo && tint) {
    drawCover(ctx, photo, 0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#86AEFF';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.fillStyle = 'rgba(2,10,35,0.12)';
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, 380, 40, W / 2, 380, 520);
    glow.addColorStop(0, 'rgba(80,180,255,0.45)');
    glow.addColorStop(1, 'rgba(80,180,255,0)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H); ctx.restore();
  } else if (photo) {
    silhouette(ctx, canvasLib, photo, W, H, opts.background ? 0.5 : 1);
  } else {
    sky(ctx, W, HZ, rnd);
    moon(ctx, W, HZ, W / 2, HZ - 95, 120);
    ridge(ctx, W, HZ, { color: '#0D2D6B', base: HZ - 30, amp: 70, freq: 0.006, phase: 1.3, from: 0, to: 900 });
    ridge(ctx, W, HZ, { color: '#081F4E', base: HZ - 6, amp: 95, freq: 0.0095, phase: 4.1, from: 0, to: 520 });
    castle(ctx, W, HZ);
    town(ctx, W, HZ, rnd);
    sea(ctx, W, HZ, BEACH, W / 2, rnd);
    beach(ctx, W, H, BEACH);
    lamps(ctx, W, BEACH);
    palm(ctx, 48, H + 30, 560, 70, 1.05, rnd);
    palm(ctx, 118, H + 20, 330, 14, 0.62, rnd);
    palm(ctx, 1250, H + 30, 540, -78, 1.0, rnd);
  }
  bokeh(ctx, W, H, rnd);
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,4,18,0.65)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  const top = ctx.createLinearGradient(0, 0, 0, 220);
  top.addColorStop(0, 'rgba(0,4,20,0.55)');
  top.addColorStop(1, 'rgba(0,4,20,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 220);


  const logo = opts.logoBuffer ? await canvasLib.loadImage(opts.logoBuffer).catch(() => null) : opts.logoUrl ? await fetchImage(opts.logoUrl) : null;
  if (logo) {
    ctx.save();
    ctx.shadowColor = rgba(CYAN, 0.9);
    ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.arc(76, 72, 42, 0, Math.PI * 2); ctx.fillStyle = NIGHT; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save(); ctx.beginPath(); ctx.arc(76, 72, 39, 0, Math.PI * 2); ctx.clip(); drawCover(ctx, logo, 37, 33, 78, 78); ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = CYAN; ctx.beginPath(); ctx.arc(76, 72, 40.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  nameBlock(ctx, W, name);
  const script = opts.titleStyle !== 'moderna';
  const raw = cleanText(opts.title || 'Tickets').slice(0, 14) || 'Tickets';
  const titleText = script ? raw[0].toUpperCase() + raw.slice(1).toLowerCase() : raw.toUpperCase();
  ticketsTitle(ctx, W, script ? 378 : 392, titleText, rnd, script);
  subtitleBlock(ctx, W, 530, name.full, opts.subtitle ?? 'Soporte • Ayuda • Reportes');
  const short = name.main.length > 16 ? '' : name.full;
  realTicket(ctx, 182, 548, 290, 128, -0.3, { metal: 'silver', serial: '000126', label: 'Ayuda', sub: short }, rnd);
  realTicket(ctx, 212, 572, 290, 128, -0.16, { metal: 'gold', serial: '000127', label: 'Soporte', sub: short }, rnd);
  chatWindow(ctx, 975, 468, 262, 206, { logo, title: 'Soporte' });
  frame(ctx, W, H);
  // Crédito de la foto real (licencia CC BY-SA: autor, licencia y que está modificada)
  if (!opts.background && opts.style === 'real' && photo) {
    ctx.font = '13px CastRegular';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(200,230,255,0.55)';
    ctx.fillText(SKYLINE_CREDIT, W - 34, H - 22);
  }
  return canvas.toBuffer('image/png');
}

module.exports = { ticketPanelCard, splitName };
