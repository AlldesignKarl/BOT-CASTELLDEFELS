const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { reply } = require('../utils/embeds');
const cards = require('../modules/intelCards');
const intel = require('../modules/botIntel');
const R = require('../modules/intelRules');

module.exports = {
  category: 'Moderación',
  data: new SlashCommandBuilder().setName('botscan').setDescription('Ficha de seguridad de un bot: permisos, riesgos, nota e historial')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addUserOption((o) => o.setName('bot').setDescription('Un bot de este servidor'))
    .addStringOption((o) => o.setName('buscar').setDescription('Nombre o ID de cualquier bot visto por ASTRIX').setAutocomplete(true).setMaxLength(60)),

  async autocomplete(interaction, { cfg }) {
    if (!cfg.botIntel?.enabled || !cards.may(interaction.member, cfg)) return interaction.respond([]);
    const l = await intel.list(interaction.guildId, { q: interaction.options.getFocused(), where: 'all', size: 25 });
    return interaction.respond(l.bots.map((b) => ({ name: `${b.name} · ${b.score}/100 · ${R.RISK_NAME[b.risk]}`.slice(0, 100), value: b.id })));
  },

  async execute(interaction, { cfg }) {
    if (!cfg.botIntel?.enabled) return reply.error(interaction, 'Bot Intelligence está apagado en este servidor. Se enciende en el panel.');
    if (!cards.may(interaction.member, cfg)) return reply.error(interaction, 'Solo el staff puede ver las fichas de los bots.');
    const { client, guildId: gid } = interaction;
    const user = interaction.options.getUser('bot'); const text = (interaction.options.getString('buscar') || '').replace(/[<@!>]/g, '').trim();
    if (user && !user.bot) return reply.error(interaction, 'Esa cuenta es de una persona. Elige un bot.');
    if (user && user.id === client.user?.id) return reply.info(interaction, 'Ese soy yo 🙂. Elige otro bot.');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let id = user?.id || (intel.isId(text) ? text : null);
    if (!id && text) {
      const l = await intel.list(gid, { q: text, where: 'all', size: 2 });
      if (!l.total) return interaction.editReply({ content: `🔎 No tengo ningún bot que se llame «${text.slice(0, 60)}». Prueba con su ID.` });
      if (l.total === 1) id = l.bots[0].id;
      else return interaction.editReply({ content: '🔎 Hay varios bots con ese nombre. Elige uno de la lista que sale al escribir en «buscar».' });
    }
    if (!id) return interaction.editReply(await cards.index(client, cfg, gid));
    // Está aquí y aún no tiene ficha de este servidor: se mira ahora
    if (user && !(await intel.card(gid, id))?.here) await intel.scan(client, gid, { only: id, by: interaction.user.username, cfg }).catch((e) => { if (!e?.status) console.error('[botscan]', e); });
    return interaction.editReply(await cards.sheet(client, cfg, gid, id));
  },
};
