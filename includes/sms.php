<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — SMS panel (provider, cost control, delivery log)
// File: includes/sms.php
//
// Four questions, answered explicitly:
//   • is it on            → enabled + provider
//   • what may go out     → per-event switches
//   • what does it cost   → segments × price, and a monthly budget that
//                           *blocks* sending server-side (not just in the UI)
//   • what actually happened → sms_log rows, with the phone masked for the browser
//
// Config lives as JSON in the settings table (key sms_config); the log needs
// the sms_log table (declarative schema in includes/db_engine.php).
//
// Endpoints (Db.php):
//   GET  admin_sms_get     settings + spend + budget + recent log
//   POST admin_sms_save    update settings (API key encrypted at rest)
//   POST admin_sms_test    one real message to a number the admin owns
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

require_once __DIR__ . '/secret.php';

final class Sms
{
    public const STORAGE_KEY = 'sms_config';

    public const EVENTS = [
        'otp_admin'      => 'کد ورود مدیر',
        'otp_user'       => 'کد تأیید مشتری',
        'password_reset' => 'بازیابی رمز عبور',
        'order_status'   => 'وضعیت سفارش',
        'ticket_reply'   => 'پاسخ تیکت پشتیبانی',
        'test'           => 'پیام آزمایشی',
    ];

    public const PROVIDERS = ['outbox', 'kavenegar', 'smsir', 'generic'];

    /** @var array<string,mixed>|null */
    private static ?array $cache = null;

    /** Test seam: replaces the HTTP call, receives (url, headers, body). */
    public static $http = null;

    /** Test seam: callable(array $row) that persists one log line. */
    public static $logSink = null;

    /** Test seam: callable(): int — this month's spend, in Toman. */
    public static $monthSpendFn = null;

    public static $storeGet = null;
    public static $storeSet = null;
    public static $settingsOverride = null;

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

    // ── Settings ─────────────────────────────────────────────────

