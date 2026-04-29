const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const TABLES = [
  { name: 'users', orderBy: 'id ASC' },
  { name: 'user_wallets', orderBy: 'user_id ASC' },
  { name: 'user_app_free_use', orderBy: 'user_id ASC, app_id ASC' },
  { name: 'credit_ledger', orderBy: 'id ASC' },
  { name: 'consume_idempotency', orderBy: 'idempotency_key ASC' },
  { name: 'email_login_codes', orderBy: 'id ASC' },
  { name: 'otp_send_log', orderBy: 'id ASC' },
];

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

function toStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function tableExists(client, tableName) {
  const r = await client.query(`SELECT to_regclass($1) AS reg`, [`public.${tableName}`]);
  return !!r.rows[0]?.reg;
}

async function createBackup() {
  const pool = createPool();
  const client = await pool.connect();
  try {
    const backup = {
      createdAt: new Date().toISOString(),
      source: 'postgres',
      tables: {},
      counts: {},
    };

    for (const t of TABLES) {
      if (!(await tableExists(client, t.name))) {
        backup.tables[t.name] = [];
        backup.counts[t.name] = 0;
        continue;
      }
      const q = await client.query(`SELECT * FROM ${t.name} ORDER BY ${t.orderBy}`);
      backup.tables[t.name] = q.rows;
      backup.counts[t.name] = q.rows.length;
    }

    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }

    const backupFile = path.join(BACKUP_DIR, `pg-backup-${toStamp()}.json`);
    fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2), 'utf8');
    fs.writeFileSync(path.join(BACKUP_DIR, 'latest-backup.txt'), backupFile, 'utf8');

    console.log(`Backup written: ${backupFile}`);
    console.log(`Counts: ${JSON.stringify(backup.counts)}`);
    return backupFile;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  createBackup().catch((err) => {
    console.error('Backup failed:', err);
    process.exit(1);
  });
}

module.exports = { createBackup, TABLES, BACKUP_DIR };
