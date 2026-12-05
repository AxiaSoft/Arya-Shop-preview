<?php
/**
 * Arya Shop — secure installer (SEC-04, SEC-05, SEC-14).
 *
 * CLI (recommended):
 *   php install.php --db-host=127.0.0.1 --db-name=arya_store --db-user=arya \
 *                   --db-pass=secret --app-url=https://shop.example.com \
 *                   --admin-email=owner@example.com [--admin-password=…]
 *
 * Web (only when the ARYA_INSTALL_TOKEN environment variable is set):
 *   POST /install.php  with install_token, db_*, app_url, admin_email …
 *
 * The installer writes the configuration OUTSIDE the web root, creates the
 * schema, creates exactly one superadmin (with a random password if none is
 * supplied) and then locks itself.
 */
declare(strict_types=1);

require_once __DIR__ . '/includes/compat.php';
require_once __DIR__ . '/includes/config.php';


$isCli = PHP_SAPI === 'cli';
$lockFile = dirname(ARYA_ROOT) . '/arya-config/installed.lock';

/** @param array<string,mixed> $data */
function install_out(array $data, int $status = 200): void
{
    global $isCli;
    if ($isCli) {
        foreach ($data as $key => $value) {
            if (is_scalar($value) || $value === null) {
                fwrite(STDOUT, str_pad((string) $key, 18) . ': ' . (string) $value . PHP_EOL);
            }
        }
        exit($status >= 400 ? 1 : 0);
    }
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function install_fail(string $message, int $status = 400): void
{
    install_out(['ok' => false, 'msg' => $message], $status);
}

// ── Input ───────────────────────────────────────────────────────────────────
$in = [];
if ($isCli) {
    foreach (array_slice($argv, 1) as $arg) {
        if (preg_match('/^--([a-z0-9-]+)=(.*)$/i', $arg, $m)) {
            $in[str_replace('-', '_', $m[1])] = $m[2];
        } elseif ($arg === '--force') {
            $in['force'] = '1';
        }
    }
} else {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        install_fail('این فایل فقط با درخواست POST قابل استفاده است.', 405);
    }
    $token = getenv('ARYA_INSTALL_TOKEN');
    if (!is_string($token) || strlen($token) < 32) {
        install_fail('نصب از طریق وب غیرفعال است. نصاب را از خط فرمان اجرا کنید.', 403);
    }
    $raw = file_get_contents('php://input');
    $json = json_decode((string) $raw, true);
    $in = is_array($json) ? $json : $_POST;
    if (!isset($in['install_token']) || !hash_equals($token, (string) $in['install_token'])) {
        install_fail('توکن نصب نامعتبر است.', 403);
    }
}

if (is_file(arya_config_path()) && empty($in['force'])) {
    install_fail('سایت قبلاً نصب شده است. برای نصب مجدد از --force استفاده کنید (خطرناک).', 409);
}

$host = trim((string) ($in['db_host'] ?? '127.0.0.1'));
$port = (int) ($in['db_port'] ?? 3306);
$name = trim((string) ($in['db_name'] ?? ''));
$user = trim((string) ($in['db_user'] ?? ''));
$pass = (string) ($in['db_pass'] ?? '');
$appUrl = rtrim(trim((string) ($in['app_url'] ?? '')), '/');
$adminEmail = mb_strtolower(trim((string) ($in['admin_email'] ?? '')));
$adminName = trim((string) ($in['admin_name'] ?? 'مدیر اصلی')) ?: 'مدیر اصلی';
$adminPassword = (string) ($in['admin_password'] ?? '');
$paymentMode = (string) ($in['payment_mode'] ?? 'sandbox');

if ($name === '' || $user === '') {
    install_fail('نام دیتابیس و نام کاربری الزامی است.');
}
if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $name)) {
    install_fail('نام دیتابیس فقط می‌تواند شامل حروف انگلیسی، عدد و _ باشد.');
}
if (!filter_var($adminEmail, FILTER_VALIDATE_EMAIL)) {
    install_fail('ایمیل مدیر اصلی نامعتبر است.');
}
if ($appUrl === '' || !preg_match('#^https?://#i', $appUrl)) {
    install_fail('آدرس سایت (app_url) باید با http:// یا https:// شروع شود.');
}
if (!in_array($paymentMode, ['disabled', 'sandbox', 'zarinpal'], true)) {
    install_fail('حالت پرداخت نامعتبر است.');
}
if ($adminPassword !== '' && mb_strlen($adminPassword) < 12) {
    install_fail('رمز مدیر باید حداقل ۱۲ کاراکتر باشد.');
}

$generatedPassword = null;
if ($adminPassword === '') {
    $generatedPassword = 'Arya-' . bin2hex(random_bytes(6)) . '-' . random_int(1000, 9999);
    $adminPassword = $generatedPassword;
}