    public static function defaults(): array
    {
        return [
            'enabled'           => false,
            'provider'          => 'outbox',
            'api_key'           => '',
            'api_key_mode'      => 'none',
            'sender'            => '',
            'generic_url'       => '',
            'price_per_sms'     => 150,
            'monthly_budget'    => 0,
            'chars_per_segment' => 70,
            'events'            => array_fill_keys(array_keys(self::EVENTS), true),
            'updated_at'        => null,
        ];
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
                foreach (['enabled', 'provider', 'sender', 'generic_url', 'price_per_sms',
                          'monthly_budget', 'chars_per_segment', 'api_key_mode', 'updated_at'] as $k) {
                    if (array_key_exists($k, $j)) $out[$k] = $j[$k];
                }
                if (isset($j['events']) && is_array($j['events'])) {
                    foreach (array_keys(self::EVENTS) as $ev) {
                        $out['events'][$ev] = array_key_exists($ev, $j['events']) ? (bool) $j['events'][$ev] : true;
                    }
                }
                $out['api_key'] = Secret::decrypt((string) ($j['api_key_enc'] ?? ''), (string) ($j['api_key_mode'] ?? 'none'));
            }
        }
        $out['enabled'] = (bool) $out['enabled'];
        $out['price_per_sms'] = max(0, (int) $out['price_per_sms']);
        $out['monthly_budget'] = max(0, (int) $out['monthly_budget']);
        $out['chars_per_segment'] = max(50, min(200, (int) $out['chars_per_segment']));
        if (!in_array($out['provider'], self::PROVIDERS, true)) $out['provider'] = 'outbox';
        self::$cache = $out;
        return $out;
    }

    public static function flush(): void { self::$cache = null; }

    public static function enabled(): bool
    {
        $s = self::settings();
        return (bool) $s['enabled'] && $s['provider'] !== 'outbox';
    }

    /** @return array<string,mixed> */
    public static function saveSettings(array $in, ?callable $fail = null): array
    {
        $boom = function (string $msg, int $code = 422) use ($fail): void {
            if ($fail !== null) { $fail($msg); return; }
            fail($msg, $code);
        };

        $cur = self::settings();

        $provider = (string) ($in['provider'] ?? $cur['provider']);
        if (!in_array($provider, self::PROVIDERS, true)) $boom('سرویس پیامک نامعتبر است.');

        $sender = mb_substr(trim((string) ($in['sender'] ?? $cur['sender'])), 0, 40);
        if ($provider !== 'outbox' && $sender === '') {
            $boom('برای این سرویس، شمارهٔ خط فرستنده الزامی است.');
        }

        $genericUrl = trim((string) ($in['generic_url'] ?? $cur['generic_url']));
        if ($provider === 'generic') {
            if (!preg_match('#^https?://[^\s<>"\']{4,255}$#i', $genericUrl)) {
                $boom('برای سرویس عمومی، آدرس کامل https الزامی است.');
            }
        }

        $price = $cur['price_per_sms'];
        if (isset($in['price_per_sms']) && $in['price_per_sms'] !== '') {
            if (!is_numeric($in['price_per_sms']) || (int) $in['price_per_sms'] < 0 || (int) $in['price_per_sms'] > 100000) {
                $boom('هزینهٔ هر پیامک باید بین ۰ تا ۱۰۰٬۰۰۰ تومان باشد.');
            }
            $price = (int) $in['price_per_sms'];
        }

        $budget = $cur['monthly_budget'];
        if (isset($in['monthly_budget']) && $in['monthly_budget'] !== '') {
            if (!is_numeric($in['monthly_budget']) || (int) $in['monthly_budget'] < 0 || (int) $in['monthly_budget'] > 100000000) {
                $boom('سقف بودجهٔ ماهانه نامعتبر است.');
            }
            $budget = (int) $in['monthly_budget'];
        }

        $chars = $cur['chars_per_segment'];
        if (isset($in['chars_per_segment']) && $in['chars_per_segment'] !== '') {
            if (!is_numeric($in['chars_per_segment']) || (int) $in['chars_per_segment'] < 50 || (int) $in['chars_per_segment'] > 200) {
                $boom('تعداد کاراکتر هر بخش باید بین ۵۰ تا ۲۰۰ باشد.');
            }
            $chars = (int) $in['chars_per_segment'];
        }

        $events = $cur['events'];
        if (isset($in['events']) && is_array($in['events'])) {
            foreach (array_keys(self::EVENTS) as $ev) $events[$ev] = !empty($in['events'][$ev]);
        }

        [$keyEnc, $keyMode] = self::storedKey();
        $newKey = (string) ($in['api_key'] ?? '');
        if ($newKey !== '') {
            [$keyEnc, $keyMode] = Secret::encrypt($newKey);
        } elseif (!empty($in['clear_key'])) {
            $keyEnc = '';
            $keyMode = 'none';
        }

        $data = [
            'enabled'           => !empty($in['enabled']),
            'provider'          => $provider,
            'sender'            => $sender,
            'generic_url'       => $genericUrl,
            'price_per_sms'     => $price,
            'monthly_budget'    => $budget,
            'chars_per_segment' => $chars,
            'events'            => $events,
            'api_key_enc'       => $keyEnc,
            'api_key_mode'      => $keyMode,
            'updated_at'        => gmdate('c'),
        ];
        unset($data['api_key']);
        self::persist(json_encode($data, JSON_UNESCAPED_UNICODE));
        self::$cache = null;
        return self::settings();
    }

    /** @return array{0:string,1:string} */
    private static function storedKey(): array
    {
        $raw = self::rawStored();
        if (!is_string($raw) || $raw === '') return ['', 'none'];
        $j = json_decode($raw, true);
        if (!is_array($j)) return ['', 'none'];
        return [(string) ($j['api_key_enc'] ?? ''), (string) ($j['api_key_mode'] ?? 'none')];
    }

    /** Settings safe for the browser: never the key itself. */
    public static function presentSettings(): array
    {
        $s = self::settings();
        $has = $s['api_key'] !== '';
        $stats = self::stats();
        return [
            'enabled'         => (bool) $s['enabled'],
            'provider'        => $s['provider'],
            'hasKey'          => $has,
            'keyPreview'      => $has ? Secret::mask((string) $s['api_key']) : '',
            'sender'          => $s['sender'],
            'genericUrl'      => $s['generic_url'],
            'pricePerSms'     => (int) $s['price_per_sms'],
            'monthlyBudget'   => (int) $s['monthly_budget'],
            'charsPerSegment' => (int) $s['chars_per_segment'],
            'events'          => $s['events'],
            'eventsCatalog'   => self::EVENTS,
            'providers'       => self::PROVIDERS,
            'updatedAt'       => $s['updated_at'] ?? null,
            'stats'           => $stats,
            'spent'           => self::monthSpend(),
            'remaining'       => (int) $s['monthly_budget'] > 0
                ? max(0, (int) $s['monthly_budget'] - self::monthSpend())
                : null,
            'log'             => self::recentLog(12),
        ];
    }

    public static function maskPhone(string $phone): string
    {
        $digits = preg_replace('/\D/', '', $phone);
        if (strlen($digits) < 7) return '***';
        return substr($digits, 0, 4) . str_repeat('*', 3) . substr($digits, -2);
    }

    // ── Log ──────────────────────────────────────────────────────

    /** @param array<string,mixed> $row */
    public static function log(array $row): void
    {
        $row += ['created_at' => gmdate('c')];
        if (is_callable(self::$logSink)) { call_user_func(self::$logSink, $row); return; }
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'sms_log');
            $st = $eng->pdo()->prepare(
                "INSERT INTO $t (id, event, phone, segments, cost, status, detail, provider, created_at) VALUES (?,?,?,?,?,?,?,?,?)"
            );
            $st->execute([
                'sl_' . bin2hex(random_bytes(8)),
                (string) ($row['event'] ?? ''),
                substr((string) ($row['phone'] ?? ''), 0, 20),
                (int) ($row['segments'] ?? 0),
                (int) ($row['cost'] ?? 0),
                (string) ($row['status'] ?? ''),
                mb_substr((string) ($row['detail'] ?? ''), 0, 300),
                (string) ($row['provider'] ?? ''),
                gmdate('Y-m-d H:i:s'),
            ]);
        } catch (Throwable $e) {
            error_log('arya: sms log write failed — ' . $e->getMessage());
        }
    }

    /** @return array<int,array<string,mixed>> */
    public static function recentLog(int $limit = 20): array
    {
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'sms_log');
            $rows = $eng->pdo()->query("SELECT * FROM $t ORDER BY created_at DESC LIMIT " . max(1, min(100, $limit)))->fetchAll();
            return array_map(static fn(array $r) => [
                'id'        => (string) ($r['id'] ?? ''),
                'event'     => (string) ($r['event'] ?? ''),
                'phone'     => self::maskPhone((string) ($r['phone'] ?? '')),
                'segments'  => (int) ($r['segments'] ?? 0),
                'cost'      => (int) ($r['cost'] ?? 0),
                'status'    => (string) ($r['status'] ?? ''),
                'detail'    => (string) ($r['detail'] ?? ''),
                'createdAt' => (string) ($r['created_at'] ?? ''),
            ], is_array($rows) ? $rows : []);
        } catch (Throwable $e) {
            return [];
        }
    }

    public static function stats(): array
    {
        $out = ['sent' => 0, 'failed' => 0, 'blocked' => 0, 'queued' => 0];
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'sms_log');
            $rows = $eng->pdo()->query("SELECT status, COUNT(*) AS n FROM $t GROUP BY status")->fetchAll();
            foreach ((array) $rows as $r) {
                $k = (string) ($r['status'] ?? '');
                if (isset($out[$k])) $out[$k] = (int) ($r['n'] ?? 0);
            }
        } catch (Throwable $e) { /* table not created yet */ }
        return $out;
    }

    public static function monthStart(): string
    {
        return gmdate('Y-m-01 00:00:00');
    }

    /** این ماه چقدر خرج شده — برای سقف بودجه. */
    public static function monthSpend(): int
    {
        if (is_callable(self::$monthSpendFn)) return (int) call_user_func(self::$monthSpendFn);
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'sms_log');
            $st = $eng->pdo()->prepare("SELECT COALESCE(SUM(cost), 0) FROM $t WHERE status = 'sent' AND created_at >= ?");
            $st->execute([self::monthStart()]);
            return (int) $st->fetchColumn();
        } catch (Throwable $e) {
            return 0;
        }
    }

    // ── Cost model ───────────────────────────────────────────────

    /** Number of billable parts (طول متن ÷ طول هر بخش). */
    public static function segments(string $text, int $charsPerSegment = 70): int
    {
        $charsPerSegment = max(1, $charsPerSegment);
        $length = mb_strlen(trim($text));
        if ($length === 0) return 0;
        return (int) ceil($length / $charsPerSegment);
    }

    public static function costFor(string $text): int
    {
        $s = self::settings();
        return self::segments($text, (int) $s['chars_per_segment']) * (int) $s['price_per_sms'];
    }

    /** ارقام فارسی/عربی → لاتین و حذف فاصله/خط تیره. */
    public static function normalizePhone(string $phone): string
    {
        $map = ['۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9',
                '٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9'];
        $p = strtr(trim($phone), $map);
        $p = preg_replace('/[\s\-()]+/', '', $p);
        if (str_starts_with($p, '+98')) $p = '0' . substr($p, 3);
        if (str_starts_with($p, '0098')) $p = '0' . substr($p, 4);
        if (str_starts_with($p, '98') && strlen($p) === 12) $p = '0' . substr($p, 2);
        return $p;
    }

    // ── Sending ──────────────────────────────────────────────────

    /** @return array{ok:bool,status:string,segments:int,cost:int,message:string} */
    public static function send(string $phone, string $text, string $event = 'test'): array
    {
        $s = self::settings();
        $segments = self::segments($text, (int) $s['chars_per_segment']);
        $cost = $segments * (int) $s['price_per_sms'];
        $phone = self::normalizePhone($phone);

        if (!isset(self::EVENTS[$event])) $event = 'test';

        if ($event !== 'test' && empty($s['events'][$event])) {
            self::log(['phone' => $phone, 'event' => $event, 'segments' => $segments, 'cost' => 0, 'status' => 'blocked', 'detail' => 'event_disabled', 'provider' => $s['provider']]);
            return ['ok' => false, 'status' => 'blocked', 'segments' => $segments, 'cost' => 0, 'message' => 'این رویداد در پنل پیامک خاموش است.'];
        }

        if ($s['provider'] === 'outbox') {
            self::log(['phone' => $phone, 'event' => $event, 'segments' => $segments, 'cost' => 0, 'status' => 'queued', 'detail' => 'outbox', 'provider' => 'outbox']);
            return ['ok' => true, 'status' => 'queued', 'segments' => $segments, 'cost' => 0, 'message' => 'در outbox ذخیره شد (سرویس واقعی انتخاب نشده است).'];
        }

        // سقف بودجه: توقف سخت سمت سرور، پیش از هر تماس شبکه‌ای
        $budget = (int) $s['monthly_budget'];
        if ($budget > 0) {
            $spent = self::monthSpend();
            if ($spent + $cost > $budget) {
                self::log(['phone' => $phone, 'event' => $event, 'segments' => $segments, 'cost' => $cost, 'status' => 'blocked', 'detail' => 'monthly_budget_exceeded', 'provider' => $s['provider']]);
                return [
                    'ok' => false, 'status' => 'blocked', 'segments' => $segments, 'cost' => $cost,
                    'message' => 'سقف بودجهٔ ماهانه تکمیل شده است (مصرف: ' . number_format($spent) . ' از ' . number_format($budget) . ' تومان).',
                ];
            }
        }

        if (!self::enabled()) {
            self::log(['phone' => $phone, 'event' => $event, 'segments' => $segments, 'cost' => 0, 'status' => 'blocked', 'detail' => 'disabled', 'provider' => $s['provider']]);
            return ['ok' => false, 'status' => 'blocked', 'segments' => $segments, 'cost' => 0, 'message' => 'ارسال پیامک در پنل خاموش است.'];
        }

        if (!preg_match('/^09\d{9}$/', $phone)) {
            self::log(['phone' => $phone, 'event' => $event, 'segments' => $segments, 'cost' => 0, 'status' => 'failed', 'detail' => 'invalid_phone', 'provider' => $s['provider']]);
            return ['ok' => false, 'status' => 'failed', 'segments' => $segments, 'cost' => 0, 'message' => 'شمارهٔ گیرنده باید با ۰۹ شروع شود و ۱۱ رقم باشد.'];
        }

        $result = self::dispatch((string) $s['provider'], $s, $phone, $text);
        $status = $result['ok'] ? 'sent' : 'failed';
        self::log([
            'phone' => $phone, 'event' => $event, 'segments' => $segments,
            'cost' => $result['ok'] ? $cost : 0, 'status' => $status,
            'detail' => mb_substr((string) $result['response'], 0, 300), 'provider' => $s['provider'],
        ]);

        return [
            'ok' => $result['ok'], 'status' => $status, 'segments' => $segments,
            'cost' => $result['ok'] ? $cost : 0,
            'message' => $result['ok'] ? 'پیامک ارسال شد.' : ('ارسال ناموفق: ' . $result['response']),
        ];
    }

    /** @return array{ok:bool,response:string} */
    private static function dispatch(string $provider, array $s, string $phone, string $text): array
    {
        try {
            switch ($provider) {
                case 'kavenegar':
                    $url = 'https://api.kavenegar.com/v1/' . rawurlencode((string) $s['api_key']) . '/sms/send.json';
                    $body = http_build_query(['receptor' => $phone, 'sender' => (string) $s['sender'], 'message' => $text]);
                    return self::httpCall($url, ['Content-Type: application/x-www-form-urlencoded'], $body);

                case 'smsir':
                    $url = 'https://api.sms.ir/v1/send/bulk';
                    $body = json_encode([
                        'lineNumber' => (string) $s['sender'],
                        'messageText' => $text,
                        'mobiles' => [$phone],
                        'sendDateTime' => null,
                    ], JSON_UNESCAPED_UNICODE);
                    return self::httpCall($url, ['Content-Type: application/json', 'Accept: application/json', 'x-api-key: ' . (string) $s['api_key']], (string) $body);

                case 'generic':
                    $body = json_encode(['to' => $phone, 'text' => $text, 'sender' => (string) $s['sender']], JSON_UNESCAPED_UNICODE);
                    return self::httpCall((string) $s['generic_url'], ['Content-Type: application/json', 'Accept: application/json', 'X-API-Key: ' . (string) $s['api_key']], (string) $body);
            }
        } catch (Throwable $e) {
            return ['ok' => false, 'response' => mb_substr($e->getMessage(), 0, 180)];
        }
        return ['ok' => false, 'response' => 'provider_not_configured'];
    }

    /** @param array<int,string> $headers @return array{ok:bool,response:string} */
    private static function httpCall(string $url, array $headers, string $body): array
    {
        if (is_callable(self::$http)) return call_user_func(self::$http, $url, $headers, $body);

        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $body,
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 10,
                CURLOPT_CONNECTTIMEOUT => 5,
            ]);
            $response = (string) curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $error = (string) curl_error($ch);
            curl_close($ch);
            if ($response === '' && $error !== '') return ['ok' => false, 'response' => mb_substr($error, 0, 180)];
            return ['ok' => $code >= 200 && $code < 300, 'response' => 'HTTP ' . $code . ' ' . mb_substr($response, 0, 180)];
        }

        $context = stream_context_create(['http' => [
            'method' => 'POST',
            'header' => implode("\r\n", array_merge($headers, ['Content-Length: ' . strlen($body)])),
            'content' => $body,
            'timeout' => 10,
            'ignore_errors' => true,
        ]]);
        $response = @file_get_contents($url, false, $context);
        $statusLine = $http_response_header[0] ?? '';
        $code = (int) (preg_match('/\s(\d{3})\s/', (string) $statusLine, $m) ? $m[1] : 0);
        return ['ok' => $code >= 200 && $code < 300, 'response' => 'HTTP ' . $code . ' ' . mb_substr((string) $response, 0, 180)];
    }
}
