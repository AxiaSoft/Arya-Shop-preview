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

require_once __DIR__ . '/mailer.php';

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

        return self::sendMail($email, $subject, $body, $user, 'password_reset');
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
            $user,
            'order_status'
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
            $user,
            'ticket_reply'
        );
    }

    // ── Transports ──────────────────────────────────────────────────────────

    /**
     * Hands an e-mail to the e-mail panel. The panel owns the SMTP account,
     * the per-event switches and the log; when it is absent the secure outbox
     * is still used so nothing is silently "sent".
     *
     * @param array<string,mixed> $user
     */
    private static function sendMail(string $to, string $subject, string $body, array $user = [], string $event = 'test'): bool
    {
        if (class_exists('Mailer')) {
            $result = Mailer::send($to, $subject, $body, $event);
            return (bool) ($result['ok'] ?? false);
        }

        return self::writeOutbox('mail', [
            'to' => $to,
            'subject' => $subject,
            'body' => $body,
            'user_id' => $user['id'] ?? '',
        ]);
    }

    /** Public wrapper so the e-mail panel can queue into the same outbox. */
    public static function queueEmail(array $payload): bool
    {
        return self::writeOutbox('mail', $payload);
    }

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

    /**
     * Secure outbox for environments without SMS/SMTP: written outside the web
     * root with 0600 so it can never be fetched over HTTP.
     *
     * @param array<string,mixed> $payload
     */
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
