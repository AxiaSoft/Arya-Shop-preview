<?php
// تست هویت فروشگاه — بدون دیتابیس، فقط منطق اعتبارسنجی/نمایش.
// اجرا: node /tmp/audit/php_any.mjs tests/php/shop_identity_test.php includes/shop_identity.php

define('ARYA_GUARD', 1);
define('ARYA_RETURN_WINDOW_DAYS', 7);
require __DIR__ . '/../../includes/compat.php';   // mbstring polyfills when absent
require __DIR__ . '/../../includes/shop_identity.php';

$pass = 0; $fail = 0;
function check(string $label, $actual, $expected): void {
    global $pass, $fail;
    if ($actual === $expected) { $pass++; echo "PASS $label\n"; return; }
    $fail++;
    echo "FAIL $label — expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n";
}
/** validate() که خطا را به‌جای exit پرتاب می‌کند. */
function v(array $in, array $cur = []): array {
    $err = null;
    $out = ShopIdentity::validate($in, array_merge(ShopIdentity::defaults(), $cur), function ($m) use (&$err) { $err = $m; });
    return $err === null ? ['ok' => true, 'data' => $out] : ['ok' => false, 'err' => $err];
}

// ── پیش‌فرض‌ها ─────────────────────────────────────────────────
$d = ShopIdentity::defaults();
check('default return window follows constant', $d['return_window_days'], 7);
check('default legal name empty', $d['legal_name'], '');
check('storage key', ShopIdentity::STORAGE_KEY, 'shop_identity');

// ── ایمیل ────────────────────────────────────────────────────
check('valid email', v(['email' => 'shop@example.com'])['ok'], true);
check('invalid email rejected', v(['email' => 'shop@'])[ 'ok'], false);
check('empty email allowed', v(['email' => ''])['ok'], true);
check('email trimmed', v(['email' => '  a@b.co  '])['data']['email'], 'a@b.co');

// ── تلفن ─────────────────────────────────────────────────────
check('phone with separators ok', v(['phone' => '021-1234-5678'])['ok'], true);
check('persian digits phone ok', v(['phone' => '۰۲۱۱۲۳۴۵۶۷۸'])['ok'], true);
check('persian digits normalised', v(['phone' => '۰۲۱۱۲۳۴۵۶۷۸'])['data']['phone'], '02112345678');
check('letters in phone rejected', v(['phone' => 'abc123'])['ok'], false);
check('short phone rejected', v(['phone' => '123'])['ok'], false);

// ── شناسهٔ ملی ───────────────────────────────────────────────
check('national id with separators ok', v(['national_id' => '123-456-7890'])['ok'], true);
check('national id separators stripped', v(['national_id' => '123-456-7890'])['data']['national_id'], '1234567890');
check('national id short rejected', v(['national_id' => '123456789'])['ok'], false);
check('national id long rejected', v(['national_id' => '12345678901'])['ok'], false);
check('national id empty ok', v(['national_id' => ''])['ok'], true);
check('national id persian digits', v(['national_id' => '۱۲۳۴۵۶۷۸۹۰'])['data']['national_id'], '1234567890');

// ── لینک‌ها ──────────────────────────────────────────────────
check('https social ok', v(['instagram' => 'https://instagram.com/shop'])['ok'], true);
check('javascript: rejected', v(['instagram' => 'javascript:alert(1)'])['ok'], false);
check('bare domain rejected', v(['telegram' => 't.me/shop'])['ok'], false);
check('http enamad ok', v(['enamad_url' => 'http://enamad.ir/x'])['ok'], true);
check('long url rejected', v(['whatsapp' => 'https://wa.me/' . str_repeat('9', 260)])['ok'], false);

// ── مهلت مرجوعی ──────────────────────────────────────────────
check('window 0 ok', v(['return_window_days' => 0])['ok'], true);
check('window 90 ok', v(['return_window_days' => 90])['ok'], true);
check('window 91 rejected', v(['return_window_days' => 91])['ok'], false);
check('window negative rejected', v(['return_window_days' => -1])['ok'], false);
check('window float rejected', v(['return_window_days' => '7.5'])['ok'], false);
check('window numeric string ok', v(['return_window_days' => '14'])['data']['return_window_days'], 14);

// ── طول متن‌ها و partial update ───────────────────────────────
check('store name capped', v(['store_name' => str_repeat('ا', 130)])['ok'], false);
check('partial update keeps current', v(['phone' => '02100000000'], ['email' => 'x@y.co'])['data']['email'], 'x@y.co');
check('absent field not cleared', v(['phone' => '02100000000'], ['legal_name' => 'شرکت آریا'])['data']['legal_name'], 'شرکت آریا');

// ── نمایش ────────────────────────────────────────────────────
$full = ['store_name' => 'آریا', 'legal_name' => 'شرکت آریا', 'email' => 'a@b.co', 'phone' => '02100000000', 'address' => 'تهران', 'return_window_days' => 14];
check('complete when required filled', ShopIdentity::presentPublic($full)['complete'], true);
check('missing none', ShopIdentity::presentPublic($full)['missing'], []);
$partial = ['legal_name' => 'شرکت آریا'];
check('missing lists 3 fields', ShopIdentity::presentPublic($partial)['missing'], ['email', 'phone', 'address']);
check('not complete', ShopIdentity::presentPublic($partial)['complete'], false);
check('public window int', ShopIdentity::presentPublic($full)['return_window_days'], 14);
check('public has no fields key', array_key_exists('fields', ShopIdentity::presentPublic($full)), false);
check('admin has fields list', in_array('legal_name', ShopIdentity::presentAdmin($full)['fields'], true), true);
check('admin has labels', ShopIdentity::presentAdmin($full)['labels']['email'], 'ایمیل');
check('admin exposes updated_at key', array_key_exists('updated_at', ShopIdentity::presentAdmin($full)), true);
$publicKeys = array_keys(ShopIdentity::presentPublic($full));
sort($publicKeys);
$expected = ShopIdentity::FIELDS; sort($expected);
$expected = array_merge($expected, ['complete', 'missing']);
sort($expected);
check('public payload keys exact', $publicKeys, $expected);
check('persian digits converter', ShopIdentity::toAsciiDigits('۰۱۲۳'), '0123');

echo "\n" . ($pass + $fail) . " checks, $fail failure(s)\n";
exit($fail === 0 ? 0 : 1);
