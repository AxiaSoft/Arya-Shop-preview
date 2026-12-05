<?php
/**
 * Arya Shop — payment gateway abstraction (FUN-02).
 *
 * Modes (config: payment.mode):
 *   'disabled'  — no gateway configured; checkout fails loudly (never pretends to pay)
 *   'sandbox'   — explicit test mode; orders are flagged `sandbox_paid`
 *   'zarinpal'  — real gateway (REST v4); requires merchant id + callback URL
 *
 * The amount is ALWAYS computed server-side from order_items.
 */
declare(strict_types=1);

final class Payments
{
    public static function mode(): string
    {
        $mode = (string) config('payment.mode', 'disabled');
        return in_array($mode, ['disabled', 'sandbox', 'zarinpal'], true) ? $mode : 'disabled';
    }

    public static function gateway(): string
    {
        return self::mode() === 'zarinpal' ? 'zarinpal' : 'sandbox';
    }

    /**
     * Starts a payment for an existing order.
     *
     * @param array<string,mixed> $order
     * @return array<string,mixed>
     */
    public static function start(array $order): array
    {
        $mode = self::mode();

        if ($mode === 'disabled') {
            json_error('درگاه پرداخت هنوز پیکربندی نشده است. لطفاً بعداً تلاش کنید.', 503, 'PAYMENT_DISABLED');
        }

        if ($mode === 'sandbox') {
            return [
                'mode' => 'sandbox',
                'orderId' => (string) $order['id'],
                'amount' => (int) $order['total'],
                'notice' => 'حالت آزمایشی: هیچ پرداخت واقعی انجام نمی‌شود و سفارش با برچسب «آزمایشی» ثبت می‌گردد.',
            ];
        }

        // ── Zarinpal (real money) ───────────────────────────────────────────
        $merchantId = (string) config('payment.zarinpal.merchant_id', '');
        if ($merchantId === '') {
            log_error('zarinpal_merchant_missing');
            json_error('درگاه پرداخت به‌درستی پیکربندی نشده است.', 503, 'PAYMENT_MISCONFIGURED');
        }

        $amount = self::toGatewayAmount((int) $order['total']);
        $appUrl = rtrim((string) config('app.url', ''), '/');
        if ($appUrl === '') {
            json_error('آدرس سایت (app.url) پیکربندی نشده است.', 503, 'APP_URL_MISSING');
        }

        $paymentId = Db::id();
        $response = self::httpPost('https://payment.zarinpal.com/pg/v4/payment/request.json', [
            'merchant_id' => $merchantId,
            'amount' => $amount,
            'callback_url' => $appUrl . '/api.php?action=payments.callback&gateway=zarinpal',
            'description' => 'سفارش #' . substr((string) $order['id'], -6),
            'metadata' => ['order_id' => (string) $order['id']],
        ]);

        $data = is_array($response) ? ($response['data'] ?? []) : [];
        if (!is_array($data) || (int) ($data['code'] ?? 0) !== 100 || empty($data['authority'])) {
            log_error('zarinpal_request_failed', ['response' => $response]);
            json_error('ایجاد تراکنش در درگاه ناموفق بود. لطفاً دوباره تلاش کنید.', 502, 'GATEWAY_ERROR');
        }

        Db::insert('payments', [
            'id' => $paymentId,
            'order_id' => (string) $order['id'],
            'gateway' => 'zarinpal',
            'amount' => $amount,
            'authority' => (string) $data['authority'],
            'status' => 'pending',
            'reference' => null,
            'raw' => null,
            'created_at' => Db::now(),
            'verified_at' => null,
        ]);

        Db::update('orders', (string) $order['id'], ['payment_status' => 'pending', 'payment_id' => $paymentId]);

        return [
            'mode' => 'gateway',
            'orderId' => (string) $order['id'],
            'redirectUrl' => 'https://payment.zarinpal.com/pg/StartPay/' . rawurlencode((string) $data['authority']),
        ];
    }

