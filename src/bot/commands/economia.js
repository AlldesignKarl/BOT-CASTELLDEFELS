const crypto = require('crypto');
const { SlashCommandBuilder, MessageFlags, AttachmentBuilder } = require('discord.js');
const { reply, makeEmbed, money } = require('../utils/embeds');
const { parseAmount, sendLog } = require('../utils/helpers');
const { canUse, botCanManageRole } = require('../utils/permissions');
const { ts } = require('../utils/time');
const eco = require('../modules/economy');
const bankImg = require('../utils/bank');
const { withBanner } = require('../utils/premium');

const MAX = 1_000_000_000_000;

function enabled(interaction, cfg) {
  if (cfg.economy.enabled) return true;
  reply.error(interaction, 'La economía está desactivada en este servidor.');
  return false;
}

function balanceEmbed(cfg, user, acc, rank) {
  return makeEmbed(cfg, {
    author: { name: user.displayName || user.username, iconURL: user.displayAvatarURL() },
    title: '💰 Saldo',
    color: '#16A34A',
    thumbnail: user.displayAvatarURL({ size: 256 }),
    fields: [
      { name: '💵 Efectivo', value: money(cfg, acc.cash), inline: true },
      { name: '🏦 Banco', value: money(cfg, acc.bank), inline: true },
      { name: '💎 Total', value: money(cfg, acc.cash + acc.bank), inline: true },
      { name: '🏆 Ranking', value: `#${rank}`, inline: true },
    ],
  });
}

/** Datos comunes para las imágenes del banco. */
function brand(interaction, cfg) {
  return {
    serverName: cfg.general?.serverName || interaction.guild?.name,
    serverIcon: interaction.guild?.iconURL?.({ extension: 'png', size: 128 }),
    currency: cfg.economy.currency,
  };
}

/**
 * Responde con un embed y, si se puede dibujar, la imagen premium dentro.
 * Si la imagen falla, se responde igual solo con el embed.
 */
async function replyWithImage(interaction, embed, render, name, extra = {}) {
  let buf = null;
  try { buf = await render(); } catch (err) { console.error('[economía] imagen', err?.message || err); }
  if (!buf) return interaction.reply({ embeds: [embed], ...extra });
  embed.setImage(`attachment://${name}`);
  return interaction.reply({ embeds: [embed], files: [new AttachmentBuilder(buf, { name })], ...extra });
}

/** Recibo de un movimiento con el saldo final de quien lo hace. */
async function replyReceipt(interaction, cfg, embed, kind, data) {
  const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
  const name = interaction.member?.displayName || interaction.user.displayName || interaction.user.username;
  return replyWithImage(interaction, embed, () => bankImg.receiptCard({
    ...brand(interaction, cfg), kind, name, userId: interaction.user.id, cash: acc.cash, bank: acc.bank, ...data,
  }), `recibo-${kind}.jpg`);
}

const amountOption = (o, desc) => o.setName('cantidad').setDescription(desc).setRequired(true).setMaxLength(20);

