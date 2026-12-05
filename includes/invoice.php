<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — فاکتور/رسید سفارش (invoice)
// File: includes/invoice.php
//
// یک صفحهٔ مستقل و قابل چاپ؛ نه وابسته به JS فروشگاه، نه به CSS آن.
// چرا مستقل: فاکتور باید در مرورگر باز شود، چاپ شود و بدون جاوااسکریپت
// هم خوانده شود — و مهم‌تر، هیچ دادهٔ کاربری بدون escape در HTML ننشیند.
//
// دسترسی: امضای HMAC روی (شناسهٔ سفارش + زمان ثبت) با کلید سرور.
// لینک امضاشده فقط از اکشن `invoice_link` صادر می‌شود و آن اکشن یا مدیر
// است یا صاحبِ همان شمارهٔ موبایل — یعنی حدس‌زدن شناسهٔ سفارش کافی نیست.
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

final class Invoice
{
    /** برچسب فارسی وضعیت سفارش (هم‌راستا با پنل). */
    public const STATUS = [
        'pending'    => 'در انتظار پرداخت/تأیید',
        'processing' => 'در حال پردازش',
        'shipped'    => 'ارسال شده',
        'delivered'  => 'تحویل شده',
        'canceled'   => 'لغو شده',
    ];

    private const PENDING_TEXT = 'در حال تکمیل';

    // ── امضای لینک ──────────────────────────────────────────────

    private static function key(): string
    {
        if (defined('API_SECRET') && trim((string) API_SECRET) !== '') return (string) API_SECRET;
        // نصبِ بدون کلید: امضا هنوز یکتاست، ولی بعد از نوشتن API_SECRET همهٔ لینک‌ها تازه می‌شوند.
        return hash('sha256', 'arya-invoice|' . __DIR__);
    }

    public static function token(string $orderId, string $createdAt): string
    {
        return substr(hash_hmac('sha256', 'invoice|' . $orderId . '|' . $createdAt, self::key()), 0, 40);
    }

    public static function tokenValid(string $orderId, string $createdAt, string $token): bool
    {
        if ($orderId === '' || !preg_match('/^[a-f0-9]{40}$/', $token)) return false;
        return hash_equals(self::token($orderId, $createdAt), $token);
    }

    // ── تاریخ شمسی (بدون intl) ─────────────────────────────────

    /** @return array{0:int,1:int,2:int} */
    public static function jalali(int $ts): array
    {
        $gy = (int) date('Y', $ts); $gm = (int) date('n', $ts); $gd = (int) date('j', $ts);
        $gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
        $gy2 = $gm > 2 ? $gy + 1 : $gy;
        $days = 355666 + (365 * $gy) + intdiv($gy2 + 3, 4) - intdiv($gy2 + 99, 100)
            + intdiv($gy2 + 399, 400) + $gd + $gdm[$gm - 1];
        $jy = -1595 + (33 * intdiv($days, 12053));
        $days %= 12053;
        $jy += 4 * intdiv($days, 1461);
        $days %= 1461;
        if ($days > 365) { $jy += intdiv($days - 1, 365); $days = ($days - 1) % 365; }
        if ($days < 186) { $jm = 1 + intdiv($days, 31); $jd = 1 + ($days % 31); }
        else { $jm = 7 + intdiv($days - 186, 30); $jd = 1 + (($days - 186) % 30); }
        return [$jy, $jm, $jd];
    }

    public static function jalaliText(?string $datetime): string
    {
        $ts = $datetime ? strtotime($datetime) : false;
        if (!$ts) return '';
        [$y, $m, $d] = self::jalali($ts);
        return self::faNum(sprintf('%04d/%02d/%02d', $y, $m, $d));
    }

    // ── قالب‌بندی ───────────────────────────────────────────────

    public static function faNum($v): string
    {
        $map = ['0' => '۰', '1' => '۱', '2' => '۲', '3' => '۳', '4' => '۴',
                '5' => '۵', '6' => '۶', '7' => '۷', '8' => '۸', '9' => '۹'];
        return strtr((string) $v, $map);
    }

