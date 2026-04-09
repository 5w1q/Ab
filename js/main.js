/**
 * Ab · 工具导航
 * 布局: 可折叠侧边栏 + 主区域
 */

/* ============================================================
   部门配色
   ============================================================ */
const DEPT_COLORS = {
  admin:     { main: '#4f5bd5', bg: 'rgba(79,91,213,.10)'   },  /* 蓝紫  行政 */
  hr:        { main: '#e5466b', bg: 'rgba(229,70,107,.10)'  },  /* 玫红  人事 */
  supply:    { main: '#0ea5a5', bg: 'rgba(14,165,165,.10)'  },  /* 青    供应链 */
  ai:        { main: '#6e7bf7', bg: 'rgba(110,123,247,.10)' },  /* 靛紫  AI */
  operation: { main: '#e5960b', bg: 'rgba(229,150,11,.10)'  },  /* 琥珀  运营 */
  finance:   { main: '#10b981', bg: 'rgba(16,185,129,.10)'  },  /* 翠绿  财务 */
  product:   { main: '#3b82f6', bg: 'rgba(59,130,246,.10)'  },  /* 天蓝  产研 */
};

/** 主内容区 KPI / 工具卡片统一用蓝紫系，与侧栏部门色区分 */
const UI_ACCENT = { main: '#4f5bd5', light: '#6e7bf7', bg: 'rgba(79,91,213,.12)' };

