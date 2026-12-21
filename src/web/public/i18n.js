/* ASTRIX · idioma del panel (español / inglés)
 * El panel se escribe en español. Si se elige inglés, este archivo traduce lo que se ve en pantalla
 * (textos, placeholders y títulos) con el diccionario /i18n/en.json, y lo vuelve a poner en español al cambiar.
 * No toca lo que escribe la gente ni las vistas previas de Discord (ahí el bot habla en español). */
(() => {
  'use strict';
  const KEY = 'astrix:lang';
  const me = document.currentScript;
  const ver = (me && new URL(me.src, location.href).searchParams.get('v')) || '0';
  const pick = () => {
    const saved = localStorage.getItem(KEY);
    if (saved === 'es' || saved === 'en') return saved;
    return /^es\b/i.test(navigator.language || 'es') ? 'es' : 'en';
  };
  let lang = pick();
  let exact = null;   // { 'texto en español': 'english text' }
  let patterns = [];  // [{ re, en }] para textos con partes variables ({0}, {1}…)
  let bare = null;    // los mismos textos sin el emoji del principio (el panel a veces pinta el emoji aparte)
  let loading = null;
  const ATTRS = ['placeholder', 'title', 'aria-label'];
  // Lo que no se traduce: lo que escribe la gente, código y vistas previas de mensajes de Discord
  const SKIP = 'code, pre, script, style, [translate="no"], .dc, .dc-ansi';
  const shown = new WeakMap(); // nodo de texto → { es, en }
  const shownAttr = new WeakMap(); // elemento → { attr: { es, en } }

  const PREFIX = /^([^\p{L}\p{N}«"'(¿¡@/{]*)([\s\S]*)$/u;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function build(dict) {
    exact = Object.create(null);
    bare = Object.create(null);
    patterns = [];
    for (const [es, en] of Object.entries(dict)) {
      if (!/\{\d+\}/.test(es)) {
        exact[es] = en;
        const a = PREFIX.exec(es);
        const b = PREFIX.exec(en);
        if (a[1] && b[1] && a[1].trim() === b[1].trim() && a[2] && !(a[2] in bare)) bare[a[2]] = b[2];
        continue;
      }
      const order = [];
      const src = es.split(/(\{\d+\})/).map((p) => {
        const m = /^\{(\d+)\}$/.exec(p);
        if (!m) return esc(p);
        order.push(Number(m[1]));
        return '([\\s\\S]+?)';
      }).join('');
      const fixed = es.replace(/\{\d+\}/g, '').replace(/\s+/g, '');
      if (fixed.length < 3) continue; // «{0}» solo, o casi: no se puede saber si es texto del panel
      patterns.push({ re: new RegExp(`^${src}$`), order, en, weight: fixed.length });
    }
    patterns.sort((a, b) => b.weight - a.weight);
  }
  function tr(text) {
    if (!exact) return null;
    const t = text.trim();
    if (!t || !/[a-záéíóúñü]/i.test(t)) return null;
    let out = exact[t];
    if (out === undefined) {
      for (const p of patterns) {
        const m = p.re.exec(t);
        if (!m) continue;
        const vals = {};
        p.order.forEach((n, i) => { vals[n] = tr(m[i + 1]) ?? m[i + 1]; });
        out = p.en.replace(/\{(\d+)\}/g, (_, n) => vals[n] ?? '');
        break;
      }
    }
    if (out === undefined) {
      // «▶ 📢 Crear el canal…» o «Panel y diseño» (con el emoji pintado aparte)
      const [, pre, rest] = PREFIX.exec(t);
      if (rest && rest !== t) {
        const r = bare[rest] ?? tr(rest);
        if (r != null) out = pre + r.trim();
      } else if (bare[t] !== undefined) out = bare[t];
    }
    if (out === undefined) return null;
    const lead = text.match(/^\s*/)[0];
    const tail = text.match(/\s*$/)[0];
    return lead + out + tail;
  }
  const skipped = (el) => !el || (el.closest && el.closest(SKIP));

  function doText(node) {
    const prev = shown.get(node);
    if (prev && node.nodeValue === prev.en) return; // ya traducido
    if (skipped(node.parentElement)) return;
    const es = node.nodeValue;
    const en = tr(es);
    if (en === null || en === es) { shown.delete(node); return; }
    shown.set(node, { es, en });
    node.nodeValue = en;
  }
  function doAttrs(el) {
    if (skipped(el)) return;
    let rec = shownAttr.get(el);
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      if (rec && rec[a] && rec[a].en === v) continue;
      const en = tr(v);
      if (en === null || en === v) continue;
      if (!rec) { rec = {}; shownAttr.set(el, rec); }
      rec[a] = { es: v, en };
      el.setAttribute(a, en);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) { if (skipped(root)) return; doAttrs(root); }
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (n.nodeType === 3) doText(n); else doAttrs(n);
    }
  }
  const obs = new MutationObserver((list) => {
    if (lang !== 'en' || !exact) return;
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttrs(m.target);
      else m.addedNodes.forEach(walk);
    }
  });
  function startObs() {
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  // Vuelve a poner el español en lo que se tradujo
  function restore() {
    const tw = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = tw.currentNode; n; n = tw.nextNode()) {
      if (n.nodeType === 3) {
        const r = shown.get(n);
        if (r && n.nodeValue === r.en) n.nodeValue = r.es;
        shown.delete(n);
      } else {
        const rec = shownAttr.get(n);
        if (!rec) continue;
        for (const [a, r] of Object.entries(rec)) if (n.getAttribute(a) === r.en) n.setAttribute(a, r.es);
        shownAttr.delete(n);
      }
    }
  }
  const TITLE_ES = document.title;
  function applyAll() {
    document.documentElement.lang = lang;
    if (lang === 'en' && exact) {
      document.title = tr(TITLE_ES)?.trim() || 'ASTRIX · Bot dashboard';
      walk(document.documentElement);
    } else document.title = TITLE_ES;
    document.querySelectorAll('[data-lang-btn]').forEach((b) => b.classList.toggle('on', b.dataset.langBtn === lang));
  }
  function load() {
    if (exact) return Promise.resolve();
    if (!loading) {
      loading = fetch(`/i18n/en.json?v=${ver}`).then((r) => (r.ok ? r.json() : {})).then(build).catch(() => build({}));
    }
    return loading;
  }
  function reveal() { document.documentElement.classList.remove('i18n-wait'); }

  async function set(next) {
    if (next !== 'es' && next !== 'en') return;
    lang = next;
    try { localStorage.setItem(KEY, next); } catch { /* modo privado */ }
    if (next === 'en') { await load(); if (lang === 'en') applyAll(); } else { restore(); applyAll(); }
    window.dispatchEvent(new CustomEvent('astrix:lang', { detail: next }));
  }

  window.astrixI18n = {
    get lang() { return lang; },
    set,
    t: (s) => (lang === 'en' ? (tr(s)?.trim() ?? s) : s),
    /** Botones ES | EN (los pinta app.js en la barra de arriba y en la portada) */
    switcher(extraClass) {
      const box = document.createElement('div');
      box.className = `lang-switch${extraClass ? ` ${extraClass}` : ''}`;
      box.setAttribute('translate', 'no');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', 'Idioma / Language');
      for (const [code, label, name] of [['es', 'ES', 'Español'], ['en', 'EN', 'English']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.title = name;
        b.dataset.langBtn = code;
        if (code === lang) b.classList.add('on');
        b.addEventListener('click', () => set(code));
        box.append(b);
      }
      return box;
    },
  };

  startObs();
  if (lang === 'en') {
    document.documentElement.lang = 'en';
    document.documentElement.classList.add('i18n-wait');
    const failSafe = setTimeout(reveal, 2000);
    load().then(() => { applyAll(); clearTimeout(failSafe); reveal(); });
  }
})();
