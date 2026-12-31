// «Centro de mando» del creador: holograma, tarjetas de puntos, gráficas de todos los servidores e interruptor del bot.
// app.js lo abre con window.AstrixMando(main, { …sus ayudas }).
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs = {}, ...kids) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined));
    return el;
  };
  const HUE = { a: '#a87fff', b: '#c0307f', c: '#4a5fe0', d: '#8d8d99' }; // los del Resumen, comprobados para daltonismo

  // ───────── Cifras de puntos (rejilla de 5×7; cada fila son 5 bits) ─────────
  const FONT = {
    0: [14, 17, 17, 17, 17, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2],
    5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
    '-': [0, 0, 0, 31, 0, 0, 0], ':': [0, 1, 1, 0, 1, 1, 0], '.': [0, 0, 0, 0, 0, 0, 1], ',': [0, 0, 0, 0, 0, 1, 1], '%': [24, 25, 2, 4, 8, 19, 3],
    d: [1, 1, 13, 19, 17, 17, 15], h: [16, 16, 22, 25, 17, 17, 17], m: [0, 0, 26, 21, 21, 21, 21], ' ': [0, 0, 0, 0, 0, 0, 0],
  };
  const THIN = new Set([':', '.', ',']);
  function dots(text) {
    const P = 4;
    const svg = s('svg', { class: 'mw-dots', role: 'img', 'aria-label': text });
    let x = 0;
    for (const ch of String(text)) {
      const w = THIN.has(ch) ? 1 : 5;
      (FONT[ch] || FONT['-']).forEach((row, y) => { for (let c = 0; c < w; c++) if (row & (1 << (w - 1 - c))) svg.append(s('circle', { cx: (x + c) * P + 2, cy: y * P + 2, r: 1.6 })); });
      x += w + 1;
    }
    const wide = Math.max(1, x - 1) * P;
    svg.setAttribute('viewBox', `0 0 ${wide} ${7 * P}`);
    svg.style.aspectRatio = `${wide} / ${7 * P}`;
    return svg;
  }

  // ───────── Mini gráficas de las tarjetas (viewBox de 200×38) ─────────
  const mini = (...kids) => s('svg', { class: 'mw-mini', viewBox: '0 0 200 38', 'aria-hidden': 'true' }, ...kids);
  const clamp = (v) => Math.max(0, Math.min(1, v || 0));
  const minis = {
    bars(list) {
      const top = Math.max(1, ...list); const w = 200 / list.length;
      return mini(list.map((v, i) => { const hh = Math.max(3, (v / top) * 34); return s('rect', { x: i * w + w * 0.2, y: 38 - hh, width: w * 0.6, height: hh, rx: Math.min(2, w * 0.3), class: i === list.length - 1 ? 'on' : 'dim' }); }));
    },
    ruler(at) {
      const x = 2 + clamp(at) * 196;
      return mini(Array.from({ length: 41 }, (_, i) => s('line', { x1: 2 + i * 4.9, x2: 2 + i * 4.9, y1: i % 10 ? 20 : 13, y2: 32, class: 'tick' })), s('line', { x1: x, x2: x, y1: 4, y2: 34, class: 'needle' }), s('circle', { cx: x, cy: 4, r: 3.4, class: 'on' }));
    },
    line(at) {
      const x = 6 + clamp(at) * 188;
      return mini(s('line', { x1: 4, x2: 196, y1: 20, y2: 20, class: 'rail' }), s('line', { x1: 4, x2: x, y1: 20, y2: 20, class: 'rail on' }), s('circle', { cx: 4, cy: 20, r: 3.4, class: 'on' }), s('circle', { cx: 196, cy: 20, r: 3.4, class: 'dim' }), s('circle', { cx: x, cy: 20, r: 7.5, class: 'knob' }));
    },
    steps(at, n = 20) {
      const lit = Math.max(at > 0 ? 1 : 0, Math.round(clamp(at) * n)); const w = 200 / n;
      return mini(Array.from({ length: n }, (_, i) => s('rect', { x: i * w + 1, y: 10, width: w - 2.6, height: 20, rx: 1.6, class: i < lit ? 'on' : 'dim' })));
    },
    dots(lit, n) {
      const w = 200 / n;
      return mini(Array.from({ length: n }, (_, i) => s('circle', { cx: i * w + w / 2, cy: 20, r: Math.min(6, w * 0.34), class: i < lit ? 'on' : 'dim' })));
    },
    arc(at) {
      const a = Math.PI * (1 - clamp(at));
      return mini(s('path', { d: 'M12 34 A88 30 0 0 1 188 34', class: 'arc' }), s('line', { x1: 0, x2: 200, y1: 35, y2: 35, class: 'rail' }), s('circle', { cx: 100 + 88 * Math.cos(a), cy: 34 - 30 * Math.sin(a), r: 6, class: 'on' }));
    },
  };

  // ───────── Holograma: anillos tumbados, uno encima de otro ─────────
  const rad = (d) => (d * Math.PI) / 180;
  const at = (r, d) => `${(r * Math.cos(rad(d))).toFixed(2)} ${(r * Math.sin(rad(d))).toFixed(2)}`;
  const slice = (r1, r2, a, b) => { const big = b - a > 180 ? 1 : 0; return `M${at(r2, a)}A${r2} ${r2} 0 ${big} 1 ${at(r2, b)}L${at(r1, b)}A${r1} ${r1} 0 ${big} 0 ${at(r1, a)}Z`; };
  const FROM = 32; // dónde está el 0 del anillo de arriba
  function hologram(calm) {
    const plane = (y, flat, cls, ...kids) => s('g', { transform: `translate(400 ${y}) scale(1 ${flat})` }, s('g', { class: cls }, ...kids));
    const cells = Array.from({ length: 10 }, (_, i) => ({ a: FROM + i * 36 + 0.7, el: s('path', { class: 'mh-on' }) }));
    const big = s('text', { x: 400, y: 158, class: 'mh-num' });
    const unit = s('text', { x: 400, y: 190, class: 'mh-unit' });
    const svg = s('svg', { class: 'mh', viewBox: '150 62 500 388', role: 'img' },
      s('defs', {}, s('radialGradient', { id: 'mh-beam', cx: 0.5, cy: 0.05, r: 0.62, fy: 0.05 }, s('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0.16 }), s('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }))),
      plane(386, 0.456, 'mh-spin slow', Array.from({ length: 8 }, (_, i) => s('path', { d: slice(76, 125, i * 45 + 1, i * 45 + 44), class: `mh-floor${i % 3 === 0 ? ' lit' : ''}` }))),
      plane(358, 0.43, 'mh-spin back', s('circle', { r: 99, class: 'mh-thin', 'stroke-dasharray': '150 6 52 6' })),
      s('path', { d: 'M215 212 L301 362 A99 42 0 0 0 499 362 L585 212 Z', fill: 'url(#mh-beam)' }),
      plane(304, 0.36, 'mh-spin fast', s('circle', { r: 117, class: 'mh-dash' })),
      plane(252, 0.3, 'mh-spin', s('circle', { r: 180, class: 'mh-ring', 'stroke-dasharray': '240 9 128 9 170 9' })),
      plane(198, 0.225, 'mh-sway',
        s('circle', { r: 198, class: 'mh-edge' }), s('circle', { r: 134, class: 'mh-inner' }),
        cells.map((c) => s('path', { d: slice(143, 175, c.a, c.a + 34.6), class: 'mh-off' })), cells.map((c) => c.el),
        cells.map((c, i) => { const deg = FROM + i * 36; const [x, y] = at(216, deg).split(' '); return s('text', { transform: `translate(${x} ${y}) rotate(${deg - 90 + 180}) scale(1 1.5)`, class: 'mh-tag' }, String(i * 10)); })),
      big, unit);
    let now = 0; let run = 0;
    const put = (v) => {
      now = v;
      cells.forEach((c, i) => { const part = Math.max(0, Math.min(1, v / 10 - i)); c.el.setAttribute('d', part > 0.01 ? slice(143, 175, c.a, c.a + 34.6 * part) : ''); });
    };
    /** `pct` llena el anillo; `text` es el número grande. */
    const set = ({ pct, text, label, aria, quick }) => {
      cancelAnimationFrame(run);
      const to = Math.max(0, Math.min(100, pct || 0)); const from = now; const count = /^\d+$/.test(text) && !quick;
      unit.textContent = label; svg.setAttribute('aria-label', aria);
      if (calm || quick) { put(to); big.textContent = text; return; }
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / 900); const e = 1 - (1 - k) ** 3;
        put(from + (to - from) * e);
        big.textContent = count ? String(Math.round(Number(text) * e)) : text;
        if (k < 1 && svg.isConnected) run = requestAnimationFrame(step); else big.textContent = text;
      };
      big.textContent = count ? '0' : text;
      run = requestAnimationFrame(step);
      setTimeout(() => { if (now !== to && !svg.isConnected) put(to); }, 1200);
    };
    return { svg, set };
  }

  // Las tarjetas de puntos también las usa el Bot Finder
  window.AstrixDots = { dots, minis };

  window.AstrixMando = async function mando(main, ctx) {
    const { h, api, toast, modal, busy, tile, heroBox, crumbs, guildIcon, fmtNum, fmtWait, fmtDate, sectionNav, calm, state, showPower } = ctx;
    const C = window.AstrixCharts;
    const n = (v) => (v === null || v === undefined ? '—' : fmtNum(v));
    const plot = (el, fn) => requestAnimationFrame(() => { if (el.isConnected) fn(el); });
    const left = (ms) => Math.max(0, Math.ceil((ms - Date.now()) / 1000));
    main.append(crumbs('Configuración', 'Centro de mando'));
    const body = h('div.mando', h('div.loader', h('div.spinner'), 'Contando servidores y usuarios…'));
    main.append(body);
    let d; let p;
    try { [d, p] = await Promise.all([api('GET', '/creator/insights'), api('GET', '/creator/power')]); } catch (e) {
      body.replaceChildren(h('div.callout.danger', h('div.callout-icon', '🔒'), h('div', e.message)));
      return;
    }
    if (!body.isConnected) return;

    // ───────── Holograma ─────────
    const holo = hologram(calm);
    const caption = h('p.mc-cap');
    const pctOf = (a, b) => (a && b ? Math.min(100, Math.max(1, Math.floor((a / b) * 100))) : 0);
    const metrics = () => [
      { key: 'meta', name: 'Próxima meta', pct: pctOf(d.users.total, d.users.next), text: ['Vas por ', h('b', n(d.users.total)), ' usuarios. La siguiente meta son ', h('b', n(d.users.next)), '.'] },
      d.bot.mem && d.bot.cap ? { key: 'mem', name: 'Memoria del bot', pct: pctOf(d.bot.mem, d.bot.cap), text: ['El bot usa ', h('b', `${n(d.bot.mem)} MB`), ' de los ', h('b', `${n(d.bot.cap)} MB`), ' que tiene.'] } : null,
      { key: 'premium', name: 'Con Premium', pct: pctOf(d.servers.premium, d.servers.total), text: [h('b', n(d.servers.premium)), ' de tus ', h('b', n(d.servers.total)), ' servidores tienen Premium.'] },
    ].filter(Boolean);
    let metric = 'meta';
    const chips = h('div.mc-chips', { role: 'group', 'aria-label': 'Qué enseña el holograma' });
    const stage = h('div.mc-holo', h('div.mc-state'), holo.svg, caption, chips);
    function drawHolo(quick) {
      stage.dataset.power = p.state;
      stage.firstChild.replaceChildren(h('i'), p.state === 'on' ? (d.bot.on ? 'Encendido' : 'Sin señal del bot 24 h') : p.state === 'pending' ? 'Apagándose' : 'Apagado');
      chips.hidden = p.state !== 'on';
      if (p.state === 'pending') {
        const t = left(p.at);
        holo.set({ pct: (t / 60) * 100, text: String(t), label: 'SEGUNDOS', aria: `Se apaga en ${t} segundos`, quick });
        caption.replaceChildren('ASTRIX se apaga en todos los servidores. Todavía puedes cancelarlo.');
        return;
      }
      if (p.state === 'off') {
        holo.set({ pct: 0, text: 'OFF', label: 'APAGADO', aria: 'ASTRIX está apagado', quick: true });
        caption.replaceChildren('Ningún servidor está protegido ahora mismo.');
        return;
      }
      const list = metrics(); const m = list.find((x) => x.key === metric) || list[0];
      chips.replaceChildren(...list.map((x) => h(`button.mc-chip${x === m ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(x === m), onclick: () => { metric = x.key; drawHolo(); } }, x.name)));
      holo.set({ pct: m.pct, text: String(m.pct), label: 'POR CIENTO', aria: `${m.name}: ${m.pct} %` });
      caption.replaceChildren(...m.text);
    }

    // ───────── Tarjetas de puntos ─────────
    const widget = (title, sub, icon, value, unit, graph, from, to) => h('div.mw',
      h('div.mw-top', h('div', h('b', title), h('small', sub)), window.AstrixIcon(icon)),
      h('div.mw-val', dots(value), unit ? h('span', unit) : null),
      graph, h('div.mw-ends', h('span', from), h('span', to)));
    function widgets() {
      const sum = (l) => (l || []).reduce((a, b) => a + (b || 0), 0);
      const per = d.servers.perDay || []; const up = d.moves.up.map((x) => x || 0);
      const alive = d.bot.since ? Math.max(0, Date.now() - d.bot.since) : null;
      const day = alive === null ? 0 : Math.floor(alive / 86_400_000); const hour = alive === null ? 0 : Math.floor((alive % 86_400_000) / 3_600_000); const min = alive === null ? 0 : Math.floor((alive % 3_600_000) / 60_000);
      const stopped = d.safety.raids === null && d.safety.bots === null ? null : (d.safety.raids || 0) + (d.safety.bots || 0);
      const many = Math.min(20, Math.max(1, d.servers.total));
      const first = C.date(d.days[d.days.length - 14]);
      return h('div.mw-grid',
        widget('Servidores', 'Con ASTRIX dentro', 'castle', n(d.servers.total), null, minis.bars(per.slice(-14)), first, 'Hoy'),
        widget('Usuarios', 'En todos los servidores', 'members', n(d.users.total), null, minis.line(d.users.total / d.users.next), '0', `Meta ${n(d.users.next)}`),
        widget('Entradas', 'Gente nueva, 14 días', 'welcome', n(sum(up.slice(-14))), 'personas', minis.bars(up.slice(-14)), first, 'Hoy'),
        widget('Amenazas', 'Paradas por ASTRIX', 'shield', n(stopped), null, minis.line(stopped ? (d.safety.raids || 0) / stopped : 0), `${n(d.safety.raids)} raids`, `${n(d.safety.bots)} bots`),
        widget('Velocidad', 'De Discord al bot', 'signal', n(d.bot.ping), 'ms', minis.ruler((d.bot.ping || 0) / 300), 'Rápido', 'Lento'),
        widget('Memoria', 'La que usa el bot 24 h', 'cpu', n(d.bot.mem), 'MB', minis.steps((d.bot.mem || 0) / (d.bot.cap || Infinity)), '0', d.bot.cap ? `${n(d.bot.cap)} MB` : '—'),
        widget('Encendido', day ? 'Días y horas seguidos' : 'Horas y minutos seguidos', 'schedule', alive === null ? '—' : day ? `${day}d ${hour}h` : `${hour}:${String(min).padStart(2, '0')}`, null, minis.arc(alive === null ? 0 : (alive % 86_400_000) / 86_400_000), `Día ${day}`, `Día ${day + 1}`),
        widget('Premium', 'Servidores que lo tienen', 'premium', n(d.servers.premium), null, minis.dots(Math.round((d.servers.premium / Math.max(1, d.servers.total)) * many), many), '0', `${n(d.servers.total)} servidores`));
    }

    // ───────── Gráficas ─────────
    const head = (icon, group, title, sub, extra) => h('div.card-head', tile(icon, group), h('div.grow', h('h3', title), sub ? h('p', sub) : null), extra || null);
    const big = (v, sub) => h('div.gx-big', h('b', v), sub ? h('small', sub) : null);
    const table = (cols, rows) => {
      const det = h('details.gx-data', h('summary', 'Ver los datos'));
      det.addEventListener('toggle', () => { if (det.open && !det.querySelector('table')) det.append(h('div.gx-scroll', h('table', h('thead', h('tr', cols.map((c) => h('th', c)))), h('tbody', rows().map((r) => h('tr', r.map((c) => h('td', c)))))))); });
      return det;
    };
    const total = (l) => (l && l.some((v) => v !== null) ? l.reduce((a, b) => a + (b || 0), 0) : null);
    const keys = (list) => h('ul.gx-keys', list.map((x) => h('li', h('i', { style: `background:${x.color}` }), h('span', x.name), h('b', n(total(x.values))))));
    function usersCard() {
      const l = d.users.list; const el = h('div'); const est = l.some((x) => x.est);
      const grew = l.at(-1).n - l[0].n;
      plot(el, () => C.area(el, { days: d.days, values: l.map((x) => x.n), est: l.map((x) => x.est), color: HUE.a, label: 'Usuarios de todos los servidores en los últimos 30 días', tip: (i) => [[HUE.a, l[i].est ? 'usuarios (estimado)' : 'usuarios', n(l[i].n)]] }));
      return h('div.card.gx-wide', head('👥', 'Comunidad', 'Usuarios que cuidas', 'Todos los servidores juntos, últimos 30 días', big(n(d.users.total), grew ? `${grew > 0 ? '+' : '−'}${fmtNum(Math.abs(grew))} en 30 días` : null)), el,
        est ? h('p.gx-note', 'La parte a trazos es una estimación: de esos días el bot aún no apuntaba los miembros y se cuentan los que tenía cada servidor al empezar. La línea continua son días apuntados de verdad.') : null,
        table(['Día', 'Usuarios'], () => d.days.map((x, i) => [C.date(x), n(l[i].n)]).reverse()));
    }
    function sizesCard() {
      const names = ['Menos de 100', 'De 100 a 499', 'De 500 a 999', '1.000 o más']; const colors = [HUE.d, HUE.c, HUE.b, HUE.a]; const el = h('div');
      C.donut(el, { parts: names.map((name, i) => ({ name, color: colors[i], n: d.servers.sizes[i] })).filter((x) => x.n), total: d.servers.total, unit: d.servers.total === 1 ? 'servidor' : 'servidores', label: 'Servidores por número de miembros' });
      return h('div.card.gx-side', head('🏰', 'Configuración', 'Tamaño', 'Servidores según sus miembros'), d.servers.total ? el : h('p.gx-empty', 'Todavía no hay ningún servidor.'));
    }
    function serversCard() {
      const v = d.servers.perDay; const el = h('div');
      if (v) plot(el, () => C.columns(el, { days: d.days, series: [{ name: 'Servidores', color: HUE.a, values: v }], label: 'Servidores con ASTRIX en los últimos 30 días', tip: (i) => [[HUE.a, 'servidores', n(v[i])]] }));
      return h('div.card.gx-half', head('📈', 'Eventos', 'Servidores', 'Con ASTRIX dentro, últimos 30 días', big(n(d.servers.total), d.servers.left ? `${n(d.servers.left)} se fueron este mes` : null)),
        v ? el : h('p.gx-empty', 'Ahora mismo no se puede leer.'), v ? table(['Día', 'Servidores'], () => d.days.map((x, i) => [C.date(x), n(v[i])]).reverse()) : null);
    }
    function movesCard() {
      const { up, down } = d.moves; const any = total(up) || total(down); const el = h('div');
      if (any) plot(el, () => C.moves(el, { days: d.days, up, down, colors: [HUE.a, HUE.b], label: 'Entradas y salidas de todos los servidores', tip: (i) => [[HUE.a, 'entraron', n(up[i])], [HUE.b, 'salieron', n(down[i])]] }));
      return h('div.card.gx-half', head('🚪', 'Comunidad', 'Entradas y salidas', 'Todos los servidores, desde que se apuntan'),
        keys([{ name: 'Entraron', color: HUE.a, values: up }, { name: 'Salieron', color: HUE.b, values: down }]),
        any ? el : h('p.gx-empty', 'Todavía no ha entrado ni salido nadie desde que se apunta.'),
        any ? table(['Día', 'Entraron', 'Salieron'], () => d.days.map((x, i) => [C.date(x), n(up[i]), n(down[i])]).reverse()) : null);
    }
    function activityCard() {
      const series = [{ name: 'Tickets', color: HUE.a, values: d.activity.tickets }, { name: 'Sanciones', color: HUE.b, values: d.activity.sanctions }].filter((x) => x.values);
      const any = series.some((x) => total(x.values)); const el = h('div');
      if (any) plot(el, () => C.columns(el, { days: d.days, series, label: 'Tickets y sanciones de todos los servidores', tip: (i) => series.map((x) => [x.color, x.name.toLowerCase(), n(x.values[i])]) }));
      return h('div.card.gx-half', head('⚡', 'Eventos', 'Trabajo del bot', 'Tickets y sanciones de todos, últimos 30 días'), keys(series),
        any ? el : h('p.gx-empty', 'Todo tranquilo: ni tickets ni sanciones en estos 30 días.'),
        any ? table(['Día', ...series.map((x) => x.name)], () => d.days.map((x, i) => [C.date(x), ...series.map((q) => n(q.values[i]))]).reverse()) : null);
    }
    function modulesCard() {
      const el = h('div');
      if (d.modules?.length) C.bars(el, d.modules.map((m) => ({ name: m.name, n: m.n })));
      return h('div.card.gx-half', head('🧩', 'Configuración', 'Lo más usado', 'Módulos que los dueños han configurado'), d.modules?.length ? el : h('p.gx-empty', d.modules ? 'Todavía nadie ha configurado ningún módulo.' : 'Ahora mismo no se puede leer.'));
    }
    function listCard() {
      const all = d.servers.list; const box = h('ul.mc-list'); let open = false;
      const find = h('input.input', { type: 'search', placeholder: 'Buscar un servidor', 'aria-label': 'Buscar un servidor' });
      const more = h('button.btn.small', { type: 'button', onclick: () => { open = true; draw(); } });
      const row = (g) => h('li', guildIcon(g),
        h('div.mc-who', h('b', { translate: 'no' }, g.name), h('small', g.premium ? h('span.mc-tag', 'Premium') : null, g.since ? `Con ASTRIX desde el ${C.date(new Date(g.since).toISOString().slice(0, 10))}` : 'Con ASTRIX dentro')),
        g.week ? h(`span.mc-week${g.week > 0 ? '.up' : ''}`, `${g.week > 0 ? '+' : '−'}${fmtNum(Math.abs(g.week))} en 7 días`) : null,
        h('div.mc-n', h('b', n(g.members)), h('small', 'miembros')));
      function draw() {
        const q = find.value.trim().toLowerCase(); const hits = q ? all.filter((g) => g.name.toLowerCase().includes(q) || g.id === q) : all;
        const show = open || q ? hits : hits.slice(0, 8);
        box.replaceChildren(...(show.length ? show.map(row) : [h('li.mc-none', 'Ningún servidor se llama así.')]));
        more.hidden = show.length >= hits.length; more.textContent = `Ver los ${fmtNum(hits.length)}`;
      }
      find.addEventListener('input', draw); draw();
      return h('div.card.mc-full', head('🏰', 'Configuración', 'Tus servidores', 'De más a menos miembros', all.length > 8 ? find : null), box, more);
    }

    // ───────── Interruptor ─────────
    const powerCard = h('div.card.mc-power');
    const shut = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    const send = async (path, data) => { p = await api('POST', `/creator/power/${path}`, data || {}); paint(); };
    const secret = (label, attrs = {}, help) => { const input = h('input.input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: 12, ...attrs }); return { input, el: h('div.field', h('label', label), input, help ? h('div.help', help) : null) }; };
    /** Casilla del código que llega por privado, con su botón para pedirlo. */
    function codeField(purpose) {
      const input = h('input.input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 8, placeholder: '000000' });
      const btn = h('button.btn', { type: 'button' }, 'Enviarme el código');
      btn.addEventListener('click', async () => {
        try { await busy(btn, () => api('POST', '/creator/power/code', { purpose })); } catch (e) { toast(e.message, 'error'); return; }
        toast('Código enviado. Mira tus privados de Discord.', 'ok');
        input.focus();
        const until = Date.now() + 30_000;
        btn.disabled = true;
        const t = setInterval(() => { const q = left(until); if (q && btn.isConnected) { btn.textContent = `Otro en ${q} s`; return; } clearInterval(t); btn.disabled = false; btn.textContent = 'Enviarme otro'; }, 500);
      });
      return { input, el: h('div.field', h('label', 'Código que te mando por privado'), h('div.mc-code', input, btn), h('div.help', 'Te llega por mensaje privado de Discord y vale 5 minutos.')) };
    }
    async function pinFlow() {
      const code = codeField('pin');
      const old = p.pin ? secret('Tu PIN de ahora') : null;
      const a = secret('PIN nuevo', { autocomplete: 'new-password' }, 'De 6 a 12 números. No valen iguales ni seguidos.');
      const b = secret('Repite el PIN nuevo', { autocomplete: 'new-password' });
      const ok = await modal(p.pin ? 'Cambiar el PIN de seguridad' : 'Crear el PIN de seguridad', h('div.mc-form',
        h('p', 'Hace falta para apagar y para encender ASTRIX. No lo compartas con nadie: ni yo te lo voy a pedir por el chat.'), code.el, old?.el || null, a.el, b.el), {
        okText: 'Guardar PIN',
        onOk: async () => { if (a.input.value !== b.input.value) throw new Error('Los dos PIN no son iguales.'); await send('pin', { code: code.input.value, pin: a.input.value, old: old?.input.value }); },
      });
      if (ok) toast('PIN guardado', 'ok');
    }
    async function forgotFlow() {
      const code = codeField('forgot');
      const ok = await modal('He olvidado el PIN', h('div.mc-form', h('p', 'Por seguridad, el PIN no se borra al momento: se borra dentro de 24 horas. Te aviso por privado y, si no has sido tú, puedes pararlo desde allí.'), code.el), { okText: 'Borrarlo en 24 horas', danger: true, onOk: () => send('forgot', { code: code.input.value }) });
      if (ok) toast('El PIN se borrará en 24 horas', 'ok');
    }
    /** Botón que hay que mantener pulsado 3 segundos (ratón, dedo o teclado). */
    function holdButton(text, run) {
      const btn = h('button.btn.danger.mc-hold', { type: 'button' }, h('i'), h('span', text));
      let t = 0;
      const start = () => { if (t || btn.disabled) return; btn.classList.add('holding'); t = setTimeout(() => { stop(); run(btn); }, 3000); };
      const stop = () => { clearTimeout(t); t = 0; btn.classList.remove('holding'); };
      btn.addEventListener('pointerdown', start);
      for (const e of ['pointerup', 'pointerleave', 'pointercancel', 'blur', 'keyup']) btn.addEventListener(e, stop);
      btn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); start(); } });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
      return btn;
    }
    const hoursName = (x) => (x === 0 ? 'Hasta que lo encienda yo' : x === 1 ? '1 hora' : `${x} horas`);
    function offFlow() {
      const code = codeField('off'); const pin = secret('Tu PIN de seguridad');
      const phrase = h('input.input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: p.phrase });
      const hours = h('select.input', p.hours.map((x) => h('option', { value: x }, hoursName(x))));
      const why = h('input.input', { maxlength: 200, placeholder: 'Ej: arreglar un fallo grave' });
      const hold = holdButton('Mantén pulsado 3 segundos', async (btn) => {
        try {
          await busy(btn, () => send('off', { code: code.input.value, pin: pin.input.value, phrase: phrase.value, hours: Number(hours.value), why: why.value }));
          shut(); toast('Cuenta atrás en marcha. Tienes 60 segundos para cancelar.', 'ok');
        } catch (e) { toast(e.message, 'error'); }
      });
      modal('Apagar ASTRIX en todos los servidores', h('div.mc-form',
        h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', h('b', `Se queda sin protección en ${n(d.servers.total)} ${d.servers.total === 1 ? 'servidor' : 'servidores'}`), h('p', 'Mientras esté apagado no frena raids, no modera, no abre tickets y no contesta a los comandos. No se borra nada.'))),
        code.el, pin.el, h('div.field', h('label', 'Escribe ', h('b', { translate: 'no' }, p.phrase)), phrase),
        h('div.mc-two', h('div.field', h('label', 'Cuánto tiempo'), hours), h('div.field', h('label', 'Motivo (opcional)'), why)), hold), { info: true, okText: 'Cerrar sin apagar' });
    }
    const cancelOff = (btn) => busy(btn, () => send('on')).then(() => toast('Apagado cancelado. ASTRIX sigue encendido.', 'ok')).catch((e) => toast(e.message, 'error'));

    function drawPower() {
      const locked = p.locked && p.locked > Date.now();
      const kids = [h('div.mc-ptop', h('div', h('small.eyebrow', 'Solo tú'), h('h3', 'Interruptor general')), h('span.mc-lamp', h('i'), p.state === 'on' ? 'Encendido' : p.state === 'pending' ? 'Apagándose' : 'Apagado'))];
      const powerBtn = (label, onclick, off) => h(`button.mc-btn${off ? '.is-off' : ''}`, { type: 'button', 'aria-label': label, disabled: locked && p.state !== 'pending' ? 'disabled' : null, onclick }, h('i'), window.AstrixIcon('power'));
      if (p.state === 'pending') {
        kids.push(powerBtn('Cancelar el apagado', (e) => cancelOff(e.currentTarget)), h('b.mc-big', `Se apaga en ${left(p.at)} s`), h('p', 'Te he mandado un privado. Si no has sido tú, cancélalo ya y cambia el PIN.'),
          h('button.btn.primary', { type: 'button', onclick: (e) => cancelOff(e.currentTarget) }, 'Cancelar el apagado'));
      } else if (p.state === 'off') {
        const pin = secret('Tu PIN de seguridad');
        const on = h('button.btn.primary', { type: 'button', onclick: async () => { try { await busy(on, () => send('on', { pin: pin.input.value })); toast('ASTRIX vuelve a estar encendido', 'ok'); } catch (e) { toast(e.message, 'error'); refreshPower(); } } }, 'Encender ASTRIX');
        pin.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') on.click(); });
        kids.push(powerBtn('Encender ASTRIX', () => pin.input.focus(), true), h('b.mc-big', 'ASTRIX está apagado'),
          h('p', p.until ? `Se enciende solo el ${fmtDate(p.until)}.` : 'Seguirá apagado hasta que lo enciendas tú.'), p.why ? h('p', { translate: 'no' }, `«${p.why}»`) : null, h('div.mc-form', pin.el, on));
      } else {
        kids.push(powerBtn(p.pin ? 'Apagar ASTRIX' : 'Crear mi PIN de seguridad', () => (p.pin ? offFlow() : pinFlow())), h('b.mc-big', p.pin ? 'Apagar el bot en todos los servidores' : 'Primero, crea tu PIN'),
          h('p', p.pin ? 'Solo para una emergencia. Sin ASTRIX, ningún servidor está protegido.' : 'El botón no funciona hasta que tengas un PIN de seguridad que solo sepas tú.'),
          h(`button.btn${p.pin ? '.danger' : '.primary'}`, { type: 'button', disabled: locked ? 'disabled' : null, onclick: () => (p.pin ? offFlow() : pinFlow()) }, p.pin ? 'Apagar ASTRIX…' : 'Crear mi PIN de seguridad'));
      }
      if (locked) kids.push(h('div.callout.danger', h('div.callout-icon', '🔒'), h('div', h('b', 'Interruptor bloqueado'), h('p', `Hubo 5 fallos seguidos. Se desbloquea en ${fmtWait(left(p.locked))}.`))));
      if (p.pinDropAt) kids.push(h('div.callout.warn', h('div.callout-icon', '⏳'), h('div', h('b', 'El PIN se va a borrar'), h('p', `Se borra el ${fmtDate(p.pinDropAt)}. Después podrás crear otro.`), h('button.btn.small', { type: 'button', onclick: (e) => busy(e.currentTarget, () => send('keep')).then(() => toast('El PIN se queda como estaba', 'ok')).catch((x) => toast(x.message, 'error')) }, 'Conservar el PIN'))));
      kids.push(h('ul.mc-locks', ['Solo tu cuenta de Discord', 'Código por privado', 'PIN secreto', 'Frase escrita a mano', 'Botón de 3 segundos', '60 s para cancelar', '5 fallos: bloqueo de 1 h'].map((t) => h('li', window.AstrixIcon('security'), t))));
      if (p.pin && p.state === 'on') kids.push(h('div.mc-links', h('button.btn.small.ghost', { type: 'button', onclick: pinFlow }, 'Cambiar el PIN'), p.pinDropAt ? null : h('button.btn.small.ghost', { type: 'button', onclick: forgotFlow }, 'He olvidado el PIN')));
      if (p.log.length) kids.push(h(`details.mc-log`, { open: logOpen ? 'open' : null, ontoggle: (e) => { logOpen = e.currentTarget.open; } }, h('summary', 'Historial del interruptor'), h('ul', p.log.map((x) => h(`li${x.bad ? '.bad' : ''}`, h('span', x.what), h('time', fmtDate(x.t)))))));
      powerCard.dataset.power = p.state;
      powerCard.replaceChildren(...kids.filter(Boolean));
    }
    let logOpen = false; let seen = null;
    /** Pinta lo que depende del interruptor. En la cuenta atrás se llama cada segundo. */
    function paint() {
      const kind = JSON.stringify([p.state, p.pin, p.pinDropAt, p.locked, p.log[0]?.t]);
      if (kind !== seen) { const was = seen && JSON.parse(seen)[0]; seen = kind; drawPower(); drawHolo(was === p.state); showPower(p.state === 'off' ? { until: p.until } : null); }
    }
    const refreshPower = async () => { try { p = await api('GET', '/creator/power'); paint(); } catch { /* se mira en la siguiente vuelta */ } };
    let tick = 0;
    const timer = setInterval(() => {
      if (!body.isConnected) { clearInterval(timer); return; }
      if (document.hidden) return;
      tick += 1;
      if (p.state === 'pending') {
        const b = powerCard.querySelector('.mc-big'); if (b) b.textContent = `Se apaga en ${left(p.at)} s`;
        drawHolo(true);
        if (tick % 5 === 0 || left(p.at) === 0) refreshPower();
      } else if ((p.state === 'off' && tick % 20 === 0) || (p.locked && p.locked < Date.now() && tick % 5 === 0)) refreshPower();
    }, 1000);

    // ───────── La página ─────────
    const cash = window.AstrixDinero(ctx); const cmds = window.AstrixComandos(ctx);
    function draw() {
      const again = h('button.btn', { type: 'button', onclick: async () => { try { await busy(again, async () => { d = await api('GET', '/creator/insights?fresh=1'); }); draw(); } catch (e) { toast(e.message, 'error'); } } }, '🔄 Actualizar');
      const top = h('div.mc-top', stage, powerCard); const cards = widgets();
      const charts = h('div.gx.mc-charts', usersCard(), sizesCard(), serversCard(), movesCard(), activityCard(), modulesCard()); const list = listCard();
      seen = null;
      body.replaceChildren(heroBox('mando', 'Centro de mando', 'Todos los servidores con ASTRIX de un vistazo, y el interruptor general. Esta página solo la ves tú.', [h('a.btn', { href: '#/lista-negra' }, '⛔ Añadir bots a la lista negra'), again],
          d.accounts ? h('span.hero-pill', window.AstrixIcon('security'), d.accounts === 1 ? 'Privado · solo entra tu cuenta' : `Privado · pueden entrar ${d.accounts} cuentas`) : null),
        sectionNav([['⚡', 'Interruptor', top], ['💰', 'Dinero', cash], ['📊', 'En cifras', cards], ['📈', 'Gráficas', charts], ['🏰', 'Servidores', list], ['⌨️', 'Tus comandos', cmds]]), top, cash, cards, charts, list, cmds);
      paint();
    }
    draw();
  };
})();
