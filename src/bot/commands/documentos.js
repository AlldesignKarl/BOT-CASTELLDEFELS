const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { reply } = require('../utils/embeds');
const docs = require('../modules/documents');

function checkEnabled(interaction, cfg) {
  if (cfg.documents.enabled) return true;
  reply.error(interaction, 'La documentación está desactivada en este servidor. Un administrador la puede activar en el panel del bot: **Documentación → Activado**.');
  return false;
}

/** Ver un documento: el propio siempre; el de otros solo los emisores (Gobierno, Policía, staff...). */
async function viewDoc(interaction, cfg, type) {
  const target = interaction.options.getUser('usuario') || interaction.user;
  const own = target.id === interaction.user.id;
  if (!own && !docs.isIssuer(interaction.member, cfg)) return reply.error(interaction, `Solo puedes ver tu propio ${docs.TYPE_NAMES[type].toLowerCase()}. Pide a la otra persona que te lo enseñe con \`publico:True\`.`);
  const doc = await docs.getDoc(interaction.guildId, target.id, type);
  if (!doc) return reply.error(interaction, own ? `No tienes ${docs.TYPE_NAMES[type].toLowerCase()}.` : `${target} no tiene ${docs.TYPE_NAMES[type].toLowerCase()}.`);
  const publico = interaction.options.getBoolean('publico');
  await interaction.deferReply({ flags: publico ? undefined : MessageFlags.Ephemeral });
  const member = await interaction.guild.members.fetch(target.id).catch(() => null);
  const payload = await docs.renderDoc(interaction.guild, member, doc);
  return interaction.editReply({ content: publico ? `🪪 <@${interaction.user.id}> muestra ${own ? 'su' : 'el'} ${docs.TYPE_NAMES[type].toLowerCase()}${own ? '' : ` de ${target}`}:` : undefined, ...payload, allowedMentions: { users: [] } });
}

const viewSub = (s, what) => s.setName('ver').setDescription(`Ver ${what}`)
  .addUserOption((o) => o.setName('usuario').setDescription('Ver el de otra persona (solo autoridades)'))
  .addBooleanOption((o) => o.setName('publico').setDescription('Enseñarlo en el canal (por defecto solo lo ves tú)'));

