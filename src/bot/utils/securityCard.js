/**
 * Banners de ASTRIX Security (1200×400) para los avisos de seguridad: canal trampa, amenazas del escudo,
 * raid, cierre de canales, sanciones y reportes. Estilo de centro de control: fondo negro con rejilla
 * hexagonal, radar con barrido de luz, icono 3D con brillo, letras grandes con resplandor, etiquetas de
 * estado y bandas de peligro. Cada banner se dibuja una vez y se guarda en memoria.
 */
const fs = require('fs');
const path = require('path');
const { lib, fitText, roundRect, rgba } = require('./images');

const ICONS = path.join(__dirname, '..', '..', 'web', 'public', 'icons');
const W = 1200;
const H = 400;

const THEMES = {
  trap: { accent: '#F5C518', icon: '26d4', title: 'CANAL TRAMPA', sub: 'Zona restringida · No escribas aquí', pills: [['SENSOR ACTIVO', '#22C55E'], ['VIGILANCIA 24/7']], hazard: true },
  trapHit: { accent: '#F5A524', icon: '1f6a8', title: 'INTRUSO CAZADO', sub: 'Alguien ha escrito en el canal trampa', pills: [['SANCIONADO', '#EF4444'], ['AUTOMÁTICO']], hazard: true },
  threatHigh: { accent: '#EF4444', icon: '1f6e1-fe0f', title: 'AMENAZA DETECTADA', sub: 'Escudo antirraid · respuesta inmediata', pills: [['NIVEL ALTO', '#EF4444'], ['NEUTRALIZADA', '#22C55E']] },
  threatMedium: { accent: '#F97316', icon: '1f6e1-fe0f', title: 'AMENAZA DETECTADA', sub: 'Escudo antirraid · respuesta inmediata', pills: [['NIVEL MEDIO', '#F97316'], ['CONTROLADA', '#22C55E']] },
  threatLow: { accent: '#EAB308', icon: '1f6e1-fe0f', title: 'ACTIVIDAD SOSPECHOSA', sub: 'Escudo antirraid · mensaje retirado', pills: [['NIVEL BAJO', '#EAB308']] },
  raid: { accent: '#EF4444', icon: '1f512', title: 'RAID DETECTADO', sub: 'Servidor cerrado automáticamente', pills: [['CIERRE TOTAL', '#EF4444'], ['STAFF AVISADO']], hazard: true },
  locked: { accent: '#EF4444', icon: '1f512', title: 'CANAL CERRADO', sub: 'Solo el staff puede escribir por ahora', pills: [['CIERRE DE EMERGENCIA', '#EF4444']], hazard: true },
  unlocked: { accent: '#22C55E', icon: '1f513', title: 'CANAL ABIERTO', sub: 'Ya podéis volver a escribir con normalidad', pills: [['TODO EN ORDEN', '#22C55E']] },
  sanction: { accent: '#F5C518', icon: '2696-fe0f', title: 'NUEVA SANCIÓN', sub: 'Registro público de sanciones', pills: [['REGISTRO PÚBLICO']] },
  ban: { accent: '#EF4444', icon: '26d4', title: 'BANEO', sub: 'Expulsado del servidor', pills: [['REGISTRO PÚBLICO']] },
  autoSanction: { accent: '#EF4444', icon: '1f916', title: 'SANCIÓN AUTOMÁTICA', sub: 'Aplicada por el sistema de seguridad', pills: [['SISTEMA DE SEGURIDAD', '#3B82F6']] },
  report: { accent: '#EF4444', icon: '1f6a8', title: 'NUEVO REPORTE', sub: 'Pendiente de revisión por el staff', pills: [['PRIVADO', '#3B82F6'], ['PENDIENTE', '#F5A524']] },
  reportsPanel: { accent: '#EF4444', icon: '1f6a8', title: 'REPORTES', sub: '¿Has visto algo que no está bien? Avísanos', pills: [['100% PRIVADO', '#22C55E'], ['RESPUESTA DEL STAFF']] },
  nuke: { accent: '#EF4444', icon: '1f4a3', title: 'ANTINUKE ACTIVADO', sub: 'Alguien intentaba destrozar el servidor', pills: [['NEUTRALIZADO', '#22C55E'], ['STAFF AVISADO']], hazard: true },
  botBlocked: { accent: '#EF4444', icon: '1f916', title: 'BOT NO AUTORIZADO', sub: 'Añadido por alguien que no es de confianza', pills: [['EXPULSADO', '#EF4444'], ['AUTOMÁTICO']] },
  perm: { accent: '#F97316', icon: '1f451', title: 'PERMISOS BLOQUEADOS', sub: 'Permisos peligrosos dados sin autorización', pills: [['DESHECHO', '#22C55E'], ['AUTOMÁTICO']] },
  serverGuard: { accent: '#F97316', icon: '2699-fe0f', title: 'AJUSTES PROTEGIDOS', sub: 'Cambio en el servidor sin autorización', pills: [['RESTAURADO', '#22C55E'], ['AUTOMÁTICO']] },
  impostor: { accent: '#A855F7', icon: '1f3ad', title: 'SUPLANTACIÓN', sub: 'Alguien se hace pasar por el staff', pills: [['IDENTIDAD FALSA', '#A855F7'], ['NEUTRALIZADO', '#22C55E']] },
  newAccount: { accent: '#EAB308', icon: '1f6ab', title: 'CUENTA DEMASIADO NUEVA', sub: 'Posible multicuenta o troll', pills: [['EXPULSADA', '#EAB308'], ['AUTOMÁTICO']] },
  scan: { accent: '#22C55E', icon: '1f50d', title: 'ESCÁNER DE SEGURIDAD', sub: 'Revisión completa del servidor', pills: [['ASTRIX SECURITY']] },
};

