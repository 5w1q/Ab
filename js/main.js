/**
 * Ab · 工具导航
 * 布局: 可折叠侧边栏 + 主区域
 */

/* ============================================================
   部门配色
   ============================================================ */
const DEPT_COLORS = {
  admin:     { main: '#4f5bd5', bg: 'rgba(79,91,213,.10)'   },
  hr:        { main: '#e5466b', bg: 'rgba(229,70,107,.10)'  },
  supply:    { main: '#0ea5a5', bg: 'rgba(14,165,165,.10)'  },
  ai:        { main: '#6e7bf7', bg: 'rgba(110,123,247,.10)' },
  operation: { main: '#e5960b', bg: 'rgba(229,150,11,.10)'  },
  finance:   { main: '#10b981', bg: 'rgba(16,185,129,.10)'  },
  product:   { main: '#3b82f6', bg: 'rgba(59,130,246,.10)'  },
};

/** 与登录页一致的蓝紫强调 */
const UI_ACCENT = { main: '#4f5bd5', light: '#6e7bf7', bg: 'rgba(79,91,213,.12)' };

const RECHARGE_SCHEMES = {
  membership: {
    sub: '基于 Ab 主站统一账户，充值后跨项目自动可用',
    cards: [
      {
        title: '免费版',
        price: '0',
        unit: '元 / 月',
        meta: '适合初次体验',
        cta: '当前计划',
        featured: false,
        bullets: ['每天赠送积分'],
      },
      {
        title: '单月购买',
        price: '79',
        unit: '元 / 月',
        priceNote: '¥10.00/100积分',
        meta: '按月续费，可随时停用',
        cta: '购买',
        featured: false,
        bullets: ['每天赠送积分', '市场调研', '万能视频下载', '数据处理', '获取抖音博主链接', 'GPT-Image-2、Nano-Banana-PRO、Midjourney V7模型'],
      },
      {
        title: '连续包月',
        price: '69',
        unit: '元 / 月',
        priceNote: '¥8.70/100积分',
        meta: '自动续费，月度更优价格',
        cta: '购买',
        featured: true,
        bullets: ['每天赠送积分', '市场调研', '万能视频下载', '数据处理', '获取抖音博主链接', 'GPT-Image-2、Nano-Banana-PRO、Midjourney V7模型'],
      },
      {
        title: '连续包年',
        price: '649',
        unit: '元 / 年',
        priceNote: '¥8.10/100积分',
        meta: '一次性购买，长期最低综合成本',
        cta: '购买',
        featured: false,
        bullets: ['每天赠送积分', '市场调研', '万能视频下载', '数据处理', '获取抖音博主链接', 'GPT-Image-2、Nano-Banana-PRO、Midjourney V7模型'],
      },
    ],
  },
  credits: {
    sub: '选择积分包或使用自定义充值，跨项目统一消费',
  },
};

const CREDIT_RECHARGE_PRESETS = [
  { points: 500, badge: '通用积分', tone: 'blue' },   // ￥50
  { points: 1000, badge: '通用积分', tone: 'purple' }, // ￥100
  { points: 3000, badge: '通用积分', tone: 'gold' },   // ￥300
];
const CREDIT_RECHARGE_MIN_POINTS = 50;
const CREDIT_RECHARGE_MAX_POINTS = 499950;
const CREDIT_RECHARGE_STEP = 50;
const CREDIT_POINT_PRICE = 1 / 10;

function getDeptColor(id) {
  return DEPT_COLORS[id] || { main: '#4f5bd5', bg: 'rgba(79,91,213,.10)' };
}

/** 与主站数据 / 后端 apps-registry 对齐：hub_app | external | placeholder */
function toolKind(tool) {
  if (tool.kind === 'hub_app') return 'hub_app';
  if (tool.kind === 'placeholder') return 'placeholder';
  if (!tool.url || tool.url === '#') return 'placeholder';
  return 'external';
}

/* ============================================================
   全局状态
   ============================================================ */
