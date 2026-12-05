<?php
/**
 * Arya Shop — one-time codes for admin login (SEC-03).
 *
 * The code is stored as an HMAC (never in clear), limited to 5 attempts,
 * expires after `security.otp_ttl` seconds and is delivered out of band.
 * It is NEVER returned in an HTTP response.
 */
declare(strict_types=1);

final class Otp
{
    public const MAX_ATTEMPTS = 5;

    /** @param array<string,mixed> $subject */
    public static function issue(string $subjectType, string $subjectId, string $purpose, array $subject = []): void
    {
        $ttl = (int) config('security.otp_ttl', 300);
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        Db::tx(function () use ($subjectType, $subjectId, $purpose, $code, $ttl): void {
            // Invalidate any previous challenge for this subject/purpose.
            Db::exec(
                'UPDATE otp_codes SET consumed_at = :now WHERE subject_type = :st AND subject_id = :sid AND purpose = :p AND consumed_at IS NULL',
                [':now' => Db::now(), ':st' => $subjectType, ':sid' => $subjectId, ':p' => $purpose]
            );

            Db::insert('otp_codes', [
                'id' => Db::id(),
                'subject_type' => $subjectType,
                'subject_id' => $subjectId,
                'purpose' => $purpose,
                'code_hash' => Security::hashToken($code, 'otp:' . $purpose),
                'attempts' => 0,
                'expires_at' => gmdate('Y-m-d H:i:s', time() + $ttl),
                'consumed_at' => null,
                'created_at' => Db::now(),
            ]);
        });

        if ($subjectType === 'admin') {
            Notifier::sendAdminOtp($subject, $code, $purpose);
        } else {
            // No other OTP flows are enabled today (customer login is password based).
            Notifier::sendAdminOtp($subject, $code, $purpose);
        }
    }

    public static function verify(string $subjectType, string $subjectId, string $purpose, string $code): bool
    {
        if (!preg_match('/^\d{6}$/', $code)) {
            return false;
        }

        $row = Db::one(
            'SELECT * FROM otp_codes
             WHERE subject_type = :st AND subject_id = :sid AND purpose = :p AND consumed_at IS NULL
             ORDER BY created_at DESC LIMIT 1',
            [':st' => $subjectType, ':sid' => $subjectId, ':p' => $purpose]
        );

        if ($row === null) {
            return false;
        }

        if (strtotime((string) $row['expires_at'] . ' UTC') < time()) {
            Db::exec('UPDATE otp_codes SET consumed_at = :now WHERE id = :id', [':now' => Db::now(), ':id' => $row['id']]);
            return false;
        }

        if ((int) $row['attempts'] >= self::MAX_ATTEMPTS) {
            Db::exec('UPDATE otp_codes SET consumed_at = :now WHERE id = :id', [':now' => Db::now(), ':id' => $row['id']]);
            return false;
        }

        $expected = Security::hashToken($code, 'otp:' . $purpose);
        if (!hash_equals((string) $row['code_hash'], $expected)) {
            Db::exec('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = :id', [':id' => $row['id']]);
            return false;
        }

        Db::exec(
            'UPDATE otp_codes SET consumed_at = :now WHERE id = :id',
            [':now' => Db::now(), ':id' => $row['id']]
        );
        return true;
    }

    /** @param array<string,mixed> $admin */
    public static function maskedTarget(array $admin): string
    {
        $phone = (string) ($admin['phone'] ?? '');
        if ($phone !== '') {
            return strlen($phone) > 6
                ? substr($phone, 0, 3) . str_repeat('*', strlen($phone) - 5) . substr($phone, -2)
                : '***';
        }
        $email = (string) ($admin['email'] ?? '');
        [$name, $domain] = array_pad(explode('@', $email, 2), 2, '');
        if ($name === '') {
            return '***';
        }
        return mb_substr($name, 0, 2) . str_repeat('*', max(1, mb_strlen($name) - 2)) . '@' . $domain;
    }
}
