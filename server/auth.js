const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb, ensureUserWallet, normalizeEmail } = require('./db');
const { sendLoginOtpEmail, smtpHealthCheck } = require('./mail');
const {
  initRiskStore,
  checkIpRateLimit,
  reserveCooldown,
  issueCaptchaPass,
  consumeCaptchaPass,
  getRuntimeState,
} = require('./risk-store');
const {
  JWT_SECRET,
  JWT_EXPIRES,
  SESSION_EXTEND_ON_ACTIVITY,
  COOKIE_NAME,
  cookieBaseOptions,
  clearCookieOptions,
  OTP_TTL_SEC,
  OTP_CODE_LENGTH,
  OTP_MIN_SEND_INTERVAL_SEC,
  OTP_MAX_SEND_PER_DAY,
  OTP_BCRYPT_ROUNDS,
  OTP_MAX_VERIFY_ATTEMPTS,
  AUTH_RATE_WINDOW_SEC,
  AUTH_RATE_MAX_CAPTCHA,
  AUTH_RATE_MAX_CAPTCHA_VERIFY,
  AUTH_RATE_MAX_SEND_CODE,
  AUTH_RATE_MAX_LOGIN,
} = require('./constants');
const { readToken, requireAuth } = require('./require-auth');

const router = express.Router();
const riskStoreReady = initRiskStore().catch((err) => {
  console.error('risk store init failed, falling back to memory:', err && err.message ? err.message : err);
});

const DEPARTMENTS = [
  '行政部', '人事部', '供应链', 'AI部', '运营中心', '财务部', '产品研发部',
];

/** 注册页已取消部门选择时写入库中的占位值 */
const DEFAULT_DEPARTMENT = '未分配';

const EMOJI_IN_TEXT_RE = /\p{Extended_Pictographic}/u;

function passwordContainsEmoji(str) {
  return typeof str === 'string' && EMOJI_IN_TEXT_RE.test(str);
}

/** 云验证码（当前默认 Cloudflare Turnstile） */
const CAPTCHA_PROVIDER = 'turnstile';
const CAPTCHA_VERIFY_TTL_MS = 90 * 1000;
const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const securityStats = {
  startedAt: Date.now(),
  rateLimit: { allow: {}, block: {} },
  captcha: {
    challengeIssued: 0,
    verifyOk: 0,
    verifyFail: 0,
    tokenConsumeOk: 0,
    tokenConsumeFail: 0,
  },
  sendCode: {
    ok: 0,
    softDenied: 0,
    failed: 0,
  },
};

function incCounter(obj, key) {
  obj[key] = (obj[key] || 0) + 1;
}

function getClientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  if (typeof xf === 'string' && xf.trim()) {
    return xf.split(',')[0].trim();
  }
  return req.ip || req.connection?.remoteAddress || 'unknown';
}

async function checkIpRate(req, key, limit) {
  const ip = getClientIp(req);
  const { ok } = await checkIpRateLimit({
    key,
    ip,
    limit,
    windowSec: AUTH_RATE_WINDOW_SEC,
  });
  if (ok) incCounter(securityStats.rateLimit.allow, key);
  else incCounter(securityStats.rateLimit.block, key);
  return ok;
}

async function ensureIpRate(req, res, key, limit, message) {
  await riskStoreReady;
  if (await checkIpRate(req, key, limit)) return false;
  res.status(429).json({ error: message });
  return true;
}

