const express = require('express');
const { getDb, persist, ensureUserWallet } = require('./db');
const { requireAuth } = require('./require-auth');
const { FREE_TRIAL_LIMIT } = require('./constants');
const { listApps, getApp } = require('./apps-registry');

const router = express.Router();

/** 无需登录；挂在 /api/account 下，地址为 GET /api/account/health */
router.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ab-account',
    hasWalletApi: true,
    pid: process.pid,
  });
});

function membershipActive(membershipUntil) {
  if (!membershipUntil || typeof membershipUntil !== 'string') return false;
  const t = new Date(membershipUntil).getTime();
  return !Number.isNaN(t) && t > Date.now();
}

/** GET /api/account/summary — 主站展示积分、会员、各应用免费已用次数 */
router.get('/summary', requireAuth, async (req, res) => {
  try {
    const db = await getDb();
    ensureUserWallet(req.userId);

    const w = db.exec(
      'SELECT credits, membership_until FROM user_wallets WHERE user_id = ?',
      [req.userId]
    );
    let credits = 0;
    let membershipUntil = null;
    if (w.length && w[0].values.length) {
      credits = w[0].values[0][0];
      membershipUntil = w[0].values[0][1];
    }

    const appsMeta = listApps();
    const usageRows = db.exec(
      'SELECT app_id, used_count FROM user_app_free_use WHERE user_id = ?',
      [req.userId]
    );
    const usageMap = {};
    if (usageRows.length && usageRows[0].values) {
      for (const row of usageRows[0].values) {
        usageMap[row[0]] = row[1];
      }
    }

    const apps = appsMeta.map((a) => ({
      ...a,
      used_free_trials: usageMap[a.app_id] || 0,
      remaining_free_trials: Math.max(0, FREE_TRIAL_LIMIT - (usageMap[a.app_id] || 0)),
    }));

    persist();

    res.json({
      ok: true,
      credits,
      membership_until: membershipUntil,
      is_member: membershipActive(membershipUntil),
      free_trial_limit: FREE_TRIAL_LIMIT,
      apps,
    });
  } catch (err) {
    console.error('account/summary:', err);
    res.status(500).json({ error: '服务器错误' });
  }
});

const LEDGER_REASON_LABEL = {
  consume: '扣积分',
  free_trial: '免费试用',
};

/** GET /api/account/ledger?limit=30 — 最近积分流水 */
router.get('/ledger', requireAuth, async (req, res) => {
  try {
    let limit = parseInt(req.query.limit, 10);
    if (Number.isNaN(limit)) limit = 30;
    limit = Math.min(Math.max(limit, 1), 100);

    const db = await getDb();
    const r = db.exec(
      `SELECT id, app_id, delta, balance_after, reason, created_at
       FROM credit_ledger WHERE user_id = ? ORDER BY id DESC LIMIT ?`,
      [req.userId, limit]
    );

    const entries = [];
    if (r.length && r[0].values && r[0].values.length) {
      for (const row of r[0].values) {
        const [id, appId, delta, balanceAfter, reason, createdAt] = row;
        const appMeta = appId ? getApp(appId) : null;
        entries.push({
          id,
          app_id: appId,
          app_name: appMeta ? appMeta.name : appId || '—',
          delta,
          balance_after: balanceAfter,
          reason,
          reason_label: LEDGER_REASON_LABEL[reason] || reason,
          created_at: createdAt,
        });
      }
    }

    res.json({ ok: true, entries });
  } catch (err) {
    console.error('account/ledger:', err);
    res.status(500).json({ error: '服务器错误' });
  }
});

/**
 * POST /api/account/try-consume
 * body: { app_id, idempotency_key, credits_cost? }
 * 子应用在「真实消耗」前调用；顺序：免费次数 → 会员校验 → 扣积分
 */
