<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — نقشهٔ سایت (sitemap.xml)
// File: includes/sitemap.php
//
// آدرس‌ها واقعی‌اند (`/shop`، `/blog`، `/product`، …) و حالا از دیتابیس
// هم ساخته می‌شوند: صفحه‌های ثابت + محصول‌ها + مقاله‌های منتشرشده.
//
// قواعد:
//   • خروجی XML ۱٫۰ با namespace استاندارد sitemap است.
//   • شناسهٔ محصول/مقاله با urlencode می‌رود و همهٔ مقادیر XML-escape می‌شوند.
//   • بدون دامنه هیچ لینکی ساخته نمی‌شود؛ base خالی → urlset خالی (هیچ آدرس
//     جعلی مثل example.com در خروجی نمی‌نشیند).
//   • سقف ۵٬۰۰۰ آدرس و محدودیت آپلود ۵۰ هزار، طبق استاندارد.
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

final class Sitemap
{
    public const LIMIT = 5000;

    /** صفحه‌های ثابت ویترین (بدون شناسه). */
    public const PAGES = [
        '/'         => ['daily', '1.0'],
        '/shop'     => ['daily', '0.9'],
        '/blog'     => ['weekly', '0.7'],
        '/about'    => ['monthly', '0.5'],
        '/terms'    => ['yearly', '0.3'],
        '/privacy'  => ['yearly', '0.3'],
        '/returns'  => ['monthly', '0.4'],
    ];

    private static function e(string $v): string
    {
        return htmlspecialchars($v, ENT_QUOTES | ENT_XML1 | ENT_SUBSTITUTE, 'UTF-8');
    }

    private static function url(string $base, string $path): string
    {
        return $base . ($path === '/' ? '/' : '/' . ltrim($path, '/'));
    }

    /**
     * @param array<int,mixed> $products هر آیتم با کلید id
     * @param array<int,mixed> $posts    هر آیتم با کلید id (و اختیاری updated_at/created_at)
     * @param array<string,array{0:string,1:string}>|null $pages
     */
    public static function xml(string $base, array $products = [], array $posts = [], ?array $pages = null, ?string $lastmod = null): string
    {
        $base = rtrim(trim($base), '/');
        $pages = $pages ?? self::PAGES;
        $lastmod = $lastmod !== null && $lastmod !== '' ? $lastmod : gmdate('Y-m-d');

        $out = '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
            . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";

        if ($base !== '' && preg_match('#^https?://#i', $base)) {
            $seen = [];
            $count = 0;

            foreach ($pages as $path => $meta) {
                if ($count >= self::LIMIT) break;
                $loc = self::url($base, (string) $path);
                $seen[$loc] = true;
                $out .= "  <url>\n"
                    . '    <loc>' . self::e($loc) . "</loc>\n"
                    . '    <lastmod>' . self::e($lastmod) . "</lastmod>\n"
                    . '    <changefreq>' . self::e((string) ($meta[0] ?? 'monthly')) . "</changefreq>\n"
                    . '    <priority>' . self::e((string) ($meta[1] ?? '0.5')) . "</priority>\n"
                    . "  </url>\n";
                $count++;
            }

            foreach ($products as $p) {
                if ($count >= self::LIMIT) break;
                $id = is_array($p) ? (string) ($p['id'] ?? '') : (string) $p;
                if ($id === '') continue;
                $loc = $base . '/product?id=' . rawurlencode($id);
                if (isset($seen[$loc])) continue;
                $seen[$loc] = true;
                $out .= "  <url>\n    <loc>" . self::e($loc) . "</loc>\n"
                    . '    <changefreq>weekly</changefreq>' . "\n"
                    . '    <priority>0.8</priority>' . "\n  </url>\n";
                $count++;
            }

            foreach ($posts as $post) {
                if ($count >= self::LIMIT) break;
                $id = is_array($post) ? (string) ($post['id'] ?? '') : (string) $post;
                if ($id === '') continue;
                $loc = $base . '/article?id=' . rawurlencode($id);
                if (isset($seen[$loc])) continue;
                $seen[$loc] = true;
                $when = is_array($post) ? (string) ($post['updated_at'] ?? $post['created_at'] ?? '') : '';
                $out .= "  <url>\n    <loc>" . self::e($loc) . "</loc>\n";
                if (preg_match('/^\d{4}-\d{2}-\d{2}/', $when)) {
                    $out .= '    <lastmod>' . self::e(substr($when, 0, 10)) . "</lastmod>\n";
                }
                $out .= "    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>\n";
                $count++;
            }
        }

        $out .= "</urlset>\n";
        return $out;
    }
}
