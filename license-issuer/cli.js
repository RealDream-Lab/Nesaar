#!/usr/bin/env node
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { chmodSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = dirname(fileURLToPath(import.meta.url));
const KEY_DIR = join(ROOT, 'keys');
const PRIVATE_KEY_FILE = join(KEY_DIR, 'private.pem');
const PUBLIC_KEY_FILE = join(KEY_DIR, 'public.pem');
const DB_FILE = join(ROOT, 'licenses.sqlite');
const DEFAULT_CENTERS_SQL = resolve(ROOT, '../database/Centers.sql');
const LICENSE_PREFIX = 'NSR1';

function usage() {
  console.log(`Nesaar offline license issuer (Node.js ${process.versions.node})

Commands:
  node cli.js init
      Generate the signing key pair and initialize the SQLite ledger.

  node cli.js import-centers [path/to/Centers.sql]
      Import/update centers from the project's Centers.sql file.

  node cli.js centers [search text]
      List centers, optionally filtering by ID, name, or province.

  issue --center <CenterID> --type <permanent|annual> [--buyer <name>] [--phone <number>]
      Issue or return the existing license. Annual licenses expire one year after issue.

  node cli.js verify <license-code>
      Verify a license signature and show its signed details and expiry status.

  node cli.js list
      List licenses recorded in the local issuance ledger.

The private signing key and SQLite ledger are local files and are excluded from Git.
`);
}

function parseOptions(args) {
  const positional = [];
  const options = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const name = arg.slice(2);
    if (!name || i + 1 >= args.length || args[i + 1].startsWith('--')) {
      throw new Error(`Missing value for option ${arg}`);
    }
    options[name] = args[++i];
  }
  return { positional, options };
}

