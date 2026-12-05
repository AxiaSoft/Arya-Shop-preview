<?php
/**
 * Arya Shop — request bootstrap.
 *
 * Responsibilities: configuration, error handling, security headers,
 * session hardening, CORS policy, JSON request/response helpers.
 *
 * Every public entry point (api.php, install.php) requires this file first.
 */
declare(strict_types=1);

require_once __DIR__ . '/includes/compat.php';

if (!defined('ARYA_ROOT')) {
    define('ARYA_ROOT', dirname(__DIR__));
}
define('ARYA_VERSION', '2.0.0');

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/security.php';
require_once __DIR__ . '/db.php';

$__config = arya_load_config();
if ($__config === null) {
    // Not installed: no DB, no secrets, no stack traces. Point to the installer.
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    echo json_encode([
        'ok' => false,
        'code' => 'NOT_INSTALLED',
        'msg' => 'سایت هنوز نصب نشده است. مدیر سرور باید نصاب امن (install.php) را اجرا کند.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

date_default_timezone_set((string) config('app.timezone', 'Asia/Tehran'));

// ── Error handling: log everything, leak nothing ────────────────────────────
ini_set('display_errors', '0');
ini_set('log_errors', '0');
error_reporting(E_ALL);

set_error_handler(static function (int $severity, string $message, string $file = '', int $line = 0): bool {
    if (!(error_reporting() & $severity)) {
        return false;
    }
    throw new ErrorException($message, 0, $severity, $file, $line);
});

set_exception_handler(static function (Throwable $e): void {
    log_error('unhandled_exception', [
        'class' => get_class($e),
        'message' => $e->getMessage(),
        'file' => basename($e->getFile()) . ':' . $e->getLine(),
    ]);
    if (!headers_sent()) {
        json_error('خطای داخلی سرور. لطفاً بعداً تلاش کنید.', 500, 'INTERNAL');
    }
    exit;
});

register_shutdown_function(static function (): void {
    $error = error_get_last();
    if ($error !== null && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        log_error('fatal_error', ['message' => $error['message'], 'file' => basename($error['file']) . ':' . $error['line']]);
    }
});

/**
 * @param array<string,mixed> $context
 */
function log_error(string $event, array $context = []): void
{
    $dir = config('storage', sys_get_temp_dir()) . '/logs';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    $line = json_encode([
        'ts' => gmdate('c'),
        'event' => $event,
        'ip' => $_SERVER['REMOTE_ADDR'] ?? '',
        'uri' => substr((string) ($_SERVER['REQUEST_URI'] ?? ''), 0, 300),
        'context' => $context,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    @file_put_contents($dir . '/app-' . gmdate('Y-m-d') . '.log', $line . "\n", FILE_APPEND | LOCK_EX);
}

function is_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    return (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

// ── Security headers (SEC-13) ───────────────────────────────────────────────
if (!headers_sent()) {
    header_remove('X-Powered-By');
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: no-referrer');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    header('Cross-Origin-Resource-Policy: same-origin');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    header('Cache-Control: no-store, no-cache, must-revalidate');
    if (is_https()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }

    // ── CORS: same-origin by default, strict allow-list if configured (SEC-11) ──
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = (array) config('app.allowed_origins', []);
    if ($origin !== '') {
        if (in_array($origin, $allowed, true)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Access-Control-Allow-Credentials: true');
            header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');
            header('Vary: Origin');
        } elseif ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
            http_response_code(403);
            exit;
        }
    }

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

// ── Session hardening (SEC-09) ──────────────────────────────────────────────
if (session_status() !== PHP_SESSION_ACTIVE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_samesite', 'Lax');
    ini_set('session.gc_maxlifetime', (string) max(1800, (int) config('security.session_lifetime', 1800) * 2));

    session_name((string) config('security.session_name', 'arya_sid'));
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/**
 * Idle timeout. Admins get a shorter window than customers.
 */
function session_enforce_idle(): void
{
    $now = time();
    $isAdmin = !empty($_SESSION['admin_id']);
    $limit = $isAdmin
        ? (int) config('security.admin_idle', 900)
        : (int) config('security.session_lifetime', 1800);

    $last = (int) ($_SESSION['_last_seen'] ?? 0);
    if ($last > 0 && $now - $last > $limit) {
        $_SESSION = [];
        session_regenerate_id(true);
        if ($isAdmin) {
            json_error('نشست شما به دلیل عدم فعالیت منقضی شده است. دوباره وارد شوید.', 401, 'SESSION_EXPIRED');
        }
    }
    $_SESSION['_last_seen'] = $now;
}

// ── JSON helpers ────────────────────────────────────────────────────────────

/** @param mixed $data */
function json_ok($data = [], string $msg = 'ok'): void
{
    echo json_encode(['ok' => true, 'data' => $data, 'msg' => $msg], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $msg, int $status = 400, string $code = 'BAD_REQUEST', array $extra = []): void
{
    if (!headers_sent()) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(['ok' => false, 'code' => $code, 'msg' => $msg] + $extra, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Request payload (JSON body or form fields). @return array<string,mixed> */
function request_input(): array
{
    static $input = null;
    if (is_array($input)) {
        return $input;
    }

    $raw = file_get_contents('php://input');
    $input = [];
    if (is_string($raw) && $raw !== '') {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            $input = $decoded;
        }
    }
    if ($input === [] && $_POST !== []) {
        $input = $_POST;
    }
    return $input;
}

function require_method(string ...$methods): void
{
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    foreach ($methods as $allowed) {
        if ($method === strtoupper($allowed)) {
            return;
        }
    }
    if (!headers_sent()) {
        header('Allow: ' . implode(', ', $methods));
    }
    json_error('متد درخواست مجاز نیست.', 405, 'METHOD_NOT_ALLOWED');
}

/** Wrap a handler so validation errors become clean 422 responses. */
function handle(callable $fn): void
{
    try {
        $result = $fn();
        if ($result !== null) {
            json_ok($result);
        }
    } catch (ValidationError $e) {
        json_error($e->getMessage(), 422, 'VALIDATION', ['field' => $e->field]);
    }
}
