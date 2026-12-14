/* Panel web de Castelldefels RP · sin dependencias */
(() => {
  'use strict';

  // ───────────────────────── Utilidades ─────────────────────────
  const $app = document.getElementById('app');
  const $toasts = document.getElementById('toasts');

  /** Crea un elemento: h('div.clase#id', { attrs }, ...hijos) */
  function h(tag, attrs, ...children) {
    const [, name = 'div', rest = ''] = tag.match(/^([a-z0-9]*)(.*)$/i);
    const el = document.createElement(name || 'div');
    for (const part of rest.match(/[.#][^.#]+/g) || []) {
      if (part[0] === '.') el.classList.add(part.slice(1));
      else el.id = part.slice(1);
    }
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
      children.unshift(attrs);
      attrs = null;
    }
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className += ` ${v}`;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    append(el, children);
    return el;
  }
  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmtDate = (ms) => (ms ? new Date(ms).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  const fmtNum = (n) => Number(n || 0).toLocaleString('es-ES');

  function toast(msg, type = 'ok') {
    const t = h(`div.toast${type === 'error' ? '.error' : ''}`, msg);
    $toasts.append(t);
    setTimeout(() => t.remove(), type === 'error' ? 6000 : 3500);
  }

  async function api(method, url, body) {
    const res = await fetch(`/api${url}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'castell-panel', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch { /* vacío */ }
    if (!res.ok) {
      const err = new Error(data.error || `Error ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function modal(title, bodyNodes, { okText = 'Aceptar', danger = false, onOk } = {}) {
    return new Promise((resolve) => {
      const close = (v) => { bg.remove(); resolve(v); };
      const ok = h(`button.btn${danger ? '.danger' : '.primary'}`, okText);
      ok.addEventListener('click', async () => {
        ok.disabled = true;
        try {
          if (onOk) await onOk();
          close(true);
        } catch (e) {
          toast(e.message, 'error');
          ok.disabled = false;
        }
      });
      const bg = h('div.modal-bg', h('div.modal', h('h3', title), bodyNodes, h('div.btns', h('button.btn.ghost', { onclick: () => close(false) }, 'Cancelar'), ok)));
      bg.addEventListener('click', (e) => { if (e.target === bg) close(false); });
      document.body.append(bg);
    });
  }

  function guildIcon(g, cls = '') {
    const box = h(`div.guild-icon${cls}`);
    const src = g.icon && !String(g.icon).startsWith('http') ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : g.icon;
    if (src) box.append(h('img', { src, alt: '' }));
    else box.textContent = g.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
    return box;
  }
  const userAvatar = (u) => (u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : 'https://cdn.discordapp.com/embed/avatars/0.png');

  // ───────────────────────── Estado ─────────────────────────
  const state = {
    me: null,
    guild: null, // datos de /guilds/:id
    page: 'overview',
    draft: null, // copia editable del módulo actual
    dirty: false,
  };

  // ───────────────────────── Router ─────────────────────────
  window.addEventListener('hashchange', () => route());
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  function go(hash) {
    if (state.dirty && !confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return;
    state.dirty = false;
    location.hash = hash;
  }

  async function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    if (!state.me) {
      try {
        state.me = await api('GET', '/me');
      } catch (e) {
        if (e.status === 401) return renderLanding();
        return renderError(e.message);
      }
    }
    if (parts[0] === 'g' && parts[1]) {
      if (!state.guild || state.guild.guild.id !== parts[1]) {
        $app.replaceChildren(h('div.loader', h('div.spinner'), 'Cargando servidor…'));
        try {
          state.guild = await api('GET', `/guilds/${parts[1]}`);
        } catch (e) {
          toast(e.message, 'error');
          state.guild = null;
          location.hash = '#/';
          return null;
        }
      }
      state.page = parts[2] || 'overview';
      return renderGuild();
    }
    state.guild = null;
    return renderServers();
  }

  // ───────────────────────── Landing ─────────────────────────
  const FEATURES = [
    ['👋', 'Bienvenidas', 'Mensajes e imágenes de entrada y salida'],
    ['🛡️', 'Verificación', 'Captcha con imagen y antibots'],
    ['⚖️', 'Sanciones', 'Normales, administrativas, bans y blacklist'],
    ['🎫', 'Tickets', 'Categorías, prioridad y reclamos (Fundación privada)'],
    ['🪪', 'DNI y carnets', 'Documentos con el diseño de la PDA'],
    ['💰', 'Economía', 'Trabajos, sueldos, tienda y banco'],
    ['🖥️', 'Servidor', 'Votación de apertura, abierto y cerrado'],
    ['👥', 'Staff', 'Equipos, ascensos, valoraciones e inactividad'],
  ];

  function logo(cls = '.logo') {
    const box = h(`div${cls}`, '🏰');
    const img = new Image();
    img.onload = () => box.replaceChildren(img);
    img.src = '/logo.png';
    img.alt = '';
    return box;
  }

  function renderLanding() {
    const err = new URLSearchParams(location.search).get('error');
    const errors = { state: 'La sesión de inicio caducó. Vuelve a intentarlo.', oauth: 'Discord no ha aceptado el inicio de sesión. Revisa CLIENT_SECRET y la URL de redirección.', session: 'No se pudo crear la sesión.' };
    $app.replaceChildren(h('div.landing', h('div.hero',
      logo(),
      h('h1', 'Panel de ', h('span', 'Castelldefels RP')),
      h('p.sub', 'Configura todo el bot desde aquí: bienvenidas, verificación, sanciones, tickets, documentos, economía, eventos y mucho más.'),
      err ? h('div.alert', errors[err] || 'Ha ocurrido un error al iniciar sesión.') : null,
      h('div.cta',
        h('a.btn.discord.big', { href: '/login' }, '🔐 Iniciar sesión con Discord'),
        h('a.btn.big', { href: '/invite' }, '➕ Añadir el bot a Discord')),
      h('div.features', FEATURES.map(([e, t, d]) => h('div.feature', h('b', `${e} ${t}`), h('span', d)))),
    )));
  }

  function renderError(msg) {
    $app.replaceChildren(h('div.landing', h('div.hero', h('div.alert', msg), h('a.btn', { href: '/' }, 'Reintentar'))));
  }

  function topbar(extra) {
    const u = state.me.user;
    return h('div.topbar',
      extra,
      h('div.brand', { onclick: () => go('#/') }, logo('.brand-logo'), 'Castelldefels RP'),
      h('div.spacer'),
      h('div.user', h('img.avatar', { src: userAvatar(u), alt: '' }), h('span.uname', u.globalName || u.username), h('a.btn.small.ghost', { href: '/logout' }, 'Salir')));
  }

  // ───────────────────────── Servidores ─────────────────────────
  function renderServers() {
    const { guilds } = state.me;
    const cards = guilds.map((g) => h('div.guild-card',
      guildIcon(g),
      h('div.name', g.name),
      h('div.meta', g.botIn ? `${fmtNum(g.members)} miembros` : 'El bot no está en este servidor'),
      g.botIn
        ? h('button.btn.primary.small', { onclick: () => go(`#/g/${g.id}`) }, '⚙️ Configurar')
        : h('a.btn.small', { href: `/invite?guild=${g.id}` }, '➕ Invitar bot')));
    $app.replaceChildren(topbar(), h('div.container',
      h('h1.page-title', 'Elige un servidor'),
      h('p.page-sub', 'Aparecen los servidores donde tienes permiso de Administrar servidor (o un rol de panel configurado).'),
      guilds.length ? h('div.guilds', cards) : h('div.card.empty-state', h('div.big', '🤷'), h('p', 'No tienes servidores que puedas gestionar.'), h('a.btn.primary', { href: '/invite' }, 'Añadir el bot a un servidor')),
    ));
  }

  // ───────────────────────── Panel del servidor ─────────────────────────
  const DATA_PAGES = [
    { key: 'd-sanctions', icon: '📋', name: 'Historial de sanciones' },
    { key: 'd-blacklist', icon: '🚫', name: 'Blacklist' },
    { key: 'd-tickets', icon: '🎫', name: 'Tickets' },
    { key: 'd-documents', icon: '🪪', name: 'Documentos' },
    { key: 'd-economy', icon: '💰', name: 'Economía' },
    { key: 'd-ratings', icon: '⭐', name: 'Valoraciones' },
    { key: 'd-promotions', icon: '📈', name: 'Ascensos / descensos' },
    { key: 'd-inactivity', icon: '💤', name: 'Inactividades' },
    { key: 'd-giveaways', icon: '🎉', name: 'Sorteos' },
    { key: 'd-donors', icon: '💎', name: 'Donadores' },
    { key: 'd-requests', icon: '🎨', name: 'Accesorios y texturas' },
    { key: 'd-roleRequests', icon: '🎭', name: 'Solicitudes de rol' },
  ];

  function renderGuild() {
    const G = state.guild;
    const groups = [];
    for (const m of G.schema) {
      let grp = groups.find((x) => x.name === m.group);
      if (!grp) groups.push(grp = { name: m.group, items: [] });
      grp.items.push(m);
    }
    const link = (key, icon, name, enabled) => h(`a.side-link${state.page === key ? '.active' : ''}`, {
      onclick: () => { sidebar.classList.remove('open'); go(`#/g/${G.guild.id}/${key}`); },
    }, h('span.ico', icon), name, enabled === undefined ? null : h(`span.dot${enabled ? '.on' : ''}`, { title: enabled ? 'Activado' : 'Desactivado' }));

    const sidebar = h('aside.sidebar',
      h('div.side-guild', guildIcon({ id: G.guild.id, name: G.guild.name, icon: G.guild.icon }), h('div', h('b', G.guild.name), h('small', `${fmtNum(G.guild.members)} miembros`))),
      link('overview', '🏠', 'Resumen'),
      groups.map((grp) => [h('div.side-group', grp.name), grp.items.map((m) => link(m.key, m.icon, m.name, 'enabled' in G.config[m.key] ? G.config[m.key].enabled : undefined))]),
      h('div.side-group', 'Registros y datos'),
      DATA_PAGES.map((p) => link(p.key, p.icon, p.name)),
      h('div.side-group', 'Otros'),
      h('a.side-link', { onclick: () => go('#/') }, h('span.ico', '🔁'), 'Cambiar de servidor'));

    const main = h('main.main');
    $app.replaceChildren(
      topbar(h('button.btn.small.menu-toggle', { onclick: () => sidebar.classList.toggle('open') }, '☰')),
      h('div.layout', sidebar, main));

    removeSavebar();
    if (state.page === 'overview') return renderOverview(main);
    if (state.page.startsWith('d-')) return renderData(main, state.page.slice(2));
    const mod = G.schema.find((m) => m.key === state.page);
    if (!mod) return renderOverview(main);
    return renderModule(main, mod);
  }

  // ───────── Resumen ─────────
  async function renderOverview(main) {
    const G = state.guild;
    const warnings = [];
    if (!G.bot.permissions.admin) {
      if (!G.bot.permissions.manageRoles) warnings.push('El bot no tiene el permiso «Gestionar roles»: no podrá dar roles (verificación, sanciones, ascensos…).');
      if (!G.bot.permissions.manageChannels) warnings.push('El bot no tiene el permiso «Gestionar canales»: no podrá crear tickets.');
    }
    append(main, [
      h('div.mod-head', h('div.big-ico', '🏠'), h('div', h('h2', `Hola, ${state.me.user.globalName || state.me.user.username} 👋`), h('p', `Estás gestionando ${G.guild.name}. El rol más alto del bot es «${G.bot.highestRole}»: los roles que tenga que dar deben estar por debajo.`))),
      warnings.map((w) => h('div.alert.warn', `⚠️ ${w}`)),
    ]);
    const statsBox = h('div.stats', h('div.loader', h('div.spinner')));
    main.append(statsBox);
    try {
      const s = await api('GET', `/guilds/${G.guild.id}/data/stats`);
      const stat = (e, n, l) => h('div.stat', h('span.e', e), h('div.n', n), h('div.l', l));
      statsBox.replaceChildren(
        stat('👥', fmtNum(s.members), 'Miembros'),
        stat('🎫', fmtNum(s.ticketsOpen), `Tickets abiertos (${fmtNum(s.ticketsTotal)} en total)`),
        stat('⚖️', fmtNum(s.sanctionsActive), `Sanciones activas (${fmtNum(s.sanctionsTotal)} en total)`),
        stat('🚫', fmtNum(s.blacklist), 'En blacklist'),
        stat('🪪', fmtNum(s.dni), 'DNI expedidos'),
        stat('⭐', fmtNum(s.ratings), 'Valoraciones de staff'),
        stat('💎', fmtNum(s.donors), 'Donadores activos'),
        stat('🎨', fmtNum(s.pendingRequests), 'Solicitudes pendientes'),
        stat('💰', `${fmtNum(s.money)} ${s.currency}`, 'Dinero en circulación'));
    } catch (e) {
      statsBox.replaceChildren(h('div.alert', e.message));
    }
    const enabled = G.schema.filter((m) => G.config[m.key].enabled !== undefined);
    main.append(h('div.card',
      h('h3', '🧩 Módulos'),
      h('div.stats', enabled.map((m) => h('a.stat', { style: 'cursor:pointer', onclick: () => go(`#/g/${G.guild.id}/${m.key}`) },
        h('span.e', m.icon), h('div.l', m.group), h('b', m.name), h('div', G.config[m.key].enabled ? h('span.badge.ok', 'Activado') : h('span.badge', 'Desactivado')))))),
    h('div.card',
      h('h3', '🚀 Primeros pasos'),
      h('ol',
        h('li', 'En ', h('b', 'General'), ' configura los roles de Fundación, administración y staff, y el canal de registros.'),
        h('li', 'Configura ', h('b', 'Verificación'), ' y ', h('b', 'Normativa'), ' y publica sus paneles con el botón de arriba a la derecha.'),
        h('li', 'Crea las categorías de ', h('b', 'Tickets'), ' (en Discord) y asígnalas, luego publica el panel.'),
        h('li', 'Revisa ', h('b', 'Sanciones'), ', ', h('b', 'Economía'), ' y ', h('b', 'Documentación'), ' para ajustar los tipos, sueldos y carnets.'),
        h('li', 'Pon el rol del bot arriba del todo en Ajustes del servidor → Roles.'))));
    return null;
  }

  // ───────── Módulo (formulario + vista previa) ─────────
  function renderModule(main, mod) {
    const G = state.guild;
    state.draft = clone(G.config[mod.key]);
    state.dirty = false;
    let preview = null;
    const update = () => {
      state.dirty = JSON.stringify(state.draft) !== JSON.stringify(G.config[mod.key]);
      savebar(mod);
      if (preview) renderPreview(preview, mod, state.draft);
    };

    const actions = (mod.actions || []).map((a) => h('button.btn.small', {
      onclick: async (e) => {
        if (state.dirty) {
          toast('Guarda los cambios antes de publicar.', 'error');
          return;
        }
        const b = e.currentTarget;
        b.disabled = true;
        try {
          const r = await api('POST', `/guilds/${G.guild.id}/actions/${a.id}`, {});
          toast(`✅ ${r.message || 'Hecho'}`);
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          b.disabled = false;
        }
      },
    }, a.label));

    const form = h('div.card');
    for (const f of mod.fields) {
      if (f.section) form.append(h('div.fieldset-title', f.section));
      form.append(renderField(f, state.draft, update, mod));
    }

    main.append(h('div.mod-head',
      h('div.big-ico', mod.icon),
      h('div', h('h2', mod.name), h('p', mod.description || '')),
      actions.length ? h('div.actions', actions) : null));

    if (mod.preview) {
      preview = h('div.dc');
      renderPreview(preview, mod, state.draft);
      main.append(h('div.grid2', form, h('div.sticky', h('div.card', h('h3', '👁️ Vista previa'), preview, h('p.preview-note', 'Aproximación de cómo se verá en Discord. Las variables se sustituyen por datos de ejemplo.')))));
    } else {
      main.append(form);
    }
  }

  // ───────── Campos ─────────
  function renderField(f, obj, onChange, mod) {
    const set = (v) => { obj[f.key] = v; onChange(); };
    const val = obj[f.key];
    const wrap = h('div.field');
    const add = (...xs) => append(wrap, xs);
    const label = h('label', f.label);
    const help = f.help ? h('div.help', f.help) : null;

    switch (f.type) {
      case 'boolean': {
        const input = h('input', { type: 'checkbox', checked: !!val, onchange: (e) => set(e.target.checked) });
        add(h('div.toggle-field', h('div', h('div.lbl', f.label), help), h('label.switch', input, h('span'))));
        return wrap;
      }
      case 'text': {
        const ta = h('textarea.input', { maxlength: f.max || 4000, class: (f.max || 0) > 3000 ? 'long' : '' });
        ta.value = val || '';
        const counter = h('div.counter');
        const upd = () => { counter.textContent = `${ta.value.length} / ${f.max || 4000}`; };
        ta.addEventListener('input', () => { upd(); set(ta.value); });
        upd();
        add(label, ta, counter, help, varChips(mod, ta));
        return wrap;
      }
      case 'string':
      case 'emoji':
      case 'slug': {
        const input = h('input.input', { type: 'text', maxlength: f.max || (f.type === 'emoji' ? 80 : 256), value: val ?? '', placeholder: f.type === 'emoji' ? '😀 o <:nombre:id>' : '' });
        input.addEventListener('input', () => set(f.type === 'slug' ? input.value.toLowerCase().replace(/[^a-z0-9_-]/g, '-') : input.value));
        if (f.type === 'slug') input.addEventListener('blur', () => { input.value = obj[f.key]; });
        add(label, input, help, f.type === 'string' ? varChips(mod, input) : null);
        return wrap;
      }
      case 'number': {
        const input = h('input.input', { type: 'number', value: val ?? 0, min: f.min, max: f.max, step: 'any' });
        input.addEventListener('input', () => { if (input.value !== '') set(Number(input.value)); });
        add(label, input, help);
        return wrap;
      }
      case 'color': {
        const text = h('input.input', { type: 'text', value: val || '#000000', maxlength: 7 });
        const picker = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(val) ? val : '#000000' });
        picker.addEventListener('input', () => { text.value = picker.value.toUpperCase(); set(text.value); });
        text.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(text.value)) { picker.value = text.value; set(text.value.toUpperCase()); } });
        add(label, h('div.color-wrap', picker, text), help);
        return wrap;
      }
      case 'url': {
        const input = h('input.input', { type: 'url', value: val || '', placeholder: 'https://…' });
        const img = h('img.img-preview.hidden', { alt: '' });
        const showImg = () => {
          const v = input.value.trim();
          if (/^https:\/\/.+/i.test(v) && !/\.pdf($|\?)/i.test(v)) { img.src = v; img.classList.remove('hidden'); } else img.classList.add('hidden');
        };
        img.addEventListener('error', () => img.classList.add('hidden'));
        input.addEventListener('input', () => { set(input.value.trim()); showImg(); });
        showImg();
        add(label, input, help, img);
        return wrap;
      }
      case 'select': {
        const sel = h('select.input', f.options.map((o) => h('option', { value: o.value }, o.label)));
        sel.value = val;
        sel.addEventListener('change', () => set(sel.value));
        add(label, sel, help);
        return wrap;
      }
      case 'channel':
      case 'category': {
        const sel = channelSelect(f.type === 'category' ? 'category' : 'text', val);
        sel.addEventListener('change', () => set(sel.value || null));
        add(label, sel, help);
        return wrap;
      }
      case 'role': {
        const sel = roleSelect(val, '— Ninguno —');
        sel.addEventListener('change', () => set(sel.value || null));
        add(label, sel, help);
        return wrap;
      }
      case 'roles':
      case 'channels':
        add(label, multiPicker(f.type, obj, f.key, onChange), help);
        return wrap;
      case 'tags':
        add(label, tagsEditor(f, obj, onChange), help);
        return wrap;
      case 'list':
        add(h('div.lbl', f.label), help, listEditor(f, obj, onChange, mod));
        return wrap;
      default:
        add(label, h('div.muted', `Tipo no soportado: ${f.type}`));
        return wrap;
    }
  }

  function varChips(mod, input) {
    if (!mod?.variables?.length) return null;
    return h('div.vars', mod.variables.map((v) => h('span.var', {
      title: 'Clic para insertar',
      onclick: () => {
        const s = input.selectionStart ?? input.value.length;
        input.value = input.value.slice(0, s) + v + input.value.slice(input.selectionEnd ?? s);
        input.focus();
        input.selectionStart = input.selectionEnd = s + v.length;
        input.dispatchEvent(new Event('input'));
      },
    }, v)));
  }

  function channelSelect(kind, value, placeholder = '— Ninguno —') {
    const G = state.guild;
    const sel = h('select.input', h('option', { value: '' }, placeholder));
    if (kind === 'category') {
      for (const c of G.channels.filter((x) => x.type === 'category')) sel.append(h('option', { value: c.id }, `📁 ${c.name}`));
    } else {
      let group = sel;
      for (const c of G.channels) {
        if (c.type === 'category') { group = h('optgroup', { label: c.name.toUpperCase() }); sel.append(group); } else group.append(h('option', { value: c.id }, `# ${c.name}`));
      }
    }
    if (value && !G.channels.some((c) => c.id === value)) sel.append(h('option', { value }, '⚠️ Canal eliminado o sin acceso'));
    sel.value = value || '';
    return sel;
  }

  function roleSelect(value, placeholder) {
    const G = state.guild;
    const sel = h('select.input', h('option', { value: '' }, placeholder),
      G.roles.filter((r) => !r.managed).map((r) => h('option', { value: r.id }, `${r.name}${r.assignable ? '' : ' (por encima del bot)'}`)));
    if (value && !G.roles.some((r) => r.id === value)) sel.append(h('option', { value }, '⚠️ Rol eliminado'));
    sel.value = value || '';
    return sel;
  }

  function multiPicker(type, obj, key, onChange) {
    const G = state.guild;
    const box = h('div');
    const draw = () => {
      const list = obj[key] || [];
      const chips = h('div.chips');
      if (!list.length) chips.append(h('span.empty', 'Ninguno seleccionado'));
      for (const id of list) {
        const item = type === 'roles' ? G.roles.find((r) => r.id === id) : G.channels.find((c) => c.id === id);
        const name = item ? (type === 'roles' ? item.name : `# ${item.name}`) : '⚠️ eliminado';
        chips.append(h('span.chip',
          type === 'roles' ? h('span.swatch', { style: `background:${item?.color && item.color !== '#000000' ? item.color : '#99aab5'}` }) : null,
          name,
          h('button', { type: 'button', title: 'Quitar', onclick: () => { obj[key] = list.filter((x) => x !== id); onChange(); draw(); } }, '✕')));
      }
      const sel = type === 'roles' ? roleSelect('', '➕ Añadir rol…') : channelSelect('text', '', '➕ Añadir canal…');
      for (const o of [...sel.querySelectorAll('option')]) if (list.includes(o.value)) o.remove();
      sel.addEventListener('change', () => {
        if (sel.value) { obj[key] = [...list, sel.value]; onChange(); draw(); }
      });
      box.replaceChildren(chips, sel);
    };
    draw();
    return box;
  }

  function tagsEditor(f, obj, onChange) {
    const box = h('div');
    const draw = () => {
      const list = obj[f.key] || [];
      const chips = h('div.chips');
      if (!list.length) chips.append(h('span.empty', 'Vacío'));
      list.forEach((t, i) => chips.append(h('span.chip', f.optionsFrom === 'commands' ? `/${t}` : t,
        h('button', { type: 'button', onclick: () => { obj[f.key] = list.filter((_, j) => j !== i); onChange(); draw(); } }, '✕'))));
      let adder;
      if (f.optionsFrom === 'commands') {
        adder = h('select.input', h('option', { value: '' }, '➕ Añadir comando…'), state.guild.commands.filter((c) => !list.includes(c)).map((c) => h('option', { value: c }, `/${c}`)));
        adder.addEventListener('change', () => { if (adder.value) { obj[f.key] = [...list, adder.value]; onChange(); draw(); } });
      } else {
        const input = h('input.input', { type: 'text', placeholder: 'Escribe y pulsa Enter para añadir', maxlength: 100 });
        const add = () => {
          const v = input.value.trim();
          if (v && !list.includes(v)) { obj[f.key] = [...list, v]; onChange(); draw(); }
          input.value = '';
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } });
        adder = h('div.row', h('div.grow', input), h('button.btn.small', { type: 'button', onclick: add }, 'Añadir'));
      }
      box.replaceChildren(chips, adder);
    };
    draw();
    return box;
  }

  function listEditor(f, obj, onChange, mod) {
    const box = h('div');
    const open = new Set();
    const draw = () => {
      const list = obj[f.key] || (obj[f.key] = []);
      box.replaceChildren();
      list.forEach((item, i) => {
        const title = () => `${item.emoji ? `${item.emoji} ` : ''}${item[f.itemLabel] || item.name || item.key || `Elemento ${i + 1}`}`;
        const titleEl = h('b', title());
        const body = h('div.body');
        for (const sf of f.itemFields) body.append(renderField(sf, item, () => { titleEl.textContent = title(); onChange(); }, mod));
        const move = (d) => {
          const j = i + d;
          if (j < 0 || j >= list.length) return;
          [list[i], list[j]] = [list[j], list[i]];
          onChange();
          draw();
        };
        const el = h(`div.list-item${open.has(item) ? '.open' : ''}`,
          h('header', {
            onclick: (e) => {
              if (e.target.closest('button')) return;
              el.classList.toggle('open');
              if (el.classList.contains('open')) open.add(item); else open.delete(item);
            },
          },
          h('span.arrow', '▶'), titleEl,
          h('button.icon-btn', { type: 'button', title: 'Subir', onclick: () => move(-1) }, '↑'),
          h('button.icon-btn', { type: 'button', title: 'Bajar', onclick: () => move(1) }, '↓'),
          h('button.icon-btn.del', {
            type: 'button',
            title: 'Eliminar',
            onclick: () => {
              if (!confirm(`¿Eliminar «${title()}»?`)) return;
              list.splice(i, 1);
              onChange();
              draw();
            },
          }, '🗑')),
          body);
        box.append(el);
      });
      if (!list.length) box.append(h('div.empty-state', 'No hay elementos todavía.'));
      if (list.length < (f.max || 50)) {
        box.append(h('button.btn.small', {
          type: 'button',
          onclick: () => {
            const item = {};
            for (const sf of f.itemFields) item[sf.key] = clone(sf.default ?? null);
            if ('key' in item) {
              let n = list.length + 1;
              while (list.some((x) => x.key === `nuevo-${n}`)) n++;
              item.key = `nuevo-${n}`;
            }
            list.push(item);
            open.add(item);
            onChange();
            draw();
          },
        }, `➕ Añadir ${f.itemName || 'elemento'}`));
      }
    };
    draw();
    return box;
  }

  // ───────── Barra de guardado ─────────
  let $savebar = null;
  function removeSavebar() {
    $savebar?.remove();
    $savebar = null;
  }
  function savebar(mod) {
    const G = state.guild;
    if (!$savebar) {
      const saveBtn = h('button.btn.primary.small', 'Guardar cambios');
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try {
          const r = await api('PUT', `/guilds/${G.guild.id}/config/${mod.key}`, state.draft);
          G.config[mod.key] = r.config;
          state.dirty = false;
          toast('💾 Cambios guardados');
          renderGuild();
        } catch (e) {
          toast(e.message, 'error');
        } finally {
          saveBtn.disabled = false;
        }
      });
      $savebar = h('div.savebar', h('span', '⚠️ Tienes cambios sin guardar'),
        h('button.btn.small.ghost', { onclick: () => { state.dirty = false; renderGuild(); } }, 'Descartar'), saveBtn);
      document.body.append($savebar);
    }
    $savebar.classList.toggle('show', state.dirty);
  }

  // ───────── Vista previa ─────────
  function sampleVars() {
    const G = state.guild;
    const u = state.me.user;
    return {
      '{user}': '<span class="mention">@' + esc(u.globalName || u.username) + '</span>',
      '{user.name}': esc(u.globalName || u.username),
      '{user.tag}': esc(u.username),
      '{user.id}': esc(u.id),
      '{server}': esc(G.guild.name),
      '{server.name}': esc(G.guild.name),
      '{memberCount}': fmtNum(G.guild.members),
      '{date}': new Date().toLocaleDateString('es-ES'),
      '{required}': '10', '{votes}': '7', '{connect}': esc(G.config.server.connectInfo || 'connect cfx.re/join/xxxx'),
      '{staff}': '<span class="mention">@Staff</span>', '{role}': '<span class="mention">@Rol</span>',
      '{from}': '<span class="mention">@Rol anterior</span>', '{to}': '<span class="mention">@Rol nuevo</span>', '{reason}': 'Motivo de ejemplo',
      '{category}': 'Soporte', '{prize}': 'Premio', '{winners}': '1',
    };
  }

  /** Markdown básico de Discord sobre texto ya escapado. */
  function md(text) {
    const vars = sampleVars();
    let s = esc(text);
    s = s.replace(/\{[a-zA-Z.]+\}/g, (m) => vars[m] ?? m);
    s = s.replace(/^### (.*)$/gm, '<b style="font-size:15px">$1</b>').replace(/^## (.*)$/gm, '<b style="font-size:17px">$1</b>').replace(/^# (.*)$/gm, '<b style="font-size:20px">$1</b>');
    s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/^&gt; (.*)$/gm, '<span style="border-left:4px solid #4e5058;padding-left:8px;display:inline-block">$1</span>');
    s = s.replace(/&lt;#\d+&gt;/g, '<span class="mention">#canal</span>').replace(/&lt;@&amp;\d+&gt;/g, '<span class="mention">@rol</span>').replace(/&lt;a?:(\w+):\d+&gt;/g, ':$1:');
    return s;
  }

  function renderPreview(box, mod, c) {
    const G = state.guild;
    const p = mod.preview;
    const get = (k) => (k && k in c ? c[k] : null);
    const color = get(p.color) || G.config.general.embedColor || '#5865F2';
    const embed = h('div.dc-embed', { style: `border-left-color:${color}` });
    const title = get(p.title);
    if (title) embed.append(h('div.t', { html: md(title) }));
    const desc = get(p.description);
    if (desc) embed.append(h('div.d', { html: md(String(desc).slice(0, 4096)) }));
    if (p.days) {
      const days = [['lunes', 'Lunes'], ['martes', 'Martes'], ['miercoles', 'Miércoles'], ['jueves', 'Jueves'], ['viernes', 'Viernes'], ['sabado', 'Sábado'], ['domingo', 'Domingo']];
      embed.append(h('div.days', days.map(([k, l]) => h('div', h('b', `📅 ${l}`), h('span', c[k] || 'Cerrado')))));
      if (c.notes) embed.append(h('div.d', { html: md(c.notes) }));
    }
    if (p.thumbnail && c[p.thumbnail]) embed.append(h('img.thumb', { src: G.guild.icon || state.me.bot.avatar, alt: '' }));
    const mode = p.card ? c[p.card] : null;
    if (mode && mode.includes('card')) embed.append(h('div.card-ph', { html: `🖼️ Imagen generada<br><small>${md(c.cardTitle || '')}</small>` }));
    const img = get(p.image);
    if (img && /^https:\/\//.test(img) && (!mode || mode === 'embed')) embed.append(h('img.img', { src: img, alt: '' }));
    embed.append(h('div.f', G.config.general.footerText || G.guild.name));

    const extras = [];
    if (p.button) {
      const label = p.button in c ? c[p.button] : p.button;
      if (label) extras.push(h('div.dc-buttons', h('span.dc-button', label)));
    }
    if (p.select && Array.isArray(c[p.select])) {
      if (c.panelStyle === 'buttons') extras.push(h('div.dc-buttons', c[p.select].map((x) => h('span.dc-button.grey', `${x.emoji || ''} ${x.name}`))));
      else {
        extras.push(h('div.dc-select', h('span', 'Selecciona una categoría…'), h('span', '⌄')));
        extras.push(h('div.dc-options', c[p.select].map((x) => h('div', `${x.emoji || ''} ${x.name}`, x.description ? h('small', x.description) : null))));
      }
    }
    const isCardOnly = mode === 'card';
    box.replaceChildren(h('div.dc-msg',
      h('img.avatar', { src: state.me.bot.avatar, alt: '' }),
      h('div', { style: 'min-width:0;flex:1' },
        h('div', h('span.dc-name', state.me.bot.name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 20:00')),
        isCardOnly ? h('div.dc-embed', { style: 'border:0;padding:0;background:none' }, h('div.card-ph', { html: `🖼️ Imagen generada<br><small>${md(c.cardTitle || '')}</small>` })) : embed,
        extras)));
  }

  // ───────────────────────── Páginas de datos ─────────────────────────
  const user = (users, id) => {
    if (!id) return h('span.muted', '—');
    const u = users[id] || { id, name: id };
    return h('div.urow', h('img', { src: u.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png', alt: '' }), h('div', u.name, h('small', u.tag ? `@${u.tag}` : id)));
  };
  const badge = (text, kind = '') => h(`span.badge${kind ? `.${kind}` : ''}`, text);
  const STATUS_KIND = { pendiente: 'warn', aprobada: 'ok', aceptada: 'info', proceso: 'info', completada: 'ok', rechazada: 'bad', denegada: 'bad', activa: 'ok', finalizada: '', open: 'ok', closed: '', valido: 'ok', retirado: 'bad', suspendido: 'warn', caducado: 'warn' };

  const DATASETS = {
    sanctions: {
      title: 'Historial de sanciones', icon: '📋', search: ['user_id', 'type_name', 'reason'],
      columns: [
        ['ID', (r) => `#${r.id}`],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Tipo', (r) => h('div', r.type_name, h('div', badge(r.category === 'administrativa' ? 'Administrativa' : 'Normal', r.category === 'administrativa' ? 'warn' : '')))],
        ['Motivo', (r) => h('div', { style: 'max-width:320px' }, r.reason)],
        ['Staff', (r, u) => user(u, r.moderator_id)],
        ['Fecha', (r) => fmtDate(r.created_at)],
        ['Expira', (r) => (r.expires_at ? fmtDate(r.expires_at) : 'Permanente')],
        ['Estado', (r) => (r.active ? badge('Activa', 'bad') : badge(r.removed_by ? 'Retirada' : 'Cumplida', 'ok'))],
        ['', (r, u, reload) => (r.active ? h('button.btn.small.danger', {
          onclick: () => {
            const reason = h('input.input', { placeholder: 'Motivo (opcional)', maxlength: 300 });
            modal(`Retirar sanción #${r.id}`, h('div.field', h('label', 'Motivo'), reason), { okText: 'Retirar', danger: true, onOk: async () => { await act('sanction-revoke', { id: r.id, reason: reason.value }); reload(); } });
          },
        }, 'Retirar') : null)],
      ],
    },
    blacklist: {
      title: 'Blacklist', icon: '🚫', search: ['user_id', 'username', 'reason'],
      toolbar: (reload) => h('button.btn.small.danger', {
        onclick: () => {
          const id = h('input.input', { placeholder: 'ID de Discord del usuario', maxlength: 21 });
          const reason = h('textarea.input', { placeholder: 'Motivo', maxlength: 500 });
          modal('Añadir a la blacklist', [h('div.field', h('label', 'ID de usuario'), id, h('div.help', 'Activa el modo desarrollador en Discord → clic derecho al usuario → Copiar ID.')), h('div.field', h('label', 'Motivo'), reason)],
            { okText: 'Añadir', danger: true, onOk: async () => { await act('blacklist-add', { userId: id.value.trim(), reason: reason.value }); reload(); } });
        },
      }, '➕ Añadir a la blacklist'),
      columns: [
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Nombre guardado', (r) => r.username || '—'],
        ['Motivo', (r) => h('div', { style: 'max-width:360px' }, r.reason)],
        ['Añadido por', (r, u) => user(u, r.added_by)],
        ['Fecha', (r) => fmtDate(r.created_at)],
        ['', (r, u, reload) => h('button.btn.small', {
          onclick: () => {
            const unban = h('input', { type: 'checkbox' });
            modal('Quitar de la blacklist', h('label.row', unban, 'Desbanearlo también (si está baneado)'), { okText: 'Quitar', onOk: async () => { await act('blacklist-remove', { userId: r.user_id, unban: unban.checked }); reload(); } });
          },
        }, 'Quitar')],
      ],
    },
    tickets: {
      title: 'Tickets', icon: '🎫', search: ['user_id', 'category', 'reason'],
      columns: [
        ['Nº', (r) => `#${String(r.number).padStart(4, '0')}`],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Categoría', (r) => { const c = state.guild.config.tickets.categories.find((x) => x.key === r.category); return c ? `${c.emoji} ${c.name}` : r.category; }],
        ['Prioridad', (r) => { const p = state.guild.priorities.find((x) => x.value === r.priority); return p ? `${p.emoji} ${p.label}` : r.priority; }],
        ['Reclamado', (r, u) => user(u, r.claimed_by)],
        ['Abierto', (r) => fmtDate(r.created_at)],
        ['Estado', (r) => (r.status === 'open' ? badge('Abierto', 'ok') : h('div', badge('Cerrado'), r.close_reason ? h('div.muted', { style: 'font-size:12px' }, r.close_reason) : null))],
      ],
    },
    documents: {
      title: 'Documentos', icon: '🪪', search: ['user_id', 'number', 'type'],
      columns: [
        ['Tipo', (r) => ({ dni: '🪪 DNI', carnet: '🚗 Carnet', armas: '🔫 Lic. armas' })[r.type] || r.type],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Número', (r) => h('span.mono', r.number)],
        ['Titular', (r) => [r.data.nombre, r.data.apellidos].filter(Boolean).join(' ') || '—'],
        ['Detalles', (r) => (r.type === 'carnet' ? `${(r.data.categorias || []).join(', ')} · ${r.data.puntos ?? '—'} pts` : r.type === 'armas' ? (r.data.tipo || '') : r.data.nacimiento ? `Nac. ${r.data.nacimiento.split('-').reverse().join('/')}` : '')],
        ['Estado', (r) => badge(r.status, STATUS_KIND[r.status] || '')],
        ['Expedido', (r) => fmtDate(r.created_at)],
        ['', (r, u, reload) => h('button.btn.small.danger', {
          onclick: () => modal('Eliminar documento', h('p', `Se eliminará el ${r.type.toUpperCase()} ${r.number}. Esta acción no se puede deshacer.`), { okText: 'Eliminar', danger: true, onOk: async () => { await act('document-delete', { userId: r.user_id, type: r.type }); reload(); } }),
        }, 'Eliminar')],
      ],
    },
    economy: {
      title: 'Economía', icon: '💰', search: ['user_id'],
      columns: [
        ['#', (r, u, rl, i) => i + 1],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Efectivo', (r) => `${fmtNum(r.cash)} ${state.guild.config.economy.currency}`],
        ['Banco', (r) => `${fmtNum(r.bank)} ${state.guild.config.economy.currency}`],
        ['Total', (r) => h('b', `${fmtNum(r.total)} ${state.guild.config.economy.currency}`)],
        ['', (r, u, reload) => h('button.btn.small', {
          onclick: () => {
            const cash = h('input.input', { type: 'number', min: 0, value: r.cash });
            const bank = h('input.input', { type: 'number', min: 0, value: r.bank });
            modal('Editar saldo', [h('div.field', h('label', 'Efectivo'), cash), h('div.field', h('label', 'Banco'), bank)], { okText: 'Guardar', onOk: async () => { await act('economy-set', { userId: r.user_id, cash: cash.value, bank: bank.value }); reload(); } });
          },
        }, 'Editar')],
      ],
    },
    ratings: {
      title: 'Valoraciones de staff', icon: '⭐', search: ['staff_id', 'user_id', 'comment'],
      before: (data) => h('div.card', h('h3', '🏆 Ranking'), data.ranking.length ? h('div.table-wrap', h('table', h('tr', h('th', '#'), h('th', 'Staff'), h('th', 'Media'), h('th', 'Valoraciones')),
        data.ranking.map((r, i) => h('tr', h('td', i + 1), h('td', user(data.users, r.staff_id)), h('td', `${'★'.repeat(Math.round(r.avg))}${'☆'.repeat(5 - Math.round(r.avg))} ${r.avg.toFixed(2)}`), h('td', r.count))))) : h('p.muted', 'Aún no hay valoraciones.')),
      columns: [
        ['Staff', (r, u) => user(u, r.staff_id)],
        ['Estrellas', (r) => h('span', { style: 'color:#facc15' }, '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars))],
        ['Comentario', (r) => h('div', { style: 'max-width:380px' }, r.comment || '—')],
        ['De', (r, u) => user(u, r.user_id)],
        ['Fecha', (r) => fmtDate(r.created_at)],
      ],
    },
    promotions: {
      title: 'Ascensos y descensos', icon: '📈', search: ['user_id', 'reason', 'to_role_name'],
      columns: [
        ['Tipo', (r) => (r.type === 'ascenso' ? badge('📈 Ascenso', 'ok') : badge('📉 Descenso', 'bad'))],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['De', (r) => r.from_role_name || '—'],
        ['A', (r) => r.to_role_name || '—'],
        ['Motivo', (r) => h('div', { style: 'max-width:300px' }, r.reason || '—')],
        ['Por', (r, u) => user(u, r.moderator_id)],
        ['Fecha', (r) => fmtDate(r.created_at)],
      ],
    },
    inactivity: {
      title: 'Inactividades', icon: '💤', search: ['user_id', 'reason', 'status'],
      columns: [
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Desde', (r) => r.start_date.split('-').reverse().join('/')],
        ['Hasta', (r) => r.end_date.split('-').reverse().join('/')],
        ['Motivo', (r) => h('div', { style: 'max-width:320px' }, r.reason)],
        ['Estado', (r) => badge(r.status, STATUS_KIND[r.status] || '')],
        ['Revisado por', (r, u) => user(u, r.reviewed_by)],
      ],
    },
    giveaways: {
      title: 'Sorteos', icon: '🎉', search: ['prize'],
      columns: [
        ['ID', (r) => `#${r.id}`],
        ['Premio', (r) => h('b', r.prize)],
        ['Ganadores', (r) => r.winners_count],
        ['Participantes', (r) => r.entries],
        ['Termina', (r) => fmtDate(r.ends_at)],
        ['Organiza', (r, u) => user(u, r.host_id)],
        ['Estado', (r) => (r.cancelled ? badge('Cancelado', 'bad') : r.ended ? badge('Terminado') : badge('En curso', 'ok'))],
      ],
    },
    donors: {
      title: 'Donadores', icon: '💎', search: ['user_id', 'tier_name', 'note'],
      columns: [
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Tipo', (r) => h('b', r.tier_name)],
        ['Cantidad', (r) => r.amount || '—'],
        ['Nota', (r) => r.note || '—'],
        ['Fecha', (r) => fmtDate(r.created_at)],
        ['Estado', (r) => (r.active ? badge('Activo', 'ok') : badge('Retirado'))],
      ],
    },
    requests: {
      title: 'Solicitudes de accesorios y texturas', icon: '🎨', search: ['user_id', 'type', 'status'],
      columns: [
        ['ID', (r) => `#${r.id}`],
        ['Tipo', (r) => (r.type === 'textura' ? '🎨 Textura' : '👓 Accesorio')],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Detalles', (r) => h('div', { style: 'max-width:360px;font-size:12.5px' }, Object.entries(r.data).filter(([, v]) => v).map(([k, v]) => h('div', h('b', `${k}: `), String(v).slice(0, 140))))],
        ['Estado', (r) => badge(r.status, STATUS_KIND[r.status] || '')],
        ['Fecha', (r) => fmtDate(r.created_at)],
      ],
    },
    roleRequests: {
      title: 'Solicitudes de rol', icon: '🎭', search: ['user_id', 'role_name', 'status'],
      columns: [
        ['ID', (r) => `#${r.id}`],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Acción', (r) => (r.action === 'add' ? badge('Dar', 'info') : badge('Quitar', 'warn'))],
        ['Rol', (r) => r.role_name],
        ['Motivo', (r) => h('div', { style: 'max-width:280px' }, r.reason || '—')],
        ['Estado', (r) => badge(r.status, STATUS_KIND[r.status] || '')],
        ['Revisado por', (r, u) => user(u, r.reviewed_by)],
        ['Fecha', (r) => fmtDate(r.created_at)],
      ],
    },
  };

  async function act(action, body) {
    const r = await api('POST', `/guilds/${state.guild.guild.id}/actions/${action}`, body);
    toast(`✅ ${r.message || 'Hecho'}`);
    return r;
  }

  async function renderData(main, key) {
    const def = DATASETS[key];
    if (!def) return renderOverview(main);
    const body = h('div', h('div.loader', h('div.spinner')));
    const search = h('input.input', { type: 'search', placeholder: '🔎 Buscar…' });
    let data = null;
    const draw = () => {
      if (!data) return;
      const q = search.value.trim().toLowerCase();
      const rows = q ? data.rows.filter((r) => def.search.some((k) => String(r[k] ?? '').toLowerCase().includes(q)) || (data.users[r.user_id]?.name || '').toLowerCase().includes(q)) : data.rows;
      const table = rows.length
        ? h('div.table-wrap', h('table', h('thead', h('tr', def.columns.map(([t]) => h('th', t)))), h('tbody', rows.map((r, i) => h('tr', def.columns.map(([, fn]) => h('td', fn(r, data.users, load, i))))))))
        : h('div.card.empty-state', h('div.big', def.icon), h('p', q ? 'No hay resultados para esa búsqueda.' : 'Todavía no hay registros.'));
      body.replaceChildren(def.before ? def.before(data) : '', def.before ? h('div', { style: 'height:16px' }) : '', table);
    };
    const load = async () => {
      try {
        data = await api('GET', `/guilds/${state.guild.guild.id}/data/${key}`);
        draw();
      } catch (e) {
        body.replaceChildren(h('div.alert', e.message));
      }
    };
    search.addEventListener('input', draw);
    main.append(
      h('div.mod-head', h('div.big-ico', def.icon), h('div', h('h2', def.title), h('p', 'Registros guardados por el bot en este servidor.'))),
      h('div.toolbar', search, h('button.btn.small', { onclick: load }, '🔄 Recargar'), def.toolbar ? def.toolbar(load) : null),
      body);
    return load();
  }

  route();
})();
