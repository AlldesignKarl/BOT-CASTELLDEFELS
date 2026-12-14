/** Economía: efectivo, banco, trabajos, sueldos, tienda e inventario. */
const db = require('../../database');
const { getConfig } = require('../../config');

const parse = (acc) => ({ ...acc, salary_claims: JSON.parse(acc.salary_claims || '{}') });

async function ensureAccount(guildId, userId, q = db) {
  const cfg = getConfig(guildId);
  await q.run('INSERT INTO economy (guild_id, user_id, cash, bank) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, user_id) DO NOTHING',
    guildId, userId, cfg.economy.startCash, cfg.economy.startBank);
}

async function getAccount(guildId, userId) {
  let acc = await db.get('SELECT * FROM economy WHERE guild_id = ? AND user_id = ?', guildId, userId);
  if (!acc) {
    await ensureAccount(guildId, userId);
    acc = await db.get('SELECT * FROM economy WHERE guild_id = ? AND user_id = ?', guildId, userId);
  }
  return parse(acc);
}

const ACCOUNT_FIELDS = new Set(['cash', 'bank', 'last_daily', 'last_work', 'salary_claims']);

async function setAccount(guildId, userId, fields) {
  await ensureAccount(guildId, userId);
  const keys = Object.keys(fields).filter((k) => ACCOUNT_FIELDS.has(k));
  if (keys.length) {
    const values = keys.map((k) => (k === 'salary_claims' ? JSON.stringify(fields[k]) : fields[k]));
    await db.run(`UPDATE economy SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE guild_id = ? AND user_id = ?`, ...values, guildId, userId);
  }
  return await getAccount(guildId, userId);
}

/** Suma (o resta) dinero de forma atómica. Lanza error si no hay saldo suficiente. */
async function addMoney(guildId, userId, { cash = 0, bank = 0 }, { allowNegative = false } = {}, q = db) {
  await ensureAccount(guildId, userId, q);
  const row = await q.get(`UPDATE economy SET cash = cash + ?, bank = bank + ?
    WHERE guild_id = ? AND user_id = ? AND (? = 1 OR (cash + ? >= 0 AND bank + ? >= 0)) RETURNING *`,
  cash, bank, guildId, userId, allowNegative ? 1 : 0, cash, bank);
  if (!row) throw new Error('No tienes suficiente dinero.');
  return parse(row);
}

async function transfer(guildId, fromId, toId, amount, { from = 'cash', to = 'cash', fee = 0 } = {}) {
  if (!['cash', 'bank'].includes(from) || !['cash', 'bank'].includes(to)) throw new Error('Cuenta no válida.');
  return db.tx(async (t) => {
    const a = await addMoney(guildId, fromId, { [from]: -amount }, {}, t);
    const b = await addMoney(guildId, toId, { [to]: amount - fee }, {}, t);
    return { from: fromId === toId ? b : a, to: b };
  });
}

/** Paga primero con efectivo y el resto con banco (atómico). */
async function pay(guildId, userId, amount) {
  await ensureAccount(guildId, userId);
  const row = await db.get(`UPDATE economy SET cash = cash - LEAST(cash, ?), bank = bank - (? - LEAST(cash, ?))
    WHERE guild_id = ? AND user_id = ? AND cash + bank >= ? RETURNING *`, amount, amount, amount, guildId, userId, amount);
  if (!row) throw new Error('No tienes suficiente dinero (efectivo + banco).');
  return parse(row);
}

/**
 * Marca un cobro con espera (trabajo, diario) de forma atómica: solo una petición lo consigue
 * aunque se pulse varias veces a la vez. Devuelve true si se ha podido cobrar.
 */
async function claimCooldown(guildId, userId, field, cooldownMs) {
  if (!['last_work', 'last_daily'].includes(field)) throw new Error('Campo no válido.');
  await ensureAccount(guildId, userId);
  const now = Date.now();
  const r = await db.run(`UPDATE economy SET ${field} = ? WHERE guild_id = ? AND user_id = ? AND ${field} <= ?`, now, guildId, userId, now - cooldownMs);
  return r.changes > 0;
}

/** Guarda los cobros de sueldo solo si nadie los ha cambiado mientras tanto. */
async function swapSalaryClaims(guildId, userId, previous, next) {
  const r = await db.run('UPDATE economy SET salary_claims = ? WHERE guild_id = ? AND user_id = ? AND salary_claims = ?',
    JSON.stringify(next), guildId, userId, JSON.stringify(previous));
  return r.changes > 0;
}

async function rankOf(guildId, userId) {
  const acc = await getAccount(guildId, userId);
  const r = (await db.get('SELECT COUNT(*) AS n FROM economy WHERE guild_id = ? AND (cash + bank) > ?', guildId, acc.cash + acc.bank));
  return r.n + 1;
}

async function leaderboard(guildId, limit = 10, offset = 0) {
  return (await db.all('SELECT user_id, cash, bank, (cash + bank) AS total FROM economy WHERE guild_id = ? ORDER BY total DESC LIMIT ? OFFSET ?', guildId, limit, offset));
}

async function getInventory(guildId, userId) {
  return (await db.all('SELECT * FROM inventory WHERE guild_id = ? AND user_id = ? AND quantity > 0 ORDER BY item_name', guildId, userId));
}

async function addItem(guildId, userId, item, qty) {
  (await db.run(`INSERT INTO inventory (guild_id, user_id, item_id, item_name, quantity) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id, item_id) DO UPDATE SET quantity = inventory.quantity + excluded.quantity, item_name = excluded.item_name`, guildId, userId, item.id, `${item.emoji ? `${item.emoji} ` : ''}${item.name}`, qty));
}

async function removeItem(guildId, userId, itemId, qty) {
  const r = await db.run('UPDATE inventory SET quantity = quantity - ? WHERE guild_id = ? AND user_id = ? AND item_id = ? AND quantity >= ?', qty, guildId, userId, itemId, qty);
  if (!r.changes) throw new Error('No tienes suficientes unidades de ese artículo.');
}

module.exports = { claimCooldown, swapSalaryClaims, getAccount, setAccount, addMoney, transfer, pay, rankOf, leaderboard, getInventory, addItem, removeItem };
