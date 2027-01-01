/* Panel web de ASTRIX · sin dependencias */
(() => {
  'use strict';

  // ───────────────────────── Utilidades ─────────────────────────
  const $app = document.getElementById('app');
  const $toasts = document.getElementById('toasts');
  // Animación del logo (el número sube cuando cambia; ver src/bot/utils/anim.js)
  const ANIM = { src: '/banner/astrix.webp?v=5', gif: '/banner/astrix.gif?v=5' };

  /** Crea un elemento: h('div.clase#id', { attrs }, ...hijos) */
  function h(tag, attrs, ...children) {
    const [, name = 'div', rest = ''] = tag.match(/^([a-z0-9]*)(.*)$/i);
    const el = document.createElement(name || 'div');
    for (const part of rest.match(/[.#][^.#]+/g) || []) {
      if (part[0] === '.') el.classList.add(part.slice(1));
      else el.id = part.slice(1);
    }
    const isAttrs = attrs !== null && attrs !== undefined && typeof attrs === 'object' && !(attrs instanceof Node) && !Array.isArray(attrs);
    if (!isAttrs) {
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
    // Botones del panel: el emoji del principio se dibuja como icono de línea, igual que en el menú
    if ((name === 'button' || name === 'a') && el.classList.contains('btn') && state.guild) children = children.map((c) => (typeof c === 'string' ? withIcon(c) : c));
    if ((el.classList.contains('callout-icon') || el.classList.contains('mw-ico')) && typeof children[0] === 'string') children = [/^[🟢🔴🟡]/u.test(children[0]) ? h('span.ai-dot', { class: { '🟢': 'ok', '🔴': 'bad' }[[...children[0]][0]] || '' }) : glyph(children[0])];
    return append(el, children);
  }
  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false || c === '') continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Idioma del panel (i18n.js traduce lo que se ve; aquí solo el formato de fechas y números)
  const LOC = () => (window.astrixI18n?.lang === 'en' ? 'en-GB' : 'es-ES');
  const langSwitch = (cls) => (window.astrixI18n ? window.astrixI18n.switcher(cls) : null);
  const fmtDate = (ms) => (ms ? new Date(Number(ms)).toLocaleString(LOC(), { dateStyle: 'short', timeStyle: 'short' }) : '—');
  /** Espera en segundos → «47 min», «1 d 23 h». */
  const fmtWait = (s) => (s < 100 ? `${s} s` : s < 5400 ? `${Math.ceil(s / 60)} min` : s < 86400 ? `${Math.ceil(s / 3600)} h` : `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`);
  const fmtNum = (n) => Number(n || 0).toLocaleString(LOC());
  const slugGroup = (g) => `g-${String(g || 'datos').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()}`;
  // Iconos en 3D (Fluent Emoji de Microsoft, licencia MIT) guardados en /icons. Si falta uno, se ve el emoji normal.
  const ICON_FILES = new Set(['1f310', '1f334', '1f382', '1f389', '1f396-fe0f', '1f399-fe0f', '1f39f-fe0f', '1f3a8', '1f3ab', '1f3ad', '1f3ae', '1f3c6', '1f3d9-fe0f', '1f3dd-fe0f', '1f3e0', '1f3f0', '1f441-fe0f', '1f449', '1f44b', '1f44d', '1f44e', '1f451', '1f453', '1f462', '1f464', '1f465', '1f48e', '1f49b', '1f4a1', '1f4a3', '1f4a4', '1f4ac', '1f4b0', '1f4b3', '1f4c2', '1f4c5', '1f4c8', '1f4c9', '1f4ca', '1f4cb', '1f4cd', '1f4da', '1f4dc', '1f4e2', '1f4e3', '1f4e4', '1f4f1', '1f504', '1f507', '1f50a', '1f50d', '1f510', '1f511', '1f512', '1f513', '1f517', '1f527', '1f52b', '1f534', '1f552', '1f5a5-fe0f', '1f5bc-fe0f', '1f5c2-fe0f', '1f5d1-fe0f', '1f600', '1f648', '1f680', '1f693', '1f697', '1f6a8', '1f6aa', '1f6ab', '1f6d2', '1f6e0-fe0f', '1f6e1-fe0f', '1f7e2', '1f916', '1f92c', '1f9d1-200d-1f91d-200d-1f9d1', '1f9e9', '1fa7a', '1faaa', '2139-fe0f', '2328-fe0f', '23f0', '23f1-fe0f', '23f3', '23f8-fe0f', '25b6-fe0f', '2696-fe0f', '2699-fe0f', '26a0-fe0f', '26a1', '26d4', '2705', '270f-fe0f', '2714-fe0f', '2716-fe0f', '2728', '274c', '2795', '2b06-fe0f', '2b1b', '2b50']);
  const cpOf = (e) => [...e].map((c) => c.codePointAt(0).toString(16)).join('-');
  const emo = (e) => {
    if (typeof e !== 'string') return e;
    const a = cpOf(e);
    const b = cpOf(e.replace(/\uFE0F/g, ''));
    const k = [a, b, `${b}-fe0f`].find((x) => ICON_FILES.has(x));
    if (!k) return e;
    return h('img.emo', { src: `/icons/${k}.webp?v=2`, alt: '', draggable: 'false', onerror: (ev) => ev.currentTarget.replaceWith(e) });
  };
  // Emoji de un apartado o un botón → su icono de línea (iconos.js). Los que no están aquí se quedan como emoji.
  const LINE = {
    '⚙': 'ajustes', '🪪': 'documents', '🎭': 'impersonation', '💬': 'chat', '📍': 'pin', '🔒': 'security', '🔓': 'unlock', '🔐': 'security', '👋': 'welcome', '✉': 'mail', '🚪': 'antiraid', '🎂': 'birthdays', '🛡': 'verification',
    '📜': 'rules', '⚖': 'scale', '⛔': 'bans', '🚫': 'bans', '📢': 'announcements', '📣': 'announcements', '🧠': 'brain', '🗑': 'trash', '💣': 'antinuke', '🤖': 'automod', '🌐': 'web', '🌍': 'web', '🎨': 'channelLook', '⌨': 'keyboard',
    '🚚': 'truck', '👁': 'eye', '🎯': 'target', '⚡': 'zap', '🔥': 'flame', '🧾': 'receipt', '🍯': 'honeypot', '✏': 'pencil', '🔊': 'voice', '📡': 'signal', '📋': 'clipboard', '🗂': 'folder', '🙈': 'eyeOff', '🤬': 'angry', '🔗': 'link',
    '⭐': 'staffRatings', '🎖': 'staffTeams', '📈': 'promotions', '💤': 'inactivity', '🎫': 'tickets', '👥': 'members', '📱': 'phone', '🔌': 'plug', '📤': 'upload', '🎮': 'erlc', '🔑': 'perms', '📊': 'polls', '🔄': 'reload', '♻': 'reload', '↻': 'reload',
    '⏱': 'shifts', '🚓': 'car', '💡': 'suggestions', '📝': 'forms', '🎓': 'exams', '🏷': 'roleNames', '💰': 'economy', '🎉': 'party', '🖥': 'monitor', '💎': 'donations', '🚨': 'reports', '🕒': 'schedule', '➕': 'plus', '＋': 'plus', '🔎': 'search', '🔍': 'search', '👑': 'premium',
    '🏆': 'd-giveaways', '🚀': 'rocket', '💳': 'card', '🎟': 'coupon', '🏰': 'castle', '📚': 'library', '🧩': 'puzzle', '✅': 'check', '▶': 'play', '🛒': 'cart', '🚩': 'flag', '⚠': 'warn', '💼': 'briefcase', '⚔': 'swords', '🎬': 'film', '✨': 'ai',
    '🔔': 'bell', '🤝': 'handshake', '🔨': 'hammer', '🏗': 'build', '🖼': 'image', '🧹': 'eraser', 'ℹ': 'info', '⏳': 'schedule', '⏸': 'pause', '🛠': 'wrench', '🛑': 'stop', '👉': 'info', '❌': 'close', '💾': 'save', '🧪': 'flask', '✕': 'close', '🩺': 'scanHeart', '✋': 'hand', '👢': 'out',
  };
  const lineKey = (e) => (typeof e === 'string' ? LINE[e.replace(/\uFE0F/g, '')] : null);
  const glyph = (e) => (lineKey(e) ? window.AstrixIcon(lineKey(e)) : emo(e));
  /** «📋 Copiar» → [icono, 'Copiar']. Si no empieza por un emoji conocido, el texto tal cual. */
  const withIcon = (text) => {
    const m = /^(?:▶ )?([\p{Extended_Pictographic}↻＋])\uFE0F?\s*(\S.*)?$/su.exec(text);
    return m && lineKey(m[1]) ? [window.AstrixIcon(lineKey(m[1])), m[2] || ''] : text;
  };
  const tile = (icon, group, size = '') => h(`div.tile${size ? `.${size}` : ''}`, { class: slugGroup(group) }, glyph(icon));

  function toast(msg, type = 'ok') {
    const t = h(`div.toast${type === 'error' ? '.error' : ''}`, h('span', msg));
    $toasts.append(t);
    setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, type === 'error' ? 6000 : 3200);
  }

  // Una pestaña abierta de antes sigue con el panel viejo: al cambiar de página se carga el nuevo
  const PANEL_V = new URL(document.currentScript?.src || location.href).searchParams.get('v');
  let newPanel = null;
  function renewPanel() {
    if (!newPanel || state.dirty) return false;
    try { if (sessionStorage.getItem('castell:v') === newPanel) return false; sessionStorage.setItem('castell:v', newPanel); } catch { return false; } // una vez por versión
    location.reload();
    return true;
  }

  async function api(method, url, body) {
    const res = await fetch(`/api${url}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'castell-panel', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const v = res.headers.get('X-Panel');
    if (PANEL_V && v) newPanel = v === PANEL_V ? null : v;
    let data = {};
    try { data = await res.json(); } catch { /* sin cuerpo */ }
    if (!res.ok) {
      const err = new Error(data.error || `Error ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /**
   * Sube una imagen al servidor del bot. Las grandes se reducen antes (máx. 1920 px) para que carguen
   * rápido en Discord; los GIF se suben tal cual para no perder la animación.
   */
  async function uploadImage(file) {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) throw new Error('Formato no admitido: usa PNG, JPG, GIF o WEBP');
    const readUrl = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(new Error('No se pudo leer la imagen')); r.readAsDataURL(blob); });
    const LIMIT = 3 * 1024 * 1024;
    let data;
    if (file.type === 'image/gif') {
      if (file.size > LIMIT) throw new Error('El GIF pesa demasiado (máximo 3 MB)');
      data = await readUrl(file);
    } else {
      const bmp = await createImageBitmap(file).catch(() => { throw new Error('No se pudo abrir la imagen'); });
      const scale = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * scale);
      cv.height = Math.round(bmp.height * scale);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const toBlob = (type, q) => new Promise((ok) => cv.toBlob(ok, type, q));
      // PNG si era PNG (conserva la transparencia) y cabe; si no, JPG de buena calidad
      let blob = scale === 1 && file.size <= LIMIT ? file : (file.type === 'image/png' ? await toBlob('image/png') : null);
      if (!blob || blob.size > LIMIT) blob = await toBlob('image/jpeg', 0.9);
      if (blob.size > LIMIT) blob = await toBlob('image/jpeg', 0.75);
      if (!blob || blob.size > LIMIT) throw new Error('La imagen pesa demasiado (máximo 3 MB)');
      data = await readUrl(blob);
    }
    const out = await api('POST', `/guilds/${state.guild.guild.id}/images`, { data });
    return out.url;
  }

  /** Pone un botón en modo "cargando" mientras dura la promesa. */
  async function busy(btn, fn) {
    const old = [...btn.childNodes];
    btn.disabled = true;
    btn.replaceChildren(h('span.spin'), 'Un momento…');
    try { return await fn(); } finally { btn.disabled = false; btn.replaceChildren(...old); }
  }

  function modal(title, bodyNodes, { okText = 'Aceptar', danger = false, info = false, onOk } = {}) {
    return new Promise((resolve) => {
      const close = (v) => { bg.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
      const onKey = (e) => { if (e.key === 'Escape') close(false); };
      const ok = h(`button.btn${danger ? '.danger' : '.primary'}`, okText);
      ok.addEventListener('click', async () => {
        try {
          if (onOk) await busy(ok, onOk);
          close(true);
        } catch (e) {
          toast(e.message, 'error');
        }
      });
      const bg = h('div.modal-bg', h('div.modal', h('h3', title), bodyNodes, h('div.btns', info ? null : h('button.btn.ghost', { onclick: () => close(false) }, 'Cancelar'), ok)));
      bg.addEventListener('click', (e) => { if (e.target === bg) close(false); });
      document.addEventListener('keydown', onKey);
      document.body.append(bg);
      bg.querySelector('input, textarea')?.focus();
    });
  }

  function guildIcon(g) {
    const box = h('div.guild-icon');
    const src = g.icon && !String(g.icon).startsWith('http') ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : g.icon;
    const initials = g.name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
    if (src) {
      const img = h('img', { src, alt: '' });
      img.addEventListener('error', () => { box.textContent = initials; });
      box.append(img);
    } else box.textContent = initials;
    return box;
  }
  const userAvatar = (u) => (u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : 'https://cdn.discordapp.com/embed/avatars/0.png');
  function imgOr(src, fallbackText, cls = 'img.avatar') {
    const img = h(cls, { src, alt: '' });
    img.addEventListener('error', () => { img.replaceWith(h('div.avatar', { style: 'display:grid;place-items:center;font-size:12px;font-weight:800' }, fallbackText)); });
    return img;
  }

  /** Imagen de assets/heroes. Si no existe, no deja hueco. */
  const art = (name, cls = '') => {
    const img = h('img', { src: `/art/${name}.webp`, alt: '', class: `art ${cls}`.trim(), loading: 'lazy', decoding: 'async', draggable: 'false' });
    img.addEventListener('error', () => img.remove());
    return img;
  };
  /** Color de cada página. */
  const MOD_COLOR = {
    templates: '56,189,248', general: '148,163,184', botProfile: '168,85,247', channelLook: '168,85,247', commands: '56,189,248',
    welcome: '59,130,246', goodbye: '244,63,94', birthdays: '236,72,153', verification: '34,197,94', rules: '255,176,32',
    sanctions: '255,176,32', bans: '244,63,94', blacklist: '244,63,94', automod: '56,189,248', logs: '34,197,94', voice: '34,197,94', security: '34,197,94',
    ai: '168,85,247', reports: '244,63,94', roleRequests: '168,85,247', tickets: '56,189,248', donations: '56,189,248', requests: '148,163,184',
    server: '34,197,94', schedule: '56,189,248', shield: '244,63,94', honeypot: '255,176,32', polls: '168,85,247', announcements: '59,130,246', suggestions: '255,176,32', forms: '255,176,32', exams: '255,176,32', roleNames: '168,85,247', giveaways: '236,72,153',
    staffTeams: '168,85,247', staffRatings: '255,176,32', promotions: '168,85,247', inactivity: '148,163,184', shifts: '56,189,248',
    documents: '56,189,248', economy: '255,176,32', pda: '56,189,248', erlc: '56,189,248',
    'd-sanctions': '255,176,32', 'd-blacklist': '244,63,94', 'd-tickets': '56,189,248', 'd-documents': '56,189,248', 'd-economy': '255,176,32', 'd-ratings': '255,176,32',
    'd-promotions': '168,85,247', 'd-inactivity': '148,163,184', 'd-giveaways': '236,72,153', 'd-donors': '56,189,248', 'd-requests': '148,163,184', 'd-roleRequests': '168,85,247', 'd-forms': '255,176,32', 'd-exams': '255,176,32',
    'lista-negra': '244,63,94', cmdlist: '59,130,246', team: '168,85,247', creator: '255,176,32', mando: '168,127,255', gana: '255,176,32', finder: '96,165,250', promo: '236,72,153', simulacro: '244,63,94', mente: '168,85,247', botIntel: '168,127,255',
  };
  /** Cabecera de una página del panel, con el logo de ASTRIX a la derecha (el usuario no quiere objetos 3D aquí). */
  const heroBox = (key, title, text, tools = null, pill = null) => {
    const color = MOD_COLOR[key] || '148,163,184';
    const list = [tools].flat().filter(Boolean);
    document.documentElement.style.setProperty('--page', color); // los iconos de la página van en su color
    return h('div.mod-hero.has-art', { style: `--hc:${color}` },
      h('div.hero-ico', window.AstrixIcon(key)),
      h('div.grow', pill, h('h2', title), text ? h('p', text) : null, list.length ? h('div.hero-tools', list) : null),
      h('div.hero-art', { 'aria-hidden': 'true' }, h('i.hero-ring'), art('astrix')));
  };


  const BRAND = 'ASTRIX';
  /** Emblema de la marca (/brand-logo: el logo de ASTRIX). */
  function emblem(attrs) {
    const box = h('div.emblem', attrs || {}, '✦');
    const img = new Image();
    img.onload = () => { box.replaceChildren(img); box.classList.add('has-img'); };
    img.src = '/brand-logo';
    img.alt = '';
    return box;
  }
  /** El logo en 3D (logo3d.js). Si el navegador no puede, se queda la imagen de siempre. */
  function logoStage(box, chips = []) {
    box.append(h('img.s-logo', { src: '/brand-logo', alt: '', draggable: 'false' }), ...chips.map(([k, t, c]) => h(`span.s-chip.${k}`, { style: `--c:${c}` }, h('i'), t)));
    // Se monta cuando ya está en la página: antes no tiene tamaño
    requestAnimationFrame(() => { if (box.isConnected) window.AstrixLogo3D?.mount(box, { still: calm }); });
    return box;
  }
  /** Cómo se ve el bot en el servidor abierto (con su perfil propio si se ha puesto). */
  const botLook = (c) => {
    const bp = c || state.guild?.config?.botProfile || {};
    return { name: (bp.nick || '').trim() || state.me.bot.name, avatar: /^https?:\/\//.test(bp.avatarImage || '') ? bp.avatarImage : state.me.bot.avatar };
  };

  // ───────────────────────── Estado ─────────────────────────
  const state = { me: null, guild: null, page: 'overview', draft: null, dirty: false };

  // ───────────────────────── Router ─────────────────────────
  window.addEventListener('hashchange', () => { if (!renewPanel()) route(); });
  window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });

  function go(hash) {
    if (state.dirty && !confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return;
    state.dirty = false;
    if (location.hash === hash) route();
    else location.hash = hash;
    window.scrollTo({ top: 0 });
  }

  async function route() {
    if (checking) return null;
    closePickers();
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    // /inicio: la presentación de ASTRIX, para invitar a gente. Sale siempre, también con la sesión abierta
    if (location.pathname === '/inicio' && !parts.length) {
      renderLanding();
      // Quien ya tiene la sesión abierta va directo a su panel, sin volver a pasar por Discord
      return api('GET', '/me').then(() => {
        for (const a of $app.querySelectorAll('.landing a[href="/login"]')) { a.href = '/panel'; a.textContent = 'Entrar al panel'; }
      }, () => {});
    }
    if (!state.me) {
      try {
        state.me = await api('GET', '/me');
        localStorage.setItem('castell:auto', '1'); // ya inició sesión alguna vez en este dispositivo
        sessionStorage.removeItem('castell:tried');
      } catch (e) {
        if (e.status === 401) {
          // Enlace directo a un servidor (#/g/…): se recuerda para abrirlo al volver de iniciar sesión
          if (parts[0] === 'g' && /^\d{16,21}$/.test(parts[1] || '')) localStorage.setItem('castell:after', parts[1]);
          if (['donaciones', 'lista-negra', 'apelar'].includes(parts[0])) localStorage.setItem('castell:after', parts[0]);
          // Si ya habías entrado antes (y no pulsaste «Salir»), se vuelve a entrar solo, sin pantallas de Discord
          const err = new URLSearchParams(location.search).get('error');
          if (!err && localStorage.getItem('castell:auto') === '1' && !sessionStorage.getItem('castell:tried')) {
            sessionStorage.setItem('castell:tried', '1');
            location.href = '/login?auto=1';
            return $app.replaceChildren(h('div.loader', h('div.spinner'), 'Entrando…'));
          }
          if (location.pathname === '/') history.replaceState(null, '', `/inicio${location.search}${location.hash}`); // así se copia el enlace bueno
          return renderLanding();
        }
        return renderError(e.message);
      }
    }
    // Dirección propia del panel: es la que se copia de la barra para compartir, y Discord la lee aparte de la portada
    if (['/', '/inicio'].includes(location.pathname)) history.replaceState(null, '', `/panel${location.search}${location.hash}`);
    // Al abrir la web sin elegir nada se ve el inicio («Tus servidores»). Solo si se abrió un enlace a un
    // servidor concreto antes de iniciar sesión, se vuelve a ese servidor.
    if (!parts.length && !state.openedOnce) {
      state.openedOnce = true;
      const after = localStorage.getItem('castell:after');
      localStorage.removeItem('castell:after');
      if (['donaciones', 'lista-negra', 'apelar'].includes(after)) { location.hash = `#/${after}`; return null; }
      const target = after && state.me.guilds.find((g) => g.id === after && g.botIn && !g.noAccess);
      if (target) { location.hash = `#/g/${target.id}`; return null; }
    }
    state.openedOnce = true;
    if (parts[0] === 'apelar') return renderAppeal();
    // Enlace para compartir: /panel#/donaciones abre «Donaciones» en uno de tus servidores
    if (parts[0] === 'donaciones' || parts[0] === 'lista-negra') {
      const mine = state.me.guilds.filter((g) => g.botIn && !g.noAccess);
      const g = mine.find((x) => x.id === localStorage.getItem('castell:lastGuild')) || mine[0];
      if (!g && parts[0] === 'donaciones') toast('Añade ASTRIX a tu servidor para poder donar desde el panel.', 'error');
      location.replace(g ? `#/g/${g.id}/${parts[0] === 'donaciones' ? 'donate' : 'lista-negra'}` : '#/');
      return null;
    }
    if (parts[0] === 'g' && parts[1]) {
      if (!state.guild || state.guild.guild.id !== parts[1]) {
        $app.replaceChildren(topbar(), h('div.loader', h('div.spinner'), 'Cargando servidor…'));
        try {
          // Justo después de invitar el bot, Discord puede tardar un par de segundos en darle acceso: se reintenta
          for (let i = 0; ; i++) {
            try {
              state.guild = await api('GET', `/guilds/${parts[1]}`);
              break;
            } catch (e) {
              if (e.status !== 404 || i >= 3) throw e;
              await new Promise((r) => setTimeout(r, 1500));
            }
          }
          state.me = await api('GET', '/me?fresh=1').catch(() => state.me);
        } catch (e) {
          state.guild = null;
          if (e.status === 404) {
            // El bot ya no está: se recarga la lista de verdad y se explica qué ha pasado
            state.botGone = parts[1];
            state.me = await api('GET', '/me?fresh=1').catch(() => state.me);
          } else toast(e.message, 'error');
          location.hash = '#/';
          return null;
        }
      }
      state.page = parts[2] || 'overview';
      state.sub = parts[3] || '';
      localStorage.setItem('castell:lastGuild', parts[1]);
      // Vuelta de «Dar acceso a todos los canales»: se dice si ha funcionado de verdad
      const qs = new URLSearchParams(location.search);
      if (qs.has('access')) {
        history.replaceState(null, '', `/panel${location.hash}`);
        if (!state.guild.bot?.permissions?.limited) {
          setTimeout(() => toast('Listo: el bot ya ve todos los canales', 'ok'), 300);
        } else {
          setTimeout(() => accessDiagnosis(), 300);
        }
      }
      return renderGuild();
    }
    state.guild = null;
    // La sesión ya no puede preguntar a Discord por tus servidores: se vuelve a entrar sola, una vez, sin pantallas
    if (state.me.relogin && !sessionStorage.getItem('castell:relog')) {
      sessionStorage.setItem('castell:relog', '1');
      location.href = '/login?auto=1';
      return $app.replaceChildren(h('div.loader', h('div.spinner'), 'Buscando tus servidores…'));
    }
    if (!state.me.relogin) sessionStorage.removeItem('castell:relog');
    return renderServers();
  }

  // ───────────────────────── Landing ─────────────────────────
  const FEATURES = [
    ['rocket', '59,130,246', 'Bienvenidas', 'Una tarjeta con la foto de quien entra, y otra cuando se va.'],
    ['verify', '34,197,94', 'Verificación', 'Captcha con imagen y filtro de cuentas nuevas.'],
    ['scales', '255,176,32', 'Sanciones', 'Normales, administrativas, bans y blacklist.'],
    ['tickets', '56,189,248', 'Tickets', 'Categorías, prioridad y reclamos. Fundación privada.'],
    ['idcard', '56,189,248', 'DNI y carnets', 'Con vuestro logo; y conectados a vuestra PDA con ⭐ Premium.'],
    ['coins', '255,176,32', 'Economía', 'Trabajos, sueldos, banco, tienda e inventario. ⭐ Premium'],
    ['open', '34,197,94', 'Servidor', 'Votación de apertura, abierto, cerrado y reinicio.'],
    ['staff', '168,85,247', 'Staff', 'Equipos, ascensos, valoraciones e inactividad.'],
    ['shifts', '56,189,248', 'Turnos de servicio', 'Fichar con botones, horas, ranking y rol en servicio.'],
    ['cake', '236,72,153', 'Cumpleaños', 'Felicita a cada miembro con su imagen y un rol ese día.'],
    ['suggestions', '255,176,32', 'Sugerencias', 'Votos 👍 👎, hilo para comentar y respuesta del staff.'],
    ['rules', '255,176,32', 'Formularios', 'Solicitudes con tus preguntas y botones para aceptar o rechazar. ⭐ Premium'],
    ['voice', '34,197,94', 'Avisos de voz', 'Quién entra en cada canal de voz, con su foto. ⭐ Premium'],
    ['siren', '244,63,94', 'ER:LC en directo', 'Jugadores, cola, registros y comandos del juego. ⭐ Premium'],
    ['gear', '59,130,246', 'Servidor montado al momento', 'Plantillas con roles, categorías y canales listos. ⭐ Premium'],
    ['mask', '168,85,247', 'Bot con tu marca', 'Nombre, foto y banner propios en tu servidor. ⭐ Premium'],
  ];

  // ───────────────────────── Comprobación de seguridad (una vez cada 30 días por navegador; ver src/web/check.js) ─────────────────────────
  let checking = false;
  function humanCheck() {
    const root = document.documentElement;
    if (!root.dataset.check) return Promise.resolve();
    checking = true;
    return new Promise((done) => {
      const bar = h('i');
      const say = h('span.ck-say', { role: 'status', 'aria-live': 'polite' }, 'Pulsa para continuar');
      const btn = h('button.ck-btn', { type: 'button' }, h('span.ck-box'), h('span.ck-txt', h('b', 'Soy una persona'), say), h('span.ck-bar', bar));
      const box = h('div.ck.ck-page',
        h('div.ck-top', langSwitch()),
        h('div.ck-card',
          h('div.ck-radar', { 'aria-hidden': 'true' }, h('span.ck-sweep'), emblem()),
          h('h1', 'Comprobación de seguridad'),
          h('p', 'Antes de entrar, ASTRIX comprueba que no eres un programa automático. Tarda un momento.'),
          btn,
          h('small', '🔒 No se guarda ningún dato tuyo. Solo te lo pedirá una vez al mes en este navegador.')));
      const state = (k, text) => { box.dataset.state = k; say.textContent = text; };
      const run = async () => {
        btn.disabled = true;
        bar.style.width = '4%';
        state('run', 'Comprobando tu navegador…');
        let w = null;
        try {
          const q = await api('GET', '/check');
          const s = await new Promise((ok, ko) => {
            w = new Worker(`/comprobar.js?v=${root.dataset.check}`);
            w.onerror = () => ko(new Error('Tu navegador no ha podido hacer la comprobación. Prueba con otro.'));
            w.onmessage = ({ data }) => { if (data.s) ok(data.s); else bar.style.width = `${Math.round((data.done / q.parts) * 100)}%`; };
            w.postMessage(q);
          });
          await api('POST', '/check', { c: q.c, s });
          state('ok', 'Verificado');
          await new Promise((r) => { setTimeout(r, 650); });
          delete root.dataset.check;
          checking = false;
          done();
        } catch (e) {
          bar.style.width = '0';
          state('bad', e.message || 'No se ha podido comprobar. Vuelve a intentarlo.');
          btn.disabled = false;
        } finally { w?.terminate(); }
      };
      btn.addEventListener('click', run);
      $app.replaceChildren(box);
    });
  }
  // ───────────────────────── Novedades: sale una vez por navegador y deja de salir a las semanas ─────────────────────────
  const NEWS = {
    id: '2026-12-31b', until: Date.UTC(2027, 1, 15),
    items: [
      ['🧠', 'La mente de ASTRIX', 'Aprende cómo trabaja tu staff, se da cuenta de lo raro, lo investiga y decide sola. Y aprende de ti.'],
      ['🧪', 'Prueba de verdad', 'Borra unos canales de prueba en tu Discord y mira cuánto tarda ASTRIX en frenarlo.'],
      ['⚔️', 'Simulacro de ataque', 'Lanza 12 ataques contra tu servidor sin tocar nada y mira cuántos aguanta. Está en tu panel.'],
      ['📼', 'Caja negra', 'Cada ataque que pare ASTRIX queda grabado para volver a verlo, con el tiempo que tardó.'],
      ['🎁', 'Gana Premium gratis', 'Pasa tu enlace: 7 días por cada servidor que añada ASTRIX, hasta 14. Está en tu panel, en «Gana Premium».'],
      ['💣', 'Antinuke más completo', 'También frena silenciar en masa, renombrar canales y roles, borrar emojis y quitar el AutoMod.'],
    ],
  };
  function showNews() {
    if (Date.now() > NEWS.until || localStorage.getItem('castell:news') === NEWS.id || document.querySelector('.news')) return;
    const before = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    function close() { localStorage.setItem('castell:news', NEWS.id); document.removeEventListener('keydown', onKey); bg.remove(); before?.focus?.(); }
    const box = h('div.news', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'news-t', tabindex: '-1' },
      h('button.btn.icon.ghost.news-x', { type: 'button', 'aria-label': 'Cerrar', onclick: () => close() }, '✕'),
      h('div.news-top', logoStage(h('div.news-logo', { 'aria-hidden': 'true' })),
        h('span.news-tag', 'Actualización'),
        h('h2#news-t', 'ASTRIX es más seguro'),
        h('p', 'Todo esto ya funciona solo en los servidores con la seguridad activada. No tienes que hacer nada.')),
      h('ul', NEWS.items.map(([i, t, d]) => h('li', h('i', { 'aria-hidden': 'true' }, i), h('div', h('b', t), h('span', d))))),
      h('div.news-foot', h('button.btn.primary.big', { type: 'button', onclick: () => close() }, 'Entendido')));
    const bg = h('div.modal-bg.news-bg', box);
    bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(bg);
    box.focus({ preventScroll: true });
  }

  /** Quien venía de «Entrar» o «Añadir a Discord» sigue solo hacia allí. */
  function resume() {
    const to = new URLSearchParams(location.search).get('ir') || '';
    if (!/^\/(login|invite)(\?[^#]*)?$/.test(to)) return false;
    history.replaceState(null, '', '/inicio');
    location.href = to;
    return true;
  }

  // ───────────────────────── Cifras en directo de la portada ─────────────────────────
  const STAT_ICONS = {
    servers: '<rect x="2.5" y="4" width="19" height="7" rx="1.6"/><rect x="2.5" y="13" width="19" height="7" rx="1.6"/><path class="cut" d="M14.5 7.5h.01M17.8 7.5h.01M14.5 16.5h.01M17.8 16.5h.01"/>',
    users: '<circle cx="12" cy="9.4" r="3.3"/><path d="M6.2 19.5a5.8 5.8 0 0 1 11.6 0z"/><circle cx="5" cy="7.2" r="2.3"/><circle cx="19" cy="7.2" r="2.3"/><path d="M1 14.8a4.2 4.2 0 0 1 6.1-3.6 7.5 7.5 0 0 0-2.4 3.6zM23 14.8a4.2 4.2 0 0 0-6.1-3.6 7.5 7.5 0 0 1 2.4 3.6z"/>',
    channels: '<path d="M2.5 18.5V6.3c0-1 .8-1.8 1.8-1.8h4.5l2 2.2h6.4c1 0 1.8.8 1.8 1.8v1H7.3c-.8 0-1.5.5-1.8 1.2z"/><path d="M7.4 11h14.2c.6 0 1 .6.8 1.1l-2.5 6.6c-.2.5-.6.8-1.1.8H4.1z"/>',
    blacklist: '<path class="line" d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM6 6l12 12"/>',
    raids: '<path d="M12 2.2l8.3 3v6.1c0 5-3.4 8.7-8.3 10.5-4.9-1.8-8.300-5.500-8.300-10.500V5.200z"/>',
    bots: '<rect x="4" y="7.500" width="16" height="12.500" rx="3"/><rect x="11" y="2.800" width="2" height="5" rx="1"/><rect x="1.200" y="11" width="2" height="5.500" rx="1"/><rect x="20.800" y="11" width="2" height="5.500" rx="1"/><path class="cut" d="M8.800 12.300h.01M15.200 12.300h.01"/><path class="cut thin" d="M8.500 16.500h7"/>',
    ping: '<rect x="2" y="17" width="2.800" height="4" rx="1"/><rect x="6.300" y="14" width="2.800" height="7" rx="1"/><rect x="10.600" y="10.500" width="2.800" height="10.500" rx="1"/><rect x="14.900" y="7" width="2.800" height="14" rx="1"/><rect x="19.200" y="3" width="2.800" height="18" rx="1"/>',
    up: '<circle cx="12" cy="12" r="9.500"/><path class="cut thin" d="M12 6.800V12l3.300 2"/>',
  };
  const STATS = [['servers', 'Servidores'], ['users', 'Usuarios'], ['channels', 'Canales'], ['blacklist', 'Lista negra'], ['raids', 'Raids detenidos'], ['bots', 'Bots maliciosos'], ['ping', 'Ping'], ['up', 'Tiempo activo']];
  // Servidor ya confirmado que todavía no tiene el bot: se anuncia aparte, sin sumarlo a las cifras reales. Se quita al entrar (las cifras suben solas) o al acabar el día
  const SOON = { until: Date.parse('2027-01-02T00:00:00+01:00'), when: 'el 1 de enero', add: { servers: 1, users: 1943 } };
  function liveStats(head) {
    const cells = {};
    const soon = (k) => (SOON.add[k] && Date.now() < SOON.until ? h('em.ls-soon', h('strong', { translate: 'no' }, `+${fmtNum(SOON.add[k])}`), ' ', h('span', SOON.when)) : null);
    const box = h('section.x-sec.ls#cifras', head,
      h('div.ls-grid', STATS.map(([k, name], i) => {
        cells[k] = h('b', { translate: 'no' }, '···');
        return h('div.ls-card', { style: `--i:${i}` }, h('i.ls-dot'), h('span.ls-ico', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24">${STAT_ICONS[k]}</svg>` }), soon(k), cells[k], h('span', name));
      })));
    const upText = (since) => {
      const m = Math.max(0, Math.floor((Date.now() - since) / 60_000));
      const d = Math.floor(m / 1440);
      const hh = Math.floor((m % 1440) / 60);
      return [d ? `${d}d` : '', d || hh ? `${hh}h` : '', `${m % 60}m`].filter(Boolean).join(' ');
    };
    const load = async () => {
      let s;
      try { s = await (await fetch('/api/stats')).json(); if (s.error) throw new Error(s.error); } catch { if (cells.servers.textContent === '···') box.remove(); return; }
      const put = (k, v) => { if (cells[k].textContent === v) return; const first = cells[k].textContent === '···'; cells[k].textContent = v; if (first) countUp(cells[k]); };
      for (const k of ['servers', 'users', 'channels', 'blacklist', 'raids', 'bots']) put(k, s[k] === null ? '—' : fmtNum(s[k]));
      put('ping', s.ping ? `${s.ping} ms` : '—');
      put('up', s.since ? upText(s.since) : '—');
      box.classList.toggle('on', !!s.on);
      if (s.users >= SOON.add.users || Date.now() >= SOON.until) box.querySelectorAll('.ls-soon').forEach((e) => e.remove());
    };
    load();
    const t = setInterval(() => { if (!box.isConnected) clearInterval(t); else if (!document.hidden) load(); }, 20_000);
    const back = () => { if (!box.isConnected) document.removeEventListener('visibilitychange', back); else if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', back);
    return box;
  }

  /** Iconos blancos de la portada (24×24). */
  const X_ICONS = {
    shield: STAT_ICONS.raids, robot: STAT_ICONS.bots, ban: STAT_ICONS.blacklist, users: STAT_ICONS.users, clock: STAT_ICONS.up, signal: STAT_ICONS.ping, folder: STAT_ICONS.channels,
    chart: '<rect x="3" y="12" width="4" height="8" rx="1.2"/><rect x="10" y="7" width="4" height="13" rx="1.2"/><rect x="17" y="3" width="4" height="17" rx="1.2"/>',
    bolt: '<path d="M13.6 1.8 4 13.6h6.4L9 22.2 20 9.600h-6.800z"/>',
    door: '<path d="M4 21V4.200C4 3 5 2 6.2 2h9.600C17 2 18 3 18 4.200V21h3v1.500H1.500V21z"/><circle class="hole" cx="14.3" cy="12.3" r="1.4"/>',
    trap: '<path class="line" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"/><circle cx="12" cy="12" r="4.3"/>',
    mask: '<path d="M2 6.500c3.2-.2 6.3.4 10 2 3.7-1.6 6.8-2.2 10-2 .3 6.5-2.3 11-6.4 11-1.7 0-2.6-1.5-3.6-1.500s-1.9 1.5-3.6 1.500C4.3 17.5 1.7 13 2 6.500z"/><path class="cut" d="M6.6 11.600c1-.6 2-.6 3 .2M14.4 11.800c1-.8 2-.8 3-.2"/>',
    search: '<path class="line" d="M10.5 3.500a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15.8 15.8 21 21"/>',
    crown: '<path d="M2 6.5 7 10l5-7 5 7 5-3.500L20 18H4zM4 19.500h16V22H4z"/>',
    gear: '<path class="line" d="M12 8.600a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.800zM12 2.500v3M12 18.500v3M2.5 12h3M18.5 12h3M5.3 5.300l2.1 2.100M16.6 16.600l2.1 2.100M5.3 18.700l2.1-2.100M16.6 7.400l2.1-2.1"/>',
    lock: '<path class="line" d="M7.5 11V7.500a4.5 4.5 0 0 1 9 0V11"/><rect x="4" y="10" width="16" height="12" rx="3"/><path class="cut" d="M12 14.500v3"/>',
    link: '<path class="line" d="M10 14a4.5 4.5 0 0 0 6.5.4l3-3a4.6 4.6 0 0 0-6.5-6.500L11.5 6.400M14 10a4.5 4.5 0 0 0-6.5-.4l-3 3a4.6 4.6 0 0 0 6.5 6.500l1.5-1.5"/>',
    key: '<path class="line" d="M8 11.500a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM11.3 12.7 20.5 3.500M16.5 7.500l3 3"/>',
    baby: '<circle cx="12" cy="7" r="4.5"/><path d="M3.5 22a8.5 8.5 0 0 1 17 0z"/>',
    radar: '<path class="line" d="M12 3a9 9 0 1 0 9 9M12 7.500a4.5 4.5 0 1 0 4.5 4.500M12 12l6.5-6.5"/>',
    chat: '<path d="M5 3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5.5 5v-5H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z"/><path class="cut" d="M8 10h.01M12 10h.01M16 10h.01"/>',
    grid: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    gem: '<path d="M6.5 3h11L22 9.5 12 22 2 9.500z"/><path class="cut thin" d="M2.5 9.500h19M9 9.500l3 11 3-11"/>',
    flag: '<path d="M4 2h2.200v20H4zM7.5 3.500H20l-3 4.7 3 4.800H7.500z"/>',
    plus: '<path class="line" d="M12 4.500v15M4.5 12h15"/>',
    check: '<path class="line" d="m5 12.5 4.5 4.500L19 7.5"/>',
    up: '<path class="line" d="M5 4.500h14M12 20V9.500M6.5 14.5 12 9l5.5 5.5"/>',
    menu: '<path class="line" d="M3.5 6.500h17M3.5 12h17M3.5 17.500h17"/>',
  };
  const xi = (k) => h('span.xi', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24">${X_ICONS[k]}</svg>` });
  const xKick = (icon, text) => h('div.x-kick', xi(icon), text);
  const xHead = (icon, kick, title, sub) => h('div.x-head', xKick(icon, kick), h('h2', title), sub ? h('p', sub) : null);

  /** Fondo fijo de la portada: cuadrícula, ondas y polvo. Solo dibujo, sin nada que calcular mientras se ve. */
  function xBackground() {
    const wave = (n, amp, gap, cls) => {
      let d = '';
      for (let i = 0; i < n; i++) {
        const y = 60 + i * gap, a = amp - i * (amp / n) * .8;
        d += `<path d="M-40 ${y + a}C160 ${y - a} 300 ${y - a * 1.2} 470 ${y + a * .4}S800 ${y + a * 1.7} 1040 ${y - a * .5}" style="opacity:${(.9 - i / n * .7).toFixed(2)}"/>`;
      }
      return `<svg class="x-wave ${cls}" viewBox="0 0 1000 300" preserveAspectRatio="none">${d}</svg>`;
    };
    return h('div.x-bg', { 'aria-hidden': 'true', html: `<i class="x-grid"></i>${wave(9, 70, 13, 'a')}${wave(12, 90, 11, 'b')}<i class="x-dust"></i>` });
  }

  function renderLanding() {
    const err = new URLSearchParams(location.search).get('error');
    const errors = {
      state: 'La sesión de inicio caducó. Vuelve a intentarlo.',
      oauth: 'Discord no ha aceptado el inicio de sesión. Revisa CLIENT_SECRET y la URL de redirección.',
      session: 'No se pudo crear la sesión.',
      config: 'Falta configurar el panel (CLIENT_SECRET). Mira la guía.',
    };
    // Vista de cómo avisa ASTRIX en Discord (el banner es el mismo que manda el bot)
    const ansi = (lines) => h('pre.dc-ansi', lines.map(([c, t]) => h('span', { class: c }, t + '\n')));
    const demoEmbed = h('div.dc', h('div.dc-msg',
      h('span.dc-ava', h('img', { src: '/brand-logo', alt: '' })),
      h('div', { style: 'flex:1;min-width:0' },
        h('div', h('span.dc-name', BRAND), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 03:12')),
        h('div.dc-embed.black',
          h('div.t', '🍯 CANAL TRAMPA ACTIVADO ・ intruso cazado'),
          ansi([['r', '█▓▒░ INTRUSIÓN DETECTADA · CANAL TRAMPA ░▒▓█'], ['y', '▶ INTRUSO: nitro_free_gift'], ['g', '▶ ESTADO: NEUTRALIZADO · BANEADO']]),
          h('div.dc-fields',
            h('div', h('b', '👤 Usuario'), h('span', '@nitro_free_gift')),
            h('div', h('b', '📅 Cuenta creada'), h('span', 'hace 2 horas')),
            h('div', h('b', '⚖️ Medida'), h('span', '⛔ Baneado'))),
          h('img.dc-banner', { src: '/sec-banner/trampa.jpg', alt: '', loading: 'lazy' }),
          h('div.f', '🛡️ ASTRIX Security · Canal trampa')))));

    const SEC = [
      ['bomb', '255,77,109', 'Antinuke', 'Si alguien empieza a borrar canales, roles o a banear a todos, el bot le quita los permisos en segundos, deshace sus baneos y recupera lo que ha borrado.'],
      ['siren', '96,140,255', 'Antirraid', 'Entradas masivas de cuentas → fuera al momento y el servidor se cierra solo hasta que pase el raid.'],
      ['verify', '52,211,153', 'Escudo', 'Caza estafas de Nitro, phishing, IP loggers, archivos peligrosos, cuentas y webhooks hackeados.'],
      ['trap', '255,176,32', 'Canal trampa', 'Un canal en el que nadie debe escribir: los bots de spam caen al primer mensaje.'],
      ['mask', '192,132,252', 'Antisuplantación', 'Nadie puede hacerse pasar por el staff, el dueño o el bot, aunque use letras trucadas.'],
      ['scan', '74,222,128', 'Escáner con nota', 'Revisa permisos, roles, bots, webhooks y ajustes, te da una nota de 0 a 100 y arregla lo básico con un botón.'],
    ];
    const CHIPS = [['bolt', 'Antinuke'], ['door', 'Antirraid'], ['shield', 'Escudo antiestafas'], ['trap', 'Canal trampa'], ['mask', 'Antisuplantación'], ['crown', 'Permisos peligrosos'], ['gear', 'Ajustes protegidos'], ['robot', 'Bots no autorizados'], ['lock', 'Cierre de emergencia'], ['baby', 'Cuentas nuevas'], ['search', 'Escáner con nota'], ['link', 'Enlaces maliciosos'], ['ban', 'Lista negra global'], ['folder', 'Copia de seguridad']];
    const card = (cls, i, icon, t, d) => h(`div.x-card.${cls}`, h('span.x-num', { translate: 'no' }, String(i + 1).padStart(2, '0')), h('span.x-tile', xi(icon)), h('b', t), h('p', d));
    const mini = (icon, t, d) => h('div.x-card.mini', h('span.x-tile', xi(icon)), h('div', h('b', t), h('p', d)));
    const plan = (cls, name, price, note, items, btn) => h(`div.x-card.plan${cls}`, cls ? h('span.x-ribbon', 'Sin límites') : null,
      h('small', name), h('b', price), h('p', note), h('ul', items.map((t) => h('li', xi('check'), h('span', t)))), h('p.plan-more', '…y mucho más'), btn);

    // Páginas públicas (src/web/seoPages.js): enlaces de verdad, para las personas y para los buscadores
    const en = window.astrixI18n?.lang === 'en';
    const PAGES = {
      es: [['/bot-seguridad-discord', 'Bot de seguridad'], ['/antiraid-discord', 'Antiraid'], ['/antinuke-discord', 'Antinuke'], ['/que-hacer-raid-discord', 'Qué hacer en un raid'], ['/proteger-servidor-discord', 'Proteger tu servidor'], ['/bot-tickets-discord', 'Tickets'], ['/bot-verificacion-discord', 'Verificación'], ['/bot-roleplay-discord', 'Roleplay y ER:LC'], ['/comandos', 'Comandos'], ['/privacidad', 'Privacidad'], ['/condiciones', 'Condiciones']],
      en: [['/en/discord-security-bot', 'Security bot'], ['/en/discord-anti-raid-bot', 'Anti-raid'], ['/en/discord-anti-nuke-bot', 'Anti-nuke'], ['/en/what-to-do-discord-raid', 'What to do in a raid'], ['/en/how-to-protect-discord-server', 'Protect your server'], ['/en/discord-ticket-bot', 'Tickets'], ['/en/discord-verification-bot', 'Verification'], ['/en/erlc-roleplay-discord-bot', 'Roleplay & ER:LC'], ['/comandos', 'Commands'], ['/en/privacy', 'Privacy'], ['/en/terms', 'Terms']],
    };
    const LINKS = [['cifras', 'Cifras', 'chart'], ['seguridad', 'Seguridad', 'shield'], ['simulacro', 'Simulacro', 'bolt'], ['funciones', 'Funciones', 'grid'], ['planes', 'Planes', 'gem'], ['empezar', 'Cómo empezar', 'flag']];
    const jump = (id, t, icon) => h('a', { href: `#${id}`, onclick: (e) => { e.preventDefault(); menu(false); document.getElementById(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); } }, icon ? xi(icon) : null, t);
    const burger = h('button.x-burger', { type: 'button', 'aria-label': 'Menú', 'aria-expanded': 'false', onclick: () => menu(!nav.classList.contains('open')) }, xi('menu'));
    const nav = h('nav.l-nav',
      h('div.x-bar',
        h('a.brand', { href: '/inicio', onclick: (e) => { e.preventDefault(); menu(false); window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); } }, emblem(), h('span.name-full', BRAND)),
        h('div.l-links', LINKS.map(([id, t]) => jump(id, t))),
        h('div.spacer'), langSwitch(), h('a.btn.small.white.x-in', { href: '/login' }, 'Entrar'), burger),
      h('div.x-menu', LINKS.map(([id, t, i]) => jump(id, t, i)), h('a.btn.white', { href: '/login' }, 'Entrar'), h('a.btn', { href: '/invite' }, 'Añadir a Discord')));
    function menu(on) { nav.classList.toggle('open', on); burger.setAttribute('aria-expanded', String(on)); }

    const toTop = h('button.x-top', { type: 'button', 'aria-label': 'Volver arriba', onclick: () => window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }) }, xi('up'));
    const onScroll = () => { if (!toTop.isConnected) window.removeEventListener('scroll', onScroll); else toTop.classList.toggle('on', window.scrollY > 700); };

    $app.replaceChildren(h('div.landing', xBackground(), nav,
      h('section.hero',
        logoStage(h('div.stage3d', { 'aria-hidden': 'true' }, h('i.x-ring'), h('i.x-ring'), h('i.x-ring'))),
        h('div.x-pill', h('i'), 'Protección activa 24/7'),
        h('h1', 'El bot de seguridad', h('br'), 'que protege tu servidor'),
        h('p.sub', 'ASTRIX vigila tu Discord las 24 horas: frena raids, nukes, estafas y bots maliciosos sin que nadie tenga que estar despierto. Y también lleva tickets, sanciones, bienvenidas, economía y sorteos. Todo se configura desde esta web.'),
        err ? h('div.alert', '⚠️ ', errors[err] || 'Ha ocurrido un error al iniciar sesión.') : null,
        h('div.cta',
          h('a.btn.big.white', { href: '/login' }, 'Iniciar sesión con Discord'),
          h('a.btn.big.dark', { href: '/invite' }, xi('plus'), 'Añadir a Discord')),
        h('div#setup')),
      liveStats(xHead('chart', 'En directo', 'ASTRIX en cifras', 'Datos reales, sacados del bot mientras miras esta página.')),
      h('section.x-sec#seguridad',
        xHead('shield', 'Seguridad', 'Seguridad de verdad, no de adorno', 'Cada protección actúa sola, avisa al staff con todo el detalle y queda registrada.'),
        h('div.x-fort',
          h('img', { src: '/promo/escudo.webp', alt: '', width: 1600, height: 900, loading: 'lazy' }),
          h('div', h('h3', 'Lo de fuera, fuera'), h('p', 'Tus canales, tus roles y tu gente quedan dentro. Los ataques se rompen contra ASTRIX.'))),
        h('div.x-sec6', SEC.map(([a, c, t, d]) => h('div.x-card.guard', { style: `--c:${c}` }, h('div.fa', { 'aria-hidden': 'true' }, art(a)), h('div', h('b', t), h('p', d)))))),
      h('section.x-sec.x-split.flip#mente',
        h('div.x-shot', h('img', { src: '/sec-banner/mente.jpg', alt: '', loading: 'lazy', width: 1400, height: 560 })),
        h('div', h('h2', 'Piensa antes de actuar'),
          h('p', 'Otros bots solo cuentan. ASTRIX aprende cómo trabaja tu staff, nota lo que no encaja, lo investiga y decide. Si se equivoca, lo deshaces con un botón y aprende de ti.'),
          h('ul.x-list', ['Busca quién le dio el poder a quien ataca', 'Nunca castiga al dueño ni a su gente de confianza', 'Te explica por qué ha decidido cada cosa'].map((t) => h('li', xi('check'), h('span', t)))))),
      window.AstrixDrill ? h('section.x-sec.wide#simulacro',
        xHead('bolt', 'Simulacro en directo', 'Atácalo. A ver si puedes.', 'Lanza 12 ataques contra un servidor de muestra. Lo que ves lo decide el mismo código que protege a los de verdad.'),
        window.AstrixDrill.demo(h, { calm })) : null,
      h('section.x-sec',
        xHead('radar', 'Cómo funciona', 'Un ataque, tres pasos', 'Todo pasa en segundos y sin que el staff tenga que hacer nada.'),
        h('div.x-grid3',
          card('mid', 0, 'radar', 'Lo ve', 'Mira quién entra, qué se escribe y qué se toca: canales, roles, permisos y webhooks.'),
          card('mid', 1, 'search', 'Lo comprueba', 'Lo compara con la lista negra global, los enlaces de estafa conocidos y la forma de actuar de los raids.'),
          card('mid', 2, 'ban', 'Lo frena', 'Banea al atacante, borra lo que ha hecho y recupera lo que ha roto. Luego os lo cuenta.')),
        h('div.x-inc', h('small', 'Protecciones incluidas'), h('div.x-chips', CHIPS.map(([ic, t]) => h('span', xi(ic), t))))),
      h('section.x-sec.x-split',
        h('div.x-shot', h('img', { src: '/sec-banner/amenaza.jpg', alt: '', loading: 'lazy' })),
        h('div', h('span.x-box', 'Antiestafas'), h('h2', 'Las estafas no llegan a tu gente'),
          h('p', 'Muchas cuentas robadas empiezan con un enlace falso en un chat. ASTRIX lo borra al momento y avisa al staff.'),
          mini('link', 'Enlaces disfrazados', 'Detecta los que ponen una web conocida y te llevan a otra.'),
          mini('key', 'Claves a salvo', 'Si alguien pega el token de un bot o un webhook en un chat, se borra al momento.'),
          mini('baby', 'Raids lentos', 'Caza cuentas hechas en serie aunque entren poco a poco, sin cerrar la puerta a los demás.'))),
      h('section.x-sec.x-split.flip',
        h('div.x-mock', h('div.mock-bar', h('i'), h('i'), h('i'), h('span.mock-title', '# 🛡️・antirraid')), demoEmbed),
        h('div', h('span.x-box', 'Canal trampa'), h('h2', 'Así cae un intruso'),
          h('p', 'Una cuenta escribe en el canal trampa. ASTRIX la banea, borra sus mensajes y avisa al staff con todos los datos. Tú solo lo lees al día siguiente.'),
          h('ul.x-list', ['Baneo y limpieza automáticos', 'Aviso con usuario, motivo y medida tomada', 'Queda guardado en el panel'].map((t) => h('li', xi('check'), h('span', t)))))),
      h('section.x-sec#funciones',
        xHead('grid', 'Todo en uno', 'Todo lo que necesita vuestro servidor', 'Cada módulo se activa, se configura y se publica desde el panel.'),
        h('div.x-mods', FEATURES.map(([a, , t, d]) => h('div.x-card.mod', h('div.fa', { 'aria-hidden': 'true' }, art(a)), h('b', t), h('p', d))))),
      h('section.x-sec.wide#mensajes',
        xHead('chat', 'Mensajes', 'Mensajes que la gente se para a mirar', 'Cada anuncio, sorteo o votación sale con su imagen en 3D, con el nombre y el logo de vuestro servidor.'),
        h('div.x-shots', ['sorteo', 'servidor', 'turnos', 'encuesta', 'tickets', 'evento', 'sugerencias', 'ganador'].map((k) => h('div.x-shot', h('img', { src: `/banner/${k}.jpg`, alt: '', loading: 'lazy', width: 1400, height: 560 }))))),
      h('section.x-sec#planes',
        xHead('gem', 'Planes', 'Empieza gratis', 'Antinuke, antirraid y canal trampa son gratis para todos. Premium suma el resto.'),
        h('div.x-plans',
          plan('', 'Plan gratis', 'Gratis', 'Hasta 1.000 miembros por servidor.', ['Antinuke y antirraid', 'Canal trampa y cierre de emergencia', 'Copia y recuperación de canales y roles', 'Lista negra global', 'Verificación con captcha', 'Tickets, sanciones y bienvenidas', 'Automoderación y registros', 'DNI, turnos, sorteos y encuestas'], h('a.btn.big.dark', { href: '/invite' }, 'Añadir a Discord')),
          plan('.top', 'Premium', 'Premium', 'Con un código, o hasta 14 días gratis trayendo servidores.', ['Sin máximo de miembros', 'Escudo antiestafas e IA', 'Servidor montado con plantillas', 'ER:LC en directo', 'Economía completa', 'Formularios y avisos de voz', 'Conexión con tu PDA', 'Bot con tu marca', 'Todo lo del plan gratis'], h('a.btn.big.white', { href: '/login' }, 'Verlo en el panel')))),
      h('section.x-sec#empezar',
        xHead('flag', 'Tres pasos', 'Cómo empezar', 'Tres pasos y el bot queda funcionando en vuestro servidor.'),
        h('div.x-grid3',
          card('mid', 0, 'plus', 'Añade el bot', 'Pulsa «Añadir a Discord», elige vuestro servidor y autoriza. Los permisos ya vienen marcados.'),
          card('mid', 1, 'users', 'Inicia sesión', 'Entra con tu cuenta de Discord. Solo verás los servidores que puedes administrar.'),
          card('mid', 2, 'gear', 'Configura y publica', 'Elige canales y roles, mira la vista previa y publica los paneles con un botón.'))),
      h('footer.x-foot',
        h('span.x-seal', emblem()),
        h('strong', { translate: 'no' }, BRAND),
        h('p', 'Seguridad para comunidades de Discord: antirraid, antinuke, verificación, moderación y copias de seguridad.'),
        h('div.x-chips', LINKS.map(([id, t, i]) => jump(id, t, i))),
        h('a.btn.dark.x-add', { href: '/invite' }, 'Añadir a Discord'),
        h('nav.x-pages', { 'aria-label': 'Más sobre ASTRIX', translate: 'no' }, PAGES[en ? 'en' : 'es'].map(([u, t]) => h('a', { href: u }, t))),
        h('small', `${BRAND} · Creado por Lafu`, ' · ', h('a', { href: '#/apelar', onclick: (e) => { e.preventDefault(); localStorage.setItem('castell:after', 'apelar'); location.href = '/login'; } }, 'Apelar la lista negra')),
        h('div.x-word', { 'aria-hidden': 'true', translate: 'no' }, BRAND)),
      toTop));
    window.addEventListener('scroll', onScroll, { passive: true });
    showSetup();
  }

  /** Si falta algo de la instalación (Vercel), lo muestra en la portada con los pasos. */
  async function showSetup() {
    let st;
    try {
      st = (await (await fetch('/api/health', { cache: 'no-store' })).json()).setup;
    } catch {
      return;
    }
    const box = document.getElementById('setup');
    if (!st || !box) return;
    const items = [
      ['database', 'Base de datos conectada', 'Falta DATABASE_URL (la dirección de la base de datos) en los ajustes de la web.'],
      ['token', 'DISCORD_TOKEN', 'Portal de Discord → tu aplicación → Bot → Reset Token.'],
      ['clientId', 'CLIENT_ID', 'Portal de Discord → General Information → Application ID.'],
      ['clientSecret', 'CLIENT_SECRET', 'Portal de Discord → OAuth2 → Client Secret.'],
      ['publicKey', 'PUBLIC_KEY', 'Portal de Discord → General Information → Public Key.'],
    ];
    if (st.token) items.push(['tokenValid', 'Discord acepta el DISCORD_TOKEN', 'Portal de Discord → Bot → Reset Token, cópialo entero y cámbialo en los ajustes de la web.']);
    if (st.tokenValid) {
      items.push(
        ['sameApp', 'CLIENT_ID es de la misma aplicación que el token', 'El token es de otra aplicación: todas las claves tienen que ser de la misma.'],
        ['publicKeyMatches', 'La Public Key es la de esa aplicación', 'Copia la Public Key de General Information de la aplicación del token.'],
        ['interactionsUrl', 'Interactions Endpoint URL puesta en Discord', 'Portal → General Information → Interactions Endpoint URL (dirección de abajo).'],
        ['redirectUrl', 'Redirect de OAuth2 puesto en Discord', 'Portal → OAuth2 → Redirects (dirección de abajo).'],
        ['noCodeGrant', '«Requires OAuth2 Code Grant» desactivado', 'Portal → Bot → desactiva «Requires OAuth2 Code Grant».'],
      );
    }
    if (items.every(([k]) => st[k])) return;
    const copy = (text) => h('button.btn.small', {
      onclick: async (ev) => {
        await navigator.clipboard?.writeText(text).catch(() => {});
        ev.target.textContent = '✔ Copiado';
      },
    }, 'Copiar');
    box.replaceChildren(h('div.setup-card',
      h('b', '🛠️ Falta terminar la instalación'),
      h('ul', items.map(([k, label, help]) => h(`li${st[k] ? '.ok' : ''}`, h('span.dot', st[k] ? '✔' : '✖'), h('div', h('b', label), st[k] ? null : h('small', help))))),
      st.vercel ? h('div.setup-urls',
        h('small', 'Pega estas direcciones en el portal de Discord:'),
        h('div.url-row', h('span', 'Interactions Endpoint URL'), h('code', `${location.origin}/interactions`), copy(`${location.origin}/interactions`)),
        h('div.url-row', h('span', 'OAuth2 → Redirects'), h('code', `${location.origin}/callback`), copy(`${location.origin}/callback`))) : null,
      h('small.muted', 'Las claves se ponen en el hosting de la web, en Settings → Environment Variables.')));
  }

  function renderError(msg) {
    $app.replaceChildren(h('div.landing', h('div.glow.a'), h('div.container', { style: 'position:relative;z-index:2;max-width:520px;padding-top:120px;text-align:center' },
      h('div.alert', '⚠️ ', msg), h('a.btn', { href: '/' }, 'Reintentar'))));
  }

  /** Aviso para todo el mundo cuando el creador ha apagado ASTRIX en todos los servidores. */
  const powerText = (p) => h('div', h('b', 'ASTRIX está apagado ahora mismo'), h('p', p.until ? `Lo ha apagado su creador. Vuelve solo el ${fmtDate(p.until)}. Hasta entonces no protege, no modera y no se pueden guardar cambios.` : 'Lo ha apagado su creador. Hasta que vuelva no protege, no modera y no se pueden guardar cambios.'));
  const powerBar = () => h('div.power-bar', { role: 'status', hidden: state.me?.power ? null : 'hidden' }, window.AstrixIcon('power'), state.me?.power ? powerText(state.me.power) : null);
  function showPower(p) {
    if (state.me) state.me.power = p;
    const old = document.querySelector('.power-bar');
    if (old) old.replaceWith(powerBar());
  }
  function topbar(extra) {
    const u = state.me?.user;
    return h('div.topbar',
      extra,
      h('div.brand', { onclick: () => go('#/') }, emblem(), h('div', h('span.name-full', BRAND), h('small', 'Bot de seguridad'))),
      h('div.spacer'),
      langSwitch(),
      u ? h('div.user-chip', imgOr(userAvatar(u), (u.globalName || u.username)[0]), h('span.uname', u.globalName || u.username), h('a.btn.small.ghost', { href: '/logout', title: 'Cerrar sesión', onclick: () => { localStorage.removeItem('castell:auto'); localStorage.removeItem('castell:lastGuild'); } }, 'Salir')) : null);
  }

  // ───────────────────────── Servidores ─────────────────────────
  // Pedir acceso al panel de un servidor donde ya está el bot (con otra cuenta, sin permisos)
  async function askAccess(g, btn) {
    const run = async () => {
      try {
        const r = await api('POST', `/access-request/${g.id}`);
        if (r.already) { toast('¡Ya tienes acceso!', 'ok'); go(`#/g/${g.id}`); return; }
        g.requested = true;
        toast('Solicitud enviada al equipo del servidor', 'ok');
        renderServers();
      } catch (e) { toast(e.message, 'error'); }
    };
    return btn ? busy(btn, run) : run();
  }
  function noAccessHelp(g) {
    const id = state.me.user.id;
    modal('🔑 Acceso al panel', h('div.access-help',
      h('p', `El bot ya está en ${g.name}: no hace falta volver a meterlo. Solo falta que alguien del equipo te dé acceso al panel con esta cuenta.`),
      h('ol',
        h('li', 'Pulsa «Pedir acceso»: le saldrá tu solicitud en el panel, en «👥 Equipo del panel», y la aceptan con un clic.'),
        h('li', 'O pásale tu ID para que te añada a mano:')),
      h('div.mw-row', h('code.mw-url', id), h('button.btn.small', { onclick: () => { navigator.clipboard?.writeText(id); toast('ID copiado', 'ok'); } }, '📋 Copiar')),
      h('p.muted', 'Cuando te acepten, pulsa 🔄 Actualizar y el servidor se abrirá directamente.')), {
      okText: g.requested ? 'Entendido' : '🔑 Pedir acceso',
      onOk: g.requested ? null : () => askAccess(g, null),
    });
  }
  /** Insignia y marco de los servidores que han donado a ASTRIX. */
  const donBadge = (l) => (l ? h('span.don-badge', { style: `--dc:${l.color}`, title: 'Este servidor apoya a ASTRIX' }, `${l.icon} `, h('span', l.name)) : null);
  const frameCls = (l) => (l && l.key !== 'colaborador' ? `.don-frame.f-${l.key}` : '');

  function guildCard(g) {
    if (g.botIn && g.noAccess) {
      return h('div.guild-card.locked',
        h('div.banner', g.icon ? h('img', { src: `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128`, alt: '' }) : null),
        h('div.body',
          guildIcon(g),
          h('div.info',
            h('div.name', { title: g.name }, g.name),
            h('div.meta', h('span.badge.ok', '● Bot activo'), h('span.badge.lock', g.requested ? '⏳ Solicitud enviada' : '🔒 Sin acceso'))),
          g.requested
            ? h('button.btn', { onclick: () => noAccessHelp(g) }, '⏳ Esperando…')
            : h('button.btn.primary', { onclick: (e) => askAccess(g, e.currentTarget) }, '🔑 Pedir acceso'),
          h('button.btn.small.ghost.help-btn', { title: '¿Cómo funciona?', onclick: () => noAccessHelp(g) }, '?')));
    }
    return h(`div.guild-card${g.botIn ? '' : '.off'}${frameCls(g.supporter)}`,
      h('div.banner', g.icon ? h('img', { src: `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128`, alt: '' }) : null),
      h('div.body',
        guildIcon(g),
        h('div.info',
          h('div.name', { title: g.name }, g.name),
          h('div.meta', g.botIn
            ? [h('span.badge.ok', '● Bot activo'), donBadge(g.supporter), g.members ? h('span', `${fmtNum(g.members)} miembros`) : null]
            : h('span.badge', 'Sin el bot'))),
        g.botIn
          ? h('button.btn.primary', { onclick: () => go(`#/g/${g.id}`) }, 'Abrir panel →')
          : h('a.btn', { href: `/invite?guild=${g.id}` }, '➕ Invitar el bot')));
  }

  function renderServers() {
    const { guilds, bot } = state.me;
    const withBot = guilds.filter((g) => g.botIn && !g.noAccess);
    const locked = guilds.filter((g) => g.botIn && g.noAccess);
    const without = guilds.filter((g) => !g.botIn);
    const diagBox = h('div');
    if ((!withBot.length && !locked.length) || bot?.mismatch) setTimeout(() => runDiag(diagBox, { auto: true }), 0);
    const refresh = async (ev) => {
      const btn = ev?.currentTarget;
      if (btn) btn.disabled = true;
      try {
        state.me = await api('GET', '/me?fresh=1');
        if (state.me.relogin) { location.href = '/login?auto=1'; return; }
        if (!location.hash.startsWith('#/g/')) renderServers();
        toast('Lista de servidores actualizada', 'ok');
      } catch (e) { toast(e.message, 'error'); } finally { if (btn) btn.disabled = false; }
    };
    const addedId = new URLSearchParams(location.search).get('added');
    if (addedId) history.replaceState(null, '', `/panel${location.hash}`);
    const added = addedId ? withBot.find((g) => g.id === addedId) : null;
    const gone = state.botGone || new URLSearchParams(location.search).get('botgone');
    if (new URLSearchParams(location.search).has('botgone')) history.replaceState(null, '', `/panel${location.hash}`);
    state.botGone = null;
    const goneName = gone ? (guilds.find((g) => g.id === gone)?.name || 'ese servidor') : null;
    const section = (title, list) => (list.length ? [h('div.section-label', title, h('span', String(list.length))), h('div.guilds', list.map(guildCard))] : null);
    $app.replaceChildren(topbar(), h('div.container.servers-page', powerBar(),
      h('div.page-head',
        h('div', h('h1.page-title', 'Tus servidores'), h('p.page-sub', 'Elige un servidor para configurar el bot. Solo salen los servidores que puedes administrar.')),
        h('div.page-actions',
          h('a.btn.small', { href: '/inicio', target: '_blank', rel: 'noopener' }, 'Web de ASTRIX ↗'),
          h('button.btn.small', { onclick: () => runDiag(diagBox), title: 'Comprobar con Discord que todo está bien puesto' }, '🔍 Comprobar'),
          h('button.btn.small', { onclick: refresh, title: 'Volver a cargar la lista de servidores' }, '🔄 Actualizar'))),
      bot ? h('div.bot-strip',
        imgOr(bot.avatar, (bot.name || 'B')[0]),
        h('div.grow', h('b', bot.name), h('small', h('span.live-dot'), withBot.length ? `En línea · en ${withBot.length} de tus servidores` : locked.length ? `En línea · ya está en ${locked.length === 1 ? locked[0].name : `${locked.length} de tus servidores`}` : 'En línea · todavía no está en ninguno de tus servidores')),
        art('astrix', 'strip-art'),
        h('a.btn.small', { href: '/invite' }, '➕ Añadir a otro servidor')) : null,
      added ? h('div.callout.ok',
        h('div.callout-icon', '✅'),
        h('div.grow', h('b', `ASTRIX ya está en ${added.name}`), h('p', 'La seguridad ya viene activada. Abre el panel para configurar el resto cuando quieras.')),
        h('button.btn.primary', { onclick: () => go(`#/g/${added.id}`) }, 'Abrir panel →')) : null,
      gone ? h('div.callout.danger',
        h('div.callout-icon', '⚠️'),
        h('div',
          h('b', `El bot ha entrado en ${goneName}, pero ya no está dentro`),
          h('p', 'Discord confirmó la invitación, pero al comprobarlo justo después el bot ya había salido. El bot no se va solo: alguien o algo lo ha expulsado. Para saber quién, en Discord abre Ajustes del servidor → Registro de auditoría y mira las últimas entradas de «Expulsar» o «Añadir bot».'),
          h('p', `Si es un bot de seguridad (anti-raid / anti-nuke), añade «${state.me.bot.name}» a su lista blanca o pide al dueño del servidor que lo invite él, y vuelve a pulsar «Invitar el bot».`))) : null,
      diagBox,
      locked.length ? h('div.callout',
        h('div.callout-icon', '🔑'),
        h('div', h('b', locked.length === 1 ? `El bot ya está en ${locked[0].name}: no hace falta volver a meterlo` : `El bot ya está en ${locked.length} de tus servidores: no hace falta volver a meterlo`),
          h('p', 'Con esta cuenta todavía no tienes acceso al panel. Pulsa «🔑 Pedir acceso» y el dueño o un administrador te acepta desde «👥 Equipo del panel». También pueden añadirte ellos directamente con tu ID.'))) : null,
      !withBot.length && !locked.length && state.me.botGuildCount > 0 && !gone ? h('div.callout.warn',
        h('div.callout-icon', '🔑'),
        h('div', h('b', `El bot ya está en ${state.me.botGuildCount === 1 ? '1 servidor' : `${state.me.botGuildCount} servidores`}, pero en ninguno tienes permiso para configurarlo`),
          h('p', 'Para que salga aquí necesitas en ese servidor ser el dueño, tener Administrador o «Gestionar servidor», o un rol de los «Roles del panel». Pide a quien lo tenga que te lo dé y pulsa 🔄 Actualizar.'))) : null,
      !withBot.length && !state.me.botGuildCount && guilds.length && !gone ? h('div.callout',
        h('div.callout-icon', '👉'),
        h('div', h('b', 'Falta un paso: meter el bot en vuestro servidor'), h('p', 'Pulsa «Invitar el bot» en vuestro servidor, elige «Autorizar» en Discord y volverás aquí con el panel abierto.'))) : null,
      guilds.length
        ? [section('Con el bot', withBot), section('El bot ya está · pide acceso', locked), section('Puedes añadir el bot', without)]
        : h('div.card.empty-state', h('div.big', '🏝️'), h('p', 'No tienes servidores que puedas gestionar todavía.'), h('a.btn.primary', { href: '/invite' }, 'Añadir el bot a un servidor'))));
  }

  /** Comprobación real de la instalación (pregunta a Discord). */
  async function runDiag(box, { auto = false } = {}) {
    box.replaceChildren(h('div.diag', h('div.diag-head', h('span.spin-sm'), h('b', 'Comprobando con Discord…'))));
    let d;
    try {
      d = await api('GET', '/diag');
    } catch (e) {
      box.replaceChildren(h('div.alert', h('div', '⚠️ ', e.message)));
      return;
    }
    const bad = d.checks.filter((c) => !c.ok && !c.optional);
    const warn = d.checks.filter((c) => !c.ok && c.optional);
    const list = h('ul.diag-list', d.checks.map((c) => h(`li.${c.ok ? 'ok' : (c.optional ? 'warn' : 'bad')}`,
      h('span.dot', c.ok ? '✔' : (c.optional ? '!' : '✖')), h('div', h('b', c.label), c.help ? h('small', c.help) : null))));
    const open = bad.length > 0 || !auto;
    const details = h('div.diag-body', { hidden: !open }, d.app ? h('small.muted', `Aplicación «${d.app.name}» · ID ${d.app.id}`) : null, list);
    const toggle = h('button.btn.small.ghost', { onclick: () => { details.hidden = !details.hidden; toggle.textContent = details.hidden ? 'Ver detalles' : 'Ocultar'; } }, open ? 'Ocultar' : 'Ver detalles');
    const title = bad.length
      ? `${bad.length} cosa${bad.length > 1 ? 's' : ''} por arreglar en la instalación`
      : (warn.length ? 'Instalación correcta (con un aviso)' : 'Instalación correcta: todo comprobado con Discord');
    box.replaceChildren(h(`div.diag.${bad.length ? 'bad' : (warn.length ? 'warn' : 'ok')}`,
      h('div.diag-head', h('span.diag-ico', bad.length ? '✖' : '✔'), h('b.grow', title), toggle),
      details));
  }

  // Al volver a la pestaña (p. ej. tras crear un servidor o invitar el bot en otra), se actualiza la lista sola
  let lastFocusRefresh = 0;
  window.addEventListener('focus', async () => {
    if (!state.me || state.guild || location.hash.startsWith('#/g/') || Date.now() - lastFocusRefresh < 5000) return;
    lastFocusRefresh = Date.now();
    try {
      state.me = await api('GET', '/me?fresh=1');
      if (!state.guild && !location.hash.startsWith('#/g/')) renderServers();
    } catch { /* sin conexión */ }
  });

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
    { key: 'd-forms', icon: '📝', name: 'Respuestas de formularios' },
    { key: 'd-exams', icon: '🎓', name: 'Notas publicadas' },
  ];

  function renderGuild() {
    const G = state.guild;
    const groups = [];
    for (const m of G.schema) {
      let grp = groups.find((x) => x.name === m.group);
      if (!grp) groups.push(grp = { name: m.group, items: [] });
      grp.items.push(m);
    }
    const ico = window.AstrixIcon;
    const overlay = h('div.overlay');
    const sidebar = h('aside.sidebar');
    const closeSide = () => { sidebar.classList.remove('open'); overlay.classList.remove('show'); };
    overlay.addEventListener('click', closeSide);
    /** Una línea del menú: icono, nombre y lo que lleve a la derecha. */
    const row = (key, name, find, ...right) => {
      const on = state.page === key;
      const href = `#/g/${G.guild.id}/${key}`;
      return h(`a.side-link${on ? '.active' : ''}`, {
        href, 'data-search': find.toLowerCase(), 'aria-current': on ? 'page' : null,
        onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); closeSide(); go(href); },
      }, ico(key), h('span.side-name', name), right);
    };
    const link = (key, name, group, enabled, star) => row(key, name, `${name} ${group}`,
      star ? h('span.side-prem', { title: 'ASTRIX Premium' }, ico('premium')) : null,
      enabled === undefined ? null : h(`span.dot${enabled ? '.on' : ''}`, { title: enabled ? 'Activado' : 'Desactivado' }));

    const search = h('input', { type: 'search', placeholder: 'Buscar módulo…', 'aria-label': 'Buscar módulo…' });
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      for (const el of sidebar.querySelectorAll('.side-link[data-search]')) el.classList.toggle('hidden', !!q && !el.dataset.search.includes(q));
      for (const el of sidebar.querySelectorAll('.side-group')) {
        let n = el.nextElementSibling;
        let any = false;
        while (n && !n.classList.contains('side-group')) { if (n.classList.contains('side-link') && !n.classList.contains('hidden')) any = true; n = n.nextElementSibling; }
        el.classList.toggle('hidden', !any);
      }
    });

    // Menú plegado: solo los iconos (se recuerda en este navegador). En el móvil siempre va entero
    const layout = h('div.layout');
    const foldBtn = h('button.side-fold', { type: 'button', onclick: () => fold(!layout.classList.contains('mini')) });
    const fold = (mini) => {
      layout.classList.toggle('mini', mini);
      localStorage.setItem('astrix:menu', mini ? 'mini' : '');
      const text = mini ? 'Abrir el menú' : 'Plegar el menú';
      foldBtn.replaceChildren(ico(mini ? 'unfold' : 'fold'));
      foldBtn.setAttribute('aria-label', text);
      foldBtn.setAttribute('aria-expanded', String(!mini));
      if (mini && search.value) { search.value = ''; search.dispatchEvent(new Event('input')); }
      hint(null);
    };
    // Plegado, el nombre sale al lado al pasar por encima
    const tip = h('div.side-tip', { role: 'presentation' });
    const hint = (el) => {
      const text = el && layout.classList.contains('mini') ? el.querySelector('.side-name')?.textContent || el.getAttribute('aria-label') : '';
      tip.classList.toggle('show', !!text);
      if (!text) return;
      const r = el.getBoundingClientRect();
      tip.textContent = text;
      tip.style.top = `${r.top + r.height / 2}px`;
      tip.style.left = `${r.right + 16}px`;
    };
    const over = (e) => hint(e.target.closest('.side-link, .side-fold, .side-find, .side-guild'));
    for (const ev of ['pointerover', 'focusin']) sidebar.addEventListener(ev, over);
    for (const ev of ['pointerleave', 'focusout']) sidebar.addEventListener(ev, () => hint(null));

    const list = h('nav.side-scroll', { 'aria-label': 'Menú' },
      row('donate', 'Donaciones', 'donaciones donar apoyar astrix', G.supporter ? h('span.don-badge.mini', { style: `--dc:${G.supporter.color}` }, G.supporter.name) : h('span.side-pill', 'Apoyar')),
      row('gana', 'Gana Premium', 'gana premium gratis enlace invitar traer servidores promocionar regalo', h('span.side-pill.gold', 'Gratis')),
      // En otra pestaña: así no se pierde lo que se esté cambiando en el panel
      h('a.side-link', { href: '/inicio', target: '_blank', rel: 'noopener', 'data-search': 'web de astrix pagina inicio presentacion', onclick: closeSide },
        ico('web'), h('span.side-name', 'Web de ASTRIX'), h('span.side-out', ico('out'))),
      h('div.side-group', h('span', 'Panel')),
      link('overview', 'Resumen', 'Configuración'),
      link('cmdlist', 'Lista de comandos', 'Configuración'),
      link('team', 'Equipo del panel', 'Configuración'),
      link('mente', 'Mente de ASTRIX', 'Moderación'),
      link('simulacro', 'Simulacro de ataque', 'Moderación'),
      link('lista-negra', 'Lista negra global', 'Moderación'),
      link('templates', 'Plantillas', 'Comunidad', undefined, true),
      row('premium', 'ASTRIX Premium', 'premium astrix', h(`span.side-pill${G.premium?.active ? '.on' : '.gold'}`, G.premium?.active ? 'Activo' : 'Mejorar')),
      G.viewer?.creator ? link('mando', 'Centro de mando', 'Configuración') : null,
      G.viewer?.creator ? link('finder', 'Bot Finder', 'Configuración') : null,
      G.viewer?.creator ? link('promo', 'Dar a conocer', 'Configuración') : null,
      G.viewer?.creator ? link('creator', 'Creador · Premium', 'Configuración') : null,
      groups.map((grp) => [h('div.side-group', h('span', grp.name)), grp.items.map((m) => link(m.key, m.name, m.group, 'enabled' in G.config[m.key] ? G.config[m.key].enabled : undefined, m.premium))]),
      h('div.side-group', h('span', 'Registros')),
      DATA_PAGES.map((p) => link(p.key, p.name, 'Datos')));
    list.addEventListener('scroll', () => { state.sideTop = list.scrollTop; hint(null); }, { passive: true });
    append(sidebar, [
      h(`div.side-guild${frameCls(G.supporter)}`, { onclick: () => go('#/'), title: 'Cambiar de servidor' }, guildIcon({ id: G.guild.id, name: G.guild.name, icon: G.guild.icon }), h('div.side-who', h('b.side-name', { translate: 'no' }, G.guild.name), h('small', `${fmtNum(G.guild.members)} miembros`)), h('span.side-out', ico('swap'))),
      h('div.side-tools',
        h('label.side-search', ico('search'), search),
        h('button.side-find', { type: 'button', 'aria-label': 'Buscar', onclick: () => { fold(false); search.focus(); } }, ico('search')),
        foldBtn),
      list, tip,
    ]);
    fold(localStorage.getItem('astrix:menu') === 'mini');

    const main = h('main.main');
    const openSide = () => { sidebar.classList.add('open'); overlay.classList.add('show'); };
    const isMod = !['overview', 'cmdlist', 'premium', 'gana', 'creator', 'mando', 'finder', 'promo', 'team', 'donate', 'templates', 'lista-negra', 'simulacro', 'mente'].includes(state.page) && !state.page.startsWith('d-');
    const tab = (icon, label, active, onclick) => h(`button.tab${active ? '.active' : ''}`, { onclick, 'aria-label': label }, h('span.ti', ico(icon)), h('span.tl', label));
    const tabbar = h('nav.tabbar',
      tab('overview', 'Inicio', state.page === 'overview', () => go(`#/g/${G.guild.id}`)),
      tab('modules', 'Módulos', isMod, openSide),
      tab('logs', 'Registros', state.page.startsWith('d-'), () => go(`#/g/${G.guild.id}/d-sanctions`)),
      tab('cmdlist', 'Comandos', state.page === 'cmdlist', () => go(`#/g/${G.guild.id}/cmdlist`)),
      tab('servers', 'Servidores', false, () => go('#/')));
    $app.replaceChildren(
      topbar(h('button.btn.icon.menu-toggle', { onclick: () => { sidebar.classList.toggle('open'); overlay.classList.toggle('show'); }, 'aria-label': 'Menú' }, '☰')),
      powerBar(),
      append(layout, [sidebar, overlay, main]),
      tabbar);
    // El menú se queda por donde iba; si la página abierta no se ve, se baja hasta ella
    list.scrollTop = state.sideTop || 0;
    const now = list.querySelector('.active');
    if (now && (now.offsetTop < list.scrollTop || now.offsetTop + now.offsetHeight > list.scrollTop + list.clientHeight)) list.scrollTop = now.offsetTop - list.clientHeight / 2;

    removeSavebar();
    if (state.page === 'overview') return renderOverview(main);
    if (state.page === 'cmdlist') return renderCommands(main);
    if (state.page === 'premium') return renderPremium(main);
    if (state.page === 'gana') return renderInvite(main);
    if (state.page === 'donate') return renderDonate(main);
    if (state.page === 'team') return renderTeam(main);
    if (state.page === 'templates') return renderTemplates(main);
    if (state.page === 'lista-negra') return renderBlacklist(main);
    if (state.page === 'mente') return window.AstrixMind.page(main, { h, api, toast, busy, heroBox, crumbs, fmtDate, modal, calm, go, G });
    if (state.page === 'simulacro') return window.AstrixDrill.page(main, { h, api, toast, busy, tile, heroBox, crumbs, fmtDate, calm, G });
    if (state.page === 'creator') return renderCreator(main);
    if (state.page === 'promo' && G.viewer?.creator) return window.AstrixPromo(main, { h, api, toast, busy, tile, heroBox, crumbs, fmtDate, fmtNum });
    if (state.page === 'finder' && G.viewer?.creator) return window.AstrixFinder(main, { h, api, toast, modal, busy, tile, heroBox, crumbs, fmtNum, fmtWait, fmtDate, sectionNav });
    if (state.page === 'mando' && G.viewer?.creator) return window.AstrixMando(main, { h, api, toast, modal, busy, tile, heroBox, crumbs, guildIcon, fmtNum, fmtWait, fmtDate, sectionNav, calm, state, showPower });
    if (state.page.startsWith('d-')) return renderData(main, state.page.slice(2));
    const mod = G.schema.find((m) => m.key === state.page);
    if (!mod) return renderOverview(main);
    if (mod.key === 'botIntel' && state.sub) return window.AstrixIntel.sheet(main, intelCtx(), state.sub);
    return renderModule(main, mod);
  }

  /** Lo que usa la página de Bot Intelligence (inteligencia.js). */
  const intelCtx = () => ({ h, api, toast, busy, tile, imgOr, crumbs, fmtNum, fmtWait, fmtDate, sectionNav, go, state, G: state.guild });

  // ───────── Elegir un emoji ─────────
  const EMOJIS = {
    'Canales': '🛬 🛫 👋 📜 📣 📢 📌 🔔 🟢 🔴 🔗 ✅ 💬 🗨️ 💭 📸 🎬 🎞️ 😂 💡 🤖 📰 📝 ✍️ 📋 🗂️ 🗃️ 📁 📖 🔎 ❓ 🙋 🗝️ 🎨 📅 📊 🎁 🎉',
    'Soporte y staff': '🔨 🪑 🎫 🎟️ ✨ 🛠️ ⚒️ 🎧 🛡️ 👑 🔱 ⚜️ ⭐ 🌟 🎖️ 🏅 ⚖️ 🚨 🆘 🔒 🔐 🔑 📡 👮 🕵️ 🧑‍⚖️ ⛔ 🚫 ⚠️ ⏳',
    'Roleplay': '🚓 🚔 🚒 🚑 🤠 🥷 🕶️ 🚁 🚗 🏎️ 🏁 🚧 🔧 ⚙️ 🏙️ 🌆 🌃 🌴 🏦 🏥 🏠 🏰 💼 💰 💵 💊 🔫 🔥 🩺 📻 📱 🪪 🎭 🗺️ 🤫 ⛓️',
    'Voz y ocio': '🔊 🎙️ 🎤 🎵 🎶 🛋️ ☕ 🍻 🥂 🍿 🍕 🌙 👯 👥 🎮 👾 🕹️ 🎲 🏆 🥇 ⚔️ 🎯 🍀 ⚽ 🏀 ⛏️ 🧱 🐺 🐾 🐉',
    'Más': '💎 💜 💙 💚 💛 🧡 ❤️ 🖤 🤍 🌍 🌸 ⚡ 💥 🌈 ☀️ ❄️ 🍎 📚 🎒 🎓 🧮 🔬 🏛️ 💻 🖥️ 🛒 🛍️ 📦 🚚 💳 🧭 👀 💯 🤝 🧠 🚀',
  };
  /** Devuelve el emoji elegido, '' para quitarlo, o null si se cierra sin elegir. */
  function pickEmoji(current = '') {
    let picked = null;
    const inp = h('input.input', { type: 'text', value: current, maxlength: 16, placeholder: 'Pega aquí cualquier emoji', 'aria-label': 'Emoji', style: 'font-size:20px' });
    const body = h('div.emo-pick', inp, Object.entries(EMOJIS).map(([name, list]) => [h('small', name),
      h('div.emo-grid', { translate: 'no' }, list.split(' ').map((e) => h(`button${e === current ? '.on' : ''}`, { type: 'button', 'aria-label': e, onclick: (ev) => { picked = e; ev.target.closest('.modal').querySelector('.btns .btn.primary').click(); } }, e)))]));
    return modal('Elige un emoji', body, { okText: 'Usar este' }).then((ok) => (ok ? picked ?? inp.value.trim() : null));
  }

  // ───────── Plantillas de servidor (Premium) ─────────
  /**
   * ASTRIX no crea ni borra nada mientras haya bots que puedan banearlo por ello. Bloquea el botón del aviso
   * hasta que esté por encima de ellos. `more()`: otra condición para poder pulsar el botón.
   */
  const ADMIN_HOW = 'En Discord: Ajustes del servidor → Roles → ASTRIX → Permisos, y enciende «Administrador».';
  function gateBox(gid, holder, more = () => true) {
    const el = h('div.gate');
    const sync = () => { const b = el.closest('.modal')?.querySelector('.btns .btn:last-child'); if (b) b.disabled = !holder.gate?.ok || !more(); };
    const draw = () => {
      const g = holder.gate || { above: [], global: [], below: [], error: true };
      const again = h('button.btn.small', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
        try { holder.gate = (await api('GET', `/guilds/${gid}/bot-order`)).gate; } catch (err) { toast(err.message, 'error'); return; }
        toast(holder.gate.ok ? 'Todo listo: ya puedes seguir' : 'Todavía no se puede', holder.gate.ok ? 'ok' : 'error');
        setTimeout(draw);
      }) }, '🔄 Comprobar otra vez');
      const names = (l, max = Infinity) => { // `max`: los demás, al pulsar
        const tags = l.map((n) => h('span.badge', { translate: 'no' }, `🤖 ${n}`));
        const cut = tags.length > max + 1 ? max : tags.length;
        const p = h('p.gate-bots', tags.slice(0, cut));
        if (cut < tags.length) p.append(h('button.badge.gate-more', { type: 'button', onclick: () => p.replaceChildren(...tags) }, `y ${tags.length - cut} más`));
        return p;
      };
      el.replaceChildren(...(g.ok
        ? g.below.length ? [h('div.callout.ok', h('div.callout-icon', '✅'), h('div.grow', h('b', 'ASTRIX está por encima de los demás bots'), h('p', 'Aquí no pueden banearlo. Si alguno tiene lista negra global, quítalo antes: podría banearlo en otros servidores.'), names(g.below, 6)))] : []
        : [h('div.callout.danger', h('div.callout-icon', '🛑'), h('div.grow',
          h('b', 'ASTRIX no hará nada todavía'),
          g.error ? h('p', 'No he podido comprobar qué bots hay en el servidor.') : null,
          g.above.length ? [h('p', 'Estos bots están por encima y podrían banearlo:'), names(g.above), h('p', 'En Discord: Ajustes del servidor → Roles, y arrastra el rol de ASTRIX por encima de todos.')] : null,
          g.global.length ? [h('p', 'Estos tienen lista negra global. Aunque ASTRIX esté por encima, pueden banearlo en los demás servidores. Quítalos antes:'), names(g.global)] : null,
          again))]),
      ...(g.ok && g.admin === false ? [h('div.callout.warn', h('div.callout-icon', '🔑'), h('div.grow', h('b', 'ASTRIX no es Administrador aquí'),
        h('p', 'No puede tocar los canales privados donde no entra. ', h('span', ADMIN_HOW)), again))] : []));
      sync();
    };
    el.sync = sync;
    draw();
    queueMicrotask(sync); // en cuanto la ventana está puesta, antes de que se vea: el botón nunca nace encendido
    setTimeout(sync);
    return el;
  }
  /** El mismo nombre que pondrá el bot. */
  const tplName = (x, style, cat) => (cat ? style.frame.replace(/\{e?\}/g, (m) => (m === '{e}' ? x.emoji || '' : x.emoji && !style.frame.includes('{e}') ? `${x.emoji} ${x.label}` : x.label))
    : !x.emoji ? x.label : style.sep.includes('{}') ? style.sep.replace('{}', () => x.emoji) + x.label : `${x.emoji}${style.sep}${x.label}`);
  const TPL_SEPS = [['┃', '📜┃normas'], ['・', '📜・normas'], ['│', '📜│normas'], ['»', '📜»normas'], ['-', '📜-normas'], ['', '📜normas'], ['┊〔{}〕', '┊〔📜〕normas']];
  const TPL_FRAMES = [['━━ {} ━━', '━━ 📢 INFO ━━'], ['╭・{}', '╭・📢 INFO'], ['【 {} 】', '【 📢 INFO 】'], ['▬▬ {} ▬▬', '▬▬ 📢 INFO ▬▬'], ['{}', '📢 INFO'], ['{e}═══『{}』═══{e}', '📢═══『INFO』═══📢']];

  /** Editor de una plantilla. `done(plantillas | null)`: guardada, o cerrada sin guardar. */
  function templateEditor(box, gid, t, done) {
    let s = structuredClone(t.spec);
    const first = JSON.stringify(s);
    let n = Math.max(0, ...s.roles.map((r) => Number(/^n(\d+)$/.exec(r.key)?.[1]) || 0));
    const swap = (list, i, d) => { if (list[i + d]) { [list[i], list[i + d]] = [list[i + d], list[i]]; draw(); } };
    const mark = () => { state.dirty = JSON.stringify(s) !== first; count(); };
    const nums = h('span.muted.tpl-ed-n');
    const count = () => { nums.textContent = `${s.cats.length} categorías · ${s.cats.reduce((a, c) => a + c.ch.length, 0)} canales · ${s.roles.length} roles`; };
    const opts = (list, value) => list.map(([v, l]) => h('option', { value: v, selected: v === value }, l));
    const field = (label, el, help) => h('label.tpl-f', h('b', label), el, help ? h('small', help) : null);
    const emoBtn = (x) => h('button.tpl-e', { type: 'button', translate: 'no', title: 'Cambiar emoji', 'aria-label': 'Cambiar emoji', onclick: async () => { const e = await pickEmoji(x.emoji); if (e !== null) { x.emoji = e; draw(); } } }, x.emoji || '＋');
    const nameInp = (x, label, max = 80) => h('input.input', { type: 'text', value: x.label, maxlength: max, 'aria-label': label, translate: 'no', oninput: (e) => { x.label = e.target.value; mark(); } });
    const ic = (icon, label, fn, off) => h('button.tpl-i', { type: 'button', title: label, 'aria-label': label, disabled: off, onclick: fn }, icon);

    const editChannel = (ci, i) => {
      const x = s.cats[ci].ch[i];
      const kind = h('select.input', opts([['0', 'Texto: escribe todo el mundo'], ['0r', 'Texto: solo escribe el staff'], ['2', 'Voz: entra todo el mundo'], ['2r', 'Voz: solo entra el staff']], `${x.type}${x.ro ? 'r' : ''}`));
      const topic = h('textarea.input', { rows: 2, maxlength: 1000 }); topic.value = x.topic || '';
      const max = h('input.input', { type: 'number', min: 0, max: 99, value: x.max || 0 });
      const cat = h('select.input', { translate: 'no' }, opts(s.cats.map((c, k) => [String(k), tplName(c, { frame: '{}' }, true)]), String(ci)));
      const pos = h('input.input', { type: 'number', min: 1, max: 50, value: i + 1 });
      const f1 = field('Descripción', topic, 'Sale arriba del canal.');
      const f2 = field('Máximo de personas', max, '0 = sin límite');
      const show = () => { const v = kind.value[0] === '2'; f1.hidden = v; f2.hidden = !v; };
      kind.addEventListener('change', show); show();
      modal('Ajustes del canal', h('div.tpl-form', field('Tipo', kind), f1, f2, field('Categoría', cat), field('Posición', pos)), { okText: 'Listo' }).then((ok) => {
        if (!ok) return;
        Object.assign(x, { type: Number(kind.value[0]), ro: kind.value.endsWith('r'), topic: topic.value.trim() || null, max: Number(max.value) || 0 });
        s.cats[ci].ch.splice(i, 1);
        const to = Number(cat.value);
        s.cats[to].ch.splice(Math.max(0, to === ci || Number(pos.value) !== i + 1 ? Number(pos.value) - 1 : s.cats[to].ch.length), 0, x);
        draw();
      });
    };
    const editCat = (ci) => {
      const c = s.cats[ci];
      const priv = h('input', { type: 'checkbox', checked: !!c.see });
      const who = h('div.tpl-who', s.roles.map((r) => h('label', h('input', { type: 'checkbox', value: r.key, checked: r.perms === 'alta' || !!c.see?.includes(r.key), disabled: r.perms === 'alta' }), h('span', { translate: 'no' }, tplName(r, s.style)))));
      const f = field('Quién la ve', who, 'La administración siempre la ve.');
      const show = () => { f.hidden = !priv.checked; };
      priv.addEventListener('change', show); show();
      const pos = h('input.input', { type: 'number', min: 1, max: s.cats.length, value: ci + 1 });
      modal('Ajustes de la categoría', h('div.tpl-form', h('label.tpl-chk', priv, 'Privada: solo la ven los roles que elijas'), f, field('Posición', pos)), { okText: 'Listo' }).then((ok) => {
        if (!ok) return;
        c.see = priv.checked ? [...who.querySelectorAll('input:checked:not(:disabled)')].map((e) => e.value) : null;
        s.cats.splice(ci, 1); s.cats.splice(Math.max(0, Number(pos.value) - 1), 0, c);
        draw();
      });
    };
    const editRole = (i) => {
      const r = s.roles[i];
      const perms = h('select.input', opts([['', 'Ninguno especial'], ['sop', 'Soporte: borrar mensajes, silenciar y mover'], ['mod', 'Moderación: lo anterior y expulsar'], ['alta', 'Administración: lo anterior, banear y gestionar el servidor']], r.perms || ''));
      const hoist = h('input', { type: 'checkbox', checked: r.hoist });
      const pos = h('input.input', { type: 'number', min: 1, max: s.roles.length, value: i + 1 });
      modal('Ajustes del rol', h('div.tpl-form', field('Permisos', perms, 'Ningún rol lleva el permiso de Administrador.'), h('label.tpl-chk', hoist, 'Sale separado en la lista de miembros'), field('Posición', pos, '1 = el más alto')), { okText: 'Listo' }).then((ok) => {
        if (!ok) return;
        Object.assign(r, { perms: perms.value || null, hoist: hoist.checked });
        s.roles.splice(i, 1); s.roles.splice(Math.max(0, Number(pos.value) - 1), 0, r);
        draw();
      });
    };
    const sure = (title, text, fn) => modal(title, h('p', text), { okText: 'Quitar', danger: true }).then((ok) => { if (ok) { fn(); draw(); } });
    const focusNew = (sel) => { const e = [...box.querySelectorAll(sel)].pop(); e?.focus(); e?.select(); };

    const body = h('div.tpl-ed-body');
    const draw = () => {
      const chips = (list, key) => h('div.tpl-styles', { translate: 'no' }, list.map(([v, ex]) => h(`button${s.style[key] === v ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(s.style[key] === v), onclick: () => { s.style[key] = v; draw(); } }, ex)));
      body.replaceChildren(
        h('div.card.tpl-look', h('h3', 'Estilo de los nombres'), h('small.muted', 'Canales y roles'), chips(TPL_SEPS, 'sep'), h('small.muted', 'Categorías'), chips(TPL_FRAMES, 'frame')),
        h('div.card', h('h3', 'Categorías y canales'),
          s.cats.map((c, ci) => h('div.tpl-ec',
            h('div.tpl-row.cat', emoBtn(c), nameInp(c, 'Nombre de la categoría'),
              ic(c.see ? '🔒' : '👁️', c.see ? 'Privada: elegir quién la ve' : 'La ve todo el mundo: cambiar', () => editCat(ci)),
              h('span.tpl-mv', ic('↑', 'Subir', () => swap(s.cats, ci, -1), !ci), ic('↓', 'Bajar', () => swap(s.cats, ci, 1), ci === s.cats.length - 1)),
              ic('✕', 'Quitar categoría', () => (c.ch.length ? sure('Quitar categoría', `Se quita «${c.label}» de la plantilla, con sus ${c.ch.length} canales.`, () => s.cats.splice(ci, 1)) : (s.cats.splice(ci, 1), draw())))),
            c.ch.map((x, i) => h('div.tpl-row', h('span.tpl-t', { title: x.type === 2 ? 'Voz' : 'Texto' }, x.type === 2 ? '🔊' : '#'), emoBtn(x), nameInp(x, 'Nombre del canal'),
              ic('⚙️', 'Ajustes del canal', () => editChannel(ci, i)),
              h('span.tpl-mv', ic('↑', 'Subir', () => swap(c.ch, i, -1), !i), ic('↓', 'Bajar', () => swap(c.ch, i, 1), i === c.ch.length - 1)),
              ic('✕', 'Quitar canal', () => { c.ch.splice(i, 1); draw(); }))),
            h('div.tpl-add', h('button.btn.small.ghost', { type: 'button', onclick: () => { c.ch.push({ emoji: '💬', label: 'nuevo-canal', type: 0, ro: false, topic: null, max: 0, use: null }); draw(); focusNew(`.tpl-ec:nth-of-type(${ci + 1}) .tpl-row input`); } }, '＋ Canal de texto'),
              h('button.btn.small.ghost', { type: 'button', onclick: () => { c.ch.push({ emoji: '🔊', label: 'Nueva sala', type: 2, ro: false, topic: null, max: 0, use: null }); draw(); focusNew(`.tpl-ec:nth-of-type(${ci + 1}) .tpl-row input`); } }, '＋ Canal de voz')))),
          h('button.btn.small', { type: 'button', onclick: () => { s.cats.push({ emoji: '📁', label: 'NUEVA CATEGORÍA', see: null, ch: [] }); draw(); focusNew('.tpl-row.cat input'); } }, '＋ Categoría')),
        h('div.card', h('h3', 'Roles'),
          s.roles.map((r, i) => h('div.tpl-row.role', h('input', { type: 'color', value: r.color, 'aria-label': 'Color del rol', oninput: (e) => { r.color = e.target.value; mark(); } }), emoBtn(r), nameInp(r, 'Nombre del rol'),
            ic('⚙️', 'Ajustes del rol', () => editRole(i)),
            h('span.tpl-mv', ic('↑', 'Subir', () => swap(s.roles, i, -1), !i), ic('↓', 'Bajar', () => swap(s.roles, i, 1), i === s.roles.length - 1)),
            ic('✕', 'Quitar rol', () => { s.roles.splice(i, 1); for (const c of s.cats) if (c.see) c.see = c.see.filter((k) => k !== r.key); draw(); }))),
          h('button.btn.small', { type: 'button', onclick: () => { s.roles.push({ key: `n${++n}`, emoji: '⭐', label: 'Nuevo rol', color: '#99aab5', perms: null, hoist: false }); draw(); focusNew('.tpl-row.role input[type=text]'); } }, '＋ Rol')));
      mark();
    };
    const close = (list) => { state.dirty = false; done(list); };
    const save = (spec, btn) => busy(btn, async () => { const r = await api('POST', `/guilds/${gid}/templates/custom`, { id: t.id, spec }); toast(spec ? 'Plantilla guardada' : 'Plantilla original recuperada'); close(r.templates); }).catch((e) => toast(e.message, 'error'));
    box.replaceChildren(h('div.tpl-ed', { style: `--dc:${t.color}` },
      h('div.tpl-ed-head', h('span.tpl-ic', glyph(t.icon)), h('div.grow', h('h2', `Personalizar ${t.name}`), h('p.muted', 'Cambia lo que quieras. En tu Discord no se toca nada hasta que pulses «Montar».'))),
      body,
      h('div.tpl-ed-bar', nums, h('div.tpl-act',
        t.custom ? h('button.btn.small.ghost', { type: 'button', onclick: (e) => { const b = e.currentTarget; modal('Volver a la original', h('p', 'Se pierden tus cambios en esta plantilla.'), { okText: 'Volver a la original', danger: true }).then((ok) => { if (ok) save(null, b); }); } }, 'Volver a la original') : null,
        h('button.btn.small.ghost', { type: 'button', onclick: () => { if (!state.dirty || confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) close(null); } }, 'Cancelar'),
        h('button.btn.small.primary', { type: 'button', onclick: (e) => save(s, e.currentTarget) }, 'Guardar plantilla')))));
    draw();
    box.firstChild.scrollIntoView({ block: 'start' });
  }

  async function renderTemplates(main) {
    const G = state.guild;
    const gid = G.guild.id;
    main.append(crumbs('Configuración', 'Plantillas'), h('div.loader', h('div.spinner'), 'Cargando…'));
    let d;
    try { d = await api('GET', `/guilds/${gid}/templates`); } catch (e) { main.lastChild.replaceWith(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
    const box = h('div.tpl');
    main.lastChild.replaceWith(box);
    const here = () => box.isConnected;
    const refresh = async () => { d = await api('GET', `/guilds/${gid}/templates`); if (here()) draw(); };
    // Los canales nuevos tienen que salir en los desplegables del panel
    const reloadGuild = async () => { const g = await api('GET', `/guilds/${gid}`).catch(() => null); if (g && state.guild?.guild.id === gid) Object.assign(state.guild, g); };
    const leaving = (e) => { e.preventDefault(); };

    /** Va pidiendo tandas hasta que acaba y enseña el progreso de verdad. */
    const work = async (undoing, id, skip = null) => {
      const t = d.templates.find((x) => x.id === (id || d.job?.tpl));
      const start = undoing ? Math.max(1, d.job.done) : null;
      const fill = h('i', { style: 'width:0%' });
      const count = h('b', '0 %');
      const what = h('p', undoing ? 'Borrando lo que creó la plantilla…' : 'Creando los roles…');
      box.replaceChildren(h('div.tpl-run', { style: `--dc:${t?.color || '#38bdf8'}`, role: 'status' },
        h('div.tpl-run-ic', glyph(undoing ? '🧹' : t.icon)),
        h('h2', undoing ? 'Deshaciendo la plantilla' : skip ? `Añadiendo lo que falta de ${t.name}` : `Montando ${t.name}`), what,
        h('div.tpl-bar', fill), count,
        h('p.help.muted', 'No cierres esta página. Si se corta, puedes seguir donde se quedó.')));
      window.addEventListener('beforeunload', leaving);
      let job;
      try {
        for (;;) {
          job = (await api('POST', `/guilds/${gid}/templates/${undoing ? 'undo' : 'build'}`, id ? { id, ...(skip ? { skip } : {}) } : {})).job;
          id = undefined;
          const pct = undoing ? 100 - Math.round((job.done / start) * 100) : Math.round((job.done / job.total) * 100);
          fill.style.width = `${pct}%`;
          count.textContent = `${pct} %`;
          if (!undoing) what.textContent = job.step === 'roles' ? `Creando los roles… (${job.roles})` : job.step === 'permisos' ? 'Dando acceso a los roles nuevos…' : `Creando categorías y canales… (${job.channels})`;
          if (['done', 'undone'].includes(job.status) || !here() || job.long) break;
          if (job.wait) {
            what.textContent = `Discord pide esperar ${fmtWait(job.wait)}. Sigo solo.`;
            await new Promise((r) => { setTimeout(r, Math.min(job.wait, 600) * 1000); });
          }
        }
        await reloadGuild();
        if (job.long) toast(`Discord no deja seguir aquí hasta el ${fmtDate(Date.now() + job.wait * 1000)}`, 'error');
        else toast(undoing ? 'Plantilla deshecha' : skip ? 'Añadido: ya está en tu Discord' : '¡Servidor montado!');
        await refresh();
        if (!undoing && here() && !job.long && (job.failed.length || job.noPerms.length || job.later)) {
          modal(job.later && !job.failed.length ? 'Montado: faltan unos roles' : 'Montado, con algún detalle', h('div',
            job.later ? laterNote(job.later) : null,
            job.failed.length ? [h('p', 'Esto no se ha podido crear:'), h('ul', job.failed.map((x) => h('li', { translate: 'no' }, x)))] : null,
            job.noPerms.length ? h('p', `Roles creados sin todos sus permisos, porque ASTRIX no los tiene: ${job.noPerms.join(', ')}`) : null), { okText: 'Entendido' });
        }
      } catch (e) {
        toast(e.message, 'error');
        await refresh().catch(() => {});
      } finally { window.removeEventListener('beforeunload', leaving); }
    };
    /** Roles que Discord no ha dejado crear todavía (tope de Discord, no de ASTRIX). */
    const laterNote = (l) => h('div.tpl-later', h('p', h('b', `Faltan ${l.names.length} roles.`), ' ', h('span', `Discord no deja crear más roles en este servidor hasta el ${fmtDate(l.at)}. No tienes que hacer nada: ASTRIX los pone solo después.`)), h('p.muted', { translate: 'no' }, l.names.slice(0, 12).join(' · ') + (l.names.length > 12 ? ` +${l.names.length - 12}` : '')));
    const undo = () => modal('↩️ Deshacer la plantilla', h('div',
      d.job.later || d.job.long ? h('p.tpl-trap', '⏳ ', h('span', 'Mejor no la deshagas ahora: Discord ha llegado a su tope de roles nuevos en este servidor y, si los borras, no podrás volver a crearlos hasta que pase la espera.')) : null,
      h('p', `Se borran los ${d.job.channels} canales, las ${d.job.cats} categorías y los roles que creó.`),
      h('p', h('b', 'También se pierden los mensajes que se hayan escrito en esos canales.')),
      h('p.muted', 'Lo que tenías de antes no se toca.'), gateBox(gid, d)), { okText: 'Sí, deshacer', danger: true }).then((ok) => { if (ok) work(true); });
    /** Qué pasa con el canal trampa de la plantilla. */
    const trapNote = (gap) => (gap?.trap ? h('p.tpl-trap', '🍯 ', h('span', 'Lleva canal trampa y se enciende solo: a quien escriba en él se le banea, menos al dueño y a la administración. Avisa a tu staff.'))
      : gap?.hasTrap ? h('p.tpl-trap', '🍯 ', h('span', 'Este servidor ya tiene canal trampa, así que no se crea otro.')) : null);
    const build = (t, gap) => modal(`Montar ${t.name}`, h('div',
      h('p', `Se van a crear ${t.roles} roles, ${t.cats} categorías y ${t.channels} canales en ${G.guild.name}.`),
      h('p', 'Solo se añade: no se borra ni se cambia nada de lo que ya tienes. Después lo puedes deshacer.'), trapNote(gap), gateBox(gid, d)), { okText: 'Montar ahora' }).then((ok) => { if (ok) work(false, t.id); });
    /** Ya montada: solo lo que falta, y se puede desmarcar lo que no quieras. */
    const addMissing = (t, gap) => {
      if (!gap.total) return modal(t.name, h('p', 'No falta nada: esta plantilla ya está entera en tu servidor.'), { okText: 'Entendido' });
      const boxes = [];
      const tick = (k, text, kids = [], cls = '') => {
        const inp = h('input', { type: 'checkbox', checked: true, onchange: () => { kids.forEach((x) => { x.checked = inp.checked; }); if (inp.checked && inp.up) inp.up.checked = true; gate.sync(); } });
        kids.forEach((x) => { x.up = inp; });
        boxes.push([k, inp]);
        return [inp, h(`label.tpl-chk${cls}`, inp, h('span', { translate: 'no' }, text))];
      };
      const gate = gateBox(gid, d, () => boxes.some(([k, x]) => k && x.checked));
      const rows = [
        ...(gap.roles.length ? (() => { const kids = gap.roles.map((r) => tick(r.k, r.name, [], '.sub')); return [h('div.tpl-gap-c', tick(null, `Roles (${kids.length})`, kids.map((x) => x[0]))[1], kids.map((x) => x[1]))]; })() : []),
        ...gap.cats.map((c) => {
          const kids = c.ch.map((x) => tick(x.k, `${x.voice ? '🔊' : '#'} ${x.name}`, [], '.sub'));
          const top = c.fresh ? tick(c.k, c.name, kids.map((x) => x[0]))[1] : h('b', { translate: 'no' }, c.name);
          return h('div.tpl-gap-c', top, kids.map((x) => x[1]));
        })];
      return modal(`Añadir lo que falta de ${t.name}`, h('div',
        h('p', 'Ya la tienes montada. Solo se crea lo que marques aquí; lo demás no se toca.'),
        gap.roles.length ? h('p.muted', 'Los roles nuevos se colocan en su sitio y se les da acceso a los canales que les tocan.') : null,
        h('div.tpl-gap', rows), trapNote(gap), gate), { okText: 'Añadir a mi Discord' }).then((ok) => { if (ok) work(false, t.id, boxes.filter(([k, x]) => k && !x.checked).map(([k]) => k)); });
    };
    const mount = (t) => async (e) => busy(e.currentTarget, async () => {
      let gap;
      try { gap = await api('GET', `/guilds/${gid}/templates/${t.id}/missing`); } catch (err) { toast(err.message, 'error'); return; }
      if (gap.installed) addMissing(t, gap); else build(t, gap);
    });
    const news = (t, add) => async (e) => busy(e.currentTarget, async () => {
      try { d.templates = (await api('POST', `/guilds/${gid}/templates/news`, { id: t.id, add })).templates; if (add) toast('Añadidas a tu plantilla'); await refresh(); } catch (err) { toast(err.message, 'error'); }
    });

    /** Eliminar todos los canales (o todos los roles): por tandas, y se puede parar en cualquier momento. */
    const WIPE = {
      channels: { emoji: '🗑️', title: 'Eliminar todos los canales', now: 'Eliminando todos los canales', job: () => d.wipe, done: (n) => `Eliminados ${n} canales`, help: 'Para empezar de cero. Antes de borrar se guarda una copia, y los canales se pueden recuperar aquí abajo. Los mensajes no.' },
      roles: { emoji: '🎭', title: 'Eliminar todos los roles', now: 'Eliminando todos los roles', job: () => d.wipeRoles, done: (n) => `Eliminados ${n} roles`, help: 'Antes se guarda una copia y se pueden recuperar aquí abajo. Quién tenía cada rol no se guarda.' },
    };
    /** Qué sigue en el servidor después de eliminar los canales, y quién los ha vuelto a crear. */
    const wipeResult = (w) => {
      const known = w.back.filter((x) => x.name);
      const lost = w.back.filter((x) => !x.name).reduce((a, x) => a + x.n, 0);
      const why = new Map();
      for (const x of w.still) why.set(x.why, [...(why.get(x.why) || []), x.name]);
      return h('div.wipe-res',
        h('p', `ASTRIX eliminó ${w.gone} de ${w.total} canales y categorías.`),
        known.map((x) => h('p', '🔁 ', h('b', { translate: 'no' }, x.name), h('span', ` ha vuelto a crear ${x.n}.`))),
        lost ? h('p', `🔁 Otro bot ha vuelto a crear ${lost}, pero Discord no dice cuál.`) : null,
        w.back.length ? h('p.muted', 'Es la protección de ese bot: se cree que es un ataque y los rehace. Quítalo del servidor, o apágale la protección de canales, y vuelve a probar.') : null,
        [...why].map(([t, l]) => h('div.wipe-still', h('p', h('b', t)), h('p.gate-bots', l.map((n) => h('span.badge', { translate: 'no' }, n))))),
        ['Son privados y ASTRIX no puede entrar', 'A ASTRIX le falta permiso en ellos'].some((x) => why.has(x)) ? h('p.muted', ADMIN_HOW) : null,
        why.has('Discord no lo deja borrar mientras el servidor sea de Comunidad') ? h('p.muted', 'Para quitarlos: en Discord, Ajustes del servidor → Comunidad → Desactivar, y vuelve a probar.') : null);
    };
    const wipeAll = async (kind, word) => {
      const K = WIPE[kind];
      let stopped = false;
      const fill = h('i', { style: 'width:0%' });
      const count = h('b', '0 %');
      const what = h('p', 'Guardando una copia de seguridad…');
      const halt = h('button.btn', { type: 'button', onclick: () => { stopped = true; halt.disabled = true; what.textContent = 'Parando…'; } }, '✋ Parar');
      box.replaceChildren(h('div.tpl-run', { style: '--dc:#f43f5e', role: 'status' }, h('div.tpl-run-ic', glyph(K.emoji)), h('h2', K.now), what, h('div.tpl-bar', fill), count, halt));
      window.addEventListener('beforeunload', leaving);
      try {
        let job;
        do {
          job = (await api('POST', `/guilds/${gid}/wipe`, { what: kind, ...(word ? { word } : {}) })).job;
          word = null;
          const pct = Math.round(((job.total - job.left) / job.total) * 100);
          fill.style.width = `${pct}%`;
          count.textContent = `${pct} %`;
          if (!stopped) what.textContent = job.wait ? `Discord pide esperar ${fmtWait(job.wait)}. Sigo solo.` : `Eliminados ${job.total - job.left} de ${job.total}`;
          for (let s = Math.min(job.wait, 600); s > 0 && !stopped; s--) await new Promise((r) => { setTimeout(r, 1000); });
        } while (!job.done && !stopped && here());
        if (stopped && !job.done) await api('DELETE', `/guilds/${gid}/wipe?what=${kind}`);
        if (job.done && kind === 'channels' && here()) { what.textContent = 'Mirando si otro bot los vuelve a crear…'; halt.remove(); await new Promise((r) => { setTimeout(r, 6000); }); }
        await reloadGuild();
        toast(!job.done ? `Parado: quedan ${job.left} sin tocar` : job.gone ? K.done(job.gone) : 'No se ha podido eliminar ninguno', job.done && !job.gone ? 'error' : undefined);
        await refresh();
        if (here()) {
          box.querySelector('.tpl-danger')?.scrollIntoView({ block: 'start' });
          if (kind === 'channels' && d.wipeAfter) modal('Cómo ha quedado', wipeResult(d.wipeAfter), { okText: 'Entendido', info: true });
          else if (job.failed.length) {
            modal('Algunos no se han podido eliminar', h('div', h('ul', job.failed.map((x) => h('li', h('b', { translate: 'no' }, x.name), ': ', h('span', x.why)))),
              job.failed.some((x) => /Comunidad/.test(x.why)) ? h('p', 'Para quitarlos: en Discord, Ajustes del servidor → Comunidad → Desactivar, y vuelve a probar.') : null,
              job.failed.some((x) => /por encima/.test(x.why)) ? h('p', 'Para quitarlos: en Discord, Ajustes del servidor → Roles, sube el rol de ASTRIX arriba del todo y vuelve a probar.') : null), { okText: 'Entendido' });
          }
        }
      } catch (e) {
        toast(e.message, 'error');
        await refresh().catch(() => {});
      } finally { window.removeEventListener('beforeunload', leaving); }
    };
    const askWipe = (kind) => {
      const n = (kind === 'roles' ? G.roles : G.channels)?.length;
      const inp = h('input.input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', 'aria-label': 'Escribe BORRAR para confirmar' });
      const gate = gateBox(gid, d, () => inp.value.trim().toUpperCase() === 'BORRAR');
      inp.addEventListener('input', gate.sync);
      const p = modal(`${WIPE[kind].emoji} ${WIPE[kind].title}`, h('div.tpl-form',
        h('p', kind === 'roles' ? 'Se eliminan todos los roles de ' : 'Se eliminan todos los canales y categorías de ', h('b', { translate: 'no' }, G.guild.name), n ? h('span', ` (unos ${n})`) : null, '.'),
        h('p', h('b', kind === 'roles' ? 'Todo el mundo se queda sin sus roles, también tu staff. La copia guarda los roles, pero no quién los tenía.' : 'Los mensajes se pierden para siempre: la copia no los guarda.')),
        h('p.muted', kind === 'roles' ? 'Los canales no se tocan. Los roles de los bots y el de Boosters se quedan: Discord no deja borrarlos.' : 'Los roles y los miembros no se tocan. Antes se guarda una copia para poder recuperar los canales con sus permisos.'),
        h('label.tpl-f', h('span', 'Para confirmar, escribe ', h('b', { translate: 'no' }, 'BORRAR')), inp), gate), { okText: 'Eliminar todos', danger: true });
      p.then((yes) => { if (yes) wipeAll(kind, inp.value); });
    };
    const dangerRow = (kind) => {
      const K = WIPE[kind];
      const j = K.job();
      return h(`div.tpl-danger-top.k-${kind}`, h('span.tpl-ic', { style: '--dc:#f43f5e' }, glyph(K.emoji)),
        h('div.grow', h('h3', K.title), h('p.muted', K.help)),
        j ? h('div.tpl-act', h('button.btn.small.danger', { onclick: () => wipeAll(kind, null) }, `Seguir (quedan ${j.left})`), h('button.btn.small', { onclick: (e) => busy(e.currentTarget, async () => { await api('DELETE', `/guilds/${gid}/wipe?what=${kind}`); await refresh(); }).catch((x) => toast(x.message, 'error')) }, 'No borrar más'))
          : h('button.btn.danger', { disabled: !(kind === 'roles' ? d.owner : d.canWipe), onclick: () => askWipe(kind) }, 'Eliminar todos'));
    };
    /** Por qué está apagado, con la cuenta con la que se ha entrado (mucha gente tiene dos). */
    const wipeWhy = () => {
      const u = state.me.user;
      return h('div.callout.warn.wipe-why', h('div.callout-icon', '🔒'), h('div.grow',
        h('b', 'Tu cuenta todavía no puede eliminar los canales'),
        h('p', 'Has entrado como ', h('b', { translate: 'no' }, u.globalName || u.username), '. Pídeselo al dueño: le llega un mensaje privado de ASTRIX y solo tiene que pulsar «Aceptar».'),
        h('button.btn.primary', { type: 'button', disabled: d.asked, onclick: (e) => busy(e.currentTarget, async () => { try { const r = await api('POST', `/guilds/${gid}/trust-request`); await refresh(); toast(r.already ? 'Ya puedes eliminar los canales' : r.sent ? 'Petición enviada al dueño' : 'El dueño tiene los privados cerrados: que entre en el panel → «Equipo del panel» y te acepte ahí', r.sent || r.already ? 'ok' : 'error'); } catch (x) { toast(x.message, 'error'); } }) }, d.asked ? '⏳ Petición enviada' : '🤝 Pedir permiso al dueño'),
        h('p', d.asked ? 'Si no le llega, puede aceptarte en el panel → «Equipo del panel».' : 'También puede ponerte él en «Equipo del panel» → «De confianza». Tu ID es este:'),
        h('div.mw-row', h('code.mw-url', u.id), h('button.btn.small', { type: 'button', onclick: () => { navigator.clipboard?.writeText(u.id); toast('ID copiado', 'ok'); } }, '📋 Copiar')),
        h('button.btn.small', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => { try { await refresh(); toast(d.canWipe ? 'Ya puedes eliminar los canales' : 'Todavía no: el dueño no te ha aceptado', d.canWipe ? 'ok' : 'error'); } catch (x) { toast(x.message, 'error'); } }) }, '🔄 Comprobar otra vez')));
    };
    const dangerBox = () => h('section.tpl-danger', dangerRow('channels'),
      d.wipeAfter && !d.wipe ? h('div.callout.warn', h('div.callout-icon', '🔎'), h('div.grow', h('b', 'Cómo quedó el último borrado'), wipeResult(d.wipeAfter))) : null,
       dangerRow('roles'),
      d.owner ? null : h('p.help.muted', d.canWipe ? 'Eliminar todos los roles: solo el dueño del servidor.' : 'Canales: el dueño, las personas de confianza y los roles que el dueño elija en Seguridad → «Borrar canales». Roles: solo el dueño.'),
      d.canWipe ? null : wipeWhy(),
      d.owner || (d.canWipe && G.viewer?.canEditSecurity) ? backupBox(gid) : d.canWipe ? h('p.help.muted', 'Recuperar una copia: el dueño o una persona de confianza.') : null);

    let sel = d.job?.tpl || d.templates[0].id;
    const customize = (t) => templateEditor(box, gid, t, (list) => { if (list) d.templates = list; draw(); box.querySelector('.tpl-view').scrollIntoView({ block: 'start' }); });
    const half = () => d.job && d.job.status !== 'done';
    const draw = () => {
      const t = d.templates.find((x) => x.id === sel);
      const j = d.job;
      const why = !d.premium ? null : !d.can ? 'Solo el dueño, las personas de confianza y quien tenga Administrador pueden montarla.' : half() ? 'Termina o deshaz antes la que se quedó a medias.' : null;
      box.replaceChildren(
        heroBox('templates', 'Plantillas de servidor', 'Elige una y ASTRIX crea los roles, las categorías y los canales, con sus permisos ya puestos.', null, h('span.hero-pill', window.AstrixIcon('premium'), 'Premium')),
        ...(j ? [h(`div.callout${half() ? '.warn' : '.ok'}`, h('div.callout-icon', half() ? '⏸️' : '✅'),
          h('div.grow', h('b', half() ? `${j.name} se quedó a medias` : `${j.name} está montada`),
            h('p', j.status === 'undoing' ? `Quedan ${j.done} cosas por borrar.` : half() && j.long ? `Van ${j.done} de ${j.total}. Discord pide esperar unas horas: ASTRIX sigue solo.` : half() ? `Van ${j.done} de ${j.total}. Se puede seguir donde se quedó.` : 'Da los roles a tu gente: nadie los tiene todavía.'),
            j.later ? laterNote(j.later) : null,
            d.gap?.total ? h('p', h('b', 'Hay cosas de la plantilla que no están en tu Discord: '), h('span', { translate: 'no' }, [...d.gap.roles, ...d.gap.cats].slice(0, 8).map((x) => x.name).join(' · '))) : null),
          d.can ? h('div.tpl-act', half() && j.status === 'building' ? h('button.btn.small.primary', { onclick: () => work(false) }, 'Seguir') : null,
            d.gap?.total && d.premium && !half() ? h('button.btn.small.primary.tpl-add', { onclick: () => addMissing(d.templates.find((x) => x.id === j.tpl), d.gap) }, '➕ Añadir lo que falta') : null,
            h('button.btn.small', { onclick: undo }, j.status === 'undoing' ? 'Terminar de deshacer' : 'Deshacer')) : null)] : []),
        h('div.tpl-grid', d.templates.map((x) => h(`button.tpl-card${x.id === sel ? '.on' : ''}`, { type: 'button', style: `--dc:${x.color}`, 'aria-pressed': String(x.id === sel), 'data-tpl': x.id,
          onclick: () => { sel = x.id; draw(); if (innerWidth < 900) box.querySelector('.tpl-view').scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
        h('span.tpl-ic', glyph(x.icon)), h('b', x.name), h('small', `${x.channels} canales · ${x.roles} roles`), x.custom ? h('small.tpl-mine', '✏️ Personalizada') : null))),
        h('div.tpl-view', { style: `--dc:${t.color}` },
          h('div.tpl-side', { translate: 'no', tabindex: 0, 'aria-label': 'Vista previa de los canales' },
            h('div.tpl-srv', G.guild.name),
            t.tree.map((c) => h('div.tpl-cat', h('div.tpl-cat-n', h('span', c.name), c.private ? h('span', { title: 'Privada' }, '🔒') : null),
              c.ch.map((x) => h('div.tpl-ch', h('span.tpl-hash', x.voice ? '🔊' : '#'), h('span', x.name)))))),
          h('div.tpl-info',
            h('div.tpl-ic.big', glyph(t.icon)), h('h3', t.name), h('p', t.desc),
            t.news?.length && d.premium && d.can ? h('div.callout.tpl-news', h('div.callout-icon', '✨'), h('div.grow', h('b', 'La plantilla original trae novedades'), h('p', { translate: 'no' }, t.news.map((x) => `${x.name} (${x.n})`).join(' · ')), h('p', 'La tuya está personalizada, por eso no las tiene todavía.'),
              h('div.tpl-act', h('button.btn.small.primary', { onclick: news(t, true) }, 'Añadirlas a la mía'), h('button.btn.small.ghost', { onclick: news(t, false) }, 'No, gracias')))) : null,
            h('div.tpl-nums', [[t.cats, 'categorías'], [t.channels, 'canales'], [t.roles, 'roles']].map(([n, l]) => h('div', h('b', String(n)), h('small', l)))),
            h('div.tpl-roles', { translate: 'no' }, t.roleList.map((r) => h(/^─+ .+ ─+$/.test(r.name) ? 'span.line' : 'span', { style: `--rc:${r.color}` }, r.name))),
            h('ul.tpl-ok', h('li', 'Solo añade: no borra nada de lo que ya tienes'), h('li', 'Los canales del staff y de cada grupo ya salen privados'), h('li', 'Registros, alertas y bienvenida se conectan solos si no los tenías puestos'), h('li', 'Se deshace con un botón')),
            h('div.tpl-gos', d.premium ? h('button.btn.primary.tpl-go', { disabled: !!why, onclick: mount(t) }, j && !half() && j.tpl === t.id ? '➕ Añadir lo que falta' : '🚀 Montar en mi servidor')
              : h('button.btn.primary.tpl-go', { onclick: () => go(`#/g/${gid}/premium`) }, '⭐ Consíguelo con Premium'),
              d.premium && d.can ? h('button.btn.tpl-edit', { onclick: () => customize(t) }, '✏️ Personalizar') : null),
            why ? h('p.help.muted', why) : h('p.help.muted', 'También en Discord, con el comando /plantilla.'))),
        dangerBox());
    };
    draw();
  }

  // ───────── Equipo del panel ─────────
  async function renderTeam(main) {
    const G = state.guild;
    const gid = G.guild.id;
    main.append(crumbs('Configuración', 'Equipo del panel'), h('div.loader', h('div.spinner'), 'Cargando…'));
    let d;
    try { d = await api('GET', `/guilds/${gid}/team`); } catch (e) { main.lastChild.replaceWith(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
    const reload = () => { main.replaceChildren(); renderTeam(main); };
    const ava = (p) => (p.avatar ? imgOr(p.avatar, (p.name || p.username || '?')[0]) : h('div.avatar', (p.name || p.username || '?')[0].toUpperCase()));
    const who = (p, extra) => h('div.tm-who', ava(p), h('div.grow', h('b', p.name || 'Cuenta desconocida'), h('small', [p.username ? `@${p.username}` : `ID ${p.id}`, p.inGuild === false && p.username ? ' · no está en el servidor' : ''].join(''))), extra || null);
    const add = (id, btn) => busy(btn, async () => {
      try {
        const r = await api('POST', `/guilds/${gid}/team`, { userId: id });
        toast(`✅ ${r.person.name || id} ya puede entrar al panel`, 'ok');
        G.config.general.dashboardUsers = [...new Set([...(G.config.general.dashboardUsers || []), id])];
        reload();
      } catch (e) { toast(e.message, 'error'); }
    });
    const remove = (p, btn) => modal('Quitar acceso', h('p', `${p.name || p.id} ya no podrá entrar al panel de ${G.guild.name} (salvo que tenga Administrador o un rol del panel).`), {
      okText: 'Quitar acceso', danger: true,
      onOk: async () => {
        try {
          await api('DELETE', `/guilds/${gid}/team/${p.id}`);
          G.config.general.dashboardUsers = (G.config.general.dashboardUsers || []).filter((x) => x !== p.id);
          toast('Acceso quitado', 'ok');
          if (p.id === d.me) { state.guild = null; go('#/'); return; }
          reload();
        } catch (e) { toast(e.message, 'error'); }
      },
    });
    const deny = (r, btn) => busy(btn, async () => {
      try { await api('DELETE', `/guilds/${gid}/team-requests/${r.id}`); toast('Solicitud rechazada'); reload(); } catch (e) { toast(e.message, 'error'); }
    });

    // De confianza: además de entrar, cambia la seguridad y puede eliminar los canales
    const trusted = new Set(d.trustIds);
    const setTrust = (p, on) => api('POST', `/guilds/${gid}/trust/${p.id}`, { on }).then(() => {
      const s = G.config.security;
      s.trustedUsers = [...(s.trustedUsers || []).filter((x) => x !== p.id), ...(on ? [p.id] : [])];
      toast(on ? 'Ya es persona de confianza' : 'Ya no es persona de confianza', 'ok');
      reload();
    }).catch((e) => toast(e.message, 'error'));
    const trustBtn = (p) => (!d.canTrust ? (trusted.has(p.id) ? h('span.badge.ok', '🤝 De confianza') : null)
      : trusted.has(p.id) ? h('button.btn.small.tm-on', { title: 'Quitar de las personas de confianza', onclick: (e) => busy(e.currentTarget, () => setTrust(p, false)) }, '🤝 De confianza ✓')
        : h('button.btn.small', { onclick: () => modal('Persona de confianza', h('p', h('b', { translate: 'no' }, p.name || p.id), ' podrá eliminar todos los canales y cambiar la seguridad, y ASTRIX no le frenará. Hazlo solo si te fías.'), { okText: 'Hacer de confianza', onOk: () => setTrust(p, true) }) }, '🤝 Hacer de confianza'));
    const denyTrust = (r, btn) => busy(btn, async () => { try { await api('POST', `/guilds/${gid}/trust/${r.id}`, { drop: true }); toast('Solicitud rechazada'); reload(); } catch (e) { toast(e.message, 'error'); } });

    // Buscador para añadir gente
    const q = h('input.input', { type: 'search', placeholder: 'Nombre de alguien del servidor o su ID de Discord…', maxlength: 60 });
    const results = h('div.tm-results');
    let timer = null;
    let seq = 0;
    const search = async () => {
      const text = q.value.trim();
      const n = ++seq;
      if (text.length < 2) { results.replaceChildren(); return; }
      results.replaceChildren(h('div.muted.tm-hint', 'Buscando…'));
      try {
        const r = await api('GET', `/guilds/${gid}/team/search?q=${encodeURIComponent(text)}`);
        if (n !== seq) return;
        const have = new Set(d.people.map((p) => p.id));
        results.replaceChildren(...(r.results.length ? r.results.map((p) => h('div.tm-row', who(p,
          p.id === d.owner.id ? h('span.badge.ok', 'Dueño') : have.has(p.id) || trusted.has(p.id) ? h('div.tm-actions', h('span.badge.ok', 'Ya tiene acceso'), trustBtn(p))
            : h('button.btn.small.primary', { onclick: (e) => add(p.id, e.currentTarget) }, '➕ Dar acceso'))))
          : [h('div.muted.tm-hint', r.hint || 'No sale nadie con ese nombre. Prueba con su ID (clic derecho en la persona → Copiar ID).')]));
      } catch (e) { if (n === seq) results.replaceChildren(h('div.muted.tm-hint', e.message)); }
    };
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 350); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(timer); search(); } });

    const link = `${location.origin}/#/g/${gid}`;
    main.lastChild.replaceWith(h('div',
      heroBox('team', 'Equipo del panel', 'Elige quién puede entrar a este panel. Cada persona entra con su propia cuenta de Discord, aunque no tenga permisos en el servidor, y ve el servidor directamente: no hace falta volver a meter el bot.'),
      d.ownerOnly ? h('div.callout.warn', h('div.callout-icon', '🔒'), h('div', h('b', 'Ahora mismo el panel está cerrado: solo entran el dueño y las personas de confianza'), h('p', 'Está activado «Panel web solo para el dueño y las personas de confianza» en Seguridad. Mientras siga así, la gente que añadas aquí no podrá entrar.'))) : null,
      d.trustReqs.length ? h('div.card.tm-requests',
        h('div.card-head', tile('🤝', 'Configuración', 'sm'), h('div.grow', h('h3', `Piden ser de confianza · ${d.trustReqs.length}`), h('p', 'Podrán eliminar todos los canales y cambiar la seguridad. Acepta solo si te fías.'))),
        h('div.tm-list', d.trustReqs.map((r) => h('div.tm-row', who(r, h('div.tm-actions',
          h('button.btn.small.primary', { onclick: (e) => busy(e.currentTarget, () => setTrust(r, true)) }, '✅ Aceptar'),
          h('button.btn.small.ghost', { onclick: (e) => denyTrust(r, e.currentTarget) }, 'Rechazar'))))))) : null,
      d.requests.length ? h('div.card.tm-requests',
        h('div.card-head', tile('🔔', 'Configuración', 'sm'), h('div.grow', h('h3', `Solicitudes de acceso · ${d.requests.length}`), h('p', 'Gente del servidor que ha pedido entrar al panel'))),
        h('div.tm-list', d.requests.map((r) => h('div.tm-row', who(r, d.canEdit ? h('div.tm-actions',
          h('button.btn.small.primary', { onclick: (e) => add(r.id, e.currentTarget) }, '✅ Aceptar'),
          h('button.btn.small.ghost', { onclick: (e) => deny(r, e.currentTarget) }, 'Rechazar')) : h('small.muted', new Date(r.at).toLocaleDateString(LOC()))))))) : null,
      h('div.grid2',
        h('div',
          d.canEdit ? h('div.card',
            h('div.card-head', tile('➕', 'Configuración', 'sm'), h('div.grow', h('h3', 'Añadir a alguien'), h('p', 'Busca por nombre o pega su ID de Discord'))),
            q, results) : h('div.callout', h('div.callout-icon', 'ℹ️'), h('div', 'Solo el dueño, los administradores y las personas de confianza pueden añadir o quitar gente del panel.')),
          h('div.card',
            h('div.card-head', tile('🔗', 'Configuración', 'sm'), h('div.grow', h('h3', 'Enlace directo al panel'), h('p', 'Pásaselo a tu equipo: al entrar con Discord se abre este servidor'))),
            h('div.mw-row', h('code.mw-url', link), h('button.btn.small', { onclick: () => { navigator.clipboard?.writeText(link); toast('Enlace copiado', 'ok'); } }, '📋 Copiar')))),
        h('div',
          h('div.card',
            h('div.card-head', tile('🔑', 'Configuración', 'sm'), h('div.grow', h('h3', `Personas con acceso · ${d.people.length + d.trustedPeople.length + 1}`), h('p', 'Además de los administradores del servidor'))),
            h('div.tm-list',
              h('div.tm-row.owner', who(d.owner, h('span.badge.gold', '👑 Dueño'))),
              d.people.map((p) => h('div.tm-row', who(p, h('div.tm-actions', trustBtn(p), d.canEdit ? h('button.btn.small.ghost', { onclick: (e) => remove(p, e.currentTarget) }, 'Quitar') : null)))),
              d.trustedPeople.map((p) => h('div.tm-row', who(p, h('div.tm-actions', trustBtn(p))))),
              d.people.length + d.trustedPeople.length ? null : h('div.muted.tm-hint', 'Todavía no has añadido a nadie.'))),
          h('div.card',
            h('div.card-head', tile('🎭', 'Configuración', 'sm'), h('div.grow', h('h3', 'También entran'), h('p', 'Sin tener que añadirlos aquí'))),
            h('ul.tm-also',
              h('li', 'Quien tenga ', h('b', 'Administrador'), ' o ', h('b', 'Gestionar servidor'), ' en Discord.'),
              h('li', d.roles.length ? ['Los roles del panel: ', d.roles.map((r) => h('span.chip', `@${r.name || r.id}`))] : 'Los «Roles con acceso al panel web» (no hay ninguno puesto).',
                ' ', h('a', { href: `#/g/${gid}/general` }, 'Cambiar en General →')),
              h('li', d.trusted ? `Las ${d.trusted} persona(s) de confianza de Seguridad.` : 'Las personas de confianza de Seguridad (no hay ninguna).')))))));
  }

  // ───────── ASTRIX Premium ─────────
  const untilText = (st) => (st.lifetime ? 'para siempre' : st.until ? `hasta el ${new Date(st.until).toLocaleDateString(LOC(), { dateStyle: 'long' })}` : '');
  // ───────── Lista negra global ─────────
  const blDate = (t) => new Date(t).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' });
  const blWho = (e) => [h('b', { translate: 'no' }, e.name), h('span.badge', e.bot ? '🤖 Bot' : '👤 Persona'), h('code', { translate: 'no' }, e.id)];
  /** Buscar un ID. `onListed`: qué más enseñar si está en la lista. */
  function blSearch(onListed) {
    const id = h('input.input', { inputmode: 'numeric', placeholder: 'ID de la cuenta o del bot', maxlength: 21, 'aria-label': 'ID de la cuenta o del bot' });
    const out = h('div.bl-out');
    const go2 = h('button.btn.primary', { onclick: (ev) => busy(ev.currentTarget, async () => {
      try {
        const r = await api('GET', `/blacklist/${encodeURIComponent(id.value.trim() || 'x')}`);
        out.replaceChildren(r.listed
          ? h('div.callout.danger', h('div.callout-icon', '⛔'), h('div.grow', h('b', 'Está en la lista negra'), h('div.bl-who', blWho(r)), h('p', h('b', 'Motivo:'), ' ', h('span', r.reason)), onListed ? onListed(r) : null))
          : h('div.callout.ok', h('div.callout-icon', '✅'), h('div', h('b', 'No está en la lista negra'), h('p', 'Puede entrar en los servidores que usan ASTRIX.'))));
      } catch (e) { toast(e.message, 'error'); }
    }) }, 'Buscar');
    id.addEventListener('keydown', (e) => { if (e.key === 'Enter') go2.click(); });
    return h('div', h('div.bl-find', id, go2), h('p.help.muted', 'Para copiar un ID: Discord → Ajustes → Avanzado → Modo desarrollador, y mantén pulsada la cuenta.'), out);
  }

  /** Página para apelar: basta con iniciar sesión, aunque no tengas ningún servidor. */
  function renderAppeal() {
    const form = (r) => {
      if (r.appeal?.state === 'wait') return h('p', '⏳ Ya hay una apelación pendiente. Te avisaremos por privado.');
      const text = h('textarea.input', { rows: 5, maxlength: 1500, placeholder: 'Cuenta qué pasó y por qué es un error. Si es tu bot, dilo.' });
      const box = h('div.bl-appeal', h('label', 'Tu explicación'), text, h('button.btn.primary', { onclick: (ev) => busy(ev.currentTarget, async () => {
        try { await api('POST', `/blacklist/${r.id}/appeal`, { text: text.value }); box.replaceChildren(h('p', '✅ Apelación enviada. Te contestaremos por privado en Discord.')); } catch (e) { toast(e.message, 'error'); }
      }) }, 'Enviar apelación'));
      return box;
    };
    $app.replaceChildren(topbar(), h('div.container.bl-page', h('div.don-eyebrow', 'LISTA NEGRA GLOBAL'), h('h2', 'Apelar un baneo global'),
      h('p.muted', 'Si tu cuenta o tu bot está en la lista negra de ASTRIX por error, dilo aquí. Lo lee una persona.'),
      h('div.card', blSearch(form)), h('a.btn.ghost', { href: '#/' }, 'Volver')));
  }

  async function renderBlacklist(main) {
    const G = state.guild;
    const gid = G.guild.id;
    main.append(crumbs('Seguridad', 'Lista negra global'), h('div.loader', h('div.spinner'), 'Cargando…'));
    let d;
    try { d = await api('GET', `/guilds/${gid}/blacklist`); } catch (e) { main.lastChild.replaceWith(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
    const reload = () => { main.replaceChildren(); renderBlacklist(main); };
    const ACT = { ban: 'Se les banea al entrar', kick: 'Se les expulsa al entrar', alert: 'Solo se avisa' };
    const report = () => {
      const id = h('input.input', { inputmode: 'numeric', maxlength: 21, placeholder: '123456789012345678' });
      const why = h('textarea.input', { rows: 3, maxlength: 160, placeholder: 'Ej: Entró y borró todos los canales' });
      return modal('Reportar a la lista negra', [
        h('div.field', h('label', 'ID de la cuenta o del bot'), id),
        h('div.field', h('label', 'Qué ha hecho'), why, h('div.help', 'Lo revisa el creador de ASTRIX. Hasta entonces no se banea a nadie.'))],
      { okText: 'Enviar reporte', onOk: () => api('POST', `/guilds/${gid}/blacklist/report`, { id: id.value, reason: why.value }) })
        .then((ok) => { if (ok) { toast('Reporte enviado. ¡Gracias!', 'ok'); reload(); } });
    };
    const stats = () => h('div.stats',
      h('div.stat.g-moderacion', h('div.n', fmtNum(d.total)), h('div.l', 'En la lista')),
      h('div.stat.g-staff', h('div.n', fmtNum(d.bots)), h('div.l', 'Son bots')),
      h('div.stat.g-comunidad', h('div.n', d.here.on ? 'Activa' : 'Apagada'), h('div.l', 'En este servidor'), h('div.s', d.here.on ? ACT[d.here.action] : 'Actívala en Seguridad')));
    let top = stats(); let mine = d.creator ? blAdmin(d, reload) : null;
    /** Al añadir, la lista y los números cambian sin recargar la página. */
    const added = async (ids) => {
      d = await api('GET', `/guilds/${gid}/blacklist`);
      const t = stats(); const m = blAdmin(d, reload, ids);
      top.replaceWith(t); mine.replaceWith(m); top = t; mine = m;
    };
    main.lastChild.replaceWith(h('div.bl',
      heroBox('lista-negra', 'Lista negra global', 'Quien ataca un servidor con ASTRIX no puede entrar en los demás.'),
      top,
      d.creator ? blAdd(added) : null,
      h('div.bl-actions',
        h('button.btn.primary', { onclick: (ev) => busy(ev.currentTarget, async () => {
          try {
            const r = await api('POST', `/guilds/${gid}/blacklist/scan`);
            toast(r.found ? `Encontradas ${r.found} cuenta(s) de la lista. Resueltas: ${r.done}.` : 'Nadie de la lista está en tu servidor.', r.found > r.done ? 'error' : 'ok');
          } catch (e) { toast(e.message, 'error'); }
        }) }, '🔎 Revisar mi servidor'),
        h('button.btn', { onclick: report }, '🚩 Reportar a alguien'),
        h('button.btn.ghost', { onclick: () => go(`#/g/${gid}/security`) }, '⚙️ Ajustes')),
      mine,
      h('div.card', h('div.card-head', tile('🔎', 'Moderación', 'sm'), h('div.grow', h('h3', 'Buscar'), h('p', 'Mira si una cuenta o un bot está en la lista'))), blSearch(() => h('a', { href: '#/apelar' }, 'Apelar'))),
      d.creator ? null : h('div.card', h('div.card-head', tile('📜', 'Moderación', 'sm'), h('div.grow', h('h3', 'Últimos baneos globales'), h('p', 'Los 100 más recientes'))),
        d.list.length ? h('div.bl-list', d.list.map((e) => h('div.bl-row', h('div.grow', h('div.bl-who', blWho(e)), h('small', e.reason)), h('time', blDate(e.at)))))
          : h('div.empty-state', h('div.big', '🛡️'), h('p', 'Todavía no hay nadie en la lista.'))),
      h('div.card', h('h3', 'Cómo funciona'), h('ul.bl-how',
        h('li', 'Cuentan los ataques: borrar canales o roles, banear en masa o llenar el chat de @everyone. Crear canales no cuenta.'),
        h('li', 'A una persona no se la añade nunca sin que lo revise el creador de ASTRIX.'),
        h('li', 'Tus personas de confianza nunca se tocan: así puedes dejar entrar a quien quieras.'),
        h('li', 'Cualquiera puede apelar. Si se acepta, se quitan los baneos que puso la lista.')))));
  }

  /** Solo el creador: pegar uno o varios ID de bots maliciosos. `done(ids)`: los que han entrado. */
  function blAdd(done) {
    const ids = h('textarea.input', { rows: 3, maxlength: 8000, spellcheck: 'false', placeholder: 'Uno o varios ID. También vale el enlace de invitación del bot', 'aria-label': 'ID de los bots', translate: 'no' });
    const why = h('input.input', { maxlength: 160, value: 'Bot malicioso', 'aria-label': 'Motivo' });
    const out = h('div.bl-res', { 'aria-live': 'polite' });
    const SAY = {
      ok: (r) => ['ok', `En la lista. Echado de ${r.bans} servidor(es).${r.more ? ' El resto sigue solo.' : ''}`], already: () => ['', 'Ya estaba en la lista'],
      verified: () => ['warn', 'Verificado por Discord: suele ser un bot conocido. ¿Seguro?'], person: () => ['bad', 'Es una persona, no un bot. Usa «Añadir a una persona»'],
      gone: () => ['bad', 'Discord no encuentra ningún bot con ese ID'], bad: () => ['bad', 'No es un ID válido'], own: () => ['bad', 'Es de ASTRIX: no se puede añadir'], fail: () => ['bad', 'Discord no ha contestado. Prueba otra vez'],
    };
    const send = async (b) => {
      const { rows } = await api('POST', '/creator/blacklist/bots', { ...b, reason: why.value });
      const ok = rows.filter((r) => r.state === 'ok').map((r) => r.id);
      if (ok.length) await done(ok).catch(() => {});
      return rows;
    };
    const line = (r) => {
      const [tone, text] = SAY[r.state](r);
      const el = h(`div.bl-one${tone ? `.${tone}` : ''}`, h('div.grow', h('div.bl-who', r.name ? h('b', { translate: 'no' }, r.name) : null, h('code', { translate: 'no' }, r.id)), h('small', text)),
        r.state === 'verified' ? h('button.btn.small.danger', { type: 'button', onclick: (ev) => busy(ev.currentTarget, async () => { try { el.replaceWith(line((await send({ ids: r.id, force: true }))[0])); } catch (e) { toast(e.message, 'error'); } }) }, 'Añadir igualmente') : null);
      return el;
    };
    return h('div.card.bl-add',
      h('div.card-head', tile('⛔', 'Moderación', 'sm'), h('div.grow', h('h3', 'Añadir bots maliciosos'), h('p', 'Se les banea en todos los servidores con ASTRIX que usen la lista. Esto solo lo ves tú'))),
      h('div.field', h('label', 'ID de los bots'), ids),
      h('div.field', h('label', 'Motivo'), why, h('div.help', 'Lo ven todos los servidores: no pongas datos de nadie.')),
      h('button.btn.danger', { type: 'button', onclick: (ev) => busy(ev.currentTarget, async () => {
        try {
          const rows = await send({ ids: ids.value });
          out.replaceChildren(...rows.map(line));
          // Se quedan escritos solo los que se pueden volver a intentar
          ids.value = rows.filter((r) => ['bad', 'gone', 'fail'].includes(r.state)).map((r) => r.id).join('\n');
        } catch (e) { toast(e.message, 'error'); }
      }) }, 'Añadir a la lista negra'), out);
  }

  /** Lo que solo ve el creador: revisar ataques, apelaciones, añadir y quitar. `fresh`: los que acaban de entrar. */
  function blAdmin(d, reload, fresh = []) {
    const a = d.admin;
    const call = (m, u, b, msg) => async () => { const r = await api(m, u, b && b()); toast(typeof msg === 'function' ? msg(r) : msg, 'ok'); };
    const put = (e) => {
      const id = h('input.input', { inputmode: 'numeric', maxlength: 21, value: e?.id || '', disabled: !!e, placeholder: '123456789012345678' });
      const why = h('input.input', { maxlength: 160, value: e?.ev?.at(-1)?.what?.replace(/^Reporte de [^:]*: /, '') || '', placeholder: 'Ej: Bot de raid' });
      return modal(e ? `Banear a ${e.name} en todos` : 'Añadir a la lista negra', [
        h('p', 'Se le banea en todos los servidores con ASTRIX que usen la lista. Puedes deshacerlo.'),
        h('div.field', h('label', 'ID de la cuenta o del bot'), id), h('div.field', h('label', 'Motivo'), why, h('div.help', 'Lo ven todos los servidores: no pongas datos de nadie.'))],
      { okText: 'Banear en todos', danger: true, onOk: call('POST', '/creator/blacklist', () => ({ id: id.value, reason: why.value }), (r) => `En la lista. Echado de ${r.bans} servidor(es).${r.left ? ' El resto sigue solo.' : ''}`) }).then((ok) => { if (ok) reload(); });
    };
    const clear = (e, wait) => modal(wait ? `¿${e.name} está bien?` : `¿Quitar a ${e.name}?`, h('p', wait ? 'Se descarta y no se vuelve a proponer en un mes. Nunca más entrará solo en la lista.' : 'Sale de la lista y se quitan los baneos que puso ASTRIX por ella.'),
      { okText: wait ? 'Está bien' : 'Quitar de la lista', onOk: call('DELETE', `/creator/blacklist/${e.id}`, null, (r) => (wait ? 'Descartado' : `Fuera de la lista. Baneos quitados: ${r.undone}.`)) }).then((ok) => { if (ok) reload(); });
    const reject = (e) => {
      const why = h('textarea.input', { rows: 3, maxlength: 300, placeholder: 'Opcional: le llega por privado' });
      return modal('Rechazar la apelación', h('div.field', h('label', 'Respuesta'), why), { okText: 'Rechazar', danger: true, onOk: call('POST', `/creator/blacklist/${e.id}/reject`, () => ({ why: why.value }), 'Apelación rechazada') }).then((ok) => { if (ok) reload(); });
    };
    // Quién está detrás de un bot: solo lo que dice Discord; lo demás se marca como pista o como «no se sabe»
    const person = (p) => [h('b', { translate: 'no' }, p.name), ' ', h('code', { translate: 'no' }, p.id)];
    const who = (x) => (x.by === undefined ? null : h('div.bl-from',
      h('div', h('span', '👤 Quién lo metió:'), ' ', x.by ? [person(x.by), ' · ', blDate(x.by.at)] : h('span', x.denied ? 'ASTRIX no tiene permiso para ver el registro de auditoría de ese servidor' : 'Discord ya no lo guarda (solo 45 días)')),
      h('div', h('span', x.order && !x.order.sure ? '🔎 Pista, justo antes escribió un comando:' : '🎮 Quién le dio la orden:'), ' ', x.order ? [person(x.order), x.order.cmd ? [' · ', h('code', { translate: 'no' }, x.order.cmd)] : null] : h('span', 'No se sabe: Discord no lo dice')),
      x.said ? h('div', h('span', '📝 El bot dejó escrito:'), ' ', h('span', { translate: 'no' }, `«${x.said}»`)) : null,
      x.out ? h('div', x.out === 'ban' ? '⛔ Baneado en ese servidor' : x.out === 'out' ? '👢 Ya no está en ese servidor' : '⚠️ Sigue dentro de ese servidor: sube el rol de ASTRIX arriba del todo') : null));
    const evs = (e) => h('ul.bl-ev', e.ev.slice(-5).map((x) => h('li', h('b', { translate: 'no' }, x.gname), ' · ', h('span', x.what), ' · ', blDate(x.at), who(x))));
    const mode = h('select.input', [['nunca', 'Nunca: los reviso todos yo'], ['dos', 'Si el bot ataca 2 servidores de dueños distintos (recomendado)'], ['siempre', 'Al primer ataque de un bot']].map(([v, l]) => h('option', { value: v, selected: v === a.mode }, l)));
    mode.addEventListener('change', () => call('POST', '/creator/blacklist/mode', () => ({ mode: mode.value }), 'Guardado')().catch((e) => { mode.value = a.mode; toast(e.message, 'error'); }));
    const appeals = a.on.filter((e) => e.appeal);
    return h('div.card.bl-admin',
      h('div.card-head', tile('👑', 'Configuración', 'sm'), h('div.grow', h('h3', 'Zona de creador'), h('p', 'Esto solo lo ves tú')), h('button.btn', { onclick: () => put() }, 'Añadir a una persona')),
      h('div.field', h('label', 'Banear en todos sin esperarme'), mode, h('div.help', 'Solo vale para bots. Los bots verificados por Discord y las personas los decides siempre tú.')),
      appeals.length ? [h('div.section-label', 'Apelaciones', h('span', String(appeals.length))), appeals.map((e) => h('div.don-claim', h('div.grow', h('div.bl-who', blWho(e)), h('small', h('b', 'Motivo:'), ' ', h('span', e.reason)), h('p', { translate: 'no' }, `«${e.appeal.text}»`), h('small', { translate: 'no' }, `${e.appeal.name} · ${e.appeal.uid}`)),
        h('div.don-claim-b', h('button.btn.small.primary', { onclick: () => clear(e) }, 'Aceptar'), h('button.btn.small', { onclick: () => reject(e) }, 'Rechazar'))))] : null,
      h('div.section-label', 'Por revisar', h('span', String(a.wait.length))),
      a.wait.length ? a.wait.map((e) => h('div.don-claim', h('div.grow', h('div.bl-who', blWho(e), e.verified ? h('span.badge.ok', 'Verificado por Discord') : null, e.wasSafe ? h('span.badge', 'Ya lo diste por bueno') : null), evs(e)),
        h('div.don-claim-b', h('button.btn.small.danger', { onclick: () => put(e) }, 'Banear en todos'), h('button.btn.small', { onclick: () => clear(e, true) }, 'Está bien')))) : h('p.muted', 'Nada por revisar.'),
      h('div.section-label', 'En la lista', h('span', String(a.on.length))),
      a.on.length ? h('div.bl-list', a.on.map((e) => h(`div.bl-row${fresh.includes(e.id) ? '.new' : ''}`, h('div.grow', h('div.bl-who', blWho(e)), h('small', e.reason), h('small', `${blDate(e.at)} · ${e.by === 'auto' ? 'Automático' : 'Añadido por ti'} · Echado de ${e.bans} servidor(es)`), e.ev.length ? evs(e) : null), h('button.btn.small', { onclick: () => clear(e) }, 'Quitar')))) : h('p.muted', 'Todavía no hay nadie en la lista.'));
  }

  // ───────── Donaciones a ASTRIX ─────────
  async function renderDonate(main) {
    const G = state.guild;
    const gid = G.guild.id;
    main.append(crumbs('Donaciones'), h('div.loader', h('div.spinner'), 'Cargando…'));
    let d;
    try { d = await api('GET', `/guilds/${gid}/donate`); } catch (e) { main.lastChild.replaceWith(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
    const reload = () => { main.replaceChildren(); renderDonate(main); };
    const eur = (n) => `${Number(n).toLocaleString(LOC(), { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })} €`;
    const parse = (v) => { const n = Number(String(v).replace(/[€\s]/g, '').replace(',', '.')); return n >= 0.5 && n <= 10000 ? Math.round(n * 100) / 100 : null; };
    const levelAt = (n) => [...d.levels].reverse().find((l) => n >= l.min);

    // Cantidad: botones rápidos o la que se quiera
    let amount = 5;
    const free = h('input.input', { inputmode: 'decimal', placeholder: 'Otra cantidad', maxlength: 8, 'aria-label': 'Otra cantidad' });
    const quick = h('div.don-quick');
    const gets = h('div.don-gets');
    const payBtn = h('a.btn.primary.don-pay', { target: '_blank', rel: 'noopener' });
    const cards = h('div.don-levels');
    const paint = () => {
      const total = d.mine.total + (amount || 0);
      const l = amount ? levelAt(total) : null;
      quick.replaceChildren(...[3, 5, 15, 30].map((n) => h(`button${amount === n && !free.value ? '.on' : ''}`, { type: 'button', onclick: () => { amount = n; free.value = ''; paint(); } }, eur(n))));
      gets.replaceChildren(...(l ? [h('span', d.mine.level?.key === l.key ? 'Tu nivel' : d.mine.total ? 'Con esto llegas a' : 'Consigues'), donBadge(l)] : [h('span', 'Desde 0,50 €, lo que tú quieras.')]));
      // PayPal.me acepta la cantidad en el enlace; en el resto se escribe en su página
      const pp = /^https:\/\/(www\.)?paypal\.me\/[\w.-]+\/?$/i.test(d.link);
      payBtn.href = pp && amount ? `${d.link.replace(/\/$/, '')}/${amount}EUR` : d.link;
      payBtn.textContent = amount ? `💙 Donar ${eur(amount)}` : '💙 Donar';
      payBtn.classList.toggle('disabled', !amount);
      cards.replaceChildren(...d.levels.map((x) => h(`div.don-level${l?.key === x.key ? '.next' : ''}${d.mine.level?.key === x.key ? '.mine' : ''}`, { style: `--dc:${x.color}` },
        h('div.don-level-top', h('span.don-ic', x.icon), h('div', h('b', x.name), h('small', x.min ? `Desde ${eur(x.min)}` : 'Cualquier cantidad'))),
        h('ul', x.perks.map((k) => h('li', k))),
        d.mine.level?.key === x.key ? h('span.don-mine', 'Tu nivel') : null)));
    };
    free.addEventListener('input', () => { amount = parse(free.value); paint(); });
    payBtn.addEventListener('click', (e) => { if (!amount) { e.preventDefault(); toast('Escribe una cantidad desde 0,50 €.', 'error'); } });

    const claim = () => {
      const am = h('input.input', { inputmode: 'decimal', value: amount ? String(amount).replace('.', ',') : '', placeholder: '5', maxlength: 8 });
      const who = h('input.input', { placeholder: 'Como sale en el pago', maxlength: 80 });
      const idea = h('textarea.input', { rows: 3, maxlength: 400, placeholder: 'Me gustaría que ASTRIX…' });
      const phrase = h('input.input', { maxlength: 80, placeholder: 'Ej: ¡A por todas!' });
      const show = h('input', { type: 'checkbox', checked: true });
      const pf = h('div.field', h('label', 'Tu frase para el muro'), phrase);
      const sync = () => { pf.style.display = d.mine.total + (parse(am.value) || 0) >= 15 ? '' : 'none'; };
      am.addEventListener('input', sync); sync();
      return modal('Ya he donado', [
        h('div.field', h('label', '¿Cuánto has donado? (€)'), am),
        h('div.field', h('label', 'Nombre con el que has pagado'), who, h('div.help', 'Solo lo ve el creador de ASTRIX, para encontrar tu pago.')),
        h('div.field', h('label', '¿Qué te gustaría que mejorara? (opcional)'), idea), pf,
        h('div.field', h('label.check', show, ' Salir con mi nombre en el muro'))],
      { okText: 'Enviar', onOk: async () => { await api('POST', `/guilds/${gid}/donate/claim`, { amount: am.value, who: who.value, idea: idea.value, phrase: phrase.value, show: show.checked }); } })
        .then((ok) => { if (ok) { toast('¡Gracias! 💙 Lo comprobamos y te avisamos por privado.'); reload(); } });
    };

    const status = d.mine.pending ? h('div.callout', h('div.callout-icon', '⏳'), h('div', h('b', 'Estamos comprobando tu donación'), h('p', 'Te avisaremos por privado en Discord. ¡Gracias!')))
      : d.mine.rejected ? h('div.callout.warn', h('div.callout-icon', '💳'), h('div', h('b', 'No hemos encontrado tu última donación'), h('p', d.mine.rejected.reason || 'Revisa el pago y vuelve a avisar.'))) : null;
    const goal = d.goal ? h('div.don-goal', h('div.don-goal-t', h('span', 'Meta de este mes'), h('b', `${eur(d.month)} / ${eur(d.goal)}`)), h('div.don-bar', h('i', { style: `width:${Math.min(100, (d.month / d.goal) * 100)}%` }))) : null;

    const wall = h('div.card', h('div.card-head', tile('🏆', 'Configuración', 'sm'), h('div.grow', h('h3', 'Muro de donadores'), h('p', 'La gente que hace posible ASTRIX'))),
      d.wall.length ? h('div.don-wall', d.wall.map((w, i) => h('div.don-row', { style: `--dc:${w.level.color}` }, h('span.don-n', String(i + 1)), h('div.grow', h('b', w.name ? { translate: 'no' } : {}, w.name || 'Anónimo'), w.phrase ? h('small', { translate: 'no' }, `«${w.phrase}»`) : null), donBadge(w.level))))
        : h('p.muted', 'Todavía no hay nadie. ¡Sé la primera persona!'));

    main.lastChild.replaceWith(h('div.don',
      d.creator ? donateAdmin(d, reload, eur) : null,
      h('div.don-hero',
        h('div.grow', h('div.don-eyebrow', 'APOYA A ASTRIX'), h('h2', 'Ayuda a que ASTRIX siga creciendo'),
          h('p', 'ASTRIX lo hace una sola persona. Tu donación va directa a su creador para mejorar el bot y mantenerlo encendido.'), goal),
        h('img.don-gif', { src: ANIM.src, alt: 'Logo de ASTRIX' })),
      status,
      d.link ? h('div.card.don-box',
        h('h3', '¿Cuánto quieres donar?'), quick, h('div.don-free', free, h('span', '€')), gets,
        h('div.don-actions', payBtn, d.mine.pending ? null : h('button.btn', { onclick: claim }, '✅ Ya he donado')),
        h('p.help.muted', 'Se paga en la página del creador, no aquí. Después pulsa «Ya he donado» para recibir tus ventajas.'))
        : h('div.card.empty-state', h('div.big', '💙'), h('p', 'Las donaciones se abrirán muy pronto.')),
      h('div.section-label', 'Lo que consigues'), cards,
      h('p.help.muted.don-note', 'Son detalles de agradecimiento. Ninguna función del bot depende de donar.'),
      d.mine.total ? h('p.don-total', `Llevas ${eur(d.mine.total)}.`, d.mine.next ? ` Te faltan ${eur(d.mine.next.left)} para ${d.mine.next.icon} ${d.mine.next.name}.` : ' Tienes el nivel más alto. ¡Gracias!') : null,
      wall));
    paint();
  }

  /** Lo que solo ve el creador en «Donaciones»: su enlace, la meta y los avisos por aprobar. */
  function donateAdmin(d, reload, eur) {
    const a = d.admin;
    const link = h('input.input', { value: a.link, placeholder: 'https://paypal.me/tu-usuario o https://ko-fi.com/tu-usuario', maxlength: 300 });
    const goal = h('input.input', { inputmode: 'decimal', value: a.goal || '', placeholder: '0 = sin meta', maxlength: 8 });
    const act = (method, url, body, msg) => async () => { await api(method, url, body?.() ?? {}); toast(msg); };
    const approve = (c) => {
      const am = h('input.input', { inputmode: 'decimal', value: String(c.said).replace('.', ','), maxlength: 8 });
      modal('Aprobar donación', [h('p', 'Mira antes en tu cuenta que el pago ha llegado.'), h('div.field', h('label', 'Cantidad que ha llegado (€)'), am)],
        { okText: 'Aprobar', onOk: act('POST', `/creator/donate/claims/${c.id}`, () => ({ ok: true, amount: am.value }), 'Aprobada. Ya tiene sus ventajas.') }).then((ok) => ok && reload());
    };
    const reject = (c) => {
      const why = h('input.input', { maxlength: 200, placeholder: 'Opcional' });
      modal('No ha llegado', [h('p', 'Se lo decimos por privado y podrá volver a avisar.'), h('div.field', h('label', 'Motivo'), why)],
        { okText: 'Enviar', danger: true, onOk: act('POST', `/creator/donate/claims/${c.id}`, () => ({ ok: false, reason: why.value }), 'Avisado') }).then((ok) => ok && reload());
    };
    const del = (c) => modal('Quitar donación', [h('p', 'Deja de contar para su nivel y para el muro.')],
      { okText: 'Quitar', danger: true, onOk: act('DELETE', `/creator/donate/claims/${c.id}`, null, 'Quitada') }).then((ok) => ok && reload());
    const line = (c) => h(`div.don-claim${c.status ? '.done' : ''}`,
      h('div.grow', h('b', { translate: 'no' }, `${c.name} · ${eur(c.status ? c.amount : c.said)}`),
        h('small', 'Pagó como', ' ', h('span', { translate: 'no' }, `${c.who} · ${c.gname} · ${fmtDate(c.at)}`)),
        c.idea ? h('p', { translate: 'no' }, `💡 ${c.idea}`) : null, c.phrase ? h('p', { translate: 'no' }, `«${c.phrase}»`) : null),
      c.status ? h('button.btn.small.ghost', { title: 'Quitar donación', onclick: () => del(c) }, '🗑️')
        : h('div.don-claim-b', h('button.btn.small.primary', { onclick: () => approve(c) }, '✅ Ha llegado'), h('button.btn.small', { onclick: () => reject(c) }, 'No ha llegado')));
    const wait = a.claims.filter((c) => !c.status);
    const done = a.claims.filter((c) => c.status);
    return h('div.card.don-admin',
      h('div.card-head', tile('👑', 'Configuración', 'sm'), h('div.grow', h('h3', 'Tu zona de creador'), h('p', 'Solo la ves tú')), h('span.badge.ok', `Total: ${eur(a.total)}`)),
      a.link ? null : h('div.callout.warn', h('div.callout-icon', '👉'), h('div', h('b', 'Falta tu enlace de pago'), h('p', 'Hasta que lo pongas, la gente ve «muy pronto».'))),
      wait.length ? [h('div.section-label', 'Por comprobar', h('span', String(wait.length))), wait.map(line)] : null,
      h('div.fields',
        h('div.field', h('label', 'Enlace de pago'), link, h('div.help', a.inherited ? 'Ahora usa el de «Creador · Premium». Puedes poner otro.' : 'Con PayPal.me, la cantidad ya sale puesta. Cuidado: PayPal puede enseñar tu nombre a quien te paga.')),
        h('div.field', h('label', 'Meta del mes (€)'), goal, h('div.help', 'Sale una barra con lo conseguido este mes. Vacío = no se enseña.'))),
      h('button.btn.primary', { onclick: (e) => busy(e.currentTarget, async () => { try { await api('POST', '/creator/donate/config', { link: link.value, goal: goal.value }); toast('Guardado'); reload(); } catch (err) { toast(err.message, 'error'); } }) }, 'Guardar'),
      done.length ? h('details.don-done', h('summary', `Aprobadas (${done.length})`), done.map(line)) : null);
  }

  // ───────── Máximo de miembros del plan gratis ─────────
  /** Barra «850 de 1.000». Sin máximo, dice por qué. */
  function limitCard(l) {
    if (!l || l.why === 'premium') return null;
    const why = { free: 'El creador de ASTRIX te ha quitado el máximo.', before: 'Ya tenías ASTRIX antes de que hubiera máximo, así que tú no tienes.', owner: 'Es un servidor del creador de ASTRIX.' }[l.why];
    const pct = Math.min(100, Math.round((l.count / l.max) * 100));
    return h('div.card.limit-card', h('div.card-head', tile('👥', 'Comunidad', 'sm'), h('div.grow', h('h3', 'Miembros'), h('p', why || 'El plan gratis llega hasta aquí. Con Premium no hay máximo.')),
      h('b.pct', why ? `${fmtNum(l.count)} · sin máximo` : `${fmtNum(l.count)} / ${fmtNum(l.max)}`)),
    why ? null : h(`div.progress${l.over ? '.over' : ''}`, h('i', { style: `width:${pct}%` })));
  }
  /** Aviso cuando se acerca o se pasa. `mod`: página de un módulo (solo si está parado). */
  function limitNote(l, mod = null) {
    if (!l || l.why || (mod ? !l.paused || !l.extras.includes(mod) : l.count < l.max * 0.9)) return null;
    const g = state.guild.guild.id;
    return h(`div.callout${l.over ? '.warn' : ''}.limit-note`, h('div.callout-icon', l.paused ? '⏸️' : '👥'),
      h('div.grow',
        h('b', mod ? 'En pausa por el máximo de miembros' : l.paused ? 'Los extras están en pausa' : l.over ? 'Has pasado del máximo del plan gratis' : 'Te acercas al máximo del plan gratis'),
        h('p', `Tienes ${fmtNum(l.count)} miembros y el plan gratis llega hasta ${fmtNum(l.max)}.`),
        l.paused ? h('p', 'Se han parado bienvenida, despedida, cumpleaños, sorteos, encuestas y sugerencias. Con Premium, o si bajas del máximo, vuelven solos.')
          : l.over ? h('p', l.until ? `Tienes hasta el ${fmtDate(l.until)} para activar Premium. Después se paran los extras.` : 'Tienes 7 días para activar Premium. Después se paran los extras.') : null,
        h('p', '🛡️ ', h('span', 'La seguridad, la moderación, los tickets y la verificación no se paran nunca.'))),
      h('button.btn.small.primary', { onclick: () => go(`#/g/${g}/premium`) }, 'Ver Premium'));
  }

  // ───────── Gana Premium trayendo servidores ─────────
  const INVITE_STATE = { ok: ['+7 días', '.ok'], gone: ['Quitaron ASTRIX', ''], late: ['No cuenta', ''], full: ['Máximo alcanzado', ''] };
  /** Página «Gana Premium»: el enlace del servidor, cómo funciona y textos listos para pasarlo. */
  async function renderInvite(main) {
    const G = state.guild;
    main.append(crumbs('Panel', 'Gana Premium'), h('div.loader', h('div.spinner'), 'Cargando…'));
    let v;
    try { v = await api('GET', `/guilds/${G.guild.id}/invite`); } catch (e) { main.lastChild.replaceWith(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
    const copy = (text, done) => async (e) => {
      const box = e.currentTarget.closest('.inv-text, .inv-link').querySelector('.inv-copy');
      try { await navigator.clipboard.writeText(text); toast(done, 'ok'); } catch { const r = document.createRange(); r.selectNodeContents(box); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Tu navegador no deja copiar. Está marcado: cópialo a mano', 'error'); }
    };
    const step = (n, t, d) => h('div.inv-step', h('span.x-num', { translate: 'no' }, n), h('b', t), h('span', d));
    const fact = (n, t) => h('div', h('b', { translate: 'no' }, fmtNum(n)), h('span', t));
    const line = (x) => {
      const left = Math.ceil((x.ready - Date.now()) / 86_400_000);
      const [text, cls] = INVITE_STATE[x.state] || [left > 0 ? (left === 1 ? 'Falta 1 día' : `Faltan ${left} días`) : x.people !== null ? `Tiene ${x.people} de ${v.people} personas` : 'Se está comprobando', ''];
      return h('div.code-row', h('span.grow', `Servidor del ${new Date(x.at).toLocaleDateString(LOC())}`), h(`span.badge${cls}`, text));
    };
    // Los textos se copian en el idioma en que se está viendo el panel
    const en = LOC().startsWith('en');
    const texts = en ? [
      ['Para un canal de Discord', `🛡️ **Protect your server with ASTRIX**\n• Stops raids and nukes, and bans whoever starts them\n• Catches scams and fake links\n• Verification, tickets, logs and moderation\n\nIt’s free and you set it up from the web:\n${v.url}`],
      ['Para el dueño de un servidor', `Hi! I use ASTRIX to protect my server from raids and scams. It’s free and takes a couple of minutes to set up. Have a look, in case it’s useful for yours: ${v.url}`],
      ['Para la descripción de un vídeo', `My Discord server’s security bot 🛡️ Free: ${v.url}\n#discord #discordbot #roleplay`],
    ] : [
      ['Para un canal de Discord', `🛡️ **Protege tu servidor con ASTRIX**\n• Frena raids y nukes, y banea a quien los hace\n• Caza estafas y enlaces falsos\n• Verificación, tickets, registros y moderación\n\nEs gratis y se configura desde la web:\n${v.url}`],
      ['Para el dueño de un servidor', `¡Buenas! Uso ASTRIX para proteger mi servidor de raids y estafas. Es gratis y se pone en un par de minutos. Échale un ojo por si te sirve para el tuyo: ${v.url}`],
      ['Para la descripción de un vídeo', `El bot de seguridad de mi servidor de Discord 🛡️ Gratis: ${v.url}\n#discord #discordbot #roleplay`],
    ];
    const rule = (icon, t, d) => h('div.inv-rule', tile(icon, 'Configuración', 'sm'), h('div', h('b', t), h('span', d)));
    main.lastChild.replaceWith(h('div.inv',
      heroBox('gana', 'Gana Premium gratis', 'Pasa tu enlace a otros servidores. Por cada uno que añada ASTRIX, este servidor gana 7 días de Premium, hasta un máximo de 14.', null, h('span.hero-pill', window.AstrixIcon('premium'), '+7 días por servidor')),
      h('div.card.inv-link', h('div.card-head', tile('🔗', 'Configuración', 'sm'), h('div.grow', h('h3', 'Tu enlace'), h('p', 'Es solo de este servidor. Quien lo abre ve la web de ASTRIX y lo añade desde ahí.'))),
        h('div.mw-row', h('code.mw-url.inv-copy', { translate: 'no' }, v.url), h('button.btn.primary', { onclick: copy(v.url, 'Enlace copiado') }, '📋 Copiar enlace')),
        h('div.inv-facts', fact(v.ok, 'Conseguidos'), fact(v.wait, 'En camino'), fact(v.ok * v.days, `de ${v.max} días ganados`)),
        v.ok * v.days >= v.max ? h('p.help.muted', 'Ya has ganado el máximo de días gratis. ¡Gracias por recomendar ASTRIX!') : null),
      h('div.card', h('div.card-head', tile('💡', 'Configuración', 'sm'), h('div.grow', h('h3', 'Cómo funciona'), h('p', 'Los días son para ti, que eres quien invita.'))),
        h('div.inv-steps',
          step('01', 'Pasa tu enlace', 'A dueños de otros servidores, por Discord o en tus redes.'),
          step('02', 'Añaden ASTRIX', 'Desde tu enlace y en un servidor que no lo haya tenido.'),
          step('03', 'Ganas 7 días', 'A los 3 días se suman solos y te llega un mensaje privado.'))),
      h('div.card', h('div.card-head', tile('📣', 'Configuración', 'sm'), h('div.grow', h('h3', 'Mensajes listos para copiar'), h('p', 'Ya llevan tu enlace. Publícalos solo donde te dejen.'))),
        h('div.inv-texts', texts.map(([t, text]) => h('div.inv-text', h('b', t), h('pre.inv-copy', { translate: 'no' }, text), h('button.btn.small', { onclick: copy(text, 'Mensaje copiado') }, '📋 Copiar')))),
        h('div.inv-img', h('img', { src: ANIM.src, alt: '', loading: 'lazy' }), h('div.grow', h('b', 'Imagen para acompañar'), h('span', 'El logo de ASTRIX en movimiento, para subirlo con el mensaje.')),
          h('a.btn.small', { href: ANIM.gif, download: 'astrix.gif' }, window.AstrixIcon('download'), 'Descargar'))),
      h('div.card', h('div.card-head', tile('📋', 'Configuración', 'sm'), h('div.grow', h('h3', 'Servidores que has traído'), h('p', 'Aquí ves cuáles cuentan ya y cuánto les falta a los demás.'))),
        v.list.length ? h('div.code-list', v.list.map(line)) : h('p.muted', 'Todavía ninguno. Saldrán aquí en cuanto alguien añada ASTRIX con tu enlace.')),
      h('div.card', h('div.card-head', tile('✅', 'Configuración', 'sm'), h('div.grow', h('h3', 'Qué servidores cuentan'))),
        h('div.inv-rules',
          rule('👥', 'Con 10 personas o más', 'Sin contar bots ni cuentas de menos de un mes.'),
          rule('⏳', 'Que lo mantengan 3 días', 'Si quitan ASTRIX antes, no cuenta.'),
          rule('👑', 'De otro dueño', 'Tus propios servidores no cuentan.'),
          rule('🎯', 'Una vez cada uno', 'Solo si nunca habían tenido ASTRIX.'),
          rule('🎁', 'Hasta 14 días en total', 'Es el máximo gratis para cada servidor: dos servidores traídos.')))));
  }

  const PERK_TONES = ['255,190,70', '96,165,250', '56,211,238', '46,229,143', '255,176,32', '232,121,249', '167,139,250', '125,180,255', '255,140,90', '255,214,80', '244,114,182'];
  async function renderPremium(main) {
    const G = state.guild;
    main.append(crumbs('Configuración', 'ASTRIX Premium'), h('div.loader', h('div.spinner'), 'Cargando…'));
    let d;
    try { d = await api('GET', `/guilds/${G.guild.id}/premium`); } catch (e) { main.lastChild.replaceWith(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
    const st = d.status;
    G.premium = st;
    G.limit = d.limit;
    const code = h('input.input', { placeholder: 'ASTRIX-XXXX-XXXX-XXXX', maxlength: 40, autocomplete: 'off', spellcheck: 'false', style: 'text-transform:uppercase;letter-spacing:1px;font-weight:700' });
    const annSel = h('select.input', h('option', { value: '' }, 'No anunciar'),
      G.channels.filter((c) => ['text', 'news'].includes(c.kind) && c.sendable !== false).map((c) => h('option', { value: c.id, selected: c.id === d.announceChannel }, `# ${c.name}`)));
    const redeemBtn = h('button.btn.primary', {
      onclick: (e) => busy(e.currentTarget, async () => {
        try {
          const r = await api('POST', `/guilds/${G.guild.id}/premium/redeem`, { code: code.value, channelId: annSel.value || undefined });
          G.premium = r.status;
          toast(`⭐ ¡Premium activado ${untilText(r.status)}!`, 'ok');
          if (r.announced?.error) toast(`No se pudo anunciar: ${r.announced.error}`, 'error');
          else if (r.announced) toast(`📣 Anunciado en #${r.announced.channelName}`, 'ok');
          renderGuild();
        } catch (err) { toast(err.message, 'error'); }
      }),
    }, 'Canjear código');
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') redeemBtn.click(); });
    const shop = d.shop || {};
    const premiumMods = G.schema.filter((m) => m.premium);
    main.lastChild.replaceWith(h('div.prem',
      h(`div.prem-hero${st.active ? '.on' : ''}`,
        h('div.grow',
          h('div.prem-eyebrow', st.active ? 'TU SERVIDOR ES PREMIUM' : 'MEJORA TU SERVIDOR'),
          h('h2', 'ASTRIX Premium'),
          h('p', st.active ? `Activo ${untilText(st)}. ¡Gracias por apoyar a ASTRIX! 💛` : 'Desbloquea lo más potente de ASTRIX para tu servidor de rol.'),
          h(`span.prem-badge${st.active ? '.on' : ''}`, st.active ? 'Activo' : 'Plan gratis')),
        h('div.prem-orbit', { 'aria-hidden': 'true' }, h('i.hero-ring'), h('i.prem-shine'),
          h('img', { src: '/brand-logo-gold', alt: '', draggable: 'false', onerror: (e) => { e.currentTarget.replaceWith(window.AstrixIcon('premium')); } }))),
      limitCard(d.limit),
      h('div.perks', d.perks.map((p, i) => h('div.perk', { style: `--pc:${PERK_TONES[i % PERK_TONES.length]}` }, h('div.perk-icon', glyph(p.icon)), h('b', p.title), h('span', p.text)))),
      h('div.card.inv-go', tile('🎁', 'Configuración', 'sm'), h('div.grow', h('h3', 'Gana Premium gratis'), h('p.muted', '7 días por cada servidor que traigas, hasta 14.')),
        h('button.btn.primary', { onclick: () => go(`#/g/${G.guild.id}/gana`) }, 'Ver mi enlace')),
      st.active
        ? h('div.card', h('div.card-head', tile('🚀', 'Configuración', 'sm'), h('div.grow', h('h3', 'Ya puedes usar'), h('p', 'Configúralo en estos apartados'))),
          h('div.prem-mods', premiumMods.map((m) => {
            const on = !!G.config[m.key]?.enabled;
            return h(`button.hq-cell${on ? '.on' : ''}`, { type: 'button', onclick: () => go(`#/g/${G.guild.id}/${m.key}`) },
              window.AstrixIcon(m.key), h('span.hq-name', h('b', m.name), h('small', on ? 'Activado' : 'Desactivado')), h(`i.dot${on ? '.on' : ''}`));
          })))
        : h('div.grid2.prem-buy',
          h('div.card', h('div.card-head', tile('💳', 'Configuración', 'sm'), h('div.grow', h('h3', 'Cómo conseguirlo'), h('p', 'Compra Premium y recibirás un código'))),
            shop.price ? h('div.prem-price', shop.price) : null,
            shop.note ? h('p.muted', shop.note) : null,
            h('div.prem-links',
              shop.link ? h('a.btn.primary', { href: shop.link, target: '_blank', rel: 'noopener' }, '🛒 Comprar Premium') : null,
              shop.contact ? h('span.muted', `💬 ${shop.contact}`) : null),
            !shop.link && !shop.contact ? h('p.muted', 'Pide tu código al creador de ASTRIX.') : null),
          h('div.card', h('div.card-head', tile('🎟️', 'Configuración', 'sm'), h('div.grow', h('h3', '¿Ya tienes un código?'), h('p', 'Pégalo aquí y se activa al momento'))),
            h('div.field', code),
            h('div.field', h('label', '📣 Anunciarlo en'), annSel, h('div.help', 'Se publica «¡Premium desbloqueado!» con una imagen en ese canal.')),
            redeemBtn,
            h('p.help.muted', { style: 'margin-top:10px' }, 'También puedes usar /premium canjear en Discord.'))),
      d.creator ? h('p', { style: 'margin-top:18px' }, h('button.btn.small', { onclick: () => go(`#/g/${G.guild.id}/creator`) }, '👑 Ir a la página del creador (códigos y ventas)')) : null));
  }

  async function renderCreator(main) {
    const G = state.guild;
    main.append(crumbs('Configuración', 'Creador · Premium'), h('div.loader', h('div.spinner'), 'Cargando…'));
    let d;
    try { d = await api('GET', '/creator/premium'); } catch (e) { main.lastChild.replaceWith(h('div.callout.danger', h('div.callout-icon', '🔒'), h('div', e.message))); return; }
    const reload = () => { main.replaceChildren(); renderCreator(main); };
    const inp = (attrs) => h('input.input', attrs);
    const fld = (label, el, help) => h('div.field', h('label', label), el, help ? h('div.help', help) : null);
    // Tienda
    const price = inp({ value: d.shop.price || '', placeholder: 'Ej: 4,99 € al mes · 30 € para siempre', maxlength: 80 });
    const link = inp({ value: d.shop.link || '', placeholder: 'https://paypal.me/tu-usuario o https://ko-fi.com/…', maxlength: 300 });
    const contact = inp({ value: d.shop.contact || '', placeholder: 'Ej: Escríbeme por Discord a @lafu', maxlength: 120 });
    const note = inp({ value: d.shop.note || '', placeholder: 'Ej: Después de pagar, mándame el comprobante y te paso el código', maxlength: 300 });
    // Códigos
    const days = inp({ type: 'number', value: 30, min: 1, max: 3650 });
    const count = inp({ type: 'number', value: 1, min: 1, max: 50 });
    const cnote = inp({ placeholder: 'Para quién es (opcional)', maxlength: 100 });
    const life = h('input', { type: 'checkbox' });
    const newBox = h('div');
    const codeRow = (c) => {
      const used = !!c.usedBy;
      const srv = used ? (d.servers.find((x) => x.guildId === c.usedBy)?.name || c.usedBy) : null;
      return h(`div.code-row${used ? '.used' : ''}`,
        h('code', c.code),
        h('span.muted', c.lifetime ? 'Para siempre' : `${c.days} días`),
        h('span.muted.grow', c.note || ''),
        used ? h('span.badge', `Usado · ${srv}`) : h('span.badge.ok', 'Sin usar'),
        h('span.code-actions',
          h('button.btn.small.ghost', { title: 'Copiar', onclick: () => { navigator.clipboard?.writeText(c.code); toast('Código copiado', 'ok'); } }, '📋'),
          used ? null : h('button.btn.small.ghost', { title: 'Borrar', onclick: (e) => busy(e.currentTarget, async () => { try { await api('DELETE', `/creator/premium/codes/${encodeURIComponent(c.code)}`); reload(); } catch (err) { toast(err.message, 'error'); } }) }, '🗑️')));
    };
    // Dar Premium a mano
    const gsel = h('select.input', d.botGuilds.map((g) => h('option', { value: g.id, selected: g.id === G.guild.id }, g.name)));
    const gch = h('select.input', h('option', { value: '' }, 'No anunciar'));
    const loadCh = async () => {
      gch.replaceChildren(h('option', { value: '' }, 'Cargando canales…'));
      try {
        const r = await api('GET', `/creator/premium/channels/${gsel.value}`);
        const opts = [h('option', { value: '' }, 'No anunciar')];
        for (const c of r.channels) {
          opts.push(h('option', { value: c.id, selected: c.id === r.saved }, `# ${c.name}${c.parent ? `  ·  ${c.parent}` : ''}`));
        }
        gch.replaceChildren(...opts);
      } catch (err) { gch.replaceChildren(h('option', { value: '' }, 'No anunciar')); toast(err.message, 'error'); }
    };
    gsel.addEventListener('change', loadCh);
    if (d.botGuilds.length) loadCh();
    const gdays = inp({ type: 'number', value: 30, min: 1, max: 3650 });
    const glife = h('input', { type: 'checkbox' });
    const grant = (revoke) => (e) => busy(e.currentTarget, async () => {
      try {
        const r = await api('POST', '/creator/premium/grant', { guildId: gsel.value, days: Number(gdays.value), lifetime: glife.checked, revoke, channelId: revoke ? undefined : (gch.value || undefined) });
        toast(revoke ? 'Premium quitado' : 'Premium dado', 'ok');
        if (r.announced?.error) toast(`No se pudo anunciar: ${r.announced.error}`, 'error');
        else if (r.announced) toast(`📣 Anunciado en #${r.announced.channelName}`, 'ok');
        if (gsel.value === G.guild.id) state.guild = null;
        reload();
      } catch (err) { toast(err.message, 'error'); }
    });
    // Máximo de miembros del plan gratis: quitárselo a quien quieras
    const lsel = h('select.input', d.botGuilds.map((g) => h('option', { value: g.id }, g.name)));
    const lrows = h('div.code-list');
    const setFree = (gid, free) => (e) => busy(e.currentTarget, async () => {
      try { drawLimit((await api('POST', '/creator/limit', { guildId: gid || lsel.value, free })).list); toast(free ? 'Ese servidor ya no tiene máximo' : 'Vuelve a tener máximo', 'ok'); if ((gid || lsel.value) === G.guild.id) state.guild = null; } catch (err) { toast(err.message, 'error'); }
    });
    const drawLimit = (rows) => lrows.replaceChildren(...(rows.length ? rows.map((x) => h('div.code-row', h('b.grow', { translate: 'no' }, d.botGuilds.find((g) => g.id === x.gid)?.name || x.name || x.gid),
      x.free ? h('span.badge.ok', 'Sin máximo') : h('span.badge', x.paused ? `${fmtNum(x.n)} · en pausa` : `${fmtNum(x.n)} · hasta el ${fmtDate(x.until)}`),
      h('button.btn.small', { onclick: setFree(x.gid, !x.free) }, x.free ? 'Poner máximo' : 'Quitar máximo'))) : [h('p.muted', 'Ningún servidor se pasa del máximo ahora mismo.')]));
    drawLimit(d.limit.list);
    main.lastChild.replaceWith(h('div',
      heroBox('creator', 'Creador · ASTRIX Premium', 'Solo tú ves esta página. Cobra como quieras (PayPal, Ko-fi, Bizum…) y entrega un código: el servidor lo canjea y Premium se activa solo.'),
      serverCard(),
      cronCard(),
      h('div.grid2',
        h('div',
          h('div.card', h('div.card-head', tile('🎟️', 'Configuración', 'sm'), h('div.grow', h('h3', 'Crear códigos'), h('p', 'Cada código vale para un servidor, una sola vez'))),
            h('div.fields', fld('Días de Premium', days), fld('Cuántos códigos', count), fld('Nota', cnote), h('div.field', h('label.check', life, ' Para siempre'))),
            h('button.btn.primary', {
              onclick: (e) => busy(e.currentTarget, async () => {
                try {
                  const r = await api('POST', '/creator/premium/codes', { days: Number(days.value), count: Number(count.value), lifetime: life.checked, note: cnote.value });
                  d.codes = [...r.codes, ...d.codes];
                  newBox.replaceChildren(h('div.callout.ok', h('div.callout-icon', '✅'), h('div.grow', h('b', `${r.codes.length} código(s) creado(s)`), h('div.codes-new', r.codes.map(codeRow)))));
                  list.replaceChildren(...d.codes.map(codeRow));
                } catch (err) { toast(err.message, 'error'); }
              }),
            }, '✨ Crear códigos'),
            newBox),
          h('div.card', h('div.card-head', tile('📜', 'Configuración', 'sm'), h('div.grow', h('h3', `Códigos · ${d.codes.length}`), h('p', 'Los últimos 200'))),
            d.codes.length ? null : h('p.muted', 'Todavía no has creado códigos.'))),
        h('div',
          h('div.card', h('div.card-head', tile('💳', 'Configuración', 'sm'), h('div.grow', h('h3', 'Cómo se compra'), h('p', 'Lo que ven los servidores en la página Premium'))),
            fld('Precio', price), fld('Enlace de pago', link, 'Tiene que empezar por https://'), fld('Contacto', contact), fld('Nota', note),
            h('button.btn.primary', { onclick: (e) => busy(e.currentTarget, async () => { try { await api('POST', '/creator/premium/shop', { price: price.value, link: link.value, contact: contact.value, note: note.value }); toast('Guardado', 'ok'); } catch (err) { toast(err.message, 'error'); } }) }, 'Guardar')),
          h('div.card', h('div.card-head', tile('🏰', 'Configuración', 'sm'), h('div.grow', h('h3', 'Dar o quitar Premium a mano'), h('p', 'Para regalos, pruebas o tus propios servidores'))),
            fld('Servidor', gsel), h('div.fields', fld('Días', gdays), h('div.field', h('label.check', glife, ' Para siempre'))),
            fld('📣 Anunciarlo en', gch, 'Canal de ese servidor donde sale «¡Premium desbloqueado!» con la imagen.'),
            h('div.prem-links', h('button.btn.primary', { onclick: grant(false) }, '⭐ Dar Premium'), h('button.btn', { onclick: grant(true) }, 'Quitar'))),
          h('div.card.limit-admin', h('div.card-head', tile('👥', 'Configuración', 'sm'), h('div.grow', h('h3', `Máximo del plan gratis · ${fmtNum(d.limit.max)}`), h('p', 'Los tuyos, los Premium y los que ya tenían ASTRIX no tienen máximo'))),
            fld('Quitar el máximo a', lsel), h('button.btn.primary', { onclick: setFree(null, true) }, 'Quitar máximo'), lrows),
          h('div.card', h('div.card-head', tile('🎁', 'Configuración', 'sm'), h('div.grow', h('h3', `Servidores traídos con enlace · ${d.invites.length}`), h('p', 'Cada uno que cuenta da 7 días de Premium a quien lo trajo'))),
            d.invites.length ? h('div.code-list', d.invites.map((x) => h('div.code-row', h('b.grow', { translate: 'no' }, `${x.name} ← ${x.from}`), h(`span.badge${x.state === 'ok' ? '.ok' : ''}`, INVITE_STATE[x.state]?.[0] || 'En camino')))) : h('p.muted', 'Ninguno todavía.')),
          h('div.card', h('div.card-head', tile('⭐', 'Configuración', 'sm'), h('div.grow', h('h3', `Servidores Premium · ${d.servers.filter((x) => x.active).length}`))),
            d.servers.length ? d.servers.map((x) => h('div.code-row', h('b.grow', x.name || x.guildId), h(`span.badge${x.active ? '.ok' : ''}`, x.active ? (x.lifetime ? 'Para siempre' : `Hasta ${new Date(x.until).toLocaleDateString(LOC())}`) : 'Caducado'))) : h('p.muted', 'Ningún servidor todavía.'))))));
    const list = h('div.code-list', d.codes.map(codeRow));
    main.querySelectorAll('.grid2 .card')[1].append(list);
  }

  // Tarjeta del creador: el bot encendido 24 horas en un servidor propio
  function serverCard() {
    const card = h('div.card.cron-card.server-card', h('div.card-head', tile('🖥️', 'Configuración', 'sm'), h('div.grow', h('h3', 'Bot encendido 24 horas'), h('p', 'En un hosting de bots gratis (Wispbyte): contesta a los comandos y protege al instante'))), h('div.loader', h('div.spinner'), 'Comprobando…'));
    let timer = null;
    const mins = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`; };
    const draw = (d, script) => {
      const body = [];
      const line = (icon, title, text, ok = true) => body.push(h('div.mw-line', { class: ok ? 'ok' : 'bad' }, h('span.mw-ico', icon), h('div.grow', h('b', title), text ? h('div.help', text) : null)));
      const i = d.state?.info || {};
      if (d.on) line('🟢', 'Encendido', [`Desde ${mins(d.state?.since || Date.now())}`, i.guilds ? `${i.guilds} servidores` : null, i.mem ? `${i.mem} MB` : null, i.v ? `versión ${i.v}` : null].filter(Boolean).join(' · '));
      else if (d.state) line('🔴', 'Apagado', `Último aviso ${mins(d.state.at)}. Mientras tanto, las revisiones las hace la web.`, false);
      else line('⚪', 'Sin instalar', 'Ahora las revisiones las hace la web.');
      if (d.install && !d.on) line(d.install.error ? '⚠️' : '⏳', `Instalación: ${d.install.step}`, d.install.error || mins(d.install.stepAt), !d.install.error);
      const make = h('button.btn.primary', { onclick: (e) => busy(e.currentTarget, async () => {
        try { const r = await api('POST', '/creator/server/code'); draw({ ...d, install: null, pending: { expires: r.expires } }, r); } catch (err) { toast(err.message, 'error'); }
      }) }, script || d.pending ? '🔁 Crear otro código' : '🔑 Crear código de instalación');
      const parts = [];
      let copy = null;
      if (script) {
        const area = (text, rows) => { const b = h('textarea.input.code-script', { readonly: true, rows, spellcheck: 'false', onclick: (e) => e.currentTarget.select() }); b.value = text; return b; };
        const copier = (b) => h('button.btn', { onclick: async () => { try { await navigator.clipboard.writeText(b.value); toast('Copiado', 'ok'); } catch { b.select(); } } }, '📋 Copiar');
        const box = area(script.file, 7);
        parts.push(h('div.field', h('label', 'Sube este archivo «index.js» a tu servidor de Wispbyte y enciéndelo'), box, h('div.help', 'No se lo pases a nadie: quien lo tenga puede coger el control del bot. Vale una sola vez y caduca en 3 horas.')));
        const linux = area(script.script, 6);
        parts.push(h('details.field', h('summary', '¿Tienes un servidor Linux propio?'), h('div.help', 'Ejecuta esto como root, o pégalo en «Initialization script» al crearlo.'), linux, copier(linux)));
        copy = [h('button.btn', { onclick: () => {
          const a = h('a', { href: URL.createObjectURL(new Blob([script.file], { type: 'text/javascript' })), download: 'index.js' });
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        } }, '⬇️ Descargar index.js'), copier(box)];
      } else if (d.pending) parts.push(h('p.muted', 'Hay un código creado sin usar. Si lo has perdido, crea otro: el anterior deja de valer.'));
      const cancel = d.pending ? h('button.btn.ghost', { onclick: (e) => busy(e.currentTarget, async () => { try { await api('DELETE', '/creator/server/code'); toast('Código anulado', 'ok'); await load(); } catch (err) { toast(err.message, 'error'); } }) }, 'Anular código') : null;
      card.replaceChildren(card.firstChild, h('div.mw-lines', body), ...parts, h('div.prem-links', ...(copy || []), make, cancel));
      clearTimeout(timer);
      if ((script || d.pending || d.install) && !d.on) timer = setTimeout(async () => { if (!card.isConnected) return; try { const n = await api('GET', '/creator/server'); draw(n, n.pending ? script : null); } catch { /* se reintenta al volver a entrar */ } }, 15_000);
    };
    const load = async () => { try { draw(await api('GET', '/creator/server')); } catch (err) { card.lastChild.replaceWith(h('p.muted', err.message)); } };
    load();
    return card;
  }

  // Tarjeta del creador: aviso de cada minuto con cron-job.org (el bot crea la tarea con la API)
  function cronCard() {
    const card = h('div.card.cron-card', h('div.card-head', tile('⏱️', 'Configuración', 'sm'), h('div.grow', h('h3', 'Aviso de cada minuto'), h('p', 'Bienvenidas, registros, seguridad y ER:LC si el bot 24 h se apaga'))), h('div.loader', h('div.spinner'), 'Comprobando…'));
    const ago = (t) => {
      const s = Math.round((Date.now() - t) / 1000);
      if (s < 0) { const f = -s; return f < 60 ? `en ${f} s` : `en ${Math.round(f / 60)} min`; }
      return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} días`;
    };
    const draw = (d) => {
      const body = [];
      const line = (icon, title, text, ok = true) => body.push(h('div.mw-line', { class: ok ? 'ok' : 'bad' }, h('span.mw-ico', icon), h('div.grow', h('b', title), text ? h('div.help', text) : null)));
      const w = d.watch || {};
      if (w.companion) line('✅', 'Funcionando con la pieza 24/7', 'No hace falta nada más.');
      else if (w.active) line('✅', `Funcionando · última revisión ${ago(w.lastTick)}`, 'El bot recibe el aviso cada minuto.');
      else line('🕒', w.lastTick ? `Parado · última revisión ${ago(w.lastTick)}` : 'Aún no llega ningún aviso', d.connected ? 'Si acabas de activarlo, espera 1 o 2 minutos y pulsa «Comprobar».' : 'Actívalo abajo: tardas 2 minutos.', false);
      if (d.connected) {
        if (d.error) line('⚠️', d.missing ? 'La tarea ya no existe en cron-job.org' : 'No se pudo leer la tarea', d.missing ? 'Pulsa «Volver a configurar» y se crea otra.' : d.error, false);
        else {
          line(d.enabled ? (d.lastStatus === 1 || d.lastStatus === 0 ? '🟢' : '🔴') : '⏸️', `Tarea de cron-job.org nº ${d.jobId}: ${d.enabled ? d.lastStatusText : 'pausada'}`,
            [d.lastExecution ? `Última vez ${ago(d.lastExecution)}` : null, d.nextExecution ? `próxima ${ago(d.nextExecution)}` : null].filter(Boolean).join(' · ') || null, d.enabled && d.lastStatus <= 1);
        }
        if (d.secretChanged) line('🔑', 'Has cambiado CRON_SECRET', 'Pulsa «Volver a configurar» para que la tarea use el nuevo.', false);
      }
      const key = h('input.input', { type: 'password', placeholder: d.connected ? 'Clave guardada (pega otra solo si quieres cambiarla)' : 'Pega aquí la clave de la API de cron-job.org', autocomplete: 'off', spellcheck: 'false', maxlength: 200 });
      const activate = h('button.btn.primary', {
        onclick: (e) => busy(e.currentTarget, async () => {
          try {
            const r = await api('POST', '/creator/cron', { apiKey: key.value.trim() || undefined });
            key.value = '';
            toast(r.created ? `Tarea creada en cron-job.org (nº ${r.jobId}) ✅` : `Tarea nº ${r.jobId} configurada ✅`, 'ok');
            if (r.disabledDuplicates) toast(`He pausado ${r.disabledDuplicates} tarea(s) repetida(s) que tenías a mano`, 'ok');
            load(true);
          } catch (err) { toast(err.message, 'error'); }
        }),
      }, d.connected ? '🔧 Volver a configurar' : '⚡ Activar automáticamente');
      const extra = d.connected ? [
        h('button.btn', { onclick: (e) => busy(e.currentTarget, () => load(true)) }, '🔄 Comprobar'),
        h('button.btn.ghost', {
          onclick: (e) => busy(e.currentTarget, async () => {
            if (!confirm('¿Olvidar la clave de cron-job.org? La tarea sigue funcionando allí; solo dejarás de verla aquí.')) return;
            try { await api('DELETE', '/creator/cron'); toast('Clave olvidada', 'ok'); load(true); } catch (err) { toast(err.message, 'error'); }
          }),
        }, 'Olvidar clave'),
      ] : [];
      const steps = d.connected ? null : h('ol.cron-steps',
        h('li', 'Entra en ', h('a', { href: 'https://cron-job.org/', target: '_blank', rel: 'noopener' }, 'cron-job.org'), ' y crea una cuenta gratis (o inicia sesión).'),
        h('li', 'Dentro de tu cuenta ve a ', h('b', 'Settings'), ' → apartado ', h('b', 'API'), ' y crea una clave nueva. No le pongas restricción de IP.'),
        h('li', 'Copia la clave, pégala aquí abajo y pulsa ', h('b', '⚡ Activar automáticamente'), '. El bot crea la tarea solo.'));
      card.replaceChildren(...[card.firstChild, h('div.mw-lines', body), steps,
        h('div.field', h('label', '🔑 Clave de la API de cron-job.org'), key, h('div.help', 'Solo la usa el bot para crear y revisar la tarea. No se muestra nunca, ni aquí ni a nadie.')),
        h('div.prem-links', activate, extra)].filter(Boolean));
    };
    const load = async (fresh) => {
      try { draw(await api('GET', `/creator/cron${fresh ? '?fresh=1' : ''}`)); } catch (err) { card.lastChild.replaceWith(h('p.muted', err.message)); }
    };
    load(false);
    return card;
  }

  const crumbs = (...items) => h('div.crumbs', h('a', { onclick: () => go(`#/g/${state.guild.guild.id}`) }, state.guild.guild.name), items.map((i) => [h('span', '›'), h('span', i)]));

  // ───────── Resumen ─────────
  async function renderOverview(main) {
    const G = state.guild;
    const cfg = G.config;
    const warnings = [];
    if (!G.bot.permissions.admin) {
      if (!G.bot.permissions.manageRoles) warnings.push('El bot no tiene el permiso «Gestionar roles»: no podrá dar roles (verificación, sanciones, ascensos…).');
      if (!G.bot.permissions.manageChannels) warnings.push('El bot no tiene el permiso «Gestionar canales»: no podrá crear tickets.');
    }
    const statsBox = h('div.stats', Array.from({ length: 6 }, () => h('div.skeleton')));
    const goMod = (k) => go(`#/g/${G.guild.id}/${k}`);
    const checks = [
      ['general', 'Roles de Fundación, administración y staff', cfg.general.fundacionRoles.length + cfg.general.staffRoles.length > 0],
      ['general', 'Canal de registros', !!cfg.general.logChannel],
      ['verification', 'Verificación configurada', !!(cfg.verification.channel && cfg.verification.verifiedRoles.length)],
      ['rules', 'Canal de normativa', !!cfg.rules.channel],
      ['welcome', 'Canal de bienvenidas', !!cfg.welcome.channel],
      ['tickets', 'Canal del panel de tickets', !!cfg.tickets.panelChannel],
      ['server', 'Canal de estado del servidor', !!cfg.server.channel],
      ['sanctions', 'Canal de registros de sanciones', !!cfg.sanctions.logChannel],
    ];
    const done = checks.filter((c) => c[2]).length;
    const modsAll = G.schema.filter((m) => 'enabled' in cfg[m.key]).length;
    const modsOn = G.schema.filter((m) => cfg[m.key]?.enabled).length;
    const pct = Math.round((done / checks.length) * 100);

    append(main, [
      securityCenter(G, `${modsOn}/${modsAll} módulos activos`),
      limitNote(G.limit),
      warnings.map((w) => h('div.alert.warn', '⚠️ ', w)),
      !G.bot.permissions.limited ? null : h('div.callout.warn',
        h('div.callout-icon', '🔒'),
        h('div.grow',
          h('b', 'El bot no ve los canales privados'),
          G.bot.permissions.admin
            ? h('p', 'El bot tiene Administrador, pero Discord no le está pasando ningún canal privado (staff, sanciones…). Pulsa «Ver qué pasa»: el panel lo comprueba con Discord y te dice la causa exacta y cómo arreglarlo.')
            : h('p', 'Discord no le enseña al bot los canales en los que no tiene permiso (por ejemplo, los de staff o sanciones), así que no salen en el panel. Pulsa «Ver qué pasa»: el panel lo comprueba con Discord y te dice cómo arreglarlo.')),
        h('div.callout-actions',
          h('button.btn.small.primary', { onclick: () => accessDiagnosis() }, '🩺 Ver qué pasa'),
          G.bot.permissions.admin ? null : h('a.btn.small', { href: `/invite?guild=${G.guild.id}&full=1` }, '🔓 Dar acceso a todos los canales'),
          h('button.btn.small.ghost', { onclick: (e) => recheckAccess(e.currentTarget) }, '🔄 Comprobar'))),
      insights(G),
      statsBox,
      h('div.card.start-card',
        h('div.card-head', tile('🚀', 'Configuración'), h('div.grow', h('h3', 'Puesta en marcha'), h('p', `${done} de ${checks.length} pasos completados`)), h('b.pct', `${pct}%`)),
        h('div.progress', h('i', { style: `width:${pct}%` })),
        h('ul.checklist', checks.map(([k, label, ok]) => h(`li${ok ? '.done' : ''}`, { onclick: () => goMod(k) }, h('span.ck', ok ? '✓' : ''), h('span', label))))),
    ]);
    try {
      const s = await api('GET', `/guilds/${G.guild.id}/data/stats`);
      const stat = (e, g, n, l, sub) => h('div.stat', { class: slugGroup(g) }, tile(e, g), h('div.l', l), h('div.n', n), sub ? h('div.s', sub) : null);
      statsBox.replaceChildren(
        stat('🧑‍🤝‍🧑', 'Comunidad', fmtNum(s.members), 'Miembros'),
        stat('🎫', 'Soporte', fmtNum(s.ticketsOpen), 'Tickets abiertos', `${fmtNum(s.ticketsTotal)} en total`),
        stat('⚖️', 'Moderación', fmtNum(s.sanctionsActive), 'Sanciones activas', `${fmtNum(s.sanctionsTotal)} en total`),
        stat('🚫', 'Moderación', fmtNum(s.blacklist), 'En blacklist'),
        stat('🪪', 'Roleplay', fmtNum(s.dni), 'DNI expedidos'),
        stat('⭐', 'Staff', fmtNum(s.ratings), 'Valoraciones de staff'),
        stat('💎', 'Soporte', fmtNum(s.donors), 'Donadores activos'),
        stat('💰', 'Roleplay', `${fmtNum(s.money)} ${s.currency}`, 'Dinero en circulación'));
    } catch (e) {
      statsBox.replaceChildren(h('div.alert', e.message));
    }
    return null;
  }

  // ───────── Gráficas del resumen ─────────
  const HUE = { a: '#a87fff', b: '#c0307f', c: '#4a5fe0', d: '#8d8d99' }; // comprobados entre sí para daltonismo
  function insights(G) {
    const C = window.AstrixCharts;
    if (!C) return null;
    const gid = G.guild.id;
    const box = h('section.gx', h('div.skeleton.gx-globe'), h('div.skeleton.gx-side'), h('div.skeleton.gx-wide'), h('div.skeleton.gx-side'));
    const country = (code) => { try { return new Intl.DisplayNames([LOC()], { type: 'region' }).of(code); } catch { return code; } };
    const where = (p) => h('span', { translate: 'no' }, [p.city, country(p.country)].filter(Boolean).join(', '));
    const head = (icon, group, title, sub, extra) => h('div.card-head', tile(icon, group), h('div.grow', h('h3', title), sub ? h('p', sub) : null), extra || null);
    /** Los mismos datos en una tabla, para quien no pueda o no quiera usar la gráfica. */
    const table = (cols, rows) => {
      const det = h('details.gx-data', h('summary', 'Ver los datos'));
      det.addEventListener('toggle', () => {
        if (det.open && !det.querySelector('table')) det.append(h('div.gx-scroll', h('table', h('thead', h('tr', cols.map((c) => h('th', c)))), h('tbody', rows().map((r) => h('tr', r.map((c) => h('td', c))))))));
      });
      return det;
    };
    const n = (v) => (v === null || v === undefined ? '—' : fmtNum(v));
    const plot = (el, fn) => requestAnimationFrame(() => { if (el.isConnected) fn(el); });

    const upFor = (since) => (since ? fmtWait(Math.max(0, Math.round((Date.now() - since) / 1000))) : '—');
    /** La bola y los datos de debajo. `set` los pone al día sin volver a dibujarla, salvo que el bot cambie de sitio. */
    const globe = { el: h('div.card.gx-globe'), key: null, facts: null };
    globe.set = (node) => {
      const p = node.place;
      const key = JSON.stringify([p, node.web, LOC()]);
      if (key !== globe.key) {
        globe.key = key;
        const stage = h('div.gx-stage');
        const tag = p ? h('div.gx-tag', h('div', h('b', { translate: 'no' }, p.city || country(p.country)), h('small', 'Tu servidor, conectado aquí'))) : null;
        const webTag = node.web ? h('div.gx-tag.web', h('div', h('small', 'Web del panel'))) : null;
        plot(stage, () => C.globe(stage, { still: calm, points: [p ? { ...p, main: true, tag } : null, node.web ? { ...node.web, tag: webTag } : null].filter(Boolean) }));
        const f = globe.facts = { on: h('b'), ping: h('b'), up: h('b'), title: h('h3') };
        globe.el.replaceChildren(
          h('div.gx-title', h('small.eyebrow', 'Conexión en directo'), f.title,
            h('p', p ? [p.near ? 'El bot que lo protege está encendido cerca de ' : 'El bot que lo protege está encendido en ', where(p), '.'] : 'La ubicación sale en cuanto el bot mande su próximo aviso, en un minuto más o menos.')),
          stage,
          h('div.gx-facts',
            f.box = h('div.gx-fact', h('span', 'Estado'), f.on),
            h('div.gx-fact', h('span', 'Ubicación'), h('b', p ? where(p) : '—')),
            h('div.gx-fact', h('span', 'Respuesta de Discord'), f.ping),
            h('div.gx-fact', h('span', 'Encendido desde hace'), f.up)));
      }
      const f = globe.facts;
      const put = (el, text) => { if (el.dataset.t !== text) { el.dataset.t = text; el.textContent = text; } };
      f.box.classList.toggle('ok', node.on); f.box.classList.toggle('off', !node.on);
      put(f.on, node.on ? 'En línea' : 'Sin señal');
      put(f.title, node.on ? 'Tu servidor está conectado a ASTRIX' : 'Esperando la señal de ASTRIX');
      put(f.ping, node.ping ? `${fmtNum(node.ping)} ms` : '—');
      put(f.up, upFor(node.since));
      return globe.el;
    };
    function channelCard(d) {
      const c = d.channels;
      const parts = [{ name: 'Texto', color: HUE.a, n: c.text }, { name: 'Voz', color: HUE.b, n: c.voice }, { name: 'Foros', color: HUE.c, n: c.forum }];
      if (c.other) parts.push({ name: 'Otros', color: HUE.d, n: c.other });
      const total = parts.reduce((a, x) => a + x.n, 0);
      const el = h('div');
      C.donut(el, { parts, total, unit: total === 1 ? 'canal' : 'canales', label: 'Canales por tipo' });
      return h('div.card.gx-side', head('💬', 'Comunidad', 'Canales', 'Los que ASTRIX ve en tu servidor'), el,
        h('div.gx-mini', h('div', h('b', n(c.categories)), h('span', 'Categorías')), h('div', h('b', n(d.roles)), h('span', 'Roles'))));
    }
    function memberCard(d) {
      const list = d.members.list;
      const el = h('div');
      const joins = list.reduce((a, x) => a + (x.j || 0), 0);
      const left = list.some((x) => x.l !== null) ? list.reduce((a, x) => a + (x.l || 0), 0) : null;
      const has = list.filter((x) => x.n !== null).length > 1;
      const est = list.some((x) => x.est && x.n !== null);
      if (has) {
        plot(el, () => C.area(el, {
          days: d.days, values: list.map((x) => x.n), est: list.map((x) => x.est), color: HUE.a, label: 'Miembros de los últimos 30 días',
          tip: (i) => [[HUE.a, list[i].est ? 'miembros (estimado)' : 'miembros', n(list[i].n)], [null, 'entraron', n(list[i].j)], [null, 'salieron', n(list[i].l)]],
        }));
      }
      return h('div.card.gx-wide', head('👥', 'Comunidad', 'Miembros', 'Últimos 30 días', h('div.gx-big', h('b', n(d.members.total)), d.members.bots ? h('small', `${fmtNum(d.members.bots)} son bots`) : null)),
        h('div.gx-pills', h('span', h('b', n(joins)), h('em', 'han entrado')), h('span', h('b', n(left)), h('em', 'han salido'))),
        has ? el : h('p.gx-empty', 'ASTRIX empieza a apuntar los miembros hoy: la línea irá creciendo cada día.'),
        est && has ? h('p.gx-note', 'La parte a trazos es una estimación con la fecha de entrada de quienes siguen en el servidor. La línea continua son los días apuntados de verdad, también quién sale.') : null,
        has ? table(['Día', 'Miembros', 'Entraron', 'Salieron'], () => [...list].reverse().map((x) => [C.date(x.d), n(x.n), n(x.j), n(x.l)])) : null);
    }
    function blackCard(d) {
      const b = d.blacklist;
      return h('div.card.gx-side.gx-black', head('⛔', 'Moderación', 'Lista negra', 'Quien ataca un servidor no entra en los demás'),
        h('div.gx-hero', h('b', n(b.global)), h('span', 'en la lista global')),
        h('ul.gx-rows',
          h('li', h('span', 'Bots maliciosos'), h('b', n(b.bots))),
          h('li', h('span', 'Cuentas de personas'), h('b', b.global === null || b.bots === null ? '—' : n(b.global - b.bots))),
          h('li', h('span', 'En la blacklist de tu servidor'), h('b', n(b.here)))),
        h('button.btn.small', { onclick: () => go(`#/g/${gid}/lista-negra`) }, 'Ver la lista negra'));
    }
    function activityCard(d) {
      const a = d.activity;
      const series = [{ name: 'Tickets', color: HUE.a, values: a.tickets }, { name: 'Sanciones', color: HUE.b, values: a.sanctions }, { name: 'Avisos de seguridad', color: HUE.c, values: a.alerts }].filter((x) => x.values);
      const el = h('div');
      const total = (x) => x.values.reduce((p, q) => p + q, 0);
      const any = series.some(total);
      if (any) plot(el, () => C.columns(el, { days: d.days, series, label: 'Actividad de los últimos 30 días', tip: (i) => series.map((x) => [x.color, x.name.toLowerCase(), n(x.values[i])]) }));
      return h('div.card.gx-half', head('📈', 'Eventos', 'Actividad', 'Últimos 30 días'),
        h('ul.gx-keys', series.map((x) => h('li', h('i', { style: `background:${x.color}` }), h('span', x.name), h('b', n(total(x)))))),
        any ? el : h('p.gx-empty', 'Todo tranquilo: ni tickets, ni sanciones, ni avisos en estos 30 días.'),
        any ? table(['Día', ...series.map((x) => x.name)], () => d.days.map((day, i) => [C.date(day), ...series.map((x) => n(x.values[i]))]).reverse()) : null);
    }
    function movesCard(d) {
      const list = d.members.list;
      const up = list.map((x) => x.j); const down = list.map((x) => x.l);
      const sum = (a) => (a.some((v) => v !== null) ? a.reduce((p, q) => p + (q || 0), 0) : null);
      const any = sum(up) || sum(down);
      const el = h('div');
      if (any) plot(el, () => C.moves(el, { days: d.days, up, down, colors: [HUE.a, HUE.b], label: 'Entradas y salidas de los últimos 30 días', tip: (i) => [[HUE.a, 'entraron', n(up[i])], [HUE.b, 'salieron', n(down[i])]] }));
      return h('div.card.gx-half', head('🚪', 'Comunidad', 'Entradas y salidas', 'Últimos 30 días'),
        h('ul.gx-keys', h('li', h('i', { style: `background:${HUE.a}` }), h('span', 'Entraron'), h('b', n(sum(up)))), h('li', h('i', { style: `background:${HUE.b}` }), h('span', 'Salieron'), h('b', n(sum(down))))),
        any ? el : h('p.gx-empty', 'Todavía no ha entrado ni salido nadie en estos 30 días.'),
        any && down.some((v) => v === null) ? h('p.gx-note', 'Las salidas solo se saben de los días que ASTRIX ya tiene apuntados.') : null,
        any ? table(['Día', 'Entraron', 'Salieron'], () => [...list].reverse().map((x) => [C.date(x.d), n(x.j), n(x.l)])) : null);
    }
    function whenCard(d) {
      const flat = d.when.flat();
      const top = Math.max(...flat);
      const el = h('div');
      let names = null;
      if (top) ({ names } = C.heat(el, { grid: d.when, label: 'Movimiento por día de la semana y hora', tip: (v) => (v === 1 ? 'movimiento' : 'movimientos') }));
      const k = flat.indexOf(top);
      return h('div.card.gx-wide', head('🕒', 'Eventos', 'Cuándo hay más movimiento', 'Entradas, tickets, sanciones y avisos de los últimos 30 días, en hora de España',
        top ? h('div.gx-big', h('b', `${k % 24}:00`), h('small', names[Math.floor(k / 24)])) : null),
      top ? el : h('p.gx-empty', 'Aún no hay movimiento que enseñar. Se irá llenando solo.'));
    }
    /** Tarjeta con barras: rows null = no se ha podido leer; vacío = no hay nada. */
    function barsCard(icon, group, title, sub, rows, empty) {
      const el = h('div');
      const some = rows?.some((x) => x.n);
      if (some) C.bars(el, rows);
      return h('div.card.gx-side', head(icon, group, title, sub), some ? el : h('p.gx-empty', rows ? empty : 'No se ha podido leer ahora mismo.'));
    }
    function botsCard(d) {
      const b = d.botsOut;
      return h('div.card.gx-side', head('🤖', 'Moderación', 'Bots expulsados', 'Los que ASTRIX ha echado de tu servidor'),
        h('div.gx-hero', h('b', n(b?.n)), h('span', b?.n === 1 ? 'bot expulsado' : 'bots expulsados')),
        b?.list.length ? h('ul.gx-bots', b.list.map((x) => h('li', h('i', { 'aria-hidden': 'true' }, emo('🤖')), h('div', h('b', { translate: 'no' }, x.name || x.id), h('small', x.why || 'Echado por ASTRIX')), x.t ? h('time', new Date(x.t).toLocaleDateString(LOC(), { day: 'numeric', month: 'short' })) : null)))
          : h('p.gx-empty', b ? 'Ninguno por ahora. Si un bot ataca o entra sin permiso, saldrá aquí.' : 'No se ha podido leer ahora mismo.'));
    }
    const AGES = ['Menos de 1 mes', 'De 1 a 6 meses', 'De 6 meses a 1 año', 'De 1 a 3 años', 'Más de 3 años'];
    let last = null;
    const paint = () => box.replaceChildren(
      globe.set(last.node), channelCard(last), memberCard(last), blackCard(last), movesCard(last), activityCard(last), whenCard(last), botsCard(last),
      barsCard('🎭', 'Roles', 'Roles con más gente', 'Cuántas personas tiene cada uno', last.topRoles?.map((x) => ({ ...x, own: true })), 'Nadie tiene roles todavía.'),
      barsCard('🪪', 'Comunidad', 'Antigüedad de las cuentas', 'Las muy nuevas son típicas de un raid', last.ages?.map((v, i) => ({ name: AGES[i], n: v })), 'No hay cuentas que contar.'),
      barsCard('⚖️', 'Moderación', 'Sanciones por tipo', 'Últimos 30 días', last.kinds?.map((x) => ({ ...x, own: true })), 'Ninguna sanción en estos 30 días.'));

    // Barra de arriba: cuándo se leyeron los datos y botón para leerlos otra vez
    const ago = h('span');
    const age = () => { const m = last ? Math.floor((Date.now() - last.at) / 60_000) : 0; ago.textContent = !last ? '' : m < 1 ? 'Actualizado ahora mismo' : `Actualizado hace ${fmtNum(m)} min`; };
    const load = async (fresh) => {
      try {
        last = await api('GET', `/guilds/${gid}/insights${fresh ? '?fresh=1' : ''}`);
        paint();
        age();
      } catch (err) {
        if (last) toast(err.message, 'error');
        else box.replaceChildren(h('div.alert.gx-fail', h('span', err.message), ' ', h('button.btn.small', { onclick: (e) => busy(e.currentTarget, () => load(true)) }, 'Reintentar')));
      }
    };
    const top = h('div.gx-top', h('div', h('h2', 'Tu servidor en gráficas'), ago), h('button.btn.small', { onclick: (e) => busy(e.currentTarget, () => load(true)) }, 'Actualizar'));

    // La conexión se mira cada 30 s con la página a la vista; las gráficas, al volver después de un rato
    const live = async () => {
      if (!box.isConnected) { clearInterval(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('astrix:lang', onLang); return; }
      if (document.hidden || !last) return;
      age();
      try {
        const r = await fetch('/api/node');
        if (r.ok && last) { last.node = await r.json(); globe.set(last.node); }
      } catch { /* sin conexión: se vuelve a mirar en la siguiente vuelta */ }
    };
    const back = () => { if (document.hidden || !last || !box.isConnected) return; if (Date.now() - last.at > 10 * 60_000) load(); else live(); };
    const onLang = () => { if (box.isConnected && last) { paint(); age(); } }; // fechas, números y países van en el idioma elegido
    const timer = setInterval(live, 30_000);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('astrix:lang', onLang);
    load();
    return [top, box];
  }

  // ───────── Portada: saludo y centro de seguridad ─────────
  function securityCenter(G, mods) {
    const gid = G.guild.id;
    const goMod = (k) => go(`#/g/${gid}/${k}`);
    const ico = window.AstrixIcon;
    const TICKS = 80;
    const ring = h('div.hq-ring', { 'aria-hidden': 'true', html: `<svg viewBox="-100 -100 200 200">${Array.from({ length: TICKS }, (_, i) => `<line y1="-97" y2="-90" transform="rotate(${(i * 360) / TICKS})" style="--i:${i}"/>`).join('')}</svg>` });
    const blips = Array.from({ length: 5 }, (_, i) => h('i.sc-blip', { style: `--k:${[0.09, 0.27, 0.46, 0.63, 0.86][i]};--r:${[0.44, 0.36, 0.45, 0.39, 0.46][i]}` }));
    const score = h('button.hq-score', { type: 'button', onclick: () => goMod('security'), title: 'Ver el escáner completo' });
    // El radar y el logo no se vuelven a crear al refrescar los datos: siguen girando por donde iban
    const orbit = h('div.hq-orbit', ring, h('div.hq-radar', h('div.hq-rings'), h('div.sc-sweep'), blips), logoStage(h('div.stage3d.hq-logo', { 'aria-hidden': 'true' })), score);
    const title = h('h2.hq-state', 'Conectando…');
    const sub = h('p.hq-sub', 'Leyendo el estado de las protecciones…');
    const actions = h('div.hq-actions');
    const defs = h('div.hq-def', Array.from({ length: 10 }, () => h('div.hq-cell.skeleton')));
    const log = h('div.hq-log.skeleton');
    const box = h('section.hq.loading',
      h('div.hq-card',
        h('div.hq-bar',
          guildIcon({ id: gid, name: G.guild.name, icon: G.guild.icon }),
          h('div.hq-who', h('b', { translate: 'no' }, G.guild.name),
            h('div.hq-facts',
              h('span', h('i.live-dot'), h('em', 'Bot en línea')),
              h('span', ico('members'), h('em', `${fmtNum(G.guild.members)} miembros`)),
              h('span', ico('modules'), h('em', mods)),
              h('span', ico('role'), h('em', `Rol: ${G.bot.highestRole}`)))),
          h('a.btn.hq-btn', { href: `/invite?guild=${gid}` }, ico('plug'), h('span', 'Reautorizar bot'))),
        h('div.hq-stage',
          h('div.hq-copy', h('p.hq-hi', `Hola, ${state.me.user.globalName || state.me.user.username} 👋`), title, sub, actions),
          orbit),
        defs),
      log);
    // Todas las animaciones del radar con el mismo reloj: los puntos se encienden justo al pasar el haz
    const sync = () => requestAnimationFrame(() => orbit.getAnimations?.({ subtree: true }).forEach((a) => { if (/^sc/.test(a.animationName || '')) a.startTime = 0; }));
    sync();
    const ago = (t) => {
      const sec = Math.max(0, Math.round((Date.now() - t) / 1000));
      if (sec < 60) return 'ahora';
      if (sec < 3600) return `hace ${Math.round(sec / 60)} min`;
      if (sec < 86400) return `hace ${Math.round(sec / 3600)} h`;
      return `hace ${Math.round(sec / 86400)} d`;
    };
    const lockdown = (on) => modal(on ? '🚨 Cerrar todo el servidor' : '🔓 Abrir el servidor',
      h('p', on ? (G.config.security?.lockdownStaff === false ? 'Nadie podrá escribir salvo el staff hasta que lo abras.' : 'Nadie podrá escribir, tampoco el staff, hasta que lo abras. Solo el dueño y quien tenga Administrador (Discord no deja bloquearlos).') + (G.config.security?.lockdownFreeze === false ? '' : ' Tampoco se podrán crear, editar ni borrar canales o categorías.') + ' Se avisa en el servidor, al staff y en los registros de ASTRIX. Tarda unos segundos.' : 'Todos los canales vuelven a tener exactamente los permisos que tenían antes del cierre.'),
      { okText: on ? 'Cerrar el servidor' : 'Abrir el servidor', danger: on, onOk: async () => { const r = await api('POST', `/guilds/${gid}/security-center/lockdown`, { on }); toast(r.message); load(); if (on) setTimeout(() => lockReport(r), 250); } });
    // Resultado del cierre, comprobado con los permisos reales de Discord
    const lockReport = (r) => {
      const c = r.check;
      if (!c) return;
      const bad = c.open.length > 0;
      modal(bad ? '⚠️ Cierre incompleto' : '✅ Cierre comprobado', h('div.lock-report',
        bad
          ? [h('p', 'He mirado los permisos reales de Discord y estos roles todavía pueden escribir en algún canal:'),
            h('ul', c.open.map((o) => h('li', h('b', o.role), ` · en ${o.channels} canal(es)`))),
            h('p.muted', 'Suele ser porque el rol de ASTRIX está por debajo de esos roles o no tiene permiso en esos canales. Arreglo: en Discord, Ajustes del servidor → Roles, arrastra el rol del bot arriba del todo (o dale Administrador al bot) y vuelve a cerrar.')]
          : h('p', `He mirado los permisos reales de Discord: ningún rol normal puede escribir en los ${r.total} canales.`),
        c.admins.length ? h('p', '👑 Pueden escribir siempre porque tienen ', h('b', 'Administrador'), ` (Discord no deja bloquearlos): ${c.admins.join(', ')}.`) : null,
        h('p.muted', 'Tú, como dueño, también puedes escribir siempre. Para verlo como los demás: en Discord, Ajustes del servidor → Roles → @everyone → «Ver el servidor como este rol».')), { okText: 'Entendido' });
    };
    const draw = (d) => {
      const off = d.protections.filter((p) => !p.on).length;
      const recentHigh = d.events.filter((e) => e.level === 'high' && Date.now() - e.t < 86_400_000).length;
      let state = ['ok', 'Protegido', off ? `${d.protections.length - off} de ${d.protections.length} defensas activas, vigilando el servidor 24/7.` : 'Todas las defensas están activas y vigilando el servidor 24/7.'];
      if (d.lockdown.guild) state = ['bad', 'Cierre activo', `Servidor cerrado ${ago(d.lockdown.guild.at)}${d.lockdown.guild.reason ? ` · ${d.lockdown.guild.reason}` : ''}. ${G.config.security?.lockdownStaff === false ? 'Solo el staff puede escribir.' : 'No escribe nadie, tampoco el staff.'} Tú sí puedes (eres dueño o administrador): para verlo como los demás, en Discord ve a Ajustes del servidor → Roles → @everyone → «Ver el servidor como este rol».`];
      else if (d.lockdown.raidUntil) state = ['bad', 'Raid en curso', `El antirraid está echando a quien entra hasta las ${new Date(d.lockdown.raidUntil).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' })}.`];
      else if (recentHigh) state = ['warn', 'En alerta', `${recentHigh === 1 ? '1 amenaza grave' : `${recentHigh} amenazas graves`} en las últimas 24 h. Todas se han neutralizado: revisa los avisos o vacíalos cuando quieras.`];
      else if (d.score && d.score.score < 55) state = ['warn', 'Hay riesgos', `Las defensas vigilan, pero el escáner le da un ${d.score.score}/100 a los ajustes del servidor. Abre «Escáner completo» y arréglalo.`];
      else if (off > 3) state = ['warn', 'Protección parcial', `Hay ${off} defensas apagadas. Actívalas para blindar el servidor.`];
      const sc = d.score;
      const color = !sc ? '#8b8b95' : sc.score >= 75 ? '#2ee58f' : sc.score >= 55 ? '#facc15' : sc.score >= 35 ? '#ffa726' : '#ff4d6d';
      const delOne = (e) => async (ev) => {
        const li = ev.currentTarget.closest('li');
        li.classList.add('gone');
        try {
          await api('DELETE', `/guilds/${gid}/security-center/events?t=${e.t}&title=${encodeURIComponent(e.title)}`);
          load();
        } catch (err) { li.classList.remove('gone'); toast(err.message, 'error'); }
      };
      const clearAll = () => modal('🗑️ Vaciar los avisos', h('p', 'Se borran todos los avisos del «Centro de control» y el contador de amenazas vuelve a cero. No cambia nada en Discord: las sanciones y los registros del canal de logs se quedan como están.'),
        { okText: 'Vaciar avisos', danger: true, onOk: async () => { const r = await api('DELETE', `/guilds/${gid}/security-center/events`); toast(r.message); load(); } });
      const feed = d.events.length
        ? h('ul.sc-feed', d.events.slice(0, 7).map((e) => h('li', { class: e.level, title: e.level === 'info' ? 'Aviso informativo: no cuenta como amenaza' : '' }, h('i.sc-dot'), h('span.sc-ev', e.title), h('time', ago(e.t)),
          d.canEdit ? h('button.sc-del', { title: 'Borrar este aviso', 'aria-label': 'Borrar este aviso', onclick: delOne(e) }, '✕') : null)))
        : h('div.hq-calm', h('span.hq-ok', ico('check')), h('div', h('b', 'Sin amenazas'), h('span', 'Cuando el bot frene algo, aparecerá aquí al momento.')));
      box.className = `hq st-${state[0]}`;
      title.textContent = state[1];
      sub.textContent = state[2];
      actions.replaceChildren(...[
        h('button.btn.hq-btn.hq-main', { type: 'button', onclick: () => goMod('security') }, ico('scan'), h('span', 'Escáner completo')),
        h('button.btn.hq-btn', { type: 'button', onclick: () => goMod('simulacro') }, ico('simulacro'), h('span', 'Simulacro de ataque')),
        d.canEdit ? (d.lockdown.guild
          ? h('button.btn.hq-btn.hq-open', { type: 'button', onclick: () => lockdown(false) }, ico('unlock'), h('span', 'Abrir el servidor'))
          : h('button.btn.hq-btn.hq-panic', { type: 'button', onclick: () => lockdown(true) }, ico('alarm'), h('span', 'Cierre de emergencia'))) : null,
        h('button.btn.hq-btn.hq-round', { type: 'button', title: 'Actualizar', 'aria-label': 'Actualizar', onclick: (e) => { e.currentTarget.classList.add('spin'); load(true); } }, ico('reload')),
      ].filter(Boolean));
      orbit.style.setProperty('--c', color);
      const lit = Math.round(((sc?.score || 0) / 100) * TICKS);
      ring.querySelectorAll('line').forEach((l, n) => l.classList.toggle('on', n < lit));
      score.replaceChildren(h('b', sc ? String(sc.score) : '—'), h('span', sc ? `Nota ${sc.grade}` : 'Sin nota'));
      defs.replaceChildren(...d.protections.map((p) => h(`button.hq-cell${p.on ? '.on' : ''}`, { type: 'button', onclick: () => goMod(p.module) },
        ico(p.key === 'server' ? 'ajustes' : p.key), h('span.hq-name', h('b', p.label), h('small', p.on ? 'Activado' : 'Apagado')), h(`i.dot${p.on ? '.on' : ''}`))));
      log.className = 'hq-log';
      log.replaceChildren(
        h('div.hq-log-head', ico('alerts'), h('b', 'Últimos avisos'), h('span.live-pill', h('i'), 'En directo'),
          d.canEdit && d.events.length ? h('button.sc-clear', { type: 'button', onclick: clearAll, title: 'Borrar todos los avisos' }, ico('trash'), h('span', 'Vaciar')) : null),
        feed);
      sync();
    };
    const load = (rescan) => api('GET', `/guilds/${gid}/security-center${rescan ? '?rescan=1' : ''}`).then(draw).catch(() => {
      if (!box.classList.contains('loading')) return actions.querySelector('.spin')?.classList.remove('spin'); // se queda lo último que se vio
      // Sin acceso a la seguridad: se queda el saludo
      box.className = 'hq st-none';
      title.textContent = G.guild.name;
      title.setAttribute('translate', 'no');
      sub.textContent = `Estás gestionando ${G.guild.name}.`;
      for (const el of [defs, log, score]) el.remove();
    });
    load();
    return box;
  }

  // ───────── Comandos ─────────
  function renderCommands(main) {
    const G = state.guild;
    const list = G.commandList || G.commands.map((name) => ({ name, description: '', subcommands: [] }));
    const search = h('input.input', { type: 'search', placeholder: 'Buscar comando…' });
    const grid = h('div.cmd-grid');
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      grid.replaceChildren(...list.filter((c) => !q || c.name.includes(q) || (c.description || '').toLowerCase().includes(q))
        .map((c) => h('div.cmd', h('b', `/${c.name}`), c.description ? h('p', c.description) : null, c.subcommands?.length ? h('div.subs', c.subcommands.map((s) => h('span', s))) : null)));
    };
    search.addEventListener('input', draw);
    draw();
    append(main, [
      crumbs('Comandos'),
      heroBox('cmdlist', 'Comandos del bot', `${list.length} comandos con barra (/) disponibles en Discord.`),
      h('div.toolbar', h('div.search', search)),
      grid,
    ]);
  }

  // ───────── Módulo (formulario + vista previa) ─────────
  const MESSAGE_TYPES = new Set(['string', 'text', 'color', 'url', 'emoji']);

  /** Apartados de una página larga en una fila que se queda arriba: se pulsa y va, y se enciende el que se está viendo. */
  function sectionNav(items) {
    if (items.length < 3) return null;
    const top = () => nav.offsetHeight + parseFloat(getComputedStyle(nav).top || 0) + 14;
    // Al bajar se cargan imágenes que mueven la página: al llegar se recoloca, si nadie ha tocado nada mientras.
    let trip = 0;
    const go = (el) => {
      const mine = ++trip;
      let tries = 3;
      const step = (smooth) => {
        window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - top()), behavior: smooth && !calm ? 'smooth' : 'auto' });
        let y = -1;
        let still = 0;
        const arrive = () => {
          if (mine !== trip || !nav.isConnected) return;
          still = Math.abs(window.scrollY - y) < 1 ? still + 1 : 0;
          y = window.scrollY;
          if (still < 8) { requestAnimationFrame(arrive); return; }
          const end = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
          if (tries-- > 0 && !end && Math.abs(el.getBoundingClientRect().top - top()) > 6) step(false);
        };
        requestAnimationFrame(arrive);
      };
      step(true);
    };
    const pills = items.map(([icon, title, el]) => h('button.sec-pill', {
      type: 'button',
      onclick: () => go(el),
    }, glyph(icon), h('span', title)));
    const row = h('div.sec-row', pills);
    const slide = (d) => row.scrollBy({ left: d * row.clientWidth * 0.7, behavior: calm ? 'auto' : 'smooth' });
    const back = h('button.sec-go.prev', { type: 'button', 'aria-label': 'Anteriores', onclick: () => slide(-1) }, window.AstrixIcon('prev'));
    const fwd = h('button.sec-go.next', { type: 'button', 'aria-label': 'Siguientes', onclick: () => slide(1) }, window.AstrixIcon('next'));
    const nav = h('nav.sec-nav', { 'aria-label': 'Apartados' }, row, back, fwd);
    const edges = () => { nav.classList.toggle('more-l', row.scrollLeft > 4); nav.classList.toggle('more-r', row.scrollLeft + row.clientWidth < row.scrollWidth - 4); };
    let now = -1;
    let wait = 0;
    const look = () => {
      wait = 0;
      if (!nav.isConnected) { window.removeEventListener('scroll', later); window.removeEventListener('resize', later); for (const ev of ['wheel', 'touchmove']) window.removeEventListener(ev, stop); return; }
      const line = top() + 40;
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let i = items.findLastIndex(([, , el]) => el.getBoundingClientRect().top <= line);
      if (end && window.scrollY > 0) i = items.length - 1;
      if (i !== now) {
        now = i;
        pills.forEach((b, j) => b.classList.toggle('on', j === i));
        if (pills[i]) row.scrollTo({ left: pills[i].offsetLeft - (row.clientWidth - pills[i].offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
      }
      edges();
    };
    const later = () => { wait ||= requestAnimationFrame(look); };
    const stop = () => { trip += 1; };
    row.addEventListener('scroll', edges, { passive: true });
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    for (const ev of ['wheel', 'touchmove']) window.addEventListener(ev, stop, { passive: true });
    requestAnimationFrame(look);
    return nav;
  }

  function renderModule(main, mod) {
    const G = state.guild;
    state.draft = clone(G.config[mod.key]);
    state.dirty = false;
    let preview = null;
    const update = () => {
      state.dirty = JSON.stringify(state.draft) !== JSON.stringify(G.config[mod.key]);
      savebar(mod);
      if (preview) renderPreview(preview, mod, state.draft);
      for (const draw of livePrevs) draw();
      for (const draw of restyle) draw();
    };
    restyle = [];
    const livePrevs = []; // vistas previas dentro de un apartado (aviso de cierre, estilo de los avisos)

    // Interruptor principal en la cabecera
    let enable = null;
    if ('enabled' in state.draft) {
      const sw = h('input', { type: 'checkbox', checked: state.draft.enabled });
      const txt = h('span', state.draft.enabled ? 'Activado' : 'Desactivado');
      sw.addEventListener('change', () => { state.draft.enabled = sw.checked; txt.textContent = sw.checked ? 'Activado' : 'Desactivado'; update(); });
      enable = h('label.enable', txt, h('span.switch', sw, h('span')));
    }

    const actions = (mod.actions || []).map((a) => h('button.btn.small', {
      onclick: (e) => {
        if (state.dirty) { toast('Guarda los cambios antes de publicar.', 'error'); return; }
        busy(e.currentTarget, async () => {
          try {
            const r = await api('POST', `/guilds/${G.guild.id}/actions/${a.id}`, {});
            toast(r.message || 'Hecho');
            // La acción ha cambiado la configuración (p. ej. «Quitar la personalización»): se vuelve a pintar
            if (r.config) { G.config[mod.key] = r.config; main.replaceChildren(); renderModule(main, mod); }
          } catch (err) { if (err.data?.access) accessDiagnosis(err.data.access, err.message); else toast(err.message, 'error'); }
        });
      },
    }, typeof withIcon(a.label) === 'string' ? `▶ ${a.label}` : a.label));

    // Agrupar campos en tarjetas
    const fields = mod.fields.filter((f) => f.key !== 'enabled' && !f.hidden);
    const basic = fields.filter((f) => !MESSAGE_TYPES.has(f.type) && f.type !== 'list');
    const message = fields.filter((f) => MESSAGE_TYPES.has(f.type));
    const lists = fields.filter((f) => f.type === 'list');
    const card = (icon, title, subtitle, fs, grid = true) => {
      const box = h(grid ? 'div.fields' : 'div');
      for (const f of fs) box.append(renderField(f, state.draft, update, mod));
      fillRows(box);
      return h('div.card', h('div.card-head', tile(icon, mod.group, 'sm'), h('div.grow', h('h3', title), subtitle ? h('p', subtitle) : null)), box);
    };
    const cards = [];
    const index = []; // [icono, título, tarjeta] de cada apartado, para la fila de arriba
    if (fields.some((f) => f.section)) {
      // Campos agrupados por apartados (en el orden en que aparecen)
      const sections = new Map();
      for (const f of fields.filter((x) => x.type !== 'list')) {
        const k = f.section || 'Ajustes';
        if (!sections.has(k)) sections.set(k, []);
        sections.get(k).push(f);
      }
      for (const [title, fs] of sections) {
        const m = /^(\p{Extended_Pictographic}\uFE0F?)\s*(.*)$/u.exec(title);
        const c = card(m ? m[1] : '⚙️', m ? m[2] : title, null, fs);
        index.push([m ? m[1] : '⚙️', m ? m[2] : title, c]);
        if (mod.key === 'security' && /Aviso de cierre/.test(title)) {
          const box = h('div.dc');
          let tab = 'locked';
          const tabs = h('div.ld-tabs', [['locked', '🔒 Al cerrar'], ['unlocked', '🔓 Al abrir']].map(([k, l]) => h('button.btn.small', { type: 'button', class: k === tab ? 'on' : '', onclick: (e) => { tab = k; tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); draw(); } }, l)));
          const draw = () => box.replaceChildren(lockdownPreview(state.draft, tab));
          livePrevs.push(draw);
          draw();
          cards.push(h('div.ld-grid', c, h('div.ld-side', h('div.card',
            h('div.card-head', tile('👁️', mod.group, 'sm'), h('div.grow', h('h3', 'Vista previa'), h('p', 'Así saldrá el aviso en Discord'))),
            tabs, box, h('p.preview-note', '{servidor}, {motivo} y {por} se cambian por datos de ejemplo. Cambia mientras escribes.')))));
        } else if (mod.key === 'security' && /Estilo de los avisos/.test(title)) {
          const box = h('div.dc');
          let kind = 'nuke';
          const draw = () => box.replaceChildren(alertPreview(state.draft, kind));
          const tabs = h('div.ld-tabs', [['nuke', '💣 Antinuke'], ['trap', '🍯 Trampa'], ['raid', '🚪 Raid']].map(([k, l]) => h('button.btn.small', {
            type: 'button', class: k === kind ? 'on' : '',
            onclick: (e) => { kind = k; tabs.querySelectorAll('.btn').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); draw(); },
          }, l)));
          livePrevs.push(draw);
          draw();
          cards.push(h('div.ld-grid', c, h('div.ld-side', h('div.card',
            h('div.card-head', tile('👁️', mod.group, 'sm'), h('div.grow', h('h3', 'Vista previa'), h('p', 'Así llegarán las alertas al staff'))),
            tabs, box, h('p.preview-note', 'Es un ejemplo con datos inventados. Vale para el antinuke, el antirraid, el escudo, el canal trampa y el cerebro.')))));
        } else cards.push(c);
      }
    } else {
      if (basic.length) cards.push(card('⚙️', 'Ajustes', 'Canales, roles y comportamiento', basic));
      if (message.length) cards.push(card('✏️', 'Mensaje y diseño', mod.variables?.length ? 'Pulsa una variable para insertarla' : 'Textos, colores e imágenes', message));
    }
    for (const f of lists) {
      const c = card('📚', f.label, f.help || null, [f], false);
      cards.push(c);
      index.push(['📚', f.label, c]);
    }

    append(main, [
      crumbs(mod.group, mod.name),
      heroBox(mod.key, mod.name, mod.description, [enable, ...actions], mod.premium ? h('span.hero-pill', window.AstrixIcon('premium'), 'Premium') : null),
      fields.some((f) => f.section) ? sectionNav(index) : null,
      mod.premium && !G.premium?.active ? h('div.callout.premium-callout',
        h('div.callout-icon', '⭐'),
        h('div.grow', h('b', 'Función de ASTRIX Premium'), h('p', 'Puedes dejarlo todo configurado, pero solo funciona en Discord cuando el servidor tiene Premium.')),
        h('button.btn.small.primary', { onclick: () => go(`#/g/${G.guild.id}/premium`) }, 'Ver Premium')) : null,
      limitNote(G.limit, mod.key),
      ['welcome', 'goodbye'].includes(mod.key) ? memberWatchBox(G.guild.id, G.config[mod.key], mod.key) : null,
      ['logs', 'automod', 'security'].includes(mod.key) ? modWatchBox(G.guild.id, mod.key) : null,
      mod.key === 'automod' ? automodTestBox(G) : null,
      mod.key === 'security' ? securityScanBox(G.guild.id) : null,
      mod.key === 'security' ? levelBox(G, (cfg) => { G.config.security = cfg; const y = window.scrollY; renderGuild(); window.scrollTo({ top: y }); }) : null,
      mod.key === 'security' && G.viewer?.canEditSecurity ? backupBox(G.guild.id) : null,
      mod.key === 'ai' ? aiBox(G.guild.id) : null,
      mod.key === 'verification' ? questionsBox(G, () => { main.replaceChildren(); renderModule(main, mod); }) : null,
      mod.key === 'botIntel' ? window.AstrixIntel.home(intelCtx()) : null,
      mod.key === 'exams' ? window.AstrixNotas({ h, api, toast, busy, tile, imgOr, G, go, exams: G.config.exams, reload: () => { main.replaceChildren(); renderModule(main, mod); } }) : null,
    ]);
    if (mod.preview) {
      preview = h('div.dc');
      renderPreview(preview, mod, state.draft);
      main.append(h('div.grid2', h('div', cards), h('div.sticky', h('div.card',
        h('div.card-head', tile('👁️', mod.group, 'sm'), h('div.grow', h('h3', 'Vista previa'), h('p', 'Así se verá en Discord'))),
        preview, mod.preview?.profile ? null : h('p.preview-note', mod.preview?.voice ? 'Ejemplo contigo. Todos los avisos llevan su imagen, con la foto y el nombre de quien entra.' : 'Las variables se sustituyen por datos de ejemplo.')))));
    } else {
      append(main, [cards]);
    }
  }

  // ───────── Bienvenidas automáticas: estado del aviso cada minuto ─────────
  // Botón «Activar automáticamente» (solo el creador del bot: la tarea de cron-job.org es de todo el bot)
  function autoCronHint() {
    const G = state.guild;
    if (G?.viewer?.creator) {
      return h('div.mw-row', h('button.btn.small.primary', { onclick: () => go(`#/g/${G.guild.id}/creator`) }, '⚡ Activarlo automáticamente'),
        h('span.help', 'Pegas una clave de cron-job.org y el bot crea la tarea solo.'));
    }
    return h('div.help', 'El creador del bot puede activarlo automáticamente desde su página «Creador».');
  }

  function memberWatchBox(guildId, modCfg = {}, key = 'welcome') {
    const box = h('div.callout.mw', h('div.callout-icon', '⏳'), h('div.grow', h('b', 'Comprobando las bienvenidas automáticas…')));
    const ago = (t) => {
      const s = Math.max(0, Math.round((Date.now() - t) / 1000));
      return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : `hace ${Math.round(s / 3600)} h`;
    };
    const draw = (st) => {
      box.innerHTML = '';
      box.className = 'callout mw';
      const g = st.guild;
      let icon = '✅';
      let title;
      let text;
      const what = key === 'goodbye' ? 'despedidas' : 'bienvenidas';
      if (!(modCfg.enabled && modCfg.channel)) {
        icon = 'ℹ️'; box.classList.add('warn');
        title = `Falta elegir el canal de ${what}`;
        text = `Activa el módulo, elige el canal abajo y pulsa «Guardar». ${st.active || st.companion ? 'El aviso de cada minuto ya funciona: en cuanto guardes, empezarán a salir solas.' : 'Después falta el aviso de cada minuto (te explico abajo cómo).'}`;
      } else if (st.companion) {
        title = 'Activas al instante (pieza 24/7 encendida)';
        text = 'La pieza 24/7 está conectada y da la bienvenida y la despedida en el momento.';
      } else if (st.active && g?.reason === 'intent') {
        icon = '⚠️'; box.classList.add('warn');
        title = 'Falta activar «Server Members Intent»';
        text = 'Discord no deja ver la lista de miembros. Portal de desarrolladores → tu app → Bot → Privileged Gateway Intents → activa «Server Members Intent» y guarda.';
      } else if (st.active) {
        title = 'Activas · se revisa cada minuto';
        text = `Aviso de cada minuto recibido ${ago(st.lastTick)}${g?.members ? ` · ${g.members} miembros vigilados` : ''}. Cuando alguien entre o salga, el mensaje saldrá en menos de 1 minuto.`;
      } else {
        icon = '🕒'; box.classList.add('warn');
        title = st.lastTick ? `Paradas · última revisión ${ago(st.lastTick)}` : 'Aún sin activar';
        text = 'Falta el aviso de cada minuto. Crea una tarea gratis en cron-job.org que abra esta dirección cada minuto:';
      }
      const parts = [h('b', title), h('div.help', text)];
      if (!st.companion && !st.active) {
        const url = `${st.cronUrl}${st.hasSecret ? '?key=TU_CRON_SECRET' : ''}`;
        const code = h('code.mw-url', url);
        parts.push(h('div.mw-row', code, h('button.btn.small', { onclick: () => { navigator.clipboard?.writeText(url); toast('Dirección copiada'); } }, '📋 Copiar')));
        if (st.hasSecret) parts.push(h('div.help', 'Cambia TU_CRON_SECRET por el valor que pusiste en la variable CRON_SECRET.'));
        parts.push(autoCronHint());
      }
      const run = h('button.btn.small', {
        onclick: (e) => busy(e.currentTarget, async () => {
          try {
            const r = await api('POST', `/guilds/${guildId}/memberwatch/run`, {});
            const x = r.result || {};
            toast(x.skipped === 'sin-intent' ? 'Falta activar «Server Members Intent» en Discord' : x.skipped === 'sin-modulos' ? 'Activa la bienvenida o la despedida y elige su canal' : `Lista de miembros leída: ${x.members ?? '?'} miembros`, x.skipped === 'sin-intent' ? 'error' : undefined);
            draw({ ...st, ...r.status, guild: r.status?.guild });
          } catch (err) { toast(err.message, 'error'); }
        }),
      }, '🔄 Revisar ahora');
      append(box, [h('div.callout-icon', icon), h('div.grow', parts), run]);
    };
    api('GET', `/guilds/${guildId}/memberwatch`).then(draw).catch(() => { box.remove(); });
    return box;
  }

  // ───────── Escáner de seguridad: nota de 0 a 100 ─────────
  // ───────── IA de ASTRIX: estado, prueba y «Pregúntale a ASTRIX» ─────────
  /** Verificación: dice si las preguntas por privado se mandan de verdad, qué falta, y lo arregla con un botón. */
  function questionsBox(G, reload) {
    const box = h('div.vq-box');
    const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
    const run = (action, label, kind = '') => h(`button.btn.small${kind}`, { type: 'button', onclick: (e) => {
      if (state.dirty) { toast('Guarda los cambios antes.', 'error'); return; }
      busy(e.currentTarget, async () => {
        const r = await act(action, {}).catch((err) => { if (!err.data?.access) toast(err.message, 'error'); return null; });
        if (r?.config) { G.config.verification = r.config; reload(); } else load();
      });
    } }, label);
    const draw = (s) => {
      const on = s.enabled && s.mode === 'questions';
      const bad = [];
      if (on) {
        if (s.review === 'none') bad.push('Falta el canal donde llegan las respuestas: sin él no se manda nada.');
        if (s.review === 'gone') bad.push('El canal donde llegaban las respuestas ya no existe, o ASTRIX no lo ve.');
        if (s.review === 'perm') bad.push('ASTRIX no puede escribir en el canal donde llegan las respuestas.');
        if (!s.count) bad.push('No hay ninguna pregunta escrita.');
        if (!s.dm) bad.push('«Mandar las preguntas por privado» está apagado: salen en el propio servidor.');
        if (['none', 'gone'].includes(s.panel)) bad.push('No hay canal elegido para el botón de verificación: elígelo abajo, guarda y pulsa «Publicar panel de verificación».');
        if (!s.role) bad.push('No hay ningún rol elegido para dar al aceptar.');
      }
      const fix = on && (['none', 'gone'].includes(s.review) || !s.count || !s.dm);
      const last = on && s.last ? (s.last.why === null ? `Último envío: llegó, ${ago(s.last.at)}.` : s.last.why === 'privados cerrados' ? `Último envío, ${ago(s.last.at)}: esa persona tenía los privados cerrados y las preguntas le salieron en el servidor.`
        : s.last.why === 'sin canal' ? `Último intento, ${ago(s.last.at)}: no se mandó porque faltaba el canal de las respuestas.` : `Último intento, ${ago(s.last.at)}: Discord no dejó mandarlo.`) : null;
      const [tone, icon, title] = !on ? ['warn', '✉️', 'Las preguntas por privado están apagadas'] : bad.length ? ['warn', '⚠️', 'Las preguntas por privado no están listas'] : ['ok', '✅', 'Las preguntas por privado están encendidas'];
      box.replaceChildren(h(`div.callout.${tone}`, h('div.callout-icon', icon), h('div.grow', h('b', title),
        on ? null : h('p', s.enabled ? 'Ahora la gente se verifica sin preguntas. Las que hay escritas abajo no se mandan hasta que las enciendas.' : 'La verificación está desactivada.'),
        bad.map((t) => h('p', t)),
        on && !bad.length ? h('p', 'Le llegan a cada persona cuando pulsa el botón de verificación.') : null, last ? h('p', last) : null,
        h('div.vq-act', !on ? run('setup-questions', '✉️ Encender las preguntas', '.primary') : fix ? run('setup-questions', '🛠️ Arreglarlo', '.primary') : null, run('test-questions', '✉️ Mandarme las preguntas')))));
    };
    const load = () => api('GET', `/guilds/${G.guild.id}/verify-status`).then(draw).catch((err) => box.replaceChildren(h('div.help', err.message)));
    load();
    return box;
  }

  function aiBox(guildId) {
    const status = h('div.ai-status', h('div.help', 'Comprobando la IA…'));
    const out = h('div.ai-answer.hidden');
    const q = h('textarea.input', { rows: 3, maxlength: 600, placeholder: 'Ej: ¿Cómo protejo el servidor de un raid? ¿Qué me falta por configurar? ¿Por qué tengo un 60 en el escáner?' });
    const row = (ok, title, text) => h('div.ai-row', h('span.ai-dot', { class: ok === true ? 'ok' : ok === false ? 'bad' : 'warn' }), h('div', h('b', title), text ? h('div.help', text) : null));
    const load = async () => {
      try {
        const st = await api('GET', `/guilds/${guildId}/ai`);
        status.replaceChildren(
          row(st.configured && !st.lastError, st.configured ? `${st.providerName} conectado` : 'Falta conectar la IA',
            st.configured ? `Modelo: ${st.model}${st.lastError ? ` · ⚠️ ${st.lastError}` : ''}` : `El creador del bot tiene que crear una clave gratis en ${st.keyUrl} y ponerla en el hosting del bot y en el de la web como GEMINI_API_KEY.`),
          row(st.premium, st.premium ? 'ASTRIX Premium activo' : 'Hace falta ASTRIX Premium', st.premium ? null : 'La IA es una función Premium.'),
          row(st.usedToday < st.dailyLimit ? true : false, `Usos de hoy: ${st.usedToday} / ${st.dailyLimit}`, 'Cada revisión de mensajes, comando o pregunta cuenta como un uso.'),
          row(null, 'Velocidad', 'Los comandos (/pregunta, /informe…) y esta página responden al momento. La revisión de los mensajes del chat va al instante con el bot 24 h encendido, y cada minuto si se apaga.'));
      } catch (err) { status.replaceChildren(row(false, 'No se ha podido comprobar la IA', err.message)); }
    };
    const show = (html) => { out.classList.remove('hidden'); out.innerHTML = html; };
    const test = h('button.btn.small', { onclick: (e) => busy(e.currentTarget, async () => {
      try { const r = await api('POST', `/guilds/${guildId}/ai/test`, {}); show(`<b>✅ La IA responde (${(r.ms / 1000).toFixed(1)} s)</b><br>${md(r.text)}`); load(); } catch (err) { toast(err.message, 'error'); }
    }) }, '🧪 Probar la IA');
    const ask = h('button.btn.small.primary', { onclick: (e) => busy(e.currentTarget, async () => {
      if (q.value.trim().length < 3) { toast('Escribe una pregunta.', 'error'); return; }
      const asked = q.value.trim();
      q.value = ''; // el cuadro se vacía al enviar; la pregunta se ve encima de la respuesta
      const head = `<div class="help">💬 <b>Tu pregunta:</b> ${esc(asked)}</div>`;
      show(`${head}<span class="help">🤖 Pensando…</span>`);
      try { const r = await api('POST', `/guilds/${guildId}/ai/ask`, { q: asked }); show(`${head}${r.score != null ? `<div class="help">Nota del escáner: <b>${r.score}/100</b></div>` : ''}${md(r.answer)}`); load(); } catch (err) { q.value = asked; out.classList.add('hidden'); toast(err.message, 'error'); }
    }) }, '💬 Preguntar');
    load();
    return h('div.grid2.ai-grid',
      h('div.card', h('div.card-head', tile('🤖', 'Moderación', 'sm'), h('div.grow', h('h3', 'Estado de la IA'), h('p', 'Conexión con la IA y uso de hoy'))), status, h('div.actions-bar', test)),
      h('div.card', h('div.card-head', tile('💬', 'Moderación', 'sm'), h('div.grow', h('h3', 'Pregúntale a ASTRIX'), h('p', 'Dudas sobre la seguridad y la configuración de este servidor'))), q, h('div.actions-bar', ask), out));
  }

  function securityScanBox(guildId) {
    const box = h('div.scan');
    const LV = { critical: ['🔴', 'Crítico'], risk: ['🟠', 'Riesgo'], tip: ['🟡', 'Mejorable'], ok: ['🟢', 'Bien'] };
    const loading = () => box.replaceChildren(h('div.scan-head', h('div.scan-gauge.loading', h('span', '…')), h('div.grow', h('b', '🔍 Escaneando el servidor…'), h('div.help', 'Revisando permisos, roles, bots, webhooks, ajustes de Discord y las protecciones de ASTRIX.'))));
    const draw = (r, note) => {
      const color = r.score >= 75 ? 'var(--ok)' : r.score >= 55 ? '#eab308' : r.score >= 35 ? 'var(--warn)' : 'var(--bad)';
      const gauge = h('div.scan-gauge', { style: `--p:${r.score};--c:${color}` }, h('span', String(r.score)), h('small', r.grade));
      const verdict = r.score >= 90 ? '🛡️ El servidor está blindado' : r.counts.critical ? '🚨 El servidor está expuesto' : r.score >= 55 ? '⚠️ Bien, pero se puede mejorar' : '⚠️ Hay bastante que mejorar';
      const chips = h('div.scan-chips', ['critical', 'risk', 'tip', 'ok'].map((k) => h('span.scan-chip', { class: k }, `${LV[k][0]} ${r.counts[k]} ${LV[k][1].toLowerCase()}`)));
      const again = h('button.btn.small', { onclick: () => run() }, '🔄 Volver a escanear');
      const fix = r.canFix && r.fixable?.length ? h('button.btn.small.primary', {
        onclick: (e) => busy(e.currentTarget, async () => {
          try {
            const x = await api('POST', `/guilds/${guildId}/security-scan/fix`, {});
            toast(x.done.length ? `Arreglado: ${x.done.join(' · ')}` : 'No había nada que arreglar solo', x.failed?.length ? 'error' : undefined);
            run(x.done.length ? `🛠️ Arreglado: ${x.done.join(' · ')}` : null);
          } catch (err) { toast(err.message, 'error'); }
        }),
      }, '🛠️ Arreglar lo automático') : null;
      const list = h('div.scan-list', r.items.filter((x) => x.level !== 'ok').map((x) => h('div.scan-item', { class: x.level },
        h('span.scan-dot', LV[x.level][0]), h('div.grow', h('b', `${x.icon} ${x.title}`), x.text ? h('div.help', x.text) : null))));
      const okList = r.items.filter((x) => x.level === 'ok');
      const okBox = okList.length ? h('details.scan-ok', h('summary', `🟢 ${okList.length} cosa(s) bien`), h('div.scan-list', okList.map((x) => h('div.scan-item.ok', h('span.scan-dot', '🟢'), h('div.grow', h('b', x.title)))))) : null;
      box.replaceChildren(
        h('div.scan-head', gauge, h('div.grow', h('div.scan-kicker', 'ESCÁNER DE SEGURIDAD'), h('b.scan-verdict', verdict), chips, note ? h('div.help.scan-note', note) : null), h('div.callout-actions', fix, again)),
        list, okBox,
      );
    };
    const run = (note) => { loading(); api('GET', `/guilds/${guildId}/security-scan`).then((r) => draw(r, note)).catch((err) => box.replaceChildren(h('div.scan-head', h('div.scan-gauge', h('span', '?')), h('div.grow', h('b', 'No se ha podido escanear'), h('div.help', err.message)), h('button.btn.small', { onclick: () => run() }, '🔄 Reintentar')))); };
    run();
    return box;
  }

  // ───────── Nivel de protección: todo ajustado con un clic ─────────
  function levelBox(G, onSaved) {
    const LEVELS = [
      ['suave', '🟢', 'Suave', 'Para servidores pequeños o entre amigos', ['Raid: 20 entradas en 1 min, aísla 1 h', 'Antinuke: 8 canales o roles borrados', 'De los impostores solo avisa']],
      ['equilibrado', '🟡', 'Equilibrado', 'El recomendado para casi todos', ['Raid: 10 entradas en 1 min, expulsa', 'Antinuke: 4 canales o roles borrados', 'Cambia el nombre a los impostores']],
      ['maximo', '🔴', 'Máximo', 'Si os están atacando o sois muchos', ['Raid: 6 entradas en 1 min, expulsa', 'Antinuke: 2 borrados y baneo', 'Fuera cuentas de menos de 7 días']],
      ['blindaje', '🟣', 'Blindaje total', 'Lo más duro que hay: no perdona nada', ['Raid: 5 entradas en 1 min, expulsa', 'Suma daños distintos y banea a la mínima', 'Fuera cuentas de menos de 14 días', 'Quien meta un bot raro pierde sus roles']],
    ];
    const canEdit = !!G.viewer?.canEditSecurity;
    const now = h('span.lv-now', '');
    /** Lo que hay que saber antes de poner el «Blindaje total», y qué bots propios se libran. */
    const hardBox = () => {
      const bots = h('div.lv-bots', h('div.help', 'Buscando tus otros bots…'));
      const trap = h('li', '');
      trap.hidden = true;
      api('GET', `/guilds/${G.guild.id}/security-level/bots`).then((r) => {
        trap.hidden = false;
        trap.textContent = r.trap ? 'Se enciende también tu canal trampa.' : 'No tienes canal trampa: créalo en «Canal trampa» para que sea completo.';
        bots.replaceChildren(...(r.bots.length ? [
          h('b', '🤖 Marca los bots que son tuyos'),
          h('div.help', 'Los marcados pasan a «Personas de confianza» y no se les toca.'),
          ...r.bots.map((b) => h('label.lv-bot', h('input', { type: 'checkbox', value: b.id }), h('span', { translate: 'no' }, b.name))),
        ] : [h('div.help', '✅ No hay otros bots con poder fuera de tus personas de confianza.')]));
      }).catch((e) => bots.replaceChildren(h('div.help', `No he podido mirar tus otros bots: ${e.message}`)));
      return {
        el: h('div', h('div.lv-warn',
          h('b', '⚠️ Léelo antes'),
          h('ul.lv-list',
            h('li', 'Quien no esté en «Personas de confianza» puede acabar baneado por borrar 2 canales o roles, aunque sea de tu equipo. Al dueño nunca se le toca.'),
            h('li', 'Un bot de tickets que cierre 2 tickets seguidos también, si no lo marcas aquí abajo.'),
            h('li', 'Se enciende también la automoderación. Si luego bajas de nivel, sigue encendida.'),
            trap)), bots),
        picked: () => [...bots.querySelectorAll('input:checked')].map((x) => x.value),
      };
    };
    const tiles = LEVELS.map(([id, dot, name, text, points]) => h('button.lv', {
      type: 'button', class: id, 'data-level': id, disabled: !canEdit,
      onclick: () => {
        if (state.dirty) { toast('Guarda o descarta los cambios antes de elegir un nivel.', 'error'); return; }
        const hard = id === 'blindaje' ? hardBox() : null;
        modal(`${dot} Poner el nivel ${name}`, h('div',
          h('p', 'Se activan todas las protecciones y se cambian sus límites y castigos. Tus canales, roles, personas de confianza, textos y estilo se quedan igual.'),
          h('ul.lv-list', points.map((x) => h('li', x))), hard?.el), {
          okText: 'Poner este nivel',
          onOk: async () => {
            const r = await api('POST', `/guilds/${G.guild.id}/security-level`, { level: id, trust: hard?.picked() || [] });
            if (r.automod) G.config.automod = r.automod;
            if (r.honeypot) G.config.honeypot = r.honeypot;
            toast(`Nivel ${name} puesto`); onSaved(r.config);
          },
        });
      },
    }, h('span.lv-top', h('i.lv-dot'), h('b', name), h('span.lv-on', 'Puesto')), h('small', text), h('ul', points.map((x) => h('li', x)))));
    const box = h('section.lvbox',
      h('div.lv-head', h('div.grow', h('div.scan-kicker', 'NIVEL DE PROTECCIÓN'), h('b', 'Elige uno y listo'), h('div.help', 'Luego puedes cambiar lo que quieras más abajo.')), now),
      h('div.lv-grid', tiles));
    api('GET', `/guilds/${G.guild.id}/security-level`).then((r) => {
      now.textContent = r.level ? '' : '🎛️ Ahora: a tu gusto';
      for (const t of tiles) t.classList.toggle('active', t.dataset.level === r.level);
    }).catch(() => {});
    return box;
  }

  // ───────── Copia de seguridad del servidor ─────────
  function backupBox(guildId) {
    const url = `/guilds/${guildId}/backups`;
    const listEl = h('div.bk-list', h('div.help', 'Cargando las copias…'));
    const when = (t) => new Date(t).toLocaleString(LOC(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    const KIND = { auto: ['🕒', 'Automática'], manual: ['💾', 'Hecha a mano'], safe: ['🛟', 'Guardada antes de un cambio grande'], wipe: ['🧨', 'De antes de eliminar todos los canales'], wiperoles: ['🎭', 'De antes de eliminar todos los roles'] };
    const ICON = { 0: '#', 2: '🔊', 4: '📁', 5: '📢', 13: '🎙️', 15: '💬', 16: '🖼️' };
    const restoreAll = async (id) => {
      const sum = { roles: 0, channels: 0, config: 0, access: 0, failed: [], noPerms: [] };
      for (let i = 0; i < 12; i++) {
        const r = await api('POST', `${url}/${id}/restore`, { more: i > 0 });
        sum.roles += r.roles; sum.channels += r.channels; sum.config += r.config; sum.access += r.access || 0; sum.failed = r.failed; sum.noPerms.push(...r.noPerms);
        if (!r.left || !(r.roles + r.channels + (r.access || 0))) break;
        toast(`Recuperando… quedan ${r.left}`);
      }
      return sum;
    };
    const look = (b) => async (e) => busy(e.currentTarget, async () => {
      let d;
      try { d = await api('GET', `${url}/${b.id}`); } catch (err) { toast(err.message, 'error'); return; }
      const n = d.roles.length + d.channels.length;
      if (!n && !d.access) { toast('No falta nada: todos los canales y roles de esa copia siguen en el servidor.'); return; }
      modal('♻️ Recuperar lo que falta', h('div',
        h('p', 'Se vuelven a crear con sus permisos y en su sitio. No se borra ni se cambia nada de lo que hay ahora.'),
        d.access ? h('p', `Hay ${d.access} canales donde los roles recuperados todavía no tienen su acceso: se les devuelve.`) : null,
        d.channels.length ? h('div.bk-miss', h('b', `Canales (${d.channels.length})`), h('div', d.channels.slice(0, 40).map((c) => h('span.bk-tag', `${ICON[c.type] || '#'} ${c.name}`)), d.channels.length > 40 ? h('span.bk-tag', `+${d.channels.length - 40}`) : null)) : null,
        d.roles.length ? h('div.bk-miss', h('b', `Roles (${d.roles.length})`), h('div', d.roles.slice(0, 40).map((r) => h('span.bk-tag', `@${r.name}`)), d.roles.length > 40 ? h('span.bk-tag', `+${d.roles.length - 40}`) : null)) : null,
        h('p.help', 'Los mensajes de esos canales no se pueden recuperar, y los roles hay que volver a darlos a la gente.'), gateBox(guildId, d)), {
        okText: n ? `Recuperar ${n}` : 'Devolver el acceso',
        onOk: async () => {
          const r = await restoreAll(b.id);
          toast(`Recuperado: ${r.channels} canal(es) y ${r.roles} rol(es)`);
          if (r.failed.length || r.noPerms.length) {
            setTimeout(() => modal('⚠️ Algo no se ha podido', h('div',
              r.failed.length ? h('ul', r.failed.map((x) => h('li', x))) : null,
              r.noPerms.length ? h('p', `Roles creados sin permisos, porque el bot no los tiene: ${r.noPerms.join(', ')}`) : null), { okText: 'Entendido' }), 250);
          }
        },
      });
    });
    const draw = (list) => listEl.replaceChildren(...(list.length ? list.map((b) => h('div.bk-row',
      h('span.bk-ico', KIND[b.kind][0]),
      h('div.grow', h('b', when(b.at)), h('div.help', `${KIND[b.kind][1]}${b.by ? ` · ${b.by}` : ''} · ${b.channels} canales · ${b.roles} roles`)),
      h('button.btn.small', { onclick: look(b) }, '♻️ Ver y recuperar'),
      h('button.btn.small.ghost', {
        title: 'Borrar esta copia', 'aria-label': 'Borrar esta copia',
        onclick: () => modal('🗑️ Borrar la copia', h('p', `Se borra la copia del ${when(b.at)}. En Discord no cambia nada.`), { okText: 'Borrar', danger: true, onOk: async () => draw((await api('DELETE', `${url}/${b.id}`)).backups) }),
      }, '🗑️'))) : [h('div.help', 'Todavía no hay ninguna. La primera se hace sola en las próximas horas, o hazla ahora.')]));
    const make = h('button.btn.small.primary', { onclick: (e) => busy(e.currentTarget, async () => {
      try { draw((await api('POST', url, {})).backups); toast('Copia guardada'); } catch (err) { toast(err.message, 'error'); }
    }) }, '💾 Hacer copia ahora');
    api('GET', url).then((r) => draw(r.backups)).catch((err) => listEl.replaceChildren(h('div.help', err.message)));
    return h('section.lvbox.bk',
      h('div.lv-head', h('div.grow', h('div.scan-kicker', 'COPIA DE SEGURIDAD'), h('b', 'Si te borran canales o roles, vuelven'), h('div.help', 'Guarda canales, categorías, roles y permisos cada 12 horas. Tras un ataque se recuperan solos.')), make),
      listEl);
  }

  // ───────── Registros y automoderación: qué está funcionando ─────────
  function modWatchBox(guildId, key) {
    const G = state.guild;
    const box = h('div.callout.mw.modw', h('div.callout-icon', '⏳'), h('div.grow', h('b', 'Comprobando…')));
    const ago = (t) => {
      const s = Math.max(0, Math.round((Date.now() - t) / 1000));
      return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : `hace ${Math.round(s / 3600)} h`;
    };
    const chName = (id) => { const c = G.channels.find((x) => x.id === id); return c ? `#${c.name}` : 'un canal'; };
    const draw = (st) => {
      const cfg = G.config[key];
      const cron = st.cron || {};
      const minuteOk = cron.active || cron.companion;
      const audit = st.watch?.audit;
      const rows = [];
      let warn = false;
      const row = (icon, title, text, ok = true, extra = null) => {
        if (!ok) warn = true;
        rows.push(h('div.mw-line', { class: ok ? 'ok' : 'bad' }, h('span.mw-ico', icon), h('div.grow', h('b', title), text ? h('div.help', text) : null, extra)));
      };
      if (key === 'security' && !G.viewer?.canEditSecurity) {
        row('🔒', 'Solo el dueño del servidor, las personas de confianza y el creador del bot pueden cambiar esta sección', 'Puedes verla, pero no guardar cambios. Así nadie puede desactivar la seguridad para hacer de las suyas.', false);
      }
      if (!cfg.enabled) {
        row('ℹ️', key === 'logs' ? 'Los registros están desactivados' : key === 'security' ? 'La seguridad está desactivada' : 'La automoderación está desactivada', 'Actívala arriba y pulsa «Guardar cambios».', false);
      } else if (key === 'security' && st.security) {
        const sec = st.security;
        if (sec.movingUntil) row('🚚', `Modo mudanza activo hasta las ${new Date(sec.movingUntil).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' })}`, 'Puede entrar mucha gente de golpe. Solo cuentan como raid las cuentas de menos de 7 días.');
        if (sec.lockdownUntil) row('🚨', `Cierre por raid activo hasta las ${new Date(sec.lockdownUntil).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' })}`, 'A quien entra ahora se le aplica la medida del antirraid.', false);
        row(sec.alertChannel ? '📍' : '⚠️', sec.alertChannel ? `Las alertas se publican en ${chName(sec.alertChannel)}` : 'Falta elegir el canal de alertas', sec.alertChannel ? null : 'Elige un canal abajo (o el de moderación en Registros) y guarda.', !!sec.alertChannel);
        if (sec.missing.length) row('🔑', 'Al bot le faltan permisos', `Dale al rol del bot: ${sec.missing.join(', ')} (o Administrador).`, false);
        else row('✅', 'El bot tiene todos los permisos que necesita');
        if (sec.above.length) row('⬆️', 'El rol del bot no está arriba del todo', `Quien tenga estos roles no se puede frenar: ${sec.above.join(', ')}. Ajustes del servidor → Roles → arrastra el rol del bot por encima de ellos.`, false);
        else row('✅', 'El rol del bot está por encima de los demás');
      } else if (key === 'logs') {
        const ch = cfg.channel || G.config.general.logChannel;
        row(ch ? '📍' : '⚠️', ch ? `Se publican en ${chName(ch)}` : 'Falta elegir el canal de registros', ch ? 'Los comandos del bot y los cambios del panel salen al momento.' : 'Elige el canal abajo y guarda.', !!ch);
      } else if (st.live) {
        const l = st.live;
        if (l.on && l.content !== false) row('⚡', 'ASTRIX revisa cada mensaje al instante', 'Lo borra él mismo, aunque en Discord no haya ninguna regla. También los mensajes editados.');
        else if (l.on) row('🔒', 'ASTRIX no puede leer el texto de los mensajes', 'Actívalo en el portal de Discord → tu app → Bot → Message Content Intent, y guarda. Sin eso solo ve las menciones y el flood.', false);
        else if (minuteOk) row('🕒', 'Ahora se revisa una vez por minuto', 'El bot 24 h está apagado. Cuando vuelva, los mensajes se borrarán al instante.', false);
        if (l.missing.length) row('🔑', 'Al bot le faltan permisos', `Dale al rol del bot: ${l.missing.join(', ')} (o Administrador).`, false);
        if (l.blindCount) row('🙈', `En ${l.blindCount} canales no puede borrar mensajes`, `Dale «Ver canal» y «Gestionar mensajes» en: ${l.blind.map((n) => `#${n}`).join(', ')}${l.blindCount > l.blind.length ? '…' : ''}`, false);
        if (l.you) row('👥', l.you === 'owner' ? 'A ti no te borra nada: eres el dueño' : 'A ti no te borra nada: eres del staff', 'Para probarlo escribe con otra cuenta, usa «Probar un mensaje» o apaga un momento «No aplicar al staff».');
        const r = st.rules;
        const have = r?.rules?.filter((x) => x.active) || [];
        if (have.length) row('🛡️', 'Con el refuerzo de Discord', 'Estas reglas paran además algunos mensajes antes de que nadie los vea.', true, h('div.mw-chips', have.map((x) => h('span.mw-chip.on', `✅ ${x.label}`))));
        else if (r) row('ℹ️', 'Sin el refuerzo de Discord', 'No pasa nada: ASTRIX modera igual.');
        if (r?.others?.length) row('ℹ️', `Además tenéis ${r.others.length} regla(s) de AutoMod hechas a mano`, r.others.map((o) => o.name).join(' · '), true);
      }
      if (cfg.enabled && !(key === 'automod' && st.live?.on)) {
        const what = key === 'logs' ? 'baneos, roles, canales, mensajes borrados, entradas y salidas' : key === 'security' ? 'el antinuke, los bots, los permisos y los raids' : 'los mensajes nuevos';
        if (cron.companion) row('✅', 'Cada minuto: funcionando (pieza 24/7)', `Se revisan ${what}.`);
        else if (cron.active) row('✅', `Cada minuto: funcionando · última revisión ${ago(cron.lastTick)}`, `Se revisan ${what}.`);
        else {
          const url = `${cron.cronUrl}${cron.hasSecret ? '?key=TU_CRON_SECRET' : ''}`;
          row('🕒', cron.lastTick ? `Cada minuto: parado · última revisión ${ago(cron.lastTick)}` : 'Cada minuto: aún sin activar', `Sin el aviso de cada minuto no salen ${what}. Crea una tarea gratis en cron-job.org que abra esta dirección cada minuto (la misma de las bienvenidas):`, false,
            [h('div.mw-row', h('code.mw-url', url), h('button.btn.small', { onclick: () => { navigator.clipboard?.writeText(url); toast('Dirección copiada'); } }, '📋 Copiar')), autoCronHint()]);
        }
        if (audit?.ok === false && audit.reason === 'permiso') row('🔒', 'El bot no puede leer el registro de auditoría', 'Dale el permiso «Ver el registro de auditoría» (o Administrador) al rol del bot.', false);
      }
      box.className = `callout mw modw${warn ? ' warn' : ''}`;
      const run = h('button.btn.small', {
        onclick: (e) => busy(e.currentTarget, async () => {
          try {
            const r = await api('POST', `/guilds/${guildId}/modwatch/run`, {});
            const x = r.result || {};
            toast(x.skipped === 'desactivado' ? 'Activa el módulo y guarda primero' : x.audit?.skipped === 'permiso' ? 'Falta el permiso «Ver el registro de auditoría»' : 'Revisado: todo al día', x.audit?.skipped === 'permiso' ? 'error' : undefined);
            load();
          } catch (err) { toast(err.message, 'error'); }
        }),
      }, '🔄 Revisar ahora');
      box.replaceChildren(h('div.callout-icon', warn ? '⚠️' : '🛡️'), h('div.grow', rows), run);
    };
    const load = () => api('GET', `/guilds/${guildId}/modwatch${key === 'automod' ? '?rules=1' : key === 'security' ? '?security=1' : ''}`).then(draw).catch(() => { box.remove(); });
    load();
    return box;
  }

  /** «Probar un mensaje»: qué haría ASTRIX con los ajustes guardados. No se publica nada en Discord. */
  function automodTestBox(G) {
    const input = h('input.input', { type: 'text', maxlength: 2000, placeholder: 'Escribe algo como lo haría un miembro…', 'aria-label': 'Mensaje de prueba', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } } });
    const out = h('div.am-out', { 'aria-live': 'polite' });
    const btn = h('button.btn.primary', {
      onclick: (e) => busy(e.currentTarget, async () => {
        try {
          const r = await api('POST', `/guilds/${G.guild.id}/automod/test`, { text: input.value });
          out.className = `am-out ${r.hit ? 'bad' : 'ok'}`;
          out.replaceChildren(...[h('b', r.hit ? '🚫 Lo borraría' : '✅ Lo dejaría pasar'), r.hit ? h('span', ' · ', h('span', r.hit.label), ': ', h('span', { translate: 'no' }, r.hit.why)) : null,
            r.enabled ? null : h('div.help', 'Ahora mismo no lo hace: la automoderación está apagada.')].filter(Boolean));
        } catch (err) { toast(err.message, 'error'); }
      }),
    }, 'Probar');
    return h('div.card.am-test', h('div.card-head', tile('🧪', 'Moderación', 'sm'), h('div.grow', h('h3', 'Probar un mensaje'), h('p', 'Usa los ajustes guardados. No se publica nada en Discord.'))), h('div.am-row', input, btn), out);
  }

  // ───────── Campos ─────────
  const PRESETS = ['#FF7A1A', '#FFB020', '#22C55E', '#38BDF8', '#5865F2', '#A855F7', '#EC4899', '#F43F5E', '#FFFFFF', '#111827'];

  let fieldId = 0;
  let restyle = []; // listas que cambian con otro ajuste de la página
  /** Los campos de media fila que se quedan solos ocupan la fila entera: así no quedan huecos. */
  function fillRows(box) {
    let open = null;
    const alone = () => { open?.classList.add('solo'); open = null; };
    for (const el of box.children) {
      if (el.classList.contains('wide')) alone();
      else open = open ? null : el;
    }
    alone();
    return box;
  }
  function renderField(f, obj, onChange, mod) {
    const set = (v) => { obj[f.key] = v; onChange(); };
    const val = obj[f.key];
    const wide = ['text', 'list', 'roles', 'channels', 'tags', 'users', 'secret'].includes(f.type) || (f.type === 'string' && (f.max || 0) > 120) || f.type === 'url';
    const wrap = h(`div.field${wide ? '.wide' : ''}`);
    const add = (...xs) => append(wrap, xs);
    const label = h('label', f.label);
    const help = f.help ? h('div.help', f.help) : null;

    switch (f.type) {
      case 'boolean': {
        const input = h('input', { type: 'checkbox', checked: !!val, onchange: (e) => set(e.target.checked) });
        add(h('label.toggle-field', h('div', h('div.lbl', f.label), help), h('span.switch', input, h('span'))));
        wrap.classList.add('is-tile');
        return wrap;
      }
      case 'text': {
        const max = f.max || 4000;
        const ta = h('textarea.input', { maxlength: max, class: max > 3000 ? 'long' : '' });
        ta.value = val || '';
        const counter = h('div.counter');
        const upd = () => { counter.textContent = `${ta.value.length} / ${max}`; };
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
        add(label, input, help, f.type === 'string' && /\{|title|t[ií]tulo|mensaje|message/i.test(`${f.key} ${f.label}`) ? varChips(mod, input) : null);
        return wrap;
      }
      case 'number': {
        const input = h('input.input', { type: 'number', value: val ?? 0, min: f.min, max: f.max, step: 'any', inputmode: 'decimal' });
        input.addEventListener('input', () => { if (input.value !== '' && !Number.isNaN(Number(input.value))) set(Number(input.value)); });
        const step = (d) => {
          const lo = f.min ?? -Infinity;
          const hi = f.max ?? Infinity;
          input.value = String(Math.min(hi, Math.max(lo, Math.round(((Number(input.value) || 0) + d) * 1000) / 1000)));
          input.dispatchEvent(new Event('input'));
        };
        const more = (d, icon, name) => h('button', { type: 'button', 'aria-label': name, tabindex: '-1', onclick: () => step(d) }, window.AstrixIcon(icon));
        // Los saltos van con el tamaño del ajuste: 1 en los pequeños, 50 en las cantidades de dinero
        const jump = Math.max(Math.abs(val || 0), Math.abs(f.default || 0)) >= 500 ? 50 : 1;
        label.setAttribute('for', input.id = `n-${f.key}-${++fieldId}`);
        add(h('div.num-field', h('div', label, help), h('div.stepper', more(-jump, 'minus', 'Menos'), input, more(jump, 'plus', 'Más'))));
        wrap.classList.add('is-tile');
        return wrap;
      }
      case 'color': {
        const ok = (v) => /^#[0-9a-f]{6}$/i.test(v);
        const text = h('input.input.mono', { type: 'text', value: val || '#000000', maxlength: 7 });
        const swatch = h('label.color-swatch', { style: `background:${ok(val) ? val : '#000'}` });
        const native = h('input', { type: 'color', value: ok(val) ? val : '#000000' });
        swatch.append(native);
        const apply = (v) => { text.value = v.toUpperCase(); native.value = v; swatch.style.background = v; set(v.toUpperCase()); };
        native.addEventListener('input', () => apply(native.value));
        text.addEventListener('input', () => { if (ok(text.value)) apply(text.value); });
        add(label, h('div.color-wrap', swatch, text, h('div.presets', PRESETS.map((c) => h('button', { type: 'button', title: c, style: `background:${c}`, onclick: () => apply(c) })))), help);
        wrap.classList.add('is-color');
        return wrap;
      }
      case 'secret': {
        // La clave guardada nunca llega al navegador: solo se sabe que hay una
        const MASK = '__guardada__';
        const saved = val === MASK;
        const input = h('input.input.mono', { type: 'password', autocomplete: 'off', spellcheck: 'false', maxlength: f.max || 200, value: '', placeholder: saved ? '•••••••• (guardada)' : 'Pega aquí la clave' });
        input.addEventListener('input', () => set(input.value.trim() || (saved ? MASK : '')));
        const status = h('div.help', saved ? '🔒 Hay una clave guardada (no se muestra por seguridad).' : '');
        const clear = saved ? h('button.btn.small.ghost', { type: 'button', onclick: () => { input.value = ''; input.placeholder = 'Pega aquí la clave'; status.textContent = 'Se quitará la clave al guardar.'; clear.remove(); set(''); } }, 'Quitar clave') : null;
        add(label, h('div.row', { style: 'display:flex;gap:8px;align-items:center' }, input, clear), status, help);
        return wrap;
      }
      case 'url': {
        const input = h('input.input', { type: 'url', value: val || '', placeholder: 'https://…', inputmode: 'url' });
        const img = h('img.img-preview.hidden', { alt: '' });
        const showImg = () => {
          const v = input.value.trim();
          const isImg = /(image|background|icon|logo|banner|avatar|thumbnail|watermark)/i.test(f.key) || /\.(png|jpe?g|gif|webp)($|\?)/i.test(v);
          if (isImg && /^https:\/\/.+/i.test(v) && !/\.pdf($|\?)/i.test(v)) { img.src = v; img.classList.remove('hidden'); } else img.classList.add('hidden');
        };
        img.addEventListener('error', () => img.classList.add('hidden'));
        input.addEventListener('input', () => { set(input.value.trim()); showImg(); });
        showImg();
        // Campos de imagen: también se puede subir desde el ordenador o el móvil (enlace fijo que no caduca)
        if (/(image|background|icon|logoUrl)$|^watermark/i.test(f.key) && state.guild) {
          const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true });
          const upBtn = h('button.btn.small', { type: 'button' }, '📤 Subir imagen');
          const clear = h('button.btn.small.ghost', { type: 'button' }, 'Quitar');
          const sync = () => clear.classList.toggle('hidden', !input.value.trim());
          upBtn.addEventListener('click', () => file.click());
          clear.addEventListener('click', () => { input.value = ''; set(''); showImg(); sync(); });
          input.addEventListener('input', sync);
          file.addEventListener('change', () => {
            const picked = file.files?.[0];
            file.value = '';
            if (!picked) return;
            busy(upBtn, async () => {
              const url = await uploadImage(picked);
              input.value = url;
              set(url);
              showImg();
              sync();
              toast('Imagen subida. Recuerda guardar los cambios.');
            }).catch((e) => toast(e.message, 'error'));
          });
          sync();
          add(label, input, h('div.url-actions', upBtn, clear, file), help, img);
          return wrap;
        }
        add(label, input, help, img);
        return wrap;
      }
      case 'select':
        add(label, picker({ options: f.options.map((o) => ({ value: o.value, label: o.label })), value: val, search: f.options.length > 7, onPick: (v) => set(v) }), help);
        return wrap;
      case 'channel':
      case 'category':
        add(label, picker({ options: channelOptions(f.type === 'category' ? 'category' : 'text'), value: val, placeholder: 'Ninguno', clearable: true, search: true, footer: hiddenChannelsHint, onPick: (v) => set(v || null) }), help);
        return wrap;
      case 'role':
        add(label, picker({ options: roleOptions(), value: val, placeholder: 'Ninguno', clearable: true, search: true, onPick: (v) => set(v || null) }), help);
        return wrap;
      case 'roles':
      case 'channels':
        add(label, f.view === 'voice' ? voiceList(obj, f.key, onChange) : multiPicker(f.type, obj, f.key, onChange), help);
        return wrap;
      case 'tags':
        add(label, tagsEditor(f, obj, onChange), help);
        return wrap;
      case 'users':
        add(label, usersEditor(f, obj, onChange), help);
        return wrap;
      case 'list':
        if (f.view === 'roleNames') {
          // Al cambiar el estilo se vuelve a pintar cómo queda cada nombre
          const box = h('div'); let style = null;
          const draw = () => { if (style === obj.style) return; style = obj.style; box.replaceChildren(window.AstrixRoleNames({ h, toast, G: state.guild, draft: obj, onChange })); };
          draw(); obj.style !== undefined && restyle.push(draw);
          add(box); return wrap;
        }
        add(listEditor(f, obj, onChange, mod));
        return wrap;
      default:
        add(label, h('div.muted', `Tipo no soportado: ${f.type}`));
        return wrap;
    }
  }

  function varChips(mod, input) {
    if (!mod?.variables?.length) return null;
    return h('div.vars', mod.variables.map((v) => h('span.var', {
      title: 'Insertar',
      onclick: () => {
        const s = input.selectionStart ?? input.value.length;
        input.value = input.value.slice(0, s) + v + input.value.slice(input.selectionEnd ?? s);
        input.focus();
        input.selectionStart = input.selectionEnd = s + v.length;
        input.dispatchEvent(new Event('input'));
      },
    }, v)));
  }

  /** Comprueba en vivo si el bot ya es administrador y vuelve a dibujar el panel con los canales nuevos. */
  async function recheckAccess(btn) {
    const G = state.guild;
    const run = async () => {
      state.guild = await api('GET', `/guilds/${G.guild.id}`);
      renderGuild();
      if (!state.guild.bot.permissions.limited) toast(`Listo: el bot ya ve todos los canales (${state.guild.channels.filter((c) => c.type !== 'category').length})`, 'ok');
      else accessDiagnosis();
    };
    return btn ? busy(btn, run) : run();
  }

  /**
   * Diagnóstico en directo: el panel le pregunta a Discord qué roles tiene el bot, si alguno es
   * administrador, qué permisos le da Discord de verdad y cuántos canales le deja ver, y explica la causa.
   */
  async function accessDiagnosis(pre = null, headline = '') {
    const G = state.guild;
    const body = h('div.access-diag', h('p.muted', h('span.spin'), ' Comprobando con Discord…'));
    const done = modal(pre ? '🩺 El bot no tiene permiso' : '🩺 ¿Por qué no salen todos los canales?', [body], { okText: '🔄 Comprobar otra vez', onOk: async () => { await recheckAccess(); } });
    const botRole = (r) => r.roles.find((x) => x.botRole)?.name || G.bot.managedRole || 'el rol del bot';
    const facts = (r) => h('details.diag-facts', h('summary', 'Datos que ha devuelto Discord'),
      h('ul',
        h('li', `Bot: ${r.bot.name} (${r.bot.id})`),
        h('li', 'Roles del bot: ', r.roles.length ? r.roles.map((x, i) => [i ? ', ' : '', h('b', x.name), x.botRole ? ' (rol propio)' : '', x.admin ? ' ✅ Administrador' : '']) : 'ninguno'),
        h('li', `¿Algún rol del bot con Administrador?: ${r.adminOnRole ? 'Sí' : 'No'}`),
        h('li', `Permisos que Discord le da de verdad: ${r.effectiveAdmin === null ? `no se pudo consultar (${r.effectiveError})` : r.effectiveAdmin ? 'Administrador' : 'sin Administrador'}`),
        h('li', `El servidor exige verificación en 2 pasos (2FA) para moderar: ${r.mfaRequired ? 'Sí' : 'No'}`),
        h('li', `Canales que Discord le deja ver: ${r.channelCount ?? '?'} (privados: ${r.privateSeen ?? '?'})`)));
    const perChannel = (r) => h('p.muted', 'Alternativa que siempre funciona (no necesita Administrador ni 2FA): en cada canal privado → ', h('b', 'Editar canal → Permisos → Añadir miembros o roles'), ' → elige ', h('b', `«${botRole(r)}»`), ' y activa ', h('b', 'Ver canal'), ' y ', h('b', 'Enviar mensajes'), '.');
    let r = pre;
    if (!r) {
      try {
        r = await api('GET', `/guilds/${G.guild.id}/access`);
      } catch (e) {
        body.replaceChildren(h('p', `No se pudo comprobar: ${e.message}`));
        return done;
      }
    }
    const out = [];
    // Error al publicar en un canal concreto: qué le falta ahí y cómo dárselo
    if (headline) out.push(h('div.alert.warn', '⚠️ ', headline));
    if (r.channel?.missing?.length) {
      const where = r.channel.name ? `#${r.channel.name}` : 'ese canal';
      out.push(h('p.muted', 'Arreglo rápido: en Discord, ', h('b', `${where} → Editar canal → Permisos → Añadir miembros o roles`), ' → elige ', h('b', `«${botRole(r)}»`), ' y activa ', r.channel.missing.map((m, i) => [i ? ', ' : '', h('b', m)]), '. Guarda y vuelve a publicar.'));
    }
    if (r.verdict === 'error') out.push(h('p', r.error));
    else if (r.verdict === 'ok' && headline) {
      out.push(h('p.muted', 'El bot es administrador según Discord, así que debería poder. Espera unos segundos y vuelve a intentarlo; si sigue igual, mira los datos de abajo.'));
    } else if (r.verdict === 'ok') {
      out.push(h('p', h('b', '✅ Discord confirma que el bot es administrador'), ` y le deja ver ${r.channelCount} canales (${r.privateSeen} privados).`));
      out.push(h('p.muted', 'Pulsa «Comprobar otra vez» para recargar la lista del panel.'));
    } else if (r.verdict === 'mfa') {
      out.push(h('p', h('b', '🔐 Causa: tu servidor exige verificación en dos pasos (2FA) para moderar.')));
      out.push(h('p.muted', r.adminOnRole
        ? `El rol «${botRole(r)}» sí tiene Administrador, pero cuando un servidor exige 2FA para moderar, Discord no deja usar Administrador (ni Gestionar canales, Gestionar roles, Expulsar, Banear…) a un bot si la cuenta que lo creó (la dueña de la aplicación en el Developer Portal) no tiene la 2FA activada. Por eso Discord ${r.effectiveAdmin === false ? 'no le aplica el Administrador' : 'no le pasa ningún canal privado'}.`
        : `Cuando un servidor exige 2FA para moderar, Discord le quita al bot los permisos de moderación (Gestionar canales, Gestionar roles, Expulsar, Banear…) si la cuenta que lo creó (la dueña de la aplicación en el Developer Portal) no tiene la 2FA activada. Discord confirma que al bot le faltan esos permisos aunque su rol los tenga.`));
      out.push(h('p', h('b', 'Arréglalo con cualquiera de estas:')));
      out.push(h('ol.howto',
        h('li', 'Activa la 2FA en la cuenta de Discord que creó el bot: ', h('b', 'Ajustes de usuario → Mi cuenta → Activar la autenticación en dos pasos'), '. Al momento el bot verá todos los canales.'),
        h('li', 'O quita ese requisito del servidor (solo el dueño del servidor): ', h('b', 'Ajustes del servidor'), ', busca la opción de ', h('b', 'exigir 2FA para moderar'), ' y desactívala.'),
        h('li', 'O sin Administrador: el paso de abajo, canal por canal.')));
      out.push(perChannel(r));
    } else if (r.verdict === 'blocked') {
      out.push(h('p', h('b', '⚠️ El rol del bot tiene Administrador, pero Discord no se lo aplica.')));
      out.push(h('p.muted', 'Mira abajo los datos exactos que ha devuelto Discord. Mientras tanto, esto funciona seguro:'));
      out.push(perChannel(r));
    } else {
      out.push(h('p', h('b', '❌ Ninguno de los roles del bot tiene Administrador.')));
      const self = r.otherAdmin.filter((x) => x.canSelfAssign);
      if (r.otherAdmin.length) {
        out.push(h('p.muted', 'Has activado Administrador en ', r.otherAdmin.map((x, i) => [i ? ', ' : '', h('b', `«${x.name}»`)]), ', pero el bot no tiene ese rol.'));
        for (const x of self) {
          const b = h('button.btn.small.primary', { type: 'button' }, `Darle «${x.name}» al bot`);
          b.addEventListener('click', () => busy(b, async () => {
            const nr = await api('POST', `/guilds/${G.guild.id}/access/self-role`, { roleId: x.id });
            toast(nr.verdict === 'ok' ? 'Hecho: el bot ya tiene ese rol' : 'Rol puesto, comprobando…');
            await recheckAccess();
          }).catch((e) => toast(e.message, 'error')));
          out.push(h('div.callout-actions', b));
        }
      }
      out.push(h('ol.howto',
        h('li', 'En Discord: ', h('b', 'Ajustes del servidor → Roles'), '.'),
        h('li', 'Pulsa ', h('b', `«${botRole(r)}»`), ' (es el rol propio del bot; tiene el icono de bot).'),
        h('li', h('b', 'Permisos'), ' → activa ', h('b', 'Administrador'), ' → ', h('b', 'Guardar cambios'), '.'),
        h('li', 'Vuelve aquí y pulsa «Comprobar otra vez».')));
      out.push(perChannel(r));
    }
    if (r.roles) out.push(facts(r));
    body.replaceChildren(...out);
    return done;
  }

  /**
   * Desde el 16-11-2026 Discord no le pasa al bot los canales privados que no puede ver.
   * Si el bot no es administrador, se explica al pie de la lista y se ofrece arreglarlo en un clic.
   */
  function hiddenChannelsHint() {
    const G = state.guild;
    if (!G.bot?.permissions?.limited) return null;
    return h('div.pop-foot',
      h('div', h('b', '¿No sale algún canal?'), ' Discord no le enseña al bot los canales privados en los que no tiene permiso.'),
      h('div.callout-actions',
        G.bot.permissions.admin ? null : h('a.btn.small.primary', { href: `/invite?guild=${G.guild.id}&full=1`, onclick: (e) => e.stopPropagation() }, '🔓 Dar acceso a todos los canales'),
        h('button.btn.small', { type: 'button', onclick: (e) => { e.stopPropagation(); closePickers(); accessDiagnosis(); } }, '🩺 Ver qué pasa')));
  }

  // Opciones de canales y roles para los selectores
  function channelOptions(kind) {
    const G = state.guild;
    const out = [];
    if (kind === 'category') {
      for (const c of G.channels.filter((x) => x.type === 'category')) out.push({ value: c.id, label: c.name, icon: h('span.hash', '▤') });
      return out;
    }
    let group = null;
    const ICONS = { text: '#', news: '📢', voice: '🔊', stage: '🎙️', forum: '💬', media: '🖼️' };
    for (const c of G.channels) {
      if (c.type === 'category') { group = c.name; continue; }
      const sendable = c.sendable !== false;
      out.push({
        value: c.id, label: c.name, group, icon: h('span.hash', ICONS[c.kind] || '#'),
        disabled: !sendable,
        note: !sendable ? (c.kind === 'forum' ? 'foro · no admite mensajes' : 'no admite mensajes')
          : c.botAccess === false ? '⚠️ bot sin permiso' : null,
      });
    }
    return out;
  }
  function roleOptions() {
    return state.guild.roles.filter((r) => !r.managed).map((r) => ({
      value: r.id,
      label: r.name,
      icon: h('span.role-dot', { style: `background:${r.color && r.color !== '#000000' ? r.color : '#99aab5'}` }),
      note: r.assignable ? null : 'por encima del bot',
    }));
  }

  // ───────── Selector con buscador ─────────
  let openPicker = null;
  function closePickers() { if (openPicker) openPicker(); }
  document.addEventListener('click', (e) => { if (openPicker && !e.target.closest('.picker.open')) closePickers(); });

  function picker({ options, value, placeholder = 'Selecciona…', clearable = false, search = false, exclude = [], onPick, resetAfter = false, footer = null }) {
    const box = h('div.picker');
    const btn = h('button.picker-btn', { type: 'button' });
    let current = value;
    const drawBtn = () => {
      const o = options.find((x) => x.value === current);
      btn.replaceChildren(
        o ? h('span.val', o.icon ? o.icon.cloneNode(true) : null, o.label) : h('span.ph', withIcon(current ? '⚠️ Eliminado o sin acceso' : placeholder)),
        h('span.caret', window.AstrixIcon('chevron')));
    };
    drawBtn();
    const open = () => {
      closePickers();
      box.classList.add('open');
      // El bloque que tiene el desplegable se pone por encima de los de abajo (si no, lo tapan)
      const hosts = [];
      for (let el = box.parentElement; el && el !== document.body; el = el.parentElement) {
        if (el.matches('.card, .list-item, .main > *, .modal')) { el.classList.add('pop-host'); hosts.push(el); }
      }
      const pop = h('div.pop');
      const q = search ? h('input', { type: 'search', placeholder: 'Buscar…' }) : null;
      const list = h('div.opts');
      let hl = 0;
      let visible = [];
      const pick = (v) => { if (!resetAfter) current = v; drawBtn(); close(); onPick(v); };
      const drawList = () => {
        const term = (q?.value || '').trim().toLowerCase();
        visible = [];
        const nodes = [];
        if (clearable && !term) { visible.push({ value: null, label: placeholder }); }
        let lastGroup;
        for (const o of options) {
          if (exclude.includes(o.value)) continue;
          if (term && !o.label.toLowerCase().includes(term) && !(o.group || '').toLowerCase().includes(term)) continue;
          visible.push(o);
        }
        visible.forEach((o, i) => {
          if (o.group !== undefined && o.group !== lastGroup && o.value !== null) { lastGroup = o.group; nodes.push(h('div.grp', o.group || 'Sin categoría')); }
          nodes.push(h(`div.opt${i === hl ? '.hl' : ''}${o.value === current && o.value !== null ? '.sel' : ''}${o.disabled ? '.off' : ''}`, { onclick: () => { if (!o.disabled) pick(o.value); } },
            o.value === null ? h('span.muted', `— ${placeholder} —`) : [o.icon ? o.icon.cloneNode(true) : null, h('span', o.label), o.note ? h('small', o.note) : null]));
        });
        list.replaceChildren(...(nodes.length ? nodes : [h('div.none', 'Sin resultados')]));
      };
      drawList();
      if (q) {
        q.addEventListener('input', () => { hl = 0; drawList(); });
        q.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown') { hl = Math.min(hl + 1, visible.length - 1); drawList(); e.preventDefault(); }
          if (e.key === 'ArrowUp') { hl = Math.max(hl - 1, 0); drawList(); e.preventDefault(); }
          if (e.key === 'Enter' && visible[hl] && !visible[hl].disabled) { pick(visible[hl].value); e.preventDefault(); }
          if (e.key === 'Escape') close();
        });
      }
      append(pop, [q, list, typeof footer === 'function' ? footer() : footer]);
      box.append(pop);
      const r = pop.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 10 && box.getBoundingClientRect().top > r.height + 20) pop.classList.add('up');
      q?.focus({ preventScroll: true });
      const close = () => { pop.remove(); box.classList.remove('open'); hosts.forEach((el) => el.classList.remove('pop-host')); openPicker = null; };
      openPicker = close;
    };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (box.classList.contains('open')) closePickers(); else open();
    });
    box.append(btn);
    return box;
  }

  /** Todos los canales de voz del servidor con su interruptor. Se guardan los apagados: los nuevos entran solos. */
  function voiceList(obj, key, onChange) {
    const box = h('div.voice-list');
    const list = [];
    let group = null;
    for (const c of state.guild.channels) {
      if (c.type === 'category') group = c.name;
      else if (['voice', 'stage'].includes(c.kind)) list.push({ ...c, group });
    }
    const draw = () => {
      if (!list.length) { box.replaceChildren(h('div.muted', 'Este servidor no tiene canales de voz (o el bot no los ve).')); return; }
      const off = new Set((obj[key] || []).filter((id) => list.some((c) => c.id === id)));
      const save = (next) => { obj[key] = [...next]; onChange(); draw(); };
      box.replaceChildren(
        h('div.voice-head',
          h('span.muted', `${list.length - off.size} de ${list.length} vigilados`),
          h('button.btn.small', { type: 'button', onclick: () => save([]) }, 'Todos'),
          h('button.btn.small.ghost', { type: 'button', onclick: () => save(list.map((c) => c.id)) }, 'Ninguno')),
        h('div.voice-grid', list.map((c) => {
          const input = h('input', { type: 'checkbox', checked: !off.has(c.id), 'aria-label': c.name });
          input.addEventListener('change', () => { if (input.checked) off.delete(c.id); else off.add(c.id); save(off); });
          return h('label.toggle-field', h('div.voice-name', h('div.lbl', `${c.kind === 'stage' ? '🎙️' : '🔊'} ${c.name}`), c.group ? h('div.help', c.group) : null), h('span.switch', input, h('span')));
        })));
    };
    draw();
    return box;
  }

  function multiPicker(type, obj, key, onChange) {
    const G = state.guild;
    const box = h('div');
    const draw = () => {
      const list = obj[key] || [];
      const chips = h('div.chips');
      for (const id of list) {
        const item = type === 'roles' ? G.roles.find((r) => r.id === id) : G.channels.find((c) => c.id === id);
        chips.append(h('span.chip',
          type === 'roles' ? h('span.role-dot', { style: `background:${item?.color && item.color !== '#000000' ? item.color : '#99aab5'}` }) : h('span.hash', '#'),
          item ? item.name : '⚠️ eliminado',
          h('button', { type: 'button', title: 'Quitar', onclick: () => { obj[key] = list.filter((x) => x !== id); onChange(); draw(); } }, '✕')));
      }
      const add = picker({
        options: type === 'roles' ? roleOptions() : channelOptions('text'),
        footer: type === 'roles' ? null : hiddenChannelsHint,
        value: null,
        placeholder: type === 'roles' ? '➕ Añadir rol…' : '➕ Añadir canal…',
        search: true,
        exclude: list,
        resetAfter: true,
        onPick: (v) => { if (v) { obj[key] = [...list, v]; onChange(); draw(); } },
      });
      box.replaceChildren(chips, add);
    };
    draw();
    return box;
  }

  function tagsEditor(f, obj, onChange) {
    const box = h('div');
    const draw = () => {
      const list = obj[f.key] || [];
      const chips = h('div.chips');
      list.forEach((t, i) => chips.append(h('span.chip', f.optionsFrom === 'commands' ? `/${t}` : t,
        h('button', { type: 'button', onclick: () => { obj[f.key] = list.filter((_, j) => j !== i); onChange(); draw(); } }, '✕'))));
      let adder;
      if (f.optionsFrom === 'commands') {
        adder = picker({
          options: state.guild.commands.map((c) => ({ value: c, label: `/${c}` })),
          value: null, placeholder: '➕ Añadir comando…', search: true, exclude: list, resetAfter: true,
          onPick: (v) => { if (v) { obj[f.key] = [...list, v]; onChange(); draw(); } },
        });
      } else {
        const input = h('input.input', { type: 'text', placeholder: 'Escribe y pulsa Enter', maxlength: 100 });
        const add = () => {
          const v = input.value.trim();
          if (v && !list.includes(v)) { obj[f.key] = [...list, v]; onChange(); draw(); }
          input.value = '';
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } });
        adder = h('div.row', h('div.grow', input), h('button.btn', { type: 'button', onclick: add }, 'Añadir'));
      }
      box.replaceChildren(chips, adder);
    };
    draw();
    return box;
  }

  // Lista de personas (por ID de Discord); se enseña su nombre
  const userNames = new Map();
  function usersEditor(f, obj, onChange) {
    const box = h('div');
    const draw = () => {
      const list = obj[f.key] || [];
      const chips = h('div.chips');
      list.forEach((id) => {
        const u = userNames.get(id);
        chips.append(h('span.chip', { title: id }, u?.name ? `👤 ${u.name}${u.inGuild ? '' : ' (no está en el servidor)'}` : `👤 ${id}`,
          h('button', { type: 'button', onclick: () => { obj[f.key] = list.filter((x) => x !== id); onChange(); draw(); } }, '✕')));
      });
      const input = h('input.input', { type: 'text', placeholder: 'Nombre de la persona o su ID de Discord', maxlength: 60, autocomplete: 'off' });
      const found = h('div.tm-results');
      const put = (p) => { userNames.set(p.id, p); if (!list.includes(p.id) && list.length < (f.max || 25)) { obj[f.key] = [...list, p.id]; onChange(); } draw(); };
      let timer = null;
      let seq = 0;
      const search = async () => {
        const text = input.value.trim();
        const n = ++seq;
        if (text.length < 2) { found.replaceChildren(); return; }
        try {
          const r = await api('GET', `/guilds/${state.guild.guild.id}/team/search?q=${encodeURIComponent(text)}`);
          if (n !== seq || !input.isConnected) return;
          found.replaceChildren(...(r.results.length ? r.results.slice(0, 6).map((p) => h('div.tm-row', h('div.tm-who', p.avatar ? imgOr(p.avatar, (p.name || '?')[0]) : h('div.avatar', (p.name || '?')[0].toUpperCase()),
            h('div.grow', h('b', { translate: 'no' }, p.name || p.id), h('small', { translate: 'no' }, p.username ? `@${p.username}` : `ID ${p.id}`)),
            list.includes(p.id) ? h('span.badge.ok', 'Ya está') : h('button.btn.small.primary', { type: 'button', onclick: () => put(p) }, 'Añadir'))))
            : [h('div.muted.tm-hint', r.hint || 'No sale nadie con ese nombre. Prueba con su ID (clic derecho en la persona → Copiar ID).')]));
        } catch (e) { if (n === seq) found.replaceChildren(h('div.muted.tm-hint', e.message)); }
      };
      const idLike = () => /^\s*(<@!?)?\d{17,20}>?\s*$/.test(input.value);
      const add = () => {
        const v = input.value.trim().replace(/^<@!?(\d+)>$/, '$1');
        if (!v) { input.focus(); return; }
        if (!/^\d{16,21}$/.test(v)) { search(); return; } // un nombre: se busca y se elige
        if (!list.includes(v) && list.length < (f.max || 25)) { obj[f.key] = [...list, v]; onChange(); resolve([v]); }
        input.value = '';
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      // Pegar el ID o salir de la casilla también lo añade: si no, se quedaba escrito y no se guardaba
      input.addEventListener('input', (e) => { clearTimeout(timer); if (e.inputType === 'insertFromPaste' && idLike()) add(); else timer = setTimeout(search, 350); });
      input.addEventListener('change', () => { if (input.isConnected && idLike()) add(); });
      box.replaceChildren(chips, h('div.row', h('div.grow', input), h('button.btn', { type: 'button', onclick: add }, 'Añadir')), found);
    };
    const resolve = (ids) => {
      const missing = ids.filter((id) => !userNames.has(id));
      if (!missing.length) { draw(); return; }
      api('GET', `/guilds/${state.guild.guild.id}/users?ids=${missing.join(',')}`)
        .then((r) => { for (const u of r.users || []) userNames.set(u.id, u); draw(); })
        .catch(() => draw());
    };
    draw();
    resolve(obj[f.key] || []);
    return box;
  }

  function listEditor(f, obj, onChange, mod) {
    const box = h('div');
    const open = new Set();
    const draw = () => {
      const list = obj[f.key] || (obj[f.key] = []);
      box.replaceChildren();
      list.forEach((item, i) => {
        const badge = () => item.emoji || ({ warn: '⚠️', timeout: '🔇', kick: '👢', ban: '⛔' })[item.action] || '•';
        const title = () => (f.key === 'steps' ? `${item.strikes} infracciones → ${item[f.itemLabel] || 'Castigo'}` : item[f.itemLabel] || item.name || item.key || `Elemento ${i + 1}`);
        const titleEl = h('b', title());
        const emojiEl = h('span.emoji-badge', badge());
        const body = h('div.body.fields');
        for (const sf of f.itemFields) if (!sf.hidden) body.append(renderField(sf, item, () => { titleEl.textContent = title(); emojiEl.textContent = badge(); onChange(); }, mod));
        fillRows(body);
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
          h('span.arrow', window.AstrixIcon('next')), emojiEl, titleEl,
          h('button.icon-btn', { type: 'button', title: 'Subir', onclick: () => move(-1) }, window.AstrixIcon('up')),
          h('button.icon-btn', { type: 'button', title: 'Bajar', onclick: () => move(1) }, window.AstrixIcon('down')),
          h('button.icon-btn.del', {
            type: 'button',
            title: 'Eliminar',
            onclick: () => {
              if (!confirm(`¿Eliminar «${title()}»?`)) return;
              list.splice(i, 1);
              onChange();
              draw();
            },
          }, window.AstrixIcon('close'))),
          body);
        box.append(el);
      });
      if (!list.length) box.append(h('div.empty-state', { style: 'padding:24px' }, 'No hay elementos todavía.'));
      if (list.length < (f.max || 50)) {
        box.append(h('button.add-btn', {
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
        }, window.AstrixIcon('plus'), h('span', `Añadir ${f.itemName || 'elemento'}`)));
      }
    };
    draw();
    return box;
  }

  // ───────── Barra de guardado ─────────
  let $savebar = null;
  function removeSavebar() { $savebar?.remove(); $savebar = null; }
  function savebar(mod) {
    const G = state.guild;
    if (!$savebar) {
      const saveBtn = h('button.btn.primary.small', 'Guardar cambios');
      saveBtn.addEventListener('click', () => busy(saveBtn, async () => {
        try {
          const r = await api('PUT', `/guilds/${G.guild.id}/config/${mod.key}`, state.draft);
          G.config[mod.key] = r.config;
          state.dirty = false;
          toast('Cambios guardados');
          if (r.notice) toast(r.notice.text, r.notice.type === 'warn' ? 'error' : 'ok');
          const y = window.scrollY;
          renderGuild();
          window.scrollTo({ top: y });
        } catch (e) {
          toast(e.message, 'error');
        }
      }));
      $savebar = h('div.savebar', h('span', 'Tienes cambios sin guardar'),
        h('button.btn.small.ghost', { onclick: () => { state.dirty = false; const y = window.scrollY; renderGuild(); window.scrollTo({ top: y }); } }, 'Descartar'), saveBtn);
      document.body.append($savebar);
    }
    $savebar.classList.toggle('show', state.dirty);
  }

  // ───────── Vista previa ─────────
  function sampleVars() {
    const G = state.guild;
    const u = state.me.user;
    const m = (t) => `<span class="mention">${esc(t)}</span>`;
    return {
      '{user}': m(`@${u.globalName || u.username}`),
      '{user.name}': esc(u.globalName || u.username),
      '{user.tag}': esc(u.username),
      '{user.id}': esc(u.id),
      '{user.avatar}': '',
      '{server}': esc(G.guild.name),
      '{server.name}': esc(G.guild.name),
      '{memberCount}': fmtNum(G.guild.members),
      '{date}': new Date().toLocaleDateString('es-ES'),
      '{required}': '10',
      '{votes}': '7',
      '{connect}': esc(G.config.server.connectInfo || 'Código del servidor: TuServerRP'),
      '{staff}': m('@Staff'),
      '{role}': m('@Rol'),
      '{from}': m('@Rol anterior'),
      '{to}': m('@Rol nuevo'),
      '{reason}': 'Motivo de ejemplo',
      '{category}': 'Soporte',
      '{prize}': 'Premio',
      '{winners}': '1',
      '{age}': '18',
      '{oposicion}': esc(G.config.exams?.exams?.[0]?.name || 'Policía Nacional'), '{nota}': '8,5', '{maximo}': '10', '{minimo}': '5', '{convocatoria}': 'Enero',
    };
  }

  /** Markdown básico de Discord sobre texto escapado. */
  function md(text) {
    const vars = sampleVars();
    let s = esc(text);
    s = s.replace(/\{[a-zA-Z.]+\}/g, (x) => vars[x] ?? x);
    s = s.replace(/^### (.*)$/gm, '<b style="font-size:15px">$1</b>').replace(/^## (.*)$/gm, '<b style="font-size:17px">$1</b>').replace(/^# (.*)$/gm, '<b style="font-size:20px">$1</b>');
    s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/^-# (.*)$/gm, '<small style="color:#949ba4;font-size:12px">$1</small>');
    s = s.replace(/^&gt; (.*)$/gm, '<span style="border-left:4px solid #4e5058;padding-left:8px;display:inline-block">$1</span>');
    s = s.replace(/&lt;#\d+&gt;/g, '<span class="mention">#canal</span>').replace(/&lt;@&amp;\d+&gt;/g, '<span class="mention">@rol</span>').replace(/&lt;a?:(\w+):\d+&gt;/g, ':$1:');
    return s;
  }

  /** Vista previa del aviso de cierre / apertura del servidor (igual que lo manda el bot). */
  function lockdownPreview(c, kind) {
    const G = state.guild;
    const locked = kind === 'locked';
    const server = G.config.general?.serverName || G.guild.name;
    const who = state.me?.user?.globalName || state.me?.user?.username || 'Staff';
    const vars = (t) => String(t || '').replace(/\{(servidor|server)\}/gi, server).replace(/\{motivo\}/gi, 'Raid en curso').replace(/\{por\}/gi, `@${who}`);
    const all = c.lockdownStaff !== false;
    const title = vars(locked ? (c.lockdownTitle || '🚨 SERVIDOR CERRADO ・ cierre de emergencia') : (c.lockdownOpenTitle || '🔓 SERVIDOR ABIERTO ・ vuelta a la normalidad'));
    const text = vars(locked ? (c.lockdownText ?? '') : (c.lockdownOpenText ?? ''));
    const ansi = (lines) => h('pre.dc-ansi', lines.map(([k, t]) => h('span', { class: k }, t + '\n')));
    const ping = locked && ['here', 'everyone'].includes(c.lockdownPing) ? c.lockdownPing : null;
    const ch = (G.channels || []).find((x) => x.id === c.lockdownChannel);
    return h('div', { style: 'display:contents' },
      h('div.ld-where', ch ? `# ${ch.name}` : '# canal del sistema (o el primero que vean todos)'),
      h('div.dc-msg',
        imgOr(botLook().avatar, '🤖'),
        h('div', { style: 'flex:1;min-width:0' },
          h('div', h('span.dc-name', botLook().name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 03:12')),
          ping ? h('div.ld-ping', h('span.mention', `@${ping}`)) : null,
          h('div.dc-embed.black',
            h('div.t', { html: md(title.slice(0, 256)) }),
            locked ? ansi([['r', '█▓▒░ CIERRE DE EMERGENCIA ░▒▓█'], ['y', all ? '▶ NADIE PUEDE ESCRIBIR' : '▶ SOLO EL STAFF PUEDE ESCRIBIR']])
              : ansi([['g', '█▓▒░ SERVIDOR REABIERTO ░▒▓█'], ['w', '▶ TODO BAJO CONTROL']]),
            text.trim() ? h('div.d', { html: md(text.slice(0, 4000)) }) : null,
            h('div.dc-fields',
              locked ? h('div', h('b', '📝 Motivo'), h('span', 'Raid en curso')) : null,
              h('div', h('b', '👮 Por'), h('span.mention', `@${who}`)),
              h('div', h('b', '🛡️ Estado'), h('code', locked ? '🔴 CERRADO' : '🟢 ABIERTO'))),
            c.lockdownBanner === false ? null : h('img.ld-img', { src: locked ? '/lockdown-cierre.jpg' : '/sec-banner/abierto.jpg', alt: '', loading: 'lazy' }),
            h('div.f', '🛡️ ASTRIX Security · Cierre de emergencia')))));
  }

  const ansiBlock = (lines) => h('pre.dc-ansi', lines.map(([k, t]) => h('span', { class: k }, t + '\n')));
  const glitchImg = () => h('img.ld-img', { src: ANIM.src, alt: 'Animación de ASTRIX' });

  /** Vista previa de una alerta de seguridad con el estilo elegido. */
  function alertPreview(c, kind) {
    const T = {
      nuke: ['🚨 Antinuke: alguien está destrozando el servidor', 'antinuke', [['r', '▌ ASTRIX SECURITY ▸ INTENTO DE NUKE'], ['y', '▌ ORIGEN ▸ troll_0001'], ['g', '▌ RESPUESTA ▸ ATACANTE NEUTRALIZADO']],
        '@troll_0001 ha hecho **4 canales borrados** en menos de 5 min.\n\n➜ ⚡ **Resultado:** 🧹 Le he quitado 3 rol(es)', [['⛔ Banear', 'red'], ['↩️ Devolverle los roles', 'grey'], ['🤝 Es de confianza', 'green']], 'ASTRIX Security · Protección del servidor'],
      trap: ['🍯 CANAL TRAMPA ACTIVADO ・ intruso cazado', 'trampa', [['r', '█▓▒░ INTRUSIÓN DETECTADA · CANAL TRAMPA ░▒▓█'], ['y', '▶ INTRUSO: nitro_free_gift'], ['g', '▶ ESTADO: NEUTRALIZADO · BANEADO']],
        '💬 **Lo que escribió:**\n> free nitro', [['🔓 Quitar el baneo', 'grey']], '🛡️ ASTRIX Security · Canal trampa'],
      raid: ['🚪 Raid detectado', 'raid', [['r', '▌ ASTRIX SECURITY ▸ RAID DE CUENTAS'], ['y', '▌ ORIGEN ▸ 14 cuentas en 60 s'], ['g', '▌ RESPUESTA ▸ CIERRE 10 MIN · EXPULSADO']],
        'Han entrado **14 cuentas** muy seguidas (14 en 60 s).\n\n➜ 🔒 **Cierre:** 10 min', [], 'ASTRIX Security · Protección del servidor'],
    }[kind];
    const [title, scene, term, text, btns, foot] = T;
    const own = /^https?:\/\//.test(c.alertImageUrl || '') ? c.alertImageUrl : null;
    const style = c.alertImage === 'propia' && !own ? 'escena' : c.alertImage;
    let img = null;
    if (style === 'astrix') img = glitchImg();
    else if (style === 'propia') { img = h('img.ld-img', { src: own, alt: '' }); img.addEventListener('error', () => img.replaceWith(h('div.card-ph', '🖼️ No se puede cargar la imagen'))); }
    else if (style !== 'ninguna') img = h('img.ld-img', { src: `/sec-banner/${scene}.jpg`, alt: '', loading: 'lazy' });
    return h('div.dc-msg',
      imgOr(botLook().avatar, '🤖'),
      h('div', { style: 'flex:1;min-width:0' },
        h('div', h('span.dc-name', botLook().name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 03:12')),
        h('div.dc-embed.black.tint', { style: `--bar:${c.alertColor || '#010101'}` },
          h('div.t', title),
          c.alertTerminal === false ? null : ansiBlock(term),
          h('div.d', { html: md(text) }),
          img,
          h('div.f', String(c.alertFooter || '').trim() || foot)),
        c.alertButtons !== false && btns.length ? h('div.dc-buttons', btns.map(([l, k]) => h(`span.dc-button.${k}`, l))) : null));
  }

  /** Vista previa del aviso del canal trampa y del privado que recibe quien cae. */
  function trapPreview(c) {
    const G = state.guild;
    const server = G.config.general?.serverName || G.guild.name;
    const ACT = {
      ban: ['BANEO AUTOMÁTICO', 'el **baneo automático**'], softban: ['EXPULSIÓN AUTOMÁTICA', 'la **expulsión automática** y el borrado de tus mensajes'],
      kick: ['EXPULSIÓN AUTOMÁTICA', 'la **expulsión automática**'], timeout: ['AISLAMIENTO AUTOMÁTICO', 'el **aislamiento automático** de tu cuenta durante 7 días'],
    }[c.action] || ['', ''];
    const fill = (t) => String(t || '').replace(/\{(servidor|sancion)\}/gi, (_m, k) => (k.toLowerCase() === 'servidor' ? server : ACT[1]));
    const own = /^https?:\/\//.test(c.image || '') ? c.image : null;
    let img = null;
    if (own) { img = h('img.ld-img', { src: own, alt: '' }); img.addEventListener('error', () => img.replaceWith(h('div.card-ph', '🖼️ No se puede cargar la imagen'))); }
    else if (c.imageStyle === 'astrix') img = glitchImg();
    else if (c.imageStyle !== 'ninguna') img = h('img.ld-img', { src: '/sec-banner/trap.jpg', alt: '', loading: 'lazy' });
    const msg = (look, body) => h('div.dc-msg', imgOr(look.avatar, '🤖'), h('div', { style: 'flex:1;min-width:0' },
      h('div', h('span.dc-name', look.name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 20:00')), body));
    const field = (t, d) => h('div.trap-f', h('b', t), h('div.d', { html: md(d) }));
    const warn = msg(c.astrixLook === false ? botLook() : { name: 'ASTRIX Security', avatar: botLook().avatar }, h('div.dc-embed.black',
      c.title ? h('div.t', { html: md(fill(c.title)) }) : null,
      c.terminal === false ? null : ansiBlock([['r', '█▓▒░ ⚠ ALERTA DE SEGURIDAD ⚠ ░▒▓█'], ['y', '▶ CANAL VIGILADO 24/7 · NO ESCRIBAS AQUÍ'], ['w', `▶ RESPUESTA: ${ACT[0]}`]]),
      c.text ? h('div.d', { html: md(fill(c.text)) }) : null,
      c.showInfo === false ? null : [
        field('🎯 ¿Para qué sirve?', '🤖 **Caza bots de raid** y programas de spam\n🔓 **Detecta cuentas robadas** antes de que hagan daño\n⚡ **Actúa sola**, al instante y sin descanso'),
        field('🚨 Aviso importante', `❌ **No escribas nada:** ni mensajes, ni emojis, ni comandos\n🧪 **No hagas pruebas:** todo se trata como un ataque\n🔨 **Sanción:** escribir aquí supone ${ACT[1]}`),
        h('div.dc-fields', h('div', h('b', '📡 Sensor'), h('code', '🟢 ACTIVO')), h('div', h('b', '⏱️ Vigilancia'), h('code', '24/7')), h('div', h('b', '⚡ Respuesta'), h('code', ACT[0]))),
      ],
      img,
      h('div.f', '🛡️ ASTRIX Security · Canal trampa activo')));
    const ch = (G.channels || []).find((x) => x.id === c.channel);
    return [
      h('div.ld-where', `# ${ch ? ch.name : '🍯・𝗛𝗢𝗡𝗘𝗬𝗣𝗢𝗧'}`), warn,
      c.dmUser ? h('div.ld-where.sep', '✉️ Privado a quien cae en la trampa') : null,
      c.dmUser ? msg(botLook(), h('div.dc-embed', { style: 'border-left-color:#ED4245' },
        c.dmTitle ? h('div.t', { html: md(fill(c.dmTitle)) }) : null,
        h('div.d', { html: md(fill(c.dmText) || 'Has escrito en el canal trampa.') }),
        c.dmAnimation !== false ? h('img.img', { src: ANIM.src, alt: 'Animación de ASTRIX' }) : null)) : null,
    ].filter(Boolean);
  }

  /** Vista previa del diseño moderno (contenedor de Discord con barra de color e imagen grande). */
  function modernPreview(c) {
    const G = state.guild;
    const color = c.panelColor || '#5865F2';
    const lines = (t) => String(t || '').replace(/\{max\}/g, c.maxOpenPerUser ?? 2).split('\n').map((l) => l.trim()).filter(Boolean);
    const cats = Array.isArray(c.categories) ? c.categories : [];
    const imgBox = () => {
      if (c.panelImage && /^https?:\/\//.test(c.panelImage)) {
        const im = h('img.dc-media', { src: c.panelImage, alt: '' });
        im.addEventListener('error', () => im.replaceWith(h('div.card-ph.dc-media', { html: '🖼️ No se puede cargar la imagen' })));
        return im;
      }
      if (!c.panelImageStyle || c.panelImageStyle === 'astrix') return h('img.dc-media.anim', { src: ANIM.src, alt: 'Animación de ASTRIX' });
      if (c.panelImageStyle !== 'clasico') {
        const qs = new URLSearchParams({ sub: c.panelImageSubtitle ?? '', bg: c.panelImageBackground || '', style: c.panelImageStyle, font: c.panelImageTitleStyle || 'cursiva', sil: c.panelImageSilhouette === false ? '0' : '1' });
        const im = h('img.dc-media', { src: `/api/guilds/${G.guild.id}/ticket-panel-image.png?${qs}`, alt: 'Imagen del panel de tickets' });
        im.addEventListener('error', () => im.replaceWith(h('div.card-ph.dc-media', { html: '🖼️ Imagen generada' })));
        return im;
      }
      return h('div.card-ph.dc-media', { html: `🖼️ Imagen generada<small>${md(c.panelTitle || '')}</small>` });
    };
    const top = c.panelImagePosition === 'top';
    const controls = c.panelStyle === 'buttons'
      ? h('div.dc-buttons', cats.map((x) => h('span.dc-button.grey', `${x.emoji || ''} ${x.name}`)))
      : h('div.dc-select', h('span', c.panelPlaceholder || 'Selecciona el tipo de ticket…'), h('span', '⌄'));
    return h('div.dc-box', { style: `border-left-color:${color}` },
      top ? imgBox() : null,
      h('div.dc-head',
        h('div', h('div.dc-h2', { html: md(c.panelTitle || '') }), c.panelDescription ? h('div.d', { html: md(c.panelDescription) }) : null),
        imgOr(G.guild.icon || state.me.bot.avatar, '🏰', 'img.thumb')),
      cats.length ? h('hr.dc-sep') : null,
      cats.length ? h('div.d', h('b', '📂 Categorías'), cats.map((x) => h('div', { html: md(`${x.emoji || '🎫'} **${x.name}**${x.description ? ` · ${x.description}` : ''}`) }))) : null,
      lines(c.panelRules).length ? h('div.dc-quote', lines(c.panelRules).map((l) => h('div', { html: md(l) }))) : null,
      lines(c.panelNotes).length ? h('div.dc-notes', lines(c.panelNotes).map((l) => h('div', { html: md(l) }))) : null,
      cats.length ? h('hr.dc-sep') : null,
      cats.length ? controls : null,
      top ? null : imgBox());
  }

  function renderPreview(box, mod, c) {
    const G = state.guild;
    const p = mod.preview;
    // Perfil del bot en este servidor: tarjeta de perfil como la de Discord
    if (p.profile) {
      const look = botLook(c);
      const banner = /^https?:\/\//.test(c.bannerImage || '') ? h('div.pf-banner', { style: `background-image:url("${c.bannerImage.replace(/"/g, '%22')}")` }) : h('div.pf-banner.plain');
      box.replaceChildren(h('div.pf-card',
        banner,
        h('div.pf-av', imgOr(look.avatar, '🤖')),
        h('div.pf-body',
          h('div.pf-name', look.name, h('span.dc-tag', 'APP')),
          h('div.pf-user', state.me.bot.name),
          h('div.pf-sep'),
          h('div.pf-h', 'Acerca de mí'),
          h('div.pf-bio', { html: md(String(c.bio || '').trim() || 'Descripción normal del bot (la de todos los servidores).') }),
          h('div.pf-note', `Así se ve en ${G.guild.name}. En los demás servidores el bot sigue igual.`))));
      return;
    }
    // Notas de oposiciones: la tarjeta de quien ha aprobado, con quien está mirando de ejemplo
    if (p.exams) {
      const ex = c.exams?.[0] || { name: 'Oposición', max: 10, pass: 5 };
      const pic = c.image === false ? null : h('img.img', { src: `/api/guilds/${G.guild.id}/exam-image.png?${new URLSearchParams({ grade: c.showGrade === false ? '0' : '1', bg: c.cardBackground || '' })}`, alt: 'Imagen de la nota' });
      pic?.addEventListener('error', () => pic.remove());
      box.replaceChildren(h('div.dc-msg', imgOr(botLook().avatar, '🤖'), h('div', { style: 'min-width:0;flex:1' },
        h('div', h('span.dc-name', botLook().name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 20:00')),
        c.mention === false ? null : h('div', { html: md('{user}') }),
        h('div.dc-embed', { style: 'border-left-color:#22c55e' }, h('div.t', { translate: 'no' }, `✅ APTO · ${ex.name}`), h('div.d', { html: md(c.passText || '') }),
          c.showGrade === false ? null : h('div.d', { html: md(`**📝 Nota:** ${String(Math.round(ex.max * 8.5) / 10).replace('.', ',')} / ${ex.max}   **🎯 Para aprobar:** ${ex.pass}`) }), pic, h('div.f', 'Nota n.º 1')))));
      return;
    }
    // Avisos de voz: el mensaje como llegará, con quien está mirando de ejemplo y un canal de voz de verdad
    if (p.voice) {
      const off = new Set(c.ignoreChannels || []);
      const ch = G.channels.find((x) => ['voice', 'stage'].includes(x.kind) && !off.has(x.id));
      const name = ch?.name || 'Sala general';
      const other = G.channels.find((x) => ['voice', 'stage'].includes(x.kind) && x.id !== ch?.id)?.name || 'Patrulla 1';
      const who = state.me.user.globalName || state.me.user.username;
      const mention = (t) => h('span.mention', t);
      const message = (title, color, line, img) => h('div.dc-msg',
        imgOr(botLook().avatar, '🤖'),
        h('div', { style: 'min-width:0;flex:1' },
          h('div', h('span.dc-name', botLook().name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 20:00')),
          h('div.dc-embed', { style: `border-left-color:${color}` }, h('div.t', title), h('div.d', line), img, G.config.general.footerText ? h('div.f', G.config.general.footerText) : null)));
      const col = c.color || '#22C55E';
      const src = `/api/guilds/${G.guild.id}/voice-image.png?${new URLSearchParams({ color: col, channel: name })}`;
      const old = box.querySelector('img.voice-img');
      let im = null;
      if (c.image !== false) {
        // La misma imagen se reutiliza: así no parpadea al tocar otros ajustes
        im = old?.getAttribute('src') === src ? old : h('img.img.voice-img', { src, alt: 'Imagen del aviso' });
        im.onerror = () => im.remove();
      }
      const out = [];
      if (c.joins !== false) out.push(message('🔊 Entrada en voz', col, ['🟢 ', mention(`@${who}`), ' (', h('b', who), ') ', h('span', 'ha entrado en'), ' ', mention(`🔊 ${name}`), ' · 👥 3'], im));
      if (c.moves !== false) out.push(message('🔀 Cambio de canal de voz', col, ['🔀 ', mention(`@${who}`), ' (', h('b', who), ') ', h('span', 'ha pasado de'), ' ', mention(`🔊 ${name}`), ' a ', mention(`🔊 ${other}`), ' · 👥 2'], out.length ? null : im));
      if (c.leaves) out.push(message('🔇 Salida de voz', '#EF4444', ['🔴 ', mention(`@${who}`), ' (', h('b', who), ') ', h('span', 'ha salido de'), ' ', mention(`🔊 ${name}`)], out.length ? null : im));
      if (!c.enabled || !out.length) box.replaceChildren(h('div.muted', { style: 'padding:14px' }, 'No se manda ningún aviso: activa el módulo y al menos un tipo de aviso.'));
      else box.replaceChildren(...out);
      return;
    }
    if (p.trap) { box.replaceChildren(...trapPreview(c)); return; }
    if (p.layout && c[p.layout] === 'modern') {
      box.replaceChildren(h('div.dc-msg',
        imgOr(botLook().avatar, '🤖'),
        h('div', { style: 'min-width:0;flex:1' },
          h('div', h('span.dc-name', botLook().name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 20:00')),
          modernPreview(c))));
      return;
    }
    const get = (k) => (k && k in c ? c[k] : null);
    const color = get(p.color) || G.config.general.embedColor || '#5865F2';
    const embed = h('div.dc-embed', { style: `border-left-color:${color}` });
    const title = get(p.title);
    if (title) embed.append(h('div.t', { html: md(title) }));
    let desc = get(p.description);
    // Verificación por preguntas con el texto por defecto: se publica el texto que explica la entrevista (igual que el bot)
    if (mod.key === 'verification' && c.captcha === 'questions' && desc === mod.fields.find((f) => f.key === 'description')?.default) {
      desc = `Para acceder a **{server}** tienes que pasar una pequeña entrevista.\n\n**1.** Pulsa el botón **${c.buttonLabel || 'Verificarme'}**.\n**2.** Te llegarán unas preguntas por mensaje privado.\n**3.** El staff revisará tus respuestas y te avisaremos por privado.\n\n🔒 Solo el staff verá tus respuestas.`;
    }
    // Votación: como recién publicada, con los votos que pide ahora y el bloque de progreso que añade el bot
    if (p.autoImage === 'vote' && desc) {
      const need = Math.max(1, Number(c.voteRequired) || 10);
      const mins = Math.max(1, Number(c.voteDurationMinutes) || 60);
      const ends = mins % 60 === 0 ? `en ${mins / 60} ${mins === 60 ? 'hora' : 'horas'}` : `en ${mins} minutos`;
      desc = `${String(desc).replace(/\{required\}/g, need).replace(/\{votes\}/g, '0')}\n\n**Progreso de la votación**\n⬛⬛⬛⬛⬛⬛⬛⬛⬛⬛  **0/${need}** · 0 %\n⏳ Faltan **${need}** votos  ·  ⏰ Termina ${ends}`;
    }
    if (desc) embed.append(h('div.d', { html: md(String(desc).slice(0, 4096)) }));
    if (p.days) {
      const days = [['lunes', 'Lunes'], ['martes', 'Martes'], ['miercoles', 'Miércoles'], ['jueves', 'Jueves'], ['viernes', 'Viernes'], ['sabado', 'Sábado'], ['domingo', 'Domingo']];
      embed.append(h('div.days', days.map(([k, l]) => h('div', h('b', `📅 ${l}`), h('span', c[k] || 'Cerrado')))));
      if (c.notes) embed.append(h('div.d', { html: md(c.notes) }));
    }
    if (p.thumbnail && c[p.thumbnail]) embed.append(imgOr(G.guild.icon || state.me.bot.avatar, '🏰', 'img.thumb'));
    // Con la animación del logo la imagen va siempre debajo del mensaje (igual que el bot)
    const anim = p.card && c[p.card] !== 'embed' && c.cardStyle === 'astrix' && !get(p.image);
    const mode = p.card ? (anim ? 'anim' : c[p.card]) : null;
    const cardPh = () => h('div.card-ph', { html: `🖼️ Imagen generada<small>${md(c.cardTitle || '')}</small>` });
    if (anim) embed.append(h('img.img', { src: ANIM.src, alt: 'Animación de ASTRIX' }));
    if (mode && mode.includes('card') && !get(p.image)) embed.append(cardPh());
    // Formularios: la imagen que pone el bot encima de los botones
    if (p.banner && G.config.general.autoBanners !== false) embed.append(h('img.img', { src: `/banner/${p.banner}.jpg`, alt: '' }));
    const img = get(p.image);
    // Verificación sin imagen propia: la animación del logo o la imagen decorada, tal cual la genera el bot
    if (p.autoImage === 'verify' && !img && c.autoImage !== false && c.imageStyle !== 'decorada') {
      embed.append(h('img.img', { src: ANIM.src, alt: 'Animación de ASTRIX' }));
    } else if (p.autoImage === 'verify' && !img && c.autoImage !== false) {
      const qs = new URLSearchParams({ color: c.color || '', mode: c.captcha || 'image', logo: c.logoUrl || '', label: c.buttonLabel || '' });
      const im = h('img.img', { src: `/api/guilds/${G.guild.id}/verify-image.png?${qs}`, alt: 'Imagen de verificación' });
      im.addEventListener('error', () => im.remove());
      embed.append(im);
    }
    // Sanciones sin imagen propia: la animación del logo
    if (p.autoImage === 'sanctions' && !img && c.imageStyle !== 'aviso') embed.append(h('img.img', { src: ANIM.src, alt: 'Animación de ASTRIX' }));
    // Votación de apertura sin imagen propia: la imagen decorada que pone el bot
    if (p.autoImage === 'vote' && !img && c.voteAutoImage !== false) {
      const qs = new URLSearchParams({ color: c.voteColor || '', logo: c.voteLogoUrl || '', title: c.voteTitle || '', required: c.voteRequired || '', duration: c.voteDurationMinutes || '', auto: c.voteAutoOpen === false ? '0' : '1', style: c.voteCardStyle || 'foto', bg: c.voteCardBackground || '' });
      const im = h('img.img', { src: `/api/guilds/${G.guild.id}/vote-image.png?${qs}`, alt: 'Imagen de la votación' });
      im.addEventListener('error', () => im.remove());
      embed.append(im);
    }
    // Donaciones sin imagen propia: la imagen decorada que pone el bot
    if (p.autoImage === 'donations' && !img && c.autoImage !== false) {
      const qs = new URLSearchParams({ color: c.cardColor || '', xmas: c.christmas === false ? '0' : '1', font: c.titleStyle || 'cursiva', sub: c.cardSubtitle || '', perks: c.cardPerks || '', btn: c.cardButton || '', bg: c.cardBackground || '' });
      const im = h('img.img', { src: `/api/guilds/${G.guild.id}/donation-image.png?${qs}`, alt: 'Imagen de donaciones' });
      im.addEventListener('error', () => im.remove());
      embed.append(im);
    }
    // Cumpleaños: la imagen con globos, tarta y confeti que pone el bot
    if (p.autoImage === 'birthday' && c.card !== false) {
      const qs = new URLSearchParams({ color: c.color || '', title: c.cardTitle || '', age: c.showAge === false ? '0' : '1', bg: c.cardBackground || '' });
      const im = h('img.img', { src: `/api/guilds/${G.guild.id}/birthday-image.png?${qs}`, alt: 'Imagen de cumpleaños' });
      im.addEventListener('error', () => im.remove());
      embed.append(im);
    }
    if (img && /^https:\/\//.test(img) && (!mode || mode === 'embed')) {
      const im = h('img.img', { src: img, alt: '' });
      im.addEventListener('error', () => im.remove());
      embed.append(im);
    }
    embed.append(h('div.f', G.config.general.footerText || G.guild.name));

    const extras = [];
    const btns = [];
    if (p.button) {
      const label = (p.button in c ? c[p.button] : p.button).replace('{required}', c.voteRequired ?? '');
      if (label) btns.push(h('span.dc-button', label));
    }
    for (const [toggle, labelKey, emoji] of p.toggleButtons || []) if (c[toggle]) btns.push(h('span.dc-button.grey', `${emoji} ${c[labelKey] || ''}`));
    if (btns.length) extras.push(h('div.dc-buttons', btns));
    if (p.select && Array.isArray(c[p.select])) {
      const opts = c[p.select].filter((x) => x.open !== false);
      if (c.panelStyle === 'buttons') extras.push(h('div.dc-buttons', opts.map((x) => h('span.dc-button.grey', `${x.emoji || ''} ${x.name}`))));
      else {
        extras.push(h('div.dc-select', h('span', p.placeholder || 'Selecciona una categoría…'), h('span', '⌄')));
        extras.push(h('div.dc-options', opts.map((x) => h('div', `${x.emoji || ''} ${x.name}`, x.description ? h('small', x.description) : null))));
      }
    }
    box.replaceChildren(h('div.dc-msg',
      imgOr(botLook().avatar, '🤖'),
      h('div', { style: 'min-width:0;flex:1' },
        h('div', h('span.dc-name', botLook().name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 20:00')),
        mode === 'card' && !get(p.image) ? h('div', { style: 'max-width:520px;display:grid' }, cardPh()) : embed,
        extras)));
    // Bienvenida y verificación: debajo, el mensaje que llega por privado
    const asked = mod.key === 'verification' && c.captcha === 'questions';
    const priv = mod.key === 'welcome' ? c.dmEnabled && { title: c.dmTitle, text: c.dmMessage, color }
      : mod.key === 'verification' && (asked || c.dmVerified !== false) && { title: asked ? '✅ Solicitud aceptada' : c.dmTitle, text: asked ? c.acceptMessage : c.dmMessage, color: '#22C55E' };
    if (priv) {
      box.append(h('div.dc-split', c.enabled === false ? (mod.key === 'welcome' ? '✉️ Por privado · no se manda: la bienvenida está desactivada' : '✉️ Por privado · no se manda: la verificación está desactivada') : '✉️ Por privado'), h('div.dc-msg',
        imgOr(state.me.bot.avatar, '🤖'),
        h('div', { style: 'min-width:0;flex:1' },
          h('div', h('span.dc-name', state.me.bot.name), h('span.dc-tag', 'APP'), h('span.dc-time', 'hoy a las 20:00')),
          h('div.dc-embed', { style: `border-left-color:${priv.color}` },
            priv.title ? h('div.t', { html: md(priv.title) }) : null,
            h('div.d', { html: md(priv.text || '') }),
            c.dmAnimation !== false ? h('img.img', { src: ANIM.src, alt: 'Animación de ASTRIX' }) : null,
            G.config.general.footerText ? h('div.f', G.config.general.footerText) : null),
          h('div.dc-buttons', h('span.dc-button.grey', '🏠 Ir al servidor')))));
    }
  }

  // ───────────────────────── Páginas de datos ─────────────────────────
  const user = (users, id) => {
    if (!id) return h('span.muted', '—');
    const u = users[id] || { id, name: id };
    return h('div.urow', imgOr(u.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png', (u.name || '?')[0], 'img'), h('div', u.name, h('small', u.tag ? `@${u.tag}` : id)));
  };
  const badge = (text, kind = '') => h(`span.badge${kind ? `.${kind}` : ''}`, text);
  const STATUS_KIND = { pendiente: 'warn', aprobada: 'ok', aceptada: 'info', proceso: 'info', completada: 'ok', rechazada: 'bad', denegada: 'bad', activa: 'ok', finalizada: '', valido: 'ok', retirado: 'bad', suspendido: 'warn', caducado: 'warn' };
  const STATUS_TEXT = { pendiente: 'Pendiente', aprobada: 'Aprobada', aceptada: 'Aceptada', proceso: 'En proceso', completada: 'Completada', rechazada: 'Rechazada', denegada: 'Denegada', finalizada: 'Finalizada', valido: 'Válido', retirado: 'Retirado', suspendido: 'Suspendido', caducado: 'Caducado' };
  const status = (s) => badge(STATUS_TEXT[s] || s, STATUS_KIND[s] || '');
  const isoEs = (d) => (d ? d.split('-').reverse().join('/') : '—');

  const DATASETS = {
    sanctions: {
      title: 'Historial de sanciones', icon: '📋', search: ['user_id', 'type_name', 'reason'],
      columns: [
        ['ID', (r) => `#${r.id}`],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Tipo', (r) => h('div', r.type_name, h('div', { style: 'margin-top:4px' }, badge(r.category === 'administrativa' ? 'Administrativa' : 'Normal', r.category === 'administrativa' ? 'warn' : '')))],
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
      toolbar: (reload) => h('button.btn.danger', {
        onclick: () => {
          const id = h('input.input', { placeholder: 'ID de Discord del usuario', maxlength: 21, inputmode: 'numeric' });
          const reason = h('textarea.input', { placeholder: 'Motivo', maxlength: 500, style: 'min-height:90px' });
          modal('Añadir a la blacklist', [h('div.field', h('label', 'ID de usuario'), id, h('div.help', 'Ajustes de Discord → Avanzado → Modo desarrollador. Luego mantén pulsado el usuario → Copiar ID.')), h('div.field', h('label', 'Motivo'), reason)],
            { okText: 'Añadir', danger: true, onOk: async () => { await act('blacklist-add', { userId: id.value.trim(), reason: reason.value }); reload(); } });
        },
      }, '＋ Añadir a la blacklist'),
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
        ['Nº', (r) => h('b.mono', `#${String(r.number).padStart(4, '0')}`)],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Categoría', (r) => { const c = state.guild.config.tickets.categories.find((x) => x.key === r.category); return c ? `${c.emoji} ${c.name}` : r.category; }],
        ['Prioridad', (r) => { const p = state.guild.priorities.find((x) => x.value === r.priority); return p ? `${p.emoji} ${p.label}` : r.priority; }],
        ['Reclamado', (r, u) => user(u, r.claimed_by)],
        ['Abierto', (r) => fmtDate(r.created_at)],
        ['Estado', (r) => (r.status === 'open' ? badge('Abierto', 'ok') : h('div', badge('Cerrado'), r.close_reason ? h('div.muted', { style: 'font-size:12px;margin-top:4px' }, r.close_reason) : null))],
      ],
    },
    documents: {
      title: 'Documentos', icon: '🪪', search: ['user_id', 'number', 'type'],
      columns: [
        ['Tipo', (r) => ({ dni: '🪪 DNI', carnet: '🚗 Carnet', armas: '🔫 Lic. armas' })[r.type] || r.type],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Número', (r) => h('span.mono', r.number)],
        ['Titular', (r) => [r.data.nombre, r.data.apellidos].filter(Boolean).join(' ') || '—'],
        ['Detalles', (r) => (r.type === 'carnet' ? `${(r.data.categorias || []).join(', ')} · ${r.data.puntos ?? '—'} pts` : r.type === 'armas' ? (r.data.tipo || '') : r.data.nacimiento ? `Nac. ${isoEs(r.data.nacimiento)}` : '')],
        ['Estado', (r) => status(r.status)],
        ['Expedido', (r) => fmtDate(r.created_at)],
        ['', (r, u, reload) => h('button.btn.small.danger', {
          onclick: () => modal('Eliminar documento', h('p', `Se eliminará el ${r.type.toUpperCase()} ${r.number}. No se puede deshacer.`), { okText: 'Eliminar', danger: true, onOk: async () => { await act('document-delete', { userId: r.user_id, type: r.type }); reload(); } }),
        }, 'Eliminar')],
      ],
    },
    economy: {
      title: 'Economía', icon: '💰', search: ['user_id'],
      columns: [
        ['#', (r, u, rl, i) => h('b', i + 1)],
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
      before: (data) => h('div.card', { style: 'margin-bottom:16px' }, h('div.card-head', tile('🏆', 'Staff', 'sm'), h('div.grow', h('h3', 'Ranking del staff'))), data.ranking.length ? h('div.table-wrap', h('table', h('thead', h('tr', h('th', '#'), h('th', 'Staff'), h('th', 'Media'), h('th', 'Valoraciones'))),
        h('tbody', data.ranking.map((r, i) => h('tr', h('td', { 'data-label': '#' }, h('b', i + 1)), h('td', { 'data-label': 'Staff' }, user(data.users, r.staff_id)), h('td', { 'data-label': 'Media' }, h('span', { style: 'color:#facc15' }, `${'★'.repeat(Math.round(r.avg))}${'☆'.repeat(5 - Math.round(r.avg))}`), ` ${Number(r.avg).toFixed(2)}`), h('td', { 'data-label': 'Valoraciones' }, r.count)))))) : h('p.muted', 'Aún no hay valoraciones.')),
      columns: [
        ['Staff', (r, u) => user(u, r.staff_id)],
        ['Estrellas', (r) => h('span', { style: 'color:#facc15;letter-spacing:1px' }, '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars))],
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
        ['Desde', (r) => isoEs(r.start_date)],
        ['Hasta', (r) => isoEs(r.end_date)],
        ['Motivo', (r) => h('div', { style: 'max-width:320px' }, r.reason)],
        ['Estado', (r) => status(r.status)],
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
      title: 'Accesorios y texturas', icon: '🎨', search: ['user_id', 'type', 'status'],
      columns: [
        ['ID', (r) => `#${r.id}`],
        ['Tipo', (r) => (r.type === 'textura' ? '🎨 Textura' : '👓 Accesorio')],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Detalles', (r) => h('div', { style: 'max-width:360px;font-size:12.5px' }, Object.entries(r.data).filter(([, v]) => v).map(([k, v]) => h('div', h('b', `${k}: `), String(v).slice(0, 140))))],
        ['Estado', (r) => status(r.status)],
        ['Fecha', (r) => fmtDate(r.created_at)],
      ],
    },
    forms: {
      title: 'Respuestas de formularios', icon: '📝', search: ['user_id', 'form_name', 'status', 'number'],
      columns: [
        ['ID', (r) => `#${r.number}`],
        ['Formulario', (r) => h('b', { translate: 'no' }, `${r.form_emoji || '📝'} ${r.form_name}`)],
        ['Usuario', (r, u) => user(u, r.user_id)],
        ['Estado', (r) => status(r.status)],
        ['Revisado por', (r, u) => user(u, r.reviewed_by)],
        ['Fecha', (r) => fmtDate(r.created_at)],
        ['', (r) => h('button.btn.small', { onclick: () => modal(`${r.form_name} #${r.number}`, h('div.form-answers', { translate: 'no' },
          r.answers.map((x) => h('div', h('b', x.q), h('p', x.a || '—'))), r.review_note ? h('div', h('b', 'Mensaje del equipo'), h('p', r.review_note)) : null), { okText: 'Cerrar', info: true }) }, 'Ver')],
      ],
    },
    exams: {
      title: 'Notas publicadas', icon: '🎓', search: ['user_id', 'user_name', 'exam_name', 'call', 'number'],
      toolbar: () => h('button.btn.primary', { type: 'button', onclick: () => go(`#/g/${state.guild.guild.id}/exams`) }, '🎓 Poner notas'),
      columns: [
        ['ID', (r) => `#${r.number}`],
        ['Persona', (r, u) => (u[r.user_id]?.name ? user(u, r.user_id) : h('span', { translate: 'no' }, r.user_name))],
        ['Oposición', (r) => h('div', h('b', { translate: 'no' }, r.exam_name), r.call ? h('div.muted', { translate: 'no' }, r.call) : null)],
        ['Resultado', (r) => h('div', h('b', { translate: 'no' }, `${String(r.grade).replace('.', ',')} / ${r.max} `), badge(r.passed ? 'APTO' : 'NO APTO', r.passed ? 'ok' : 'bad'))],
        ['Evalúa', (r, u) => user(u, r.by_id)],
        ['Fecha', (r) => fmtDate(r.created_at)],
        ['', (r, u, load) => h('div.row', h('button.btn.small', { type: 'button', onclick: () => fixExam(r, load) }, 'Corregir'),
          h('button.btn.small.danger', { type: 'button', onclick: async () => {
            if (!(await modal('¿Anular esta nota?', h('p', 'Se borra, desaparece del canal y, si había aprobado, se le quita el rol.'), { okText: 'Anular', danger: true }))) return;
            await examAct('delete-exam', { number: r.number }).then(load, (e) => toast(e.message, 'error'));
          } }, 'Anular'))],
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
        ['Estado', (r) => status(r.status)],
        ['Revisado por', (r, u) => user(u, r.reviewed_by)],
        ['Fecha', (r) => fmtDate(r.created_at)],
      ],
    },
  };

  async function act(action, body) {
    try {
      const r = await api('POST', `/guilds/${state.guild.guild.id}/actions/${action}`, body);
      toast(r.message || 'Hecho');
      return r;
    } catch (err) {
      // Falta de permisos: se abre el diagnóstico con lo que ha dicho Discord
      if (err.data?.access) accessDiagnosis(err.data.access, err.message);
      throw err;
    }
  }

  /** Como `act`, y si algo no ha salido del todo (rol, privado…) lo enseña. */
  async function examAct(action, body) {
    const r = await act(action, body);
    if (r.warnings?.length) await modal('Hecho, pero…', h('ul', r.warnings.map((w) => h('li', w))), { okText: 'Vale', info: true });
    return r;
  }
  async function fixExam(r, load) {
    const grade = h('input.input', { type: 'text', inputmode: 'decimal', maxlength: 8, value: String(r.grade).replace('.', ','), 'aria-label': 'Nota' });
    const note = h('textarea.input', { rows: 3, maxlength: 600, 'aria-label': 'Comentario' }, r.comment || '');
    let done = null;
    const ok = await modal(`Corregir la nota #${r.number}`, h('div', h('div.field', h('label', `Nota (sobre ${r.max}, se aprueba con ${r.pass})`), grade), h('div.field', h('label', 'Comentario (opcional)'), note),
      h('div.help', 'El mensaje del canal se cambia solo y a la persona le llega la nota corregida.')), { okText: 'Guardar', onOk: async () => { done = await act('fix-exam', { number: r.number, grade: grade.value, comment: note.value }); } });
    if (!ok) return;
    await load();
    if (done.warnings?.length) await modal('Hecho, pero…', h('ul', done.warnings.map((w) => h('li', w))), { okText: 'Vale', info: true });
  }

  async function renderData(main, key) {
    const def = DATASETS[key];
    if (!def) return renderOverview(main);
    const body = h('div', h('div.skeleton', { style: 'min-height:240px' }));
    const search = h('input.input', { type: 'search', placeholder: 'Buscar…' });
    const count = h('span.muted');
    let data = null;
    const draw = () => {
      if (!data) return;
      const q = search.value.trim().toLowerCase();
      const rows = q ? data.rows.filter((r) => def.search.some((k) => String(r[k] ?? '').toLowerCase().includes(q)) || (data.users[r.user_id]?.name || '').toLowerCase().includes(q)) : data.rows;
      count.textContent = `${rows.length} registro${rows.length === 1 ? '' : 's'}`;
      const table = rows.length
        ? h('div.table-wrap', h('table', h('thead', h('tr', def.columns.map(([t]) => h('th', t)))), h('tbody', rows.map((r, i) => h('tr', def.columns.map(([t, fn]) => h('td', { 'data-label': t }, fn(r, data.users, load, i))))))))
        : h('div.card.empty-state', h('div.empty-ring', h('i.hero-ring'), window.AstrixIcon(`d-${key}`)), h('p', q ? 'No hay resultados para esa búsqueda.' : 'Todavía no hay registros.'));
      body.replaceChildren(def.before ? def.before(data) : '', table);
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
    append(main, [
      crumbs('Registros', def.title),
      heroBox(def.key || `d-${key}`, def.title, 'Registros que guarda el bot en este servidor.'),
      h('div.toolbar', h('div.search', search), count, h('div', { style: 'flex:1' }), def.toolbar ? def.toolbar(load) : null, h('button.btn', { onclick: (e) => busy(e.currentTarget, load) }, '↻ Recargar')),
      body,
    ]);
    return load();
  }


  // ───────── Efectos: cascada, luz que sigue al ratón, onda al pulsar, cifras que cuentan y aparición al hacer scroll ─────────
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STAGGER = '.mods, .stats, .guilds, .hq-def, .tm-list, .hq-log ul';
  const SPOT = '.mod-card, .guild-card, .x-card, .ls-card, .stat';
  const reveal = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }) : null;
  function countUp(el) {
    const raw = el.textContent.trim();
    const m = /^(\d{1,3}(?:[.,\s]\d{3})*|\d+)$/.exec(raw);
    if (!m || calm || el.dataset.counted) return;
    const target = Number(raw.replace(/[.,\s]/g, ''));
    if (!target || target > 1e7) return;
    el.dataset.counted = '1';
    const t0 = performance.now();
    const dur = Math.min(1100, 450 + target * 6);
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const v = Math.round(target * (1 - (1 - k) ** 3));
      el.textContent = fmtNum(v);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function enhance(root) {
    if (!(root instanceof Element)) return;
    const pick = (sel) => [...(root.matches(sel) ? [root] : []), ...root.querySelectorAll(sel)];
    for (const list of pick(STAGGER)) [...list.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 14)));
    for (const card of pick(SPOT)) {
      if (card.querySelector(':scope > .fx-light')) continue;
      card.classList.add('fx-spot');
      card.prepend(h('span.fx-light'));
    }
    for (const n of pick('.stat .n')) countUp(n);
    if (reveal) for (const el of pick('.x-head, .x-card, .x-shot, .x-mock, .x-inc, .x-split > div:not([class]), .ls-card, .x-foot > *')) {
      if (el.classList.contains('reveal') || (el.closest('.x-foot') && el.matches('.x-word'))) continue;
      el.classList.add('reveal');
      reveal.observe(el);
    }
  }
  new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) enhance(n); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.fx-spot');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest?.('.btn');
    if (!btn || calm || btn.disabled) return;
    const r = btn.getBoundingClientRect();
    const dot = h('span.fx-ripple', { style: `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px` });
    btn.append(dot);
    setTimeout(() => dot.remove(), 650);
  });

  humanCheck().then(async () => {
    if (resume()) return;
    await route();
    if (!document.querySelector('.loader')) showNews(); // con «Entrando…» la página está a punto de irse a Discord
  });
})();
