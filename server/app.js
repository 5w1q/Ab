const path         = require('path');
const express      = require('express');
const cookieParser = require('cookie-parser');
const authRouter    = require('./auth');
const accountRouter = require('./account');
const { getDb }     = require('./db');

const app  = express();
/* 默认避开本机常见的 3000（如 Open WebUI）；可用环境变量 PORT 覆盖 */
const PORT = process.env.PORT || 3847;

app.use(express.json());
app.use(cookieParser());

/* ── API 路由 ── */
app.use('/api/auth', authRouter);

/* 健康检查（无需登录）：若访问此地址仍返回「API not found」，说明当前进程不是带账户路由的新版服务，请重启 server） */
app.get('/api/account/health', (_req, res) => {
  res.json({ ok: true, service: 'ab-account', hasWalletApi: true });
});

app.use('/api/account', accountRouter);

/* ── 静态文件（项目根目录） ── */
const STATIC_ROOT = path.join(__dirname, '..');
app.use(express.static(STATIC_ROOT));

/* ── SPA 回退：未匹配的路由返回 index.html ── */
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API not found' });
  }
  res.sendFile(path.join(STATIC_ROOT, 'index.html'));
});

/* ── 启动 ── */
async function start() {
  await getDb();
  app.listen(PORT, () => {
    console.log(`Ab 服务器已启动: http://localhost:${PORT}`);
    console.log(`进程 PID: ${process.pid}`);
    console.log(`app.js 目录: ${__dirname}（须为 g:\\Ab\\server，否则加载的不是本仓库代码）`);
    console.log(`当前工作目录 cwd: ${process.cwd()}（在此目录执行 npm start）`);
    console.log(`自检: http://localhost:${PORT}/api/account/health 应返回 ok:true`);
  });
}

start().catch(err => {
  console.error('启动失败:', err);
  process.exit(1);
});
