<?php
/**
 * Arya Shop — SMS panel (provider, cost control, delivery log).
 *
 * Until now the only SMS path was a "not implemented" branch in Notifier that
 * dumped the message into <storage>/outbox. This class owns the real thing:
 *
 *   - provider + credentials (API key encrypted at rest with the app key)
 *   - per-event switches, so the shop only pays for the messages it wants
 *   - a segment/cost model and a monthly budget that *blocks* sending
 *   - a log of every attempt (sent / failed / blocked / queued)
 *
 * Endpoints (api.php):
 *   GET  admin.sms.get      settings + statistics + recent log
 *   POST admin.sms.save     update settings
 *   POST admin.sms.test     send one real message to a number the admin owns
 *   GET  admin.sms.log      paginated delivery log
 */
declare(strict_types=1);

require_once __DIR__ . '/compat.php';

final class Sms
{
    /** Events the shop can send; every one of them has its own on/off switch. */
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

    // ── Settings ─────────────────────────────────────────────────────────────

    /** @return array<string,mixed> */
    public static function defaults(): array
    {
        return [
            'enabled' => false,
            'provider' => 'outbox',
            'api_key' => '',
            'api_key_mode' => 'none',
            'sender' => '',
            'generic_url' => '',
            'price_per_sms' => 150,
            'monthly_budget' => 0,
            'chars_per_segment' => 70,
            'events' => array_fill_keys(array_keys(self::EVENTS), true),
        ];
    }

    /** @return array<string,mixed> merged settings (never contains the raw key) */
    public static function settings(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }

        $defaults = self::defaults();
        $row = null;
        try {
            $row = Db::one('SELECT * FROM sms_settings WHERE id = 1 LIMIT 1', []);
        } catch (Throwable $e) {
            $row = null;
        }

        if ($row === null) {
            self::$cache = $defaults;
            return self::$cache;
        }

        $events = $defaults['events'];
        if (!empty($row['events'])) {
            $decoded = json_decode((string) $row['events'], true);
            if (is_array($decoded)) {
                foreach ($events as $key => $unused) {
                    $events[$key] = !array_key_exists($key, $decoded) ? true : (bool) $decoded[$key];
                }
            }
        }

