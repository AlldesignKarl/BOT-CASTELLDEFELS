/**
 * Páginas públicas de ASTRIX para buscadores y personas: en español e inglés, ya escritas en el HTML (la portada y el
 * panel los pinta app.js y un buscador casi no los lee). También robots.txt, sitemap.xml, llms.txt, el archivo de
 * verificación de Google y el aviso a los buscadores que usan IndexNow (Bing, Yandex, DuckDuckGo por medio de Bing…).
 * Son iguales para todo el mundo: Vercel las guarda en su red y no encienden la función en cada visita.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../database');
const brand = require('../brand');
const { PAGES, ART } = require('./seoPages');

const CFG = 'seo:cfg';
const SENT = 'seo:indexnow';
const e = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const base = () => require('../bot/utils/storedImages').publicBase({ always: true }) || '';
const pathOf = (p, lang) => (lang === 'en' ? `/en/${p.en.slug}` : `/${p.es.slug}`);

// ───────── La lista de comandos sale de los propios comandos: no hay que mantenerla a mano ─────────
const COMMANDS = {
  id: 'commands',
  es: { slug: 'comandos', menu: 'Comandos', title: 'Comandos de ASTRIX', desc: 'Todos los comandos de ASTRIX para Discord y para qué sirve cada uno.', h1: 'Comandos de ASTRIX', lead: 'Se escriben en Discord con «/». Casi todo se puede hacer también desde el panel web.', blocks: [] },
};
function commandRows() {
  const core = require('../bot/core');
  return core.commands.filter(core.isSlash).map((c) => c.data.toJSON()).sort((a, b) => a.name.localeCompare(b.name)).map((c) => {
    const subs = (c.options || []).flatMap((o) => (o.type === 1 ? [[o.name, o.description]] : o.type === 2 ? (o.options || []).map((s) => [`${o.name} ${s.name}`, s.description]) : []));
    return `<details><summary><code>/${e(c.name)}</code><span>${e(c.description)}</span></summary>${subs.length ? `<ul>${subs.map(([n, d]) => `<li><code>/${e(c.name)} ${e(n)}</code><span>${e(d)}</span></li>`).join('')}</ul>` : ''}</details>`;
  });
}
const ALL = [...PAGES, COMMANDS];

const T = {
  es: { add: 'Añadir a Discord', home: 'Ver ASTRIX', more: 'Más sobre ASTRIX', faq: 'Preguntas frecuentes', other: 'English', call: 'Protege tu servidor hoy', callSub: 'Gratis hasta 1.000 miembros. Se configura desde la web, sin comandos raros.', legal: 'ASTRIX es un bot independiente. No está afiliado a Discord, Roblox ni ER:LC.', contact: 'Para cualquier petición, escribe al creador de ASTRIX', by: 'por Discord', here: 'aquí', panel: 'Entrar' },
  en: { add: 'Add to Discord', home: 'See ASTRIX', more: 'More about ASTRIX', faq: 'Frequently asked questions', other: 'Español', call: 'Protect your server today', callSub: 'Free up to 1,000 members. Set it up from the web.', legal: 'ASTRIX is an independent bot. It is not affiliated with Discord, Roblox or ER:LC.', contact: 'For any request, write to the creator of ASTRIX', by: 'on Discord', here: 'here', panel: 'Log in' },
};

const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const appLd = (b, lang) => ({
  '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: brand.name, applicationCategory: 'SecurityApplication', operatingSystem: 'Discord', url: `${b}/`, image: `${b}/promo/portada.jpg`,
  description: lang === 'en' ? PAGES[0].en.desc : PAGES[0].es.desc, inLanguage: ['es', 'en'], author: { '@type': 'Person', name: brand.creator }, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
});

function image(p) {
  if (p.shot) return `/sec-banner/${p.shot}.jpg`;
  if (p.banner) return `/banner/${p.banner}.jpg`;
  return null;
}

function links(lang, skip) {
  return ALL.filter((p) => p[lang] && p.id !== skip && !p.legal).map((p) => `<a href="${pathOf(p, lang)}">${e(p[lang].menu)}</a>`).join('');
}
const legalLinks = (lang) => PAGES.filter((p) => p.legal).map((p) => `<a href="${pathOf(p, lang)}">${e(p[lang].menu)}</a>`).join('');

function render(p, lang, { version, contact }) {
  const d = p[lang]; const t = T[lang]; const b = base(); const url = `${b}${pathOf(p, lang)}`;
  const img = image(p); const share = `${b}/promo/portada.jpg`;
  const ask = `${t.contact} ${contact ? `<a href="${e(contact)}" rel="noopener nofollow">${t.here}</a>` : t.by}.`;
  const body = d.blocks.map((x) => `<section class="pg-block"><h2>${e(x.h)}</h2>${(x.p || []).map((s) => `<p>${e(s)}</p>`).join('')}${x.ul ? `<ul>${x.ul.map((s) => `<li>${e(s)}</li>`).join('')}</ul>` : ''}${x.ol ? `<ol>${x.ol.map((s) => `<li>${e(s)}</li>`).join('')}</ol>` : ''}${x.contact ? `<p>${ask}</p>` : ''}</section>`).join('');
  const faq = d.faq ? `<section class="pg-faq"><h2>${t.faq}</h2>${d.faq.map(([q, a]) => `<details><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join('')}</section>` : '';
  const alt = p.en && p.es ? `<link rel="alternate" hreflang="es" href="${b}${pathOf(p, 'es')}"><link rel="alternate" hreflang="en" href="${b}${pathOf(p, 'en')}"><link rel="alternate" hreflang="x-default" href="${b}${pathOf(p, 'en')}">` : '';
  const other = lang === 'es' ? 'en' : 'es';
  const data = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: brand.name, item: `${b}/` }, { '@type': 'ListItem', position: 2, name: d.h1, item: url }] }];
  if (!p.legal) data.push(appLd(b, lang));
  if (d.faq) data.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: d.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(d.title)} · ${brand.name}</title><meta name="description" content="${e(d.desc)}">
<link rel="canonical" href="${url}">${alt}
<meta name="theme-color" content="#050506"><meta name="color-scheme" content="dark">
<meta property="og:type" content="website"><meta property="og:site_name" content="${brand.name}"><meta property="og:url" content="${url}"><meta property="og:locale" content="${lang === 'es' ? 'es_ES' : 'en_US'}">
<meta property="og:title" content="${e(d.title)}"><meta property="og:description" content="${e(d.desc)}"><meta property="og:image" content="${share}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/brand-logo"><link rel="stylesheet" href="/paginas.css?v=${version}">${data.map(ld).join('')}</head>
<body${p.legal ? ' class="legal"' : ''}><div class="pg-bg" aria-hidden="true"></div>
<header class="pg-top"><a class="pg-brand" href="/inicio"><img src="/brand-logo" alt="" width="34" height="34">${brand.name}</a><span></span>${p[other] ? `<a class="pg-lang" href="${pathOf(p, other)}" hreflang="${other}" lang="${other}">${t.other}</a>` : ''}<a class="pg-btn" href="/login">${t.panel}</a></header>
<main><section class="pg-hero"><div><h1>${e(d.h1)}</h1><p>${e(d.lead)}</p>${p.legal ? '' : `<div class="pg-cta"><a class="pg-btn big" href="/invite">${t.add}</a><a class="pg-btn big dark" href="/inicio">${t.home}</a></div>`}</div>${p.legal ? '' : `<img class="pg-art" src="/art/${ART[p.id]}.webp" alt="" width="512" height="512">`}</section>
${img ? `<figure class="pg-shot"><img src="${img}" alt="${e(d.h1)}" width="1400" height="560" loading="lazy"></figure>` : ''}
<div class="pg-body">${p.id === 'commands' ? `<section class="pg-cmds">${commandRows().join('')}</section>` : body}${faq}</div>
${p.legal ? '' : `<section class="pg-call"><img src="/promo/escudo.webp" alt="" width="1600" height="900" loading="lazy"><div><h2>${t.call}</h2><p>${t.callSub}</p><a class="pg-btn big" href="/invite">${t.add}</a></div></section>`}
</main><footer class="pg-foot"><b>${t.more}</b><nav>${links(lang, p.id)}</nav><nav class="legal">${legalLinks(lang)}</nav><small>${t.legal}</small></footer></body></html>`;
}

// ───────── Ajustes del creador: archivo de Google y enlace de contacto ─────────
const settings = async () => (await db.kvGet(CFG).catch(() => null)) || {};
const GOOGLE = /^google[0-9a-f]{16}\.html$/;
async function save(body) {
  const cur = await settings();
  if ('google' in body) {
    const g = String(body.google || '').trim().split('/').pop();
    if (g && !GOOGLE.test(g)) throw new Error('Ese no es el archivo de Google. Se llama «google» seguido de letras y números, y termina en «.html».');
    cur.google = g;
  }
  if ('contact' in body) {
    const c = String(body.contact || '').trim();
    if (c && !/^https:\/\/[^\s"'<>]{4,300}$/.test(c)) throw new Error('El contacto tiene que ser un enlace que empiece por https://');
    cur.contact = c;
  }
  await db.kvSet(CFG, cur);
  return cur;
}

const key = () => crypto.createHash('sha256').update(`indexnow:${base()}`).digest('hex').slice(0, 32); // no es un secreto: se publica en /<clave>.txt
const urls = () => ['/', ...ALL.flatMap((p) => ['es', 'en'].filter((l) => p[l]).map((l) => pathOf(p, l)))];
const contents = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, 'seoPages.js'))).digest('hex').slice(0, 12);

/** Avisa a los buscadores una vez por versión de las páginas. La clave se comprueba en /<clave>.txt. */
let told = false;
async function announce({ fetchImpl = fetch, force = false } = {}) {
  const b = base();
  if (!b || (told && !force)) return null;
  told = true;
  const cur = await db.kvGet(SENT).catch(() => null);
  const mark = `${contents}:${b}`;
  if (!force && cur?.mark === mark && cur.ok) return cur;
  const out = { mark, at: Date.now(), ok: false, n: urls().length };
  try {
    const r = await fetchImpl('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(b).host, key: key(), keyLocation: `${b}/${key()}.txt`, urlList: urls().map((u) => b + u) }), signal: AbortSignal.timeout(8000) });
    out.status = r.status; out.ok = r.status === 200 || r.status === 202;
  } catch (err) { out.error = String(err?.name || 'error').slice(0, 40); }
  await db.kvSet(SENT, out).catch(() => {});
  return out;
}
const status = async () => ({ ...(await settings()), indexnow: await db.kvGet(SENT).catch(() => null), pages: urls(), base: base() });

/** Texto de la portada para quien la lee sin JavaScript (algunos buscadores y vistas previas). */
function noscript() {
  const s = PAGES[0].es;
  return `<noscript><h1>${e(s.h1)}</h1><p>${e(s.lead)}</p>${s.blocks.map((x) => `<h2>${e(x.h)}</h2>${(x.p || []).map((p) => `<p>${e(p)}</p>`).join('')}${x.ul ? `<ul>${x.ul.map((l) => `<li>${e(l)}</li>`).join('')}</ul>` : ''}`).join('')}<p><a href="/invite">Añadir a Discord</a></p><nav>${links('es')}${links('en')}${legalLinks('es')}</nav></noscript>`;
}
const head = () => `<link rel="canonical" href="${base()}/">${ld(appLd(base(), 'es'))}`;
// Buscadores conocidos: leen la portada sin la comprobación de seguridad. Mentir en el nombre no abre nada: /login e /invite la piden igual
const CRAWLER = /googlebot|google-inspectiontool|bingbot|duckduckbot|yandexbot|applebot|baiduspider|slurp|qwantbot|ecosiabot|oai-searchbot|perplexitybot|claude-searchbot/i;

function mount(app, { version, pub }) {
  const css = crypto.createHash('sha256').update(fs.readFileSync(path.join(pub, 'paginas.css'))).digest('hex').slice(0, 10);
  const shared = (res, hours) => res.set({ 'Cache-Control': 'public, max-age=300', 'Vercel-CDN-Cache-Control': `public, max-age=${hours * 3600}` });
  const page = (p, lang) => async (req, res) => {
    const { contact } = p.legal ? await settings() : {};
    shared(res, p.legal ? 1 : 720).type('html').send(render(p, lang, { version: css, contact }));
  };
  for (const p of ALL) for (const l of ['es', 'en']) if (p[l]) app.get(pathOf(p, l), page(p, l));
  app.get('/en', (_req, res) => res.redirect(301, pathOf(PAGES[0], 'en')));
  app.use('/promo', require('express').static(path.join(__dirname, '..', '..', 'assets', 'promo'), { maxAge: '7d', index: false, fallthrough: false }));
  app.get('/robots.txt', (_req, res) => shared(res, 720).type('text/plain').send(`User-agent: *\nAllow: /api/stats\nAllow: /api/drill-demo\nDisallow: /api/\nDisallow: /login\nDisallow: /invite\nDisallow: /callback\nDisallow: /transcripcion/\n\nSitemap: ${base()}/sitemap.xml\n`));
  app.get('/sitemap.xml', (_req, res) => {
    const b = base();
    const alts = (p) => (p.es && p.en ? `<xhtml:link rel="alternate" hreflang="es" href="${b}${pathOf(p, 'es')}"/><xhtml:link rel="alternate" hreflang="en" href="${b}${pathOf(p, 'en')}"/>` : '');
    const rows = [`<url><loc>${b}/</loc></url>`, ...ALL.flatMap((p) => ['es', 'en'].filter((l) => p[l]).map((l) => `<url><loc>${b}${pathOf(p, l)}</loc>${alts(p)}</url>`))];
    shared(res, 720).type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${rows.join('\n')}\n</urlset>\n`);
  });
  app.get('/llms.txt', (_req, res) => {
    const b = base();
    shared(res, 720).type('text/plain; charset=utf-8').send(`# ${brand.name}\n\n> ${PAGES[0].en.desc}\n\n${PAGES[0].en.lead}\n\n## Pages\n\n${ALL.flatMap((p) => ['en', 'es'].filter((l) => p[l]).map((l) => `- [${p[l].title}](${b}${pathOf(p, l)}): ${p[l].desc}`)).join('\n')}\n`);
  });
  app.get(/^\/([0-9a-f]{32})\.txt$/, (req, res, next) => (req.params[0] === key() ? shared(res, 24).type('text/plain').send(key()) : next()));
  app.get(/^\/(google[0-9a-f]{16}\.html)$/, async (req, res) => {
    const { google } = await settings();
    if (google !== req.params[0]) return res.status(404).type('text/plain').send('No existe');
    return res.set('Cache-Control', 'no-store').type('html').send(`google-site-verification: ${google}`);
  });
  return version;
}

module.exports = { mount, announce, status, save, noscript, head, crawler: (req) => CRAWLER.test(req.get('user-agent') || ''), urls, render, PAGES, key, _reset: () => { told = false; } };
