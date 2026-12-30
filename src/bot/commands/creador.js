/**
 * /creador: lo que solo puede usar la cuenta creadora de ASTRIX. No está en la lista de comandos del bot (core.js lo
 * lleva aparte): no sale en /ayuda ni en el panel, no se apunta en los registros de los servidores y contesta siempre
 * en privado. Dónde se registra lo decide modules/creator.js.
 */
const { SlashCommandBuilder, ChannelType, MessageFlags, ButtonStyle, Routes } = require('discord.js');
const { reply, respond } = require('../utils/embeds');
const { button, linkButton, row, getTextChannel } = require('../utils/helpers');
const { ts } = require('../utils/time');
const creator = require('../modules/creator');
const premium = require('../modules/premium');

const TEXT = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const NO = 'Este comando solo lo puede usar el creador de ASTRIX.';
const n = (v) => Number(v || 0).toLocaleString('es-ES', { useGrouping: 'always' });
const eur = (c) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: 'always' })} €`;
const sign = (v) => (v > 0 ? `📈 +${n(v)}` : v < 0 ? `📉 −${n(-v)}` : '➖ igual');
const cut = (t, max) => (String(t).length > max ? `${String(t).slice(0, max - 1)}…` : String(t));
const card = (title, description, fields, o = {}) => ({ color: creator.COLOR, title, description: description || undefined, fields, footer: { text: 'ASTRIX · Solo lo ves tú' }, ...o });
const f = (name, value, inline = true) => ({ name, value: cut(value, 1024), inline });
const guildsOf = () => require('../../discord/client').listBotGuilds();
let near = { at: 0, list: [] }; // para escribir el nombre sin preguntar a Discord en cada letra
const panel = (path, label, emoji) => { const b = premium.panelUrl(); return b ? [row(linkButton(`${b}/panel#${path}`, label, emoji))] : []; };

const server = (o) => o.setName('servidor').setDescription('Escribe el nombre y elígelo').setRequired(true).setAutocomplete(true).setMaxLength(100);
const time = (s) => s.addIntegerOption((o) => o.setName('dias').setDescription('Cuántos días (vacío = 30)').setMinValue(1).setMaxValue(3650))
  .addBooleanOption((o) => o.setName('para_siempre').setDescription('Sin caducidad'));
const amount = (o) => o.setName('cantidad').setDescription('En euros. Ej: 20 o 4,50').setRequired(true).setMaxLength(14);
const note = (o) => o.setName('nota').setDescription('Nota (opcional)').setMaxLength(120);