    public static function money($v): string
    {
        $n = (int) round((float) $v);
        // جداکنندهٔ هزارگان فارسی، نه کامای لاتین
        return self::faNum(str_replace(',', '٬', number_format($n))) . ' تومان';
    }

    private static function e($v): string
    {
        return htmlspecialchars((string) ($v ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    private static function pick(array $identity, string $key): string
    {
        $v = isset($identity[$key]) && is_scalar($identity[$key]) ? trim((string) $identity[$key]) : '';
        return $v === '' ? self::PENDING_TEXT : $v;
    }

    /** @return array<int,array{title:string,qty:int,price:int}> */
    public static function items($raw): array
    {
        $list = is_string($raw) ? json_decode($raw, true) : $raw;
        if (!is_array($list)) return [];
        $out = [];
        foreach ($list as $it) {
            if (!is_array($it)) continue;
            $title = trim((string) ($it['title'] ?? $it['name'] ?? 'کالا'));
            $qty = (int) ($it['qty'] ?? $it['quantity'] ?? 1);
            $price = (int) round((float) ($it['price'] ?? 0));
            if ($qty < 1) $qty = 1;
            $out[] = ['title' => $title === '' ? 'کالا' : $title, 'qty' => $qty, 'price' => $price];
        }
        return $out;
    }

    public static function subtotal($raw): int
    {
        $sum = 0;
        foreach (self::items($raw) as $it) $sum += $it['qty'] * $it['price'];
        return $sum;
    }

    // ── HTML ────────────────────────────────────────────────────

    /**
     * @param array<string,mixed> $order  ردیف سفارش (همان چیزی که در دیتابیس است)
     * @param array<string,mixed> $identity  خروجی ShopIdentity::presentPublic()
     * @param array<string,mixed> $opts     gatewayLabel, printable, url
     */
    public static function html(array $order, array $identity, array $opts = []): string
    {
        $id = (string) ($order['id'] ?? '');
        $created = (string) ($order['created_at'] ?? '');
        $statusKey = strtolower((string) ($order['status'] ?? 'pending'));
        $statusText = self::STATUS[$statusKey] ?? ($statusKey !== '' ? $statusKey : self::STATUS['pending']);

        $items = self::items($order['items'] ?? []);
        $subtotal = 0;
        $rows = '';
        foreach ($items as $i => $it) {
            $line = $it['qty'] * $it['price'];
            $subtotal += $line;
            $rows .= '<tr>'
                . '<td class="c">' . self::faNum($i + 1) . '</td>'
                . '<td>' . self::e($it['title']) . '</td>'
                . '<td class="c">' . self::faNum($it['qty']) . '</td>'
                . '<td class="ltr">' . self::money($it['price']) . '</td>'
                . '<td class="ltr">' . self::money($line) . '</td>'
                . '</tr>';
        }
        if ($rows === '') {
            $rows = '<tr><td colspan="5" class="c muted">کالایی ثبت نشده است.</td></tr>';
        }

        $total = (int) round((float) ($order['total'] ?? 0));
        $shipping = max(0, $total - $subtotal);
        $discount = max(0, $subtotal - $total);
        $hasCoupon = trim((string) ($order['coupon_code'] ?? '')) !== '';
        $discountAmount = (int) ($order['discount_amount'] ?? 0);
        if ($discount === 0 && $discountAmount > 0) $discount = $discountAmount;

        $paid = trim((string) ($order['payment_ref'] ?? '')) !== '' || trim((string) ($order['paid_at'] ?? '')) !== '';
        $gateway = trim((string) ($order['payment_gateway'] ?? ''));
        $gatewayLabel = $gateway !== '' ? (string) (($opts['gatewayLabels'][$gateway] ?? '') ?: $gateway) : '';
        $tracking = trim((string) ($order['tracking_code'] ?? ''));

        $shopName = self::pick($identity, 'store_name');
        $legal = self::pick($identity, 'legal_name');
        $phone = self::pick($identity, 'phone');
        $email = self::pick($identity, 'email');
        $address = self::pick($identity, 'address');
        $nationalId = trim((string) ($identity['national_id'] ?? ''));
        $returnDays = (int) ($identity['return_window_days'] ?? 0);

        $printable = !isset($opts['printable']) || $opts['printable'];
        $printHref = (string) ($opts['url'] ?? '');

        $paymentBlock = $paid
            ? '<span class="chip ok">پرداخت‌شده</span>'
                . '<div class="kv"><span>درگاه</span><b>' . self::e($gatewayLabel !== '' ? $gatewayLabel : '—') . '</b></div>'
                . '<div class="kv"><span>کد مرجع</span><b class="ltr">' . self::e((string) ($order['payment_ref'] ?? '—')) . '</b></div>'
                . ($order['paid_at'] ? '<div class="kv"><span>تاریخ پرداخت</span><b>' . self::jalaliText((string) $order['paid_at']) . '</b></div>' : '')
            : '<span class="chip warn">پرداخت نشده</span>';

        $statusClass = in_array($statusKey, ['delivered', 'shipped', 'processing'], true) ? 'ok'
            : ($statusKey === 'canceled' ? 'bad' : 'warn');

        $title = 'فاکتور سفارش ' . $id;

        return '<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>' . self::e($title) . ' | ' . self::e($shopName) . '</title>
<style>
:root{--ink:#14213d;--muted:#5b6b8c;--line:#dfe6f2;--brand:#1d4ed8;--soft:#f4f7fd}
*{box-sizing:border-box}
body{margin:0;background:var(--soft);color:var(--ink);font-family:Vazirmatn,"Segoe UI",Tahoma,system-ui,sans-serif;line-height:1.8}
.sheet{max-width:820px;margin:24px auto;background:#fff;border:1px solid var(--line);border-radius:16px;padding:32px 28px;box-shadow:0 8px 30px rgba(20,33,61,.08)}
.head{display:flex;flex-wrap:wrap;gap:16px;justify-content:space-between;align-items:flex-start;border-bottom:2px solid var(--brand);padding-bottom:18px;margin-bottom:18px}
.brand{font-size:20px;font-weight:900;color:var(--brand);margin:0 0 6px}
.legal{font-size:12px;color:var(--muted)}
.meta{text-align:left;font-size:12px;color:var(--muted)}
.meta b{color:var(--ink)}
.chip{display:inline-block;font-size:11px;font-weight:700;border-radius:999px;padding:3px 10px;border:1px solid}
.chip.ok{color:#047857;border-color:#a7f3d0;background:#ecfdf5}
.chip.warn{color:#b45309;border-color:#fde68a;background:#fffbeb}
.chip.bad{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:18px 0}
.box{border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.box h3{margin:0 0 8px;font-size:12px;color:var(--muted);font-weight:700}
.box p{margin:0;font-size:13px}
.kv{display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-top:4px}
.kv span{color:var(--muted)}
table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
th,td{padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{background:#f8fafc;font-size:11px;color:var(--muted);font-weight:700}
th:first-child,td:first-child{width:40px}
.c{text-align:center}
.ltr{direction:ltr;text-align:left;white-space:nowrap}
.muted{color:var(--muted)}
.totals{margin-top:14px;margin-right:auto;max-width:320px;font-size:13px}
.totals .row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px dashed var(--line)}
.totals .row.grand{border:0;border-top:2px solid var(--brand);margin-top:6px;padding-top:10px;font-weight:900;font-size:15px}
.note{margin-top:22px;font-size:11.5px;color:var(--muted);border-top:1px solid var(--line);padding-top:14px}
.toolbar{max-width:820px;margin:16px auto 0;display:flex;gap:8px;justify-content:flex-end}
.btn{border:1px solid var(--brand);background:var(--brand);color:#fff;border-radius:10px;padding:9px 16px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit}
.btn.ghost{background:#fff;color:var(--brand)}
.foot{margin-top:16px;font-size:11px;color:var(--muted);text-align:center}
@media print{
  body{background:#fff}
  .sheet{margin:0;border:0;box-shadow:none;border-radius:0;padding:0}
  .toolbar{display:none}
  @page{size:A4;margin:14mm}
}
@media (max-width:640px){.grid{grid-template-columns:1fr}.sheet{padding:20px 16px;margin:10px}}
</style>
</head>
<body>
' . ($printable ? '<div class="toolbar">'
    . '<button class="btn ghost" onclick="window.close()">بستن</button>'
    . '<button class="btn" onclick="window.print()">چاپ / ذخیرهٔ PDF</button>'
    . '</div>' : '') . '
<div class="sheet">
  <div class="head">
    <div>
      <h1 class="brand">' . self::e($shopName) . '</h1>
      <div class="legal">' . self::e($legal) . '</div>
      <div class="legal">' . self::e($address) . '</div>
      <div class="legal">تلفن: ' . self::faNum(self::e($phone)) . ' — ایمیل: ' . self::e($email) . '</div>
      ' . ($nationalId !== '' ? '<div class="legal">شناسهٔ ملی: ' . self::faNum(self::e($nationalId)) . '</div>' : '') . '
    </div>
    <div class="meta">
      <div><b>فاکتور سفارش</b></div>
      <div class="ltr">#' . self::e($id) . '</div>
      <div>تاریخ: ' . ($created !== '' ? self::jalaliText($created) : '—') . '</div>
      <div style="margin-top:6px"><span class="chip ' . $statusClass . '">' . self::e($statusText) . '</span></div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h3>خریدار</h3>
      <p>' . self::e((string) ($order['user_name'] ?? '—')) . '</p>
      <p class="muted" dir="ltr" style="text-align:right">' . self::faNum(self::e((string) ($order['user_phone'] ?? ''))) . '</p>
      <p class="muted" style="margin-top:6px">' . nl2br(self::e((string) ($order['address'] ?? '—'))) . '</p>
    </div>
    <div class="box">
      <h3>پرداخت و ارسال</h3>
      ' . $paymentBlock . '
      ' . (!empty($order['delivery_slot']) ? '<div class="kv"><span>زمان ارسال</span><b>' . self::e((string) $order['delivery_slot']) . '</b></div>' : '') . '
      ' . ($tracking !== '' ? '<div class="kv"><span>کد رهگیری</span><b class="ltr">' . self::e($tracking) . '</b></div>' : '') . '
    </div>
  </div>

  <table>
    <thead><tr>
      <th>#</th><th>کالا</th><th class="c">تعداد</th><th class="ltr">قیمت واحد</th><th class="ltr">جمع</th>
    </tr></thead>
    <tbody>' . $rows . '</tbody>
  </table>

  <div class="totals">
    <div class="row"><span>جمع کالاها</span><b>' . self::money($subtotal) . '</b></div>
    ' . ($shipping > 0 ? '<div class="row"><span>هزینهٔ ارسال</span><b>' . self::money($shipping) . '</b></div>' : '') . '
    ' . ($discount > 0 ? '<div class="row"><span>تخفیف' . ($hasCoupon ? ' (' . self::e((string) $order['coupon_code']) . ')' : '') . '</span><b>− ' . self::money($discount) . '</b></div>' : '') . '
    <div class="row grand"><span>مبلغ کل</span><b>' . self::money($total) . '</b></div>
  </div>

  <div class="note">
    <p style="margin:0 0 6px">این برگه رسید خرید و صورتحساب سفارش است، نه سند مالیاتی.</p>
    ' . ($returnDays > 0 ? '<p style="margin:0 0 6px">مهلت مرجوعی: ' . self::faNum($returnDays) . ' روز پس از تحویل، با شرط نو بودن کالا و سالم بودن بسته‌بندی.</p>' : '') . '
    <p style="margin:0">پیگیری سفارش از بخش «سفارش‌های من» در سایت، یا از راه‌های تماس بالا.</p>
  </div>
  <div class="foot">شمارهٔ سند: <span class="ltr">' . self::e($id) . '</span> — ' . self::e($shopName) . '</div>
</div>
</body>
</html>';
    }
}
