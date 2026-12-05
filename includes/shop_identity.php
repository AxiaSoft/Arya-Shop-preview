<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — Shop identity & contact settings
// File: includes/shop_identity.php
//
// هویت فروشنده، راه‌های تماس، ساعات پاسخگویی و مهلت مرجوعی.
// این‌ها همان چیزهایی هستند که هم فوتر سایت و هم صفحه‌های حقوقی
// (قوانین، حریم خصوصی، بازگشت کالا، درباره ما) از آن‌ها تغذیه
// می‌شوند؛ پیش از پر شدن، به‌جای دادهٔ ساختگی «در حال تکمیل»
// نمایش داده می‌شود.
//
// ذخیره‌سازی: کلید shop_identity در جدول settings (JSON).
// اعتبارسنجی بدون دیتابیس قابل تست است: validate() فقط با آرایه
// ورودی و مقادیر فعلی کار می‌کند.
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

class ShopIdentity
{
    public const PENDING = 'در حال تکمیل';
    public const STORAGE_KEY = 'shop_identity';

    /** فیلدهایی که در پنل مدیریت ویرایش می‌شوند (به همین ترتیب). */
    public const FIELDS = [
        'store_name', 'legal_name', 'national_id', 'email', 'phone', 'address',
        'working_hours', 'return_window_days',
        'instagram', 'telegram', 'whatsapp', 'enamad_url', 'samandehi_url',
    ];

    /** چهار فیلدی که بدون آن‌ها سایت نباید «کامل» به نظر برسد. */
    public const REQUIRED = ['legal_name', 'email', 'phone', 'address'];

    /** برچسب فارسی هر فیلد — برای پیام‌های خطا و فهرست موارد ناقص. */
    public const LABELS = [
        'store_name'         => 'نام نمایشی فروشگاه',
        'legal_name'         => 'نام رسمی فروشنده',
        'national_id'        => 'شناسهٔ ملی',
        'email'              => 'ایمیل',
        'phone'              => 'تلفن',
        'address'            => 'نشانی',
        'working_hours'      => 'ساعات پاسخگویی',
        'return_window_days' => 'مهلت مرجوعی (روز)',
        'instagram'          => 'اینستاگرام',
        'telegram'           => 'تلگرام',
        'whatsapp'           => 'واتس‌اپ',
        'enamad_url'         => 'لینک اینماد',
        'samandehi_url'      => 'لینک ساماندهی',
    ];

    public static function defaults(): array
    {
        $window = defined('ARYA_RETURN_WINDOW_DAYS') ? (int) ARYA_RETURN_WINDOW_DAYS : 7;
        return [
            'store_name'         => '',
            'legal_name'         => '',
            'national_id'        => '',
            'email'              => '',
            'phone'              => '',
            'address'            => '',
            'working_hours'      => '',
            'return_window_days' => max(0, min(90, $window)),
            'instagram'          => '',
            'telegram'           => '',
            'whatsapp'           => '',
            'enamad_url'         => '',
            'samandehi_url'      => '',
            'updated_at'         => null,
        ];
    }

    /** خواندن از settings + ادغام با پیش‌فرض‌ها (هرگز خطا نمی‌دهد). */
    public static function load(): array
    {
        $out = self::defaults();
        if (!function_exists('ary_setting_get')) return $out;
        $raw = ary_setting_get(self::STORAGE_KEY);
        if (!is_string($raw) || $raw === '') return $out;
        $j = json_decode($raw, true);
        if (!is_array($j)) return $out;
        foreach (self::FIELDS as $f) {
            if (array_key_exists($f, $j)) $out[$f] = $j[$f];
        }
        if (!empty($j['updated_at'])) $out['updated_at'] = (string) $j['updated_at'];
        return $out;
    }

    public static function save(array $data): void
    {
        $data['updated_at'] = gmdate('c');
        if (function_exists('ary_setting_set')) {
            ary_setting_set(self::STORAGE_KEY, json_encode($data, JSON_UNESCAPED_UNICODE));
        }
    }

