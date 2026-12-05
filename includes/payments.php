<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — درگاه‌های پرداخت ایرانی (payments)
// File: includes/payments.php
//
// فقط درگاه‌های ایرانی. یک رجیستری (`GATEWAYS`) که هر درگاه را با
// نوع اتصال، واحد مبلغ (ریال/تومان) و فیلدهای اعتبارسنجی توصیف می‌کند؛
// افزودن درگاه تازه یعنی یک ردیف در همین رجیستری، نه کد جدا.
//
// سه خانواده:
//   rest  — API سادهٔ HTTPS (زرین‌پال، زیبال، آیدی‌پی، پی‌آی‌آر، نکست‌پی، پی‌پینگ)
//   soap  — وب‌سرویس با نام کاربری/ترمینال (به‌پرداخت ملت، پارسیان)
//   cert  — نیازمند گواهی/امضای دیجیتال (سامان، ملی، پاسارگاد، آسان‌پرداخت،
//           ایران‌کیش، سادرات)؛ در پنل دیده می‌شوند ولی تا وقتی گواهی و
//           کلید روی سرور قرار نگیرد، فعال‌شدن‌شان مسدود است — نه اینکه
//           دکمه‌ای باشد که در عمل کاری نکند.
//
// قاعدهٔ امنیتی: مبلغِ تأیید همیشه از رکورد پرداختِ ذخیره‌شده در سرور
// خوانده می‌شود، نه از چیزی که مرورگر یا درگاه برمی‌گرداند. تأیید دوبارهٔ
// یک پرداخت، سفارش را دست‌نخورده می‌گذارد (replay-safe).
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

require_once __DIR__ . '/secret.php';

final class Payments
{
    public const STORAGE_KEY = 'pay_config';

    /** وضعیت‌های رکورد پرداخت. */
    public const STATUSES = ['pending', 'paid', 'failed', 'canceled', 'replayed'];

    /**
     * رجیستری درگاه‌های ایرانی.
     * fields: key => [label, secret(bool), hint]
     */
    public const GATEWAYS = [
        'zarinpal' => [
            'label' => 'زرین‌پال', 'kind' => 'rest', 'unit' => 'rial', 'sandbox' => true,
            'fields' => ['merchant' => ['label' => 'کد مرچنت (Merchant ID)', 'secret' => true]],
            'note' => 'درگاه پرداخت زرین‌پال؛ نسخهٔ چهارم API.',
        ],
        'zibal' => [
            'label' => 'زیبال', 'kind' => 'rest', 'unit' => 'rial', 'sandbox' => true,
            'fields' => ['merchant' => ['label' => 'کد مرچنت (merchant)', 'secret' => true]],
            'note' => 'درگاه زیبال؛ مبلغ به ریال ارسال می‌شود.',
        ],
        'idpay' => [
            'label' => 'آی‌دی‌پی (IDPay)', 'kind' => 'rest', 'unit' => 'rial', 'sandbox' => true,
            'fields' => ['api_key' => ['label' => 'کلید API', 'secret' => true]],
            'note' => 'آی‌دی‌پی؛ حالت آزمایشی با هدر X-SANDBOX.',
        ],
        'payir' => [
            'label' => 'پی‌آی‌آر (Pay.ir)', 'kind' => 'rest', 'unit' => 'toman', 'sandbox' => false,
            'fields' => ['api' => ['label' => 'کلید API', 'secret' => true]],
            'note' => 'پی‌آی‌آر؛ مبلغ به تومان ارسال می‌شود.',
        ],
        'nextpay' => [
            'label' => 'نکست‌پی (NextPay)', 'kind' => 'rest', 'unit' => 'rial', 'sandbox' => false,
            'fields' => ['api_key' => ['label' => 'کلید API', 'secret' => true]],
            'note' => 'نکست‌پی؛ توکن با کد -1 و تأیید با کد 0.',
        ],
        'payping' => [
            'label' => 'پی‌پینگ (PayPing)', 'kind' => 'rest', 'unit' => 'toman', 'sandbox' => false,
            'fields' => ['token' => ['label' => 'توکن دسترسی (Bearer)', 'secret' => true]],
            'note' => 'پی‌پینگ؛ مبلغ به تومان.',
        ],
        'mellat' => [
            'label' => 'به‌پرداخت ملت', 'kind' => 'soap', 'unit' => 'rial', 'sandbox' => false,
            'fields' => [
                'terminal' => ['label' => 'شمارهٔ ترمینال', 'secret' => false],
                'username' => ['label' => 'نام کاربری', 'secret' => false],
                'password' => ['label' => 'رمز عبور', 'secret' => true],
            ],
            'note' => 'درگاه ملت (SOAP)؛ ورود با ترمینال/نام کاربری/رمز و ارسال فرم به startpay.mellat.',
        ],
        'parsian' => [
            'label' => 'پارسیان', 'kind' => 'soap', 'unit' => 'rial', 'sandbox' => false,
            'fields' => ['login' => ['label' => 'شناسهٔ پذیرنده (LoginAccount)', 'secret' => true]],
            'note' => 'درگاه پارسیان (SOAP)؛ SalePaymentRequest و ConfirmPayment.',
        ],

        // ── نیازمند گواهی/امضای دیجیتال (در پنل دیده می‌شوند، فعال‌سازی مسدود) ──
        'sep' => [
            'label' => 'سامان (سپ)', 'kind' => 'cert', 'unit' => 'rial', 'sandbox' => false,
            'fields' => [
                'terminal' => ['label' => 'شناسهٔ ترمینال', 'secret' => false],
                'cert' => ['label' => 'مسیر گواهی/کلید خصوصی روی سرور', 'secret' => false],
            ],
            'note' => 'امضای RSA لازم است؛ گواهی و کلید باید روی سرور قرار گیرد.',
        ],
        'sadad' => [
            'label' => 'سداد (بانک ملی)', 'kind' => 'cert', 'unit' => 'rial', 'sandbox' => false,
            'fields' => [
                'terminal' => ['label' => 'شناسهٔ ترمینال', 'secret' => false],
                'cert' => ['label' => 'کلید خصوصی/گواهی', 'secret' => false],
            ],
            'note' => 'تبادل کلید RSA؛ بدون کلید امضا امکان‌پذیر نیست.',
        ],
        'pasargad' => [
            'label' => 'پاسارگاد', 'kind' => 'cert', 'unit' => 'rial', 'sandbox' => false,
            'fields' => [
                'terminal' => ['label' => 'شناسهٔ ترمینال', 'secret' => false],
                'cert' => ['label' => 'گواهی/کلید امضا', 'secret' => false],
            ],
            'note' => 'درخواست امضاشده با کلید پذیرنده.',
        ],
        'asanpardakht' => [
            'label' => 'آسان‌پرداخت', 'kind' => 'cert', 'unit' => 'rial', 'sandbox' => false,
            'fields' => [
                'merchant' => ['label' => 'شناسهٔ پذیرنده', 'secret' => false],
                'cert' => ['label' => 'کلید/گواهی رمزنگاری', 'secret' => false],
            ],
            'note' => 'توکن رمزنگاری‌شده؛ نیازمند کلید عمومی درگاه.',
        ],
        'irankish' => [
            'label' => 'ایران‌کیش', 'kind' => 'cert', 'unit' => 'rial', 'sandbox' => false,
            'fields' => [
                'terminal' => ['label' => 'شناسهٔ ترمینال', 'secret' => false],
                'cert' => ['label' => 'گواهی/کلید RSA و AES', 'secret' => false],
            ],
            'note' => 'ترکیب RSA و AES برای ساخت توکن.',
        ],
        'sepehr' => [
            'label' => 'سپهر (بانک صادرات)', 'kind' => 'cert', 'unit' => 'rial', 'sandbox' => false,
            'fields' => [
                'terminal' => ['label' => 'شناسهٔ ترمینال', 'secret' => false],
                'cert' => ['label' => 'گواهی/کلید امضا', 'secret' => false],
            ],
            'note' => 'امضای دیجیتال تراکنش الزامی است.',
        ],
    ];

