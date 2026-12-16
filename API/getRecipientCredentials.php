<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/../includes/license_guard.php';
require_once __DIR__ . '/../includes/admin_session.php';
require_once 'db_init.php';

$license = license_guard_validate(false);
if ($license['valid'] !== true) {
    license_guard_respond_forbidden($license['message'] ?? 'License validation failed');
}

admin_session_require($pdo);

try {
    $stmt = $pdo->prepare("SELECT ConfigValue FROM Config WHERE ConfigName = 'RecipientPassword' LIMIT 1");
    $stmt->execute();
    $recipientPassword = (string)($stmt->fetchColumn() ?: '');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'خطا در دریافت اطلاعات ورود'], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($recipientPassword === '') {
    http_response_code(409);
    echo json_encode(['success' => false, 'error' => 'رمز Recipient تنظیم نشده است'], JSON_UNESCAPED_UNICODE);
    exit;
}

echo json_encode([
    'success' => true,
    'username' => 'Recipient',
    'password' => $recipientPassword,
], JSON_UNESCAPED_UNICODE);
