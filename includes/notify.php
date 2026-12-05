<?php
/**
 * Arya Shop — outbound notifications (OTP, password reset, order e-mail).
 *
 * Transports (config: mail.transport / sms.transport):
 *   'mail'  — PHP mail() (requires a configured MTA on the host)
 *   'smtp'  — minimal SMTP client (STARTTLS + AUTH LOGIN)
 *   'file'  — writes to <storage>/outbox/*.jsonl (0600) for staging / manual delivery
 *   'none'  — disabled
 *
 * SEC-03: no transport ever returns the OTP or the reset token to the HTTP client.
 */
declare(strict_types=1);

final class Notifier
{
    /** @param array<string,mixed> $admin */
    public static function sendAdminOtp(array $admin, string $code, string $purpose): bool
    {
        $message = sprintf(
            "کد تایید ورود به پنل مدیریت آریا: %s\nاین کد تا %d دقیقه دیگر معتبر است.\nاگر شما این درخواست را نداده‌اید، رمز عبور خود را تغییر دهید.",
            $code,
            (int) ceil(((int) config('security.otp_ttl', 300)) / 60)
        );

        $phone = (string) ($admin['phone'] ?? '');
        $email = (string) ($admin['email'] ?? '');

        // The admin SMS panel is authoritative: it decides whether the message is
        // really sent, blocked by the budget, or queued in the outbox. The old
        // `sms.transport` config value only applies when the panel is absent.
        $fallback = [
            'admin_id' => $admin['id'] ?? '',
            'phone' => $phone,
            'email' => $email,
            'purpose' => $purpose,
            'code' => $code,
        ];
        if (class_exists('Sms')) {
            return self::deliverSms($phone, $message, 'otp_admin', $fallback);
        }

        return self::writeOutbox('admin_otp', $fallback);
    }

    /** @param array<string,mixed> $user */
    public static function sendPasswordReset(array $user, string $link, int $ttlMinutes): bool
    {
        $subject = 'بازیابی رمز عبور — فروشگاه آریا';
        $body = "برای تعیین رمز عبور جدید روی لینک زیر بزنید:\n\n" . $link . "\n\n"
            . "این لینک تا {$ttlMinutes} دقیقه معتبر است و فقط یک بار قابل استفاده است.\n"
            . "اگر شما این درخواست را نداده‌اید، این ایمیل را نادیده بگیرید.";

        $email = (string) ($user['email'] ?? '');
        if ($email === '') {
            return self::writeOutbox('password_reset', ['user_id' => $user['id'] ?? '', 'phone' => $user['phone'] ?? '', 'link' => $link]);
        }

        return self::sendMail($email, $subject, $body, $user);
    }

    /**
     * Order lifecycle e-mail (used once order notifications are enabled).
     * @param array<string,mixed> $user
     */
    public static function sendOrderUpdate(array $user, string $orderId, string $statusLabel): bool
    {
        $email = (string) ($user['email'] ?? '');
        if ($email === '') {
            return false;
        }
        return self::sendMail(
            $email,
            'به‌روزرسانی سفارش #' . substr($orderId, -6),
            "وضعیت سفارش شما: {$statusLabel}",
            $user
        );
    }

    /**
     * Support-ticket e-mail.
     * @param array<string,mixed> $user
     */
    public static function sendTicketUpdate(array $user, string $ticketId, string $statusLabel): bool
    {
        $email = (string) ($user['email'] ?? '');
        if ($email === '') {
            return false;
        }
        return self::sendMail(
            $email,
            'تیکت پشتیبانی #' . substr($ticketId, -6),
            "وضعیت تیکت شما: {$statusLabel}\nبرای مشاهدهٔ کامل گفتگو وارد حساب کاربری خود شوید.",
            $user
        );
    }

    // ── Transports ──────────────────────────────────────────────────────────

    /** @param array<string,mixed> $user */
    private static function sendMail(string $to, string $subject, string $body, array $user = []): bool
    {
        $transport = (string) config('mail.transport', 'file');
        $from = (string) config('mail.from', '');

        if ($transport === 'file' || $transport === 'none' || $from === '') {
            return self::writeOutbox('mail', ['to' => $to, 'subject' => $subject, 'body' => $body, 'user_id' => $user['id'] ?? '']);
        }

        try {
            if ($transport === 'smtp') {
                return self::smtpSend($to, $subject, $body, $from);
            }

            $headers = [
                'From: ' . $from,
                'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=UTF-8',
                'Content-Transfer-Encoding: 8bit',
            ];
            $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
            $ok = @mail($to, $encodedSubject, $body, implode("\r\n", $headers));
            if (!$ok) {
                log_error('mail_failed', ['transport' => 'mail']);
            }
            return (bool) $ok;
        } catch (Throwable $e) {
            log_error('mail_exception', ['message' => $e->getMessage()]);
            return false;
        }
    }

