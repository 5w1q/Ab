const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { BACKUP_DIR } = require('./backup-postgres');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const TABLES_IN_TRUNCATE_ORDER = [
  'consume_idempotency',
  'credit_ledger',
  'user_app_free_use',
  'user_wallets',
  'email_login_codes',
  'otp_send_log',
  'users',
];

const SERIAL_TABLES = ['users', 'credit_ledger', 'email_login_codes', 'otp_send_log'];

function reqEnv(key) {
  const v = String(process.env[key] || '').trim();
  if (!v) throw new Error(`Missing env: ${key}`);
  return v;
}

function createPool() {
  reqEnv('DATABASE_URL');
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl:
      process.env.DB_SSL === '1' || process.env.DB_SSL === 'true'
        ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== '0' }
        : false,
  });
}

function resolveBackupFile() {
  const fromEnv = String(process.env.BACKUP_FILE || '').trim();
  if (fromEnv) return fromEnv;
  const latest = path.join(BACKUP_DIR, 'latest-backup.txt');
  if (!fs.existsSync(latest)) {
    throw new Error('No backup file found. Set BACKUP_FILE or run backup first.');
  }
  return fs.readFileSync(latest, 'utf8').trim();
}

async function insertRows(client, table, rows) {
  if (!rows || !rows.length) return;
  const cols = Object.keys(rows[0]);
  const colSql = cols.map((c) => `"${c}"`).join(', ');
  for (const row of rows) {
    const values = cols.map((c) => row[c]);
    const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
    await client.query(
      `INSERT INTO ${table} (${colSql}) VALUES (${placeholders})`,
      values
    );
  }
}

async function resetSerial(client, table) {
  await client.query(`
    SELECT setval(
      pg_get_serial_sequence('${table}', 'id'),
      COALESCE((SELECT MAX(id) FROM ${table}), 1),
      (SELECT COUNT(*) > 0 FROM ${table})
    )
  `);
}

async function main() {
  const backupFile = resolveBackupFile();
  if (!fs.existsSync(backupFile)) {
    throw new Error(`Backup file not found: ${backupFile}`);
  }
  const raw = fs.readFileSync(backupFile, 'utf8');
  const backup = JSON.parse(raw);

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`TRUNCATE TABLE ${TABLES_IN_TRUNCATE_ORDER.join(', ')} RESTART IDENTITY CASCADE`);

    for (const t of TABLES_IN_TRUNCATE_ORDER.slice().reverse()) {
      await insertRows(client, t, backup.tables[t] || []);
    }

    for (const t of SERIAL_TABLES) {
      await resetSerial(client, t);
    }

    await client.query('COMMIT');
    console.log(`Rollback restore completed from: ${backupFile}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Rollback failed:', err);
  process.exit(1);
});