const data = new SlashCommandBuilder().setName('creador').setDescription('Solo para el creador de ASTRIX')
  .setDefaultMemberPermissions(0) // nadie lo ve por defecto; a los administradores, Discord se lo enseña igual
  .addSubcommand((s) => s.setName('resumen').setDescription('Servidores, usuarios, amenazas y bot, de un vistazo'))
  .addSubcommand((s) => s.setName('estado').setDescription('¿Está todo encendido? Bot 24 h, velocidad, memoria y versión'))
  .addSubcommand((s) => s.setName('servidores').setDescription('Los servidores que usan ASTRIX')
    .addStringOption((o) => o.setName('buscar').setDescription('Parte del nombre').setMaxLength(60)))
  .addSubcommand((s) => s.setName('servidor').setDescription('La ficha de un servidor').addStringOption(server))
  .addSubcommand((s) => s.setName('persona').setDescription('Mira una cuenta: antigüedad, lista negra y en qué servidores está')
    .addStringOption((o) => o.setName('id').setDescription('Su ID de Discord').setRequired(true).setMaxLength(30)))
  .addSubcommand((s) => s.setName('decir').setDescription('ASTRIX escribe tu mensaje en un canal de este servidor')
    .addStringOption((o) => o.setName('texto').setDescription('Escribe \\n para saltar de línea').setRequired(true).setMaxLength(1900))
    .addChannelOption((o) => o.setName('canal').setDescription('Vacío = este canal').addChannelTypes(...TEXT))
    .addBooleanOption((o) => o.setName('tarjeta').setDescription('Dentro de una tarjeta de color')))
  .addSubcommand((s) => s.setName('aviso').setDescription('Avisa al staff de todos los servidores (te enseña antes cómo queda)')
    .addStringOption((o) => o.setName('texto').setDescription('Escribe \\n para saltar de línea').setRequired(true).setMaxLength(1900))
    .addStringOption((o) => o.setName('titulo').setDescription('Vacío = 📣 Aviso de ASTRIX').setMaxLength(200)))
  .addSubcommand((s) => s.setName('sin-maximo').setDescription('Quita (o vuelve a poner) el máximo de miembros del plan gratis a un servidor')
    .addStringOption(server)
    .addBooleanOption((o) => o.setName('quitar').setDescription('Sí = sin máximo. No = vuelve a tenerlo').setRequired(true)))
  .addSubcommand((s) => s.setName('salir').setDescription('Saca a ASTRIX de un servidor (pide confirmar)').addStringOption(server))
  .addSubcommandGroup((g) => g.setName('premium').setDescription('Regalar o quitar ASTRIX Premium')
    .addSubcommand((s) => time(s.setName('dar').setDescription('Da Premium a un servidor').addStringOption(server)))
    .addSubcommand((s) => s.setName('quitar').setDescription('Quita el Premium a un servidor').addStringOption(server))
    .addSubcommand((s) => time(s.setName('codigo').setDescription('Crea códigos para regalar o vender')
      .addIntegerOption((o) => o.setName('cuantos').setDescription('Cuántos códigos (vacío = 1)').setMinValue(1).setMaxValue(10)))
      .addStringOption((o) => note(o))))
  .addSubcommandGroup((g) => g.setName('lista-negra').setDescription('Lista negra global')
    .addSubcommand((s) => s.setName('poner').setDescription('Añade una cuenta: se banea en los servidores que la usan')
      .addStringOption((o) => o.setName('id').setDescription('Su ID de Discord').setRequired(true).setMaxLength(30))
      .addStringOption((o) => o.setName('motivo').setDescription('Lo verán los servidores').setRequired(true).setMinLength(4).setMaxLength(160)))
    .addSubcommand((s) => s.setName('quitar').setDescription('Saca una cuenta y le quita los baneos que puso la lista')
      .addStringOption((o) => o.setName('id').setDescription('Su ID de Discord').setRequired(true).setMaxLength(30))))
  .addSubcommandGroup((g) => g.setName('dinero').setDescription('Tus cuentas del bot')
    .addSubcommand((s) => s.setName('ver').setDescription('Lo que te han pagado, lo que has gastado y lo que te queda'))
    .addSubcommand((s) => s.setName('cobro').setDescription('Apunta que te han pagado').addStringOption(amount)
      .addStringOption((o) => o.setName('quien').setDescription('Quién te ha pagado').setRequired(true).setMaxLength(60)).addStringOption(note))
    .addSubcommand((s) => s.setName('gasto').setDescription('Apunta un gasto').addStringOption(amount)
      .addStringOption((o) => o.setName('en').setDescription('En qué').setRequired(true).setMaxLength(60)).addStringOption(note)));

/** El servidor elegido: del menú llega su ID; si se escribe a mano, vale el nombre si no hay dudas. */
async function pick(interaction) {
  const v = interaction.options.getString('servidor').trim();
  const all = await guildsOf();
  const q = v.toLocaleLowerCase('es');
  const same = all.filter((g) => g.id === v || g.name.toLocaleLowerCase('es') === q);
  const near = same.length ? same : all.filter((g) => g.name.toLocaleLowerCase('es').includes(q));
  if (near.length === 1) return near[0];
  throw new Error(near.length ? 'Hay varios servidores con ese nombre. Elígelo en la lista que sale al escribir.' : 'ASTRIX no está en ningún servidor con ese nombre.');
}
const link = () => require('../modules/link');
/** Datos del bot 24 h. Si contesta él mismo (sin Vercel de por medio), los suyos propios. */
async function botInfo(client) {
  if (link().isSelf()) return { on: true, ping: Math.max(0, Math.round(client.ws.ping)), mem: Math.round(process.memoryUsage.rss() / 1048576), since: Date.now() - process.uptime() * 1000, version: null };
  const s = await link().state().catch(() => null);
  const on = !!s && !s.stop && Date.now() - s.at < 150_000;
  const i = s?.info || {};
  return { on, ping: on && i.ping > 0 ? i.ping : null, mem: on ? i.mem : null, cap: on ? i.cap : null, since: on && Number.isFinite(i.up) ? s.at - i.up * 1000 : null, version: i.v || null, seen: s?.at };
}
const text = (v) => String(v || '').replace(/\\n/g, '\n').trim();
const send = (i, embed, components = [], extra = {}) => respond(i, { embeds: [embed], components, allowedMentions: { parse: [] }, ...extra });