    private static function smtpSend(string $to, string $subject, string $body, string $from): bool
    {
        $host = (string) config('mail.host', '');
        $port = (int) config('mail.port', 587);
        $user = (string) config('mail.user', '');
        $pass = (string) config('mail.pass', '');
        $secure = (string) config('mail.secure', 'tls'); // tls | ssl | none

        if ($host === '') {
            log_error('smtp_not_configured');
            return false;
        }

        $remote = ($secure === 'ssl' ? 'ssl://' : '') . $host . ':' . $port;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
        $socket = @stream_socket_client($remote, $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $ctx);
        if (!$socket) {
            log_error('smtp_connect_failed', ['errno' => $errno, 'err' => $errstr]);
            return false;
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
        $cmd = static function (string $command, array $expect = [250]) use ($socket, $read): bool {
            fwrite($socket, $command . "\r\n");
            $response = $read();
            $code = (int) substr($response, 0, 3);
            return in_array($code, $expect, true);
        };

        $read(); // banner
        $hostname = parse_url((string) config('app.url', 'localhost'), PHP_URL_HOST) ?: 'localhost';
        if (!$cmd('EHLO ' . $hostname)) {
            fclose($socket);
            return false;
        }

        if ($secure === 'tls') {
            if (!$cmd('STARTTLS', [220])) {
                fclose($socket);
                return false;
            }
            if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                fclose($socket);
                return false;
            }
            $cmd('EHLO ' . $hostname);
        }

        if ($user !== '') {
            if (!$cmd('AUTH LOGIN', [334])) {
                fclose($socket);
                return false;
            }
            if (!$cmd(base64_encode($user), [334])) {
                fclose($socket);
                return false;
            }
            if (!$cmd(base64_encode($pass), [235])) {
                fclose($socket);
                return false;
            }
        }

        $headerLines = [
            'From: ' . $from,
            'To: ' . $to,
            'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: 8bit',
            'Date: ' . date('r'),
        ];

        $ok = $cmd('MAIL FROM:<' . $from . '>')
            && $cmd('RCPT TO:<' . $to . '>', [250, 251])
            && $cmd('DATA', [354]);

        if ($ok) {
            $payload = implode("\r\n", $headerLines) . "\r\n\r\n" . str_replace("\n.", "\n..", $body) . "\r\n.";
            $ok = $cmd($payload, [250]);
        }

        $cmd('QUIT', [221]);
        fclose($socket);
        return $ok;
    }

    /**
     * Secure outbox for environments without SMS/SMTP: written outside the web
     * root with 0600 so it can never be fetched over HTTP.
     *
     * @param array<string,mixed> $payload
     */
    /** Public wrapper so the SMS panel can queue into the same outbox. */
    public static function queueSms(array $payload): bool
    {
        return self::writeOutbox('sms', $payload);
    }

    /**
     * Hands an SMS to the SMS panel when it is enabled; otherwise keeps the
     * secure outbox behaviour so nothing is silently "sent".
     */
    public static function deliverSms(string $phone, string $text, string $event, array $fallback): bool
    {
        if (class_exists('Sms') && Sms::enabled()) {
            $result = Sms::send($phone, $text, $event);
            return (bool) ($result['ok'] ?? false);
        }
        return self::writeOutbox($event, $fallback);
    }

    private static function writeOutbox(string $type, array $payload): bool
    {
        $dir = config('storage', sys_get_temp_dir()) . '/outbox';
        if (!is_dir($dir) && !@mkdir($dir, 0700, true)) {
            log_error('outbox_mkdir_failed');
            return false;
        }
        $file = $dir . '/' . gmdate('Y-m-d') . '-' . $type . '.jsonl';
        $line = json_encode(['ts' => gmdate('c'), 'type' => $type] + $payload, JSON_UNESCAPED_UNICODE) . "\n";
        $ok = @file_put_contents($file, $line, FILE_APPEND | LOCK_EX) !== false;
        @chmod($file, 0600);
        return $ok;
    }
}
