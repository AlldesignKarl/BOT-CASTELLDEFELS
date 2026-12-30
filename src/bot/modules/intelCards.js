/** ASTRIX Bot Intelligence en Discord: la ficha con pestañas de /botscan, la lista con páginas y los avisos. */
const { MessageFlags, Routes } = require('discord.js');
const R = require('./intelRules');
const { terminal, dress, BLACK } = require('../utils/secStyle');
const { securityAttachment } = require('../utils/securityCard');
const emojis = require('../utils/emojis');

const COLOR = { low: '#22C55E', medium: '#EAB308', high: '#F97316', critical: '#EF4444' };
const DOT = { low: '🟢', medium: '🟡', high: '🟠', critical: '🔴' };
const SEV_DOT = { info: '⚪', low: '🟡', medium: '🟠', high: '🔴', critical: '⛔' };
const CONF = { high: 'alta', medium: 'media', low: 'baja' };
const TABS = { r: ['📋', 'Resumen'], p: ['⚠️', 'Problemas'], m: ['🔑', 'Permisos'], a: ['📈', 'Actividad'], h: ['🕒', 'Historial'] };
const FOOT = 'ASTRIX Bot Intelligence · Solo datos que Discord enseña';
const bar = (n, len = 12) => { const f = Math.round((n / 100) * len); return '█'.repeat(f) + '░'.repeat(len - f); };
const ts = (t, f = 'd') => (t ? `<t:${Math.floor(t / 1000)}:${f}>` : '—');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const hex = (risk) => parseInt((COLOR[risk] || '#8A8A93').slice(1), 16);
const intel = () => require('./botIntel');

/** Quién puede usarlo: el staff y los roles elegidos en el panel. */
function may(member, cfg) {
  const { isStaff, hasAnyRole } = require('../utils/permissions');
  return isStaff(member, cfg) || ((cfg.botIntel?.roles || []).length > 0 && hasAnyRole(member, cfg.botIntel.roles));
}
const btn = (id, label, emoji, { style = 2, disabled = false } = {}) => ({ type: 2, style, custom_id: id, ...(label ? { label } : {}), ...(emoji ? { emoji: { name: emoji } } : {}), disabled });
const panelRow = (gid, id) => { const u = require('./premium').panelUrl(); return u ? [{ type: 2, style: 5, url: `${u}/panel#/g/${gid}/botIntel${id ? `/${id}` : ''}`, label: 'Ver en el panel', emoji: { name: '🌐' } }] : []; };
const cut = (lines, max = 1000) => { const out = []; let n = 0; for (const l of lines) { if (n + l.length + 1 > max) break; out.push(l); n += l.length + 1; } return out.join('\n') || '—'; };

function problem(f, i) {
  return `${SEV_DOT[f.sev]} **${i}. ${f.title}**\n-# ${R.SEV_NAME[f.sev]} · ${R.STATE_NAME[f.state]}${f.weight ? f.ok ? ` · dado por bueno por ${f.ok.by || 'el servidor'}` : ` · −${f.weight} puntos` : ' · no resta'}${f.of > 1 ? ` · en ${f.n} de ${f.of} servidores` : ''}`
    + `\n> ${f.text}${f.proof?.length ? `\n> 🔎 ${f.proof.join(' · ').slice(0, 260)}` : ''}${f.fix ? `\n> 🛠️ ${f.fix}` : ''}`;
}

