const jwt = require('jsonwebtoken');
const { COOKIE_NAME, JWT_SECRET } = require('./constants');

function readToken(req) {
  const c = req.cookies && req.cookies[COOKIE_NAME];
  if (c) return c;
  const h = req.headers.authorization;
  if (h && typeof h === 'string' && h.startsWith('Bearer ')) {
    return h.slice(7).trim();
  }
  return null;
}

function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ error: '未登录' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId = payload.id;
    req.username = payload.username;
    req.email = payload.email != null ? payload.email : null;
    next();
  } catch {
    return res.status(401).json({ error: '登录已失效，请重新登录' });
  }
}

module.exports = { readToken, requireAuth };