    /**
     * اعتبارسنجی و نرمال‌سازی. کلیدهای غایب مقدار فعلی را حفظ می‌کنند
     * تا پنل بتواند تک‌فیلدی هم ذخیره کند.
     *
     * @param callable|null $fail اگر داده شود، پیام خطا به آن پاس می‌شود
     *                           (تست)؛ در غیر این صورت fail() خود Db.php.
     */
    public static function validate(array $in, array $current, ?callable $fail = null): array
    {
        $boom = function (string $msg) use ($fail): void {
            if ($fail !== null) { $fail($msg); return; }
            fail($msg, 422);
        };

        $out = [];
        foreach (self::FIELDS as $f) {
            $out[$f] = array_key_exists($f, $current) ? $current[$f] : (self::defaults()[$f] ?? '');
        }

        // ── متن‌های ساده ────────────────────────────────────────
        $texts = [
            'store_name'    => 120,
            'legal_name'    => 160,
            'address'       => 300,
            'working_hours' => 120,
        ];
        foreach ($texts as $field => $max) {
            if (!array_key_exists($field, $in)) continue;
            $v = $in[$field];
            if (!is_string($v) && !is_int($v) && !is_float($v)) {
                $boom(self::LABELS[$field] . ' باید متن باشد.');
            }
            $v = trim(preg_replace('/\s+/u', ' ', (string) $v));
            if (mb_strlen($v) > $max) {
                $boom(self::LABELS[$field] . ' حداکثر ' . $max . ' کاراکتر است.');
            }
            $out[$field] = $v;
        }

        // ── ایمیل ──────────────────────────────────────────────
        if (array_key_exists('email', $in)) {
            $e = trim((string) $in['email']);
            if ($e !== '' && (!filter_var($e, FILTER_VALIDATE_EMAIL) || mb_strlen($e) > 190)) {
                $boom('ایمیل معتبر نیست.');
            }
            $out['email'] = $e;
        }

        // ── تلفن: رقم، +، -، پرانتز و فاصله ────────────────────
        if (array_key_exists('phone', $in)) {
            $p = trim((string) $in['phone']);
            $p = self::toAsciiDigits($p);
            if ($p !== '' && (!preg_match('/^[0-9+()\-\s]{6,24}$/', $p) || strlen(preg_replace('/\D/', '', $p)) < 6)) {
                $boom('تلفن معتبر نیست (فقط رقم و + - ( ) و فاصله، حداقل ۶ رقم).');
            }
            $out['phone'] = $p;
        }

        // ── شناسهٔ ملی: دقیقاً ۱۰ رقم؛ جداکننده‌ها اول حذف می‌شوند ─
        if (array_key_exists('national_id', $in)) {
            $n = self::toAsciiDigits((string) $in['national_id']);
            $digits = preg_replace('/\D/', '', $n);
            if ($digits !== '' && strlen($digits) !== 10) {
                $boom('شناسهٔ ملی باید دقیقاً ۱۰ رقم باشد.');
            }
            $out['national_id'] = $digits;
        }

        // ── لینک‌ها: فقط http/https ────────────────────────────
        foreach (['instagram', 'telegram', 'whatsapp', 'enamad_url', 'samandehi_url'] as $field) {
            if (!array_key_exists($field, $in)) continue;
            $u = trim((string) $in[$field]);
            if ($u !== '') {
                $ok = preg_match('#^https?://[^\s<>"\']{4,}$#i', $u) === 1 && mb_strlen($u) <= 255;
                if (!$ok) $boom(self::LABELS[$field] . ' باید با http:// یا https:// شروع شود.');
            }
            $out[$field] = $u;
        }

        // ── مهلت مرجوعی: ۰ تا ۹۰ روز ───────────────────────────
        if (array_key_exists('return_window_days', $in)) {
            $raw = $in['return_window_days'];
            if (!is_numeric($raw) || (float) $raw != (int) $raw) {
                $boom('مهلت مرجوعی باید عدد صحیح باشد.');
            }
            $d = (int) $raw;
            if ($d < 0 || $d > 90) $boom('مهلت مرجوعی باید بین ۰ تا ۹۰ روز باشد.');
            $out['return_window_days'] = $d;
        }

        return $out;
    }

    /**
     * بار عمومی: فقط آنچه سایت لازم دارد — بدون updated_at خام و
     * بدون هیچ کلید مدیریتی.
     */
    public static function presentPublic(array $s): array
    {
        $base = self::defaults();
        $pick = function (string $k) use ($s, $base) {
            $v = array_key_exists($k, $s) ? $s[$k] : ($base[$k] ?? '');
            return is_string($v) ? trim($v) : $v;
        };
        $pub = [];
        foreach (self::FIELDS as $f) $pub[$f] = $pick($f);
        $pub['return_window_days'] = (int) $pick('return_window_days');
        $pub['missing'] = self::missing($s);
        $pub['complete'] = $pub['missing'] === [];
        return $pub;
    }

    public static function presentAdmin(array $s): array
    {
        $out = self::presentPublic($s);
        $out['updated_at'] = $s['updated_at'] ?? null;
        $out['fields'] = self::FIELDS;
        $out['labels'] = self::LABELS;
        $out['required'] = self::REQUIRED;
        return $out;
    }

    /** کلید فیلدهای الزامیِ خالی/ناقص. */
    public static function missing(array $s): array
    {
        $miss = [];
        foreach (self::REQUIRED as $f) {
            $v = isset($s[$f]) && is_string($s[$f]) ? trim($s[$f]) : '';
            if ($v === '') $miss[] = $f;
        }
        // شناسهٔ ملی اگر وارد شده باشد باید معتبر بماند (اینجا فقط وجود)
        return $miss;
    }

    /** ارقام فارسی/عربی → لاتین؛ هر چیز دیگری حذف نمی‌شود، فقط تبدیل. */
    public static function toAsciiDigits(string $s): string
    {
        $map = ['۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9',
                '٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9'];
        return strtr($s, $map);
    }
}