let currentDeptId = departments[0].id;
let walletSyncTimer = null;
let walletSyncBound = false;
function readInitialTheme() {
  const saved = localStorage.getItem('theme');
  if (saved === 'dark') return true;
  if (saved === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}
let isDark = readInitialTheme();
let isCollapsed = localStorage.getItem('sidebar_collapsed') === 'true';

/* ============================================================
   初始化
   ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  applyTheme();
  applySidebarCollapse();

  const user = await fetchCurrentUser();
  if (!user) {
    window.location.href = '/login.html';
    return;
  }
  await showUserInfo(user);

  renderNav();
  renderDept(currentDeptId);
  bindEvents();
});

/* ============================================================
   主题
   ============================================================ */
function applyTheme() {
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const btn = document.getElementById('btn-theme');
  if (!btn) return;
  const label = isDark ? '切换浅色' : '切换深色';
  btn.setAttribute('aria-label', label);
  btn.title = label;
  const text = btn.querySelector('.sidebar-btn-text');
  if (text) text.textContent = label;
}

function toggleTheme() {
  isDark = !isDark;
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
  applyTheme();
}

/* ============================================================
   侧边栏折叠
   ============================================================ */
function applySidebarCollapse() {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  if (isCollapsed) {
    sidebar.classList.add('collapsed');
    document.body.classList.add('sidebar-collapsed');
  } else {
    sidebar.classList.remove('collapsed');
    document.body.classList.remove('sidebar-collapsed');
  }
}

function toggleCollapse() {
  isCollapsed = !isCollapsed;
  localStorage.setItem('sidebar_collapsed', isCollapsed ? 'true' : 'false');
  applySidebarCollapse();
}

/* ============================================================
   侧边栏导航渲染
   ============================================================ */
function renderNav() {
  const nav = document.getElementById('dept-nav');
  if (!nav) return;

  nav.innerHTML = departments.map(dept => {
    const c = getDeptColor(dept.id);
    const active = dept.id === currentDeptId;
    return `
      <button
        class="dept-tab${active ? ' active' : ''}"
        data-id="${dept.id}"
        style="--dept-color:${c.main}"
        onclick="switchDept('${dept.id}')"
        aria-current="${active ? 'page' : 'false'}"
      >
        <i class="${dept.icon} dept-icon" aria-hidden="true"></i>
        <span class="dept-label">${dept.name}</span>
        <span class="dept-tooltip">${dept.name}</span>
      </button>
    `;
  }).join('');
}

/* ============================================================
   切换部门
   ============================================================ */
function switchDept(id) {
  if (id === currentDeptId) {
    closeSidebar();
    return;
  }
  currentDeptId = id;
  renderNav();
  renderDept(id);
  clearSearch();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  closeSidebar();
}

/* ============================================================
   渲染部门内容
   ============================================================ */
function renderDept(id) {
  const dept = departments.find(d => d.id === id);
  if (!dept) return;

  const titleEl = document.getElementById('page-title');
  if (titleEl) titleEl.textContent = dept.name;
  document.getElementById('dept-banner').innerHTML = '';

  document.getElementById('dept-content').innerHTML =
    dept.categories.length === 0
      ? `<p class="dept-empty-hint" style="color:var(--text-muted);padding:1.5rem 0.25rem;font-size:0.95rem;">该部门工具入口整理中，敬请期待。</p>`
      : dept.categories.map((cat, i) => `
    <div class="category-section" style="--dept-color:${UI_ACCENT.main}; animation-delay:${i * 0.05}s">
      <div class="category-header">
        <span class="category-title">${cat.name}</span>
        <span class="category-count">${cat.tools.length}</span>
      </div>
      <div class="tools-grid">
        ${cat.tools.map(tool => renderToolCard(tool)).join('')}
      </div>
    </div>
  `).join('');
}

/* ============================================================
   工具卡片
   ============================================================ */
function renderToolCard(tool) {
  const kind = toolKind(tool);
  const isHubApp = kind === 'hub_app' && tool.entryUrl;
  const isPlaceholder = !isHubApp && (!tool.url || tool.url === '#');
  const href = isHubApp
    ? tool.entryUrl
    : isPlaceholder
      ? 'javascript:void(0)'
      : tool.url;
  const target =
    isPlaceholder ? '' : 'target="_blank" rel="noopener noreferrer"';
  const cls = `tool-card${isPlaceholder ? ' internal-link' : ''}${isHubApp ? ' hub-app-link' : ''}`;
  const { main, light } = UI_ACCENT;

  return `
    <a class="${cls}" href="${href}" ${target}
       title="${escapeHtml(tool.name)} — ${escapeHtml(tool.desc)}"
       style="--dept-color:${main}">
      <div class="tool-icon" style="background:linear-gradient(135deg, ${main} 0%, ${light} 100%)">
        <i class="${tool.icon}" aria-hidden="true"></i>
      </div>
      <div class="tool-info">
        <div class="tool-name">${escapeHtml(tool.name)}</div>
        <div class="tool-desc">${escapeHtml(tool.desc)}</div>
      </div>
      <i class="fa-solid fa-arrow-right tool-arrow" aria-hidden="true"></i>
    </a>
  `;
}

/* ============================================================
   搜索（顶栏 + 侧栏联动）
   ============================================================ */
function handleSearch(query) {
  query = query.trim();
  if (!query) { clearSearch(); return; }

  const q = query.toLowerCase();
  const results = [];
  const seen = new Set();

  departments.forEach(dept => {
    const deptName = String(dept.name || '').toLowerCase();
    dept.categories.forEach(cat => {
      const catName = String(cat.name || '').toLowerCase();
      cat.tools.forEach(tool => {
        const fields = [
          tool.name,
          tool.desc,
          tool.url,
          tool.entryUrl,
          tool.appId,
          tool.kind,
        ].map(v => String(v || '').toLowerCase());
        const matchTool = fields.some(v => v.includes(q));
        const matchScope = deptName.includes(q) || catName.includes(q);
        if (
          matchTool ||
          matchScope
        ) {
          const key = `${dept.id}::${cat.name}::${tool.name}::${tool.url || tool.entryUrl || ''}`;
          if (seen.has(key)) return;
          seen.add(key);
          results.push({ tool, dept, cat });
        }
      });
    });
  });

  showSearchResults(results, query);
}

function showSearchResults(results, query) {
  const area    = document.getElementById('search-results-area');
  const content = document.getElementById('dept-content');
  const banner  = document.getElementById('dept-banner');

  banner.style.display  = 'none';
  content.style.display = 'none';
  area.style.display    = 'block';

  if (!results.length) {
    area.innerHTML = `
      <div class="no-result" role="status">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <p>未找到与「${escapeHtml(query)}」相关的工具</p>
      </div>`;
    return;
  }

  area.innerHTML = `
    <div class="search-header" role="status">
      跨全部门找到 <em>${results.length}</em> 个与「<em>${escapeHtml(query)}</em>」相关的工具
    </div>
    <div class="tools-grid">
      ${results.map(r => renderToolCard(r.tool)).join('')}
    </div>`;
}

function clearSearch() {
  const sideInput = document.getElementById('sidebar-search-input');
  if (sideInput) sideInput.value = '';
  document.getElementById('search-results-area').style.display = 'none';
  document.getElementById('dept-content').style.display        = 'block';
  document.getElementById('dept-banner').style.display         = 'block';
}

/* ============================================================
   移动端侧边栏
   ============================================================ */
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('open');
  document.getElementById('sidebar-toggle').setAttribute('aria-expanded', 'true');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('open');
  document.getElementById('sidebar-toggle').setAttribute('aria-expanded', 'false');
}