module.exports = [
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('saldo').setDescription('Consulta tu dinero o el de otro usuario')
      .addUserOption((o) => o.setName('usuario').setDescription('Usuario')),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const member = interaction.options.getMember('usuario') || interaction.member;
      if (member.user.bot) return reply.error(interaction, 'Los bots no tienen dinero. 🤖');
      const acc = await eco.getAccount(interaction.guildId, member.id);
      const rank = await eco.rankOf(interaction.guildId, member.id);
      const embed = makeEmbed(cfg, {
        author: { name: member.displayName || member.user.username, iconURL: member.displayAvatarURL() },
        title: '💳 Cuenta bancaria',
        description: `💵 Efectivo: **${money(cfg, acc.cash)}** · 🏦 Banco: **${money(cfg, acc.bank)}**\n💎 Total: **${money(cfg, acc.cash + acc.bank)}** · 🏆 Ranking: **#${rank}**`,
        color: '#16A34A',
      });
      return replyWithImage(interaction, embed, () => bankImg.balanceCard({
        ...brand(interaction, cfg), name: member.displayName || member.user.username, avatarUrl: member.displayAvatarURL({ extension: 'png', size: 256 }),
        userId: member.id, cash: acc.cash, bank: acc.bank, rank,
      }), 'saldo.jpg');
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('trabajar').setDescription('Trabaja para ganar dinero'),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const c = cfg.economy;
      const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
      const next = acc.last_work + c.workCooldownMinutes * 60_000;
      if (next > Date.now()) return reply.error(interaction, `Estás cansado/a. Podrás volver a trabajar ${ts(next, 'R')}.`);
      const min = Math.min(c.workMin, c.workMax);
      const max = Math.max(c.workMin, c.workMax);
      const amount = crypto.randomInt(min, max + 1);
      const job = c.workJobs.length ? c.workJobs[crypto.randomInt(c.workJobs.length)] : 'trabajador/a';
      if (!(await eco.claimCooldown(interaction.guildId, interaction.user.id, 'last_work', c.workCooldownMinutes * 60_000))) {
        return reply.error(interaction, 'Ya has trabajado hace nada. Espera un poco.');
      }
      await eco.addMoney(interaction.guildId, interaction.user.id, { cash: amount });
      return replyReceipt(interaction, cfg, makeEmbed(cfg, { title: '💼 ¡Buen trabajo!', description: `Has trabajado como **${job}** y has ganado **${money(cfg, amount)}**.\nPodrás volver a trabajar ${ts(Date.now() + c.workCooldownMinutes * 60_000, 'R')}.`, color: '#16A34A' }), 'work', { amount, detail: `Has trabajado como ${job}` });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('diario').setDescription('Recoge tu recompensa diaria'),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
      const next = acc.last_daily + 86_400_000;
      if (next > Date.now()) return reply.error(interaction, `Ya has recogido tu recompensa diaria. Vuelve ${ts(next, 'R')}.`);
      if (!(await eco.claimCooldown(interaction.guildId, interaction.user.id, 'last_daily', 86_400_000))) {
        return reply.error(interaction, 'Ya has recogido tu recompensa diaria.');
      }
      await eco.addMoney(interaction.guildId, interaction.user.id, { bank: cfg.economy.dailyAmount });
      return replyReceipt(interaction, cfg, makeEmbed(cfg, { title: '🎁 Recompensa diaria', description: `Has recibido **${money(cfg, cfg.economy.dailyAmount)}** en tu cuenta bancaria. ¡Vuelve mañana!`, color: '#A855F7' }), 'daily', { amount: cfg.economy.dailyAmount, detail: 'Ingresado en tu cuenta · ¡Vuelve mañana!' });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('sueldo').setDescription('Cobra el sueldo de tus roles (trabajos, facciones...)'),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const salaries = cfg.economy.salaries.filter((s) => s.roleId && interaction.member.roles.cache.has(s.roleId));
      if (!salaries.length) return reply.error(interaction, 'No tienes ningún rol con sueldo.');
      const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
      const claims = { ...acc.salary_claims };
      const now = Date.now();
      let total = 0;
      const lines = [];
      for (const s of salaries) {
        const next = (claims[s.roleId] || 0) + s.intervalHours * 3_600_000;
        if (next > now) {
          lines.push(`⏳ **${s.name}** — disponible ${ts(next, 'R')}`);
          continue;
        }
        total += s.amount;
        claims[s.roleId] = now;
        lines.push(`✅ **${s.name}** — +${money(cfg, s.amount)}`);
      }
      if (total > 0) {
        if (!(await eco.swapSalaryClaims(interaction.guildId, interaction.user.id, acc.salary_claims, claims))) {
          return reply.error(interaction, 'Ya se está cobrando tu sueldo. Inténtalo de nuevo en unos segundos.');
        }
        await eco.addMoney(interaction.guildId, interaction.user.id, { bank: total });
      }
      const salaryEmbed = makeEmbed(cfg, { title: total ? '💶 Sueldo cobrado' : '⏳ Sin sueldos disponibles', description: `${lines.join('\n')}${total ? `\n\n**Total ingresado en el banco:** ${money(cfg, total)}` : ''}`, color: total ? '#16A34A' : '#F59E0B' });
      if (!total) return interaction.reply({ embeds: [salaryEmbed], flags: MessageFlags.Ephemeral });
      return replyReceipt(interaction, cfg, salaryEmbed, 'salary', { amount: total, detail: salaries.filter((x) => claims[x.roleId] === now).map((x) => x.name).join(' · ') });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('depositar').setDescription('Ingresa efectivo en el banco')
      .addStringOption((o) => amountOption(o, 'Cantidad (o "todo")')),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
      const amount = parseAmount(interaction.options.getString('cantidad'), acc.cash);
      if (!Number.isFinite(amount) || amount <= 0) return reply.error(interaction, 'Cantidad no válida.');
      if (amount > acc.cash) return reply.error(interaction, `Solo tienes ${money(cfg, acc.cash)} en efectivo.`);
      const updated = await eco.addMoney(interaction.guildId, interaction.user.id, { cash: -amount, bank: amount });
      return replyReceipt(interaction, cfg, makeEmbed(cfg, { title: '🏦 Ingreso realizado', description: `Has ingresado **${money(cfg, amount)}** en el banco.\n🏦 Banco: ${money(cfg, updated.bank)} · 💵 Efectivo: ${money(cfg, updated.cash)}`, color: '#22C55E' }), 'deposit', { amount });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('retirar').setDescription('Saca dinero del banco')
      .addStringOption((o) => amountOption(o, 'Cantidad (o "todo")')),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
      const amount = parseAmount(interaction.options.getString('cantidad'), acc.bank);
      if (!Number.isFinite(amount) || amount <= 0) return reply.error(interaction, 'Cantidad no válida.');
      if (amount > acc.bank) return reply.error(interaction, `Solo tienes ${money(cfg, acc.bank)} en el banco.`);
      const updated = await eco.addMoney(interaction.guildId, interaction.user.id, { cash: amount, bank: -amount });
      return replyReceipt(interaction, cfg, makeEmbed(cfg, { title: '💵 Retirada realizada', description: `Has retirado **${money(cfg, amount)}** del banco.\n🏦 Banco: ${money(cfg, updated.bank)} · 💵 Efectivo: ${money(cfg, updated.cash)}`, color: '#F59E0B' }), 'withdraw', { amount });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('pagar').setDescription('Da dinero en efectivo a otro usuario')
      .addUserOption((o) => o.setName('usuario').setDescription('A quién').setRequired(true))
      .addStringOption((o) => amountOption(o, 'Cantidad'))
      .addStringOption((o) => o.setName('concepto').setDescription('Concepto').setMaxLength(200)),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const target = interaction.options.getUser('usuario');
      if (target.bot || target.id === interaction.user.id) return reply.error(interaction, 'No puedes pagarte a ti mismo/a ni a un bot.');
      const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
      const amount = parseAmount(interaction.options.getString('cantidad'), acc.cash);
      if (!Number.isFinite(amount) || amount <= 0) return reply.error(interaction, 'Cantidad no válida.');
      try {
        await eco.transfer(interaction.guildId, interaction.user.id, target.id, amount, { from: 'cash', to: 'cash' });
      } catch (err) {
        return reply.error(interaction, `${err.message} Tienes ${money(cfg, acc.cash)} en efectivo.`);
      }
      const concepto = interaction.options.getString('concepto');
      const targetName = interaction.options.getMember('usuario')?.displayName || target.displayName || target.username;
      return replyReceipt(interaction, cfg, makeEmbed(cfg, { title: '💸 Pago realizado', description: `<@${interaction.user.id}> ha pagado **${money(cfg, amount)}** en efectivo a <@${target.id}>.${concepto ? `\n📝 ${concepto}` : ''}`, color: '#F43F5E' }), 'pay', { amount, counterpart: targetName, concept: concepto });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('transferir').setDescription('Transferencia bancaria a otro usuario')
      .addUserOption((o) => o.setName('usuario').setDescription('A quién').setRequired(true))
      .addStringOption((o) => amountOption(o, 'Cantidad'))
      .addStringOption((o) => o.setName('concepto').setDescription('Concepto').setMaxLength(200)),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const target = interaction.options.getUser('usuario');
      if (target.bot || target.id === interaction.user.id) return reply.error(interaction, 'No puedes transferirte a ti mismo/a ni a un bot.');
      const acc = await eco.getAccount(interaction.guildId, interaction.user.id);
      const amount = parseAmount(interaction.options.getString('cantidad'), acc.bank);
      if (!Number.isFinite(amount) || amount <= 0) return reply.error(interaction, 'Cantidad no válida.');
      const fee = Math.floor((amount * cfg.economy.transferTax) / 100);
      try {
        await eco.transfer(interaction.guildId, interaction.user.id, target.id, amount, { from: 'bank', to: 'bank', fee });
      } catch (err) {
        return reply.error(interaction, `${err.message} Tienes ${money(cfg, acc.bank)} en el banco.`);
      }
      const concepto = interaction.options.getString('concepto');
      await sendLog(interaction.guild, cfg.economy.logChannel, { embeds: [makeEmbed(cfg, { title: '🏦 Transferencia', description: `<@${interaction.user.id}> → <@${target.id}> · **${money(cfg, amount)}**${fee ? ` (comisión ${money(cfg, fee)})` : ''}${concepto ? `\n📝 ${concepto}` : ''}`, color: '#16A34A' })] });
      const targetName = interaction.options.getMember('usuario')?.displayName || target.displayName || target.username;
      return replyReceipt(interaction, cfg, makeEmbed(cfg, { title: '🏦 Transferencia realizada', description: `Has transferido **${money(cfg, amount)}** a <@${target.id}>.${fee ? `\nComisión: ${money(cfg, fee)} · Recibe ${money(cfg, amount - fee)}` : ''}${concepto ? `\n📝 ${concepto}` : ''}`, color: '#38BDF8' }), 'transfer', { amount, fee, counterpart: targetName, concept: concepto });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('tienda').setDescription('Muestra la tienda del servidor'),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const items = cfg.economy.shop;
      return interaction.reply(await withBanner(interaction.guild, {
        embeds: [makeEmbed(cfg, {
          title: '🛒 Tienda',
          color: '#0EA5E9',
          description: items.length ? `Compra con \`/comprar\`.\n\n${items.map((i) => `${i.emoji || '📦'} **${i.name}** — ${money(cfg, i.price)}\n> ${i.description || 'Sin descripción'}${i.roleId ? `\n> 🎭 Da el rol <@&${i.roleId}>` : ''}`).join('\n\n')}` : 'La tienda está vacía. Añade artículos desde el panel web.',
        })],
      }, { kind: 'shop', title: 'Tienda', subtitle: 'Gasta bien tu dinero', pills: items.length ? [[`${items.length} ${items.length === 1 ? 'ARTÍCULO' : 'ARTÍCULOS'}`]] : undefined, auto: true }));
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('comprar').setDescription('Compra un artículo de la tienda')
      .addStringOption((o) => o.setName('articulo').setDescription('Artículo').setRequired(true).setAutocomplete(true))
      .addIntegerOption((o) => o.setName('cantidad').setDescription('Cantidad').setMinValue(1).setMaxValue(100)),
    async autocomplete(interaction, { cfg }) {
      const f = interaction.options.getFocused().toLowerCase();
      return interaction.respond(cfg.economy.shop.filter((i) => i.name.toLowerCase().includes(f)).slice(0, 25)
        .map((i) => ({ name: `${i.emoji || ''} ${i.name} · ${money(cfg, i.price)}`.trim().slice(0, 100), value: i.id })));
    },
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const item = cfg.economy.shop.find((i) => i.id === interaction.options.getString('articulo'));
      if (!item) return reply.error(interaction, 'Ese artículo no existe.');
      const qty = item.roleId ? 1 : interaction.options.getInteger('cantidad') || 1;
      if (item.roleId) {
        if (interaction.member.roles.cache.has(item.roleId)) return reply.error(interaction, 'Ya tienes el rol que da este artículo.');
        if (!botCanManageRole(interaction.guild, item.roleId)) return reply.error(interaction, 'No puedo dar el rol de este artículo. Avisa al staff.');
      }
      const total = item.price * qty;
      try {
        await eco.pay(interaction.guildId, interaction.user.id, total);
      } catch (err) {
        return reply.error(interaction, `${err.message} Cuesta ${money(cfg, total)}.`);
      }
      if (item.roleId) await interaction.member.roles.add(item.roleId, `Compra en la tienda: ${item.name}`);
      else await eco.addItem(interaction.guildId, interaction.user.id, item, qty);
      return replyReceipt(interaction, cfg, makeEmbed(cfg, { title: '🛍️ Compra realizada', description: `Has comprado **${qty}× ${item.emoji || ''} ${item.name}** por **${money(cfg, total)}**.${item.roleId ? `\n🎭 Has recibido el rol <@&${item.roleId}>.` : '\nLo tienes en tu `/inventario`.'}`, color: '#0EA5E9' }), 'buy', { amount: total, detail: `${qty}× ${item.name}` });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('inventario').setDescription('Muestra tu inventario o el de otro usuario')
      .addUserOption((o) => o.setName('usuario').setDescription('Usuario')),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const user = interaction.options.getUser('usuario') || interaction.user;
      const inv = await eco.getInventory(interaction.guildId, user.id);
      return interaction.reply({ embeds: [makeEmbed(cfg, { title: `🎒 Inventario de ${user.displayName || user.username}`, color: '#0EA5E9', description: inv.length ? inv.map((i) => `**${i.quantity}×** ${i.item_name}`).join('\n') : 'El inventario está vacío.' })] });
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('ranking').setDescription('Las personas más ricas del servidor'),
    async execute(interaction, { cfg }) {
      if (!enabled(interaction, cfg)) return null;
      const top = await eco.leaderboard(interaction.guildId, 10);
      const medals = ['🥇', '🥈', '🥉'];
      const mine = await eco.rankOf(interaction.guildId, interaction.user.id);
      const embed = makeEmbed(cfg, { title: '🏆 Ranking de riqueza', color: '#EAB308', description: `${top.length ? top.map((r, i) => `${medals[i] || `**${i + 1}.**`} <@${r.user_id}> — ${money(cfg, r.total)}`).join('\n') : 'Nadie tiene dinero todavía.'}\n\nTu posición: **#${mine}**` });
      return replyWithImage(interaction, embed, async () => {
        const users = await Promise.all(top.map((r) => interaction.client.users.fetch(r.user_id).catch(() => null)));
        const members = interaction.guild?.members?.cache;
        return bankImg.leaderboardCard({
          ...brand(interaction, cfg),
          mine,
          rows: top.map((r, i) => ({
            name: members?.get(r.user_id)?.displayName || users[i]?.displayName || users[i]?.username || `Usuario ${String(r.user_id).slice(-4)}`,
            avatarUrl: users[i]?.displayAvatarURL?.({ extension: 'png', size: 128 }),
            total: r.total,
          })),
        });
      }, 'ranking.jpg');
    },
  },
  {
    category: 'Economía',
    data: new SlashCommandBuilder().setName('eco').setDescription('Administración de la economía')
      .addSubcommand((s) => s.setName('dar').setDescription('Da dinero a un usuario')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addIntegerOption((o) => o.setName('cantidad').setDescription('Cantidad').setRequired(true).setMinValue(1))
        .addStringOption((o) => o.setName('donde').setDescription('Efectivo o banco').addChoices({ name: '💵 Efectivo', value: 'cash' }, { name: '🏦 Banco', value: 'bank' })))
      .addSubcommand((s) => s.setName('quitar').setDescription('Quita dinero a un usuario')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addIntegerOption((o) => o.setName('cantidad').setDescription('Cantidad').setRequired(true).setMinValue(1))
        .addStringOption((o) => o.setName('donde').setDescription('Efectivo o banco').addChoices({ name: '💵 Efectivo', value: 'cash' }, { name: '🏦 Banco', value: 'bank' })))
      .addSubcommand((s) => s.setName('establecer').setDescription('Fija el dinero de un usuario')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
        .addIntegerOption((o) => o.setName('efectivo').setDescription('Efectivo').setMinValue(0))
        .addIntegerOption((o) => o.setName('banco').setDescription('Banco').setMinValue(0)))
      .addSubcommand((s) => s.setName('reiniciar').setDescription('Reinicia la economía de un usuario')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))),
    async execute(interaction, { cfg }) {
      if (!canUse(interaction.member, cfg, cfg.economy.adminRoles, 'admin')) return reply.error(interaction, 'No tienes permiso para administrar la economía.');
      const sub = interaction.options.getSubcommand();
      const user = interaction.options.getUser('usuario');
      if (user.bot) return reply.error(interaction, 'Los bots no tienen economía.');
      const gid = interaction.guildId;
      let text;
      if (sub === 'dar' || sub === 'quitar') {
        const where = interaction.options.getString('donde') || 'bank';
        const amount = Math.min(MAX, interaction.options.getInteger('cantidad'));
        await eco.addMoney(gid, user.id, { [where]: sub === 'dar' ? amount : -amount }, { allowNegative: true });
        text = `${sub === 'dar' ? '➕ Añadidos' : '➖ Quitados'} **${money(cfg, amount)}** ${where === 'cash' ? 'en efectivo' : 'en el banco'} ${sub === 'dar' ? 'a' : 'de'} <@${user.id}>.`;
      } else if (sub === 'establecer') {
        const fields = {};
        const c = interaction.options.getInteger('efectivo');
        const b = interaction.options.getInteger('banco');
        if (c !== null) fields.cash = Math.min(MAX, c);
        if (b !== null) fields.bank = Math.min(MAX, b);
        if (!Object.keys(fields).length) return reply.error(interaction, 'Indica efectivo y/o banco.');
        await eco.setAccount(gid, user.id, fields);
        text = `💼 Dinero de <@${user.id}> establecido.`;
      } else {
        await eco.setAccount(gid, user.id, { cash: cfg.economy.startCash, bank: cfg.economy.startBank, last_daily: 0, last_work: 0, salary_claims: {} });
        text = `♻️ Economía de <@${user.id}> reiniciada a los valores iniciales.`;
      }
      const acc = await eco.getAccount(gid, user.id);
      await sendLog(interaction.guild, cfg.economy.logChannel, { embeds: [makeEmbed(cfg, { title: '💼 Administración de economía', description: `${text}\nPor <@${interaction.user.id}>\n💵 ${money(cfg, acc.cash)} · 🏦 ${money(cfg, acc.bank)}`, color: '#16A34A' })] });
      return reply.success(interaction, `${text}\n💵 Efectivo: ${money(cfg, acc.cash)} · 🏦 Banco: ${money(cfg, acc.bank)}`);
    },
  },
];
