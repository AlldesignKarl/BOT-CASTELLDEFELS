/**
 * Comandos con IA (⭐ Premium · módulo «IA de ASTRIX»): /pregunta, /informe, /evento-rol, /noticia.
 * Todos responden al momento (Discord avisa al bot de cada comando).
 */
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { reply, makeEmbed } = require('../utils/embeds');
const brand = require('../../brand');

const ai = () => require('../modules/ai');
const clip = (t, n) => (String(t || '').length > n ? `${String(t).slice(0, n - 1)}…` : String(t || ''));

/** Comprueba que la IA y la función estén disponibles. Devuelve el motivo si no. */
function unavailable(cfg, flag, label) {
  if (!ai().hasKey()) return 'La IA todavía no está conectada. El creador del bot tiene que poner una clave de IA en el hosting del bot (GEMINI_API_KEY, gratis en aistudio.google.com/apikey).';
  if (!cfg.ai?.enabled) return 'La IA de ASTRIX está desactivada en este servidor (panel → IA de ASTRIX).';
  if (cfg.ai[flag] === false) return `${label} está desactivado en este servidor (panel → IA de ASTRIX).`;
  return null;
}

const failText = (err) => (err?.code ? err.message : 'La IA no ha podido responder ahora mismo. Prueba en un momento.');

