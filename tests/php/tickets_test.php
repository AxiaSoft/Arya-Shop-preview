<?php
/**
 * Self-contained tests for the support-ticket service (no MySQL required).
 *
 *   php tests/php/tickets_test.php
 *
 * Db / Auth / RateLimit / Security / Notifier are replaced with in-memory
 * doubles; the real `V` validator and `Tickets` class are exercised as-is.
 */
declare(strict_types=1);

require_once dirname(__DIR__, 2) . '/includes/compat.php';

// ── Environment stubs ───────────────────────────────────────────────────────
final class ApiError extends RuntimeException
{
    public int $status;
    public string $errorCode;
    /** @param array<string,mixed> $extra */
    public function __construct(string $msg, int $status = 400, string $errorCode = 'BAD_REQUEST', public array $extra = [])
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
    throw new ApiError($msg, $status, $code, $extra);
}

function log_error(string $event, array $context = []): void
{
}

/** Tiny in-memory stand-in for the PDO wrapper. */
final class Db
{
    /** @var array<string,array<int,array<string,mixed>>> */
    public static array $tables = ['tickets' => [], 'ticket_messages' => [], 'users' => []];
    private static int $seq = 0;

    public static function reset(): void
    {
        self::$tables = ['tickets' => [], 'ticket_messages' => [], 'users' => [], 'audit_log' => [], 'rate_limits' => [], 'outbox' => []];
        self::$seq = 0;
    }

    public static function id(): string
    {
        self::$seq++;
        return str_pad((string) self::$seq, 26, 'x', STR_PAD_LEFT);
    }

    public static function now(): string
    {
        return '2025-12-05 10:00:00';
    }

    public static function insert(string $table, array $row): void
    {
        self::$tables[$table][] = $row;
    }

    public static function update(string $table, string $id, array $data): void
    {
        foreach (self::$tables[$table] ?? [] as $i => $row) {
            if (($row['id'] ?? null) === $id) {
                self::$tables[$table][$i] = array_merge($row, $data);
            }
        }
    }

    public static function exec(string $sql, array $params = []): int
    {
        if (preg_match('/INSERT INTO rate_limits/i', $sql)) {
            self::$tables['rate_limits'][] = [
                'bucket' => $params[':b'],
                'hits' => 1,
                'window_start' => $params[':t'],
            ];
            return 1;
        }
        if (preg_match('/UPDATE rate_limits SET hits = 1/i', $sql)) {
            foreach (self::$tables['rate_limits'] as $i => $row) {
                if ($row['bucket'] === $params[':b']) {
                    self::$tables['rate_limits'][$i]['hits'] = 1;
                    self::$tables['rate_limits'][$i]['window_start'] = $params[':t'];
                }
            }
            return 1;
        }
        if (preg_match('/UPDATE rate_limits SET hits = hits \+ 1/i', $sql)) {
            foreach (self::$tables['rate_limits'] as $i => $row) {
                if ($row['bucket'] === $params[':b']) {
                    self::$tables['rate_limits'][$i]['hits'] = (int) $row['hits'] + 1;
                }
            }
            return 1;
        }
        if (preg_match('/DELETE FROM rate_limits/i', $sql)) {
            self::$tables['rate_limits'] = array_values(array_filter(
                self::$tables['rate_limits'],
                static fn (array $r): bool => $r['bucket'] !== $params[':b']
            ));
            return 1;
        }
        return 0;
    }

    public static function tx(callable $fn)
    {
        return $fn();
    }

    /** @param array<string,mixed> $params */
    public static function one(string $sql, array $params = []): ?array
    {
        $rows = self::all($sql, $params);
        return $rows[0] ?? null;
    }

