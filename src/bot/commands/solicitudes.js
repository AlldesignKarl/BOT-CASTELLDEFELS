const { SlashCommandBuilder, ChannelType, MessageFlags } = require('discord.js');
const { reply, makeEmbed } = require('../utils/embeds');
const { canUse, outranks, memberCanAssignRole } = require('../utils/permissions');
const { ts } = require('../utils/time');
const req = require('../modules/requests');
const exams = require('../modules/exams');

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

module.exports = [
  // ───────────────────────── /rol ─────────────────────────
  {
    category: 'Solicitudes',
    data: new SlashCommandBuilder().setName('rol').setDescription('Solicitar, dar o quitar roles')
      .addSubcommand((s) => s.setName('solicitar').setDescription('Solicita un rol al staff')
        .addRoleOption((o) => o.setName('rol').setDescription('Rol que quieres').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('¿Por qué lo necesitas?').setRequired(true).setMaxLength(500)))
      .addSubcommand((s) => s.setName('solicitar-quitar').setDescription('Pide que te quiten un rol')
        .addRoleOption((o) => o.setName('rol').setDescription('Rol que quieres que te quiten').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(500)))
      .addSubcommand((s) => s.setName('dar').setDescription('Da un rol a un usuario (staff)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addRoleOption((o) => o.setName('rol').setDescription('Rol').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('quitar').setDescription('Quita un rol a un usuario (staff)')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addRoleOption((o) => o.setName('rol').setDescription('Rol').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('disponibles').setDescription('Roles que se pueden solicitar')),
    async execute(interaction, { cfg }) {
      const sub = interaction.options.getSubcommand();
      const role = interaction.options.getRole('rol');
      if (sub === 'disponibles') {
        const list = cfg.roleRequests.requestableRoles.filter((r) => interaction.guild.roles.cache.has(r));
        return reply.info(interaction, list.length ? `**Roles que puedes solicitar:**\n${list.map((r) => `• <@&${r}>`).join('\n')}` : 'No hay roles configurados para solicitar.');
      }
      if (sub === 'solicitar' || sub === 'solicitar-quitar') {
        try {
          const r = await req.createRoleRequest({ guild: interaction.guild, member: interaction.member, role, action: sub === 'solicitar' ? 'add' : 'remove', reason: interaction.options.getString('motivo') });
          return reply.success(interaction, `Solicitud **#${r.id}** enviada al staff. Te avisaremos por privado. 📬`);
        } catch (err) {
          return reply.error(interaction, err.message);
        }
      }
      if (!canUse(interaction.member, cfg, cfg.roleRequests.allowedRoles, 'admin')) return reply.error(interaction, 'No tienes permiso para dar o quitar roles.');
      const member = interaction.options.getMember('usuario');
      if (!member) return reply.error(interaction, 'Ese usuario no está en el servidor.');
      if (member.id !== interaction.user.id && !outranks(interaction.member, member)) return reply.error(interaction, 'No puedes gestionar a alguien con un rol igual o superior al tuyo.');
      if (!memberCanAssignRole(interaction.member, role, cfg)) return reply.error(interaction, 'Ese rol está por encima del tuyo.');
      const add = sub === 'dar';
      if (add === member.roles.cache.has(role.id)) return reply.error(interaction, add ? `${member} ya tiene ${role}.` : `${member} no tiene ${role}.`);
      try {
        await req.giveOrTakeRole({ guild: interaction.guild, moderator: interaction.member, member, role, add, reason: interaction.options.getString('motivo') });
        return reply.success(interaction, add ? `Rol ${role} dado a ${member}.` : `Rol ${role} quitado a ${member}.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  // ───────────────────────── Donaciones ─────────────────────────
  {
    category: 'Solicitudes',
    data: new SlashCommandBuilder().setName('donaciones').setDescription('Muestra o publica el panel de donaciones')
      .addBooleanOption((o) => o.setName('publicar').setDescription('Publicarlo en el canal de donaciones (Administración)'))
      .addChannelOption((o) => o.setName('canal').setDescription('Canal donde publicarlo').addChannelTypes(...TEXT_CHANNELS)),
    async execute(interaction, { cfg }) {
      if (!interaction.options.getBoolean('publicar')) return interaction.reply({ ...req.donationsPayload(interaction.guild), flags: MessageFlags.Ephemeral });
      if (!canUse(interaction.member, cfg, cfg.donations.managerRoles, 'admin')) return reply.error(interaction, 'No tienes permiso para publicar el panel.');
      try {
        const ch = await req.publishDonations(interaction.guild, interaction.options.getChannel('canal')?.id);
        return reply.success(interaction, `Panel de donaciones publicado en <#${ch.id}>.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },
  {
    category: 'Solicitudes',
    data: new SlashCommandBuilder().setName('donador').setDescription('Gestiona los donadores')
      .addSubcommand((s) => s.setName('agregar').setDescription('Registra una donación')
        .addUserOption((o) => o.setName('usuario').setDescription('Donador').setRequired(true))
        .addStringOption((o) => o.setName('nivel').setDescription('Nivel de donación').setRequired(true).setAutocomplete(true))
        .addStringOption((o) => o.setName('cantidad').setDescription('Cantidad donada (ej: 10€)').setMaxLength(30))
        .addStringOption((o) => o.setName('nota').setDescription('Nota interna').setMaxLength(300)))
      .addSubcommand((s) => s.setName('quitar').setDescription('Quita el estado de donador')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addStringOption((o) => o.setName('nivel').setDescription('Solo este nivel (vacío = todos)').setAutocomplete(true)))
      .addSubcommand((s) => s.setName('lista').setDescription('Lista de donadores activos')),
    async autocomplete(interaction, { cfg }) {
      const f = interaction.options.getFocused().toLowerCase();
      return interaction.respond(cfg.donations.tiers.filter((t) => t.name.toLowerCase().includes(f)).slice(0, 25)
        .map((t) => ({ name: `${t.emoji || ''} ${t.name} · ${t.price}`.trim().slice(0, 100), value: t.key })));
    },
    async execute(interaction, { cfg }) {
      if (!canUse(interaction.member, cfg, cfg.donations.managerRoles, 'admin')) return reply.error(interaction, 'No tienes permiso para gestionar donadores.');
      const sub = interaction.options.getSubcommand();
      if (sub === 'lista') {
        const list = await req.listDonors(interaction.guildId);
        const byTier = cfg.donations.tiers.map((t) => {
          const users = [...new Set(list.filter((d) => d.tier_key === t.key).map((d) => `<@${d.user_id}>`))];
          return { name: `${t.emoji || '💎'} ${t.name} (${users.length})`, value: users.join(', ').slice(0, 1024) || '*Nadie*' };
        });
        return interaction.reply({ embeds: [makeEmbed(cfg, { title: '💎 Donadores', color: cfg.donations.color, fields: byTier, description: `Total de donaciones activas: **${list.length}**` })], flags: MessageFlags.Ephemeral });
      }
      const member = interaction.options.getMember('usuario');
      if (!member) return reply.error(interaction, 'Ese usuario no está en el servidor.');
      try {
        if (sub === 'agregar') {
          const { tier, warnings } = await req.addDonor({ guild: interaction.guild, moderator: interaction.user, member, tierKey: interaction.options.getString('nivel'), amount: interaction.options.getString('cantidad'), note: interaction.options.getString('nota') });
          return reply.success(interaction, `${member} registrado como donador **${tier.name}**. 💖${warnings.length ? `\n⚠️ ${warnings.join('\n⚠️ ')}` : ''}`);
        }
        const n = await req.removeDonor({ guild: interaction.guild, member, tierKey: interaction.options.getString('nivel') });
        return reply.success(interaction, `Se han retirado ${n} donación(es) de ${member}.`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },

  // ───────────────────────── Accesorios / texturas ─────────────────────────
  ...['accesorio', 'textura'].map((type) => ({
    category: 'Solicitudes',
    data: new SlashCommandBuilder().setName(`solicitar-${type}`).setDescription(`Solicita ${type === 'accesorio' ? 'un accesorio' : 'una textura'} personalizada`),
    async execute(interaction, { cfg }) {
      if (!cfg.requests[`${type}Enabled`]) return reply.error(interaction, `Las solicitudes de ${type}s están desactivadas.`);
      if (!cfg.requests[`${type}Channel`]) return reply.error(interaction, `No hay canal de solicitudes de ${type}s configurado. Avisa al staff.`);
      const db = require('../../database');
      const last = (await db.get("SELECT created_at FROM requests WHERE guild_id = ? AND user_id = ? AND type = ? ORDER BY id DESC LIMIT 1", interaction.guildId, interaction.user.id, type));
      if (last && last.created_at > Date.now() - 2 * 60_000) return reply.error(interaction, `Espera un poco antes de enviar otra solicitud (podrás ${ts(last.created_at + 2 * 60_000, 'R')}).`);
      return interaction.showModal(req.requestModal(type));
    },
  })),

  // ───────────────────────── /nota ─────────────────────────
  {
    category: 'Solicitudes',
    data: new SlashCommandBuilder().setName('nota').setDescription('Notas de las oposiciones')
      .addSubcommand((s) => s.setName('ver').setDescription('Mira tus notas')
        .addUserOption((o) => o.setName('persona').setDescription('Ver las de otra persona (equipo)')))
      .addSubcommand((s) => s.setName('poner').setDescription('Pon una nota y publícala (equipo)')
        .addStringOption((o) => o.setName('oposicion').setDescription('Qué oposición').setRequired(true).setAutocomplete(true))
        .addUserOption((o) => o.setName('persona').setDescription('A quién').setRequired(true))
        .addStringOption((o) => o.setName('nota').setDescription('Ej: 8 u 8,5').setRequired(true).setMaxLength(10))
        .addStringOption((o) => o.setName('comentario').setDescription('Lo que quieras decirle').setMaxLength(600))
        .addStringOption((o) => o.setName('convocatoria').setDescription('Ej: Enero, 1.ª convocatoria…').setMaxLength(60)))
      .addSubcommand((s) => s.setName('corregir').setDescription('Cambia una nota ya publicada (equipo)')
        .addIntegerOption((o) => o.setName('numero').setDescription('Qué nota').setRequired(true).setAutocomplete(true).setMinValue(1))
        .addStringOption((o) => o.setName('nota').setDescription('La nota buena').setRequired(true).setMaxLength(10))
        .addStringOption((o) => o.setName('comentario').setDescription('Vacío = se queda el que tenía').setMaxLength(600)))
      .addSubcommand((s) => s.setName('anular').setDescription('Borra una nota y la quita del canal (equipo)')
        .addIntegerOption((o) => o.setName('numero').setDescription('Qué nota').setRequired(true).setAutocomplete(true).setMinValue(1))),
    async autocomplete(interaction, { cfg }) {
      if (!exams.canGrade(interaction.member, cfg)) return interaction.respond([]);
      if (interaction.options.getFocused(true).name === 'numero') return require('../utils/idPicker').suggestIds(interaction, 'exam');
      const q = String(interaction.options.getFocused()).toLowerCase();
      return interaction.respond(exams.examsOf(cfg).filter((e) => !q || e.name.toLowerCase().includes(q)).slice(0, 25).map((e) => ({ name: e.name.slice(0, 100), value: e.key })));
    },
    async execute(interaction, { cfg }) {
      const { options, guild, user } = interaction;
      const sub = options.getSubcommand();
      const can = exams.canGrade(interaction.member, cfg);
      if (!cfg.exams.enabled) return reply.info(interaction, 'Las notas de oposiciones están desactivadas en este servidor.');
      if (sub === 'ver') {
        const who = options.getUser('persona') || user;
        if (who.id !== user.id && !can) return reply.error(interaction, 'Solo el equipo puede ver las notas de otra persona.');
        const rows = await exams.ofUser(guild.id, who.id);
        if (!rows.length) return reply.info(interaction, who.id === user.id ? 'Todavía no tienes ninguna nota.' : `${who} no tiene ninguna nota.`);
        return interaction.reply({
          embeds: [makeEmbed(cfg, {
            title: who.id === user.id ? '🎓 Tus notas' : `🎓 Notas de ${rows[0].user_name}`, color: cfg.exams.color,
            description: rows.map((r) => `${r.passed ? '✅' : '❌'} **${r.exam_name}**${cfg.exams.showGrade === false && !can ? ` · ${r.passed ? 'APTO' : 'NO APTO'}` : ` · **${exams.show(r.grade)}** / ${exams.show(r.max)}`}\n-# N.º ${r.number}${r.call ? ` · ${r.call}` : ''} · ${ts(r.created_at, 'D')}`).join('\n'),
          })],
          flags: MessageFlags.Ephemeral,
        });
      }
      if (!can) return reply.error(interaction, 'Solo el equipo puede poner notas.');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const tail = (w) => (w.length ? `\n⚠️ ${w.join('\n⚠️ ')}` : '');
      try {
        if (sub === 'poner') {
          const who = options.getUser('persona');
          if (who.id === user.id && !exams.isAdmin(interaction.member, cfg)) throw new Error('No puedes ponerte nota a ti mismo.');
          const r = await exams.publish(guild, { key: options.getString('oposicion'), call: options.getString('convocatoria') || '', by: user.id, people: [{ id: who.id, name: who.username, grade: options.getString('nota'), comment: options.getString('comentario') }] });
          return await reply.success(interaction, `${r.hidden ? 'Guardada. No sale en el canal porque no ha aprobado y así lo tienes puesto.' : `Nota publicada en <#${r.channel.id}>.`}${tail(r.warnings)}`);
        }
        const number = options.getInteger('numero');
        const cur = await exams.byNumber(guild.id, number);
        if (cur?.user_id === user.id && !exams.isAdmin(interaction.member, cfg)) throw new Error('No puedes tocar tu propia nota.');
        const r = sub === 'corregir' ? await exams.correct(guild, number, { grade: options.getString('nota'), comment: options.getString('comentario'), by: user.id }) : await exams.annul(guild, number);
        return await reply.success(interaction, `${sub === 'corregir' ? `Corregida: **${r.r.user_name}** tiene un **${exams.show(r.r.grade)}** (${r.r.passed ? 'APTO' : 'NO APTO'}).` : `Nota de **${r.r.user_name}** anulada.`}${tail(r.warnings)}`);
      } catch (err) {
        return reply.error(interaction, err.message);
      }
    },
  },
];
