<?php
/**
 * Arya Shop — shop identity, contact and legal settings.
 *
 * The legal pages used to say "TODO نام رسمی شرکت" and the footer had a made-up
 * phone number, because that data lived in `assets/js/configuration.js`. It now
 * lives in one row the owner can edit from the admin panel:
 *
 *   GET  site.settings        public fields for the storefront (no auth)
 *   GET  admin.settings.get   the same + what is still missing
 *   POST admin.settings.save
 *
 * Only real values override the front-end placeholders, so an empty panel
 * cannot make the shop look more finished than it is.
 */
declare(strict_types=1);

require_once __DIR__ . '/compat.php';

final class SiteSettings
{
    /** @var array<string,mixed>|null */
    private static ?array $cache = null;

    /** @return array<string,mixed> */
    public static function defaults(): array
    {
        return [
            'store_name' => '',
            'legal_name' => '',
            'national_id' => '',
            'email' => '',
            'phone' => '',
            'address' => '',
            'working_hours' => '',
            'return_window_days' => 7,
            'instagram' => '',
            'telegram' => '',
            'whatsapp' => '',
            'enamad_url' => '',
            'samandehi_url' => '',
        ];
    }

    /** @return array<string,mixed> */
    public static function settings(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }

        try {
            $row = Db::one('SELECT * FROM site_settings WHERE id = 1 LIMIT 1', []);
        } catch (Throwable $e) {
            $row = null;
        }

        if ($row === null) {
            self::$cache = self::defaults();
            return self::$cache;
        }

        $out = self::defaults();
        foreach (array_keys($out) as $key) {
            if (array_key_exists($key, $row) && $row[$key] !== null) {
                $out[$key] = $row[$key];
            }
        }
        $out['return_window_days'] = max(0, min(90, (int) $out['return_window_days']));
        $out['updated_at'] = $row['updated_at'] ?? null;