/* ============================================================
   用户信息（侧边栏底部）
   ============================================================ */
async function showUserInfo(user) {
  const el = document.getElementById('sidebar-user');
  if (!el) return;

  const avatar = document.getElementById('sb-user-avatar');
  const initial = (user.display_name || user.username).charAt(0);
  avatar.textContent = initial;
  document.getElementById('sb-user-name').textContent = user.display_name || user.username;
  el.style.display = 'flex';

  const row2 = document.getElementById('sb-user-row2');
  const tbCredits = document.getElementById('tb-credits');
  const tbMember = document.getElementById('tb-member');
  const tbAccount = document.getElementById('topbar-account');

  /** 顶栏顺序：身份（左）· 积分（右） */
  const setTopbar = (memberText, creditsText, { memberClass = '', title = '' } = {}) => {
    if (tbMember) {
      tbMember.textContent = memberText;
      tbMember.classList.remove('is-member', 'is-warn');
      if (memberClass) tbMember.classList.add(memberClass);
    }
    if (tbCredits) tbCredits.textContent = creditsText;
    if (tbAccount && title) tbAccount.title = title;
  };

  function applySummary(summary) {
    if (!summary || !summary.ok) {
      const hint = (summary && summary.hint) || '账户未加载';
      if (row2) row2.classList.add('sidebar-user-row2--error');
      const shortHint = hint.length > 36 ? `${hint.slice(0, 36)}…` : hint;
      setTopbar('账户', shortHint, {
        memberClass: 'is-warn',
        title: hint,
      });
      avatar.title = hint;
      return;
    }

    if (row2) row2.classList.remove('sidebar-user-row2--error');
    const appsHint = (summary.apps || [])
      .map((a) => `${a.name}: 免费剩 ${a.remaining_free_trials}/${a.free_trial_limit}`)
      .join(' · ');
    const memberLineTopbar = summary.is_member ? 'VIP会员' : '普通用户';
    const summaryTitle = [appsHint, memberLineTopbar].filter(Boolean).join(' · ') || '统一账户';

    setTopbar(memberLineTopbar, `积分 ${summary.credits}`, {
      memberClass: summary.is_member ? 'is-member' : '',
      title: summaryTitle,
    });
    avatar.title = `${memberLineTopbar} · 积分 ${summary.credits}${appsHint ? ` · ${appsHint}` : ''}`;
  }

  async function refreshWalletSummary() {
    const summary =
      typeof fetchAccountSummary === 'function'
        ? await fetchAccountSummary()
        : { ok: false, hint: '脚本未就绪' };
    applySummary(summary);
  }

  await refreshWalletSummary();
  if (!walletSyncTimer) {
    walletSyncTimer = setInterval(() => {
      refreshWalletSummary().catch(() => {});
    }, 15000);
  }
  if (!walletSyncBound) {
    walletSyncBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        refreshWalletSummary().catch(() => {});
      }
    });
    window.addEventListener('focus', () => {
      refreshWalletSummary().catch(() => {});
    });
  }
}

