/* Poner notas de oposiciones: se elige la oposición, se añade a la gente con su nota y se publica en Discord. */
(() => {
  'use strict';
  window.AstrixNotas = function notas(ctx) {
    const { h, api, toast, busy, tile, imgOr, G, go, exams, reload } = ctx;
    const url = `/guilds/${G.guild.id}`;
    const list = (exams.exams || []).filter((e) => e.key);
    const MAX = 40; const CARDS = 10;
    const people = []; // { id, name, username, avatar, grade, note, el }
    let mode = 'list';
    const head = h('div.card-head', tile('🎓', 'Comunidad'), h('div.grow', h('h3', 'Poner notas'), h('p', 'Elige la oposición, añade a la gente con su nota y publícalas.')),
      h('button.btn.small', { type: 'button', onclick: () => go(`#/g/${G.guild.id}/d-exams`) }, 'Ver las publicadas'));
    if (!list.length) return h('div.card.nt', head, h('p.help', 'Añade tu primera oposición aquí abajo, en «Tus oposiciones», y guarda.'));

    const which = h('select.input', { id: 'nt-exam', translate: 'no' }, list.map((e) => h('option', { value: e.key }, `${e.emoji || ''} ${e.name}`.trim())));
    const call = h('input.input', { id: 'nt-call', maxlength: 60, autocomplete: 'off', placeholder: 'Ej: Enero, 1.ª convocatoria' });
    const find = h('input.input', { id: 'nt-find', type: 'text', maxlength: 60, autocomplete: 'off', placeholder: 'Nombre de la persona o su ID de Discord' });
    const found = h('div.tm-results'); const rows = h('div.nt-rows'); const foot = h('div.nt-foot'); const info = h('div.help'); const warn = h('div');
    const exam = () => list.find((e) => e.key === which.value) || list[0];
    const passOf = (e) => Math.min(e.max, e.pass);
    const num = (v) => { const m = /^\d{1,4}([.,]\d{1,2})?$/.exec(String(v).trim()); return m ? Number(m[0].replace(',', '.')) : NaN; };

    const paint = (p) => {
      const v = num(p.grade); const e = exam();
      const [t, c] = !p.grade.trim() ? ['Sin nota', ''] : !(v <= e.max) ? [`Máximo ${e.max}`, 'warn'] : v >= passOf(e) ? ['APTO', 'ok'] : ['NO APTO', 'bad'];
      p.tag.className = `badge${c ? ` ${c}` : ''}`; p.tag.textContent = t;
    };
    function add(u) {
      if (people.some((p) => p.id === u.id)) return toast('Ya está en la lista', 'error');
      if (people.length >= MAX) return toast(`Como mucho ${MAX} personas a la vez`, 'error');
      const p = { id: u.id, name: u.name || u.id, grade: '', note: '', tag: h('span.badge') };
      const grade = h('input.input.nt-grade', { type: 'text', inputmode: 'decimal', maxlength: 7, placeholder: '8,5', 'aria-label': `Nota de ${p.name}`, oninput: (e) => { p.grade = e.target.value; paint(p); } });
      p.el = h('div.nt-row', h('div.nt-who', u.avatar ? imgOr(u.avatar, p.name[0]) : h('div.avatar', p.name[0].toUpperCase()), h('div', h('b', { translate: 'no' }, p.name), h('small', { translate: 'no' }, u.username ? `@${u.username}` : u.id))),
        grade, p.tag,
        h('input.input.nt-note', { type: 'text', maxlength: 600, placeholder: 'Comentario (opcional)', 'aria-label': `Comentario para ${p.name}`, oninput: (e) => { p.note = e.target.value; } }),
        h('button.btn.small.ghost', { type: 'button', title: 'Quitar', 'aria-label': `Quitar a ${p.name}`, onclick: () => { people.splice(people.indexOf(p), 1); p.el.remove(); drawFoot(); } }, '✕'));
      people.push(p); paint(p); rows.append(p.el); find.value = ''; found.replaceChildren(); drawFoot(); grade.focus();
      return null;
    }

    let timer; let seq = 0;
    async function search() {
      const q = find.value.trim(); const n = ++seq;
      if (q.length < 2) { found.replaceChildren(); return; }
      try {
        const r = await api('GET', `${url}/team/search?q=${encodeURIComponent(q)}`);
        if (n !== seq) return;
        found.replaceChildren(...(r.results.length ? r.results.slice(0, 6).map((u) => h('div.tm-row', h('div.tm-who', u.avatar ? imgOr(u.avatar, (u.name || '?')[0]) : h('div.avatar', (u.name || '?')[0].toUpperCase()),
          h('div.grow', h('b', { translate: 'no' }, u.name || u.id), h('small', { translate: 'no' }, u.username ? `@${u.username}` : `ID ${u.id}`)),
          people.some((p) => p.id === u.id) ? h('span.badge.ok', 'Ya está') : h('button.btn.small.primary', { type: 'button', onclick: () => add(u) }, 'Añadir'))))
          : [h('div.muted.tm-hint', r.hint || 'No sale nadie con ese nombre. Prueba con su ID (clic derecho en la persona → Copiar ID).')]));
      } catch (e) { if (n === seq) found.replaceChildren(h('div.muted.tm-hint', e.message)); }
    }
    find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 350); });
    find.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); } });

    async function send(btn) {
      const miss = people.find((p) => !(num(p.grade) <= exam().max));
      if (miss) { toast(miss.grade.trim() ? `Revisa la nota de ${miss.name}: es sobre ${exam().max}` : `Falta la nota de ${miss.name}`, 'error'); miss.el.querySelector('.nt-grade').focus(); return; }
      try {
        const r = await busy(btn, () => api('POST', `${url}/actions/publish-exams`, { exam: which.value, call: call.value, mode, people: people.map((p) => ({ id: p.id, name: p.name, grade: p.grade, comment: p.note })) }));
        toast(r.message); people.length = 0; rows.replaceChildren(); drawFoot();
        warn.replaceChildren(...(r.warnings?.length ? [h('div.callout', h('div.callout-icon', '⚠️'), h('div.grow', h('b', 'Publicadas, pero mira esto'), h('ul', r.warnings.map((w) => h('li', { translate: 'no' }, w)))))] : []));
      } catch (e) { toast(e.message, 'error'); }
    }
    function drawFoot() {
      const n = people.length; const many = n > CARDS;
      const pick = (v, t) => h(`button.nt-mode${(many ? 'list' : mode) === v ? '.on' : ''}`, { type: 'button', disabled: many && v === 'cards' ? 'disabled' : null, onclick: () => { mode = v; drawFoot(); } }, t);
      const btn = h('button.btn.primary', { type: 'button', disabled: n ? null : 'disabled', onclick: () => send(btn) }, n > 1 ? `Publicar las ${n} notas` : 'Publicar la nota');
      foot.replaceChildren(...[n > 1 ? h('div.nt-modes', { role: 'group', 'aria-label': 'Cómo se publica' }, pick('list', 'En una lista'), pick('cards', 'Una tarjeta por persona')) : null, btn].filter(Boolean));
    }
    const sync = () => { const e = exam(); info.textContent = `Se aprueba con un ${passOf(e)} sobre ${e.max}.`; people.forEach(paint); };
    which.addEventListener('change', sync); sync(); drawFoot();

    const noChannel = exams.channel || list.every((e) => e.channel) ? null : h('div.callout', h('div.callout-icon', '📊'), h('div.grow', h('b', 'Falta el canal de las notas'), h('p', 'Créalo aquí o elige uno abajo y guarda. Todos lo leen y solo escribe el bot.')),
      h('button.btn.small.primary', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
        try { const r = await api('POST', `${url}/actions/create-exams-channel`); if (r.config) G.config.exams = r.config; toast(r.message); reload(); } catch (err) { toast(err.message, 'error'); }
      }) }, 'Crear el canal'));
    const field = (label, input, help) => h('div.field', h('label', { for: input.id }, label), input, help || null);
    return h('div.card.nt', head, noChannel, h('div.nt-two', field('Oposición', which, info), field('Convocatoria (opcional)', call)), field('Añadir a una persona', find), found, rows, foot, warn);
  };
})();
