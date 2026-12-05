<?php
// تست پنل ایمیل — بدون دیتابیس و بدون شبکه.
// اجرا: node /tmp/audit/php_any.mjs tests/php/mailer_test.php includes/mailer.php includes/secret.php includes/compat.php

define('ARYA_GUARD', 1);
define('API_SECRET', str_repeat('a1b2c3d4', 8)); // ۶۴ کاراکتر، مثل مقدار نصب‌کننده
require __DIR__ . '/../../includes/compat.php';
require __DIR__ . '/../../includes/secret.php';
require __DIR__ . '/../../includes/mailer.php';

$pass = 0; $fail = 0;
function check(string $label, $actual, $expected): void {
    global $pass, $fail;
    if ($actual === $expected) { $pass++; echo "PASS $label\n"; return; }
    $fail++;
    echo "FAIL $label — expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n";
}

$store = [];
Mailer::$storeGet = function () use (&$store) { return $store['json'] ?? null; };
Mailer::$storeSet = function ($json) use (&$store) { $store['json'] = $json; };

$logs = [];
Mailer::$logSink = function (array $row) use (&$logs) { $logs[] = $row; };

function settings(array $over): void {
    Mailer::$settingsOverride = array_replace(Mailer::defaults(), $over);
    Mailer::flush();
    Mailer::$settingsOverride = array_replace(Mailer::defaults(), $over);
}

// ── پیش‌فرض‌ها ──────────────────────────────────────────────
$d = Mailer::defaults();
check('outbox by default', $d['transport'], 'outbox');
check('disabled by default', $d['enabled'], false);
check('all events on by default', array_sum(array_map('intval', $d['events'])), 4);
check('four events', array_keys($d['events']), ['password_reset', 'order_status', 'ticket_reply', 'test']);
check('port default 587', $d['port'], 587);

// ── ماسک ────────────────────────────────────────────────────
check('mask email', Mailer::maskEmail('sara@shop.test'), 's***@shop.test');
check('short local part', Mailer::maskEmail('ab@x.co'), 'a*@x.co');
check('not an email → stars', Mailer::maskEmail('nope'), '***');
check('empty → stars', Mailer::maskEmail(''), '***');
check('secret mask hides middle', mb_strlen(Secret::mask('smtp-password-1234')), 14);
check('secret mask keeps ends', substr(Secret::mask('abcd1234wxyz'), 0, 4) . substr(Secret::mask('abcd1234wxyz'), -4), 'abcdwxyz');

// ── رمزنگاری ────────────────────────────────────────────────
[$ct, $mode] = Secret::encrypt('p@ssw0rd-SMTP');
check('encrypt returns ciphertext', $ct !== '', true);
check('ciphertext is not plaintext', strpos($ct, 'p@ssw0rd') === false, true);
check('roundtrip', Secret::decrypt($ct, $mode), 'p@ssw0rd-SMTP');
check('mode is a known one', in_array($mode, ['sodium', 'openssl', 'hmac1', 'plain'], true), true);
check('mode is not plain (API_SECRET set)', $mode === 'plain', false);
// دست‌کاری در ciphertext باید رمزگشایی را رد کند (تگ/احراز اصالت)
$raw = base64_decode($ct, true);
$raw[strlen($raw) - 1] = chr(ord($raw[strlen($raw) - 1]) ^ 0x01);
check('tampered ciphertext rejected', Secret::decrypt(base64_encode($raw), $mode), '');
check('garbage → empty', Secret::decrypt('!!!notbase64!!!', 'openssl'), '');

// ── ذخیرهٔ تنظیمات + اعتبارسنجی ──────────────────────────────
$err = null;
$boom = function ($m) use (&$err) { $err = $m; };
function trySave(array $in, &$err): ?array {
    $err = null;
    $out = null;
    try { $out = Mailer::saveSettings($in, function ($m) use (&$err) { $err = $m; }); }
    catch (Throwable $e) { $err = $e->getMessage(); }
    return $out;
}

Mailer::$settingsOverride = null;
$saved = trySave([
    'enabled' => true, 'transport' => 'smtp', 'host' => 'smtp.shop.test', 'port' => 465,
    'encryption' => 'ssl', 'username' => 'shop@shop.test', 'password' => 'Secret#123',
    'from_address' => 'shop@shop.test', 'from_name' => 'فروشگاه آریا',
], $err);
check('save ok', $err, null);
check('saved host', $saved['host'], 'smtp.shop.test');
check('saved port as int', $saved['port'], 465);
check('saved password is decrypted in memory', $saved['password'], 'Secret#123');
check('stored json has no plaintext password', strpos($store['json'] ?? '', 'Secret#123') === false, true);
check('stored json has encrypted password', strpos($store['json'] ?? '', 'password_enc') !== false, true);
check('stored mode is not none', json_decode($store['json'], true)['password_mode'] !== 'none', true);

