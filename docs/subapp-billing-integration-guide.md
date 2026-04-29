# Ab 子应用计费对接手册（费用同步到主站）

本手册用于让子应用（如 `app.sayhi-ab.asia`）把真实调用费用同步记入 `Ab` 主站钱包与积分流水。

---

## 1. 目标

- 所有子应用费用统一在 `Ab` 记账。
- 子应用只负责“发起扣费校验”，不自行维护余额。
- 主站账户页可查看统一流水，并支持时间筛选与导出。

---

## 2. 已有接口（Ab 主站）

- `POST /api/account/try-consume`  
  调用前置扣费校验接口（免费次数 / 会员 / 积分）。
- `GET /api/account/summary`  
  主站账户概览（积分、会员、子应用免费次数）。
- `GET /api/account/ledger`  
  主站积分流水（支持 `from/to` 过滤）。
- `GET /api/account/ledger/export`  
  主站积分流水导出 CSV（支持 `from/to` 过滤）。

---

## 3. try-consume 请求规范

请求体：

```json
{
  "app_id": "market-pulse",
  "idempotency_key": "uuid-or-request-id",
  "credits_cost": 10,
  "usage_type": "public_research"
}
```

字段说明：

- `app_id`：子应用标识，需在 `server/apps-registry.js` 注册。
- `idempotency_key`：幂等键，**同一次业务调用必须固定值**（推荐 UUID）。
- `credits_cost`：可选；不传则使用主站该 app 的默认扣费。
- `usage_type`：可选业务场景标识（`public_research` / `private_materials` / `combined`）。

> `market-pulse` 已在主站强制固定为 `10` 积分/次。即便传入其他 `credits_cost`，也会按 `10` 结算，并写入 Ab 积分流水。
> 推荐 `usage_type` 与幂等键一起编码业务类型，便于审计与排障。

---

## 4. 返回语义（必须处理）

`ok=true, allowed=true`：

- `mode=free_trial`：本次走免费次数，不扣积分。
- `mode=credits`：本次已扣积分，返回 `credits_charged` / `credits_balance`。

`ok=true, allowed=false`：

- `reason=need_membership`：免费次数用完，需开通会员。
- `reason=insufficient_credits`：积分不足。

`ok=false` 或 HTTP 500：

- 主站异常，子应用应提示“系统繁忙，请稍后再试”。

---

## 5. 子应用推荐调用顺序

1. 用户发起业务操作（如公有调研 / 私有材料 / 合并使用）。
2. 子应用后端先调 `try-consume`。
3. 若 `allowed=true`，再执行真实业务调用。
4. 若 `allowed=false`，按 `reason` 引导用户充值/开通会员。

> 不建议在前端直连扣费接口；建议由子应用后端调用主站接口。

---

## 6. 幂等键策略（重点）

- 一次真实业务请求，生成一个固定 `idempotency_key`。
- 重试必须复用同一键，避免重复扣费。
- 推荐格式：`<appId>:<usageType>:<uuid>`

---

## 7. 对接示例（Node 后端）

```js
import { randomUUID } from 'crypto';

async function tryConsume({ cookieHeader, appId, usageType }) {
  const idem = `${appId}:${usageType}:${randomUUID()}`;
  const res = await fetch('https://sayhi-ab.asia/api/account/try-consume', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader, // 透传用户会话
    },
    body: JSON.stringify({
      app_id: appId,
      idempotency_key: idem,
      credits_cost: 10,
      usage_type: usageType, // public_research / private_materials / combined
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'try-consume failed');
  return data;
}
```

---

## 8. 新增子应用时要改哪里

在 `server/apps-registry.js` 增加配置：

- `app_id`
- 展示名称
- 默认扣费 `default_credits_cost`

并在子应用调用 `try-consume` 时传对应 `app_id`。

---

## 9. 上线验收最小清单

- [ ] 子应用每次真实调用前都执行 `try-consume`
- [ ] 幂等键可复用，重试不重复扣费
- [ ] `need_membership` / `insufficient_credits` 有前端提示
- [ ] 主站账户页流水可见对应扣费记录
- [ ] `ledger/export` 可导出该子应用账单
