const { Pool } = require('pg');
const { SIGNUP_DEFAULT_CREDITS, SIGNUP_DEFAULT_MEMBER_DAYS } = require('./constants');

let pool = null;

function pgConfig() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('未配置 DATABASE_URL，无法连接 PostgreSQL');
  }
  const dbSslRaw = String(process.env.DB_SSL || '').toLowerCase().trim();
  const useSsl =
    dbSslRaw === '1' || dbSslRaw === 'true'
      ? true
      : dbSslRaw === '0' || dbSslRaw === 'false'
        ? false
        : process.env.NODE_ENV === 'production';
  const rejectUnauthorized =
    process.env.DB_SSL_REJECT_UNAUTHORIZED !== '0' &&
    process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';
  return {
    connectionString,
    ssl: useSsl ? { rejectUnauthorized } : false,
    max: Math.max(2, parseInt(process.env.PG_POOL_MAX || '12', 10) || 12),
  };
}

async function ensureSchema(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            BIGSERIAL PRIMARY KEY,
      username      TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name  TEXT NOT NULL,
      department    TEXT NOT NULL,
      email         TEXT,
      created_at    TIMESTAMPTZ DEFAULT now()
    )
  `);
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
    ON users(email) WHERE email IS NOT NULL AND length(trim(email)) > 0
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS user_wallets (
      user_id           BIGINT PRIMARY KEY REFERENCES users(id),
      credits           INTEGER NOT NULL DEFAULT 0,
      membership_until  TIMESTAMPTZ
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS user_app_free_use (
      user_id    BIGINT NOT NULL REFERENCES users(id),
      app_id     TEXT   NOT NULL,
      used_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, app_id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS credit_ledger (
      id               BIGSERIAL PRIMARY KEY,
      user_id          BIGINT NOT NULL REFERENCES users(id),
      app_id           TEXT,
      delta            INTEGER NOT NULL,
      balance_after    INTEGER NOT NULL,
      reason           TEXT    NOT NULL,
      idempotency_key  TEXT UNIQUE,
      created_at       TIMESTAMPTZ DEFAULT now()
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_credit_ledger_user_id_id_desc
    ON credit_ledger(user_id, id DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_credit_ledger_user_id_created_at_desc
    ON credit_ledger(user_id, created_at DESC)
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS consume_idempotency (
      idempotency_key  TEXT PRIMARY KEY,
      user_id          BIGINT NOT NULL REFERENCES users(id),
      app_id           TEXT NOT NULL,
      response_json    TEXT NOT NULL,
      created_at       TIMESTAMPTZ DEFAULT now()
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS email_login_codes (
      id         BIGSERIAL PRIMARY KEY,
      email      TEXT NOT NULL,
      code_hash  TEXT NOT NULL,
      purpose    TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts   INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_email_login_codes_lookup
    ON email_login_codes(email, purpose)
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS otp_send_log (
      id         BIGSERIAL PRIMARY KEY,
      email      TEXT NOT NULL,
      purpose    TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_otp_send_log_email
    ON otp_send_log(email, created_at)
  `);
}

async function getDb() {
  if (pool) return pool;
  pool = new Pool(pgConfig());
  await pool.query('SELECT 1');
  await ensureSchema(pool);
  return pool;
}

/** 规范化邮箱：小写、trim（调用方保证格式） */
function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

/** 新用户默认赠送积分（仅首次插入钱包时生效） */
function defaultMembershipUntil() {
  if (SIGNUP_DEFAULT_MEMBER_DAYS <= 0) return null;
  const ms = SIGNUP_DEFAULT_MEMBER_DAYS * 24 * 60 * 60 * 1000;
  return new Date(Date.now() + ms).toISOString();
}

async function ensureUserWallet(userId, client = null) {
  if (!userId) return;
  const db = client || await getDb();
  await db.query(
    `INSERT INTO user_wallets (user_id, credits, membership_until)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       credits = user_wallets.credits,
       membership_until = COALESCE(user_wallets.membership_until, EXCLUDED.membership_until)`,
    [userId, SIGNUP_DEFAULT_CREDITS, defaultMembershipUntil()]
  );
}

function persist() {
  // PostgreSQL 持久化由数据库自身保障，此处保留兼容空实现
}

async function withTransaction(fn) {
  const db = await getDb();
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // ignore rollback failure
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { getDb, ensureSchema, persist, ensureUserWallet, normalizeEmail, withTransaction };
