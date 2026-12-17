<?php
require_once __DIR__ . '/../includes/license_guard.php';
require_once __DIR__ . '/db_init.php';

header('Content-Type: application/json; charset=utf-8');

$licenseStatus = license_guard_enforce_api();

try {
    $stmt = $pdo->query("SELECT ConfigName, ConfigValue FROM Config");
    $config = [];
    $hasAdminPasswordHash = false;
    $hasLegacyAuthToken = false;
    while ($row = $stmt->fetch()) {
        if ($row['ConfigName'] === 'AdminPasswordHash') $hasAdminPasswordHash = trim((string)$row['ConfigValue']) !== '';
        if ($row['ConfigName'] === 'LicenseToken') $hasLegacyAuthToken = trim((string)$row['ConfigValue']) !== '';
        if (in_array($row['ConfigName'], ['LicenseToken', 'AdminPasswordHash', 'RecipientPassword'], true)) {
            continue;
        }
        $config[$row['ConfigName']] = $row['ConfigValue'];
    }
    $activation = $pdo->query('SELECT LicenseType, ExpiresAt FROM LicenseActivation WHERE ID = 1 LIMIT 1')->fetch(PDO::FETCH_ASSOC);
    $config['LicenseActivated'] = $activation ? 'YES' : 'NO';
    $config['LicenseNeedsActivation'] = !empty($licenseStatus['needsActivation']) ? 'YES' : 'NO';
    $config['LicenseNeedsAdminPassword'] = empty($config['IsInit']) || $config['IsInit'] !== 'YES'
        ? 'YES'
        : ((!$hasAdminPasswordHash && !$hasLegacyAuthToken) ? 'YES' : 'NO');
    echo json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Exception $e) {
    echo json_encode(['error' => 'خطا در دریافت تنظیمات']);
}
?>