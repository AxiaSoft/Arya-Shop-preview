<?php
/**
 * Arya Shop — discount coupons (FUN-08).
 *
 * Coupons used to not exist at all: the storefront had no coupon field and the
 * checkout never applied a discount. This file owns the rules, and — crucially —
 * the price is always recomputed on the server from the product table, never from
 * the client's cart totals.
 *
 *   POST coupons.check        {code, items:[{id,qty}]}  → discount preview
 *   GET  admin.coupons.list                             → every coupon + usage
 *   POST admin.coupons.save   {…}                       → create / update
 *   POST admin.coupons.delete {id}                      → delete
 */
declare(strict_types=1);

require_once __DIR__ . '/compat.php';

final class Coupons
{
    private const TYPES = ['percent', 'fixed'];
    private const MAX_CODE_LENGTH = 40;

    // ── Customer side ────────────────────────────────────────────────────────

    /**
     * Preview endpoint: the cart is sent as product ids + quantities so the
     * discount is computed from live prices.
     *
     * @param array<string,mixed> $in
     * @return array<string,mixed>
     */
    public static function check(array $in): array
    {
        $code = self::normaliseCode(V::str($in, 'code', 2, self::MAX_CODE_LENGTH, 'کد تخفیف'));
        $subtotal = self::subtotalFromItems($in['items'] ?? null);

        $user = Auth::user();
        $result = self::evaluate($code, $subtotal, $user);

        return [
            'code' => $code,
            'subtotal' => $subtotal,
            'discount' => $result['discount'],
            'total' => max(0, $subtotal - $result['discount']),
            'label' => self::describe($result['coupon']),
        ];
    }

    // ── Order integration ────────────────────────────────────────────────────

    /**
     * Validates a coupon against a server-computed subtotal. Call inside the
     * order transaction: the coupon row is locked so two concurrent checkouts
     * cannot both take the last use.
     *
     * @param array<string,mixed>|null $user
     * @return array{coupon:array<string,mixed>,discount:int}
     */
    public static function evaluate(string $code, int $subtotal, ?array $user, bool $forUpdate = true): array
    {
        $code = self::normaliseCode($code);
        if ($code === '') {
            json_error('کد تخفیف نامعتبر است.', 422, 'COUPON_INVALID');
        }

        $sql = 'SELECT * FROM coupons WHERE code = :code LIMIT 1' . ($forUpdate ? ' FOR UPDATE' : '');
        $coupon = Db::one($sql, [':code' => $code]);
        if ($coupon === null) {
            json_error('کد تخفیف یافت نشد.', 404, 'COUPON_NOT_FOUND');
        }

        if ((int) $coupon['active'] !== 1) {
            json_error('این کد تخفیف غیرفعال شده است.', 409, 'COUPON_INACTIVE');
        }

        $now = Db::now();
        if (!empty($coupon['starts_at']) && $now < (string) $coupon['starts_at']) {
            json_error('این کد تخفیف هنوز فعال نشده است.', 409, 'COUPON_NOT_STARTED');
        }
        if (!empty($coupon['expires_at']) && $now > (string) $coupon['expires_at']) {
            json_error('این کد تخفیف منقضی شده است.', 409, 'COUPON_EXPIRED');
        }

        if ($subtotal < (int) $coupon['min_subtotal']) {
            json_error(
                'این کد برای سبدهای بالای ' . number_format((int) $coupon['min_subtotal']) . ' تومان است.',
                422,
                'COUPON_MIN_SUBTOTAL'
            );
        }

        $maxUses = (int) $coupon['max_uses'];
        if ($maxUses > 0 && (int) $coupon['used_count'] >= $maxUses) {
            json_error('ظرفیت استفاده از این کد تکمیل شده است.', 409, 'COUPON_LIMIT_REACHED');
        }

        $perUser = (int) $coupon['per_user_limit'];
        if ($perUser > 0 && $user !== null) {
            $used = (int) Db::val(
                'SELECT COUNT(*) FROM coupon_redemptions WHERE coupon_id = :cid AND user_id = :uid',
                [':cid' => (string) $coupon['id'], ':uid' => (string) $user['id']]
            );
            if ($used >= $perUser) {
                json_error('شما پیش‌تر از این کد استفاده کرده‌اید.', 409, 'COUPON_PER_USER');
            }
        }

        return ['coupon' => $coupon, 'discount' => self::discountFor($coupon, $subtotal)];
    }

