<?php
/**
 * Self-contained tests for the e-mail panel (settings, guards, SMTP flow, log).
 * No MySQL and no network: the delivery seam is replaced by a closure.
 *
 *   php tests/php/mailer_test.php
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

$GLOBALS['__config'] = ['key' => base64_encode(str_repeat('m', 32)), 'app' => ['url' => 'https://shop.test']];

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
        self::$tables = ['email_settings' => [], 'email_log' => [], 'audit_log' => [], 'users' => []];
        self::$seq = 0;
    }

    public static function id(): string
    {
        self::$seq++;
        return str_pad((string) self::$seq, 26, 'e', STR_PAD_LEFT);
    }

    public static function now(): string
    {
        return $GLOBALS['__now'] ?? gmdate('Y-m-d H:i:s');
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
        return 0;
    }

    public static function one(string $sql, array $params = []): ?array
    {
        if (stripos($sql, 'email_settings') !== false) {
            return self::$tables['email_settings'][0] ?? null;
        }
        if (stripos($sql, 'FROM users') !== false) {
            return self::$tables['users'][0] ?? null;
        }
        $rows = self::all($sql, $params);
        return $rows[0] ?? null;
    }

    /** @return array<int,array<string,mixed>> */
    public static function all(string $sql, array $params = []): array
    {
        if (preg_match('/FROM email_log/i', $sql)) {
            if (preg_match('/GROUP BY status/i', $sql)) {
                $start = (string) ($params[':start'] ?? '');
                $grouped = [];
                foreach (self::$tables['email_log'] as $row) {
                    if ($row['created_at'] < $start) {
                        continue;
                    }
                    $status = (string) $row['status'];
                    $grouped[$status] ??= ['status' => $status, 'c' => 0];
                    $grouped[$status]['c']++;
                }
                return array_values($grouped);
            }
            return array_reverse(self::$tables['email_log']);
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

    public static function queueEmail(array $payload): bool
    {
        self::$queued[] = $payload;
        return true;
    }
}

require_once dirname(__DIR__, 2) . '/includes/security.php';
require_once dirname(__DIR__, 2) . '/includes/secret.php';
require_once dirname(__DIR__, 2) . '/includes/mailer.php';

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
    Mailer::flush();
    Mailer::$deliver = null;
    Notifier::$queued = [];
    Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'email' => 'admin@shop.test', 'role' => 'superadmin'];
    $GLOBALS['__now'] = gmdate('Y-m-d H:i:s');
}

function configure(array $overrides = []): array
{
    return Mailer::saveSettings(array_merge([
        'enabled' => true,
        'transport' => 'smtp',
        'host' => 'smtp.shop.test',
        'port' => 587,
        'encryption' => 'tls',
        'username' => 'shop@shop.test',
        'password' => 'smtp-secret-1234',
        'from_address' => 'shop@shop.test',
        'from_name' => 'آریا شاپ',
        'events' => array_fill_keys(array_keys(Mailer::EVENTS), true),
    ], $overrides), Auth::$admin);
}

// ── defaults & access ───────────────────────────────────────────────────────
boot();
Auth::$admin = null;
check('settings: customers cannot save', expect_error(static fn () => Mailer::saveSettings(['enabled' => true], null)) === [403, 'FORBIDDEN']);
check('settings: customers cannot test-send', expect_error(static fn () => Mailer::sendTest(['to' => 'x@y.z'], null)) === [403, 'FORBIDDEN']);

boot();
$defaults = Mailer::settings();
check('defaults: disabled, outbox transport', $defaults['enabled'] === false && $defaults['transport'] === 'outbox');
check('defaults: sending is off', Mailer::enabled() === false);
check('defaults: every event is on', count(array_filter($defaults['events'])) === count(Mailer::EVENTS));