    /**
     * Understands only the handful of query shapes used by Tickets.
     * @param array<string,mixed> $params
     * @return array<int,array<string,mixed>>
     */
    public static function all(string $sql, array $params = []): array
    {
        if (preg_match('/FROM\s+(\w+)\s+WHERE\s+id\s*=\s*:id/i', $sql, $m)) {
            foreach (self::$tables[$m[1]] ?? [] as $row) {
                if (($row['id'] ?? null) === ($params[':id'] ?? null)) {
                    return [$row];
                }
            }
            return [];
        }

        if (preg_match('/FROM\s+rate_limits\s+WHERE\s+bucket\s*=\s*:b/i', $sql)) {
            foreach (self::$tables['rate_limits'] ?? [] as $row) {
                if ($row['bucket'] === $params[':b']) {
                    return [$row];
                }
            }
            return [];
        }

        if (preg_match('/FROM\s+ticket_messages\s+WHERE\s+ticket_id\s+IN\s*\(/i', $sql)) {
            $wanted = array_map('strval', array_values($params));
            $rows = array_values(array_filter(
                self::$tables['ticket_messages'],
                static fn (array $r): bool => in_array((string) ($r['ticket_id'] ?? ''), $wanted, true)
            ));
            usort($rows, static fn (array $a, array $b): int => [$a['created_at'], $a['id']] <=> [$b['created_at'], $b['id']]);
            return $rows;
        }

        if (preg_match('/FROM\s+ticket_messages\s+WHERE\s+ticket_id\s*=\s*:id/i', $sql)) {
            $rows = array_values(array_filter(
                self::$tables['ticket_messages'],
                static fn (array $r): bool => ($r['ticket_id'] ?? '') === ($params[':id'] ?? '')
            ));
            usort($rows, static fn (array $a, array $b): int => [$a['created_at'], $a['id']] <=> [$b['created_at'], $b['id']]);
            return $rows;
        }

        if (preg_match('/FROM\s+tickets\s+WHERE\s+user_id\s*=\s*:uid/i', $sql)) {
            return array_values(array_filter(
                self::$tables['tickets'],
                static fn (array $r): bool => ($r['user_id'] ?? '') === ($params[':uid'] ?? '')
            ));
        }

        if (preg_match('/FROM\s+tickets\s+WHERE\s+1\s*=\s*1/i', $sql)) {
            $rows = self::$tables['tickets'];
            if (isset($params[':status'])) {
                $rows = array_filter($rows, static fn (array $r): bool => ($r['status'] ?? '') === $params[':status']);
            }
            if (isset($params[':priority'])) {
                $rows = array_filter($rows, static fn (array $r): bool => ($r['priority'] ?? '') === $params[':priority']);
            }
            $rows = array_values($rows);
            usort($rows, static function (array $a, array $b): int {
                $rank = static fn (array $r): int => ($r['priority'] === 'urgent' && $r['status'] !== 'closed') ? 0 : 1;
                return [$rank($a), $b['created_at']] <=> [$rank($b), $a['created_at']];
            });
            return $rows;
        }

        return [];
    }
}

final class Auth
{
    /** @var array<string,mixed>|null */
    public static ?array $user = null;
    /** @var array<string,mixed>|null */
    public static ?array $admin = null;

    /** @return array<string,mixed> */
    public static function requireUser(): array
    {
        if (self::$user === null) {
            throw new ApiError('ابتدا وارد شوید.', 401, 'AUTH_REQUIRED');
        }
        return self::$user;
    }

    public static function admin(): ?array
    {
        return self::$admin;
    }

    public static function requireAdmin(): array
    {
        if (self::$admin === null) {
            throw new ApiError('دسترسی ندارید.', 403, 'FORBIDDEN');
        }
        return self::$admin;
    }
}

final class Notifier
{
    /** @var array<int,array{0:string,1:string,2:string}> */
    public static array $sent = [];

    public static function sendTicketUpdate(array $user, string $ticketId, string $statusLabel): bool
    {
        self::$sent[] = [(string) ($user['id'] ?? ''), $ticketId, $statusLabel];
        return true;
    }
}

require_once dirname(__DIR__, 2) . '/includes/security.php';
require_once dirname(__DIR__, 2) . '/includes/tickets.php';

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

/** @return array{0:int,1:string} status + code, mimicking api.php's handle() */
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
    Notifier::$sent = [];
    $_SERVER['REMOTE_ADDR'] = '198.51.100.7';
    Db::insert('users', ['id' => 'u1', 'name' => 'کاربر یک', 'email' => 'u1@example.com', 'phone' => '09120000001']);
    Db::insert('users', ['id' => 'u2', 'name' => 'کاربر دو', 'email' => 'u2@example.com', 'phone' => '09120000002']);
    Auth::$user = ['id' => 'u1', 'name' => 'کاربر یک', 'phone' => '09120000001', 'email' => 'u1@example.com'];
    Auth::$admin = null;
}

