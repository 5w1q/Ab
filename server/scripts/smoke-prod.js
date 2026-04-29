const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const DEFAULT_BASE_URL = process.env.SMOKE_BASE_URL || `http://127.0.0.1:${process.env.PORT || 3847}`;
const DUMMY_TURNSTILE_TOKEN =
  process.env.SMOKE_TURNSTILE_TOKEN || 'XXXX.DUMMY.TOKEN.XXXX';
const APP_ID = process.env.SMOKE_APP_ID || 'market-pulse';
const STRICT_MAIL =
  process.argv.includes('--strict-mail') ||
  process.env.SMOKE_STRICT_MAIL === '1' ||
  String(process.env.SMOKE_STRICT_MAIL || '').toLowerCase() === 'true';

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

class CookieJar {
  constructor() {
    this.map = new Map();
  }

  addSetCookie(headers) {
    const setCookie = headers.getSetCookie ? headers.getSetCookie() : [];
    for (const row of setCookie) {
      const first = String(row || '').split(';')[0] || '';
      const idx = first.indexOf('=');
      if (idx <= 0) continue;
      const name = first.slice(0, idx).trim();
      const value = first.slice(idx + 1).trim();
      this.map.set(name, value);
    }
  }

  header() {
    const parts = [];
    for (const [k, v] of this.map.entries()) parts.push(`${k}=${v}`);
    return parts.join('; ');
  }
}

async function apiFetch(baseUrl, jar, endpoint, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!headers.has('content-type') && options.body != null) {
    headers.set('content-type', 'application/json');
  }
  const cookie = jar.header();
  if (cookie) headers.set('cookie', cookie);
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body,
  });
  jar.addSetCookie(res.headers);
  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = raw;
  }
  return { res, data };
}

function line(status, name, detail = '') {
  const tail = detail ? ` - ${detail}` : '';
  console.log(`[${status}] ${name}${tail}`);
}

