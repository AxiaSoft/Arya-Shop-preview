<?php
/**
 * Arya Shop — orders & inventory (ARCH-01, FUN-02, FUN-03, DB-01).
 *
 * Orders are created server-side only:
 *  - prices and totals are computed from the database, never trusted from the client,
 *  - stock is decremented atomically inside the same transaction,
 *  - a payment intent is created before the customer leaves the site.
 */
declare(strict_types=1);

final class Orders
{
    private const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'canceled'];

    /** Persian labels, shared by the API response and the status e-mail. */
    public const STATUS_LABELS = [
        'pending' => 'در انتظار تایید',
        'processing' => 'در حال پردازش',
        'shipped' => 'ارسال شده',
        'delivered' => 'تحویل داده شده',
        'canceled' => 'لغو شده',
    ];

    /** Allowed manual transitions for admins. */
    private const TRANSITIONS = [
        'pending' => ['processing', 'canceled'],
        'processing' => ['shipped', 'canceled'],
        'shipped' => ['delivered'],
        'delivered' => [],
        'canceled' => [],
    ];

    /** @param array<string,mixed> $in */
    public static function create(array $in): array
    {
        $user = Auth::requireUser();
        RateLimit::guard('order_create', (string) $user['id'], 20, 3600, 'تعداد سفارش‌های ثبت‌شده بیش از حد مجاز است.');

        $items = $in['items'] ?? null;
        if (!is_array($items) || $items === [] || count($items) > 50) {
            throw new ValidationError('items', 'سبد خرید نامعتبر است.');
        }

        $normalised = [];
        foreach ($items as $item) {
            if (!is_array($item)) {
                throw new ValidationError('items', 'سبد خرید نامعتبر است.');
            }
            $pid = isset($item['id']) ? (string) $item['id'] : '';
            $qty = isset($item['qty']) ? (int) $item['qty'] : 0;
            if ($pid === '' || $qty < 1 || $qty > 99) {
                throw new ValidationError('items', 'تعداد یا شناسه محصول نامعتبر است.');
            }
            if (isset($normalised[$pid])) {
                $normalised[$pid] += $qty;
            } else {
                $normalised[$pid] = $qty;
            }
        }
        if ($normalised === []) {
            throw new ValidationError('items', 'سبد خرید خالی است.');
        }

        $couponCode = '';
        if (isset($in['coupon']) && trim((string) $in['coupon']) !== '') {
            $couponCode = Coupons::normaliseCode(V::str($in, 'coupon', 2, 40, 'کد تخفیف'));
        }

        $name = V::str($in, 'name', 2, 120, 'نام گیرنده');
        $phone = V::phone($in);
        $address = V::str($in, 'address', 10, 1000, 'آدرس');
        $slot = V::optionalStr($in, 'delivery_slot', 100) ?? '';

        $freeShippingThreshold = (int) config('commerce.free_shipping_threshold', 500000);
        $flatShipping = (int) config('commerce.flat_shipping', 30000);

        /** @var array<string,mixed> $order */
        $order = Db::tx(function () use ($normalised, $user, $name, $phone, $address, $slot, $freeShippingThreshold, $flatShipping): array {
            $placeholders = [];
            $params = [];
            $i = 0;
            foreach (array_keys($normalised) as $pid) {
                $key = ':p' . $i++;
                $placeholders[] = $key;
                $params[$key] = $pid;
            }

            $rows = Db::all(
                'SELECT id, title, price, stock, status, image FROM products
                 WHERE id IN (' . implode(',', $placeholders) . ') FOR UPDATE',
                $params
            );
            $byId = [];
            foreach ($rows as $row) {
                $byId[(string) $row['id']] = $row;
            }

            $subtotal = 0;
            $lines = [];
            foreach ($normalised as $pid => $qty) {
                $product = $byId[$pid] ?? null;
                if ($product === null || (string) $product['status'] !== 'published') {
                    throw new ValidationError('items', 'یکی از محصولات سبد خرید دیگر موجود نیست.');
                }
                if ((int) $product['stock'] < $qty) {
                    throw new ValidationError('items', 'موجودی «' . $product['title'] . '» کافی نیست.');
                }
                $unit = (int) $product['price'];
                $lineTotal = $unit * $qty;
                $subtotal += $lineTotal;
                $lines[] = [
                    'product' => $product,
                    'qty' => $qty,
                    'unit' => $unit,
                    'line' => $lineTotal,
                ];
            }

            $shipping = $subtotal >= $freeShippingThreshold ? 0 : $flatShipping;

            // Coupons are validated against the server-computed subtotal, inside
            // this transaction, with the coupon row locked (FUN-08).
            $discount = 0;
            $coupon = null;
            if ($couponCode !== '') {
                $evaluated = Coupons::evaluate($couponCode, $subtotal, $user);
                $discount = (int) $evaluated['discount'];
                $coupon = $evaluated['coupon'];
            }

            $total = max(0, $subtotal - $discount) + $shipping;
            $orderId = Db::id();
            $now = Db::now();

            Db::insert('orders', [
                'id' => $orderId,
                'user_id' => (string) $user['id'],
                'user_name' => $name,
                'user_phone' => $phone,
                'address' => $address,
                'delivery_slot' => $slot,
                'subtotal' => $subtotal,
                'shipping' => $shipping,
                'discount' => $discount,
                'coupon_code' => $coupon !== null ? (string) $coupon['code'] : null,
                'total' => $total,
                'status' => 'pending',
                'payment_status' => 'unpaid',
                'payment_id' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            foreach ($lines as $line) {
                Db::insert('order_items', [
                    'id' => Db::id(),
                    'order_id' => $orderId,
                    'product_id' => (string) $line['product']['id'],
                    'title' => (string) $line['product']['title'],
                    'unit_price' => $line['unit'],
                    'qty' => $line['qty'],
                    'line_total' => $line['line'],
                    'created_at' => $now,
                ]);

                // Atomic guard: never oversell even under concurrency (FUN-03).
                $affected = Db::exec(
                    'UPDATE products SET stock = stock - :qty, sales = sales + :qty2
                     WHERE id = :id AND stock >= :qty3',
                    [':qty' => $line['qty'], ':qty2' => $line['qty'], ':qty3' => $line['qty'], ':id' => $line['product']['id']]
                );
                if ($affected !== 1) {
                    throw new ValidationError('items', 'موجودی یکی از محصولات هم‌زمان تغییر کرد. سبد خرید را بازبینی کنید.');
                }
            }

            if ($coupon !== null && $discount > 0) {
                Coupons::redeem($coupon, $discount, $orderId, $user);
            }

            Security::audit('order_created', 'order', $orderId, ['total' => $total, 'discount' => $discount]);

            return [
                'id' => $orderId,
                'user_id' => (string) $user['id'],
                'subtotal' => $subtotal,
                'shipping' => $shipping,
                'discount' => $discount,
                'coupon_code' => $coupon !== null ? (string) $coupon['code'] : null,
                'total' => $total,
                'status' => 'pending',
                'payment_status' => 'unpaid',
            ];
        });

        // Without a configured gateway the shop can still take orders with
        // cash on delivery; the admin switches this off with commerce.allow_cod.
        if (Payments::mode() === 'disabled' && (bool) config('commerce.allow_cod', true)) {
            $payment = [
                'mode' => 'offline',
                'orderId' => (string) $order['id'],
                'amount' => (int) $order['total'],
                'notice' => 'پرداخت در محل هنگام تحویل سفارش.',
            ];
        } else {
            $payment = Payments::start($order);
        }

        return [
            'order' => [
                'id' => $order['id'],
                'subtotal' => $order['subtotal'],
                'shipping' => $order['shipping'],
                'discount' => $order['discount'],
                'couponCode' => $order['coupon_code'],
                'total' => $order['total'],
                'status' => $order['status'],
                'paymentStatus' => $order['payment_status'],
            ],
            'payment' => $payment,
        ];
    }

    public static function mine(): array
    {
        $user = Auth::requireUser();
        $rows = Db::all(
            'SELECT * FROM orders WHERE user_id = :uid ORDER BY created_at DESC LIMIT 100',
            [':uid' => $user['id']]
        );
        return ['orders' => array_map(static function (array $row): array {
            $row['items'] = self::itemsFor((string) $row['id']);
            return self::present($row);
        }, $rows)];
    }

    /** @param array<string,mixed> $in */
    public static function get(array $in): array
    {
        $id = V::str($in, 'id', 6, 64, 'شماره سفارش');
        $user = Auth::user();
        $admin = Auth::admin();

        $order = Db::one('SELECT * FROM orders WHERE id = :id LIMIT 1', [':id' => $id]);
        if ($order === null) {
            json_error('سفارش یافت نشد.', 404, 'ORDER_NOT_FOUND');
        }
        $isOwner = $user !== null && (string) $order['user_id'] === (string) $user['id'];
        if (!$isOwner && $admin === null) {
            json_error('سفارش یافت نشد.', 404, 'ORDER_NOT_FOUND');
        }

        $order['items'] = self::itemsFor((string) $order['id']);
        return ['order' => self::present($order)];
    }

    /** @param array<string,mixed> $in */
    public static function adminList(array $in): array
    {
        Auth::requireAdmin();
        $limit = min(100, max(1, (int) ($in['limit'] ?? 50)));
        $offset = max(0, (int) ($in['offset'] ?? 0));
        $status = trim((string) ($in['status'] ?? ''));

        $where = '1=1';
        $params = [];
        if ($status !== '' && in_array($status, self::STATUSES, true)) {
            $where .= ' AND status = :s';
            $params[':s'] = $status;
        }

        $rows = Db::all(
            "SELECT * FROM orders WHERE {$where} ORDER BY created_at DESC LIMIT {$limit} OFFSET {$offset}",
            $params
        );
        $total = (int) Db::val("SELECT COUNT(*) FROM orders WHERE {$where}", $params);

        return [
            'orders' => array_map(static function (array $row): array {
                $row['items'] = Orders::itemsFor((string) $row['id']);
                return Orders::present($row);
            }, $rows),
            'total' => $total,
        ];
    }

    /** @param array<string,mixed> $in */
    public static function adminStatus(array $in): array
    {
        $admin = Auth::requireAdmin(['superadmin', 'admin']);
        $id = V::str($in, 'id', 6, 64, 'شماره سفارش');
        $next = V::str($in, 'status', 3, 20, 'وضعیت');

        if (!in_array($next, self::STATUSES, true)) {
            throw new ValidationError('status', 'وضعیت نامعتبر است.');
        }

        $order = Db::one('SELECT * FROM orders WHERE id = :id LIMIT 1', [':id' => $id]);
        if ($order === null) {
            json_error('سفارش یافت نشد.', 404, 'ORDER_NOT_FOUND');
        }

        $current = (string) $order['status'];
        $allowed = self::TRANSITIONS[$current] ?? [];
        if (!in_array($next, $allowed, true)) {
            json_error('تغییر وضعیت از «' . $current . '» به «' . $next . '» مجاز نیست.', 409, 'INVALID_TRANSITION');
        }

        Db::tx(function () use ($order, $current, $next): void {
            if ($next === 'canceled') {
                $items = self::itemsFor((string) $order['id']);
                foreach ($items as $item) {
                    if (!empty($item['product_id'])) {
                        Db::exec(
                            'UPDATE products SET stock = stock + :q, sales = GREATEST(0, sales - :q2) WHERE id = :id',
                            [':q' => (int) $item['qty'], ':q2' => (int) $item['qty'], ':id' => $item['product_id']]
                        );
                    }
                }
            }
            Db::exec('UPDATE orders SET status = :s, updated_at = :now WHERE id = :id', [
                ':s' => $next,
                ':now' => Db::now(),
                ':id' => $order['id'],
            ]);
        });

        Security::audit('order_status_changed', 'order', (string) $order['id'], ['from' => $current, 'to' => $next, 'actor' => $admin['id']]);

        // The customer e-mail is best-effort: a mail server problem must never
        // undo a status change the shop has already committed.
        try {
            $userId = (string) ($order['user_id'] ?? '');
            if ($userId !== '' && class_exists('Notifier')) {
                $user = Db::one('SELECT id, email, phone, name FROM users WHERE id = :id LIMIT 1', [':id' => $userId]);
                if ($user !== null && (string) ($user['email'] ?? '') !== '') {
                    Notifier::sendOrderUpdate($user, (string) $order['id'], self::STATUS_LABELS[$next] ?? $next);
                }
            }
        } catch (Throwable $e) {
            log_error('order_email_failed', ['order' => (string) $order['id'], 'message' => $e->getMessage()]);
        }

        return ['id' => (string) $order['id'], 'status' => $next];
    }

    // ── Presentation ────────────────────────────────────────────────────────

    /** @return array<int,array<string,mixed>> */
    public static function itemsFor(string $orderId): array
    {
        return Db::all(
            'SELECT product_id, title, unit_price, qty, line_total FROM order_items WHERE order_id = :id ORDER BY created_at ASC',
            [':id' => $orderId]
        );
    }

    /** @param array<string,mixed> $row @return array<string,mixed> */
    public static function present(array $row): array
    {
        $status = (string) ($row['status'] ?? 'pending');
        $paymentStatus = (string) ($row['payment_status'] ?? 'unpaid');
        $labels = self::STATUS_LABELS;

        return [
            'id' => (string) $row['id'],
            'user_name' => (string) ($row['user_name'] ?? ''),
            'user_phone' => (string) ($row['user_phone'] ?? ''),
            'address' => (string) ($row['address'] ?? ''),
            'delivery_slot' => (string) ($row['delivery_slot'] ?? ''),
            'items' => $row['items'] ?? [],
            'subtotal' => (int) ($row['subtotal'] ?? $row['total'] ?? 0),
            'shipping' => (int) ($row['shipping'] ?? 0),
            'discount' => (int) ($row['discount'] ?? 0),
            'total' => (int) ($row['total'] ?? 0),
            'status' => $status,
            'statusLabel' => $labels[$status] ?? $status,
            'payment_status' => $paymentStatus,
            'isSandboxPayment' => $paymentStatus === 'sandbox_paid',
            'created_at' => $row['created_at'] ?? null,
            'updated_at' => $row['updated_at'] ?? null,
        ];
    }
}
