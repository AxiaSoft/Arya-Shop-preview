<?php
// تست فاکتور — بدون دیتابیس و بدون شبکه.
// اجرا: node /tmp/audit/php_any.mjs tests/php/invoice_test.php includes/invoice.php includes/compat.php

define('ARYA_GUARD', 1);
define('API_SECRET', str_repeat('1nvoice!!', 4));
require __DIR__ . '/../../includes/compat.php';
require __DIR__ . '/../../includes/invoice.php';

$pass = 0; $fail = 0;
function check(string $label, $actual, $expected): void {
    global $pass, $fail;
    if ($actual === $expected) { $pass++; echo "PASS $label\n"; return; }
    $fail++;
    echo "FAIL $label — expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n";
}

// ── تاریخ شمسی ──────────────────────────────────────────────
check('nowruz 2026 → 1405/01/01', Invoice::jalali(strtotime('2026-03-21')), [1405, 1, 1]);
check('nowruz 2025 → 1404/01/01', Invoice::jalali(strtotime('2025-03-21')), [1404, 1, 1]);
check('december 2026 → 1405/09/14', Invoice::jalali(strtotime('2026-12-05')), [1405, 9, 14]);
check('last day of year 1404 → 1404/12/29', Invoice::jalali(strtotime('2026-03-20')), [1404, 12, 29]);
check('text format is zero padded', Invoice::jalaliText('2026-03-21 10:00:00'), '۱۴۰۵/۰۱/۰۱');
check('empty date is empty', Invoice::jalaliText(''), '');
check('garbage date is empty', Invoice::jalaliText('not-a-date'), '');

// ── اعداد و پول ─────────────────────────────────────────────
check('persian digits', Invoice::faNum('1405'), '۱۴۰۵');
check('money thousands + unit', Invoice::money(2500000), '۲٬۵۰۰٬۰۰۰ تومان');
check('money rounds', Invoice::money(999.6), '۱٬۰۰۰ تومان');
check('money zero', Invoice::money(0), '۰ تومان');

// ── اقلام ───────────────────────────────────────────────────
$itemsJson = json_encode([
    ['id' => 'p1', 'title' => 'هدفون', 'qty' => 2, 'price' => 100000],
    ['id' => 'p2', 'title' => 'کابل', 'qty' => 1, 'price' => 50000],
]);
check('items parse from json string', count(Invoice::items($itemsJson)), 2);
check('items parse from array', count(Invoice::items([
    ['title' => 'a', 'qty' => 1, 'price' => 10],
])), 1);
check('subtotal = qty × price', Invoice::subtotal($itemsJson), 250000);
check('qty zero becomes 1', Invoice::items([['title' => 'x', 'qty' => 0, 'price' => 100]])[0]['qty'], 1);
check('missing title gets a label', Invoice::items([['qty' => 1, 'price' => 100]])[0]['title'], 'کالا');
check('broken json → empty list', Invoice::items('{not json'), []);
check('non array → empty list', Invoice::items(null), []);

// ── امضای لینک ──────────────────────────────────────────────
$t = Invoice::token('ord_123', '2026-12-01 10:00:00');
check('token length', strlen($t), 40);
check('token is hex', (bool) preg_match('/^[a-f0-9]{40}$/', $t), true);
check('token verifies', Invoice::tokenValid('ord_123', '2026-12-01 10:00:00', $t), true);
check('token bound to order id', Invoice::tokenValid('ord_124', '2026-12-01 10:00:00', $t), false);
check('token bound to created_at', Invoice::tokenValid('ord_123', '2026-12-02 10:00:00', $t), false);
check('empty token refused', Invoice::tokenValid('ord_123', '2026-12-01 10:00:00', ''), false);
check('short token refused', Invoice::tokenValid('ord_123', '2026-12-01 10:00:00', substr($t, 0, 10)), false);
check('token deterministic', Invoice::token('ord_123', '2026-12-01 10:00:00'), $t);
check('different order different token', Invoice::token('ord_999', '2026-12-01 10:00:00') !== $t, true);

// ── HTML ────────────────────────────────────────────────────
$identity = [
    'store_name' => 'فروشگاه آریا', 'legal_name' => 'آریا تجارت', 'phone' => '02112345678',
    'email' => 'info@arya.test', 'address' => 'تهران، خیابان ولیعصر', 'national_id' => '14001234567',
    'return_window_days' => 7,
];
$order = [
    'id' => 'ord_ABC123', 'created_at' => '2026-12-01 10:30:00', 'status' => 'processing',
    'user_name' => 'علی رضایی', 'user_phone' => '09121234567',
    'address' => "تهران، خیابان آزادی\nپلاک ۱۲، واحد ۳",
    'items' => $itemsJson, 'total' => 300000,
    'payment_gateway' => 'zarinpal', 'payment_ref' => 'REF-9001', 'paid_at' => '2026-12-01 10:35:00',
    'delivery_slot' => 'پیک — ۱ تا ۲ روز کاری', 'tracking_code' => 'TRK123', 'coupon_code' => '',
];
$html = Invoice::html($order, $identity, ['gatewayLabels' => ['zarinpal' => 'زرین‌پال']]);

