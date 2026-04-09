const path = require('path');
const fs   = require('fs');
const initSqlJs = require('sql.js');

const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH  = path.join(DATA_DIR, 'ab.db');

let db = null;

async function getDb() {
  if (db) return db;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const buf = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT    UNIQUE NOT NULL,
      password_hash TEXT    NOT NULL,
      display_name  TEXT    NOT NULL,
      department    TEXT    NOT NULL,
      created_at    TEXT    DEFAULT (datetime('now','localtime'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_wallets (
      user_id           INTEGER PRIMARY KEY,
      credits           INTEGER NOT NULL DEFAULT 0,
      membership_until  TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_app_free_use (
      user_id    INTEGER NOT NULL,
      app_id     TEXT    NOT NULL,
      used_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, app_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS credit_ledger (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL,
      app_id           TEXT,
      delta            INTEGER NOT NULL,
      balance_after    INTEGER NOT NULL,
      reason           TEXT    NOT NULL,
      idempotency_key  TEXT    UNIQUE,
      created_at       TEXT    DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS consume_idempotency (
      idempotency_key  TEXT PRIMARY KEY,
      user_id          INTEGER NOT NULL,
      app_id           TEXT    NOT NULL,
      response_json    TEXT    NOT NULL,
      created_at       TEXT    DEFAULT (datetime('now','localtime'))
    )
  `);

  persist();
  return db;
}

/** 新用户默认赠送积分（仅首次插入钱包时生效） */
function ensureUserWallet(userId) {
  if (!db) return;
  db.run(
    `INSERT OR IGNORE INTO user_wallets (user_id, credits, membership_until)
     VALUES (?, 100, NULL)`,
    [userId]
  );
}

function persist() {
  if (!db) return;
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

module.exports = { getDb, persist, ensureUserWallet };
