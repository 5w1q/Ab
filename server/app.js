const path = require('path');
const envFile = path.join(__dirname, '.env');
const allowDotenvInProd =
  process.env.ALLOW_DOTENV_IN_PROD === '1' ||
  process.env.ALLOW_DOTENV_IN_PROD === 'true';
if (process.env.NODE_ENV !== 'production' || allowDotenvInProd) {
  require('dotenv').config({ path: envFile });
}

const compression = require('compression');
const cors = require('cors');
const express      = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const authRouter    = require('./auth');
const accountRouter = require('./account');
const { getDb }     = require('./db');
const { getRuntimeConfig, validateEnv } = require('./env-config');

const app  = express();
/* 默认避开本机常见的 3000（如 Open WebUI）；可用环境变量 PORT 覆盖 */
const PORT = process.env.PORT || 3847;
const runtime = getRuntimeConfig();
let server = null;

validateEnv();

app.set('trust proxy', runtime.trustProxy);

function isPrivateNetworkOrigin(origin) {
  try {
    const u = new URL(origin);
    const h = (u.hostname || '').toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    return false;
  } catch {
    return false;
  }
}

const allowPrivateOrigins =
  !runtime.isProd &&
  process.env.ALLOW_PRIVATE_ORIGINS !== '0' &&
  process.env.ALLOW_PRIVATE_ORIGINS !== 'false';

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));
app.use(compression());
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);
    if (runtime.allowedOrigins.includes(origin)) return cb(null, true);
    if (allowPrivateOrigins && isPrivateNetworkOrigin(origin)) return cb(null, true);
    return cb(new Error('CORS blocked'));
  },
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());

app.use((err, _req, res, next) => {
  if (!err) return next();
  if (String(err.message || '').includes('CORS blocked')) {
    return res.status(403).json({ error: 'CORS forbidden' });
  }
  return next(err);
});

/* ── API 路由 ── */
app.use('/api/auth', authRouter);

/* 健康检查（无需登录）：若访问此地址仍返回「API not found」，说明当前进程不是带账户路由的新版服务，请重启 server） */
app.get('/api/account/health', (_req, res) => {
  res.json({ ok: true, service: 'ab-account', hasWalletApi: true });
});

app.use('/api/account', accountRouter);

/* ── 静态文件（白名单目录） ── */
const STATIC_ROOT = path.join(__dirname, '..');
app.use('/css', express.static(path.join(STATIC_ROOT, 'css')));
app.use('/js', express.static(path.join(STATIC_ROOT, 'js')));
app.use('/img', express.static(path.join(STATIC_ROOT, 'img')));
app.get('/', (_req, res) => {
  res.sendFile(path.join(STATIC_ROOT, 'index.html'));
});
app.get('/index.html', (_req, res) => {
  res.sendFile(path.join(STATIC_ROOT, 'index.html'));
});
app.get('/login.html', (_req, res) => {
  res.sendFile(path.join(STATIC_ROOT, 'login.html'));
});
app.get('/account.html', (_req, res) => {
  res.sendFile(path.join(STATIC_ROOT, 'account.html'));
});

/* ── SPA 回退：未匹配的路由返回 index.html ── */
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API not found' });
  }
  if (/^\/(server|docs|deploy)(\/|$)/.test(req.path)) {
    return res.status(404).send('Not found');
  }
  if (/\.[a-zA-Z0-9]+$/.test(req.path)) {
    return res.status(404).send('Not found');
  }
  res.sendFile(path.join(STATIC_ROOT, 'index.html'));
});

/* ── 启动 ── */
async function start() {
  await getDb();
  server = app.listen(PORT, () => {
    console.log(`Ab 服务器已启动: http://localhost:${PORT}`);
    console.log(`运行环境: ${runtime.isProd ? 'production' : 'development'}`);
    console.log(`主域名: ${runtime.appDomain}`);
    console.log(`进程 PID: ${process.pid}`);
    console.log(`app.js 目录: ${__dirname}（须为 g:\\Ab\\server，否则加载的不是本仓库代码）`);
    console.log(`当前工作目录 cwd: ${process.cwd()}（在此目录执行 npm start）`);
    console.log(`自检: http://localhost:${PORT}/api/account/health 应返回 ok:true`);
  });
}

function shutdown(signal) {
  console.log(`[shutdown] received ${signal}`);
  if (!server) return process.exit(0);
  server.close((err) => {
    if (err) {
      console.error('[shutdown] close error:', err);
      process.exit(1);
      return;
    }
    console.log('[shutdown] server closed');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch(err => {
  console.error('启动失败:', err);
  process.exit(1);
});
