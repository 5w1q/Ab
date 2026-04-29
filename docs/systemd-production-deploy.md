# Ab 生产部署（systemd）

本文用于将 `Ab` 以 Linux `systemd` 服务方式运行，且生产环境仅从系统环境变量读取密钥，不依赖仓库内 `.env`。

## 1. 目录约定

- 项目目录：`/opt/ab`
- 服务工作目录：`/opt/ab/server`
- systemd 服务文件：`/etc/systemd/system/ab-server.service`
- 环境变量文件：`/etc/ab/ab-server.env`

## 2. 准备文件

从仓库复制模板：

- `deploy/systemd/ab-server.service.example`
- `deploy/systemd/ab-server.env.example`

## 3. 安装服务文件

1. 复制服务文件：
   - `sudo cp deploy/systemd/ab-server.service.example /etc/systemd/system/ab-server.service`
2. 创建环境变量目录：
   - `sudo mkdir -p /etc/ab`
3. 复制环境变量模板：
   - `sudo cp deploy/systemd/ab-server.env.example /etc/ab/ab-server.env`
4. 编辑环境变量（填入真实密钥）：
   - `sudo nano /etc/ab/ab-server.env`

## 4. 必填项（上线前）

必须替换：

- `JWT_SECRET`
- `SECURITY_HEALTH_TOKEN`
- `SMTP_USER`
- `SMTP_PASS`
- `DATABASE_URL`

## 5. 启动与自启动

```bash
sudo systemctl daemon-reload
sudo systemctl enable ab-server
sudo systemctl start ab-server
sudo systemctl status ab-server
```

查看实时日志：

```bash
sudo journalctl -u ab-server -f
```

## 6. PostgreSQL 迁移流程（首次）

在服务目录执行：

```bash
cd /opt/ab/server
npm run migrate:pg
npm run verify:migration
```

若迁移失败需要回退：

```bash
npm run rollback:pg
```

## 7. 发布更新流程

```bash
cd /opt/ab
git pull
cd server
npm ci --omit=dev
sudo systemctl restart ab-server
sudo systemctl status ab-server
```

## 8. 重要说明

- 生产环境设置 `NODE_ENV=production` 后，服务默认不会读取 `server/.env`。
- Cookie 切换规则：
  - 本机联调：`COOKIE_DOMAIN=` + `COOKIE_SECURE=0`
  - 生产上云：`COOKIE_DOMAIN=.sayhi-ab.asia` + `COOKIE_SECURE=1`
- 请确保 `/etc/ab/ab-server.env` 权限最小化（建议 `600`）：

```bash
sudo chmod 600 /etc/ab/ab-server.env
sudo chown root:root /etc/ab/ab-server.env
```

- 域名 `sayhi-ab.asia` 建议由 Nginx/Caddy 做 HTTPS 反代到 `127.0.0.1:3847`。