        self::$cache = [
            'enabled' => (int) ($row['enabled'] ?? 0) === 1,
            'provider' => in_array((string) ($row['provider'] ?? 'outbox'), self::PROVIDERS, true) ? (string) $row['provider'] : 'outbox',
            'api_key' => self::decryptSecret((string) ($row['api_key_enc'] ?? ''), (string) ($row['api_key_mode'] ?? 'none')),
            'api_key_mode' => (string) ($row['api_key_mode'] ?? 'none'),
            'sender' => (string) ($row['sender'] ?? ''),
            'generic_url' => (string) ($row['generic_url'] ?? ''),
            'price_per_sms' => (int) ($row['price_per_sms'] ?? 150),
            'monthly_budget' => (int) ($row['monthly_budget'] ?? 0),
            'chars_per_segment' => max(1, (int) ($row['chars_per_segment'] ?? 70)),
            'events' => $events,
            'updated_at' => $row['updated_at'] ?? null,
        ];
        return self::$cache;
    }

    /** Drops the in-process cache (tests, and after a settings save). */
    public static function flush(): void
    {
        self::$cache = null;
    }

    public static function enabled(): bool
    {
        $s = self::settings();
        return (bool) $s['enabled'] && $s['provider'] !== 'outbox';
    }

    /** True when the sms tables are missing (install.php not re-run yet). */
    public static function needsSetup(): bool
    {
        try {
            Db::one('SELECT id FROM sms_settings WHERE id = 1 LIMIT 1', []);
            return false;
        } catch (Throwable $e) {
            return true;
        }
    }

    /**
     * @param array<string,mixed> $in
     * @return array<string,mixed>
     */
    public static function saveSettings(array $in, ?array $admin = null): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        if (self::needsSetup()) {
            json_error('جدول‌های پیامک هنوز ساخته نشده‌اند؛ یک‌بار install.php را اجرا کنید.', 409, 'SMS_NOT_INSTALLED');
        }
        $current = self::settings();
        $defaults = self::defaults();

        $provider = (string) ($in['provider'] ?? $current['provider']);
        if (!in_array($provider, self::PROVIDERS, true)) {
            throw new ValidationError('provider', 'سرویس‌دهندهٔ پیامک نامعتبر است.');
        }

        $price = isset($in['price_per_sms']) ? V::int($in, 'price_per_sms', 0, 1000000, 'هزینهٔ هر پیامک') : (int) $current['price_per_sms'];
        $budget = isset($in['monthly_budget']) ? V::int($in, 'monthly_budget', 0, 1000000000, 'سقف بودجهٔ ماهانه') : (int) $current['monthly_budget'];
        $chars = isset($in['chars_per_segment']) ? V::int($in, 'chars_per_segment', 1, 500, 'تعداد کاراکتر هر بخش') : (int) $current['chars_per_segment'];

        $sender = mb_substr(trim((string) ($in['sender'] ?? $current['sender'])), 0, 40);
        $genericUrl = trim((string) ($in['generic_url'] ?? $current['generic_url']));
        if ($genericUrl !== '' && !preg_match('#^https://#i', $genericUrl)) {
            throw new ValidationError('generic_url', 'آدرس سرویس باید با https شروع شود.');
        }

        $events = $current['events'];
        if (isset($in['events']) && is_array($in['events'])) {
            foreach (array_keys(self::EVENTS) as $key) {
                $events[$key] = !empty($in['events'][$key]);
            }
        }

        $keyMode = 'none';
        $keyEnc = null;
        $newKey = trim((string) ($in['api_key'] ?? ''));
        if ($newKey !== '') {
            [$keyEnc, $keyMode] = self::encryptSecret($newKey);
        } elseif (!empty($in['clear_key'])) {
            $keyEnc = null;
            $keyMode = 'none';
        } else {
            $existing = Db::one('SELECT api_key_enc, api_key_mode FROM sms_settings WHERE id = 1 LIMIT 1', []);
            if ($existing !== null) {
                $keyEnc = $existing['api_key_enc'] ?? null;
                $keyMode = (string) ($existing['api_key_mode'] ?? 'none');
            }
        }

        if ($provider !== 'outbox' && $provider !== 'generic' && ($keyEnc === null || $keyEnc === '')) {
            throw new ValidationError('api_key', 'برای این سرویس‌دهنده وارد کردن کلید API الزامی است.');
        }
        if ($provider === 'generic' && $genericUrl === '') {
            throw new ValidationError('generic_url', 'برای حالت «سرویس اختصاصی» آدرس را وارد کنید.');
        }
        if ($sender === '' && $provider !== 'generic' && $provider !== 'outbox') {
            throw new ValidationError('sender', 'شمارهٔ خط فرستنده الزامی است.');
        }

        $data = [
            'id' => 1,
            'enabled' => !empty($in['enabled']) ? 1 : 0,
            'provider' => $provider,
            'api_key_enc' => $keyEnc,
            'api_key_mode' => $keyMode,
            'sender' => $sender,
            'generic_url' => $genericUrl !== '' ? $genericUrl : null,
            'price_per_sms' => $price,
            'monthly_budget' => $budget,
            'chars_per_segment' => $chars,
            'events' => json_encode($events, JSON_UNESCAPED_UNICODE),
            'updated_by' => $admin !== null ? (string) ($admin['id'] ?? '') : null,
            'updated_at' => Db::now(),
        ];

        if (Db::one('SELECT id FROM sms_settings WHERE id = 1 LIMIT 1', []) === null) {
            Db::insert('sms_settings', $data);
        } else {
            Db::update('sms_settings', '1', $data);
        }

        self::flush();
        Security::audit('sms_settings_saved', 'sms', '1', ['provider' => $provider, 'enabled' => $data['enabled'], 'budget' => $budget]);

        return self::presentSettings() + ['stats' => self::stats()];
    }

    /** Settings safe to send to the browser: never the key itself. */
    public static function presentSettings(): array
    {
        $s = self::settings();
        $hasKey = $s['api_key'] !== '';
        return [
            'enabled' => (bool) $s['enabled'],
            'provider' => $s['provider'],
            'hasKey' => $hasKey,
            'keyPreview' => $hasKey ? self::maskKey($s['api_key']) : '',
            'keyMode' => $s['api_key_mode'],
            'sender' => $s['sender'],
            'genericUrl' => $s['generic_url'],
            'pricePerSms' => (int) $s['price_per_sms'],
            'monthlyBudget' => (int) $s['monthly_budget'],
            'charsPerSegment' => (int) $s['chars_per_segment'],
            'events' => $s['events'],
            'eventsCatalog' => self::EVENTS,
            'providers' => self::PROVIDERS,
            'updatedAt' => $s['updated_at'] ?? null,
            'needsSetup' => self::needsSetup(),
        ];
    }

    public static function maskKey(string $key): string
    {
        if (strlen($key) <= 8) {
            return str_repeat('•', strlen($key));
        }
        return substr($key, 0, 4) . str_repeat('•', 6) . substr($key, -4);
    }

    // ── Sending ──────────────────────────────────────────────────────────────

    /**
     * Sends one message, enforcing the switches and the monthly budget.
     *
     * @return array{ok:bool,status:string,segments:int,cost:int,message:string}
     */
    public static function send(string $phone, string $text, string $event = 'test'): array
    {
        $settings = self::settings();
        $segments = self::segments($text, (int) $settings['chars_per_segment']);
        $cost = $segments * (int) $settings['price_per_sms'];

        if (!isset(self::EVENTS[$event])) {
            $event = 'test';
        }

        if ($event !== 'test' && empty($settings['events'][$event])) {
            self::log($phone, $event, $segments, 0, 'blocked', 'event_disabled', 'outbox');
            return ['ok' => false, 'status' => 'blocked', 'segments' => $segments, 'cost' => 0, 'message' => 'این رویداد در پنل پیامک خاموش است.'];
        }

        if (($settings['provider'] ?? 'outbox') === 'outbox') {
            if (class_exists('Notifier')) { Notifier::queueSms(['phone' => $phone, 'text' => $text, 'event' => $event]); }
            self::log($phone, $event, $segments, 0, 'queued', 'outbox', 'outbox');
            return ['ok' => true, 'status' => 'queued', 'segments' => $segments, 'cost' => 0, 'message' => 'در پوشهٔ outbox ذخیره شد (سرویس واقعی انتخاب نشده است).'];
        }

        $budget = (int) $settings['monthly_budget'];
        if ($budget > 0) {
            $spent = self::monthSpend();
            if ($spent + $cost > $budget) {
                self::log($phone, $event, $segments, $cost, 'blocked', 'monthly_budget_exceeded', (string) $settings['provider']);
                Security::audit('sms_blocked_budget', 'sms', '1', ['spent' => $spent, 'cost' => $cost, 'budget' => $budget]);
                return [
                    'ok' => false,
                    'status' => 'blocked',
                    'segments' => $segments,
                    'cost' => $cost,
                    'message' => 'سقف بودجهٔ ماهانهٔ پیامک تکمیل شده است (مصرف: ' . number_format($spent) . ' تومان).',
                ];
            }
        }

        if (!self::enabled()) {
            self::log($phone, $event, $segments, 0, 'blocked', 'disabled', (string) $settings['provider']);
            return ['ok' => false, 'status' => 'blocked', 'segments' => $segments, 'cost' => 0, 'message' => 'ارسال پیامک در پنل خاموش است.'];
        }

        if (!preg_match('/^09\d{9}$/', $phone)) {
            self::log($phone, $event, $segments, 0, 'failed', 'invalid_phone', (string) $settings['provider']);
            return ['ok' => false, 'status' => 'failed', 'segments' => $segments, 'cost' => 0, 'message' => 'شمارهٔ گیرنده نامعتبر است.'];
        }

        $result = self::dispatch((string) $settings['provider'], $settings, $phone, $text);
        $status = $result['ok'] ? 'sent' : 'failed';
        self::log($phone, $event, $segments, $result['ok'] ? $cost : 0, $status, $result['response'], (string) $settings['provider']);

        if ($result['ok']) {
            Security::audit('sms_sent', 'sms', '1', ['event' => $event, 'cost' => $cost, 'segments' => $segments]);
        }

        return [
            'ok' => $result['ok'],
            'status' => $status,
            'segments' => $segments,
            'cost' => $result['ok'] ? $cost : 0,
            'message' => $result['ok'] ? 'پیامک ارسال شد.' : ('ارسال ناموفق: ' . $result['response']),
        ];
    }

    /**
     * @param array<string,mixed> $settings
     * @return array{ok:bool,response:string}
     */
    private static function dispatch(string $provider, array $settings, string $phone, string $text): array
    {
        try {
            switch ($provider) {
                case 'kavenegar':
                    $url = 'https://api.kavenegar.com/v1/' . rawurlencode((string) $settings['api_key']) . '/sms/send.json';
                    $body = http_build_query([
                        'receptor' => $phone,
                        'sender' => (string) $settings['sender'],
                        'message' => $text,
                    ]);
                    return self::http($url, ['Content-Type: application/x-www-form-urlencoded'], $body);

                case 'smsir':
                    $url = 'https://api.sms.ir/v1/send/bulk';
                    $body = json_encode([
                        'lineNumber' => (string) $settings['sender'],
                        'messageText' => $text,
                        'mobiles' => [$phone],
                        'sendDateTime' => null,
                    ], JSON_UNESCAPED_UNICODE);
                    return self::http($url, [
                        'Content-Type: application/json',
                        'Accept: application/json',
                        'x-api-key: ' . (string) $settings['api_key'],
                    ], (string) $body);

                case 'generic':
                    $url = (string) $settings['generic_url'];
                    $body = json_encode([
                        'to' => $phone,
                        'text' => $text,
                        'sender' => (string) $settings['sender'],
                        'event' => 'arya-shop',
                    ], JSON_UNESCAPED_UNICODE);
                    return self::http($url, [
                        'Content-Type: application/json',
                        'Accept: application/json',
                        'X-API-Key: ' . (string) $settings['api_key'],
                    ], (string) $body);

                default:
                    return ['ok' => false, 'response' => 'provider_not_configured'];
            }
        } catch (Throwable $e) {
            log_error('sms_dispatch_failed', ['provider' => $provider, 'message' => $e->getMessage()]);
            return ['ok' => false, 'response' => substr($e->getMessage(), 0, 180)];
        }
    }

    /**
     * @param array<int,string> $headers
     * @return array{ok:bool,response:string}
     */
    private static function http(string $url, array $headers, string $body): array
    {
        if (is_callable(self::$http)) {
            /** @var array{ok:bool,response:string} $out */
            $out = call_user_func(self::$http, $url, $headers, $body);
            return $out;
        }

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

            if ($response === '' && $error !== '') {
                return ['ok' => false, 'response' => substr($error, 0, 180)];
            }
            return ['ok' => $code >= 200 && $code < 300, 'response' => 'HTTP ' . $code . ' ' . substr($response, 0, 180)];
        }

        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => implode("\r\n", array_merge($headers, ['Content-Length: ' . strlen($body)])),
                'content' => $body,
                'timeout' => 10,
                'ignore_errors' => true,
            ],
        ]);
        $response = @file_get_contents($url, false, $context);
        $statusLine = $http_response_header[0] ?? '';
        $code = (int) (preg_match('/\s(\d{3})\s/', $statusLine, $m) ? $m[1] : 0);

        return [
            'ok' => $code >= 200 && $code < 300,
            'response' => 'HTTP ' . $code . ' ' . substr((string) $response, 0, 180),
        ];
    }

    // ── Cost model ───────────────────────────────────────────────────────────

    /** Number of SMS parts the text bills as. */
    public static function segments(string $text, int $charsPerSegment = 70): int
    {
        $charsPerSegment = max(1, $charsPerSegment);
        $length = mb_strlen(trim($text));
        if ($length === 0) {
            return 0;
        }
        return (int) ceil($length / $charsPerSegment);
    }

    public static function costFor(string $text): int
    {
        $s = self::settings();
        return self::segments($text, (int) $s['chars_per_segment']) * (int) $s['price_per_sms'];
    }

    public static function monthStart(): string
    {
        return gmdate('Y-m-01 00:00:00');
    }

    public static function monthSpend(): int
    {
        $value = Db::val(
            "SELECT COALESCE(SUM(cost), 0) FROM sms_log WHERE status = 'sent' AND created_at >= :start",
            [':start' => self::monthStart()]
        );
        return (int) $value;
    }

    /** @return array<string,mixed> */
    public static function stats(): array
    {
        $settings = self::settings();
        $spent = 0;
        $budget = (int) $settings['monthly_budget'];
        $rows = [];

        try {
            $spent = self::monthSpend();
            $rows = Db::all(
                "SELECT status, COUNT(*) AS c, COALESCE(SUM(cost), 0) AS total
                 FROM sms_log WHERE created_at >= :start GROUP BY status",
                [':start' => self::monthStart()]
            );
        } catch (Throwable $e) {
            $rows = [];
        }

        $counts = ['sent' => 0, 'failed' => 0, 'blocked' => 0, 'queued' => 0];
        foreach ($rows as $row) {
            $status = (string) $row['status'];
            if (isset($counts[$status])) {
                $counts[$status] = (int) $row['c'];
            }
        }

        return [
            'month' => gmdate('Y-m'),
            'spent' => $spent,
            'budget' => $budget,
            'remaining' => $budget > 0 ? max(0, $budget - $spent) : null,
            'usedPercent' => $budget > 0 ? min(100, (int) round($spent * 100 / max(1, $budget))) : null,
            'counts' => $counts,
            'pricePerSms' => (int) $settings['price_per_sms'],
            'enabled' => self::enabled(),
        ];
    }

    // ── Log ──────────────────────────────────────────────────────────────────

    public static function log(string $phone, string $event, int $segments, int $cost, string $status, string $response = '', string $provider = 'outbox'): void
    {
        try {
            Db::insert('sms_log', [
                'id' => Db::id(),
                'phone' => substr($phone, 0, 20),
                'event' => $event,
                'provider' => $provider,
                'segments' => $segments,
                'cost' => $cost,
                'status' => $status,
                'response' => $response === '' ? null : substr($response, 0, 300),
                'created_at' => Db::now(),
            ]);
        } catch (Throwable $e) {
            log_error('sms_log_failed', ['message' => $e->getMessage()]);
        }
    }

    /** @return array<string,mixed> */
    public static function recentLog(int $limit = 50): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $limit = max(1, min(200, $limit));

        try {
            $rows = Db::all(
                'SELECT id, phone, event, provider, segments, cost, status, response, created_at
                 FROM sms_log ORDER BY created_at DESC, id DESC LIMIT ' . $limit,
                []
            );
        } catch (Throwable $e) {
            $rows = [];
        }

        return [
            'items' => array_map(static function (array $row): array {
                return [
                    'id' => (string) $row['id'],
                    'phone' => self::maskPhone((string) $row['phone']),
                    'event' => (string) $row['event'],
                    'eventLabel' => self::EVENTS[(string) $row['event']] ?? (string) $row['event'],
                    'provider' => (string) $row['provider'],
                    'segments' => (int) $row['segments'],
                    'cost' => (int) $row['cost'],
                    'status' => (string) $row['status'],
                    'response' => (string) ($row['response'] ?? ''),
                    'createdAt' => (string) $row['created_at'],
                ];
            }, $rows),
            'eventsCatalog' => self::EVENTS,
        ];
    }

    public static function maskPhone(string $phone): string
    {
        $digits = preg_replace('/\D/', '', $phone) ?? '';
        if (strlen($digits) < 7) {
            return '***';
        }
        return substr($digits, 0, 4) . str_repeat('*', max(0, strlen($digits) - 6)) . substr($digits, -2);
    }

    /** Admin-triggered test message (ignores the per-event switch, respects the budget). */
    public static function sendTest(array $in, ?array $admin = null): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $phone = V::phone($in, 'phone');
        $text = 'پیام آزمایشی آریا شاپ — اگر این پیام را می‌بینید، پنل پیامک درست تنظیم شده است.';

        $result = self::send($phone, $text, 'test');
        Security::audit('sms_test_sent', 'sms', '1', ['ok' => $result['ok'], 'status' => $result['status']]);

        return [
            'result' => $result,
            'stats' => self::stats(),
            'log' => self::recentLog(20)['items'],
        ];
    }

    // ── Secret storage ───────────────────────────────────────────────────────

    /**
     * Encrypts with the application key. Sodium when available, then OpenSSL
     * AES-256-GCM, then a dependency-free HMAC-SHA256 keystream (every shared
     * host has hash_hmac). Only when the shop has no application key at all is
     * the value stored base64-encoded and the mode reported as `plain`.
     *
     * @return array{0:string,1:string} [ciphertext, mode]
     */
    private static function encryptSecret(string $plain): array
    {
        $key = self::appKey();

        if ($key !== '' && function_exists('sodium_crypto_secretbox')) {
            $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
            $box = sodium_crypto_secretbox($plain, $nonce, $key);
            return [base64_encode($nonce . $box), 'sodium'];
        }

        if ($key !== '' && function_exists('openssl_encrypt')) {
            $iv = random_bytes(12);
            $tag = '';
            $ct = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
            if (is_string($ct)) {
                return [base64_encode($iv . $tag . $ct), 'openssl'];
            }
        }

        if ($key !== '') {
            $nonce = random_bytes(16);
            $ct = self::keystreamXor($plain, $key, $nonce);
            $tag = substr(hash_hmac('sha256', $nonce . $ct, $key, true), 0, 16);
            return [base64_encode($nonce . $tag . $ct), 'hmac1'];
        }

        log_error('sms_key_stored_unencrypted', ['reason' => 'no application key']);
        return [base64_encode($plain), 'plain'];
    }

    private static function decryptSecret(string $stored, string $mode): string
    {
        if ($stored === '' || $mode === 'none') {
            return '';
        }
        $raw = base64_decode($stored, true);
        if ($raw === false) {
            return '';
        }
        $key = self::appKey();

        try {
            if ($mode === 'sodium' && function_exists('sodium_crypto_secretbox_open')) {
                $nonce = substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
                $box = substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
                $plain = sodium_crypto_secretbox_open($box, $nonce, $key);
                return is_string($plain) ? $plain : '';
            }
            if ($mode === 'openssl' && function_exists('openssl_decrypt')) {
                $iv = substr($raw, 0, 12);
                $tag = substr($raw, 12, 16);
                $ct = substr($raw, 28);
                $plain = openssl_decrypt($ct, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
                return is_string($plain) ? $plain : '';
            }
            if ($mode === 'hmac1' && $key !== '') {
                if (strlen($raw) < 33) {
                    return '';
                }
                $nonce = substr($raw, 0, 16);
                $tag = substr($raw, 16, 16);
                $ct = substr($raw, 32);
                $expected = substr(hash_hmac('sha256', $nonce . $ct, $key, true), 0, 16);
                if (!hash_equals($expected, $tag)) {
                    log_error('sms_key_decrypt_failed', ['mode' => 'hmac1', 'reason' => 'tag mismatch']);
                    return '';
                }
                return self::keystreamXor($ct, $key, $nonce);
            }
        } catch (Throwable $e) {
            log_error('sms_key_decrypt_failed', ['mode' => $mode, 'message' => $e->getMessage()]);
            return '';
        }

        return (string) $raw;
    }

    /** XORs the payload with HMAC-SHA256(key, nonce||counter) blocks. */
    private static function keystreamXor(string $data, string $key, string $nonce): string
    {
        $length = strlen($data);
        $stream = '';
        $counter = 0;
        while (strlen($stream) < $length) {
            $stream .= hash_hmac('sha256', $nonce . pack('N', $counter), $key, true);
            $counter++;
        }
        return $data ^ substr($stream, 0, $length);
    }

    private static function appKey(): string
    {
        $raw = (string) config('key', '');
        if ($raw === '') {
            return '';
        }
        $decoded = base64_decode($raw, true);
        return is_string($decoded) && strlen($decoded) === 32 ? $decoded : hash('sha256', $raw, true);
    }
}