const cache = new Map();
const iconCache = new Map();

async function icon(canvasLib, code) {
  if (iconCache.has(code)) return iconCache.get(code);
  let img = null;
  try { img = await canvasLib.loadImage(fs.readFileSync(path.join(ICONS, `${code}.webp`))); } catch { img = null; }
  iconCache.set(code, img);
  return img;
}

function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return () => { h ^= h << 13; h >>>= 0; h ^= h >> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
}

function lighten(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * t));
  return `rgb(${c.join(',')})`;
}

function hexGrid(ctx, accent) {
  const r = 22;
  const hw = Math.sqrt(3) * r;
  ctx.save();
  ctx.lineWidth = 1;
  for (let row = -1; row * r * 1.5 < H + r; row++) {
    for (let col = -1; col * hw < W + hw; col++) {
      const x = col * hw + (row % 2 ? hw / 2 : 0);
      const y = row * r * 1.5;
      // Más visible junto al icono, se apaga hacia la derecha
      const a = Math.max(0, 0.11 - Math.hypot(x - 200, y - 200) / 9000);
      if (a <= 0.005) continue;
      ctx.strokeStyle = rgba(accent, a);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = Math.PI / 6 + (k * Math.PI) / 3;
        const px = x + r * Math.cos(ang);
        const py = y + r * Math.sin(ang);
        if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function dataRain(ctx, accent, rnd) {
  ctx.save();
  ctx.font = '13px CastSemi';
  ctx.textAlign = 'left';
  const chars = '0123456789ABCDEF';
  for (let col = 0; col < 26; col++) {
    const x = 760 + col * 17 + rnd() * 4;
    const len = 4 + Math.floor(rnd() * 14);
    const start = rnd() * H;
    for (let i = 0; i < len; i++) {
      const y = start + i * 16;
      if (y > H) break;
      ctx.fillStyle = rgba(accent, 0.02 + (i / len) * 0.07);
      ctx.fillText(chars[Math.floor(rnd() * 16)], x, y);
    }
  }
  ctx.restore();
}

function radar(ctx, cx, cy, accent) {
  ctx.save();
  for (let i = 1; i <= 4; i++) {
    ctx.strokeStyle = rgba(accent, 0.5 - i * 0.08);
    ctx.lineWidth = i === 4 ? 2 : 1.4;
    ctx.setLineDash(i % 2 ? [] : [6, 8]);
    ctx.beginPath(); ctx.arc(cx, cy, 52 + i * 38, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setLineDash([]);
  // Marcas de la mira
  ctx.strokeStyle = rgba(accent, 0.45);
  ctx.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 196, cy + Math.sin(a) * 196);
    ctx.lineTo(cx + Math.cos(a) * 214, cy + Math.sin(a) * 214);
    ctx.stroke();
  }
  // Barrido de luz
  if (ctx.createConicGradient) {
    const g = ctx.createConicGradient(-Math.PI / 2.6, cx, cy);
    g.addColorStop(0, rgba(accent, 0.42));
    g.addColorStop(0.16, rgba(accent, 0));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, 204, 0, Math.PI * 2); ctx.fill();
  }
  // Puntos detectados
  for (const [a, d] of [[-1.05, 150], [-0.55, 110], [0.9, 170]]) {
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const gl = ctx.createRadialGradient(x, y, 0, x, y, 12);
    gl.addColorStop(0, 'rgba(255,255,255,0.9)');
    gl.addColorStop(0.35, rgba(accent, 0.8));
    gl.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function hazard(ctx, y, h, accent) {
  ctx.save();
  ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip();
  ctx.fillStyle = '#0B0B0B';
  ctx.fillRect(0, y, W, h);
  ctx.fillStyle = accent;
  for (let x = -h; x < W + h; x += 44) {
    ctx.beginPath();
    ctx.moveTo(x, y + h); ctx.lineTo(x + 22, y + h); ctx.lineTo(x + 22 + h, y); ctx.lineTo(x + h, y);
    ctx.closePath(); ctx.fill();
  }
  // Brillo y desgaste
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y, W, h);
  ctx.restore();
}

function corners(ctx, accent) {
  ctx.save();
  ctx.strokeStyle = rgba(accent, 0.9);
  ctx.lineWidth = 3;
  const m = 18;
  const l = 34;
  for (const [x, y, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + dy * l); ctx.lineTo(x, y); ctx.lineTo(x + dx * l, y); ctx.stroke();
  }
  ctx.restore();
}

function pill(ctx, x, y, text, color) {
  ctx.font = '19px CastBold';
  const tw = ctx.measureText(text).width;
  const dot = !!color;
  const w = tw + (dot ? 50 : 32);
  const h = 38;
  const c = color || '#94A3B8';
  ctx.save();
  roundRect(ctx, x, y, w, h, 19);
  ctx.fillStyle = rgba(c, 0.14);
  ctx.fill();
  ctx.strokeStyle = rgba(c, 0.65);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (dot) {
    ctx.shadowColor = c; ctx.shadowBlur = 12;
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(x + 20, y + h / 2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.fillStyle = dot ? '#FFFFFF' : '#CBD5E1';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + (dot ? 34 : 16), y + h / 2 + 1);
  ctx.restore();
  return w;
}

function spaced(ctx, text, x, y, gap) {
  let cx = x;
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + gap; }
  return cx;
}

async function draw(kind, opts) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const t = { ...THEMES[kind] || THEMES.threatHigh, ...opts };
  const accent = /^#[0-9a-f]{6}$/i.test(t.accent || '') ? t.accent : '#EF4444';
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rnd = rng(kind + t.title + t.sub);
  const band = t.hazard ? 30 : 0;

  // Fondo: negro profundo con luz del color del aviso detrás del icono
  ctx.fillStyle = '#030408';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(200, 200, 0, 200, 200, 620);
  glow.addColorStop(0, rgba(accent, 0.34));
  glow.addColorStop(0.35, rgba(accent, 0.1));
  glow.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const top = ctx.createLinearGradient(0, 0, 0, H);
  top.addColorStop(0, 'rgba(255,255,255,0.04)');
  top.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, H);
  hexGrid(ctx, accent);
  dataRain(ctx, accent, rnd);

  // Radar e icono 3D
  const cx = 205;
  const cy = (H - band) / 2;
  radar(ctx, cx, cy, accent);
  const img = await icon(canvasLib, t.icon);
  if (img) {
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.9);
    ctx.shadowBlur = 50;
    ctx.drawImage(img, cx - 98, cy - 98, 196, 196);
    ctx.restore();
    ctx.drawImage(img, cx - 98, cy - 98, 196, 196);
  }

  // Separador vertical con luz
  const sx = 440;
  const sep = ctx.createLinearGradient(0, 40, 0, H - band - 40);
  sep.addColorStop(0, rgba(accent, 0));
  sep.addColorStop(0.5, rgba(accent, 0.8));
  sep.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = sep;
  ctx.fillRect(sx, 40, 2, H - band - 80);

  // Textos
  const tx = sx + 38;
  const maxW = W - tx - 50;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const size = fitText(ctx, t.title, 'CastBlack', 96, maxW, 44);
  const blockH = 20 + 18 + size * 0.86 + 78 + 38;
  const labelY = Math.round((H - band - blockH) / 2 + 20);
  ctx.font = '20px CastBold';
  ctx.fillStyle = accent;
  const after = spaced(ctx, `◆ ${t.label || 'ASTRIX SECURITY'}`, tx, labelY, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.font = '16px CastSemi';
  ctx.fillText(t.code || `NIVEL DE PROTECCIÓN: MÁXIMO`, Math.min(after + 24, W - 330), labelY);

  ctx.font = `${size}px CastBlack`;
  const ty = labelY + 18 + size * 0.86;
  ctx.save();
  ctx.shadowColor = rgba(accent, 0.75);
  ctx.shadowBlur = 34;
  ctx.fillStyle = rgba(accent, 0.6);
  ctx.fillText(t.title, tx, ty);
  ctx.restore();
  const tg = ctx.createLinearGradient(0, ty - size * 0.8, 0, ty + 4);
  tg.addColorStop(0, '#FFFFFF');
  tg.addColorStop(0.55, '#F1F5F9');
  tg.addColorStop(1, lighten(accent, 0.45));
  ctx.fillStyle = tg;
  ctx.fillText(t.title, tx, ty);
  // Reflejo en la mitad de arriba
  ctx.save();
  ctx.beginPath(); ctx.rect(tx - 10, ty - size, maxW + 20, size * 0.42); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillText(t.title, tx, ty);
  ctx.restore();

  const subSize = fitText(ctx, t.sub || '', 'CastSemi', 30, maxW, 18);
  ctx.font = `${subSize}px CastSemi`;
  ctx.fillStyle = '#C7CEDB';
  ctx.fillText(t.sub || '', tx, ty + 48);

  let px = tx;
  for (const [text, color] of (t.pills || []).slice(0, 3)) {
    if (px > W - 120) break;
    px += pill(ctx, px, ty + 78, text, color) + 12;
  }

  // Línea de escaneo, rayas finas de monitor y viñeta
  const scanY = 70 + rnd() * (H - band - 140);
  const sl = ctx.createLinearGradient(0, scanY - 30, 0, scanY + 2);
  sl.addColorStop(0, rgba(accent, 0));
  sl.addColorStop(1, rgba(accent, 0.16));
  ctx.fillStyle = sl;
  ctx.fillRect(0, scanY - 30, W, 32);
  ctx.fillStyle = rgba(accent, 0.45);
  ctx.fillRect(0, scanY, W, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.022)';
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  if (band) hazard(ctx, H - band, band, accent);
  corners(ctx, accent);
  // Borde fino
  ctx.strokeStyle = rgba(accent, 0.35);
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  return canvas.toBuffer('image/jpeg', 90);
}

/** Banner como Buffer JPEG (o null si no hay canvas). `opts` puede cambiar accent, title, sub o pills. */
async function securityCard(kind, opts = {}) {
  const key = `${kind}|${JSON.stringify(opts)}`;
  if (cache.has(key)) return cache.get(key);
  let buf = null;
  try { buf = await draw(kind, opts); } catch (err) { console.error('[securityCard]', err?.message); buf = null; }
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  cache.set(key, buf);
  return buf;
}

/**
 * Lo necesario para adjuntar el banner a un mensaje.
 * Devuelve { name, url, rest: {name,data}, file: {attachment,name} } o null.
 */
async function securityAttachment(kind, opts = {}) {
  const buf = await securityCard(kind, opts);
  if (!buf) return null;
  const name = `astrix-${kind.toLowerCase()}.jpg`;
  return { name, url: `attachment://${name}`, rest: { name, data: buf }, file: { attachment: buf, name } };
}

module.exports = { securityCard, securityAttachment, THEMES };
