<?php
/**
 * Arya Shop — minimal mbstring polyfills.
 *
 * The application targets shared hosting where mbstring is usually present but
 * not guaranteed. Only the handful of UTF-8 helpers actually used are provided;
 * the polyfills are correct for valid UTF-8 (which is enforced upstream).
 */
declare(strict_types=1);

if (!function_exists('mb_strlen')) {
    function mb_strlen(string $string, ?string $encoding = null): int
    {
        $count = preg_match_all('/./us', $string);
        return $count === false ? strlen($string) : $count;
    }
}

if (!function_exists('mb_substr')) {
    function mb_substr(string $string, int $start, ?int $length = null, ?string $encoding = null): string
    {
        preg_match_all('/./us', $string, $matches);
        $chars = $matches[0] ?? [];
        $slice = $length === null ? array_slice($chars, $start) : array_slice($chars, $start, $length);
        return implode('', $slice);
    }
}

if (!function_exists('mb_strtolower')) {
    function mb_strtolower(string $string, ?string $encoding = null): string
    {
        // Only e-mail addresses and ASCII identifiers rely on this.
        return strtolower($string);
    }
}