function safeTokenEqual(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

function isSecurityProbeAuthorized(req) {
  const expect = process.env.SECURITY_HEALTH_TOKEN;
  if (!expect) return false;
  const got =
    req.headers['x-security-token'] ||
    req.query?.token ||
    req.headers.authorization?.replace(/^Bearer\s+/i, '') ||
    '';
  return safeTokenEqual(expect, got);
}

async function verifyTurnstileToken(req, rawToken) {
  const siteSecret = String(process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!siteSecret) {
    throw new Error('TURNSTILE_SECRET_KEY_NOT_CONFIGURED');
  }
  const token = String(rawToken || '').trim();
  if (!token) return false;
  const body = new URLSearchParams();
  body.set('secret', siteSecret);
  body.set('response', token);
  const ip = getClientIp(req);
  if (ip && ip !== 'unknown') body.set('remoteip', ip);
  const resp = await fetch(TURNSTILE_VERIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!resp.ok) return false;
  const data = await resp.json();
  return data && data.success === true;
}

function createCaptchaChallenge() {
  const siteKey = String(process.env.TURNSTILE_SITE_KEY || '').trim();
  if (!siteKey) {
    throw new Error('TURNSTILE_SITE_KEY_NOT_CONFIGURED');
  }
  return {
    type: CAPTCHA_PROVIDER,
    siteKey,
  };
}

async function verifyAndConsumeCaptchaToken(id, verifyToken) {
  await riskStoreReady;
  return consumeCaptchaPass(id, verifyToken);
}

function isValidEmail(raw) {
  if (!raw || typeof raw !== 'string') return false;
  const s = raw.trim();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/** 与前端注册快捷后缀、推荐 SMTP 一致（不含 Outlook 等） */
const ALLOWED_OTP_EMAIL_SUFFIXES = ['@qq.com', '@163.com', '@139.com', '@gmail.com'];

function isAllowedOtpEmailDomain(emailNorm) {
  if (!emailNorm) return false;
  const lower = String(emailNorm).toLowerCase();
  return ALLOWED_OTP_EMAIL_SUFFIXES.some(suf => lower.endsWith(suf));
}

function generateOtpCode() {
  const n = crypto.randomInt(0, 1_000_000);
  return String(n).padStart(OTP_CODE_LENGTH, '0');
}

async function findUserByEmail(db, emailNorm) {
  const r = await db.query(
    `SELECT id, username, password_hash, display_name, department, email
     FROM users WHERE email = $1 OR username = $1 LIMIT 1`,
    [emailNorm]
  );
  if (!r.rows.length) return null;
  const row = r.rows[0];
  return {
    id: Number(row.id),
    username: row.username,
    password_hash: row.password_hash,
    display_name: row.display_name,
    department: row.department,
    email: row.email != null ? row.email : row.username,
  };
}

async function userExistsByEmail(db, emailNorm) {
  return (await findUserByEmail(db, emailNorm)) != null;
}

async function countOtpSendsToday(db, emailNorm) {
  const r = await db.query(
    `SELECT COUNT(*)::int AS c FROM otp_send_log
     WHERE email = $1 AND (created_at AT TIME ZONE 'Asia/Shanghai')::date = (now() AT TIME ZONE 'Asia/Shanghai')::date`,
    [emailNorm]
  );
  return r.rows[0]?.c || 0;
}

async function logOtpSend(db, emailNorm, purpose) {
  await db.query(`INSERT INTO otp_send_log (email, purpose) VALUES ($1, $2)`, [emailNorm, purpose]);
}

async function clearOtpRows(db, emailNorm, purpose) {
  await db.query(`DELETE FROM email_login_codes WHERE email = $1 AND purpose = $2`, [emailNorm, purpose]);
}

function issueJwtAndCookie(res, user) {
  const emailOut = user.email || user.username;
  const token = jwt.sign(
    { id: user.id, username: user.username, email: emailOut },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
  res.cookie(COOKIE_NAME, token, cookieBaseOptions());
  return {
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    department: user.department,
    email: emailOut,
  };
}

function clearAuthCookie(res) {
  // Clear both host-only and domain cookies to handle legacy/local sessions.
  res.clearCookie(COOKIE_NAME, { path: '/' });
  const opts = clearCookieOptions();
  if (opts.domain) {
    res.clearCookie(COOKIE_NAME, opts);
  }
}

/**
 * 校验验证码；成功返回 true 并删除该行；失败抛逻辑错误（由路由转 400）
 */
async function verifyOtpOrThrow(db, emailNorm, purpose, code) {
  const r = await db.query(
    `SELECT id, code_hash, expires_at, attempts FROM email_login_codes
     WHERE email = $1 AND purpose = $2 ORDER BY id DESC LIMIT 1`,
    [emailNorm, purpose]
  );
  if (!r.rows.length) {
    throw new Error('INVALID_OTP');
  }
  const row = r.rows[0];
  const id = row.id;
  const codeHash = row.code_hash;
  const expiresAt = row.expires_at;
  let attempts = row.attempts || 0;

  if (attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
    await db.query(`DELETE FROM email_login_codes WHERE id = $1`, [id]);
    throw new Error('INVALID_OTP');
  }
  const exp = new Date(expiresAt).getTime();
  if (Number.isNaN(exp) || exp < Date.now()) {
    await db.query(`DELETE FROM email_login_codes WHERE id = $1`, [id]);
    throw new Error('INVALID_OTP');
  }

  const ok = bcrypt.compareSync(String(code).trim(), codeHash);
  if (!ok) {
    attempts += 1;
    await db.query(`UPDATE email_login_codes SET attempts = $1 WHERE id = $2`, [attempts, id]);
    throw new Error('INVALID_OTP');
  }

  await db.query(`DELETE FROM email_login_codes WHERE id = $1`, [id]);
  return true;
}

/* ── GET /api/auth/captcha ── */
router.get('/captcha', async (req, res) => {
  try {
    if (await ensureIpRate(req, res, 'captcha', AUTH_RATE_MAX_CAPTCHA, '操作过于频繁，请稍后再试')) {
      return;
    }
    const c = createCaptchaChallenge();
    securityStats.captcha.challengeIssued += 1;
    return res.json(c);
  } catch (err) {
    console.error('captcha error:', err);
    if (String(err.message || '').includes('TURNSTILE_SITE_KEY_NOT_CONFIGURED')) {
      return res.status(500).json({ error: '验证码服务未配置，请联系管理员' });
    }
    return res.status(500).json({ error: '服务器错误' });
  }
});

/* ── POST /api/auth/captcha/verify ── */
router.post('/captcha/verify', async (req, res) => {
  try {
    if (
      await ensureIpRate(
        req,
        res,
        'captcha-verify',
        AUTH_RATE_MAX_CAPTCHA_VERIFY,
        '验证过于频繁，请稍后再试'
      )
    ) {
      return;
    }
    const { captchaToken } = req.body || {};
    const ok = await verifyTurnstileToken(req, captchaToken);
    if (!ok) {
      securityStats.captcha.verifyFail += 1;
      return res.status(400).json({ error: '验证码验证失败，请重试' });
    }
    const pass = await issueCaptchaPass(CAPTCHA_VERIFY_TTL_MS / 1000);
    securityStats.captcha.verifyOk += 1;
    return res.json({ ok: true, captchaId: pass.id, captchaToken: pass.token });
  } catch (err) {
    console.error('captcha verify error:', err);
    if (String(err.message || '').includes('TURNSTILE_SECRET_KEY_NOT_CONFIGURED')) {
      return res.status(500).json({ error: '验证码服务未配置，请联系管理员' });
    }
    return res.status(500).json({ error: '服务器错误' });
  }
});

/* ── POST /api/auth/send-code ── */
router.post('/send-code', async (req, res) => {
  try {
    if (
      await ensureIpRate(req, res, 'send-code', AUTH_RATE_MAX_SEND_CODE, '请求过于频繁，请稍后再试')
    ) {
      return;
    }
    const { email, purpose, captchaId, captchaToken } = req.body || {};
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: '请输入有效邮箱' });
    }
    if (purpose !== 'login' && purpose !== 'register' && purpose !== 'reset_password') {
      return res.status(400).json({ error: '无效的用途' });
    }

    const emailNorm = normalizeEmail(email);
    if (!isAllowedOtpEmailDomain(emailNorm)) {
      return res.status(400).json({
        error: '请使用 QQ、163、139 或 Gmail 邮箱',
      });
    }
    if (!(await verifyAndConsumeCaptchaToken(captchaId, captchaToken))) {
      securityStats.captcha.tokenConsumeFail += 1;
      return res.status(400).json({
        error: '验证码验证失败或已过期，请重试',
      });
    }
    securityStats.captcha.tokenConsumeOk += 1;
    const db = await getDb();

    let allowSend = true;
    if (purpose === 'login') {
      if (!(await userExistsByEmail(db, emailNorm))) {
        allowSend = false;
      }
    } else if (purpose === 'register') {
      if (await userExistsByEmail(db, emailNorm)) {
        allowSend = false;
      }
    } else if (purpose === 'reset_password') {
      if (!(await userExistsByEmail(db, emailNorm))) {
        allowSend = false;
      }
    }

    if (allowSend) {
      const todayCount = await countOtpSendsToday(db, emailNorm);
      if (todayCount >= OTP_MAX_SEND_PER_DAY) {
        return res.status(429).json({ error: '今日发送次数过多，请明日再试' });
      }

      const coolKey = `${emailNorm}:${purpose}`;
      const reserved = await reserveCooldown(coolKey, OTP_MIN_SEND_INTERVAL_SEC);
      if (!reserved) {
        return res.status(429).json({
          error: `请 ${OTP_MIN_SEND_INTERVAL_SEC} 秒后再获取验证码`,
        });
      }

      let plain;
      try {
        plain = generateOtpCode();
        const codeHash = bcrypt.hashSync(plain, OTP_BCRYPT_ROUNDS);
        const expiresAt = new Date(Date.now() + OTP_TTL_SEC * 1000).toISOString();

        await clearOtpRows(db, emailNorm, purpose);
        await db.query(
          `INSERT INTO email_login_codes (email, code_hash, purpose, expires_at, attempts)
           VALUES ($1, $2, $3, $4, 0)`,
          [emailNorm, codeHash, purpose, expiresAt]
        );
        await logOtpSend(db, emailNorm, purpose);

        await sendLoginOtpEmail({
          to: emailNorm,
          code: plain,
          purpose,
          minutesValid: Math.ceil(OTP_TTL_SEC / 60),
        });
      } catch (e) {
        securityStats.sendCode.failed += 1;
        console.error('send-code:', e);
        if (e.message && e.message.includes('SMTP_HOST')) {
          return res.status(500).json({ error: '邮件服务未配置，请联系管理员' });
        }
        return res.status(500).json({ error: '发送失败，请稍后重试' });
      }

      securityStats.sendCode.ok += 1;
    } else {
      securityStats.sendCode.softDenied += 1;
    }
    return res.json({
      ok: true,
      message: '如邮箱可用，验证码将在几分钟内送达，请注意查收。',
    });
  } catch (err) {
    console.error('send-code error:', err);
    return res.status(500).json({ error: '服务器错误' });
  }
});

