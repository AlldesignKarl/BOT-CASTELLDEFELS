/** /simulacro: el resultado del simulacro de ataque (drill.js) en Discord, con el botón para arreglar lo que falla. */
const { MessageFlags } = require('discord.js');
const guard = require('./guard');
const drill = require('./drill');
const { terminal } = require('../utils/secStyle');
const { BLACK } = require('../utils/secStyle');
const { securityAttachment } = require('../utils/securityCard');

const MARK = { ok: '🟢', half: '🟠', bad: '🔴' };

async function payload(r, { canFix = false, gid, note = null } = {}) {
  const full = r.held === r.total;
  const banner = await securityAttachment('drill', {
    title: `AGUANTA ${r.held} DE ${r.total}`, sub: `Simulacro de ataque · ${String(r.server.name).slice(0, 40)}`, accent: full ? '#22C55E' : r.held >= r.total * .7 ? '#F5A524' : '#EF4444',
    pills: full ? [['SERVIDOR BLINDADO', '#22C55E']] : [[`${r.held} FRENADOS`, '#22C55E'], ...(r.half ? [[`${r.half} A MEDIAS`, '#F5A524']] : []), ...(r.total - r.held - r.half ? [[`${r.total - r.held - r.half} PASARÍAN`, '#EF4444']] : [])],
  }).catch(() => null);
  const line = (x) => `${MARK[x.state]} **${x.name}**\n> ${x.end}${x.state !== 'bad' && x.at > 1 ? ` · en el nº ${x.at} de ${x.tried} ${x.unit}` : ''}${x.why ? `\n> ${x.why}` : ''}`;
  const fields = [];
  for (const [state, title] of [['bad', '🔴 Pasarían'], ['half', '🟠 A medias'], ['ok', '🟢 Frenados']]) {
    let chunk = ''; let first = true;
    const flush = () => { if (chunk) { fields.push({ name: first ? title : '\u200b', value: chunk.slice(0, 1024) }); first = false; chunk = ''; } };
    for (const x of r.list.filter((y) => y.state === state)) { const t = line(x); if (chunk.length + t.length > 1000) flush(); chunk += `${chunk ? '\n' : ''}${t}`; }
    flush();
  }
  const base = require('../utils/storedImages').publicBase();
  const buttons = [
    canFix && r.fixable ? { type: 2, style: 3, custom_id: 'drill:fix', label: 'Arreglar lo que falla', emoji: { name: '🛡️' } } : null,
    { type: 2, style: 2, custom_id: 'drill:again', label: 'Repetir', emoji: { name: '🔄' } },
    base ? { type: 2, style: 5, url: `${base}/#/g/${gid}/simulacro`, label: 'Verlo en directo' } : null,
  ].filter(Boolean);
  return {
    embeds: [{
      title: '⚔️ Simulacro de ataque', color: BLACK,
      description: [terminal([
        ['rojo', `▌ ${r.total} ATAQUES CONTRA ${String(r.server.name).slice(0, 40).toUpperCase()}`],
        [full ? 'verde' : 'amarillo', `▌ AGUANTA ${r.held} DE ${r.total} [${'█'.repeat(r.held)}${'░'.repeat(r.total - r.held)}]`],
      ]), note, full ? '🛡️ **Ningún ataque pasa.** Es lo que haría ASTRIX hoy con tus ajustes.' : 'Es lo que haría ASTRIX hoy con tus ajustes. No se ha tocado nada del servidor.'].filter(Boolean).join('\n'),
      fields, image: banner ? { url: banner.url } : undefined, footer: { text: 'ASTRIX Security · Simulacro' }, timestamp: new Date().toISOString(),
    }],
    components: [{ type: 1, components: buttons }], files: banner ? [banner.file] : [], attachments: [],
  };
}

async function reply(interaction, cfg, note = null) {
  const { client, guildId: gid } = interaction;
  const canFix = guard.canEditSecurity(cfg, interaction.user.id, interaction.guild?.ownerId);
  return interaction.editReply(await payload(await drill.run(client, gid, cfg), { canFix, gid, note }));
}

const components = {
  drill: async (interaction, action, _args, { cfg }) => {
    const no = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    if (!require('../utils/permissions').isStaff(interaction.member, cfg)) return no('🔒 Solo el staff puede usar el simulacro.');
    if (action === 'fix' && !guard.canEditSecurity(cfg, interaction.user.id, interaction.guild?.ownerId)) return no('🔒 Solo el dueño del servidor y las personas de confianza pueden arreglar la seguridad.');
    await interaction.deferUpdate();
    let note = null;
    if (action === 'fix') {
      const r = await drill.fix(interaction.client, interaction.guild).catch((err) => ({ done: [], failed: [err.message] }));
      note = r.failed.length ? `❌ **Sin poder:** ${r.failed.join(' · ').slice(0, 300)}` : '🛠️ **Arreglado.** Así queda ahora:';
    }
    return reply(interaction, require('../../config').getConfig(interaction.guildId), note);
  },
};

module.exports = { payload, reply, components };