    /**
     * Records a redemption and bumps the usage counter. Must run inside the
     * order transaction, after the order row exists.
     */
    public static function redeem(array $coupon, int $discount, string $orderId, ?array $user): void
    {
        Db::insert('coupon_redemptions', [
            'id' => Db::id(),
            'coupon_id' => (string) $coupon['id'],
            'user_id' => $user !== null ? (string) $user['id'] : null,
            'order_id' => $orderId,
            'amount' => $discount,
            'created_at' => Db::now(),
        ]);

        Db::exec('UPDATE coupons SET used_count = used_count + 1 WHERE id = :id', [':id' => (string) $coupon['id']]);
        Security::audit('coupon_redeemed', 'coupon', (string) $coupon['id'], ['order' => $orderId, 'discount' => $discount]);
    }

    // ── Admin side ───────────────────────────────────────────────────────────

    /** @param array<string,mixed> $in */
    public static function adminList(array $in = []): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);

        $rows = Db::all('SELECT * FROM coupons ORDER BY created_at DESC LIMIT 200', []);
        return ['coupons' => array_map([self::class, 'present'], $rows)];
    }

    /** @param array<string,mixed> $in */
    public static function adminSave(array $in): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);

        $id = isset($in['id']) ? (string) $in['id'] : '';
        $code = self::normaliseCode(V::str($in, 'code', 2, self::MAX_CODE_LENGTH, 'کد تخفیف'));
        if (!preg_match('/^[A-Z0-9_-]{2,40}$/', $code)) {
            throw new ValidationError('code', 'کد فقط می‌تواند شامل حروف انگلیسی، عدد، خط تیره و زیرخط باشد.');
        }

        $type = (string) ($in['type'] ?? 'percent');
        if (!in_array($type, self::TYPES, true)) {
            throw new ValidationError('type', 'نوع تخفیف نامعتبر است.');
        }

        $value = V::int($in, 'value', 1, 100000000, 'مقدار تخفیف');
        if ($type === 'percent' && ($value < 1 || $value > 90)) {
            throw new ValidationError('value', 'درصد تخفیف باید بین ۱ و ۹۰ باشد.');
        }

        $minSubtotal = isset($in['min_subtotal']) ? V::int($in, 'min_subtotal', 0, 1000000000, 'حداقل سبد') : 0;
        $maxDiscount = null;
        if (isset($in['max_discount']) && $in['max_discount'] !== '' && $in['max_discount'] !== null) {
            $maxDiscount = V::int($in, 'max_discount', 1, 100000000, 'سقف تخفیف');
        }
        $maxUses = isset($in['max_uses']) ? V::int($in, 'max_uses', 0, 1000000, 'سقف استفاده') : 0;
        $perUser = isset($in['per_user_limit']) ? V::int($in, 'per_user_limit', 0, 100, 'سقف هر کاربر') : 1;
        $active = !empty($in['active']) ? 1 : 0;

        $startsAt = self::dateOrNull($in['starts_at'] ?? null);
        $expiresAt = self::dateOrNull($in['expires_at'] ?? null);
        if ($startsAt !== null && $expiresAt !== null && $expiresAt <= $startsAt) {
            throw new ValidationError('expires_at', 'تاریخ پایان باید بعد از تاریخ شروع باشد.');
        }

        // A code must stay unique across coupons.
        $dupe = Db::one('SELECT id FROM coupons WHERE code = :code AND id <> :id LIMIT 1', [':code' => $code, ':id' => $id]);
        if ($dupe !== null) {
            throw new ValidationError('code', 'این کد قبلاً ثبت شده است.');
        }

        $data = [
            'code' => $code,
            'type' => $type,
            'value' => $value,
            'min_subtotal' => $minSubtotal,
            'max_discount' => $maxDiscount,
            'max_uses' => $maxUses,
            'per_user_limit' => $perUser,
            'starts_at' => $startsAt,
            'expires_at' => $expiresAt,
            'active' => $active,
        ];

        if ($id === '') {
            $id = Db::id();
            $data['id'] = $id;
            $data['used_count'] = 0;
            $data['created_at'] = Db::now();
            $data['updated_at'] = Db::now();
            Db::insert('coupons', $data);
            Security::audit('coupon_created', 'coupon', $id, ['code' => $code]);
        } else {
            $existing = Db::one('SELECT id FROM coupons WHERE id = :id LIMIT 1', [':id' => $id]);
            if ($existing === null) {
                json_error('کد تخفیف یافت نشد.', 404, 'COUPON_NOT_FOUND');
            }
            $data['updated_at'] = Db::now();
            Db::update('coupons', $id, $data);
            Security::audit('coupon_updated', 'coupon', $id, ['code' => $code]);
        }

        return ['coupon' => self::present(self::row($id))];
    }

    /** @param array<string,mixed> $in */
    public static function adminDelete(array $in): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $id = V::str($in, 'id', 6, 64, 'شناسه کد تخفیف');

        $existing = Db::one('SELECT id, code FROM coupons WHERE id = :id LIMIT 1', [':id' => $id]);
        if ($existing === null) {
            json_error('کد تخفیف یافت نشد.', 404, 'COUPON_NOT_FOUND');
        }

        Db::exec('DELETE FROM coupons WHERE id = :id', [':id' => $id]);
        Security::audit('coupon_deleted', 'coupon', $id, ['code' => (string) $existing['code']]);

        return ['deleted' => true];
    }

    // ── Internals ────────────────────────────────────────────────────────────

    /** Discount in Toman, never above the subtotal. */
    public static function discountFor(array $coupon, int $subtotal): int
    {
        if ($subtotal <= 0) {
            return 0;
        }

        $value = (int) $coupon['value'];
        $discount = ($coupon['type'] ?? 'percent') === 'fixed'
            ? $value
            : (int) floor($subtotal * $value / 100);

        if (!empty($coupon['max_discount'])) {
            $discount = min($discount, (int) $coupon['max_discount']);
        }

        return max(0, min($discount, $subtotal));
    }

    public static function normaliseCode(string $code): string
    {
        return strtoupper(preg_replace('/\s+/u', '', $code) ?? '');
    }

    /**
     * Server-side subtotal for a cart payload — the client's totals are ignored.
     *
     * @param mixed $items
     */
    private static function subtotalFromItems($items): int
    {
        if (!is_array($items) || $items === [] || count($items) > 50) {
            throw new ValidationError('items', 'سبد خرید نامعتبر است.');
        }

        $qty = [];
        foreach ($items as $item) {
            if (!is_array($item)) {
                throw new ValidationError('items', 'سبد خرید نامعتبر است.');
            }
            $pid = isset($item['id']) ? (string) $item['id'] : '';
            $count = isset($item['qty']) ? (int) $item['qty'] : 0;
            if ($pid === '' || $count < 1 || $count > 99) {
                throw new ValidationError('items', 'تعداد یا شناسه محصول نامعتبر است.');
            }
            $qty[$pid] = ($qty[$pid] ?? 0) + $count;
        }

        $params = [];
        $placeholders = [];
        $i = 0;
        foreach (array_keys($qty) as $pid) {
            $key = ':p' . $i++;
            $placeholders[] = $key;
            $params[$key] = $pid;
        }

        $rows = Db::all(
            'SELECT id, price, status FROM products WHERE id IN (' . implode(',', $placeholders) . ')',
            $params
        );

        $subtotal = 0;
        foreach ($rows as $row) {
            if ((string) $row['status'] !== 'published') {
                continue;
            }
            $subtotal += (int) $row['price'] * (int) $qty[(string) $row['id']];
        }

        if ($subtotal <= 0) {
            throw new ValidationError('items', 'هیچ محصول معتبری در سبد خرید نیست.');
        }
        return $subtotal;
    }

    /** @return array<string,mixed> */
    private static function row(string $id): array
    {
        $row = Db::one('SELECT * FROM coupons WHERE id = :id LIMIT 1', [':id' => $id]);
        if ($row === null) {
            json_error('کد تخفیف یافت نشد.', 404, 'COUPON_NOT_FOUND');
        }
        return $row;
    }

    private static function dateOrNull($value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        $value = trim((string) $value);
        $ts = strtotime($value);
        if ($ts === false) {
            throw new ValidationError('dates', 'تاریخ نامعتبر است.');
        }
        return gmdate('Y-m-d H:i:s', $ts);
    }

    /** @return array<string,mixed> */
    private static function present(array $row): array
    {
        $type = (string) ($row['type'] ?? 'percent');
        return [
            'id' => (string) $row['id'],
            'code' => (string) $row['code'],
            'type' => $type,
            'value' => (int) $row['value'],
            'label' => self::describe($row),
            'min_subtotal' => (int) $row['min_subtotal'],
            'max_discount' => isset($row['max_discount']) && $row['max_discount'] !== null ? (int) $row['max_discount'] : null,
            'max_uses' => (int) $row['max_uses'],
            'used_count' => (int) $row['used_count'],
            'per_user_limit' => (int) $row['per_user_limit'],
            'starts_at' => $row['starts_at'] ?? null,
            'expires_at' => $row['expires_at'] ?? null,
            'active' => (int) $row['active'] === 1,
            'created_at' => $row['created_at'] ?? null,
            'updated_at' => $row['updated_at'] ?? null,
        ];
    }

    private static function describe(array $row): string
    {
        return ($row['type'] ?? 'percent') === 'fixed'
            ? number_format((int) $row['value']) . ' تومان تخفیف'
            : (int) $row['value'] . '٪ تخفیف';
    }
}