const EVENT = {
  in: ['🆕', 'Entró en el servidor'], out: ['👋', 'Ya no está en el servidor'], scan: ['🔍', 'Análisis'], perms: ['🔑', 'Cambiaron sus permisos'], problem: ['⚠️', 'Problema nuevo'],
  ok: ['✅', 'Dado por bueno'], unok: ['↩️', 'Ya no se da por bueno'],
};
function eventLine(e) {
  const [icon, name] = EVENT[e.kind] || ['•', e.kind]; const d = e.detail || {};
  const more = e.kind === 'perms' ? [d.plus?.length ? `+ ${d.plus.join(', ')}` : '', d.minus?.length ? `− ${d.minus.join(', ')}` : ''].filter(Boolean).join(' · ') : d.title || (d.by?.name ? `lo añadió ${d.by.name}` : typeof d.by === 'string' ? `lo pidió ${d.by}` : '');
  return `${icon} ${ts(e.at, 'd')} **${e.kind === 'scan' && e.all ? 'Nota global' : name}**${e.score != null ? ` · ${e.score}/100` : ''}${more ? ` · ${more}` : ''}`.slice(0, 300);
}
/** Las últimas notas en una línea, de antigua a nueva. */
const spark = (list) => list.map((n) => '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(n / 12.6))]).join('');

/** Ficha de un bot. `tab`: r, p, m, a o h. */
async function sheet(client, cfg, gid, id, { tab = 'r', page = 0, note = null } = {}) {
  await emojis.ensure(client);
  const c = await intel().card(gid, id);
  if (!c) return unknown(client, gid, id);
  const v = c.here || { score: c.score, risk: c.risk, confidence: c.confidence, findings: c.findings, analyzedAt: c.analyzedAt };
  const real = v.findings.filter((f) => f.weight && !f.ok);
  if (!TABS[tab]) tab = 'r';
  const embed = {
    author: { name: 'ASTRIX BOT INTELLIGENCE' }, title: `🤖 ${c.name}${c.verified ? ' ✔️' : ''}`, color: hex(v.risk), thumbnail: { url: c.avatar }, footer: { text: FOOT }, timestamp: new Date(v.analyzedAt || Date.now()).toISOString(), fields: [],
  };
  const files = []; let pages = 1;
  if (tab === 'r') {
    const banner = await securityAttachment('scan', { accent: COLOR[v.risk], title: `NOTA ${v.score}/100`, sub: `${c.name.slice(0, 34)} · ${R.RISK_NAME[v.risk]}`, pills: [[R.RISK_NAME[v.risk].toUpperCase(), COLOR[v.risk]], [plural(real.length, 'PROBLEMA', 'PROBLEMAS')], [`CONFIANZA ${CONF[v.confidence].toUpperCase()}`]] }).catch(() => null);
    if (banner) { embed.image = { url: banner.url }; files.push(banner.file); }
    embed.description = [note, terminal([
      ['cian', '▌ FICHA DEL BOT'],
      [v.score >= 80 ? 'verde' : v.score >= 60 ? 'amarillo' : 'rojo', `▌ ${v.score}/100 [${bar(v.score)}] ${R.RISK_NAME[v.risk].toUpperCase()}`],
      ['gris', `▌ CONFIANZA ${CONF[v.confidence].toUpperCase()} · ${plural(real.length, 'PROBLEMA', 'PROBLEMAS')}`],
    ]), c.about ? `> ${c.about.replace(/\s*\n\s*/g, ' ').slice(0, 300)}` : null].filter(Boolean).join('\n');
    embed.fields.push(
      { name: '🪪 Identidad', value: `**${c.name}** (\`${c.username}\`)\n🆔 \`${c.id}\`\n📅 Creado el ${ts(c.created)}\n${c.verified ? '✔️ Verificado por Discord' : '▫️ Sin la marca de verificado'}`, inline: true },
      { name: '🌍 Dónde está', value: `${plural(c.servers, 'servidor', 'servidores')} con ASTRIX\n${c.here ? `✅ En este, ${c.here.joinedAt ? `desde el ${ts(c.here.joinedAt)}` : 'ahora mismo'}` : '▫️ En este no'}${c.here?.addedBy ? `\n👤 Lo añadió <@${c.here.addedBy.id}>` : ''}${c.here && c.servers > 1 ? `\n📊 Nota global: **${c.score}/100**` : ''}`, inline: true },
      { name: '🧩 Para qué sirve', value: c.purposes.length ? c.purposes.join(' · ') : 'Todavía no se sabe', inline: true },
    );
    if (c.here) embed.fields.push({ name: '🔑 Permisos importantes', value: c.here.perms.filter((p) => p.danger).map((p) => `\`${p.name}\``).join(' ') || 'Ninguno peligroso' });
    embed.fields.push({ name: '⚠️ Lo que hemos visto', value: real.length ? cut(real.slice(0, 4).map((f) => `${SEV_DOT[f.sev]} **${f.title}** · ${R.STATE_NAME[f.state].toLowerCase()}`)) : '✅ Nada que preocupe' });
    const last = c.history.filter((e) => e.score != null && !!e.all === !c.here).slice(0, 12).reverse();
    embed.fields.push({ name: '🕒 Historial', value: cut([last.length > 1 ? `\`${spark(last.map((e) => e.score))}\` ${last[0].score} → **${last.at(-1).score}**` : null, ...c.history.slice(0, 3).map(eventLine)].filter(Boolean)) });
  } else if (tab === 'p') {
    const list = v.findings; pages = Math.max(1, Math.ceil(list.length / 4)); page = Math.min(page, pages - 1);
    embed.description = list.length ? list.slice(page * 4, page * 4 + 4).map((f, i) => problem(f, page * 4 + i + 1)).join('\n\n').slice(0, 4000) : '✅ No hemos visto ningún problema.';
    embed.fields.push({ name: 'Qué quiere decir cada cosa', value: '-# **Confirmado:** se ha visto tal cual. **Potencial:** encaja con un riesgo, pero puede tener explicación. **No verificable:** falta información.' });
  } else if (tab === 'm') {
    if (!c.here) embed.description = 'Ese bot no está en este servidor. Los permisos de otros servidores no se enseñan.';
    else {
      const line = (p) => `${p.danger ? '🔶' : '▫️'} ${p.name}${p.used ? ' · **lo usa**' : ''}`;
      embed.description = `${c.here.above ? '⬆️ Su rol está **por encima** del de ASTRIX.' : '⬇️ Su rol está por debajo del de ASTRIX.'}\n\n${c.here.perms.map(line).join('\n') || 'No tiene ningún permiso especial.'}`;
      embed.fields.push({ name: `🎭 Roles (${c.here.roles.length})`, value: cut(c.here.roles.map((r) => `<@&${r.id}>${r.managed ? ' · el suyo' : ''}`)) });
      if (c.here.actions && Object.keys(c.here.actions).length) embed.fields.push({ name: '🧾 Lo último que ha hecho (registro de auditoría)', value: cut(Object.entries(c.here.actions).map(([k, n]) => `• ${k}: **${n}**`)) });
    }
  } else if (tab === 'a') {
    const a = c.here?.activity;
    embed.description = a?.msgs ? `💬 **${plural(a.msgs, 'mensaje', 'mensajes')}** en los últimos 30 días\n🗓️ Visto en ${plural(a.days, 'día', 'días')} · la última vez ${ts(a.last, 'R')}\n📣 Con @everyone o @here: ${a.everyone}${a.run ? `\n⏱️ Respuestas a comandos: **${a.run.n}** · la más lenta, ${(a.run.max / 1000).toFixed(1).replace('.', ',')} s` : ''}` : c.here ? 'Aún no le hemos visto escribir en este servidor.' : 'Ese bot no está en este servidor.';
    const cmds = a?.cmds?.length ? a.cmds.map(([n, k]) => `\`/${n}\` ×${k}`) : c.cmds.map((n) => `\`/${n}\``);
    embed.fields.push({ name: '⌨️ Comandos que le hemos visto', value: cmds.length ? cut([cmds.join(' · ').slice(0, 1000)]) : 'Ninguno todavía. Discord no da la lista de comandos de otro bot: se apuntan al verlos usar.' });
  } else {
    pages = Math.max(1, Math.ceil(c.history.length / 10)); page = Math.min(page, pages - 1);
    embed.description = c.history.slice(page * 10, page * 10 + 10).map(eventLine).join('\n') || 'Todavía no hay historial.';
  }
  if (pages > 1) embed.footer.text = `Página ${page + 1} de ${pages} · ${FOOT}`;
  emojis.swap(embed);
  const components = [{ type: 1, components: Object.entries(TABS).map(([k, [e, n]]) => btn(`bi:view:${id}:${k}:0`, n, e, { style: k === tab ? 1 : 2, disabled: k === tab })) }];
  if (pages > 1) components.push({ type: 1, components: [btn(`bi:view:${id}:${tab}:${page - 1}:b`, 'Anterior', '◀️', { disabled: !page }), btn(`bi:view:${id}:${tab}:${page + 1}:n`, 'Siguiente', '▶️', { disabled: page >= pages - 1 })] });
  components.push({ type: 1, components: [btn('bi:list:here:0', 'Todos los bots', '📚'), ...(c.here ? [btn(`bi:again:${id}`, 'Analizar otra vez', '🔄'), btn(`bi:pub:${id}`, 'Publicar en registros', '📢')] : []), ...panelRow(gid, id)] });
  return { embeds: [embed], components, files, attachments: [] };
}

/** Un bot que no está en ninguna ficha: solo su perfil público. */
async function unknown(client, gid, id) {
  const u = await intel().outside(client, id);
  const components = [{ type: 1, components: [btn('bi:list:here:0', 'Todos los bots', '📚'), ...panelRow(gid)] }];
  if (!u || u.person) return { embeds: [{ color: BLACK, description: u ? '👤 Ese ID es de una persona. Aquí solo se miran bots.' : '❌ No existe ninguna cuenta con ese ID.' }], components, files: [], attachments: [] };
  const embed = {
    author: { name: 'ASTRIX BOT INTELLIGENCE' }, title: `🤖 ${u.name}`, color: u.black ? hex('critical') : 0x8a8a93, thumbnail: { url: u.avatar }, footer: { text: FOOT },
    description: `${u.black ? '⛔ **Está en la lista negra global de ASTRIX.**' : '🔭 ASTRIX aún no lo ha visto en ningún servidor.'}\n\n🆔 \`${u.id}\`\n📅 Creado el ${ts(u.created)}\n${u.verified ? '✔️ Verificado por Discord' : '▫️ Sin la marca de verificado'}\n\nSin verlo en un servidor no se le puede poner nota.`,
  };
  emojis.swap(embed);
  return { embeds: [embed], components, files: [], attachments: [] };
}

/** Lista con páginas y un desplegable para abrir la ficha. */
async function index(client, cfg, gid, { where = 'here', page = 0 } = {}) {
  await emojis.ensure(client);
  const l = await intel().list(gid, { where, page, size: 10 });
  const embed = {
    author: { name: 'ASTRIX BOT INTELLIGENCE' }, title: where === 'here' ? '🤖 Bots de este servidor' : '🌍 Bots de todos los servidores con ASTRIX', color: BLACK,
    description: l.bots.map((b) => `${DOT[b.risk] || '⚪'} **${b.name}** · ${b.score}/100\n-# \`${bar(b.score, 10)}\` ${R.RISK_NAME[b.risk]}${b.verified ? ' · verificado' : ''}${where === 'here' ? '' : b.here ? ' · está aquí' : ''}`).join('\n')
      || (where === 'here' ? 'Todavía no he analizado este servidor. Pulsa «Analizar ahora».' : 'Todavía no hay ninguna ficha.'),
    footer: { text: `${plural(l.total, 'bot', 'bots')} · Página ${l.page + 1} de ${l.pages} · Primero los de más riesgo` },
  };
  emojis.swap(embed);
  const components = [];
  if (l.bots.length) components.push({ type: 1, components: [{ type: 3, custom_id: 'bi:pick', placeholder: 'Elige un bot para ver su ficha', options: l.bots.map((b) => ({ label: b.name.slice(0, 90), value: b.id, description: `${b.score}/100 · ${R.RISK_NAME[b.risk]}`, emoji: { name: DOT[b.risk] || '⚪' } })) }] });
  components.push({ type: 1, components: [
    btn(`bi:list:${where}:${l.page - 1}:b`, 'Anterior', '◀️', { disabled: !l.page }), btn(`bi:list:${where}:${l.page + 1}:n`, 'Siguiente', '▶️', { disabled: l.page >= l.pages - 1 }),
    where === 'here' ? btn('bi:list:all:0', 'Todos', '🌍') : btn('bi:list:here:0', 'Este servidor', '🏠'), btn('bi:all', 'Analizar ahora', '🔄', { style: 1 }), ...panelRow(gid)] });
  if (where === 'here' && l.bots.length) components.push({ type: 1, components: [btn('bi:pub:all', 'Publicar informe en registros', '📢')] });
  return { embeds: [embed], components, files: [], attachments: [] };
}

// ───────── Botones ─────────
const db = require('../../database');
const components = {
  bi: async (interaction, action, args, { client, cfg }) => {
    const say = (content) => (interaction.deferred || interaction.replied ? interaction.followUp({ content, flags: MessageFlags.Ephemeral }) : interaction.reply({ content, flags: MessageFlags.Ephemeral }));
    if (!cfg.botIntel?.enabled) return say('💤 Bot Intelligence está apagado en este servidor.');
    if (!may(interaction.member, cfg)) return say('🔒 Solo el staff puede ver las fichas de los bots.');
    const gid = interaction.guildId;
    // Desde un aviso del canal se contesta aparte y en privado; dentro de /botscan se cambia el mismo mensaje
    if (interaction.message?.flags?.has?.(MessageFlags.Ephemeral)) await interaction.deferUpdate(); else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (action === 'list') return interaction.editReply(await index(client, cfg, gid, { where: args[0] === 'all' ? 'all' : 'here', page: Number(args[1]) || 0 }));
    if (action === 'pick') return interaction.editReply(await sheet(client, cfg, gid, interaction.values[0]));
    if (action === 'view') return interaction.editReply(await sheet(client, cfg, gid, args[0], { tab: args[1], page: Math.max(0, Number(args[2]) || 0) }));
    if (action === 'pub') {
      const only = args[0] && args[0] !== 'all' ? args[0] : null;
      if (!(await db.lock(`intel:pub:${gid}:${only || 'all'}`, 60_000))) return say('⏳ Se acaba de publicar. Espera un poco para repetirlo.');
      const r = await intel().report(client, gid, { cfg, by: interaction.user.username, only }).catch((e) => { console.error('[botscan] informe', e?.message || e); return { why: 'error' }; });
      return say(r.sent ? '📢 Informe publicado en el canal de registros.' : `❌ ${intel().REPORT_WHY[r.why] || 'Discord no me ha dejado publicarlo. Prueba en un momento.'}`);
    }
    if (action === 'again' || action === 'all') {
      const id = action === 'again' ? args[0] : null;
      if (!(await db.lock(`intel:ask:${gid}:${id || 'all'}`, id ? 60_000 : 3 * 60_000))) return say('⏳ Se acaba de analizar. Espera un poco para repetirlo.');
      const err = await intel().scan(client, gid, { only: id, by: interaction.user.username, cfg }).then(() => null, (e) => e);
      if (err) { if (!err.status) console.error('[botscan]', err); return say(`❌ ${err.status && err.status < 500 && !err.rawError ? err.message : 'Discord no me ha dejado terminar el análisis. Prueba en un momento.'}`); }
      return interaction.editReply(id ? await sheet(client, cfg, gid, id, { note: '🔄 **Recién analizado.**' }) : await index(client, cfg, gid));
    }
    return null;
  },
};

// ───────── Avisos en el servidor ─────────
async function post(client, cfg, gid, embed, { kind, id, opts, title, level }) {
  await require('./secEvents').push(gid, { title, kind: 'botIntel', level });
  const ch = cfg.botIntel.channel || require('./guard').alertChannel(cfg);
  if (!ch) return false;
  const banner = await securityAttachment(kind, opts).catch(() => null);
  const files = dress(cfg, embed, banner);
  await emojis.ensure(client); emojis.swap(embed);
  return client.rest.post(Routes.channelMessages(ch), { body: { embeds: [embed], components: [{ type: 1, components: [btn(`bi:view:${id}:r:0`, 'Ver su ficha', '🔍', { style: 1 }), ...panelRow(gid, id)] }], allowed_mentions: { parse: [] } }, files })
    .then(() => true, (err) => { console.error('[bot intelligence] aviso', err?.message || err); return false; });
}
const base = (b, title, lines) => ({ title, color: BLACK, thumbnail: { url: intel().avatarUrl(b.id, b.avatar) }, description: lines.filter((x) => x != null).join('\n').slice(0, 4000), timestamp: new Date().toISOString(), footer: { text: FOOT } });

/** Ha entrado un bot nuevo: qué es y qué puede hacer. Informa, no acusa. */
function sendNew(client, cfg, gid, b) {
  const risk = R.riskOf(b.score); const danger = R.PERMS.filter(([x, , d]) => d && BigInt(b.perms) & x).map(([, n]) => `\`${n}\``);
  const seen = b.findings.filter((f) => f.weight && f.state !== 'unverifiable').slice(0, 4);
  return post(client, cfg, gid, base(b, '🤖 Ha entrado un bot nuevo', [
    terminal([['cian', '▌ ASTRIX BOT INTELLIGENCE'], [b.score >= 80 ? 'verde' : b.score >= 60 ? 'amarillo' : 'rojo', `▌ ${b.score}/100 [${bar(b.score)}] ${R.RISK_NAME[risk].toUpperCase()}`]]),
    `➜ 🤖 **Bot:** <@${b.id}> (**${b.name}** · \`${b.id}\`)`,
    b.who ? `➜ 👤 **Lo ha añadido:** <@${b.who.id}>` : null,
    `➜ 📅 **Creado:** ${ts(R.timeOf(b.id))}${b.flags & R.VERIFIED ? ' · verificado por Discord' : ''}`,
    `➜ 🔑 **Permisos importantes:** ${danger.join(' ') || 'ninguno'}`,
    seen.length ? `\n**A tener en cuenta**\n${seen.map((f) => `${SEV_DOT[f.sev]} ${f.title} · ${R.STATE_NAME[f.state].toLowerCase()}`).join('\n')}` : null,
    '\n-# Es un resumen automático de lo que Discord enseña. Un riesgo potencial no quiere decir que el bot sea malo.',
  ]), { kind: 'scan', id: b.id, title: `Bot nuevo: ${b.name}`, level: 'low', opts: { accent: COLOR[risk], title: 'BOT NUEVO', sub: `${b.name.slice(0, 34)} · ${b.score}/100`, pills: [[R.RISK_NAME[risk].toUpperCase(), COLOR[risk]], ['BOT INTELLIGENCE']] } });
}
/** Un problema grave que se ha visto tal cual, con la prueba. */
function sendRisk(client, cfg, gid, b) {
  const risk = R.riskOf(b.score);
  return post(client, cfg, gid, base(b, '⚠️ Hay algo que revisar en un bot', [
    terminal([['cian', '▌ ASTRIX BOT INTELLIGENCE'], ['amarillo', `▌ ${b.score}/100 [${bar(b.score)}] ${R.RISK_NAME[risk].toUpperCase()}`]]),
    `➜ 🤖 **Bot:** <@${b.id}> (**${b.name}** · \`${b.id}\`)`, '',
    ...b.found.slice(0, 3).map((f, i) => problem(f, i + 1)),
  ]), { kind: 'scan', id: b.id, title: `Revisar ${b.name}: ${b.found[0].title}`, level: 'medium', opts: { accent: COLOR[risk], title: 'REVISA ESTE BOT', sub: `${b.name.slice(0, 34)} · ${b.score}/100`, pills: [['CONFIRMADO', COLOR[risk]], ['BOT INTELLIGENCE']] } });
}

/** El informe que se publica en los registros: los bots de ese servidor con problemas, los peores primero. */
async function sendReport(client, cfg, gid, ch, bots, { by = null, only = null } = {}) {
  const bad = bots.filter((b) => b.found.length); const fine = bots.filter((b) => !b.found.length);
  const total = bad.reduce((a, b) => a + b.found.length, 0); const sure = bad.reduce((a, b) => a + b.found.filter((f) => f.state === 'confirmed').length, 0);
  const mean = Math.round(bots.reduce((a, b) => a + b.score, 0) / bots.length); const worst = R.riskOf(bots[0].score);
  const parts = []; let room = 3000; let left = 0; const per = only ? 10 : 3;
  for (const b of bad) {
    // Lo que le falla al usarlo va primero: es lo que más se nota en el servidor
    b.found = [...b.found.filter((f) => f.kind === 'run'), ...b.found.filter((f) => f.kind !== 'run')];
    const text = [`${DOT[R.riskOf(b.score)]} **${b.name}** · ${b.score}/100 · ${R.RISK_NAME[R.riskOf(b.score)]}`,
      ...b.found.slice(0, per).map((f) => `> ${SEV_DOT[f.sev]} **${f.title}** · ${R.STATE_NAME[f.state].toLowerCase()}${f.proof?.length ? `\n> 🔎 ${f.proof.join(' · ').slice(0, 160)}` : ''}${f.fix ? `\n> 🛠️ ${f.fix.slice(0, 200)}` : ''}`),
      b.found.length > per ? `> … y ${b.found.length - per} más en su ficha` : null].filter(Boolean).join('\n');
    if (text.length > room) { left += 1; continue; }
    room -= text.length + 2; parts.push(text);
  }
  const embed = {
    author: { name: 'ASTRIX BOT INTELLIGENCE' }, title: only ? `📋 Informe de ${bots[0].name}` : '📋 Informe de vulnerabilidades de los bots', color: hex(worst), timestamp: new Date().toISOString(), footer: { text: FOOT },
    ...(only ? { thumbnail: { url: intel().avatarUrl(bots[0].id, bots[0].avatar) } } : {}),
    description: [
      terminal([['cian', only ? '▌ ANÁLISIS DEL BOT' : `▌ ${plural(bots.length, 'BOT ANALIZADO', 'BOTS ANALIZADOS')}`], [mean >= 80 ? 'verde' : mean >= 60 ? 'amarillo' : 'rojo', `▌ ${only ? 'NOTA' : 'NOTA MEDIA'} ${mean}/100 [${bar(mean)}]`],
        ['gris', `▌ ${plural(total, 'PROBLEMA', 'PROBLEMAS')} · ${plural(sure, 'CONFIRMADO', 'CONFIRMADOS')}`]]),
      ...parts.map((x) => `${x}\n`),
      left ? `… y ${plural(left, 'bot más', 'bots más')} con problemas. Míralos con \`/botscan\`.\n` : null,
      fine.length ? `✅ **Sin problemas a la vista:** ${fine.slice(0, 15).map((b) => b.name).join(', ')}${fine.length > 15 ? ` y ${fine.length - 15} más` : ''}\n` : null,
      '-# **Confirmado:** se ha visto tal cual. **Potencial:** puede tener explicación, no quiere decir que el bot sea malo.', by ? `-# Lo ha publicado ${String(by).replace(/[`*_~|<>\\]/g, '')}` : null,
    ].filter(Boolean).join('\n').slice(0, 4000),
  };
  const banner = await securityAttachment('scan', { accent: COLOR[worst], title: only ? `NOTA ${mean}/100` : 'INFORME DE BOTS', sub: only ? bots[0].name.slice(0, 34) : `${plural(bots.length, 'bot analizado', 'bots analizados')} · nota media ${mean}/100`, pills: [[plural(total, 'PROBLEMA', 'PROBLEMAS'), COLOR[worst]], ['BOT INTELLIGENCE']] }).catch(() => null);
  const files = dress(cfg, embed, banner);
  await emojis.ensure(client); emojis.swap(embed);
  const pick = only ? [] : [{ type: 1, components: [{ type: 3, custom_id: 'bi:pick', placeholder: 'Elige un bot para ver su ficha', options: bots.slice(0, 25).map((b) => ({ label: b.name.slice(0, 90), value: b.id, description: `${b.score}/100 · ${R.RISK_NAME[R.riskOf(b.score)]}`, emoji: { name: DOT[R.riskOf(b.score)] } })) }] }];
  const last = [...(only ? [btn(`bi:view:${only}:r:0`, 'Ver su ficha', '🔍', { style: 1 })] : []), ...panelRow(gid, only)];
  await client.rest.post(Routes.channelMessages(ch), { body: { embeds: [embed], components: [...pick, ...(last.length ? [{ type: 1, components: last }] : [])], allowed_mentions: { parse: [] } }, files });
}

module.exports = { sheet, index, may, components, sendNew, sendRisk, sendReport, COLOR };