/* ── GET /api/auth/security/health ── */
router.get('/security/health', async (req, res) => {
  try {
    if (!process.env.SECURITY_HEALTH_TOKEN) {
      return res.status(404).json({ error: 'Not found' });
    }
    if (!isSecurityProbeAuthorized(req)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const smtp = await smtpHealthCheck({ force: true });
    const riskState = getRuntimeState();
    const verifyTotal = securityStats.captcha.verifyOk + securityStats.captcha.verifyFail;
    const verifySuccessRate = verifyTotal > 0
      ? Number((securityStats.captcha.verifyOk / verifyTotal).toFixed(4))
      : null;
    return res.json({
      ok: true,
      now: new Date().toISOString(),
      uptimeSec: Math.floor(process.uptime()),
      security: {
        rateWindowSec: AUTH_RATE_WINDOW_SEC,
        rateLimit: securityStats.rateLimit,
        captcha: {
          ...securityStats.captcha,
          verifyTotal,
          verifySuccessRate,
          activeChallenges: riskState.activeCaptchaChallenges,
          backend: riskState.backend,
        },
        sendCode: securityStats.sendCode,
      },
      smtp,
    });
  } catch (err) {
    console.error('security health error:', err);
    return res.status(500).json({ error: '服务器错误' });
  }
});

/* ── POST /api/auth/login-otp ── */
router.post('/login-otp', async (req, res) => {
  try {
    if (await ensureIpRate(req, res, 'login-otp', AUTH_RATE_MAX_LOGIN, '操作过于频繁，请稍后再试')) {
      return;
    }
    const { email, code } = req.body || {};
    if (!isValidEmail(email) || !code) {
      return res.status(400).json({ error: '请填写邮箱和验证码' });
    }
    const emailNorm = normalizeEmail(email);
    if (!isAllowedOtpEmailDomain(emailNorm)) {
      return res.status(400).json({
        error: '请使用 QQ、163、139 或 Gmail 邮箱',
      });
    }
    const db = await getDb();
    const user = await findUserByEmail(db, emailNorm);
    if (!user) {
      return res.status(401).json({ error: '邮箱或验证码错误' });
    }

    try {
      await verifyOtpOrThrow(db, emailNorm, 'login', code);
    } catch {
      return res.status(401).json({ error: '邮箱或验证码错误' });
    }

    if (!user.email) {
      await db.query(`UPDATE users SET email = $1 WHERE id = $2`, [emailNorm, user.id]);
      user.email = emailNorm;
    }

    await ensureUserWallet(user.id);

    const out = issueJwtAndCookie(res, user);
    return res.json({ ok: true, user: out });
  } catch (err) {
    console.error('login-otp error:', err);
    return res.status(500).json({ error: '服务器错误' });
  }
});

/* ── POST /api/auth/register（邮箱 + 验证码 + 资料） ── */
router.post('/register', async (req, res) => {
  try {
    if (await ensureIpRate(req, res, 'register', AUTH_RATE_MAX_LOGIN, '操作过于频繁，请稍后再试')) {
      return;
    }
    const { email, code, password, display_name } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: '请输入有效邮箱' });
    }
    if (!password || typeof password !== 'string' || password.trim().length === 0) {
      return res.status(400).json({ error: '密码不能为空' });
    }
    if (password.length > 128) {
      return res.status(400).json({ error: '密码过长' });
    }
    if (passwordContainsEmoji(password)) {
      return res.status(400).json({ error: '密码不能包含表情符号' });
    }
    if (!code) {
      return res.status(400).json({ error: '请填写验证码' });
    }
    const nameTrim =
      display_name != null && typeof display_name === 'string'
        ? display_name.trim()
        : '';
    if (!nameTrim) {
      return res.status(400).json({ error: '请填写用户名称' });
    }
    if (nameTrim.length > 40) {
      return res.status(400).json({ error: '用户名称请控制在 40 字以内' });
    }

    const emailNorm = normalizeEmail(email);
    if (!isAllowedOtpEmailDomain(emailNorm)) {
      return res.status(400).json({
        error: '请使用 QQ、163、139 或 Gmail 邮箱',
      });
    }
    const db = await getDb();

    if (await userExistsByEmail(db, emailNorm)) {
      return res.status(409).json({ error: '该邮箱已注册' });
    }

    try {
      await verifyOtpOrThrow(db, emailNorm, 'register', code);
    } catch {
      return res.status(401).json({ error: '验证码错误或已过期' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const inserted = await db.query(
      `INSERT INTO users (username, password_hash, display_name, department, email)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [emailNorm, passwordHash, nameTrim, DEFAULT_DEPARTMENT, emailNorm]
    );
    const userId = Number(inserted.rows[0].id);
    await ensureUserWallet(userId);

    const user = {
      id: userId,
      username: emailNorm,
      display_name: nameTrim,
      department: DEFAULT_DEPARTMENT,
      email: emailNorm,
    };
    const out = issueJwtAndCookie(res, user);
    return res.json({ ok: true, user: out });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: '服务器错误，请稍后重试' });
  }
});

/* ── POST /api/auth/login（邮箱 + 密码） ── */
router.post('/login', async (req, res) => {
  try {
    if (await ensureIpRate(req, res, 'login', AUTH_RATE_MAX_LOGIN, '操作过于频繁，请稍后再试')) {
      return;
    }
    const { email, username, password } = req.body || {};
    const loginKey = (email || username || '').trim();

    if (!isValidEmail(loginKey) || !password) {
      return res.status(400).json({ error: '请填写邮箱和密码' });
    }

    const emailNorm = normalizeEmail(loginKey);
    if (!isAllowedOtpEmailDomain(emailNorm)) {
      return res.status(400).json({
        error: '请使用 QQ、163、139 或 Gmail 邮箱',
      });
    }
    const db = await getDb();
    const user = await findUserByEmail(db, emailNorm);

    if (!user) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }

    await ensureUserWallet(user.id);

    const out = issueJwtAndCookie(res, user);
    return res.json({ ok: true, user: out });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: '服务器错误，请稍后重试' });
  }
});

/* ── POST /api/auth/reset-password（邮箱 + 验证码 + 新密码） ── */
router.post('/reset-password', async (req, res) => {
  try {
    if (await ensureIpRate(req, res, 'reset-password', AUTH_RATE_MAX_LOGIN, '操作过于频繁，请稍后再试')) {
      return;
    }
    const { email, code, password } = req.body || {};
    if (!isValidEmail(email) || !code || !password) {
      return res.status(400).json({ error: '请填写邮箱、验证码和新密码' });
    }
    if (typeof password !== 'string' || password.trim().length === 0) {
      return res.status(400).json({ error: '密码不能为空' });
    }
    if (password.length > 128) {
      return res.status(400).json({ error: '密码过长' });
    }
    if (passwordContainsEmoji(password)) {
      return res.status(400).json({ error: '密码不能包含表情符号' });
    }
    const emailNorm = normalizeEmail(email);
    if (!isAllowedOtpEmailDomain(emailNorm)) {
      return res.status(400).json({ error: '请使用 QQ、163、139 或 Gmail 邮箱' });
    }
    const db = await getDb();
    const user = await findUserByEmail(db, emailNorm);
    if (!user) {
      return res.status(401).json({ error: '验证码错误或已过期' });
    }

    try {
      await verifyOtpOrThrow(db, emailNorm, 'reset_password', code);
    } catch {
      return res.status(401).json({ error: '验证码错误或已过期' });
    }

    const nextHash = await bcrypt.hash(password, 10);
    await db.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [nextHash, user.id]);
    return res.json({ ok: true });
  } catch (err) {
    console.error('reset-password error:', err);
    return res.status(500).json({ error: '服务器错误，请稍后重试' });
  }
});

/* ── POST /api/auth/logout ── */
router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

/* ── GET /api/auth/me ── */
router.get('/me', async (req, res) => {
  try {
    const token = readToken(req);
    if (!token) {
      return res.status(401).json({ error: '未登录' });
    }

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch {
      clearAuthCookie(res);
      return res.status(401).json({ error: '登录已过期，请重新登录' });
    }

    const db = await getDb();
    const result = await db.query(
      'SELECT id, username, display_name, department, email FROM users WHERE id = $1',
      [payload.id]
    );

    if (!result.rows.length) {
      clearAuthCookie(res);
      return res.status(401).json({ error: '用户不存在' });
    }

    const row = result.rows[0];
    const email = row.email != null ? row.email : row.username;
    const userOut = {
      id: Number(row.id),
      username: row.username,
      display_name: row.display_name,
      department: row.department,
      email,
    };
    if (SESSION_EXTEND_ON_ACTIVITY) {
      issueJwtAndCookie(res, userOut);
    }
    res.json({
      ok: true,
      user: {
        id: userOut.id,
        username: userOut.username,
        display_name: userOut.display_name,
        department: userOut.department,
        email: userOut.email,
      },
    });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ error: '服务器错误' });
  }
});

/* ── PATCH /api/auth/profile（修改用户名称，可重复） ── */
router.patch('/profile', requireAuth, async (req, res) => {
  try {
    const { display_name } = req.body || {};
    const nameTrim =
      display_name != null && typeof display_name === 'string'
        ? display_name.trim()
        : '';
    if (!nameTrim) {
      return res.status(400).json({ error: '请填写用户名称' });
    }
    if (nameTrim.length > 40) {
      return res.status(400).json({ error: '用户名称请控制在 40 字以内' });
    }

    const db = await getDb();
    await db.query(`UPDATE users SET display_name = $1 WHERE id = $2`, [nameTrim, req.userId]);

    const result = await db.query(
      `SELECT id, username, display_name, department, email FROM users WHERE id = $1`,
      [req.userId]
    );
    if (!result.rows.length) {
      return res.status(404).json({ error: '用户不存在' });
    }
    const row = result.rows[0];
    const email = row.email != null ? row.email : row.username;
    const userOut = {
      id: Number(row.id),
      username: row.username,
      display_name: row.display_name,
      department: row.department,
      email,
    };
    if (SESSION_EXTEND_ON_ACTIVITY) {
      issueJwtAndCookie(res, userOut);
    }
    return res.json({ ok: true, user: userOut });
  } catch (err) {
    console.error('profile patch error:', err);
    return res.status(500).json({ error: '服务器错误' });
  }
});

/* ── 部门列表（前端注册页用） ── */
router.get('/departments', (_req, res) => {
  res.json({ departments: DEPARTMENTS });
});

module.exports = router;