    /** @var array<string,mixed>|null */
    private static ?array $cache = null;

    /** Test seam: callable(string $method, string $url, array $headers, ?string $body): array{status:int,body:string,error:?string} */
    public static $http = null;

    public static $storeGet = null;
    public static $storeSet = null;
    public static $settingsOverride = null;

    // ── تنظیمات ─────────────────────────────────────────────────

    public static function defaults(): array
    {
        return [
            'enabled'       => false,
            'gateway'       => 'zarinpal',
            'sandbox'       => false,
            'callback_base' => '',
            'min_amount'    => 1000,
            'max_amount'    => 500000000,
            'creds'         => [],
            'updated_at'    => null,
        ];
    }

    private static function rawStored(): ?string
    {
        if (is_callable(self::$storeGet)) return call_user_func(self::$storeGet);
        return function_exists('ary_setting_get') ? ary_setting_get(self::STORAGE_KEY) : null;
    }

    private static function persist(string $json): void
    {
        if (is_callable(self::$storeSet)) { call_user_func(self::$storeSet, $json); return; }
        if (function_exists('ary_setting_set')) ary_setting_set(self::STORAGE_KEY, $json);
    }

    public static function settings(): array
    {
        if (self::$settingsOverride !== null) return self::$settingsOverride;
        if (self::$cache !== null) return self::$cache;

        $out = self::defaults();
        $raw = self::rawStored();
        if (is_string($raw) && $raw !== '') {
            $j = json_decode($raw, true);
            if (is_array($j)) {
                foreach (['enabled', 'gateway', 'sandbox', 'callback_base', 'min_amount', 'max_amount', 'updated_at'] as $k) {
                    if (array_key_exists($k, $j)) $out[$k] = $j[$k];
                }
                if (isset($j['creds']) && is_array($j['creds'])) {
                    foreach (self::GATEWAYS as $gid => $g) {
                        $row = $j['creds'][$gid] ?? null;
                        if (!is_array($row)) continue;
                        $creds = [];
                        foreach ($g['fields'] as $fk => $meta) {
                            $enc = (string) ($row[$fk . '_enc'] ?? '');
                            $mode = (string) ($row[$fk . '_mode'] ?? 'none');
                            $creds[$fk] = $enc === '' ? '' : Secret::decrypt($enc, $mode);
                        }
                        $out['creds'][$gid] = $creds;
                    }
                }
            }
        }
        $out['enabled'] = (bool) $out['enabled'];
        $out['sandbox'] = (bool) $out['sandbox'];
        if (!isset(self::GATEWAYS[(string) $out['gateway']])) $out['gateway'] = 'zarinpal';
        $out['min_amount'] = max(0, (int) $out['min_amount']);
        $out['max_amount'] = max($out['min_amount'], (int) $out['max_amount']);
        $out['callback_base'] = rtrim((string) $out['callback_base'], '/');
        self::$cache = $out;
        return $out;
    }

    public static function flush(): void { self::$cache = null; }

    public static function catalog(): array
    {
        $out = [];
        foreach (self::GATEWAYS as $id => $g) {
            $fields = [];
            foreach ($g['fields'] as $k => $m) $fields[] = ['key' => $k, 'label' => $m['label'], 'secret' => (bool) $m['secret']];
            $out[] = [
                'id'        => $id,
                'label'     => $g['label'],
                'kind'      => $g['kind'],
                'unit'      => $g['unit'],
                'sandbox'   => (bool) $g['sandbox'],
                'available' => $g['kind'] !== 'cert',
                'fields'    => $fields,
                'note'      => $g['note'],
            ];
        }
        return $out;
    }

    public static function meta(string $gateway): ?array
    {
        return self::GATEWAYS[$gateway] ?? null;
    }

    /** آیا همهٔ فیلدهای لازمِ این درگاه پر شده‌اند؟ */
    public static function hasCreds(string $gateway, ?array $cfg = null): bool
    {
        $g = self::meta($gateway);
        if (!$g) return false;
        $cfg = $cfg ?? self::settings();
        $creds = $cfg['creds'][$gateway] ?? [];
        foreach (array_keys($g['fields']) as $k) {
            if (trim((string) ($creds[$k] ?? '')) === '') return false;
        }
        return true;
    }

    public static function enabled(): bool
    {
        $s = self::settings();
        if (!$s['enabled']) return false;
        $g = self::meta((string) $s['gateway']);
        return $g !== null && $g['kind'] !== 'cert' && self::hasCreds((string) $s['gateway'], $s);
    }

    public static function mask(string $v): string
    {
        $v = trim($v);
        $len = mb_strlen($v);
        if ($len <= 4) return $len === 0 ? '' : str_repeat('•', $len);
        return str_repeat('•', max(0, $len - 4)) . mb_substr($v, -4);
    }

