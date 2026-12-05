<?php
// تست درگاه‌های پرداخت — بدون دیتابیس و بدون شبکه.
// اجرا: node /tmp/audit/php_any.mjs tests/php/payments_test.php includes/payments.php includes/secret.php includes/compat.php

define('ARYA_GUARD', 1);
define('API_SECRET', str_repeat('c0ffee42', 8));
require __DIR__ . '/../../includes/compat.php';
require __DIR__ . '/../../includes/secret.php';
require __DIR__ . '/../../includes/payments.php';

$pass = 0; $fail = 0;
function check(string $label, $actual, $expected): void {
    global $pass, $fail;
    if ($actual === $expected) { $pass++; echo "PASS $label\n"; return; }
    $fail++;
    echo "FAIL $label — expected " . var_export($expected, true) . ", got " . var_export($actual, true) . "\n";
}

$store = [];
Payments::$storeGet = function () use (&$store) { return $store['json'] ?? null; };
Payments::$storeSet = function ($json) use (&$store) { $store['json'] = $json; };

$calls = [];
$responses = [];
Payments::$http = function (string $method, string $url, array $headers, ?string $body) use (&$calls, &$responses): array {
    $calls[] = ['method' => $method, 'url' => $url, 'headers' => $headers, 'body' => $body];
    foreach ($responses as $needle => $res) {
        if (strpos($url, $needle) !== false) return ['status' => 200, 'body' => $res, 'error' => null];
    }
    return ['status' => 200, 'body' => '', 'error' => null];
};

function cfg(string $gateway, array $creds, array $over = []): array {
    return array_replace([
        'enabled' => true, 'gateway' => $gateway, 'sandbox' => false,
        'callback_base' => 'https://shop.test', 'min_amount' => 1000, 'max_amount' => 500000000,
        'creds' => [$gateway => $creds], 'updated_at' => null,
    ], $over);
}
function trySave(array $in, &$err): ?array {
    $err = null;
    try { return Payments::saveSettings($in, function ($m) use (&$err) { $err = $m; }); }
    catch (Throwable $e) { $err = $e->getMessage(); return null; }
}

// ── رجیستری ─────────────────────────────────────────────────
$cat = Payments::catalog();
check('catalog lists many gateways', count($cat) >= 14, true);
$ids = array_column($cat, 'id');
check('catalog ids unique', count($ids), count(array_unique($ids)));
check('zarinpal is first class', in_array('zarinpal', $ids, true), true);
check('mellat listed', in_array('mellat', $ids, true), true);
check('sep listed as cert', (Payments::meta('sep')['kind'] ?? ''), 'cert');
$certCount = count(array_filter($cat, fn($g) => $g['kind'] === 'cert'));
check('cert gateways are flagged unavailable', $certCount > 0 && count(array_filter($cat, fn($g) => !$g['available'])) === $certCount, true);
foreach ($cat as $g) {
    check('gateway has fields + note: ' . $g['id'], is_array($g['fields']) && count($g['fields']) > 0 && $g['note'] !== '', true);
}

// ── واحد مبلغ ───────────────────────────────────────────────
check('toman→rial multiplies by 10', Payments::toUnit(25000, 'rial'), 250000);
check('toman stays toman', Payments::toUnit(25000, 'toman'), 25000);
check('rial→toman divides by 10', Payments::fromUnit(250000, 'rial'), 25000);
check('zarinpal unit is rial', Payments::meta('zarinpal')['unit'], 'rial');
check('payir unit is toman', Payments::meta('payir')['unit'], 'toman');

// ── اعتبارسنجی تنظیمات ──────────────────────────────────────
$err = null;
trySave(['gateway' => 'bitcoin'], $err);
check('unknown gateway rejected', strpos((string) $err, 'نامعتبر') !== false, true);

trySave(['gateway' => 'sep'], $err);
check('cert gateway cannot be enabled', strpos((string) $err, 'گواهی') !== false, true);

trySave(['gateway' => 'zarinpal', 'enabled' => true], $err);
check('enabling without merchant is refused', strpos((string) $err, 'مرچنت') !== false, true);

trySave(['gateway' => 'zarinpal', 'enabled' => true, 'creds' => ['zarinpal' => ['merchant' => 'M-1']]], $err);
check('enabling without callback base is refused', strpos((string) $err, 'آدرس پایه') !== false, true);