check('doctype', str_starts_with($html, '<!doctype html>'), true);
check('rtl + fa', str_contains($html, 'dir="rtl"') && str_contains($html, 'lang="fa"'), true);
check('title carries order id', str_contains($html, 'فاکتور سفارش ord_ABC123'), true);
check('shop name', str_contains($html, 'فروشگاه آریا'), true);
check('legal name', str_contains($html, 'آریا تجارت'), true);
check('shop phone in persian digits', str_contains($html, '۰۲۱۱۲۳۴۵۶۷۸'), true);
check('national id shown when present', str_contains($html, 'شناسهٔ ملی'), true);
check('order date in jalali', str_contains($html, '۱۴۰۵/۰۹/۱۰'), true);
check('status text', str_contains($html, 'در حال پردازش'), true);
check('customer name', str_contains($html, 'علی رضایی'), true);
check('customer phone', str_contains($html, '۰۹۱۲۱۲۳۴۵۶۷'), true);
check('address line break preserved', str_contains($html, '<br'), true);
check('item titles', str_contains($html, 'هدفون') && str_contains($html, 'کابل'), true);
check('item line totals', str_contains($html, '۲۰۰٬۰۰۰ تومان'), true);
check('subtotal row', str_contains($html, 'جمع کالاها'), true);
check('shipping derived from total-subtotal', str_contains($html, 'هزینهٔ ارسال') && str_contains($html, '۵۰٬۰۰۰ تومان'), true);
check('grand total', str_contains($html, '۳۰۰٬۰۰۰ تومان'), true);
check('paid chip', str_contains($html, 'پرداخت‌شده'), true);
check('gateway label', str_contains($html, 'زرین‌پال'), true);
check('payment ref', str_contains($html, 'REF-9001'), true);
check('payment date', str_contains($html, '۱۴۰۵/۰۹/۱۰'), true);
check('delivery slot', str_contains($html, 'پیک — ۱ تا ۲ روز کاری'), true);
check('tracking code', str_contains($html, 'TRK123'), true);
check('return window', str_contains($html, '۷ روز'), true);
check('not a tax document note', str_contains($html, 'نه سند مالیاتی'), true);
check('noindex', str_contains($html, 'noindex'), true);
check('print button present', str_contains($html, 'window.print()'), true);
check('print toolbar can be disabled', str_contains(Invoice::html($order, $identity, ['printable' => false]), 'window.print()'), false);
check('invoice has no external scripts', str_contains($html, '<script src='), false);

// ── ضد XSS ──────────────────────────────────────────────────
$evil = $order;
$evil['user_name'] = '<script>alert(1)</script>';
$evil['address'] = '<img src=x onerror=alert(2)>';
$evil['items'] = json_encode([['title' => '<b onmouseover=alert(3)>کالا</b>', 'qty' => 1, 'price' => 1000]]);
$evil['delivery_slot'] = '"><script>alert(4)</script>';
$evilHtml = Invoice::html($evil, $identity, []);
check('customer name escaped', str_contains($evilHtml, '<script>alert(1)</script>'), false);
check('customer name still readable', str_contains($evilHtml, '&lt;script&gt;alert(1)&lt;/script&gt;'), true);
check('address escaped', str_contains($evilHtml, '<img src=x onerror'), false);
check('item title escaped', str_contains($evilHtml, '<b onmouseover'), false);
check('delivery slot escaped', str_contains($evilHtml, '"><script>alert(4)'), false);

// ── هویت ناقص ───────────────────────────────────────────────
$emptyHtml = Invoice::html($order, ['store_name' => '', 'legal_name' => '', 'phone' => '', 'email' => '', 'address' => '', 'return_window_days' => 0], []);
check('unfilled identity shows the pending label', str_contains($emptyHtml, 'در حال تکمیل'), true);
check('no return window line when zero', str_contains($emptyHtml, 'مهلت مرجوعی'), false);

// ── سفارش پرداخت‌نشده و بدون تخفیف ─────────────────────────
$unpaid = $order;
unset($unpaid['payment_ref'], $unpaid['paid_at'], $unpaid['payment_gateway']);
$unpaid['status'] = 'pending';
$unpaid['total'] = 250000; // = subtotal → no shipping row
$unpaidHtml = Invoice::html($unpaid, $identity, []);
check('unpaid chip', str_contains($unpaidHtml, 'پرداخت نشده'), true);
check('no gateway line when unpaid', str_contains($unpaidHtml, 'کد مرجع'), false);
check('no shipping row when total equals subtotal', str_contains($unpaidHtml, 'هزینهٔ ارسال'), false);
check('pending status label', str_contains($unpaidHtml, 'در انتظار پرداخت/تأیید'), true);

// ── تخفیف ──────────────────────────────────────────────────
$discounted = $order;
$discounted['total'] = 200000;          // کمتر از جمع کالاها
$discounted['coupon_code'] = 'OFF20';
$discounted['discount_amount'] = 50000;
$dHtml = Invoice::html($discounted, $identity, []);
check('discount row shown', str_contains($dHtml, 'تخفیف'), true);
check('coupon code shown', str_contains($dHtml, 'OFF20'), true);
check('discount amount', str_contains($dHtml, '۵۰٬۰۰۰ تومان'), true);
check('discount is negative', str_contains($dHtml, '− ۵۰٬۰۰۰'), true);

// ── اقلام خالی ─────────────────────────────────────────────
$noItems = $order;
$noItems['items'] = '[]';
check('empty items has a placeholder row', str_contains(Invoice::html($noItems, $identity, []), 'کالایی ثبت نشده است'), true);

echo "\n" . ($pass + $fail) . " checks, $fail failure(s)\n";
exit($fail === 0 ? 0 : 1);
