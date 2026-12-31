/* Emojis de rol: la lista de roles del servidor, del más alto al más bajo, con su emoji, su color y cómo queda el nombre. */
(() => {
  'use strict';
  const EMOJIS = '👑 💎 ⭐ 🌟 🔱 ⚜️ 🏆 🥇 🎖️ 🏅 🛡️ ⚔️ 🔰 ⚖️ 🏛️ 📜 🔨 🛠️ 🔧 ⚙️ 💻 🤖 🎨 📷 🎥 🎙️ 📢 📰 📝 📚 🎓 🧑‍🏫 👮 🚓 🚔 🕵️ 🚨 🪖 🚑 🩺 💉 🚒 🧯 🚁 ⛵ 🚕 🚚 🏎️ 🔫 💀 🕶️ 🐍 🐺 🦁 🦅 🐉 🔥 ⚡ ❄️ 🌙 ☀️ 🌈 🍀 🌹 💼 💰 💵 🏦 🏢 🏠 🍔 ☕ 🎮 🎲 🎧 🎵 🎉 🎁 🚀 ✨ 💜 💙 💚 💛 🧡 ❤️ 🤝 👤 👥 🙋 🌱 🆕 ✅ 🔒 🚫 ⛔ 🎭 🎪'.split(' ');
  // Para rellenar solo: la primera palabra que encaje con el nombre del rol
  const GUESS = [
    [/sub ?jefe|vice|\bco[ -]?(owner|due|fund|found)|direc/, '💎'], [/duen|owner|fundador|founder|\bceo\b|creador|propiet/, '👑'], [/jefe|jefatura|lider|leader|comisari|inspector/, '⭐'],
    [/admin/, '🔱'], [/head|encargad|manager|gerente|coordin|responsab|superv/, '🌟'], [/moder|\bmod\b/, '🛡️'], [/helper|ayudant|soporte|support/, '🙋'], [/staff|equipo/, '⚔️'],
    [/develop|\bdev\b|program|script|tecnic/, '💻'], [/disen|design|graf/, '🎨'], [/\bbots?\b/, '🤖'], [/opositor|academia|alumn|estudia|cadete/, '🎓'],
    [/guardia civil|\bgc\b/, '🚔'], [/geo|swat|\bgei\b|\buei\b|militar|ejercit|legion/, '🪖'], [/detective|investig|secreta/, '🕵️'], [/polic|mosso|\bcnp\b|sheriff|\blspd\b|agente/, '👮'],
    [/summa|samur|\bsem\b|medic|sanitar|ambulanc|hospital|\bems\b|\blsfd\b|enfermer/, '🚑'], [/bomber|fire/, '🚒'], [/juez|jueza|fiscal|abogad|justicia|judicial/, '⚖️'], [/alcald|gobier|president|ministr|politic|ayuntam/, '🏛️'],
    [/mafia|cartel|banda|gang|ilegal|crimin|sicari/, '🔫'], [/taxi/, '🚕'], [/mecanic|taller|grua/, '🔧'], [/transport|camion|repart/, '🚚'], [/periodis|prensa|news|noticia/, '📰'], [/empres|negocio|corpora/, '💼'], [/banc|econom/, '🏦'],
    [/streamer|youtub|tiktok|creator|contenido/, '🎥'], [/booster|boost/, '🚀'], [/donad|donor|\bvip\b|premium/, '💎'], [/sancion|castig|mute|aislad|suspend/, '⛔'], [/partner|alianza|aliad/, '🤝'],
    [/evento/, '🎉'], [/veteran|antigu/, '🎖️'], [/no verific|sin verific|unverif/, '🔒'], [/verific|verified/, '✅'], [/ciudadan|civil|miembr|member|comunidad|usuari|vecin/, '👤'], [/nuev|novat/, '🌱'],
  ];
  const ONE = /(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*)/u;
  const plain = (t) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function guess(name) {
    const own = ONE.exec(name);
    if (own) return own[0];
    const t = plain(name);
    if (!/[a-z]{2}/.test(t) || /^[^a-z0-9]{2,}.*[^a-z0-9]{2,}$/.test(t)) return ''; // los que solo hacen de separador
    return GUESS.find(([re]) => re.test(t))?.[1] || '';
  }
  const SHOW = { bar: (e, n) => `${e} | ${n}`, dot: (e, n) => `${e}・${n}`, brackets: (e, n) => `[${e}] ${n}`, space: (e, n) => `${e} ${n}` };

  window.AstrixRoleNames = function roleNames(ctx) {
    const { h, toast, G, draft, onChange } = ctx;
    const roles = G.roles.filter((r) => !r.managed);
    const cfg = new Map((draft.roles || []).map((r) => [r.role, { emoji: r.emoji || '', color: r.color || '' }]));
    const get = (id) => cfg.get(id) || { emoji: '', color: '' };
    const save = () => {
      draft.roles = roles.filter((r) => get(r.id).emoji || get(r.id).color).map((r) => ({ role: r.id, emoji: get(r.id).emoji, color: get(r.id).color }));
      onChange();
    };
    if (!roles.length) return h('p.help', 'Este servidor todavía no tiene roles.');
    const rows = h('div.rn-rows'); const count = h('span.muted'); const all = [];
    let open = null;
    const close = () => { open?.remove(); open = null; };

    for (const r of roles) {
      const now = () => ({ e: get(r.id).emoji, c: get(r.id).color || (r.color && r.color !== '#000000' ? r.color : '') });
      const set = (k, v) => { cfg.set(r.id, { ...get(r.id), [k]: v }); paint(); save(); };
      const face = h('button.rn-emoji', { type: 'button', translate: 'no', 'aria-label': `Emoji de ${r.name}` });
      const native = h('input', { type: 'color', 'aria-label': `Color de ${r.name}`, disabled: !r.assignable });
      const sw = h('label.rn-color', { title: r.assignable ? 'Cambiar el color' : 'Este rol está por encima de ASTRIX' }, native);
      const name = h('b', { translate: 'no' }, r.name); const as = h('span.rn-as', { translate: 'no' });
      native.addEventListener('change', () => set('color', native.value.toUpperCase()));
      native.addEventListener('input', () => { sw.style.background = native.value; as.style.color = native.value; });
      const row = h('div.rn-row', face, h('div.rn-name', name, r.assignable ? null : h('small', 'Por encima de ASTRIX: a quien lo tenga no se le puede cambiar el apodo')), as, sw);
      const paint = () => {
        const { e, c } = now();
        face.textContent = e || '+'; face.classList.toggle('on', !!e);
        as.textContent = e ? SHOW[draft.style || 'bar'](e, 'Marc') : 'Marc'; as.style.color = c || ''; as.classList.toggle('off', !e);
        sw.style.background = c || '#99AAB5'; native.value = (c || '#99AAB5').toLowerCase();
        count.textContent = `${roles.filter((x) => get(x.id).emoji).length} de ${roles.length} con emoji`;
      };
      face.addEventListener('click', () => {
        const mine = open?.dataset.role === r.id; close();
        if (mine) return;
        const input = h('input.input', { type: 'text', maxlength: 16, value: get(r.id).emoji, placeholder: 'O pega aquí otro emoji', 'aria-label': 'Otro emoji' });
        const pick = (e) => { set('emoji', e); close(); face.focus(); };
        input.addEventListener('change', () => {
          const v = input.value.trim(); const m = ONE.exec(v);
          if (v && (!m || v.includes('<') || m[0] !== v)) { toast('Pega un solo emoji normal. Los propios del servidor no se ven en los apodos.', 'error'); return; }
          pick(v);
        });
        open = h('div.rn-pick', { 'data-role': r.id }, h('div.rn-grid', { translate: 'no' }, EMOJIS.map((e) => h('button', { type: 'button', 'aria-label': e, onclick: () => pick(e) }, e))),
          h('div.rn-pick-foot', input, h('button.btn.small.ghost', { type: 'button', onclick: () => pick('') }, 'Sin emoji')));
        row.after(open);
      });
      paint(); all.push({ r, row, paint }); rows.append(row);
    }

    const find = h('input.input', { type: 'search', placeholder: 'Buscar rol…', 'aria-label': 'Buscar rol', oninput: () => { close(); const q = plain(find.value.trim()); for (const x of all) x.row.hidden = !!q && !plain(x.r.name).includes(q); } });
    const fill = h('button.btn.small.primary', { type: 'button', onclick: () => {
      close(); let n = 0;
      for (const x of all) if (!get(x.r.id).emoji) { const e = guess(x.r.name); if (e) { cfg.set(x.r.id, { ...get(x.r.id), emoji: e }); n++; x.paint(); } }
      save(); toast(n ? `${n} emojis puestos. Cámbialos si quieres y guarda.` : 'No he encontrado más emojis que poner. Elige los que falten.');
    } }, 'Rellenar solo');
    const clear = h('button.btn.small.ghost', { type: 'button', onclick: () => { close(); for (const x of all) { cfg.set(x.r.id, { ...get(x.r.id), emoji: '' }); x.paint(); } save(); } }, 'Quitar todos');
    return h('div.rn',
      h('div.rn-head', find, count, fill, clear), rows,
      h('p.help', 'Discord no deja que ningún bot cambie el apodo del dueño del servidor. El color del nombre es el del rol más alto que tenga color.'));
  };
  window.AstrixRoleNames.guess = guess;
})();