// ── save settings ───────────────────────────────────────────────────────────
boot();
$saved = configure();
check('save: enabled + smtp kept', $saved['enabled'] === true && $saved['transport'] === 'smtp');
check('save: host/port encryption kept', $saved['host'] === 'smtp.shop.test' && $saved['port'] === 587 && $saved['encryption'] === 'tls');
check('save: password stored encrypted', $saved['passwordMode'] !== 'plain', $saved['passwordMode']);
check('save: password never returned in clear', !str_contains(json_encode($saved), 'smtp-secret-1234'));
check('save: password preview masked', str_contains($saved['passwordPreview'], '•'));
check('save: from address/name kept', $saved['fromAddress'] === 'shop@shop.test' && $saved['fromName'] === 'آریا شاپ');
check('save: audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'email_settings_saved')) === 1);

$row = Db::$tables['email_settings'][0];
check('storage: ciphertext is not the plaintext password', $row['password_enc'] !== 'smtp-secret-1234' && $row['password_enc'] !== base64_encode('smtp-secret-1234'));
check('storage: decrypts back to the password', Mailer::settings()['password'] === 'smtp-secret-1234');

check('save: unknown transport -> 422', expect_error(static fn () => configure(['transport' => 'pigeon'])) === [422, 'VALIDATION']);
check('save: unknown encryption -> 422', expect_error(static fn () => configure(['encryption' => 'rot13'])) === [422, 'VALIDATION']);
check('save: invalid from address -> 422', expect_error(static fn () => configure(['from_address' => 'not-an-email'])) === [422, 'VALIDATION']);

boot();
check('save: smtp without host -> 422', expect_error(static fn () => Mailer::saveSettings([
    'enabled' => 1, 'transport' => 'smtp', 'host' => '', 'from_address' => 'shop@shop.test',
], Auth::$admin)) === [422, 'VALIDATION']);
check('save: smtp without sender -> 422', expect_error(static fn () => Mailer::saveSettings([
    'enabled' => 1, 'transport' => 'smtp', 'host' => 'smtp.shop.test',
], Auth::$admin)) === [422, 'VALIDATION']);
check('save: port out of range -> 422', expect_error(static fn () => configure(['port' => 0])) === [422, 'VALIDATION']);

boot();
configure();
Mailer::saveSettings(['enabled' => true, 'transport' => 'smtp', 'host' => 'smtp.shop.test', 'from_address' => 'shop@shop.test', 'password' => ''], Auth::$admin);
check('save: empty password keeps the stored one', Mailer::settings()['password'] === 'smtp-secret-1234');

boot();
configure();
Mailer::saveSettings(['enabled' => true, 'transport' => 'smtp', 'host' => 'smtp.shop.test', 'from_address' => 'shop@shop.test', 'clear_password' => true], Auth::$admin);
check('save: clear_password drops the stored password', Mailer::settings()['password'] === '');

// ── sending ─────────────────────────────────────────────────────────────────
boot();
configure(['transport' => 'outbox']);
$queued = Mailer::send('user@shop.test', 'سلام', 'متن', 'password_reset');
check('outbox: queued, not sent', $queued['ok'] === true && $queued['status'] === 'queued');
check('outbox: written to the notifier outbox', count(Notifier::$queued) === 1);
check('outbox: logged as queued', Db::$tables['email_log'][0]['status'] === 'queued');

boot();
configure();
$calls = [];
Mailer::$deliver = function (array $settings, string $to, string $subject, string $body) use (&$calls) {
    $calls[] = [$settings, $to, $subject, $body];
    return ['ok' => true, 'response' => 'smtp_accepted 250'];
};
$sent = Mailer::send('user@shop.test', 'وضعیت سفارش', 'متن', 'order_status');
check('smtp: sent', $sent['ok'] === true && $sent['status'] === 'sent');
check('smtp: one delivery attempt', count($calls) === 1);
check('smtp: settings carry host/port/user', $calls[0][0]['host'] === 'smtp.shop.test' && $calls[0][0]['port'] === 587 && $calls[0][0]['username'] === 'shop@shop.test');
check('smtp: body passes through unchanged', $calls[0][3] === 'متن');
check('smtp: audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'email_sent')) === 1);
check('smtp: logged as sent', Db::$tables['email_log'][0]['status'] === 'sent');

Mailer::$deliver = static fn () => ['ok' => false, 'response' => 'auth_password: 535 bad credentials'];
$failed = Mailer::send('user@shop.test', 'تست', 'متن', 'ticket_reply');
check('provider error: failed', $failed['ok'] === false && $failed['status'] === 'failed');
check('provider error: reason recorded', str_contains((string) Db::$tables['email_log'][1]['response'], '535'));

boot();
configure(['events' => ['ticket_reply' => false] + array_fill_keys(array_keys(Mailer::EVENTS), true)]);
Mailer::$deliver = static fn () => ['ok' => true, 'response' => 'smtp_accepted'];
$blocked = Mailer::send('user@shop.test', 'x', 'y', 'ticket_reply');
check('event switch off: blocked, nothing delivered', $blocked['status'] === 'blocked');
check('event switch off: logged with reason', Db::$tables['email_log'][0]['response'] === 'event_disabled');
check('event switch is per event', Mailer::send('user@shop.test', 'x', 'y', 'order_status')['status'] === 'sent');

boot();
configure(['enabled' => false]);
Mailer::$deliver = static fn () => ['ok' => true, 'response' => 'smtp_accepted'];
check('panel off: blocked', Mailer::send('user@shop.test', 'x', 'y', 'order_status')['status'] === 'blocked');
check('panel off: enabled() is false', Mailer::enabled() === false);

boot();
configure();
$attempts = 0;
Mailer::$deliver = function () use (&$attempts) { $attempts++; return ['ok' => true, 'response' => 'ok']; };
check('bad recipient: failed without delivery', Mailer::send('nope', 'x', 'y', 'order_status')['status'] === 'failed');
check('bad recipient: no delivery attempt', $attempts === 0);

// ── masking, stats, log, test send ──────────────────────────────────────────
check('mask: keeps the first letter and the domain', Mailer::maskEmail('sara@shop.test') === 's***@shop.test');
check('mask: invalid input hidden', Mailer::maskEmail('broken') === '***');

boot();
configure();
Mailer::$deliver = static fn () => ['ok' => true, 'response' => 'smtp_accepted'];
Mailer::send('a@shop.test', 'x', 'y', 'order_status');
Mailer::send('b@shop.test', 'x', 'y', 'order_status');
Mailer::send('cara@shop.test', 'x', 'y', 'password_reset');

$stats = Mailer::stats();
check('stats: counted sent mail', $stats['counts']['sent'] === 3);
check('stats: transport reported', $stats['transport'] === 'smtp');
check('stats: from reported', $stats['from'] === 'shop@shop.test');

$log = Mailer::recentLog(10);
check('log: newest first', count($log['items']) === 3 && $log['items'][0]['id'] === Db::$tables['email_log'][2]['id']);
check('log: recipients masked', $log['items'][0]['recipient'] === 'c***@shop.test');
check('log: event label resolved', $log['items'][0]['eventLabel'] === 'بازیابی رمز عبور');

Auth::$admin = null;
check('log: customers cannot read it', expect_error(static fn () => Mailer::recentLog(10)) === [403, 'FORBIDDEN']);

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'email' => 'admin@shop.test', 'role' => 'superadmin'];
$test = Mailer::sendTest([], Auth::$admin);
check('test send: defaults to the admin address', $test['result']['ok'] === true);
check('test send: audited', count(array_filter(Db::$tables['audit_log'], static fn ($r) => $r['action'] === 'email_test_sent')) === 1);

boot();
configure(['events' => ['test' => false] + array_fill_keys(array_keys(Mailer::EVENTS), true)]);
Mailer::$deliver = static fn () => ['ok' => true, 'response' => 'smtp_accepted'];
check('test send: ignores the event switch', Mailer::sendTest(['to' => 'admin@shop.test'], Auth::$admin)['result']['status'] === 'sent');
check('test send: invalid address -> 422', expect_error(static fn () => Mailer::sendTest(['to' => 'nope'], Auth::$admin)) === [422, 'VALIDATION']);

echo PHP_EOL . "{$checks} checks, {$failures} failure(s)" . PHP_EOL;
exit($failures === 0 ? 0 : 1);