function openDatabase() {
  const db = new DatabaseSync(DB_FILE);
  chmodSync(DB_FILE, 0o600);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS centers (
      center_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      province TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS licenses (
      license_id TEXT PRIMARY KEY,
      center_id INTEGER NOT NULL,
      center_name TEXT NOT NULL,
      province TEXT NOT NULL,
      license_type TEXT NOT NULL CHECK (license_type IN ('permanent', 'annual')),
      issued_at TEXT NOT NULL,
      expires_at TEXT,
      buyer_name TEXT,
      buyer_phone TEXT,
      license_code TEXT NOT NULL UNIQUE
    );
    CREATE INDEX IF NOT EXISTS licenses_center_id_idx ON licenses(center_id);
  `);
  return db;
}

function sqlUnescape(value) {
  return value.replaceAll("''", "'");
}

function parseCentersSql(sql) {
  const rows = [];
  const tuplePattern = /\(\s*(\d+)\s*,\s*'((?:''|[^'])*)'\s*,\s*'((?:''|[^'])*)'\s*\)/g;
  for (const match of sql.matchAll(tuplePattern)) {
    const centerId = Number(match[1]);
    const name = sqlUnescape(match[2]).trim();
    const province = sqlUnescape(match[3]).trim();
    if (Number.isSafeInteger(centerId) && centerId >= 1000 && centerId <= 9999 && name) rows.push({ centerId, name, province });
  }
  if (rows.length === 0) {
    throw new Error('No center rows were found. Expected INSERT tuples like (1234, \'Center\', \'Province\').');
  }
  return rows;
}

async function importCenters(sourcePath = DEFAULT_CENTERS_SQL) {
  const sql = await readFile(sourcePath, 'utf8');
  const centers = parseCentersSql(sql);
  const db = openDatabase();
  const insert = db.prepare(`
    INSERT INTO centers (center_id, name, province) VALUES (?, ?, ?)
    ON CONFLICT(center_id) DO UPDATE SET name = excluded.name, province = excluded.province
  `);
  db.exec('BEGIN');
  try {
    for (const center of centers) insert.run(center.centerId, center.name, center.province);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    db.close();
  }
  console.log(`Imported ${centers.length} centers from ${resolve(sourcePath)}.`);
}

function encodeBase64Url(buffer) {
  return buffer.toString('base64url');
}

function decodeBase64Url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('License contains invalid base64url data.');
  return Buffer.from(value, 'base64url');
}

function licenseCode(payloadBytes, signature) {
  return `${LICENSE_PREFIX}.${encodeBase64Url(payloadBytes)}.${encodeBase64Url(signature)}`;
}

function parseLicense(code) {
  const parts = code.trim().split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) {
    throw new Error('Invalid license format. Expected NSR1.<payload>.<signature>.');
  }
  const payloadBytes = decodeBase64Url(parts[1]);
  const signature = decodeBase64Url(parts[2]);
  if (signature.length !== 64) throw new Error('Invalid Ed25519 signature length.');
  let payload;
  try {
    payload = JSON.parse(payloadBytes.toString('utf8'));
  } catch {
    throw new Error('License payload is not valid JSON.');
  }
  return { payloadBytes, signature, payload };
}

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function validatePayload(payload) {
  if (!payload || payload.version !== 1) throw new Error('Unsupported license payload version.');
  if (typeof payload.licenseId !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.licenseId)) throw new Error('Invalid license ID.');
  if (!Number.isSafeInteger(payload.centerId) || payload.centerId < 1000 || payload.centerId > 9999) throw new Error('Invalid center ID: this app requires a four-digit CenterID.');
  if (typeof payload.centerName !== 'string' || payload.centerName.length === 0) throw new Error('Invalid center name.');
  if (typeof payload.province !== 'string') throw new Error('Invalid province.');
  if (!['permanent', 'annual'].includes(payload.type)) throw new Error('Invalid license type.');
  if (!isIsoDate(payload.issuedAt)) throw new Error('Invalid issue date.');
  if (payload.type === 'permanent' && payload.expiresAt !== null) throw new Error('Permanent license must not have an expiry date.');
  if (payload.type === 'annual' && (!isIsoDate(payload.expiresAt) || new Date(payload.expiresAt) <= new Date(payload.issuedAt))) {
    throw new Error('Annual license must have a valid expiry date later than issue date.');
  }
}

async function init() {
  await mkdir(KEY_DIR, { recursive: true, mode: 0o700 });
  await chmod(KEY_DIR, 0o700);
  if (existsSync(PRIVATE_KEY_FILE) || existsSync(PUBLIC_KEY_FILE)) {
    throw new Error('A key file already exists. Refusing to overwrite signing keys.');
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  await writeFile(PRIVATE_KEY_FILE, privatePem, { mode: 0o600, flag: 'wx' });
  await chmod(PRIVATE_KEY_FILE, 0o600);
  await writeFile(PUBLIC_KEY_FILE, publicPem, { mode: 0o644, flag: 'wx' });
  const rawPublicKey = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  const db = openDatabase();
  db.close();
  console.log('Signing keys generated and SQLite ledger initialized.');
  console.log(`Private key (keep secret and back up securely): ${PRIVATE_KEY_FILE}`);
  console.log(`Public key (safe to embed in the PHP application): ${rawPublicKey.toString('base64')}`);
  console.log('The public key is Ed25519 raw bytes, base64-encoded for convenient transfer.');
  try {
    await importCenters();
  } catch (error) {
    console.warn(`Centers were not imported: ${error.message}`);
    console.warn('Run: node cli.js import-centers <path-to-Centers.sql>');
  }
}

async function issue(options) {
  const centerId = Number(options.center);
  if (!Number.isSafeInteger(centerId) || centerId < 1000 || centerId > 9999) throw new Error('Provide a four-digit --center CenterID (1000-9999).');
  const type = options.type;
  if (!['permanent', 'annual'].includes(type)) throw new Error('--type must be permanent or annual.');

  const db = openDatabase();
  let transactionOpen = false;
  try {
    const center = db.prepare('SELECT center_id, name, province FROM centers WHERE center_id = ?').get(centerId);
    if (!center) throw new Error(`Center ${centerId} was not found. Import the centers list first.`);

    db.exec('BEGIN IMMEDIATE');
    transactionOpen = true;
    const existing = db.prepare(`
      SELECT license_id, center_id, center_name, province, license_type, issued_at, expires_at, license_code
      FROM licenses WHERE center_id = ? AND license_type = ?
      ORDER BY issued_at DESC LIMIT 1
    `).get(centerId, type);
    const existingIsUsable = existing && (type === 'permanent' || (existing.expires_at && new Date(existing.expires_at) > new Date()));
    if (existingIsUsable) {
      if (!existsSync(PUBLIC_KEY_FILE)) throw new Error('Public key not found; cannot verify the previously issued license.');
      const parsedExisting = parseLicense(existing.license_code);
      const savedPublicKey = createPublicKey(await readFile(PUBLIC_KEY_FILE));
      if (!verify(null, parsedExisting.payloadBytes, savedPublicKey, parsedExisting.signature)) {
        throw new Error('The previously recorded license has an invalid signature; refusing to return it.');
      }
      db.exec('COMMIT');
      transactionOpen = false;
      printIssuedLicense(existing, existing.license_code, true);
      return;
    }

    if (!existsSync(PRIVATE_KEY_FILE) || !existsSync(PUBLIC_KEY_FILE)) {
      throw new Error('Signing keys not found. Run `node cli.js init` first.');
    }

    const issuedAt = new Date();
    const expiresAt = type === 'annual'
      ? new Date(issuedAt.getTime())
      : null;
    if (expiresAt) expiresAt.setUTCFullYear(expiresAt.getUTCFullYear() + 1);

    const payload = {
      version: 1,
      licenseId: cryptoRandomUUID(),
      centerId: center.center_id,
      centerName: center.name,
      province: center.province,
      type,
      issuedAt: issuedAt.toISOString(),
      expiresAt: expiresAt ? expiresAt.toISOString() : null
    };
    validatePayload(payload);
    const payloadBytes = Buffer.from(JSON.stringify(payload), 'utf8');
    const privateKey = createPrivateKey(await readFile(PRIVATE_KEY_FILE));
    const publicKey = createPublicKey(await readFile(PUBLIC_KEY_FILE));
    const derivedPublic = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
    const savedPublic = publicKey.export({ type: 'spki', format: 'der' });
    if (!derivedPublic.equals(savedPublic)) throw new Error('Private and public key files do not match.');
    const signature = sign(null, payloadBytes, privateKey);
    const code = licenseCode(payloadBytes, signature);

    db.prepare(`
      INSERT INTO licenses (license_id, center_id, center_name, province, license_type, issued_at, expires_at, buyer_name, buyer_phone, license_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      payload.licenseId,
      payload.centerId,
      payload.centerName,
      payload.province,
      payload.type,
      payload.issuedAt,
      payload.expiresAt,
      options.buyer?.trim() || null,
      options.phone?.trim() || null,
      code
    );

    db.exec('COMMIT');
    transactionOpen = false;
    printIssuedLicense(payload, code, false);
  } catch (error) {
    if (transactionOpen) db.exec('ROLLBACK');
    throw error;
  } finally {
    db.close();
  }
}