    /**
     * Gateway return URL handler. Verifies server-to-server, then marks the order paid.
     *
     * @param array<string,mixed> $query
     */
    public static function callback(array $query): array
    {
        $gateway = (string) ($query['gateway'] ?? 'zarinpal');
        if ($gateway !== 'zarinpal' || self::mode() !== 'zarinpal') {
            json_error('درگاه نامعتبر است.', 400, 'GATEWAY_INVALID');
        }

        $authority = (string) ($query['Authority'] ?? '');
        $status = (string) ($query['Status'] ?? '');
        if ($authority === '' || $status !== 'OK') {
            return ['paid' => false, 'message' => 'پرداخت توسط کاربر لغو شد.'];
        }

        $payment = Db::one('SELECT * FROM payments WHERE authority = :a AND gateway = :g LIMIT 1', [
            ':a' => $authority,
            ':g' => 'zarinpal',
        ]);
        if ($payment === null) {
            json_error('تراکنش یافت نشد.', 404, 'PAYMENT_NOT_FOUND');
        }

        $order = Db::one('SELECT * FROM orders WHERE id = :id LIMIT 1', [':id' => $payment['order_id']]);
        if ($order === null) {
            json_error('سفارش یافت نشد.', 404, 'ORDER_NOT_FOUND');
        }

        if ($payment['status'] === 'paid') {
            // Idempotent: a repeated callback must not double-process.
            return ['paid' => true, 'orderId' => (string) $order['id'], 'alreadyVerified' => true];
        }

        $merchantId = (string) config('payment.zarinpal.merchant_id', '');
        $response = self::httpPost('https://payment.zarinpal.com/pg/v4/payment/verify.json', [
            'merchant_id' => $merchantId,
            'amount' => (int) $payment['amount'],
            'authority' => $authority,
        ]);
        $data = is_array($response) ? ($response['data'] ?? []) : [];
        $code = is_array($data) ? (int) ($data['code'] ?? 0) : 0;

        if (!in_array($code, [100, 101], true)) {
            Db::update('payments', (string) $payment['id'], ['status' => 'failed', 'raw' => json_encode($response, JSON_UNESCAPED_UNICODE)]);
            Db::update('orders', (string) $order['id'], ['payment_status' => 'failed']);
            Security::audit('payment_failed', 'order', (string) $order['id'], ['code' => $code]);
            return ['paid' => false, 'message' => 'تایید پرداخت ناموفق بود.'];
        }

        Db::tx(function () use ($payment, $order, $data, $response): void {
            Db::update('payments', (string) $payment['id'], [
                'status' => 'paid',
                'reference' => (string) ($data['ref_id'] ?? ''),
                'raw' => json_encode($response, JSON_UNESCAPED_UNICODE),
                'verified_at' => Db::now(),
            ]);
            Db::exec(
                "UPDATE orders SET payment_status = 'paid', status = 'processing', updated_at = :now
                 WHERE id = :id AND payment_status <> 'paid'",
                [':now' => Db::now(), ':id' => $order['id']]
            );
        });

        Security::audit('payment_verified', 'order', (string) $order['id'], ['ref' => $data['ref_id'] ?? '']);

        if (function_exists('Notifier')) {
            // Order notifications are enabled later (P1); hook kept intentionally quiet.
        }

        return ['paid' => true, 'orderId' => (string) $order['id'], 'reference' => (string) ($data['ref_id'] ?? '')];
    }

    /**
     * Sandbox-only capture. Refuses to run unless payment.mode === 'sandbox',
     * and the order is permanently flagged so it can never be mistaken for revenue.
     *
     * @param array<string,mixed> $in
     */
    public static function sandboxCapture(array $in): array
    {
        if (self::mode() !== 'sandbox') {
            json_error('حالت آزمایشی پرداخت فعال نیست.', 403, 'SANDBOX_DISABLED');
        }
        $user = Auth::requireUser();
        $orderId = V::str($in, 'orderId', 6, 64, 'شماره سفارش');

        $order = Db::one('SELECT * FROM orders WHERE id = :id AND user_id = :uid LIMIT 1', [
            ':id' => $orderId,
            ':uid' => $user['id'],
        ]);
        if ($order === null) {
            json_error('سفارش یافت نشد.', 404, 'ORDER_NOT_FOUND');
        }
        if ($order['payment_status'] === 'sandbox_paid') {
            return ['paid' => true, 'orderId' => $orderId, 'sandbox' => true];
        }

        Db::tx(function () use ($order): void {
            Db::exec(
                "UPDATE orders SET payment_status = 'sandbox_paid', status = 'processing', updated_at = :now WHERE id = :id",
                [':now' => Db::now(), ':id' => $order['id']]
            );
            Db::insert('payments', [
                'id' => Db::id(),
                'order_id' => (string) $order['id'],
                'gateway' => 'sandbox',
                'amount' => (int) $order['total'],
                'authority' => 'SANDBOX-' . Db::id(),
                'status' => 'sandbox_paid',
                'reference' => null,
                'raw' => json_encode(['mode' => 'sandbox'], JSON_UNESCAPED_UNICODE),
                'created_at' => Db::now(),
                'verified_at' => Db::now(),
            ]);
        });

        Security::audit('payment_sandbox_captured', 'order', (string) $order['id']);
        return ['paid' => true, 'orderId' => $orderId, 'sandbox' => true,
            'message' => 'پرداخت آزمایشی ثبت شد؛ این سفارش واقعی نیست.'];
    }

    // ── Helpers ─────────────────────────────────────────────────────────────

    private static function toGatewayAmount(int $toman): int
    {
        $unit = (string) config('payment.amount_unit', 'rial');
        return $unit === 'toman' ? $toman : $toman * 10;
    }

    /**
     * Minimal JSON POST helper (cURL when available, streams otherwise).
     *
     * @param array<string,mixed> $payload
     * @return array<string,mixed>|null
     */
    private static function httpPost(string $url, array $payload): ?array
    {
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
        if ($json === false) {
            return null;
        }

        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $json,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
                CURLOPT_TIMEOUT => 20,
                CURLOPT_SSL_VERIFYPEER => true,
            ]);
            $body = curl_exec($ch);
            $ok = $body !== false && (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) < 500;
            curl_close($ch);
            if (!$ok || !is_string($body)) {
                return null;
            }
            $decoded = json_decode($body, true);
            return is_array($decoded) ? $decoded : null;
        }

        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\nAccept: application/json\r\n",
                'content' => $json,
                'timeout' => 20,
            ],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
        ]);
        $body = @file_get_contents($url, false, $context);
        if (!is_string($body)) {
            return null;
        }
        $decoded = json_decode($body, true);
        return is_array($decoded) ? $decoded : null;
    }
}
