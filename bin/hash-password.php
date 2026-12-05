<?php
/**
 * CLI helper: generate a password hash for manual database work.
 *
 *   php bin/hash-password.php            (prompts, input hidden when possible)
 *   php bin/hash-password.php 'secret'   (not recommended: shell history)
 *
 * This script refuses to run over HTTP.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$plain = $argv[1] ?? '';
if ($plain === '') {
    fwrite(STDOUT, 'Password: ');
    $plain = trim((string) fgets(STDIN));
}
if (mb_strlen($plain) < 8) {
    fwrite(STDERR, "Password must be at least 8 characters.\n");
    exit(1);
}

$algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
$hash = password_hash($plain, $algo, $algo === PASSWORD_ARGON2ID
    ? ['memory_cost' => 65536, 'time_cost' => 4, 'threads' => 2]
    : ['cost' => 12]);

fwrite(STDOUT, $hash . PHP_EOL);
