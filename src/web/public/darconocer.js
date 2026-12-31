// «Dar a conocer» (solo la cuenta creadora): archivos, textos, sitios donde publicar el bot, buscadores y perfil en Discord.
(() => {
  'use strict';
  window.AstrixPromo = async function promo(main, ctx) {
    const { h, api, toast, busy, tile, heroBox, crumbs, fmtDate, fmtNum } = ctx;
    const P = '/creator/promo';
    main.append(crumbs('Configuración', 'Dar a conocer'));
    const root = h('div.mando.pr', h('div.loader', h('div.spinner'), 'Cargando…'));
    main.append(root);
    let d;
    try { d = await api('GET', P); } catch (e) { root.replaceChildren(h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div', e.message))); return; }
    if (!root.isConnected) return;

    const copy = async (text) => {
      try { await navigator.clipboard.writeText(text); toast('Copiado', 'ok'); } catch { toast('El navegador no ha dejado copiar. Selecciona el texto y cópialo a mano.', 'err'); }
    };
    const head = (ic, group, title, sub) => h('div.card-head', tile(ic, group), h('div.grow', h('h3', title), sub ? h('p', sub) : null));
    const card = (id, ...kids) => h('section.card', { id }, kids);
    const run = (btn, fn, done) => busy(btn, async () => { try { d = await fn(); draw(); toast(done, 'ok'); } catch (e) { toast(e.message, 'err'); } });
    const size = (b) => `${fmtNum(b / 1048576 >= 1 ? Math.round(b / 104857.6) / 10 : Math.round(b / 1024))} ${b / 1048576 >= 1 ? 'MB' : 'KB'}`;
    let lang = 'es';

    const files = () => card('pr-files', head('🎬', 'Eventos', 'Vídeo e imágenes', 'Listos para subir. Pulsa para descargar.'),
      h('div.pr-files', d.files.map((f) => {
        const src = `/promo/${f.file}`;
        return h('a.pr-file', { href: src, download: f.file },
          h('div.pr-thumb', f.file.endsWith('.mp4') ? h('video', { src: `${src}#t=0.6`, muted: '', playsinline: '', preload: 'metadata', 'aria-hidden': 'true' }) : h('img', { src, alt: '', loading: 'lazy' })),
          h('b', f.name), h('small', f.use), h('small.pr-size', { translate: 'no' }, size(f.size)));
      })));

    const TX = [['short', 'Frase corta'], ['medium', 'Mensaje para Discord y redes'], ['long', 'Texto largo para listas de bots'], ['video', 'Texto del vídeo'], ['tags', 'Etiquetas']];
    const words = () => {
      const box = h('div.pr-texts');
      const tabs = h('div.din-tabs', [['es', 'Español'], ['en', 'English']].map(([k, t]) => h(`button.btn.small${lang === k ? '.primary' : ''}`, { type: 'button', translate: 'no', 'aria-pressed': String(lang === k), onclick: () => { lang = k; body.replaceWith(body = words()); } }, t)));
      let body = box;
      box.append(tabs, ...TX.map(([k, t]) => h('div.pr-text', h('div.pr-th', h('b', t), h('button.btn.small', { type: 'button', onclick: () => copy(d.texts[lang][k]) }, 'Copiar')), h('pre', { translate: 'no', tabindex: '0' }, d.texts[lang][k]))));
      return box;
    };

    const lists = () => {
      const n = d.lists.filter((l) => d.done[l.id]).length;
      return card('pr-lists', head('🌍', 'Comunidad', 'Dónde publicarlo', 'Cada web pide que entres con tu cuenta de Discord. Pega los textos de arriba y marca las que ya tengas.'),
        h('p.pr-count', h('b', { translate: 'no' }, `${n}/${d.lists.length}`), h('span', 'hechas')),
        h('ul.pr-lists', d.lists.map((l) => h(`li${d.done[l.id] ? '.done' : ''}`,
          h('input', { type: 'checkbox', id: `pr-${l.id}`, checked: d.done[l.id] ? '' : null, onchange: (e) => run(e.currentTarget, () => api('POST', `${P}/mark`, { id: l.id, on: e.target.checked }), 'Guardado') }),
          h('label', { for: `pr-${l.id}` }, h('b', { translate: 'no' }, l.name), h('small', l.need)),
          h('a.btn.small', { href: l.url, target: '_blank', rel: 'noopener' }, 'Abrir')))),
        h('div.pr-links', h('p', 'Enlaces que te van a pedir'), [['invite', 'Para añadir el bot'], ['web', 'Web'], ['privacy', 'Privacidad'], ['terms', 'Condiciones']].map(([k, t]) => h('div.mw-row', h('span', t), h('code.mw-url', { translate: 'no' }, d.links[k]), h('button.btn.small', { type: 'button', 'aria-label': `Copiar: ${t}`, onclick: () => copy(d.links[k]) }, 'Copiar')))));
    };

    const google = () => {
      const g = h('input.input', { id: 'pr-google', value: d.google, placeholder: 'google1234567890abcdef.html', autocomplete: 'off', translate: 'no' });
      const c = h('input.input', { id: 'pr-contact', value: d.contact, placeholder: 'https://…', autocomplete: 'off', translate: 'no' });
      const x = d.indexnow;
      return card('pr-google-card', head('🔍', 'Roleplay', 'Salir en Google y otros buscadores', 'ASTRIX tiene páginas propias en español y en inglés para que lo encuentren.'),
        h('div.pr-state', h('span', h('b', { translate: 'no' }, fmtNum(d.pages.length)), h('small', 'páginas para buscadores')),
          h('span', h('b', !x ? 'Pendiente' : x.ok ? 'Avisados' : 'Se reintenta solo'), h('small', x?.at ? h('span', { translate: 'no' }, fmtDate(x.at)) : 'Bing, Yandex y otros'))),
        h('ol.pr-steps', [
          ['Abre ', h('a', { href: 'https://search.google.com/search-console', target: '_blank', rel: 'noopener', translate: 'no' }, 'Google Search Console')],
          ['Elige «Prefijo de la URL» y pega ', h('code', { translate: 'no' }, `${d.base}/`)],
          ['Elige «Archivo HTML» y copia aquí el nombre del archivo que te da'],
          ['Pulsa «Verificar» en Google y, en «Sitemaps», escribe ', h('code', { translate: 'no' }, 'sitemap.xml')],
        ].map((p) => h('li', h('span', p.map((k) => (typeof k === 'string' ? h('span', k) : k)))))),
        h('div.field', h('label', { for: 'pr-google' }, 'Archivo de Google'), g),
        h('div.field', h('label', { for: 'pr-contact' }, 'Enlace de contacto (opcional)'), c, h('div.help', 'Sale en las páginas de privacidad y condiciones. Si lo dejas vacío, pone que te escriban por Discord.')),
        h('button.btn.primary', { type: 'button', onclick: (e) => run(e.currentTarget, () => api('POST', `${P}/seo`, { google: g.value, contact: c.value }), 'Guardado') }, 'Guardar'));
    };

    const profile = () => {
      const a = d.app;
      const about = h('textarea.input', { id: 'pr-about', rows: 4, maxlength: 400, translate: 'no' }); about.value = a.about;
      const opt = (id, t) => { const i = h('input', { type: 'checkbox', id, checked: true }); return [i, h('label.pr-opt', { for: id }, i, h('span', t))]; };
      const [oa, la] = opt('pr-o1', 'Descripción'); const [ot, lt] = opt('pr-o2', 'Etiquetas'); const [ob, lb] = opt('pr-o3', 'Fondo');
      const face = (title, banner, text, tags) => h('div.pr-prof', h('small', title), h('div.pr-pb', { style: banner ? `background-image:url("${banner}")` : '' }), h('div.pr-pa', h('img', { src: '/brand-logo', alt: '' })), h('b', { translate: 'no' }, 'ASTRIX'), h('p', { translate: 'no' }, text), h('div.pr-tags', { translate: 'no' }, tags.map((t) => h('span', t))));
      const next = face('Después', '/promo/banner.jpg', a.about, a.tags);
      about.addEventListener('input', () => { next.querySelector('p').textContent = about.value; });
      return card('pr-profile', head('🤖', 'Staff', 'Perfil del bot en Discord', 'Lo que ve la gente al pulsar en ASTRIX. No cambia nada hasta que lo pulses.'),
        a.ok ? null : h('div.callout.warn', h('div', 'Discord no ha contestado y no se ve el perfil de ahora.')),
        h('div.pr-faces', a.ok ? face('Ahora', a.now.banner, a.now.about || '—', a.now.tags) : null, next),
        h('div.field', h('label', { for: 'pr-about' }, 'Descripción'), about),
        h('div.pr-opts', la, lt, lb),
        h('button.btn.primary', { type: 'button', onclick: (e) => run(e.currentTarget, () => api('POST', `${P}/app`, { about: oa.checked ? about.value : undefined, tags: ot.checked, banner: ob.checked }), 'Perfil cambiado en Discord') }, 'Poner en Discord'));
    };

    function draw() {
      if (!root.isConnected) return;
      const y = scrollY;
      root.replaceChildren(
        heroBox('promo', 'Dar a conocer', 'Todo preparado para que ASTRIX salga en más sitios: vídeo, imágenes, textos y dónde publicarlos.', []),
        files(), card('pr-words', head('📋', 'Soporte', 'Textos listos para copiar', 'Sin cifras infladas: todo lo que dicen lo hace el bot.'), words()), lists(), google(), profile());
      scrollTo(0, y);
    }
    draw();
  };
})();
