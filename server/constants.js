const JWT_SECRET = process.env.JWT_SECRET || 'ab-internal-tool-secret-key-2026';
const JWT_EXPIRES = '7d';
const COOKIE_NAME = 'ab_token';

/** 每应用免费次数上限（与计划 §3 一致，可通过环境变量覆盖） */
const FREE_TRIAL_LIMIT = Math.max(
  0,
  parseInt(process.env.FREE_TRIAL_LIMIT || '3', 10) || 3
);

function cookieBaseOptions() {
  const maxAge = 7 * 24 * 60 * 60 * 1000;
  const opts = {
    httpOnly: true,
    maxAge,
    sameSite: 'lax',
    path: '/',
  };
  if (process.env.COOKIE_DOMAIN) {
    opts.domain = process.env.COOKIE_DOMAIN;
  }
  if (process.env.COOKIE_SECURE === '1' || process.env.COOKIE_SECURE === 'true') {
    opts.secure = true;
  }
  return opts;
}

/** 用于 res.cookie / res.clearCookie 时与写入时一致（跨子域须设 COOKIE_DOMAIN） */
function clearCookieOptions() {
  const opts = { path: '/' };
  if (process.env.COOKIE_DOMAIN) {
    opts.domain = process.env.COOKIE_DOMAIN;
  }
  return opts;
}

module.exports = {
  JWT_SECRET,
  JWT_EXPIRES,
  COOKIE_NAME,
  FREE_TRIAL_LIMIT,
  cookieBaseOptions,
  clearCookieOptions,
};
