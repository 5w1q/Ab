const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const { Pool } = require('pg');
const { ensureSchema } = require('../db');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const SQLITE_PATH = process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'ab.db');
const TABLES = [
  { name: 'users', orderBy: 'id ASC', key: ['id'], cols: ['id', 'username', 'display_name', 'department', 'email'] },
  { name: 'user_wallets', orderBy: 'user_id ASC', key: ['user_id'], cols: ['user_id', 'credits', 'membership_until'] },
  { name: 'user_app_free_use', orderBy: 'user_id ASC, app_id ASC', key: ['user_id', 'app_id'], cols: ['user_id', 'app_id', 'used_count'] },
  { name: 'credit_ledger', orderBy: 'id ASC', key: ['id'], cols: ['id', 'user_id', 'app_id', 'delta', 'balance_after', 'reason', 'idempotency_key'] },
  { name: 'consume_idempotency', orderBy: 'idempotency_key ASC', key: ['idempotency_key'], cols: ['idempotency_key', 'user_id', 'app_id', 'response_json'] },
  { name: 'email_login_codes', orderBy: 'id ASC', key: ['id'], cols: ['id', 'email', 'purpose', 'attempts'] },
  { name: 'otp_send_log', orderBy: 'id ASC', key: ['id'], cols: ['id', 'email', 'purpose'] },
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

async function loadSqlite() {
  if (!fs.existsSync(SQLITE_PATH)) {
    throw new Error(`SQLite file not found: ${SQLITE_PATH}`);
  }
  const SQL = await initSqlJs();
  const buf = fs.readFileSync(SQLITE_PATH);
  return new SQL.Database(buf);
}

function readRowsSqlite(db, sql, params = []) {
  const r = db.exec(sql, params);
  if (!r.length) return [];
  const cols = r[0].columns;
  return r[0].values.map((vals) => {
    const row = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return row;
  });
}

function normalize(v) {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function pickSample(rows) {
  if (!rows.length) return [];
  const idx = new Set([0, 1, 2, rows.length - 1, rows.length - 2, rows.length - 3].filter((i) => i >= 0 && i < rows.length));
  return [...idx].sort((a, b) => a - b).map((i) => rows[i]);
}

function keySig(row, keys) {
  return keys.map((k) => `${k}:${normalize(row[k])}`).join('|');
}

async function tableExists(client, tableName) {
  const r = await client.query(`SELECT to_regclass($1) AS reg`, [`public.${tableName}`]);
  return !!r.rows[0]?.reg;
}

function colsSig(row, cols) {
  return cols.map((c) => `${c}:${normalize(row[c])}`).join('|');
}

async function main() {
  const sqlite = await loadSqlite();
  const pg = createPool();
  const client = await pg.connect();

  let mismatch = false;
  try {
    await ensureSchema(client);
    for (const t of TABLES) {
      const sRows = readRowsSqlite(sqlite, `SELECT * FROM ${t.name} ORDER BY ${t.orderBy}`);
      let pRows = [];
      if (await tableExists(client, t.name)) {
        const pRes = await client.query(`SELECT * FROM ${t.name} ORDER BY ${t.orderBy}`);
        pRows = pRes.rows;
      }

      const countOk = sRows.length === pRows.length;
      console.log(`[count] ${t.name}: sqlite=${sRows.length}, pg=${pRows.length}, ok=${countOk}`);
      if (!countOk) mismatch = true;

      const pMap = new Map(pRows.map((r) => [keySig(r, t.key), r]));
      const samples = pickSample(sRows);
      for (const s of samples) {
        const k = keySig(s, t.key);
        const p = pMap.get(k);
        if (!p) {
          console.log(`[sample] ${t.name}: missing key in pg => ${k}`);
          mismatch = true;
          continue;
        }
        const sSig = colsSig(s, t.cols);
        const pSig = colsSig(p, t.cols);
        const ok = sSig === pSig;
        console.log(`[sample] ${t.name}: key=${k} ok=${ok}`);
        if (!ok) {
          console.log(`  sqlite=${sSig}`);
          console.log(`  pg    =${pSig}`);
          mismatch = true;
        }
      }
    }
  } finally {
    client.release();
    await pg.end();
  }

  if (mismatch) {
    console.error('Migration verification FAILED.');
    process.exit(2);
  }
  console.log('Migration verification PASSED.');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
