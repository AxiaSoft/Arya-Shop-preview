<?php
/**
 * Self-contained tests for the coupon engine (FUN-08). No MySQL required.
 *
 *   php tests/php/coupons_test.php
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

/** In-memory double covering exactly the statements Coupons issues. */
final class Db
{
    /** @var array<string,array<int,array<string,mixed>>> */
    public static array $tables = [];
    private static int $seq = 0;

    public static function reset(): void
    {
        self::$tables = [
            'coupons' => [],
            'coupon_redemptions' => [],
            'products' => [],
            'audit_log' => [],
        ];
        self::$seq = 0;
    }

    public static function id(): string
    {
        self::$seq++;
        return str_pad((string) self::$seq, 26, 'c', STR_PAD_LEFT);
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
            if (($row['id'] ?? null) === $id) {
                self::$tables[$table][$i] = array_merge($row, $data);
            }
        }
    }

    public static function exec(string $sql, array $params = []): int
    {
        if (preg_match('/UPDATE coupons SET used_count = used_count \+ 1 WHERE id = :id/i', $sql)) {
            foreach (self::$tables['coupons'] as $i => $row) {
                if ($row['id'] === $params[':id']) {
                    self::$tables['coupons'][$i]['used_count'] = (int) $row['used_count'] + 1;
                }
            }
            return 1;
        }
        if (preg_match('/DELETE FROM coupons WHERE id = :id/i', $sql)) {
            self::$tables['coupons'] = array_values(array_filter(
                self::$tables['coupons'],
                static fn (array $r): bool => $r['id'] !== $params[':id']
            ));
            return 1;
        }
        return 0;
    }

    public static function tx(callable $fn)
    {
        return $fn();
    }

    public static function val(string $sql, array $params = [])
    {
        if (preg_match('/COUNT\(\*\) FROM coupon_redemptions/i', $sql)) {
            return count(array_filter(
                self::$tables['coupon_redemptions'],
                static fn (array $r): bool => $r['coupon_id'] === ($params[':cid'] ?? null)
                    && $r['user_id'] === ($params[':uid'] ?? null)
            ));
        }
        return null;
    }

    public static function one(string $sql, array $params = []): ?array
    {
        $rows = self::all($sql, $params);
        return $rows[0] ?? null;
    }

    /** @return array<int,array<string,mixed>> */
    public static function all(string $sql, array $params = []): array
    {
        if (preg_match('/FROM coupons WHERE code = :code AND id <> :id/i', $sql)) {
            return array_values(array_filter(
                self::$tables['coupons'],
                static fn (array $r): bool => $r['code'] === $params[':code'] && $r['id'] !== $params[':id']
            ));
        }
        if (preg_match('/FROM coupons WHERE code = :code/i', $sql)) {
            return array_values(array_filter(
                self::$tables['coupons'],
                static fn (array $r): bool => $r['code'] === $params[':code']
            ));
        }
        if (preg_match('/FROM coupons WHERE id = :id/i', $sql)) {
            return array_values(array_filter(
                self::$tables['coupons'],
                static fn (array $r): bool => $r['id'] === $params[':id']
            ));
        }
        if (preg_match('/FROM coupons ORDER BY created_at/i', $sql)) {
            return self::$tables['coupons'];
        }
        if (preg_match('/FROM products WHERE id IN/i', $sql)) {
            $wanted = array_map('strval', array_values($params));
            return array_values(array_filter(
                self::$tables['products'],
                static fn (array $r): bool => in_array((string) $r['id'], $wanted, true)
            ));
        }
        return [];
    }
}

final class Auth
{
    public static ?array $user = null;
    public static ?array $admin = null;

    public static function user(): ?array
    {
        return self::$user;
    }

    public static function requireUser(): array
    {
        if (self::$user === null) {
            throw new ApiError('ابتدا وارد شوید.', 401, 'AUTH_REQUIRED');
        }
        return self::$user;
    }

    public static function requireAdmin(array $roles = []): array
    {
        if (self::$admin === null) {
            throw new ApiError('دسترسی ندارید.', 403, 'FORBIDDEN');
        }
        return self::$admin;
    }
}

