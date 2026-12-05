<?php
/**
 * Arya Shop — security primitives.
 *
 * Covers: password hashing, opaque tokens, CSRF, rate limiting,
 * input validation, client-IP resolution and the audit trail.
 */
declare(strict_types=1);

require_once __DIR__ . '/compat.php';

final class ValidationError extends RuntimeException
{
    public string $field;

    public function __construct(string $field, string $message)
    {
        parent::__construct($message);
        $this->field = $field;
    }
}

final class Security
{
    // ── Passwords ────────────────────────────────────────────────────────────

    /** True when the PHP build supports Argon2id (preferred). */
    public static function hasArgon(): bool
    {
        return defined('PASSWORD_ARGON2ID');
    }

    public static function hashPassword(string $plain): string
    {
        // NOTE: comparing against an undefined constant is a fatal error in PHP 8,
        // so the constant is only referenced inside the branch that defines it.
        if (self::hasArgon()) {
            $hash = password_hash($plain, PASSWORD_ARGON2ID, ['memory_cost' => 65536, 'time_cost' => 4, 'threads' => 2]);
        } else {
            $hash = password_hash($plain, PASSWORD_BCRYPT, ['cost' => 12]);
        }

        if (!is_string($hash) || $hash === '') {
            throw new RuntimeException('password_hash failed');
        }
        return $hash;
    }

    public static function verifyPassword(string $plain, string $hash): bool
    {
        if ($hash === '') {
            return false;
        }
        // Reject legacy Base64 "hashes" from the previous implementation outright.
        if (strlen($hash) < 40) {
            return false;
        }
        return password_verify($plain, $hash);
    }

    public static function needsRehash(string $hash): bool
    {
        if (self::hasArgon()) {
            return password_needs_rehash($hash, PASSWORD_ARGON2ID, ['memory_cost' => 65536, 'time_cost' => 4, 'threads' => 2]);
        }
        return password_needs_rehash($hash, PASSWORD_BCRYPT, ['cost' => 12]);
    }

    /**
     * Password policy: >= 8 chars, at least one letter and one digit.
     * (Keeps the existing UX contract, enforced server-side.)
     */
    public static function assertPasswordPolicy(string $plain, string $field = 'password'): void
    {
        if (mb_strlen($plain) < 8) {
            throw new ValidationError($field, 'رمز عبور باید حداقل ۸ کاراکتر باشد.');
        }
        if (mb_strlen($plain) > 200) {
            throw new ValidationError($field, 'رمز عبور طولانی‌تر از حد مجاز است.');
        }
        if (!preg_match('/\p{L}/u', $plain) || !preg_match('/\d/', $plain)) {
            throw new ValidationError($field, 'رمز عبور باید شامل حرف و عدد باشد.');
        }
        $common = ['12345678', 'password', 'qwerty12', 'admin123', '11111111'];
        if (in_array(mb_strtolower($plain), $common, true)) {
            throw new ValidationError($field, 'این رمز عبور بیش از حد ساده است.');
        }
    }

    // ── Tokens ───────────────────────────────────────────────────────────────

    public static function randomToken(int $bytes = 32): string
    {
        return rtrim(strtr(base64_encode(random_bytes($bytes)), '+/', '-_'), '=');
    }

    /** Keyed hash used to store reset tokens / OTPs at rest. */
    public static function hashToken(string $token, string $purpose = ''): string
    {
        return hash_hmac('sha256', $purpose . '|' . $token, (string) config('key'));
    }

    // ── Session & CSRF ───────────────────────────────────────────────────────

    public static function csrfToken(): string
    {
        if (empty($_SESSION['_csrf']) || !is_string($_SESSION['_csrf'])) {
            $_SESSION['_csrf'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['_csrf'];
    }

    /**
     * Every state-changing request must present the session CSRF token.
     * Also verifies Origin/Referer against the configured app URL (defence in depth).
     */
    public static function requireCsrf(): void
    {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }

        $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['_csrf'] ?? '');
        $expected = $_SESSION['_csrf'] ?? '';
        if (!is_string($sent) || !is_string($expected) || $expected === '' || !hash_equals($expected, $sent)) {
            json_error('درخواست نامعتبر است (توکن امنیتی). صفحه را دوباره بارگذاری کنید.', 419, 'CSRF_INVALID');
        }

        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $appUrl = (string) config('app.url', '');
        if ($origin !== '' && $appUrl !== '') {
            $allowed = parse_url($appUrl, PHP_URL_HOST);
            $actual = parse_url($origin, PHP_URL_HOST);
            if (!$allowed || !$actual || strcasecmp((string) $allowed, (string) $actual) !== 0) {
                json_error('منشأ درخواست مجاز نیست.', 403, 'ORIGIN_REJECTED');
            }
        }
    }

