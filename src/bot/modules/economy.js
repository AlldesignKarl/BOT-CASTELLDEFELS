/** Economía: efectivo, banco, trabajos, sueldos, tienda e inventario. */
const db = require('../../database');
const { getConfig } = require('../../config');

function getAccount(guildId, userId) {
  let acc = db.prepare('SELECT * FROM economy WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  if (!acc) {
    const cfg = getConfig(guildId);
    db.prepare('INSERT OR IGNORE INTO economy (guild_id, user_id, cash, bank) VALUES (?, ?, ?, ?)').run(guildId, userId, cfg.economy.startCash, cfg.economy.startBank);
    acc = db.prepare('SELECT * FROM economy WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  }
  return { ...acc, salary_claims: JSON.parse(acc.salary_claims || '{}') };
}

function setAccount(guildId, userId, fields) {
  getAccount(guildId, userId);
  const keys = Object.keys(fields);
  const values = keys.map((k) => (k === 'salary_claims' ? JSON.stringify(fields[k]) : fields[k]));
  db.prepare(`UPDATE economy SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE guild_id = ? AND user_id = ?`).run(...values, guildId, userId);
  return getAccount(guildId, userId);
}

/** Suma (o resta) dinero de forma atómica. Lanza error si no hay saldo suficiente. */
function addMoney(guildId, userId, { cash = 0, bank = 0 }, { allowNegative = false } = {}) {
  return db.transaction(() => {
    const acc = getAccount(guildId, userId);
    const newCash = acc.cash + cash;
    const newBank = acc.bank + bank;
    if (!allowNegative && (newCash < 0 || newBank < 0)) throw new Error('No tienes suficiente dinero.');
    db.prepare('UPDATE economy SET cash = ?, bank = ? WHERE guild_id = ? AND user_id = ?').run(newCash, newBank, guildId, userId);
    return getAccount(guildId, userId);
  })();
}

function transfer(guildId, fromId, toId, amount, { from = 'cash', to = 'cash', fee = 0 } = {}) {
  return db.transaction(() => {
    const a = getAccount(guildId, fromId);
    if (a[from] < amount) throw new Error('No tienes suficiente dinero.');
    addMoney(guildId, fromId, { [from]: -amount });
    addMoney(guildId, toId, { [to]: amount - fee });
    return { from: getAccount(guildId, fromId), to: getAccount(guildId, toId) };
  })();
}

/** Paga primero con efectivo y el resto con banco. */
function pay(guildId, userId, amount) {
  return db.transaction(() => {
    const acc = getAccount(guildId, userId);
    if (acc.cash + acc.bank < amount) throw new Error('No tienes suficiente dinero (efectivo + banco).');
    const fromCash = Math.min(acc.cash, amount);
    return addMoney(guildId, userId, { cash: -fromCash, bank: -(amount - fromCash) });
  })();
}

function rankOf(guildId, userId) {
  const acc = getAccount(guildId, userId);
  const r = db.prepare('SELECT COUNT(*) AS n FROM economy WHERE guild_id = ? AND (cash + bank) > ?').get(guildId, acc.cash + acc.bank);
  return r.n + 1;
}

function leaderboard(guildId, limit = 10, offset = 0) {
  return db.prepare('SELECT user_id, cash, bank, (cash + bank) AS total FROM economy WHERE guild_id = ? ORDER BY total DESC LIMIT ? OFFSET ?').all(guildId, limit, offset);
}

function getInventory(guildId, userId) {
  return db.prepare('SELECT * FROM inventory WHERE guild_id = ? AND user_id = ? AND quantity > 0 ORDER BY item_name').all(guildId, userId);
}

function addItem(guildId, userId, item, qty) {
  db.prepare(`INSERT INTO inventory (guild_id, user_id, item_id, item_name, quantity) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id, item_id) DO UPDATE SET quantity = quantity + excluded.quantity, item_name = excluded.item_name`)
    .run(guildId, userId, item.id, `${item.emoji ? `${item.emoji} ` : ''}${item.name}`, qty);
}

function removeItem(guildId, userId, itemId, qty) {
  const r = db.prepare('SELECT quantity FROM inventory WHERE guild_id = ? AND user_id = ? AND item_id = ?').get(guildId, userId, itemId);
  if (!r || r.quantity < qty) throw new Error('No tienes suficientes unidades de ese artículo.');
  db.prepare('UPDATE inventory SET quantity = quantity - ? WHERE guild_id = ? AND user_id = ? AND item_id = ?').run(qty, guildId, userId, itemId);
}

module.exports = { getAccount, setAccount, addMoney, transfer, pay, rankOf, leaderboard, getInventory, addItem, removeItem };
