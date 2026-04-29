const express = require('express');
const XLSX = require('xlsx');
const { getDb, ensureUserWallet, withTransaction } = require('./db');
const { requireAuth } = require('./require-auth');
const { FREE_TRIAL_LIMIT } = require('./constants');
const { listApps, getApp } = require('./apps-registry');

const router = express.Router();
const MARKET_PULSE_APP_ID = 'market-pulse';
const MARKET_PULSE_USAGE_TYPES = new Set([
  'public_research',
  'private_materials',
  'combined',
  '公有调研',
  '私有材料',
  '合并使用',
]);

router.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ab-account',
    hasWalletApi: true,
    pid: process.pid,
  });
});

function membershipActive(membershipUntil) {
  if (!membershipUntil) return false;
  const t = new Date(membershipUntil).getTime();
  return !Number.isNaN(t) && t > Date.now();
}

router.get('/summary', requireAuth, async (req, res) => {
  try {
    const db = await getDb();
    await ensureUserWallet(req.userId);

    const w = await db.query(
      'SELECT credits, membership_until FROM user_wallets WHERE user_id = $1',
      [req.userId]
    );
    let credits = w.rows[0]?.credits || 0;
    const membershipUntil = w.rows[0]?.membership_until || null;

    // 兼容历史数据：若钱包余额与最新流水结余不一致，自动对账到流水最新值。
    const latestLedger = await db.query(
      'SELECT balance_after FROM credit_ledger WHERE user_id = $1 ORDER BY id DESC LIMIT 1',
      [req.userId]
    );
    if (latestLedger.rows.length) {
      const ledgerBalance = Number(latestLedger.rows[0].balance_after);
      if (Number.isFinite(ledgerBalance) && ledgerBalance !== Number(credits)) {
        credits = ledgerBalance;
        await db.query(
          'UPDATE user_wallets SET credits = $1 WHERE user_id = $2',
          [ledgerBalance, req.userId]
        );
      }
    }

    const appsMeta = listApps();
    const usageRows = await db.query(
      'SELECT app_id, used_count FROM user_app_free_use WHERE user_id = $1',
      [req.userId]
    );
    const usageMap = {};
    for (const row of usageRows.rows) usageMap[row.app_id] = row.used_count;

    const apps = appsMeta.map((a) => ({
      ...a,
      used_free_trials: usageMap[a.app_id] || 0,
      remaining_free_trials: Math.max(0, FREE_TRIAL_LIMIT - (usageMap[a.app_id] || 0)),
    }));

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

function parseLedgerRange(query) {
  const fromRaw = String(query.from || '').trim();
  const toRaw = String(query.to || '').trim();
  const from = fromRaw ? new Date(fromRaw) : null;
  const to = toRaw ? new Date(toRaw) : null;
  if (from && Number.isNaN(from.getTime())) throw new Error('invalid_from');
  if (to && Number.isNaN(to.getTime())) throw new Error('invalid_to');
  if (from && to && from > to) throw new Error('invalid_range');
  return {
    fromIso: from ? from.toISOString() : null,
    toIso: to ? to.toISOString() : null,
  };
}

async function loadLedgerEntries(db, userId, { fromIso, toIso, limit }) {
  const r = await db.query(
    `SELECT id, app_id, delta, balance_after, reason, created_at
     FROM credit_ledger
     WHERE user_id = $1
       AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR created_at <= $3::timestamptz)
     ORDER BY id DESC
     LIMIT $4`,
    [userId, fromIso, toIso, limit]
  );

  return r.rows.map((row) => {
    const appMeta = row.app_id ? getApp(row.app_id) : null;
    return {
      id: Number(row.id),
      app_id: row.app_id,
      app_name: appMeta ? appMeta.name : row.app_id || '—',
      delta: row.delta,
      balance_after: row.balance_after,
      reason: row.reason,
      reason_label: LEDGER_REASON_LABEL[row.reason] || row.reason,
      created_at: row.created_at,
    };
  });
}

router.get('/ledger', requireAuth, async (req, res) => {
  try {
    let limit = parseInt(req.query.limit, 10);
    if (Number.isNaN(limit)) limit = 30;
    limit = Math.min(Math.max(limit, 1), 100);
    const range = parseLedgerRange(req.query || {});

    const db = await getDb();
    const entries = await loadLedgerEntries(db, req.userId, { ...range, limit });

    res.json({ ok: true, entries });
  } catch (err) {
    if (err && /invalid_/.test(err.message || '')) {
      return res.status(400).json({ error: '时间范围参数无效' });
    }
    console.error('account/ledger:', err);
    res.status(500).json({ error: '服务器错误' });
  }
});

function formatLedgerExportTime(value) {
  if (!value) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return dt.toISOString().replace('T', ' ').replace('Z', ' UTC');
}

router.get('/ledger/export', requireAuth, async (req, res) => {
  try {
    const range = parseLedgerRange(req.query || {});
    const db = await getDb();
    const entries = await loadLedgerEntries(db, req.userId, { ...range, limit: 5000 });
    const sheetRows = [
      ['时间', '类型', '应用', 'app_id', '变动', '结余'],
      ...entries.map((e) => [
        formatLedgerExportTime(e.created_at),
        e.reason_label || e.reason || '',
        e.app_name || '',
        e.app_id || '',
        e.delta,
        e.balance_after,
      ]),
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(sheetRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '积分流水');
    const xlsxBody = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
    const fileName = `ledger-${new Date().toISOString().slice(0, 10)}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(xlsxBody);
  } catch (err) {
    if (err && /invalid_/.test(err.message || '')) {
      return res.status(400).json({ error: '时间范围参数无效' });
    }
    console.error('account/ledger/export:', err);
    return res.status(500).json({ error: '服务器错误' });
  }
});

router.post('/try-consume', requireAuth, async (req, res) => {
  const {
    app_id: appId,
    idempotency_key: idemKey,
    credits_cost: bodyCost,
    usage_type: usageTypeRaw,
  } = req.body || {};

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

  const usageType = typeof usageTypeRaw === 'string' ? usageTypeRaw.trim() : '';
  if (appId === MARKET_PULSE_APP_ID && usageType && !MARKET_PULSE_USAGE_TYPES.has(usageType)) {
    return res.status(400).json({
      error: 'market-pulse usage_type 非法，仅支持 public_research/private_materials/combined',
    });
  }

  const cost =
    appId === MARKET_PULSE_APP_ID
      ? meta.default_credits_cost
      : typeof bodyCost === 'number' && bodyCost >= 0
      ? Math.floor(bodyCost)
      : meta.default_credits_cost;

  try {
    const db = await getDb();
    await ensureUserWallet(req.userId);

    const cached = await db.query(
      'SELECT response_json FROM consume_idempotency WHERE idempotency_key = $1 AND user_id = $2',
      [idemKey, req.userId]
    );
    if (cached.rows.length) {
      const prev = JSON.parse(cached.rows[0].response_json);
      return res.json({ ok: true, ...prev, idempotent_replay: true });
    }

    const response = await withTransaction(async (client) => {
      const w2 = await client.query(
        'SELECT credits, membership_until FROM user_wallets WHERE user_id = $1 FOR UPDATE',
        [req.userId]
      );
      if (!w2.rows.length) {
        throw new Error('钱包数据异常');
      }
      let credits = w2.rows[0].credits;
      const membershipUntil = w2.rows[0].membership_until;
      const isMember = membershipActive(membershipUntil);

      let result;
      const freeTry = await client.query(
        `INSERT INTO user_app_free_use (user_id, app_id, used_count)
         VALUES ($1, $2, 1)
         ON CONFLICT (user_id, app_id)
         DO UPDATE SET used_count = user_app_free_use.used_count + 1
         WHERE user_app_free_use.used_count < $3
         RETURNING used_count`,
        [req.userId, appId, FREE_TRIAL_LIMIT]
      );
      if (freeTry.rows.length) {
        const nextUsed = Number(freeTry.rows[0].used_count || 0);
        await client.query(
          `INSERT INTO credit_ledger (user_id, app_id, delta, balance_after, reason, idempotency_key)
           VALUES ($1, $2, 0, $3, 'free_trial', $4)`,
          [req.userId, appId, credits, idemKey]
        );
        result = {
          allowed: true,
          mode: 'free_trial',
          used_free_trials_after: nextUsed,
          free_trial_limit: FREE_TRIAL_LIMIT,
          credits_balance: credits,
        };
      } else {
        const usageRead = await client.query(
          'SELECT used_count FROM user_app_free_use WHERE user_id = $1 AND app_id = $2',
          [req.userId, appId]
        );
        const usedFree = Number(usageRead.rows[0]?.used_count || 0);
        if (!isMember) {
        result = {
          allowed: false,
          reason: 'need_membership',
          message: '免费次数已用完，需要开通会员后继续',
          credits_balance: credits,
          free_trial_limit: FREE_TRIAL_LIMIT,
          used_free_trials: usedFree,
        };
        } else if (credits < cost) {
        result = {
          allowed: false,
          reason: 'insufficient_credits',
          message: '积分不足',
          credits_balance: credits,
          credits_required: cost,
        };
      } else {
        const updated = await client.query(
          'UPDATE user_wallets SET credits = credits - $1 WHERE user_id = $2 AND credits >= $1 RETURNING credits',
          [cost, req.userId]
        );
        if (!updated.rows.length) {
          result = {
            allowed: false,
            reason: 'insufficient_credits',
            message: '积分不足',
          };
        } else {
          credits = updated.rows[0].credits;
          await client.query(
            `INSERT INTO credit_ledger (user_id, app_id, delta, balance_after, reason, idempotency_key)
             VALUES ($1, $2, $3, $4, 'consume', $5)`,
            [req.userId, appId, -cost, credits, idemKey]
          );
          result = {
            allowed: true,
            mode: 'credits',
            credits_charged: cost,
            credits_balance: credits,
          };
        }
      }
      }

      if (result.allowed) {
        await client.query(
          `INSERT INTO consume_idempotency (idempotency_key, user_id, app_id, response_json)
           VALUES ($1, $2, $3, $4)`,
          [idemKey, req.userId, appId, JSON.stringify(result)]
        );
      }

      return result;
    });

    return res.json({ ok: true, ...response });
  } catch (err) {
    console.error('try-consume:', err);
    if (err.message === '钱包数据异常') {
      return res.status(500).json({ error: '钱包数据异常' });
    }
    return res.status(500).json({ error: '服务器错误' });
  }
});

module.exports = router;
