/**
 * Imagen del estado en directo del servidor de ER:LC: anillo con los jugadores, cola, staff, código para
 * entrar y reparto por equipos (Policía, Sheriff, Bomberos...). Va abajo del mensaje de estado.
 */
const { lib, roundRect, fitText, cleanText, rgba } = require('./images');
const { BRAND, brandLine, gradientText, pill, spacedText } = require('./premium');
const { loadLogo } = require('./verifyCard');

const TEAMS = [
  ['Police', 'POLICÍA', '#3B82F6'],
  ['Sheriff', 'SHERIFF', '#F59E0B'],
  ['Fire', 'BOMBEROS', '#EF4444'],
  ['DOT', 'TRÁFICO (DOT)', '#F97316'],
  ['Civilian', 'CIVILES', '#A3A3A3'],
  ['Jail', 'PRISIÓN', '#A855F7'],
];

async function erlcCard(opts = {}) {
  const canvasLib = lib();
  if (!canvasLib) return null;
  const online = opts.online !== false;
  const accent = online ? '#22C55E' : '#64748B';
  const W = 1200;
  const H = 600;
  const canvas = canvasLib.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const S = require('./scene');
  await S.stageLeft(ctx, W, H, 262, accent, online ? BRAND.sea : accent);

  // Pastillas de arriba
  pill(ctx, 46, 40, online ? 'EN DIRECTO · ER:LC' : 'SIN CONEXIÓN · ER:LC', { size: 18, dot: accent, bg: 'rgba(0,0,0,0.35)', border: rgba(accent, 0.55) });
  const upd = `ACTUALIZADO ${opts.time || ''}`.trim();
  ctx.font = '18px CastBold';
  const pw = ctx.measureText(upd).width + 36;
  pill(ctx, W - 46 - pw, 40, upd, { size: 18, bg: 'rgba(0,0,0,0.35)', border: 'rgba(255,255,255,0.18)', color: 'rgba(255,255,255,0.8)' });

  // ── Anillo de jugadores
  const cx = 262;
  const cy = 296;
  const R = 158;
  const cur = Math.max(0, Number(opts.players) || 0);
  const max = Math.max(1, Number(opts.maxPlayers) || 40);
  const pct = online ? Math.min(1, cur / max) : 0;
  ctx.fillStyle = 'rgba(5,6,10,0.78)';
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.lineCap = 'round';
  ctx.lineWidth = 26;
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  if (pct > 0) {
    const g = ctx.createLinearGradient(cx - R, cy + R, cx + R, cy - R);
    g.addColorStop(0, BRAND.orange);
    g.addColorStop(0.5, BRAND.amber);
    g.addColorStop(1, accent);
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.8);
    ctx.shadowBlur = 30;
    ctx.strokeStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.03, pct) * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // Logo pequeño dentro, arriba
  const logo = await loadLogo(opts.logoUrl, opts.serverName, accent);
  if (logo) {
    const r = 34;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy - 72, r, 0, Math.PI * 2); ctx.clip();
    const s = Math.max((r * 2) / logo.width, (r * 2) / logo.height);
    ctx.drawImage(logo, cx - (logo.width * s) / 2, cy - 72 - (logo.height * s) / 2, logo.width * s, logo.height * s);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '92px CastBlack';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(online ? String(cur) : '—', cx, cy + 42);
  ctx.restore();
  ctx.font = '18px CastBold';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  spacedText(ctx, online ? `DE ${max} JUGADORES` : 'SERVIDOR APAGADO', cx, cy + 80, 2, 'center');

  // ── Lado derecho
  const tx = 470;
  const tw = W - tx - 60;
  ctx.textAlign = 'left';
  ctx.font = '20px CastSemi';
  ctx.fillStyle = accent;
  spacedText(ctx, 'ESTADO DEL SERVIDOR', tx, 138, 7, 'left');
  const name = (cleanText(opts.serverName || 'Servidor de ER:LC').toUpperCase() || 'SERVIDOR DE ER:LC').slice(0, 40);
  const size = fitText(ctx, name, 'CastBlack', 58, tw, 28);
  ctx.font = `${size}px CastBlack`;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 20;
  gradientText(ctx, name, tx, 138 + 16 + size, ctx.measureText(name).width);
  ctx.restore();
  brandLine(ctx, tx, 138 + 34 + size, 120, 4);

  // Datos en cristal
  const tiles = [
    ['EN COLA', online ? String(opts.queue ?? 0) : '—', BRAND.orange],
    ['STAFF DENTRO', online ? String(opts.staff ?? 0) : '—', BRAND.amber],
    ['CÓDIGO', cleanText(opts.joinKey || '—').slice(0, 14) || '—', BRAND.sea],
  ];
  const tTop = 138 + 60 + size;
  const gap = 14;
  const tW = (tw - gap * 2) / 3;
  const tH = 96;
  let vSize = 34;
  for (const [, value] of tiles) vSize = Math.min(vSize, fitText(ctx, value, 'CastBlack', 34, tW - 36, 16));
  tiles.forEach(([lbl, value, col], i) => {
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
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.fillStyle = col;
    roundRect(ctx, x + 18, tTop, 44, 4, 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '15px CastBold';
    spacedText(ctx, lbl, x + 18, tTop + 34, 2, 'left');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `${vSize}px CastBlack`;
    ctx.fillText(value, x + 18, tTop + 76);
  });

  // Reparto por equipos (barras)
  const teams = opts.teams || {};
  const rows = TEAMS.map(([k, lbl, col]) => [lbl, Number(teams[k]) || 0, col]);
  for (const [k, n] of Object.entries(teams)) if (!TEAMS.some(([t]) => t === k) && n) rows.push([cleanText(k).toUpperCase().slice(0, 14), n, '#94A3B8']);
  const shown = rows.filter((r) => r[1] > 0).slice(0, 6);
  const list = shown.length ? shown : rows.slice(0, 4);
  const bTop = tTop + tH + 30;
  const colW = (tw - 30) / 2;
  const top = Math.max(1, ...list.map((r) => r[1]));
  list.forEach(([lbl, n, col], i) => {
    const x = tx + (i % 2) * (colW + 30);
    const y = bTop + Math.floor(i / 2) * 46;
    ctx.font = '15px CastBold';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    spacedText(ctx, lbl, x, y + 12, 1.5, 'left');
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '17px CastBlack';
    ctx.fillText(String(n), x + colW, y + 13);
    ctx.textAlign = 'left';
    roundRect(ctx, x, y + 22, colW, 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    if (n > 0) {
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      roundRect(ctx, x, y + 22, Math.max(10, (colW * n) / top), 8, 4);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.restore();
    }
  });

  return canvas.toBuffer('image/jpeg', 90);
}

module.exports = { erlcCard, TEAMS };
