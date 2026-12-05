<?php
/**
 * Arya Shop — e-mail panel (SMTP, per-event switches, delivery log).
 *
 * The counterpart of the SMS panel: the shop's own SMTP account instead of a
 * hard-coded config file, with switches for each kind of e-mail and a log of
 * every attempt. There is no per-message price to police here, but the same
 * three questions are answered: *is it on*, *what is allowed to go out*, and
 * *what actually happened*.
 *
 * Endpoints (api.php):
 *   GET  admin.email.get      settings + totals + recent log
 *   POST admin.email.save     update settings
 *   POST admin.email.test     send one real message to the admin's own address
 *   GET  admin.email.log      delivery log
 */
declare(strict_types=1);

require_once __DIR__ . '/compat.php';
require_once __DIR__ . '/secret.php';

final class Mailer
{
    public const EVENTS = [
        'password_reset' => 'بازیابی رمز عبور',
        'order_status'   => 'وضعیت سفارش',
        'ticket_reply'   => 'پاسخ تیکت پشتیبانی',
        'test'           => 'پیام آزمایشی',
    ];

    public const TRANSPORTS = ['outbox', 'smtp', 'mail'];

    /** @var array<string,mixed>|null */
    private static ?array $cache = null;

    /** Test seam: receives (settings, to, subject, body) and returns [ok, response]. */
    public static $deliver = null;

    // ── Settings ─────────────────────────────────────────────────────────────

    /** @return array<string,mixed> */
    public static function defaults(): array
    {
        return [
            'enabled' => false,
            'transport' => 'outbox',
            'host' => '',
            'port' => 587,
            'encryption' => 'tls',
            'username' => '',
            'password' => '',
            'password_mode' => 'none',
            'from_address' => '',
            'from_name' => '',
            'events' => array_fill_keys(array_keys(self::EVENTS), true),
        ];
    }

    /** @return array<string,mixed> */
    public static function settings(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }

