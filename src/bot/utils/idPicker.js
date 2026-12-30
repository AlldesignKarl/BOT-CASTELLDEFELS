/**
 * Autocompletado para las opciones «id»: en vez de buscar el número a mano, sale la lista con lo último
 * (sorteos, encuestas, sanciones y sugerencias) y se filtra por número o por texto.
 */
const db = require('../../database');

const DAY = 86_400_000;
const when = (t) => {
  const d = Math.floor((Date.now() - Number(t)) / DAY);
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
};

const SOURCES = {
  giveawayOpen: ['SELECT id, prize AS t, created_at FROM giveaways WHERE guild_id = ? AND ended = 0 ORDER BY id DESC LIMIT 100', (r) => `#${r.id} · ${r.t}`],
  giveawayDone: ['SELECT id, prize AS t, created_at FROM giveaways WHERE guild_id = ? AND ended = 1 AND cancelled = 0 ORDER BY id DESC LIMIT 100', (r) => `#${r.id} · ${r.t} · ${when(r.created_at)}`],
  pollOpen: ['SELECT id, question AS t, created_at FROM polls WHERE guild_id = ? AND ended = 0 ORDER BY id DESC LIMIT 100', (r) => `#${r.id} · ${r.t}`],
  sanctionActive: ['SELECT id, type_name, reason AS t, created_at FROM sanctions WHERE guild_id = ? AND active = 1 ORDER BY id DESC LIMIT 200', (r) => `#${r.id} · ${r.type_name} · ${when(r.created_at)} · ${r.t}`],
  sanctionAll: ['SELECT id, type_name, reason AS t, created_at FROM sanctions WHERE guild_id = ? ORDER BY id DESC LIMIT 200', (r) => `#${r.id} · ${r.type_name} · ${when(r.created_at)} · ${r.t}`],
  exam: ['SELECT number AS id, user_name, exam_name, grade, created_at FROM exam_results WHERE guild_id = ? ORDER BY id DESC LIMIT 200', (r) => `#${r.id} · ${r.user_name} · ${r.exam_name} · ${String(r.grade).replace('.', ',')} · ${when(r.created_at)}`],
  suggestion: ["SELECT number AS id, title AS t, created_at FROM suggestions WHERE guild_id = ? ORDER BY CASE WHEN status = 'pendiente' THEN 0 ELSE 1 END, number DESC LIMIT 100", (r) => `#${r.id} · ${r.t}`],
};

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function suggestIds(interaction, source) {
  const [sql, label] = SOURCES[source];
  const q = plain(interaction.options.getFocused()).replace(/^#/, '').trim();
  const rows = await db.all(sql, interaction.guildId);
  return interaction.respond(rows
    .map((r) => ({ name: label(r).replace(/\s+/g, ' ').slice(0, 100), value: Number(r.id) }))
    .filter((c) => !q || plain(c.name).includes(q))
    .slice(0, 25));
}

module.exports = { suggestIds };
