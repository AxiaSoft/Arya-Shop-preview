<?php
/**
 * Self-contained tests for the shop settings service (identity, contact, legal).
 *
 *   php tests/php/settings_test.php
 */
declare(strict_types=1);

require_once dirname(__DIR__, 2) . '/includes/compat.php';

final class ApiError extends RuntimeException
{
    public int $status;
    public string $errorCode;

    public function __construct(string $msg, int $status = 400, string $errorCode = 'BAD_REQUEST')
    {
        parent::__construct($msg);
        $this->status = $status;
        $this->errorCode = $errorCode;
    }
}

function config(string $path, $default = null)
{
    return $default;
}

function json_error(string $msg, int $status = 400, string $code = 'BAD_REQUEST', array $extra = []): void
{
    throw new ApiError($msg, $status, $code);
}

function log_error(string $event, array $context = []): void
{
}

final class Db
{
    /** @var array<string,array<int,array<string,mixed>>> */
    public static array $tables = [];

    public static function reset(): void
    {
        self::$tables = ['site_settings' => [], 'audit_log' => []];
    }

    public static function id(): string
    {
        return str_repeat('s', 26);
    }

    public static function now(): string
    {
        return '2025-12-05 12:00:00';
    }

    public static function insert(string $table, array $row): void
    {
        self::$tables[$table][] = $row;
    }

    public static function update(string $table, string $id, array $data): void
    {
        foreach (self::$tables[$table] as $i => $row) {
            if ((string) ($row['id'] ?? '') === (string) $id) {
                self::$tables[$table][$i] = array_merge($row, $data);
            }
        }
    }

    public static function one(string $sql, array $params = []): ?array
    {
        if (stripos($sql, 'site_settings') !== false) {
            return self::$tables['site_settings'][0] ?? null;
        }
        return null;
    }

    public static function all(string $sql, array $params = []): array
    {
        return [];
    }

    public static function val(string $sql, array $params = [])
    {
        return 0;
    }

    public static function exec(string $sql, array $params = []): int
    {
        return 0;
    }

    public static function tx(callable $fn)
    {
        return $fn();
    }
}

final class Auth
{
    public static ?array $admin = null;

    public static function requireAdmin(array $roles = []): array
    {
        if (self::$admin === null) {
            throw new ApiError('دسترسی ندارید.', 403, 'FORBIDDEN');
        }
        return self::$admin;
    }

    public static function admin(): ?array
    {
        return self::$admin;
    }
}

require_once dirname(__DIR__, 2) . '/includes/security.php';
require_once dirname(__DIR__, 2) . '/includes/settings.php';

$failures = 0;
$checks = 0;

function check(string $label, bool $ok, string $detail = ''): void
{
    global $failures, $checks;
    $checks++;
    if (!$ok) {
        $failures++;
        echo "FAIL  {$label}" . ($detail !== '' ? "  ->  {$detail}" : '') . PHP_EOL;
    } else {
        echo "PASS  {$label}" . PHP_EOL;
    }
}

/** @return array{0:int,1:string} */
function expect_error(callable $fn): array
{
    try {
        $fn();
    } catch (ApiError $e) {
        return [$e->status, $e->errorCode];
    } catch (ValidationError $e) {
        return [422, 'VALIDATION'];
    }
    return [0, 'NO_ERROR'];
}

function boot(): void
{
    Db::reset();
    SiteSettings::flush();
    Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
}

function complete(): array
{
    return [
        'store_name' => 'آریا شاپ',
        'legal_name' => 'شرکت آریا تجارت پارس',
        'national_id' => '1234567890',
        'email' => 'info@arya.test',
        'phone' => '021-88776655',
        'address' => 'تهران، خیابان ولیعصر، پلاک ۱',
        'working_hours' => 'شنبه تا پنجشنبه ۹ تا ۱۸',
        'return_window_days' => 7,
        'instagram' => 'https://instagram.com/arya',
        'telegram' => 'https://t.me/arya',
        'whatsapp' => 'https://wa.me/989121234567',
        'enamad_url' => 'https://trustseal.enamad.ir/?id=1',
        'samandehi_url' => ''
    ];
}

