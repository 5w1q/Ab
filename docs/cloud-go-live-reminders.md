# Ab 上云提醒清单（保留记录）

用于记录 `Ab` 从本机迁移到云服务器时的关键切换项，避免遗漏。

## 0) 当前状态记录（先不立即上云）

- 当前决策：**暂不立刻部署到云服务器**，先保持本机运行与联调。
- 记录日期：`2026-04-28`
- 下次准备上云时，先执行本清单的 **1)~6)**，不要跳步骤。
- 多项目统一基础设施执行计划见：`docs/unified-infra-optimization-plan.md`

### 到期提醒（下次回来直接看这里）

- 当你说“开始上云”时，先做三件事：
  1. 确认生产密钥已准备完毕（`JWT_SECRET`、`SECURITY_HEALTH_TOKEN`、`TURNSTILE_*`、`SMTP_*`、`DATABASE_URL`、`REDIS_URL`）
  2. 在云环境文件中确认 `ALLOW_PRIVATE_ORIGINS=0`
  3. 按顺序执行：`migrate:pg -> verify:migration -> systemctl restart`

## 1) 数据库连接切换（重点）

- 本机 PostgreSQL（当前）：
  - `DATABASE_URL=postgresql://ab_app:<pwd>@127.0.0.1:5432/ab_prod`
  - `DB_SSL=0`
- 上云 PostgreSQL（目标）：
  - `DATABASE_URL=postgresql://ab_app:<pwd>@<cloud-db-host>:5432/ab_prod`
  - `DB_SSL=1`
  - `DB_SSL_REJECT_UNAUTHORIZED=1`

> 备注：如果云数据库要求自签名证书，再按云厂商文档调整 `rejectUnauthorized`。

## 2) 域名与反代

- 主域名：`sayhi-ab.asia`
- 环境变量保持：
  - `APP_DOMAIN=sayhi-ab.asia`
  - `APP_BASE_URL=https://sayhi-ab.asia`
  - `ALLOWED_ORIGINS=https://sayhi-ab.asia,https://www.sayhi-ab.asia`
  - `TRUST_PROXY=1`
  - `ALLOW_PRIVATE_ORIGINS=0`（上线必须关闭，仅本机/局域网演示时可临时设 `1`）
- Cookie：
  - `COOKIE_DOMAIN=.sayhi-ab.asia`
  - `COOKIE_SECURE=1`
  - `COOKIE_SAMESITE=lax`

### 本机联调与生产切换（避免“登录后回到登录页”）

- 本机联调（`localhost` / 局域网 IP）：
  - `COOKIE_DOMAIN=`（留空）
  - `COOKIE_SECURE=0`
- 生产上云（HTTPS + 域名）：
  - `COOKIE_DOMAIN=.sayhi-ab.asia`
  - `COOKIE_SECURE=1`

## 3) 密钥策略（生产）

- 生产不依赖仓库内 `.env` 明文，使用系统环境变量/`EnvironmentFile`。
- 必填项：
  - `JWT_SECRET`
  - `SECURITY_HEALTH_TOKEN`
  - `TURNSTILE_SITE_KEY`
  - `TURNSTILE_SECRET_KEY`
  - `SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS`
  - `DATABASE_URL`
  - `REDIS_URL`
  - `REDIS_PREFIX`（建议：`ab:risk:`）
- 密钥轮换建议：
  - SMTP 授权码上线前再轮换一次
  - 连接串密码避免复用其他项目

## 4) 部署与运行

- systemd 文档：`docs/systemd-production-deploy.md`
- 服务模板：`deploy/systemd/ab-server.service.example`
- 环境模板：`deploy/systemd/ab-server.env.example`

标准流程：

1. `npm run migrate:pg`
2. `npm run verify:migration`
3. `sudo systemctl restart ab-server`
4. `sudo systemctl status ab-server`

## 5) 失败回退（必须记住）

- 默认回滚最近备份：
  - `npm run rollback:pg`
- 指定备份回滚：
  - `BACKUP_FILE=./backups/pg-backup-YYYYMMDD-HHMMSS.json npm run rollback:pg`

## 6) 上线后验证（最小）

- 登录/注册/验证码/重置密码
- `GET /api/account/summary`
- `GET /api/account/ledger`
- `GET /api/auth/security/health`（带 `x-security-token`）

---

最后更新时间：`2026-04-28`
