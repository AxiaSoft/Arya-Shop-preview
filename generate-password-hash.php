<?php
/**
 * DEPRECATED — the public password-hash generator has been removed (SEC-14).
 *
 * It was reachable by anyone on the internet and turned the site into a
 * password-hashing oracle. Hashing is now done server-side with Argon2id
 * when an account is created or its password is changed.
 *
 * Server administrators who really need a hash can use the CLI helper:
 *
 *     php bin/hash-password.php
 *
 * This file returns 410 Gone so that stale links fail loudly.
 */
declare(strict_types=1);

http_response_code(410);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
echo json_encode([
    'ok' => false,
    'code' => 'GONE',
    'msg' => 'این ابزار حذف شده است. برای ساخت هش از bin/hash-password.php روی سرور استفاده کنید.',
], JSON_UNESCAPED_UNICODE);
