const crypto = require('crypto');

let redisClient = null;
let redisEnabled = false;
const memoryStore = {
  rate: new Map(),
  cooldown: new Map(),
  captchaPass: new Map(),
};

function boolEnv(v, defaultValue) {
  if (v == null || String(v).trim() === '') return defaultValue;
  const s = String(v).toLowerCase().trim();
  if (s === '1' || s === 'true') return true;
  if (s === '0' || s === 'false') return false;
  return defaultValue;
}

function getPrefix() {
  const p = String(process.env.REDIS_PREFIX || 'ab:risk:').trim();
  return p.endsWith(':') ? p : `${p}:`;
}

async function initRiskStore() {
  const redisUrl = String(process.env.REDIS_URL || '').trim();
  if (!redisUrl) {
    redisEnabled = false;
    return { backend: 'memory' };
  }
  if (redisClient) return { backend: 'redis' };
  const { createClient } = require('redis');
  redisClient = createClient({
    url: redisUrl,
    socket: {
      connectTimeout: 5000,
      tls: boolEnv(process.env.REDIS_TLS, false),
    },
  });
  redisClient.on('error', (err) => {
    console.error('redis error:', err && err.message ? err.message : err);
  });
  await redisClient.connect();
  redisEnabled = true;
  return { backend: 'redis' };
}

function memoryNow() {
  return Date.now();
}

function pruneMemory() {
  const now = memoryNow();
  for (const [k, row] of memoryStore.rate) {
    if (row.expiresAt <= now) memoryStore.rate.delete(k);
  }
  for (const [k, row] of memoryStore.cooldown) {
    if (row.expiresAt <= now) memoryStore.cooldown.delete(k);
  }
  for (const [k, row] of memoryStore.captchaPass) {
    if (row.expiresAt <= now) memoryStore.captchaPass.delete(k);
  }
}

async function checkIpRateLimit({ key, ip, limit, windowSec }) {
  const scope = `${key}:${ip}`;
  if (!redisEnabled) {
    pruneMemory();
    const now = memoryNow();
    const row = memoryStore.rate.get(scope) || {
      count: 0,
      expiresAt: now + windowSec * 1000,
    };
    row.count += 1;
    memoryStore.rate.set(scope, row);
    return { ok: row.count <= limit, count: row.count };
  }
  const prefix = getPrefix();
  const redisKey = `${prefix}rate:${scope}`;
  const count = await redisClient.incr(redisKey);
  if (count === 1) {
    await redisClient.expire(redisKey, windowSec);
  }
  return { ok: count <= limit, count };
}

async function reserveCooldown(key, ttlSec) {
  if (!redisEnabled) {
    pruneMemory();
    const now = memoryNow();
    const row = memoryStore.cooldown.get(key);
    if (row && row.expiresAt > now) return false;
    memoryStore.cooldown.set(key, { expiresAt: now + ttlSec * 1000 });
    return true;
  }
  const prefix = getPrefix();
  const redisKey = `${prefix}cooldown:${key}`;
  const result = await redisClient.set(redisKey, '1', { EX: ttlSec, NX: true });
  return result === 'OK';
}

async function issueCaptchaPass(ttlSec) {
  const id = crypto.randomBytes(16).toString('hex');
  const token = crypto.randomBytes(18).toString('hex');
  if (!redisEnabled) {
    pruneMemory();
    memoryStore.captchaPass.set(id, {
      token,
      expiresAt: memoryNow() + ttlSec * 1000,
    });
    return { id, token };
  }
  const prefix = getPrefix();
  const redisKey = `${prefix}captcha:${id}`;
  await redisClient.set(redisKey, token, { EX: ttlSec });
  return { id, token };
}

async function consumeCaptchaPass(id, token) {
  if (!id || !token) return false;
  if (!redisEnabled) {
    pruneMemory();
    const row = memoryStore.captchaPass.get(id);
    if (!row) return false;
    memoryStore.captchaPass.delete(id);
    return row.token === token;
  }
  const prefix = getPrefix();
  const redisKey = `${prefix}captcha:${id}`;
  let stored = null;
  try {
    stored = await redisClient.sendCommand(['GETDEL', redisKey]);
  } catch (err) {
    const msg = String(err && err.message ? err.message : '');
    if (!msg.includes('unknown command') || !msg.includes('GETDEL')) {
      throw err;
    }
    // Redis < 6.2 fallback: atomically read and delete via Lua.
    stored = await redisClient.eval(
      `local v = redis.call('GET', KEYS[1])
       if v then redis.call('DEL', KEYS[1]) end
       return v`,
      { keys: [redisKey] }
    );
  }
  if (!stored) return false;
  return stored === token;
}

function getRuntimeState() {
  return {
    backend: redisEnabled ? 'redis' : 'memory',
    activeCaptchaChallenges: redisEnabled ? null : memoryStore.captchaPass.size,
  };
}

module.exports = {
  initRiskStore,
  checkIpRateLimit,
  reserveCooldown,
  issueCaptchaPass,
  consumeCaptchaPass,
  getRuntimeState,
};