    /**
     * ذخیرهٔ تنظیمات. `$fail` فقط برای تست است؛ در غیر این صورت fail() سراسری.
     * @return array<string,mixed>
     */
    public static function saveSettings(array $in, ?callable $fail = null): array
    {
        $boom = function (string $msg, int $code = 422) use ($fail): void {
            if ($fail !== null) { $fail($msg); throw new RuntimeException($msg); }
            fail($msg, $code);
        };

        $cur = self::settings();

        $gateway = (string) ($in['gateway'] ?? $cur['gateway']);
        $g = self::meta($gateway);
        if (!$g) $boom('درگاه پرداخت نامعتبر است.');

        if ($g['kind'] === 'cert') {
            $boom('«' . $g['label'] . '» به گواهی/امضای دیجیتال نیاز دارد؛ کلید و گواهی را روی سرور قرار دهید و از پشتیبانی بخواهید فعال شود.');
        }

        // اعتبارنامه‌ها: مقدار خالی یعنی «دست نزن»، true برای پاک‌کردن
        $credsIn = is_array($in['creds'] ?? null) ? (array) $in['creds'] : [];
        if (isset($credsIn[$gateway]) && is_array($credsIn[$gateway])) $credsIn = $credsIn[$gateway]; // هر دو شکل پذیرفته می‌شود
        $stored = $cur['creds'] ?? [];
        $creds = $stored;
        foreach ($g['fields'] as $fk => $meta) {
            $raw = isset($credsIn[$fk]) ? trim((string) $credsIn[$fk]) : '';
            if ($raw !== '') { $creds[$gateway][$fk] = $raw; continue; }
            if (!empty($credsIn[$fk . '_clear'])) $creds[$gateway][$fk] = '';
        }

        $min = $cur['min_amount'];
        if (isset($in['min_amount']) && $in['min_amount'] !== '') {
            if (!is_numeric($in['min_amount']) || (int) $in['min_amount'] < 0 || (int) $in['min_amount'] > 100000000) {
                $boom('حداقل مبلغ نامعتبر است.');
            }
            $min = (int) $in['min_amount'];
        }
        $max = $cur['max_amount'];
        if (isset($in['max_amount']) && $in['max_amount'] !== '') {
            if (!is_numeric($in['max_amount']) || (int) $in['max_amount'] <= 0 || (int) $in['max_amount'] > 2000000000) {
                $boom('حداکثر مبلغ نامعتبر است.');
            }
            $max = (int) $in['max_amount'];
        }
        if ($min > $max) $boom('حداقل مبلغ نمی‌تواند از حداکثر بیشتر باشد.');

        $callbackBase = rtrim(trim((string) ($in['callback_base'] ?? $cur['callback_base'])), '/');
        if ($callbackBase !== '' && !preg_match('#^https?://[^\s<>"\']+$#i', $callbackBase)) {
            $boom('آدرس پایه باید کامل و با http(s):// شروع شود.');
        }

        $enabled = array_key_exists('enabled', $in) ? !empty($in['enabled']) : (bool) $cur['enabled'];

        // سه شرط فعال‌سازی: اعتبارنامه، آدرس برگشت، و درگاه قابل‌استفاده
        if ($enabled) {
            $missing = [];
            foreach ($g['fields'] as $fk => $meta) {
                if (trim((string) ($creds[$gateway][$fk] ?? '')) === '') $missing[] = $meta['label'];
            }
            if ($missing) $boom('برای فعال‌سازی این درگاه، این فیلدها لازم‌اند: ' . implode('، ', $missing));
            if ($callbackBase === '') $boom('برای فعال‌سازی، «آدرس پایهٔ سایت» را وارد کنید (مثلاً https://shop.example.com).');
        }

        $data = [
            'enabled'       => $enabled,
            'gateway'       => $gateway,
            'sandbox'       => !empty($in['sandbox']) && !empty($g['sandbox']),
            'callback_base' => $callbackBase,
            'min_amount'    => $min,
            'max_amount'    => $max,
            'creds'         => self::encryptCreds($creds),
            'updated_at'    => gmdate('c'),
        ];
        self::persist(json_encode($data, JSON_UNESCAPED_UNICODE));
        self::$cache = null;
        return self::settings();
    }

    /** اعتبارنامه‌ها رمزنگاری‌شده ذخیره می‌شوند؛ کلید خام هرگز در دیتابیس نمی‌ماند. */
    private static function encryptCreds(array $creds): array
    {
        $out = [];
        foreach ($creds as $gid => $fields) {
            if (!is_array($fields)) continue;
            foreach ($fields as $k => $v) {
                $v = trim((string) $v);
                if ($v === '') continue;
                [$enc, $mode] = Secret::encrypt($v);
                $out[$gid][$k . '_enc'] = $enc;
                $out[$gid][$k . '_mode'] = $mode;
            }
        }
        return $out;
    }

    /** @return array<string,mixed> */
    public static function presentSettings(): array
    {
        $s = self::settings();
        $gid = (string) $s['gateway'];
        $g = self::meta($gid) ?: self::meta('zarinpal');
        $creds = $s['creds'][$gid] ?? [];

        $fields = [];
        foreach ($g['fields'] as $k => $meta) {
            $v = (string) ($creds[$k] ?? '');
            $fields[] = [
                'key'    => $k,
                'label'  => $meta['label'],
                'secret' => (bool) $meta['secret'],
                'filled' => $v !== '',
                'hint'   => $v === '' ? '' : ($meta['secret'] ? self::mask($v) : $v),
            ];
        }

        $logs = function_exists('engine') ? self::recent(10) : [];
        $stats = function_exists('engine') ? self::stats() : ['paid' => 0, 'pending' => 0, 'failed' => 0, 'sum30' => 0];

        return [
            'enabled'      => (bool) $s['enabled'],
            'gateway'      => $gid,
            'gatewayLabel' => $g['label'],
            'unit'         => $g['unit'],
            'sandbox'      => (bool) $s['sandbox'],
            'sandboxSupported' => (bool) $g['sandbox'],
            'callbackBase' => (string) $s['callback_base'],
            'minAmount'    => (int) $s['min_amount'],
            'maxAmount'    => (int) $s['max_amount'],
            'fields'       => $fields,
            'catalog'      => self::catalog(),
            'updatedAt'    => $s['updated_at'] ?? null,
            'ready'        => self::enabled(),
            'stats'        => $stats,
            'log'          => $logs,
        ];
    }

    /** آنچه فروشگاه برای تصمیم «نمایش دکمهٔ پرداخت» لازم دارد. */
    public static function presentPublic(): array
    {
        $s = self::settings();
        return [
            'enabled' => self::enabled(),
            'label'   => self::enabled() ? (self::meta((string) $s['gateway'])['label'] ?? '') : '',
            'min'     => (int) $s['min_amount'],
            'max'     => (int) $s['max_amount'],
        ];
    }

