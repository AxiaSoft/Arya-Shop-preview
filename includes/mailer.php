<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — e-mail panel (SMTP account, per-event switches, log)
// File: includes/mailer.php
//
// Three questions, answered explicitly:
//   • is it on            → enabled + transport
//   • what may go out     → per-event switches
//   • what actually happened → mail_log rows, masked for the browser
//
// Config lives as JSON in the settings table (key email_config), so no
// migration is needed; the log needs the mail_log table.
//
// Endpoints (Db.php):
//   GET  admin_email_get     settings + recent log
//   POST admin_email_save    update settings (password encrypted at rest)
//   POST admin_email_test    one real message to the admin's own address
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

require_once __DIR__ . '/secret.php';

final class Mailer
{
    public const STORAGE_KEY = 'email_config';

    public const EVENTS = [
        'password_reset' => 'بازیابی رمز عبور',
        'order_status'   => 'وضعیت سفارش',
        'ticket_reply'   => 'پاسخ تیکت پشتیبانی',
        'test'           => 'پیام آزمایشی',
    ];

    public const TRANSPORTS = ['outbox', 'smtp', 'mail'];

    /** @var array<string,mixed>|null */
    private static ?array $cache = null;

    /** Test seam: (settings, to, subject, body) → [ok, response]. */
    public static $deliver = null;

    /** Test seam: callable(array $row) that persists one log line. */
    public static $logSink = null;

    /** Test seams for the settings row (default: settings table). */
    public static $storeGet = null;

    /** @var callable|null */
    public static $storeSet = null;

    private static function rawStored(): ?string
    {
        if (is_callable(self::$storeGet)) return call_user_func(self::$storeGet);
        return function_exists('ary_setting_get') ? ary_setting_get(self::STORAGE_KEY) : null;
    }

    /** @var array<string,mixed>|null */
    public static $settingsOverride = null;

    private static function persist(string $json): void
    {
        if (is_callable(self::$storeSet)) { call_user_func(self::$storeSet, $json); return; }
        if (function_exists('ary_setting_set')) ary_setting_set(self::STORAGE_KEY, $json);
    }

    // ── Settings ─────────────────────────────────────────────────

