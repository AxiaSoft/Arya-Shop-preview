<?php
/**
 * Self-contained tests for the SMS panel (settings, cost model, budget, log).
 * No MySQL and no network: the HTTP transport is replaced by a closure.
 *
 *   php tests/php/sms_test.php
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

$GLOBALS['__config'] = ['key' => base64_encode(str_repeat('k', 32))];

function config(string $path, $default = null)
{
    global $__config;
    return $__config[$path] ?? $default;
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
    private static int $seq = 0;

    public static function reset(): void
    {
        self::$tables = ['sms_settings' => [], 'sms_log' => [], 'audit_log' => [], 'outbox' => []];
        self::$seq = 0;
    }

    public static function id(): string
    {
        self::$seq++;
        return str_pad((string) self::$seq, 26, 's', STR_PAD_LEFT);
    }

    public static function now(): string
    {
        return $GLOBALS['__now'] ?? '2025-12-05 12:00:00';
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

    public static function exec(string $sql, array $params = []): int
    {
        return 0;
    }

    public static function tx(callable $fn)
    {
        return $fn();
    }

    public static function val(string $sql, array $params = [])
    {
        if (preg_match('/SUM\(cost\)/i', $sql)) {
            $start = (string) ($params[':start'] ?? '');
            $sum = 0;
            foreach (self::$tables['sms_log'] as $row) {
                if ($row['status'] === 'sent' && $row['created_at'] >= $start) {
                    $sum += (int) $row['cost'];
                }
            }
            return $sum;
        }
        return 0;
    }

    public static function one(string $sql, array $params = []): ?array
    {
        if (stripos($sql, 'sms_settings') !== false) {
            return self::$tables['sms_settings'][0] ?? null;
        }
        $rows = self::all($sql, $params);
        return $rows[0] ?? null;
    }

    /** @return array<int,array<string,mixed>> */
    public static function all(string $sql, array $params = []): array
    {
        if (preg_match('/FROM sms_log/i', $sql)) {
            if (preg_match('/GROUP BY status/i', $sql)) {
                $start = (string) ($params[':start'] ?? '');
                $grouped = [];
                foreach (self::$tables['sms_log'] as $row) {
                    if ($row['created_at'] < $start) {
                        continue;
                    }
                    $status = (string) $row['status'];
                    $grouped[$status] ??= ['status' => $status, 'c' => 0, 'total' => 0];
                    $grouped[$status]['c']++;
                    $grouped[$status]['total'] += (int) $row['cost'];
                }
                return array_values($grouped);
            }
            $rows = array_reverse(self::$tables['sms_log']);
            return $rows;
        }
        return [];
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

final class Notifier
{
    /** @var array<int,array<string,mixed>> */
    public static array $queued = [];

    public static function queueSms(array $payload): bool
    {
        self::$queued[] = $payload;
        return true;
    }
}

require_once dirname(__DIR__, 2) . '/includes/security.php';
require_once dirname(__DIR__, 2) . '/includes/sms.php';

// ── Harness ─────────────────────────────────────────────────────────────────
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
    Sms::flush();
    Sms::$http = null;
    Notifier::$queued = [];
    Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
    $GLOBALS['__now'] = gmdate('Y-m-d H:i:s');
}

/** Saves settings as the panel would. */
function configure(array $overrides = []): array
{
    return Sms::saveSettings(array_merge([
        'enabled' => true,
        'provider' => 'kavenegar',
        'api_key' => 'test-api-key-1234',
        'sender' => '10004346',
        'price_per_sms' => 200,
        'monthly_budget' => 100000,
        'chars_per_segment' => 70,
        'events' => array_fill_keys(array_keys(Sms::EVENTS), true),
    ], $overrides), Auth::$admin);
}

// ── defaults & access ───────────────────────────────────────────────────────
boot();
Auth::$admin = null;
$err = expect_error(static fn () => Sms::saveSettings(['enabled' => true], null));
check('settings: customers cannot save', $err === [403, 'FORBIDDEN'], json_encode($err));
$err = expect_error(static fn () => Sms::sendTest(['phone' => '09121234567'], null));
check('settings: customers cannot test-send', $err === [403, 'FORBIDDEN'], json_encode($err));

boot();
$defaults = Sms::settings();
check('defaults: disabled, outbox provider', $defaults['enabled'] === false && $defaults['provider'] === 'outbox');
check('defaults: sending is off', Sms::enabled() === false);
check('defaults: every event is on by default', count(array_filter($defaults['events'])) === count(Sms::EVENTS));

// ── cost model ──────────────────────────────────────────────────────────────
check('segments: empty text bills 0', Sms::segments('', 70) === 0);
check('segments: 70 chars = 1 part', Sms::segments(str_repeat('a', 70), 70) === 1);
check('segments: 71 chars = 2 parts', Sms::segments(str_repeat('a', 71), 70) === 2);
check('segments: counts multibyte characters', Sms::segments(str_repeat('پ', 71), 70) === 2);