function bindSidebarDisplayNameEdit() {
  const panel = document.getElementById('sb-name-edit-panel');
  const input = document.getElementById('sb-name-input');
  const save = document.getElementById('sb-name-save');
  const cancel = document.getElementById('sb-name-cancel');
  const err = document.getElementById('sb-name-err');
  const nameEl = document.getElementById('sb-user-name');
  const avatar = document.getElementById('sb-user-avatar');
  if (!panel || !input || !save || !cancel || !nameEl) return;

  function closePanel() {
    panel.hidden = true;
    if (err) err.textContent = '';
  }

  function openPanel(e) {
    if (e) e.stopPropagation();
    panel.hidden = false;
    if (err) err.textContent = '';
    input.value = nameEl.textContent.trim();
    input.focus();
    input.select();
  }

  nameEl.title = '点击修改用户名称';
  nameEl.tabIndex = 0;
  nameEl.setAttribute('role', 'button');
  nameEl.setAttribute('aria-label', '点击修改用户名称');
  nameEl.addEventListener('click', openPanel);
  nameEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPanel(e);
    }
  });

  cancel.addEventListener('click', closePanel);

  save.addEventListener('click', async () => {
    if (err) err.textContent = '';
    const display_name = input.value.trim();
    if (!display_name) {
      if (err) err.textContent = '请填写用户名称';
      return;
    }
    if (display_name.length > 40) {
      if (err) err.textContent = '用户名称请控制在 40 字以内';
      return;
    }
    save.disabled = true;
    try {
      const data = await authFetch('/profile', {
        method: 'PATCH',
        body: JSON.stringify({ display_name }),
      });
      const u = data.user;
      const label = (u.display_name || u.username || '').trim();
      nameEl.textContent = label;
      if (avatar) avatar.textContent = label.charAt(0) || '?';
      closePanel();
    } catch (e) {
      if (err) err.textContent = e.message || '保存失败';
    } finally {
      save.disabled = false;
    }
  });
}

/* ============================================================
   统一充值弹层
   ============================================================ */
function renderRechargeCards(mode) {
  const grid = document.getElementById('recharge-grid');
  const sub = document.getElementById('recharge-sub');
  const bundle = RECHARGE_SCHEMES[mode] || RECHARGE_SCHEMES.membership;
  if (!grid) return;
  if (sub) sub.textContent = bundle.sub;
  grid.classList.remove('recharge-grid--credits');
  if (mode === 'credits') {
    grid.classList.add('recharge-grid--credits');
    renderCreditsRechargePanel(grid);
    return;
  }
  grid.innerHTML = bundle.cards.map(card => `
    <article class="recharge-card${card.featured ? ' recharge-card--featured' : ''}">
      <div class="recharge-card__label">
        <i class="fa-solid fa-bolt" aria-hidden="true"></i>
        <span>${escapeHtml(card.title)}</span>
      </div>
      <p class="recharge-card__hint">${escapeHtml(card.meta)}</p>
      <div class="recharge-card__price">
        <span>￥</span>
        <strong>${escapeHtml(card.price)}</strong>
        <span>${escapeHtml(card.unit)}</span>
      </div>
      ${card.priceNote ? `<p class="recharge-card__price-note">${escapeHtml(card.priceNote)}</p>` : ''}
      <button type="button" class="recharge-card__btn">${escapeHtml(card.cta)}</button>
      <ul class="recharge-card__bullets">
        ${card.bullets.map(item => `
          <li><i class="fa-solid fa-check" aria-hidden="true"></i><span>${escapeHtml(item)}</span></li>
        `).join('')}
      </ul>
    </article>
  `).join('');
}

