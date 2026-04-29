/**
 * Ab · 前端认证逻辑
 * login.html 和 index.html 共用此文件
 */

const AUTH_API = '/api/auth';

/** 与 server/auth.js ALLOWED_OTP_EMAIL_SUFFIXES 保持一致 */
const ALLOWED_REG_EMAIL_SUFFIXES = ['@qq.com', '@163.com', '@139.com', '@gmail.com'];

function isAllowedRegEmailDomain(emailRaw) {
  const t = String(emailRaw).trim().toLowerCase();
  if (!t || !t.includes('@')) return false;
  return ALLOWED_REG_EMAIL_SUFFIXES.some(d => t.endsWith(d));
}

function passwordContainsEmoji(s) {
  return typeof s === 'string' && /\p{Extended_Pictographic}/u.test(s);
}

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
      cache: 'no-store',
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
if (document.getElementById('form-login-password')) {
  initLoginPage();
}

const SEND_CODE_COOLDOWN_SEC = 60;

async function fetchCaptchaChallenge() {
  const data = await authFetch('/captcha');
  if (!data || data.type !== 'turnstile' || !data.siteKey) {
    throw new Error('验证码加载失败，请稍后重试');
  }
  return data;
}

function createCaptchaModalController() {
  const modal = document.getElementById('human-captcha-modal');
  const statusEl = document.getElementById('human-captcha-status');
  const widgetEl = document.getElementById('human-captcha-widget');
  const eEl = document.getElementById('human-captcha-error');
  const btnRefresh = document.getElementById('human-captcha-refresh');
  const btnCancel = document.getElementById('human-captcha-cancel');
  const btnConfirm = document.getElementById('human-captcha-confirm');

  if (
    !modal || !statusEl || !widgetEl || !eEl || !btnRefresh || !btnCancel || !btnConfirm
  ) {
    return {
      async requestCaptcha() {
        throw new Error('人机验证组件未加载');
      },
    };
  }

  let isOpen = false;
  let pendingResolve = null;
  let pendingReject = null;
  let keydownHandler = null;
  let providerToken = '';
  let captchaId = '';
  let widgetId = null;
  let siteKey = '';

  function close() {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    isOpen = false;
    dragging = false;
    if (keydownHandler) {
      document.removeEventListener('keydown', keydownHandler);
      keydownHandler = null;
    }
  }

  function markIdle() {
    providerToken = '';
    statusEl.textContent = '请完成人机验证';
    btnConfirm.textContent = '请先完成人机验证';
    btnConfirm.disabled = true;
  }

  function markSuccess() {
    statusEl.textContent = '验证通过';
    btnConfirm.textContent = '验证并发送';
    btnConfirm.disabled = false;
  }

  function clearWidget() {
    if (window.turnstile && widgetId != null) {
      try {
        window.turnstile.remove(widgetId);
      } catch (_) {
        // ignore
      }
    }
    widgetId = null;
    widgetEl.innerHTML = '';
  }

  async function ensureTurnstileLoaded() {
    for (let i = 0; i < 20; i += 1) {
      if (window.turnstile && typeof window.turnstile.render === 'function') return true;
      await new Promise((r) => setTimeout(r, 150));
    }
    return false;
  }

  async function renderTurnstileWidget() {
    clearWidget();
    providerToken = '';
    if (!(await ensureTurnstileLoaded())) {
      throw new Error('验证码组件加载失败，请稍后重试');
    }
    widgetId = window.turnstile.render(widgetEl, {
      sitekey: siteKey,
      callback(token) {
        providerToken = String(token || '').trim();
        eEl.innerHTML = '';
        markSuccess();
      },
      'expired-callback'() {
        providerToken = '';
        eEl.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i>验证码已过期，请点击刷新';
        markIdle();
      },
      'error-callback'() {
        providerToken = '';
        eEl.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i>验证失败，请点击刷新';
        markIdle();
      },
    });
  }

  async function refreshChallenge() {
    btnRefresh.disabled = true;
    btnConfirm.disabled = true;
    eEl.innerHTML = '';
    statusEl.textContent = '加载中...';
    try {
      const d = await fetchCaptchaChallenge();
      if (d.type !== 'turnstile' || !d.siteKey) {
        throw new Error('验证码配置错误，请联系管理员');
      }
      siteKey = d.siteKey;
      await renderTurnstileWidget();
      markIdle();
    } catch {
      statusEl.textContent = '加载失败，请重试';
      eEl.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i>验证码加载失败，请重试';
    } finally {
      btnRefresh.disabled = false;
      if (!providerToken) btnConfirm.disabled = true;
    }
  }

  function rejectPending(reason) {
    if (pendingReject) pendingReject(reason);
    pendingResolve = null;
    pendingReject = null;
  }

  function resolvePending(payload) {
    if (pendingResolve) pendingResolve(payload);
    pendingResolve = null;
    pendingReject = null;
  }

  btnRefresh.addEventListener('click', () => {
    refreshChallenge();
  });

  btnCancel.addEventListener('click', () => {
    if (!isOpen) return;
    close();
    rejectPending(new Error('已取消人机验证'));
  });

  btnConfirm.addEventListener('click', () => {
    if (!isOpen) return;
    if (!providerToken) {
      eEl.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i>请先完成人机验证';
      return;
    }
    btnConfirm.disabled = true;
    btnRefresh.disabled = true;
    authFetch('/captcha/verify', {
      method: 'POST',
      body: JSON.stringify({ captchaToken: providerToken }),
    }).then((verify) => {
      captchaId = String(verify.captchaId || '');
      const token = String(verify.captchaToken || '');
      if (!captchaId || !token) {
        throw new Error('验证码验证失败，请重试');
      }
      close();
      resolvePending({ captchaId, captchaToken: token });
    }).catch((err) => {
      providerToken = '';
      eEl.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message || '验证失败，请重试'}`;
      markIdle();
    }).finally(() => {
      btnRefresh.disabled = false;
      if (isOpen) btnConfirm.disabled = !providerToken;
    });
  });

  modal.addEventListener('click', e => {
    if (!isOpen) return;
    const target = e.target;
    if (target instanceof HTMLElement && target.dataset.captchaClose === '1') {
      close();
      rejectPending(new Error('已取消人机验证'));
    }
  });

  return {
    async requestCaptcha() {
      if (isOpen) throw new Error('请先完成当前人机验证');
      isOpen = true;
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      eEl.innerHTML = '';
      markIdle();

      keydownHandler = e => {
        if (e.key === 'Escape' && isOpen) {
          close();
          rejectPending(new Error('已取消人机验证'));
        }
      };
      document.addEventListener('keydown', keydownHandler);
      await refreshChallenge();

      return new Promise((resolve, reject) => {
        pendingResolve = resolve;
        pendingReject = reject;
      });
    },
  };
}

function wireSendCode(btn, getEmail, purpose, errEl, requestCaptcha) {
  let interval = null;
  let remain = 0;
  const label = btn.textContent;

  function tick() {
    if (remain <= 0) {
      btn.disabled = false;
      btn.textContent = label;
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
      return;
    }
    btn.textContent = `${remain}s`;
    remain -= 1;
  }

  btn.addEventListener('click', async () => {
    const email = getEmail().trim();
    if (!email) {
      errEl.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i>请先填写邮箱';
      return;
    }
    if (purpose === 'login' || purpose === 'register' || purpose === 'reset_password') {
      if (!isAllowedRegEmailDomain(email)) {
        errEl.innerHTML =
          '<i class="fa-solid fa-circle-exclamation"></i>请使用 QQ、163、139 或 Gmail 邮箱';
        return;
      }
    }
    let cap;
    try {
      cap = await requestCaptcha();
    } catch (err) {
      if (err?.message && err.message !== '已取消人机验证') {
        errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
      }
      return;
    }
    errEl.innerHTML = '';
    btn.disabled = true;
    try {
      await authFetch('/send-code', {
        method: 'POST',
        body: JSON.stringify({
          email,
          purpose,
          captchaId: cap.captchaId,
          captchaToken: String(cap.captchaToken || '').trim(),
        }),
      });
      remain = SEND_CODE_COOLDOWN_SEC;
      tick();
      interval = setInterval(tick, 1000);
    } catch (err) {
      btn.disabled = false;
      errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
    }
  });
}

function initLoginPage() {
  fetchCurrentUser().then(user => {
    if (user) redirectAfterLogin();
  });

  const captchaModal = createCaptchaModalController();

  function showPanel(id) {
    document.querySelectorAll('.auth-panel').forEach(p => p.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    clearErrors();
  }

  function setLoginMode(mode) {
    const pwForm = document.getElementById('form-login-password');
    const otpForm = document.getElementById('form-login-otp');
    const tPw = document.getElementById('tab-login-password');
    const tOtp = document.getElementById('tab-login-otp');
    if (!pwForm || !otpForm || !tPw || !tOtp) return;

    if (mode === 'password') {
      pwForm.style.display = '';
      otpForm.style.display = 'none';
      tPw.classList.add('active');
      tOtp.classList.remove('active');
      tPw.setAttribute('aria-selected', 'true');
      tOtp.setAttribute('aria-selected', 'false');
      const eOtp = document.getElementById('login-email-otp-prefix');
      const ePw = document.getElementById('login-email-pw-prefix');
      if (eOtp && ePw && eOtp.value && !ePw.value) ePw.value = eOtp.value;
    } else {
      pwForm.style.display = 'none';
      otpForm.style.display = '';
      tOtp.classList.add('active');
      tPw.classList.remove('active');
      tOtp.setAttribute('aria-selected', 'true');
      tPw.setAttribute('aria-selected', 'false');
      const eOtp = document.getElementById('login-email-otp-prefix');
      const ePw = document.getElementById('login-email-pw-prefix');
      if (eOtp && ePw && ePw.value && !eOtp.value) eOtp.value = ePw.value;
    }
    const epw = document.getElementById('login-error-pw');
    const eotp = document.getElementById('login-error-otp');
    if (epw) epw.innerHTML = '';
    if (eotp) eotp.innerHTML = '';
  }

  const goReg = document.getElementById('go-register');
  const goLog = document.getElementById('go-login');
  const goForgot = document.getElementById('go-forgot');
  const goLoginFromReset = document.getElementById('go-login-from-reset');
  if (goReg) goReg.addEventListener('click', () => showPanel('panel-register'));
  if (goLog) {
    goLog.addEventListener('click', () => {
      showPanel('panel-login');
      setLoginMode('password');
    });
  }
  if (goForgot) {
    goForgot.addEventListener('click', () => showPanel('panel-reset-password'));
  }
  if (goLoginFromReset) {
    goLoginFromReset.addEventListener('click', () => {
      showPanel('panel-login');
      setLoginMode('password');
    });
  }

  document.getElementById('tab-login-password')?.addEventListener('click', () =>
    setLoginMode('password')
  );
  document.getElementById('tab-login-otp')?.addEventListener('click', () =>
    setLoginMode('otp')
  );

  const loginErrOtp = document.getElementById('login-error-otp');
  const regErr = document.getElementById('reg-error');
  const resetErr = document.getElementById('reset-error');

  // Sync domain select when user types @ in password login
  const pwPrefix = document.getElementById('login-email-pw-prefix');
  const pwDomain = document.getElementById('login-email-pw-domain');
  if (pwPrefix && pwDomain) {
    pwPrefix.addEventListener('input', () => {
      if (pwPrefix.value.includes('@')) {
        const at = pwPrefix.value.indexOf('@');
        const currentDomain = pwPrefix.value.substring(at).toLowerCase();
        const option = Array.from(pwDomain.options).find(opt => opt.value.toLowerCase() === currentDomain);
        if (option) pwDomain.value = option.value;
      }
    });
  }

  // Same for OTP login
  const otpPrefix = document.getElementById('login-email-otp-prefix');
  const otpDomain = document.getElementById('login-email-otp-domain');
  if (otpPrefix && otpDomain) {
    otpPrefix.addEventListener('input', () => {
      if (otpPrefix.value.includes('@')) {
        const at = otpPrefix.value.indexOf('@');
        const currentDomain = otpPrefix.value.substring(at).toLowerCase();
        const option = Array.from(otpDomain.options).find(opt => opt.value.toLowerCase() === currentDomain);
        if (option) otpDomain.value = option.value;
      }
    });
  }

  const resetPrefix = document.getElementById('reset-email-prefix');
  const resetDomain = document.getElementById('reset-email-domain');
  if (resetPrefix && resetDomain) {
    resetPrefix.addEventListener('input', () => {
      if (resetPrefix.value.includes('@')) {
        const at = resetPrefix.value.indexOf('@');
        const currentDomain = resetPrefix.value.substring(at).toLowerCase();
        const option = Array.from(resetDomain.options).find(
          opt => opt.value.toLowerCase() === currentDomain
        );
        if (option) resetDomain.value = option.value;
      }
    });
  }

  function getFullLoginOtpEmail() {
    const prefix = (document.getElementById('login-email-otp-prefix')?.value || '').trim();
    const domain = document.getElementById('login-email-otp-domain')?.value || '@qq.com';
    if (!prefix) return '';
    return prefix + domain;
  }

  function getFullResetEmail() {
    const prefix = (document.getElementById('reset-email-prefix')?.value || '').trim();
    const domain = document.getElementById('reset-email-domain')?.value || '@qq.com';
    if (!prefix) return '';
    return prefix + domain;
  }

  wireSendCode(
    document.getElementById('login-send-code'),
    () => getFullLoginOtpEmail(),
    'login',
    loginErrOtp,
    () => captchaModal.requestCaptcha()
  );
  const prefixInput = document.getElementById('reg-email-prefix');
  const domainSelect = document.getElementById('reg-email-domain');

  function getFullRegEmail() {
    if (!prefixInput || !domainSelect) return '';
    const prefix = (prefixInput.value || '').trim();
    const domain = domainSelect.value || '@qq.com';
    if (!prefix) return '';
    return prefix + domain;
  }

  if (prefixInput && domainSelect) {
    // No default "user" placeholder - start empty, user types directly
    domainSelect.addEventListener('change', () => {
      prefixInput.focus();
    });

  }

  wireSendCode(
    document.getElementById('reg-send-code'),
    () => getFullRegEmail(),
    'register',
    regErr,
    () => captchaModal.requestCaptcha()
  );
  wireSendCode(
    document.getElementById('reset-send-code'),
    () => getFullResetEmail(),
    'reset_password',
    resetErr,
    () => captchaModal.requestCaptcha()
  );

  document.getElementById('form-login-password').addEventListener('submit', async e => {
    e.preventDefault();
    const loginErrPw = document.getElementById('login-error-pw');
    loginErrPw.innerHTML = '';
    const btn = e.target.querySelector('.btn-login');
    btn.disabled = true;
    btn.textContent = '登录中…';

    try {
      const prefix = document.getElementById('login-email-pw-prefix').value.trim();
      const domain = document.getElementById('login-email-pw-domain').value;
      const email = prefix + domain;
      const password = document.getElementById('login-password').value;

      if (!prefix || !password) {
        throw new Error('请填写邮箱和密码');
      }
      if (!isAllowedRegEmailDomain(email)) {
        throw new Error('请使用 QQ、163、139 或 Gmail 邮箱');
      }

      await authFetch('/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      redirectAfterLogin();
    } catch (err) {
      loginErrPw.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = '登录';
    }
  });

  document.getElementById('form-login-otp').addEventListener('submit', async e => {
    e.preventDefault();
    loginErrOtp.innerHTML = '';
    const btn = e.target.querySelector('.btn-login');
    btn.disabled = true;
    btn.textContent = '登录中…';

    try {
      const prefix = document.getElementById('login-email-otp-prefix').value.trim();
      const domain = document.getElementById('login-email-otp-domain').value;
      const email = prefix + domain;
      const code = document.getElementById('login-code').value.trim();

      if (!prefix || !code) {
        throw new Error('请填写邮箱和验证码');
      }
      if (!isAllowedRegEmailDomain(email)) {
        throw new Error('请使用 QQ、163、139 或 Gmail 邮箱');
      }
      if (code.length !== 6 || !/^\d+$/.test(code)) {
        throw new Error('请输入 6 位数字验证码');
      }

      await authFetch('/login-otp', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      });

      redirectAfterLogin();
    } catch (err) {
      loginErrOtp.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = '登录';
    }
  });

  document.getElementById('form-register').addEventListener('submit', async e => {
    e.preventDefault();
    regErr.innerHTML = '';
    const btn = e.target.querySelector('.btn-login');
    btn.disabled = true;
    btn.textContent = '注册中…';

    try {
      const fullEmail = getFullRegEmail();
      const display_name = document.getElementById('reg-display-name').value.trim();
      const code = document.getElementById('reg-code').value.trim();
      const password = document.getElementById('reg-password').value;
      const password2 = document.getElementById('reg-password2').value;
      if (!fullEmail || !code) {
        throw new Error('请填写邮箱与验证码');
      }
      if (!isAllowedRegEmailDomain(fullEmail)) {
        throw new Error('请使用 QQ、163、139 或 Gmail 邮箱');
      }
      if (!display_name) {
        throw new Error('请填写用户名称');
      }
      if (display_name.length > 40) {
        throw new Error('用户名称请控制在 40 字以内');
      }
      if (!password || password.trim().length === 0) {
        throw new Error('密码不能为空');
      }
      if (passwordContainsEmoji(password)) {
        throw new Error('密码不能包含表情符号');
      }
      if (password !== password2) {
        throw new Error('两次输入的密码不一致');
      }
      if (code.length !== 6 || !/^\d+$/.test(code)) {
        throw new Error('请输入 6 位数字验证码');
      }

      await authFetch('/register', {
        method: 'POST',
        body: JSON.stringify({
          email: fullEmail,
          code,
          password,
          display_name,
        }),
      });

      redirectAfterLogin();
    } catch (err) {
      regErr.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = '注册';
    }
  });

  document.getElementById('form-reset-password').addEventListener('submit', async e => {
    e.preventDefault();
    resetErr.innerHTML = '';
    const btn = e.target.querySelector('.btn-login');
    btn.disabled = true;
    btn.textContent = '重置中…';

    try {
      const email = getFullResetEmail();
      const code = document.getElementById('reset-code').value.trim();
      const password = document.getElementById('reset-password').value;
      const password2 = document.getElementById('reset-password2').value;
      if (!email || !code || !password || !password2) {
        throw new Error('请完整填写邮箱、验证码与新密码');
      }
      if (!isAllowedRegEmailDomain(email)) {
        throw new Error('请使用 QQ、163、139 或 Gmail 邮箱');
      }
      if (passwordContainsEmoji(password)) {
        throw new Error('密码不能包含表情符号');
      }
      if (password !== password2) {
        throw new Error('两次输入的密码不一致');
      }
      if (code.length !== 6 || !/^\d+$/.test(code)) {
        throw new Error('请输入 6 位数字验证码');
      }

      await authFetch('/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code, password }),
      });

      showPanel('panel-login');
      setLoginMode('password');
      const loginErrPw = document.getElementById('login-error-pw');
      if (loginErrPw) {
        loginErrPw.innerHTML = '<i class="fa-solid fa-circle-check"></i>密码已重置，请使用新密码登录';
      }
      document.getElementById('login-password').value = '';
    } catch (err) {
      resetErr.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i>${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = '重置密码';
    }
  });
}

function clearErrors() {
  document.querySelectorAll('.form-error').forEach(el => el.innerHTML = '');
}