// ── save settings ───────────────────────────────────────────────────────────
boot();
$saved = configure();
check('save: enabled + provider kept', $saved['enabled'] === true && $saved['provider'] === 'kavenegar');
check('save: key stored encrypted', $saved['keyMode'] !== 'plain', $saved['keyMode']);
check('save: key never returned in clear', !str_contains(json_encode($saved), 'test-api-key-1234'));
check('save: key preview masked', str_contains($saved['keyPreview'], '•'));
check('save: budget kept', $saved['monthlyBudget'] === 100000);
check('save: audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'sms_settings_saved')) === 1);

$row = Db::$tables['sms_settings'][0];
check('storage: ciphertext is not the plaintext key', $row['api_key_enc'] !== 'test-api-key-1234' && $row['api_key_enc'] !== base64_encode('test-api-key-1234'));
check('storage: decrypts back to the key', Sms::settings()['api_key'] === 'test-api-key-1234');

$err = expect_error(static fn () => configure(['provider' => 'bogus']));
check('save: unknown provider -> 422', $err === [422, 'VALIDATION'], json_encode($err));

boot();
$err = expect_error(static fn () => Sms::saveSettings(['enabled' => 1, 'provider' => 'smsir', 'sender' => '3000'], Auth::$admin));
check('save: smsir without a key -> 422', $err === [422, 'VALIDATION'], json_encode($err));

$err = expect_error(static fn () => Sms::saveSettings(['enabled' => 1, 'provider' => 'generic', 'api_key' => 'k', 'generic_url' => 'http://insecure.example'], Auth::$admin));
check('save: generic URL must be https -> 422', $err === [422, 'VALIDATION'], json_encode($err));

boot();
$err = expect_error(static fn () => Sms::saveSettings(['enabled' => 1, 'provider' => 'kavenegar', 'api_key' => 'k'], Auth::$admin));
check('save: kavenegar without a sender -> 422', $err === [422, 'VALIDATION'], json_encode($err));

// keeping the key when the field is left empty
boot();
configure();
$kept = Sms::saveSettings(['enabled' => true, 'provider' => 'kavenegar', 'sender' => '10004346', 'api_key' => ''], Auth::$admin);
check('save: empty api_key keeps the stored key', Sms::settings()['api_key'] === 'test-api-key-1234');

// ── sending ─────────────────────────────────────────────────────────────────
boot();
configure(['provider' => 'outbox']);
$result = Sms::send('09121234567', 'سلام', 'otp_admin');
check('outbox: queued, not charged', $result['ok'] === true && $result['status'] === 'queued' && $result['cost'] === 0);
check('outbox: written to the notifier outbox', count(Notifier::$queued) === 1);
check('outbox: logged', count(Db::$tables['sms_log']) === 1 && Db::$tables['sms_log'][0]['status'] === 'queued');

boot();
configure();
$calls = [];
Sms::$http = function (string $url, array $headers, string $body) use (&$calls) {
    $calls[] = [$url, $headers, $body];
    return ['ok' => true, 'response' => 'HTTP 200 {"return":{"status":200}}'];
};
$result = Sms::send('09121234567', 'کد تایید شما ۱۲۳۴۵۶ است', 'otp_admin');
check('kavenegar: sent', $result['ok'] === true && $result['status'] === 'sent');
check('kavenegar: one request', count($calls) === 1);
check('kavenegar: url carries the api key', str_contains($calls[0][0], 'test-api-key-1234'));
check('kavenegar: body carries the receptor', str_contains($calls[0][2], '09121234567'));
check('kavenegar: cost = segments × price', $result['cost'] === 200 && $result['segments'] === 1);
check('kavenegar: logged as sent with cost', Db::$tables['sms_log'][0]['status'] === 'sent' && (int) Db::$tables['sms_log'][0]['cost'] === 200);
check('kavenegar: audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'sms_sent')) === 1);

Sms::$http = static fn () => ['ok' => false, 'response' => 'HTTP 401 unauthorized'];
$failed = Sms::send('09121234567', 'تست', 'order_status');
check('provider error: failed and not charged', $failed['ok'] === false && $failed['cost'] === 0);
check('provider error: logged as failed', Db::$tables['sms_log'][1]['status'] === 'failed');

boot();
configure(['events' => ['otp_admin' => false] + array_fill_keys(array_keys(Sms::EVENTS), true)]);
Sms::$http = static fn () => ['ok' => true, 'response' => 'HTTP 200'];
$blocked = Sms::send('09121234567', 'کد', 'otp_admin');
check('event switch off: blocked, nothing sent', $blocked['status'] === 'blocked' && $blocked['cost'] === 0);
check('event switch off: logged as blocked', Db::$tables['sms_log'][0]['response'] === 'event_disabled');

$stillOn = Sms::send('09121234567', 'سفارش شما ارسال شد', 'order_status');
check('event switch is per event', $stillOn['status'] === 'sent');

// ── budget ──────────────────────────────────────────────────────────────────
boot();
configure(['monthly_budget' => 500, 'price_per_sms' => 200]);
Sms::$http = static fn () => ['ok' => true, 'response' => 'HTTP 200'];
$a = Sms::send('09121234567', 'یک', 'order_status');
$b = Sms::send('09121234567', 'دو', 'order_status');
check('budget: two messages fit (400 ≤ 500)', $a['ok'] && $b['ok']);
check('budget: month spend tracked', Sms::monthSpend() === 400);

$c = Sms::send('09121234567', 'سه', 'order_status');
check('budget: third message blocked (600 > 500)', $c['ok'] === false && $c['status'] === 'blocked');
check('budget: blocked message is not charged', Sms::monthSpend() === 400);
check('budget: block reason logged', str_contains((string) end(Db::$tables['sms_log'])['response'], 'monthly_budget'));
check('budget: block audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'sms_blocked_budget')) === 1);

boot();
configure(['monthly_budget' => 0, 'price_per_sms' => 200]);
Sms::$http = static fn () => ['ok' => true, 'response' => 'HTTP 200'];
for ($i = 0; $i < 10; $i++) {
    Sms::send('09121234567', 'پیام ' . $i, 'order_status');
}
check('budget: 0 means unlimited', Sms::monthSpend() === 2000);

// long message costs more
boot();
configure(['monthly_budget' => 100000, 'price_per_sms' => 100, 'chars_per_segment' => 70]);
Sms::$http = static fn () => ['ok' => true, 'response' => 'HTTP 200'];
$long = Sms::send('09121234567', str_repeat('ا', 150), 'ticket_reply');
check('long text: 3 segments cost 300', $long['segments'] === 3 && $long['cost'] === 300);

// disabled panel
boot();
configure(['enabled' => false]);
Sms::$http = static fn () => ['ok' => true, 'response' => 'HTTP 200'];
$off = Sms::send('09121234567', 'کد', 'otp_admin');
check('panel disabled: blocked without a request', $off['status'] === 'blocked');
check('panel disabled: reported by enabled()', Sms::enabled() === false);

// invalid phone
boot();
configure();
Sms::$http = static fn () => ['ok' => true, 'response' => 'HTTP 200'];
$bad = Sms::send('12345', 'کد', 'otp_admin');
check('invalid phone: failed, not charged', $bad['status'] === 'failed' && $bad['cost'] === 0);

// ── masking, stats, log, test send ──────────────────────────────────────────
check('mask: phone keeps the first 4 and last 2 digits', Sms::maskPhone('09121234567') === '0912*****67');
check('mask: short input is hidden', Sms::maskPhone('123') === '***');
check('mask: key preview hides the middle', Sms::maskKey('abcdefghijklmnop') === 'abcd••••••mnop');

boot();
configure(['monthly_budget' => 100000, 'price_per_sms' => 150]);
Sms::$http = static fn () => ['ok' => true, 'response' => 'HTTP 200'];
Sms::send('09121111111', 'یک', 'order_status');
Sms::send('09122222222', 'دو', 'order_status');
Sms::send('09123333333', 'سه', 'otp_admin');

$stats = Sms::stats();
check('stats: counted sent messages', $stats['counts']['sent'] === 3);
check('stats: spent matches cost', $stats['spent'] === 450);
check('stats: remaining budget', $stats['remaining'] === 100000 - 450);
check('stats: percentage used', $stats['usedPercent'] === 0);

$log = Sms::recentLog(10);
check('log: newest first', count($log['items']) === 3 && $log['items'][0]['id'] === Db::$tables['sms_log'][2]['id']);
check('log: phones are masked', $log['items'][0]['phone'] === Sms::maskPhone('09123333333'));
check('log: event label resolved', $log['items'][0]['eventLabel'] === 'کد ورود مدیر');

Auth::$admin = null;
$err = expect_error(static fn () => Sms::recentLog(10));
check('log: customers cannot read it', $err === [403, 'FORBIDDEN'], json_encode($err));

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
Sms::saveSettings([
    'enabled' => true, 'provider' => 'kavenegar', 'sender' => '10004346',
    'price_per_sms' => 150, 'monthly_budget' => 100000,
    'events' => ['test' => false] + array_fill_keys(array_keys(Sms::EVENTS), true),
], Auth::$admin);
$test = Sms::sendTest(['phone' => '09129999999'], Auth::$admin);
check('test send: delivered', $test['result']['ok'] === true && $test['result']['status'] === 'sent');
check('test send: ignores the event switch', $test['result']['status'] === 'sent');
check('test send: audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'sms_test_sent')) === 1);

$err = expect_error(static fn () => Sms::sendTest(['phone' => 'not-a-phone'], Auth::$admin));
check('test send: invalid phone -> 422', $err === [422, 'VALIDATION'], json_encode($err));

echo PHP_EOL . "{$checks} checks, {$failures} failure(s)" . PHP_EOL;
exit($failures === 0 ? 0 : 1);
