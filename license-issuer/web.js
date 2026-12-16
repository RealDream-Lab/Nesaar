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
  response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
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
    :root { color-scheme: light; font-family: Vazir, sans-serif; background: #f3f5f8; color: #172033; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 28px 16px 48px; }
    main { max-width: 980px; margin: auto; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
    h1 { font-size: 1.45rem; margin: 0; } h2 { font-size: 1.12rem; margin: 0 0 16px; }
    p { line-height: 1.8; } .muted { color: #5b6475; font-size: .9rem; }
    .card { background: white; border: 1px solid #dfe4ec; border-radius: 12px; padding: 20px; margin: 14px 0; box-shadow: 0 3px 14px #13233b0a; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    label { display: block; font-weight: 600; margin: 12px 0 6px; }
    input, select, textarea, button { font: inherit; }
    input, select, textarea { width: 100%; padding: 10px 12px; border: 1px solid #cbd3df; border-radius: 8px; background: #fff; }
    textarea { min-height: 110px; direction: ltr; text-align: left; overflow-wrap: anywhere; }
    button, .button { display: inline-block; border: 0; border-radius: 8px; padding: 10px 16px; background: #2459a6; color: white; text-decoration: none; cursor: pointer; margin-top: 12px; }
    button.secondary { background: #566275; } button:hover, .button:hover { filter: brightness(.94); }
    .inline { display: flex; gap: 8px; align-items: end; } .inline > div { flex: 1; }
    .notice { padding: 12px 14px; border-radius: 8px; background: #eff6ff; border: 1px solid #bfdbfe; margin: 12px 0; }
    .error { background: #fff1f0; border-color: #fecaca; } .success { background: #effaf3; border-color: #bbf7d0; }
    .license-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px 18px; margin: 14px 0 0; font-family: Vazir, sans-serif; }
    .license-meta div { display: flex; gap: 8px; min-width: 0; padding: 8px 0; border-bottom: 1px solid #dce9df; }
    .license-meta dt { color: #536174; font-weight: 600; white-space: nowrap; } .license-meta dd { margin: 0; overflow-wrap: anywhere; }
    .ledger-scroll { overflow-x: auto; }
    .ledger-table { width: 100%; border-collapse: collapse; font-family: Vazir, sans-serif; }
    .ledger-table th, .ledger-table td { padding: 10px 9px; text-align: right; vertical-align: top; border-bottom: 1px solid #e4e8ef; }
    .ledger-table th { color: #46536a; background: #f8fafc; white-space: nowrap; }
    .ledger-empty { margin: 0; color: #5b6475; font-family: Vazir, sans-serif; }
    .code { direction: ltr; text-align: left; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .results { width: 100%; border-collapse: collapse; margin-top: 12px; }
    .results th, .results td { border-bottom: 1px solid #e4e8ef; padding: 9px; text-align: right; vertical-align: top; }
    .results th { background: #f8fafc; }
    pre { direction: ltr; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; background: #f7f8fa; border-radius: 8px; padding: 14px; }
    .small { font-size: .82rem; }
    @media (max-width: 560px) { body { padding: 16px 10px 32px; } .card { padding: 15px; } header { align-items: flex-start; } }
  </style>
</head>
<body><main>${content}</main></body>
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
  const labels = [
    ['امضا', values['امضا']],
    ['وضعیت لایسنس', values['وضعیت لایسنس']],
    ['مرکز', values['مرکز']],
    ['نوع لایسنس', values['نوع لایسنس']],
    ['تاریخ صدور', values['تاریخ صدور']],
    ['تاریخ انقضا', values['تاریخ انقضا']],
    ['شناسه لایسنس', values['شناسه لایسنس']],
    ['خریدار', values['خریدار']],
    ['شماره تماس', values['شماره تماس']],
    ['دفتر صدورها', values['دفتر صدورها']]
  ].filter(([, value]) => value);
  return labels.length
    ? `<dl class="license-meta">${labels.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`
    : `<pre>${escapeHtml(output)}</pre>`;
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
    ? `<div class="notice ${options.issueResult.ok ? 'success' : 'error'}"><strong>${options.issueResult.ok ? (existingLicense ? 'لایسنس قبلی این مرکز' : 'لایسنس صادر شد') : 'صدور ناموفق بود'}</strong>
      ${options.issueResult.ok && code ? `<label for="issued-code">کد لایسنس</label><textarea id="issued-code" class="code" readonly>${escapeHtml(code)}</textarea>` : ''}
      ${options.issueResult.ok ? renderIssueMetadata(options.issueResult.output) : `<pre>${escapeHtml(options.issueResult.output)}</pre>`}</div>`
    : '';
  const verifyAlert = options.verifyResult
    ? `<div class="notice ${options.verifyResult.ok || options.verifyResult.output.includes('امضا: معتبر') ? 'success' : 'error'}"><strong>${options.verifyResult.ok || options.verifyResult.output.includes('امضا: معتبر') ? 'نتیجهٔ بررسی' : 'کد نامعتبر یا بررسی ناموفق'}</strong>${renderVerifyMetadata(options.verifyResult.output)}</div>`
    : '';

  const centerRows = centerResults.length
    ? `<table class="results"><thead><tr><th>شناسه</th><th>مرکز</th><th>استان</th><th></th></tr></thead><tbody>${centerResults.map((center) => `<tr><td>${escapeHtml(center.id)}</td><td>${escapeHtml(center.name)}</td><td>${escapeHtml(center.province)}</td><td><a href="/?center=${encodeURIComponent(center.id)}">انتخاب</a></td></tr>`).join('')}</tbody></table>`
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
    </form></section>`;
  const verifyCard = `<section class="card"><h2>راستی‌آزمایی کد</h2>
    <form method="post" action="/verify"><input type="hidden" name="csrf" value="${escapeHtml(options.csrf)}">
      <label for="license">کد کامل لایسنس</label><textarea id="license" name="license" class="code" required maxlength="5000"></textarea>
      <button type="submit">بررسی کد</button>
    </form></section>`;

  let ledgerContent = '<p class="ledger-empty">هنوز لایسنسی صادر نشده است.</p>';
  if (existsSync(DB_FILE)) {
    const ledgerResult = await runCli('list', '--json');
    try {
      const rows = JSON.parse(ledgerResult.output || '[]');
      if (rows.length) {
        ledgerContent = `<div class="ledger-scroll"><table class="ledger-table"><thead><tr><th>مرکز</th><th>نوع</th><th>تاریخ صدور</th><th>تاریخ انقضا</th><th>خریدار</th><th>شماره تماس</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${escapeHtml(`${row.center_name} (${row.center_id}) — ${row.province}`)}</td><td>${row.license_type === 'permanent' ? 'دائمی' : 'یک‌ساله'}</td><td>${escapeHtml(formatJalaliDate(row.issued_at))}</td><td>${escapeHtml(row.expires_at ? formatJalaliDate(row.expires_at) : 'بدون انقضا')}</td><td>${escapeHtml(row.buyer_name || '—')}</td><td>${escapeHtml(row.buyer_phone || '—')}</td></tr>`).join('')}</tbody></table></div>`;
      }
    } catch (error) {
      ledgerContent = '<p class="ledger-empty">خواندن دفتر صدورها با خطا روبه‌رو شد.</p>';
    }
  }
  const ledgerCard = `<section class="card"><h2>دفتر صدورها</h2>${ledgerContent}</section>`;
  const logoutForm = `<form method="post" action="/logout"><input type="hidden" name="csrf" value="${escapeHtml(options.csrf)}"><button type="submit" class="secondary">خروج</button></form>`;
  return page('پنل', `<header><div><h1>مدیریت محلی لایسنس نسار</h1><div class="muted">پنل فقط روی همین دستگاه فعال است.</div></div>${logoutForm}</header>
    ${options.banner ? `<div class="notice">${escapeHtml(options.banner)}</div>` : ''}
    ${issueAlert}${verifyAlert}<div class="grid">${searchCard}${issueCard}</div>${verifyCard}${ledgerCard}`);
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
      const html = await dashboardPage({ csrf: activeSession.csrf, verifyResult: result });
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
