const dns = require('dns');
const net = require('net');
const nodemailer = require('nodemailer');

let transporter = null;
let transportPending = null;
let smtpHealthCache = null;

function smtpForceIpv4Lookup() {
  return (
    process.env.SMTP_FORCE_IPV4 !== '0' &&
    process.env.SMTP_FORCE_IPV4 !== 'false'
  );
}

/**
 * 对域名 SMTP：先 dns.lookup(..., { family: 4 }) 得到 IPv4，用 IP 连接并设置 tls.servername，
 * 避免无 IPv6 出口时仍解析到 AAAA 导致 ENETUNREACH（setDefaultResultOrder 对部分解析路径无效）。
 * 关闭：SMTP_FORCE_IPV4=0
 */
async function getTransport() {
  if (transporter) return transporter;
  if (!transportPending) {
    transportPending = (async () => {
      try {
        const hostConfigured = process.env.SMTP_HOST;
        const port = parseInt(process.env.SMTP_PORT || '587', 10);
        const secureOff =
          process.env.SMTP_SECURE === '0' ||
          process.env.SMTP_SECURE === 'false';
        /**
         * 465：隐式 TLS（全程 SSL）。587：必须先明文 SMTP，再 STARTTLS；若误设 secure:true
         * 或沿用 QQ 的 SMTP_SECURE=1，会触发 OpenSSL wrong version number。
         */
        const secure = port === 465 && !secureOff;
        const user = process.env.SMTP_USER || '';
        const pass = process.env.SMTP_PASS || '';

        if (!hostConfigured) {
          throw new Error('未配置 SMTP_HOST，无法发送邮件');
        }

        let host = hostConfigured;
        /** @type {{ servername: string } | undefined} */
        let tlsOpts = undefined;

        if (smtpForceIpv4Lookup() && !net.isIP(hostConfigured)) {
          try {
            const { address } = await dns.promises.lookup(hostConfigured, {
              family: 4,
            });
            host = address;
            tlsOpts = { servername: hostConfigured };
          } catch {
            /* 解析失败时仍用域名 */
          }
        }

        const opts = {
          host,
          port,
          secure,
          auth: user ? { user, pass } : undefined,
        };
        if (
          port === 587 &&
          process.env.SMTP_REQUIRE_TLS !== '0' &&
          process.env.SMTP_REQUIRE_TLS !== 'false'
        ) {
          opts.requireTLS = true;
        }
        if (tlsOpts) opts.tls = tlsOpts;

        transporter = nodemailer.createTransport(opts);
        return transporter;
      } finally {
        transportPending = null;
      }
    })();
  }
  return transportPending;
}

function buildOtpEmailContent({ code, purpose, minutesValid }) {
  let title = 'Ab 聚合门户 — 登录验证码';
  let actionHint = '登录账户';
  if (purpose === 'register') {
    title = 'Ab 聚合门户 — 注册验证码';
    actionHint = '完成注册';
  } else if (purpose === 'reset_password') {
    title = 'Ab 聚合门户 — 重置密码验证码';
    actionHint = '重置登录密码';
  }

  const text = [
    title,
    '',
    `您的验证码为：${code}`,
    '',
    `验证码 ${minutesValid} 分钟内有效，请勿告知他人。`,
    `如非本人操作请忽略本邮件。`,
    '',
    `本邮件由系统自动发送，请勿直接回复。`,
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:24px;background:#f0f2f6;font-family:Segoe UI,PingFang SC,Microsoft YaHei,sans-serif;color:#2d2f3e;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(20,24,51,0.08);">
    <tr><td style="padding:28px 24px 8px;font-size:18px;font-weight:600;">${title}</td></tr>
    <tr><td style="padding:8px 24px 20px;font-size:14px;color:#6b7080;line-height:1.5;">
      您正在尝试 <strong>${actionHint}</strong>，请使用以下验证码：
    </td></tr>
    <tr><td style="padding:0 24px 24px;text-align:center;">
      <div style="display:inline-block;padding:16px 32px;background:#eef0fb;border-radius:10px;font-size:28px;font-weight:700;letter-spacing:0.35em;color:#4f5bd5;">${code}</div>
    </td></tr>
    <tr><td style="padding:0 24px 24px;font-size:13px;color:#9ea3b5;line-height:1.6;">
      验证码 <strong>${minutesValid}</strong> 分钟内有效。请勿将验证码转发给他人。<br/>
      如非本人操作，请忽略本邮件。
    </td></tr>
    <tr><td style="padding:16px 24px;background:#fafbfc;font-size:12px;color:#9ea3b5;border-top:1px solid #e8eaf0;">
      本邮件由 Ab 聚合门户系统自动发送，请勿直接回复。
    </td></tr>
  </table>
</body>
</html>`.trim();

  return { subject: title, text, html };
}

/**
 * @param {{ to: string, code: string, purpose: 'login'|'register', minutesValid: number }} opts
 */
async function sendLoginOtpEmail(opts) {
  const { to, code, purpose, minutesValid } = opts;
  const from =
    process.env.MAIL_FROM ||
    process.env.SMTP_USER ||
    'noreply@localhost';
  const fromName = process.env.MAIL_FROM_NAME || 'Ab 聚合门户';
  const { subject, text, html } = buildOtpEmailContent({
    code,
    purpose,
    minutesValid,
  });

  const transport = await getTransport();
  await transport.sendMail({
    from: `"${fromName}" <${from}>`,
    to,
    subject,
    text,
    html,
  });
}

async function smtpHealthCheck({ force = false } = {}) {
  const now = Date.now();
  const cacheTtlMs = 30 * 1000;
  if (!force && smtpHealthCache && now - smtpHealthCache.checkedAt < cacheTtlMs) {
    return smtpHealthCache;
  }
  const startedAt = Date.now();
  try {
    const transport = await getTransport();
    await transport.verify();
    smtpHealthCache = {
      ok: true,
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt,
      error: null,
      host: process.env.SMTP_HOST || '',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
    };
    return smtpHealthCache;
  } catch (err) {
    smtpHealthCache = {
      ok: false,
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt,
      error: err && err.message ? err.message : 'SMTP verify failed',
      host: process.env.SMTP_HOST || '',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
    };
    return smtpHealthCache;
  }
}

module.exports = { sendLoginOtpEmail, buildOtpEmailContent, smtpHealthCheck };
