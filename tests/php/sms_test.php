<?php
// تست پنل پیامک — بدون دیتابیس و بدون شبکه.
// اجرا: node /tmp/audit/php_any.mjs tests/php/sms_test.php includes/sms.php includes/secret.php includes/compat.php

define('ARYA_GUARD', 1);
define('API_SECRET', str_repeat('f00dbabe', 8));
require __DIR__ . '/../../includes/compat.php';
require __DIR__ . '/../../includes/secret.php';
require __DIR__ . '/../../includes/sms.php';

$pass = 0; $fail = 0;
function check(string $label, $actual, $expected): void {
    global $pass, $fail;
    if ($actual === $expected) { $pass++; echo "PASS $label\n"; return; }
    $fail++;
    echo "FAIL $label — expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n";
}

$store = [];
Sms::$storeGet = function () use (&$store) { return $store['json'] ?? null; };
Sms::$storeSet = function ($json) use (&$store) { $store['json'] = $json; };
$logs = [];
Sms::$logSink = function (array $row) use (&$logs) { $logs[] = $row; };
$spent = 0;
Sms::$monthSpendFn = function () use (&$spent) { return $spent; };

function settings(array $over): void {
    Sms::$settingsOverride = array_replace(Sms::defaults(), $over);
    Sms::flush();
    Sms::$settingsOverride = array_replace(Sms::defaults(), $over);
}

// ── بخش‌بندی و هزینه ────────────────────────────────────────
check('empty text bills nothing', Sms::segments(''), 0);
check('70 chars = 1 segment', Sms::segments(str_repeat('a', 70)), 1);
check('71 chars = 2 segments', Sms::segments(str_repeat('a', 71)), 2);
check('150 chars @70 = 3', Sms::segments(str_repeat('a', 150), 70), 3);
check('persian text counts characters not bytes', Sms::segments(str_repeat('ا', 70)), 1);
check('whitespace trimmed before counting', Sms::segments('   ' . str_repeat('a', 70) . '   '), 1);

settings(['price_per_sms' => 200]);
check('cost = segments × price', Sms::costFor(str_repeat('a', 150)), 600);
settings(['price_per_sms' => 0]);
check('zero price is free', Sms::costFor(str_repeat('a', 150)), 0);

