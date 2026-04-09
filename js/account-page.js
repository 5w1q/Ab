/**
 * 我的账户页：概览 + 流水（需登录）
 */

function readAccountTheme() {
  const saved = localStorage.getItem('theme');
  if (saved === 'dark' || saved === 'light') return saved === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

let accountDark = readAccountTheme();

function applyAccountTheme() {
  document.documentElement.setAttribute('data-theme', accountDark ? 'dark' : 'light');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchLedger(limit = 40) {
  const res = await fetch(`/api/account/ledger?limit=${limit}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '加载流水失败');
  return data;
}

document.addEventListener('DOMContentLoaded', async () => {
  applyAccountTheme();

  document.getElementById('btn-account-theme').addEventListener('click', () => {
    accountDark = !accountDark;
    localStorage.setItem('theme', accountDark ? 'dark' : 'light');
    applyAccountTheme();
  });

  document.getElementById('btn-account-logout').addEventListener('click', () => {
    if (typeof doLogout === 'function') doLogout();
  });

  const user = await fetchCurrentUser();
  if (!user) {
    window.location.href = '/login.html?next=/account.html';
    return;
  }

  document.getElementById('account-user-line').textContent =
    `${user.display_name || user.username} · ${user.department}`;

  const summaryEl = document.getElementById('account-summary');
  const ledgerEl = document.getElementById('account-ledger');

  try {
    const summary =
      typeof fetchAccountSummary === 'function' ? await fetchAccountSummary() : { ok: false };

    let ledger = { ok: true, entries: [] };
    try {
      ledger = await fetchLedger(40);
    } catch (le) {
      ledger = { ok: false, error: le.message || '流水加载失败' };
    }

    if (!summary || !summary.ok) {
      summaryEl.innerHTML = `<p class="account-error">${escapeHtml(summary?.hint || '无法加载账户概览')}</p>`;
    } else {
      const memberText = summary.is_member ? '会员' : '普通用户';
      const appsRows = (summary.apps || [])
        .map(
          (a) => `
        <tr>
          <td>${escapeHtml(a.name)}</td>
          <td><code class="account-code">${escapeHtml(a.app_id)}</code></td>
          <td>${a.used_free_trials} / ${a.free_trial_limit}</td>
          <td>${a.default_credits_cost}</td>
        </tr>`
        )
        .join('');

      summaryEl.innerHTML = `
        <div class="account-kpis">
          <div class="account-kpi">
            <span class="account-kpi-label">当前积分</span>
            <span class="account-kpi-value account-kpi-value--accent">${summary.credits}</span>
          </div>
          <div class="account-kpi">
            <span class="account-kpi-label">会员状态</span>
            <span class="account-kpi-value${summary.is_member ? ' account-kpi-value--ok' : ''}">${memberText}</span>
          </div>
          <div class="account-kpi account-kpi--wide">
            <span class="account-kpi-label">会员到期</span>
            <span class="account-kpi-value account-kpi-value--sub">${summary.membership_until ? escapeHtml(summary.membership_until) : '未开通'}</span>
          </div>
        </div>
        <h3 class="account-subheading">子应用免费次数</h3>
        <div class="account-table-scroll">
          <table class="account-table">
            <thead>
              <tr><th>应用</th><th>app_id</th><th>已用免费 / 上限</th><th>默认扣费</th></tr>
            </thead>
            <tbody>${appsRows || '<tr><td colspan="4" class="account-muted">暂无注册子应用</td></tr>'}</tbody>
          </table>
        </div>`;
    }

    if (!ledger.ok) {
      ledgerEl.innerHTML = `<p class="account-error">${escapeHtml(ledger.error || '流水加载失败')}</p>`;
    } else {
    const entries = ledger.entries || [];
    if (!entries.length) {
      ledgerEl.innerHTML = '<p class="account-muted">暂无流水记录（产生扣费或免费试用后会出现）</p>';
    } else {
      const rows = entries
        .map(
          (e) => `
        <tr>
          <td>${escapeHtml(e.created_at || '—')}</td>
          <td>${escapeHtml(e.reason_label || e.reason)}</td>
          <td>${escapeHtml(e.app_name)}</td>
          <td class="account-num${e.delta < 0 ? ' account-num--neg' : e.delta > 0 ? ' account-num--pos' : ''}">${e.delta > 0 ? '+' : ''}${e.delta}</td>
          <td class="account-num">${e.balance_after}</td>
        </tr>`
        )
        .join('');
      ledgerEl.innerHTML = `
        <div class="account-table-scroll">
          <table class="account-table account-table--ledger">
            <thead>
              <tr><th>时间</th><th>类型</th><th>应用</th><th>变动</th><th>结余</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    }
    }
  } catch (err) {
    ledgerEl.innerHTML = `<p class="account-error">${escapeHtml(err.message || String(err))}</p>`;
    if (summaryEl.querySelector('.account-muted')) {
      summaryEl.innerHTML = `<p class="account-error">${escapeHtml(err.message || String(err))}</p>`;
    }
  }
});