    /** گزارش وضعیت برای دکمهٔ «بررسی» پنل: بدون تماس با درگاه، بدون ادعای دروغ. */
    public static function diagnose(): array
    {
        $s = self::settings();
        $gid = (string) $s['gateway'];
        $g = self::meta($gid) ?: [];
        $missing = [];
        foreach (($g['fields'] ?? []) as $k => $meta) {
            if (trim((string) ($s['creds'][$gid][$k] ?? '')) === '') $missing[] = $meta['label'];
        }
        return [
            'gateway'     => $gid,
            'kind'        => $g['kind'] ?? '',
            'unit'        => $g['unit'] ?? '',
            'missing'     => $missing,
            'callbackBase'=> (string) $s['callback_base'],
            'callbackUrl' => self::callbackUrl($s),
            'ready'       => self::enabled(),
            'sandbox'     => (bool) $s['sandbox'],
            'curl'        => function_exists('curl_init'),
            'certRequired'=> ($g['kind'] ?? '') === 'cert',
        ];
    }

    // ── ساخت آدرس برگشت ────────────────────────────────────────

    public static function callbackUrl(?array $cfg = null): string
    {
        $cfg = $cfg ?? self::settings();
        $base = rtrim((string) $cfg['callback_base'], '/');
        if ($base === '') $base = self::guessBase();
        return $base . '/Db.php?action=pay_callback';
    }

    /** آدرس پایه را از درخواست حدس می‌زند (فقط برای پیشنهاد در پنل). */
    public static function guessBase(): string
    {
        try {
            $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
                || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
            $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
            if ($host === '' || !preg_match('/^[A-Za-z0-9.\-:\[\]]+$/', $host)) return '';
            $dir = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
            return ($https ? 'https' : 'http') . '://' . $host . ($dir === '/' || $dir === '.' ? '' : $dir);
        } catch (Throwable $e) {
            return '';
        }
    }

    // ── مبلغ ───────────────────────────────────────────────────

    /** تومان → واحد درگاه (ریال = ×۱۰). */
    public static function toUnit(int $toman, string $unit): int
    {
        return $unit === 'rial' ? $toman * 10 : $toman;
    }

    public static function fromUnit(int $amount, string $unit): int
    {
        return $unit === 'rial' ? (int) round($amount / 10) : $amount;
    }

    private static function amountOk(int $toman, array $cfg): bool
    {
        return $toman >= (int) $cfg['min_amount'] && $toman <= (int) $cfg['max_amount'];
    }

    private static function no(string $msg, string $gateway = ''): array
    {
        return ['ok' => false, 'paid' => false, 'message' => $msg, 'gateway' => $gateway, 'authority' => '', 'refId' => ''];
    }

    // ── درخواست پرداخت ─────────────────────────────────────────

