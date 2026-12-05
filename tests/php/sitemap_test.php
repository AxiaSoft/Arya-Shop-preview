<?php
// تست نقشهٔ سایت — بدون دیتابیس.
// اجرا: node /tmp/audit/php_any.mjs tests/php/sitemap_test.php includes/sitemap.php includes/compat.php

define('ARYA_GUARD', 1);
require __DIR__ . '/../../includes/compat.php';
require __DIR__ . '/../../includes/sitemap.php';

$pass = 0; $fail = 0;
function check(string $label, $actual, $expected): void {
    global $pass, $fail;
    if ($actual === $expected) { $pass++; echo "PASS $label\n"; return; }
    $fail++;
    echo "FAIL $label — expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n";
}

$xml = Sitemap::xml('https://shop.test', [['id' => 'p1'], ['id' => 'p2']], [['id' => 'a1', 'created_at' => '2026-11-02 10:00:00']]);
check('xml declaration', str_starts_with($xml, '<?xml version="1.0" encoding="UTF-8"?>'), true);
check('urlset namespace', str_contains($xml, 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'), true);
check('closes urlset', str_ends_with(trim($xml), '</urlset>'), true);
check('home url', str_contains($xml, '<loc>https://shop.test/</loc>'), true);
check('shop page', str_contains($xml, '<loc>https://shop.test/shop</loc>'), true);
check('legal pages present', str_contains($xml, '/terms</loc>') && str_contains($xml, '/privacy</loc>'), true);
check('product urls', str_contains($xml, '<loc>https://shop.test/product?id=p1</loc>') && str_contains($xml, 'product?id=p2'), true);
check('article url', str_contains($xml, '<loc>https://shop.test/article?id=a1</loc>'), true);
check('article lastmod from created_at', str_contains($xml, '<lastmod>2026-11-02</lastmod>'), true);
check('no admin url', str_contains($xml, '/admin'), false);
check('valid priorities', preg_match('/<priority>0\.\d<\/priority>/', $xml), 1);

// دامنه ندارد → هیچ آدرس جعلی
$empty = Sitemap::xml('', [['id' => 'p1']]);
check('no domain → empty urlset', str_contains($empty, '<loc>'), false);
check('empty still valid xml', str_contains($empty, '<urlset') && str_contains($empty, '</urlset>'), true);

// دامنهٔ بی‌پروتکل پذیرفته نمی‌شود
$invalid = Sitemap::xml('shop.test', [['id' => 'p1']]);
check('scheme-less base produces no links', str_contains($invalid, '<loc>'), false);

// دامنه با اسلش انتهایی
$slash = Sitemap::xml('https://shop.test/', []);
check('trailing slash normalised', str_contains($slash, '<loc>https://shop.test/shop</loc>') && !str_contains($slash, 'shop.test//'), true);

// شناسه‌ها باید encode و escape شوند
$weird = Sitemap::xml('https://shop.test', [['id' => 'a&b c']], []);
check('id url-encoded in loc', str_contains($weird, 'product?id=a%26b%20c'), true);
check('raw ampersand never breaks xml', str_contains($weird, 'a&b c'), false);

// تکرار حذف می‌شود
$dupe = Sitemap::xml('https://shop.test', [['id' => 'same'], ['id' => 'same']], []);
check('duplicate product appears once', substr_count($dupe, 'product?id=same'), 1);

// خروجی برای بازکردن در مرورگر
check('content looks like sitemap', str_contains($xml, '<changefreq>'), true);

echo "\n" . ($pass + $fail) . " checks, $fail failure(s)\n";
exit($fail === 0 ? 0 : 1);
