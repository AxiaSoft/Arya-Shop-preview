<?php
// ═══════════════════════════════════════════════════════════════
// AryaStore — secrets at rest (SMTP password, API keys)
// File: includes/secret.php
//
// The panels store provider credentials in the database, so they must
// never be readable from a dump:
//
//   sodium   sodium_crypto_secretbox (usually available on PHP 7.2+)
//   openssl  AES-256-GCM
//   hmac1    HMAC-SHA256 keystream — works everywhere, no extension
//   plain    base64 only, when the shop has no API_SECRET at all
//
// The key is derived from API_SECRET (written by the installer), so
// moving the database to another host does not expose the password.
// ═══════════════════════════════════════════════════════════════

if (!defined('ARYA_GUARD')) { http_response_code(403); exit('Forbidden'); }

final class Secret
{
    public const MODES = ['none', 'sodium', 'openssl', 'hmac1', 'plain'];

    /** @return array{0:string,1:string} [ciphertext (base64), mode] */
    public static function encrypt(string $plain): array
    {
        $key = self::appKey();

        if ($key !== '' && function_exists('sodium_crypto_secretbox')) {
            $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
            return [base64_encode($nonce . sodium_crypto_secretbox($plain, $nonce, $key)), 'sodium'];
        }

        if ($key !== '' && function_exists('openssl_encrypt')) {
            $iv = random_bytes(12);
            $tag = '';
            $ct = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
            if (is_string($ct)) {
                return [base64_encode($iv . $tag . $ct), 'openssl'];
            }
        }

        if ($key !== '') {
            $nonce = random_bytes(16);
            $ct = self::keystreamXor($plain, $key, $nonce);
            $tag = substr(hash_hmac('sha256', $nonce . $ct, $key, true), 0, 16);
            return [base64_encode($nonce . $tag . $ct), 'hmac1'];
        }

        error_log('arya: secret stored unencrypted — API_SECRET is not defined');
        return [base64_encode($plain), 'plain'];
    }

    public static function decrypt(string $stored, string $mode): string
    {
        if ($stored === '' || $mode === 'none') return '';
        $raw = base64_decode($stored, true);
        if ($raw === false) return '';
        $key = self::appKey();

        try {
            if ($mode === 'sodium' && function_exists('sodium_crypto_secretbox_open')) {
                $nonce = substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
                $box = substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
                $plain = sodium_crypto_secretbox_open($box, $nonce, $key);
                return is_string($plain) ? $plain : '';
            }
            if ($mode === 'openssl' && function_exists('openssl_decrypt')) {
                $iv = substr($raw, 0, 12);
                $tag = substr($raw, 12, 16);
                $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
                return is_string($plain) ? $plain : '';
            }
            if ($mode === 'hmac1' && $key !== '') {
                if (strlen($raw) < 33) return '';
                $nonce = substr($raw, 0, 16);
                $tag = substr($raw, 16, 16);
                $ct = substr($raw, 32);
                $expected = substr(hash_hmac('sha256', $nonce . $ct, $key, true), 0, 16);
                if (!hash_equals($expected, $tag)) return '';
                return self::keystreamXor($ct, $key, $nonce);
            }
            if ($mode === 'plain') {
                return (string) $raw;
            }
        } catch (Throwable $e) {
            error_log('arya: secret decrypt failed — ' . $e->getMessage());
            return '';
        }

        return '';
    }

    /** `smtp••••••a1b2` — enough to recognise a password, useless to an attacker. */
    public static function mask(string $value): string
    {
        if ($value === '') return '';
        if (strlen($value) <= 8) return str_repeat('•', strlen($value));
        return substr($value, 0, 4) . str_repeat('•', 6) . substr($value, -4);
    }

    public static function appKey(): string
    {
        if (!defined('API_SECRET') || (string) API_SECRET === '') return '';
        return hash('sha256', 'arya-secret|' . (string) API_SECRET, true);
    }

    /** XORs the payload with HMAC-SHA256(key, nonce||counter) blocks. */
    private static function keystreamXor(string $data, string $key, string $nonce): string
    {
        $length = strlen($data);
        $stream = '';
        $counter = 0;
        while (strlen($stream) < $length) {
            $stream .= hash_hmac('sha256', $nonce . pack('N', $counter), $key, true);
            $counter++;
        }
        return $data ^ substr($stream, 0, $length);
    }
}
