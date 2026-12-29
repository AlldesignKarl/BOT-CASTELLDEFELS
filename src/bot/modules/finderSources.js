/**
 * Bot Finder · fuentes. Cada una usa la API pública y documentada de su plataforma, sin saltarse ningún bloqueo.
 * `find({ words, since, budget, key })` devuelve publicaciones con la misma forma; `alive(ids)` dice cuáles siguen publicadas.
 */
const UA = 'AstrixBotFinder/1.0 (+https://astrix-bot.vercel.app)';
const MIN = 60_000; const HOUR = 3_600_000; const DAY = 86_400_000;
// Solo en las pruebas: todas las fuentes apuntan a un servidor de mentira
const at = (host) => (process.env.ASTRIX_TEST_FINDER ? `${process.env.ASTRIX_TEST_FINDER}/${host}` : `https://${host}`);

class SourceError extends Error {
  /** `kind`: limit | key | blocked | down | other · `until`: hasta cuándo no se vuelve a llamar */
  constructor(message, kind = 'other', until = null) { super(message); this.kind = kind; this.until = until; }
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const code = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
const plain = (s) => String(s || '').replace(/<(br|\/p|\/li)[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (hex ? code(parseInt(hex, 16)) : dec ? code(Number(dec)) : NAMED[name.toLowerCase()] ?? m))
  .replace(/[ \t\u200b]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
const time = (v) => { const t = typeof v === 'number' ? v * 1000 : Date.parse(v); return Number.isFinite(t) && t > 0 ? t : null; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function get(url, { method = 'GET', body, headers = {} } = {}) {
  let r;
  try {
    r = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'User-Agent': UA, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, signal: AbortSignal.timeout(12_000) });
  } catch (err) {
    throw new SourceError(err.name === 'TimeoutError' ? 'No ha contestado a tiempo.' : 'No se ha podido conectar.', 'down');
  }
  if (r.ok) {
    const d = await r.json().catch(() => null);
    if (!d) throw new SourceError('Ha contestado algo que no se entiende.', 'down');
    return { d, h: r.headers };
  }
  await r.body?.cancel().catch(() => {});
  if (r.status === 429) {
    const after = Number(r.headers.get('retry-after')); const reset = r.headers.get('ratelimit-reset') || r.headers.get('x-ratelimit-reset');
    const stamp = reset ? (/^\d+$/.test(reset) ? Number(reset) * 1000 : Date.parse(reset)) : NaN;
    const until = after > 0 ? Date.now() + after * 1000 : stamp > Date.now() ? stamp : Date.now() + 15 * MIN;
    throw new SourceError('Ha llegado a su límite de búsquedas.', 'limit', Math.min(until, Date.now() + DAY));
  }
  if (r.status === 432 || r.status === 433) throw new SourceError('Se han gastado las búsquedas de este mes.', 'limit', Date.now() + DAY);
  if (r.status === 401) throw new SourceError('La clave no vale o está caducada.', 'key');
  if (r.status === 403) throw new SourceError('No deja buscar desde este servidor.', 'blocked', Date.now() + 6 * HOUR);
  throw new SourceError(`Ha contestado con un error (${r.status}).`, r.status >= 500 ? 'down' : 'other');
}

const q = (o) => new URLSearchParams(o).toString();
/** Repite `fn` con cada elemento hasta agotar el tiempo. Un fallo suelto no tira lo ya encontrado. */
async function each(list, budget, gap, fn) {
  const end = Date.now() + budget; const out = new Map(); let calls = 0; let error = null;
  for (const x of list) {
    if (calls && Date.now() > end) break;
    if (calls) await wait(gap);
    calls++;
    try { for (const p of await fn(x)) if (!out.has(p.id)) out.set(p.id, p); } catch (err) {
      error = err;
      if (err.kind !== 'down') break;
    }
  }
  return { posts: [...out.values()], calls, error };
}

const bskyPost = (p) => ({
  id: p.uri, url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split('/').pop()}`, author: p.author.displayName || p.author.handle,
  title: '', body: plain(p.record?.text), at: time(p.record?.createdAt || p.indexedAt), lang: p.record?.langs?.[0]?.slice(0, 2) || null, reply: !!p.record?.reply,
});
// Quien pide que sus publicaciones no se vean fuera de Bluesky, no sale
const bskyOk = (p) => p?.record?.text && !(p.author?.labels || []).some((l) => l.val === '!no-unauthenticated');

const lancer = (p) => ({
  id: String(p.id), url: `https://www.freelancer.com/projects/${p.seo_url}`, author: null, title: plain(p.title), body: plain(p.description || p.preview_description),
  at: time(p.time_submitted || p.submitdate), lang: p.language || null,
  extra: p.budget?.minimum ? `${Math.round(p.budget.minimum)}${p.budget.maximum ? `–${Math.round(p.budget.maximum)}` : '+'} ${p.currency?.code || ''}`.trim() : null,
});

// Tiendas y directorios de bots, y webs donde nadie pide uno
const SKIP = ['top.gg', 'discordbotlist.com', 'discord.bots.gg', 'discordforge.org', 'github.com', 'youtube.com', 'medium.com', 'wikipedia.org', 'discord.com', 'support.discord.com', 'tiktok.com', 'instagram.com', 'facebook.com', 'linkedin.com', 'apkpure.com', 'play.google.com', 'npmjs.com'];
const page = (url, title, body, at_, word) => ({ id: url.split('#')[0].slice(0, 400), url, thread: true, author: null, title: plain(title), body: plain(body), at: time(at_), lang: null, word, place: new URL(url).hostname.replace(/^www\./, '') });
/** Solo hilos de foro, donde escribe una persona. Lo demás que sale en un buscador son webs que venden su bot y artículos de «los mejores bots». */
const FORUM = /\/(forums?|foros?|threads?|hilos?|topics?|temas?|t|comments|questions?|preguntas?|discussions?|viewtopic|showthread|community|comunidad)(\/|\.php|\?|-\d)|\/(forum|board)\.php/i;
const FORUM_HOST = /(^|\.)(forums?|foros?|community|comunidad|discuss|answers|board)\.|(^|\.)(quora|forocoches|mediavida|elotrolado|stackoverflow|stackexchange|superuser)\.(com|net)$/i;
const NOT_FORUM = /\/(blog|blogs|guides?|guias?|docs?|articles?|news|wiki|learn|features?|products?|producto|tutorials?|bots?)(\/|$)/i;
function isThread(url) {
  if (!/^https?:\/\//.test(url || '') || !URL.canParse(url)) return false;
  const u = new URL(url); const deep = u.pathname.replace(/\/+$/, '').split('/').length > 2 || /[?&](t|tid|topic|id|p)=\d/.test(u.search);
  return deep && !NOT_FORUM.test(u.pathname) && (FORUM_HOST.test(u.hostname) || FORUM.test(u.pathname));
}
const isPage = (x) => isThread(x.url);
const date = (t) => new Date(t).toISOString().slice(0, 10);

/** Tavily: con clave o sin cuenta, la misma respuesta (docs.tavily.com/documentation/keyless). */
async function tavily(word, since, headers) {
  const { d } = await get(`${at('api.tavily.com')}/search`, { method: 'POST', headers, body: { query: word, max_results: 20, start_date: date(since), include_published_date: true, exclude_domains: SKIP } });
  return (d.results || []).filter(isPage).map((x) => page(x.url, x.title, x.content, x.published_date, word));
}
/** You.com sin cuenta (you.com/docs/agents/mcp-server, 100 al día). Sus límites llegan como texto, con un 200. */
async function you(word, since) {
  const { d } = await get(`${at('api.you.com')}/mcp/free`, { method: 'POST', headers: { Accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'you-search', arguments: { query: word, count: 50, freshness: `${date(since)}to${date(Date.now())}` } } } });
  if (d.error || d.result?.isError) {
    const full = /limit/i.test(d.result?.content?.[0]?.text || d.error?.message || '');
    throw new SourceError(full ? 'Ha llegado a su límite de búsquedas.' : 'You.com ha contestado con un error.', full ? 'limit' : 'down', full ? Date.now() + HOUR : null);
  }
  return (d.result?.structuredContent?.results?.web || []).filter(isPage).filter((x) => { const h = new URL(x.url).hostname; return !SKIP.some((s) => h === s || h.endsWith(`.${s}`)); })
    .map((x) => page(x.url, x.title, [...new Set([x.description, ...(x.snippets || [])].filter(Boolean))].join('\n'), x.page_age, word));
}

const SOURCES = {
  bluesky: {
    name: 'Bluesky', site: 'https://bsky.app', every: 3, limit: 300, link: true,
    about: 'Busca cada palabra clave en las publicaciones públicas.',
    rules: 'Contesta tú a mano y de uno en uno. Bluesky no permite respuestas automáticas a quien no las ha pedido.',
    find: ({ words, since, budget }) => each(words, budget, 350, async (w) => {
      const { d } = await get(`${at('api.bsky.app')}/xrpc/app.bsky.feed.searchPosts?${q({ q: w, sort: 'latest', limit: 50, since: new Date(since).toISOString() })}`);
      return (d.posts || []).filter(bskyOk).map((p) => ({ ...bskyPost(p), word: w }));
    }),
    alive: async (ids) => {
      const out = new Map();
      for (let i = 0; i < ids.length; i += 25) {
        const { d } = await get(`${at('api.bsky.app')}/xrpc/app.bsky.feed.getPosts?${ids.slice(i, i + 25).map((u) => q({ uris: u })).join('&')}`);
        for (const p of d.posts || []) if (bskyOk(p)) out.set(p.uri, bskyPost(p));
      }
      return out;
    },
  },
  freelancer: {
    name: 'Freelancer.com', site: 'https://www.freelancer.com', every: 3, limit: 1000, link: false, strict: true,
    about: 'Encargos de pago abiertos que hablan de Discord.',
    rules: 'Solo se contesta con una oferta dentro de Freelancer.com. No pongas enlaces ni contactos de fuera: lo prohíben.',
    find: ({ since, budget }) => each(['discord bot', 'discord'], budget, 1000, async (w) => {
      const { d } = await get(`${at('www.freelancer.com')}/api/projects/0.1/projects/active/?${q({ query: w, limit: 50, sort_field: 'time_submitted', full_description: 'true', from_time: Math.floor(since / 1000) })}`);
      return (d.result?.projects || []).map((p) => ({ ...lancer(p), word: w }));
    }),
    alive: async (ids) => {
      const out = new Map();
      for (let i = 0; i < ids.length; i += 50) {
        const { d } = await get(`${at('www.freelancer.com')}/api/projects/0.1/projects/?${ids.slice(i, i + 50).map((x) => `projects[]=${encodeURIComponent(x)}`).join('&')}&full_description=true`);
        for (const p of d.result?.projects || []) if (p.status === 'active' && !p.deleted) out.set(String(p.id), lancer(p));
      }
      return out;
    },
  },
  web: {
    name: 'Toda la web', site: 'https://tavily.com', every: 6, limit: 900, link: true, key: { name: 'Tavily', url: 'https://app.tavily.com', free: '1.000 búsquedas gratis al mes, sin tarjeta', optional: true },
    about: 'Foros y comunidades de internet, sin cuenta: busca con Tavily y, si está al límite, con You.com.',
    rules: 'Cada foro tiene sus normas: léelas antes de contestar y di que ASTRIX es tuyo.',
    // Como mucho 30 búsquedas al día; por turnos, para que pasen todas las palabras
    perDay: 30, perRun: 7,
    // Sin clave, los dos accesos gratuitos cuentan por dirección de internet, y la del alojamiento es compartida: a ratos se llenan
    find: async ({ words, since, budget, key }) => {
      let spare = false;
      const r = await each(words, budget, 400, async (w) => {
        if (key) return tavily(w, since, { Authorization: `Bearer ${key}` });
        if (!spare) try { return await tavily(w, since, { 'X-Tavily-Access-Mode': 'keyless' }); } catch { spare = true; }
        return you(w, since);
      });
      if (r.error?.kind !== 'limit') return r;
      r.calls--; // la que se queda a medias no gasta turno: esa palabra sale la primera la próxima vez
      if (!key) r.error = r.calls ? null : new SourceError('Los buscadores gratuitos están llenos ahora mismo.', 'limit', Math.max(r.error.until || 0, Date.now() + HOUR));
      return r;
    },
  },
  lemmy: {
    name: 'Lemmy', site: 'https://lemmy.world', every: 12, limit: 900, link: true,
    about: 'Lee lo nuevo de las comunidades de Discord.',
    rules: 'Mira las normas de cada comunidad antes de contestar: algunas no dejan anunciarse.',
    find: ({ since, budget }) => each(['discordapp', 'discordhelp', 'discord', 'discord@lemmy.ml', 'DiscordAlternatives@lemmy.zip'], budget, 1500, async (w) => {
      const { d } = await get(`${at('lemmy.world')}/api/v3/post/list?${q({ community_name: w, sort: 'New', limit: 20 })}`);
      return (d.posts || []).filter((p) => !p.post.removed && !p.post.deleted).map((p) => ({ id: p.post.ap_id, url: p.post.ap_id, author: p.creator?.display_name || p.creator?.name || null, title: plain(p.post.name), body: plain(p.post.body), at: time(p.post.published), lang: null, word: w, place: `c/${p.community?.name}` })).filter((p) => p.at >= since);
    }),
  },
  mastodon: {
    name: 'Mastodon', site: 'https://mastodon.social', every: 12, limit: 500, link: true,
    about: 'Lee las etiquetas #discord, #discordbot, #discordbots y #discordserver.',
    rules: 'Contesta tú a mano y de uno en uno. No repitas el mismo texto: se considera spam.',
    find: ({ since, budget }) => each(['discordbot', 'discord'], budget, 1200, async (w) => {
      const { d } = await get(`${at('mastodon.social')}/api/v1/timelines/tag/${w}?limit=40${w === 'discordbot' ? '&any[]=discordbots&any[]=discordserver&any[]=discordmod' : ''}`);
      return (Array.isArray(d) ? d : []).filter((p) => p.visibility === 'public' && !p.account?.noindex && !/#?nobot/i.test(p.account?.note || ''))
        .map((p) => ({ id: p.uri || p.url, url: p.url, author: p.account?.display_name || p.account?.acct || null, title: '', body: plain(p.content), at: time(p.created_at), lang: p.language?.slice(0, 2) || null, word: `#${w}` })).filter((p) => p.at >= since);
    }),
  },
  hackernews: {
    name: 'Hacker News', site: 'https://news.ycombinator.com', every: 12, limit: 900, link: true,
    about: 'Lee lo que se escribe sobre bots de Discord.',
    rules: 'Di que ASTRIX es tuyo y aporta algo útil. Los anuncios sueltos los borran.',
    find: ({ since, budget }) => each(['"discord bot"', '"bot for discord"', '"discord server" moderation'], budget, 800, async (w) => {
      const { d } = await get(`${at('hn.algolia.com')}/api/v1/search_by_date?${q({ query: w, advancedSyntax: 'true', tags: '(story,comment)', numericFilters: `created_at_i>${Math.floor(since / 1000)}`, hitsPerPage: 40 })}`);
      return (d.hits || []).map((x) => ({ id: x.objectID, url: `https://news.ycombinator.com/item?id=${x.objectID}`, author: x.author || null, title: plain(x.title), body: plain(x.story_text || x.comment_text), at: time(x.created_at), lang: 'en', word: w }));
    }),
  },
  stackexchange: {
    name: 'Stack Exchange', site: 'https://softwarerecs.stackexchange.com', every: 24, limit: 1500, link: true,
    about: 'Preguntas sobre Discord en Software Recommendations y Web Applications.',
    rules: 'Contesta solo si ASTRIX resuelve la pregunta y di que eres su creador: es obligatorio.',
    find: ({ since, budget }) => each(['softwarerecs', 'webapps'], budget, 1000, async (w) => {
      const { d } = await get(`${at('api.stackexchange.com')}/2.3/search/advanced?${q({ q: 'discord', site: w, sort: 'creation', order: 'desc', pagesize: 30, filter: 'withbody', fromdate: Math.floor(since / 1000) })}`);
      const out = (d.items || []).map((x) => ({ id: `${w}:${x.question_id}`, url: x.link, author: plain(x.owner?.display_name) || null, title: plain(x.title), body: plain(x.body), at: time(x.creation_date), lang: 'en', word: w }));
      if (d.backoff) await wait(Math.min(10, d.backoff) * 1000);
      return out;
    }),
  },
};

/** Sitios donde no se puede buscar de forma legítima, y por qué. */
const BLOCKED = [
  { name: 'Reddit', why: 'Hay que pedirle permiso y, para un bot con plan de pago, un contrato. Sin eso no deja buscar.' },
  { name: 'X (Twitter)', why: 'Cobra por cada publicación que se lee y hay que pagar por adelantado.' },
  { name: 'Servidores de Discord', why: 'Un bot solo ve los servidores donde está, y usar una cuenta de persona para buscar está prohibido: la banean.' },
  { name: 'Foros de Roblox y FiveM', why: 'Sus normas para robots prohíben el buscador.' },
  { name: 'Facebook, Instagram y TikTok', why: 'No dejan buscar publicaciones de otras personas.' },
];

module.exports = { isThread, SOURCES, BLOCKED, SourceError, plain };
