<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — Backend API (چندنماته، امن‌سازی‌شده)
// File: Db.php
// ═══════════════════════════════════════════════════════════════
// این نسخه نسبت به نسخه قبلی:
//
// ۱) پشتیبانی از همه دیتابیس‌ها از طریق لایه‌ی PDO (includes/db_engine.php):
//    MySQL/MariaDB (پیش‌فرض)، PostgreSQL، SQLite، SQL Server.
//    گویش هر موتور (DDL، upsert، نقل‌قول شناسه‌ها) خودکار ترجمه می‌شود.
//
// ۲) پشتیبانی از پنل‌های میزبانی هنگام نصب (includes/panels.php):
//    cPanel (UAPI) ، DirectAdmin (API2) ، Plesk (XML API) و حالت دستی.
//    ویزارد می‌تواند دیتابیس+کاربر+دسترسی را خودش در پنل بسازد.
//
// ۳) رفع اشکالات امنیتی (SECURITY-REPORT.md را ببینید):
//    • حذف CORS ستاره‌دار + حذف ارسال جزئیات خطای اتصال دیتابیس
//    • مقایسه‌ی امن رمز/توکن/OTP با hash_equals و timing-safe
//    • شمارش تلاش (rate limit) برای ورود، ثبت‌نام، نصب و پنل
//    • توکن CSRF برای عملیات وابسته به سشن
//    • هاردنینگ سشن (HttpOnly/SameSite/Strict + چرخش شناسه پس از ورود)
//    • حذف OTP از پاسخ (فقط در DEMO_MODE) + هش‌شدن OTP در سشن
//    • حذف رمزهای عبور از خروجی کوئری‌ها (password_hash در هیچ
//      پاسخ GET برای عموم نیست)
//    • سیاست دسترسی به هر جدول (products: خواندن عمومی/نوشتن فقط ادمین،
//      users: فقط اکشن‌های اختصاصی احراز هویت، …) → بستن IDOR و upsert
//    • حساب مدیر پیش‌فرض فقط در لحظه نصب ساخته می‌شود (نه هر درخواست)
//      و تا تغییر رمز اولیه، پرچم «باید رمز را عوض کنی» دارد
//    • config.php با گارد مستقیم‌خوانده‌شدن + .htaccess محافظت‌شده
//
// نکته: در حالت واقعی، برای ارسال OTP باید به سرویس پیامک/ایمیل وصل
// شوید (بخش «TODO: ارسال واقعی OTP») و DEMO_MODE را در config.php روی
// false بگذارید تا کد در پاسخ برنگردد.
// ═══════════════════════════════════════════════════════════════

define('ARYA_GUARD', 1);
define('ARYA_VERSION', '2.0.0');
define('CONFIG_FILE', __DIR__ . '/config.php');
define('OTP_TTL_SECONDS', 180);
define('OTP_MAX_ATTEMPTS', 5);

require_once __DIR__ . '/includes/compat.php';   // mbstring polyfills for minimal hosts
require_once __DIR__ . '/includes/security.php';
require_once __DIR__ . '/includes/db_engine.php';
require_once __DIR__ . '/includes/panels.php';
require_once __DIR__ . '/includes/shop_identity.php';
require_once __DIR__ . '/includes/mailer.php';
require_once __DIR__ . '/includes/sms.php';
require_once __DIR__ . '/includes/payments.php';
require_once __DIR__ . '/includes/invoice.php';
require_once __DIR__ . '/includes/shipping.php';
require_once __DIR__ . '/includes/sitemap.php';

ary_session_start();
ary_send_headers();
ary_cors_headers();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') { exit(0); }

// config را همان ابتدا بارگذاری کن تا API_SECRET و DEMO_MODE در همه‌جا
// (حتی اکشن‌های قبل از اتصال به DB) تعریف‌شده باشند.
loadConfig();

