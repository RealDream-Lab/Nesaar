<?php
declare(strict_types=1);

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

require_once __DIR__ . '/../includes/license_guard.php';
require_once __DIR__ . '/db_init.php';
require_once __DIR__ . '/../includes/csrf_protection.php';
require_once __DIR__ . '/../includes/audit_log.php';

header('Content-Type: application/json; charset=utf-8');
csrf_enforce();

$input = json_decode(file_get_contents('php://input') ?: '', true);
if (!is_array($input)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'داده‌های درخواست نامعتبر است.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$licenseCode = trim((string)($input['LicenseCode'] ?? ''));
if ($licenseCode === '' || strlen($licenseCode) > 5000) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'کد کامل لایسنس را وارد کنید.'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $claims = license_guard_verify_code($licenseCode);
    if ($claims['expiresAt'] !== null && new DateTimeImmutable($claims['expiresAt']) <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
        throw new InvalidArgumentException('اعتبار این لایسنس به پایان رسیده است.');
    }

    $pdo->beginTransaction();
    $configStmt = $pdo->query("SELECT ConfigName, ConfigValue FROM Config WHERE ConfigName IN ('IsInit','SaadCode','LicenseToken','AdminPasswordHash','RecipientPassword')");
    $config = [];
    while ($row = $configStmt->fetch(PDO::FETCH_ASSOC)) {
        $config[$row['ConfigName']] = (string)$row['ConfigValue'];
    }
    $isExistingInstall = ($config['IsInit'] ?? 'NO') === 'YES';
    $legacyToken = trim($config['LicenseToken'] ?? '');
    $legacyMigration = $isExistingInstall && $legacyToken !== '' && empty($config['AdminPasswordHash']);

    if (!$legacyMigration && empty($config['AdminPasswordHash'])) {
        $adminPassword = (string)($input['AdminPassword'] ?? '');
        if (strlen($adminPassword) < 12 || strlen($adminPassword) > 200) {
            throw new InvalidArgumentException('رمز مدیریت باید حداقل ۱۲ نویسه داشته باشد.');
        }
        $adminPasswordHash = password_hash($adminPassword, PASSWORD_DEFAULT);
        $recipientPassword = bin2hex(random_bytes(12));
    } elseif ($legacyMigration) {
        $adminPasswordHash = password_hash(strrev($legacyToken), PASSWORD_DEFAULT);
        $recipientPassword = '';
        $chars = preg_split('//u', strrev($legacyToken), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        foreach ($chars as $index => $character) {
            if ($index % 2 === 0) {
                $recipientPassword .= $character;
            }
        }
        if ($recipientPassword === '') {
            throw new RuntimeException('انتقال اطلاعات ورود نصب قدیمی ناموفق بود.');
        }
    } else {
        $adminPasswordHash = $config['AdminPasswordHash'];
        $recipientPassword = $config['RecipientPassword'] ?? '';
        if ($recipientPassword === '') {
            $recipientPassword = bin2hex(random_bytes(12));
        }
    }

    $preservedCredentials = $legacyMigration || !empty($config['AdminPasswordHash']);
    $centerId = (string)$claims['centerId'];
    $saadCode = trim($config['SaadCode'] ?? '');
    if (!$isExistingInstall || $saadCode === '') {
        $saadCode = $centerId;
    }
    if ($isExistingInstall && $saadCode !== $centerId) {
        throw new InvalidArgumentException('این کد لایسنس برای مرکز دیگری صادر شده و با مرکز پیکربندی‌شدهٔ این نصب مطابقت ندارد.');
    }
    if (!preg_match('/^\d{4}$/', $saadCode)) {
        throw new InvalidArgumentException('کد مرکز برنامه باید چهاررقمی باشد؛ این لایسنس برای یک شناسهٔ مرکز چهاررقمی صادر نشده است.');
    }

    $stmt = $pdo->prepare('INSERT INTO LicenseActivation (ID, LicenseCode, LicenseId, CenterID, CenterName, Province, LicenseType, IssuedAt, ExpiresAt) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE LicenseCode = VALUES(LicenseCode), LicenseId = VALUES(LicenseId), CenterID = VALUES(CenterID), CenterName = VALUES(CenterName), Province = VALUES(Province), LicenseType = VALUES(LicenseType), IssuedAt = VALUES(IssuedAt), ExpiresAt = VALUES(ExpiresAt)');
    $stmt->execute([
        $licenseCode,
        $claims['licenseId'],
        $claims['centerId'],
        $claims['centerName'],
        $claims['province'],
        $claims['type'],
        (new DateTimeImmutable($claims['issuedAt']))->format('Y-m-d H:i:s'),
        $claims['expiresAt'] === null ? null : (new DateTimeImmutable($claims['expiresAt']))->format('Y-m-d H:i:s'),
    ]);

    $universityName = trim($claims['centerName']);
    if (!preg_match('/^دانشگاه پیام نور(?:\s|$)/u', $universityName)) {
        $universityName = 'دانشگاه پیام نور ' . $universityName;
    }

    $configValues = [
        'University' => $universityName,
        'SaadCode' => $saadCode,
        'IsInit' => 'YES',
        'AdminPasswordHash' => $adminPasswordHash,
        'RecipientPassword' => $recipientPassword,
    ];
    $upsert = $pdo->prepare('INSERT INTO Config (ConfigName, ConfigValue) VALUES (?, ?) ON DUPLICATE KEY UPDATE ConfigValue = VALUES(ConfigValue)');
    foreach ($configValues as $name => $value) {
        $upsert->execute([$name, $value]);
    }
    if ($legacyToken !== '') {
        $pdo->prepare("DELETE FROM Config WHERE ConfigName = 'LicenseToken'")->execute();
    }

    $pdo->commit();
    try {
        audit_log_license($pdo, 'offline_license_activated', 'success', [
            'license_id' => $claims['licenseId'],
            'center_id' => $claims['centerId'],
            'license_type' => $claims['type'],
            'migrated_legacy_auth' => $legacyMigration,
        ]);
    } catch (Throwable $auditError) {
        error_log('License activation audit log failed: ' . $auditError->getMessage());
    }

    echo json_encode([
        'success' => true,
        'centerName' => $claims['centerName'],
        'universityName' => $universityName,
        'centerId' => $claims['centerId'],
        'type' => $claims['type'],
        'expiresAt' => $claims['expiresAt'],
        'preservedCredentials' => $preservedCredentials,
        'adminUsername' => 'admin' . $saadCode,
        'message' => $preservedCredentials
            ? 'لایسنس با موفقیت فعال شد. رمزهای ورود قبلی حفظ شدند.'
            : 'رمز مدیریت همان رمزی است که خودتان وارد کردید. رمز Recipient را می‌توانید از داخل برنامه دریافت کنید.',
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (InvalidArgumentException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('License activation failed: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'فعال‌سازی انجام نشد. تنظیم کلید عمومی و اتصال پایگاه داده را بررسی کنید.'], JSON_UNESCAPED_UNICODE);
}
