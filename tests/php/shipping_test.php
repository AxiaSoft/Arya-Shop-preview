<?php
// تست حامل‌ها — بدون شبکه و بدون دیتابیس.
// اجرا: node /tmp/audit/php_any.mjs tests/php/shipping_test.php includes/shipping.php includes/compat.php

define('ARYA_GUARD', 1);
require __DIR__ . '/../../includes/compat.php';
require __DIR__ . '/../../includes/shipping.php';

$pass = 0; $fail = 0;
function check(string $label, $actual, $expected): void {
    global $pass, $fail;
    if ($actual === $expected) { $pass++; echo "PASS $label\n"; return; }
    $fail++;
    echo "FAIL $label — expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n";
}

// ── رجیستری ─────────────────────────────────────────────────
$cat = Carriers::catalog();
check('catalog is not empty', count($cat) >= 5, true);
$ids = array_column($cat, 'id');
check('ids unique', count($ids), count(array_unique($ids)));
foreach (['post', 'tipax', 'chapar', 'mahex', 'peyk'] as $id) {
    check("catalog has $id", in_array($id, $ids, true), true);
}
check('every carrier has a label', count(array_filter($cat, fn($c) => trim($c['label']) !== '')) === count($cat), true);
check('every carrier has a note', count(array_filter($cat, fn($c) => trim($c['note']) !== '')) === count($cat), true);

// فقط https؛ هیچ قالب ناامن در رجیستری نیست
$bad = array_filter($cat, fn($c) => ($c['url'] !== '' && !preg_match('#^https://#', $c['url']))
    || ($c['search'] !== '' && !preg_match('#^https://#', $c['search'])));
check('all urls are https', count($bad), 0);

// ── لینک مستقیم ────────────────────────────────────────────
check('post template has {code}', strpos(Carriers::meta('post')['url'], '{code}') !== false, true);
check('track url replaces code', Carriers::trackUrl('post', '123456789012345678901234'), 'https://tracking.post.ir/?id=123456789012345678901234');
check('code is url-encoded', Carriers::trackUrl('post', 'ab&cd'), 'https://tracking.post.ir/?id=ab%26cd');
check('spaces are stripped from code', Carriers::trackUrl('post', '12 34'), 'https://tracking.post.ir/?id=1234');
check('empty code → no url', Carriers::trackUrl('post', '   '), '');
check('unknown carrier → no url', Carriers::trackUrl('nope', '1234'), '');
check('carrier without template → empty', Carriers::trackUrl('tipax', '1234'), '');
check('search url for tipax', Carriers::searchUrl('tipax'), 'https://tipaxco.com/tracking');
check('no search url for peyk', Carriers::searchUrl('peyk'), '');
check('unknown carrier label is empty', Carriers::label('nope'), '');
check('label of post', Carriers::label('post'), 'پست پیشتاز');

// ── پاک‌سازی کد ─────────────────────────────────────────────
check('cleanCode trims', Carriers::cleanCode('  ABC-123  '), 'ABC-123');
check('cleanCode drops inner spaces', Carriers::cleanCode('A B C'), 'ABC');
check('cleanCode caps length', mb_strlen(Carriers::cleanCode(str_repeat('۹', 200))), 60);
check('cleanCode keeps persian digits', Carriers::cleanCode('۱۲۳۴'), '۱۲۳۴');

// ── خروجی مرورگر ───────────────────────────────────────────
$pub = Carriers::present();
check('present returns same count', count($pub), count($cat));
$unsafe = array_filter($pub, fn($c) => ($c['url'] !== '' && strpos($c['url'], 'https://') !== 0)
    || ($c['search'] !== '' && strpos($c['search'], 'https://') !== 0));
check('present strips non-https urls', count($unsafe), 0);
check('present keeps labels', count(array_filter($pub, fn($c) => $c['label'] !== '')) === count($pub), true);

echo "\n" . ($pass + $fail) . " checks, $fail failure(s)\n";
exit($fail === 0 ? 0 : 1);