async function createSmokeUser(pool) {
  const email = `smoke_${Date.now()}_${Math.floor(Math.random() * 100000)}@qq.com`;
  const password = `Smoke#${Date.now()}!`;
  const displayName = 'Smoke Bot';
  const department = '未分配';
  const passwordHash = await bcrypt.hash(password, 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO users (username, password_hash, display_name, department, email)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [email, passwordHash, displayName, department, email]
    );
    const userId = Number(inserted.rows[0].id);
    await client.query('COMMIT');
    return { userId, email, password };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function cleanupSmokeUser(pool, user) {
  if (!user || !user.userId) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM consume_idempotency WHERE user_id = $1', [user.userId]);
    await client.query('DELETE FROM credit_ledger WHERE user_id = $1', [user.userId]);
    await client.query('DELETE FROM user_app_free_use WHERE user_id = $1', [user.userId]);
    await client.query('DELETE FROM user_wallets WHERE user_id = $1', [user.userId]);
    await client.query('DELETE FROM email_login_codes WHERE email = $1', [user.email]);
    await client.query('DELETE FROM otp_send_log WHERE email = $1', [user.email]);
    await client.query('DELETE FROM users WHERE id = $1', [user.userId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function main() {
  const baseUrl = DEFAULT_BASE_URL.replace(/\/+$/, '');
  const jar = new CookieJar();
  const pool = createPool();
  let smokeUser = null;
  let failed = false;
  let loggedIn = false;

  console.log(`Smoke target: ${baseUrl}`);
  line('INFO', 'mail-check-mode', STRICT_MAIL ? 'strict' : 'warn-only');

  try {
    smokeUser = await createSmokeUser(pool);
    line('PASS', 'setup-user', `created ${smokeUser.email}`);

    try {
      const { res, data } = await apiFetch(baseUrl, jar, '/api/account/health');
      if (!res.ok || !data || data.ok !== true) throw new Error(`health ${res.status}`);
      line('PASS', 'health', 'account service reachable');
    } catch (err) {
      failed = true;
      line('FAIL', 'health', err && err.message ? err.message : String(err));
    }

    try {
      const { res, data } = await apiFetch(baseUrl, jar, '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: smokeUser.email, password: smokeUser.password }),
      });
      if (!res.ok || !data?.ok) throw new Error(`login ${res.status}`);
      loggedIn = true;
      line('PASS', 'login', 'password login ok');
    } catch (err) {
      failed = true;
      line('FAIL', 'login', err && err.message ? err.message : String(err));
    }

    if (loggedIn) {
      try {
        const { res, data } = await apiFetch(baseUrl, jar, '/api/auth/me');
        if (!res.ok || !data?.ok || !data?.user?.id) throw new Error(`me ${res.status}`);
        line('PASS', 'me', `user=${data.user.username}`);
      } catch (err) {
        failed = true;
        line('FAIL', 'me', err && err.message ? err.message : String(err));
      }

      try {
        const { res, data } = await apiFetch(baseUrl, jar, '/api/account/summary');
        if (!res.ok || !data?.ok) throw new Error(`summary ${res.status}`);
        line('PASS', 'summary', `credits=${data.credits}`);
      } catch (err) {
        failed = true;
        line('FAIL', 'summary', err && err.message ? err.message : String(err));
      }

      try {
        const verify = await apiFetch(baseUrl, jar, '/api/auth/captcha/verify', {
          method: 'POST',
          body: JSON.stringify({ captchaToken: DUMMY_TURNSTILE_TOKEN }),
        });
        if (!verify.res.ok || !verify.data?.captchaId || !verify.data?.captchaToken) {
          throw new Error(`captcha-verify ${verify.res.status}`);
        }
        const sendEmail = smokeUser.email;
        const sendCode = await apiFetch(baseUrl, jar, '/api/auth/send-code', {
          method: 'POST',
          body: JSON.stringify({
            email: sendEmail,
            purpose: 'login',
            captchaId: verify.data.captchaId,
            captchaToken: verify.data.captchaToken,
          }),
        });
        if (!sendCode.res.ok || !sendCode.data?.ok) {
          throw new Error(`send-code ${sendCode.res.status}`);
        }
        line('PASS', 'send-code', `otp trigger accepted for ${sendEmail}`);
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        if (STRICT_MAIL) {
          failed = true;
          line('FAIL', 'send-code', msg);
        } else {
          line('WARN', 'send-code', `${msg} (ignored in warn-only mode)`);
        }
      }

      try {
        const idemKey = `smoke-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
        const { res, data } = await apiFetch(baseUrl, jar, '/api/account/try-consume', {
          method: 'POST',
          body: JSON.stringify({
            app_id: APP_ID,
            idempotency_key: idemKey,
          }),
        });
        if (!res.ok || !data?.ok) throw new Error(`try-consume ${res.status}`);
        line('PASS', 'try-consume', `allowed=${data.allowed} mode=${data.mode || data.reason}`);
      } catch (err) {
        failed = true;
        line('FAIL', 'try-consume', err && err.message ? err.message : String(err));
      }

      try {
        const { res, data } = await apiFetch(baseUrl, jar, '/api/account/ledger?limit=10');
        if (!res.ok || !data?.ok || !Array.isArray(data.entries)) {
          throw new Error(`ledger ${res.status}`);
        }
        line('PASS', 'ledger', `entries=${data.entries.length}`);
      } catch (err) {
        failed = true;
        line('FAIL', 'ledger', err && err.message ? err.message : String(err));
      }

      try {
        const { res } = await apiFetch(baseUrl, jar, '/api/account/ledger/export?limit=20');
        if (!res.ok) throw new Error(`ledger-export ${res.status}`);
        line('PASS', 'ledger-export', `status=${res.status}`);
      } catch (err) {
        failed = true;
        line('FAIL', 'ledger-export', err && err.message ? err.message : String(err));
      }

      try {
        const { res, data } = await apiFetch(baseUrl, jar, '/api/auth/logout', {
          method: 'POST',
        });
        if (!res.ok || !data?.ok) throw new Error(`logout ${res.status}`);
        line('PASS', 'logout', 'logout ok');
      } catch (err) {
        failed = true;
        line('FAIL', 'logout', err && err.message ? err.message : String(err));
      }
    } else {
      failed = true;
      line('FAIL', 'auth-chain', 'skipped me/summary/send-code/consume/ledger/export due to login failure');
    }
  } catch (err) {
    failed = true;
    line('FAIL', 'setup-user', err && err.message ? err.message : String(err));
  } finally {
    try {
      await cleanupSmokeUser(pool, smokeUser);
      if (smokeUser) line('PASS', 'cleanup-user', `removed ${smokeUser.email}`);
    } catch (cleanupErr) {
      failed = true;
      line(
        'FAIL',
        'cleanup-user',
        cleanupErr && cleanupErr.message ? cleanupErr.message : String(cleanupErr)
      );
    }
    await pool.end();
  }

  if (failed) process.exit(1);
  line('PASS', 'smoke', 'all critical checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