trySave(['gateway' => 'zarinpal', 'enabled' => true, 'callback_base' => 'https://shop.test',
         'creds' => ['zarinpal' => ['merchant' => 'M-1']], 'min_amount' => 900000, 'max_amount' => 1000], $err);
check('min above max is refused', strpos((string) $err, 'حداقل') !== false, true);

trySave(['gateway' => 'payir', 'enabled' => true, 'callback_base' => 'https://shop.test',
         'creds' => ['payir' => ['api' => 'PAY-KEY']], 'sandbox' => true], $err);
check('sandbox unsupported stays off', Payments::settings()['sandbox'], false);

$ok = trySave(['gateway' => 'zarinpal', 'enabled' => true, 'callback_base' => 'https://shop.test/',
               'creds' => ['zarinpal' => ['merchant' => 'MERCHANT-SECRET-42']]], $err);
check('valid settings save', is_array($ok) && $ok['enabled'] === true, true);
check('callback base normalised (no trailing slash)', $ok['callback_base'], 'https://shop.test');
$raw = (string) ($store['json'] ?? '');
check('raw store has no plaintext merchant', strpos($raw, 'MERCHANT-SECRET-42'), false);
check('raw store keeps ciphertext', strpos($raw, 'merchant_enc') !== false, true);
check('settings round-trip decrypts', Payments::settings()['creds']['zarinpal']['merchant'], 'MERCHANT-SECRET-42');
check('secret masked in preview', Payments::mask('MERCHANT-SECRET-42'), str_repeat('•', 14) . 'T-42');

$present = Payments::presentSettings();
$plain = json_encode($present, JSON_UNESCAPED_UNICODE);
check('present has no raw secret', strpos($plain, 'MERCHANT-SECRET-42'), false);
check('present exposes masked hint', strpos($plain, '•') !== false, true);
check('present lists catalog', isset($present['catalog']) && count($present['catalog']) >= 14, true);
check('present marks ready', $present['ready'], true);
check('public says enabled', Payments::presentPublic()['enabled'], true);
check('diagnose shows callback url', strpos(Payments::diagnose()['callbackUrl'], 'action=pay_callback') !== false, true);

// ذخیرهٔ دوباره با فیلد خالی، مقدار قبلی را نگه می‌دارد
trySave(['gateway' => 'zarinpal', 'enabled' => true, 'callback_base' => 'https://shop.test'], $err);
check('blank field keeps previous value', Payments::settings()['creds']['zarinpal']['merchant'], 'MERCHANT-SECRET-42');

// ── شروع پرداخت: اعتبارسنجی‌های عمومی ──────────────────────
$off = Payments::create(['id' => 'ord1', 'amount' => 50000], 'https://shop.test/Db.php?action=pay_callback', cfg('zarinpal', ['merchant' => 'M'], ['enabled' => false]));
check('disabled gateway refuses', $off['ok'], false);
check('disabled message is explicit', strpos($off['message'], 'فعال نشده') !== false, true);

$low = Payments::create(['id' => 'ord1', 'amount' => 10], 'https://shop.test/cb', cfg('zarinpal', ['merchant' => 'M']));
check('amount below minimum refuses', $low['ok'], false);

$badId = Payments::create(['id' => '<script>', 'amount' => 50000], 'https://shop.test/cb', cfg('zarinpal', ['merchant' => 'M']));
check('invalid order id refuses', $badId['ok'], false);

$noCreds = Payments::create(['id' => 'ord1', 'amount' => 50000], 'https://shop.test/cb', cfg('zarinpal', []));
check('missing creds refuses', $noCreds['ok'], false);

// ── زرین‌پال ────────────────────────────────────────────────
$responses = ['/pg/v4/payment/request.json' => json_encode(['data' => ['code' => 100, 'authority' => 'A00000000000000000000000000000123456']])];
$calls = [];
$r = Payments::create(['id' => 'ord1', 'amount' => 25000], 'https://shop.test/cb', cfg('zarinpal', ['merchant' => 'MZ']));
check('zarinpal ok', $r['ok'], true);
check('zarinpal redirect', $r['redirect'], 'https://payment.zarinpal.com/pg/StartPay/A00000000000000000000000000000123456');
check('zarinpal amount sent in rial', strpos((string) $calls[0]['body'], '"amount":250000') !== false, true);
check('zarinpal callback passed', strpos((string) $calls[0]['body'], 'https://shop.test/cb') !== false, true);

