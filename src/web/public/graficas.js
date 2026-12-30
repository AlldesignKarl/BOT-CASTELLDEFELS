// Gráficas y bola del mundo del «Resumen» del panel, sin librerías. Las usa app.js con window.AstrixCharts.
(() => {
  'use strict';
  // Tierra en una rejilla de 288×144 (Natural Earth, dominio público)
  const LAND = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAO+AAAf/+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB///x/+//9BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAff/8f/////+AAAAAgAA+AAAAAPgAAAAAAAAAAAAAAAAAAAAAH7/Af/////4AAAH8AAAAAAAAAHwAAAAAAAAAAAAAAAAAAAAFgH+f//////wAAAD5gAAAAAAAAAMAAAAAAAAAAAAAAAAAB4AA4/8H//////wAAAAwAAAAAAgAAAHwAAAAAAAAAAAAAAAAAPmPDjgAAf////wAAAAAAAAAD4AAA///gAAPwAAAAAAAAAAAGAAAAAAAAP////wAAAAAAAAAOAAAH//8AAAAAAAAAAAAAAAAP2HHe7uAAD///+AAAAAAAAAAYAAD////+HgAAAAAAAAAAAAAff7Dg//AAD////AAAAAAAAABwAdf//////gD/AAAAAAD8AAAAP/gcf/8AD///9AAAAAAfAAAAB8///////////wAAAAf//4//H/zvDh/ABf//8AAAAAH/4AAA49///////////AEAP+AAAAAAD4+QY+gf+AAB//////AAAOeAABAAAAAAAAAAAAAAAfwAAAAAAAAAA/gD+AAH/////+AAAGQAACAAAAAAAAAAAAAAgcAAAAAAAAAAD/gz/AB/+A///8AwDwAAAAAAAAAAAAAAAAAABAH/////////3jfwA/4AAfAAAP+f8//////////////////8AIv////////+AAHQAfwAAAAAA/5////////////////////+AB/////////4ADwAAPwAAAAAD/x//////////////////9/wAA/9n//////4AD8AABwAAAAAD/x/////////////////8D+AAAP5AP/////wAD8YAAAAAAAAD/4f///////////////+cOAAAAA4AAf////8AD/8AAAAAAAIAHgP//////////////+AAcAAAABAAAP/////gB/+AAAAAAAcATh///////////////4AB8AAAAMAAAP/////4D//AAAAAAAOA2B///////////////gAD4AAAAAAAAD//////P//wAAAAABnAYf///////////////wABwAAAAAAAAB//////H//4AAAAABvD//////////////////ABwAAAAAAAAA//////n//4AAAAADPn//////////////////gBAAAAAAAAABf////////IAAAAAAOf/////////////////8gAAAAAAAAAAAX///////EeAAAAAAB//////////////////8wAAAAAAAAAAAL//////9wfAAAAAAP//////////////////8AAAAAAAAAAAAH///////xBAAAAAAD/////f////////////4gAAAAAAAAAAAH////////AAAAAAAB/9//M/w///////////wAAAAAAAAAAAAH///////YAAAAAAAB/8/+Afz///////////hgAAAAAAAAAAAP//////8AAAAAAAB/4OP8APx//////////+DwAAAAAAAAAAAH//////8AAAAAAAB/wXj8MH4f/////////wCAAAAAAAAAAAAH//////gAAAAAAAB/gQ3l//8/////////vgCAAAAAAAAAAAAH//////AAAAAAAAD/AQTn//8f///////+TADAAAAAAAAAAAAD//////AAAAAAAAB/AABn//4f///////8DgGAAAAAAAAAAAAD/////+AAAAAAAAAcB4BD//+f////////xweAAAAAAAAAAAAB/////+AAAAAAAAAR/4AAB///////////BxcAAAAAAAAAAAAA/////8AAAAAAAAAf/wAAB///////////AGwAAAAAAAAAAAAAP////4AAAAAAAAB//4AAD///////////gOAAAAAAAAAAAAAAH////gAAAAAAAAD///DwD///////////gIAAAAAAAAAAAAAAE////gAAAAAAAAD///7/////////////gAAAAAAAAAAAAAAAC//xhgAAAAAAAAD///////z/////////wAAAAAAAAAAAAAAABf/gAwAAAAAAAAP/////z/5/////////gAAAAAAAAAAAAAAABP/AAwAAAAAAAAf/////5/8T////////AAAAAAAAAAAAAAAAAn/AAQAAAAAAAA//////8/8B////////AAAAAAAAAAAAAAAAAD/AAEAAAAAAAA//////8/+YA//////+gAAAAAAAAAAAAAAAAB/AAgAAAAAAAB//////8f/+Af/////4gAAAAAAAAAAAAAAAAA/ACMAAAAAAAD///////f//AP/+P//AAAAAAAAAAAAAAAAAAA/AwDAAAAAAAB///////P/+AD/8P/gAAAAAAAAAAAAQAAAAAA/hwAMAAAAAAB///////H/8AD/wH/mAAAAAAAAAAAAAAAAAAAP/wGIgAAAAAB///////n/4AD/gH/gAwAAAAAAAAAAAAAAAAAD/gAAAAAAAAB///////j/gAB/AD/wAwAAAAAAAAAAAAAAAAAAH+AAAAAAAAB///////z/AAB8AA/4AgAAAAAAAAAAAAAAAAAAD+AAAAAAAAD///////74AAA8AA/4AAAAAAAAAAAAAAAAAAAAAOAAAAAAAAB///////9AAAA8AAX4AgAAAAAAAAAAAAAAAAAAAGAIAAAAAAB///////8CAAA8AAT4AAAAAAAAAAAAAAAAAAAAAGA+EAAAAAA///////++AAAcAARwBIAAAAAAAAAAAAAAAAAAABJ/+AAAAAAf///////8AAAaAAAgCKAAAAAAAAAAAAAAAAAAAAX//gAAAAAP///////8AAACAAQAAOAAAAAAAAAAAAAAAAAAAAD//gAAAAAH///////8AAACAAIAEEAAAAAAAAAAAAAAAAAAAAD//+AAAAAD/D/////4AAAAAAMAGAAAAAAAAAAAAAAAAAAAAAD///gAAAAAABf////wAAAAABuAeAAAAAAAAAAAAAAAAAAAAAD///gAAAAAAAP////gAAAAAA2A8AAAAAAAAAAAAAAAAAAAAAH///wAAAAAAAP////AAAAAAAeB8AAAAAAAAAAAAAAAAAAAAAP///wAAAAAAAP///+AAAAAAAcH88gAAAAAAAAAAAAAAAAAAAP///4AAAAAAAf///8AAAAAAAOH8AiAAAAAAAAAAAAAAAAAAAf////AAAAAAAf///4AAAAAAAHD5gCIAAAAAAAAAAAAAAAAAAP////8AAAAAAP///wAAAAAAAHh5QzfAQAAAAAAAAAAAAAAAAf/////AAAAAAH///wAAAAAAADgAQA/wQAAAAAAAAAAAAAAAAf/////wAAAAAD///gAAAAAAAAgAAAP5gAAAAAAAAAAAAAAAAP/////wAAAAAD///wAAAAAAAAfAAAH8DAAAAAAAAAAAAAAAAH/////wAAAAAD///gAAAAAAAADwAAPmAQAAAAAAAAAAAAAAAH/////wAAAAAD///wAAAAAAAAAAEAACAAAAAAAAAAAAAAAAAD/////gAAAAAB///wAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAD/////AAAAAAB///wAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAB////+AAAAAAD///wEAAAAAAAAAAPhgAAAAAAAAAAAAAAAAAB////+AAAAAAD///4MAAAAAAAAABPhwAAAAAAAAAAAAAAAAAA////+AAAAAAH///wcAAAAAAAAAH/hwAAQAAAAAAAAAAAAAAAP///+AAAAAAH///h8AAAAAAAAAP/54AAAAAAAAAAAAAAAAAAH///8AAAAAAH//+B8AAAAAAAAAP//4AAACAAAAAAAAAAAAAAD///8AAAAAAD//8A4AAAAAAAAAf//8AAAAAAAAAAAAAAAAAAD///8AAAAAAB//8B4AAAAAAAAD///+ABAAAAAAAAAAAAAAAAD///4AAAAAAB//8BwAAAAAAAAP////AAAAAAAAAAAAAAAAAAD///gAAAAAAA//8BwAAAAAAAAf////gAAAAAAAAAAAAAAAAAD//8AAAAAAAA//8BwAAAAAAAAf////wAAAAAAAAAAAAAAAAAH//4AAAAAAAA//wAAAAAAAAAAf////wAAAAAAAAAAAAAAAAAH//4AAAAAAAA//wAAAAAAAAAAf////4AAAAAAAAAAAAAAAAAH//4AAAAAAAAf/wAAAAAAAAAAf////4AAAAAAAAAAAAAAAAAH//wAAAAAAAAf/gAAAAAAAAAAP////4AAAAAAAAAAAAAAAAAH//wAAAAAAAAP/AAAAAAAAAAAP////wAAAAAAAAAAAAAAAAAH//gAAAAAAAAH+AAAAAAAAAAAH/j//wAAAAAAAAAAAAAAAAAH//AAAAAAAAAH8AAAAAAAAAAAH4A//gAAAAAAAAAAAAAAAAAP/uAAAAAAAAAGAAAAAAAAAAAAPAAv/gAAAAAAAAAAAAAAAAAP/wAAAAAAAAAAAAAAAAAAAAAAAAAH/AAAQAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAAAAAAAAAAAAD/AAAIAAAAAAAAAAAAAAf/wAAAAAAAAAAAAAAAAAAAAAAAAAB8AAAOAAAAAAAAAAAAAAf8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAf8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAAfwAAAAAAAAAAAAAAAAAAAAAAAAAAAOAABgAAAAAAAAAAAAAAPwAAAAAAAAAAAAAAAAAAAAAAAAAAAEAADAAAAAAAAAAAAAAA/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAA/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAeAAAAAAAAAAAAAAA/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/AAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAA+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAAAAAAAAAAAAAAAAAA4AAAAAAAAAAAAAAB8AAACAPn8f/zwAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAA///gD////////8AAAAAAAAAAAAAAAAAAF8AAAAAAAAAAAAPP///wP/////////+AAAAAAAAAAAAAAAAAG8AAAAAAAADz///////B///////////8AAAAAAAAAAAAMAAA++AAAAAAH//////////H////////////+AAAAAAAAAAAeAwAD+AAAAAA////////////////////////8AAAAAAApAfAH////+AAAAAA////////////////////////gAAAAAH//////////gAAAAAP///////////////////////+AAAAAAf////////8AAAAAAf////////////////////////+AAAAA///////////AAAHAP//////////////////////////AAAAOA/////////8AAAfgc/////////////////////////4AAAAAAP/////////4PB+AA/////////////////////////wAAAAAH///////////8AfP//////////////////////////8AAAAAH////////////v/////////////////////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const NS = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs = {}, ...kids) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
    el.append(...kids.filter((x) => x !== null && x !== undefined));
    return el;
  };
  const d = (cls, ...kids) => { const el = document.createElement('div'); el.className = cls; el.append(...kids.filter((x) => x !== null && x !== undefined)); return el; };
  const LOC = () => (window.astrixI18n?.lang === 'en' ? 'en-GB' : 'es-ES');
  const num = (n) => Number(n).toLocaleString(LOC());
  const date = (day, long) => new Date(`${day}T12:00:00Z`).toLocaleDateString(LOC(), long ? { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
  let uid = 0;

  /** Marcas del eje: 3 o 4 números redondos que cubren de `lo` a `hi`. */
  function ticks(lo, hi) {
    if (hi - lo < 3) hi = lo + 3;
    const raw = (hi - lo) / 3;
    const p = 10 ** Math.floor(Math.log10(raw));
    const step = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw && Number.isInteger(k)) || 10 * p);
    const from = Math.floor(lo / step) * step;
    const out = [];
    for (let v = from; ; v += step) { out.push(v); if (v >= hi) break; }
    return out;
  }

  /** Marco común: se redibuja al cambiar de ancho y pone el cuadro con los datos del día señalado (ratón, dedo o flechas). */
  function frame(box, { days, label, height = 210, draw, tip }) {
    const card = d('gx-tip'); card.hidden = true;
    const holder = d('gx-plot'); holder.tabIndex = 0; holder.setAttribute('role', 'img'); holder.setAttribute('aria-label', label);
    holder.append(card); box.append(holder);
    let svg = null; let api = null; let at = -1; let width = 0;
    const show = (i) => {
      at = i;
      if (i < 0 || !api) { card.hidden = true; api?.mark(-1); return; }
      card.replaceChildren(d('gx-tip-d', date(days[i], true)), ...tip(i).map(([color, name, value]) => {
        const key = document.createElement('i'); if (color) key.style.background = color; else key.className = 'no';
        const b = document.createElement('b'); b.textContent = value;
        const n = document.createElement('span'); n.textContent = name;
        return d('gx-tip-r', key, b, n);
      }));
      card.hidden = false;
      api.mark(i);
      const x = api.x(i); const w = card.offsetWidth;
      card.style.left = `${Math.max(0, Math.min(width - w, x + 14 + w > width ? x - 14 - w : x + 14))}px`;
    };
    const paint = () => {
      const w = Math.round(holder.clientWidth);
      if (w < 80 || w === width) return; // aún sin sitio: se dibuja cuando lo tenga
      width = w;
      svg?.remove();
      svg = s('svg', { width: w, height, viewBox: `0 0 ${w} ${height}`, 'aria-hidden': 'true' });
      api = draw(svg, w, height);
      holder.prepend(svg);
      show(-1);
    };
    const near = (e) => { const r = holder.getBoundingClientRect(); show(api ? api.at(e.clientX - r.left) : -1); };
    holder.addEventListener('pointermove', near);
    holder.addEventListener('pointerdown', near);
    holder.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') show(-1); });
    holder.addEventListener('blur', () => show(-1));
    holder.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) { e.preventDefault(); show(Math.max(0, Math.min(days.length - 1, at < 0 ? days.length - 1 : at + step))); } else if (e.key === 'Escape') show(-1);
    });
    new ResizeObserver(paint).observe(holder);
    paint();
    return holder;
  }
  function axes(svg, w, h, days, list, y, pad, as = (v) => v) {
    for (const v of list) {
      svg.append(s('line', { x1: pad.l, x2: w - pad.r, y1: y(v), y2: y(v), class: 'gx-grid' }), s('text', { x: pad.l - 9, y: y(v) + 4, class: 'gx-ax', 'text-anchor': 'end' }, num(as(v))));
    }
    return (x) => {
      const every = Math.ceil(days.length / Math.max(2, Math.floor((w - pad.l) / 78)));
      for (let i = days.length - 1; i >= 0; i -= every) {
        const px = x(i);
        const edge = px + 26 > w ? 'end' : px - 26 < 0 ? 'start' : 'middle';
        svg.append(s('text', { x: edge === 'end' ? w - 1 : px, y: h - 6, class: 'gx-ax', 'text-anchor': edge }, date(days[i])));
      }
    };
  }

  /** Línea con relleno. `est[i]`: ese día es una estimación (a trazos). */
  function area(box, { days, values, est = [], color = '#a87fff', label, tip }) {
    const has = values.map((v) => v !== null && v !== undefined);
    const real = values.filter((v, i) => has[i]);
    const id = `gx${++uid}`;
    return frame(box, { days, label, tip, draw(svg, w, h) {
      const lo = Math.min(...real); const hi = Math.max(...real);
      const list = ticks(Math.max(0, lo - (hi - lo) * 0.15), hi);
      const pad = { l: 18 + num(list.at(-1)).length * 7, r: 10, t: 14, b: 28 };
      const y = (v) => pad.t + (h - pad.t - pad.b) * (1 - (v - list[0]) / (list.at(-1) - list[0]));
      const x = (i) => pad.l + ((w - pad.l - pad.r) * i) / (days.length - 1);
      axes(svg, w, h, days, list, y, pad)(x);
      svg.append(s('defs', {}, s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0, 'stop-color': color, 'stop-opacity': 0.34 }), s('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }))));
      const pts = values.map((v, i) => (has[i] ? [x(i), y(v)] : null));
      const first = has.indexOf(true); const last = has.lastIndexOf(true);
      const line = (a, b) => pts.slice(a, b + 1).filter(Boolean).map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
      const base = y(list[0]);
      svg.append(s('path', { d: `${line(first, last)}L${x(last)} ${base}L${x(first)} ${base}Z`, fill: `url(#${id})`, class: 'gx-fill' }));
      // Lo estimado va a trazos hasta el primer día apuntado de verdad
      const cut = Math.max(first, est.lastIndexOf(true) + 1);
      if (cut > first) svg.append(s('path', { d: line(first, Math.min(cut, last)), stroke: color, class: 'gx-line est' }));
      if (cut < last) svg.append(s('path', { d: line(cut, last), stroke: color, class: 'gx-line' }));
      const cross = s('line', { y1: pad.t, y2: h - pad.b, class: 'gx-cross', visibility: 'hidden' });
      const dot = s('circle', { r: 5, fill: color, class: 'gx-dot', cx: pts[last][0], cy: pts[last][1] });
      svg.append(cross, dot);
      return {
        x, at: (px) => Math.max(first, Math.min(last, Math.round(((px - pad.l) / (w - pad.l - pad.r)) * (days.length - 1)))),
        mark(i) {
          const p = pts[i] || pts[last];
          cross.setAttribute('visibility', pts[i] ? 'visible' : 'hidden'); cross.setAttribute('x1', p[0]); cross.setAttribute('x2', p[0]);
          dot.setAttribute('cx', p[0]); dot.setAttribute('cy', p[1]);
        },
      };
    } });
  }

  /** Columnas apiladas. series: [{ name, color, values }] */
  function columns(box, { days, series, label, tip, height }) {
    const sum = days.map((_, i) => series.reduce((n, x) => n + (x.values[i] || 0), 0));
    return frame(box, { days, label, tip, height, draw(svg, w, h) {
      const list = ticks(0, Math.max(...sum));
      const pad = { l: 18 + num(list.at(-1)).length * 7, r: 4, t: 14, b: 28 };
      const y = (v) => pad.t + (h - pad.t - pad.b) * (1 - v / list.at(-1));
      const band = (w - pad.l - pad.r) / days.length;
      const x = (i) => pad.l + band * (i + 0.5);
      axes(svg, w, h, days, list, y, pad)(x);
      const bw = Math.max(3, Math.min(20, band - 3));
      const hover = s('rect', { y: pad.t, height: h - pad.t - pad.b, width: band, rx: 5, class: 'gx-band', visibility: 'hidden' });
      svg.append(hover);
      days.forEach((_, i) => {
        let from = 0;
        const parts = series.filter((q) => q.values[i] > 0);
        parts.forEach((q, k) => {
          const a = y(from); from += q.values[i]; const b = y(from) + (k < parts.length - 1 ? 2 : 0);
          const top = k === parts.length - 1 ? Math.min(4, bw / 2, a - b) : 0; const l = x(i) - bw / 2; const r = l + bw;
          svg.append(s('path', { d: `M${l} ${a}V${b + top}Q${l} ${b} ${l + top} ${b}H${r - top}Q${r} ${b} ${r} ${b + top}V${a}Z`, fill: q.color, class: 'gx-col', style: `--i:${i}` }));
        });
      });
      return {
        x, at: (px) => Math.max(0, Math.min(days.length - 1, Math.floor((px - pad.l) / band))),
        mark(i) { hover.setAttribute('visibility', i < 0 ? 'hidden' : 'visible'); if (i >= 0) hover.setAttribute('x', pad.l + band * i); },
      };
    } });
  }

  /** Entradas hacia arriba y salidas hacia abajo, con la misma escala. */
  function moves(box, { days, up, down, colors, label, tip }) {
    return frame(box, { days, label, tip, draw(svg, w, h) {
      const hi = Math.max(0, ...up.map((v) => v || 0)); const lo = Math.max(0, ...down.map((v) => v || 0));
      const step = ticks(0, Math.max(hi, lo))[1];
      const top = Math.max(step, Math.ceil(hi / step) * step); const bottom = Math.ceil(lo / step) * step;
      const list = []; for (let v = -bottom; v <= top; v += step) list.push(v);
      const pad = { l: 18 + num(Math.max(top, bottom)).length * 7, r: 4, t: 14, b: 28 };
      const y = (v) => pad.t + (h - pad.t - pad.b) * ((top - v) / (top + bottom));
      const band = (w - pad.l - pad.r) / days.length;
      const x = (i) => pad.l + band * (i + 0.5);
      axes(svg, w, h, days, list, y, pad, Math.abs)(x);
      const bw = Math.max(3, Math.min(20, band - 3));
      const hover = s('rect', { y: pad.t, height: h - pad.t - pad.b, width: band, rx: 5, class: 'gx-band', visibility: 'hidden' });
      svg.append(hover, s('line', { x1: pad.l, x2: w - pad.r, y1: y(0), y2: y(0), class: 'gx-zero' }));
      days.forEach((_, i) => {
        const l = x(i) - bw / 2; const r = l + bw;
        for (const [v, dir, color] of [[up[i], -1, colors[0]], [down[i], 1, colors[1]]]) {
          if (!v) continue;
          const a = y(0) + dir; const b = y(-dir * v); const k = Math.min(4, bw / 2, Math.abs(a - b)) * dir;
          svg.append(s('path', { d: `M${l} ${a}V${b - k}Q${l} ${b} ${l + Math.abs(k)} ${b}H${r - Math.abs(k)}Q${r} ${b} ${r} ${b - k}V${a}Z`, fill: color, class: `gx-col${dir > 0 ? ' down' : ''}`, style: `--i:${i}` }));
        }
      });
      return {
        x, at: (px) => Math.max(0, Math.min(days.length - 1, Math.floor((px - pad.l) / band))),
        mark(i) { hover.setAttribute('visibility', i < 0 ? 'hidden' : 'visible'); if (i >= 0) hover.setAttribute('x', pad.l + band * i); },
      };
    } });
  }

  /** Barras con nombre y número. rows: [{ name, n, own }] (`own`: nombre puesto por la gente, no se traduce) */
  function bars(box, rows) {
    const max = Math.max(1, ...rows.map((r) => r.n));
    const ul = document.createElement('ul'); ul.className = 'gx-bars';
    rows.forEach((r, i) => {
      const li = document.createElement('li'); const name = document.createElement('span'); const n = document.createElement('b'); const track = document.createElement('i'); const fill = document.createElement('u');
      name.textContent = r.name; if (r.own) name.setAttribute('translate', 'no');
      n.textContent = num(r.n); fill.style.width = `${(r.n / max) * 100}%`; fill.style.setProperty('--i', i); if (!r.n) fill.hidden = true;
      track.append(fill); li.append(name, n, track); ul.append(li);
    });
    box.append(ul);
  }

  /** Cuadrícula de 7 días × 24 horas: cuanto más claro, más movimiento. */
  const HEAT = ['#2b2050', '#4a3391', '#7048d0', '#a27bff', '#dccdff'];
  function heat(box, { grid, label, tip }) {
    const max = Math.max(1, ...grid.flat());
    const names = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(LOC(), { weekday: 'long', timeZone: 'UTC' }));
    const table = d('gx-heat'); table.tabIndex = 0; table.setAttribute('role', 'img'); table.setAttribute('aria-label', label);
    const card = d('gx-tip'); card.hidden = true;
    const cells = [];
    names.forEach((name, r) => {
      const tag = document.createElement('span'); tag.className = 'gx-heat-d'; tag.textContent = name.slice(0, 3); table.append(tag);
      for (let hour = 0; hour < 24; hour++) {
        const v = grid[r][hour]; const c = document.createElement('i');
        if (v) c.style.background = HEAT[Math.min(4, Math.ceil((v / max) * 5) - 1)];
        c.dataset.k = cells.length; cells.push(c); table.append(c);
      }
    });
    table.append(document.createElement('span'));
    for (let hour = 0; hour < 24; hour += 3) { const x = document.createElement('span'); x.className = 'gx-heat-h'; x.textContent = `${hour} h`; table.append(x); }
    let at = -1;
    const show = (k) => {
      cells[at]?.classList.remove('on'); at = k;
      const c = cells[k]; if (!c) { card.hidden = true; return; }
      c.classList.add('on');
      const r = Math.floor(k / 24); const hour = k % 24;
      const b = document.createElement('b'); b.textContent = num(grid[r][hour]); const t = document.createElement('span'); t.textContent = tip(grid[r][hour]);
      card.replaceChildren(d('gx-tip-d', `${names[r]}, ${hour}:00–${hour + 1}:00`), d('gx-tip-r', b, t));
      card.hidden = false;
      const w = card.offsetWidth; const full = table.clientWidth;
      card.style.left = `${Math.max(0, Math.min(full - w, c.offsetLeft + c.offsetWidth / 2 - w / 2))}px`;
      card.style.top = `${r < 3 ? c.offsetTop + c.offsetHeight + 8 : c.offsetTop - card.offsetHeight - 8}px`;
    };
    const over = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); if (el?.dataset?.k && table.contains(el)) show(Number(el.dataset.k)); };
    table.addEventListener('pointermove', over); table.addEventListener('pointerdown', over);
    table.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') show(-1); });
    table.addEventListener('blur', () => show(-1));
    table.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -24, ArrowDown: 24 }[e.key];
      if (step) { e.preventDefault(); show(Math.max(0, Math.min(167, at < 0 ? 0 : at + step))); } else if (e.key === 'Escape') show(-1);
    });
    table.append(card);
    const key = d('gx-heat-k', ...HEAT.map((c) => { const i = document.createElement('i'); i.style.background = c; return i; }));
    const less = document.createElement('span'); less.textContent = 'Menos'; const more = document.createElement('span'); more.textContent = 'Más';
    key.prepend(less); key.append(more);
    box.append(table, key);
    return { names };
  }

  /** Rosco con su leyenda. parts: [{ name, color, n }] */
  function donut(box, { parts, total, unit, label }) {
    const all = parts.reduce((n, p) => n + p.n, 0);
    const R = 74; const T = 17; const C = 2 * Math.PI * R; const gap = parts.filter((p) => p.n).length > 1 ? 3 : 0;
    const svg = s('svg', { viewBox: '0 0 184 184', class: 'gx-donut', role: 'img', 'aria-label': label });
    svg.append(s('circle', { cx: 92, cy: 92, r: R, class: 'gx-ring', 'stroke-width': T }));
    const big = document.createElement('b'); const small = document.createElement('span');
    const rows = document.createElement('ul'); rows.className = 'gx-legend';
    const arcs = [];
    const light = (k) => {
      arcs.forEach((a, i) => { a.el?.classList.toggle('dim', k >= 0 && i !== k); a.li.classList.toggle('on', i === k); });
      big.textContent = num(k < 0 ? total : parts[k].n); small.textContent = k < 0 ? unit : parts[k].name;
    };
    let from = 0;
    parts.forEach((p, k) => {
      let el = null;
      if (p.n) {
        const len = (p.n / all) * C;
        el = s('circle', { cx: 92, cy: 92, r: R, stroke: p.color, 'stroke-width': T, 'stroke-dasharray': `${Math.max(1.5, len - gap)} ${C}`, 'stroke-dashoffset': -from, transform: 'rotate(-90 92 92)', class: 'gx-arc' });
        from += len;
        svg.append(el);
      }
      const li = document.createElement('li'); const key = document.createElement('i'); key.style.background = p.color;
      const name = document.createElement('span'); name.textContent = p.name;
      const n = document.createElement('b'); n.textContent = num(p.n);
      const pc = document.createElement('em'); pc.textContent = all ? `${Math.round((p.n / all) * 100)} %` : '—';
      li.append(key, name, n, pc); rows.append(li);
      arcs.push({ el, li });
      for (const t of [el, li]) { t?.addEventListener('pointerenter', () => light(k)); t?.addEventListener('pointerleave', () => light(-1)); }
    });
    light(-1);
    box.append(d('gx-donut-box', d('gx-donut-w', svg, d('gx-donut-c', big, small)), rows));
  }

  // ───────── Bola del mundo ─────────
  let land = null;
  /** Puntos repartidos por igual sobre la esfera, solo donde hay tierra. */
  function dots() {
    if (land) return land;
    const bits = Uint8Array.from(atob(LAND), (c) => c.charCodeAt(0));
    const N = 17000; const g = Math.PI * (3 - Math.sqrt(5)); const out = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N; const r = Math.sqrt(1 - y * y); const a = (i * g) % (2 * Math.PI);
      const k = Math.min(143, Math.floor((90 - (Math.asin(y) * 180) / Math.PI) / 1.25)) * 288 + Math.min(287, Math.floor((a * 180) / Math.PI / 1.25));
      if (bits[k >> 3] & (128 >> (k & 7))) { const lon = a - Math.PI; out.push(r * Math.sin(lon), y, r * Math.cos(lon)); }
    }
    land = Float32Array.from(out);
    return land;
  }
  const vec = (lat, lon) => { const a = (lat * Math.PI) / 180; const o = (lon * Math.PI) / 180; return [Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)]; };
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

  /**
   * points: [{ lat, lon, main, tag }] (`tag`: el elemento que acompaña al punto). Gira despacio alrededor del punto principal,
   * se puede arrastrar y se para cuando no se ve.
   */
  function globe(box, { points = [], still = false } = {}) {
    const canvas = document.createElement('canvas'); canvas.className = 'gx-canvas'; canvas.setAttribute('aria-hidden', 'true');
    box.append(canvas, ...points.map((p) => p.tag).filter(Boolean));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const main = points.find((p) => p.main) || points[0];
    const home = main ? { lon: (main.lon * Math.PI) / 180, lat: (Math.max(-35, Math.min(35, main.lat * 0.62)) * Math.PI) / 180 } : { lon: 0, lat: 0.35 };
    const spots = points.map((p) => ({ ...p, v: vec(p.lat, p.lon) }));
    const other = spots.find((p) => p !== spots.find((q) => q.main) && !p.main);
    const boss = spots.find((p) => p.main);
    // Arco entre la web y el bot, por encima de la superficie
    const arc = boss && other ? Array.from({ length: 41 }, (_, i) => { const t = i / 40; const v = unit(boss.v.map((a, k) => a * t + other.v[k] * (1 - t))); const up = 1 + Math.sin(t * Math.PI) * Math.min(0.35, 0.12 + Math.hypot(...boss.v.map((a, k) => a - other.v[k])) * 0.2); return v.map((a) => a * up); }) : null;
    const stars = Array.from({ length: 70 }, (_, i) => [((i * 97.13) % 100) / 100, ((i * 53.71) % 100) / 100, 0.4 + ((i * 31) % 10) / 14]);
    const P = dots();
    let W = 0; let H = 0; let R = 0; let cx = 0; let cy = 0; let off = still ? 0 : -1.5; let tilt = 0; let grab = null; let seen = false; let raf = 0; let last = 0; let t0 = performance.now();
    const size = () => {
      const r = box.getBoundingClientRect(); const k = Math.min(2, window.devicePixelRatio || 1);
      W = r.width; H = r.height; if (!W || !H) return;
      canvas.width = W * k; canvas.height = H * k; ctx.setTransform(k, 0, 0, k, 0, 0);
      R = Math.min(W * 0.4, H * 0.41); cx = W / 2; cy = H / 2;
      draw(performance.now());
    };
    function draw(now) {
      if (!R) return;
      const t = (now - t0) / 1000;
      const a = home.lon + off + (still ? 0 : Math.sin(t * 0.16) * 0.5); const b = home.lat + tilt;
      const ca = Math.cos(a); const sa = Math.sin(a); const cb = Math.cos(b); const sb = Math.sin(b);
      const turn = ([x, y, z]) => { const X = x * ca - z * sa; const Z = x * sa + z * ca; return [X, y * cb - Z * sb, y * sb + Z * cb]; };
      const put = (v) => { const q = turn(v); return [cx + q[0] * R, cy - q[1] * R, q[2], Math.hypot(q[0], q[1])]; };
      ctx.clearRect(0, 0, W, H);
      for (const [x, y, o] of stars) { ctx.fillStyle = `rgba(220, 208, 255, ${o * 0.5})`; ctx.fillRect(x * W, y * H, 1.3, 1.3); }
      // Atmósfera y cuerpo de la bola
      let g = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.32);
      g.addColorStop(0, 'rgba(140, 100, 255, .55)'); g.addColorStop(0.22, 'rgba(130, 90, 255, .2)'); g.addColorStop(1, 'rgba(110, 80, 255, 0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.32, 0, 7); ctx.fill();
      g = ctx.createRadialGradient(cx - R * 0.42, cy - R * 0.5, R * 0.1, cx, cy, R);
      g.addColorStop(0, '#2a1a55'); g.addColorStop(0.55, '#120a2a'); g.addColorStop(1, '#06030f');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
      // Tierra: tres grupos según la luz, para no cambiar de color en cada punto
      const groups = [[], [], [], []];
      for (let i = 0; i < P.length; i += 3) {
        const X = P[i] * ca - P[i + 2] * sa; const Z = P[i] * sa + P[i + 2] * ca; const y = P[i + 1] * cb - Z * sb; const z = P[i + 1] * sb + Z * cb;
        if (z < 0.02) continue;
        const lit = z * 0.55 - X * 0.32 + y * 0.42;
        groups[lit > 0.62 ? 3 : lit > 0.34 ? 2 : lit > 0.08 ? 1 : 0].push(X, y, z);
      }
      const dot = Math.max(1.1, R / 128);
      ['rgba(122, 96, 220, .62)', 'rgba(150, 118, 250, .88)', 'rgba(186, 160, 255, .97)', '#efe6ff'].forEach((color, k) => {
        ctx.fillStyle = color;
        const q = groups[k];
        for (let i = 0; i < q.length; i += 3) { const r = dot * (0.45 + 0.55 * q[i + 2]); ctx.fillRect(cx + q[i] * R - r / 2, cy - q[i + 1] * R - r / 2, r, r); }
      });
      // Borde con luz
      g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      g.addColorStop(0, 'rgba(214, 196, 255, .95)'); g.addColorStop(0.45, 'rgba(150, 110, 255, .45)'); g.addColorStop(1, 'rgba(110, 80, 255, .14)');
      ctx.strokeStyle = g; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      // Órbitas
      for (const [k, tip, sp] of [[1.17, 0.42, 0.5], [1.24, -0.6, -0.36]]) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(tip); ctx.strokeStyle = 'rgba(180, 155, 255, .2)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(0, 0, R * k, R * k * 0.3, 0, 0.12, Math.PI - 0.12); ctx.stroke();
        const w = ((still ? 1 : t * sp) % Math.PI + Math.PI) % Math.PI;
        ctx.fillStyle = '#eadfff'; ctx.shadowColor = '#a27bff'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(Math.cos(w) * R * k, Math.sin(w) * R * k * 0.3, 2.2, 0, 7); ctx.fill(); ctx.restore();
      }
      const visible = (q) => q[2] > 0 || q[3] > 1;
      if (arc) {
        const line = arc.map(put);
        ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(205, 185, 255, .8)'; ctx.beginPath();
        let pen = false;
        for (const q of line) { if (!visible(q)) { pen = false; continue; } if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); pen = true; }
        ctx.stroke();
        const q = line[Math.floor((still ? 0.5 : (t * 0.45) % 1) * 40)];
        if (visible(q)) { ctx.save(); ctx.fillStyle = '#fff'; ctx.shadowColor = '#b79bff'; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(q[0], q[1], 2.6, 0, 7); ctx.fill(); ctx.restore(); }
      }
      for (const p of spots) {
        const q = put(p.v); const on = q[2] > 0.06;
        if (on) {
          const c = p.main ? '52, 226, 140' : '196, 172, 255';
          if (p.main) for (const k of still ? [0.4] : [0, 0.5]) { const w = (t * 0.55 + k) % 1; ctx.strokeStyle = `rgba(${c}, ${(1 - w) * 0.8})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(q[0], q[1], 5 + w * 24, 0, 7); ctx.stroke(); }
          ctx.save(); ctx.fillStyle = `rgb(${c})`; ctx.shadowColor = `rgb(${c})`; ctx.shadowBlur = p.main ? 22 : 10; ctx.beginPath(); ctx.arc(q[0], q[1], p.main ? 5.5 : 3.4, 0, 7); ctx.fill(); ctx.restore();
          if (p.main) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 2, 0, 7); ctx.fill(); }
        }
        if (p.tag) { p.tag.style.opacity = on ? 1 : 0; p.tag.style.transform = `translate(${Math.round(q[0])}px, ${Math.round(q[1])}px)`; }
      }
    }
    const loop = (now) => {
      raf = 0;
      if (!canvas.isConnected || !seen || document.hidden) return;
      if (now - last > 32) {
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (!grab) { off += -off * Math.min(1, dt * 1.1); tilt += -tilt * Math.min(1, dt * 1.1); } // vuelve sola al punto
        draw(now);
      }
      raf = requestAnimationFrame(loop);
    };
    const wake = () => { if (!raf && !still) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    new ResizeObserver(size).observe(box);
    new IntersectionObserver((list) => { seen = list.at(-1).isIntersecting; if (seen) wake(); }).observe(box);
    const onShow = () => { if (!canvas.isConnected) document.removeEventListener('visibilitychange', onShow); else wake(); };
    document.addEventListener('visibilitychange', onShow);
    canvas.addEventListener('pointerdown', (e) => { grab = { x: e.clientX, y: e.clientY, off, tilt }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('grab'); });
    canvas.addEventListener('pointermove', (e) => {
      if (!grab) return;
      off = grab.off - (e.clientX - grab.x) / R; tilt = Math.max(-1, Math.min(1, grab.tilt + (e.clientY - grab.y) / R));
      if (still) draw(performance.now());
    });
    const drop = () => { grab = null; canvas.classList.remove('grab'); };
    canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
    size();
  }

  window.AstrixCharts = { area, columns, moves, bars, heat, donut, globe, num, date };
})();