    public static function regenerateSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
        unset($_SESSION['_csrf']);
        self::csrfToken();
    }

    // ── Client IP ────────────────────────────────────────────────────────────

    public static function clientIp(): string
    {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
        $trusted = (array) config('security.trusted_proxies', []);
        if ($trusted !== [] && in_array($ip, $trusted, true)) {
            $forwarded = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
            if ($forwarded !== '') {
                $candidate = trim(explode(',', $forwarded)[0]);
                if (filter_var($candidate, FILTER_VALIDATE_IP)) {
                    return $candidate;
                }
            }
        }
        return (string) $ip;
    }

    // ── Audit trail ──────────────────────────────────────────────────────────

    /**
     * @param array<string,mixed> $meta
     */
    public static function audit(string $action, string $targetType = '', string $targetId = '', array $meta = []): void
    {
        $actorType = 'guest';
        $actorId = '';
        if (!empty($_SESSION['admin_id'])) {
            $actorType = 'admin';
            $actorId = (string) $_SESSION['admin_id'];
        } elseif (!empty($_SESSION['user_id'])) {
            $actorType = 'user';
            $actorId = (string) $_SESSION['user_id'];
        }

        try {
            Db::insert('audit_log', [
                'id' => Db::id(),
                'actor_type' => $actorType,
                'actor_id' => $actorId,
                'action' => $action,
                'target_type' => $targetType,
                'target_id' => $targetId,
                'ip' => substr(self::clientIp(), 0, 45),
                'meta' => $meta === [] ? null : json_encode($meta, JSON_UNESCAPED_UNICODE),
                'created_at' => Db::now(),
            ]);
        } catch (Throwable $e) {
            log_error('audit_failed', ['message' => $e->getMessage(), 'action' => $action]);
        }
    }
}

/**
 * Fixed-window rate limiter backed by MySQL (works across PHP workers).
 */
final class RateLimit
{
    /**
     * @return bool true when the request is allowed
     */
    public static function attempt(string $bucket, int $max, int $windowSeconds): bool
    {
        $bucket = substr($bucket, 0, 190);
        $now = time();

        try {
            // NOTE: $windowSeconds MUST be captured — without it the expiry check
            // below compares against null and resets the window on every request,
            // which silently disables the limiter (found by tickets_test.php).
            return Db::tx(function () use ($bucket, $max, $now, $windowSeconds): bool {
                $row = Db::one('SELECT hits, window_start FROM rate_limits WHERE bucket = :b FOR UPDATE', [':b' => $bucket]);

                if ($row === null) {
                    Db::exec(
                        'INSERT INTO rate_limits (bucket, hits, window_start) VALUES (:b, 1, :t)',
                        [':b' => $bucket, ':t' => gmdate('Y-m-d H:i:s', $now)]
                    );
                    return true;
                }

                $start = strtotime((string) $row['window_start'] . ' UTC');
                $hits = (int) $row['hits'];

                if ($start === false || $start <= $now - $windowSeconds) {
                    Db::exec(
                        'UPDATE rate_limits SET hits = 1, window_start = :t WHERE bucket = :b',
                        [':b' => $bucket, ':t' => gmdate('Y-m-d H:i:s', $now)]
                    );
                    return true;
                }

                if ($hits >= $max) {
                    return false;
                }

                Db::exec('UPDATE rate_limits SET hits = hits + 1 WHERE bucket = :b', [':b' => $bucket]);
                return true;
            });
        } catch (Throwable $e) {
            // Fail closed for security-sensitive buckets.
            log_error('rate_limit_failed', ['message' => $e->getMessage()]);
            return false;
        }
    }

    public static function clear(string $bucket): void
    {
        try {
            Db::exec('DELETE FROM rate_limits WHERE bucket = :b', [':b' => substr($bucket, 0, 190)]);
        } catch (Throwable $e) {
            // ignore
        }
    }