function formatNum(n) {
  const x = Number(n) || 0;
  return x.toLocaleString('zh-CN');
}

function parseCreditsValue() {
  const text =
    document.getElementById('tb-credits')?.textContent ||
    document.getElementById('sb-credits')?.textContent ||
    '';
  const m = text.match(/(\d[\d,]*)/);
  if (!m) return 0;
  return Number(m[1].replace(/,/g, '')) || 0;
}

function calcRechargePrice(points) {
  return Math.round(points * CREDIT_POINT_PRICE);
}

function buildCreditsHeaderHtml() {
  const name = (document.getElementById('sb-user-name')?.textContent || 'Ab 用户').trim();
  const avatarText = (document.getElementById('sb-user-avatar')?.textContent || name.charAt(0) || 'A').trim();
  const memberLabel = (document.getElementById('tb-member')?.textContent || '普通').trim();
  const credits = parseCreditsValue();
  return `
    <div class="recharge-credits__head">
      <div class="recharge-credits__avatar">${escapeHtml(avatarText)}</div>
      <div class="recharge-credits__meta">
        <div class="recharge-credits__user">
          <strong>${escapeHtml(name)}</strong>
          <span>${escapeHtml(memberLabel)}</span>
        </div>
        <div class="recharge-credits__balance">积分余额：${formatNum(credits)} 点</div>
      </div>
    </div>
  `;
}

function renderCreditsRechargePanel(grid) {
  const defaultPoints = CREDIT_RECHARGE_PRESETS[0]?.points || CREDIT_RECHARGE_MIN_POINTS;
  const defaultPrice = calcRechargePrice(defaultPoints);
  grid.innerHTML = `
    <section class="recharge-credits">
      ${buildCreditsHeaderHtml()}
      <div class="recharge-credits__preset-row">
        ${CREDIT_RECHARGE_PRESETS.map((item, idx) => `
          <article class="recharge-preset-card recharge-preset-card--${item.tone}${idx === 0 ? ' is-selected' : ''}" data-preset-points="${item.points}">
            <div class="recharge-preset-card__badge">${escapeHtml(item.badge)}</div>
            <div class="recharge-preset-card__points">${formatNum(item.points)}积分</div>
            <div class="recharge-preset-card__price">￥${formatNum(calcRechargePrice(item.points))}</div>
            <div class="recharge-preset-card__tip">统一账户跨项目可用</div>
          </article>
        `).join('')}
      </div>
      <div class="recharge-custom">
        <div class="recharge-custom__summary">
          <div class="recharge-custom__money" id="recharge-custom-money">￥${formatNum(defaultPrice)}</div>
          <div class="recharge-custom__amount">充值数量：<b id="recharge-custom-points-label">${formatNum(defaultPoints)} 积分</b></div>
        </div>
        <div class="recharge-custom__control">
          <div class="recharge-custom__title">自定义充值</div>
          <div class="recharge-custom__sub"><span id="recharge-custom-points-title">${formatNum(defaultPoints)}</span> 积分</div>
          <div class="recharge-custom__inputs">
            <input type="range" id="recharge-custom-range" min="${CREDIT_RECHARGE_MIN_POINTS}" max="${CREDIT_RECHARGE_MAX_POINTS}" step="${CREDIT_RECHARGE_STEP}" value="${defaultPoints}" />
            <input type="number" id="recharge-custom-input" min="${CREDIT_RECHARGE_MIN_POINTS}" max="${CREDIT_RECHARGE_MAX_POINTS}" step="${CREDIT_RECHARGE_STEP}" value="${defaultPoints}" />
          </div>
          <div class="recharge-custom__range-meta">
            <span>${formatNum(CREDIT_RECHARGE_MIN_POINTS)} 积分</span>
            <span>${formatNum(CREDIT_RECHARGE_MAX_POINTS)} 积分</span>
          </div>
        </div>
      </div>
      <div class="recharge-credits__bottom">
        <ul class="recharge-credits__notes">
          <li>积分有效期 2 年，支付后通常不支持退款。</li>
        </ul>
        <button type="button" class="recharge-credits__pay-btn">立即充值</button>
      </div>
    </section>
  `;
  bindCreditsRechargeInteractions(grid);
}

