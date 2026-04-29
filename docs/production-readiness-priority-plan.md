# Ab 生产上线优先级执行文档

## 1. 目标

本文件用于把 `Ab` 从当前开发态推进到可长期稳定运行的生产态，采用 `P0 -> P1 -> P2` 分级执行，确保先解决高风险项，再做性能与可观测性增强。

当前生产目标：

- 主域名：`sayhi-ab.asia`
- 生产数据库：`PostgreSQL`

执行原则：

1. 先“安全与可用”，后“体验与扩展”。
2. 每项都必须有验收标准。
3. 所有变更可回滚、可观测。

---

## 2. 当前状态（已具备）

- 已有登录鉴权、JWT、Cookie 会话。
- 已有验证码、OTP、基础限流、重置密码。
- 已有账户余额/流水接口和健康检查接口。
- 前端可运行，后端已可独立启动。

主要风险（需上线前处理）：

- 存在调试埋点残留（不应出现在生产流量路径）。
- 核心密钥有默认回退值，存在弱配置风险。
- 限流/验证码等状态基于进程内内存，多实例不一致。
- 数据层为 `sql.js + 文件落盘`，并发和可靠性不足。

---

## 3. P0（上线前必须完成）

## 3.1 安全与配置

- 移除所有调试埋点与调试端点调用。
- 强制要求以下环境变量必填，缺失即启动失败：
  - `JWT_SECRET`
  - `SECURITY_HEALTH_TOKEN`
  - `SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS`
- 生产域名配置固定为：
  - `APP_DOMAIN=sayhi-ab.asia`
  - `APP_BASE_URL=https://sayhi-ab.asia`
  - `ALLOWED_ORIGINS=https://sayhi-ab.asia,https://www.sayhi-ab.asia`
  - `TRUST_PROXY=1`
  - `ALLOW_PRIVATE_ORIGINS=0`（上线必须关闭）
- 生产强制 Cookie 安全参数：
  - `COOKIE_SECURE=1`
  - `sameSite` 策略按部署域名验证
  - 如走反向代理，正确设置 `trust proxy`

验收标准：

- 启动时缺少关键变量会直接报错退出。
- 登录后 Cookie 带 `Secure` 且会话行为正常。
- 服务日志中无任何调试会话上报请求。

## 3.2 稳定性底座

- 将以下“内存态”能力迁移到 Redis：
  - IP 限流计数器
  - 滑块验证码挑战与 token
  - OTP 发送节流辅助状态
- 统一 TTL 策略，保证多实例一致。

验收标准：

- 启动两实例时，限流命中、验证码校验结果保持一致。
- 单实例重启不会造成关键风控状态异常。

## 3.3 数据可靠性

- 从 `sql.js` 迁移到生产数据库（推荐 PostgreSQL/MySQL）。
- 本项目生产数据库定为 PostgreSQL：
  - `DATABASE_URL=postgresql://<user>:<password>@<host>:5432/<db>`
  - `DB_SSL=1`
- 推荐隔离方案（避免影响旧项目）：
  - 新建数据库：`ab_prod`
  - 新建用户：`ab_app`
  - 仅授权 `ab_app` 访问 `ab_prod`
  - 旧项目继续使用原库（如 `genimg`）不变
- 初始化命令（本机 PostgreSQL）：
  - `psql -U postgres -d postgres -f server/scripts/init-ab-prod.sql`
- 首次迁移执行：
  - `cd server`
  - `npm run migrate:pg`
- 迁移前后核对（行数 + 抽样）：
  - `npm run verify:migration`
- 回滚方案（一键）：
  - 默认回滚到最近一次备份：`npm run rollback:pg`
  - 指定备份文件回滚：
    - `BACKUP_FILE=./backups/pg-backup-YYYYMMDD-HHMMSS.json npm run rollback:pg`
- 完成最小迁移：
  - 用户、钱包、流水、免费次数、幂等记录、验证码表
  - 必要索引与唯一约束
- 增加自动备份与恢复演练脚本。

验收标准：

- 并发压测下无明显写冲突与数据丢失。
- 备份可恢复到可用状态（演练通过）。

---

## 4. P1（上线后一周内）

## 4.1 网关与服务强化

- 增加中间件：
  - `helmet`
  - `compression`
  - 受控 `cors` 白名单
- 增加统一错误处理中间件（4xx/5xx 响应结构统一）。
- 增加请求日志：`requestId`、用户标识、路径、耗时、状态码。

验收标准：

- 安全响应头完整。
- 错误响应格式统一，便于前端和告警系统消费。

## 4.2 发布与运维

- 引入进程守护（`pm2` 或 `systemd`）。
- 增加优雅停机（`SIGTERM`）和健康探针。
- 增加部署脚本与最小回滚脚本。

验收标准：

- 发布过程无长时间不可用窗口。
- 回滚可在 5 分钟内完成并恢复服务。

## 4.3 前端资源发布规范

- 从手工 `?v=` 版本切换到构建产物 hash（长期方案）。
- 至少保证每次发版静态资源不可被旧缓存污染。

验收标准：

- 新版本发布后不会出现“代码已改但页面仍旧”的缓存问题。

---

## 5. P2（持续优化）

- 监控告警体系：
  - 接口错误率、P95/P99 延迟
  - SMTP 成功率与失败原因
  - OTP 成功率、限流命中率
  - 积分扣减失败率、幂等重放比例
- 账本审计任务（每日校验钱包余额与流水一致性）。
- 安全增强：
  - 管理接口最小权限控制
  - 审计日志留存策略
  - 异常登录/高频请求行为告警

---

## 6. 推荐上线顺序（可执行）

1. 建立 `staging` 环境（同生产架构，不同数据）。
2. 完成 P0 并全量回归：
   - 登录/注册/验证码/重置密码
   - 账户汇总/流水/扣费
3. 小流量灰度（10% -> 30% -> 100%）。
4. 灰度期间重点观测：
   - 5xx、429、验证码通过率、SMTP 成功率
5. 全量后执行 P1。

---

## 7. 最小验收清单（Go-Live Checklist）

- [ ] 所有关键密钥来自环境变量，仓库无明文密钥
- [ ] 调试埋点已清理
- [ ] 限流/验证码状态已脱离进程内存
- [ ] 数据库迁移完成并做过恢复演练
- [ ] 已执行迁移核对脚本（行数 + 抽样均通过）
- [ ] 已演练一键回滚（latest + 指定文件）
- [ ] HTTPS + Secure Cookie 验证通过
- [ ] Cookie 配置已按环境切换（本机：`COOKIE_SECURE=0`，生产：`COOKIE_SECURE=1`）
- [ ] 健康检查、日志、告警可用
- [ ] 灰度和回滚预案已演练
- [ ] `ALLOW_PRIVATE_ORIGINS` 已设为 `0`（禁止内网来源绕过）

---

## 8. 变更记录

- `2026-04-28`：首版生产优先级执行文档（P0/P1/P2）。
- `2026-04-28`：补充生产目标参数
  - 域名：`sayhi-ab.asia`
  - 数据库：`PostgreSQL`
- `2026-04-28`：新增 `systemd` 生产部署文档
  - 见：`docs/systemd-production-deploy.md`
- `2026-04-28`：新增上云切换提醒清单
  - 见：`docs/cloud-go-live-reminders.md`
- `2026-04-28`：新增子应用对接文档
  - 计费同步：`docs/subapp-billing-integration-guide.md`
  - 登录同步：`docs/subapp-login-sync-guide.md`
