/**
 * Ab · 前端认证逻辑
 * login.html 和 index.html 共用此文件
 */

const AUTH_API = '/api/auth';

/* ── 通用请求封装 ── */
async function authFetch(endpoint, options = {}) {
  const res = await fetch(`${AUTH_API}${endpoint}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...options
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

/* ── 获取当前用户（index.html 用） ── */
async function fetchCurrentUser() {
  try {
    const data = await authFetch('/me');
    return data.user;
  } catch {
    return null;
  }
}

/**
 * 主站聚合：积分、会员、各子应用免费次数（需已登录 Cookie）。
 * 失败时仍返回对象 { ok: false, hint }，便于界面提示原因（而非整段隐藏）。
 */
async function fetchAccountSummary() {
  try {
    const res = await fetch('/api/account/summary', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      return {
        ok: false,
        hint: '接口返回非 JSON（常见：未用 Node 启动 Ab 服务，或打开了错误端口上的站点）',
      };
    }
    if (res.status === 401) {
      return { ok: false, hint: '登录已失效，请重新登录' };
    }
    if (!res.ok) {
      return {
        ok: false,
        hint: data.error || `账户接口错误（HTTP ${res.status}）`,
      };
    }
    if (!data.ok) {
      return { ok: false, hint: data.error || '账户数据异常' };
    }
    return data;
  } catch {
    return {
      ok: false,
      hint: '无法连接服务器（请在本机运行 server 目录下 npm start，并用控制台打印的端口访问）',
    };
  }
}

/* ── 退出登录 ── */
async function doLogout() {
  await authFetch('/logout', { method: 'POST' });
  window.location.href = '/login.html';
}

/** 登录后安全回跳路径，仅允许站内相对路径 */
function getSafeNextPath() {
  try {
    const p = new URLSearchParams(window.location.search).get('next');
    if (!p || !p.startsWith('/') || p.startsWith('//')) return null;
    return p;
  } catch {
    return null;
  }
}

function redirectAfterLogin() {
  const next = getSafeNextPath();
  window.location.href = next || '/';
}

/* ============================================================
   以下仅在 login.html 中执行
   ============================================================ */
if (document.getElementById('form-login')) {
  initLoginPage();
}

function initLoginPage() {
  /* 已登录则跳走 */
  fetchCurrentUser().then(user => {
    if (user) redirectAfterLogin();
  });

  /* 加载部门列表 */
  loadDepartments();

  /* 面板切换 */
  function showPanel(id) {
    document.querySelectorAll('.auth-panel').forEach(p => p.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    clearErrors();
  }
  const goReg = document.getElementById('go-register');
  const goLog = document.getElementById('go-login');
  if (goReg) goReg.addEventListener('click', () => showPanel('panel-register'));
  if (goLog) goLog.addEventListener('click', () => showPanel('panel-login'));

  /* 登录表单 */
  document.getElementById('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    errEl.innerHTML = '';
    const btn = e.target.querySelector('.btn-login');
    btn.disabled = true;
    btn.textContent = 'Logging in…';

    try {
      const username = document.getElementById('login-username').value.trim();
      const password = document.getElementById('login-password').value;

      if (!username || !password) {
        throw new Error('请填写用户名和密码');
      }

      await authFetch('/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });

      redirectAfterLogin();
    } catch (err) {
      errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Login';
    }
  });

  /* 注册表单 */
  document.getElementById('form-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('reg-error');
    errEl.innerHTML = '';
    const btn = e.target.querySelector('.btn-login');
    btn.disabled = true;
    btn.textContent = 'Registering…';

    try {
      const username     = document.getElementById('reg-username').value.trim();
      const password     = document.getElementById('reg-password').value;
      const display_name = document.getElementById('reg-name').value.trim();
      const department   = document.getElementById('reg-dept').value;

      if (!username || !password || !display_name || !department) {
        throw new Error('所有字段都不能为空');
      }
      if (username.length < 3 || username.length > 20) {
        throw new Error('用户名长度 3-20 个字符');
      }
      if (password.length < 6) {
        throw new Error('密码至少 6 个字符');
      }

      await authFetch('/register', {
        method: 'POST',
        body: JSON.stringify({ username, password, display_name, department })
      });

      redirectAfterLogin();
    } catch (err) {
      errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Register';
    }
  });
}

async function loadDepartments() {
  try {
    const data = await authFetch('/departments');
    const select = document.getElementById('reg-dept');
    if (!select) return;
    data.departments.forEach(dept => {
      const opt = document.createElement('option');
      opt.value = dept;
      opt.textContent = dept;
      select.appendChild(opt);
    });
  } catch {
    /* 静默失败 */
  }
}

function clearErrors() {
  document.querySelectorAll('.form-error').forEach(el => el.innerHTML = '');
}