function bindCreditsRechargeInteractions(root) {
  const range = root.querySelector('#recharge-custom-range');
  const input = root.querySelector('#recharge-custom-input');
  const money = root.querySelector('#recharge-custom-money');
  const pointsLabel = root.querySelector('#recharge-custom-points-label');
  const pointsTitle = root.querySelector('#recharge-custom-points-title');
  const cards = root.querySelectorAll('[data-preset-points]');
  if (!range || !input || !money || !pointsLabel || !pointsTitle) return;

  const normalizePoints = (v) => {
    let n = Number(v);
    if (!Number.isFinite(n)) n = CREDIT_RECHARGE_MIN_POINTS;
    n = Math.max(CREDIT_RECHARGE_MIN_POINTS, Math.min(CREDIT_RECHARGE_MAX_POINTS, n));
    n = Math.round(n / CREDIT_RECHARGE_STEP) * CREDIT_RECHARGE_STEP;
    return n;
  };

  const renderState = (points) => {
    const p = normalizePoints(points);
    const price = calcRechargePrice(p);
    range.value = String(p);
    input.value = String(p);
    money.textContent = `￥${formatNum(price)}`;
    pointsLabel.textContent = `${formatNum(p)} 积分`;
    pointsTitle.textContent = formatNum(p);
    cards.forEach((card) => {
      const cp = Number(card.getAttribute('data-preset-points'));
      card.classList.toggle('is-selected', cp === p);
    });
  };

  range.addEventListener('input', () => renderState(range.value));
  input.addEventListener('input', () => renderState(input.value));
  cards.forEach((card) => {
    card.addEventListener('click', () => {
      const p = Number(card.getAttribute('data-preset-points'));
      renderState(p);
    });
  });
}

function bindSidebarRecharge() {
  const userBox = document.getElementById('sidebar-user');
  const rechargeTrigger = userBox?.querySelector('.sidebar-user-status');
  const modal = document.getElementById('recharge-modal');
  const backdrop = document.getElementById('recharge-backdrop');
  const closeBtn = document.getElementById('recharge-close');
  const tabs = document.getElementById('recharge-tabs');
  if (!userBox || !rechargeTrigger || !modal || !backdrop || !closeBtn || !tabs) return;

  const openModal = () => {
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    renderRechargeCards('membership');
    const firstTab = tabs.querySelector('[data-recharge-tab="membership"]');
    if (firstTab) {
      tabs.querySelectorAll('.recharge-tab').forEach(t => t.classList.remove('is-active'));
      firstTab.classList.add('is-active');
    }
  };
  const closeModal = () => {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
  };

  rechargeTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    openModal();
  });
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('is-open')) closeModal();
  });
  tabs.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const tab = target.closest('[data-recharge-tab]');
    if (!tab) return;
    const mode = tab.getAttribute('data-recharge-tab');
    tabs.querySelectorAll('.recharge-tab').forEach(t => t.classList.remove('is-active'));
    tab.classList.add('is-active');
    renderRechargeCards(mode === 'credits' ? 'credits' : 'membership');
  });
}

/* ============================================================
   事件绑定
   ============================================================ */
function bindEvents() {
  /* 侧栏搜索 */
  const sideInput = document.getElementById('sidebar-search-input');
  let sideTimer;
  sideInput.addEventListener('input', e => {
    clearTimeout(sideTimer);
    sideTimer = setTimeout(() => handleSearch(e.target.value), 180);
  });
  sideInput.addEventListener('keydown', e => {
    if (e.key === 'Escape') clearSearch();
  });

  /* 主题 */
  document.getElementById('btn-theme').addEventListener('click', toggleTheme);

  /* 侧栏折叠 */
  document.getElementById('sidebar-collapse').addEventListener('click', toggleCollapse);

  /* 退出登录 */
  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      return doLogout();
    });
  }

  bindSidebarDisplayNameEdit();
  bindSidebarRecharge();

  /* 移动端侧边栏 */
  document.getElementById('sidebar-toggle').addEventListener('click', openSidebar);
  document.getElementById('sidebar-overlay').addEventListener('click', closeSidebar);

  /* 回到顶部 */
  const backTop = document.getElementById('back-top');
  window.addEventListener('scroll', () => {
    backTop.classList.toggle('visible', window.scrollY > 300);
  }, { passive: true });
  backTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
}

/* ============================================================
   工具函数
   ============================================================ */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