require_once dirname(__DIR__, 2) . '/includes/security.php';
require_once dirname(__DIR__, 2) . '/includes/coupons.php';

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

/** @param array<string,mixed> $overrides */
function seedCoupon(array $overrides = []): array
{
    $row = array_merge([
        'id' => 'cp' . str_pad((string) count(Db::$tables['coupons']), 24, '0', STR_PAD_LEFT),
        'code' => 'WELCOME10',
        'type' => 'percent',
        'value' => 10,
        'min_subtotal' => 0,
        'max_discount' => null,
        'max_uses' => 0,
        'used_count' => 0,
        'per_user_limit' => 1,
        'starts_at' => null,
        'expires_at' => null,
        'active' => 1,
        'created_at' => Db::now(),
        'updated_at' => Db::now(),
    ], $overrides);
    Db::$tables['coupons'][] = $row;
    return $row;
}

function boot(): void
{
    Db::reset();
    Db::$tables['products'] = [
        ['id' => 'p1', 'price' => 100000, 'status' => 'published'],
        ['id' => 'p2', 'price' => 250000, 'status' => 'published'],
        ['id' => 'p3', 'price' => 50000, 'status' => 'draft'],
    ];
    Auth::$user = ['id' => 'u1', 'name' => 'کاربر', 'phone' => '09120000001'];
    Auth::$admin = null;
}

$items = [['id' => 'p1', 'qty' => 2], ['id' => 'p2', 'qty' => 1]];   // 450 000

// ── discount maths ──────────────────────────────────────────────────────────
boot();
$percent = seedCoupon(['type' => 'percent', 'value' => 10]);
check('percent: 10% of 450 000 = 45 000', Coupons::discountFor($percent, 450000) === 45000);
check('percent: rounds down (33% of 100 = 33)', Coupons::discountFor(['type' => 'percent', 'value' => 33], 100) === 33);
check('percent: 1% of 99 = 0 (no free money)', Coupons::discountFor(['type' => 'percent', 'value' => 1], 99) === 0);

$fixed = seedCoupon(['type' => 'fixed', 'value' => 60000]);
check('fixed: full value below subtotal', Coupons::discountFor($fixed, 450000) === 60000);
check('fixed: capped at the subtotal', Coupons::discountFor($fixed, 30000) === 30000);
check('fixed: never negative', Coupons::discountFor($fixed, 0) === 0);

$capped = ['type' => 'percent', 'value' => 50, 'max_discount' => 30000];
check('percent: max_discount caps the result', Coupons::discountFor($capped, 450000) === 30000);

// ── evaluate: happy path ────────────────────────────────────────────────────
$out = Coupons::evaluate('welcome10', 450000, Auth::$user);
check('evaluate: code matching is case-insensitive', $out['discount'] === 45000);
check('evaluate: returns the coupon row', ($out['coupon']['code'] ?? '') === 'WELCOME10');

// ── evaluate: every rejection ───────────────────────────────────────────────
$err = expect_error(static fn () => Coupons::evaluate('NOPE', 450000, Auth::$user));
check('unknown code -> 404 COUPON_NOT_FOUND', $err === [404, 'COUPON_NOT_FOUND'], json_encode($err));

boot();
seedCoupon(['code' => 'OFF', 'active' => 0]);
$err = expect_error(static fn () => Coupons::evaluate('OFF', 450000, Auth::$user));
check('inactive -> 409 COUPON_INACTIVE', $err === [409, 'COUPON_INACTIVE'], json_encode($err));

boot();
seedCoupon(['code' => 'OLD', 'expires_at' => '2025-12-01 00:00:00']);
$err = expect_error(static fn () => Coupons::evaluate('OLD', 450000, Auth::$user));
check('expired -> 409 COUPON_EXPIRED', $err === [409, 'COUPON_EXPIRED'], json_encode($err));

