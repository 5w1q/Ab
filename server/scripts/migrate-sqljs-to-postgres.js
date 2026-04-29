const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const { Pool } = require('pg');
const { createBackup } = require('./backup-postgres');
const { ensureSchema } = require('../db');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const SQLITE_PATH = process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'ab.db');

function reqEnv(key) {
  const v = String(process.env[key] || '').trim();
  if (!v) throw new Error(`Missing env: ${key}`);
  return v;
}

async function loadSqlite() {
  if (!fs.existsSync(SQLITE_PATH)) {
    throw new Error(`SQLite file not found: ${SQLITE_PATH}`);
  }
  const SQL = await initSqlJs();
  const buf = fs.readFileSync(SQLITE_PATH);
  return new SQL.Database(buf);
}

function readRows(db, sql, params = []) {
  const r = db.exec(sql, params);
  if (!r.length) return [];
  const cols = r[0].columns;
  return r[0].values.map((vals) => {
    const row = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return row;
  });
}

async function main() {
  reqEnv('DATABASE_URL');
  const backupFile = await createBackup();
  console.log(`Pre-migration backup ready: ${backupFile}`);

  const sqlite = await loadSqlite();
  const pg = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl:
      process.env.DB_SSL === '1' || process.env.DB_SSL === 'true'
        ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== '0' }
        : false,
  });

  const client = await pg.connect();
  try {
    await ensureSchema(client);
    await client.query('BEGIN');

    const users = readRows(sqlite, `
      SELECT id, username, password_hash, display_name, department, email, created_at
      FROM users
      ORDER BY id ASC
    `);
    for (const row of users) {
      await client.query(
        `INSERT INTO users (id, username, password_hash, display_name, department, email, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [row.id, row.username, row.password_hash, row.display_name, row.department, row.email, row.created_at]
      );
    }
    if (users.length) {
      await client.query(`SELECT setval(pg_get_serial_sequence('users','id'), (SELECT MAX(id) FROM users))`);
    }

    const wallets = readRows(sqlite, `SELECT user_id, credits, membership_until FROM user_wallets`);
    for (const row of wallets) {
      await client.query(
        `INSERT INTO user_wallets (user_id, credits, membership_until)
         VALUES ($1,$2,$3)
         ON CONFLICT (user_id) DO UPDATE SET credits = EXCLUDED.credits, membership_until = EXCLUDED.membership_until`,
        [row.user_id, row.credits, row.membership_until]
      );
    }

    const freeUse = readRows(sqlite, `SELECT user_id, app_id, used_count FROM user_app_free_use`);
    for (const row of freeUse) {
      await client.query(
        `INSERT INTO user_app_free_use (user_id, app_id, used_count)
         VALUES ($1,$2,$3)
         ON CONFLICT (user_id, app_id) DO UPDATE SET used_count = EXCLUDED.used_count`,
        [row.user_id, row.app_id, row.used_count]
      );
    }

    const ledger = readRows(sqlite, `
      SELECT id, user_id, app_id, delta, balance_after, reason, idempotency_key, created_at
      FROM credit_ledger
      ORDER BY id ASC
    `);
    for (const row of ledger) {
      await client.query(
        `INSERT INTO credit_ledger (id, user_id, app_id, delta, balance_after, reason, idempotency_key, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [row.id, row.user_id, row.app_id, row.delta, row.balance_after, row.reason, row.idempotency_key, row.created_at]
      );
    }
    if (ledger.length) {
      await client.query(`SELECT setval(pg_get_serial_sequence('credit_ledger','id'), (SELECT MAX(id) FROM credit_ledger))`);
    }

    const idem = readRows(sqlite, `
      SELECT idempotency_key, user_id, app_id, response_json, created_at
      FROM consume_idempotency
    `);
    for (const row of idem) {
      await client.query(
        `INSERT INTO consume_idempotency (idempotency_key, user_id, app_id, response_json, created_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [row.idempotency_key, row.user_id, row.app_id, row.response_json, row.created_at]
      );
    }

    const codes = readRows(sqlite, `
      SELECT id, email, code_hash, purpose, expires_at, attempts, created_at
      FROM email_login_codes
      ORDER BY id ASC
    `);
    for (const row of codes) {
      await client.query(
        `INSERT INTO email_login_codes (id, email, code_hash, purpose, expires_at, attempts, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [row.id, row.email, row.code_hash, row.purpose, row.expires_at, row.attempts, row.created_at]
      );
    }
    if (codes.length) {
      await client.query(`SELECT setval(pg_get_serial_sequence('email_login_codes','id'), (SELECT MAX(id) FROM email_login_codes))`);
    }

    const sends = readRows(sqlite, `
      SELECT id, email, purpose, created_at
      FROM otp_send_log
      ORDER BY id ASC
    `);
    for (const row of sends) {
      await client.query(
        `INSERT INTO otp_send_log (id, email, purpose, created_at)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (id) DO NOTHING`,
        [row.id, row.email, row.purpose, row.created_at]
      );
    }
    if (sends.length) {
      await client.query(`SELECT setval(pg_get_serial_sequence('otp_send_log','id'), (SELECT MAX(id) FROM otp_send_log))`);
    }

    await client.query('COMMIT');
    console.log('Migration completed.');
    console.log(`users=${users.length}, wallets=${wallets.length}, free_use=${freeUse.length}, ledger=${ledger.length}, idem=${idem.length}, otp_codes=${codes.length}, otp_send_log=${sends.length}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pg.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