// ── Response helpers ──────────────────────────────────────────
function ok($data = [], string $msg = 'success') {
    echo json_encode(['ok' => true, 'data' => $data, 'msg' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
function fail(string $msg = 'error', int $code = 400) {
    http_response_code($code);
    echo json_encode(['ok' => false, 'msg' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}

function isConfigured(): bool { return file_exists(CONFIG_FILE); }

// هر استثنای مهارنشده → پاسخ JSON عمومی (جزئیات فقط در لاگ؛ DEMO_MODE پیام را اضافه می‌کند)
set_exception_handler(function (Throwable $e) {
    ary_log('fatal', (string) $e);
    if (!headers_sent()) http_response_code(500);
    echo json_encode(['ok' => false, 'msg' => 'خطای داخلی سرور. جزئیات در لاگ ثبت شد.'
        . (ary_demo_mode() ? ' (' . $e->getMessage() . ')' : '')], JSON_UNESCAPED_UNICODE);
    exit;
});

/** خواندن config با گاردِ ARYA_GUARD (config.php بیرون از app قابل اجرا نیست) */
function loadConfig(): bool {
    static $loaded = null;
    static $required = false;
    if ($loaded === true) return true;
    if (!isConfigured()) return $loaded = false;
    if (!$required) {                 // config ممکن است همین درخواست ساخته شده باشد
        require_once CONFIG_FILE;
        $required = true;
    }
    return $loaded = defined('DB_HOST') || defined('DB_SQLITE_PATH') || defined('DB_DRIVER');
}

/** نگاشت config.php → آرایه‌ی کانفیگ موتور */
function dbConfig(): array {
    return [
        'driver'      => defined('DB_DRIVER') ? DB_DRIVER : 'mysql',
        'host'        => defined('DB_HOST') ? DB_HOST : 'localhost',
        'port'        => defined('DB_PORT') ? DB_PORT : null,
        'dbname'      => defined('DB_NAME') ? DB_NAME : '',
        'dbuser'      => defined('DB_USER') ? DB_USER : null,
        'dbpass'      => defined('DB_PASS') ? DB_PASS : '',
        'charset'     => defined('DB_CHARSET') ? DB_CHARSET : 'utf8mb4',
        'sqlite_path' => (defined('DB_SQLITE_PATH') && DB_SQLITE_PATH) ? DB_SQLITE_PATH : (__DIR__ . '/storage/arya_store.sqlite'),
        'schema'      => defined('DB_SCHEMA') ? DB_SCHEMA : null,
        'sslmode'     => defined('DB_SSLMODE') ? DB_SSLMODE : null,
        'sslrootcert' => defined('DB_SSLROOTCERT') ? DB_SSLROOTCERT : null,
    ];
}

function engine(): AryaDbEngine {
    static $eng = null;
    if ($eng) return $eng;
    if (!loadConfig()) fail('دیتابیس هنوز پیکربندی نشده است. ابتدا از صفحه اصلی سایت، دیتابیس را متصل کنید.', 503);
    try {
        $eng = new AryaDbEngine(dbConfig());
        $eng->pdo();
        return $eng;
    } catch (Throwable $e) {
        ary_log('db', 'connection failed: ' . $e->getMessage());
        fail('اتصال به دیتابیس برقرار نشد. اطلاعات اتصال را در config.php بررسی کنید.'
            . (ary_demo_mode() ? ' (' . $e->getMessage() . ')' : ''), 500);
    }
}

function db(): PDO { return engine()->pdo(); }

// ── احراز هویت سطح فروشگاه (کوئری‌های غیراداری) ─────────────
// دو راه معتبر: توکن Bearer (کلید API) یا درخواست هم‌ریشه از مرورگر
// خودِ سایت (Origin/Referer دقیقاً همان host). دیگر str_contains نیست.
function write_guard(): void {
    // نوشتن‌ها یا با توکن API مجازند، یا same-origin + CSRF معتبر
    if (str_starts_with(ary_get_header('Authorization'), 'Bearer ')) { checkRequestAuth(); return; }
    if (!ary_is_same_origin()) fail('Unauthorized: origin', 401);
    if (!ary_csrf_valid()) fail('توکن CSRF معتبر لازم است (action=csrf).', 403);
}

function checkRequestAuth(): string {
    $auth = ary_get_header('Authorization');
    if (str_starts_with($auth, 'Bearer ')) {
        $token = substr($auth, 7);
        if (!defined('API_SECRET') || !preg_match('/^[a-f0-9]{32,128}$/i', (string) API_SECRET)
            || !hash_equals((string) API_SECRET, $token)) {
            fail('Unauthorized', 401);
        }
        return 'api';
    }
    if (!ary_is_same_origin()) fail('Unauthorized: origin', 401);
    return 'same-origin';
}

function requireAdminSession(bool $csrf = true): string {
    if (empty($_SESSION['admin_id'])) fail('Unauthorized: admin session required', 401);
    if (time() - (int) ($_SESSION['admin_auth_ts'] ?? 0) > 86400) { // عمر مطلق یک‌روزه برای نشست مدیر
        unset($_SESSION['admin_id'], $_SESSION['admin_auth_ts']);
        fail('نشست مدیر منقضی شده است؛ دوباره وارد شوید.', 401);
    }
    if ($csrf) ary_require_csrf('fail');
    return (string) $_SESSION['admin_id'];
}

function currentAdminId(): ?string { return isset($_SESSION['admin_id']) ? (string) $_SESSION['admin_id'] : null; }
function currentUserId(): ?string {
    if (empty($_SESSION['user_id'])) return null;
    if (time() - (int) ($_SESSION['auth_ts'] ?? 0) > 30 * 86400) { // عمر مطلق ۳۰ روزهٔ نشست کاربر
        unset($_SESSION['user_id'], $_SESSION['auth_ts']);
        return null;
    }
    $uid = (string) $_SESSION['user_id'];
    // پس از هر تغییر/بازنشانی رمز، سشن‌های قدیمی (احتمالاً دزدیده‌شده) باطل می‌شوند
    $ep = ary_pwd_epoch($uid);
    if ($ep > 0 && ((int) ($_SESSION['auth_ts'] ?? 0)) < $ep) {
        unset($_SESSION['user_id'], $_SESSION['auth_ts']);
        return null;
    }
    return $uid;
}

// ── ساخت جداول (idempotent) ───────────────────────────────────
function createSchema(AryaDbEngine $eng): void {
    static $done = false;
    if ($done) return;
    $eng->createSchema();
    $done = true;
}

/** آیا جدول admins ستون must_change_password را دارد؟ (ارتقای بی‌سروصدا) */
function ensureAdminUpgrade(AryaDbEngine $eng): void {
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        if ($eng->tableExists('admins') && !$eng->hasColumn('admins', 'must_change_password')) {
            $col = AryaDbEngine::quoteIdent($eng->driver, 'must_change_password');
            $t   = AryaDbEngine::quoteIdent($eng->driver, 'admins');
            $def = match ($eng->driver) {
                'mysql'  => 'TINYINT DEFAULT 0',
                'pgsql'  => 'SMALLINT DEFAULT 0',
                'sqlite' => 'INTEGER DEFAULT 0',
                default  => 'TINYINT DEFAULT 0',
            };
            $eng->pdo()->exec("ALTER TABLE $t ADD COLUMN $col $def");
        }
    } catch (Throwable $e) { ary_log('upgrade', $e->getMessage()); }
}

// ── سیاست دسترسی به جداول عمومی ───────────────────────────────
const ALLOWED_TABLES = ['products','orders','users','categories','tickets','reviews','settings','blog'];

// جداول حساس: هرگز از مسیر عمومی CRUD قابل نوشتن نیستند
const ADMIN_ONLY_TABLES = ['products','categories','settings','users','admins','blog'];

function validateTable(string $t): string {
    if (!in_array($t, ALLOWED_TABLES, true)) fail('Invalid table: ' . $t);
    return $t;
}

// ── OTP و ابزار مشترک لاگین ───────────────────────────────────
// نرمال‌سازی شماره ایران: 912…, 98912…, 0098912… → 0912…
function ary_norm_ir_phone(string $v): string {
    $p = preg_replace('/\D/', '', $v);
    if (strlen($p) === 12 && str_starts_with($p, '98')) $p = '0' . substr($p, 2);
    elseif (strlen($p) === 13 && str_starts_with($p, '0098')) $p = '0' . substr($p, 4);
    elseif (strlen($p) === 10 && str_starts_with($p, '9')) $p = '0' . $p;
    return $p;
}


// ── کلید/مقدار روی جدول settings (برای پیکربندی فروشگاه و اپاک رمز عبور) ──
function ary_setting_get(string $key): ?string {
    try {
        $eng = engine();
        if (!$eng->tableExists('settings')) return null;
        $q = AryaDbEngine::quoteIdent($eng->driver, 'settings');
        $st = $eng->pdo()->prepare('SELECT ' . AryaDbEngine::quoteIdent($eng->driver, 'value') . " AS v FROM $q WHERE " . AryaDbEngine::quoteIdent($eng->driver, 'key') . ' = ? LIMIT 1');
        $st->execute([$key]);
        $v = $st->fetchColumn();
        return $v === false ? null : (string) $v;
    } catch (Throwable $e) { return null; }
}
function ary_setting_set(string $key, string $value): void {
    $eng = engine();
    $q = AryaDbEngine::quoteIdent($eng->driver, 'settings');
    $kQ = AryaDbEngine::quoteIdent($eng->driver, 'key');
    $vQ = AryaDbEngine::quoteIdent($eng->driver, 'value');
    $up = $eng->pdo()->prepare("UPDATE $q SET $vQ = ? WHERE $kQ = ?");
    $up->execute([$value, $key]);
    if ($up->rowCount() === 0) {
        $ins = $eng->pdo()->prepare("INSERT INTO $q ($kQ, $vQ) VALUES (?, ?)");
        $ins->execute([$key, $value]);
    }
}
// اپاک رمز: هر تغییر رمز، همهٔ سشن‌های زندهٔ آن کاربر را باطل می‌کند
function ary_pwd_epoch(string $uid): int { return (int) (ary_setting_get('pwd_epoch:' . $uid) ?? '0'); }
function ary_touch_pwd_epoch(string $uid): void { ary_setting_set('pwd_epoch:' . $uid, (string) time()); }

// پیکربندی عمومی فروشگاه (زمان‌های ارسال + مبدأ نقشه) — مقدار پیش‌فرض اگر مدیر چیزی ثبت نکرده باشد
function ary_shipping_defaults(): array {
    return [
        ['id' => 'standard', 'label' => 'ارسال عادی (پست پیشتاز)', 'min_days' => 3, 'max_days' => 5, 'extra_cost' => 0,    'active' => true,  'is_default' => true],
        ['id' => 'express',  'label' => 'ارسال فوری (پیک تیپاکس)', 'min_days' => 1, 'max_days' => 2, 'extra_cost' => 45000, 'active' => true,  'is_default' => false],
        ['id' => 'economy',  'label' => 'ارسال اقتصادی (پست دولتی)', 'min_days' => 5, 'max_days' => 9, 'extra_cost' => 0,   'active' => true,  'is_default' => false],
    ];
}
function ary_shop_config(): array {
    $cfg = ['base_cost' => 30000, 'free_over' => 500000,
            'origin' => ['lat' => null, 'lng' => null, 'label' => 'مبدأ فروشگاه'],
            'shipping_options' => ary_shipping_defaults()];
    $raw = ary_setting_get('shop_config');
    if ($raw !== null && $raw !== '') {
        $j = json_decode($raw, true);
        if (is_array($j)) $cfg = array_replace_recursive($cfg, $j);
    }
    return $cfg;
}
function ary_shop_config_validate(array $in): array {
    $out = [];
    $out['base_cost'] = max(0, min(5000000, (int) ($in['base_cost'] ?? 0)));
    $out['free_over'] = max(0, min(1000000000, (int) ($in['free_over'] ?? 0)));
    $lat = $in['origin']['lat'] ?? null; $lng = $in['origin']['lng'] ?? null;
    $o = ['lat' => null, 'lng' => null, 'label' => mb_substr(ary_clean_text((string) ($in['origin']['label'] ?? ''), 80), 0, 80)];
    if ($o['label'] === '') $o['label'] = 'مبدأ فروشگاه';
    if ($lat !== null && $lat !== '' && $lng !== null && $lng !== '') {
        $fLat = (float) $lat; $fLng = (float) $lng;
        if ($fLat < -90 || $fLat > 90 || $fLng < -180 || $fLng > 180) fail('مختصات مبدأ نامعتبر است (عرض بین -۹۰ تا ۹۰ و طول بین -۱۸۰ تا ۱۸۰).');
        $o['lat'] = round($fLat, 6); $o['lng'] = round($fLng, 6);
    }
    $out['origin'] = $o;
    $mp = strtolower(trim((string) ($in['map_provider'] ?? 'osm')));
    $out['map_provider'] = in_array($mp, ['osm', 'google'], true) ? $mp : 'osm';
    $gk = preg_replace('/[^A-Za-z0-9_-]/', '', trim((string) ($in['google_maps_key'] ?? '')));
    $out['google_maps_key'] = mb_substr($gk, 0, 120);
    $rawOpts = isset($in['shipping_options']) && is_array($in['shipping_options']) ? $in['shipping_options'] : [];
    if (count($rawOpts) > 8) fail('حداکثر ۸ گزینه زمان ارسال مجاز است.');
    $seen = []; $opts = [];
    foreach ($rawOpts as $ro) {
        if (!is_array($ro)) continue;
        $id = strtolower(preg_replace('/[^a-z0-9_-]/', '', (string) ($ro['id'] ?? '')));
        if ($id === '' || mb_strlen($id) > 32) $id = 'opt_' . bin2hex(random_bytes(4));
        if (isset($seen[$id])) $id .= '_2'; $seen[$id] = 1;
        $label = mb_substr(ary_clean_text((string) ($ro['label'] ?? ''), 60), 0, 60);
        if (mb_strlen($label) < 2) continue;
        $min = max(0, min(45, (int) ($ro['min_days'] ?? 0)));
        $max = max(0, min(60, (int) ($ro['max_days'] ?? 0)));
        if ($max < $min) fail('در گزینهٔ «' . $label . '» بیشترین روز نمی‌تواند کمتر از کمترین روز باشد.');
        $opts[] = [
            'id' => $id, 'label' => $label,
            'min_days' => $min, 'max_days' => $max,
            'extra_cost' => max(0, min(5000000, (int) ($ro['extra_cost'] ?? 0))),
            'active' => !empty($ro['active']),
            'is_default' => !empty($ro['is_default']),
        ];
    }
    $act = array_values(array_filter($opts, fn($x) => $x['active']));
    if (!$act) fail('دستِ‌کم یک گزینهٔ زمان ارسال باید فعال بماند تا مشتری بتواند سفارش ثبت کند.');
    $anyDefault = array_filter($act, fn($x) => $x['is_default']);
    if (!$anyDefault) $act[0]['is_default'] = true;
    elseif (count($anyDefault) > 1) { $first = true; foreach ($opts as &$oo) { if ($oo['active'] && $oo['is_default']) { if ($first) $first = false; else $oo['is_default'] = false; } } unset($oo); }
    $out['shipping_options'] = $opts;
    return $out;
}

function rememberPendingOtp(string $key, string $id, string $otp, string $target): void {
    // ارسال واقعی کد: پیامک برای شماره، ایمیل برای نشانی — هرگز باعث شکست ورود نمی‌شود
    ary_deliver_otp($key, $otp, $target);
    $_SESSION["pending_{$key}_id"]   = $id;
    $_SESSION["pending_{$key}_otp"] = ary_otp_hash($otp);
    $_SESSION["pending_{$key}_at"]  = time();
    $_SESSION["pending_{$key}_tries"] = 0;
}

function checkPendingOtp(string $key, string $otp): array {
    if (empty($_SESSION["pending_{$key}_id"])) return [false, 'ابتدا مرحله اول ورود را انجام دهید.'];
    $age = time() - (int) ($_SESSION["pending_{$key}_at"] ?? 0);
    if ($age > OTP_TTL_SECONDS) {
        clearPending($key);
        return [false, 'کد تایید منقضی شده است. دوباره تلاش کنید.'];
    }
    $tries = (int) ($_SESSION["pending_{$key}_tries"] ?? 0);
    if ($tries >= OTP_MAX_ATTEMPTS) {
        clearPending($key);
        return [false, 'تعداد تلاش با کد اشتباه بیش از حد شد. از ابتدا وارد شوید.'];
    }
    if (!ary_otp_verify($otp, (string) $_SESSION["pending_{$key}_otp"])) {
        $_SESSION["pending_{$key}_tries"] = $tries + 1;
        return [false, 'کد تایید اشتباه است.'];
    }
    return [true, '', $_SESSION["pending_{$key}_id"]];
}

function clearPending(string $key): void {
    unset($_SESSION["pending_{$key}_id"], $_SESSION["pending_{$key}_otp"],
          $_SESSION["pending_{$key}_at"], $_SESSION["pending_{$key}_tries"]);
}

/**
 * نقطه اتصال سرویس واقعی: در این تابع (و rememberPendingOtp) به‌جای شبیه‌سازی،
 * API سرویس پیامک/ایمیل را صدا بزنید و otp_demo را حذف کنید.
 */
function otpResponse(string $otp, string $target): array {
    $data = [
        'otp_required'  => true,
        'target_masked' => ary_mask_identifier($target),
    ];
    // ⚠️ فقط در حالت آزمایشی: سرویس پیامک/ایمیل که وصل شد، DEMO_MODE=false
    if (ary_demo_mode()) $data['otp_demo'] = $otp;
    return $data;
}

// TODO: ارسال واقعی OTP — فراخوانی سرویس پیامک/ایمیل:
//   sms($target, $otp)  /  mail($target, $subject, $body)
// در صورت نبود سرویس، DEMO_MODE=true تنها گزینه است و انتشار عمومی
// با آن ممنوع است.

// ── ایمیل وضعیت سفارش ────────────────────────────────────────
// مشتری بر اساس شمارهٔ سفارش پیدا می‌شود (users.phone)؛ اگر ایمیلی نداشته
// باشد هیچ چیزی ارسال نمی‌شود و سفارش هم دست‌نخورده می‌ماند.
function ary_order_status_labels(): array {
    return [
        'pending'    => 'در انتظار پرداخت',
        'processing' => 'در حال آماده‌سازی',
        'shipped'    => 'ارسال شده',
        'delivered'  => 'تحویل شده',
        'canceled'   => 'لغو شده',
        'returned'   => 'مرجوع شده',
    ];
}

/**
 * لینک امضاشدهٔ فاکتور را برای مشتری می‌فرستد (پیامک، و اگر ایمیل داشت ایمیل).
 * هرگز خطا پرتاب نمی‌کند: پرداخت نباید به خاطر پیامک شکست بخورد.
 */
function ary_send_invoice_link(string $orderId): void
{
    try {
        if (!class_exists('Invoice')) return;
        $eng = engine();
        createSchema($eng);
        $q = static fn(string $t): string => AryaDbEngine::quoteIdent($eng->driver, $t);
        $st = $eng->pdo()->prepare('SELECT ' . $q('id') . ', ' . $q('user_name') . ', ' . $q('user_phone')
            . ', ' . $q('created_at') . ' FROM ' . $q('orders') . ' WHERE ' . $q('id') . ' = ? LIMIT 1');
        $st->execute([$orderId]);
        $order = $st->fetch();
        if (!$order) return;

        $base = '';
        try {
            $s = Payments::settings();
            $base = (string) ($s['callback_base'] ?? '');
        } catch (Throwable $e) {}
        if ($base === '') $base = Payments::guessBase();
        $base = rtrim($base, '/');
        if ($base === '') return;

        $token = Invoice::token($orderId, (string) ($order['created_at'] ?? ''));
        $link = $base . '/invoice?id=' . rawurlencode($orderId) . '&t=' . $token;
        $phone = (string) ($order['user_phone'] ?? '');

        if ($phone !== '' && class_exists('Sms')) {
            try {
                Sms::send($phone, 'پرداخت سفارش ' . $orderId . ' تأیید شد. فاکتور: ' . $link, 'order_status');
            } catch (Throwable $e) { ary_log('invoice_sms', $e->getMessage()); }
        }

        if ($phone !== '' && class_exists('Mailer')) {
            $su = $eng->pdo()->prepare('SELECT ' . $q('email') . ' FROM ' . $q('users') . ' WHERE ' . $q('phone') . ' = ? LIMIT 1');
            $su->execute([$phone]);
            $email = (string) ($su->fetchColumn() ?: '');
            if ($email !== '') {
                $name = trim((string) ($order['user_name'] ?? ''));
                $body = 'سلام' . ($name !== '' ? ' ' . $name : '') . "،\n\n"
                    . 'پرداخت سفارش ' . $orderId . ' با موفقیت تأیید شد.' . "\n"
                    . 'فاکتور سفارش: ' . $link . "\n\n"
                    . 'با تشکر';
                try {
                    Mailer::send($email, 'فاکتور سفارش ' . $orderId, $body, 'order_status');
                } catch (Throwable $e) { ary_log('invoice_mail', $e->getMessage()); }
            }
        }
    } catch (Throwable $e) {
        ary_log('invoice_link', $e->getMessage());
    }
}

function ary_mail_order_status(string $orderId, string $status): void {
    if (!defined('ARYA_GUARD') || !class_exists('Mailer')) return;
    $labels = ary_order_status_labels();
    $label = $labels[$status] ?? $status;

    $eng = engine();
    createSchema($eng);
    $q = fn(string $t) => AryaDbEngine::quoteIdent($eng->driver, $t);

    $st = $eng->pdo()->prepare('SELECT ' . $q('id') . ', ' . $q('user_name') . ', ' . $q('user_phone') . ', ' . $q('total')
        . ' FROM ' . $q('orders') . ' WHERE ' . $q('id') . ' = ? LIMIT 1');
    $st->execute([$orderId]);
    $order = $st->fetch();
    if (!$order) return;

    $phone = (string) ($order['user_phone'] ?? '');
    if ($phone === '') return;

    $name = (string) ($order['user_name'] ?? '');

    // پیامک وضعیت: مشتریانی که ایمیل ندارند هم باید خبر بگیرند (هرگز باعث شکست ذخیره نمی‌شود)
    try {
        if (class_exists('Sms') && Sms::enabled()) {
            Sms::send($phone, 'سفارش ' . $orderId . ' — ' . $label . ' | جمع: '
                . number_format((float) ($order['total'] ?? 0)) . ' تومان', 'order_status');
        }
    } catch (Throwable $e) {
        ary_log('sms_order_status', $e->getMessage());
    }

    $su = $eng->pdo()->prepare('SELECT ' . $q('email') . ' FROM ' . $q('users') . ' WHERE ' . $q('phone') . ' = ? LIMIT 1');
    $su->execute([$phone]);
    $email = (string) ($su->fetchColumn() ?: '');
    if ($email === '') return;

    $body = "سلام" . ($name !== '' ? ' ' . $name : '') . "،\n\n"
        . "وضعیت سفارش " . $orderId . " به «" . $label . "» تغییر کرد.\n\n"
        . "مبلغ سفارش: " . number_format((float) ($order['total'] ?? 0)) . " تومان\n"
        . "برای پیگیری وارد حساب کاربری خود شوید.\n\n"
        . "با تشکر";

    Mailer::send($email, 'وضعیت سفارش ' . $orderId . ' — ' . $label, $body, 'order_status');
}

// ── تحویل کد یک‌بارمصرف از کانال موجود ────────────────────────
// کد در DEMO_MODE همچنان در پاسخ برمی‌گردد (otpResponse)؛ اینجا فقط تلاش
// ارسال واقعی است. هر خطایی لاگ می‌شود و ورود را متوقف نمی‌کند.
function ary_deliver_otp(string $key, string $otp, string $target): void {
    $target = trim($target);
    if ($target === '') return;
    $isPhone = (bool) preg_match('/^0?9\d{9}$/', Sms::normalizePhone($target));
    $event = $key === 'admin' ? 'otp_admin' : ($key === 'user' ? 'otp_user' : 'password_reset');
    $text = 'کد تأیید فروشگاه آریا: ' . $otp . '\nاین کد را در اختیار دیگران نگذارید.';
    try {
        if ($isPhone) {
            if (Sms::enabled() || Sms::settings()['provider'] === 'outbox') Sms::send($target, $text, $event);
        } elseif (filter_var($target, FILTER_VALIDATE_EMAIL)) {
            Mailer::send($target, 'کد تأیید فروشگاه آریا', $text, $event === 'password_reset' ? 'password_reset' : 'test');
        }
    } catch (Throwable $e) {
        ary_log('otp_delivery', $e->getMessage());
    }
}

// ── بدنه درخواست ──────────────────────────────────────────────
// سقف مطلق حجم بدنه — کاهش سطح حملات DoS با بارهای حجیم.
// اول Content-Length بررسی می‌شود و بدنه حداکثر تا «سقف+۱ بایت» خوانده می‌شود؛
// بنابراین درخواست بزرگ حتی در محیط‌های کم‌حافظه هم قبل از parse متوقف می‌شود.
$aryaMaxBody = 8 * 1024 * 1024;
$aryaCLen = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($aryaCLen > $aryaMaxBody) fail('حجم بدنهٔ درخواست از حد مجاز (۸ مگابایت) بیشتر است.', 413);
$__in = fopen('php://input', 'rb');
$rawInput = '';
if ($__in) {
    if ($aryaCLen > 0) {
        $rawInput = (string) fread($__in, $aryaCLen); // دقیقاً به اندازه اعلامی — بدون پیش‌تخصیص
    } else {
        $rawInput = (string) fread($__in, 65536);    // بدنه chunked/بی‌length
        while (strlen($rawInput) <= $aryaMaxBody && ($ch = fread($__in, 65536)) !== false && $ch !== '') $rawInput .= $ch;
    }
    fclose($__in);
}
if (strlen($rawInput) > $aryaMaxBody) fail('حجم بدنهٔ درخواست از حد مجاز (۸ مگابایت) بیشتر است.', 413);
$rawBody = is_string($rawInput) && $rawInput !== '' ? json_decode($rawInput, true) : [];
if (!is_array($rawBody)) $rawBody = $_POST;
$action  = $_GET['action'] ?? $rawBody['action'] ?? 'getAll';

// سیل امنیتی کلی (سقف درخواست‌های تغییردهنده به ازای هر IP)
if (in_array($method, ['POST','PUT','DELETE'], true) && !in_array($action, ['status','csrf'], true)) {
    if (!ary_throttle('api:' . $action . ':' . ary_client_ip(), 90, 60)) ary_throttle_fail('fail');
}

// ═══════════════════════════════════════════════════════════════
// اکشن‌های بدون نیاز به دیتابیس: status / csrf / setup / panel_*
// ═══════════════════════════════════════════════════════════════
if ($action === 'status') {
    $out = [
        'configured'  => isConfigured(),
        'demo_mode'   => ary_demo_mode(),
        'api_version' => ARYA_VERSION,
        'drivers'     => array_keys(AryaDbEngine::SUPPORTED),
        'return_window_days' => (int) (defined('ARYA_RETURN_WINDOW_DAYS') ? ARYA_RETURN_WINDOW_DAYS : 7),
    ];
    if (isConfigured() && loadConfig()) {
        $out['db'] = ['driver' => defined('DB_DRIVER') ? DB_DRIVER : 'mysql',
                      'name'   => defined('DB_NAME') ? DB_NAME : null];
    }
    ok($out);
}

// ── پیکربندی فروشگاه: گزینه‌های زمان ارسال + مبدأ نقشه (عمومی: خواندنی / ادمین: نوشتنی) ──
if ($action === 'shop_config') {
    ok(ary_shop_config());
}
if ($action === 'shop_config_save') {
    requireAdminSession();
    $in = is_array($rawBody['config'] ?? null) ? (array) $rawBody['config'] : (array) $rawBody;
    $cfg = ary_shop_config_validate($in);
    ary_setting_set('shop_config', json_encode($cfg, JSON_UNESCAPED_UNICODE));
    ary_log('admin', 'SHOP-CONFIG saved by ' . (string) currentAdminId() . ' — ' . count($cfg['shipping_options']) . ' shipping options');
    ok($cfg, 'تنظیمات ارسال و نقشه ذخیره شد.');
}

// ── پنل پیامک: سرویس، هزینه/بخش، سقف بودجه و گزارش ارسال ──
if ($action === 'admin_sms_get') {
    requireAdminSession(false);
    ok(Sms::presentSettings());
}
if ($action === 'admin_sms_save') {
    requireAdminSession();
    $in = is_array($rawBody['settings'] ?? null) ? (array) $rawBody['settings'] : (is_array($rawBody) ? $rawBody : []);
    Sms::saveSettings($in);
    ary_log('admin', 'SMS settings saved by ' . (string) currentAdminId());
    ok(Sms::presentSettings(), 'تنظیمات پیامک ذخیره شد.');
}
if ($action === 'admin_sms_test') {
    requireAdminSession();
    $to = trim((string) ($rawBody['to'] ?? ''));
    if ($to === '') $to = (string) ($_SESSION['admin_phone'] ?? '');
    if ($to === '') {
        $st = engine()->pdo()->prepare('SELECT phone FROM admins WHERE id = ? LIMIT 1');
        $st->execute([(string) currentAdminId()]);
        $to = (string) ($st->fetchColumn() ?: '');
    }
    if ($to === '') fail('شماره‌ای برای حساب مدیر ثبت نشده است؛ ابتدا شماره را در پروفایل مدیر وارد کنید.');
    $res = Sms::send($to, 'پیام آزمایشی فروشگاه آریا — اگر این را دریافت کردید، تنظیمات پیامک درست است.', 'test');
    if (!$res['ok']) fail($res['message'], 422);
    ok(['status' => $res['status'], 'segments' => $res['segments'], 'cost' => $res['cost'], 'masked' => Sms::maskPhone($to), 'settings' => Sms::presentSettings()], $res['message']);
}

// ── درگاه پرداخت: تنظیمات (مدیر) + شروع پرداخت (مشتری) + بازگشت از درگاه ──
if ($action === 'pay_info') {
    ok(Payments::presentPublic());
}
if ($action === 'admin_pay_get') {
    requireAdminSession(false);
    ok(Payments::presentSettings());
}
if ($action === 'admin_pay_save') {
    requireAdminSession();
    $in = is_array($rawBody['settings'] ?? null) ? (array) $rawBody['settings'] : (is_array($rawBody) ? $rawBody : []);
    Payments::saveSettings($in);
    ary_log('admin', 'PAY settings saved by ' . (string) currentAdminId() . ' — gateway=' . (string) Payments::settings()['gateway']);
    ok(Payments::presentSettings(), 'تنظیمات درگاه پرداخت ذخیره شد.');
}
if ($action === 'admin_pay_check') {
    requireAdminSession(false);
    ok(Payments::diagnose());
}

if ($action === 'pay_start') {
    if (!ary_throttle('pay_start|' . ary_client_ip(), 12, 600)) ary_throttle_fail('fail');
    $orderId = trim((string) ($rawBody['order_id'] ?? ''));
    if (!ary_safe_id($orderId)) fail('شناسهٔ سفارش نامعتبر است.', 400);
    $eng = engine();
    $Q = static fn(string $t): string => AryaDbEngine::quoteIdent($eng->driver, $t);
    $st = $eng->pdo()->prepare('SELECT * FROM ' . $Q('orders') . ' WHERE ' . $Q('id') . ' = ? LIMIT 1');
    $st->execute([$orderId]);
    $order = $st->fetch();
    if (!$order) fail('سفارش یافت نشد؛ ابتدا سفارش را ثبت کنید.', 404);

    $status = (string) ($order['status'] ?? 'pending');
    if ($status === '') $status = 'pending';
    if ($status !== 'pending') fail('این سفارش در وضعیت «' . $status . '» است و پرداخت آنلاین برایش معنا ندارد.', 409);

    // مبلغ از رکورد سرور خوانده می‌شود، نه از مرورگر
    $amount = (int) ($order['total'] ?? 0);
    $cb = Payments::callbackUrl();
    $res = Payments::create(['id' => $orderId, 'amount' => $amount], $cb);
    if (empty($res['ok'])) fail((string) ($res['message'] ?? 'شروع پرداخت ناموفق بود.'), 422);

    $pid = 'pay_' . bin2hex(random_bytes(8));
    Payments::log([
        'id'        => $pid,
        'order_id'  => $orderId,
        'gateway'   => (string) $res['gateway'],
        'amount'    => $amount,
        'status'    => 'pending',
        'authority' => (string) ($res['authority'] ?? ''),
        'detail'    => 'created',
    ]);
    ary_log('payment', 'START order=' . $orderId . ' gateway=' . (string) $res['gateway'] . ' amount=' . $amount);

    ok([
        'payment_id' => $pid,
        'gateway'    => (string) $res['gateway'],
        'amount'     => $amount,
        'mode'       => (string) ($res['mode'] ?? 'redirect'),
        'redirect'   => $res['redirect'] ?? null,
        'form'       => $res['form'] ?? null,
    ]);
}

if ($action === 'pay_callback') {
    // درگاه با GET برمی‌گردد. پاسخ JSON نیست؛ کاربر باید به فروشگاه برگردد.
    $q = array_merge($_GET, $_POST);
    unset($q['action']);

    $base = Payments::settings()['callback_base'] !== ''
        ? rtrim((string) Payments::settings()['callback_base'], '/')
        : Payments::guessBase();

    $go = static function (string $state, string $orderId = '', string $msg = '') use ($base): void {
        $url = ($base !== '' ? $base : '') . '/checkout?pay=' . $state;
        if ($orderId !== '') $url .= '&order=' . rawurlencode($orderId);
        if ($msg !== '') $url .= '&msg=' . rawurlencode(mb_substr($msg, 0, 180));
        header('Location: ' . $url, true, 302);
        exit;
    };

    try {
        $eng = engine();
        $Q = static fn(string $t): string => AryaDbEngine::quoteIdent($eng->driver, $t);
        $row = null;
        foreach (['Authority', 'trackId', 'id', 'token', 'trans_id', 'refid', 'RefId', 'Token'] as $k) {
            $cand = trim((string) ($q[$k] ?? ''));
            if ($cand === '') continue;
            $st = $eng->pdo()->prepare('SELECT * FROM ' . $Q('payment_log') . ' WHERE ' . $Q('authority') . ' = ? ORDER BY created_at DESC LIMIT 1');
            $st->execute([$cand]);
            $found = $st->fetch();
            if ($found) { $row = $found; break; }
        }
        if (!$row) $go('fail', '', 'رکورد پرداخت پیدا نشد.');

        $orderId = (string) ($row['order_id'] ?? '');
        if ((string) ($row['status'] ?? '') === 'paid') {
            $go('ok', $orderId, 'این پرداخت پیش‌تر ثبت شده است.');
        }

        $result = Payments::verify([
            'gateway'   => (string) ($row['gateway'] ?? ''),
            'amount'    => (int) ($row['amount'] ?? 0),
            'authority' => (string) ($row['authority'] ?? ''),
            'order_id'  => $orderId,
        ], $q);

        $paid = !empty($result['paid']);
        $upd = $eng->pdo()->prepare(
            'UPDATE ' . $Q('payment_log') . ' SET ' . $Q('status') . ' = ?, ' . $Q('ref_id') . ' = ?, '
            . $Q('detail') . ' = ?, ' . $Q('paid_at') . ' = ? WHERE ' . $Q('id') . ' = ?'
        );
        $upd->execute([
            $paid ? 'paid' : 'failed',
            (string) ($result['refId'] ?? ''),
            mb_substr((string) ($result['message'] ?? ''), 0, 300),
            $paid ? gmdate('Y-m-d H:i:s') : null,
            (string) ($row['id'] ?? ''),
        ]);

        if ($paid) {
            // سفارش فقط اگر هنوز «در انتظار» است تغییر می‌کند — سفارش ارسال‌شده را عقب نمی‌بریم.
            $o = $eng->pdo()->prepare(
                'UPDATE ' . $Q('orders') . ' SET ' . $Q('status') . " = 'processing', "
                . $Q('payment_ref') . ' = ?, ' . $Q('payment_gateway') . ' = ?, ' . $Q('paid_at') . ' = ? '
                . 'WHERE ' . $Q('id') . " = ? AND (" . $Q('status') . " = 'pending' OR " . $Q('status') . " = '' OR " . $Q('status') . ' IS NULL)'
            );
            $o->execute([
                (string) ($result['refId'] ?? ''),
                (string) ($row['gateway'] ?? ''),
                gmdate('Y-m-d H:i:s'),
                $orderId,
            ]);
            ary_log('payment', 'PAID order=' . $orderId . ' gateway=' . (string) ($row['gateway'] ?? '') . ' ref=' . (string) ($result['refId'] ?? ''));
            // فاکتور: پیامک + ایمیل با لینک امضاشده (شکستش پرداخت را باطل نمی‌کند)
            ary_send_invoice_link($orderId);
        } else {
            ary_log('payment', 'FAILED order=' . $orderId . ' gateway=' . (string) ($row['gateway'] ?? '') . ' — ' . (string) ($result['message'] ?? ''));
        }

        $go($paid ? 'ok' : 'fail', $orderId, (string) ($result['message'] ?? ''));
    } catch (Throwable $e) {
        ary_log('payment', 'CALLBACK error — ' . $e->getMessage());
        $go('fail', '', 'خطا در بررسی پرداخت.');
    }
}

// ── نقشهٔ سایت: آدرس‌های واقعی + محصول‌ها + مقاله‌ها (XML) ──
if ($action === 'sitemap') {
    header('Content-Type: application/xml; charset=utf-8');
    header('Cache-Control: public, max-age=3600');
    header('X-Robots-Tag: noindex'); // خودِ sitemap نیازی به ایندکس ندارد
    $base = '';
    try {
        $pay = Payments::settings();
        $base = (string) ($pay['callback_base'] ?? '');
    } catch (Throwable $e) {}
    if ($base === '') {
        try { $base = Payments::guessBase(); } catch (Throwable $e) {}
    }

    $products = [];
    $posts = [];
    try {
        $eng = engine();
        createSchema($eng);
        $Q = static fn(string $t): string => AryaDbEngine::quoteIdent($eng->driver, $t);
        $products = (array) $eng->pdo()->query('SELECT ' . $Q('id') . ' FROM ' . $Q('products') . ' ORDER BY ' . $Q('created_at') . ' DESC LIMIT 2000')->fetchAll();
        $posts = (array) $eng->pdo()->query('SELECT ' . $Q('id') . ', ' . $Q('created_at') . ' FROM ' . $Q('blog') . " WHERE " . $Q('status') . " = 'published' ORDER BY " . $Q('created_at') . ' DESC LIMIT 1000')->fetchAll();
    } catch (Throwable $e) {
        ary_log('sitemap', $e->getMessage());
    }

    echo Sitemap::xml($base, $products, $posts);
    exit;
}

// ── حامل‌ها: فهرست عمومی (برای انتخاب در پنل و لینک پیگیری مشتری) ──
if ($action === 'carriers') {
    ok(['carriers' => Carriers::present()]);
}

// ── فاکتور سفارش: لینک امضاشده (صاحب سفارش یا مدیر) + صفحهٔ قابل چاپ ──
if ($action === 'invoice_link') {
    $id = trim((string) ($_GET['id'] ?? ''));
    if (!ary_safe_id($id)) fail('شناسهٔ سفارش نامعتبر است.', 400);
    $eng = engine();
    createSchema($eng);
    $Q = static fn(string $t): string => AryaDbEngine::quoteIdent($eng->driver, $t);
    $st = $eng->pdo()->prepare('SELECT * FROM ' . $Q('orders') . ' WHERE ' . $Q('id') . ' = ? LIMIT 1');
    $st->execute([$id]);
    $order = $st->fetch();
    if (!$order) fail('سفارش یافت نشد.', 404);

    if (!$isAdmin) {
        $phone = preg_replace('/\D/', '', ary_clean_text((string) ($_GET['phone'] ?? $_SESSION['user_phone'] ?? ''), 20));
        if (!ary_is_ir_phone($phone) || (string) ($order['user_phone'] ?? '') !== $phone) {
            fail('برای دریافت فاکتور باید با همان شمارهٔ ثبت سفارش وارد شده باشید.', 403);
        }
    }
    $base = Payments::settings()['callback_base'] !== ''
        ? rtrim((string) Payments::settings()['callback_base'], '/')
        : Payments::guessBase();
    $token = Invoice::token($id, (string) ($order['created_at'] ?? ''));
    ok(['url' => $base . '/invoice?id=' . rawurlencode($id) . '&t=' . $token]);
}

if ($action === 'invoice') {
    // صفحهٔ HTML است، نه JSON؛ خطاها هم به زبان انسان‌اند.
    $escape = static function (string $m): void {
        header('Content-Type: text/plain; charset=utf-8');
        echo $m;
        exit;
    };
    $id = trim((string) ($_GET['id'] ?? ''));
    $token = trim((string) ($_GET['t'] ?? ''));
    if (!ary_safe_id($id) || $token === '') {
        http_response_code(400);
        $escape('شناسهٔ سفارش یا امضای لینک نامعتبر است.');
    }
    $eng = engine();
    createSchema($eng);
    $Q = static fn(string $t): string => AryaDbEngine::quoteIdent($eng->driver, $t);
    $st = $eng->pdo()->prepare('SELECT * FROM ' . $Q('orders') . ' WHERE ' . $Q('id') . ' = ? LIMIT 1');
    $st->execute([$id]);
    $order = $st->fetch();
    if (!$order) {
        http_response_code(404);
        $escape('سفارش یافت نشد.');
    }
    if (!Invoice::tokenValid($id, (string) ($order['created_at'] ?? ''), $token)) {
        http_response_code(403);
        $escape('امضای لینک معتبر نیست. لینک فاکتور را از بخش «سفارش‌های من» دوباره بگیرید.');
    }

    $identity = [];
    try { $identity = ShopIdentity::presentPublic(ShopIdentity::load()); } catch (Throwable $e) {}
    $labels = [];
    foreach (Payments::catalog() as $g) $labels[$g['id']] = $g['label'];

    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store, max-age=0');
    header('X-Robots-Tag: noindex, nofollow');
    echo Invoice::html($order, $identity, ['gatewayLabels' => $labels]);
    exit;
}

// ── پنل ایمیل: حساب SMTP، کلید هر رویداد و گزارش ارسال ──
if ($action === 'admin_email_get') {
    requireAdminSession(false);
    ok(Mailer::presentSettings());
}
if ($action === 'admin_email_save') {
    requireAdminSession();
    $in = is_array($rawBody['settings'] ?? null) ? (array) $rawBody['settings'] : (is_array($rawBody) ? $rawBody : []);
    Mailer::saveSettings($in);
    ary_log('admin', 'EMAIL settings saved by ' . (string) currentAdminId());
    ok(Mailer::presentSettings(), 'تنظیمات ایمیل ذخیره شد.');
}
if ($action === 'admin_email_test') {
    requireAdminSession();
    $to = trim((string) ($rawBody['to'] ?? ''));
    if ($to === '') {
        $st = engine()->pdo()->prepare('SELECT email FROM admins WHERE id = ? LIMIT 1');
        $st->execute([(string) currentAdminId()]);
        $to = (string) ($st->fetchColumn() ?: '');
    }
    if ($to === '') fail('نشانی گیرنده مشخص نیست؛ یک ایمیل برای حساب مدیر ثبت نشده است.');
    $res = Mailer::send($to, 'پیام آزمایشی فروشگاه آریا', "این یک پیام آزمایشی است.\n\nاگر آن را دریافت کردید، تنظیمات ایمیل درست کار می‌کند.", 'test');
    if (!$res['ok']) fail($res['message'], 422);
    ok(['status' => $res['status'], 'masked' => Mailer::maskEmail($to), 'settings' => Mailer::presentSettings()], $res['message']);
}

// ── هویت و اطلاعات تماس فروشگاه: خواندن عمومی / نوشتن فقط مدیر ──
if ($action === 'site_info') {
    ok(['settings' => ShopIdentity::presentPublic(ShopIdentity::load())]);
}
if ($action === 'admin_site_info') {
    requireAdminSession();
    ok(ShopIdentity::presentAdmin(ShopIdentity::load()));
}
if ($action === 'admin_site_info_save') {
    requireAdminSession();
    $in = is_array($rawBody['settings'] ?? null) ? (array) $rawBody['settings']
        : (is_array($rawBody) ? $rawBody : []);
    $data = ShopIdentity::validate($in, ShopIdentity::load()); // اعتبارسنجی؛ در خطا ۴۲۲
    ShopIdentity::save($data);
    $saved = ShopIdentity::load();
    $miss = ShopIdentity::missing($saved);
    ary_log('admin', 'SHOP-IDENTITY saved by ' . (string) currentAdminId()
        . ' — missing: ' . ($miss ? implode(',', $miss) : 'none'));
    ok(ShopIdentity::presentAdmin($saved),
        $miss ? 'ذخیره شد؛ ' . count($miss) . ' مورد از اطلاعات اصلی هنوز خالی است.' : 'اطلاعات فروشگاه ذخیره شد.');
}

if ($action === 'csrf') { ok(['csrf' => ary_csrf_token()]); }

// ── تست اتصال پنل (فقط پیش از نصب) ───────────────────────────
if ($action === 'panel_probe') {
    if (isConfigured()) fail('سایت پیکربندی شده است؛ دسترسی به این اکشن بسته است.', 403);
    if (!ary_is_same_origin()) fail('Unauthorized: origin', 401);
    if (!ary_throttle('panel-probe:' . ary_client_ip(), 10, 600)) ary_throttle_fail('fail');

    $p = $rawBody['panel'] ?? [];
    $type = (string) ($p['type'] ?? 'none');
    try {
        $panel = AryaPanel::make($type, [
            'host' => $p['host'] ?? '', 'port' => $p['port'] ?? null, 'scheme' => $p['scheme'] ?? 'https',
            'user' => $p['user'] ?? '', 'pass' => $p['pass'] ?? '', 'token' => $p['token'] ?? '',
            'domain' => $p['domain'] ?? '', 'insecure' => !empty($p['insecure']),
        ]);
        $info = $panel->testConnection();
        ok($info, 'اتصال پنل برقرار است.');
    } catch (Throwable $e) {
        ary_log('panel', $e->getMessage());
        fail('اتصال پنل ناموفق بود: ' . $e->getMessage(), 502);
    }
}

// ── ساخت خودکار دیتابیس/کاربر در پنل (فقط پیش از نصب) ───────
if ($action === 'panel_provision') {
    if (isConfigured()) fail('سایت پیکربندی شده است؛ دسترسی به این اکشن بسته است.', 403);
    if (!ary_is_same_origin()) fail('Unauthorized: origin', 401);
    if (!ary_throttle('panel-prov:' . ary_client_ip(), 5, 600)) ary_throttle_fail('fail');

    $p = $rawBody['panel'] ?? [];
    $type = (string) ($p['type'] ?? '');
    if ($type === '' || $type === 'none') fail('نوع پنل مشخص نشده است.');

    $dbName = (string) ($rawBody['dbname'] ?? '');
    $dbUser = (string) ($rawBody['dbuser'] ?? '');
    $dbPass = (string) ($rawBody['dbpass'] ?? '');
    if ($dbPass === '') $dbPass = bin2hex(random_bytes(9)); // ۱۸ کاراکتر تصادفی
    if (strlen($dbPass) < 10) fail('رمز کاربر دیتابیس باید حداقل ۱۰ کاراکتر باشد.');

    try {
        $panel = AryaPanel::make($type, [
            'host' => $p['host'] ?? '', 'port' => $p['port'] ?? null, 'scheme' => $p['scheme'] ?? 'https',
            'user' => $p['user'] ?? '', 'pass' => $p['pass'] ?? '', 'token' => $p['token'] ?? '',
            'domain' => $p['domain'] ?? '', 'insecure' => !empty($p['insecure']),
        ]);
        $res = AryaPanel::provision($panel, $dbName, $dbUser, $dbPass);
        ok([
            'dbname' => $res['dbname'],
            'dbuser' => $res['dbuser'],
            'dbpass' => $res['dbpass'],          // برای پر کردن فیلدهای فرم — ذخیره در پنل نیست
            'dbhost' => $p['db_host'] ?? 'localhost',
        ], 'دیتابیس و کاربر در پنل ساخته شد. حالا اتصال را تکمیل کنید.');
    } catch (Throwable $e) {
        ary_log('panel', $e->getMessage());
        fail('ساخت دیتابیس در پنل ناموفق بود: ' . $e->getMessage(), 502);
    }
}

// ── ویزارد نصب چندموتوره ───────────────────────────────────────
if ($action === 'setup') {
    if (isConfigured()) fail('دیتابیس از قبل پیکربندی شده است. برای نصب مجدد، config.php را حذف کنید.', 409);
    if (!ary_throttle('setup:' . ary_client_ip(), 6, 600)) ary_throttle_fail('fail');

    $driver = strtolower(trim((string) ($rawBody['driver'] ?? 'mysql')));
    if (!isset(AryaDbEngine::SUPPORTED[$driver])) fail('موتور دیتابیس نامعتبر است: ' . $driver);
    if (!AryaDbEngine::isDriverAvailable($driver)) {
        fail('پشتیبانی PHP از این موتور فعال نیست (' . AryaDbEngine::SUPPORTED[$driver]['needs'][0] . ' را روی سرور فعال کنید).');
    }

    $host   = trim((string) ($rawBody['host']   ?? $_POST['host']   ?? ''));
    $port   = (int) ($rawBody['port'] ?? $_POST['port'] ?? 0);
    $dbname = trim((string) ($rawBody['dbname'] ?? $_POST['dbname'] ?? ''));
    $dbuser = trim((string) ($rawBody['dbuser'] ?? $_POST['dbuser'] ?? ''));
    $dbpass = (string) ($rawBody['dbpass'] ?? $_POST['dbpass'] ?? '');
    $schema = trim((string) ($rawBody['schema'] ?? ''));
    $sqlitePath = trim((string) ($rawBody['sqlite_path'] ?? ''));
    $demoMode = array_key_exists('demo_mode', $rawBody) ? (bool) $rawBody['demo_mode'] : true;

    // ── Supabase: ساخت خودکار میزبان/پورت/کاربر + اجبار TLS ──
    $sslmode = strtolower(trim((string) ($rawBody['sslmode'] ?? '')));
    $sslrootcert = trim((string) ($rawBody['sslrootcert'] ?? ''));
    if ($driver === 'supabase') {
        $ref = preg_replace('/[^a-z0-9-]/', '', strtolower(trim((string) ($rawBody['project_ref'] ?? ''))));
        $cfgs = [
            'project_ref' => $ref,
            'host'        => $host,
            'port'        => $port,
            'dbuser'      => $dbuser,
            'dbname'      => $dbname,
            'pool_mode'   => (($rawBody['pool_mode'] ?? 'direct') === 'pooler') ? 'pooler' : 'direct',
            'region'      => preg_replace('/[^a-z0-9-]/', '', strtolower(trim((string) ($rawBody['region'] ?? '')))),
            'sslmode'     => $sslmode,
        ];
        try { $ep = AryaDbEngine::supabaseEndpoints($cfgs); }
        catch (Throwable $e) { fail($e->getMessage()); }
        if ($dbpass === '') fail('رمز پایگاه‌داده‌ی Supabase (Database password) الزامی است.');
        $host = $ep['host']; $port = $ep['port']; $dbuser = $ep['dbuser']; $dbname = $ep['dbname'];
        $sslmode = $ep['sslmode'];
        if (in_array($sslmode, ['disable', 'allow', 'prefer'], true)) fail('اتصال Supabase باید با SSL باشد (sslmode=require یا قوی‌تر).');
    }

    if ($driver === 'sqlite') {
        if ($sqlitePath === '') $sqlitePath = __DIR__ . '/storage/arya_store.sqlite';
        // فقط مسیر داخل پروژه یا temp مجاز است (جلوگیری از نوشتن دلخواه روی سرور)
        $real = realpath(dirname($sqlitePath)) ?: dirname($sqlitePath);
        $allowedRoots = [realpath(__DIR__) ?: __DIR__, realpath(sys_get_temp_dir()) ?: sys_get_temp_dir()];
        $okPath = false;
        foreach ($allowedRoots as $root) if ($root && str_starts_with($real, $root)) $okPath = true;
        if (!$okPath) fail('مسیر فایل SQLite فقط می‌تواند داخل پوشه‌ی سایت یا پوشه موقت سرور باشد.');
    } else {
        if ($host === '' || $dbname === '' || $dbuser === '') fail('میزبان، نام دیتابیس و نام کاربری الزامی است.');
    }
    if ($driver === 'pgsql' && $schema === '') $schema = 'public';
    // Supabase: search_path را تنظیم نمی‌کنیم — در حالت Pooler (PgBouncer) فرمان‌های session محدودند؛
    // جدول‌های بدون‌اسکیمای ما در public پیش‌فرض همان‌جا ساخته می‌شوند.

    $cfg = [
        'driver' => $driver, 'host' => $host, 'port' => $port ?: null,
        'dbname' => $dbname, 'dbuser' => $dbuser, 'dbpass' => $dbpass,
        'charset' => 'utf8mb4', 'sqlite_path' => $sqlitePath, 'schema' => $schema ?: null,
        'sslmode' => $sslmode ?: null, 'sslrootcert' => $sslrootcert ?: null,
    ];

    // مرحله ۱: تست اتصال
    try {
        if ($driver === 'sqlite') {
            $admin = AryaDbEngine::adminPdo($driver, $cfg);
        } else {
            $admin = AryaDbEngine::adminPdo($driver, $cfg);
        }
    } catch (Throwable $e) {
        ary_log('setup', 'connect failed: ' . $e->getMessage());
        fail('اتصال به سرور دیتابیس ناموفق بود. میزبان/پورت/کاربر/رمز را بررسی کنید.'
            . (ary_demo_mode() ? ' (' . $e->getMessage() . ')' : ''), 500);
    }

    // مرحله ۲: ساخت دیتابیس در صورت نبود
    try {
        if ($cfg['dbname'] !== '') AryaDbEngine::ensureDatabase($driver, $admin, $dbname);
    } catch (Throwable $e) {
        ary_log('setup', 'create db failed: ' . $e->getMessage());
        fail('ساخت دیتابیس ناموفق بود (ممکن است کاربر اجازه CREATE DATABASE نداشته باشد؛ در پنل بسازید و دوباره تلاش کنید).'
            . (ary_demo_mode() ? ' (' . $e->getMessage() . ')' : ''), 500);
    }

    // مرحله ۳: ساخت جداول روی کانفیک جدید (قبل از نوشتن config؛ تا در خطا نیمه‌کاره نماند)
    try {
        $eng = new AryaDbEngine($cfg);
        createSchema($eng);
    } catch (Throwable $e) {
        ary_log('setup', 'schema failed: ' . $e->getMessage());
        fail('ساخت جداول ناموفق بود: ' . $e->getMessage(), 500);
    }

    // مرحله ۴: نوشتن config.php با گارد + رمزنگاری‌نشده‌ی فقط‌محلی
    $apiSecret = bin2hex(random_bytes(24));
    $g = static fn($v) => var_export($v, true);
    $lines = "<?php\n"
        . "// این فایل توسط ویزارد نصب آریا ساخته شده است. دسترسی وب به آن با .htaccess و گارد بسته است.\n"
        . "// برای نصب مجدد: این فایل را حذف کنید.\n"
        . "if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }\n"
        . "define('DB_DRIVER', " . $g($driver) . ");\n"
        . "define('DB_HOST', " . $g($host ?: 'localhost') . ");\n"
        . "define('DB_PORT', " . $g($port ?: (($driver === 'pgsql' || $driver === 'supabase') ? 5432 : ($driver === 'sqlsrv' ? 1433 : 3306))) . ");\n"
        . "define('DB_NAME', " . $g($dbname) . ");\n"
        . "define('DB_USER', " . $g($dbuser) . ");\n"
        . "define('DB_PASS', " . $g($dbpass) . ");\n"
        . "define('DB_CHARSET', 'utf8mb4');\n"
        . ($sslmode ? "define('DB_SSLMODE', " . $g($sslmode) . ");\n" : '')
        . ($sslrootcert ? "define('DB_SSLROOTCERT', " . $g($sslrootcert) . ");\n" : '')
        . "define('DB_SQLITE_PATH', " . $g($sqlitePath) . ");\n"
        . ($schema ? "define('DB_SCHEMA', " . $g($schema) . ");\n" : '')
        . "define('API_SECRET', " . $g($apiSecret) . ");\n"
        . "// ⚠️ DEMO_MODE کد تایید را در پاسخ API برمی‌گرداند. پیش از انتشار عمومی: false\n"
        . "define('DEMO_MODE', " . $g($demoMode) . ");\n"
        // اختیاری: "define('ALLOWED_ORIGINS', ['https://example.com']);"
        // اختیاری: "define('TRUST_PROXY_HEADERS', true);" (فقط پشت CDN/لوودبالانسر)
        ;
    if (@file_put_contents(CONFIG_FILE, $lines) === false) {
        fail('نوشتن فایل config.php ناموفق بود. مطمئن شوید پوشه‌ی سایت قابل نوشتن است (chmod 755 یا 775 برای گروه وب).');
    }
    @chmod(CONFIG_FILE, 0640);

    // مرحله ۵: مدیر پیش‌فرض (فقط همین‌جا؛ در هر درخواست اجرا نمی‌شود)
    $adminEmail = trim((string) ($rawBody['admin_email'] ?? 'admin@arya.ir'));
    $adminPass  = (string) ($rawBody['admin_pass'] ?? '');
    $defaultAdminCreated = false;
    if ($adminPass === '') {
        $adminPass = 'Admin@' . random_int(100000, 999999); // رمز پیش‌فرض تصادفی در نسخه ۲
        $defaultAdminCreated = true;
    }
    $policyErr = ary_password_policy_error($adminPass);
    if ($policyErr !== '') fail('رمز مدیر: ' . $policyErr);
    try {
        $eng->ensureFirstAdmin($adminEmail, $adminPass);
    } catch (Throwable $e) {
        ary_log('setup', 'admin bootstrap failed: ' . $e->getMessage());
        fail('ساخت حساب مدیر اولیه ناموفق بود: ' . $e->getMessage(), 500);
    }

    // مرحله ۶ (اختیاری): نمونه‌سازی کاتالوگ — منبع: assets/data/demo-catalog.json
    $seedInfo = null;
    if (!empty($rawBody['demo_seed'])) {
        $seedFile = __DIR__ . '/includes/demo_catalog.php';
        if (is_file($seedFile)) {
            require_once $seedFile;
            try {
                $seedInfo = arya_seed_demo($eng);
            } catch (Throwable $e) {
                // نصب موفق بوده؛ سید ناموفق نباید نصب را خراب کند
                ary_log('setup', 'demo seed failed: ' . $e->getMessage());
                $seedInfo = ['categories' => 0, 'products' => 0, 'error' => ary_demo_mode() ? $e->getMessage() : 'خطای نامشخص (لاگ را ببینید)'];
            }
        }
    }

    ok([
        'connected' => true,
        'demo_seed' => $seedInfo,
        'db' => ['driver' => $driver, 'name' => $driver === 'sqlite' ? basename($sqlitePath) : $dbname],
        'default_admin' => [
            'email'    => $adminEmail,
            'password' => $defaultAdminCreated ? $adminPass : '(رمزی که خودتان تعیین کردید)',
            'note'     => 'این رمز فقط همین یک‌بار نمایش داده می‌شود؛ پس از اولین ورود آن را عوض کنید.',
        ],
        'demo_mode' => $demoMode,
    ], 'دیتابیس متصل و جداول ساخته شدند.');
}

// ═══════════════════════════════════════════════════════════════
// ورود پنل مدیریت — ۳ مرحله‌ای: رمز عبور → کد تایید → رمز دومرحله‌ای
// ═══════════════════════════════════════════════════════════════
if ($action === 'admin_login_step1') {
    $eng = engine();
    ensureAdminUpgrade($eng);
    if (!ary_throttle('admin-login:' . sha1(strtolower(ary_clean_text($rawBody['identifier'] ?? '')) . '|' . ary_client_ip()), 8, 600)) {
        ary_throttle_fail('fail');
    }

    $identifier = ary_clean_text($rawBody['identifier'] ?? '');
    $password   = (string) ($rawBody['password'] ?? '');
    if ($identifier === '' || $password === '') fail('شناسه و رمز عبور الزامی است.');

    $db = $eng->pdo();
    $stmt = $db->prepare('SELECT * FROM ' . AryaDbEngine::quoteIdent($eng->driver, 'admins')
        . ' WHERE email = ? OR phone = ? LIMIT 1');
    $stmt->execute([$identifier, $identifier]);
    $admin = $stmt->fetch();

    if (!$admin || !ary_password_verify($password, $admin['password_hash'] ?? null)) {
        if (!$admin) ary_login_dummy_verify(); // زمان پاسخ یکنواخت — شناسایی حساب ثبت‌نشده سخت می‌شود
        fail('شناسه یا رمز عبور اشتباه است.', 401);
    }
    if (ary_password_needs_upgrade((string) ($admin['password_hash'] ?? ''))) { // ارتقای بی‌صدا هنگام ورود موفق
        $db->prepare('UPDATE ' . AryaDbEngine::quoteIdent($eng->driver, 'admins') . ' SET password_hash = ? WHERE id = ?')
           ->execute([ary_password_hash($password), (int) $admin['id']]);
    }

    $otp = ary_generate_otp6();
    // اگر سرویس واقعی وصل کردید، همین‌جا ارسال کنید و otp_demo را خاموش کنید.
    rememberPendingOtp('admin', (string) $admin['id'], $otp, (string) ($admin['phone'] ?: $admin['email']));

    ok(otpResponse($otp, (string) ($admin['phone'] ?: $admin['email'])) + [
        'must_change_password' => !empty($admin['must_change_password'] ?? null),
    ], 'کد تایید ارسال شد.');
}

if ($action === 'admin_login_step2') {
    if (!ary_throttle('admin-otp:' . ary_client_ip(), 25, 600)) ary_throttle_fail('fail');
    $otp = preg_replace('/\D/', '', ary_clean_text($rawBody['otp'] ?? ''));
    $chk = checkPendingOtp('admin', $otp);
    if ($chk[0] !== true) fail($chk[1], 401);
    $adminId = (string) $chk[2];

    $eng = engine();
    $stmt = $eng->pdo()->prepare('SELECT * FROM ' . AryaDbEngine::quoteIdent($eng->driver, 'admins') . ' WHERE id = ? LIMIT 1');
    $stmt->execute([$adminId]);
    $admin = $stmt->fetch();
    if (!$admin) { clearPending('admin'); fail('حساب یافت نشد.', 401); }

    if (!empty($admin['two_factor_enabled'])) {
        $_SESSION['pending_admin_2fa'] = true;
        ok(['two_factor_required' => true], 'کد تایید درست بود. رمز دومرحله‌ای را وارد کنید.');
    }

    ary_session_regen();
    unset($_SESSION['pending_admin_2fa'], $_SESSION['pending_admin_id'],
          $_SESSION['pending_admin_otp'], $_SESSION['pending_admin_otp_at'], $_SESSION['pending_admin_otp_tries']);
    $_SESSION['admin_id'] = (string) $admin['id']; $_SESSION['admin_auth_ts'] = time(); // عمر مطلق ۲۴ ساعته
    ok([
        'two_factor_required' => false,
        'csrf' => ary_csrf_token(),
        'must_change_password' => !empty($admin['must_change_password'] ?? null),
        'admin' => ['id' => $admin['id'], 'name' => $admin['name'], 'email' => $admin['email'],
                    'phone' => $admin['phone'], 'role' => $admin['role']],
    ], 'ورود موفقیت‌آمیز بود.');
}

if ($action === 'admin_login_step3') {
    if (empty($_SESSION['pending_admin_id']) || empty($_SESSION['pending_admin_2fa'])) fail('درخواست نامعتبر است.', 401);
    $pass2fa = (string) ($rawBody['two_factor_password'] ?? '');
    $eng = engine();
    $stmt = $eng->pdo()->prepare('SELECT * FROM ' . AryaDbEngine::quoteIdent($eng->driver, 'admins') . ' WHERE id = ? LIMIT 1');
    $stmt->execute([(string) $_SESSION['pending_admin_id']]);
    $admin = $stmt->fetch();
    if (!$admin || empty($admin['two_factor_password_hash']) || !ary_password_verify($pass2fa, $admin['two_factor_password_hash'])) {
        fail('رمز دومرحله‌ای اشتباه است.', 401);
    }
    clearPending('admin');
    unset($_SESSION['pending_admin_2fa']);
    ary_session_regen();
    $_SESSION['admin_id'] = (string) $admin['id']; $_SESSION['admin_auth_ts'] = time(); // عمر مطلق ۲۴ ساعته
    ok([
        'csrf' => ary_csrf_token(),
        'must_change_password' => !empty($admin['must_change_password'] ?? null),
        'admin' => ['id' => $admin['id'], 'name' => $admin['name'], 'email' => $admin['email'],
                    'phone' => $admin['phone'], 'role' => $admin['role']],
    ], 'ورود موفقیت‌آمیز بود.');
}

if ($action === 'admin_session') {
    if (empty($_SESSION['admin_id'])) ok(['loggedIn' => false]);
    $eng = engine();
    ensureAdminUpgrade($eng);
    $stmt = $eng->pdo()->prepare('SELECT * FROM ' . AryaDbEngine::quoteIdent($eng->driver, 'admins') . ' WHERE id = ? LIMIT 1');
    $stmt->execute([(string) $_SESSION['admin_id']]);
    $admin = $stmt->fetch();
    if (!$admin) { unset($_SESSION['admin_id']); ok(['loggedIn' => false]); }
    ok([
        'loggedIn' => true,
        'csrf' => ary_csrf_token(),
        'must_change_password' => !empty($admin['must_change_password'] ?? null),
        'admin' => ['id' => $admin['id'], 'name' => $admin['name'], 'email' => $admin['email'],
                    'phone' => $admin['phone'], 'role' => $admin['role']],
    ]);
}

if ($action === 'admin_logout') {
    unset($_SESSION['admin_id'], $_SESSION['pending_admin_id'], $_SESSION['pending_admin_2fa'],
          $_SESSION['pending_admin_otp'], $_SESSION['pending_admin_otp_at'], $_SESSION['pending_admin_otp_tries']);
    ok([], 'خارج شدید.');
}

// ── وضعیت سرور/دیتابیس برای پنل (فقط مدیر) ──────────────────
if ($action === 'admin_review_moderate') {
    requireAdminSession();
    $eng = engine(); createSchema($eng);
    $id = ary_clean_text($rawBody['id'] ?? '');
    $status = (string) ($rawBody['status'] ?? '');
    if (!ary_safe_id($id) || !in_array($status, ['approved', 'rejected', 'pending'], true)) fail('پارامترها نامعتبرند.');
    $q = AryaDbEngine::quoteIdent($eng->driver, 'reviews');
    $st = $eng->pdo()->prepare("UPDATE $q SET status = ? WHERE id = ?");
    $st->execute([$status, $id]);
    if ($st->rowCount() === 0) {
        $chk = $eng->pdo()->prepare("SELECT 1 FROM $q WHERE id = ? LIMIT 1");
        $chk->execute([$id]);
        if (!$chk->fetch()) fail('نظر یافت نشد.', 404);
    }
    ok(['id' => $id, 'status' => $status], 'وضعیت نظر ثبت شد.');
}

if ($action === 'system_status') {
    requireAdminSession(false); // GET — بدون CSRF
    $eng = engine();
    $stats = [];
    foreach (['products','orders','users','categories','tickets','reviews'] as $t) {
        try { $stats[$t] = $eng->countRows($t); } catch (Throwable $e) { $stats[$t] = 0; }
    }
    ok($eng->info() + [
        'tables'     => $stats,
        'demo_mode'  => ary_demo_mode(),
        'writable'   => [
            'root'   => is_writable(__DIR__),
            'config' => is_file(CONFIG_FILE) ? (is_writable(CONFIG_FILE) ? 'writable' : 'locked') : 'missing',
        ],
        'panel_support' => array_keys(AryaPanel::SUPPORTED),
        'db_driver_support' => array_map(fn($k) => ['label' => AryaDbEngine::SUPPORTED[$k]['label'], 'available' => AryaDbEngine::isDriverAvailable($k)], array_keys(AryaDbEngine::SUPPORTED)),
    ]);
}

// ── تغییر رمز عبور مدیر لاگین‌شده (اولین کار پس از نصب) ─────
if ($action === 'admin_change_password') {
    $adminId = requireAdminSession();
    $eng = engine();
    ensureAdminUpgrade($eng);
    $old = (string) ($rawBody['current_password'] ?? '');
    $new = (string) ($rawBody['new_password'] ?? '');
    if (ary_password_policy_error($new) !== '') fail(ary_password_policy_error($new));

    $stmt = $eng->pdo()->prepare('SELECT * FROM ' . AryaDbEngine::quoteIdent($eng->driver, 'admins') . ' WHERE id = ? LIMIT 1');
    $stmt->execute([$adminId]);
    $admin = $stmt->fetch();
    if (!$admin || !ary_password_verify($old, $admin['password_hash'] ?? null)) fail('رمز فعلی اشتباه است.', 401);

    $q = AryaDbEngine::quoteIdent($eng->driver, 'admins');
    $upd = $eng->pdo()->prepare("UPDATE $q SET password_hash = ?, must_change_password = 0 WHERE id = ?");
    $upd->execute([ary_password_hash($new), $adminId]);
    ok([], 'رمز عبور تغییر کرد.');
}

// ── مدیریت حساب‌های ادمین (فقط مدیر لاگین‌شده) ──────────────
if ($action === 'admin_list') {
    requireAdminSession(false); // GET — بدون CSRF
    $eng = engine();
    ensureAdminUpgrade($eng);
    $q = AryaDbEngine::quoteIdent($eng->driver, 'admins');
    $rows = $eng->pdo()->query("SELECT id, name, email, phone, role, two_factor_enabled, created_at FROM $q ORDER BY created_at ASC")->fetchAll();
    ok($rows);
}

if ($action === 'admin_create') {
    requireAdminSession();
    $eng = engine();
    $name  = ary_clean_text($rawBody['name'] ?? '', 255);
    $email = mb_strtolower(ary_clean_text($rawBody['email'] ?? '', 255));
    $phone = ary_clean_text($rawBody['phone'] ?? '', 20);
    $password = (string) ($rawBody['password'] ?? '');
    $twoFactorPassword = (string) ($rawBody['two_factor_password'] ?? '');

    if ($name === '' || $email === '' || $password === '') fail('نام، ایمیل و رمز عبور الزامی است.');
    if (!ary_is_email($email)) fail('ایمیل نامعتبر است.');
    if ($phone !== '' && !ary_is_ir_phone($phone)) fail('شماره موبایل باید با ۰۹ و ۱۱ رقم باشد.');
    $err = ary_password_policy_error($password, $name . ' ' . $email . ' ' . $phone);
    if ($err !== '') fail($err);

    $q = AryaDbEngine::quoteIdent($eng->driver, 'admins');
    $chk = $eng->pdo()->prepare("SELECT id FROM $q WHERE email = ? OR (phone <> '' AND phone = ?) LIMIT 1");
    $chk->execute([$email, $phone ?: '-']);
    if ($chk->fetch()) fail('حسابی با این ایمیل یا شماره قبلاً وجود دارد.');

    $st = $eng->pdo()->prepare("INSERT INTO $q (id, name, email, phone, password_hash, role, two_factor_enabled, two_factor_password_hash, must_change_password, created_at)
        VALUES (?,?,?,?,?,?,?,?,0,{$eng->nowExpr()})");
    $st->execute([
        'admin_' . bin2hex(random_bytes(6)), $name, $email, $phone,
        ary_password_hash($password), 'admin',
        $twoFactorPassword !== '' ? 1 : 0,
        $twoFactorPassword !== '' ? ary_password_hash($twoFactorPassword) : null,
    ]);
    ok([], 'حساب مدیر جدید ایجاد شد.');
}

if ($action === 'admin_update') {
    $adminId = requireAdminSession();
    $eng = engine();
    $id = ary_clean_text($rawBody['id'] ?? $_GET['id'] ?? '');
    if ($id === '') fail('شناسه الزامی است.');
    $q = AryaDbEngine::quoteIdent($eng->driver, 'admins');

    $fields = []; $params = [$id];
    if (($v = ary_clean_text($rawBody['name'] ?? '', 255)) !== '')  { $fields[] = 'name = ?';   $params[] = $v; }
    if (($v = ary_clean_text($rawBody['phone'] ?? '', 20)) !== '')  { $fields[] = 'phone = ?';  $params[] = $v; }
    if (!empty($rawBody['password'])) {
        $err = ary_password_policy_error((string) $rawBody['password']);
        if ($err !== '') fail($err);
        $fields[] = 'password_hash = ?'; $params[] = ary_password_hash((string) $rawBody['password']);
        $fields[] = 'must_change_password = 0';
    }
    if (array_key_exists('two_factor_password', $rawBody)) {
        $tfa = (string) $rawBody['two_factor_password'];
        if ($tfa === '') {
            $fields[] = 'two_factor_enabled = 0';
            $fields[] = 'two_factor_password_hash = NULL';
        } else {
            $fields[] = 'two_factor_enabled = 1';
            $fields[] = 'two_factor_password_hash = ?';
            $params[] = ary_password_hash($tfa);
        }
    }
    if (!$fields) fail('هیچ فیلدی برای بروزرسانی ارسال نشده است.');

    $st = $eng->pdo()->prepare("UPDATE $q SET " . implode(', ', $fields) . ' WHERE id = ?');
    $st->execute($params);
    ok([], 'حساب بروزرسانی شد.');
}

if ($action === 'admin_delete') {
    $adminId = requireAdminSession();
    $eng = engine();
    $id = ary_clean_text($rawBody['id'] ?? $_GET['id'] ?? '');
    if ($id === '') fail('شناسه الزامی است.');
    if ($id === $adminId) fail('نمی‌توانید حساب خودتان را حذف کنید.');
    $q = AryaDbEngine::quoteIdent($eng->driver, 'admins');
    $cnt = (int) $eng->pdo()->query("SELECT COUNT(*) FROM $q")->fetchColumn();
    if ($cnt <= 1) fail('حذف آخرین حساب مدیر مجاز نیست.');

    $st = $eng->pdo()->prepare("DELETE FROM $q WHERE id = ?");
    $st->execute([$id]);
    ok(['deleted' => $st->rowCount() > 0]);
}

// ═══════════════════════════════════════════════════════════════
// احراز هویت کاربران فروشگاه (سمت سرور) — ثبت‌نام/ورود/بازیابی
// ═══════════════════════════════════════════════════════════════
function userRowPublic(array $u): array {
    return [
        'id' => $u['id'] ?? null, 'name' => $u['name'] ?? null, 'email' => $u['email'] ?? null,
        'phone' => $u['phone'] ?? null, 'national_id' => $u['national_id'] ?? null,
        'avatar' => $u['avatar'] ?? null, 'created_at' => $u['created_at'] ?? null,
    ];
}

if ($action === 'user_register') {
    $eng = engine(); createSchema($eng);
    if (!ary_throttle('user-register:' . ary_client_ip(), 8, 600)) ary_throttle_fail('fail');

    $name  = ary_clean_text($rawBody['name'] ?? '', 255);
    $email = mb_strtolower(ary_clean_text($rawBody['email'] ?? '', 255));
    $phone = preg_replace('/\D/', '', ary_clean_text($rawBody['phone'] ?? ''));
    if (str_starts_with($phone, '98')) $phone = '0' . $phone;
    if (str_starts_with($phone, '0098')) $phone = '0' . substr($phone, 4);
    $password = (string) ($rawBody['password'] ?? '');

    if (mb_strlen($name) < 3) fail('نام باید حداقل ۳ کاراکتر باشد.');
    if (!ary_is_email($email)) fail('ایمیل نامعتبر است.');
    if (!ary_is_ir_phone($phone)) fail('شماره موبایل باید ۱۱ رقمی و با ۰۹ شروع شود.');
    $err = ary_password_policy_error($password, $name . ' ' . $email . ' ' . $phone);
    if ($err !== '') fail($err);

    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $chk = $eng->pdo()->prepare("SELECT id FROM $q WHERE email = ? OR phone = ? LIMIT 1");
    $chk->execute([$email, $phone]);
    if ($chk->fetch()) fail('کاربری با این ایمیل یا شماره قبلاً ثبت‌نام کرده است.');

    $id = 'user_' . bin2hex(random_bytes(8));
    $st = $eng->pdo()->prepare("INSERT INTO $q (id, name, email, phone, password_hash, addresses, created_at)
        VALUES (?,?,?,?,?,'[]',{$eng->nowExpr()})");
    $st->execute([$id, $name, $email, $phone, ary_password_hash($password)]);

    // ورود خودکار بلافاصله پس از ثبت‌نام — کاربر دوباره نباید لاگین کند
    ary_session_start();
    session_regenerate_id(true);
    $_SESSION['user_id']    = $id;
    $_SESSION['user_phone'] = $phone;
    $_SESSION['auth_ts']    = time();
    ok([
        'user'     => ['id' => $id, 'name' => $name, 'email' => $email, 'phone' => $phone],
        'loggedIn' => true,
        'csrf'     => ary_csrf_token(),
    ], 'ثبت‌نام انجام شد؛ وارد حساب شدید.');
}

// ── تغییر رمز عبور با پیش‌احراز OTP (اول کد تأیید، بعد فرم رمز جدید) ──
if ($action === 'user_pwchange_otp_send') {
    $eng = engine();
    $userId = currentUserId();
    if (!$userId) fail('ابتدا وارد حساب خود شوید.', 401);
    if (!ary_throttle('pw-otp-send:' . $userId, 3, 600)) fail('درخواست کد زیاد است؛ چند دقیقه صبر کنید.', 429);
    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $st = $eng->pdo()->prepare("SELECT name, email, phone FROM $q WHERE id = ? LIMIT 1");
    $st->execute([$userId]);
    $u = (array) $st->fetch(PDO::FETCH_ASSOC);
    $wantEmail = (string) ($rawBody['channel'] ?? '') === 'email';
    $hasSms = (bool) preg_match('/^09\\d{9}$/', (string) ($u['phone'] ?? ''));
    $hasMail = ary_is_email((string) ($u['email'] ?? ''));
    $channel = $wantEmail ? 'email' : ($hasSms ? 'sms' : 'email');
    if ($channel === 'email' && !$hasMail) fail('برای این حساب ایمیل معتبری ثبت نشده است؛ کانال پیامک را انتخاب کنید.', 400);
    if ($channel === 'sms' && !$hasSms && $hasMail) $channel = 'email';
    $target = $channel === 'sms' ? (string) $u['phone'] : (string) $u['email'];
    $otp = (string) random_int(100000, 999999);
    rememberPendingOtp('pwchange', $userId, $otp, $target);
    $data = otpResponse($otp, $target);
    $data['channel'] = $channel;
    ok($data, 'کد یکبارمصرف «تغییر رمز عبور» ارسال شد.');
}

if ($action === 'user_pwchange_otp_verify') {
    $userId = currentUserId();
    if (!$userId) fail('ابتدا وارد حساب خود شوید.', 401);
    if (!ary_throttle('pw-otp-verify:' . $userId, 6, 600)) ary_throttle_fail('fail');
    $otp = preg_replace('/\\D/', '', ary_clean_text($rawBody['otp'] ?? ''));
    if (strlen($otp) !== 6) fail('کد ۶ رقمی را وارد کنید.', 400);
    $chk = checkPendingOtp('pwchange', $otp);
    if ($chk[0] !== true) fail($chk[1], 401);
    if ((string) ($chk[2] ?? '') !== $userId) fail('این کد برای حساب شما صادر نشده است.', 401);
    ary_session_start();
    $_SESSION['pw_verified_at'] = time(); // پنجره ۱۰ دقیقه‌ای برای ثبت رمز جدید
    ok(['verified' => true], 'کد تأیید شد؛ اکنون رمز جدید را ثبت کنید.');
}

if ($action === 'user_login_step1') {
    $eng = engine();
    if (!ary_throttle('user-login:' . strtolower(ary_client_ip()), 10, 600)) ary_throttle_fail('fail');
    $identifier = ary_clean_text($rawBody['identifier'] ?? '');
    $password   = (string) ($rawBody['password'] ?? '');
    if ($identifier === '' || $password === '') fail('شناسه و رمز عبور الزامی است.');
    // پاسخ‌دهی یکسان هنگام قفل — تا وجود/عدمِوجود حساب لو نرود
    if (!ary_throttle('user-login-id:' . sha1(mb_strtolower($identifier)), 8, 900)) fail('شناسه یا رمز عبور اشتباه است.', 401);

    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $st = $eng->pdo()->prepare("SELECT * FROM $q WHERE email = ? OR phone = ? LIMIT 1");
    $st->execute([$identifier, $identifier]);
    $user = $st->fetch();
    if (!$user || !ary_password_verify($password, $user['password_hash'] ?? null)) {
        if (!$user) ary_login_dummy_verify();
        fail('شناسه یا رمز عبور اشتباه است.', 401);
    }
    if (ary_password_needs_upgrade((string) ($user['password_hash'] ?? ''))) {
        $eng->pdo()->prepare("UPDATE $q SET password_hash = ? WHERE id = ?")->execute([ary_password_hash($password), (int) $user['id']]);
    }

    $otp = ary_generate_otp6();
    // TODO: ارسال واقعی پیامک به $user['phone']
    rememberPendingOtp('user', (string) $user['id'], $otp, (string) ($user['phone'] ?: $user['email']));
    ok(otpResponse($otp, (string) ($user['phone'] ?: $user['email'])) , 'کد تایید ارسال شد.');
}

if ($action === 'user_login_step2') {
    if (!ary_throttle('user-otp:' . ary_client_ip(), 25, 600)) ary_throttle_fail('fail');
    $eng = engine();
    $otp = preg_replace('/\D/', '', ary_clean_text($rawBody['otp'] ?? ''));
    $chk = checkPendingOtp('user', $otp);
    if ($chk[0] !== true) fail($chk[1], 401);
    $userId = (string) $chk[2];

    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $st = $eng->pdo()->prepare("SELECT * FROM $q WHERE id = ? LIMIT 1");
    $st->execute([$userId]);
    $user = $st->fetch();
    clearPending('user');
    if (!$user) fail('حساب یافت نشد.', 401);

    ary_session_regen();
    $_SESSION['user_id'] = (string) $user['id'];
    $_SESSION['auth_ts'] = time();   // مهر زمانی سشن — برای ابطال با «تغییر رمز»
    ok([
        'csrf' => ary_csrf_token(),
        'user' => array_merge(userRowPublic($user), ['addresses' => json_decode((string) ($user['addresses'] ?? '[]'), true) ?: []]),
    ], 'ورود موفق بود.');
}

if ($action === 'user_reset_step1') {
    $eng = engine();
    if (!ary_throttle('user-reset:' . strtolower(ary_client_ip()), 8, 600)) ary_throttle_fail('fail');
    $identifier = ary_clean_text($rawBody['identifier'] ?? '');
    if ($identifier === '') fail('شناسه را وارد کنید.');
    // سقف جداگانه برای هر شناسه (ضد رمزگشایی توزیع‌شده روی یک حساب)
    if (!ary_throttle('user-reset-id:' . sha1(mb_strtolower($identifier)), 4, 1800)) fail('برای این حساب چند بار پشت‌سرهم کد بازیابی خواسته شده؛ ۳۰ دقیقه صبر کنید.', 429);
    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $st = $eng->pdo()->prepare("SELECT * FROM $q WHERE email = ? OR phone = ? LIMIT 1");
    $st->execute([$identifier, $identifier]);
    $user = $st->fetch();
    // پاسخ یکسان برای موجود/ناموجود تا شمارش اکلوژر نشود
    if (!$user) ok(otpResponse('000000', $identifier), 'اگر حسابی وجود داشته باشد، کد بازیابی ارسال می‌شود.');

    $otp = ary_generate_otp6();
    // TODO: ارسال واقعی ایمیل/پیامک
    rememberPendingOtp('userreset', (string) $user['id'], $otp, (string) ($user['phone'] ?: $user['email']));
    ok(otpResponse($otp, (string) ($user['phone'] ?: $user['email'])), 'کد بازیابی ارسال شد.');
}

if ($action === 'user_reset_step2') {
    $eng = engine();
    if (!ary_throttle('user-reset2:' . ary_client_ip(), 15, 600)) ary_throttle_fail('fail');
    $otp  = preg_replace('/\D/', '', ary_clean_text($rawBody['otp'] ?? ''));
    $chk  = checkPendingOtp('userreset', $otp);
    if ($chk[0] !== true) fail($chk[1], 401);
    $userId = (string) $chk[2];

    // سازگاری: هر دو نام فیلد پذیرفته می‌شود (بدنهٔ قدلیانت‌های قدیمی نمی‌شکند)
    $new = (string) ($rawBody['new_password'] ?? $rawBody['password'] ?? '');
    $idRow = $eng->pdo()->prepare('SELECT name, email, phone FROM ' . AryaDbEngine::quoteIdent($eng->driver, 'users') . ' WHERE id = ?');
    $idRow->execute([$userId]);
    $idArr = (array) $idRow->fetch(PDO::FETCH_ASSOC);
    $err = ary_password_policy_error($new, ($idArr['name'] ?? '') . ' ' . ($idArr['email'] ?? '') . ' ' . ($idArr['phone'] ?? ''));
    if ($err !== '') fail($err);

    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $cur = $eng->pdo()->prepare("SELECT password_hash FROM $q WHERE id = ? LIMIT 1");
    $cur->execute([$userId]);
    $curHash = (string) ($cur->fetchColumn() ?: '');
    if ($curHash !== '' && ary_password_verify($new, $curHash)) fail('رمز جدید نباید با رمز قبلی یکی باشد.');

    $st = $eng->pdo()->prepare("UPDATE $q SET password_hash = ? WHERE id = ?");
    $st->execute([ary_password_hash($new), $userId]);
    clearPending('userreset');
    ary_touch_pwd_epoch($userId);              // همهٔ نشست‌های فعال این حساب باطل می‌شود
    ary_log('auth', 'PASSWORD-RESET uid=' . $userId . ' ip=' . ary_client_ip());
    ok([], 'رمز عبور تازه شد. برای امنیت، در همهٔ دستگاه‌ها باید دوباره وارد شوید.');
}

if ($action === 'user_session') {
    $sessUid = currentUserId();
    if (!$sessUid) ok(['loggedIn' => false]);
    $eng = engine(); createSchema($eng);
    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $st = $eng->pdo()->prepare("SELECT * FROM $q WHERE id = ? LIMIT 1");
    $st->execute([$sessUid]);
    $user = $st->fetch();
    if (!$user) { unset($_SESSION['user_id']); ok(['loggedIn' => false]); }
    ok([
        'loggedIn' => true,
        'csrf' => ary_csrf_token(),
        'user' => array_merge(userRowPublic($user), ['addresses' => json_decode((string) ($user['addresses'] ?? '[]'), true) ?: []]),
    ]);
}

if ($action === 'user_logout') {
    unset($_SESSION['user_id']);
    ok([], 'خارج شدید.');
}

if ($action === 'user_update') {
    $userId = currentUserId();
    if (!$userId) fail('ابتدا وارد حساب خود شوید.', 401);
    ary_require_csrf('fail');
    $eng = engine();
    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');

    $fields = []; $params = [];
    if (($v = ary_clean_text($rawBody['name'] ?? '', 255)) !== '') { $fields[] = 'name = ?'; $params[] = $v; }
    if (array_key_exists('national_id', $rawBody)) {
        $v = preg_replace('/\D/', '', ary_clean_text($rawBody['national_id'] ?? ''));
        if ($v !== '' && strlen($v) > 10) fail('کد ملی نامعتبر است.');
        $fields[] = 'national_id = ?'; $params[] = $v;
    }
    if (array_key_exists('email', $rawBody)) {
        $v = mb_strtolower(ary_clean_text((string) ($rawBody['email'] ?? ''), 255));
        if ($v !== '') {
            if (!filter_var($v, FILTER_VALIDATE_EMAIL)) fail('قالب ایمیل نامعتبر است.');
            $dup = $eng->pdo()->prepare("SELECT id FROM $q WHERE email = ? AND id <> ? LIMIT 1");
            $dup->execute([$v, $userId]);
            if ($dup->fetch()) fail('این ایمیل روی حساب دیگری ثبت شده است.');
            $fields[] = 'email = ?'; $params[] = $v;
        } else {
            $fields[] = 'email = ?'; $params[] = '';
        }
    }
    if (array_key_exists('phone', $rawBody)) {
        $v = ary_norm_ir_phone(ary_clean_text((string) $rawBody['phone']));
        if ($v !== '') {
            if (!ary_is_ir_phone($v)) fail('شماره موبایل معتبر نیست.');
            $dup = $eng->pdo()->prepare("SELECT id FROM $q WHERE phone = ? AND id <> ? LIMIT 1");
            $dup->execute([$v, $userId]);
            if ($dup->fetch()) fail('این شماره موبایل روی حساب دیگری ثبت شده است.');
            $fields[] = 'phone = ?'; $params[] = $v;
        }
    }
    if (array_key_exists('addresses', $rawBody)) {
        $raw = is_array($rawBody['addresses']) ? $rawBody['addresses'] : [];
        if (count($raw) > 20) fail('حداکثر ۲۰ نشانی ذخیره می‌شود.');
        $list = [];
        foreach ($raw as $a) {
            if (is_array($a)) {
                $row = [];
                foreach (['title', 'full', 'postal', 'plaque', 'unit'] as $k) {
                    if (isset($a[$k]) && !is_array($a[$k])) {
                        $row[$k] = ary_clean_text((string) $a[$k], $k === 'full' ? 1000 : 100);
                    }
                }
                // مختصات نقشه (انتخاب مقصد تحویل) — در بازهٔ معتبر، با ۶ رقم اعشار
                foreach (['lat' => [-90, 90], 'lng' => [-180, 180]] as $k => [$lo, $hi]) {
                    if (isset($a[$k]) && !is_array($a[$k]) && $a[$k] !== '' && $a[$k] !== null && is_numeric($a[$k])) {
                        $fv = (float) $a[$k];
                        if ($fv >= $lo && $fv <= $hi) $row[$k] = round($fv, 6);
                    }
                }
                if (($row['full'] ?? '') !== '') $list[] = $row;
            } else {
                $t = ary_clean_text((string) $a, 1000);
                if ($t !== '') $list[] = ['full' => $t];
            }
        }
        $fields[] = 'addresses = ?'; $params[] = json_encode($list, JSON_UNESCAPED_UNICODE);
    }
    if (array_key_exists('avatar', $rawBody)) {
        $av = (string) ($rawBody['avatar'] ?? '');
        if ($av !== '' && !preg_match('/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]{1,400000}$/', $av) && !preg_match('#^/(assets/|uploads/)#', $av)) {
            fail('تصویر پروفایل نامعتبر است.');
        }
        $fields[] = 'avatar = ?'; $params[] = $av;
    }
    if (!$fields) fail('چیزی برای ذخیره ارسال نشد.');
    $params[] = $userId;
    $eng->pdo()->prepare("UPDATE $q SET " . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
    ok([], 'پروفایل به‌روز شد.');
}

// ── تغییر ایمیل/موبایل حساب کاربری — دو مرحله‌ای با OTP (اثبات دسترسی به مقصد جدید) ──
if ($action === 'user_contact_step1') {
    $userId = currentUserId();
    if (!$userId) fail('ابتدا وارد حساب خود شوید.', 401);
    ary_require_csrf('fail');
    $eng = engine();
    if (!ary_throttle('user-contact:' . $userId, 5, 600)) fail('به سقف دریافت کد احراز در این بازه رسیدید؛ چند دقیقه دیگر دوباره امتحان کنید.', 429);
    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');

    $newEmail = strtolower(ary_clean_text((string) ($rawBody['new_email'] ?? ''), 255));
    $newPhone = ary_norm_ir_phone(ary_clean_text((string) ($rawBody['new_phone'] ?? '')));
    if ($newPhone !== '' && !ary_is_ir_phone($newPhone)) fail('شماره موبایل جدید معتبر نیست (فرمت: 09xxxxxxxxx).');

    $kind = ''; $value = '';
    if ($newEmail !== '') { $kind = 'email'; $value = $newEmail; }
    elseif ($newPhone !== '') { $kind = 'phone'; $value = $newPhone; }
    else fail('مقدار جدید (ایمیل یا موبایل) ارسال نشده است.');

    if ($kind === 'email' && !filter_var($value, FILTER_VALIDATE_EMAIL)) fail('قالب ایمیل نامعتبر است.');

    $cur = $eng->pdo()->prepare("SELECT email, phone FROM $q WHERE id = ?");
    $cur->execute([$userId]);
    $rowc = $cur->fetch() ?: [];
    if ((string) ($rowc[$kind] ?? '') === $value) fail('مقدار جدید با مقدار فعلی فرقی نمی‌کند.');

    $dup = $eng->pdo()->prepare("SELECT id FROM $q WHERE $kind = ? AND id <> ? LIMIT 1");
    $dup->execute([$value, $userId]);
    if ($dup->fetch()) fail($kind === 'email' ? 'این ایمیل روی حساب دیگری ثبت شده است.' : 'این شماره موبایل روی حساب دیگری ثبت شده است.');

    $otp = ary_generate_otp6();
    rememberPendingOtp('usercontact', (string) $userId, $otp, $value);
    $_SESSION['pending_usercontact_value'] = $kind . '|' . $value;
    ok(otpResponse($otp, $value), 'کد احراز به ' . ($kind === 'email' ? 'ایمیل' : 'موبایل') . ' جدید ارسال شد.');
}

if ($action === 'user_contact_step2') {
    $userId = currentUserId();
    if (!$userId) fail('ابتدا وارد حساب خود شوید.', 401);
    ary_require_csrf('fail');
    $eng = engine();
    $otp = preg_replace('/\D/', '', ary_clean_text((string) ($rawBody['otp'] ?? '')));
    if ($otp === '') fail('کد احراز را وارد کنید.');
    $chk = checkPendingOtp('usercontact', $otp);
    if ($chk[0] !== true) fail($chk[1], 401);
    if ((string) $chk[2] !== (string) $userId) { clearPending('usercontact'); fail('این درخواست برای حساب دیگری شروع شده بود.', 403); }
    $pv = explode('|', (string) ($_SESSION['pending_usercontact_value'] ?? ''), 2);
    $kind = (string) ($pv[0] ?? ''); $value = (string) ($pv[1] ?? '');
    clearPending('usercontact');
    unset($_SESSION['pending_usercontact_value']);
    if (!in_array($kind, ['email', 'phone'], true) || $value === '') fail('درخواست نامعتبر یا منقضی شده است؛ از ابتدا شروع کنید.', 400);

    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $eng->pdo()->prepare("UPDATE $q SET $kind = ? WHERE id = ?")->execute([$value, $userId]);
    ok([$kind => $value], $kind === 'email' ? 'ایمیل حساب با موفقیت تغییر کرد.' : 'شماره موبایل حساب با موفقیت تغییر کرد.');
}

if ($action === 'user_change_password') {
    $userId = currentUserId();
    if (!$userId) fail('ابتدا وارد حساب خود شوید.', 401);
    ary_require_csrf('fail');
    $eng = engine();
    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    $st = $eng->pdo()->prepare("SELECT * FROM $q WHERE id = ? LIMIT 1");
    $st->execute([$userId]);
    $user = $st->fetch();
    if (!$user) fail('حساب یافت نشد.', 401);
    // سیاست جدید: تغییر رمز فقط پس از تأیید کد یکبارمصرف (ایمک/ایمیل) — حداکثر ۱۰ دقیقه اعتبار
    if (time() - (int) ($_SESSION['pw_verified_at'] ?? 0) > 600) {
        fail('برای تغییر رمز، نخست کد یکبارمصرف ارسال‌شده را تأیید کنید.', 412);
    }
    $curPw = (string) ($rawBody['current_password'] ?? $rawBody['old_password'] ?? '');
    if (!ary_password_verify($curPw, $user['password_hash'] ?? null)) {
        if (!ary_throttle('pw-change-bad:' . $userId, 5, 900)) fail('تلاش‌های ناموفق زیاد است؛ ۱۵ دقیقه صبر کنید.', 429);
        fail('رمز فعلی اشتباه است.', 401);
    }
    $new = (string) ($rawBody['new_password'] ?? '');
    $err = ary_password_policy_error($new, (string) ($user['name'] ?? '') . ' ' . (string) ($user['email'] ?? '') . ' ' . (string) ($user['phone'] ?? ''));
    if ($err !== '') fail($err);
    if (ary_password_verify($new, (string) $user['password_hash'])) fail('رمز جدید نباید با رمز فعلی یکی باشد.');
    $eng->pdo()->prepare("UPDATE $q SET password_hash = ? WHERE id = ?")->execute([ary_password_hash($new), $userId]);
    unset($_SESSION['pw_verified_at']);        // یک‌مصرفی شدن احراز OTP
    ary_touch_pwd_epoch($userId);              // خروج از همهٔ دستگاه‌ها (دفاع در برابر سشن دزدیده‌شده)
    ary_log('auth', 'PASSWORD-CHANGE uid=' . $userId . ' ip=' . ary_client_ip());
    ok([], 'رمز عبور تغییر کرد؛ برای امنیت، در همهٔ دستگاه‌ها از حساب خارج شدید.');
}

// حذف دائمی حساب توسط خود کاربر: حالا الزاماً تطبیق شناسه + سشن لازم است
if ($action === 'user_delete') {
    $eng = engine();
    $id = ary_clean_text($rawBody['id'] ?? $_GET['id'] ?? '');
    $identifier = ary_clean_text($rawBody['identifier'] ?? '');
    if ($id === '' || !ary_safe_id($id)) fail('شناسه کاربر نامعتبر است.');

    $userId = currentUserId();
    $isSelf = ($userId !== null && $userId === $id);
    $isAdmin = currentAdminId() !== null;
    if (!$isSelf && !$isAdmin) {
        // بدون سشن: حداقل تطبیق کامل شناسه + توکن Bearer الزامی است
        $auth = ary_get_header('Authorization');
        $hasBearer = str_starts_with($auth, 'Bearer ') && defined('API_SECRET')
                  && hash_equals((string) API_SECRET, substr($auth, 7));
        if (!$hasBearer) fail('برای حذف حساب، وارد شوید یا شناسه را دقیق وارد کنید.', 403);
    }
    if (!$isSelf && !$isAdmin && $identifier === '') fail('برای اطمینان، ایمیل یا شماره حساب را هم وارد کنید.', 403);

    $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
    if (!$isSelf || $identifier !== '') {
        $check = $eng->pdo()->prepare("SELECT id FROM $q WHERE id = ? AND (email = ? OR phone = ?) LIMIT 1");
        $check->execute([$id, $identifier, $identifier]);
        if (!$check->fetch() && !$isAdmin) fail('اطلاعات کاربر مطابقت ندارد.', 403);
    }
    $del = $eng->pdo()->prepare("DELETE FROM $q WHERE id = ?");
    $del->execute([$id]);
    if ($isSelf) unset($_SESSION['user_id']);
    ok(['deleted' => $del->rowCount() > 0], 'حساب کاربری حذف شد.');
}

// ═══════════════════════════════════════════════════════════════
// اکشن‌های تخصصی سراسری (نظر/رأی/تیکت) — ورودی‌های عمومی
// ═══════════════════════════════════════════════════════════════
if ($action === 'review_create') {
    checkRequestAuth();
    $eng = engine(); createSchema($eng);
    if (!ary_throttle('review:' . ary_client_ip(), 10, 600)) ary_throttle_fail('fail');

    $productId = ary_clean_text($rawBody['product_id'] ?? '');
    $text = ary_clean_text($rawBody['text'] ?? '', 3000);
    $rating = (int) ($rawBody['rating'] ?? 0);
    $parent = ary_clean_text($rawBody['parent'] ?? '');
    if (!ary_safe_id($productId)) fail('product_id نامعتبر است.');
    $hasParent = $parent !== '' && ary_safe_id($parent);
    if ($text === '' || $rating < ($hasParent ? 0 : 1) || $rating > 5) fail('امتیاز ۱ تا ۵ و متن نظر الزامی است.');

    $uid = currentUserId();
    $userName = ary_clean_text($rawBody['user_name'] ?? 'کاربر', 100);
    if ($uid) {
        $q = AryaDbEngine::quoteIdent($eng->driver, 'users');
        $st = $eng->pdo()->prepare("SELECT name FROM $q WHERE id = ? LIMIT 1");
        $st->execute([$uid]);
        $row = $st->fetch();
        if ($row) $userName = (string) $row['name'];
    }

    $q = AryaDbEngine::quoteIdent($eng->driver, 'reviews');
    $id = 'rev_' . bin2hex(random_bytes(8));
    $eng->pdo()->prepare("INSERT INTO $q (id, product_id, user_name, rating, text, status, likes, dislikes, parent, user_id, created_at)
        VALUES (?,?,?,?,?, 'pending', 0, 0, ?, ?, {$eng->nowExpr()})")
        ->execute([$id, $productId, $userName, $rating, $text, $hasParent ? $parent : null, $uid]);
    ok(['id' => $id, 'status' => 'pending'], 'نظر شما ثبت شد و پس از تأیید نمایش داده می‌شود.');
}

if ($action === 'review_vote') {
    checkRequestAuth();
    $eng = engine(); createSchema($eng);
    if (!ary_throttle('review-vote:' . ary_client_ip(), 30, 60)) ary_throttle_fail('fail');
    $id = ary_clean_text($rawBody['id'] ?? '');
    $kind = (string) ($rawBody['kind'] ?? 'like');
    $map = ['like' => ['likes', '+'], 'unlike' => ['likes', '-'],
            'dislike' => ['dislikes', '+'], 'undislike' => ['dislikes', '-']];
    if (!isset($map[$kind]) || !ary_safe_id($id)) fail('پارامترها نامعتبرند.');
    [$col, $op] = $map[$kind];
    $q = AryaDbEngine::quoteIdent($eng->driver, 'reviews');
    $eng->pdo()->prepare("UPDATE $q SET $col = CASE WHEN $col $op 1 < 0 THEN 0 ELSE $col $op 1 END WHERE id = ? AND status = 'approved'")
        ->execute([$id]);
    ok(['voted' => true]);
}

if ($action === 'ticket_create') {
    checkRequestAuth();
    $eng = engine(); createSchema($eng);
    if (!ary_throttle('ticket:' . ary_client_ip(), 6, 600)) ary_throttle_fail('fail');
    $phone = ary_norm_ir_phone(ary_clean_text((string) ($rawBody['user_phone'] ?? $rawBody['phone'] ?? '')));
    $name = ary_clean_text((string) ($rawBody['user_name'] ?? $rawBody['name'] ?? ''), 255);
    $subject = ary_clean_text($rawBody['subject'] ?? '', 500);
    $msg = ary_clean_text($rawBody['message'] ?? '', 4000);
    if (!ary_is_ir_phone($phone)) fail('شماره موبایل معتبر لازم است تا پاسخ تیکت به شما برسد.');
    if ($subject === '' || $msg === '') fail('موضوع و متن تیکت الزامی است.');
    $id = 'tkt_' . bin2hex(random_bytes(8));
    $prio = strtolower(ary_clean_text((string) ($rawBody['priority'] ?? 'normal'), 20)) === 'urgent' ? 'urgent' : 'normal';
    $q = AryaDbEngine::quoteIdent($eng->driver, 'tickets');
    $messages = json_encode([['from' => 'user', 'text' => $msg, 'at' => date('c')]], JSON_UNESCAPED_UNICODE);
    $eng->pdo()->prepare("INSERT INTO $q (id, user_phone, user_name, subject, status, priority, messages, created_at)
        VALUES (?,?,?,?,'open',?,?,{$eng->nowExpr()})")
        ->execute([$id, $phone, $name, $subject, $prio, $messages]);
    ok(['id' => $id], 'تیکت ثبت شد.');
}

if ($action === 'ticket_reply') {
    $eng = engine(); createSchema($eng);
    $id = ary_clean_text($rawBody['id'] ?? '');
    $text = ary_clean_text((string) ($rawBody['text'] ?? $rawBody['reply'] ?? $rawBody['message'] ?? ''), 4000);
    $from = (string) ($rawBody['from'] ?? 'user');
    $phone = preg_replace('/\D/', '', ary_clean_text((string) ($rawBody['user_phone'] ?? $rawBody['phone'] ?? '')));
    if (!ary_safe_id($id) || $text === '') fail('شناسه تیکت یا متن نامعتبر است.');
    $uid = currentAdminId();
    if (!$uid) {
        checkRequestAuth();
        if (!ary_throttle('ticket-reply:' . ary_client_ip(), 12, 600)) ary_throttle_fail('fail');
        $from = 'user';
    } else {
        // پاسخ ادمین: CSRF لازم است (از سشن)
        if (!ary_csrf_valid()) { // در body هم می‌تواند باشد
            $bodyCsrf = (string) ($rawBody['_csrf'] ?? '');
            if ($bodyCsrf === '' || !hash_equals((string) ($_SESSION['csrf_token'] ?? ''), $bodyCsrf)) fail('توکن CSRF لازم است.', 403);
        }
        $from = 'admin';
    }
    $q = AryaDbEngine::quoteIdent($eng->driver, 'tickets');
    $sel = $eng->pdo()->prepare("SELECT messages, user_phone, status FROM $q WHERE id = ? LIMIT 1");
    $sel->execute([$id]);
    $row = $sel->fetch();
    if (!$row) fail('تیکت یافت نشد.', 404);
    if ($from === 'user' && (!ary_is_ir_phone($phone) || $phone !== (string) $row['user_phone'])) {
        fail('شما فقط می‌توانید به تیکت شماره خودتان پاسخ دهید.', 403);
    }
    $curStatus = strtolower((string) ($row['status'] ?? 'open'));
    if ($from === 'user' && $curStatus === 'closed') fail('این تیکت بسته شده است؛ برای ادامه گفتگو تیکت جدیدی ثبت کنید.', 409);
    $msgs = json_decode((string) $row['messages'], true) ?: [];
    $msgs[] = ['from' => $from, 'text' => $text, 'at' => date('c')];
    $newStatus = $from === 'admin' ? 'answered' : 'open';
    $eng->pdo()->prepare("UPDATE $q SET messages = ?, status = ? WHERE id = ?")
        ->execute([json_encode(array_slice($msgs, -200), JSON_UNESCAPED_UNICODE), $newStatus, $id]);
    ok(['count' => count($msgs), 'status' => $newStatus]);
}

// ═══════════════════════════════════════════════════════════════
// عملیات عمومی CRUD (با سیاست دسترسی هر جدول)
// ═══════════════════════════════════════════════════════════════
$table = validateTable((string) ($_GET['table'] ?? $rawBody['table'] ?? 'products'));
$id    = ary_clean_text($_GET['id'] ?? $rawBody['id'] ?? '');
$eng   = engine();
createSchema($eng);
$Q     = fn(string $t) => AryaDbEngine::quoteIdent($eng->driver, $t);
$isAdmin = currentAdminId() !== null;

// ═══════════════════════════════════════════════════════════════
// پیگیری سفارش توسط مشتری: لغو (تا پیش از ارسال) و درخواست مرجوعی (طبق قوانین)
// ARYA_RETURN_WINDOW_DAYS در config.php قابل تنظیم است (پیش‌فرض ۷ روز)
// ═══════════════════════════════════════════════════════════════
if ($action === 'order_cancel' || $action === 'order_return') {
    write_guard();
    $returnWindow = max(1, (int) (defined('ARYA_RETURN_WINDOW_DAYS') ? ARYA_RETURN_WINDOW_DAYS : 7));
    $rid   = (string) ($rawBody['id'] ?? '');
    $phone = preg_replace('/\D/', '', (string) ($rawBody['phone'] ?? ''));
    if (!ary_safe_id($rid)) fail('شناسه سفارش نامعتبر است.');
    if (!preg_match('/^09\d{9}$/', $phone)) fail('شماره موبایل سفارش نامعتبر است.');

    $Q = fn(string $t) => AryaDbEngine::quoteIdent($eng->driver, $t);
    $st = $eng->pdo()->prepare('SELECT * FROM ' . $Q('orders') . ' WHERE ' . $Q('id') . ' = ?');
    $st->execute([$rid]);
    $order = $st->fetch();
    if (!$order || preg_replace('/\D/', '', (string) $order['user_phone']) !== $phone) {
        fail('سفارشی با این مشخصات پیدا نشد.', 404); // افشای وجود/عدم وجود سفارش نمی‌شود
    }

    $status = strtolower((string) ($order['status'] ?? ''));

    if ($action === 'order_cancel') {
        if (!in_array($status, ['pending', 'processing'], true)) {
            fail($status === 'canceled'
                ? 'این سفارش از قبل لغو شده است.'
                : 'این سفارش وارد فرایند ارسال شده و قابل لغو نیست؛ پس از تحویل می‌توانید درخواست مرجوعی بدهید.', 409);
        }
        $reason = mb_substr(ary_clean_text((string) ($rawBody['reason'] ?? ''), 480), 0, 500);
        if (!$isAdmin) {
            // طبق بازخورد کاربران: لغو حتماً با دلیل — تا آمار دلایل لغو در پنل دیده شود
            if (mb_strlen(trim($reason)) < 5) fail('لطفاً دلیل لغو را انتخاب یا بنویسید (حداقل ۵ کاراکتر) — این نکته به بهتر شدن خدمات کمک می‌کند.');
            $reason = 'مشتری: ' . trim($reason);
        } else {
            $reason = 'مدیر: ' . ($reason !== '' ? $reason : 'لغو اداری');
            ary_log('admin', 'ORDER-CANCEL order=' . $rid . ' admin=' . (string) currentAdminId());
        }
        $up = $eng->pdo()->prepare('UPDATE ' . $Q('orders') . ' SET ' . $Q('status') . ' = ?, ' . $Q('cancel_reason') . ' = ? WHERE ' . $Q('id') . ' = ?');
        $up->execute(['canceled', $reason, $rid]);
        ok(['id' => $rid, 'status' => 'canceled', 'cancel_reason' => $reason], 'سفارش لغو شد؛ عودت مبلغ تا ۷۲ ساعت کاری انجام می‌شود.');
    }

    // order_return — قوانین: فقط «تحویل شده»، داخل مهلت، بدون درخواست باز/در‌جریان (مدیر با فلگ admin می‌تواند دور بزند)
    $isAdmRet = $isAdmin && !empty($rawBody['admin']);
    if (!$isAdmRet) {
        if ($status !== 'delivered') fail('درخواست مرجوعی فقط برای سفارش‌های «تحویل شده» امکان‌پذیر است.', 409);
        $rs = strtolower((string) ($order['return_status'] ?? ''));
        if (in_array($rs, ['requested', 'approved'], true)) fail('برای این سفارش پیش‌تر درخواست مرجوعی ثبت شده است؛ منتظر پاسخ کارشناس باشید.', 409);
        $createdAt = strtotime((string) ($order['created_at'] ?? 'now')) ?: time();
        if (time() - $createdAt > $returnWindow * 86400) {
            fail('مهلت ' . $returnWindow . ' روزه‌ی مرجوعی سپری شده است. قوانین: کالای نو با بسته‌بندی سالم، ظرف ' . $returnWindow . ' روز پس از تحویل.', 409);
        }
    }
    $reason = mb_substr(ary_clean_text((string) ($rawBody['reason'] ?? ''), 1980), 0, 2000);
    if (!$isAdmRet && mb_strlen($reason) < 10) fail('دلیل مرجوعی را کامل بنویسید (حداقل ۱۰ کاراکتر)؛ مثلاً «قطعه خراب رسید» یا «مدل اشتباه ارسال شده».', 400);
    if ($isAdmRet) ary_log('admin', 'RETURN-OPEN order=' . $rid . ' admin=' . (string) (currentAdminId() ?? '') . ' reason=' . mb_substr($reason, 0, 200));
    $up = $eng->pdo()->prepare('UPDATE ' . $Q('orders') . ' SET ' . $Q('return_status') . ' = ?, ' . $Q('return_reason') . ' = ?, ' . $Q('return_at') . ' = ? WHERE ' . $Q('id') . ' = ?');
    $up->execute(['requested', $reason, date('Y-m-d H:i:s'), $rid]);
    ok(['id' => $rid, 'return_status' => 'requested'], 'درخواست مرجوعی ثبت شد؛ حداکثر تا ۴۸ ساعت پاسخ داده می‌شود.');
}

switch ($action) {

    case 'getAll': {
        if (($table === 'settings' || $table === 'users') && !$isAdmin) fail('دسترسی به این جدول فقط برای مدیر پنل است.', 403);
        $where = '1=1'; $params = [];

        // سیاست خواندن برای کاربران مهمان
        if (!$isAdmin) {
            if ($table === 'reviews') { $where .= " AND status = 'approved'"; }
            if ($table === 'blog') { $where .= " AND status = 'published'"; }
            if ($table === 'orders') {
                if (!empty($_GET['user_phone']) && ary_is_ir_phone((string) $_GET['user_phone'])) {
                    $where .= ' AND user_phone = ?'; $params[] = preg_replace('/\D/', '', (string) $_GET['user_phone']);
                } else {
                    fail('برای مشاهده سفارش‌ها شماره موبایل خود را وارد کنید (یا وارد پنل مدیریت شوید).', 403);
                }
            }
            if ($table === 'tickets') {
                if (!empty($_GET['user_phone']) && ary_is_ir_phone((string) $_GET['user_phone'])) {
                    $where .= ' AND user_phone = ?'; $params[] = preg_replace('/\D/', '', (string) $_GET['user_phone']);
                } else {
                    fail('برای مشاهده تیکت‌ها شماره موبایل خود را وارد کنید.', 403);
                }
            }
        }
        if ($isAdmin && !empty($_GET['status'])) {
            $where .= ' AND status = ?'; $params[] = ary_clean_text((string) $_GET['status'], 50);
        }

        $order = $eng->hasColumn($table, 'created_at') ? ' ORDER BY ' . $Q('created_at') . ' DESC' : '';
        $stmt = $eng->pdo()->prepare("SELECT * FROM {$Q($table)} WHERE $where$order LIMIT 500");
        $stmt->execute($params);
        ok(ary_strip_secrets_all($stmt->fetchAll()));
    }

    case 'getById': {
        if (($table === 'settings' || $table === 'users') && !$isAdmin) fail('دسترسی به این جدول فقط برای مدیر پنل است.', 403);
        if (!ary_safe_id($id)) fail('id نامعتبر است.');
        $stmt = $eng->pdo()->prepare("SELECT * FROM {$Q($table)} WHERE id = ? LIMIT 1");
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$isAdmin && $table === 'reviews' && $row && ($row['status'] ?? '') !== 'approved') $row = null;
        if (!$isAdmin && in_array($table, ['orders', 'tickets'], true)) {
            $gPhone = preg_replace('/\D/', '', ary_clean_text((string) ($_GET['user_phone'] ?? '')));
            if (!ary_is_ir_phone($gPhone)) fail('برای مشاهده این رکورد شماره موبایل حساب خود را ارسال کنید.', 403);
            if ($row && (string) ($row['user_phone'] ?? '') !== $gPhone) $row = null; // متعلق به شما نیست
        }
        ok($row ? ary_strip_secrets($row) : null);
    }

    case 'upsert': {
        if ($table === 'users') fail('ویرایش مستقیم جدول users مجاز نیست.', 403);
        if ($table === 'tickets' && !$isAdmin) fail('برای این جدول از اکشن‌های اختصاصی (user_*/ticket_*) استفاده کنید.', 403);
        if (in_array($table, ADMIN_ONLY_TABLES, true) && !$isAdmin) fail('این عملیات فقط برای مدیر پنل است.', 403);
        write_guard();

        $record = $rawBody['record'] ?? $rawBody;
        $rid = ary_clean_text((string) ($record['id'] ?? ''));
        if (!ary_safe_id($rid)) fail('record.id نامعتبر است (حروف/ارقام/_- تا ۶۴ کاراکتر).');

        $cols = $eng->columnsOf($table);
        $toInsert = [];
        foreach ($cols as $col) {
            if ($col === 'password_hash' || $col === 'two_factor_password_hash') continue; // هرگز از این مسیر نه
            if (!array_key_exists($col, $record)) continue;
            $val = $record[$col];
            if (is_array($val) || is_object($val)) $val = json_encode($val, JSON_UNESCAPED_UNICODE);
            if ($val === null) { $toInsert[$col] = null; continue; }
            if (is_string($val) && $col !== 'created_at' && mb_strlen($val) > 1_000_000) fail('مقدار «' . $col . '» بیش از حد بزرگ است.');
            $toInsert[$col] = $val;
        }
        if (!$toInsert) fail('No valid fields');

        // سیاست نوشتن روی فیلدهای سفارش/تیکت توسط کاربر — همه‌چیز سمت سرور الزامی است
        $stockTxOpen = false;
        if (!$isAdmin) {
            if ($table === 'orders') {
                $Qc = fn(string $t) => AryaDbEngine::quoteIdent($eng->driver, $t);
                $exRow = null;
                if (!empty($toInsert['id'])) {
                    $stChk = $eng->pdo()->prepare('SELECT ' . $Qc('id') . ' FROM ' . $Qc($table) . ' WHERE ' . $Qc('id') . ' = ?');
                    $stChk->execute([(string) $toInsert['id']]);
                    $exRow = $stChk->fetchColumn();
                }
                // ۱) ویرایش سفارش ثبت‌شده از مسیر عمومی ممکن نیست (لغو/مرجوعی: order_cancel / order_return)
                if ($exRow !== false && $exRow !== null) {
                    fail('این سفارش پیش‌تر ثبت شده است؛ ویرایش آن از این مسیر مجاز نیست.', 403);
                }
                // ۲) فیلدلیست ورودی مشتری — از mass assignment/تشدید سطح دسترسی
                //    (status/admin_note/return_status/tracking_code/payment_method/...) جلوگیری می‌کند
                $clean = [];
                foreach (['id', 'user_name', 'user_email', 'address', 'items', 'delivery_slot', 'created_at'] as $f) {
                    if (array_key_exists($f, $toInsert)) $clean[$f] = $toInsert[$f];
                }
                $sessPhone = (string) ($_SESSION['user_phone'] ?? '');
                $phoneIn = ary_clean_text((string) ($toInsert['user_phone'] ?? ''), 20);
                $clean['user_phone'] = $sessPhone !== '' ? $sessPhone : $phoneIn; // کاربر لاگین‌شده فقط برای خودش
                if (!preg_match('/^09\d{9}$/', $clean['user_phone'])) fail('شماره موبایل سفارش نامعتبر است.', 400);
                if (mb_strlen(trim((string) ($clean['address'] ?? ''))) < 10) {
                    fail('آدرس تحویل الزامی است — شهر، خیابان، پلاک و واحد را کامل بنویسید.', 400);
                }
                $clean['address'] = ary_clean_text((string) $clean['address'], 1200);
                if (isset($clean['user_name'])) $clean['user_name'] = ary_clean_text((string) $clean['user_name'], 80);
                if (isset($clean['user_email'])) {
                    $clean['user_email'] = mb_strtolower(trim((string) $clean['user_email']));
                    if ($clean['user_email'] !== '' && !ary_is_email($clean['user_email'])) fail('ایمیل سفارش نامعتبر است.', 400);
                }
                if (isset($clean['delivery_slot'])) $clean['delivery_slot'] = ary_clean_text((string) $clean['delivery_slot'], 100);
                if (isset($clean['created_at']) && !preg_match('/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/', (string) $clean['created_at'])) unset($clean['created_at']);
                $clean['status'] = 'pending'; // وضعیت جدید همیشه pending — تایید فقط با فرایند مدیر
                // ۳) قیمت و آیتم‌ها دقیقاً از پایگاه داده محاسبه می‌شوند؛ total/قیمت کلاینت هرگز پذیرفته نمی‌شود
                $items = $clean['items'] ?? '[]';
                if (is_string($items)) $items = json_decode($items, true);
                if (!is_array($items) || count($items) < 1 || count($items) > 60) fail('سبد خرید خالی یا نامعتبر است.', 400);
                $Qp = $Qc('products');
                $hasStock = $eng->hasColumn('products', 'stock');
                $hasTitle = $eng->hasColumn('products', 'title');
                $serverTotal = 0.0; $stockOps = []; $itemsNorm = [];
                foreach ($items as $it) {
                    if (!is_array($it)) fail('یکی از آیتم‌های سبد خرید نامعتبر است.', 400);
                    $pid = ary_clean_text((string) ($it['id'] ?? ''), 64);
                    if (!ary_safe_id($pid)) fail('محصول سبد خرید نامعتبر است.', 400);
                    $qty = (int) ($it['qty'] ?? $it['quantity'] ?? 1);
                    if ($qty < 1 || $qty > 99) fail('تعداد هر کالا باید بین ۱ تا ۹۹ باشد.', 400);
                    $selCols = 'price' . ($hasStock ? ', stock' : '') . ($hasTitle ? ', title' : '');
                    $prQ = $eng->pdo()->prepare("SELECT $selCols FROM $Qp WHERE id = ? LIMIT 1");
                    $prQ->execute([$pid]);
                    $prow = $prQ->fetch(PDO::FETCH_ASSOC);
                    if (!$prow) fail('یکی از کالاهای سبد خرید دیگر وجود ندارد.', 404);
                    $price = round((float) $prow['price']);
                    if ($price <= 0) fail('قیمت یکی از کالاها نامعتبر است.', 409);
                    if ($hasStock) {
                        $st0 = (int) ($prow['stock'] ?? 0);
                        if ($st0 > 0 && $st0 < $qty) fail('موجودی یکی از کالاهای سبد خرید کافی نیست.', 409);
                    }
                    $serverTotal += $price * $qty;
                    $stockOps[$pid] = ($stockOps[$pid] ?? 0) + $qty;
                    $itemsNorm[] = ['id' => $pid, 'title' => (string) ($prow['title'] ?? ''), 'qty' => $qty, 'price' => $price];
                }
                $clean['items'] = json_encode($itemsNorm, JSON_UNESCAPED_UNICODE);
                // ۴) هزینهٔ ارسال بر پایهٔ تنظیمات فروشگاه (سرور) + برچسب بازهٔ زمانی تحویل
                $scfg = ary_shop_config();
                if (!((int) $scfg['free_over'] > 0 && $serverTotal >= (int) $scfg['free_over'])) $serverTotal += (int) $scfg['base_cost'];
                if (!empty($clean['delivery_slot'])) {
                    foreach (array_filter($scfg['shipping_options'], static fn($o) => !empty($o['active'])) as $o) {
                        if ($clean['delivery_slot'] === $o['id'] || str_starts_with((string) $clean['delivery_slot'], (string) $o['label'])) {
                            $serverTotal += (int) $o['extra_cost'];
                            $clean['delivery_slot'] = (string) $o['label'] . ' — ' . (int) $o['min_days'] . ' تا ' . (int) $o['max_days'] . ' روز کاری';
                            break;
                        }
                    }
                }
                $clean['total'] = (string) round($serverTotal);
                // ۵) رزرو موجودی پیش از درج سفارش (به‌روزرسانی شرطی — ضد فروش بیش‌ازحد)؛
                //    تراکنش فقط در صورت موفقیت INSERT کامیت می‌شود
                if ($hasStock && $stockOps) {
                    $eng->pdo()->beginTransaction();
                    $stockTxOpen = true;
                    foreach ($stockOps as $pid => $qty) {
                        $dec = $eng->pdo()->prepare("UPDATE $Qp SET stock = CASE WHEN stock > 0 THEN stock - ? ELSE stock END WHERE id = ? AND (stock = 0 OR stock >= ?)");
                        $dec->execute([$qty, $pid, $qty]);
                        if ($dec->rowCount() === 0) {
                            $eng->pdo()->rollBack(); $stockTxOpen = false;
                            fail('موجودی یکی از کالاها همین حالا تمام شده است؛ لطفاً دوباره تلاش کنید.', 409);
                        }
                    }
                }
                $toInsert = $clean;
            }
            if ($table === 'reviews') $toInsert['status'] = 'pending';
        }

        $keys = array_keys($toInsert);
        $sql = $eng->upsertSql($table, $keys);
        $vals = array_values($toInsert);
        try {
            $eng->pdo()->prepare($sql)->execute($vals);
            if ($stockTxOpen) $eng->pdo()->commit(); // موجودی + سفارش، اتمی و با هم
        } catch (Throwable $e) {
            if ($stockTxOpen && $eng->pdo()->inTransaction()) $eng->pdo()->rollBack();
            ary_log('upsert', $e->getMessage());
            fail('ذخیره‌سازی ناموفق بود. نام فیلدها را با ساختار جدول مطابقت دهید.', 422);
        }

        // ایمیل وضعیت سفارش: بعد از COMMIT، و هرگز باعث شکست ذخیره نمی‌شود
        if ($table === 'orders' && $isAdmin && !empty($toInsert['status'])) {
            try { ary_mail_order_status($rid, (string) $toInsert['status']); }
            catch (Throwable $e) { ary_log('mail_order_status', $e->getMessage()); }
        }

        ok(['id' => $rid]);
    }

    case 'delete': {
        if ($table === 'users' || $table === 'settings') fail('حذف این جدول از این مسیر مجاز نیست.', 403);
        if (!$isAdmin) fail('حذف فقط با حساب مدیر ممکن است.', 403);
        if (!str_starts_with(ary_get_header('Authorization'), 'Bearer ')) { if (!ary_csrf_valid()) fail('توکن CSRF معتبر لازم است.', 403); }
        if (!ary_safe_id($id)) fail('id نامعتبر است.');
        // لاگ امنیتی: snapshot رکورد پیش از حذف
        $snap = 'n/a'; $admId = '';
        try {
            $q = $eng->pdo()->prepare("SELECT * FROM {$Q($table)} WHERE id = ?");
            $q->execute([$id]);
            $row = $q->fetch();
            if ($row) {
                unset($row['password_hash'], $row['otp_hash'], $row['token_hash']);
                $snap = mb_substr(json_encode($row, JSON_UNESCAPED_UNICODE), 0, 1500);
            }
            $admId = (string) (currentAdminId() ?? '');
        } catch (Throwable $e) { /* لاگ نباید حذف را متوقف کند */ }
        $stmt = $eng->pdo()->prepare("DELETE FROM {$Q($table)} WHERE id = ?");
        $stmt->execute([$id]);
        $n = $stmt->rowCount();
        ary_log('admin', ($n > 0 ? 'DELETE-OK' : 'DELETE-NONE') . ' table=' . $table . ' id=' . $id . ' admin=' . $admId . ' snapshot=' . $snap);
        ok(['deleted' => $n > 0]);
    }

    case 'import': {
        if (!$isAdmin) fail('واردات دسته‌جمعی فقط برای مدیر است.', 403);
        if (!str_starts_with(ary_get_header('Authorization'), 'Bearer ')) { if (!ary_csrf_valid()) fail('توکن CSRF معتبر لازم است.', 403); }
        $records = $rawBody['records'] ?? [];
        if (!is_array($records) || !$records) fail('No records provided');
        if (count($records) > 500) fail('حداکثر ۵۰۰ رکورد در هر واردات.');

        $pdo = $eng->pdo();
        $pdo->beginTransaction();
        $count = 0;
        try {
            $cols = $eng->columnsOf($table);
            foreach ($records as $record) {
                if (!is_array($record)) continue;
                $rid = ary_clean_text((string) ($record['id'] ?? ''));
                if (!ary_safe_id($rid)) continue;
                $toInsert = [];
                foreach ($cols as $col) {
                    if ($col === 'password_hash') continue;
                    if (!array_key_exists($col, $record)) continue;
                    $val = $record[$col];
                    if (is_array($val) || is_object($val)) $val = json_encode($val, JSON_UNESCAPED_UNICODE);
                    $toInsert[$col] = $val;
                }
                if (!$toInsert) continue;
                $pdo->prepare($eng->upsertSql($table, array_keys($toInsert)))->execute(array_values($toInsert));
                $count++;
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            ary_log('import', $e->getMessage());
            fail('واردات ناموفق بود و لغو شد.', 422);
        }
        ok(['imported' => $count]);
    }

    case 'stats': {
        if (!$isAdmin) { // آمار عمومی فروشگاه برای صفحه اصلی (بدون جدول‌های حساس)
            ok(['products' => $eng->countRows('products'), 'reviews' => $eng->countRows('reviews')]);
        }
        $stats = [];
        foreach (ALLOWED_TABLES as $t) $stats[$t] = $eng->countRows($t);
        ok($stats);
    }

    default:
        fail("Unknown action: " . preg_replace('/[^a-z0-9_]/i', '', $action));
}