/** KPI 四宫格：同色系微差，避免绿/黄跳色 */
const KPI_VARIANTS = [
  { main: '#4f5bd5', bg: 'rgba(79,91,213,.12)' },
  { main: '#5562dc', bg: 'rgba(85,98,220,.12)' },
  { main: '#5e6ce6', bg: 'rgba(94,108,230,.12)' },
  { main: '#6e7bf7', bg: 'rgba(110,123,247,.12)' },
];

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
  updateFooterCount();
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

  const totalTools = dept.categories.reduce((s, cat) => s + cat.tools.length, 0);
  let hubAppCnt = 0;
  let externalCnt = 0;
  let placeholderCnt = 0;
  dept.categories.forEach(cat => {
    cat.tools.forEach(t => {
      const k = toolKind(t);
      if (k === 'hub_app') hubAppCnt += 1;
      else if (k === 'external') externalCnt += 1;
      else placeholderCnt += 1;
    });
  });

  const titleEl = document.getElementById('page-title');
  if (titleEl) titleEl.textContent = dept.name;

  const k0 = KPI_VARIANTS[0];
  const k1 = KPI_VARIANTS[1];
  const k2 = KPI_VARIANTS[2];
  const k3 = KPI_VARIANTS[3];

  document.getElementById('dept-banner').innerHTML = `
    <div class="kpi-row">
      <div class="kpi-card" style="--kpi-color:${k0.main}">
        <div class="kpi-header">
          <span class="kpi-label">工具总数</span>
          <div class="kpi-icon" style="background:${k0.bg};color:${k0.main}">
            <i class="${dept.icon}" aria-hidden="true"></i>
          </div>
        </div>
        <div class="kpi-num" style="color:${k0.main}">${totalTools}</div>
        <div class="kpi-sub">共 <b>${dept.categories.length}</b> 个分类</div>
      </div>

      <div class="kpi-card" style="--kpi-color:${k1.main}">
        <div class="kpi-header">
          <span class="kpi-label">分类数量</span>
          <div class="kpi-icon" style="background:${k1.bg};color:${k1.main}">
            <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
          </div>
        </div>
        <div class="kpi-num" style="color:${k1.main}">${dept.categories.length}</div>
        <div class="kpi-sub">平均每类 <b>${Math.round(totalTools / dept.categories.length)}</b> 个工具</div>
      </div>

      <div class="kpi-card" style="--kpi-color:${k2.main}">
        <div class="kpi-header">
          <span class="kpi-label">自有子应用</span>
          <div class="kpi-icon" style="background:${k2.bg};color:${k2.main}">
            <i class="fa-solid fa-cubes" aria-hidden="true"></i>
          </div>
        </div>
        <div class="kpi-num" style="color:${k2.main}">${hubAppCnt}</div>
        <div class="kpi-sub">统一账户 / 计费入口</div>
      </div>

      <div class="kpi-card" style="--kpi-color:${k3.main}">
        <div class="kpi-header">
          <span class="kpi-label">外部直达</span>
          <div class="kpi-icon" style="background:${k3.bg};color:${k3.main}">
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
          </div>
        </div>
        <div class="kpi-num" style="color:${k3.main}">${externalCnt}</div>
        <div class="kpi-sub">外链工具</div>
      </div>

      <div class="kpi-card" style="--kpi-color:${k0.main};opacity:.92">
        <div class="kpi-header">
          <span class="kpi-label">待接入</span>
          <div class="kpi-icon" style="background:${k0.bg};color:${k0.main}">
            <i class="fa-solid fa-hourglass-half" aria-hidden="true"></i>
          </div>
        </div>
        <div class="kpi-num" style="color:${k0.main}">${placeholderCnt}</div>
        <div class="kpi-sub">占位链接</div>
      </div>
    </div>
  `;

  document.getElementById('dept-content').innerHTML = dept.categories.map((cat, i) => `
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
  const badge = isHubApp
    ? '<span class="tool-badge tool-badge--hub">子应用</span>'
    : '';

  return `
    <a class="${cls}" href="${href}" ${target}
       title="${escapeHtml(tool.name)} — ${escapeHtml(tool.desc)}"
       style="--dept-color:${main}">
      <div class="tool-icon" style="background:linear-gradient(135deg, ${main} 0%, ${light} 100%)">
        <i class="${tool.icon}" aria-hidden="true"></i>
      </div>
      <div class="tool-info">
        <div class="tool-name">${escapeHtml(tool.name)}${badge}</div>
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

  const q       = query.toLowerCase();
  const results = [];

  departments.forEach(dept => {
    dept.categories.forEach(cat => {
      cat.tools.forEach(tool => {
        if (
          tool.name.toLowerCase().includes(q) ||
          tool.desc.toLowerCase().includes(q) ||
          dept.name.includes(q) ||
          cat.name.includes(q)
        ) results.push({ tool, dept });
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
      找到 <em>${results.length}</em> 个与「<em>${escapeHtml(query)}</em>」相关的工具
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
   页脚工具总数
   ============================================================ */
function updateFooterCount() {
  const total = departments.reduce((s, d) =>
    s + d.categories.reduce((s2, c) => s2 + c.tools.length, 0), 0);
  const el = document.getElementById('tool-count');
  if (el) el.textContent = `共 ${total} 个条目`;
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
  document.getElementById('sb-user-dept').textContent = user.department;
  el.style.display = 'flex';

  const row2 = document.getElementById('sb-user-row2');
  const wallet = document.getElementById('sb-user-wallet');
  const creditsEl = document.getElementById('sb-credits');
  const tagMember = document.getElementById('sb-tag-member');
  const tagGuest = document.getElementById('sb-tag-guest');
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

  if (!wallet || !creditsEl) return;

  const summary =
    typeof fetchAccountSummary === 'function'
      ? await fetchAccountSummary()
      : { ok: false, hint: '脚本未就绪' };

  if (!summary.ok) {
    const hint = summary.hint || '账户未加载';
    if (row2) row2.classList.add('sidebar-user-row2--error');
    wallet.hidden = false;
    creditsEl.classList.add('wallet-credits--warn');
    creditsEl.textContent = hint;
    creditsEl.title = hint;
    if (tagMember) tagMember.hidden = true;
    if (tagGuest) tagGuest.hidden = true;
    const shortHint = hint.length > 36 ? `${hint.slice(0, 36)}…` : hint;
    setTopbar('账户', shortHint, {
      memberClass: 'is-warn',
      title: hint,
    });
    avatar.title = hint;
    return;
  }

  if (row2) row2.classList.remove('sidebar-user-row2--error');
  wallet.hidden = false;
  creditsEl.classList.remove('wallet-credits--warn');
  creditsEl.textContent = `积分 ${summary.credits}`;
  const appsHint = (summary.apps || [])
    .map((a) => `${a.name}: 免费剩 ${a.remaining_free_trials}/${a.free_trial_limit}`)
    .join(' · ');
  const memberLineTopbar = summary.is_member ? '会员' : '普通用户';
  creditsEl.title = [appsHint, memberLineTopbar].filter(Boolean).join(' · ') || '统一账户';

  if (summary.is_member) {
    tagMember.hidden = false;
    tagGuest.hidden = true;
  } else {
    tagMember.hidden = true;
    tagGuest.hidden = false;
  }

  setTopbar(memberLineTopbar, `积分 ${summary.credits}`, {
    memberClass: summary.is_member ? 'is-member' : '',
    title: creditsEl.title,
  });
  avatar.title = `${memberLineTopbar} · 积分 ${summary.credits}${appsHint ? ` · ${appsHint}` : ''}`;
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
  document.getElementById('btn-logout').addEventListener('click', doLogout);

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
