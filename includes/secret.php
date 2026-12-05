<?php
/**
 * Arya Shop — secrets at rest (SMS API keys, SMTP passwords).
 *
 * The panels store provider credentials in the database, so they must never be
 * readable from a dump. One implementation, used by both `Sms` and `Mailer`:
 *
 *   sodium    sodium_crypto_secretbox (libsodium, PHP 7.2+ usually)
 *   openssl   AES-256-GCM (openssl extension)
 *   hmac1     HMAC-SHA256 keystream — works on every host, no extension needed
 *   plain     base64 only, used when the shop has no application key at all
 *
 * The key is `config('key')`: a base64 32-byte value when the installer wrote
 * one, otherwise a SHA-256 of whatever string is configured.
 */
declare(strict_types=1);

require_once __DIR__ . '/compat.php';

final class Secret
{
    public const MODES = ['none', 'sodium', 'openssl', 'hmac1', 'plain'];

    /**
     * @return array{0:string,1:string} [ciphertext (base64), mode]
     */
    public static function encrypt(string $plain): array
    {
        $key = self::appKey();

        if ($key !== '' && function_exists('sodium_crypto_secretbox')) {
            $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
            $box = sodium_crypto_secretbox($plain, $nonce, $key);
            return [base64_encode($nonce . $box), 'sodium'];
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

        log_error('secret_stored_unencrypted', ['reason' => 'no application key']);
        return [base64_encode($plain), 'plain'];
    }

    public static function decrypt(string $stored, string $mode): string
    {
        if ($stored === '' || $mode === 'none') {
            return '';
        }
        $raw = base64_decode($stored, true);
        if ($raw === false) {
            return '';
        }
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
                $ct = substr($raw, 28);
                $plain = openssl_decrypt($ct, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
                return is_string($plain) ? $plain : '';
            }
            if ($mode === 'hmac1' && $key !== '') {
                if (strlen($raw) < 33) {
                    return '';
                }
                $nonce = substr($raw, 0, 16);
                $tag = substr($raw, 16, 16);
                $ct = substr($raw, 32);
                $expected = substr(hash_hmac('sha256', $nonce . $ct, $key, true), 0, 16);
                if (!hash_equals($expected, $tag)) {
                    log_error('secret_decrypt_failed', ['mode' => 'hmac1', 'reason' => 'tag mismatch']);
                    return '';
                }
                return self::keystreamXor($ct, $key, $nonce);
            }
        } catch (Throwable $e) {
            log_error('secret_decrypt_failed', ['mode' => $mode, 'message' => $e->getMessage()]);
            return '';
        }

        return (string) $raw;
    }

    /** `abcd••••••wxyz` — enough for the owner to recognise a key, useless to an attacker. */
    public static function mask(string $value): string
    {
        if ($value === '') {
            return '';
        }
        if (strlen($value) <= 8) {
            return str_repeat('•', strlen($value));
        }
        return substr($value, 0, 4) . str_repeat('•', 6) . substr($value, -4);
    }

    public static function appKey(): string
    {
        $raw = (string) config('key', '');
        if ($raw === '') {
            return '';
        }
        $decoded = base64_decode($raw, true);
        return is_string($decoded) && strlen($decoded) === 32 ? $decoded : hash('sha256', $raw, true);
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