module.exports = [
  // ───────────────────────── /pregunta ─────────────────────────
  {
    category: 'IA',
    data: new SlashCommandBuilder().setName('pregunta').setDescription('Pregúntale a la IA una duda sobre la normativa del servidor')
      .addStringOption((o) => o.setName('duda').setDescription('Ej: ¿puedo atracar un banco con 2 policías conectados?').setRequired(true).setMaxLength(500))
      .addBooleanOption((o) => o.setName('publica').setDescription('Que la respuesta la vea todo el canal (por defecto solo tú)')),
    async execute(interaction, { cfg }) {
      const no = unavailable(cfg, 'askRules', '/pregunta');
      if (no) return reply.info(interaction, no);
      const q = interaction.options.getString('duda');
      const pub = interaction.options.getBoolean('publica') === true;
      await interaction.deferReply(pub ? {} : { flags: MessageFlags.Ephemeral });
      const rules = String(cfg.rules?.content || '').trim();
      let answer;
      try {
        answer = await ai().chat({
          gid: interaction.guildId, cfg, maxTokens: 600,
          system: 'Eres el asistente de normativa de un servidor de rol de Discord. Responde la duda usando SOLO la normativa que te dan. Si la normativa no lo dice claramente, dilo y recomienda abrir un ticket al staff. Cita el número o el nombre de la norma cuando puedas. Máximo 1200 caracteres.',
          user: `NORMATIVA DEL SERVIDOR:\n${rules ? rules.slice(0, 9000) : '(el servidor no ha escrito normativa en el panel)'}\n\nDUDA DEL JUGADOR:\n${q}`,
        });
      } catch (err) {
        return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '🤖 IA no disponible', description: failText(err), color: '#F59E0B' })] });
      }
      return interaction.editReply({
        embeds: [makeEmbed(cfg, {
          title: '📜 Duda sobre la normativa',
          description: `**❓ ${clip(q, 300)}**\n\n${clip(answer, 3500)}`,
          footer: `🤖 Respuesta de la IA de ${brand.name} · Si hay dudas, manda el staff`,
        })],
        allowedMentions: { parse: [] },
      });
    },
  },

  // ───────────────────────── /informe ─────────────────────────
  {
    category: 'IA',
    data: new SlashCommandBuilder().setName('informe').setDescription('Convierte tus notas en un informe o atestado formal (rol)')
      .addStringOption((o) => o.setName('tipo').setDescription('Tipo de informe').setRequired(true).addChoices(
        { name: '👮 Atestado policial', value: 'policial' },
        { name: '🚑 Informe sanitario', value: 'sanitario' },
        { name: '🚒 Informe de bomberos', value: 'bomberos' },
        { name: '📋 Informe de incidente', value: 'incidente' },
      ))
      .addStringOption((o) => o.setName('notas').setDescription('Lo que ha pasado, en notas rápidas').setRequired(true).setMaxLength(1500))
      .addBooleanOption((o) => o.setName('privado').setDescription('Que solo lo veas tú (por defecto se publica aquí)')),
    async execute(interaction, { cfg }) {
      const no = unavailable(cfg, 'policeReports', '/informe');
      if (no) return reply.info(interaction, no);
      const tipo = interaction.options.getString('tipo');
      const notes = interaction.options.getString('notas');
      const priv = interaction.options.getBoolean('privado') === true;
      await interaction.deferReply(priv ? { flags: MessageFlags.Ephemeral } : {});
      const names = { policial: 'atestado policial', sanitario: 'informe sanitario', bomberos: 'informe de bomberos', incidente: 'informe de incidente' };
      let text;
      try {
        text = await ai().chat({
          gid: interaction.guildId, cfg, maxTokens: 900, temperature: 0.4,
          system: `Redactas documentos de rol (ficción) para un servidor de Roblox ER:LC. Convierte las notas en un ${names[tipo]} formal y ordenado, con apartados en negrita (por ejemplo: Hechos, Implicados, Actuación, Conclusión). No inventes nombres, horas ni datos que no estén en las notas: si falta algo, pon «no consta». Usa formato de Discord. Máximo 3000 caracteres.`,
          user: notes,
        });
      } catch (err) {
        return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '🤖 IA no disponible', description: failText(err), color: '#F59E0B' })] });
      }
      const icons = { policial: '👮', sanitario: '🚑', bomberos: '🚒', incidente: '📋' };
      return interaction.editReply({
        embeds: [makeEmbed(cfg, {
          title: `${icons[tipo]} ${names[tipo][0].toUpperCase()}${names[tipo].slice(1)}`,
          description: clip(text, 4000),
          fields: [{ name: '✍️ Redactado por', value: `<@${interaction.user.id}>`, inline: true }],
          footer: `🤖 Redactado con la IA de ${brand.name} a partir de las notas del agente`,
        })],
        allowedMentions: { parse: [] },
      });
    },
  },

  // ───────────────────────── /evento-rol ─────────────────────────
  {
    category: 'IA',
    data: new SlashCommandBuilder().setName('evento-rol').setDescription('Ideas de eventos de rol para el servidor (staff)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addStringOption((o) => o.setName('tema').setDescription('Opcional: atraco, persecución, incendio, fiesta…').setMaxLength(200)),
    async execute(interaction, { cfg }) {
      const no = unavailable(cfg, 'rpEvents', '/evento-rol');
      if (no) return reply.info(interaction, no);
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      let text;
      try {
        text = await ai().chat({
          gid: interaction.guildId, cfg, maxTokens: 900, temperature: 0.8,
          system: 'Eres guionista de eventos para un servidor de rol de Roblox ER:LC (policía, sanitarios, bomberos, civiles). Propón 3 eventos originales y fáciles de montar. Para cada uno: título, resumen, qué hace cada facción, cuántos staff hacen falta y un giro inesperado. Formato de Discord, máximo 3500 caracteres.',
          user: interaction.options.getString('tema') ? `Tema: ${interaction.options.getString('tema')}` : 'Tema libre.',
        });
      } catch (err) {
        return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '🤖 IA no disponible', description: failText(err), color: '#F59E0B' })] });
      }
      return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '🎬 Ideas de eventos de rol', description: clip(text, 4000), footer: `🤖 IA de ${brand.name} · solo lo ves tú` })] });
    },
  },

  // ───────────────────────── /noticia ─────────────────────────
  {
    category: 'IA',
    data: new SlashCommandBuilder().setName('noticia').setDescription('Escribe y publica una noticia del servidor, como un periódico (staff)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addStringOption((o) => o.setName('hechos').setDescription('Qué ha pasado (ej: atraco al banco central, 3 detenidos)').setRequired(true).setMaxLength(800))
      .addStringOption((o) => o.setName('estilo').setDescription('Tono de la noticia').addChoices(
        { name: '📰 Serio', value: 'serio' },
        { name: '📺 Sensacionalista', value: 'sensacionalista' },
        { name: '😂 Humor', value: 'humor' },
      )),
    async execute(interaction, { cfg }) {
      const no = unavailable(cfg, 'rpEvents', '/noticia');
      if (no) return reply.info(interaction, no);
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const estilo = interaction.options.getString('estilo') || 'serio';
      let data;
      try {
        data = await ai().chat({
          gid: interaction.guildId, cfg, json: true, maxTokens: 700, temperature: 0.7,
          system: `Eres periodista del periódico de un servidor de rol (ficción). Escribe una noticia con tono ${estilo} a partir de los hechos. No inventes nombres de jugadores. Responde SOLO con JSON: {"titular": "...", "entradilla": "una frase", "cuerpo": "2-4 párrafos con formato de Discord"}.`,
          user: interaction.options.getString('hechos'),
        });
      } catch (err) {
        return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '🤖 IA no disponible', description: failText(err), color: '#F59E0B' })] });
      }
      if (!data?.titular) return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '🤖 Sin noticia', description: 'La IA no ha devuelto una noticia válida. Prueba otra vez.', color: '#F59E0B' })] });
      const paper = `${cfg.general?.serverName || interaction.guild?.name || 'El servidor'} · Noticias`;
      const embed = makeEmbed(cfg, {
        author: { name: `📰 ${clip(paper, 200)}` },
        title: clip(data.titular, 256),
        description: `*${clip(data.entradilla, 300)}*\n\n${clip(data.cuerpo, 3500)}`,
        footer: `Redacción: ${interaction.user.username} · 🤖 con la IA de ${brand.name}`,
      });
      const target = cfg.ai.newsChannel || interaction.channelId;
      try {
        await interaction.client.rest.post(`/channels/${target}/messages`, { body: { embeds: [embed.toJSON ? embed.toJSON() : embed], allowed_mentions: { parse: [] } } });
      } catch {
        return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '❌ No se ha podido publicar', description: `No puedo escribir en <#${target}>.`, color: '#EF4444' })] });
      }
      return interaction.editReply({ embeds: [makeEmbed(cfg, { title: '✅ Noticia publicada', description: `Publicada en <#${target}>: **${clip(data.titular, 200)}**`, color: '#22C55E' })] });
    },
  },
];