boot();
seedCoupon(['code' => 'SOON', 'starts_at' => '2026-01-01 00:00:00']);
$err = expect_error(static fn () => Coupons::evaluate('SOON', 450000, Auth::$user));
check('not started yet -> 409 COUPON_NOT_STARTED', $err === [409, 'COUPON_NOT_STARTED'], json_encode($err));

boot();
seedCoupon(['code' => 'BIG', 'min_subtotal' => 500000]);
$err = expect_error(static fn () => Coupons::evaluate('BIG', 450000, Auth::$user));
check('below min_subtotal -> 422 COUPON_MIN_SUBTOTAL', $err === [422, 'COUPON_MIN_SUBTOTAL'], json_encode($err));

boot();
seedCoupon(['code' => 'FULL', 'max_uses' => 2, 'used_count' => 2]);
$err = expect_error(static fn () => Coupons::evaluate('FULL', 450000, Auth::$user));
check('max_uses exhausted -> 409 COUPON_LIMIT_REACHED', $err === [409, 'COUPON_LIMIT_REACHED'], json_encode($err));

boot();
$once = seedCoupon(['code' => 'ONCE', 'per_user_limit' => 1]);
Db::$tables['coupon_redemptions'][] = [
    'id' => 'r1', 'coupon_id' => $once['id'], 'user_id' => 'u1', 'order_id' => 'o1', 'amount' => 1000, 'created_at' => Db::now(),
];
$err = expect_error(static fn () => Coupons::evaluate('ONCE', 450000, Auth::$user));
check('per-user limit -> 409 COUPON_PER_USER', $err === [409, 'COUPON_PER_USER'], json_encode($err));

$ok = Coupons::evaluate('ONCE', 450000, ['id' => 'u2']);
check('per-user limit is per account', $ok['discount'] === 45000);

// ── redeem ──────────────────────────────────────────────────────────────────
boot();
$coupon = seedCoupon(['code' => 'SAVE20', 'type' => 'percent', 'value' => 20]);
$discount = Coupons::discountFor($coupon, 450000);
Coupons::redeem($coupon, $discount, 'ORD-1', Auth::$user);

check('redeem: usage counter increments', (int) Db::$tables['coupons'][0]['used_count'] === 1);
check('redeem: redemption recorded', count(Db::$tables['coupon_redemptions']) === 1
    && (int) Db::$tables['coupon_redemptions'][0]['amount'] === $discount
    && Db::$tables['coupon_redemptions'][0]['order_id'] === 'ORD-1');
check('redeem: audited', count(array_filter(
    Db::$tables['audit_log'],
    static fn (array $r): bool => $r['action'] === 'coupon_redeemed'
)) === 1);

// ── check(): server-side subtotal ───────────────────────────────────────────
boot();
seedCoupon(['code' => 'TEN', 'value' => 10]);
$preview = Coupons::check(['code' => ' ten ', 'items' => $items]);
check('check: subtotal computed from live prices', $preview['subtotal'] === 450000);
check('check: discount applied', $preview['discount'] === 45000);
check('check: payable amount', $preview['total'] === 405000);
check('check: label is human readable', $preview['label'] === '10٪ تخفیف');

$preview = Coupons::check(['code' => 'TEN', 'items' => [['id' => 'p1', 'qty' => 1], ['id' => 'p3', 'qty' => 9]]]);
check('check: unpublished products are ignored', $preview['subtotal'] === 100000);

$err = expect_error(static fn () => Coupons::check(['code' => 'TEN', 'items' => [['id' => 'p3', 'qty' => 1]]]));
check('check: no valid product -> 422', $err === [422, 'VALIDATION'], json_encode($err));

$err = expect_error(static fn () => Coupons::check(['code' => 'TEN', 'items' => []]));
check('check: empty cart -> 422', $err === [422, 'VALIDATION'], json_encode($err));

// ── admin: save / update / delete ───────────────────────────────────────────
boot();
$err = expect_error(static fn () => Coupons::adminSave(['code' => 'X', 'type' => 'percent', 'value' => 10]));
check('adminSave: forbidden for customers', $err === [403, 'FORBIDDEN'], json_encode($err));

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];

