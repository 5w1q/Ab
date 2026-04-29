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

function formatDateTimeDisplay(input) {
  if (!input) return '未开通';
  const dt = new Date(input);
  if (Number.isNaN(dt.getTime())) return String(input);
  return dt.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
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

function buildLedgerQuery(limit, fromDate, toDate) {
  const q = new URLSearchParams();
  q.set('limit', String(limit));
  if (fromDate) q.set('from', `${fromDate}T00:00:00.000+08:00`);
  if (toDate) q.set('to', `${toDate}T23:59:59.999+08:00`);
  return q.toString();
}

async function fetchLedgerWithRange({ limit = 40, fromDate = '', toDate = '' } = {}) {
  const query = buildLedgerQuery(limit, fromDate, toDate);
  const res = await fetch(`/api/account/ledger?${query}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '加载流水失败');
  return data;
}

async function exportLedgerXlsx({ fromDate = '', toDate = '' } = {}) {
  const query = buildLedgerQuery(5000, fromDate, toDate);
  const res = await fetch(`/api/account/ledger/export?${query}`, {
    credentials: 'same-origin',
    headers: {
      Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || '导出失败');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ledger-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderLedger(ledgerEl, ledger) {
  if (!ledger.ok) {
    ledgerEl.innerHTML = `<p class="account-error">${escapeHtml(ledger.error || '流水加载失败')}</p>`;
    return;
  }
  const entries = ledger.entries || [];
  if (!entries.length) {
    ledgerEl.innerHTML = '<p class="account-muted">暂无流水记录</p>';
    return;
  }
  const computedBalances = [];
  let runningBalance = Number(entries[0]?.balance_after);
  if (!Number.isFinite(runningBalance)) runningBalance = null;

  for (let i = 0; i < entries.length; i += 1) {
    if (i === 0) {
      const first = Number(entries[i]?.balance_after);
      computedBalances.push(Number.isFinite(first) ? first : '—');
      continue;
    }
    const prevDelta = Number(entries[i - 1]?.delta);
    if (!Number.isFinite(prevDelta) || !Number.isFinite(runningBalance)) {
      const fallback = Number(entries[i]?.balance_after);
      computedBalances.push(Number.isFinite(fallback) ? fallback : '—');
      runningBalance = Number.isFinite(fallback) ? fallback : null;
      continue;
    }
    runningBalance -= prevDelta;
    computedBalances.push(runningBalance);
  }

  const rows = entries
    .map(
      (e, i) => `
        <tr>
          <td>${escapeHtml(formatDateTimeDisplay(e.created_at))}</td>
          <td>${escapeHtml(e.reason_label || e.reason)}</td>
          <td>${escapeHtml(e.app_name)}</td>
          <td class="account-num${e.delta < 0 ? ' account-num--neg' : e.delta > 0 ? ' account-num--pos' : ''}">${e.delta > 0 ? '+' : ''}${e.delta}</td>
          <td class="account-num">${computedBalances[i]}</td>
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

function updateSummaryCredits(summaryEl, credits) {
  if (!summaryEl || credits == null) return;
  const valueEl = summaryEl.querySelector('.account-kpi-value--accent');
  if (valueEl) valueEl.textContent = String(credits);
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
    `${user.display_name || user.username}`;

  const summaryEl = document.getElementById('account-summary');
  const ledgerEl = document.getElementById('account-ledger');
  const fromInput = document.getElementById('ledger-from-date');
  const toInput = document.getElementById('ledger-to-date');
  const filterBtn = document.getElementById('ledger-filter-btn');
  const exportBtn = document.getElementById('ledger-export-btn');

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
      summaryEl.innerHTML = `
        <div class="account-kpis">
          <div class="account-kpi">
            <span class="account-kpi-label">当前积分</span>
            <span class="account-kpi-value account-kpi-value--accent">${summary.credits}</span>
          </div>
          <div class="account-kpi">
            <span class="account-kpi-label">用户状态</span>
            <span class="account-kpi-value${summary.is_member ? ' account-kpi-value--ok' : ''}">${memberText}</span>
          </div>
          <div class="account-kpi account-kpi--wide">
            <span class="account-kpi-label">会员到期</span>
            <span class="account-kpi-value account-kpi-value--sub">${escapeHtml(formatDateTimeDisplay(summary.membership_until))}</span>
          </div>
        </div>`;
    }

    renderLedger(ledgerEl, ledger);

    const syncSummary = async () => {
      if (typeof fetchAccountSummary !== 'function') return;
      const latest = await fetchAccountSummary();
      if (latest && latest.ok) {
        updateSummaryCredits(summaryEl, latest.credits);
      }
    };

    setInterval(() => {
      syncSummary().catch(() => {});
    }, 15000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        syncSummary().catch(() => {});
      }
    });
    window.addEventListener('focus', () => {
      syncSummary().catch(() => {});
    });

    if (filterBtn && fromInput && toInput) {
      filterBtn.addEventListener('click', async () => {
        try {
          filterBtn.disabled = true;
          ledgerEl.innerHTML = '<p class="account-muted">加载中…</p>';
          const next = await fetchLedgerWithRange({
            limit: 200,
            fromDate: fromInput.value,
            toDate: toInput.value,
          });
          renderLedger(ledgerEl, next);
        } catch (e) {
          ledgerEl.innerHTML = `<p class="account-error">${escapeHtml(e.message || '查询失败')}</p>`;
        } finally {
          filterBtn.disabled = false;
        }
      });
    }

    if (exportBtn && fromInput && toInput) {
      exportBtn.addEventListener('click', async () => {
        try {
          exportBtn.disabled = true;
          await exportLedgerXlsx({
            fromDate: fromInput.value,
            toDate: toInput.value,
          });
        } catch (e) {
          alert(e.message || '导出失败');
        } finally {
          exportBtn.disabled = false;
        }
      });
    }
  } catch (err) {
    ledgerEl.innerHTML = `<p class="account-error">${escapeHtml(err.message || String(err))}</p>`;
    if (summaryEl.querySelector('.account-muted')) {
      summaryEl.innerHTML = `<p class="account-error">${escapeHtml(err.message || String(err))}</p>`;
    }
  }
});