$responses = ['/pg/v4/payment/request.json' => json_encode(['errors' => ['message' => 'merchant not found']])];
$bad = Payments::create(['id' => 'ord1', 'amount' => 25000], 'https://shop.test/cb', cfg('zarinpal', ['merchant' => 'MZ']));
check('zarinpal error refused', $bad['ok'], false);
check('zarinpal error surfaced', strpos($bad['message'], 'merchant not found') !== false, true);

$responses = ['/pg/v4/payment/verify.json' => json_encode(['data' => ['code' => 100, 'ref_id' => 987654321]])];
$v = Payments::verify(['gateway' => 'zarinpal', 'amount' => 25000, 'authority' => 'A1', 'order_id' => 'ord1'], ['Status' => 'OK'], cfg('zarinpal', ['merchant' => 'MZ']));
check('zarinpal verify paid', $v['paid'], true);
check('zarinpal ref id kept', $v['refId'], '987654321');

$responses = ['/pg/v4/payment/verify.json' => json_encode(['data' => ['code' => 101, 'ref_id' => 1]])];
$v = Payments::verify(['gateway' => 'zarinpal', 'amount' => 25000, 'authority' => 'A1', 'order_id' => 'ord1'], [], cfg('zarinpal', ['merchant' => 'MZ']));
check('zarinpal 101 still counts as paid', $v['paid'], true);
check('zarinpal 101 says replay', strpos($v['message'], 'قبلاً') !== false, true);

$responses = ['/pg/v4/payment/verify.json' => json_encode(['data' => ['code' => -21]])];
$v = Payments::verify(['gateway' => 'zarinpal', 'amount' => 25000, 'authority' => 'A1', 'order_id' => 'ord1'], [], cfg('zarinpal', ['merchant' => 'MZ']));
check('zarinpal failure not paid', $v['paid'], false);

$calls = [];
$v = Payments::verify(['gateway' => 'zarinpal', 'amount' => 25000, 'authority' => 'A1', 'order_id' => 'ord1'], ['Status' => 'NOK'], cfg('zarinpal', ['merchant' => 'MZ']));
check('canceled status short-circuits', $v['paid'], false);
check('no verify call when gateway says NOK', count($calls), 0);

// ── زیبال ───────────────────────────────────────────────────
$responses = ['/v1/request' => json_encode(['result' => 100, 'trackId' => 159664228317])];
$calls = [];
$r = Payments::create(['id' => 'ord2', 'amount' => 10000], 'https://shop.test/cb', cfg('zibal', ['merchant' => 'ZB']));
check('zibal ok', $r['ok'], true);
check('zibal payment url', $r['redirect'], 'https://gateway.zibal.ir/start/159664228317');
check('zibal amount rial', strpos((string) $calls[0]['body'], '"amount":100000') !== false, true);

$responses = ['/v1/verify' => json_encode(['result' => 100, 'amount' => 100000, 'refNumber' => 'REF9'])];
$v = Payments::verify(['gateway' => 'zibal', 'amount' => 10000, 'authority' => '159664228317', 'order_id' => 'ord2'], [], cfg('zibal', ['merchant' => 'ZB']));
check('zibal verify paid', $v['paid'], true);
check('zibal ref', $v['refId'], 'REF9');

$responses = ['/v1/verify' => json_encode(['result' => 100, 'amount' => 5000, 'refNumber' => 'X'])];
$v = Payments::verify(['gateway' => 'zibal', 'amount' => 10000, 'authority' => '159664228317', 'order_id' => 'ord2'], [], cfg('zibal', ['merchant' => 'ZB']));
check('zibal amount mismatch refused', $v['paid'], false);
check('mismatch message', strpos($v['message'], 'مبلغ') !== false, true);

// ── آی‌دی‌پی ────────────────────────────────────────────────
$responses = ['/v1.1/payment' => json_encode(['id' => 'IDPAY-1', 'link' => 'https://idpay.ir/p/1'])];
$calls = [];
$r = Payments::create(['id' => 'ord3', 'amount' => 30000], 'https://shop.test/cb', cfg('idpay', ['api_key' => 'IK'], ['sandbox' => true]));
check('idpay ok', $r['ok'], true);
check('idpay link used', $r['redirect'], 'https://idpay.ir/p/1');
check('idpay sandbox header', in_array('X-SANDBOX: 1', $calls[0]['headers'], true), true);
check('idpay api key header', in_array('X-API-KEY: IK', $calls[0]['headers'], true), true);
check('idpay order id sent', strpos((string) $calls[0]['body'], '"order_id":"ord3"') !== false, true);