$made = Coupons::adminSave([
    'code' => ' nowruz 20 ',
    'type' => 'percent',
    'value' => 20,
    'min_subtotal' => 300000,
    'max_discount' => 100000,
    'max_uses' => 50,
    'per_user_limit' => 2,
    'starts_at' => '2026-03-01',
    'expires_at' => '2026-03-20 23:59:59',
    'active' => 1,
])['coupon'];
check('adminSave: code is normalised', $made['code'] === 'NOWRUZ20');
check('adminSave: stored as active percent', $made['type'] === 'percent' && $made['active'] === true);
check('adminSave: dates parsed to UTC', $made['starts_at'] === '2026-03-01 00:00:00' && $made['expires_at'] === '2026-03-20 23:59:59');
check('adminSave: limits kept', $made['max_uses'] === 50 && $made['per_user_limit'] === 2 && $made['max_discount'] === 100000);

$err = expect_error(static fn () => Coupons::adminSave(['code' => 'NOWRUZ20', 'type' => 'percent', 'value' => 5]));
check('adminSave: duplicate code -> 422', $err === [422, 'VALIDATION'], json_encode($err));

$err = expect_error(static fn () => Coupons::adminSave(['code' => 'BAD%', 'type' => 'percent', 'value' => 5]));
check('adminSave: characters outside [A-Z0-9_-] rejected', $err === [422, 'VALIDATION'], json_encode($err));

$err = expect_error(static fn () => Coupons::adminSave(['code' => 'TOOBIG', 'type' => 'percent', 'value' => 95]));
check('adminSave: percent above 90 rejected', $err === [422, 'VALIDATION'], json_encode($err));

$err = expect_error(static fn () => Coupons::adminSave(['code' => 'WHAT', 'type' => 'bogus', 'value' => 5]));
check('adminSave: unknown type rejected', $err === [422, 'VALIDATION'], json_encode($err));

$err = expect_error(static fn () => Coupons::adminSave([
    'code' => 'DATES', 'type' => 'fixed', 'value' => 1000,
    'starts_at' => '2026-05-01', 'expires_at' => '2026-04-01',
]));
check('adminSave: expiry before start rejected', $err === [422, 'VALIDATION'], json_encode($err));

$updated = Coupons::adminSave(['id' => $made['id'], 'code' => 'NOWRUZ20', 'type' => 'fixed', 'value' => 75000, 'active' => 0])['coupon'];
check('adminSave: update switches type and value', $updated['type'] === 'fixed' && $updated['value'] === 75000);
check('adminSave: update can deactivate', $updated['active'] === false);
check('adminSave: no duplicate row created', count(Db::$tables['coupons']) === 1);

$list = Coupons::adminList()['coupons'];
check('adminList: returns the coupon', count($list) === 1 && $list[0]['code'] === 'NOWRUZ20');

Auth::$admin = null;
$err = expect_error(static fn () => Coupons::adminList());
check('adminList: forbidden for customers', $err === [403, 'FORBIDDEN'], json_encode($err));

Auth::$admin = ['id' => 'a1', 'name' => 'مدیر', 'role' => 'superadmin'];
$err = expect_error(static fn () => Coupons::adminDelete(['id' => 'missing0000000000000000001']));
check('adminDelete: unknown id -> 404', $err === [404, 'COUPON_NOT_FOUND'], json_encode($err));

$err = expect_error(static fn () => Coupons::adminDelete(['id' => 'x']));
check('adminDelete: malformed id -> 422', $err === [422, 'VALIDATION'], json_encode($err));

Coupons::adminDelete(['id' => $made['id']]);
check('adminDelete: row removed', count(Db::$tables['coupons']) === 0);
check('adminDelete: audited', count(array_filter(
    Db::$tables['audit_log'],
    static fn (array $r): bool => $r['action'] === 'coupon_deleted'
)) === 1);

echo PHP_EOL . "{$checks} checks, {$failures} failure(s)" . PHP_EOL;
exit($failures === 0 ? 0 : 1);