// ── Database ────────────────────────────────────────────────────────────────
try {
    $root = new PDO("mysql:host={$host};port={$port};charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    ]);
    $root->exec("CREATE DATABASE IF NOT EXISTS `{$name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

    $pdo = new PDO("mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
} catch (PDOException $e) {
    install_fail('اتصال به MySQL ناموفق بود. مشخصات را بررسی کنید.', 500);
}

// Every schema/*.sql file, in filename order (001_init, 002_coupons, …).
$schemaFiles = glob(__DIR__ . '/schema/*.sql') ?: [];
sort($schemaFiles, SORT_STRING);
if ($schemaFiles === []) {
    install_fail('فایل schema/001_init.sql یافت نشد.', 500);
}

foreach ($schemaFiles as $schemaFile) {
    $sql = (string) file_get_contents($schemaFile);
    foreach (preg_split('/;\s*\n/', $sql) as $statement) {
        $statement = trim($statement);
        if ($statement === '' || strpos($statement, '--') === 0) {
            continue;
        }
        try {
            $pdo->exec($statement);
        } catch (PDOException $e) {
            // 1060 = duplicate column, 1050 = table exists: the migration already ran.
            $code = (int) ($e->errorInfo[1] ?? 0);
            if ($code === 1060 || $code === 1050) {
                continue;
            }
            install_fail(
                'اجرای ساختار جدول‌ها ناموفق بود (' . basename($schemaFile) . '): ' . substr($e->getMessage(), 0, 200),
                500
            );
        }
    }
}

// ── Bootstrap admin ─────────────────────────────────────────────────────────
$adminExists = (int) $pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn();
if ($adminExists === 0) {
    $hash = password_hash($adminPassword, defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT);
    $stmt = $pdo->prepare(
        "INSERT INTO admins (id, name, email, password_hash, role, two_factor_enabled, created_at)
         VALUES (:id, :name, :email, :hash, 'superadmin', 0, UTC_TIMESTAMP())"
    );
    $stmt->execute([
        ':id' => bin2hex(random_bytes(13)),
        ':name' => $adminName,
        ':email' => $adminEmail,
        ':hash' => $hash,
    ]);
}

// ── Configuration file (outside the web root) ───────────────────────────────
$configPath = arya_config_path();
$configDir = dirname($configPath);
if (!is_dir($configDir) && !@mkdir($configDir, 0700, true)) {
    install_fail('ساخت پوشه پیکربندی ناموفق بود: ' . $configDir, 500);
}

$key = base64_encode(random_bytes(32));
$template = "<?php\n"
    . "// Arya Shop configuration — generated " . gmdate('c') . "\n"
    . "// Keep this file OUTSIDE the web root and never commit it.\n"
    . "return [\n"
    . "    'app' => [\n"
    . "        'env' => 'production',\n"
    . "        'url' => " . var_export($appUrl, true) . ",\n"
    . "        'debug' => false,\n"
    . "        'timezone' => 'Asia/Tehran',\n"
    . "        'allowed_origins' => [],\n"
    . "    ],\n"
    . "    'db' => [\n"
    . "        'host' => " . var_export($host, true) . ",\n"
    . "        'port' => " . (int) $port . ",\n"
    . "        'name' => " . var_export($name, true) . ",\n"
    . "        'user' => " . var_export($user, true) . ",\n"
    . "        'pass' => " . var_export($pass, true) . ",\n"
    . "    ],\n"
    . "    'key' => " . var_export($key, true) . ",\n"
    . "    'storage' => " . var_export(dirname(ARYA_ROOT) . '/arya-storage', true) . ",\n"
    . "    'payment' => [\n"
    . "        'mode' => " . var_export($paymentMode, true) . ",\n"
    . "        'amount_unit' => 'rial',\n"
    . "        'zarinpal' => ['merchant_id' => ''],\n"
    . "    ],\n"
    . "    'mail' => ['transport' => 'file', 'from' => '', 'host' => '', 'port' => 587, 'user' => '', 'pass' => '', 'secure' => 'tls'],\n"
    . "    'sms' => ['transport' => 'file'],\n"
    . "    'commerce' => ['free_shipping_threshold' => 500000, 'flat_shipping' => 30000],\n"
    . "    'security' => [\n"
    . "        'session_name' => 'arya_sid',\n"
    . "        'session_lifetime' => 1800,\n"
    . "        'admin_idle' => 900,\n"
    . "        'otp_ttl' => 300,\n"
    . "        'reset_ttl' => 1800,\n"
    . "        'trusted_proxies' => [],\n"
    . "    ],\n"
    . "];\n";

if (@file_put_contents($configPath, $template) === false) {
    install_fail('نوشتن فایل پیکربندی ناموفق بود: ' . $configPath, 500);
}
@chmod($configPath, 0600);

$storage = dirname(ARYA_ROOT) . '/arya-storage';
foreach (['', '/logs', '/outbox', '/sessions'] as $sub) {
    if (!is_dir($storage . $sub)) {
        @mkdir($storage . $sub, 0700, true);
    }
}
@file_put_contents($lockFile, gmdate('c') . "\n");
@chmod($lockFile, 0600);

install_out([
    'ok' => true,
    'msg' => 'نصب با موفقیت انجام شد.',
    'config' => $configPath,
    'admin_email' => $adminEmail,
    'admin_password' => $generatedPassword ?? '(همان رمزی که وارد کردید)',
    'payment_mode' => $paymentMode,
    'next_steps' => 'فایل install.php را از سرور حذف کنید و HTTPS را فعال نگه دارید.',
]);
