#!/usr/bin/env node
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

const execFileAsync = promisify(execFile);
const ROOT = dirname(fileURLToPath(import.meta.url));
const CLI_FILE = join(ROOT, 'cli.js');
const UI_SCRIPT_FILE = join(ROOT, 'ui.js');
const PRIVATE_KEY_FILE = join(ROOT, 'keys', 'private.pem');
const DB_FILE = join(ROOT, 'licenses.sqlite');
const FONT_FILES = {
  regular: resolve(ROOT, '../assets/fonts/vazir/Farsi-Digits/Vazir-Regular-FD.woff2'),
  bold: resolve(ROOT, '../assets/fonts/vazir/Farsi-Digits/Vazir-Bold-FD.woff2')
};
const HOST = '127.0.0.1';
const PORT = Number(process.env.LICENSE_UI_PORT || 8787);
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_BODY_BYTES = 16 * 1024;
const sessions = new Map();
const loginAttempts = new Map();
const loginChallenges = new Map();

const password = process.env.LICENSE_UI_PASSWORD || '';
if (password.length < 16) {
  console.error('Set LICENSE_UI_PASSWORD to a password with at least 16 characters before starting the local UI.');
  console.error('See WEB_UI_GUIDE.fa.md and README.md.');
  process.exit(1);
}
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) {
  console.error('LICENSE_UI_PORT must be an integer between 1024 and 65535.');
  process.exit(1);
}

const expectedPasswordDigest = createHash('sha256').update(password).digest();

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function setSecurityHeaders(response) {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
}