// ── defaults ───────────────────────────────────────────────────────────────
boot();
$defaults = SiteSettings::settings();
check('defaults: everything empty', $defaults['legal_name'] === '' && $defaults['email'] === '' && $defaults['phone'] === '');
check('defaults: return window 7 days', $defaults['return_window_days'] === 7);
check('defaults: four legal fields missing', SiteSettings::missingFields() === ['legal_name', 'email', 'phone', 'address'], json_encode(SiteSettings::missingFields()));
check('defaults: public payload is empty strings', SiteSettings::presentPublic()['email'] === '');
check('defaults: not complete', SiteSettings::presentAdmin()['complete'] === false);

// ── access ─────────────────────────────────────────────────────────────────
boot();
Auth::$admin = null;
check('save: customers cannot change it', expect_error(static fn () => SiteSettings::save(complete(), null)) === [403, 'FORBIDDEN']);

// ── validation ─────────────────────────────────────────────────────────────
boot();
check('save: bad email -> 422', expect_error(static fn () => SiteSettings::save(['email' => 'nope'], Auth::$admin)) === [422, 'VALIDATION']);
check('save: bad phone -> 422', expect_error(static fn () => SiteSettings::save(['phone' => 'call me'], Auth::$admin)) === [422, 'VALIDATION']);
check('save: national id must be 10 digits -> 422', expect_error(static fn () => SiteSettings::save(['national_id' => '123'], Auth::$admin)) === [422, 'VALIDATION']);
check('save: social url must be a url -> 422', expect_error(static fn () => SiteSettings::save(['instagram' => 'instagram.com/arya'], Auth::$admin)) === [422, 'VALIDATION']);
check('save: enamad url must be a url -> 422', expect_error(static fn () => SiteSettings::save(['enamad_url' => 'trustseal'], Auth::$admin)) === [422, 'VALIDATION']);
check('save: return window out of range -> 422', expect_error(static fn () => SiteSettings::save(['return_window_days' => 400], Auth::$admin)) === [422, 'VALIDATION']);

// ── saving real data ───────────────────────────────────────────────────────
boot();
$saved = SiteSettings::save(complete(), Auth::$admin);
check('save: returns the public payload', $saved['legalName'] === 'شرکت آریا تجارت پارس');
check('save: complete flag cleared', $saved['complete'] === true && $saved['missing'] === []);
check('save: national id kept as digits', $saved['nationalId'] === '1234567890');
check('save: phone kept with formatting', $saved['phone'] === '021-88776655');
check('save: return window kept', $saved['returnWindowDays'] === 7);
check('save: socials kept', $saved['instagram'] === 'https://instagram.com/arya' && $saved['whatsapp'] === 'https://wa.me/989121234567');
check('save: audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'site_settings_saved')) === 1);
check('save: stored in one row', count(Db::$tables['site_settings']) === 1);

$public = SiteSettings::presentPublic();
check('public: storefront payload has no admin-only keys', !array_key_exists('missing', $public) && !array_key_exists('complete', $public) && !array_key_exists('needsSetup', $public));
check('public: email visible to storefront', $public['email'] === 'info@arya.test');

// ── updating one field leaves the rest alone ──────────────────────────────
$partial = SiteSettings::save(['phone' => '021-11112222'], Auth::$admin);
check('partial save: phone updated', $partial['phone'] === '021-11112222');
check('partial save: legal name untouched', $partial['legalName'] === 'شرکت آریا تجارت پارس');
check('partial save: address untouched', str_contains((string) $partial['address'], 'ولیعصر'));

// clearing a field makes it missing again
$cleared = SiteSettings::save(['address' => ''], Auth::$admin);
check('clearing address marks it missing again', in_array('address', $cleared['missing'], true) && $cleared['complete'] === false);

// digits are normalised for the national id
boot();
$arabic = SiteSettings::save(['national_id' => '123-456-7890'], Auth::$admin);
check('national id: separators stripped, not truncated', $arabic['nationalId'] === '1234567890', $arabic['nationalId']);

boot();
$persian = SiteSettings::save(['national_id' => '۱۲۳۴۵۶۷۸۹۰'], Auth::$admin);
check('national id: non-ASCII digits are dropped, not stored broken', $persian['nationalId'] === '', $persian['nationalId']);

// limits
boot();
$long = SiteSettings::save(['store_name' => str_repeat('ا', 300)], Auth::$admin);
check('store name: trimmed to 120 chars', mb_strlen($long['storeName']) === 120, (string) mb_strlen($long['storeName']));

echo PHP_EOL . "{$checks} checks, {$failures} failure(s)" . PHP_EOL;
exit($failures === 0 ? 0 : 1);