// ── create ──────────────────────────────────────────────────────────────────
boot();
$out = Tickets::create(['subject' => 'سفارش نرسیده', 'message' => 'سلام، سفارش من نرسیده است.', 'priority' => 'urgent']);
$ticket = $out['ticket'] ?? [];
check('create: returns a ticket id', ($ticket['id'] ?? '') !== '');
check('create: status is open', ($ticket['status'] ?? '') === 'open');
check('create: statusLabel localised', ($ticket['statusLabel'] ?? '') === 'باز');
check('create: priority kept', ($ticket['priority'] ?? '') === 'urgent');
check('create: first message stored', count($ticket['messages'] ?? []) === 1 && $ticket['messages'][0]['from'] === 'user');
check('create: row scoped to the owner', ($ticket['user_phone'] ?? '') === '09120000001');
$audits = array_values(array_filter(Db::$tables['audit_log'], static fn (array $r): bool => $r['action'] === 'ticket_created'));
check('create: audit logged', count($audits) === 1 && $audits[0]['target_id'] === $ticket['id']);
check('create: owner notified', count(Notifier::$sent) === 1 && Notifier::$sent[0][0] === 'u1');

$err = expect_error(static fn () => Tickets::create(['subject' => 'اب', 'message' => 'خیلی کوتاه']));
check('create: rejects short subject (422)', $err === [422, 'VALIDATION'], json_encode($err));

$err = expect_error(static fn () => Tickets::create(['subject' => 'موضوع معتبر', 'message' => '']));
check('create: rejects empty message (422)', $err === [422, 'VALIDATION'], json_encode($err));

// 3 attempts are already spent (one success + two rejected payloads all count).
for ($i = 0; $i < 2; $i++) {
    Tickets::create(['subject' => 'تیکت شماره ' . $i, 'message' => 'متن پیام تیکت شماره ' . $i]);
}
$err = expect_error(static fn () => Tickets::create(['subject' => 'تیکت ششم', 'message' => 'بیش از سقف مجاز']));
check('create: rate limited on the 6th attempt/hour', $err === [429, 'RATE_LIMITED'], json_encode($err));

// ── mine / get ──────────────────────────────────────────────────────────────
boot();
$a = Tickets::create(['subject' => 'تیکت کاربر یک', 'message' => 'متن اول'])['ticket'];
Auth::$user = ['id' => 'u2', 'name' => 'کاربر دو', 'phone' => '09120000002'];
$b = Tickets::create(['subject' => 'تیکت کاربر دو', 'message' => 'متن دوم'])['ticket'];

$mine = Tickets::mine()['tickets'];
check('mine: only own tickets', count($mine) === 1 && $mine[0]['id'] === $b['id']);
check('mine: does not leak the other user', !in_array($a['id'], array_column($mine, 'id'), true));

$err = expect_error(static fn () => Tickets::get(['id' => $a['id']]));
check('get: foreign ticket -> 404 TICKET_NOT_FOUND', $err === [404, 'TICKET_NOT_FOUND'], json_encode($err));

Auth::$user = ['id' => 'u1', 'name' => 'کاربر یک', 'phone' => '09120000001'];
$fetched = Tickets::get(['id' => $a['id']])['ticket'];
check('get: owner can read the thread', ($fetched['id'] ?? '') === $a['id'] && count($fetched['messages']) === 1);

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
$err = expect_error(static fn () => Tickets::get(['id' => 'does-not-exist']));
check('get: unknown id -> 404', $err === [404, 'TICKET_NOT_FOUND'], json_encode($err));

// ── reply ───────────────────────────────────────────────────────────────────
Auth::$admin = null;
Auth::$user = ['id' => 'u1', 'name' => 'کاربر یک', 'phone' => '09120000001'];
$replied = Tickets::reply(['id' => $a['id'], 'message' => 'پاسخ مشتری'])['ticket'];
check('reply(user): appends the message', count($replied['messages']) === 2 && $replied['messages'][1]['from'] === 'user');
check('reply(user): keeps status open', ($replied['status'] ?? '') === 'open');

