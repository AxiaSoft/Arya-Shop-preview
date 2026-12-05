<?php
/**
 * Self-contained tests for the security primitives (no database required).
 *
 *   php tests/php/security_test.php
 *
 * Exits non-zero on failure.
 */
declare(strict_types=1);

require_once __DIR__ . '/../includes/compat.php';

// ── Minimal environment stubs (the real bootstrap needs a database) ─────────
$GLOBALS['__config'] = [
    'key' => str_repeat('k', 44),
    'security' => ['otp_ttl' => 300, 'reset_ttl' => 1800],
];

function config(string $path, $default = null)
{
    $node = $GLOBALS['__config'];
    foreach (explode('.', $path) as $part) {
        if (!is_array($node) || !array_key_exists($part, $node)) {
            return $default;
        }
        $node = $node[$part];
    }
    return $node;
}

function json_error(string $msg, int $status = 400, string $code = 'BAD_REQUEST', array $extra = []): void
{
    throw new RuntimeException('json_error:' . $code . ':' . $msg);
}

function log_error(string $event, array $context = []): void
{
}

class Db
{
    public static array $rows = [];
    public static function one(string $sql, array $params = []): ?array { return null; }
    public static function all(string $sql, array $params = []): array { return []; }
    public static function val(string $sql, array $params = []) { return null; }
    public static function exec(string $sql, array $params = []): int { return 0; }
    public static function insert(string $table, array $row): string { return 'x'; }
    public static function update(string $table, string $id, array $values): int { return 0; }
    public static function id(): string { return str_repeat('a', 26); }
    public static function now(): string { return gmdate('Y-m-d H:i:s'); }
}

require_once __DIR__ . '/../../includes/security.php';
require_once __DIR__ . '/../../includes/catalog.php';
require_once __DIR__ . '/../../includes/otp.php';

$failures = 0;
$tests = 0;

function check(string $label, bool $condition): void
{
    global $failures, $tests;
    $tests++;
    if ($condition) {
        echo "  ok   {$label}\n";
        return;
    }
    $failures++;
    echo "  FAIL {$label}\n";
}

echo "Password hashing\n";
$hash = Security::hashPassword('Str0ngPassw0rd');
check('hash is not the plaintext', $hash !== 'Str0ngPassw0rd');
check('hash is long enough for bcrypt/argon2', strlen($hash) >= 55);
check('correct password verifies', Security::verifyPassword('Str0ngPassw0rd', $hash));
check('wrong password is rejected', !Security::verifyPassword('wrong', $hash));
check('legacy Base64 hashes are rejected', !Security::verifyPassword('Test1234', 'VGVzdDEyMzQ='));
check('empty hash is rejected', !Security::verifyPassword('x', ''));
check('bcrypt cost/argon default is not immediately stale', !Security::needsRehash($hash));

echo "\nPassword policy\n";
foreach (['short1A', 'alllettersonly', '12345678', 'password', ''] as $bad) {
    $threw = false;
    try {
        Security::assertPasswordPolicy($bad);
    } catch (ValidationError $e) {
        $threw = true;
    }
    check('rejects weak password "' . $bad . '"', $threw);
}
$okPolicy = true;
try {
    Security::assertPasswordPolicy('Good1Password');
} catch (ValidationError $e) {
    $okPolicy = false;
}
check('accepts a compliant password', $okPolicy);

echo "\nToken handling\n";
$t1 = Security::randomToken();
$t2 = Security::randomToken();
check('tokens are unique', $t1 !== $t2);
check('tokens are URL safe', preg_match('/^[A-Za-z0-9_-]+$/', $t1) === 1);
check('token hash is deterministic', Security::hashToken($t1, 'reset') === Security::hashToken($t1, 'reset'));
check('token hash depends on purpose', Security::hashToken($t1, 'reset') !== Security::hashToken($t1, 'otp'));
check('token hash is 64 hex chars', preg_match('/^[0-9a-f]{64}$/', Security::hashToken($t1, 'reset')) === 1);

echo "\nValidation\n";
$phone = V::phone(['phone' => '۰۹۱۲۳۴۵۶۷۸۹']);
check('normalises Persian digits to 09xxxxxxxxx', $phone === '09123456789');
check('accepts +989…', V::phone(['phone' => '+989123456789']) === '09123456789');
check('accepts 00989…', V::phone(['phone' => '00989123456789']) === '09123456789');
$bad = false;
try {
    V::phone(['phone' => '12345']);
} catch (ValidationError $e) {
    $bad = true;
}
check('rejects invalid phone', $bad);

check('parses Persian numerals in ints', V::int(['n' => '۱۲۳'], 'n') === 123);
check('strips thousands separators', V::int(['n' => '1,250,000'], 'n') === 1250000);
check('email is lower-cased', V::email(['email' => 'User@Example.COM']) === 'user@example.com');

echo "\nOTP masking\n";
check('phone mask hides the middle', Otp::maskedTarget(['phone' => '09121234567']) === '091******67');
check('e-mail mask hides the local part', Otp::maskedTarget(['email' => 'owner@example.com']) === 'ow***@example.com');

echo "\nSlug generation\n";
check('persian slug keeps letters', Catalog::slugify('کفش ورزشی مردانه') === 'کفش-ورزشی-مردانه');
check('latin slug is normalised', Catalog::slugify('  Hello, World!  ') === 'hello-world');
check('symbols only yields empty (caller falls back)', Catalog::slugify('!!!') === '');

echo "\nCSRF\n";
$_SESSION = [];
$t = Security::csrfToken();
check('csrf token is 64 hex chars', preg_match('/^[0-9a-f]{64}$/', $t) === 1);
check('csrf token is stable within a session', Security::csrfToken() === $t);

echo "\n" . ($failures === 0 ? "ALL {$tests} CHECKS PASSED\n" : "{$failures}/{$tests} CHECKS FAILED\n");
exit($failures === 0 ? 0 : 1);
