/* ASTRIX · La mente: qué sabe de tu servidor, en qué ha pensado y qué ha aprendido (src/bot/modules/mind.js).
 * El dibujo de arriba son datos reales: cada punto es una persona o un bot que conoce, más grande cuanto más trabaja. */
(() => {
  'use strict';
  const VIO = [168, 85, 247]; const BLUE = [79, 155, 255]; const AMBER = [255, 176, 32]; const GREY = [130, 130, 145];
  const T = (s) => window.astrixI18n?.t?.(s) ?? s;
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;
  const reach = (x, y, bx, by) => Math.hypot(x - bx, y - by);

  /** Lo que casi no cambia se pinta una sola vez y el navegador lo mueve sin volver a dibujarlo. */
  const sheet = (w, hh, d, paint) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * d); c.height = Math.ceil(hh * d); const x = c.getContext('2d'); x.scale(d, d); paint(x); return c; };
  function core(h, { on, live }) {
    const c = live ? VIO : GREY; const L = 62; const S = 160;
    const ring = sheet(S, S, 2, (x) => {
      x.translate(S / 2, S / 2); x.lineWidth = 2;
      for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832; const w = on ? .3 + .7 * Math.max(0, Math.sin(a * 3)) : .3; x.strokeStyle = rgba(c, w); x.beginPath(); x.moveTo(Math.cos(a) * (L + 6), Math.sin(a) * (L + 6)); x.lineTo(Math.cos(a) * (L + 11 + 4 * w), Math.sin(a) * (L + 11 + 4 * w)); x.stroke(); }
    });
    ring.className = 'mind-ring';
    return h(`div.mind-core${on ? '.on' : ''}${live ? '.live' : ''}`, { 'aria-hidden': 'true' }, h('i'), ring, h('span', h('img', { src: '/brand-logo', alt: '', width: 92, height: 92 })));
  }

  /** Red de personas alrededor del logo. Se para sola al salir de la pantalla o de la página, y baja de calidad si el equipo no puede. */
  function net(h, people, { calm, on, live }) {
    const cv = h('canvas.mind-cv', { 'aria-hidden': 'true' }); const el = h('div.mind-net', cv); const tip = h('div.mind-tip', { hidden: true }); el.append(core(h, { on, live }), tip);
    const g = cv.getContext('2d'); let W = 0; let H = 0; let seen = true; let mouse = null; let raf = 0; let D = 0; let low = 0; let last = 0; let sum = 0; let count = 0; let skip = false; const glow = new Map();
    const max = Math.max(1, ...people.map((p) => p.n));
    const nodes = people.map((p, i) => ({ p, a: i * 2.39996, d: .56 + ((i * 7) % 10) / 10 * .42, r: 4 + 11 * Math.sqrt(p.n / max), c: p.watch ? AMBER : p.trusted ? BLUE : p.bot ? GREY : VIO, sp: (i % 2 ? 1 : -1) * (.018 + (i % 5) * .004), x: 0, y: 0 }));
    const dust = Array.from({ length: 70 }, (_, i) => ({ a: i * 2.39996, d: .3 + ((i * 37) % 100) / 100 * .85, s: .4 + (i % 4) * .35 }));
    function size() {
      const w = el.clientWidth; const hh = el.clientHeight; const d = Math.min(window.devicePixelRatio || 1, low ? 1 : 2); if (!w || (w === W && hh === H && d === D)) return;
      W = w; H = hh; D = d; glow.clear(); cv.width = w * d; cv.height = hh * d; g.setTransform(d, 0, 0, d, 0, 0);
    }
    const halo = (n) => { const k = `${n.c}|${n.r}`; if (!glow.has(k)) { const z = n.r * 2.6; glow.set(k, sheet(z * 2, z * 2, D, (x) => { const q = x.createRadialGradient(z, z, 0, z, z, z); q.addColorStop(0, rgba(n.c, .4 * (on ? 1 : .3))); q.addColorStop(1, rgba(n.c, 0)); x.fillStyle = q; x.fillRect(0, 0, z * 2, z * 2); })); } return glow.get(k); };
    function draw(t) {
      size(); g.clearRect(0, 0, W, H); if (!W) return;
      const cx = W / 2; const cy = H / 2; const R = Math.min(H * .46, 210); const X = Math.min(W * .46 / R, 1.9); const s = t / 1000;
      const lit = on ? 1 : .3;
      for (const d of dust) { g.fillStyle = rgba(VIO, .22 * lit * (.6 + .4 * Math.sin(s + d.a))); g.fillRect(cx + Math.cos(d.a + s * .01) * R * d.d * X - d.s, cy + Math.sin(d.a + s * .01) * R * d.d - d.s, d.s * 2, d.s * 2); }
      for (const n of nodes) { const a = n.a + s * n.sp; n.x = cx + Math.cos(a) * R * n.d * X; n.y = cy + Math.sin(a) * R * n.d; }
      const hot = mouse && nodes.find((n) => reach(mouse.x, mouse.y, n.x, n.y) < n.r + 9);
      nodes.forEach((n, i) => {
        const o = nodes[(i + 3) % nodes.length];
        if (o !== n && reach(n.x, n.y, o.x, o.y) < R * 1.1) { g.strokeStyle = rgba(VIO, .1 * lit); g.lineWidth = 1; g.beginPath(); g.moveTo(n.x, n.y); g.lineTo(o.x, o.y); g.stroke(); }
        const gr = g.createLinearGradient(cx, cy, n.x, n.y); gr.addColorStop(0, rgba(VIO, 0)); gr.addColorStop(.35, rgba(n.c, .1 * lit)); gr.addColorStop(1, rgba(n.c, (n === hot ? .9 : .42) * lit));
        g.strokeStyle = gr; g.lineWidth = n === hot ? 2 : 1.2; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo((cx + n.x) / 2 + (n.y - cy) * .14, (cy + n.y) / 2 - (n.x - cx) * .14, n.x, n.y); g.stroke();
        if (on) { const k = (s * .22 + i * .37) % 1; const u = 1 - k; const qx = (cx + n.x) / 2 + (n.y - cy) * .14; const qy = (cy + n.y) / 2 - (n.x - cx) * .14; const px = k * k * cx + 2 * k * u * qx + u * u * n.x; const py = k * k * cy + 2 * k * u * qy + u * u * n.y; g.fillStyle = rgba(n.c, .95 * Math.sin(k * Math.PI)); g.beginPath(); g.arc(px, py, 2, 0, 6.283); g.fill(); }
      });
      for (const n of nodes) {
        g.drawImage(halo(n), n.x - n.r * 2.6, n.y - n.r * 2.6, n.r * 5.2, n.r * 5.2);
        g.fillStyle = '#050507'; g.strokeStyle = rgba(n.c, lit); g.lineWidth = 2; g.beginPath(); g.arc(n.x, n.y, n.r, 0, 6.283); g.fill(); g.stroke();
        g.fillStyle = rgba(n.c, lit); g.beginPath(); g.arc(n.x, n.y, n.r * .36, 0, 6.283); g.fill();
        if (n.p.watch) { g.strokeStyle = rgba(AMBER, .7 - .5 * ((s * .8) % 1)); g.lineWidth = 1.5; g.beginPath(); g.arc(n.x, n.y, n.r + 3 + 12 * ((s * .8) % 1), 0, 6.283); g.stroke(); }
      }
      tip.hidden = !hot;
      if (hot && tip.dataset.id !== hot.p.uid) { tip.dataset.id = hot.p.uid; tip.replaceChildren(h('b', { translate: 'no' }, hot.p.name), h('span', hot.p.top[0] || 'Sin historial')); }
      if (hot) { tip.style.left = `${Math.max(90, Math.min(W - 90, hot.x))}px`; tip.style.top = `${hot.y - hot.r - 10}px`; }
    }
    // Si no llega a 45 imágenes por segundo, primero baja la nitidez y después dibuja una de cada dos: va parejo en vez de a tirones
    function pace(t) { const gap = t - last; last = t; if (gap > 250) return; sum += gap; if (++count < 45) return; if (sum / count > 22 && low < 2) low++; sum = 0; count = 0; }
    const loop = (t) => { raf = 0; if (!cv.isConnected) return stop(); pace(t); skip = low > 1 && !skip; if (!skip) draw(t); if (seen && !calm) raf = requestAnimationFrame(loop); };
    const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
    const io = new IntersectionObserver((l) => { seen = l.at(-1).isIntersecting; if (seen) wake(); }); io.observe(cv);
    const ro = new ResizeObserver(wake); ro.observe(el);
    function stop() { io.disconnect(); ro.disconnect(); }
    cv.addEventListener('pointermove', (e) => { const b = cv.getBoundingClientRect(); mouse = { x: e.clientX - b.left, y: e.clientY - b.top }; if (calm) wake(); });
    cv.addEventListener('pointerleave', () => { mouse = null; if (calm) wake(); });
    return el;
  }

  const POWER = [['avisar', 'Solo avisar', 'Os lo cuenta y decidís vosotros.'], ['frenar', 'Frenar', 'Quita el poder o aísla. Se deshace con un botón.'], ['total', 'Total', 'Además expulsa o banea si ha contado daños.']];
  const SENSE = [['calm', 'Tranquila'], ['normal', 'Normal'], ['alert', 'Muy atenta']];
  const ASKED = { normal: 'ok', nada: 'half', raro: 'half', ataque: 'bad' };
  const TONE = { nada: 'ok', vigilar: 'half', avisar: 'half', aislar: 'bad', frenar: 'bad', expulsar: 'bad', banear: 'bad' };

  async function page(main, ctx) {
    const { h, api, toast, busy, crumbs, heroBox, fmtDate, modal, calm, go, G } = ctx; const gid = G.guild.id; const icon = window.AstrixIcon;
    const hold = h('div', h('div.sim-load', h('span.spin'), 'Preguntándole a ASTRIX…'));
    main.append(crumbs('Mente de ASTRIX'), heroBox('mente', 'Mente de ASTRIX', 'Aprende cómo trabaja tu staff, se da cuenta de lo que no encaja, lo investiga y decide.'), hold);
    let v; const base = `/guilds/${gid}/mind`;
    try { v = await api('GET', base); } catch (err) { hold.replaceChildren(h('div.card', h('p', err.message), h('button.btn', { onclick: () => { main.replaceChildren(); page(main, ctx); } }, 'Volver a probar'))); return; }
    if (hold.isConnected) paint();

    const set = async (patch, btn) => {
      try { const r = await (btn ? busy(btn, () => api('POST', `${base}/settings`, patch)) : api('POST', `${base}/settings`, patch)); G.config.security = r.security; v = r.view; toast('Guardado'); } catch (err) { toast(err.message, 'error'); }
      paint();
    };

    function paint() {
      const state = !v.on ? ['off', 'Apagada'] : v.ready ? ['on', 'Despierta'] : ['learn', 'Aprendiendo'];
      const num = (n, label) => h('div.mind-num', h('b', { translate: 'no' }, Number(n || 0).toLocaleString('es-ES')), h('span', label));
      const top = h('section.mind-top',
        net(h, v.people, { calm, on: v.on, live: v.on }),
        h('div.mind-state', h(`span.mind-pill.${state[0]}`, h('i'), h('span', state[1])), v.canTouch ? h('button.mind-pill.mind-go', { type: 'button', onclick: () => ask() }, icon(v.ai ? 'ai' : 'mente'), h('span', v.ai ? 'Investigar con IA' : 'Investigar a alguien'))
          : h('span.mind-pill', icon(v.ai ? 'ai' : 'mente'), h('span', v.ai ? 'Con IA' : 'Con sus reglas'))),
        h('div.mind-nums', num(v.seen, 'acciones vistas'), num(v.people.length, 'conoce'), num(v.odd, 'investigadas'), num(v.acted, 'veces que actuó')));
      hold.replaceChildren(top, ...notice(), h('div.mind-cols', h('div', feed()), h('div', control(), lessons())), people());
    }

    /** Investigar a mano: eliges a alguien, lo mira en el momento y lo cuenta. No castiga a nadie. */
    function ask(who) {
      const body = h('div.mind-ask'); let closed = false; let run = 0;
      modal(T('Investigar a alguien'), [body], { info: true, okText: 'Cerrar' }).then(() => { closed = true; });
      const face = (u) => { const a = h('div.avatar', { 'aria-hidden': 'true' }, (u.name || '?')[0].toUpperCase()); if (u.avatar) { const im = h('img', { src: u.avatar, alt: '' }); im.addEventListener('load', () => a.replaceChildren(im)); } return a; };
      const row = (u, sub) => h('button.mind-pick', { type: 'button', onclick: () => go1(u) }, face(u), h('span.grow', h('b', { translate: 'no' }, u.name || u.id), sub), icon('mente'));
      const pick = () => {
        const find = h('input.input', { type: 'text', maxlength: 60, autocomplete: 'off', placeholder: 'Nombre de la persona o del bot, o su ID', 'aria-label': 'Buscar a quién investigar' }); const out = h('div.mind-picks'); let timer; let seq = 0;
        const known = () => out.replaceChildren(...(v.people.length ? [h('small.mind-hint', 'Los que más cosas hacen en tu servidor'), ...v.people.slice(0, 6).map((p) => row({ id: p.uid, name: p.name }, h('small', p.top.map((x, i) => [i ? ', ' : null, h('span', x)]))))] : [h('small.mind-hint', 'Escribe un nombre para buscarlo en tu servidor.')]));
        const search = async () => {
          const q = find.value.trim(); const n = ++seq; if (q.length < 2) { known(); return; }
          try {
            const r = await api('GET', `/guilds/${gid}/team/search?bots=1&q=${encodeURIComponent(q)}`); if (n !== seq) return;
            out.replaceChildren(...(r.results.length ? r.results.slice(0, 6).map((u) => row(u, h('small', { translate: 'no' }, u.username ? `@${u.username}` : u.id))) : [h('small.mind-hint', r.hint || 'No sale nadie con ese nombre. Prueba con su ID (clic derecho en la persona → Copiar ID).')]));
          } catch (e) { if (n === seq) out.replaceChildren(h('small.mind-hint', e.message)); }
        };
        find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 350); });
        find.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); } });
        known(); body.replaceChildren(h('p', v.ai ? 'Elige a una persona o a un bot. La IA mira qué ha hecho, sus roles, sus mensajes y sus sanciones, y te cuenta lo que ve.' : 'Elige a una persona o a un bot. Miro qué ha hecho, sus roles y sus sanciones, y te cuento lo que veo.'), h('small.mind-hint', 'Solo investiga: no castiga a nadie.'), find, out); find.focus();
      };
      const go1 = async (u) => {
        const mine = ++run; const core = main.querySelector('.mind-core'); core?.classList.add('busy');
        body.replaceChildren(h('div.mind-wait', { role: 'status' }, h('span.spin'), h('div', h('b', { translate: 'no' }, u.name || u.id), h('p', 'Investigando… puede tardar hasta 40 segundos.'))));
        try {
          const r = await api('POST', `${base}/inspect`, { id: u.id }); v = r.view; if (hold.isConnected) paint();
          if (closed || mine !== run) { toast('Investigación terminada'); return; }
          const c = v.cases.find((x) => x.id === r.id);
          body.replaceChildren(one(c), h('div.mind-again', h('button.btn.sm', { type: 'button', onclick: pick }, 'Investigar a otra persona')));
        } catch (err) {
          core?.classList.remove('busy'); if (closed || mine !== run) { toast(err.message, 'error'); return; }
          body.replaceChildren(h('p', err.message), h('div.mind-again', h('button.btn.sm', { type: 'button', onclick: pick }, 'Volver')));
        }
      };
      if (who) go1(who); else pick();
    }

    function notice() {
      const box = (ic, t, d, btn) => h('div.callout.warn', h('div.callout-icon', ic), h('div.grow', h('b', t), h('p', d)), btn);
      const to = (page, text) => h('button.btn.sm', { type: 'button', onclick: () => go(`#/g/${gid}/${page}`) }, text);
      if (!v.security) return [box('🛡️', 'La seguridad está apagada', 'La mente trabaja con ella. Enciéndela y empezará a aprender.', to('security', 'Ir a Seguridad'))];
      if (!v.channel) return [box('📣', 'No tengo dónde avisarte', 'Elige un canal de avisos en Seguridad: ahí te contaré lo que vea.', to('security', 'Elegir canal'))];
      if (v.on && !v.ai) return [h('div.callout', h('div.callout-icon', '💡'), h('div.grow', h('b', 'Puede pensar mejor con IA'), h('p', 'Ahora decide con sus reglas. Con la IA también lee, compara y te explica por qué.')), to(v.premium ? 'ai' : 'premium', v.premium ? 'Encender la IA' : 'Ver Premium'))];
      return [];
    }

    // ── En qué ha pensado
    function feed() {
      const card = h('div.card.mind-card', h('div.card-head', h('span.sim-ic', icon('mente')), h('div.grow', h('h3', 'En qué ha pensado'), h('p', 'Lo que le ha extrañado y lo que ha decidido.'))));
      if (!v.cases.length) { card.append(h('p.sim-none', v.on ? 'Todavía no ha visto nada raro. Cuando algo no le cuadre, aquí verás cómo lo piensa.' : 'Está apagada: ahora no mira nada.')); return card; }
      const list = v.cases.map(one); card.append(h('div.mind-feed', list.slice(0, 6)));
      if (list.length > 6) card.append(h('button.btn.mind-more', { type: 'button', onclick: (e) => { card.querySelector('.mind-feed').append(...list.slice(6)); e.currentTarget.remove(); } }, 'Ver más'));
      return card;
    }
    function one(c) {
      const step = (cls, title, items) => { const l = items.filter(Boolean); return l.length ? h(`div.mind-step.${cls}`, h('b', title), l.map((x) => (typeof x === 'string' ? h('p', x) : x))) : null; };
      const did = c.did;
      const vote = async (e, good) => {
        try { const r = await busy(e.currentTarget, () => api('POST', `${base}/case`, { id: c.id, good })); v = r.view; toast(r.undone || (good ? 'Apuntado: acertó.' : 'Aprendido: eso es normal en esta persona.')); paint(); } catch (err) { toast(err.message, 'error'); }
      };
      // Una investigación pedida a mano también enseña: qué ha aprendido sola y lo que le diga el staff
      const teach = () => {
        const why = h('input.input', { type: 'text', maxlength: 200, placeholder: 'Por qué (opcional). Ejemplo: es quien ordena los canales', 'aria-label': 'Por qué' });
        const say = async (e, good) => {
          const card = e.currentTarget.closest('article');
          try {
            const r = await busy(e.currentTarget, () => api('POST', `${base}/case`, { id: c.id, good, note: why.value.trim() })); v = r.view; toast(r.undone || 'Aprendido: lo tendré en cuenta.');
            const now = v.cases.find((x) => x.id === c.id); if (card?.closest('.mind-ask') && now) card.replaceWith(one(now)); paint();
          } catch (err) { toast(err.message, 'error'); }
        };
        return h('footer.mind-teach', h('b', '¿Qué le enseñas?'), why, h('div', h('button.btn.sm', { type: 'button', onclick: (e) => say(e, false) }, icon('check'), 'Es de fiar'), h('button.btn.sm', { type: 'button', onclick: (e) => say(e, true) }, icon('warn'), 'Hay algo raro')));
      };
      const gained = !c.ask || c.learned === undefined ? null : typeof c.learned === 'number' ? (c.learned === 1 ? 'Una acción suya que no conocía' : `${c.learned} acciones suyas que no conocía`)
        : { known: 'Ya conocía su forma de trabajar', none: 'No tiene acciones de staff de las que aprender, pero me acordaré de esta investigación', wait: 'Aún nada: espero a que me digas si es de fiar', off: 'Nada: la mente está apagada' }[c.learned];
      return h(`article.mind-case.${c.ask ? ASKED[c.verdict] : c.ok ? TONE[c.action] : 'half'}`,
        h('header', h('b', { translate: 'no' }, c.name), c.bot ? h('span.mind-bot', 'BOT') : null, h('time', fmtDate(c.t))),
        c.ask ? h('p.mind-by', icon('mente'), h('span', `Lo pidió ${c.ask}`)) : null,
        step('see', 'He visto', [h('p', c.what.map((x, i) => [i ? ', ' : null, h('span', x)]), c.what.length ? null : c.ask ? 'Nada especial en la última media hora' : 'Actividad rara'), ...c.clues.map((x) => h('p.dim', x.text))]),
        step('look', 'He mirado', c.looked),
        step('think', 'He pensado', [...c.thoughts, h('p', h('span', c.verdictText), c.sure ? h('em', { translate: 'no' }, `${c.sure} %`) : null), c.why ? h('p', { translate: 'no' }, c.why) : null, c.ask && c.aiError ? h('p.dim', c.aiError === 'daily' ? 'La IA ha llegado a su límite de hoy, así que he usado mis reglas.' : 'La IA no ha contestado a tiempo, así que he usado mis reglas.') : null]),
        did ? step('do', 'He decidido', [did, c.back ? (c.back === 1 ? 'He recuperado 1 cosa que había borrado' : `He recuperado ${c.back} cosas que había borrado`) : null]) : null,
        gained ? step('do', 'He aprendido', [gained]) : null,
        c.ask && !c.state ? (v.canTouch ? teach() : null) : c.state ? h(`footer.said.${c.ask ? (c.state === 'bien' ? 'mal' : 'bien') : c.state}`, icon(c.ask ? (c.state === 'bien' ? 'warn' : 'check') : c.state === 'bien' ? 'check' : 'undo'), h('span', c.ask ? (c.state === 'bien' ? 'Hay algo raro' : 'Es de fiar') : c.state === 'bien' ? 'Acertó' : c.undo ? 'Se equivocó: deshecho' : 'Era normal'), h('small', { translate: 'no' }, c.said))
          : v.canTouch && !c.after ? h('footer', h('button.btn.sm', { type: 'button', onclick: (e) => vote(e, true) }, icon('check'), 'Acertó'), h('button.btn.sm', { type: 'button', onclick: (e) => vote(e, false) }, icon('undo'), c.undo ? 'Se equivoca: deshacer' : 'Es normal')) : null);
    }

    // ── Cuánta libertad tiene
    function control() {
      const off = !v.canTouch || !v.security;
      const sw = h('input', { type: 'checkbox', checked: v.on || null, disabled: off || null, 'aria-label': 'Mente encendida', onchange: (e) => set({ mind: e.target.checked }) });
      const notes = h('textarea.input', { rows: 4, maxlength: 1000, disabled: off || null, placeholder: 'Ejemplo: Marc reorganiza los canales los domingos. De madrugada no trabaja nadie.' }); notes.value = v.notes || '';
      return h('div.card.mind-card',
        h('div.card-head', h('div.grow', h('h3', 'Cuánta libertad le das'), h('p', 'Al dueño y a la gente de confianza nunca les toca.')), h('label.switch', sw, h('span'))),
        h('div.mind-power', { role: 'radiogroup', 'aria-label': 'Cuánta libertad le das' }, POWER.map(([k, t, d]) => h(`button${v.power === k ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': String(v.power === k), disabled: off || null, onclick: () => v.power !== k && set({ mindPower: k }) }, h('b', t), h('span', d)))),
        h('div.mind-label', 'Lo desconfiada que es'),
        h('div.mind-sense', { role: 'radiogroup', 'aria-label': 'Lo desconfiada que es' }, SENSE.map(([k, t]) => h(`button${v.sense === k ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': String(v.sense === k), disabled: off || null, onclick: () => v.sense !== k && set({ mindSense: k }) }, t))),
        h('div.mind-label', 'Cuéntale cómo es tu servidor'), notes, h('small.mind-hint', 'Lo tiene en cuenta cuando investiga con IA.'),
        off ? null : h('button.btn.primary', { type: 'button', onclick: (e) => set({ mindNotes: notes.value.trim() }, e.currentTarget) }, 'Guardar'));
    }

    function lessons() {
      const parts = (t) => { const m = /^(.+?) (no era normal|es algo normal en esta persona)$/.exec(t); return m ? [m[1].split(', ').map((x, i) => [i ? ', ' : null, h('span', x)]), ' ', h('span', m[2])] : h('span', t); };
      const rows = v.lessons.map((l) => h(`li.${l.good ? 'ok' : 'no'}`, icon(l.good ? 'check' : 'undo'), h('span', h('b', { translate: 'no' }, l.nm), ' · ', parts(l.what), l.note ? h('i', { translate: 'no' }, ` «${l.note}»`) : null)));
      const w = v.weights.map((x) => h('li', h('span', x.name), h(`em.${x.w > 1 ? 'up' : 'down'}`, x.w > 1 ? 'le hace más caso' : 'le hace menos caso')));
      return h('div.card.mind-card', h('div.card-head', h('div.grow', h('h3', 'Lo que ha aprendido de ti'), h('p', 'Dile si acierta y se irá afinando a tu servidor.'))),
        rows.length ? h('ul.mind-less', rows) : h('p.sim-none', 'Aún nada. Aprende cuando le dices si ha acertado.'), w.length ? h('ul.mind-w', w) : null,
        v.canTouch && v.seen ? h('button.btn.sm.ghost', { type: 'button', onclick: () => modal('¿Que lo olvide todo?', [h('p', 'Borra lo que sabe de tu staff, sus casos y lo que ha aprendido. Volverá a empezar leyendo el registro de Discord.')], { okText: 'Olvidar todo', danger: true, onOk: async () => { v = await api('POST', `${base}/forget`, {}); toast('Olvidado'); paint(); } }) }, 'Olvidar todo') : null);
    }

    // ── A quién conoce
    function people() {
      const card = h('div.card.mind-card', h('div.card-head', h('span.sim-ic', icon('team')), h('div.grow', h('h3', 'A quién conoce'), h('p', 'Lo que hace cada uno y a qué horas trabaja (hora de España).'))));
      if (!v.people.length) { card.append(h('p.sim-none', 'Todavía a nadie. Empieza con la primera cosa que haga tu staff y lee también lo que Discord guarda de las últimas semanas.')); return card; }
      card.append(h('div.mind-people', v.people.map((p) => {
        const max = Math.max(1, ...p.hours);
        const tag = p.watch ? ['half', 'Vigilando'] : p.trusted ? ['blue', 'De confianza'] : p.bot ? ['grey', 'Bot'] : null;
        return h('div.mind-who', h('header', h('b', { translate: 'no' }, p.name), tag ? h(`span.sim-tag.${tag[0]}`, tag[1]) : null),
          h('div.mind-hours', { role: 'img', 'aria-label': 'Horas a las que trabaja' }, p.hours.map((n, i) => h('i', { title: `${i}:00 · ${n}`, style: `--v:${(n / max).toFixed(2)}`, class: n ? 'on' : '' }))),
          h('div.mind-axis', { translate: 'no', 'aria-hidden': 'true' }, ['0', '6', '12', '18', '23'].map((x) => h('span', x))),
          h('p', p.top.map((x, i) => [i ? ', ' : null, h('span', x)])),
          v.canTouch ? h('button.btn.sm', { type: 'button', 'aria-label': `Investigar a ${p.name}`, onclick: () => ask({ id: p.uid, name: p.name }) }, icon(v.ai ? 'ai' : 'mente'), 'Investigar') : null);
      })));
      return card;
    }
  }

  window.AstrixMind = { page };
})();