$present = Mailer::presentSettings();
check('present never carries password', array_key_exists('password', $present), false);
check('present flags hasPassword', $present['hasPassword'], true);
check('present masks preview', strpos($present['passwordPreview'], '•') !== false, true);
check('present exposes event catalog', $present['eventsCatalog']['order_status'], 'وضعیت سفارش');
check('present exposes transports', $present['transports'], ['outbox', 'smtp', 'mail']);

trySave(['transport' => 'carrier-pigeon'], $err);
check('bad transport rejected', $err !== null, true);
trySave(['port' => 0], $err);
check('bad port rejected', $err !== null, true);
trySave(['port' => 99999], $err);
check('port too large rejected', $err !== null, true);
trySave(['transport' => 'smtp', 'host' => ''], $err);
check('smtp without host rejected', $err !== null, true);
trySave(['transport' => 'smtp', 'host' => 'smtp.shop.test', 'from_address' => ''], $err);
check('smtp without sender rejected', $err !== null, true);
trySave(['from_address' => 'not-an-email'], $err);
check('bad sender rejected', $err !== null, true);
trySave(['encryption' => 'rot13'], $err);
check('bad encryption rejected', $err !== null, true);
trySave(['events' => ['order_status' => false]], $err);
check('event switches saved', Mailer::settings()['events']['order_status'], false);

// رمز خالی = بدون تغییر
$before = json_decode($store['json'], true)['password_enc'];
trySave(['username' => 'other@shop.test'], $err);
check('blank password keeps stored one', json_decode($store['json'], true)['password_enc'], $before);
// clear_password
trySave(['clear_password' => true], $err);
check('clear_password wipes it', json_decode($store['json'], true)['password_enc'], '');
check('cleared password decrypts to empty', Mailer::settings()['password'], '');

// ── ترتیب گاردهای ارسال ────────────────────────────────────
$logs = [];
Mailer::$deliver = function () use (&$calls) { global $deliverCalls; $deliverCalls++; return ['ok' => true, 'response' => 'accepted']; };

$deliverCalls = 0;
settings(['transport' => 'outbox']);
$r = Mailer::send('a@b.co', 's', 'b', 'order_status');
check('outbox queues', $r['status'], 'queued');
check('outbox does not deliver', $deliverCalls, 0);

settings(['transport' => 'smtp', 'enabled' => false, 'host' => 'h', 'from_address' => 'a@b.co']);
$r = Mailer::send('a@b.co', 's', 'b', 'test');
check('disabled blocks', $r['status'], 'blocked');
check('disabled logs blocked', end($logs)['status'], 'blocked');

settings(['transport' => 'smtp', 'enabled' => true, 'host' => 'h', 'from_address' => 'a@b.co']);
$r = Mailer::send('bad-address', 's', 'b', 'test');
check('bad recipient fails', $r['status'], 'failed');
check('bad recipient not delivered', $deliverCalls, 0);

settings(['transport' => 'smtp', 'enabled' => true, 'host' => 'h', 'from_address' => 'a@b.co', 'events' => ['order_status' => false, 'test' => true]]);
$r = Mailer::send('a@b.co', 's', 'b', 'order_status');
check('disabled event blocked', $r['status'], 'blocked');
check('disabled event not delivered', $deliverCalls, 0);

settings(['transport' => 'smtp', 'enabled' => true, 'host' => 'h', 'from_address' => 'a@b.co']);
$r = Mailer::send('a@b.co', 's', 'b', 'order_status');
check('enabled event sends', $r['status'], 'sent');
check('delivered once', $deliverCalls, 1);
check('sent logged', end($logs)['status'], 'sent');

Mailer::$deliver = function () { return ['ok' => false, 'response' => 'connect_failed']; };
$r = Mailer::send('a@b.co', 's', 'b', 'test');
check('transport failure surfaces', $r['status'], 'failed');
check('failure message includes reason', strpos($r['message'], 'connect_failed') !== false, true);

$r = Mailer::send('a@b.co', 's', 'b', 'no-such-event');
check('unknown event treated as test', end($logs)['event'], 'test');

check('log rows carry timestamp', isset(end($logs)['created_at']), true);

echo "\n" . ($pass + $fail) . " checks, $fail failure(s)\n";
exit($fail === 0 ? 0 : 1);