async function verifyLicense(code) {
  if (!existsSync(PUBLIC_KEY_FILE)) throw new Error('Public key not found. Run `node cli.js init` first.');
  const parsed = parseLicense(code);
  validatePayload(parsed.payload);
  const publicKey = createPublicKey(await readFile(PUBLIC_KEY_FILE));
  if (!verify(null, parsed.payloadBytes, publicKey, parsed.signature)) {
    throw new Error('INVALID: Ed25519 signature verification failed.');
  }

  const now = new Date();
  const expired = parsed.payload.expiresAt !== null && new Date(parsed.payload.expiresAt) <= now;
  let ledgerEntry = null;
  if (existsSync(DB_FILE)) {
    const db = openDatabase();
    try {
      ledgerEntry = db.prepare('SELECT buyer_name, buyer_phone FROM licenses WHERE license_id = ?').get(parsed.payload.licenseId) ?? null;
    } finally {
      db.close();
    }
  }

  console.log('امضا: معتبر');
  console.log(`وضعیت لایسنس: ${expired ? 'منقضی' : 'فعال'}`);
  console.log(`شناسه لایسنس: ${parsed.payload.licenseId}`);
  console.log(`مرکز: ${parsed.payload.centerName} (${parsed.payload.centerId}) — ${parsed.payload.province}`);
  console.log(`نوع لایسنس: ${formatLicenseType(parsed.payload.type)}`);
  console.log(`تاریخ صدور: ${formatJalaliDate(parsed.payload.issuedAt)}`);
  console.log(`تاریخ انقضا: ${parsed.payload.expiresAt ? formatJalaliDate(parsed.payload.expiresAt) : 'بدون انقضا'}`);
  if (ledgerEntry) {
    console.log(`خریدار: ${ledgerEntry.buyer_name ?? 'ثبت نشده'}`);
    console.log(`شماره تماس: ${ledgerEntry.buyer_phone ?? 'ثبت نشده'}`);
  } else {
    console.log('دفتر صدورها: این کد در دفتر محلی ثبت نشده است.');
  }
  if (expired) process.exitCode = 2;
}

