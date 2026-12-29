/* Finanzas de ASTRIX: tarjeta del Centro de mando. Se apunta a mano lo que paga cada persona y lo que cuesta el bot. */
(() => {
  'use strict';
  window.AstrixDinero = function dinero(ctx) {
    const { h, api, toast, modal, busy, tile } = ctx;
    const en = () => window.astrixI18n?.lang === 'en';
    const loc = () => (en() ? 'en-GB' : 'es-ES');
    const eur = (c) => new Intl.NumberFormat(loc(), { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0, useGrouping: 'always' }).format(c / 100);
    const day = (t) => new Date(`${t}T12:00:00Z`).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const money = (c, cls = '') => h(`b${cls}`, { translate: 'no' }, eur(c));
    const box = h('section.din', h('div.card', h('div.loader', h('div.spinner'), 'Cargando…')));
    let d; let tab = 'all'; let open = false;

    async function load() {
      try { d = await api('GET', '/creator/money'); draw(); } catch (e) {
        box.replaceChildren(h('div.card', h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div.grow', h('b', 'No se ha podido cargar el dinero'), h('p', e.message)), h('button.btn.small', { type: 'button', onclick: load }, 'Probar otra vez'))));
      }
    }

    /** Ventana para apuntar o corregir. `kind`: in (me han pagado) | out (gasto). */
    async function edit(kind, x) {
      const inn = kind === 'in';
      const names = h('datalist', { id: 'din-names' }, [...new Set(d.rows.filter((r) => r.kind === kind).map((r) => r.who))].map((v) => h('option', { value: v })));
      const who = h('input.input', { id: 'din-who', maxlength: 60, list: 'din-names', autocomplete: 'off', value: x?.who || '', placeholder: inn ? 'Ej: el nombre de la persona' : 'Ej: Wispbyte, dominio…' });
      const amount = h('input.input', { id: 'din-amount', inputmode: 'decimal', autocomplete: 'off', maxlength: 14, value: x ? (x.cents / 100).toFixed(2).replace('.', ',') : '', placeholder: '20,00' });
      const date = h('input.input', { id: 'din-date', type: 'date', value: x?.date || d.today });
      const note = h('input.input', { id: 'din-note', maxlength: 120, autocomplete: 'off', value: x?.note || '', placeholder: inn ? 'Ej: Premium de un mes' : 'Ej: plan de 8 GB' });
      const every = h('select.input', { id: 'din-every' }, [['', 'Una vez'], ['month', 'Cada mes'], ['year', 'Cada año']].map(([v, t]) => h('option', { value: v, selected: (x?.every || '') === v ? 'selected' : null }, t)));
      const end = h('input.input', { id: 'din-end', type: 'date', value: x?.end || '' });
      const field = (label, input, help) => h('div.field', h('label', { for: input.id }, label), input, help ? h('div.help', help) : null);
      const endField = field('Último día (opcional)', end, 'Ponlo cuando dejes de pagarlo. Vacío: sigue contando.');
      const sync = () => { endField.hidden = !every.value; };
      every.addEventListener('change', sync); sync();
      const ok = await modal(x ? 'Corregir el apunte' : inn ? 'Me han pagado' : 'He gastado', h('div.mc-form', names,
        field(inn ? '¿Quién te ha pagado?' : '¿En qué?', who),
        h('div.mc-two', field('Cantidad (€)', amount), field(inn ? 'Qué día' : 'Desde qué día', date)),
        inn ? null : field('Se repite', every, 'Si se repite, se va sumando solo cada vez que toca.'), inn ? null : endField,
        field('Nota (opcional)', note)), {
        okText: 'Guardar',
        onOk: async () => { d = await api('POST', '/creator/money', { id: x?.id, kind, who: who.value, amount: amount.value, date: date.value, note: note.value, every: inn ? '' : every.value, end: every.value ? end.value : '' }); },
      });
      if (ok) { toast('Apuntado', 'ok'); draw(); }
    }
    async function drop(x) {
      const ok = await modal('¿Borrar este apunte?', h('p', h('span', { translate: 'no' }, `${x.who} · ${eur(x.cents)} · ${day(x.date)}`)), { okText: 'Borrar', danger: true, onOk: async () => { d = await api('DELETE', `/creator/money/${x.id}`); } });
      if (ok) { toast('Borrado', 'ok'); draw(); }
    }

    function chart() {
      const { keys, in: up, out: down } = d.months; const top = Math.max(...up, ...down, 1);
      const name = (k) => new Date(`${k}-15T12:00:00Z`).toLocaleDateString(loc(), { month: 'short', timeZone: 'UTC' }).replace('.', '');
      const bar = (cls, v) => h(`i.${cls}`, { style: `height:${v ? Math.max(3, (v / top) * 100) : 0}%` });
      return h('div.card.din-half', h('div.card-head', tile('📊', 'Comunidad', 'sm'), h('div.grow', h('h3', 'Mes a mes'), h('p', 'Los últimos 6 meses'))),
        h('ul.din-keys', h('li', h('i.in'), 'Me han pagado'), h('li', h('i.out'), 'He gastado')),
        h('div.din-bars', { role: 'img', 'aria-label': 'Dinero que ha entrado y salido cada mes' }, keys.map((k, i) => h('div.din-col', { tabindex: 0 },
          h('div.din-tip', h('b', { translate: 'no' }, name(k)), h('span', h('i.in'), money(up[i])), h('span', h('i.out'), money(down[i]))),
          h('div.din-pair', bar('in', up[i]), bar('out', down[i])), h('small', { translate: 'no' }, name(k))))),
        h('details.gx-data', h('summary', 'Ver los datos'), h('div.gx-scroll', h('table', h('thead', h('tr', ['Mes', 'Me han pagado', 'He gastado'].map((t) => h('th', t)))),
          h('tbody', keys.map((k, i) => h('tr', h('td', { translate: 'no' }, name(k)), h('td', { translate: 'no' }, eur(up[i])), h('td', { translate: 'no' }, eur(down[i])))))))));
    }
    function peopleCard() {
      const top = d.people[0]?.total || 1;
      return h('div.card.din-half', h('div.card-head', tile('👥', 'Comunidad', 'sm'), h('div.grow', h('h3', 'Quién ha pagado'), h('p', 'El total de cada persona'))),
        d.people.length ? h('ul.din-people', d.people.map((p) => h('li', h('div', h('span', { translate: 'no' }, p.name), money(p.total)), h('i', { style: `width:${Math.max(2, (p.total / top) * 100)}%` }),
          h('small', p.times === 1 ? '1 pago' : `${p.times} pagos`, ' · ', h('span', { translate: 'no' }, day(p.last))))))
          : h('p.gx-empty', 'Todavía nadie. Pulsa «Me han pagado» para apuntar el primero.'));
    }
    function listCard() {
      const rows = d.rows.filter((x) => tab === 'all' || x.kind === tab); const show = open ? rows : rows.slice(0, 8);
      const every = { month: 'Cada mes', year: 'Cada año' };
      const seg = h('div.din-tabs', { role: 'group', 'aria-label': 'Qué apuntes se ven' }, [['all', 'Todo'], ['in', 'Me han pagado'], ['out', 'Gastos']].map(([k, t]) => h(`button.mc-chip${tab === k ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; open = false; draw(); } }, t)));
      return h('div.card.din-full', h('div.card-head', tile('🧾', 'Comunidad', 'sm'), h('div.grow', h('h3', 'Apuntes'), h('p', 'Lo que has ido apuntando, lo último arriba')), seg),
        show.length ? h('ul.din-list', show.map((x) => h('li', h(`span.din-dot.${x.kind}`, window.AstrixIcon(x.kind === 'in' ? 'plus' : 'minus')),
          h('div.mc-who', h('b', { translate: 'no' }, x.who), h('small', h('span', { translate: 'no' }, day(x.date)), x.note ? h('span', { translate: 'no' }, ` · ${x.note}`) : null)),
          x.soon ? h('span.mc-tag', 'Previsto') : x.ended ? h('span.din-tag', 'Terminado') : null, x.every ? h('span.din-tag', every[x.every]) : null,
          h('div.din-n', h(`b.${x.kind}`, { translate: 'no' }, `${x.kind === 'in' ? '+' : '−'}${eur(x.cents)}`), x.every && x.times > 1 ? h('small', `${x.times} veces: ${eur(x.total)}`) : null),
          h('div.din-acts', h('button.btn.small.ghost', { type: 'button', 'aria-label': 'Corregir', title: 'Corregir', onclick: () => edit(x.kind, x) }, window.AstrixIcon('pencil')), h('button.btn.small.ghost', { type: 'button', 'aria-label': 'Borrar', title: 'Borrar', onclick: () => drop(x) }, window.AstrixIcon('trash'))))))
          : h('p.gx-empty', 'No hay nada apuntado.'),
        rows.length > show.length ? h('button.btn.small', { type: 'button', onclick: () => { open = true; draw(); } }, `Ver los ${rows.length}`) : null);
    }
    function draw() {
      const over = d.left;
      const fact = (t, c, sub) => h('div.din-fact', h('span', t), money(c), sub ? h('small', sub) : null);
      box.replaceChildren(
        h(`div.card.din-top${over < 0 ? '.bad' : ''}`,
          h('div.din-head', h('div', h('small.eyebrow', 'Solo tú'), h('h3', 'Dinero de ASTRIX')),
            h('div.din-btns', h('button.btn.primary', { type: 'button', onclick: () => edit('in') }, '➕ Me han pagado'), h('button.btn', { type: 'button', onclick: () => edit('out') }, window.AstrixIcon('minus'), 'He gastado'))),
          h('div.din-sum', h('div.din-left', h('span', !d.rows.length ? 'Te sobra' : over > 0 ? 'Te sobra' : over < 0 ? 'Te falta' : 'Estás en paz'), money(Math.abs(over)),
            h('p', !d.rows.length ? 'Apunta quién te paga y lo que gastas, y aquí sale lo que te queda.' : over < 0 ? 'Has gastado más de lo que te han pagado.' : d.lasts === null ? 'Lo que te han pagado menos lo que has gastado.' : d.lasts < 1 ? 'No llega para pagar un mes de gastos fijos.' : d.lasts === 1 ? 'Te llega para 1 mes de gastos fijos.' : `Te llega para ${d.lasts} meses de gastos fijos.`)),
          fact('Te han pagado', d.got, d.soon.in ? `+${eur(d.soon.in)} previsto` : null), fact('Has gastado', d.spent, d.soon.out ? `+${eur(d.soon.out)} previsto` : null), fact('Gasto fijo al mes', d.fixed, 'Lo que se repite'))),
        chart(), peopleCard(), listCard());
    }
    load();
    return box;
  };
})();
