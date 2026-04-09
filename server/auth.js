const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb, persist, ensureUserWallet } = require('./db');
const {
  JWT_SECRET,
  JWT_EXPIRES,
  COOKIE_NAME,
  cookieBaseOptions,
  clearCookieOptions,
} = require('./constants');
const { readToken } = require('./require-auth');

const router = express.Router();

const DEPARTMENTS = [
  '行政部', '人事部', '供应链', 'AI部', '运营中心', '财务部', '产品研发部',
];

/* ── POST /api/auth/register ── */
router.post('/register', async (req, res) => {
  try {
    const { username, password, display_name, department } = req.body;

    if (!username || !password || !display_name || !department) {
      return res.status(400).json({ error: '所有字段都不能为空' });
    }
    if (username.length < 3 || username.length > 20) {
      return res.status(400).json({ error: '用户名长度 3-20 个字符' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少 6 个字符' });
    }
    if (!DEPARTMENTS.includes(department)) {
      return res.status(400).json({ error: '无效的部门选择' });
    }

    const db = await getDb();
    const existing = db.exec('SELECT id FROM users WHERE username = ?', [username]);
    if (existing.length > 0 && existing[0].values.length > 0) {
      return res.status(409).json({ error: '用户名已存在' });
    }

    const hash = await bcrypt.hash(password, 10);
    db.run(
      'INSERT INTO users (username, password_hash, display_name, department) VALUES (?, ?, ?, ?)',
      [username, hash, display_name, department]
    );

    const inserted = db.exec('SELECT id FROM users WHERE username = ?', [username]);
    const userId = inserted[0].values[0][0];
    ensureUserWallet(userId);
    persist();

    const token = jwt.sign({ id: userId, username }, JWT_SECRET, { expiresIn: JWT_EXPIRES });

    res.cookie(COOKIE_NAME, token, cookieBaseOptions());

    res.json({ ok: true, user: { id: userId, username, display_name, department } });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: '服务器错误，请稍后重试' });
  }
});

/* ── POST /api/auth/login ── */
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空' });
    }

    const db = await getDb();
    const result = db.exec(
      'SELECT id, username, password_hash, display_name, department FROM users WHERE username = ?',
      [username]
    );

    if (!result.length || !result[0].values.length) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const row = result[0].values[0];
    const user = {
      id: row[0],
      username: row[1],
      password_hash: row[2],
      display_name: row[3],
      department: row[4],
    };

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    ensureUserWallet(user.id);
    persist();

    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES }
    );

    res.cookie(COOKIE_NAME, token, cookieBaseOptions());

    res.json({
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        department: user.department,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: '服务器错误，请稍后重试' });
  }
});

/* ── POST /api/auth/logout ── */
router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, clearCookieOptions());
  res.json({ ok: true });
});

/* ── GET /api/auth/me ── Cookie 或 Authorization: Bearer ── */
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
      res.clearCookie(COOKIE_NAME, clearCookieOptions());
      return res.status(401).json({ error: '登录已过期，请重新登录' });
    }

    const db = await getDb();
    const result = db.exec(
      'SELECT id, username, display_name, department FROM users WHERE id = ?',
      [payload.id]
    );

    if (!result.length || !result[0].values.length) {
      res.clearCookie(COOKIE_NAME, clearCookieOptions());
      return res.status(401).json({ error: '用户不存在' });
    }

    const row = result[0].values[0];
    res.json({
      ok: true,
      user: {
        id: row[0],
        username: row[1],
        display_name: row[2],
        department: row[3],
      },
    });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ error: '服务器错误' });
  }
});

/* ── 部门列表（前端注册页用） ── */
router.get('/departments', (_req, res) => {
  res.json({ departments: DEPARTMENTS });
});

module.exports = router;
