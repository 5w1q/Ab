const IS_PROD = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || (IS_PROD ? '' : 'ab-internal-tool-secret-key-2026');
const COOKIE_NAME = 'ab_token';

/** 登录会话保持天数（JWT 与 Cookie maxAge 同步，默认 7 天） */
const SESSION_MAX_AGE_DAYS = Math.max(
  1,
  Math.min(30, parseInt(process.env.SESSION_MAX_AGE_DAYS || '7', 10) || 7)
);
const JWT_EXPIRES = `${SESSION_MAX_AGE_DAYS}d`;
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

/**
 * 为 true（默认）时：每次 GET /api/auth/me 成功会重新签发 JWT 并刷新 Cookie，
 * 从「本次访问」起再保持 SESSION_MAX_AGE_DAYS 天，避免频繁打开站点被要求重新登录。
 * 设为 0 / false 则仅在登录时签发，固定从登录时刻起 SESSION_MAX_AGE_DAYS 天后过期。
 */
const SESSION_EXTEND_ON_ACTIVITY =
  process.env.SESSION_EXTEND_ON_ACTIVITY !== '0' &&
  process.env.SESSION_EXTEND_ON_ACTIVITY !== 'false';

/** 邮箱验证码 */
const OTP_TTL_SEC = Math.max(60, parseInt(process.env.OTP_TTL_SEC || '300', 10) || 300);
const OTP_CODE_LENGTH = 6;
const OTP_MIN_SEND_INTERVAL_SEC = Math.max(
  30,
  parseInt(process.env.OTP_MIN_SEND_INTERVAL_SEC || '60', 10) || 60
);
const OTP_MAX_SEND_PER_DAY = Math.max(
  1,
  parseInt(process.env.OTP_MAX_SEND_PER_DAY || '20', 10) || 20
);
const OTP_BCRYPT_ROUNDS = Math.min(
  10,
  Math.max(4, parseInt(process.env.OTP_BCRYPT_ROUNDS || '4', 10) || 4)
);
const OTP_MAX_VERIFY_ATTEMPTS = Math.max(
  3,
  parseInt(process.env.OTP_MAX_VERIFY_ATTEMPTS || '8', 10) || 8
);

/** 基础风控限流（IP 维度） */
const AUTH_RATE_WINDOW_SEC = Math.max(
  30,
  parseInt(process.env.AUTH_RATE_WINDOW_SEC || '60', 10) || 60
);
const AUTH_RATE_MAX_CAPTCHA = Math.max(
  5,
  parseInt(process.env.AUTH_RATE_MAX_CAPTCHA || '40', 10) || 40
);
const AUTH_RATE_MAX_CAPTCHA_VERIFY = Math.max(
  5,
  parseInt(process.env.AUTH_RATE_MAX_CAPTCHA_VERIFY || '60', 10) || 60
);
const AUTH_RATE_MAX_SEND_CODE = Math.max(
  3,
  parseInt(process.env.AUTH_RATE_MAX_SEND_CODE || '20', 10) || 20
);
const AUTH_RATE_MAX_LOGIN = Math.max(
  5,
  parseInt(process.env.AUTH_RATE_MAX_LOGIN || '30', 10) || 30
);

/** 已不再用于鉴权（`/login` 始终可用）；保留导出以免外部脚本引用时报错 */
const ENABLE_PASSWORD_LOGIN =
  process.env.ENABLE_PASSWORD_LOGIN === '1' ||
  process.env.ENABLE_PASSWORD_LOGIN === 'true';

/** 每应用免费次数上限（与计划 §3 一致，可通过环境变量覆盖） */
const FREE_TRIAL_LIMIT = Math.max(
  0,
  parseInt(process.env.FREE_TRIAL_LIMIT || '3', 10) || 3
);

/** 新注册/首次建钱包默认积分（按 1 元 = 10 积分，默认赠送 1000 积分） */
const SIGNUP_DEFAULT_CREDITS = Math.max(
  0,
  parseInt(process.env.SIGNUP_DEFAULT_CREDITS || '1000', 10) || 1000
);

/** 默认会员时长（天），默认 30 天；设为 0 表示不默认开通会员 */
const SIGNUP_DEFAULT_MEMBER_DAYS = Math.max(
  0,
  parseInt(process.env.SIGNUP_DEFAULT_MEMBER_DAYS || '30', 10) || 30
);

function cookieBaseOptions() {
  const sameSiteEnv = String(process.env.COOKIE_SAMESITE || '').toLowerCase();
  const sameSite =
    sameSiteEnv === 'none' || sameSiteEnv === 'strict' || sameSiteEnv === 'lax'
      ? sameSiteEnv
      : 'lax';
  const cookieSecureEnv = String(process.env.COOKIE_SECURE || '').toLowerCase().trim();
  const forceSecure =
    cookieSecureEnv === '1' || cookieSecureEnv === 'true'
      ? true
      : cookieSecureEnv === '0' || cookieSecureEnv === 'false'
        ? false
        : IS_PROD;

  const opts = {
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_MS,
    sameSite,
    path: '/',
  };
  const cookieDomain = process.env.COOKIE_DOMAIN || '';
  if (cookieDomain) {
    opts.domain = cookieDomain;
  }
  if (forceSecure) {
    opts.secure = true;
  }
  if (opts.sameSite === 'none') {
    opts.secure = true;
  }
  return opts;
}

/** 用于 res.cookie / res.clearCookie 时与写入时一致（跨子域须设 COOKIE_DOMAIN） */
function clearCookieOptions() {
  const opts = { path: '/' };
  const cookieDomain = process.env.COOKIE_DOMAIN || '';
  if (cookieDomain) {
    opts.domain = cookieDomain;
  }
  return opts;
}

module.exports = {
  JWT_SECRET,
  JWT_EXPIRES,
  SESSION_MAX_AGE_DAYS,
  SESSION_MAX_AGE_MS,
  SESSION_EXTEND_ON_ACTIVITY,
  COOKIE_NAME,
  FREE_TRIAL_LIMIT,
  SIGNUP_DEFAULT_CREDITS,
  SIGNUP_DEFAULT_MEMBER_DAYS,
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
  ENABLE_PASSWORD_LOGIN,
};
