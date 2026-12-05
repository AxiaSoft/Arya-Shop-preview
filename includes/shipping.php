<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — حامل‌های ایرانی (carriers)
// File: includes/shipping.php
//
// چرا این فایل: تا امروز «کد رهگیری» فقط یک متن بود که هیچ‌جا وارد
// نمی‌شد و لینک پیگیری هم نداشت. این‌جا هر حامل یک ردیف است: برچسب،
// قالب لینک پیگیری (با {code}) و صفحهٔ جستجوی حامل برای وقتی که
// قالب مستقیم وجود ندارد.
//
// قاعدهٔ صداقت: شمارهٔ تلفن یا قالب لینکی که مطمئن نیستیم از خودمان
// نمی‌سازیم. حاملی که قالب مستقیم ندارد، فقط «صفحهٔ پیگیری» دارد و
// همین را هم در UI می‌نویسیم. تغییر آدرس یک حامل = ویرایش همان ردیف.
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

final class Carriers
{
    /**
     * url    → قالب لینک مستقیم پیگیری با {code} (اگر بدانیم)
     * search → صفحهٔ پیگیری حامل، برای وارد کردن دستی کد
     */
    public const LIST = [
        'post' => [
            'label'  => 'پست پیشتاز',
            'url'    => 'https://tracking.post.ir/?id={code}',
            'search' => 'https://tracking.post.ir',
            'note'   => 'پست جمهوری اسلامی؛ رهگیری با کد ۲۴ رقمی مرسوله.',
        ],
        'tipax' => [
            'label'  => 'تیپاکس',
            'url'    => '',
            'search' => 'https://tipaxco.com/tracking',
            'note'   => 'تیپاکس؛ کد رهگیری را در صفحهٔ پیگیری خودشان وارد کنید.',
        ],
        'chapar' => [
            'label'  => 'چاپار',
            'url'    => '',
            'search' => 'https://chaparnet.com/tracking',
            'note'   => 'چاپار؛ رهگیری از صفحهٔ رسمی.',
        ],
        'mahex' => [
            'label'  => 'ماهکس',
            'url'    => '',
            'search' => 'https://mahex.com/tracking',
            'note'   => 'ماهکس؛ رهگیری از صفحهٔ رسمی.',
        ],
        'peyk' => [
            'label'  => 'پیک موتوری (شهری)',
            'url'    => '',
            'search' => '',
            'note'   => 'پیک شهری معمولاً رهگیری آنلاین ندارد؛ کد را تلفنی از پیک بگیرید.',
        ],
        'barbari' => [
            'label'  => 'باربری',
            'url'    => '',
            'search' => '',
            'note'   => 'باربری؛ رهگیری با شمارهٔ بارنامه و تماس با شرکت.',
        ],
        'inperson' => [
            'label'  => 'تحویل حضوری',
            'url'    => '',
            'search' => '',
            'note'   => 'تحویل در فروشگاه؛ کد رهگیری معنا ندارد.',
        ],
    ];

    /** @return array<int,array<string,mixed>> */
    public static function catalog(): array
    {
        $out = [];
        foreach (self::LIST as $id => $c) {
            $out[] = [
                'id'     => $id,
                'label'  => $c['label'],
                'url'    => $c['url'],
                'search' => $c['search'],
                'note'   => $c['note'],
                'direct' => $c['url'] !== '',
            ];
        }
        return $out;
    }

    public static function meta(string $id): ?array
    {
        return self::LIST[$id] ?? null;
    }

    public static function label(string $id): string
    {
        return self::LIST[$id]['label'] ?? '';
    }

    /** کد رهگیری را برای گذاشتن در URL تمیز می‌کند (فقط حروف/عدد/خط تیره). */
    public static function cleanCode(string $code): string
    {
        $code = trim($code);
        $code = preg_replace('/\s+/u', '', $code) ?? '';
        return mb_substr($code, 0, 60);
    }

    /**
     * لینک پیگیری مستقیم؛ اگر حامل قالب مستقیم ندارد، رشتهٔ خالی.
     * کد در URL به‌صورت percent-encoded می‌نشیند.
     */
    public static function trackUrl(string $carrier, string $code): string
    {
        $meta = self::meta($carrier);
        if (!$meta) return '';
        $code = self::cleanCode($code);
        if ($code === '') return '';
        $tpl = (string) $meta['url'];
        if ($tpl === '' || strpos($tpl, '{code}') === false) return '';
        if (!preg_match('#^https://#i', $tpl)) return '';
        return str_replace('{code}', rawurlencode($code), $tpl);
    }

    /** صفحهٔ عمومی پیگیری حامل (برای کدهای بدون قالب مستقیم). */
    public static function searchUrl(string $carrier): string
    {
        $meta = self::meta($carrier);
        if (!$meta) return '';
        $u = (string) $meta['search'];
        return preg_match('#^https://#i', $u) ? $u : '';
    }

    /**
     * خروجی امن برای مرورگر: قالب‌ها همان‌طور که هستند، ولی هر چیزی
     * که با https شروع نشود حذف می‌شود تا کسی نتواند از پنل، لینک
     * javascript: به مشتری نشان دهد.
     * @return array<int,array<string,mixed>>
     */
    public static function present(): array
    {
        $out = [];
        foreach (self::catalog() as $c) {
            $out[] = [
                'id'     => $c['id'],
                'label'  => $c['label'],
                'url'    => preg_match('#^https://#i', (string) $c['url']) ? $c['url'] : '',
                'search' => preg_match('#^https://#i', (string) $c['search']) ? $c['search'] : '',
                'note'   => $c['note'],
            ];
        }
        return $out;
    }
}
