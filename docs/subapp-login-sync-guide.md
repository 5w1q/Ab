# Ab 子应用登录同步手册（Ab 作为主登录）

本手册用于让子应用复用 `Ab` 登录态，避免每个子应用重复登录。

---

## 1. 目标

- `Ab` 作为主登录中心。
- 子应用读取主站会话，识别当前用户。
- 用户在主站退出后，子应用会话同步失效。

---

## 2. 两种对接模式

## 2.1 同主域子域（推荐）

示例：

- 主站：`sayhi-ab.asia`
- 子应用：`app.sayhi-ab.asia`

要求：

- Cookie 域：`.sayhi-ab.asia`
- HTTPS 启用，`COOKIE_SECURE=1`
- 子应用请求主站接口时携带 cookie（`credentials: include` 或后端透传）

## 2.2 非同域（跨站）

- 不能直接共享站点 Cookie。
- 推荐走标准 OIDC（见 `docs/sso-oidc-rollout-guide.md`）。

---

## 3. 子应用登录态校验接口

主站接口：

- `GET /api/auth/me`

子应用启动时调用：

- 返回 200：已登录，得到用户信息。
- 返回 401：未登录，跳转主站登录页。

---

## 4. 登录跳转建议

未登录时跳到：

`https://sayhi-ab.asia/login.html?next=<子应用回跳地址>`

示例：

`https://sayhi-ab.asia/login.html?next=/account.html`

> `next` 仅接受站内安全路径；跨域完整 URL 场景建议使用 OIDC。

---

## 5. 退出登录同步

- 主站退出接口：`POST /api/auth/logout`
- 子应用退出时应调用主站退出接口，然后跳回登录页。
- 已在主站修复多种 Cookie 清理路径（host-only + domain cookie）。

---

## 6. 子应用接入示例（前端）

```js
async function fetchMe() {
  const res = await fetch('https://sayhi-ab.asia/api/auth/me', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (res.status === 401) {
    window.location.href = 'https://sayhi-ab.asia/login.html?next=/';
    return null;
  }
  const data = await res.json();
  return data.user;
}
```

---

## 7. 生产配置建议

- `APP_DOMAIN=sayhi-ab.asia`
- `COOKIE_DOMAIN=.sayhi-ab.asia`
- `COOKIE_SECURE=1`
- `COOKIE_SAMESITE=lax`
- `ALLOW_PRIVATE_ORIGINS=0`

---

## 8. 本机联调注意（常见坑）

本机 `localhost` 访问时不要使用生产 Cookie 域：

- 本机：
  - `COOKIE_DOMAIN=`（留空）
  - `COOKIE_SECURE=0`
- 生产：
  - `COOKIE_DOMAIN=.sayhi-ab.asia`
  - `COOKIE_SECURE=1`

否则会出现“登录后刷新仍回登录页”。

---

## 9. 后续升级路径

当子应用数量增多或出现跨主域场景时，建议升级为 OIDC 标准方案，详细见：

- `docs/sso-oidc-rollout-guide.md`