    /**
     * @param array{id:string,amount:int} $order
     * @return array{ok:bool,mode?:string,redirect?:string,form?:array,authority?:string,message?:string,gateway?:string,unitAmount?:int}
     */
    public static function create(array $order, string $callbackUrl, ?array $cfg = null): array
    {
        $cfg = $cfg ?? self::settings();
        if (empty($cfg['enabled'])) return self::no('پرداخت آنلاین در پنل مدیریت فعال نشده است.');

        $gid = (string) $cfg['gateway'];
        $g = self::meta($gid);
        if (!$g) return self::no('درگاه انتخاب‌شده شناخته‌شده نیست.', $gid);
        if ($g['kind'] === 'cert') return self::no('این درگاه به گواهی/امضای دیجیتال نیاز دارد و در این نسخه فعال نمی‌شود.', $gid);

        $orderId = trim((string) ($order['id'] ?? ''));
        if (!preg_match('/^[A-Za-z0-9_\-]{1,64}$/', $orderId)) return self::no('شناسهٔ سفارش نامعتبر است.', $gid);

        $toman = (int) ($order['amount'] ?? 0);
        if ($toman <= 0) return self::no('مبلغ سفارش نامعتبر است.', $gid);
        if (!self::amountOk($toman, $cfg)) return self::no('مبلغ سفارش خارج از بازهٔ مجاز پرداخت است.', $gid);

        if (!self::hasCreds($gid, $cfg)) return self::no('اعتبارنامهٔ درگاه کامل نیست؛ پنل مدیریت را ببینید.', $gid);
        if (!preg_match('#^https?://#i', $callbackUrl)) return self::no('آدرس برگشت از درگاه نامعتبر است.', $gid);

        $unitAmount = self::toUnit($toman, $g['unit']);
        $creds = $cfg['creds'][$gid] ?? [];

        switch ($gid) {
            case 'zarinpal': return self::reqZarinpal($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
            case 'zibal':    return self::reqZibal($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
            case 'idpay':    return self::reqIdpay($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
            case 'payir':    return self::reqPayir($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
            case 'nextpay':  return self::reqNextpay($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
            case 'payping':  return self::reqPayping($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
            case 'mellat':   return self::reqMellat($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
            case 'parsian':  return self::reqParsian($creds, $unitAmount, $orderId, $callbackUrl, $cfg);
        }
        return self::no('درگاه پشتیبانی نمی‌شود.', $gid);
    }

    // ── تأیید پرداخت ───────────────────────────────────────────

    /**
     * @param array{gateway:string,amount:int,authority:string,order_id:string} $payment
     * @return array{ok:bool,paid:bool,refId:string,message:string,amount:int}
     */
    public static function verify(array $payment, array $params = [], ?array $cfg = null): array
    {
        $cfg = $cfg ?? self::settings();
        $gid = (string) ($payment['gateway'] ?? '');
        $g = self::meta($gid);
        if (!$g) return self::no('درگاه پرداخت نامعتبر است.', $gid);
        if ($g['kind'] === 'cert') return self::no('این درگاه در این نسخه فعال نمی‌شود.', $gid);

        $creds = $cfg['creds'][$gid] ?? [];
        $toman = (int) ($payment['amount'] ?? 0);
        $unitAmount = self::toUnit($toman, $g['unit']);
        $authority = trim((string) ($payment['authority'] ?? ''));
        if ($authority === '') return self::no('شناسهٔ پرداخت در درگاه یافت نشد.', $gid);

        $callbackOk = self::callbackFlag($gid, $params);
        if ($callbackOk === false) return self::no('پرداخت در درگاه ناموفق/لغو شد.', $gid);

        switch ($gid) {
            case 'zarinpal': return self::verZarinpal($creds, $unitAmount, $authority, $g, $cfg);
            case 'zibal':    return self::verZibal($creds, $unitAmount, $authority, $g, $cfg);
            case 'idpay':    return self::verIdpay($creds, $unitAmount, $authority, (string) ($payment['order_id'] ?? ''), $g, $cfg);
            case 'payir':    return self::verPayir($creds, $unitAmount, $authority, $g, $cfg);
            case 'nextpay':  return self::verNextpay($creds, $unitAmount, $authority, $g, $cfg);
            case 'payping':  return self::verPayping($creds, $unitAmount, $authority, $g, $cfg);
            case 'mellat':   return self::verMellat($creds, $unitAmount, $authority, (string) ($payment['order_id'] ?? ''), $g, $params, $cfg);
            case 'parsian':  return self::verParsian($creds, $unitAmount, $authority, (string) ($payment['order_id'] ?? ''), $g, $cfg);
        }
        return self::no('درگاه پشتیبانی نمی‌شود.', $gid);
    }

    /** شناسهٔ پرداخت از پارامترهای برگشتی درگاه. */
    public static function callbackAuthority(string $gateway, array $q): string
    {
        $map = [
            'zarinpal' => ['Authority'],
            'zibal'    => ['trackId'],
            'idpay'    => ['id'],
            'payir'    => ['token'],
            'nextpay'  => ['trans_id'],
            'payping'  => ['refid', 'code'],
            'mellat'   => ['RefId'],
            'parsian'  => ['Token'],
        ];
        foreach ($map[$gateway] ?? [] as $k) {
            if (isset($q[$k]) && trim((string) $q[$k]) !== '') return trim((string) $q[$k]);
        }
        return '';
    }

    /** آیا خودِ برگشت درگاه می‌گوید موفق بود؟ null = باید از API پرسید. */
    public static function callbackFlag(string $gateway, array $q): ?bool
    {
        $v = function (array $keys) use ($q): ?string {
            foreach ($keys as $k) if (isset($q[$k]) && trim((string) $q[$k]) !== '') return trim((string) $q[$k]);
            return null;
        };
        switch ($gateway) {
            case 'zarinpal':
                $s = $v(['Status']);
                if ($s === null) return null;
                return strtoupper($s) === 'OK';
            case 'zibal':
                $s = $v(['success', 'status']);
                if ($s === null) return null;
                return in_array(strtolower($s), ['1', 'true', 'success'], true);
            case 'idpay':
                $s = $v(['status']);
                if ($s === null) return null;
                return in_array($s, ['100', '101', '10', '11'], true);
            case 'payir':
                $s = $v(['status']);
                if ($s === null) return null;
                return $s === '1';
            case 'mellat':
                $s = $v(['ResCode', 'rescode']);
                if ($s === null) return null;
                return $s === '0';
            case 'parsian':
                $s = $v(['status', 'Status']);
                if ($s === null) return null;
                return $s === '0';
        }
        return null;
    }

    // ── لایهٔ HTTP ─────────────────────────────────────────────

    /** @return array{status:int,body:string,error:?string} */
    private static function http(string $method, string $url, array $headers = [], ?string $body = null): array
    {
        if (is_callable(self::$http)) {
            $res = call_user_func(self::$http, $method, $url, $headers, $body);
            return is_array($res) ? ($res + ['status' => 0, 'body' => '', 'error' => null]) : ['status' => 0, 'body' => '', 'error' => 'seam'];
        }
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CUSTOMREQUEST  => $method,
                CURLOPT_TIMEOUT        => 20,
                CURLOPT_CONNECTTIMEOUT => 10,
                CURLOPT_HTTPHEADER     => $headers,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
            ]);
            if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
            $out = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            $err = $out === false ? (curl_error($ch) ?: 'curl failed') : null;
            curl_close($ch);
            return ['status' => $status, 'body' => is_string($out) ? $out : '', 'error' => $err];
        }
        // fallback بدون curl (بعضی هاست‌ها curl را می‌بندند)
        $ctx = stream_context_create(['http' => [
            'method' => $method, 'header' => implode("\r\n", $headers),
            'content' => $body ?? '', 'timeout' => 20, 'ignore_errors' => true,
        ]]);
        $out = @file_get_contents($url, false, $ctx);
        $status = 0;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', (string) $http_response_header[0], $m)) $status = (int) $m[1];
        return ['status' => $status, 'body' => is_string($out) ? $out : '', 'error' => $out === false ? 'request failed' : null];
    }

    private static function postJson(string $url, array $payload, array $headers = []): array
    {
        $headers[] = 'Accept: application/json';
        $headers[] = 'Content-Type: application/json';
        return self::http('POST', $url, $headers, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    private static function json(string $body): ?array
    {
        $j = json_decode($body, true);
        return is_array($j) ? $j : null;
    }

    private static function xmlValue(string $body, string $tag): string
    {
        if (preg_match('#<(?:\w+:)?' . preg_quote($tag, '#') . '(?:\s[^>]*)?>(.*?)</(?:\w+:)?' . preg_quote($tag, '#') . '>#is', $body, $m)) {
            return trim(html_entity_decode($m[1], ENT_QUOTES | ENT_XML1, 'UTF-8'));
        }
        return '';
    }

    private static function base(string $sandbox, string $live): string
    {
        $s = self::settings();
        return !empty($s['sandbox']) ? $sandbox : $live;
    }

    private static function okRedirect(string $gateway, int $unitAmount, string $authority, string $url): array
    {
        return ['ok' => true, 'mode' => 'redirect', 'gateway' => $gateway, 'authority' => $authority,
                'unitAmount' => $unitAmount, 'redirect' => $url, 'message' => ''];
    }

    private static function okForm(string $gateway, int $unitAmount, string $authority, string $action, array $fields): array
    {
        return ['ok' => true, 'mode' => 'form', 'gateway' => $gateway, 'authority' => $authority,
                'unitAmount' => $unitAmount, 'form' => ['action' => $action, 'method' => 'POST', 'fields' => $fields],
                'message' => ''];
    }

    private static function paidOk(string $gateway, string $refId, string $msg = 'پرداخت تأیید شد.'): array
    {
        return ['ok' => true, 'paid' => true, 'gateway' => $gateway, 'refId' => $refId, 'message' => $msg];
    }

    // ── زرین‌پال ────────────────────────────────────────────────

    private static function reqZarinpal(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $base = self::base('https://sandbox.zarinpal.com', 'https://payment.zarinpal.com');
        $r = self::postJson($base . '/pg/v4/payment/request.json', [
            'merchant_id'  => (string) $c['merchant'],
            'amount'       => $amount,
            'callback_url' => $cb,
            'description'  => 'سفارش ' . $orderId,
        ]);
        $j = self::json($r['body']);
        $code = (int) ($j['data']['code'] ?? 0);
        $auth = (string) ($j['data']['authority'] ?? '');
        if ($r['error'] !== null || $code !== 100 || $auth === '') {
            $msg = (string) ($j['errors']['message'] ?? $r['error'] ?? ('کد ' . $code));
            return self::no('زرین‌پال درخواست را نپذیرفت: ' . $msg, 'zarinpal');
        }
        return self::okRedirect('zarinpal', $amount, $auth, $base . '/pg/StartPay/' . $auth);
    }

    private static function verZarinpal(array $c, int $amount, string $authority, array $g, array $cfg): array
    {
        $base = self::base('https://sandbox.zarinpal.com', 'https://payment.zarinpal.com');
        $r = self::postJson($base . '/pg/v4/payment/verify.json', [
            'merchant_id' => (string) $c['merchant'],
            'amount'      => $amount,
            'authority'   => $authority,
        ]);
        $j = self::json($r['body']);
        $code = (int) ($j['data']['code'] ?? 0);
        $ref = (string) ($j['data']['ref_id'] ?? '');
        if ($code === 101) return self::paidOk('zarinpal', $ref, 'این تراکنش قبلاً تأیید شده بود.');
        if ($code !== 100) return self::no('زرین‌پال تأیید نکرد: ' . (string) ($j['errors']['message'] ?? $r['error'] ?? ('کد ' . $code)), 'zarinpal');
        return self::paidOk('zarinpal', $ref);
    }

    // ── زیبال ───────────────────────────────────────────────────

    private static function reqZibal(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $host = self::base('https://sandbox.zibal.ir', 'https://gateway.zibal.ir');
        $r = self::postJson($host . '/v1/request', [
            'merchant'    => (string) $c['merchant'],
            'amount'      => $amount,
            'callbackUrl' => $cb,
            'description' => 'سفارش ' . $orderId,
        ]);
        $j = self::json($r['body']);
        $result = (int) ($j['result'] ?? -1);
        $track = (string) ($j['trackId'] ?? '');
        if ($r['error'] !== null || $result !== 100 || $track === '') {
            return self::no('زیبال درخواست را نپذیرفت: ' . (string) ($j['message'] ?? $r['error'] ?? ('نتیجه ' . $result)), 'zibal');
        }
        return self::okRedirect('zibal', $amount, $track, $host . '/start/' . $track);
    }

    private static function verZibal(array $c, int $amount, string $trackId, array $g, array $cfg): array
    {
        $host = self::base('https://sandbox.zibal.ir', 'https://gateway.zibal.ir');
        $r = self::postJson($host . '/v1/verify', ['merchant' => (string) $c['merchant'], 'trackId' => $trackId]);
        $j = self::json($r['body']);
        $result = (int) ($j['result'] ?? -1);
        if ($result !== 100) return self::no('زیبال تأیید نکرد: ' . (string) ($j['message'] ?? ('نتیجه ' . $result)), 'zibal');
        $got = (int) ($j['amount'] ?? 0);
        if ($got > 0 && $got !== $amount) return self::no('مبلغ تأییدشده با مبلغ سفارش نمی‌خواند.', 'zibal');
        return self::paidOk('zibal', (string) ($j['refNumber'] ?? ''));
    }

    // ── آی‌دی‌پی ────────────────────────────────────────────────

    private static function idpayHeaders(array $c, array $cfg): array
    {
        $h = ['X-API-KEY: ' . (string) $c['api_key']];
        if (!empty($cfg['sandbox'])) $h[] = 'X-SANDBOX: 1';
        return $h;
    }

    private static function reqIdpay(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $r = self::postJson('https://api.idpay.ir/v1.1/payment', [
            'order_id' => $orderId,
            'amount'   => $amount,
            'callback' => $cb,
        ], self::idpayHeaders($c, $cfg));
        $j = self::json($r['body']);
        $id = (string) ($j['id'] ?? '');
        $link = (string) ($j['link'] ?? '');
        if ($r['error'] !== null || $id === '' || $link === '') {
            return self::no('آی‌دی‌پی درخواست را نپذیرفت: ' . (string) ($j['error_message'] ?? $r['error'] ?? ''), 'idpay');
        }
        return self::okRedirect('idpay', $amount, $id, $link);
    }

    private static function verIdpay(array $c, int $amount, string $id, string $orderId, array $g, array $cfg): array
    {
        $r = self::postJson('https://api.idpay.ir/v1.1/payment/verify', [
            'id'       => $id,
            'order_id' => $orderId,
        ], self::idpayHeaders($c, $cfg));
        $j = self::json($r['body']);
        $status = (string) ($j['status'] ?? '');
        if (!in_array($status, ['100', '101'], true)) {
            return self::no('آی‌دی‌پی تأیید نکرد: ' . (string) ($j['error_message'] ?? ('وضعیت ' . $status)), 'idpay');
        }
        $got = (int) ($j['amount'] ?? 0);
        if ($got > 0 && $got !== $amount) return self::no('مبلغ تأییدشده با مبلغ سفارش نمی‌خواند.', 'idpay');
        return self::paidOk('idpay', (string) ($j['track_id'] ?? ''), $status === '101' ? 'این تراکنش قبلاً تأیید شده بود.' : 'پرداخت تأیید شد.');
    }

    // ── پی‌آی‌آر ────────────────────────────────────────────────

    private static function reqPayir(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $r = self::postJson('https://pay.ir/pg/send', [
            'api'      => (string) $c['api'],
            'amount'   => $amount,
            'redirect' => $cb,
        ]);
        $j = self::json($r['body']);
        $token = (string) ($j['token'] ?? '');
        if ((int) ($j['status'] ?? 0) !== 1 || $token === '') {
            return self::no('پی‌آی‌آر درخواست را نپذیرفت: ' . (string) ($j['errorMessage'] ?? $j['errorCode'] ?? ''), 'payir');
        }
        return self::okRedirect('payir', $amount, $token, 'https://pay.ir/pg/' . $token);
    }

    private static function verPayir(array $c, int $amount, string $token, array $g, array $cfg): array
    {
        $r = self::postJson('https://pay.ir/pg/verify', ['api' => (string) $c['api'], 'token' => $token]);
        $j = self::json($r['body']);
        if ((int) ($j['status'] ?? 0) !== 1) {
            return self::no('پی‌آی‌آر تأیید نکرد: ' . (string) ($j['errorMessage'] ?? ''), 'payir');
        }
        return self::paidOk('payir', (string) ($j['transId'] ?? ''));
    }

    // ── نکست‌پی ────────────────────────────────────────────────

    private static function reqNextpay(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $r = self::postJson('https://nextpay.org/nx/gateway/token', [
            'api_key'      => (string) $c['api_key'],
            'amount'       => $amount,
            'order_id'     => $orderId,
            'callback_uri' => $cb,
        ]);
        $j = self::json($r['body']);
        $code = (int) ($j['code'] ?? -999);
        $trans = (string) ($j['trans_id'] ?? '');
        if ($code !== -1 || $trans === '') {
            return self::no('نکست‌پی درخواست را نپذیرفت: ' . (string) ($j['message'] ?? ('کد ' . $code)), 'nextpay');
        }
        return self::okRedirect('nextpay', $amount, $trans, 'https://nextpay.org/nx/gateway/payment/' . $trans);
    }

    private static function verNextpay(array $c, int $amount, string $transId, array $g, array $cfg): array
    {
        $r = self::postJson('https://nextpay.org/nx/gateway/verify', [
            'api_key'  => (string) $c['api_key'],
            'amount'   => $amount,
            'trans_id' => $transId,
        ]);
        $j = self::json($r['body']);
        $code = (int) ($j['code'] ?? -999);
        if ($code !== 0) return self::no('نکست‌پی تأیید نکرد: ' . (string) ($j['message'] ?? ('کد ' . $code)), 'nextpay');
        return self::paidOk('nextpay', (string) ($j['card_holder'] ?? ''), 'پرداخت تأیید شد.');
    }

    // ── پی‌پینگ ────────────────────────────────────────────────

    private static function reqPayping(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $r = self::postJson('https://api.payping.ir/v2/pay', [
            'amount'     => $amount,
            'returnUrl'  => $cb,
            'payerName'  => 'مشتری',
            'payerIdentity' => '',
            'description'=> 'سفارش ' . $orderId,
        ], ['Authorization: Bearer ' . (string) $c['token']]);
        $j = self::json($r['body']);
        $code = (string) ($j['code'] ?? '');
        if ($r['error'] !== null || $code === '') {
            return self::no('پی‌پینگ درخواست را نپذیرفت: ' . (string) ($j['message'] ?? $r['error'] ?? ''), 'payping');
        }
        return self::okRedirect('payping', $amount, $code, 'https://api.payping.ir/v2/pay/goto/' . $code);
    }

    private static function verPayping(array $c, int $amount, string $refId, array $g, array $cfg): array
    {
        $r = self::postJson('https://api.payping.ir/v2/pay/verify', [
            'refid'  => $refId,
            'amount' => $amount,
        ], ['Authorization: Bearer ' . (string) $c['token']]);
        $j = self::json($r['body']);
        $status = (int) ($j['status'] ?? 0);
        if ($status !== 100) return self::no('پی‌پینگ تأیید نکرد: ' . (string) ($j['message'] ?? ('وضعیت ' . $status)), 'payping');
        return self::paidOk('payping', $refId);
    }

    // ── ملت (SOAP) ─────────────────────────────────────────────

    private static function soap(string $url, string $action, string $inner): array
    {
        $env = '<?xml version="1.0" encoding="UTF-8"?>'
            . '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:int="http://interfaces.core.sw.bps.com/">'
            . '<soapenv:Header/><soapenv:Body>' . $inner . '</soapenv:Body></soapenv:Envelope>';
        return self::http('POST', $url, [
            'Content-Type: text/xml; charset=utf-8',
            'SOAPAction: ' . $action,
            'Content-Length: ' . strlen($env),
        ], $env);
    }

    private static function reqMellat(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $today = date('Ymd');
        $now = date('His');
        $numericOrder = preg_replace('/\D/', '', $orderId);
        if ($numericOrder === '') $numericOrder = (string) (crc32($orderId) % 100000000);
        $inner = '<int:bpPayRequest>'
            . '<int:terminalId>' . htmlspecialchars((string) $c['terminal'], ENT_XML1) . '</int:terminalId>'
            . '<int:userName>' . htmlspecialchars((string) $c['username'], ENT_XML1) . '</int:userName>'
            . '<int:userPassword>' . htmlspecialchars((string) $c['password'], ENT_XML1) . '</int:userPassword>'
            . '<int:orderId>' . htmlspecialchars($numericOrder, ENT_XML1) . '</int:orderId>'
            . '<int:amount>' . $amount . '</int:amount>'
            . '<int:localDate>' . $today . '</int:localDate>'
            . '<int:localTime>' . $now . '</int:localTime>'
            . '<int:additionalData></int:additionalData>'
            . '<int:callBackUrl>' . htmlspecialchars($cb, ENT_XML1) . '</int:callBackUrl>'
            . '</int:bpPayRequest>';
        $r = self::soap('https://bpm.shaparak.ir/pgwchannel/services/pgw?wsdl', 'bpPayRequest', $inner);
        $ret = self::xmlValue($r['body'], 'return');
        $parts = explode(',', $ret);
        $code = trim($parts[0] ?? '');
        $ref = trim($parts[1] ?? '');
        if ($r['error'] !== null || $code !== '0' || $ref === '') {
            return self::no('ملت درخواست را نپذیرفت: ' . ($code !== '' ? 'کد ' . $code : (string) $r['error']), 'mellat');
        }
        return self::okForm('mellat', $amount, $ref, 'https://bpm.shaparak.ir/pgwchannel/startpay.mellat', ['RefId' => $ref]);
    }

    private static function verMellat(array $c, int $amount, string $refId, string $orderId, array $g, array $params, array $cfg): array
    {
        $saleOrderId = (string) ($params['SaleOrderId'] ?? preg_replace('/\D/', '', $orderId));
        $saleRef = (string) ($params['SaleReferenceId'] ?? '');
        if ($saleRef === '') return self::no('شناسهٔ مرجع تراکنش در بازگشت درگاه نیست.', 'mellat');
        $inner = '<int:bpVerifyRequest>'
            . '<int:terminalId>' . htmlspecialchars((string) $c['terminal'], ENT_XML1) . '</int:terminalId>'
            . '<int:userName>' . htmlspecialchars((string) $c['username'], ENT_XML1) . '</int:userName>'
            . '<int:userPassword>' . htmlspecialchars((string) $c['password'], ENT_XML1) . '</int:userPassword>'
            . '<int:orderId>' . htmlspecialchars($saleOrderId, ENT_XML1) . '</int:orderId>'
            . '<int:saleOrderId>' . htmlspecialchars($saleOrderId, ENT_XML1) . '</int:saleOrderId>'
            . '<int:saleReferenceId>' . htmlspecialchars($saleRef, ENT_XML1) . '</int:saleReferenceId>'
            . '</int:bpVerifyRequest>';
        $r = self::soap('https://bpm.shaparak.ir/pgwchannel/services/pgw?wsdl', 'bpVerifyRequest', $inner);
        $code = self::xmlValue($r['body'], 'return');
        if ($code !== '0' && $code !== '43') {
            return self::no('ملت تأیید نکرد: کد ' . ($code !== '' ? $code : 'نامشخص'), 'mellat');
        }
        return self::paidOk('mellat', $saleRef, $code === '43' ? 'این تراکنش قبلاً تأیید شده بود.' : 'پرداخت تأیید شد.');
    }

    // ── پارسیان (SOAP) ─────────────────────────────────────────

    private static function reqParsian(array $c, int $amount, string $orderId, string $cb, array $cfg): array
    {
        $inner = '<SalePaymentRequest xmlns="https://pec.Shaparak.ir/NewIPGServices/Sale/SaleService">'
            . '<requestData>'
            . '<LoginAccount>' . htmlspecialchars((string) $c['login'], ENT_XML1) . '</LoginAccount>'
            . '<Amount>' . $amount . '</Amount>'
            . '<OrderId>' . htmlspecialchars(preg_replace('/\D/', '', $orderId) ?: '1', ENT_XML1) . '</OrderId>'
            . '<CallBackUrl>' . htmlspecialchars($cb, ENT_XML1) . '</CallBackUrl>'
            . '<AdditionalData></AdditionalData>'
            . '</requestData>'
            . '</SalePaymentRequest>';
        $r = self::http('POST', 'https://pec.shaparak.ir/NewIPGServices/Sale/SaleService.asmx', [
            'Content-Type: text/xml; charset=utf-8',
            'SOAPAction: "https://pec.Shaparak.ir/NewIPGServices/Sale/SaleService/SalePaymentRequest"',
        ], '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' . $inner . '</soap:Body></soap:Envelope>');
        $token = self::xmlValue($r['body'], 'Token');
        $status = self::xmlValue($r['body'], 'Status');
        if ($token === '' || ($status !== '' && $status !== '0')) {
            return self::no('پارسیان درخواست را نپذیرفت: ' . ($status !== '' ? 'وضعیت ' . $status : (string) $r['error']), 'parsian');
        }
        return self::okRedirect('parsian', $amount, $token, 'https://pec.shaparak.ir/NewIPG/?Token=' . urlencode($token));
    }

    private static function verParsian(array $c, int $amount, string $token, string $orderId, array $g, array $cfg): array
    {
        $inner = '<ConfirmPayment xmlns="https://pec.Shaparak.ir/NewIPGServices/Confirm/ConfirmService">'
            . '<requestData>'
            . '<LoginAccount>' . htmlspecialchars((string) $c['login'], ENT_XML1) . '</LoginAccount>'
            . '<Token>' . htmlspecialchars($token, ENT_XML1) . '</Token>'
            . '<OrderId>' . htmlspecialchars(preg_replace('/\D/', '', $orderId) ?: '1', ENT_XML1) . '</OrderId>'
            . '</requestData>'
            . '</ConfirmPayment>';
        $r = self::http('POST', 'https://pec.shaparak.ir/NewIPGServices/Confirm/ConfirmService.asmx', [
            'Content-Type: text/xml; charset=utf-8',
            'SOAPAction: "https://pec.Shaparak.ir/NewIPGServices/Confirm/ConfirmService/ConfirmPayment"',
        ], '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' . $inner . '</soap:Body></soap:Envelope>');
        $status = self::xmlValue($r['body'], 'Status');
        $rrn = self::xmlValue($r['body'], 'RRN');
        if ($status !== '0') return self::no('پارسیان تأیید نکرد: ' . ($status !== '' ? 'وضعیت ' . $status : (string) $r['error']), 'parsian');
        return self::paidOk('parsian', $rrn);
    }

    // ── گزارش ──────────────────────────────────────────────────

    /** @var callable|null test seam برای ثبت رکورد */
    public static $logSink = null;

    public static function log(array $row): void
    {
        $row += ['created_at' => gmdate('c')];
        if (is_callable(self::$logSink)) { call_user_func(self::$logSink, $row); return; }
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'payment_log');
            $st = $eng->pdo()->prepare(
                "INSERT INTO $t (id, order_id, gateway, amount, status, authority, ref_id, detail, created_at, paid_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
            );
            $st->execute([
                (string) ($row['id'] ?? ('pl_' . bin2hex(random_bytes(8)))),
                (string) ($row['order_id'] ?? ''),
                (string) ($row['gateway'] ?? ''),
                (int) ($row['amount'] ?? 0),
                (string) ($row['status'] ?? 'pending'),
                mb_substr((string) ($row['authority'] ?? ''), 0, 255),
                mb_substr((string) ($row['ref_id'] ?? ''), 0, 120),
                mb_substr((string) ($row['detail'] ?? ''), 0, 300),
                gmdate('Y-m-d H:i:s'),
                $row['paid_at'] ?? null,
            ]);
        } catch (Throwable $e) {
            error_log('arya: payment log write failed — ' . $e->getMessage());
        }
    }

    /** @return array<int,array<string,mixed>> */
    public static function recent(int $limit = 10): array
    {
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'payment_log');
            $rows = $eng->pdo()->query("SELECT * FROM $t ORDER BY created_at DESC LIMIT " . max(1, min(50, $limit)))->fetchAll();
            return array_map(static fn(array $r) => [
                'id'        => (string) ($r['id'] ?? ''),
                'orderId'   => (string) ($r['order_id'] ?? ''),
                'gateway'   => (string) ($r['gateway'] ?? ''),
                'amount'    => (int) ($r['amount'] ?? 0),
                'status'    => (string) ($r['status'] ?? ''),
                'refId'     => (string) ($r['ref_id'] ?? ''),
                'detail'    => (string) ($r['detail'] ?? ''),
                'createdAt' => (string) ($r['created_at'] ?? ''),
            ], is_array($rows) ? $rows : []);
        } catch (Throwable $e) {
            return [];
        }
    }

    /** @return array{paid:int,pending:int,failed:int,sum30:int} */
    public static function stats(): array
    {
        $out = ['paid' => 0, 'pending' => 0, 'failed' => 0, 'sum30' => 0];
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'payment_log');
            foreach ((array) $eng->pdo()->query("SELECT status, COUNT(*) AS n FROM $t GROUP BY status")->fetchAll() as $r) {
                $k = (string) ($r['status'] ?? '');
                if ($k === 'paid') $out['paid'] = (int) ($r['n'] ?? 0);
                elseif ($k === 'pending') $out['pending'] = (int) ($r['n'] ?? 0);
                elseif (in_array($k, ['failed', 'canceled'], true)) $out['failed'] += (int) ($r['n'] ?? 0);
            }
            $since = gmdate('Y-m-d H:i:s', time() - 30 * 86400);
            $q = AryaDbEngine::quoteIdent($eng->driver, 'amount');
            $st = $eng->pdo()->prepare("SELECT COALESCE(SUM($q),0) FROM $t WHERE status = 'paid' AND created_at >= ?");
            $st->execute([$since]);
            $out['sum30'] = (int) $st->fetchColumn();
        } catch (Throwable $e) { /* table not created yet */ }
        return $out;
    }
}