const RUN = {
  async resumen(i) {
    const [d, bot, cash] = await Promise.all([require('../modules/fleet').view(), botInfo(i.client), require('../modules/money').view().catch(() => null)]);
    const last = (l) => { const x = l?.at(-1); return x === null || x === undefined ? '—' : n(x); };
    const top = d.servers.list.slice(0, 5).map((s, k) => `**${k + 1}.** ${s.name} · ${n(s.members)}${s.premium ? ' ⭐' : ''}`).join('\n');
    return send(i, card('🛰️ ASTRIX de un vistazo', `${bot.on ? '🟢 Bot 24 h encendido' : '🔴 El bot 24 h no contesta'}${bot.ping ? ` · ${bot.ping} ms` : ''}`, [
      f('👥 Usuarios', `**${n(d.users.total)}**\nSiguiente meta: ${n(d.users.next)}`), f('🏰 Servidores', `**${n(d.servers.total)}**\n⭐ ${n(d.servers.premium)} con Premium`),
      f('🚪 Hoy', `➕ ${last(d.moves.up)} entradas\n➖ ${last(d.moves.down)} salidas`),
      f('🛡️ Frenado', `${n(d.safety.raids)} raids\n${n(d.safety.bots)} bots expulsados\n${n(d.safety.blacklist)} en la lista negra`),
      f('🎫 Trabajo de hoy', `${last(d.activity.tickets)} tickets\n${last(d.activity.sanctions)} sanciones`),
      ...(cash ? [f('💰 Te queda', `**${eur(cash.left)}**\nGasto fijo al mes: ${eur(cash.fixed)}`)] : []),
      ...(top ? [f('🏆 Los más grandes', top, false)] : []),
    ]), panel(`/g/${i.guildId}/mando`, 'Centro de mando', '🚀'));
  },
  async estado(i) {
    const t = Date.now();
    await require('../../database').get('SELECT 1 AS ok');
    const db = Date.now() - t;
    const t2 = Date.now();
    await i.client.rest.get(Routes.user(i.client.user?.id || process.env.CLIENT_ID)).catch(() => null);
    const b = await botInfo(i.client);
    return send(i, card(b.on ? '🟢 Todo encendido' : '🔴 El bot 24 h no contesta', b.on ? null : `La web se encarga de lo importante mientras tanto.${b.seen ? ` Último aviso: ${ts(b.seen, 'R')}.` : ''} Entra en Wispbyte y enciéndelo.`, [
      f('⚡ Velocidad', b.ping ? `${b.ping} ms` : '—'), f('🧠 Memoria', b.mem ? `${n(b.mem)} MB${b.cap ? ` de ${n(b.cap)}` : ''}` : '—'), f('⏱️ Encendido', b.since ? ts(b.since, 'R') : '—'),
      f('🗄️ Datos', `${n(db)} ms`), f('💬 Discord', `${n(Date.now() - t2)} ms`), f('🏷️ Versión', b.version ? `\`${b.version}\`` : '—'),
    ], { color: b.on ? 0x22c55e : 0xef4444 }));
  },
  async servidores(i) {
    const q = (i.options.getString('buscar') || '').toLocaleLowerCase('es');
    const d = await require('../modules/fleet').view();
    const list = d.servers.list.filter((s) => !q || s.name.toLocaleLowerCase('es').includes(q));
    const show = list.slice(0, 25);
    return send(i, card(`🏰 ${q ? `Encontrados: ${n(list.length)}` : `${n(d.servers.total)} servidores`}`,
      `${show.map((s) => `${s.premium ? '⭐' : '▫️'} **${cut(s.name, 60)}** · ${n(s.members)}${s.week ? ` (${s.week > 0 ? '+' : '−'}${n(Math.abs(s.week))})` : ''}`).join('\n') || 'No hay ninguno con ese nombre.'}${list.length > show.length ? `\n…y ${n(list.length - show.length)} más.` : ''}`,
      show.length ? [f('Qué es cada cosa', '⭐ Premium · número: miembros · entre paréntesis: lo que ha cambiado en 7 días', false)] : []));
  },
  async servidor(i) {
    const g = await pick(i);
    const [d, st, raw, cfg] = await Promise.all([require('../modules/fleet').view(), premium.status(g.id, { fresh: true }), i.client.rest.get(Routes.guild(g.id)).catch(() => null), require('../../config').loadConfig(g.id).catch(() => null)]);
    const s = d.servers.list.find((x) => x.id === g.id);
    const owner = raw?.owner_id ? await i.client.rest.get(Routes.user(raw.owner_id)).catch(() => null) : null;
    const free = (await require('../modules/memberLimit').listAll()).find((x) => x.gid === g.id);
    const sec = cfg && require('../modules/guard').alertChannel(cfg);
    return send(i, card(`🏰 ${g.name}`, `\`${g.id}\``, [
      f('👥 Miembros', `**${n(s?.members ?? g.approximate_member_count)}**${s?.week === null || s?.week === undefined ? '' : `\n${sign(s.week)} en 7 días`}`),
      f('👑 Dueño', owner ? `${owner.global_name || owner.username}\n\`${owner.id}\`` : '—'), f('📅 Con ASTRIX', s?.since ? ts(s.since, 'R') : '—'),
      f('⭐ Premium', st.active ? (st.lifetime ? 'Para siempre' : `Hasta ${ts(st.until, 'D')}`) : 'No'),
      f('📏 Máximo gratis', free?.free ? 'Quitado por ti' : free?.paused ? 'Pasado: extras en pausa' : free ? 'Se ha pasado' : 'Dentro del máximo'),
      f('🛡️ Seguridad', cfg?.security?.enabled ? (sec ? 'Encendida, con canal de alertas' : 'Encendida, sin canal de alertas') : 'Apagada'),
    ], g.icon ? { thumbnail: { url: `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` } } : {}), panel(`/g/${g.id}/overview`, 'Abrir su panel', '🖥️'));
  },
  async persona(i) {
    const p = await creator.person(i.client, i.options.getString('id'), await guildsOf());
    const u = p.user;
    const on = p.black?.status === 'on';
    return send(i, card(`${u.bot ? '🤖' : '👤'} ${u.global_name || u.username}`, `@${u.username} · \`${u.id}\``, [
      f('📅 Cuenta creada', `${ts(p.created, 'D')}\n${ts(p.created, 'R')}`),
      f('⛔ Lista negra', on ? `**Está dentro**\n${p.black.reason || ''}` : p.black?.status === 'wait' ? 'Por revisar' : 'No está'),
      f(`🏰 En ${p.servers.length === 1 ? '1 servidor' : `${n(p.servers.length)} servidores`} con ASTRIX`, p.servers.slice(0, 15).map((s) => `${s.owner ? '👑' : '▫️'} ${cut(s.name, 50)}${s.joined ? ` · ${ts(s.joined, 'R')}` : ''}`).join('\n') || 'En ninguno.', false),
    ], { color: on ? 0xef4444 : creator.COLOR, ...(u.avatar ? { thumbnail: { url: `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` } } : {}) }));
  },
  async decir(i) {
    const ch = await getTextChannel(i.guild, i.options.getChannel('canal')?.id || i.channelId);
    if (!ch) throw new Error('ASTRIX no ve ese canal.');
    const t = text(i.options.getString('texto'));
    if (!t) throw new Error('Escribe el mensaje.');
    const m = await ch.send({ ...(i.options.getBoolean('tarjeta') ? { embeds: [{ color: creator.COLOR, description: t }] } : { content: t }), allowedMentions: { parse: [] } })
      .catch(() => { throw new Error('ASTRIX no puede escribir en ese canal.'); });
    return reply.success(i, `Enviado en <#${ch.id}>. [Ver el mensaje](https://discord.com/channels/${i.guildId}/${ch.id}/${m.id})`);
  },
  async aviso(i) {
    const d = { text: text(i.options.getString('texto')), title: text(i.options.getString('titulo')) };
    if (!d.text) throw new Error('Escribe el aviso.');
    const list = await creator.targets(i.client, await guildsOf());
    const ready = list.filter((x) => x.channel).length;
    if (!ready) throw new Error('Ningún servidor tiene canal de alertas donde mandarlo.');
    const id = await creator.draft(d);
    return respond(i, {
      content: `Así quedará. Le llegará al staff de **${ready} de ${list.length} servidores**, en su canal de alertas, sin mencionar a nadie.${ready < list.length ? ' Los demás no tienen ese canal puesto.' : ''}`,
      embeds: [creator.noticeEmbed(d)], components: [row(button(`cr:say:${id}`, 'Enviar a todos', ButtonStyle.Primary, '📣'), button(`cr:drop:${id}`, 'Cancelar', ButtonStyle.Secondary))],
    });
  },
  async 'sin-maximo'(i) {
    const g = await pick(i);
    const free = i.options.getBoolean('quitar');
    await require('../modules/memberLimit').setFree(g.id, free, g.name);
    return reply.success(i, free ? `**${g.name}** ya no tiene máximo de miembros.` : `**${g.name}** vuelve a tener el máximo del plan gratis.`);
  },
  async salir(i) {
    const g = await pick(i);
    return respond(i, {
      embeds: [card(`¿Sacar a ASTRIX de ${g.name}?`, `Se queda sin el bot: ni seguridad, ni tickets, ni nada, hasta que alguien lo vuelva a añadir.\n👥 ${n(g.approximate_member_count)} miembros · \`${g.id}\``, [], { color: 0xef4444 })],
      components: [row(button(`cr:leave:${g.id}`, 'Sí, sacarlo', ButtonStyle.Danger, '🚪'), button('cr:drop:0', 'Cancelar', ButtonStyle.Secondary))],
    });
  },
  async 'premium dar'(i) {
    const g = await pick(i);
    const st = await premium.grant(g.id, { days: i.options.getInteger('dias') || 30, lifetime: !!i.options.getBoolean('para_siempre'), by: i.user.id });
    await premium.rememberServer(g.id);
    return reply.success(i, `⭐ **${g.name}** tiene Premium ${st.lifetime ? '**para siempre**' : `hasta ${ts(st.until, 'D')}`}.`);
  },
  async 'premium quitar'(i) {
    const g = await pick(i);
    if (!(await premium.status(g.id, { fresh: true })).active) return reply.info(i, `**${g.name}** no tenía Premium.`);
    await premium.revoke(g.id);
    return reply.success(i, `**${g.name}** ya no tiene Premium.`);
  },
  async 'premium codigo'(i) {
    const lifetime = !!i.options.getBoolean('para_siempre');
    const days = i.options.getInteger('dias') || 30;
    const list = await premium.createCodes({ days, lifetime, count: i.options.getInteger('cuantos') || 1, note: i.options.getString('nota') || '', by: i.user.id });
    return send(i, card(`🎟️ ${list.length === 1 ? 'Tu código' : `Tus ${list.length} códigos`} · ${lifetime ? 'para siempre' : days === 1 ? '1 día' : `${n(days)} días`}`, `\`\`\`\n${list.map((c) => c.code).join('\n')}\n\`\`\`Se usa con \`/premium canjear\` en su servidor. Cada código vale una vez.`));
  },
  async 'lista-negra poner'(i) {
    const e = await require('../modules/blacklist').add(i.client, { id: i.options.getString('id'), reason: i.options.getString('motivo') });
    return reply.success(i, `⛔ **${e.name}** (\`${e.id}\`) está en la lista negra. Baneado en ${n(e.bans?.length)} ${e.bans?.length === 1 ? 'servidor' : 'servidores'}${e.todo?.length ? `; quedan ${n(e.todo.length)} y sigo solo` : ''}.`);
  },
  async 'lista-negra quitar'(i) {
    const r = await require('../modules/blacklist').clear(i.client, i.options.getString('id').trim());
    return reply.success(i, `**${r.entry.name}** ya no está en la lista negra. Baneos quitados: ${n(r.undone)}.`);
  },
  async 'dinero ver'(i) {
    const d = await require('../modules/money').view();
    const last = d.rows.filter((x) => !x.soon).slice(0, 6).map((x) => `${x.kind === 'in' ? '🟢 +' : '🔴 −'}${eur(x.cents)} · ${x.who}${x.every ? ` (${x.every === 'year' ? 'cada año' : 'cada mes'})` : ''}`).join('\n');
    return send(i, card(d.left < 0 ? `💸 Te faltan ${eur(-d.left)}` : `💰 Te quedan ${eur(d.left)}`, null, [
      f('Te han pagado', eur(d.got)), f('Has gastado', eur(d.spent)), f('Gasto fijo al mes', eur(d.fixed)), ...(last ? [f('Lo último', last, false)] : []),
    ], { color: d.left < 0 ? 0xef4444 : 0x22c55e }), panel(`/g/${i.guildId}/mando`, 'Ver todo', '💰'));
  },
  'dinero cobro': (i) => pay(i, 'in', 'quien'),
  'dinero gasto': (i) => pay(i, 'out', 'en'),
};
async function pay(i, kind, key) {
  const money = require('../modules/money');
  await money.save({ kind, who: i.options.getString(key), amount: i.options.getString('cantidad'), date: money.today(), note: i.options.getString('nota') || '', every: '' });
  const d = await money.view();
  return reply.success(i, `Apuntado. ${d.left < 0 ? `Te faltan **${eur(-d.left)}**.` : `Te quedan **${eur(d.left)}**.`}`);
}

