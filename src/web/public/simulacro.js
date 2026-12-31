/* ASTRIX · Simulacro de ataque y caja negra.
 * El servidor calcula qué pasaría en cada ataque (src/bot/modules/drill.js); aquí solo se dibuja. Un escenario en canvas:
 * los canales del servidor alrededor del logo, el atacante en rojo y ASTRIX en azul. Lo usan el panel, la portada y la caja negra. */
(() => {
  'use strict';
  const RED = '#ff3b4e'; const BLUE = '#4f9bff'; const GREEN = '#2ee58a'; const AMBER = '#ffb020';
  const TONE = { ok: GREEN, half: AMBER, bad: RED };
  const WORD = { ok: 'FRENADO', half: 'A MEDIAS', bad: 'PASARÍA' };
  const T = (s) => window.astrixI18n?.t?.(s) ?? s;
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`; };
  const ease = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;
  const seg = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const logo = new Image(); logo.src = '/brand-logo';
  // Momentos de cada ataque, en segundos
  const HIT = .4; const REACT = 1.6; const END = 3;

  /** El escenario. `play(x)` devuelve una promesa que termina con el ataque. */
  function stage(h, { channels = [], calm = false, trap = null }) {
    const cv = h('canvas.sim-cv', { 'aria-hidden': 'true' });
    const el = h('div.sim-stage', cv);
    const g = cv.getContext('2d');
    let W = 0; let H = 0; let pills = []; let cur = null; let t0 = 0; let last = 0; let seen = true; let speed = 1; let clock = 0; let bits = [];
    const small = () => W < 620;
    /** El centro va algo más arriba: abajo está el cartel con el nombre del ataque. */
    const CY = () => (H - 58) / 2 + 4;

    function layout() {
      const w = el.clientWidth || 900; const hh = el.clientHeight || 480; const d = Math.min(window.devicePixelRatio || 1, 2);
      if (w === W && hh === H) return;
      W = w; H = hh; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
      const list = small() ? pick(channels, 8) : channels;
      const outer = small() ? list.length : Math.min(list.length, Math.max(8, Math.round(list.length * .64)));
      const pw = small() ? 86 : 118;
      pills = list.map((name, i) => {
        const out = i < outer; const n = out ? outer : list.length - outer; const k = out ? i : i - outer;
        const a = (k / n) * Math.PI * 2 - Math.PI / 2 + (out ? Math.PI / n : 0);
        const rx = out ? W / 2 - pw / 2 - 12 : W * .27; const ry = out ? CY() - 30 : (H - 58) * .29;
        return { name, trap: name === trap, a, x: W / 2 + Math.cos(a) * rx, y: CY() + Math.sin(a) * ry, w: pw, hit: 0, tone: null };
      });
      // Que no se pisen entre ellos, ni con el centro ni con el contador de arriba
      const hgt = small() ? 23 : 28; const top = hgt / 2 + 8; const low = H - 62 - hgt / 2;
      for (let k = 0; k < 90; k++) {
        for (let i = 0; i < pills.length; i++) {
          const p = pills[i];
          for (let j = i + 1; j < pills.length; j++) {
            const q = pills[j]; const ox = pw + 8 - Math.abs(p.x - q.x); const oy = hgt + 8 - Math.abs(p.y - q.y);
            if (ox <= 0 || oy <= 0) continue;
            if (oy < ox) { const d2 = (p.y <= q.y ? -oy : oy) / 2; p.y += d2; q.y -= d2; } else { const d2 = (p.x <= q.x ? -ox : ox) / 2; p.x += d2; q.x -= d2; }
          }
          const dx = p.x - W / 2; const dy = p.y - CY(); const e = Math.hypot(dx / (pw / 2 + R() + 14), dy / (hgt / 2 + R() + 14));
          if (e < 1 && e > 0) { p.x = W / 2 + dx / e; p.y = CY() + dy / e; }
          if (p.x - pw / 2 < 112 && p.y - hgt / 2 < 108) { if (112 - p.x + pw / 2 < 108 - p.y + hgt / 2) p.x = 112 + pw / 2; else p.y = 108 + hgt / 2; }
          p.x = Math.min(W - pw / 2 - 8, Math.max(pw / 2 + 8, p.x)); p.y = Math.min(low, Math.max(top, p.y));
        }
      }
    }
    /** Reparte: si no caben todos, el canal trampa siempre se queda. */
    function pick(list, n) {
      if (list.length <= n) return list;
      const l = list.slice(0, n); if (trap && list.includes(trap) && !l.includes(trap)) l[n - 1] = trap;
      return l;
    }
    const R = () => (small() ? 46 : 62);
    function glow(x, y, r, color, a) { const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, rgba(color, a)); k.addColorStop(1, rgba(color, 0)); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); }
    function burst(x, y, color, n, v = 160) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283; const s = v * (.25 + Math.random()); bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color, s: 1 + Math.random() * 2.4 }); } }
    function cut(text, w) { let s = text; while (s.length > 2 && g.measureText(s).width > w) s = s.slice(0, -1); return s === text ? s : `${s.trimEnd()}…`; }

    function pill(p, t) {
      const color = p.tone || '#ffffff'; const dead = p.dead || 0; const shake = p.hit > 0 ? Math.sin(t * 60) * p.hit * 5 : 0;
      const x = p.x + shake; const y = p.y + dead * 7; const hgt = small() ? 23 : 28;
      g.globalAlpha = 1 - dead * .62;
      g.beginPath(); g.roundRect(x - p.w / 2, y - hgt / 2, p.w, hgt, hgt / 2);
      g.fillStyle = p.tone ? rgba(p.tone, .16) : '#0d0d10'; g.fill();
      g.lineWidth = 1; g.strokeStyle = p.tone ? rgba(p.tone, .85) : p.trap ? rgba(AMBER, .6) : 'rgba(255,255,255,.16)'; g.stroke();
      g.fillStyle = p.tone ? color : '#d9dbe3'; g.font = `600 ${small() ? 10 : 11.5}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(cut(p.name, p.w - 20), x, y + .5);
      if (dead > .5) { g.strokeStyle = rgba(RED, dead); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - p.w / 2 + 10, y); g.lineTo(x + p.w / 2 - 10, y); g.stroke(); }
      g.globalAlpha = 1;
    }
    function core(t, tone, power) {
      const x = W / 2; const y = CY(); const r = R();
      glow(x, y, r * 3.1, tone, .1 + power * .25);
      for (let i = 0; i < 3; i++) {
        const rr = r + 12 + i * 9; const a = t * (i % 2 ? -.5 : .38) * (1 + i * .4);
        g.strokeStyle = rgba(tone, .75 - i * .2 + power * .3); g.lineWidth = i ? 1.2 : 2.2;
        for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x, y, rr, a + k * 2.094, a + k * 2.094 + 1.25 - i * .22); g.stroke(); }
      }
      g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fillStyle = '#000'; g.fill(); g.strokeStyle = rgba(tone, .55); g.lineWidth = 1; g.stroke();
      if (logo.complete && logo.naturalWidth) { const s = r * 1.42; g.save(); g.beginPath(); g.arc(x, y, r - 1, 0, 6.283); g.clip(); g.drawImage(logo, x - s / 2, y - s / 2, s, s); g.restore(); }
    }
    function floor(t) {
      const x = W / 2; const y = CY(); const m = Math.max(W, H) * .62;
      g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1;
      for (let i = 1; i < 5; i++) { g.beginPath(); g.ellipse(x, y, (W / 2) * (i / 4.2), CY() * (i / 4.2), 0, 0, 6.283); g.stroke(); }
      if (g.createConicGradient) { const c = g.createConicGradient(t * .9, x, y); c.addColorStop(0, rgba(BLUE, 0)); c.addColorStop(.86, rgba(BLUE, 0)); c.addColorStop(1, rgba(BLUE, .13)); g.fillStyle = c; g.save(); g.beginPath(); g.ellipse(x, y, W / 2, CY(), 0, 0, 6.283); g.clip(); g.fillRect(x - m, y - m, m * 2, m * 2); g.restore(); }
    }
    function beam(x1, y1, x2, y2, color, a, w = 1.6) { g.strokeStyle = rgba(color, a * .28); g.lineWidth = w * 4; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.strokeStyle = rgba(color, a); g.lineWidth = w; g.stroke(); }
    function label(text, x, y, color, size = 12, a = 1) {
      g.font = `700 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = g.measureText(text).width + size * 1.7; const X = Math.max(w / 2 + 8, Math.min(W - w / 2 - 8, x));
      g.globalAlpha = a; g.fillStyle = 'rgba(0,0,0,.88)'; g.beginPath(); g.roundRect(X - w / 2, y - size, w, size * 2, size); g.fill(); g.strokeStyle = rgba(color, .75); g.lineWidth = 1; g.stroke();
      g.fillStyle = color; g.fillText(text, X, y + .5); g.globalAlpha = 1;
    }

    function scene(x, t) {
      const cx = W / 2; const cy = CY(); const tone = TONE[x.state]; const stopped = x.state !== 'bad';
      const gone = stopped ? ease(seg(t, REACT + .12, REACT + .5)) : 0;
      const from = { x: cx + Math.cos(x.dir) * W * .33, y: cy + Math.sin(x.dir) * H * .26 };
      const ax = from.x; const ay = from.y; const inn = ease(seg(t, 0, .35));
      const hits = Math.max(1, Math.min(x.targets.length, stopped ? Math.min(x.at || 1, x.targets.length) : x.targets.length));
      const swarm = x.fx === 'raid';
      // Golpes a los canales
      if (!swarm) x.targets.slice(0, hits).forEach((p, i) => {
        const at = HIT + (i / hits) * (REACT - HIT - .3); const k = seg(t, at, at + .28);
        if (k <= 0) return;
        if (k < 1 && t < REACT + .1) beam(ax, ay, ax + (p.x - ax) * ease(k * 1.6), ay + (p.y - ay) * ease(k * 1.6), RED, 1 - k * .5);
        if (k > .5 && !p.done) { p.done = true; burst(p.x, p.y, RED, 9, 90); }
        const heal = x.heals ? seg(t, REACT + .4 + (i / hits) * .5, REACT + .65 + (i / hits) * .5) : 0;
        p.hit = Math.max(0, 1 - seg(t, at, at + .5)) * (k > .4 ? 1 : 0);
        p.tone = heal > .1 ? GREEN : k > .5 ? RED : null; p.dead = x.breaks && k > .5 ? 1 - heal : 0;
      });
      // La nube de cuentas de un raid: choca contra el escudo
      if (swarm) for (let i = 0; i < 60; i++) {
        const a = i * 2.399 + x.dir; const k = seg(t, .1 + i * .016, REACT - .25 + i * .005); const r0 = Math.max(W, H) * .6; const stop = stopped ? R() + 46 : R() * .5;
        const r = r0 + (stop - r0) * ease(k); const back = stopped ? ease(seg(t, REACT, REACT + .7)) : 0; const rr = r + back * r0;
        g.fillStyle = rgba(RED, (1 - back) * .95); g.beginPath(); g.arc(cx + Math.cos(a) * rr * (W > H ? 1.25 : 1), cy + Math.sin(a) * rr * (W > H ? .8 : 1.1), small() ? 2.3 : 3, 0, 6.283); g.fill();
      }
      // El atacante
      if (!swarm && gone < 1) {
        glow(ax, ay, 90, RED, .35 * inn * (1 - gone)); g.globalAlpha = inn * (1 - gone);
        g.save(); g.translate(ax, ay); g.rotate(t * 1.6); g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 6; i++) { const r = i % 2 ? 11 : 24 + gone * 30; const a = i * 1.0472; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.stroke(); g.fillStyle = rgba(RED, .35); g.fill(); g.restore(); g.globalAlpha = 1;
      }
      const tag = t < REACT + .1 ? [cutText(T(x.who)), swarm ? cx : ax, swarm ? cy - R() - 58 : ay - 40, RED, small() ? 10.5 : 13, inn] : null;
      // La respuesta de ASTRIX
      const wave = seg(t, REACT, REACT + .8);
      if (stopped && wave > 0 && wave < 1) { g.strokeStyle = rgba(BLUE, 1 - wave); g.lineWidth = 3 * (1 - wave) + .5; g.beginPath(); g.ellipse(cx, cy, R() + ease(wave) * W * .5, R() + ease(wave) * CY(), 0, 0, 6.283); g.stroke(); }
      if (stopped && !swarm && t > REACT && t < REACT + .45) beam(cx, cy, ax, ay, BLUE, 1 - seg(t, REACT + .2, REACT + .45), 3);
      if (stopped && t > REACT + .14 && !x.boom) { x.boom = true; if (!swarm) { burst(ax, ay, RED, 46, 260); burst(ax, ay, '#ffffff', 14, 200); } else burst(cx, cy, BLUE, 40, 320); }
      if (!stopped && t > REACT) { g.fillStyle = rgba(RED, .16 * (1 - seg(t, REACT, REACT + .9))); g.fillRect(0, 0, W, H); }
      return { tone: t > REACT ? tone : RED, power: t > REACT ? 1 - seg(t, REACT, END) * .6 : .35, badge: seg(t, REACT + .2, REACT + .45), tag };
    }
    const cutText = (s) => (small() && s.length > 26 ? `${s.slice(0, 25)}…` : s);

    function draw(now) {
      raf = 0;
      if (!el.isConnected || !seen || document.hidden) return;
      const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; clock += dt; layout();
      g.clearRect(0, 0, W, H); floor(clock);
      let st = { tone: BLUE, power: 0, badge: 0 };
      if (cur) { t0 += dt * speed; for (const p of pills) { p.hit = 0; p.tone = null; p.dead = 0; } st = scene(cur, t0); }
      for (const p of pills) pill(p, clock);
      bits = bits.filter((b) => (b.life -= dt * 1.5) > 0);
      for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= .96; b.vy *= .96; g.fillStyle = rgba(b.color, b.life); g.fillRect(b.x, b.y, b.s, b.s); }
      core(clock, st.tone, st.power);
      if (st.tag) label(...st.tag);
      if (st.badge > 0 && cur) label(cur.badge, W / 2, H / 2 + R() + (small() ? 58 : 66), TONE[cur.state], small() ? 12 : 15, st.badge);
      if (cur && t0 >= END) { const d = cur.done; cur = null; for (const p of pills) { p.done = false; p.tone = null; p.dead = 0; p.hit = 0; } d(); }
      raf = requestAnimationFrame(draw);
    }
    let raf = 0;
    const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(draw); } };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }); io.observe(el);
    const vis = () => { if (!el.isConnected) document.removeEventListener('visibilitychange', vis); else if (!document.hidden) wake(); };
    document.addEventListener('visibilitychange', vis);
    requestAnimationFrame(wake); logo.addEventListener('load', wake, { once: true });

    return {
      el, wake,
      get busy() { return !!cur; },
      set speed(v) { speed = v; },
      /** Termina ya el ataque que se está viendo. */
      skip() { if (cur) t0 = END; },
      play(x) {
        if (calm) return Promise.resolve();
        layout();
        const order = x.fx === 'trap' ? pills : [...pills].sort((a, b) => Math.abs(Math.sin((a.a - x.i) * 2.1)) - Math.abs(Math.sin((b.a - x.i) * 2.1)));
        const one = ['admin', 'fake', 'key', 'scam', 'bot'].includes(x.fx) && x.state !== 'bad';
        const targets = x.fx === 'trap' && x.state === 'ok' ? [...pills.filter((p) => !p.trap).slice(0, Math.max(0, (x.at || 1) - 1)), ...pills.filter((p) => p.trap)] : one ? order.slice(0, 1) : order;
        return new Promise((done) => {
          t0 = 0; speed = speed || 1; for (const p of pills) p.done = false;
          cur = { ...x, targets, dir: (x.i || 0) * 2.4 - .6, breaks: x.breaks ?? ['nuke', 'combo', 'bot'].includes(x.fx), heals: x.heals ?? x.state === 'ok', badge: x.badge || badge(x), done };
          wake();
        });
      },
    };
  }
  const badge = (x) => { const w = T(WORD[x.state]); return x.state !== 'bad' && x.at > 1 ? `${w} · ${x.at}/${x.tried}` : w; };

  /** Tarjeta para compartir (PNG de 1200 × 630). */
  async function card(r) {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 630; const g = c.getContext('2d'); const full = r.held === r.total; const tone = full ? GREEN : r.held >= r.total * .7 ? AMBER : RED;
    await document.fonts?.load?.("800 200px 'AstrixNum'").catch(() => {}); if (!logo.complete) await logo.decode().catch(() => {});
    g.fillStyle = '#000'; g.fillRect(0, 0, 1200, 630);
    const k = g.createRadialGradient(900, 315, 0, 900, 315, 470); k.addColorStop(0, rgba(tone, .26)); k.addColorStop(1, rgba(tone, 0)); g.fillStyle = k; g.fillRect(0, 0, 1200, 630);
    for (let i = 0; i < 4; i++) { g.strokeStyle = rgba(tone, .7 - i * .15); g.lineWidth = i ? 2 : 4; for (let j = 0; j < 3; j++) { g.beginPath(); g.arc(900, 315, 168 + i * 22, i * .7 + j * 2.094, i * .7 + j * 2.094 + 1.4 - i * .18); g.stroke(); } }
    g.beginPath(); g.arc(900, 315, 146, 0, 6.283); g.fillStyle = '#000'; g.fill(); if (logo.naturalWidth) { g.save(); g.clip(); g.drawImage(logo, 790, 205, 220, 220); g.restore(); }
    const F = 'system-ui, sans-serif'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#9aa0ad'; g.font = `700 24px ${F}`; g.fillText(T('SIMULACRO DE ATAQUE'), 80, 112);
    g.fillStyle = '#fff'; let s = 46; const name = r.server.name; do { g.font = `800 ${s}px ${F}`; s -= 2; } while (g.measureText(name).width > 560 && s > 20); g.fillText(name, 80, 172);
    g.fillStyle = tone; g.font = "800 190px 'AstrixNum', sans-serif"; g.fillText(String(r.held), 72, 380); const w = g.measureText(String(r.held)).width;
    g.fillStyle = '#5d5d66'; g.font = "800 84px 'AstrixNum', sans-serif"; g.fillText(`/${r.total}`, 82 + w, 380);
    g.fillStyle = '#fff'; g.font = `700 32px ${F}`; g.fillText(T(full ? 'Ningún ataque pasa' : 'ataques frenados'), 80, 438);
    r.list.forEach((x, i) => { g.fillStyle = TONE[x.state]; g.beginPath(); g.roundRect(80 + i * 42, 474, 32, 12, 6); g.fill(); });
    g.fillStyle = '#9aa0ad'; g.font = `600 24px ${F}`; g.fillText(`${T('Protegido por')} ASTRIX · ${location.host}`, 80, 552);
    return c;
  }

  /** Marcador, lista de ataques y escenario: lo comparten el panel y la portada. */
  function theatre(h, { r, calm, title, onEnd }) {
    const st = stage(h, { channels: r.server.channels, calm, trap: r.trap });
    const score = h('b', { translate: 'no' }, '0'); const now = h('div.sim-now', { 'aria-live': 'polite' }, h('span', title));
    const cells = r.list.map((x) => h('li', { class: 'wait' }, h('span.sim-ic', window.AstrixIcon(x.icon)), h('span', x.name), h('i')));
    const go = h('button.sim-go', { type: 'button' }, window.AstrixIcon('play'), h('span', 'Lanzar los 12 ataques'));
    const skip = h('button.sim-skip', { type: 'button', hidden: true }, 'Saltar');
    st.el.append(h('div.sim-hud', h('div.sim-score', score, h('small', { translate: 'no' }, `/${r.total}`), h('span', 'frenados')), skip), now, h('div.sim-cta', go));
    let run = 0; let hurry = false;
    async function start() {
      const me = ++run; hurry = false; let held = 0;
      el.classList.add('playing'); el.classList.remove('ended'); skip.hidden = false; score.textContent = '0'; cells.forEach((c) => { c.className = 'wait'; });
      for (let i = 0; i < r.list.length; i++) {
        const x = r.list[i]; if (me !== run || !el.isConnected) return;
        cells[i].className = 'live'; now.replaceChildren(h('em', { translate: 'no' }, String(i + 1).padStart(2, '0')), h('span', x.name));
        if (!hurry) await st.play({ ...x, i });
        if (me !== run) return;
        cells[i].className = x.state; if (x.state === 'ok') { held++; score.textContent = String(held); }
      }
      el.classList.remove('playing'); el.classList.add('ended'); skip.hidden = true; go.lastChild.textContent = 'Repetir';
      const full = r.held === r.total;
      now.replaceChildren(h(`strong.${full ? 'ok' : r.held >= r.total * .7 ? 'half' : 'bad'}`, full ? 'Ningún ataque pasa' : `Aguanta ${r.held} de ${r.total}`));
      onEnd?.();
    }
    go.addEventListener('click', start); skip.addEventListener('click', () => { hurry = true; st.skip(); });
    const list = h('ol.sim-list', cells);
    const el = h('div.sim', st.el, list);
    return { el, start, st, stop() { run++; } };
  }

  // ───────────────────────── Panel ─────────────────────────
  const KINDS = { channelDelete: ['canal borrado', 'canales borrados'], roleDelete: ['rol borrado', 'roles borrados'], bans: ['baneo', 'baneos'], channelCreate: ['canal creado', 'canales creados'], webhooks: ['webhook creado', 'webhooks creados'], timeouts: ['persona aislada', 'personas aisladas'], renames: ['nombre cambiado', 'nombres cambiados'], emojis: ['emoji borrado', 'emojis borrados'], automod: ['regla quitada', 'reglas quitadas'], roleCreate: ['rol creado', 'roles creados'], perms: ['canal abierto', 'canales abiertos'], strip: ['rol del staff quitado', 'roles del staff quitados'], raid: ['cuenta', 'cuentas'], spam: ['mensaje', 'mensajes'], hook: ['mensaje', 'mensajes'] };
  const count = (k, n) => `${n} ${KINDS[k]?.[n === 1 ? 0 : 1] || k}`;
  const BOX = { nuke: ['bomb', 'Ataque al servidor'], raid: ['antiraid', 'Raid de cuentas'], spam: ['mega', 'Raid de mensajes'], hook: ['link', 'Webhook robado'] };
  const secs = (ms) => (ms < 950 ? 'menos de 1 s' : ms < 60_000 ? `${(ms / 1000).toFixed(1).replace('.0', '').replace('.', ',')} s` : `${Math.round(ms / 60_000)} min`);

  async function page(main, ctx) {
    const { h, api, toast, busy, crumbs, heroBox, fmtDate, calm, G } = ctx; const gid = G.guild.id; const icon = window.AstrixIcon;
    const hold = h('div', h('div.sim-load', h('span.spin'), 'Leyendo tu servidor…'));
    main.append(crumbs('Simulacro de ataque'), heroBox('simulacro', 'Simulacro de ataque', '12 ataques contra tu servidor, con tus ajustes de verdad. No se toca nada: solo ves qué aguantaría.'), hold);
    let data;
    try { data = await api('GET', `/guilds/${gid}/drill`); } catch (err) { hold.replaceChildren(h('div.card', h('p', err.message), h('button.btn', { onclick: () => { main.replaceChildren(); page(main, ctx); } }, 'Volver a probar'))); return; }
    if (!hold.isConnected) return;
    paint(data.result, false);

    function paint(r, auto) {
      const box = h('div.sim-after', { hidden: true });
      const th = theatre(h, { r, calm, title: 'Tu servidor, listo para la prueba', onEnd: () => { box.hidden = false; } });
      box.append(...report(r));
      hold.replaceChildren(...(r.server.live ? [] : [h('div.callout.warn', h('div.callout-icon', '⏱️'), h('div', h('b', 'El bot 24 h está apagado ahora mismo'), h('p', 'Mientras vuelve, ASTRIX revisa cada minuto en vez de al instante.')))]), th.el, live(), box, blackbox(data.box || [], r));
      if (auto) th.start();
    }
    /** Prueba en directo: canales de mentira en su Discord, que borra a mano. El resultado lo mide el bot 24 h. */
    function live() {
      const url = `/guilds/${gid}/live-test`; const body = h('div'); let timer = 0;
      const el = h('div.card.sim-live', h('div.card-head', h('span.sim-ic', icon('flask')), h('div.grow', h('h3', '¿No te fías? Pruébalo de verdad'), h('p', 'El simulacro lo calcula. Aquí lo haces tú en tu Discord y ASTRIX responde de verdad.'))), body);
      const call = (btn, method) => busy(btn, () => api(method, url, method === 'POST' ? {} : undefined)).then((x) => show(x.test)).catch((e) => toast(e.message, 'error'));
      const poll = () => { clearTimeout(timer); timer = setTimeout(async () => { if (!el.isConnected) return; if (document.hidden) return poll(); try { show((await api('GET', url)).test); } catch { poll(); } }, 2000); };
      const step = (n, t) => h('li', h('em', { translate: 'no' }, String(n)), h('span', t));
      function show(t) {
        clearTimeout(timer);
        const end = (label) => (data.canFix ? h('button.btn', { type: 'button', onclick: (e) => call(e.currentTarget, 'DELETE') }, label) : null);
        if (!t) {
          return body.replaceChildren(h('ol.sim-steps', step(1, 'ASTRIX crea unos canales de prueba que solo ven los administradores.'), step(2, 'Tú los borras a toda prisa desde Discord, como si fueras el atacante.'), step(3, 'ASTRIX salta, los recupera y te dice cuánto ha tardado.')),
            data.canFix ? h('button.btn.primary', { type: 'button', onclick: (e) => call(e.currentTarget, 'POST') }, icon('play'), 'Empezar la prueba') : h('p.sim-none', 'Solo pueden hacerla el dueño del servidor y las personas de confianza.'),
            h('small.mind-hint', 'A ti no te hace nada y no se toca ningún otro canal.'));
        }
        const dots = h('div.sim-dots', { 'aria-hidden': 'true' }, Array.from({ length: t.total }, (_, i) => h(`i${i < t.back ? '.back' : i < t.gone ? '.gone' : ''}`)));
        if (t.state === 'ready') {
          body.replaceChildren(h('p.sim-do', 'Abre Discord, baja hasta la categoría «🧪 PRUEBA DE ASTRIX» y borra los canales uno tras otro.'), dots,
            h('p.sim-none', t.gone ? `${t.gone} de ${t.need} borrados. Sigue.` : `ASTRIX salta cuando borres ${t.need}.`), end('Cancelar la prueba'));
          return poll();
        }
        body.replaceChildren(dots, h('div.sim-real', h('b', { translate: 'no' }, t.ms < 10 ? '< 0,01 s' : t.ms < 60_000 ? `${(t.ms / 1000).toFixed(2).replace('.', ',')} s` : secs(t.ms)), h('span', 'es lo que ha tardado en saltar desde el último canal borrado')),
          h('p.sim-none', t.state === 'caught' ? 'Recuperando los canales…' : t.failed ? h('span', 'No ha podido recuperarlos: ', t.failed) : `Ha recuperado ${t.back} de ${t.gone} canales.`),
          t.real ? h('p.sim-none', 'Quien los borró no es de confianza: ASTRIX le ha frenado de verdad.') : h('p.sim-none', h('span', 'A ti no te ha hecho nada. A otra persona: '), h('strong', t.would), '.'),
          t.state === 'done' ? end('Terminar y borrar los canales de prueba') : null);
        if (t.state === 'caught') poll();
      }
      show(null); api('GET', url).then((x) => x.test && show(x.test)).catch(() => {});
      return el;
    }
    function report(r) {
      const broken = r.list.filter((x) => x.state !== 'ok'); const full = !broken.length;
      const fixAll = data.canFix && r.fixable ? h('button.btn.primary.big', { onclick: (e) => fix(e.currentTarget) }, icon('shield'), `Arreglar lo que falla (${r.fixable})`) : null;
      const share = h('button.btn', { onclick: (e) => busy(e.currentTarget, async () => {
        const c = await card(r); const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')); const a = h('a', { href: URL.createObjectURL(blob), download: 'astrix-simulacro.png' });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Tarjeta descargada. Súbela donde quieras.');
      }) }, icon('download'), 'Tarjeta para compartir');
      const row = (x) => h(`div.sim-row.${x.state}`, h('span.sim-ic', icon(x.icon)),
        h('div.grow', h('b', x.name), h('p', h('span', x.end), x.state !== 'bad' && x.at > 1 ? h('span.sim-at', `en el nº ${x.at} de ${x.tried}`) : null, x.back ? h('span.sim-at.good', `${x.back} recuperados`) : null), x.why ? h('small', x.why) : null),
        h('span.sim-tag', WORD[x.state]));
      return [h('div.card.sim-sum', h('div.grow', h('h3', full ? 'Ningún ataque pasa' : `Aguanta ${r.held} de ${r.total}`), h('p', full ? 'Es lo que haría ASTRIX ahora mismo con tus ajustes.' : r.fixable ? 'Lo que falla se arregla con un botón.' : 'Mira abajo qué falta.')), h('div.sim-acts', fixAll, share)),
        h('div.sim-rows', [...broken, ...r.list.filter((x) => x.state === 'ok')].map(row))];
    }
    async function fix(btn) {
      await busy(btn, async () => {
        const r = await api('POST', `/guilds/${gid}/drill/fix`, {});
        Object.assign(G.config, r.changed); r.failed.forEach((f) => toast(f, 'error'));
        toast('Arreglado. Vuelvo a lanzar los ataques.'); data.result = r.result; 
        paint(r.result, true); hold.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
      }).catch((err) => toast(err.message, 'error'));
    }
    function blackbox(list, r) {
      const head = h('div.card-head', h('span.sim-ic', icon('bans')), h('div.grow', h('h3', 'Caja negra'), h('p', 'Los ataques de verdad que ha parado ASTRIX aquí. Vuelve a verlos golpe a golpe.')));
      if (!list.length) return h('div.card.sim-box', head, h('p.sim-none', 'Todavía no ha habido ninguno. Cuando ASTRIX pare un ataque, quedará grabado aquí.'));
      const screen = h('div.sim-replay', { hidden: true });
      return h('div.card.sim-box', head, screen, h('div.sim-tapes', list.map((b) => {
        const [ic, name] = BOX[b.type] || BOX.nuke; const sums = {}; for (const [, k, n] of b.line) sums[k] = (sums[k] || 0) + n;
        const what = b.type === 'nuke' ? Object.entries(sums).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k, n]) => h('span', count(k, n))) : [h('span', count(b.type, b.total))];
        return h('button.sim-tape', { type: 'button', onclick: async () => {
          const st = stage(h, { channels: r.server.channels, calm }); const cap = h('div.sim-now', h('span', name));
          st.el.append(cap); screen.hidden = false; screen.replaceChildren(st.el); screen.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
          await new Promise((ok) => requestAnimationFrame(ok));
          await st.play({ fx: b.type, state: b.ok ? 'ok' : 'bad', at: sums.channelDelete || b.total, tried: b.total, breaks: !!sums.channelDelete, heals: false, who: b.name || (b.type === 'raid' ? 'Granja de cuentas' : 'Atacante'), i: 1, badge: b.ok ? `${T('FRENADO')} · ${T(secs(b.ms))}` : T('NO SE PUDO FRENAR') });
          cap.replaceChildren(h(`strong.${b.ok ? 'ok' : 'bad'}`, b.ok ? `Frenado en ${secs(b.ms)}` : 'No se pudo frenar'));
        } }, h('span.sim-ic', icon(ic)), h('span.grow', h('b', name), h('small', b.name ? h('span', { translate: 'no' }, b.name) : null, what, h('span', fmtDate(b.t)))), h(`span.sim-tag.${b.ok ? 'ok' : 'bad'}`, b.ok ? secs(b.ms) : 'NO SE PUDO FRENAR'), icon('play'));
      })));
    }
  }

  // ───────────────────────── Portada ─────────────────────────
  function demo(h, { calm }) {
    const host = h('div.sim-host', h('div.sim-load', h('span.spin')));
    fetch('/api/drill-demo').then((x) => (x.ok ? x.json() : Promise.reject(new Error('sin datos')))).then((r) => {
      const th = theatre(h, { r, calm, title: 'Servidor de muestra' }); host.replaceChildren(th.el);
    }).catch(() => host.closest('section')?.remove());
    return host;
  }

  window.AstrixDrill = { page, demo, card };
})();
