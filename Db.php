<?php
/**
 * DEPRECATED — `Db.php` has been retired.
 *
 * The previous implementation exposed unauthenticated read/write endpoints
 * (see AUDIT_REPORT.md — SEC-01, SEC-02, SEC-03, SEC-04, SEC-05).
 * All traffic now goes through the hardened API:
 *
 *     POST /api.php?action=…
 *
 * This file is kept only to return a clear 410 response for stale clients and
 * bookmarks. It contains no database access and cannot modify any data.
 * You may safely delete it once every client has been updated.
 */
declare(strict_types=1);

http_response_code(410);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");

echo json_encode([
    'ok' => false,
    'code' => 'GONE',
    'msg' => 'این نسخه از API بازنشسته شده است. از /api.php استفاده کنید.',
    'endpoint' => '/api.php',
], JSON_UNESCAPED_UNICODE);