    public static function guard(string $action, string $identifier, int $max, int $window, string $message = 'تعداد تلاش‌ها بیش از حد مجاز است. لطفاً بعداً تلاش کنید.'): void
    {
        $ip = Security::clientIp();
        $byIp = RateLimit::attempt('ip:' . $action . ':' . $ip, $max * 3, $window);
        $byId = RateLimit::attempt('id:' . $action . ':' . mb_strtolower(substr($identifier, 0, 120)), $max, $window);

        if (!$byIp || !$byId) {
            Security::audit('rate_limited', 'action', $action);
            json_error($message, 429, 'RATE_LIMITED');
        }
    }
}

/**
 * Server-side input validation (never trust the client).
 */

/**
 * Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII digits.
 * Persian keyboards frequently produce these even in numeric fields.
 */
function arya_normalize_digits(string $value): string
{
    static $map = null;
    if ($map === null) {
        $map = [];
        $fa = '۰۱۲۳۴۵۶۷۸۹';
        $ar = '٠١٢٣٤٥٦٧٨٩';
        for ($i = 0; $i < 10; $i++) {
            $map[mb_substr($fa, $i, 1)] = (string) $i;
            $map[mb_substr($ar, $i, 1)] = (string) $i;
        }
    }
    return strtr($value, $map);
}

final class V
{
    /** @param array<string,mixed> $src */
    public static function str(array $src, string $key, int $min = 0, int $max = 255, string $label = ''): string
    {
        $value = $src[$key] ?? '';
        if (!is_string($value) && !is_numeric($value)) {
            throw new ValidationError($key, ($label ?: $key) . ' نامعتبر است.');
        }
        $value = trim((string) $value);
        $len = mb_strlen($value);
        if ($len < $min) {
            throw new ValidationError($key, ($label ?: $key) . ' الزامی است.');
        }
        if ($len > $max) {
            throw new ValidationError($key, ($label ?: $key) . ' طولانی‌تر از حد مجاز است.');
        }
        return $value;
    }

    /** @param array<string,mixed> $src */
    public static function optionalStr(array $src, string $key, int $max = 255): ?string
    {
        if (!array_key_exists($key, $src) || $src[$key] === null || $src[$key] === '') {
            return null;
        }
        return self::str($src, $key, 1, $max);
    }

    /** @param array<string,mixed> $src */
    public static function email(array $src, string $key = 'email'): string
    {
        $value = mb_strtolower(self::str($src, $key, 5, 190, 'ایمیل'));
        if (!filter_var($value, FILTER_VALIDATE_EMAIL)) {
            throw new ValidationError($key, 'ایمیل نامعتبر است.');
        }
        return $value;
    }

    /** Iranian mobile number, normalised to 09xxxxxxxxx. */
    public static function phone(array $src, string $key = 'phone'): string
    {
        $value = self::str($src, $key, 5, 30, 'شماره موبایل');
        $digits = preg_replace('/\D+/', '', arya_normalize_digits($value)) ?? '';
        if (strpos($digits, '0098') === 0) {
            $digits = '0' . substr($digits, 4);
        } elseif (strpos($digits, '98') === 0 && strlen($digits) === 12) {
            $digits = '0' . substr($digits, 2);
        }
        if (!preg_match('/^09\d{9}$/', $digits)) {
            throw new ValidationError($key, 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.');
        }
        return $digits;
    }

    /** @param array<string,mixed> $src */
    public static function int(array $src, string $key, int $min = 0, int $max = PHP_INT_MAX, string $label = ''): int
    {
        $raw = $src[$key] ?? null;
        if (is_string($raw)) {
            $raw = str_replace([',', ' ', '٬', '\x{066C}'], '', arya_normalize_digits($raw));
        }
        if (!is_numeric($raw)) {
            throw new ValidationError($key, ($label ?: $key) . ' باید عدد باشد.');
        }
        $value = (int) $raw;
        if ($value < $min || $value > $max) {
            throw new ValidationError($key, ($label ?: $key) . ' خارج از محدوده مجاز است.');
        }
        return $value;
    }

    /** @param array<string,mixed> $src */
    public static function bool(array $src, string $key): bool
    {
        $value = $src[$key] ?? false;
        return in_array($value, [true, 1, '1', 'true', 'on', 'yes'], true);
    }

    public static function slug(string $text): bool
    {
        return (bool) preg_match('/^[a-z0-9\x{0600}-\x{06FF}]+(?:-[a-z0-9\x{0600}-\x{06FF}]+)*$/u', $text);
    }
}
