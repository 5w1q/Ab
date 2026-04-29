function parseList(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function getRuntimeConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  const appDomain = process.env.APP_DOMAIN || 'sayhi-ab.asia';
  const baseUrl = process.env.APP_BASE_URL || `https://${appDomain}`;
  const allowedOrigins = parseList(process.env.ALLOWED_ORIGINS);

  return {
    isProd,
    appDomain,
    baseUrl,
    allowedOrigins:
      allowedOrigins.length > 0
        ? allowedOrigins
        : [`https://${appDomain}`, `https://www.${appDomain}`],
    trustProxy:
      process.env.TRUST_PROXY != null
        ? process.env.TRUST_PROXY
        : isProd
          ? '1'
          : '0',
  };
}

function validateEnv() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) return;

  const required = [
    'DATABASE_URL',
    'JWT_SECRET',
    'SECURITY_HEALTH_TOKEN',
    'ALLOWED_ORIGINS',
    'COOKIE_DOMAIN',
    'DB_SSL',
    'REDIS_URL',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASS',
    'TURNSTILE_SITE_KEY',
    'TURNSTILE_SECRET_KEY',
  ];
  const missing = required.filter((k) => !String(process.env[k] || '').trim());
  if (missing.length) {
    throw new Error(
      `生产环境缺少必填环境变量: ${missing.join(', ')}`
    );
  }
  const privateOrigins = String(process.env.ALLOW_PRIVATE_ORIGINS || '').toLowerCase().trim();
  if (privateOrigins && privateOrigins !== '0' && privateOrigins !== 'false') {
    throw new Error('生产环境必须禁用私网 CORS 放行：ALLOW_PRIVATE_ORIGINS=0');
  }
}

module.exports = { getRuntimeConfig, validateEnv };