    public static function defaults(): array
    {
        return [
            'enabled'        => false,
            'transport'      => 'outbox',
            'host'           => '',
            'port'           => 587,
            'encryption'     => 'tls',
            'username'       => '',
            'password'       => '',
            'password_mode'  => 'none',
            'from_address'   => '',
            'from_name'      => '',
            'events'         => array_fill_keys(array_keys(self::EVENTS), true),
            'updated_at'     => null,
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
                foreach (['enabled', 'transport', 'host', 'port', 'encryption', 'username',
                          'from_address', 'from_name', 'password_mode', 'updated_at'] as $k) {
                    if (array_key_exists($k, $j)) $out[$k] = $j[$k];
                }
                $out['enabled'] = (bool) $out['enabled'];
                $out['port'] = (int) $out['port'];
                if (isset($j['events']) && is_array($j['events'])) {
                    foreach (array_keys(self::EVENTS) as $ev) {
                        $out['events'][$ev] = array_key_exists($ev, $j['events']) ? (bool) $j['events'][$ev] : true;
                    }
                }
                // رمز فقط رمزنگاری‌شده ذخیره می‌شود
                $out['password'] = Secret::decrypt((string) ($j['password_enc'] ?? ''), (string) ($j['password_mode'] ?? 'none'));
            }
        }
        if (!in_array($out['transport'], self::TRANSPORTS, true)) $out['transport'] = 'outbox';
        if (!in_array($out['encryption'], ['tls', 'ssl', 'none'], true)) $out['encryption'] = 'tls';
        self::$cache = $out;
        return $out;
    }

    public static function flush(): void { self::$cache = null; }

    public static function enabled(): bool
    {
        $s = self::settings();
        return (bool) $s['enabled'] && $s['transport'] !== 'outbox';
    }

    /**
     * اعتبارسنجی و ذخیره. $fail در تست پر می‌شود؛ در غیر این صورت fail() خود Db.php.
     * @return array<string,mixed> settings تازه
     */
    public static function saveSettings(array $in, ?callable $fail = null): array
    {
        $boom = function (string $msg, int $code = 422) use ($fail): void {
            if ($fail !== null) { $fail($msg); return; }
            fail($msg, $code);
        };

        $cur = self::settings();

        $transport = (string) ($in['transport'] ?? $cur['transport']);
        if (!in_array($transport, self::TRANSPORTS, true)) $boom('روش ارسال ایمیل نامعتبر است.');

        $encryption = (string) ($in['encryption'] ?? $cur['encryption']);
        if (!in_array($encryption, ['tls', 'ssl', 'none'], true)) $boom('نوع اتصال امن نامعتبر است.');

        $host = mb_substr(trim((string) ($in['host'] ?? $cur['host'])), 0, 190);
        $username = mb_substr(trim((string) ($in['username'] ?? $cur['username'])), 0, 190);
        $fromName = mb_substr(trim((string) ($in['from_name'] ?? $cur['from_name'])), 0, 80);
        $fromAddress = trim((string) ($in['from_address'] ?? $cur['from_address']));

        $port = $cur['port'];
        if (isset($in['port']) && $in['port'] !== '') {
            if (!is_numeric($in['port']) || (int) $in['port'] < 1 || (int) $in['port'] > 65535) {
                $boom('پورت باید عددی بین ۱ تا ۶۵۵۳۵ باشد.');
            }
            $port = (int) $in['port'];
        }

        if ($host !== '' && !preg_match('/^[A-Za-z0-9.\-]{3,190}$/', str_replace(['https://', 'http://'], '', $host))) {
            $boom('آدرس سرور SMTP معتبر نیست.');
        }
        if ($fromAddress !== '' && !filter_var($fromAddress, FILTER_VALIDATE_EMAIL)) {
            $boom('نشانی فرستنده معتبر نیست.');
        }
        if ($transport === 'smtp') {
            if ($host === '') $boom('برای SMTP آدرس سرور را وارد کنید.');
            if ($fromAddress === '') $boom('نشانی فرستنده برای SMTP الزامی است.');
        }
        if ($transport === 'mail' && $fromAddress === '') {
            $boom('نشانی فرستنده الزامی است.');
        }

        $events = $cur['events'];
        if (isset($in['events']) && is_array($in['events'])) {
            foreach (array_keys(self::EVENTS) as $ev) $events[$ev] = !empty($in['events'][$ev]);
        }

        // رمز: خالی = بدون تغییر، clear_password = پاک شود
        [$passwordEnc, $passwordMode] = self::storedPassword();
        $newPassword = (string) ($in['password'] ?? '');
        if ($newPassword !== '') {
            [$passwordEnc, $passwordMode] = Secret::encrypt($newPassword);
        } elseif (!empty($in['clear_password'])) {
            $passwordEnc = '';
            $passwordMode = 'none';
        }

        $data = [
            'enabled'       => !empty($in['enabled']),
            'transport'     => $transport,
            'host'          => $host,
            'port'          => $port,
            'encryption'    => $encryption,
            'username'      => $username,
            'password_enc'  => $passwordEnc,
            'password_mode' => $passwordMode,
            'from_address'  => $fromAddress,
            'from_name'     => $fromName,
            'events'        => $events,
            'updated_at'    => gmdate('c'),
        ];

        // فقط رمز رمزنگاری‌شده ذخیره می‌شود؛ هیچ‌جا رمز خام نوشته نمی‌شود
        $data['password_enc'] = $passwordEnc;
        $data['password_mode'] = $passwordMode;
        unset($data['password']);
        self::persist(json_encode($data, JSON_UNESCAPED_UNICODE));

        self::$cache = null;
        return self::settings();
    }

    /** @return array{0:string,1:string} [ciphertext, mode] */
    private static function storedPassword(): array
    {
        $raw = self::rawStored();
        if (!is_string($raw) || $raw === '') return ['', 'none'];
        $j = json_decode($raw, true);
        if (!is_array($j)) return ['', 'none'];
        return [(string) ($j['password_enc'] ?? ''), (string) ($j['password_mode'] ?? 'none')];
    }

    /** Settings safe for the browser: never the password itself. */
    public static function presentSettings(): array
    {
        $s = self::settings();
        $has = $s['password'] !== '';
        return [
            'enabled'        => (bool) $s['enabled'],
            'transport'      => $s['transport'],
            'host'           => $s['host'],
            'port'           => (int) $s['port'],
            'encryption'     => $s['encryption'],
            'username'       => $s['username'],
            'hasPassword'    => $has,
            'passwordPreview'=> $has ? Secret::mask((string) $s['password']) : '',
            'fromAddress'    => $s['from_address'],
            'fromName'       => $s['from_name'],
            'events'         => $s['events'],
            'eventsCatalog'  => self::EVENTS,
            'transports'     => self::TRANSPORTS,
            'updatedAt'      => $s['updated_at'] ?? null,
            'log'            => self::recentLog(12),
            'stats'          => self::stats(),
        ];
    }

    // ── Log ──────────────────────────────────────────────────────

    public static function maskEmail(string $email): string
    {
        $email = trim($email);
        if ($email === '' || !str_contains($email, '@')) return '***';
        [$local, $domain] = explode('@', $email, 2);
        $keep = mb_substr($local, 0, 1);
        return $keep . str_repeat('*', max(1, mb_strlen($local) - 1)) . '@' . $domain;
    }

    /** @param array<string,mixed> $row */
    public static function log(array $row): void
    {
        $row += ['created_at' => gmdate('c')];
        if (is_callable(self::$logSink)) {
            call_user_func(self::$logSink, $row);
            return;
        }
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'mail_log');
            $st = $eng->pdo()->prepare(
                "INSERT INTO $t (id, event, to_address, subject, transport, status, detail, created_at) VALUES (?,?,?,?,?,?,?,?)"
            );
            $st->execute([
                'ml_' . bin2hex(random_bytes(8)),
                (string) ($row['event'] ?? ''),
                mb_substr((string) ($row['to'] ?? ''), 0, 190),
                mb_substr((string) ($row['subject'] ?? ''), 0, 190),
                (string) ($row['transport'] ?? ''),
                (string) ($row['status'] ?? ''),
                mb_substr((string) ($row['detail'] ?? ''), 0, 300),
                gmdate('Y-m-d H:i:s'),
            ]);
        } catch (Throwable $e) {
            error_log('arya: mail log write failed — ' . $e->getMessage());
        }
    }

    /** @return array<int,array<string,mixed>> */
    public static function recentLog(int $limit = 20): array
    {
        try {
            $eng = engine();
            createSchema($eng);
            $t = AryaDbEngine::quoteIdent($eng->driver, 'mail_log');
            $rows = $eng->pdo()->query("SELECT * FROM $t ORDER BY created_at DESC LIMIT " . max(1, min(100, $limit)))->fetchAll();
            return array_map(static fn(array $r) => [
                'id'        => (string) ($r['id'] ?? ''),
                'event'     => (string) ($r['event'] ?? ''),
                'to'        => self::maskEmail((string) ($r['to_address'] ?? '')),
                'subject'   => (string) ($r['subject'] ?? ''),
                'transport' => (string) ($r['transport'] ?? ''),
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
            $t = AryaDbEngine::quoteIdent($eng->driver, 'mail_log');
            $rows = $eng->pdo()->query("SELECT status, COUNT(*) AS n FROM $t GROUP BY status")->fetchAll();
            foreach ((array) $rows as $r) {
                $k = (string) ($r['status'] ?? '');
                if (isset($out[$k])) $out[$k] = (int) ($r['n'] ?? 0);
            }
        } catch (Throwable $e) { /* table not created yet */ }
        return $out;
    }

    // ── Sending ──────────────────────────────────────────────────

    /** @return array{ok:bool,status:string,message:string} */
    public static function send(string $to, string $subject, string $body, string $event = 'test'): array
    {
        $settings = self::settings();

        if (!isset(self::EVENTS[$event])) $event = 'test';

        if ($event !== 'test' && empty($settings['events'][$event])) {
            self::log(['to' => $to, 'subject' => $subject, 'event' => $event, 'transport' => $settings['transport'], 'status' => 'blocked', 'detail' => 'event_disabled']);
            return ['ok' => false, 'status' => 'blocked', 'message' => 'این رویداد در پنل ایمیل خاموش است.'];
        }

        if ($settings['transport'] === 'outbox') {
            self::log(['to' => $to, 'subject' => $subject, 'event' => $event, 'transport' => 'outbox', 'status' => 'queued', 'detail' => 'outbox']);
            return ['ok' => true, 'status' => 'queued', 'message' => 'در outbox ذخیره شد (روش ارسال واقعی انتخاب نشده است).'];
        }

        if (!self::enabled()) {
            self::log(['to' => $to, 'subject' => $subject, 'event' => $event, 'transport' => $settings['transport'], 'status' => 'blocked', 'detail' => 'disabled']);
            return ['ok' => false, 'status' => 'blocked', 'message' => 'ارسال ایمیل در پنل خاموش است.'];
        }

        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            self::log(['to' => $to, 'subject' => $subject, 'event' => $event, 'transport' => $settings['transport'], 'status' => 'failed', 'detail' => 'invalid_recipient']);
            return ['ok' => false, 'status' => 'failed', 'message' => 'نشانی گیرنده معتبر نیست.'];
        }

        $result = self::deliver($settings, $to, $subject, $body);
        $status = $result['ok'] ? 'sent' : 'failed';
        self::log([
            'to' => $to, 'subject' => $subject, 'event' => $event,
            'transport' => $settings['transport'], 'status' => $status,
            'detail' => mb_substr((string) $result['response'], 0, 300),
        ]);

        return [
            'ok' => $result['ok'],
            'status' => $status,
            'message' => $result['ok'] ? 'ایمیل ارسال شد.' : ('ارسال ناموفق: ' . $result['response']),
        ];
    }

    /** @return array{ok:bool,response:string} */
    private static function deliver(array $settings, string $to, string $subject, string $body): array
    {
        if (is_callable(self::$deliver)) {
            return call_user_func(self::$deliver, $settings, $to, $subject, $body);
        }
        try {
            if ($settings['transport'] === 'mail') {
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
            return self::smtpSend($settings, $to, $subject, $body);
        } catch (Throwable $e) {
            error_log('arya: email delivery failed — ' . $e->getMessage());
            return ['ok' => false, 'response' => mb_substr($e->getMessage(), 0, 180)];
        }
    }

    private static function fromHeader(array $settings): string
    {
        $addr = (string) $settings['from_address'];
        $name = (string) $settings['from_name'];
        if ($name === '') return $addr;
        return '=?UTF-8?B?' . base64_encode($name) . '?= <' . $addr . '>';
    }

    /**
     * Minimal SMTP client: EHLO → STARTTLS (optional) → AUTH LOGIN →
     * MAIL FROM → RCPT TO → DATA. No dependencies, 10s timeouts.
     * @return array{ok:bool,response:string}
     */
    private static function smtpSend(array $settings, string $to, string $subject, string $body): array
    {
        $host = (string) $settings['host'];
        $port = (int) $settings['port'];
        $secure = (string) $settings['encryption'];
        $user = (string) $settings['username'];
        $pass = (string) $settings['password'];

        if ($host === '') return ['ok' => false, 'response' => 'smtp_not_configured'];

        $remote = ($secure === 'ssl' ? 'ssl://' : '') . $host . ':' . $port;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
        $socket = @stream_socket_client($remote, $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $ctx);
        if (!$socket) {
            return ['ok' => false, 'response' => 'connect_failed: ' . mb_substr((string) $errstr, 0, 120)];
        }
        stream_set_timeout($socket, 10);

        $read = static function () use ($socket): string {
            $data = '';
            while (($line = fgets($socket, 515)) !== false) {
                $data .= $line;
                if (isset($line[3]) && $line[3] === ' ') break;
            }
            return $data;
        };
        $cmd = static function (string $command, array $expect = [250]) use ($socket, $read): array {
            fwrite($socket, $command . "\r\n");
            $response = trim($read());
            $code = (int) substr($response, 0, 3);
            return ['ok' => in_array($code, $expect, true), 'code' => $code, 'text' => $response];
        };
        $close = static function () use ($socket): void { @fclose($socket); };

        $banner = $read();
        if ((int) substr($banner, 0, 3) !== 220) {
            $close();
            return ['ok' => false, 'response' => 'banner: ' . mb_substr($banner, 0, 120)];
        }

        $hostname = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
        $hostname = preg_replace('/[^A-Za-z0-9.\-]/', '', $hostname) ?: 'localhost';

        $res = $cmd('EHLO ' . $hostname);
        if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'ehlo: ' . mb_substr($res['text'], 0, 150)]; }

        if ($secure === 'tls') {
            $res = $cmd('STARTTLS', [220]);
            if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'starttls: ' . mb_substr($res['text'], 0, 150)]; }
            if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                $close();
                return ['ok' => false, 'response' => 'tls_handshake_failed'];
            }
            $res = $cmd('EHLO ' . $hostname);
            if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'ehlo2: ' . mb_substr($res['text'], 0, 150)]; }
        }

        if ($user !== '') {
            $res = $cmd('AUTH LOGIN', [334]);
            if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'auth: ' . mb_substr($res['text'], 0, 150)]; }
            $res = $cmd(base64_encode($user), [334]);
            if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'auth_user: ' . mb_substr($res['text'], 0, 150)]; }
            $res = $cmd(base64_encode($pass), [235]);
            if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'auth_pass: ' . mb_substr($res['text'], 0, 150)]; }
        }

        $from = (string) $settings['from_address'];
        $res = $cmd('MAIL FROM:<' . $from . '>');
        if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'mail_from: ' . mb_substr($res['text'], 0, 150)]; }

        $res = $cmd('RCPT TO:<' . $to . '>', [250, 251]);
        if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'rcpt: ' . mb_substr($res['text'], 0, 150)]; }

        $res = $cmd('DATA', [354]);
        if (!$res['ok']) { $close(); return ['ok' => false, 'response' => 'data: ' . mb_substr($res['text'], 0, 150)]; }

        $headers = [
            'From: ' . self::fromHeader($settings),
            'To: <' . $to . '>',
            'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=',
            'Date: ' . gmdate('D, d M Y H:i:s') . ' +0000',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
        ];
        $payload = implode("\r\n", $headers) . "\r\n\r\n" . chunk_split(base64_encode($body), 76, "\r\n");
        $payload = str_replace("\r\n.", "\r\n..", $payload); // dot-stuffing

        fwrite($socket, $payload . "\r\n.\r\n");
        $res = ['ok' => false, 'text' => trim($read())];
        $res['ok'] = (int) substr($res['text'], 0, 3) === 250;
        $cmd('QUIT', [221]);
        $close();

        return ['ok' => $res['ok'], 'response' => $res['ok'] ? 'accepted' : ('data_end: ' . mb_substr($res['text'], 0, 150))];
    }
}
