const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS transactions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  type           TEXT    NOT NULL CHECK (type IN ('expense','income')),
  amount         INTEGER NOT NULL CHECK (amount > 0),
  category       TEXT    NOT NULL,
  note           TEXT    NOT NULL DEFAULT '',
  payment_method TEXT    CHECK (payment_method IN ('card','cash','credit')),
  date           TEXT    NOT NULL,
  source         TEXT    NOT NULL DEFAULT 'text' CHECK (source IN ('text','voice','receipt','manual')),
  created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);

CREATE TABLE IF NOT EXISTS obligations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL,
  amount     INTEGER NOT NULL CHECK (amount > 0),
  due_date   TEXT    NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'loan' CHECK (kind IN ('loan','credit','bill','other')),
  status     TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  paid_at    TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_obligations_due ON obligations(due_date);
`;

function openDb(file = process.env.ALFRED_DB || path.join(__dirname, '..', 'data', 'alfred.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

function createRepo(db) {
  const q = {
    insertTx: db.prepare(`INSERT INTO transactions (type, amount, category, note, payment_method, date, source)
                          VALUES (@type, @amount, @category, @note, @payment_method, @date, @source)`),
    getTx: db.prepare('SELECT * FROM transactions WHERE id = ?'),
    delTx: db.prepare('DELETE FROM transactions WHERE id = ?'),
    listTx: db.prepare(`SELECT * FROM transactions WHERE date BETWEEN @from AND @to
                        ORDER BY date DESC, id DESC LIMIT @limit`),
    byCategory: db.prepare(`SELECT category, SUM(amount) AS amount FROM transactions
                            WHERE type = 'expense' AND date BETWEEN ? AND ? GROUP BY category ORDER BY amount DESC`),
    byDay: db.prepare(`SELECT date, SUM(amount) AS amount FROM transactions
                       WHERE type = 'expense' AND date BETWEEN ? AND ? GROUP BY date`),
    insertOb: db.prepare('INSERT INTO obligations (title, amount, due_date, kind) VALUES (@title, @amount, @due_date, @kind)'),
    getOb: db.prepare('SELECT * FROM obligations WHERE id = ?'),
    listOb: db.prepare(`SELECT * FROM obligations WHERE (@status IS NULL OR status = @status)
                        AND due_date BETWEEN @from AND @to ORDER BY due_date, id`),
    delOb: db.prepare('DELETE FROM obligations WHERE id = ?'),
    markPaid: db.prepare("UPDATE obligations SET status = 'paid', paid_at = datetime('now') WHERE id = ? AND status = 'pending'")
  };

  return {
    addTransaction(t) {
      const info = q.insertTx.run({ payment_method: null, note: '', source: 'manual', ...t });
      return q.getTx.get(info.lastInsertRowid);
    },
    getTransaction: (id) => q.getTx.get(id),
    deleteTransaction: (id) => q.delTx.run(id).changes > 0,
    listTransactions: ({ from = '0000-01-01', to = '9999-12-31', limit = 200 } = {}) => q.listTx.all({ from, to, limit }),
    expensesByCategory: (from, to) => q.byCategory.all(from, to),
    expensesByDay: (from, to) => q.byDay.all(from, to),
    addObligation: (o) => q.getOb.get(q.insertOb.run({ kind: 'loan', ...o }).lastInsertRowid),
    getObligation: (id) => q.getOb.get(id),
    deleteObligation: (id) => q.delOb.run(id).changes > 0,
    listObligations: ({ status = null, from = '0000-01-01', to = '9999-12-31' } = {}) => q.listOb.all({ status, from, to }),
    payObligation: db.transaction((id, date) => {
      const ob = q.getOb.get(id);
      if (!ob) return { error: 'not_found' };
      if (q.markPaid.run(id).changes === 0) return { error: 'already_paid' };
      const tx = q.getTx.get(q.insertTx.run({
        type: 'expense', amount: ob.amount, category: 'services', note: ob.title,
        payment_method: null, date, source: 'manual'
      }).lastInsertRowid);
      return { obligation: q.getOb.get(id), transaction: tx };
    })
  };
}

module.exports = { openDb, createRepo };