module.exports = {
  category: 'Creador',
  data,
  async autocomplete(interaction) {
    if (!(await creator.isCreator(interaction.client, interaction.user.id))) return interaction.respond([]);
    const q = String(interaction.options.getFocused() || '').toLocaleLowerCase('es');
    if (Date.now() - near.at > 60_000) near = { at: Date.now(), list: await guildsOf() };
    const list = near.list.filter((g) => !q || g.name.toLocaleLowerCase('es').includes(q)).sort((a, b) => (b.approximate_member_count || 0) - (a.approximate_member_count || 0));
    return interaction.respond(list.slice(0, 25).map((g) => ({ name: cut(`${g.name} · ${n(g.approximate_member_count)}`, 100), value: g.id })));
  },
  async execute(interaction) {
    if (!(await creator.isCreator(interaction.client, interaction.user.id))) return reply.error(interaction, NO);
    const name = [interaction.options.getSubcommandGroup(false), interaction.options.getSubcommand()].filter(Boolean).join(' ');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try { return await RUN[name](interaction); } catch (err) {
      if (err.code || err.status) console.error('[creador]', name, err.message); // fallo de Discord: el texto va en inglés
      return reply.error(interaction, err.code || err.status ? 'Discord no me ha dejado hacerlo. Prueba otra vez en un momento.' : err.message);
    }
  },
  components: {
    async cr(interaction, action, [id]) {
      const { client } = interaction;
      if (!(await creator.isCreator(client, interaction.user.id))) return reply.error(interaction, NO);
      if (action === 'drop') { await creator.dropDraft(id); return interaction.update({ content: 'Cancelado. No se ha hecho nada.', embeds: [], components: [] }); }
      if (action === 'say') {
        const d = await creator.readDraft(id);
        if (!d) return interaction.update({ content: 'Este aviso ya se ha enviado o ha caducado. Escríbelo otra vez.', embeds: [], components: [] });
        await creator.dropDraft(id); // dos clics seguidos: solo sale una vez
        if (!(await require('../../database').lock(`creator:said:${id}`, 15 * 60_000))) return interaction.deferUpdate();
        await interaction.deferUpdate();
        const r = await creator.broadcast(client, d, await guildsOf());
        const names = (l) => cut(l.join(', '), 900);
        return interaction.editReply({
          content: '', components: [],
          embeds: [card(`📣 Enviado a ${r.sent.length === 1 ? '1 servidor' : `${r.sent.length} servidores`}`, d.text, [
            ...(r.failed.length ? [f('❌ No ha dejado escribir', names(r.failed), false)] : []), ...(r.none.length ? [f('🔕 Sin canal de alertas', names(r.none), false)] : []),
          ], { color: 0x22c55e })],
        });
      }
      if (action === 'leave') {
        await interaction.deferUpdate();
        const g = (await guildsOf()).find((x) => x.id === id);
        if (!g) return interaction.editReply({ embeds: [card('ASTRIX ya no está en ese servidor', null, [])], components: [] });
        const ok = await client.rest.delete(Routes.userGuild(id)).then(() => true, () => false);
        // Si era este mismo servidor, ya no se puede contestar aquí
        return interaction.editReply({ embeds: [card(ok ? `🚪 ASTRIX ha salido de ${g.name}` : 'Discord no me ha dejado salir. Prueba en un momento.', null, [])], components: [] }).catch(() => null);
      }
      return null;
    },
  },
};
