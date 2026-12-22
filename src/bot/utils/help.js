/**
 * /ayuda: portada con todas las categorías y una página por categoría, con los comandos en azul para
 * pulsarlos directamente (</comando:id>). La usan el comando y el menú de abajo.
 */
const { Routes, StringSelectMenuBuilder } = require('discord.js');
const db = require('../../database');
const { makeEmbed } = require('./embeds');
const { row, linkButton } = require('./helpers');

const CATS = {
  Comunidad: ['🎉', 'Sorteos, encuestas, eventos, sugerencias…'],
  Economía: ['💰', 'Banco, trabajo, tienda y ranking'],
  Roleplay: ['🪪', 'DNI, carnet y documentos de rol'],
  Moderación: ['🔨', 'Sanciones, avisos y limpieza'],
  Staff: ['👑', 'Equipo, valoraciones e inactividades'],
  Solicitudes: ['📝', 'Postulaciones y peticiones'],
  Tickets: ['🎫', 'Soporte por ticket'],
  Soporte: ['🆘', 'Tickets y ayuda del staff'],
  Eventos: ['📅', 'Servidor abierto, votaciones y eventos'],
  IA: ['🧠', 'Pregunta a la inteligencia artificial'],
  Configuración: ['⚙️', 'Ajustes del bot'],
};
const HOME = '__inicio';
const catOf = (c) => c.category || 'Otros';
const isSlash = (c) => (c.data.toJSON().type || 1) === 1;

const memo = new Map(); // servidor → { ids, at }
/** Ids de los comandos registrados en el servidor (para poder pulsarlos). Si no se saben, salen en texto. */
async function commandIds(client, guildId) {
  const m = memo.get(guildId);
  if (m && Date.now() - m.at < 10 * 60_000) return m.ids;
  const key = `cmdids:${guildId}`;
  let ids = await db.kvGet(key).catch(() => null);
  if (!ids) {
    ids = {};
    const app = client.application?.id || client.user?.id || process.env.CLIENT_ID;
    const list = await Promise.race([
      client.rest.get(Routes.applicationGuildCommands(app, guildId)).catch(() => []),
      new Promise((r) => { setTimeout(() => r([]), 900); }),
    ]);
    for (const c of Array.isArray(list) ? list : []) if ((c.type || 1) === 1) ids[c.name] = c.id;
    if (Object.keys(ids).length) await db.kvSet(key, ids, 3_600_000).catch(() => {});
  }
  if (memo.size > 500) memo.clear();
  memo.set(guildId, { ids, at: Date.now() });
  return ids;
}

function line(json, ids) {
  const id = ids[json.name];
  const ref = (sub) => (id ? `</${json.name}${sub ? ` ${sub}` : ''}:${id}>` : `**/${json.name}${sub ? ` ${sub}` : ''}**`);
  const subs = [];
  for (const o of json.options || []) {
    if (o.type === 1) subs.push([o.name, o.description]);
    if (o.type === 2) for (const s of o.options || []) subs.push([`${o.name} ${s.name}`, s.description]);
  }
  if (!subs.length) return `${ref()}\n-# ${json.description}`;
  return `${subs.map(([n, d]) => `${ref(n)}\n-# ${d}`).join('\n')}`;
}

function menu(cats, current) {
  return new StringSelectMenuBuilder().setCustomId('help:cat').setPlaceholder('📂 Elige una categoría')
    .addOptions([
      { label: 'Inicio', value: HOME, description: 'Todas las categorías', emoji: { name: '🏠' }, default: current === HOME },
      ...cats.slice(0, 24).map((c) => ({ label: c, value: c, description: CATS[c]?.[1]?.slice(0, 100), emoji: { name: CATS[c]?.[0] || '📂' }, default: c === current })),
    ]);
}

async function helpPayload({ client, guildId, cfg, commands, cat = HOME }) {
  const slash = commands.filter(isSlash);
  const cats = [...new Set(slash.map(catOf))];
  const list = cats.includes(cat) ? slash.filter((c) => catOf(c) === cat) : null;
  const base = (() => { try { return require('./storedImages').publicBase(); } catch { return null; } })();
  const comps = [row(menu(cats, list ? cat : HOME))];
  if (base) comps.push(row(linkButton(base, 'Panel de control', '🖥️')));
  if (!list) {
    const per = (c) => slash.filter((x) => catOf(x) === c).length;
    return {
      embeds: [makeEmbed(cfg, {
        title: '👋 ¿En qué te ayudo?',
        description: `Tengo **${slash.length} comandos** repartidos en **${cats.length} categorías**.\nElige una en el menú de abajo y pulsa el comando que quieras usar.`,
        color: cfg.general.embedColor,
        image: base ? `${base}/banner/ayuda.jpg` : null,
        fields: cats.slice(0, 24).map((c) => ({ name: `${CATS[c]?.[0] || '📂'} ${c}`, value: `${CATS[c]?.[1] || 'Otros comandos'}\n-# ${per(c)} ${per(c) === 1 ? 'comando' : 'comandos'}`, inline: true })),
      })],
      components: comps,
    };
  }
  const ids = await commandIds(client, guildId);
  let text = '';
  let more = 0;
  for (const c of list) {
    const l = line(c.data.toJSON(), ids);
    if (text.length + l.length + 2 > 3900) { more++; continue; }
    text += `${text ? '\n' : ''}${l}`;
  }
  return {
    embeds: [makeEmbed(cfg, {
      title: `${CATS[cat]?.[0] || '📂'} ${cat}`,
      color: cfg.general.embedColor,
      description: `${text}${more ? `\n\n…y ${more} más: escribe \`/\` para verlos todos.` : ''}`,
      footer: Object.keys(ids).length ? 'Pulsa un comando para usarlo' : undefined,
    })],
    components: comps,
  };
}

module.exports = { helpPayload, HOME };