$responses = ['/v1.1/payment/verify' => json_encode(['status' => '100', 'track_id' => 'TRK', 'amount' => 300000])];
$v = Payments::verify(['gateway' => 'idpay', 'amount' => 30000, 'authority' => 'IDPAY-1', 'order_id' => 'ord3'], [], cfg('idpay', ['api_key' => 'IK']));
check('idpay verify paid', $v['paid'], true);

// ── پی‌آی‌آر ────────────────────────────────────────────────
$responses = ['pay.ir/pg/send' => json_encode(['status' => 1, 'token' => 'TOK9'])];
$calls = [];
$r = Payments::create(['id' => 'ord4', 'amount' => 30000], 'https://shop.test/cb', cfg('payir', ['api' => 'PA']));
check('payir ok', $r['ok'], true);
check('payir url', $r['redirect'], 'https://pay.ir/pg/TOK9');
check('payir uses toman', strpos((string) $calls[0]['body'], '"amount":30000') !== false, true);

$responses = ['pay.ir/pg/verify' => json_encode(['status' => 1, 'transId' => 'TRAN1'])];
$v = Payments::verify(['gateway' => 'payir', 'amount' => 30000, 'authority' => 'TOK9', 'order_id' => 'ord4'], ['status' => '1'], cfg('payir', ['api' => 'PA']));
check('payir verify paid', $v['paid'], true);

// ── نکست‌پی ────────────────────────────────────────────────
$responses = ['gateway/token' => json_encode(['code' => -1, 'trans_id' => 'NP1'])];
$r = Payments::create(['id' => 'ord5', 'amount' => 12000], 'https://shop.test/cb', cfg('nextpay', ['api_key' => 'NK']));
check('nextpay ok', $r['ok'], true);
check('nextpay url', $r['redirect'], 'https://nextpay.org/nx/gateway/payment/NP1');

$responses = ['gateway/verify' => json_encode(['code' => 0, 'card_holder' => 'مشتری'])];
$v = Payments::verify(['gateway' => 'nextpay', 'amount' => 12000, 'authority' => 'NP1', 'order_id' => 'ord5'], [], cfg('nextpay', ['api_key' => 'NK']));
check('nextpay verify paid', $v['paid'], true);

$responses = ['gateway/verify' => json_encode(['code' => -2, 'message' => 'bad'])];
$v = Payments::verify(['gateway' => 'nextpay', 'amount' => 12000, 'authority' => 'NP1', 'order_id' => 'ord5'], [], cfg('nextpay', ['api_key' => 'NK']));
check('nextpay failure', $v['paid'], false);

// ── پی‌پینگ ────────────────────────────────────────────────
$responses = ['api.payping.ir/v2/pay' => json_encode(['code' => 'PP-CODE'])];
$calls = [];
$r = Payments::create(['id' => 'ord6', 'amount' => 7000], 'https://shop.test/cb', cfg('payping', ['token' => 'PT']));
check('payping ok', $r['ok'], true);
check('payping url', $r['redirect'], 'https://api.payping.ir/v2/pay/goto/PP-CODE');
check('payping bearer header', strpos(implode('|', $calls[0]['headers']), 'Bearer PT') !== false, true);

$responses = ['/v2/pay/verify' => json_encode(['status' => 100])];
$v = Payments::verify(['gateway' => 'payping', 'amount' => 7000, 'authority' => 'PP-CODE', 'order_id' => 'ord6'], [], cfg('payping', ['token' => 'PT']));
check('payping verify paid', $v['paid'], true);

