<?php
/**
 * Offline Ed25519 license verification for the Nesaar application.
 * The signing private key must never be present on the customer server.
 */

declare(strict_types=1);

require_once __DIR__ . '/../API/db_init.php';
require_once __DIR__ . '/rate_limit.php';
require_once __DIR__ . '/audit_log.php';

function license_guard_enforce_api(): array
{
    $result = license_guard_validate();
    if ($result['valid'] === true) {
        return $result;
    }

    $script = basename((string)($_SERVER['SCRIPT_NAME'] ?? ''));
    if (($result['setupMode'] ?? false) === true || ($result['needsActivation'] ?? false) === true) {
        if (in_array($script, ['getConfig.php', 'updateConfig.php'], true)) {
            return $result;
        }
    }

    license_guard_respond_forbidden(
        $result['message'] ?? 'License validation failed',
        !empty($result['setupMode'])
    );
    return $result;
}

/** Validate the locally stored signed license. No network requests are made. */
function license_guard_validate(bool $forceRefresh = false): array
{
    global $pdo;

    if (!($pdo instanceof PDO)) {
        return ['valid' => false, 'message' => 'ارتباط با پایگاه داده برقرار نیست.'];
    }

    try {
        $isInitStmt = $pdo->query("SELECT ConfigValue FROM Config WHERE ConfigName = 'IsInit' LIMIT 1");
        $isInit = (string)($isInitStmt->fetchColumn() ?: 'NO');
        if ($isInit !== 'YES') {
            return ['valid' => false, 'setupMode' => true, 'message' => 'راه‌اندازی اولیه انجام نشده است.'];
        }

        $stmt = $pdo->query('SELECT LicenseCode FROM LicenseActivation WHERE ID = 1 LIMIT 1');
        $code = $stmt->fetchColumn();
        if (!is_string($code) || trim($code) === '') {
            return ['valid' => false, 'setupMode' => true, 'message' => 'لایسنس هنوز فعال نشده است.'];
        }

        $claims = license_guard_verify_code($code);
        $expiresAt = $claims['expiresAt'];
        if ($expiresAt !== null && new DateTimeImmutable($expiresAt) <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
            return [
                'valid' => false,
                'needsActivation' => true,
                'message' => 'اعتبار لایسنس یک‌ساله به پایان رسیده است. برای ادامه، کد تمدید را وارد کنید.',
                'licenceType' => $claims['type'],
                'expiresAt' => $expiresAt,
            ];
        }

        return [
            'valid' => true,
            'message' => 'لایسنس معتبر است.',
            'licenceType' => $claims['type'],
            'centerId' => $claims['centerId'],
            'centerName' => $claims['centerName'],
            'expiresAt' => $expiresAt,
        ];
    } catch (Throwable $e) {
        error_log('Local license verification failed: ' . $e->getMessage());
        return ['valid' => false, 'needsActivation' => true, 'message' => 'اعتبار لایسنس تأیید نشد. کد معتبر یا کلید عمومی را بررسی کنید.'];
    }
}

/** Verify and return the exact signed payload claims from an NSR1 code. */
function license_guard_verify_code(string $code): array
{
    if (!function_exists('sodium_crypto_sign_verify_detached')) {
        throw new RuntimeException('PHP Sodium extension is required.');
    }

    $parts = explode('.', trim($code));
    if (count($parts) !== 3 || $parts[0] !== 'NSR1') {
        throw new InvalidArgumentException('قالب کد لایسنس معتبر نیست.');
    }

    $payloadBytes = license_guard_decode_base64url($parts[1]);
    $signature = license_guard_decode_base64url($parts[2]);
    if (strlen($signature) !== SODIUM_CRYPTO_SIGN_BYTES) {
        throw new InvalidArgumentException('امضای کد لایسنس معتبر نیست.');
    }

    $publicKeyB64 = trim((string)(getenv('LICENSE_PUBLIC_KEY_B64') ?: ''));
    $publicKey = base64_decode($publicKeyB64, true);
    if ($publicKey === false || strlen($publicKey) !== SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) {
        throw new RuntimeException('کلید عمومی لایسنس در تنظیم LICENSE_PUBLIC_KEY_B64 تعریف نشده یا نامعتبر است.');
    }
    if (!sodium_crypto_sign_verify_detached($signature, $payloadBytes, $publicKey)) {
        throw new InvalidArgumentException('امضای لایسنس معتبر نیست.');
    }

    try {
        $claims = json_decode($payloadBytes, true, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException $e) {
        throw new InvalidArgumentException('محتوای امضاشدهٔ لایسنس JSON معتبر نیست.');
    }
    if (!is_array($claims)
        || ($claims['version'] ?? null) !== 1
        || !is_string($claims['licenseId'] ?? null)
        || !preg_match('/^[0-9a-f-]{36}$/i', $claims['licenseId'])
        || !is_int($claims['centerId'] ?? null)
        || $claims['centerId'] < 1000
        || $claims['centerId'] > 9999
        || !is_string($claims['centerName'] ?? null)
        || trim($claims['centerName']) === ''
        || !is_string($claims['province'] ?? null)
        || !in_array($claims['type'] ?? null, ['permanent', 'annual'], true)
        || !license_guard_is_iso_date($claims['issuedAt'] ?? null)) {
        throw new InvalidArgumentException('اطلاعات امضاشدهٔ لایسنس ناقص یا نامعتبر است.');
    }

    $expiresAt = $claims['expiresAt'] ?? null;
    if ($claims['type'] === 'permanent') {
        if ($expiresAt !== null) {
            throw new InvalidArgumentException('تاریخ انقضای لایسنس دائمی نامعتبر است.');
        }
    } elseif (!license_guard_is_iso_date($expiresAt) || new DateTimeImmutable($expiresAt) <= new DateTimeImmutable($claims['issuedAt'])) {
        throw new InvalidArgumentException('تاریخ انقضای لایسنس سالانه نامعتبر است.');
    }

    $issuedAt = new DateTimeImmutable($claims['issuedAt']);
    $latestAllowedIssueTime = new DateTimeImmutable('now', new DateTimeZone('UTC'));
    $latestAllowedIssueTime = $latestAllowedIssueTime->modify('+5 minutes');
    if ($issuedAt > $latestAllowedIssueTime) {
        throw new InvalidArgumentException('تاریخ صدور لایسنس در آینده است.');
    }

    return $claims;
}

function license_guard_decode_base64url(string $value): string
{
    if ($value === '' || !preg_match('/^[A-Za-z0-9_-]+$/', $value)) {
        throw new InvalidArgumentException('دادهٔ کد لایسنس معتبر نیست.');
    }
    $decoded = base64_decode(strtr($value, '-_', '+/') . str_repeat('=', (4 - strlen($value) % 4) % 4), true);
    if ($decoded === false || rtrim(strtr(base64_encode($decoded), '+/', '-_'), '=') !== $value) {
        throw new InvalidArgumentException('دادهٔ کد لایسنس قابل خواندن نیست.');
    }
    return $decoded;
}

function license_guard_is_iso_date(mixed $value): bool
{
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/', $value)) {
        return false;
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s.v\Z', $value, new DateTimeZone('UTC'));
    return $date instanceof DateTimeImmutable && $date->format('Y-m-d\TH:i:s.v\Z') === $value;
}

function license_guard_respond_forbidden(string $message, bool $setupRequired = false): void
{
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'error' => 'license_forbidden',
        'message' => $message,
        'setupRequired' => $setupRequired,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