module.exports = [
  // ───────────────────────── /dni ─────────────────────────
  {
    category: 'Roleplay',
    data: new SlashCommandBuilder()
      .setName('dni')
      .setDescription('Documento Nacional de Identidad del roleplay')
      .addSubcommand((s) => s.setName('crear').setDescription('Crea el DNI de tu personaje')
        .addStringOption((o) => o.setName('nombre').setDescription('Nombre del personaje (ej: Lafu)').setRequired(true).setMinLength(2).setMaxLength(30))
        .addStringOption((o) => o.setName('apellidos').setDescription('Apellidos del personaje (ej: Rockstar Rollies)').setRequired(true).setMinLength(2).setMaxLength(40))
        .addIntegerOption((o) => o.setName('edad').setDescription('Edad del personaje').setRequired(true).setMinValue(14).setMaxValue(99))
        .addStringOption((o) => o.setName('sexo').setDescription('Sexo del personaje').setRequired(true)
          .addChoices({ name: 'Masculino', value: 'M' }, { name: 'Femenino', value: 'F' }, { name: 'Otro', value: 'X' }))
        .addStringOption((o) => o.setName('nacionalidad').setDescription('Nacionalidad (si no la pones: española)').setMaxLength(30))
        .addStringOption((o) => o.setName('fecha_nacimiento').setDescription('dd/mm/aaaa (opcional: si no, se calcula con la edad)').setMinLength(8).setMaxLength(10))
        .addUserOption((o) => o.setName('usuario').setDescription('De quién es el DNI (por defecto, tú; otra persona: solo autoridades)')))
      .addSubcommand((s) => viewSub(s, 'un DNI'))
      .addSubcommand((s) => s.setName('eliminar').setDescription('Elimina el DNI de alguien (solo autoridades)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))),
    async execute(interaction, { cfg }) {
      if (!checkEnabled(interaction, cfg)) return null;
      const sub = interaction.options.getSubcommand();
      if (sub === 'ver') return viewDoc(interaction, cfg, 'dni');
      if (sub === 'crear') {
        const o = interaction.options;
        const target = o.getUser('usuario') || interaction.user;
        if (target.bot) return reply.error(interaction, 'Los bots no tienen DNI. 🤖');
        // Sin datos (comando antiguo aún en caché de Discord): se abre el formulario
        if (!o.getString('nombre')) {
          if (await docs.getDoc(interaction.guildId, target.id, 'dni')) return reply.error(interaction, target.id === interaction.user.id ? 'Ya tienes DNI. Míralo con `/dni ver`.' : `${target} ya tiene DNI.`);
          return interaction.showModal(docs.dniModal(target.id));
        }
        return docs.issueDni(interaction, {
          targetRaw: target.id,
          nombre: o.getString('nombre'),
          apellidos: o.getString('apellidos'),
          edad: o.getInteger('edad'),
          sexo: o.getString('sexo'),
          nacionalidad: o.getString('nacionalidad'),
          fecha: o.getString('fecha_nacimiento'),
        });
      }
      if (sub === 'eliminar') {
        if (!docs.isIssuer(interaction.member, cfg)) return reply.error(interaction, 'Solo las autoridades pueden eliminar documentos.');
        const user = interaction.options.getUser('usuario');
        if (!await docs.deleteDoc(interaction.guildId, user.id, 'dni')) return reply.error(interaction, `${user} no tiene DNI.`);
        await docs.logDoc(interaction.guild, `🗑️ DNI de <@${user.id}> eliminado por <@${interaction.user.id}>.`, '#EF4444');
        return reply.success(interaction, `DNI de ${user} eliminado. Podrá crear uno nuevo.`);
      }
      return null;
    },
  },

  // ───────────────────────── /carnet ─────────────────────────
  {
    category: 'Roleplay',
    data: new SlashCommandBuilder()
      .setName('carnet')
      .setDescription('Carnet de conducir del roleplay')
      .addSubcommand((s) => s.setName('expedir').setDescription('Expide o amplía un carnet de conducir')
        .addStringOption((o) => o.setName('tipos').setDescription('Categorías separadas por comas, ej: B, A2').setRequired(true).setAutocomplete(true))
        .addUserOption((o) => o.setName('usuario').setDescription('A quién (por defecto, a ti si está permitido)')))
      .addSubcommand((s) => viewSub(s, 'un carnet de conducir'))
      .addSubcommand((s) => s.setName('puntos').setDescription('Suma o resta puntos del carnet (autoridades)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addIntegerOption((o) => o.setName('cantidad').setDescription('Ej: -4 para quitar 4 puntos, 2 para sumar').setRequired(true).setMinValue(-50).setMaxValue(50))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('retirar').setDescription('Retira o suspende un carnet (autoridades)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addStringOption((o) => o.setName('estado').setDescription('Nuevo estado').setRequired(true)
          .addChoices({ name: '🔴 Retirado', value: 'retirado' }, { name: '🟠 Suspendido', value: 'suspendido' }, { name: '🟢 Válido (devolver)', value: 'valido' }))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('eliminar').setDescription('Elimina el carnet de alguien (autoridades)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))),
    async autocomplete(interaction, { cfg }) {
      const value = interaction.options.getFocused();
      const parts = value.split(',').map((p) => p.trim());
      const last = (parts.pop() || '').toUpperCase();
      const done = parts.filter(Boolean).map((p) => p.toUpperCase());
      const prefix = done.length ? `${done.join(', ')}, ` : '';
      return interaction.respond(cfg.documents.carnetTypes
        .filter((t) => !done.includes(t.toUpperCase()) && t.toUpperCase().startsWith(last))
        .slice(0, 25)
        .map((t) => ({ name: `${prefix}${t}`.slice(0, 100), value: `${prefix}${t}`.slice(0, 100) })));
    },
    async execute(interaction, { cfg }) {
      if (!checkEnabled(interaction, cfg)) return null;
      const sub = interaction.options.getSubcommand();
      if (sub === 'ver') return viewDoc(interaction, cfg, 'carnet');
      const issuer = docs.isIssuer(interaction.member, cfg);

      if (sub === 'expedir') {
        const target = interaction.options.getUser('usuario') || interaction.user;
        const self = target.id === interaction.user.id;
        if (!issuer && !(self && cfg.documents.carnetSelfCreate)) return reply.error(interaction, 'El carnet de conducir lo expide una autoridad (autoescuela / DGT). Abre un ticket.');
        const valid = cfg.documents.carnetTypes.map((t) => t.toUpperCase());
        const cats = [...new Set(interaction.options.getString('tipos').split(/[,\s]+/).map((t) => t.trim().toUpperCase()).filter(Boolean))];
        const bad = cats.filter((c) => !valid.includes(c));
        if (!cats.length || bad.length) return reply.error(interaction, `Categorías no válidas: ${bad.join(', ') || '—'}. Disponibles: ${valid.join(', ')}`);
        const existing = await docs.getDoc(interaction.guildId, target.id, 'carnet');
        if (existing && existing.status !== 'valido' && !issuer) return reply.error(interaction, 'Tu carnet está retirado o suspendido.');
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          const categories = cats.map((c) => cfg.documents.carnetTypes.find((t) => t.toUpperCase() === c));
          const doc = await docs.issueCarnet({ guild: interaction.guild, issuer: interaction.user, targetId: target.id, categories });
          const member = await interaction.guild.members.fetch(target.id).catch(() => null);
          return interaction.editReply({ content: `✅ Carnet de conducir expedido a ${target}.`, ...(await docs.renderDoc(interaction.guild, member, doc)) });
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }

      if (!issuer) return reply.error(interaction, 'Solo las autoridades pueden hacer esto.');
      const user = interaction.options.getUser('usuario');
      const doc = await docs.getDoc(interaction.guildId, user.id, 'carnet');
      if (!doc) return reply.error(interaction, `${user} no tiene carnet de conducir.`);
      const motivo = interaction.options.getString('motivo');

      if (sub === 'puntos') {
        const delta = interaction.options.getInteger('cantidad');
        const puntos = Math.max(0, Math.min(15, (doc.data.puntos || 0) + delta));
        const status = puntos === 0 ? 'retirado' : doc.status;
        await docs.updateDoc(interaction.guildId, user.id, 'carnet', { data: { puntos }, status });
        await docs.logDoc(interaction.guild, `🚗 Puntos del carnet de <@${user.id}>: ${doc.data.puntos} → **${puntos}** (${delta > 0 ? '+' : ''}${delta}) por <@${interaction.user.id}>.${motivo ? `\nMotivo: ${motivo}` : ''}${puntos === 0 ? '\n🔴 Carnet retirado por pérdida total de puntos.' : ''}`, '#BE185D');
        return reply.success(interaction, `${user} ahora tiene **${puntos} puntos**.${puntos === 0 ? ' 🔴 El carnet queda **retirado** por pérdida de puntos.' : ''}`);
      }
      if (sub === 'retirar') {
        const estado = interaction.options.getString('estado');
        await docs.updateDoc(interaction.guildId, user.id, 'carnet', { status: estado, data: estado === 'valido' && !doc.data.puntos ? { puntos: cfg.documents.carnetPoints } : {} });
        await docs.logDoc(interaction.guild, `🚗 Carnet de <@${user.id}> → **${estado}** por <@${interaction.user.id}>.${motivo ? `\nMotivo: ${motivo}` : ''}`, '#BE185D');
        return reply.success(interaction, `Carnet de ${user} marcado como **${estado}**.`);
      }
      if (sub === 'eliminar') {
        await docs.deleteDoc(interaction.guildId, user.id, 'carnet');
        await docs.logDoc(interaction.guild, `🗑️ Carnet de <@${user.id}> eliminado por <@${interaction.user.id}>.`, '#EF4444');
        return reply.success(interaction, `Carnet de ${user} eliminado.`);
      }
      return null;
    },
  },

  // ───────────────────────── /licencia-armas ─────────────────────────
  {
    category: 'Roleplay',
    data: new SlashCommandBuilder()
      .setName('licencia-armas')
      .setDescription('Licencia de armas del roleplay')
      .addSubcommand((s) => s.setName('expedir').setDescription('Expide una licencia de armas')
        .addStringOption((o) => o.setName('tipo').setDescription('Tipo de licencia').setRequired(true).setAutocomplete(true))
        .addUserOption((o) => o.setName('usuario').setDescription('A quién (por defecto, a ti si está permitido)')))
      .addSubcommand((s) => viewSub(s, 'una licencia de armas'))
      .addSubcommand((s) => s.setName('retirar').setDescription('Retira, suspende o devuelve una licencia (autoridades)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addStringOption((o) => o.setName('estado').setDescription('Nuevo estado').setRequired(true)
          .addChoices({ name: '🔴 Retirada', value: 'retirado' }, { name: '🟠 Suspendida', value: 'suspendido' }, { name: '🟢 Válida (devolver)', value: 'valido' }))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('eliminar').setDescription('Elimina la licencia de alguien (autoridades)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))),
    async autocomplete(interaction, { cfg }) {
      const f = interaction.options.getFocused().toLowerCase();
      return interaction.respond(cfg.documents.armasTypes.filter((t) => t.toLowerCase().includes(f)).slice(0, 25).map((t) => ({ name: t.slice(0, 100), value: t.slice(0, 100) })));
    },
    async execute(interaction, { cfg }) {
      if (!checkEnabled(interaction, cfg)) return null;
      const sub = interaction.options.getSubcommand();
      if (sub === 'ver') return viewDoc(interaction, cfg, 'armas');
      const issuer = docs.isIssuer(interaction.member, cfg);
      if (sub === 'expedir') {
        const target = interaction.options.getUser('usuario') || interaction.user;
        const self = target.id === interaction.user.id;
        if (!issuer && !(self && cfg.documents.armasSelfCreate)) return reply.error(interaction, 'La licencia de armas la expide una autoridad. Abre un ticket.');
        const tipo = interaction.options.getString('tipo');
        if (!cfg.documents.armasTypes.includes(tipo)) return reply.error(interaction, 'Ese tipo de licencia no existe. Elige uno de la lista.');
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          const doc = await docs.issueArmas({ guild: interaction.guild, issuer: interaction.user, targetId: target.id, tipo });
          const member = await interaction.guild.members.fetch(target.id).catch(() => null);
          return interaction.editReply({ content: `✅ Licencia de armas expedida a ${target}.`, ...(await docs.renderDoc(interaction.guild, member, doc)) });
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }
      if (!issuer) return reply.error(interaction, 'Solo las autoridades pueden hacer esto.');
      const user = interaction.options.getUser('usuario');
      if (!await docs.getDoc(interaction.guildId, user.id, 'armas')) return reply.error(interaction, `${user} no tiene licencia de armas.`);
      if (sub === 'retirar') {
        const estado = interaction.options.getString('estado');
        await docs.updateDoc(interaction.guildId, user.id, 'armas', { status: estado });
        await docs.logDoc(interaction.guild, `🔫 Licencia de armas de <@${user.id}> → **${estado}** por <@${interaction.user.id}>.${interaction.options.getString('motivo') ? `\nMotivo: ${interaction.options.getString('motivo')}` : ''}`, '#166534');
        return reply.success(interaction, `Licencia de armas de ${user} marcada como **${estado}**.`);
      }
      if (sub === 'eliminar') {
        await docs.deleteDoc(interaction.guildId, user.id, 'armas');
        await docs.logDoc(interaction.guild, `🗑️ Licencia de armas de <@${user.id}> eliminada por <@${interaction.user.id}>.`, '#EF4444');
        return reply.success(interaction, `Licencia de armas de ${user} eliminada.`);
      }
      return null;
    },
  },
];