// ── ملت (SOAP) ─────────────────────────────────────────────
$responses = ['bpm.shaparak.ir' => '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ns2:bpPayRequestResponse xmlns:ns2="http://interfaces.core.sw.bps.com/"><return>0,REF-123</return></ns2:bpPayRequestResponse></soap:Body></soap:Envelope>'];
$calls = [];
$r = Payments::create(['id' => 'ord7', 'amount' => 40000], 'https://shop.test/cb', cfg('mellat', ['terminal' => '777', 'username' => 'user', 'password' => 'pass']));
check('mellat ok', $r['ok'], true);
check('mellat is a form post', $r['mode'], 'form');
check('mellat form target', $r['form']['action'], 'https://bpm.shaparak.ir/pgwchannel/startpay.mellat');
check('mellat form refid', $r['form']['fields']['RefId'], 'REF-123');
check('mellat amount in rial', strpos((string) $calls[0]['body'], '<int:amount>400000</int:amount>') !== false, true);
check('mellat terminal in body', strpos((string) $calls[0]['body'], '<int:terminalId>777</int:terminalId>') !== false, true);

$responses = ['bpm.shaparak.ir' => '<soap:Envelope><soap:Body><bpVerifyRequestResponse><return>0</return></bpVerifyRequestResponse></soap:Body></soap:Envelope>'];
$v = Payments::verify(['gateway' => 'mellat', 'amount' => 40000, 'authority' => 'REF-123', 'order_id' => 'ord7'],
    ['ResCode' => '0', 'SaleOrderId' => '1', 'SaleReferenceId' => '8899'],
    cfg('mellat', ['terminal' => '777', 'username' => 'user', 'password' => 'pass']));
check('mellat verify paid', $v['paid'], true);
check('mellat ref id', $v['refId'], '8899');

$v = Payments::verify(['gateway' => 'mellat', 'amount' => 40000, 'authority' => 'REF-123', 'order_id' => 'ord7'],
    ['ResCode' => '17'], cfg('mellat', ['terminal' => '777', 'username' => 'user', 'password' => 'pass']));
check('mellat failed code refused', $v['paid'], false);

// ── پارسیان (SOAP) ─────────────────────────────────────────
$responses = ['SaleService.asmx' => '<soap:Envelope><soap:Body><SalePaymentRequestResponse><SalePaymentRequestResult><Token>PS-TK</Token><Status>0</Status></SalePaymentRequestResult></SalePaymentRequestResponse></soap:Body></soap:Envelope>'];
$r = Payments::create(['id' => 'ord8', 'amount' => 15000], 'https://shop.test/cb', cfg('parsian', ['login' => 'PIN1']));
check('parsian ok', $r['ok'], true);
check('parsian redirect has token', strpos((string) $r['redirect'], 'Token=PS-TK') !== false, true);

// ── استخراج پارامترهای بازگشت ──────────────────────────────
check('zarinpal authority param', Payments::callbackAuthority('zarinpal', ['Authority' => 'A1']), 'A1');
check('zibal track param', Payments::callbackAuthority('zibal', ['trackId' => 'T1']), 'T1');
check('idpay id param', Payments::callbackAuthority('idpay', ['id' => 'I1']), 'I1');
check('mellat refid param', Payments::callbackAuthority('mellat', ['RefId' => 'R1']), 'R1');
check('missing authority is empty', Payments::callbackAuthority('zarinpal', []), '');
check('zarinpal OK flag true', Payments::callbackFlag('zarinpal', ['Status' => 'OK']), true);
check('zarinpal NOK flag false', Payments::callbackFlag('zarinpal', ['Status' => 'NOK']), false);
check('zibal success=1 true', Payments::callbackFlag('zibal', ['success' => '1']), true);
check('nextpay has no flag', Payments::callbackFlag('nextpay', ['trans_id' => 'x']), null);
check('idpay status 101 true', Payments::callbackFlag('idpay', ['status' => '101']), true);

// ── درگاه گواهی‌دار ─────────────────────────────────────────
$cert = Payments::create(['id' => 'ord9', 'amount' => 50000], 'https://shop.test/cb', cfg('sep', ['terminal' => 'T', 'cert' => '/x.pem']));
check('cert gateway refuses to start', $cert['ok'], false);
check('cert message mentions certificate', strpos($cert['message'], 'گواهی') !== false, true);

// ── آدرس برگشت ──────────────────────────────────────────────
check('callback url from settings', Payments::callbackUrl(cfg('zarinpal', ['merchant' => 'M'])), 'https://shop.test/Db.php?action=pay_callback');

echo "\n" . ($pass + $fail) . " checks, $fail failure(s)\n";
exit($fail === 0 ? 0 : 1);