router.post('/try-consume', requireAuth, async (req, res) => {
  const { app_id: appId, idempotency_key: idemKey, credits_cost: bodyCost } = req.body || {};

  if (!appId || typeof appId !== 'string') {
    return res.status(400).json({ error: '缺少 app_id' });
  }
  if (!idemKey || typeof idemKey !== 'string' || idemKey.length > 128) {
    return res.status(400).json({ error: '缺少或非法 idempotency_key' });
  }

  const meta = getApp(appId);
  if (!meta) {
    return res.status(400).json({ error: '未知 app_id' });
  }

  const cost =
    typeof bodyCost === 'number' && bodyCost >= 0
      ? Math.floor(bodyCost)
      : meta.default_credits_cost;

  const send = (status, payload) => res.status(status).json(payload);

  try {
    const db = await getDb();
    ensureUserWallet(req.userId);

    const cached = db.exec(
      'SELECT response_json FROM consume_idempotency WHERE idempotency_key = ? AND user_id = ?',
      [idemKey, req.userId]
    );
    if (cached.length && cached[0].values.length) {
      const prev = JSON.parse(cached[0].values[0][0]);
      return res.json({ ok: true, ...prev, idempotent_replay: true });
    }

    db.run('BEGIN IMMEDIATE');

    const w2 = db.exec(
      'SELECT credits, membership_until FROM user_wallets WHERE user_id = ?',
      [req.userId]
    );
    if (!w2.length || !w2[0].values.length) {
      db.run('ROLLBACK');
      return send(500, { error: '钱包数据异常' });
    }
    let credits = w2[0].values[0][0];
    const membershipUntil = w2[0].values[0][1];
    const isMember = membershipActive(membershipUntil);

    const u = db.exec(
      'SELECT used_count FROM user_app_free_use WHERE user_id = ? AND app_id = ?',
      [req.userId, appId]
    );
    const usedFree = u.length && u[0].values.length ? u[0].values[0][0] : 0;

    let response;

    if (usedFree < FREE_TRIAL_LIMIT) {
      const nextUsed = usedFree + 1;
      if (usedFree === 0) {
        db.run(
          'INSERT INTO user_app_free_use (user_id, app_id, used_count) VALUES (?, ?, 1)',
          [req.userId, appId]
        );
      } else {
        db.run(
          'UPDATE user_app_free_use SET used_count = used_count + 1 WHERE user_id = ? AND app_id = ?',
          [req.userId, appId]
        );
      }
      db.run(
        `INSERT INTO credit_ledger (user_id, app_id, delta, balance_after, reason, idempotency_key)
         VALUES (?, ?, 0, ?, 'free_trial', ?)`,
        [req.userId, appId, credits, idemKey]
      );
      response = {
        allowed: true,
        mode: 'free_trial',
        used_free_trials_after: nextUsed,
        free_trial_limit: FREE_TRIAL_LIMIT,
        credits_balance: credits,
      };
    } else if (!isMember) {
      db.run('ROLLBACK');
      return res.json({
        ok: true,
        allowed: false,
        reason: 'need_membership',
        message: '免费次数已用完，需要开通会员后继续',
        credits_balance: credits,
        free_trial_limit: FREE_TRIAL_LIMIT,
        used_free_trials: usedFree,
      });
    } else if (credits < cost) {
      db.run('ROLLBACK');
      return res.json({
        ok: true,
        allowed: false,
        reason: 'insufficient_credits',
        message: '积分不足',
        credits_balance: credits,
        credits_required: cost,
      });
    } else {
      db.run(
        'UPDATE user_wallets SET credits = credits - ? WHERE user_id = ? AND credits >= ?',
        [cost, req.userId, cost]
      );
      if (db.getRowsModified() === 0) {
        db.run('ROLLBACK');
        return res.json({
          ok: true,
          allowed: false,
          reason: 'insufficient_credits',
          message: '积分不足',
        });
      }
      const w3 = db.exec('SELECT credits FROM user_wallets WHERE user_id = ?', [req.userId]);
      credits = w3[0].values[0][0];
      db.run(
        `INSERT INTO credit_ledger (user_id, app_id, delta, balance_after, reason, idempotency_key)
         VALUES (?, ?, ?, ?, 'consume', ?)`,
        [req.userId, appId, -cost, credits, idemKey]
      );
      response = {
        allowed: true,
        mode: 'credits',
        credits_charged: cost,
        credits_balance: credits,
      };
    }

    if (response.allowed) {
      db.run(
        `INSERT INTO consume_idempotency (idempotency_key, user_id, app_id, response_json)
         VALUES (?, ?, ?, ?)`,
        [idemKey, req.userId, appId, JSON.stringify(response)]
      );
    }

    db.run('COMMIT');
    persist();

    return res.json({ ok: true, ...response });
  } catch (err) {
    console.error('try-consume:', err);
    try {
      const db = await getDb();
      db.run('ROLLBACK');
    } catch (_) {
      /* ignore */
    }
    return res.status(500).json({ error: '服务器错误' });
  }
});

module.exports = router;