        self::$cache = $out;
        return self::$cache;
    }

    public static function flush(): void
    {
        self::$cache = null;
    }

    /** True when the settings table is missing (install.php not re-run yet). */
    public static function needsSetup(): bool
    {
        try {
            Db::one('SELECT id FROM site_settings WHERE id = 1 LIMIT 1', []);
            return false;
        } catch (Throwable $e) {
            return true;
        }
    }

    /**
     * Fields whose absence makes the shop legally incomplete. The panel shows
     * the same list, so "what is missing" is one answer, not two.
     *
     * @return array<int,string>
     */
    public static function missingFields(): array
    {
        $s = self::settings();
        $missing = [];
        foreach (['legal_name', 'email', 'phone', 'address'] as $key) {
            if (trim((string) $s[$key]) === '') {
                $missing[] = $key;
            }
        }
        return $missing;
    }

    /** @return array<string,mixed> public payload for the storefront */
    public static function presentPublic(): array
    {
        $s = self::settings();

        return [
            'storeName' => (string) $s['store_name'],
            'legalName' => (string) $s['legal_name'],
            'nationalId' => (string) $s['national_id'],
            'email' => (string) $s['email'],
            'phone' => (string) $s['phone'],
            'address' => (string) $s['address'],
            'workingHours' => (string) $s['working_hours'],
            'returnWindowDays' => (int) $s['return_window_days'],
            'instagram' => (string) $s['instagram'],
            'telegram' => (string) $s['telegram'],
            'whatsapp' => (string) $s['whatsapp'],
            'enamadUrl' => (string) $s['enamad_url'],
            'samandehiUrl' => (string) $s['samandehi_url'],
            'updatedAt' => (string) ($s['updated_at'] ?? ''),
        ];
    }

    /** @return array<string,mixed> */
    public static function presentAdmin(): array
    {
        $s = self::settings();

        return self::presentPublic() + [
            'missing' => self::missingFields(),
            'complete' => self::missingFields() === [],
            'needsSetup' => self::needsSetup(),
            'updatedAt' => (string) ($s['updated_at'] ?? ''),
        ];
    }

    /**
     * @param array<string,mixed> $in
     * @return array<string,mixed>
     */
    public static function save(array $in, ?array $admin = null): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        if (self::needsSetup()) {
            json_error('جدول تنظیمات فروشگاه ساخته نشده است؛ یک‌بار install.php را اجرا کنید.', 409, 'SETTINGS_NOT_INSTALLED');
        }

        $current = self::settings();
        $text = static function (string $key, int $max) use ($in, $current): string {
            $value = array_key_exists($key, $in) ? (string) $in[$key] : (string) $current[$key];
            return mb_substr(trim($value), 0, $max);
        };

        $storeName = $text('store_name', 120);
        $legalName = $text('legal_name', 160);
        $email = $text('email', 190);
        $phone = $text('phone', 40);
        $address = $text('address', 400);
        $workingHours = $text('working_hours', 120);
        // Strip separators before the 10-digit check, so "123-456-7890" is not
        // truncated into an invalid id.
        $nationalIdRaw = array_key_exists('national_id', $in) ? (string) $in['national_id'] : (string) $current['national_id'];
        $nationalId = preg_replace('/\D/', '', mb_substr(trim($nationalIdRaw), 0, 40)) ?? '';

        $instagram = $text('instagram', 200);
        $telegram = $text('telegram', 200);
        $whatsapp = $text('whatsapp', 200);
        $enamad = $text('enamad_url', 300);
        $samandehi = $text('samandehi_url', 300);

        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new ValidationError('email', 'نشانی ایمیل معتبر نیست.');
        }
        if ($phone !== '' && !preg_match('/^[0-9+()\-\s]{6,25}$/', $phone)) {
            throw new ValidationError('phone', 'شمارهٔ تماس معتبر نیست.');
        }
        if ($nationalId !== '' && strlen($nationalId) !== 10) {
            throw new ValidationError('national_id', 'شناسهٔ ملی باید دقیقاً ۱۰ رقم باشد.');
        }
        foreach ([['instagram', $instagram], ['telegram', $telegram], ['whatsapp', $whatsapp], ['enamad_url', $enamad], ['samandehi_url', $samandehi]] as [$field, $value]) {
            if ($value !== '' && !preg_match('#^https?://#i', $value)) {
                throw new ValidationError($field, 'آدرس باید با http یا https شروع شود.');
            }
        }

        $days = array_key_exists('return_window_days', $in)
            ? V::int($in, 'return_window_days', 0, 90, 'مهلت مرجوعی')
            : (int) $current['return_window_days'];

        $data = [
            'id' => 1,
            'store_name' => $storeName !== '' ? $storeName : null,
            'legal_name' => $legalName !== '' ? $legalName : null,
            'national_id' => $nationalId !== '' ? $nationalId : null,
            'email' => $email !== '' ? $email : null,
            'phone' => $phone !== '' ? $phone : null,
            'address' => $address !== '' ? $address : null,
            'working_hours' => $workingHours !== '' ? $workingHours : null,
            'return_window_days' => $days,
            'instagram' => $instagram !== '' ? $instagram : null,
            'telegram' => $telegram !== '' ? $telegram : null,
            'whatsapp' => $whatsapp !== '' ? $whatsapp : null,
            'enamad_url' => $enamad !== '' ? $enamad : null,
            'samandehi_url' => $samandehi !== '' ? $samandehi : null,
            'updated_by' => $admin !== null ? (string) ($admin['id'] ?? '') : null,
            'updated_at' => Db::now(),
        ];

        if (Db::one('SELECT id FROM site_settings WHERE id = 1 LIMIT 1', []) === null) {
            Db::insert('site_settings', $data);
        } else {
            Db::update('site_settings', '1', $data);
        }

        self::flush();
        Security::audit('site_settings_saved', 'settings', '1', [
            'missing' => self::missingFields(),
            'has_email' => $email !== '',
        ]);

        return self::presentAdmin();
    }
}
