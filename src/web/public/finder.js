// «Bot Finder» del creador: gente que busca un bot de Discord, qué pide, si ASTRIX le sirve y una respuesta para copiar.
// app.js lo abre con window.AstrixFinder(main, { …sus ayudas }). Aquí no se envía nada a nadie.
(() => {
  'use strict';
  const HUE = { a: '#a87fff', b: '#c0307f', c: '#4a5fe0', d: '#8d8d99' }; // los del Resumen, comprobados para daltonismo
  const AGO = (t) => (t ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null);

  window.AstrixFinder = async function finder(main, ctx) {
    const { h, api, toast, modal, busy, tile, heroBox, crumbs, fmtNum, fmtWait, fmtDate, sectionNav } = ctx;
    const C = window.AstrixCharts; const { dots, minis } = window.AstrixDots; const icon = window.AstrixIcon;
    const n = (v) => (v === null || v === undefined ? '—' : fmtNum(v));
    const plot = (el, fn) => requestAnimationFrame(() => { if (el.isConnected) fn(el); });
    const ago = (t) => { const s = AGO(t); return s === null ? 'Sin fecha' : s < 60 ? 'Ahora mismo' : s < 86400 ? `Hace ${fmtWait(s)}` : s < 172800 ? 'Hace 1 día' : `Hace ${Math.floor(s / 86400)} días`; };
    const P = '/creator/finder';
    main.append(crumbs('Configuración', 'Bot Finder'));
    const root = h('div.mando.bf', h('div.loader', h('div.spinner'), 'Leyendo las oportunidades…'));
    main.append(root);
    let d;
    try { d = await api('GET', P); } catch (e) {
      root.replaceChildren(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message)));
      return;
    }
    if (!root.isConnected) return;
    const own = (x) => (x.judge === 'ai' ? { translate: 'no' } : {}); // lo que escribe la IA no pasa por el diccionario
    const head = (ic, group, title, sub, extra) => h('div.card-head', tile(ic, group), h('div.grow', h('h3', title), sub ? h('p', sub) : null), extra || null);
    const ready = (s) => s.on && (!s.key || s.key.optional || s.key.has);

    // ───────── Cifras ─────────
    const widget = (title, sub, ic, value, unit, graph, from, to) => h('div.mw',
      h('div.mw-top', h('div', h('b', title), h('small', sub)), icon(ic)),
      h('div.mw-val', dots(value), unit ? h('span', unit) : null),
      graph, h('div.mw-ends', h('span', from), h('span', to)));
    const cards = h('div.mw-grid');
    function drawCards() {
      const s = d.stats; const T = Math.max(1, s.total); const first = C.date(d.days[d.days.length - 14]);
      const sum = d.good.map((x, i) => x + d.bad[i]);
      cards.replaceChildren(
        widget('Encontradas', 'Peticiones reales, sin repetidas', 'finder', n(s.total), null, minis.bars(sum.slice(-14)), first, 'Hoy'),
        widget('Nuevas', 'Que aún no has mirado', 'bell', n(s.fresh), null, minis.line(s.fresh / T), '0', `${n(s.total)} en total`),
        widget('Interesantes', `Con ${d.cfg.min} puntos o más`, 'star', n(s.top), null, minis.steps(s.top / Math.max(1, s.open)), '0', `${n(s.open)} abiertas`),
        widget('Encajan', 'De todo lo encontrado', 'target', s.pct === null ? '—' : `${s.pct}%`, null, minis.ruler((s.pct || 0) / 100), '0 %', '100 %'),
        widget('Contactadas', 'A mano y por ti', 'chat', n(s.contacted + s.won), null, minis.line((s.contacted + s.won) / T), '0', `${n(s.now_contacted)} en 24 h`),
        widget('Conseguidas', 'Ya tienen ASTRIX', 'check', n(s.won), null, minis.steps(s.won / Math.max(1, s.contacted + s.won)), '0', `${n(s.contacted + s.won)} contactadas`),
        widget('Descartadas', 'Anuncios y lo que no encaja', 'trash', n(s.dropped), null, minis.line(s.dropped / T), '0', `${n(s.total)} en total`),
        widget('Repetidas', 'Unidas a la primera', 'copy', n(s.dup), null, minis.line(s.dup / Math.max(1, s.total + s.dup)), '0', 'No se cuentan'));
    }

    // ───────── Buscar ahora ─────────
    const status = h('div.bf-run', { hidden: 'hidden', role: 'status' });
    const goBtn = h('button.btn.primary', { type: 'button' }, icon('search'), 'Buscar ahora');
    let running = false;
    async function run(only) {
      const list = d.sources.filter((s) => (only ? s.id === only : ready(s) && !s.until));
      if (running || !list.length) { if (!running) toast('No hay ninguna fuente lista. Mira «Fuentes», más abajo.', 'error'); return; }
      running = true;
      const batch = Math.random().toString(36).slice(2).padEnd(8, '0').slice(0, 8);
      const chip = (t) => { const b = h('span.bf-step', h('i'), h('b', { translate: 'no' }, t), h('span', 'En cola')); return { b, set: (k, x) => { b.dataset.k = k; b.lastChild.textContent = x; } }; };
      const steps = list.map((s) => ({ s, ...chip(s.name) })); const brain = chip('IA');
      status.hidden = false; status.replaceChildren(...steps.map((x) => x.b), brain.b);
      await busy(goBtn, async () => {
        const queue = [...steps]; let added = 0; let failed = 0;
        const worker = async () => {
          for (let x = queue.shift(); x; x = queue.shift()) {
            x.set('go', 'Buscando…');
            try {
              const r = await api('POST', `${P}/search`, { source: x.s.id, batch });
              added += r.added; if (r.error) failed++;
              x.set(r.error ? 'bad' : 'ok', r.error || (r.added === 1 ? '1 nueva' : `${n(r.added)} nuevas`));
            } catch (e) { failed++; x.set('bad', e.message); }
          }
        };
        await Promise.all([worker(), worker(), worker()]);
        if (d.ai.on) {
          brain.set('go', 'Leyendo…');
          let r = { left: 1 }; let done = 0;
          for (let i = 0; i < 4 && r.left && !r.error; i++) {
            try { r = await api('POST', `${P}/analyze`, {}); } catch (e) { r = { error: e.message }; }
            done += r.done || 0;
            if (r.busy) break;
          }
          brain.set(r.error ? 'bad' : 'ok', r.error || (done === 1 ? '1 leída' : `${n(done)} leídas`));
        } else brain.set('bad', 'Sin configurar: deciden las reglas');
        toast(added ? (added === 1 ? 'Hay 1 oportunidad nueva' : `Hay ${n(added)} oportunidades nuevas`) : failed === steps.length ? 'No se ha podido buscar en ninguna fuente' : 'Nada nuevo esta vez', failed === steps.length ? 'error' : 'ok');
      });
      running = false;
      await refresh();
    }
    goBtn.addEventListener('click', () => run());

    // ───────── Oportunidades ─────────
    const TABS = [['fresh', 'Nuevas', (s) => s.fresh], ['top', 'Interesantes', (s) => s.top], ['open', 'Todas las abiertas', (s) => s.open], ['contacted', 'Contactadas', (s) => s.contacted + s.won], ['dropped', 'Descartadas', (s) => s.dropped]];
    const q = { tab: d.stats.top ? 'top' : 'open', source: '', q: '', page: 0 };
    const tabs = h('div.mc-chips.bf-tabs', { role: 'group', 'aria-label': 'Qué oportunidades enseñar' });
    const feed = h('div.bf-feed'); const pager = h('div.bf-pager');
    const find = h('input.input', { type: 'search', placeholder: 'Buscar en las oportunidades', 'aria-label': 'Buscar en las oportunidades' });
    const pick = h('select.input', { 'aria-label': 'Plataforma' }, h('option', { value: '' }, 'Todas las plataformas'), d.sources.map((s) => h('option', { value: s.id, translate: 'no' }, s.name)));
    const seenBtn = h('button.btn.small', { type: 'button', onclick: (e) => busy(e.currentTarget, () => api('POST', `${P}/seen`, {})).then(refresh).catch((x) => toast(x.message, 'error')) }, 'Marcar todas como vistas');
    let turn = 0; let typing = 0;
    const EMPTY = { fresh: 'No hay nada nuevo por mirar.', top: 'Ahora mismo no hay ninguna que encaje bien. Mira «Todas las abiertas» o añade palabras clave.', open: 'No hay oportunidades abiertas. Pulsa «Buscar ahora».', contacted: 'Todavía no has marcado ninguna como contactada.', dropped: 'No se ha descartado nada.' };
    function drawTabs() {
      tabs.replaceChildren(...TABS.map(([k, name, count]) => h(`button.mc-chip${q.tab === k ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(q.tab === k), onclick: () => { q.tab = k; q.page = 0; drawTabs(); load(); } }, name, h('span.bf-n', { translate: 'no' }, n(count(d.stats))))));
      seenBtn.hidden = q.tab !== 'fresh' || !d.stats.fresh;
    }
    async function load() {
      const me = ++turn; feed.classList.add('wait');
      let r;
      try { r = await api('GET', `${P}/items?${new URLSearchParams(q)}`); } catch (e) { if (me === turn) { feed.classList.remove('wait'); feed.replaceChildren(h('p.gx-empty', e.message)); } return; }
      if (me !== turn || !feed.isConnected) return;
      feed.classList.remove('wait');
      if (!r.items.length && q.page) { q.page--; load(); return; }
      feed.replaceChildren(...(r.items.length ? r.items.map(card) : [h('p.gx-empty', q.q || q.source ? 'Nada con ese filtro.' : EMPTY[q.tab])]));
      const pages = Math.ceil(r.total / 12);
      const step = (label, to, off) => h('button.btn.small', { type: 'button', disabled: off ? 'disabled' : null, onclick: () => { q.page = to; load(); tabs.scrollIntoView({ block: 'center' }); } }, label);
      pager.replaceChildren(...(pages > 1 ? [step('Anterior', q.page - 1, !q.page), h('span', `Página ${q.page + 1} de ${pages}`), step('Siguiente', q.page + 1, q.page >= pages - 1)] : []));
    }
    find.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { q.q = find.value.trim(); q.page = 0; load(); }, 350); });
    pick.addEventListener('change', () => { q.source = pick.value; q.page = 0; load(); });

    const level = (s) => (s >= 80 ? 'hi' : s >= d.cfg.min ? 'ok' : s >= 40 ? 'mid' : 'low');
    const levelName = { hi: 'Encaja muy bien', ok: 'Encaja', mid: 'Encaja a medias', low: 'Encaja poco' };
    function ring(score) {
      const box = h(`div.bf-score.${level(score)}`, { style: `--s:${score}`, role: 'img', 'aria-label': `Compatibilidad: ${score} de 100` }, h('b', String(score)));
      return h('div.bf-ring', box, h('small', levelName[level(score)]));
    }
    /** Cambia el estado y vuelve a leer: la tarjeta se va a su pestaña. */
    const act = (x, what, said) => async (e) => {
      const btn = e?.currentTarget;
      try { await (btn ? busy(btn, () => api('POST', `${P}/mark`, { id: x.id, what })) : api('POST', `${P}/mark`, { id: x.id, what })); toast(said, 'ok'); await refresh(); } catch (err) { toast(err.message, 'error'); }
    };
    const open = (x) => { window.open(x.url, '_blank', 'noopener,noreferrer'); };
    function card(x) {
      const done = x.state === 'contacted' || x.state === 'won';
      const star = h(`button.icon-btn.bf-star${x.star ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(x.star), title: x.star ? 'Quitar de guardadas' : 'Guardar en interesantes', 'aria-label': x.star ? 'Quitar de guardadas' : 'Guardar en interesantes', onclick: act(x, 'star', x.star ? 'Quitada de guardadas' : 'Guardada en interesantes') }, icon('star'));
      const text = x.body ? h('blockquote.bf-text', { translate: 'no' }, x.title ? h('b', x.title) : null, x.body) : h('p.bf-gone', 'El texto ya no se guarda aquí. Ábrela para leerla.');
      if (x.body && x.body.length > 320) {
        text.classList.add('cut');
        text.append(h('button.bf-more', { type: 'button', translate: 'yes', onclick: (e) => { text.classList.toggle('cut'); e.currentTarget.textContent = text.classList.contains('cut') ? 'Leer entera' : 'Leer menos'; } }, 'Leer entera'));
      }
      const fact = (label, ...v) => h('div', h('small', label), h('p', ...v));
      return h(`article.bf-card${x.seen ? '' : '.fresh'}`,
        ring(x.score),
        h('div.bf-main',
          h('header', h('span.bf-from', { translate: 'no' }, x.platform), x.place ? h('span', { translate: 'no' }, x.place) : null, h('span', x.author ? { translate: 'no' } : {}, x.author || 'Autor no visible'),
            h('time', { title: x.posted ? fmtDate(x.posted) : '' }, x.posted ? ago(x.posted) : 'Sin fecha'), x.extra ? h('span.bf-money', { translate: 'no' }, x.extra) : null, x.seen ? null : h('span.bf-new', 'Nueva'), star),
          h('h4', own(x), x.need || 'Busca un bot de Discord'), text,
          h('div.bf-facts', fact('Por qué nos interesa', h('span', own(x), x.why || '—')), fact('Lo que le damos', x.features.length ? h('span.bf-feats', x.features.map((f) => h('span', f))) : 'Bot general de seguridad y gestión')),
          x.twins ? h('p.bf-note', icon('copy'), x.twins === 1 ? 'Publicada 1 vez más, ya unida a esta' : `Publicada ${n(x.twins)} veces más, ya unidas a esta`) : null,
          x.dropWhy ? h('p.bf-note', icon('info'), h('span', 'Descartada: '), h('span', x.dropWhy)) : null,
          x.contacted ? h('p.bf-note.ok', icon('check'), `Contactada el ${fmtDate(x.contacted)}`) : null,
          h('footer',
            x.state === 'dropped' ? h('button.btn.small', { type: 'button', onclick: act(x, 'open', 'Recuperada') }, icon('undo'), 'Recuperar') : h('button.btn.small.primary', { type: 'button', onclick: () => replyFlow(x) }, icon('chat'), 'Preparar respuesta'),
            h('a.btn.small', { href: x.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, icon('out'), 'Ver publicación'),
            x.state === 'open' ? h('button.btn.small', { type: 'button', onclick: act(x, 'contacted', 'Marcada como contactada') }, icon('check'), 'Ya la he contactado') : null,
            x.state === 'contacted' ? h('button.btn.small', { type: 'button', onclick: act(x, 'won', '¡Un servidor más para ASTRIX!') }, icon('party'), 'Ha añadido ASTRIX') : null,
            x.state === 'won' ? h('span.bf-won', icon('party'), 'Ya tiene ASTRIX') : null,
            done ? h('button.btn.small.ghost', { type: 'button', onclick: act(x, 'open', 'Vuelve a estar abierta') }, 'Deshacer') : null,
            x.state === 'open' ? h('button.btn.small.ghost', { type: 'button', title: 'Vende o anuncia un bot, no busca uno. La IA aprende de lo que marques.', onclick: act(x, 'ad', 'Anotado. La IA lo tendrá en cuenta') }, 'Es un anuncio') : null,
            x.state === 'open' ? h('button.btn.small.ghost', { type: 'button', onclick: act(x, 'drop', 'Descartada') }, 'Descartar') : null,
            h('span.bf-judge', x.judge === 'ai' ? 'Leída por la IA' : 'Nota por reglas'))));
    }

    // ───────── Respuesta para copiar ─────────
    async function replyFlow(x) {
      const area = h('textarea.input', { rows: 8, translate: 'no', 'aria-label': 'Respuesta' }); const count = h('span.bf-count'); const note = h('p.help');
      const opt = { lang: ['es', 'en', 'pt'].includes(x.lang) ? x.lang : 'en', link: true }; let max = 900;
      const size = () => { const l = [...area.value].length; count.textContent = `${n(l)} de ${n(max)} letras`; count.classList.toggle('over', l > max); };
      area.addEventListener('input', size);
      const again = h('button.btn.small', { type: 'button' }, icon('reload'), 'Escribir otra');
      const linkBox = h('input', { type: 'checkbox', checked: 'checked' }); const linkRow = h('label.toggle-field', h('div', h('div.lbl', 'Poner el enlace para añadir ASTRIX')), h('span.switch', linkBox, h('span')));
      const langs = h('div.mc-chips', { role: 'group', 'aria-label': 'Idioma de la respuesta' });
      const drawLangs = () => langs.replaceChildren(...[['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués']].map(([k, name]) => h(`button.mc-chip${opt.lang === k ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(opt.lang === k), onclick: () => { opt.lang = k; drawLangs(); write(); } }, name)));
      const write = () => busy(again, async () => {
        area.disabled = true;
        try {
          const r = await api('POST', `${P}/reply`, { id: x.id, ...opt });
          area.value = r.text; max = r.max; linkRow.hidden = !r.canLink;
          note.textContent = r.by === 'ai' ? 'Escrita por la IA para esta persona. Léela y cámbiala como quieras.' : 'Texto de plantilla: la IA no está disponible ahora. Cámbialo como quieras.';
          size();
        } catch (e) { toast(e.message, 'error'); } finally { area.disabled = false; }
      }).catch(() => {});
      again.addEventListener('click', write);
      linkBox.addEventListener('change', () => { opt.link = linkBox.checked; write(); });
      const copy = async () => { try { await navigator.clipboard.writeText(area.value); } catch { area.select(); document.execCommand('copy'); } };
      const many = d.stats.now_contacted >= 8;
      drawLangs(); write();
      const ok = await modal('Preparar respuesta', h('div.mc-form.bf-reply',
        h('p.bf-quote', h('b', { translate: 'no' }, `${x.platform}${x.author ? ` · ${x.author}` : ''}`), h('span', own(x), x.need || '')),
        many ? h('div.callout.warn', h('div.callout-icon', '⚠️'), h('div', `Ya has contactado con ${n(d.stats.now_contacted)} en 24 horas. Si contestas a muchas seguidas, la plataforma puede tomarlo por spam.`)) : null,
        langs, area, h('div.bf-bar', count, again), note, linkRow,
        x.rules ? h('div.callout', h('div.callout-icon', '📜'), h('div', h('b', 'Normas de esta plataforma'), h('p', x.rules))) : null,
        h('div.bf-two', h('button.btn', { type: 'button', onclick: async () => { await copy(); toast('Respuesta copiada', 'ok'); } }, icon('copy'), 'Copiar'),
          h('button.btn', { type: 'button', onclick: () => { copy().then(() => toast('Copiada. Pégala en la publicación.', 'ok')); open(x); } }, icon('out'), 'Copiar y abrir publicación')),
        h('p.help', 'ASTRIX no envía nada: la respuesta la pegas tú. Cuando la hayas publicado, márcala.')), {
        okText: 'Marcar como contactada', onOk: () => api('POST', `${P}/mark`, { id: x.id, what: 'contacted' }),
      });
      if (ok) toast('Marcada como contactada', 'ok');
      if (ok || !x.seen) refresh();
    }

    // ───────── Gráficas ─────────
    const table = (cols, rows) => {
      const det = h('details.gx-data', h('summary', 'Ver los datos'));
      det.addEventListener('toggle', () => { if (det.open && !det.querySelector('table')) det.append(h('div.gx-scroll', h('table', h('thead', h('tr', cols.map((c) => h('th', c)))), h('tbody', rows().map((r) => h('tr', r.map((c) => h('td', c)))))))); });
      return det;
    };
    const total = (l) => l.reduce((a, b) => a + b, 0);
    const charts = h('div.gx');
    function drawCharts() {
      const any = total(d.good) + total(d.bad); const el = h('div'); const pie = h('div');
      const series = [{ name: 'Oportunidades', color: HUE.a, values: d.good }, { name: 'Descartadas', color: HUE.d, values: d.bad }];
      if (any) plot(el, () => C.columns(el, { days: d.days, series, label: 'Lo encontrado cada día en los últimos 30 días', tip: (i) => series.map((x) => [x.color, x.name.toLowerCase(), n(x.values[i])]) }));
      const top = d.platforms.slice(0, 3); const rest = d.platforms.slice(3).reduce((a, x) => a + x.n, 0); const colors = [HUE.a, HUE.b, HUE.c, HUE.d];
      const parts = [...top.map((x) => ({ name: x.name, n: x.n })), ...(rest ? [{ name: 'Otras', n: rest }] : [])].map((x, i) => ({ ...x, color: colors[i] }));
      if (parts.length) C.donut(pie, { parts, total: d.stats.total, unit: 'encontradas', label: 'Oportunidades por plataforma' });
      charts.replaceChildren(
        h('div.card.gx-wide', head('📈', 'Eventos', 'Actividad', 'Lo encontrado cada día, últimos 30 días'),
          h('ul.gx-keys', series.map((x) => h('li', h('i', { style: `background:${x.color}` }), h('span', x.name), h('b', n(total(x.values)))))),
          any ? el : h('p.gx-empty', 'Todavía no se ha encontrado nada. Pulsa «Buscar ahora».'),
          any ? table(['Día', 'Oportunidades', 'Descartadas'], () => d.days.map((x, i) => [C.date(x), n(d.good[i]), n(d.bad[i])]).reverse()) : null),
        h('div.card.gx-side', head('🌍', 'Comunidad', 'De dónde vienen', 'Todo lo encontrado, por plataforma'), parts.length ? pie : h('p.gx-empty', 'Todavía no hay datos.'),
          parts.length ? table(['Plataforma', 'Encontradas', 'Sirven'], () => d.platforms.map((x) => [x.name, n(x.n), n(x.good)])) : null));
    }

    // ───────── Fuentes ─────────
    const save = async (o, said) => { d = await api('POST', `${P}/config`, o); if (said) toast(said, 'ok'); drawAll(); };
    async function keyFlow(s) {
      const input = h('input.input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: s.key.has ? 'Pega la nueva (la de ahora no se enseña)' : 'Pega aquí la clave' });
      const ok = await modal(`Clave de ${s.key.name}`, h('div.mc-form',
        s.key.optional && !s.key.has ? h('p.help', 'Ya funciona sin clave. Con una tuya no compartes límite con nadie y se queda menos veces en pausa.') : null,
        h('ol.bf-steps', h('li', 'Abre ', h('a', { href: s.key.url, target: '_blank', rel: 'noopener noreferrer', translate: 'no' }, s.key.url.replace('https://', '')), ' y entra con el botón de Google o de GitHub, mejor que con el correo.'), h('li', 'En «API Keys», copia la clave (empieza por ', h('code', { translate: 'no' }, 'tvly-'), ').'), h('li', 'Pégala aquí y guarda.')),
        input, h('p.help', `${s.key.free}. Se guarda cifrada y no se vuelve a enseñar. No la pases por ningún chat.`), s.key.has ? h('p.help', 'Para quitarla, deja la casilla vacía y guarda.') : null), {
        okText: 'Guardar clave', onOk: async () => { d = await api('POST', `${P}/key`, { source: s.id, key: input.value }); },
      });
      if (!ok) return;
      drawAll();
      if (d.sources.find((x) => x.id === s.id)?.key.has) { toast('Clave guardada. Probando…', 'ok'); run(s.id); } else toast('Clave quitada', 'ok');
    }
    const sources = h('div.card');
    function drawSources() {
      const row = (s) => {
        const need = s.key && !s.key.optional && !s.key.has;
        const k = !s.on ? 'off' : need ? 'key' : s.until || s.error ? 'bad' : s.okAt ? 'ok' : 'idle';
        const label = { off: 'Apagada', key: 'Falta la clave', bad: s.until ? 'En pausa' : 'Con fallos', ok: 'Funciona', idle: 'Sin usar todavía' }[k];
        const sw = h('input', { type: 'checkbox', checked: s.on ? 'checked' : null, 'aria-label': `Usar ${s.name}` });
        sw.addEventListener('change', () => save({ source: s.id, enabled: sw.checked }, sw.checked ? 'Fuente encendida' : 'Fuente apagada').catch((e) => { sw.checked = !sw.checked; toast(e.message, 'error'); }));
        return h('li', { 'data-k': k },
          h('div.grow', h('div.bf-sname', h('b', { translate: s.id === 'web' ? 'yes' : 'no' }, s.name), h('span.bf-tag', h('i'), label)), h('p', s.about),
            s.error && s.on ? h('p.bf-err', s.error, s.until ? h('span', ` Se vuelve a probar el ${fmtDate(s.until)}.`) : null) : null,
            h('small', s.at ? h('span', `Última búsqueda: ${ago(s.at).toLowerCase()}`) : null, s.next ? h('span', s.next <= Date.now() + 60_000 ? 'Próxima: en unos minutos' : `Próxima: en ${fmtWait(Math.round((s.next - Date.now()) / 1000))}`) : null, h('span', `Cada ${s.every} h`), s.quota ? h('span', `Hoy: ${s.quota.used} de ${s.quota.max} búsquedas`) : null)),
          s.key ? h(`button.btn.small${need ? '.primary' : ''}`, { type: 'button', onclick: () => keyFlow(s) }, need ? 'Poner clave gratis' : s.key.has ? 'Cambiar clave' : 'Clave (opcional)') : null,
          h('label.switch', sw, h('span')));
      };
      sources.replaceChildren(head('📡', 'Configuración', 'Fuentes', 'Dónde busca. Todas con su acceso público y oficial'), h('ul.bf-sources', d.sources.map(row)),
        h('details.gx-data', h('summary', 'Dónde no se puede buscar, y por qué'), h('ul.bf-blocked', d.blocked.map((b) => h('li', h('b', b.name), h('span', b.why))))));
    }

    // ───────── Ajustes ─────────
    const settings = h('div.card');
    function drawSettings() {
      let words = [...d.cfg.words];
      const auto = h('input', { type: 'checkbox', checked: d.cfg.on ? 'checked' : null });
      auto.addEventListener('change', () => save({ on: auto.checked }, auto.checked ? 'Búsqueda automática encendida' : 'Búsqueda automática apagada').catch((e) => { auto.checked = !auto.checked; toast(e.message, 'error'); }));
      const sel = (key, list, name) => { const el = h('select.input', list.map((v) => h('option', { value: v, selected: v === d.cfg[key] ? 'selected' : null }, name(v)))); el.addEventListener('change', () => save({ [key]: Number(el.value) }, 'Guardado').catch((e) => toast(e.message, 'error'))); return el; };
      const list = h('div.bf-words'); const add = h('input.input', { maxlength: 80, placeholder: 'Ej: busco bot para comunidad de Roblox', 'aria-label': 'Palabra clave nueva' });
      const bar = h('div.bf-two', { hidden: 'hidden' }, h('button.btn.primary', { type: 'button', onclick: (e) => busy(e.currentTarget, () => save({ words }, 'Palabras clave guardadas')).catch((x) => toast(x.message, 'error')) }, 'Guardar palabras'), h('button.btn', { type: 'button', onclick: () => { words = [...d.cfg.words]; draw(); } }, 'Descartar cambios'));
      const same = () => words.length === d.cfg.words.length && words.every((w, i) => w === d.cfg.words[i]);
      const draw = () => { list.replaceChildren(...words.map((w) => h('span.bf-word', h('span', { translate: 'no' }, w), h('button', { type: 'button', title: 'Quitar', 'aria-label': 'Quitar', onclick: () => { words = words.filter((x) => x !== w); draw(); } }, icon('close'))))); bar.hidden = same(); };
      const push = () => { for (const w of add.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)) if (!words.some((x) => x.toLowerCase() === w.toLowerCase())) words.push(w); add.value = ''; draw(); add.focus(); };
      add.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); push(); } });
      draw();
      settings.replaceChildren(head('⚙️', 'Configuración', 'Cómo busca', 'Se guarda al cambiarlo'),
        h('label.toggle-field', h('div', h('div.lbl', 'Buscar solo cada pocas horas'), h('div.help', 'Lo hace el bot 24 h aunque tengas el panel cerrado.')), h('span.switch', auto, h('span'))),
        h('div.bf-sel', h('div.field', h('label', 'Cada cuánto'), sel('every', d.choices.every, (v) => `Cada ${v} horas`)), h('div.field', h('label', 'Publicaciones de los últimos'), sel('age', d.choices.age, (v) => `${v} días`)), h('div.field', h('label', 'Es interesante desde'), sel('min', [50, 60, 70, 80, 90].includes(d.cfg.min) ? [50, 60, 70, 80, 90] : [d.cfg.min, 50, 60, 70, 80, 90], (v) => `${v} puntos`))),
        h('div.field', h('label', 'Palabras clave'), h('div.help', 'También encuentra frases parecidas: no hace falta escribirlas todas.'), list, h('div.bf-add', add, h('button.btn', { type: 'button', onclick: push }, 'Añadir')), bar,
          h('button.btn.small.ghost', { type: 'button', onclick: () => { words = [...d.cfg.defaults]; draw(); } }, 'Volver a las de ASTRIX')),
        h('p.bf-note', icon('brain'), h('span', d.ai.on ? `La IA lee cada publicación: ${n(d.ai.used)} de ${n(d.ai.max)} lecturas hoy. Es la misma IA gratis del bot, por eso tiene tope.` : 'La IA no está configurada: la nota la ponen las reglas.'), d.ai.error ? h('span.bf-err', ` ${d.ai.error}`) : null));
    }

    // ───────── Historial ─────────
    const history = h('div.card');
    let allRuns = false;
    function drawHistory() {
      const show = allRuns ? d.runs : d.runs.slice(0, 10);
      history.replaceChildren(head('🕒', 'Eventos', 'Historial de búsquedas', 'Las últimas, con sus fallos'),
        d.runs.length ? h('div.gx-scroll', h('table.bf-table', h('thead', h('tr', ['Cuándo', 'Fuente', 'Cómo', 'Leídas', 'Nuevas', 'Descartadas', 'Repetidas', 'Resultado'].map((x) => h('th', x)))),
          h('tbody', show.map((r) => h('tr', h('td', fmtDate(r.at)), h('td', { translate: r.source === 'web' ? 'yes' : 'no' }, r.name), h('td', r.auto ? 'Sola' : 'A mano'), h('td', n(r.read)), h('td', h('b', n(r.added))), h('td', n(r.dropped)), h('td', n(r.repeated)), h(`td${r.error ? '.bf-err' : '.bf-fine'}`, r.error || 'Bien')))))) : h('p.gx-empty', 'Todavía no se ha buscado nunca.'),
        d.runs.length > show.length ? h('button.btn.small', { type: 'button', onclick: () => { allRuns = true; drawHistory(); } }, `Ver las ${n(d.runs.length)}`) : '');
    }

    function drawAll() { drawCards(); drawTabs(); drawCharts(); drawSources(); drawSettings(); drawHistory(); }
    async function refresh() {
      try { d = await api('GET', P); } catch (e) { toast(e.message, 'error'); return; }
      if (!root.isConnected) return;
      drawAll(); await load();
    }
    const work = h('div.card.bf-work', head('🎯', 'Comunidad', 'Oportunidades', 'De la que más encaja a la que menos', seenBtn), tabs, h('div.bf-filter', find, pick), feed, pager);
    const setup = h('div.bf-setup', sources, settings);
    const next = d.sources.map((s) => s.next).filter(Boolean).sort((a, b) => a - b)[0];
    root.replaceChildren(
      heroBox('finder', 'ASTRIX Bot Finder', 'Encuentra a gente que busca un bot de Discord y te prepara la respuesta. Escribirle, siempre lo decides tú.', [goBtn],
        h('span.bf-tag', { 'data-k': d.cfg.on ? 'ok' : 'off' }, h('i'), d.cfg.on ? (next ? (next <= Date.now() + 60_000 ? 'Busca sola en unos minutos' : `Busca sola en ${fmtWait(Math.round((next - Date.now()) / 1000))}`) : 'Automática encendida') : 'Automática apagada')),
      status, cards, sectionNav([['🎯', 'Oportunidades', work], ['📈', 'Gráficas', charts], ['📡', 'Fuentes', setup], ['🕒', 'Historial', history]]), work, charts, setup, history);
    drawAll();
    await load();
  };
})();
