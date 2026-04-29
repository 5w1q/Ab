# Ab 多项目统一基础设施优化计划（PostgreSQL + Redis + OSS + Nginx）

本文用于指导以下项目逐步统一到底层基础设施，并提供可持续更新的执行记录。

- `Ab`
- `Nano-banana-PRO-Mid journey`
- `textloading`
- `video-downloader`
- `Excel Natural Language File Processing`
- `MarketPulse AI`

---

## 1. 目标与约束

### 1.1 目标

- 统一数据库：所有项目共用 1 套 PostgreSQL（按项目分库）。
- 统一缓存与队列：所有项目共用 1 套 Redis（按 DB index + key 前缀隔离）。
- 统一对象存储：所有项目共用阿里云 OSS（按 bucket 隔离）。
- 统一网关：所有前端静态资源与后端反代统一走 Nginx。
- 后端保留多服务，但默认降并发参数，优先稳定与成本可控。

### 1.2 成本约束

- 优先采用单机方案起步，按监控数据扩容。
- 当前最低建议规格：`8 vCPU / 16 GiB`。
- 不建议全量项目长期运行在 `4 vCPU / 16 GiB`。

---

## 2. 统一资源映射

### 2.1 PostgreSQL 分库建议

- `ab_core`
- `nano_genimg`
- `textloading_app`
- `marketpulse_app`
- `excel_nlp`
- `video_app`（若启用下载任务审计/历史记录）

### 2.2 Redis 隔离建议

- DB `0` + 前缀 `ab:`
- DB `1` + 前缀 `nano:`
- DB `2` + 前缀 `tl:`
- DB `3` + 前缀 `mp:`
- DB `4` + 前缀 `excel:`
- DB `5` + 前缀 `vd:`

### 2.3 OSS bucket 建议

- `ab-prod-assets`
- `nano-prod-files`
- `marketpulse-prod-files`
- `excel-prod-files`
- `video-prod-files`

---

## 3. 并发基线（第一阶段）

以下参数用于上线初期控制资源占用，避免单机被并发打满。稳定后再按监控逐步上调。

- Uvicorn（各项目 API）：`workers=2`
- Nano Celery：`concurrency=2`
- textloading ARQ：`WORKER_MAX_JOBS=2`
- MarketPulse ARQ：`WORKER_MAX_JOBS=2`
- Excel 任务 worker（若启用）：`2`
- PostgreSQL 连接池（每服务）：`pool_size=5`，`max_overflow=5`

---

## 4. 项目接入清单（统一改造）

### 4.1 Ab

- PostgreSQL：改用统一库 `ab_core`
- Redis：改用 DB `0`，前缀 `ab:`
- OSS：接入 `ab-prod-assets`（如涉及导出/附件）
- Nginx：统一域名入口与 API 反代

### 4.2 Nano-banana-PRO-Mid journey

- PostgreSQL：`nano_genimg`
- Redis：DB `1`，前缀 `nano:`
- OSS：`nano-prod-files`（替换本地 MinIO 生产依赖）
- 降并发：Celery `8 -> 2`

### 4.3 textloading

- PostgreSQL：`textloading_app`
- Redis：DB `2`，前缀 `tl:`
- OSS：按需（导出/归档时接入）
- 降并发：`WORKER_MAX_JOBS=2`

### 4.4 video-downloader

- PostgreSQL：`video_app`（按需启用）
- Redis：DB `5`，前缀 `vd:`
- OSS：`video-prod-files`（下载产物归档）
- Nginx：统一域名反代，不直接暴露内部端口

### 4.5 Excel NLP

- PostgreSQL：`excel_nlp`
- Redis：DB `4`，前缀 `excel:`
- OSS：`excel-prod-files`（上传文件与导出结果）
- 任务重型接口改异步 worker，避免阻塞 API

### 4.6 MarketPulse AI

- PostgreSQL：`marketpulse_app`
- Redis：DB `3`，前缀 `mp:`
- OSS：`marketpulse-prod-files`
- 保留 Qdrant 独立服务，避免与主库争资源
- 降并发：`WORKER_MAX_JOBS=2`

---

## 5. 执行计划（阶段化）

## P0：准备阶段（必须完成）

- [ ] 建立统一命名规范（DB、Redis、OSS、域名、端口）
- [ ] 在云侧创建 PostgreSQL / Redis / OSS 基础资源
- [ ] 创建 Nginx 统一网关基础配置（含 HTTPS）
- [ ] 建立监控基线（CPU、内存、连接数、队列长度、磁盘）

## P1：核心迁移（先 Ab + textloading）

- [ ] `Ab` 切换到统一 PostgreSQL 与 Redis
- [ ] `textloading` 切换到统一 PostgreSQL 与 Redis
- [ ] 账务、登录、关键接口回归测试
- [ ] 记录性能基线（迁移前后）

## P2：批量迁移（Nano + MarketPulse + Excel + video）

- [ ] `Nano` 切换 PG/Redis/OSS 并降 Celery 并发
- [ ] `MarketPulse` 切换 PG/Redis/OSS 并验证 Qdrant 协作
- [ ] `Excel NLP` 切换 PG/Redis/OSS 并异步化重任务
- [ ] `video-downloader` 切换 Redis/OSS（PG按需）

## P3：稳定与优化

- [ ] 根据监控调整 worker 与连接池
- [ ] 完成备份与恢复演练（PostgreSQL + OSS）
- [ ] 压测并形成扩容阈值（何时升配/拆分）

---

## 6. 记录规范（每完成一项必须写）

每完成一项任务，必须补一条记录，格式如下：

- 日期：`YYYY-MM-DD HH:mm`
- 执行人：
- 项目：
- 任务：
- 变更内容：
- 验证结果：
- 风险与回滚点：
- 证据：日志路径 / 截图 / commit id

---

## 7. 执行记录（持续追加）

- `2026-04-30 00:10`
  - 执行人：AI 协作
  - 项目：全局
  - 任务：创建统一基础设施优化计划文档
  - 变更内容：明确 PG/Redis/OSS/Nginx 统一方案、并发基线、阶段任务与记录规范
  - 验证结果：文档已创建
  - 风险与回滚点：仅文档变更，无运行风险
  - 证据：`docs/unified-infra-optimization-plan.md`