function page(title, content) {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | مدیریت لایسنس نسار</title>
  <style>
    @font-face { font-family: Vazir; src: url('/fonts/vazir-regular.woff2') format('woff2'); font-style: normal; font-weight: 400; font-display: swap; }
    @font-face { font-family: Vazir; src: url('/fonts/vazir-bold.woff2') format('woff2'); font-style: normal; font-weight: 700; font-display: swap; }
    :root { color-scheme: light; font-family: Vazir, sans-serif; background: #f4f6fa; color: #172033; --primary: #2459a6; --border: #dfe5ee; --muted: #647084; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 36px 18px 56px; }
    main { max-width: 1060px; margin: auto; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; padding: 4px 2px; }
    h1 { font-size: 1.5rem; margin: 0; letter-spacing: -.03em; } h2 { font-size: 1.12rem; margin: 0 0 16px; }
    p { line-height: 1.8; } .muted { color: var(--muted); font-size: .9rem; }
    .card { background: white; border: 1px solid var(--border); border-radius: 16px; padding: 22px; margin: 16px 0; box-shadow: 0 5px 20px #13233b08; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 16px; align-items: start; }
    label { display: block; font-weight: 600; margin: 14px 0 7px; }
    input, select, textarea, button { font: inherit; }
    input, select, textarea { width: 100%; padding: 11px 13px; border: 1px solid #cbd3df; border-radius: 10px; background: #fff; color: inherit; transition: border-color .15s, box-shadow .15s; }
    input:focus, select:focus, textarea:focus { outline: none; border-color: #6b94ce; box-shadow: 0 0 0 3px #2459a61c; }
    textarea { min-height: 110px; direction: ltr; text-align: left; overflow-wrap: anywhere; }
    button, .button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 10px; padding: 10px 16px; background: var(--primary); color: white; font-weight: 600; text-decoration: none; cursor: pointer; margin-top: 12px; transition: filter .15s, transform .15s; }
    button.secondary { background: #566275; } button:hover, .button:hover { filter: brightness(.94); } button:active { transform: translateY(1px); }
    button:focus-visible, a:focus-visible { outline: 3px solid #6b94ce; outline-offset: 3px; }
    button:disabled { cursor: wait; opacity: .75; }
    .inline { display: flex; gap: 10px; align-items: end; } .inline > div { flex: 1; min-width: 0; }
    .inline button { flex-shrink: 0; }
    .notice { padding: 13px 15px; border-radius: 10px; background: #eff6ff; border: 1px solid #bfdbfe; margin: 14px 0; }
    .error { background: #fff1f0; border-color: #fecaca; } .success { background: #effaf3; border-color: #bbf7d0; }
    .warning { background: #fff9e9; border-color: #f3d48c; }
    .issue-result { margin: 18px 0 0; }
    .issue-result h3 { margin: 0 0 12px; font-size: 1.02rem; }
    .verify-card { scroll-margin-top: 20px; }
    .verify-card > h2 { margin-bottom: 6px; }
    .verify-result { margin: 18px 0 0; padding: 18px; }
    .verify-result-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-bottom: 14px; border-bottom: 1px solid #dce9df; }
    .verify-result-header h3 { margin: 0; font-size: 1.05rem; }
    .verify-badge { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; background: #fff; font-size: .84rem; font-weight: 700; }
    .verify-result.success .verify-badge { color: #14733a; }
    .verify-result.warning .verify-badge { color: #8a5700; }
    .verify-result.error .verify-badge { color: #b42318; }
    .verify-details-group { margin-top: 16px; }
    .verify-details-group h4 { margin: 0 0 9px; color: #536174; font-size: .88rem; }
    .license-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 9px; margin: 0; font-family: Vazir, sans-serif; }
    .license-meta div { display: flex; flex-direction: column; justify-content: center; gap: 5px; min-width: 0; min-height: 66px; padding: 10px 12px; border: 1px solid #e1e8e2; border-radius: 10px; background: #ffffffb8; }
    .license-meta dt { color: #536174; font-size: .8rem; font-weight: 600; } .license-meta dd { margin: 0; overflow-wrap: anywhere; unicode-bidi: plaintext; }
    .license-meta dd[dir="ltr"] { direction: ltr; text-align: left; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9rem; }
    .verify-error-message { margin: 14px 0 0; overflow-wrap: anywhere; unicode-bidi: plaintext; }
    .ledger-scroll { overflow-x: auto; }
    .ledger-table { width: 100%; border-collapse: collapse; font-family: Vazir, sans-serif; }
    .ledger-table th, .ledger-table td { padding: 11px 10px; text-align: right; vertical-align: top; border-bottom: 1px solid #e4e8ef; }
    .ledger-table th { color: #46536a; background: #f8fafc; white-space: nowrap; font-weight: 700; }
    .ledger-table tbody tr[data-ledger-row] { cursor: pointer; }
    .ledger-table tbody tr[data-ledger-row]:hover, .ledger-table tbody tr[data-ledger-row]:focus { background: #f4f8ff; }
    .ledger-table tbody tr[data-ledger-row]:focus { outline: 2px solid #6b94ce; outline-offset: -2px; }
    .ledger-table tbody tr.ledger-details { background: #f8fafc; }
    .ledger-table tbody tr.ledger-details[hidden] { display: none; }
    .ledger-details-content { padding: 4px 2px 10px; }
    .ledger-details-content label { margin-top: 6px; }
    .ledger-empty { margin: 0; color: var(--muted); font-family: Vazir, sans-serif; }
    .code { direction: ltr; text-align: left; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .code-copy { display: flex; align-items: stretch; gap: 10px; margin-top: 8px; }
    .code-copy textarea { min-width: 0; flex: 1; margin: 0; }
    .code-copy button { flex-shrink: 0; align-self: flex-start; margin: 0; min-height: 44px; }
    .code-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .copy-status { min-height: 1.5em; margin: 5px 0 0; color: #14733a; font-size: .85rem; }
    .copy-status[data-error="true"] { color: #b42318; }
    .results { width: 100%; border-collapse: collapse; margin-top: 14px; }
    .results th, .results td { border-bottom: 1px solid #e4e8ef; padding: 10px; text-align: right; vertical-align: middle; }
    .results th { background: #f8fafc; color: #46536a; }
    .row-action { display: inline-flex; width: 36px; height: 36px; align-items: center; justify-content: center; border: 1px solid #dbe4f0; border-radius: 9px; color: var(--primary); background: white; text-decoration: none; transition: background .15s, border-color .15s; }
    .row-action:hover { background: #eff6ff; border-color: #bfdbfe; }
    .row-action svg, .copy-button svg { width: 18px; height: 18px; flex: none; }
    pre { direction: ltr; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; background: #f7f8fa; border-radius: 10px; padding: 14px; }
    .small { font-size: .82rem; }
    @media (max-width: 560px) {
      body { padding: 20px 12px 36px; } .card { padding: 17px; border-radius: 13px; } header { align-items: flex-start; }
      .inline { align-items: stretch; flex-direction: column; gap: 0; } .inline button { align-self: flex-start; }
      .code-copy { flex-direction: column; } .code-copy button { align-self: flex-start; }
      .ledger-table { min-width: 680px; }
    }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; transition-duration: .01ms !important; } }
  </style>
</head>
<body><main>${content}</main><script src="/ui.js" defer></script></body>
</html>`;
}

function sendHtml(response, status, html) {
  setSecurityHeaders(response);
  response.statusCode = status;
  response.end(html);
}

function redirect(response, location, cookie = null) {
  response.statusCode = 303;
  response.setHeader('Location', location);
  response.setHeader('Cache-Control', 'no-store');
  if (cookie) response.setHeader('Set-Cookie', cookie);
  response.end();
}

function cookieValue(request, name) {
  const cookieHeader = request.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

function getSession(request) {
  const token = cookieValue(request, 'nesaar_license_session');
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  return { token, ...session };
}

function requireSession(request, response) {
  const session = getSession(request);
  if (!session) {
    redirect(response, '/login');
    return null;
  }
  return session;
}

function checkHost(request) {
  const host = request.headers.host;
  return host === `127.0.0.1:${PORT}` || host === `localhost:${PORT}`;
}


async function readForm(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('درخواست بیش از اندازه بزرگ است.');
    chunks.push(chunk);
  }
  const contentType = request.headers['content-type'] || '';
  if (!contentType.startsWith('application/x-www-form-urlencoded')) {
    throw new Error('نوع درخواست پشتیبانی نمی‌شود.');
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

async function runCli(...args) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_FILE, ...args], {
      cwd: ROOT,
      timeout: 15000,
      maxBuffer: 1024 * 1024,
      windowsHide: true
    });
    return { ok: true, output: `${stdout}${stderr}`.trim() };
  } catch (error) {
    const output = `${error.stdout || ''}${error.stderr || ''}`.trim();
    return { ok: false, output: output || `فرمان ناموفق بود (${error.code || error.name || 'خطای نامشخص'}).` };
  }
}

function parseCenters(output) {
  return output.split(/\r?\n/).flatMap((line) => {
    const parts = line.split('\t');
    if (parts.length < 3 || !/^\d+$/.test(parts[0])) return [];
    return [{ id: parts[0], name: parts[1], province: parts.slice(2).join('\t') }];
  });
}

function parseCliDetails(output) {
  const details = {};
  for (const line of output.split(/\r?\n/)) {
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    details[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return details;
}

function renderIssueMetadata(output) {
  const values = parseCliDetails(output);
  const rows = [
    ['مرکز', values['مرکز']],
    ['نوع لایسنس', values['نوع لایسنس']],
    ['تاریخ صدور', values['تاریخ صدور']],
    ['تاریخ انقضا', values['تاریخ انقضا']]
  ].filter(([, value]) => value);
  return rows.length
    ? `<dl class="license-meta">${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`
    : '';
}

function formatJalaliDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value ?? '');
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Tehran'
  }).format(date);
}

function renderVerifyMetadata(output) {
  const values = parseCliDetails(output);
  const renderGroup = (title, rows) => {
    const fields = rows.filter(([, value]) => value).map(([label, value]) => {
      const direction = ['شناسه لایسنس', 'شماره تماس'].includes(label) ? 'ltr' : 'auto';
      return `<div><dt>${label}</dt><dd dir="${direction}">${escapeHtml(value)}</dd></div>`;
    });
    return fields.length ? `<section class="verify-details-group"><h4>${title}</h4><dl class="license-meta">${fields.join('')}</dl></section>` : '';
  };
  const details = [
    renderGroup('مشخصات لایسنس', [
      ['مرکز', values['مرکز']],
      ['نوع لایسنس', values['نوع لایسنس']],
      ['تاریخ صدور', values['تاریخ صدور']],
      ['تاریخ انقضا', values['تاریخ انقضا']]
    ]),
    renderGroup('اطلاعات ثبت', [
      ['شناسه لایسنس', values['شناسه لایسنس']],
      ['خریدار', values['خریدار']],
      ['شماره تماس', values['شماره تماس']],
      ['دفتر صدورها', values['دفتر صدورها']]
    ])
  ].join('');
  return details || `<p class="verify-error-message" dir="auto">${escapeHtml(output)}</p>`;
}

function loginPage(message = '', challenge = '') {
  const alert = message ? `<div class="notice error">${escapeHtml(message)}</div>` : '';
  return page('ورود', `<section class="card" style="max-width:480px;margin:8vh auto">
    <h1>مدیریت محلی لایسنس نسار</h1>
    <p class="muted">این پنل فقط روی همین دستگاه در دسترس است.</p>${alert}
    <form method="post" action="/login">
      <input type="hidden" name="login_csrf" value="${escapeHtml(challenge)}">
      <label for="password">رمز ورود</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
      <button type="submit">ورود</button>
    </form>
  </section>`);
}

async function dashboardPage(options = {}) {
  let centerResults = [];
  let centerMessage = '';
  if (options.query) {
    const result = await runCli('centers', options.query);
    centerResults = result.ok ? parseCenters(result.output) : [];
    if (!result.ok) centerMessage = result.output;
    else if (centerResults.length === 0) centerMessage = 'مرکزی مطابق جست‌وجو پیدا نشد.';
  }

  let selectedCenter = null;
  if (options.centerId) {
    const result = await runCli('centers', options.centerId);
    selectedCenter = result.ok ? parseCenters(result.output).find((row) => row.id === options.centerId) || null : null;
  }

  const code = options.code || '';
  const existingLicense = Boolean(options.issueResult?.output.includes('وضعیت: قبلاً صادر شده'));
  const issueAlert = options.issueResult
    ? `<section class="notice ${options.issueResult.ok ? 'success' : 'error'} issue-result" role="status" aria-live="polite">
      <h3>${options.issueResult.ok ? (existingLicense ? 'لایسنس معتبر قبلی این مرکز' : 'لایسنس با موفقیت صادر شد') : 'صدور لایسنس ناموفق بود'}</h3>
      ${options.issueResult.ok && code ? `<label for="issued-code">کد لایسنس</label><div class="code-copy"><textarea id="issued-code" class="code" readonly>${escapeHtml(code)}</textarea><button type="button" class="copy-button" data-copy-target="issued-code" data-copy-status="issued-copy-status" aria-label="کپی کد لایسنس">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg><span>کپی کد</span>
      </button></div><p id="issued-copy-status" class="copy-status" role="status" aria-live="polite"></p>` : ''}
      ${options.issueResult.ok ? renderIssueMetadata(options.issueResult.output) : `<pre>${escapeHtml(options.issueResult.output)}</pre>`}
    </section>`
    : '';
  const verifyAlert = options.verifyResult
    ? (() => {
      const signatureValid = options.verifyResult.output.includes('امضا: معتبر');
      const expired = options.verifyResult.output.includes('وضعیت لایسنس: منقضی');
      const status = parseCliDetails(options.verifyResult.output)['وضعیت لایسنس'];
      const resultClass = signatureValid ? (expired ? 'warning' : 'success') : 'error';
      const title = signatureValid
        ? (expired ? 'امضای کد معتبر است؛ لایسنس منقضی شده' : 'لایسنس معتبر است')
        : 'اعتبار لایسنس تأیید نشد';
      const badge = status || (signatureValid ? 'امضا معتبر' : 'بررسی ناموفق');
      return `<section class="notice verify-result ${resultClass}" role="status" aria-live="polite" aria-labelledby="verify-result-title">
        <div class="verify-result-header"><h3 id="verify-result-title">${title}</h3><span class="verify-badge">${escapeHtml(badge)}</span></div>
        ${renderVerifyMetadata(options.verifyResult.output)}
      </section>`;
    })()
    : '';

  const centerRows = centerResults.length
    ? `<div class="ledger-scroll"><table class="results"><thead><tr><th>شناسه</th><th>مرکز</th><th>استان</th><th><span class="small">انتخاب</span></th></tr></thead><tbody>${centerResults.map((center) => `<tr><td>${escapeHtml(center.id)}</td><td>${escapeHtml(center.name)}</td><td>${escapeHtml(center.province)}</td><td><a class="row-action" href="/?center=${encodeURIComponent(center.id)}" aria-label="انتخاب مرکز ${escapeHtml(center.name)}" title="انتخاب مرکز"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></a></td></tr>`).join('')}</tbody></table></div>`
    : '';
  const selectedNotice = options.centerId
    ? selectedCenter
      ? `<div class="notice success">مرکز انتخاب‌شده: <strong>${escapeHtml(selectedCenter.name)}</strong> (${escapeHtml(selectedCenter.id)}) — ${escapeHtml(selectedCenter.province)}</div>`
      : '<div class="notice error">شناسهٔ مرکز در فهرست مراکز پیدا نشد. ابتدا مراکز را جست‌وجو کنید.</div>'
    : '';
  const searchCard = `<section class="card"><h2>پیدا کردن مرکز</h2>
    <form method="get" action="/" class="inline"><div><label for="q">نام، استان یا شناسهٔ مرکز</label><input id="q" name="q" value="${escapeHtml(options.query || '')}" maxlength="80" required></div><button type="submit">جست‌وجو</button></form>
    ${centerMessage ? `<div class="notice ${centerResults.length ? '' : 'error'}">${escapeHtml(centerMessage)}</div>` : ''}${centerRows}</section>`;
  const issueCard = `<section class="card"><h2>صدور لایسنس</h2>
    <p class="muted">لایسنس سالانه از لحظهٔ صدور یک سال اعتبار دارد. همان کد می‌تواند روی چند نصبِ همان مرکز استفاده شود.</p>
    ${selectedNotice}
    <form method="post" action="/issue">
      <input type="hidden" name="csrf" value="${escapeHtml(options.csrf)}">
      <label for="center">شناسهٔ مرکز انتخاب‌شده</label><input id="center" name="center" inputmode="numeric" value="${escapeHtml(selectedCenter?.id || options.centerId || '')}" required pattern="[0-9]{4}" maxlength="4">
      <label for="type">نوع لایسنس</label><select id="type" name="type"><option value="permanent">دائمی</option><option value="annual">یک‌ساله</option></select>
      <label for="buyer">نام خریدار (اختیاری)</label><input id="buyer" name="buyer" maxlength="120">
      <label for="phone">شمارهٔ تماس (اختیاری)</label><input id="phone" name="phone" maxlength="40" inputmode="tel">
      <button type="submit">صدور لایسنس</button>
    </form>${issueAlert}</section>`;
  const verifyCard = `<section class="card verify-card" id="verify-section"><h2>راستی‌آزمایی کد</h2>
    <form method="post" action="/verify"><input type="hidden" name="csrf" value="${escapeHtml(options.csrf)}">
      <label for="license">کد کامل لایسنس</label><textarea id="license" name="license" class="code" required maxlength="5000">${escapeHtml(options.verifyCode || '')}</textarea>
      <p id="verify-fill-status" class="copy-status" role="status" aria-live="polite"></p>
      <button type="submit">بررسی کد</button>
    </form>${verifyAlert}</section>`;

  let ledgerContent = '<p class="ledger-empty">هنوز لایسنسی صادر نشده است.</p>';
  if (existsSync(DB_FILE)) {
    const ledgerResult = await runCli('list', '--json', '--include-codes');
    try {
      const rows = JSON.parse(ledgerResult.output || '[]');
      if (rows.length) {
        ledgerContent = `<p class="muted small">برای دیدن کد لایسنس، ردیف آن را انتخاب کنید.</p><div class="ledger-scroll"><table class="ledger-table"><thead><tr><th>مرکز</th><th>نوع</th><th>تاریخ صدور</th><th>تاریخ انقضا</th><th>خریدار</th><th>شماره تماس</th></tr></thead><tbody>${rows.map((row, index) => {
          const codeId = `ledger-code-${index}`;
          const detailId = `ledger-details-${index}`;
          const centerLabel = `${row.center_name} (${row.center_id})`;
          return `<tr data-ledger-row tabindex="0" aria-expanded="false" aria-controls="${detailId}" aria-label="نمایش کد لایسنس ${escapeHtml(centerLabel)}"><td>${escapeHtml(centerLabel)} — ${escapeHtml(row.province)}</td><td>${row.license_type === 'permanent' ? 'دائمی' : 'یک‌ساله'}</td><td>${escapeHtml(formatJalaliDate(row.issued_at))}</td><td>${escapeHtml(row.expires_at ? formatJalaliDate(row.expires_at) : 'بدون انقضا')}</td><td>${escapeHtml(row.buyer_name || '—')}</td><td>${escapeHtml(row.buyer_phone || '—')}</td></tr>
            <tr id="${detailId}" class="ledger-details" hidden><td colspan="6"><div class="ledger-details-content">
              <label for="${codeId}">کد لایسنس — ${escapeHtml(centerLabel)}</label>
              <div class="code-copy"><textarea id="${codeId}" class="code" readonly>${escapeHtml(row.license_code)}</textarea></div>
              <div class="code-actions">
                <button type="button" class="copy-button" data-copy-target="${codeId}" data-copy-status="ledger-copy-status-${index}" aria-label="کپی کد لایسنس ${escapeHtml(centerLabel)}">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg><span>کپی کد</span>
                </button>
                <button type="button" class="secondary" data-verify-source="${codeId}" data-verify-target="license" data-status-target="verify-fill-status">انتقال به راستی‌آزمایی</button>
              </div>
              <p id="ledger-copy-status-${index}" class="copy-status" role="status" aria-live="polite"></p>
            </div></td></tr>`;
        }).join('')}</tbody></table></div>`;
      }
    } catch (error) {
      ledgerContent = '<p class="ledger-empty">خواندن دفتر صدورها با خطا روبه‌رو شد.</p>';
    }
  }
  const ledgerCard = `<section class="card"><h2>دفتر صدورها</h2>${ledgerContent}</section>`;
  const logoutForm = `<form method="post" action="/logout"><input type="hidden" name="csrf" value="${escapeHtml(options.csrf)}"><button type="submit" class="secondary">خروج</button></form>`;
  return page('پنل', `<header><div><h1>مدیریت محلی لایسنس نسار</h1><div class="muted">پنل فقط روی همین دستگاه فعال است.</div></div>${logoutForm}</header>
    ${options.banner ? `<div class="notice">${escapeHtml(options.banner)}</div>` : ''}
    <div class="grid">${searchCard}${issueCard}</div>${verifyCard}${ledgerCard}`);
}

function createLoginChallenge(request) {
  const now = Date.now();
  for (const [token, challenge] of loginChallenges) {
    if (challenge.expiresAt <= now) loginChallenges.delete(token);
  }
  if (loginChallenges.size >= 500) loginChallenges.delete(loginChallenges.keys().next().value);
  const token = randomBytes(32).toString('base64url');
  loginChallenges.set(token, {
    address: request.socket.remoteAddress || 'local',
    expiresAt: now + 5 * 60 * 1000
  });
  return token;
}

function findAttempt(address) {
  const now = Date.now();
  const item = loginAttempts.get(address);
  if (!item || item.resetAt <= now) {
    const fresh = { failures: 0, resetAt: now + 5 * 60 * 1000 };
    loginAttempts.set(address, fresh);
    return fresh;
  }
  return item;
}

const server = createServer(async (request, response) => {
  try {
    if (!checkHost(request)) {
      response.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Use http://127.0.0.1:' + PORT);
      return;
    }

    const url = new URL(request.url, `http://${request.headers.host}`);
    if (request.method === 'GET' && url.pathname === '/fonts/vazir-regular.woff2') {
      const font = await readFile(FONT_FILES.regular);
      response.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return response.end(font);
    }
    if (request.method === 'GET' && url.pathname === '/fonts/vazir-bold.woff2') {
      const font = await readFile(FONT_FILES.bold);
      response.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return response.end(font);
    }
    if (request.method === 'GET' && url.pathname === '/ui.js') {
      const script = await readFile(UI_SCRIPT_FILE);
      response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return response.end(script);
    }
    const session = getSession(request);

    if (request.method === 'GET' && (url.pathname === '/login' || url.pathname === '/')) {
      if (url.pathname === '/login' && session) return redirect(response, '/');
      if (!session) return sendHtml(response, 200, loginPage('', createLoginChallenge(request)));
      const centerId = url.searchParams.get('center') || '';
      const query = url.searchParams.get('q') || '';
      const html = await dashboardPage({ csrf: session.csrf, centerId, query });
      return sendHtml(response, 200, html);
    }

    if (request.method === 'POST' && url.pathname === '/login') {
      const form = await readForm(request);
      const address = request.socket.remoteAddress || 'local';
      const challengeToken = form.get('login_csrf') || '';
      const challenge = loginChallenges.get(challengeToken);
      loginChallenges.delete(challengeToken);
      if (!challenge || challenge.expiresAt <= Date.now() || challenge.address !== address) {
        return sendHtml(response, 403, loginPage('فرم ورود منقضی یا نامعتبر است؛ صفحه را تازه‌سازی کنید.', createLoginChallenge(request)));
      }
      const attempts = findAttempt(address);
      if (attempts.failures >= 5) return sendHtml(response, 429, loginPage('تعداد تلاش‌ها زیاد بود؛ چند دقیقه بعد دوباره امتحان کنید.', createLoginChallenge(request)));
      const submittedDigest = createHash('sha256').update(form.get('password') || '').digest();
      if (!timingSafeEqual(expectedPasswordDigest, submittedDigest)) {
        attempts.failures += 1;
        return sendHtml(response, 401, loginPage('رمز ورود اشتباه است.', createLoginChallenge(request)));
      }
      loginAttempts.delete(address);
      const token = randomBytes(32).toString('base64url');
      const csrf = randomBytes(32).toString('base64url');
      sessions.set(token, { csrf, expiresAt: Date.now() + SESSION_TTL_MS });
      return redirect(response, '/', `nesaar_license_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800`);
    }

    if (request.method === 'POST' && ['/issue', '/verify', '/logout'].includes(url.pathname)) {
      const activeSession = requireSession(request, response);
      if (!activeSession) return;
      const form = await readForm(request);
      if (!form.get('csrf') || form.get('csrf') !== activeSession.csrf) {
        return sendHtml(response, 403, await dashboardPage({ csrf: activeSession.csrf, banner: 'درخواست نامعتبر یا منقضی شده است؛ صفحه را تازه‌سازی کنید.' }));
      }

      if (url.pathname === '/logout') {
        sessions.delete(activeSession.token);
        return redirect(response, '/login', 'nesaar_license_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      }

      if (url.pathname === '/issue') {
        const center = (form.get('center') || '').trim();
        const type = form.get('type') || '';
        const buyer = (form.get('buyer') || '').trim();
        const phone = (form.get('phone') || '').trim();
        if (!/^\d{4}$/.test(center) || !['permanent', 'annual'].includes(type)) {
          const html = await dashboardPage({ csrf: activeSession.csrf, centerId: center, issueResult: { ok: false, output: 'شناسهٔ مرکز باید چهاررقمی باشد و نوع لایسنس معتبر انتخاب شود.' } });
          return sendHtml(response, 400, html);
        }
        if (buyer.length > 120 || phone.length > 40 || /[\r\n\u0000-\u001f]/.test(buyer + phone)) {
          const html = await dashboardPage({ csrf: activeSession.csrf, centerId: center, issueResult: { ok: false, output: 'نام یا شماره تماس طولانی یا دارای نویسهٔ نامعتبر است.' } });
          return sendHtml(response, 400, html);
        }
        const args = ['issue', '--center', center, '--type', type];
        if (buyer) args.push('--buyer', buyer);
        if (phone) args.push('--phone', phone);
        const result = await runCli(...args);
        const code = result.output.match(/NSR1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)?.[0] || '';
        const html = await dashboardPage({ csrf: activeSession.csrf, issueResult: result, code, centerId: center });
        return sendHtml(response, result.ok ? 200 : 400, html);
      }

      const license = (form.get('license') || '').trim();
      if (!license || license.length > 5000 || /[\r\n]/.test(license)) {
        const html = await dashboardPage({ csrf: activeSession.csrf, verifyResult: { ok: false, output: 'کد واردشده خالی، بیش‌ازحد بلند یا چندخطی است.' } });
        return sendHtml(response, 400, html);
      }
      const result = await runCli('verify', license);
      const html = await dashboardPage({ csrf: activeSession.csrf, verifyResult: result, verifyCode: license });
      return sendHtml(response, result.ok ? 200 : 400, html);
    }

    if (request.method === 'GET' && url.pathname === '/favicon.ico') {
      response.writeHead(204);
      return response.end();
    }

    if (!session) return redirect(response, '/login');
    return sendHtml(response, 404, page('پیدا نشد', '<section class="card"><h1>صفحه پیدا نشد</h1><a href="/">بازگشت</a></section>'));
  } catch (error) {
    console.error(`Local license UI error: ${error.message}`);
    if (!response.headersSent) {
      sendHtml(response, 500, page('خطا', `<section class="card"><h1>خطا</h1><p>${escapeHtml(error.message)}</p><a href="/">بازگشت</a></section>`));
    } else {
      response.end();
    }
  }
});

if (!existsSync(PRIVATE_KEY_FILE) || !existsSync(DB_FILE)) {
  console.error('License issuer is not initialized. Run `node cli.js init` before starting the web UI.');
  process.exit(1);
}

server.listen(PORT, HOST, () => {
  console.log(`Nesaar local license manager: http://${HOST}:${PORT}`);
  console.log('Press Ctrl+C to stop. The service is bound to localhost only.');
});