Auth::$user = ['id' => 'u2', 'name' => 'کاربر دو', 'phone' => '09120000002'];
$err = expect_error(static fn () => Tickets::reply(['id' => $a['id'], 'message' => 'تلاش برای تیکت دیگران']));
check('reply(other user): 404', $err === [404, 'TICKET_NOT_FOUND'], json_encode($err));

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
Notifier::$sent = [];
$answered = Tickets::reply(['id' => $a['id'], 'message' => 'سلام، بررسی شد.'])['ticket'];
check('reply(admin): status flips to answered', ($answered['status'] ?? '') === 'answered');
check('reply(admin): message tagged admin', end($answered['messages'])['from'] === 'admin');
check('reply(admin): owner notified', count(Notifier::$sent) === 1 && Notifier::$sent[0][0] === 'u1');

// closed tickets
Tickets::close(['id' => $a['id']]);
Auth::$admin = null;
Auth::$user = ['id' => 'u1', 'name' => 'کاربر یک', 'phone' => '09120000001'];
$err = expect_error(static fn () => Tickets::reply(['id' => $a['id'], 'message' => 'بعد از بسته شدن']));
check('reply(user, closed): 409 TICKET_CLOSED', $err === [409, 'TICKET_CLOSED'], json_encode($err));

// ── close / reopen ──────────────────────────────────────────────────────────
$closed = Tickets::close(['id' => $a['id']])['ticket'];
check('close(user): status closed', ($closed['status'] ?? '') === 'closed');

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
$reopened = Tickets::close(['id' => $a['id'], 'status' => 'open'])['ticket'];
check('close(admin, status=open): reopened', ($reopened['status'] ?? '') === 'open');

Auth::$admin = null;
Auth::$user = ['id' => 'u1', 'name' => 'کاربر یک', 'phone' => '09120000001'];
$ignored = Tickets::close(['id' => $a['id'], 'status' => 'open'])['ticket'];
check('close(user): cannot self-reopen', ($ignored['status'] ?? '') === 'closed');

Auth::$user = ['id' => 'u2', 'name' => 'کاربر دو', 'phone' => '09120000002'];
$err = expect_error(static fn () => Tickets::close(['id' => $a['id']]));
check('close(other user): 404', $err === [404, 'TICKET_NOT_FOUND'], json_encode($err));

// ── adminList ───────────────────────────────────────────────────────────────
boot();
Auth::$user = ['id' => 'u1', 'name' => 'کاربر یک', 'phone' => '09120000001'];
$normal = Tickets::create(['subject' => 'تیکت عادی', 'message' => 'متن عادی'])['ticket'];
$urgent = Tickets::create(['subject' => 'تیکت فوری', 'message' => 'متن فوری', 'priority' => 'urgent'])['ticket'];

$err = expect_error(static fn () => Tickets::adminList([]));
check('adminList: forbidden for customers', $err === [403, 'FORBIDDEN'], json_encode($err));

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
$all = Tickets::adminList([])['tickets'];
check('adminList: returns every ticket', count($all) === 2);
check('adminList: threads are pre-loaded (single batch query)', count($all[0]['messages'] ?? []) === 1);
check('adminList: urgent first', ($all[0]['id'] ?? '') === $urgent['id']);

$urgentOnly = Tickets::adminList(['priority' => 'urgent'])['tickets'];
check('adminList: priority filter', count($urgentOnly) === 1 && $urgentOnly[0]['id'] === $urgent['id']);

Tickets::close(['id' => $urgent['id']]);
$reordered = Tickets::adminList([])['tickets'];
check('adminList: closed tickets drop below open ones', ($reordered[0]['id'] ?? '') === $normal['id']);

$openOnly = Tickets::adminList(['status' => 'open'])['tickets'];
check('adminList: status filter', count($openOnly) === 1 && $openOnly[0]['id'] === $normal['id']);

$bogus = Tickets::adminList(['status' => 'bogus', 'priority' => 'bogus'])['tickets'];
check('adminList: unknown filters ignored', count($bogus) === 2);

echo PHP_EOL . "{$checks} checks, {$failures} failure(s)" . PHP_EOL;
exit($failures === 0 ? 0 : 1);
