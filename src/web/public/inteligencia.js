/* ASTRIX Bot Intelligence: portada (cifras, buscador, lista) y ficha de cada bot. La ficha es la misma en todos los servidores. */
(() => {
  'use strict';
  const HUE = { a: '#a87fff', d: '#8d8d99' };
  const RISK = { low: ['Riesgo bajo', '#34d399', 'check'], medium: ['Riesgo medio', '#fbbf24', 'info'], high: ['Riesgo alto', '#fb923c', 'warn'], critical: ['Riesgo crítico', '#ff5163', 'stop'] };
  const SEV = { info: 'Dato', low: 'Leve', medium: 'Moderado', high: 'Grave', critical: 'Crítico' };
  const STATE = { confirmed: ['Confirmado', 'Se ha visto tal cual'], potential: ['Potencial', 'Encaja con un riesgo, pero puede tener explicación'], unverifiable: ['No verificable', 'Falta información para saberlo'] };
  const CONF = { high: 'Confianza alta', medium: 'Confianza media', low: 'Confianza baja' };
  const USE = { security: 'Seguridad', moderation: 'Moderación', tickets: 'Tickets', verification: 'Verificación', welcome: 'Bienvenidas', roles: 'Roles', levels: 'Niveles', logs: 'Registros', music: 'Música', voice: 'Canales de voz', giveaways: 'Sorteos', economy: 'Economía', social: 'Avisos de redes', stats: 'Estadísticas', roleplay: 'Rol', ai: 'IA', general: 'Todo en uno' };
  const EVENT = { in: ['plus', 'Entró en el servidor'], out: ['out', 'Ya no está en el servidor'], scan: ['search', 'Análisis'], perms: ['perms', 'Cambiaron sus permisos'], problem: ['warn', 'Problema nuevo'], ok: ['check', 'Dado por bueno'], unok: ['undo', 'Ya no se da por bueno'] };
  const plot = (el, fn) => requestAnimationFrame(() => { if (el.isConnected) fn(el); });
  const dayKey = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
  const lastDays = (n) => Array.from({ length: n }, (_, i) => dayKey(Date.now() - (n - 1 - i) * 86400000));

  function kit(ctx) {
    const { h, tile, imgOr, fmtNum, fmtWait } = ctx; const icon = window.AstrixIcon;
    const n = (v) => (v === null || v === undefined ? '—' : fmtNum(v));
    const ago = (t) => { if (!t) return 'Sin fecha'; const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? 'Ahora mismo' : s < 86400 ? `Hace ${fmtWait(s)}` : s < 172800 ? 'Hace 1 día' : `Hace ${Math.floor(s / 86400)} días`; };
    const head = (ic, group, title, sub, extra) => h('div.card-head', tile(ic, group), h('div.grow', h('h3', title), sub ? h('p', sub) : null), extra || null);
    const pill = (risk) => { const r = RISK[risk]; return r ? h(`span.bi-risk.${risk}`, icon(r[2]), r[0]) : h('span.bi-risk', 'Sin nota'); };
    const bar = (score, risk, label) => h('div.bi-bar', { role: 'img', 'aria-label': score == null ? 'Sin nota' : `${label || 'Nota de seguridad'}: ${score} de 100` }, h(`i.${risk || 'none'}`, { style: `width:${score ?? 0}%` }));
    const face = (b) => imgOr(b.avatar, (b.name || '?')[0].toUpperCase());
    const who = (b) => h('div.bi-who', h('b', h('span', { translate: 'no' }, b.name), b.verified ? h('span.bi-ver', { title: 'Verificado por Discord' }, icon('check')) : null), h('small', { translate: 'no' }, b.username ? `@${b.username}` : b.id));
    return { ...ctx, icon, n, ago, head, pill, bar, face, who, url: `/guilds/${ctx.G.guild.id}/intel`, page: `#/g/${ctx.G.guild.id}/botIntel`, on: () => !!ctx.G.config.botIntel?.enabled };
  }

  // ───────────────────────── Portada ─────────────────────────
  function home(ctx) {
    const k = kit(ctx); const { h, api, toast, busy, icon, n, ago, head, pill, bar, face, who, go, fmtDate } = k;
    const C = window.AstrixCharts; const { dots, minis } = window.AstrixDots;
    const root = h('div.mando.bf.bi', h('div.loader', h('div.spinner'), 'Leyendo las fichas…'));
    let d;
    const widget = (title, sub, ic, value, unit, graph, from, to) => h('div.mw', h('div.mw-top', h('div', h('b', title), h('small', sub)), icon(ic)),
      h('div.mw-val', dots(value), unit ? h('span', unit) : null), graph, h('div.mw-ends', h('span', from), h('span', to)));
    const cards = h('div.mw-grid'); const charts = h('div.gx'); const note = h('div');

    const scanBtn = h('button.btn.primary', { type: 'button' }, icon('search'), 'Analizar ahora');
    scanBtn.addEventListener('click', () => {
      if (!k.on()) { toast('Enciende Bot Intelligence y guarda antes de analizar.', 'error'); return; }
      busy(scanBtn, async () => {
        note.replaceChildren(h('p.bf-note', icon('search'), 'Mirando los bots de tu servidor. Puede tardar hasta un minuto.'));
        try { d = await api('POST', `${k.url}/scan`, {}); toast(d.here.bots === 1 ? '1 bot analizado' : `${n(d.here.bots)} bots analizados`, 'ok'); draw(); load(); } catch (e) { toast(e.message, 'error'); }
        drawNote();
      });
    });

    const pubBtn = h('button.btn', { type: 'button' }, icon('announcements'), 'Publicar informe');
    pubBtn.addEventListener('click', () => {
      if (!k.on()) { toast('Enciende Bot Intelligence y guarda antes de publicar.', 'error'); return; }
      busy(pubBtn, async () => { try { await api('POST', `${k.url}/report`, {}); toast('Informe publicado en el canal de registros', 'ok'); d.here.report = { sent: Date.now(), why: null }; drawNote(); } catch (e) { toast(e.message, 'error'); } });
    });

    function drawNote() {
      const c = d.here.can; const miss = c ? [c.audit === false ? 'Ver el registro de auditoría' : null, c.hooks === false ? 'Gestionar webhooks' : null].filter(Boolean) : [];
      note.replaceChildren(h('p.bf-note', icon(d.here.at ? 'schedule' : 'info'), d.here.at ? h('span', `Último análisis: ${ago(d.here.at).toLowerCase()}. Se repite solo una vez al día.`) : h('span', 'Tu servidor aún no se ha analizado. Se hará solo a lo largo del día, o pulsa «Analizar ahora».')),
        ...(d.here.report?.why ? [h('p.bf-note', icon('warn'), h('span', h('span', 'El último informe no se ha podido publicar.'), ' ', h('span', d.here.report.why)))] : d.here.report?.sent ? [h('p.bf-note', icon('announcements'), h('span', `Último informe en los registros: ${ago(d.here.report.sent).toLowerCase()}.`))] : []),
        ...(miss.length ? [h('p.bf-note', icon('warn'), h('span', h('span', 'Para un análisis más fiable, dale a ASTRIX estos permisos: '), ...miss.map((m, i) => h('b', i ? `, ${m}` : m))))] : []));
    }
    function draw() {
      const r = d.risk; const all = Math.max(1, r.low + r.medium + r.high + r.critical); const days = Object.keys(d.days); const found = Object.values(d.days); const bad = r.high + r.critical;
      cards.replaceChildren(
        widget('Bots conocidos', 'En la base de datos de ASTRIX', 'bots', n(d.bots), null, minis.bars(found.slice(-14)), C.date(days[days.length - 14]), 'Hoy'),
        widget('En tu servidor', d.here.bad ? (d.here.bad === 1 ? '1 con riesgo alto o crítico' : `${n(d.here.bad)} con nota baja`) : 'Ninguno con nota baja', 'botIntel', n(d.here.bots), null, minis.steps(d.here.bots / Math.max(1, d.bots)), '0', `${n(d.bots)} conocidos`),
        widget('Nota media', 'De todos los bots', 'shield', d.mean === null ? '—' : String(d.mean), 'de 100', minis.ruler((d.mean || 0) / 100), '0', '100'),
        widget('Riesgo alto', 'Alto o crítico', 'warn', n(bad), null, minis.line(bad / all), '0', `${n(d.bots)} conocidos`));
      drawNote();
      const pie = h('div'); const col = h('div'); const iss = h('div'); const any = found.some(Boolean); const rated = r.low + r.medium + r.high + r.critical;
      if (rated) C.donut(pie, { parts: Object.entries(RISK).map(([key, [name, color]]) => ({ name, color, n: r[key] })), total: rated, unit: 'con nota', label: 'Bots por nivel de riesgo' });
      if (any) plot(col, () => C.columns(col, { days, height: innerWidth > 1000 ? 330 : 210, series: [{ name: 'Bots nuevos', color: HUE.a, values: found }], label: 'Bots detectados por primera vez cada día, últimos 30 días', tip: (i) => [[HUE.a, 'bots nuevos', n(found[i])]] }));
      if (d.issues.length) C.bars(iss, d.issues.map((x) => ({ name: x.title, n: x.n })));
      charts.replaceChildren(
        h('div.card.gx-wide', head('📈', 'Eventos', 'Bots descubiertos', 'Los que ASTRIX ha visto por primera vez, últimos 30 días'), any ? col : h('p.gx-empty', 'Todavía no hay descubrimientos.')),
        h('div.card.gx-side', head('🛡️', 'Moderación', 'Nivel de riesgo', 'Todos los bots conocidos'), rated ? pie : h('p.gx-empty', 'Todavía no hay datos.')),
        h('div.card.gx-half', head('⚠️', 'Moderación', 'Lo que más se repite', 'Cuántos bots tienen cada cosa'), d.issues.length ? iss : h('p.gx-empty', 'Ningún problema por ahora.')),
        h('div.card.gx-half', head('🔔', 'Eventos', 'Últimos detectados', 'En cualquier servidor con ASTRIX'),
          d.latest.length ? h('ul.bi-latest', d.latest.slice(0, 6).map((b) => h('li', h('a', { href: `${k.page}/${b.id}` }, face(b), who(b), h('time', { title: fmtDate(b.firstSeen) }, ago(b.firstSeen)), pill(b.risk))))) : h('p.gx-empty', 'Todavía no hay bots en la base de datos.')));
    }

    // ───────── Buscador y lista ─────────
    const saved = ctx.state.intelQ || {};
    const q = ctx.state.intelQ = { where: saved.where || 'here', level: saved.level || '', q: saved.q || '', page: saved.page || 0 };
    const find = h('input.input', { type: 'search', maxlength: 60, value: q.q, placeholder: 'Nombre del bot o su ID', 'aria-label': 'Buscar un bot por nombre o ID' });
    const where = h('div.mc-chips.bf-tabs', { role: 'group', 'aria-label': 'De qué servidores' }); const level = h('div.mc-chips.bf-tabs', { role: 'group', 'aria-label': 'Nivel de riesgo' });
    const grid = h('div.bi-grid'); const pager = h('div.bf-pager');
    let turn = 0; let typing = 0;
    const chips = (box, key, list) => box.replaceChildren(...list.map(([v, name, dot]) => h(`button.mc-chip${q[key] === v ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(q[key] === v), onclick: () => { q[key] = v; q.page = 0; drawChips(); load(); } }, dot ? h('i.bi-dot', { style: `background:${dot}` }) : null, name)));
    const drawChips = () => {
      chips(where, 'where', [['here', 'En tu servidor'], ['all', 'En todos los servidores']]);
      chips(level, 'level', [['', 'Cualquier riesgo'], ...Object.entries(RISK).map(([v, [name, color]]) => [v, name, color])]);
    };
    const card = (b) => h('a.bi-card', { href: `${k.page}/${b.id}` },
      h('div.bi-top', face(b), who(b), h('b.bi-score', b.score === null ? '—' : String(b.score))), bar(b.score, b.risk),
      h('div.bi-tags', pill(b.risk), b.here && q.where === 'all' ? h('span.bi-tag', 'En tu servidor') : null, ...b.purposes.slice(0, 2).map((p) => h('span.bi-tag', USE[p] || p))),
      h('small', b.servers === 1 ? 'Visto en 1 servidor' : `Visto en ${n(b.servers)} servidores`));
    async function load() {
      const me = ++turn; grid.classList.add('wait');
      let r;
      try { r = await api('GET', `${k.url}/list?${new URLSearchParams(q)}`); } catch (e) { if (me === turn) { grid.classList.remove('wait'); grid.replaceChildren(h('p.gx-empty', e.message)); } return; }
      if (me !== turn) return;
      grid.classList.remove('wait'); q.page = r.page;
      const id = /^\d{16,21}$/.test(q.q) ? q.q : null;
      grid.replaceChildren(...(r.bots.length ? r.bots.map(card) : [h('div.gx-empty.bi-none', h('p', id ? 'ASTRIX no ha visto ese bot con estos filtros.' : q.q || q.level ? 'Ningún bot con esos filtros.' : q.where === 'here' ? 'Aún no hay bots analizados en tu servidor. Pulsa «Analizar ahora».' : 'Todavía no hay bots en la base de datos.'),
        id ? h('button.btn.small.primary', { type: 'button', onclick: () => go(`${k.page}/${id}`) }, 'Mirar ese ID en Discord') : null,
        !id && q.q && q.where === 'here' ? h('button.btn.small', { type: 'button', onclick: () => { q.where = 'all'; q.page = 0; drawChips(); load(); } }, 'Buscar en todos los servidores') : null)]));
      const step = (label, to, off) => h('button.btn.small', { type: 'button', disabled: off ? 'disabled' : null, onclick: () => { q.page = to; load(); work.scrollIntoView({ block: 'start' }); } }, label);
      pager.replaceChildren(...(r.pages > 1 ? [step('Anterior', r.page - 1, !r.page), h('span', `Página ${r.page + 1} de ${r.pages}`), step('Siguiente', r.page + 1, r.page >= r.pages - 1)] : []));
    }
    find.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { q.q = find.value.trim(); q.page = 0; load(); }, 350); });
    const work = h('div.card.bf-work', head('🔎', 'Moderación', 'Bots', 'El de más riesgo, primero. Pulsa uno para ver su ficha', h('div.bi-tools', pubBtn, scanBtn)), h('div.bi-filter', find, where, level), grid, pager, note);

    (async () => {
      try { d = await api('GET', k.url); } catch (e) { root.replaceChildren(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
      root.replaceChildren(cards, work, charts,
        h('details.gx-data.bi-how', h('summary', 'Qué mira ASTRIX y qué no'), h('ul',
          h('li', 'Solo mira: permisos, roles, el registro de auditoría y lo que cada bot escribe a la vista de todos. Nunca prueba a atacarlo ni entra en su código.'),
          h('li', 'Discord no enseña la lista de comandos ni el código de otro bot. Los comandos que salen son los que se han visto usar.'),
          h('li', 'También mira cómo funciona mientras la gente lo usa: si se queda «pensando», deja de contestar, da errores, tarda, no frena a quien repite o entra en bucle con otro bot.'),
          h('li', 'Un permiso alto no baja la nota por sí solo si se sabe para qué lo usa.'),
          h('li', 'Los demás servidores ven en cuántos sitios está un bot, pero no en cuáles ni quién lo añadió.'))));
      draw(); drawChips(); load();
    })();
    return root;
  }

  // ───────────────────────── Ficha ─────────────────────────
  async function sheet(main, ctx, id) {
    const k = kit(ctx); const { h, api, toast, busy, icon, n, ago, head, pill, bar, face, go, fmtDate, crumbs, sectionNav, G } = k; const C = window.AstrixCharts;
    main.append(crumbs('Moderación', 'Bot Intelligence'));
    const back = h('button.btn.small', { type: 'button', onclick: () => go(k.page) }, icon('undo'), 'Todos los bots');
    const root = h('div.mando.bf.bi', h('div.loader', h('div.spinner'), 'Abriendo la ficha…'));
    main.append(root);
    const stop = (text) => root.replaceChildren(h('div.card.bi-stop', h('p.gx-empty', text), back));
    if (!/^\d{16,21}$/.test(id)) { stop('Ese ID no es válido.'); return; }
    let d;
    try { d = await api('GET', `${k.url}/bot/${id}`); } catch (e) { stop(e.message); return; }
    if (!root.isConnected) return;
    if (d.person) { stop('Ese ID es de una persona, no de un bot. Aquí solo se miran bots.'); return; }

    const copy = async () => { try { await navigator.clipboard.writeText(id); toast('ID copiado', 'ok'); } catch { toast('No se ha podido copiar', 'error'); } };
    const again = h('button.btn.primary', { type: 'button' }, icon('reload'), 'Analizar ahora');
    again.addEventListener('click', () => busy(again, async () => { try { d = await api('POST', `${k.url}/scan`, { bot: id }); toast('Ficha al día', 'ok'); draw(); } catch (e) { toast(e.message, 'error'); } }));
    const top = () => h('div.card.bi-hero', h('div.bi-id', face(d), h('div.grow', h('h2', h('span', { translate: 'no' }, d.name), d.verified ? h('span.bi-ver', { title: 'Verificado por Discord' }, icon('check')) : null),
      h('p', h('span', { translate: 'no' }, `@${d.username}`), h('button.bi-copy', { type: 'button', title: 'Copiar ID', onclick: copy }, h('span', { translate: 'no' }, id), icon('copy'))),
      d.purposes?.length ? h('div.bi-tags', d.purposes.map((p) => h('span.bi-tag', USE[p] || p))) : null)), h('div.bi-tools', back, d.here ? again : null));

    if (d.unseen) {
      root.replaceChildren(top(), h('div.card', head('ℹ️', 'Moderación', 'ASTRIX aún no ha visto este bot', 'Cuando entre en un servidor con ASTRIX se analizará solo'),
        h('ul.bi-facts', h('li', h('span', 'Cuenta creada'), h('b', fmtDate(d.created))), h('li', h('span', 'Verificado por Discord'), h('b', d.verified ? 'Sí' : 'No')), h('li', h('span', 'Lista negra global'), h('b', d.black ? 'Sí, está apuntado' : 'No'))),
        h('p.bf-note', icon('info'), 'No se le pone nota: sin haberlo visto en un servidor no hay pruebas ni a favor ni en contra.')));
      return;
    }

    const can = !!G.viewer?.canEditSecurity;
    const judge = (f, on) => async (e) => { try { await busy(e.currentTarget, async () => { d = await api('POST', `${k.url}/justify`, { bot: id, rule: f.id, on }); }); toast(on ? 'Dado por bueno. Ya no resta en tu servidor' : 'Vuelve a contar', 'ok'); draw(); } catch (x) { toast(x.message, 'error'); } };
    const scoreBox = (title, sub, s, extra) => h('div.bi-note', h('small', title), h('div', h('b', s.score === null ? '—' : String(s.score)), h('span', '/ 100'), pill(s.risk)), bar(s.score, s.risk, title), h('p', sub), extra || null);

    function findings() {
      const list = d.here ? d.here.findings : d.findings; const real = list.filter((f) => f.weight); const facts = list.filter((f) => !f.weight);
      const row = (f) => h(`li.bi-find.${f.sev}${f.ok ? '.ok' : ''}`, h('header', h('b', f.title), h(`span.bi-sev.${f.sev}`, SEV[f.sev]), h('span.bi-tag', { title: STATE[f.state][1] }, STATE[f.state][0]), f.of > 1 ? h('span.bi-tag', `En ${f.n} de ${f.of} servidores`) : null,
        h('em', f.ok ? 'No resta aquí' : f.weight ? `−${f.weight} puntos` : 'No resta')),
      h('p', f.text), f.proof?.length ? h('div.bi-proof', h('small', 'Pruebas'), f.proof.map((p) => h('span', f.raw || f.id === 'shared' ? { translate: 'no' } : {}, p))) : null,
      f.fix ? h('p.bf-note', icon('wrench'), h('span', f.fix)) : null,
      f.ok ? h('p.bf-note.ok', icon('check'), h('span', 'Dado por bueno por '), h('b', { translate: 'no' }, f.ok.by || '—')) : null,
      d.here && can && f.weight && f.id !== 'blacklist' ? h('footer', f.ok ? h('button.btn.small.ghost', { type: 'button', onclick: judge(f, false) }, 'Que vuelva a contar') : h('button.btn.small', { type: 'button', title: 'Es decisión tuya: deja de restar solo en tu servidor', onclick: judge(f, true) }, icon('check'), 'Dar por bueno')) : null);
      return h('div.card', head('⚠️', 'Moderación', 'Problemas', d.here ? 'Lo que se ha visto en tu servidor' : 'Lo que se ha visto en los servidores donde está'),
        real.length ? h('ul.bi-finds', real.map(row)) : h('p.bi-clean', icon('check'), 'No se ha encontrado ningún problema.'), facts.length ? h('details.gx-data', h('summary', 'Otros datos (no restan)'), h('ul.bi-finds', facts.map(row))) : null);
    }
    function perms() {
      const p = d.here.perms; const roles = d.here.roles;
      return h('div.card', head('🔑', 'Moderación', 'Permisos y roles', 'Los que tiene en tu servidor'),
        p.length ? h('ul.bi-perms', p.map((x) => h(`li${x.danger ? '.danger' : ''}`, icon(x.danger ? 'warn' : 'check'), h('span', x.name), x.used ? h('em', 'Lo usa') : x.used === false && x.danger ? h('em.dim', 'Sin usos recientes') : null))) : h('p.gx-empty', 'No tiene ningún permiso delicado.'),
        roles.length ? h('div.bi-proof', h('small', 'Roles'), roles.map((r) => h('span', { translate: 'no' }, typeof r === 'string' ? r : r.name))) : null);
    }
    function activity() {
      const a = d.here.activity; const days = lastDays(30); const values = days.map((x) => a.daily[x] || 0); const el = h('div'); const act = h('div'); const does = Object.entries(d.here.actions || {}).sort((x, y) => y[1] - x[1]).slice(0, 8);
      if (values.some(Boolean)) plot(el, () => C.columns(el, { days, series: [{ name: 'Mensajes', color: HUE.a, values }], label: 'Mensajes del bot cada día, últimos 30 días', tip: (i) => [[HUE.a, 'mensajes', n(values[i])]] }));
      if (does.length) C.bars(act, does.map(([name, x]) => ({ name, n: x })));
      const list = a.cmds.length ? a.cmds.map(([c]) => c) : d.cmds;
      return [
        h('div.card.gx-wide', head('💬', 'Comunidad', 'Lo que escribe', 'Mensajes a la vista en tu servidor, últimos 30 días'), values.some(Boolean) ? el : h('p.gx-empty', 'Aún no se le ha visto escribir. Se cuenta desde que ASTRIX lo vigila.'),
          list.length ? h('div.bi-proof', h('small', 'Comandos que se le han visto'), list.map((c) => h('span', { translate: 'no' }, `/${c}`))) : null,
          a.run ? h('p.bf-note', icon('schedule'), h('span', `Ha contestado a ${n(a.run.n)} comandos. La respuesta más lenta tardó ${(a.run.max / 1000).toFixed(1).replace('.', ',')} s.`)) : null),
        h('div.card.gx-side', head('📜', 'Eventos', 'Lo que cambia', 'Según el registro de auditoría'), does.length ? act : h('p.gx-empty', d.here.actions ? 'Nada en los registros recientes.' : 'ASTRIX no puede leer el registro de auditoría de este servidor.')),
      ];
    }
    function history() {
      const line = (e) => {
        const [ic, name] = EVENT[e.kind] || ['info', e.kind]; const x = e.detail || {}; const by = x.by?.name || (typeof x.by === 'string' ? x.by : '');
        const mark = (sign, list) => (list?.length ? h('p', list.map((p, i) => [h('span', { translate: 'no' }, i ? `, ${sign} ` : `${sign} `), h('span', p)])) : null);
        return h(`li.ev-${e.kind}`, h('i', icon(ic)), h('div', h('b', e.kind === 'scan' && e.all ? 'Nota global' : name), h('time', fmtDate(e.at)), mark('+', x.plus), mark('−', x.minus), x.title ? h('p', x.title) : null,
          by ? h('p', h('span', e.kind === 'in' ? 'Lo añadió ' : e.kind === 'scan' ? 'Lo pidió ' : 'Lo decidió '), h('span', { translate: 'no' }, by)) : null, e.server ? h('p', { translate: 'no' }, e.server) : null), e.score === null ? null : h('em', { translate: 'no' }, `${e.score}/100`));
      };
      const pts = d.history.filter((e) => e.score !== null && !e.all && !e.server).sort((a, b) => a.at - b.at); const per = new Map(pts.map((e) => [dayKey(e.at), e.score])); const el = h('div');
      if (per.size > 1) {
        const days = []; const values = []; let v = null; const end = dayKey(Date.now()); const span = Math.min(90, Math.ceil((Date.now() - pts[0].at) / 86400000) + 1);
        for (const x of lastDays(span)) { if (per.has(x)) v = per.get(x); days.push(x); values.push(v); if (x === end) break; }
        plot(el, () => C.area(el, { days, values, color: HUE.a, label: 'La nota del bot en tu servidor con el tiempo', tip: (i) => [[HUE.a, 'de 100', values[i] === null ? '—' : String(values[i])]] }));
      }
      const more = d.history.length > 8 ? h('button.btn.small', { type: 'button', onclick: (e) => { tl.append(...d.history.slice(8).map(line)); e.currentTarget.remove(); } }, `Ver los ${d.history.length} apuntes`) : null; const tl = h('ol.bi-time', d.history.slice(0, 8).map(line));
      return h('div.card', head('🕒', 'Eventos', 'Historial', 'Lo último, arriba'), per.size > 1 ? el : null, d.history.length ? tl : h('p.gx-empty', 'Todavía no hay historial.'), more);
    }
    function places() {
      return h('div.card', head('🌍', 'Comunidad', 'Dónde está', 'Esto solo lo ves tú, como creador de ASTRIX'), h('div.gx-scroll', h('table.bf-table', h('thead', h('tr', ['Servidor', 'Puntuación', 'Desde', 'Lo añadió', 'Estado'].map((x) => h('th', x)))),
        h('tbody', d.places.map((p) => h('tr', h('td', { translate: 'no' }, p.name), h('td', p.score === null ? '—' : String(p.score)), h('td', fmtDate(p.since)), h('td', { translate: 'no' }, p.addedBy?.name || '—'), h('td', p.leftAt ? 'Ya no está' : 'Dentro')))))));
    }
    function draw() {
      const global = { score: d.score, risk: d.risk };
      const fact = (label, value, attrs = {}) => (value ? h('li', h('span', label), h('b', attrs, value)) : null);
      const conf = d.here || d; const f = findings(); const hi = history();
      const act = d.here ? h('div.gx', activity()) : null; const pe = d.here ? perms() : null; const pl = d.places ? places() : null;
      root.replaceChildren(top(),
        h('div.card', h('div.bi-notes',
          d.here ? scoreBox('Nota en tu servidor', 'Cuenta lo que hace aquí y lo que has dado por bueno', d.here) : null,
          scoreBox('Nota global', d.servers === 1 ? 'Con lo visto en 1 servidor' : `La media de los ${n(d.servers)} servidores donde está`, global),
          h('div.bi-note', h('small', 'Fiabilidad'), h('div', h('b', String(conf.conf ?? 0)), h('span', '%')), h('div.bi-bar', h('i.conf', { style: `width:${conf.conf || 0}%` })), h('p', CONF[conf.confidence]), h('p', 'Sube cuantas más cosas puede mirar ASTRIX'))),
        d.about ? h('blockquote.bf-text', { translate: 'no' }, d.about) : null,
        h('ul.bi-facts', fact('Analizado', ago((d.here || d).analyzedAt)), fact('Cuenta creada', fmtDate(d.created)), fact('Servidores donde se ha visto', n(d.servers)), fact('Primera vez que se vio', fmtDate(d.firstSeen)),
          d.here ? fact('En tu servidor desde', d.here.joinedAt ? fmtDate(d.here.joinedAt) : null) : fact('En tu servidor', d.leftAt ? 'Ya no está' : 'No está'), d.here ? fact('Lo añadió', d.here.addedBy?.name, { translate: 'no' }) : null, d.here ? fact('Webhooks suyos', d.here.hooks ? n(d.here.hooks) : null) : null)),
        ...[sectionNav([['⚠️', 'Problemas', f], pe ? ['🔑', 'Permisos', pe] : null, act ? ['💬', 'Actividad', act] : null, ['🕒', 'Historial', hi], pl ? ['🌍', 'Dónde está', pl] : null].filter(Boolean)), f, pe, act, !d.here && d.cmds.length ? h('div.card', head('⌨️', 'Comunidad', 'Comandos que se le han visto', 'Vistos en dos servidores o más'), h('div.bi-proof', d.cmds.map((c) => h('span', { translate: 'no' }, `/${c}`)))) : null, hi, pl].filter(Boolean));
    }
    draw();
  }

  window.AstrixIntel = { home, sheet };
})();