// ── نرمال‌سازی شماره ────────────────────────────────────────
check('persian digits', Sms::normalizePhone('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789');
check('spaces and dashes', Sms::normalizePhone('0912 345-6789'), '09123456789');
check('+98 prefix', Sms::normalizePhone('+989123456789'), '09123456789');
check('0098 prefix', Sms::normalizePhone('00989123456789'), '09123456789');
check('98 prefix', Sms::normalizePhone('989123456789'), '09123456789');
check('mask phone', Sms::maskPhone('09123456789'), '0912***89');
check('mask short', Sms::maskPhone('123'), '***');

// ── ذخیره و اعتبارسنجی ──────────────────────────────────────
function trySave(array $in, &$err): ?array {
    $err = null;
    try { return Sms::saveSettings($in, function ($m) use (&$err) { $err = $m; }); }
    catch (Throwable $e) { $err = $e->getMessage(); return null; }
}

Sms::$settingsOverride = null;
$ok = trySave([
    'enabled' => true, 'provider' => 'kavenegar', 'api_key' => 'kavenegar-secret-key',
    'sender' => '10004346', 'price_per_sms' => 180, 'monthly_budget' => 50000,
    'chars_per_segment' => 70,
], $err);
check('save ok', $err, null);
check('saved provider', $ok['provider'], 'kavenegar');
check('saved budget as int', $ok['monthly_budget'], 50000);
check('api key decrypted in memory', $ok['api_key'], 'kavenegar-secret-key');
check('stored json has no plain key', strpos($store['json'] ?? '', 'kavenegar-secret-key') === false, true);
check('stored json holds encrypted key', (json_decode($store['json'], true)['api_key_mode'] ?? 'none') !== 'none', true);

$present = Sms::presentSettings();
check('present hides api key', array_key_exists('api_key', $present), false);
check('present flags hasKey', $present['hasKey'], true);
check('present masks key preview', strpos($present['keyPreview'], '•') !== false, true);
check('present lists providers', $present['providers'], ['outbox', 'kavenegar', 'smsir', 'generic']);
check('present exposes event catalog', $present['eventsCatalog']['otp_user'], 'کد تأیید مشتری');

trySave(['provider' => 'carrier-pigeon'], $err);
check('bad provider rejected', $err !== null, true);
trySave(['provider' => 'kavenegar', 'sender' => ''], $err);
check('missing line number rejected', $err !== null, true);
trySave(['provider' => 'generic', 'generic_url' => 'not-a-url'], $err);
check('bad generic url rejected', $err !== null, true);
trySave(['provider' => 'generic', 'generic_url' => 'ftp://x.example/y'], $err);
check('non-http generic url rejected', $err !== null, true);
trySave(['price_per_sms' => -5], $err);
check('negative price rejected', $err !== null, true);
trySave(['price_per_sms' => 999999], $err);
check('absurd price rejected', $err !== null, true);
trySave(['monthly_budget' => -1], $err);
check('negative budget rejected', $err !== null, true);
trySave(['chars_per_segment' => 10], $err);
check('chars below 50 rejected', $err !== null, true);
trySave(['chars_per_segment' => 500], $err);
check('chars above 200 rejected', $err !== null, true);

$keyBefore = json_decode($store['json'], true)['api_key_enc'];
trySave(['sender' => '10009999'], $err);
check('blank key keeps stored one', json_decode($store['json'], true)['api_key_enc'], $keyBefore);
trySave(['clear_key' => true], $err);
check('clear_key wipes it', json_decode($store['json'], true)['api_key_enc'], '');

// ── گاردها و بودجه ──────────────────────────────────────────
$sent = 0;
Sms::$http = function ($url, $headers, $body) use (&$sent) { $sent++; return ['ok' => true, 'response' => 'HTTP 200 ok']; };

$logs = []; $spent = 0;
settings(['provider' => 'outbox']);
$r = Sms::send('09123456789', 'سلام');
check('outbox queues', $r['status'], 'queued');
check('outbox costs nothing', $r['cost'], 0);
check('outbox does not call provider', $sent, 0);

settings(['provider' => 'kavenegar', 'enabled' => false, 'sender' => '1000', 'api_key' => 'k']);
$r = Sms::send('09123456789', 'سلام');
check('disabled blocks', $r['status'], 'blocked');
check('disabled does not call provider', $sent, 0);

settings(['provider' => 'kavenegar', 'enabled' => true, 'sender' => '1000', 'api_key' => 'k', 'price_per_sms' => 100, 'monthly_budget' => 500]);
$spent = 500; // بودجه همین حالا پر است
$r = Sms::send('09123456789', str_repeat('a', 70));
check('budget cap blocks at the limit', $r['status'], 'blocked');
check('budget message names the cap', strpos($r['message'], 'بودجه') !== false, true);
check('budget block never reaches the provider', $sent, 0);
check('budget block logged', end($logs)['detail'], 'monthly_budget_exceeded');

$spent = 200; // ۳۰۰ تومان جا مانده، پیام ۲ بخشی = ۲۰۰
$r = Sms::send('09123456789', str_repeat('a', 140));
check('within budget sends', $r['status'], 'sent');
check('sent cost = segments × price', $r['cost'], 200);
check('provider called once', $sent, 1);

$spent = 450; // فقط ۵۰ مانده، پیام دو بخشی ۲۰۰
$r = Sms::send('09123456789', str_repeat('a', 140));
check('over-budget single message blocked', $r['status'], 'blocked');

settings(['provider' => 'kavenegar', 'enabled' => true, 'sender' => '1000', 'api_key' => 'k', 'monthly_budget' => 0]);
$spent = 100000;
$r = Sms::send('09123456789', 'سلام');
check('budget 0 means unlimited', $r['status'], 'sent');

settings(['provider' => 'kavenegar', 'enabled' => true, 'sender' => '1000', 'api_key' => 'k', 'monthly_budget' => 0, 'events' => ['order_status' => false, 'test' => true]]);
$r = Sms::send('09123456789', 'سلام', 'order_status');
check('disabled event blocked', $r['status'], 'blocked');

$r = Sms::send('12345', 'سلام', 'test');
check('bad phone fails', $r['status'], 'failed');
check('bad phone message explains format', strpos($r['message'], '۰۹') !== false, true);

$r = Sms::send('۰۹۱۲۳۴۵۶۷۸۹', 'سلام', 'test');
check('persian digits accepted', $r['status'], 'sent');

Sms::$http = function () { return ['ok' => false, 'response' => 'HTTP 401 unauthorized']; };
settings(['provider' => 'kavenegar', 'enabled' => true, 'sender' => '1000', 'api_key' => 'k', 'monthly_budget' => 0]);
$r = Sms::send('09123456789', 'سلام', 'test');
check('provider failure surfaces', $r['status'], 'failed');
check('failure response kept', strpos($r['message'], '401') !== false, true);
check('failed send costs nothing', $r['cost'], 0);

// payload برای سرویس‌ها
$seen = [];
Sms::$http = function ($url, $headers, $body) use (&$seen) { $seen[] = [$url, $headers, $body]; return ['ok' => true, 'response' => 'HTTP 200']; };
settings(['provider' => 'kavenegar', 'enabled' => true, 'sender' => '1000', 'api_key' => 'K3Y', 'monthly_budget' => 0]);
Sms::send('09123456789', 'متن تست', 'test');
check('kavenegar url carries the key', strpos($seen[0][0], '/v1/K3Y/sms/send.json') !== false, true);
check('kavenegar sends receptor', strpos($seen[0][2], 'receptor=09123456789') !== false, true);

$seen = [];
settings(['provider' => 'smsir', 'enabled' => true, 'sender' => '3000', 'api_key' => 'SK', 'monthly_budget' => 0]);
Sms::send('09123456789', 'متن', 'test');
check('smsir uses x-api-key header', in_array('x-api-key: SK', $seen[0][1], true), true);
check('smsir body has lineNumber', strpos($seen[0][2], '"lineNumber":"3000"') !== false, true);

$seen = [];
settings(['provider' => 'generic', 'enabled' => true, 'sender' => '1000', 'api_key' => 'G', 'generic_url' => 'https://hook.example/sms', 'monthly_budget' => 0]);
Sms::send('09123456789', 'متن', 'test');
check('generic posts to the configured url', $seen[0][0], 'https://hook.example/sms');
check('generic sends X-API-Key', in_array('X-API-Key: G', $seen[0][1], true), true);

echo "\n" . ($pass + $fail) . " checks, $fail failure(s)\n";
exit($fail === 0 ? 0 : 1);