function cryptoRandomUUID() {
  // Random UUID generated from Node's cryptographic random source.
  return globalThis.crypto.randomUUID();
}

function formatLicenseType(type) {
  return type === 'permanent' ? 'دائمی' : 'یک‌ساله';
}

function formatJalaliDate(value) {
  if (!value) return 'بدون انقضا';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Tehran'
  }).format(date);
}

function printIssuedLicense(payload, code, existing) {
  console.log(existing ? '\nاین لایسنس قبلاً صادر شده است؛ همان کد نمایش داده می‌شود:\n' : '\nلایسنس صادر شد. کد را برای خریدار ارسال کنید:\n');
  console.log(code);
  console.log(`\nوضعیت: ${existing ? 'قبلاً صادر شده' : 'صدور جدید'}`);
  console.log(`مرکز: ${payload.centerName ?? payload.center_name} (${payload.centerId ?? payload.center_id}) — ${payload.province}`);
  console.log(`نوع لایسنس: ${formatLicenseType(payload.type ?? payload.license_type)}`);
  console.log(`تاریخ صدور: ${formatJalaliDate(payload.issuedAt ?? payload.issued_at)}`);
  console.log(`تاریخ انقضا: ${(payload.expiresAt ?? payload.expires_at) ? formatJalaliDate(payload.expiresAt ?? payload.expires_at) : 'بدون انقضا'}`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    usage();
    return;
  }
  if (command === 'init') {
    await init();
    return;
  }
  if (command === 'import-centers') {
    await importCenters(args[0] ? resolve(args[0]) : DEFAULT_CENTERS_SQL);
    return;
  }
  if (command === 'centers') {
    const db = openDatabase();
    try {
      const search = args.join(' ').trim();
      const rows = search
        ? db.prepare(`SELECT center_id, name, province FROM centers WHERE CAST(center_id AS TEXT) LIKE ? OR name LIKE ? OR province LIKE ? ORDER BY center_id`).all(`%${search}%`, `%${search}%`, `%${search}%`)
        : db.prepare('SELECT center_id, name, province FROM centers ORDER BY center_id').all();
      if (rows.length === 0) {
        console.log('No centers found. Run `node cli.js import-centers` first.');
        return;
      }
      for (const row of rows) console.log(`${row.center_id}\t${row.name}\t${row.province}`);
    } finally {
      db.close();
    }
    return;
  }
  if (command === 'issue') {
    const { options } = parseOptions(args);
    await issue(options);
    return;
  }
  if (command === 'verify') {
    const code = args.join(' ').trim();
    if (!code) throw new Error('Usage: node cli.js verify <license-code>');
    await verifyLicense(code);
    return;
  }
  if (command === 'list') {
    const db = openDatabase();
    try {
      const includeCodes = args.includes('--include-codes');
      const rows = db.prepare(`
        SELECT license_id, center_id, center_name, province, license_type, issued_at, expires_at, buyer_name, buyer_phone${includeCodes ? ', license_code' : ''}
        FROM licenses ORDER BY issued_at DESC
      `).all();
      if (args.includes('--json')) {
        console.log(JSON.stringify(rows));
        return;
      }
      if (rows.length === 0) {
        console.log('هنوز لایسنسی صادر نشده است.');
        return;
      }
      for (const row of rows) {
        console.log(`${row.center_name} (${row.center_id}) — ${row.province} | ${formatLicenseType(row.license_type)} | ${formatJalaliDate(row.issued_at)} | ${row.expires_at ? formatJalaliDate(row.expires_at) : 'بدون انقضا'} | ${row.buyer_name ?? 'بدون نام خریدار'}`);
      }
    } finally {
      db.close();
    }
    return;
  }
  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