        $defaults = self::defaults();
        try {
            $row = Db::one('SELECT * FROM email_settings WHERE id = 1 LIMIT 1', []);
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
            'transport' => in_array((string) ($row['transport'] ?? 'outbox'), self::TRANSPORTS, true) ? (string) $row['transport'] : 'outbox',
            'host' => (string) ($row['host'] ?? ''),
            'port' => (int) ($row['port'] ?? 587),
            'encryption' => in_array((string) ($row['encryption'] ?? 'tls'), ['tls', 'ssl', 'none'], true) ? (string) $row['encryption'] : 'tls',
            'username' => (string) ($row['username'] ?? ''),
            'password' => Secret::decrypt((string) ($row['password_enc'] ?? ''), (string) ($row['password_mode'] ?? 'none')),
            'password_mode' => (string) ($row['password_mode'] ?? 'none'),
            'from_address' => (string) ($row['from_address'] ?? ''),
            'from_name' => (string) ($row['from_name'] ?? ''),
            'events' => $events,
            'updated_at' => $row['updated_at'] ?? null,
        ];
        return self::$cache;
    }

    public static function flush(): void
    {
        self::$cache = null;
    }

    public static function enabled(): bool
    {
        $s = self::settings();
        return (bool) $s['enabled'] && $s['transport'] !== 'outbox';
    }

    /** True when the email tables are missing (install.php not re-run yet). */
    public static function needsSetup(): bool
    {
        try {
            Db::one('SELECT id FROM email_settings WHERE id = 1 LIMIT 1', []);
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
            json_error('جدول‌های ایمیل هنوز ساخته نشده‌اند؛ یک‌بار install.php را اجرا کنید.', 409, 'EMAIL_NOT_INSTALLED');
        }

        $current = self::settings();

        $transport = (string) ($in['transport'] ?? $current['transport']);
        if (!in_array($transport, self::TRANSPORTS, true)) {
            throw new ValidationError('transport', 'روش ارسال ایمیل نامعتبر است.');
        }

        $encryption = (string) ($in['encryption'] ?? $current['encryption']);
        if (!in_array($encryption, ['tls', 'ssl', 'none'], true)) {
            throw new ValidationError('encryption', 'نوع اتصال امن نامعتبر است.');
        }

        $host = mb_substr(trim((string) ($in['host'] ?? $current['host'])), 0, 190);
        $port = isset($in['port']) ? V::int($in, 'port', 1, 65535, 'پورت') : (int) $current['port'];
        $username = mb_substr(trim((string) ($in['username'] ?? $current['username'])), 0, 190);
        $fromName = mb_substr(trim((string) ($in['from_name'] ?? $current['from_name'])), 0, 80);
        $fromAddress = trim((string) ($in['from_address'] ?? $current['from_address']));

        if ($fromAddress !== '' && !filter_var($fromAddress, FILTER_VALIDATE_EMAIL)) {
            throw new ValidationError('from_address', 'نشانی فرستنده معتبر نیست.');
        }

        $events = $current['events'];
        if (isset($in['events']) && is_array($in['events'])) {
            foreach (array_keys(self::EVENTS) as $key) {
                $events[$key] = !empty($in['events'][$key]);
            }
        }

        $passwordMode = 'none';
        $passwordEnc = null;
        $newPassword = (string) ($in['password'] ?? '');
        if ($newPassword !== '') {
            [$passwordEnc, $passwordMode] = Secret::encrypt($newPassword);
        } elseif (!empty($in['clear_password'])) {
            $passwordEnc = null;
            $passwordMode = 'none';
        } else {
            $existing = Db::one('SELECT password_enc, password_mode FROM email_settings WHERE id = 1 LIMIT 1', []);
            if ($existing !== null) {
                $passwordEnc = $existing['password_enc'] ?? null;
                $passwordMode = (string) ($existing['password_mode'] ?? 'none');
            }
        }

        if ($transport === 'smtp') {
            if ($host === '') {
                throw new ValidationError('host', 'برای SMTP آدرس سرور را وارد کنید.');
            }
            if ($fromAddress === '') {
                throw new ValidationError('from_address', 'نشانی فرستنده برای SMTP الزامی است.');
            }
        }
        if ($transport === 'mail' && $fromAddress === '') {
            throw new ValidationError('from_address', 'نشانی فرستنده الزامی است.');
        }

        $data = [
            'id' => 1,
            'enabled' => !empty($in['enabled']) ? 1 : 0,
            'transport' => $transport,
            'host' => $host !== '' ? $host : null,
            'port' => $port,
            'encryption' => $encryption,
            'username' => $username !== '' ? $username : null,
            'password_enc' => $passwordEnc,
            'password_mode' => $passwordMode,
            'from_address' => $fromAddress !== '' ? $fromAddress : null,
            'from_name' => $fromName !== '' ? $fromName : null,
            'events' => json_encode($events, JSON_UNESCAPED_UNICODE),
            'updated_by' => $admin !== null ? (string) ($admin['id'] ?? '') : null,
            'updated_at' => Db::now(),
        ];

        if (Db::one('SELECT id FROM email_settings WHERE id = 1 LIMIT 1', []) === null) {
            Db::insert('email_settings', $data);
        } else {
            Db::update('email_settings', '1', $data);
        }

        self::flush();
        Security::audit('email_settings_saved', 'email', '1', [
            'transport' => $transport,
            'enabled' => $data['enabled'],
            'from' => $fromAddress,
        ]);

        return self::presentSettings() + ['stats' => self::stats()];
    }

    /** Settings safe for the browser: never the password itself. */
    public static function presentSettings(): array
    {
        $s = self::settings();
        $hasPassword = $s['password'] !== '';

        return [
            'enabled' => (bool) $s['enabled'],
            'transport' => $s['transport'],
            'host' => $s['host'],
            'port' => (int) $s['port'],
            'encryption' => $s['encryption'],
            'username' => $s['username'],
            'hasPassword' => $hasPassword,
            'passwordPreview' => $hasPassword ? Secret::mask($s['password']) : '',
            'passwordMode' => $s['password_mode'],
            'fromAddress' => $s['from_address'],
            'fromName' => $s['from_name'],
            'events' => $s['events'],
            'eventsCatalog' => self::EVENTS,
            'transports' => self::TRANSPORTS,
            'updatedAt' => $s['updated_at'] ?? null,
            'needsSetup' => self::needsSetup(),
        ];
    }

    public static function maskEmail(string $email): string
    {
        $email = trim($email);
        if ($email === '' || !str_contains($email, '@')) {
            return '***';
        }
        [$local, $domain] = explode('@', $email, 2);
        $keep = mb_substr($local, 0, 1);
        return $keep . str_repeat('*', max(1, mb_strlen($local) - 1)) . '@' . $domain;
    }

    // ── Sending ──────────────────────────────────────────────────────────────

    /**
     * @return array{ok:bool,status:string,message:string}
     */
    public static function send(string $to, string $subject, string $body, string $event = 'test'): array
    {
        $settings = self::settings();

        if (!isset(self::EVENTS[$event])) {
            $event = 'test';
        }

        if ($event !== 'test' && empty($settings['events'][$event])) {
            self::log($to, $event, $settings['transport'], 'blocked', 'event_disabled');
            return ['ok' => false, 'status' => 'blocked', 'message' => 'این رویداد در پنل ایمیل خاموش است.'];
        }

        if (($settings['transport'] ?? 'outbox') === 'outbox') {
            if (class_exists('Notifier')) {
                Notifier::queueEmail(['to' => $to, 'subject' => $subject, 'body' => $body, 'event' => $event]);
            }
            self::log($to, $event, 'outbox', 'queued', 'outbox');
            return ['ok' => true, 'status' => 'queued', 'message' => 'در پوشهٔ outbox ذخیره شد (سرویس واقعی انتخاب نشده است).'];
        }

        if (!self::enabled()) {
            self::log($to, $event, $settings['transport'], 'blocked', 'disabled');
            return ['ok' => false, 'status' => 'blocked', 'message' => 'ارسال ایمیل در پنل خاموش است.'];
        }

        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            self::log($to, $event, $settings['transport'], 'failed', 'invalid_recipient');
            return ['ok' => false, 'status' => 'failed', 'message' => 'نشانی گیرنده معتبر نیست.'];
        }

        $result = self::deliver($settings, $to, $subject, $body);
        $status = $result['ok'] ? 'sent' : 'failed';
        self::log($to, $event, $settings['transport'], $status, $result['response']);

        if ($result['ok']) {
            Security::audit('email_sent', 'email', '1', ['event' => $event, 'transport' => $settings['transport']]);
        }

        return [
            'ok' => $result['ok'],
            'status' => $status,
            'message' => $result['ok'] ? 'ایمیل ارسال شد.' : ('ارسال ناموفق: ' . $result['response']),
        ];
    }

    /**
     * @param array<string,mixed> $settings
     * @return array{ok:bool,response:string}
     */
    private static function deliver(array $settings, string $to, string $subject, string $body): array
    {
        if (is_callable(self::$deliver)) {
            /** @var array{ok:bool,response:string} $out */
            $out = call_user_func(self::$deliver, $settings, $to, $subject, $body);
            return $out;
        }

        try {
            if (($settings['transport'] ?? 'outbox') === 'mail') {
                return self::sendWithMailFunction($settings, $to, $subject, $body);
            }
            return self::smtpSend($settings, $to, $subject, $body);
        } catch (Throwable $e) {
            log_error('email_delivery_failed', ['transport' => (string) $settings['transport'], 'message' => $e->getMessage()]);
            return ['ok' => false, 'response' => substr($e->getMessage(), 0, 180)];
        }
    }

    /**
     * @param array<string,mixed> $settings
     * @return array{ok:bool,response:string}
     */
    private static function sendWithMailFunction(array $settings, string $to, string $subject, string $body): array
    {
        $headers = [
            'From: ' . self::fromHeader($settings),
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: 8bit',
        ];
        $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        $ok = @mail($to, $encodedSubject, $body, implode("\r\n", $headers));

        return ['ok' => (bool) $ok, 'response' => $ok ? 'mail() accepted' : 'mail() rejected'];
    }

    /**
     * Minimal SMTP client: EHLO, optional STARTTLS/implicit TLS, optional
     * AUTH LOGIN, MAIL FROM / RCPT TO / DATA. No dependencies.
     *
     * @param array<string,mixed> $settings
     * @return array{ok:bool,response:string}
     */
    private static function smtpSend(array $settings, string $to, string $subject, string $body): array
    {
        $host = (string) $settings['host'];
        $port = (int) $settings['port'];
        $secure = (string) $settings['encryption'];
        $user = (string) $settings['username'];
        $pass = (string) $settings['password'];

        if ($host === '') {
            return ['ok' => false, 'response' => 'smtp_not_configured'];
        }

        $remote = ($secure === 'ssl' ? 'ssl://' : '') . $host . ':' . $port;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
        $socket = @stream_socket_client($remote, $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $ctx);
        if (!$socket) {
            log_error('smtp_connect_failed', ['errno' => $errno, 'err' => $errstr]);
            return ['ok' => false, 'response' => 'connect_failed: ' . substr((string) $errstr, 0, 120)];
        }
        stream_set_timeout($socket, 10);

        $read = static function () use ($socket): string {
            $data = '';
            while (($line = fgets($socket, 515)) !== false) {
                $data .= $line;
                if (isset($line[3]) && $line[3] === ' ') {
                    break;
                }
            }
            return $data;
        };
        $cmd = static function (string $command, array $expect = [250]) use ($socket, $read): array {
            fwrite($socket, $command . "\r\n");
            $response = trim($read());
            $code = (int) substr($response, 0, 3);
            return ['ok' => in_array($code, $expect, true), 'code' => $code, 'text' => $response];
        };

        $fail = static function (string $step, array $res) use ($socket): array {
            @fclose($socket);
            return ['ok' => false, 'response' => $step . ': ' . substr($res['text'] ?? '', 0, 150)];
        };

        $read(); // banner
        $hostname = parse_url((string) config('app.url', 'localhost'), PHP_URL_HOST) ?: 'localhost';

        $res = $cmd('EHLO ' . $hostname);
        if (!$res['ok']) {
            return $fail('ehlo', $res);
        }

        if ($secure === 'tls') {
            $res = $cmd('STARTTLS', [220]);
            if (!$res['ok']) {
                return $fail('starttls', $res);
            }
            if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                @fclose($socket);
                return ['ok' => false, 'response' => 'tls_handshake_failed'];
            }
            $res = $cmd('EHLO ' . $hostname);
            if (!$res['ok']) {
                return $fail('ehlo_tls', $res);
            }
        }

        if ($user !== '') {
            $res = $cmd('AUTH LOGIN', [334]);
            if (!$res['ok']) {
                return $fail('auth', $res);
            }
            $res = $cmd(base64_encode($user), [334]);
            if (!$res['ok']) {
                return $fail('auth_user', $res);
            }
            $res = $cmd(base64_encode($pass), [235]);
            if (!$res['ok']) {
                return $fail('auth_password', $res);
            }
        }

        $from = (string) $settings['from_address'];
        $headerLines = [
            'From: ' . self::fromHeader($settings),
            'To: ' . $to,
            'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: 8bit',
            'Date: ' . date('r'),
        ];

        $res = $cmd('MAIL FROM:<' . $from . '>');
        if (!$res['ok']) {
            return $fail('mail_from', $res);
        }
        $res = $cmd('RCPT TO:<' . $to . '>', [250, 251]);
        if (!$res['ok']) {
            return $fail('rcpt_to', $res);
        }
        $res = $cmd('DATA', [354]);
        if (!$res['ok']) {
            return $fail('data', $res);
        }

        $payload = implode("\r\n", $headerLines) . "\r\n\r\n" . str_replace("\n.", "\n..", $body);
        $res = $cmd($payload . "\r\n.", [250]);
        if (!$res['ok']) {
            return $fail('body', $res);
        }

        $cmd('QUIT', [221]);
        @fclose($socket);
        return ['ok' => true, 'response' => 'smtp_accepted'];
    }

    /** @param array<string,mixed> $settings */
    private static function fromHeader(array $settings): string
    {
        $address = (string) $settings['from_address'];
        $name = (string) $settings['from_name'];
        if ($name === '') {
            return $address;
        }
        return '=?UTF-8?B?' . base64_encode($name) . '?= <' . $address . '>';
    }

    // ── Log & totals ─────────────────────────────────────────────────────────

    public static function log(string $recipient, string $event, string $transport, string $status, string $response = ''): void
    {
        try {
            Db::insert('email_log', [
                'id' => Db::id(),
                'recipient' => substr($recipient, 0, 190),
                'event' => $event,
                'transport' => $transport,
                'status' => $status,
                'response' => $response === '' ? null : substr($response, 0, 300),
                'created_at' => Db::now(),
            ]);
        } catch (Throwable $e) {
            log_error('email_log_failed', ['message' => $e->getMessage()]);
        }
    }

    public static function monthStart(): string
    {
        return gmdate('Y-m-01 00:00:00');
    }

    /** @return array<string,mixed> */
    public static function stats(): array
    {
        $settings = self::settings();
        $counts = ['sent' => 0, 'failed' => 0, 'blocked' => 0, 'queued' => 0];

        try {
            $rows = Db::all(
                "SELECT status, COUNT(*) AS c FROM email_log WHERE created_at >= :start GROUP BY status",
                [':start' => self::monthStart()]
            );
            foreach ($rows as $row) {
                $status = (string) $row['status'];
                if (isset($counts[$status])) {
                    $counts[$status] = (int) $row['c'];
                }
            }
        } catch (Throwable $e) {
            $rows = [];
        }

        return [
            'month' => gmdate('Y-m'),
            'counts' => $counts,
            'transport' => $settings['transport'],
            'enabled' => self::enabled(),
            'from' => $settings['from_address'],
        ];
    }

    /** @return array<string,mixed> */
    public static function recentLog(int $limit = 50): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $limit = max(1, min(200, $limit));

        try {
            $rows = Db::all(
                'SELECT id, recipient, event, transport, status, response, created_at
                 FROM email_log ORDER BY created_at DESC, id DESC LIMIT ' . $limit,
                []
            );
        } catch (Throwable $e) {
            $rows = [];
        }

        return [
            'items' => array_map(static function (array $row): array {
                return [
                    'id' => (string) $row['id'],
                    'recipient' => self::maskEmail((string) $row['recipient']),
                    'event' => (string) $row['event'],
                    'eventLabel' => self::EVENTS[(string) $row['event']] ?? (string) $row['event'],
                    'transport' => (string) $row['transport'],
                    'status' => (string) $row['status'],
                    'response' => (string) ($row['response'] ?? ''),
                    'createdAt' => (string) $row['created_at'],
                ];
            }, $rows),
            'eventsCatalog' => self::EVENTS,
        ];
    }

    /** Admin-triggered test message (ignores the per-event switch). */
    public static function sendTest(array $in, ?array $admin = null): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $settings = self::settings();
        $defaultTo = $admin !== null ? (string) ($admin['email'] ?? '') : '';
        $to = trim((string) ($in['to'] ?? '')) !== '' ? trim((string) $in['to']) : $defaultTo;

        if ($to === '' || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            throw new ValidationError('to', 'نشانی ایمیل معتبر وارد کنید.');
        }

        $result = self::send(
            $to,
            'پیام آزمایشی — آریا شاپ',
            "این یک پیام آزمایشی از پنل ایمیل آریا شاپ است.\nاگر آن را می‌بینید، تنظیمات SMTP درست کار می‌کند.",
            'test'
        );
        Security::audit('email_test_sent', 'email', '1', [
            'ok' => $result['ok'],
            'status' => $result['status'],
            'transport' => $settings['transport'],
        ]);

        return [
            'result' => $result,
            'stats' => self::stats(),
            'log' => self::recentLog(20)['items'],
        ];
    }
}
