<?php
/**
 * Arya Shop — authentication & authorization (SEC-06, SEC-07, SEC-08, SEC-16).
 *
 * Customers : e-mail / phone + Argon2id password, server-side session.
 * Admins    : password → 6-digit OTP (out of band) → optional secondary password.
 * Roles     : superadmin > admin > support.
 */
declare(strict_types=1);

final class Auth
{
    // ── Current actors ──────────────────────────────────────────────────────

    public static function user(): ?array
    {
        static $cache = false;
        if ($cache !== false) {
            return $cache;
        }
        $id = $_SESSION['user_id'] ?? null;
        if (!is_string($id) || $id === '') {
            $cache = null;
            return null;
        }
        $row = Db::one('SELECT * FROM users WHERE id = :id AND status = :s LIMIT 1', [':id' => $id, ':s' => 'active']);
        $cache = $row;
        if ($row === null) {
            unset($_SESSION['user_id']);
        }
        return $cache;
    }

    /** @return array<string,mixed> */
    public static function requireUser(): array
    {
        $user = self::user();
        if ($user === null) {
            json_error('برای انجام این عملیات باید وارد حساب خود شوید.', 401, 'AUTH_REQUIRED');
        }
        return $user;
    }

    public static function admin(): ?array
    {
        static $cache = false;
        if ($cache !== false) {
            return $cache;
        }
        $id = $_SESSION['admin_id'] ?? null;
        if (!is_string($id) || $id === '') {
            $cache = null;
            return null;
        }
        $row = Db::one(
            'SELECT id, name, email, phone, role, two_factor_enabled, last_login_at, created_at FROM admins WHERE id = :id LIMIT 1',
            [':id' => $id]
        );
        $cache = $row;
        if ($row === null) {
            unset($_SESSION['admin_id']);
        }
        return $cache;
    }

    /**
     * @param string[] $roles allowed roles (empty = any authenticated admin)
     * @return array<string,mixed>
     */
    public static function requireAdmin(array $roles = []): array
    {
        $admin = self::admin();
        if ($admin === null) {
            json_error('دسترسی فقط برای مدیران واردشده مجاز است.', 401, 'ADMIN_AUTH_REQUIRED');
        }
        if ($roles !== [] && !in_array((string) $admin['role'], $roles, true)) {
            Security::audit('admin_forbidden', 'admin', (string) $admin['id'], ['required' => $roles]);
            json_error('شما مجوز انجام این عملیات را ندارید.', 403, 'FORBIDDEN');
        }
        return $admin;
    }

    // ── Safe projections ────────────────────────────────────────────────────

    /** @param array<string,mixed> $u @return array<string,mixed> */
    public static function publicUser(array $u): array
    {
        return [
            'id' => (string) $u['id'],
            'name' => (string) $u['name'],
            'email' => $u['email'] ?? null,
            'phone' => $u['phone'] ?? null,
            'nationalId' => $u['national_id'] ?? null,
            'addresses' => self::decodeJson($u['addresses'] ?? null, []),
            'status' => (string) ($u['status'] ?? 'active'),
            'createdAt' => $u['created_at'] ?? null,
        ];
    }

    /** @param array<string,mixed> $a @return array<string,mixed> */
    public static function publicAdmin(array $a): array
    {
        return [
            'id' => (string) $a['id'],
            'name' => (string) $a['name'],
            'email' => $a['email'] ?? null,
            'phone' => $a['phone'] ?? null,
            'role' => (string) ($a['role'] ?? 'admin'),
            'twoFactorEnabled' => (bool) ($a['two_factor_enabled'] ?? false),
            'lastLoginAt' => $a['last_login_at'] ?? null,
        ];
    }

    /** @param mixed $value @return mixed */
    private static function decodeJson($value, $default)
    {
        if (is_string($value) && $value !== '') {
            $decoded = json_decode($value, true);
            return is_array($decoded) ? $decoded : $default;
        }
        return $default;
    }

    // ── Customer authentication ─────────────────────────────────────────────

    /** @param array<string,mixed> $in */
    public static function register(array $in): array
    {
        RateLimit::guard('register', Security::clientIp(), 5, 3600, 'تعداد ثبت‌نام‌ها از این شبکه بیش از حد مجاز است.');

        $name = V::str($in, 'name', 2, 120, 'نام');
        $email = V::email($in);
        $phone = V::phone($in);
        $password = (string) ($in['password'] ?? '');
        Security::assertPasswordPolicy($password);

        if (Db::val('SELECT id FROM users WHERE email = :e LIMIT 1', [':e' => $email]) !== null) {
            throw new ValidationError('email', 'این ایمیل قبلاً ثبت شده است.');
        }
        if (Db::val('SELECT id FROM users WHERE phone = :p LIMIT 1', [':p' => $phone]) !== null) {
            throw new ValidationError('phone', 'این شماره قبلاً ثبت شده است.');
        }

        $id = Db::id();
        try {
            Db::insert('users', [
                'id' => $id,
                'name' => $name,
                'email' => $email,
                'phone' => $phone,
                'password_hash' => Security::hashPassword($password),
                'addresses' => json_encode([], JSON_UNESCAPED_UNICODE),
                'status' => 'active',
                'password_changed_at' => Db::now(),
                'created_at' => Db::now(),
                'updated_at' => Db::now(),
            ]);
        } catch (PDOException $e) {
            if ((string) $e->getCode() === '23000') {
                throw new ValidationError('email', 'این ایمیل یا شماره قبلاً ثبت شده است.');
            }
            throw $e;
        }

        Security::audit('user_registered', 'user', $id);
        $user = Db::one('SELECT * FROM users WHERE id = :id', [':id' => $id]);
        self::startUserSession($user);

        return ['user' => self::publicUser($user)];
    }

    /** @param array<string,mixed> $in */
    public static function login(array $in): array
    {
        $identifier = V::str($in, 'identifier', 3, 190, 'ایمیل یا شماره موبایل');
        $password = (string) ($in['password'] ?? '');
        RateLimit::guard('login', $identifier, 6, 900);

        $user = Db::one(
            'SELECT * FROM users WHERE (email = :id OR phone = :id2) AND status = :s LIMIT 1',
            [':id' => mb_strtolower($identifier), ':id2' => preg_replace('/\D+/', '', $identifier), ':s' => 'active']
        );

        if ($user === null || !Security::verifyPassword($password, (string) $user['password_hash'])) {
            Security::audit('login_failed', 'user', '', ['identifier' => mb_substr($identifier, 0, 3) . '***']);
            json_error('شناسه یا رمز عبور اشتباه است.', 401, 'INVALID_CREDENTIALS');
        }

        if (Security::needsRehash((string) $user['password_hash'])) {
            Db::update('users', (string) $user['id'], ['password_hash' => Security::hashPassword($password)]);
        }

        RateLimit::clear('id:login:' . mb_strtolower(substr($identifier, 0, 120)));
        self::startUserSession($user);
        Security::audit('login_success', 'user', (string) $user['id']);

        return ['user' => self::publicUser($user)];
    }

    /** @param array<string,mixed> $user */
    private static function startUserSession(array $user): void
    {
        Security::regenerateSession();
        $_SESSION['user_id'] = (string) $user['id'];
        $_SESSION['_last_seen'] = time();
    }

    public static function logout(): array
    {
        unset($_SESSION['user_id'], $_SESSION['admin_id'], $_SESSION['pending_admin_id'], $_SESSION['pending_admin_2fa']);
        Security::regenerateSession();
        return ['loggedOut' => true];
    }

    public static function me(): array
    {
        $user = self::user();
        return ['user' => $user === null ? null : self::publicUser($user)];
    }

    /** @param array<string,mixed> $in */
    public static function updateProfile(array $in): array
    {
        $user = self::requireUser();
        $updates = [];

        if (array_key_exists('name', $in)) {
            $updates['name'] = V::str($in, 'name', 2, 120, 'نام');
        }
        if (array_key_exists('phone', $in) && (string) $in['phone'] !== '') {
            $phone = V::phone($in);
            $taken = Db::val('SELECT id FROM users WHERE phone = :p AND id <> :id LIMIT 1', [':p' => $phone, ':id' => $user['id']]);
            if ($taken !== null) {
                throw new ValidationError('phone', 'این شماره برای حساب دیگری ثبت شده است.');
            }
            $updates['phone'] = $phone;
        }
        if (array_key_exists('nationalId', $in)) {
            $nid = preg_replace('/\D+/', '', arya_normalize_digits((string) $in['nationalId'])) ?? '';
            if ($nid !== '' && !preg_match('/^\d{10}$/', $nid)) {
                throw new ValidationError('nationalId', 'کد ملی باید دقیقاً ۱۰ رقم باشد.');
            }
            $updates['national_id'] = $nid === '' ? null : $nid;
        }
        if (array_key_exists('addresses', $in)) {
            $list = is_array($in['addresses']) ? $in['addresses'] : [];
            $clean = [];
            foreach ($list as $address) {
                if (is_string($address)) {
                    $address = ['full' => $address];
                }
                if (!is_array($address)) {
                    continue;
                }
                $full = trim((string) ($address['full'] ?? ''));
                if ($full === '' || mb_strlen($full) > 500) {
                    continue;
                }
                $digits = static fn ($v): string => preg_replace('/\D+/', '', arya_normalize_digits((string) $v)) ?? '';
                $clean[] = [
                    'title' => mb_substr(trim((string) ($address['title'] ?? '')), 0, 60),
                    'full' => $full,
                    'postal' => mb_substr($digits($address['postal'] ?? ''), 0, 10),
                    'plaque' => mb_substr($digits($address['plaque'] ?? ''), 0, 6),
                    'unit' => mb_substr($digits($address['unit'] ?? ''), 0, 6),
                ];
                if (count($clean) >= 10) {
                    break;
                }
            }
            $updates['addresses'] = json_encode($clean, JSON_UNESCAPED_UNICODE);
        }

        if ($updates === []) {
            throw new ValidationError('name', 'تغییری ارسال نشده است.');
        }
        $updates['updated_at'] = Db::now();

        Db::update('users', (string) $user['id'], $updates);
        Security::audit('profile_updated', 'user', (string) $user['id'], ['fields' => array_keys($updates)]);

        $fresh = Db::one('SELECT * FROM users WHERE id = :id', [':id' => $user['id']]);
        return ['user' => self::publicUser($fresh)];
    }

    /** @param array<string,mixed> $in */
    public static function deleteAccount(array $in): array
    {
        $user = self::requireUser();
        $password = (string) ($in['password'] ?? '');
        if ($password === '' || !Security::verifyPassword($password, (string) $user['password_hash'])) {
            json_error('برای حذف حساب، رمز عبور فعلی را وارد کنید.', 403, 'PASSWORD_REQUIRED');
        }

        // Orders are retained for accounting, but detached from the identity
        // (FK ON DELETE SET NULL) and flagged for the retention policy.
        Db::exec('DELETE FROM password_resets WHERE user_id = :id', [':id' => $user['id']]);
        Db::exec('DELETE FROM users WHERE id = :id', [':id' => $user['id']]);
        Security::audit('account_deleted', 'user', (string) $user['id']);

        unset($_SESSION['user_id']);
        Security::regenerateSession();
        return ['deleted' => true];
    }

    // ── Password reset (SEC-07) ─────────────────────────────────────────────

    /** @param array<string,mixed> $in */
    public static function forgot(array $in): array
    {
        $identifier = V::str($in, 'identifier', 3, 190, 'ایمیل یا شماره موبایل');
        RateLimit::guard('forgot', $identifier, 3, 900);

        $user = Db::one(
            'SELECT * FROM users WHERE email = :e OR phone = :p LIMIT 1',
            [':e' => mb_strtolower($identifier), ':p' => preg_replace('/\D+/', '', $identifier)]
        );

        if ($user !== null) {
            $ttl = (int) config('security.reset_ttl', 1800);
            $token = Security::randomToken(32);

            Db::tx(function () use ($user, $token, $ttl): void {
                Db::exec('UPDATE password_resets SET used_at = :now WHERE user_id = :uid AND used_at IS NULL', [
                    ':now' => Db::now(),
                    ':uid' => $user['id'],
                ]);
                Db::insert('password_resets', [
                    'id' => Db::id(),
                    'user_id' => (string) $user['id'],
                    'token_hash' => Security::hashToken($token, 'reset'),
                    'expires_at' => gmdate('Y-m-d H:i:s', time() + $ttl),
                    'used_at' => null,
                    'created_at' => Db::now(),
                ]);
            });

            $link = rtrim((string) config('app.url', ''), '/') . '/#/reset/' . $token;
            Notifier::sendPasswordReset($user, $link, (int) ceil($ttl / 60));
            Security::audit('password_reset_requested', 'user', (string) $user['id']);
        } else {
            Security::audit('password_reset_requested_unknown');
        }

        // Always the same answer: no account enumeration.
        return ['message' => 'اگر حسابی با این مشخصات وجود داشته باشد، لینک بازیابی ارسال می‌شود.'];
    }

    /** @param array<string,mixed> $in */
    public static function reset(array $in): array
    {
        $token = V::str($in, 'token', 20, 200, 'توکن بازیابی');
        $password = (string) ($in['password'] ?? '');
        Security::assertPasswordPolicy($password);
        RateLimit::guard('reset', Security::clientIp(), 10, 900);

        $row = Db::one(
            'SELECT * FROM password_resets WHERE token_hash = :h AND used_at IS NULL LIMIT 1',
            [':h' => Security::hashToken($token, 'reset')]
        );

        if ($row === null || strtotime((string) $row['expires_at'] . ' UTC') < time()) {
            json_error('لینک بازیابی نامعتبر یا منقضی شده است. دوباره درخواست دهید.', 400, 'RESET_INVALID');
        }

        $userId = (string) $row['user_id'];
        Db::tx(function () use ($row, $userId, $password): void {
            Db::update('users', $userId, [
                'password_hash' => Security::hashPassword($password),
                'password_changed_at' => Db::now(),
                'updated_at' => Db::now(),
            ]);
            Db::exec('UPDATE password_resets SET used_at = :now WHERE id = :id', [':now' => Db::now(), ':id' => $row['id']]);
            Db::exec('UPDATE password_resets SET used_at = :now WHERE user_id = :uid AND used_at IS NULL', [
                ':now' => Db::now(),
                ':uid' => $userId,
            ]);
        });

        Security::audit('password_reset_completed', 'user', $userId);
        return ['message' => 'رمز عبور با موفقیت تغییر کرد. اکنون وارد شوید.'];
    }

    // ── Admin authentication (SEC-03) ───────────────────────────────────────

    /** @param array<string,mixed> $in */
    public static function adminStart(array $in): array
    {
        $identifier = V::str($in, 'identifier', 3, 190, 'شناسه');
        $password = (string) ($in['password'] ?? '');
        RateLimit::guard('admin_login', $identifier, 5, 900, 'تلاش‌های ورود بیش از حد مجاز است. ۱۵ دقیقه بعد تلاش کنید.');

        $admin = Db::one(
            'SELECT * FROM admins WHERE email = :e OR phone = :p LIMIT 1',
            [':e' => mb_strtolower($identifier), ':p' => $identifier]
        );

        if ($admin !== null && !empty($admin['locked_until']) && strtotime((string) $admin['locked_until'] . ' UTC') > time()) {
            json_error('حساب شما موقتاً قفل شده است. بعداً تلاش کنید.', 423, 'ADMIN_LOCKED');
        }

        if ($admin === null || !Security::verifyPassword($password, (string) $admin['password_hash'])) {
            if ($admin !== null) {
                $attempts = (int) $admin['failed_attempts'] + 1;
                $update = ['failed_attempts' => $attempts];
                if ($attempts >= 10) {
                    $update['locked_until'] = gmdate('Y-m-d H:i:s', time() + 900);
                    $update['failed_attempts'] = 0;
                }
                Db::update('admins', (string) $admin['id'], $update);
            }
            Security::audit('admin_login_failed');
            json_error('شناسه یا رمز عبور اشتباه است.', 401, 'INVALID_CREDENTIALS');
        }

        if (Security::needsRehash((string) $admin['password_hash'])) {
            Db::update('admins', (string) $admin['id'], ['password_hash' => Security::hashPassword($password)]);
        }
        Db::update('admins', (string) $admin['id'], ['failed_attempts' => 0, 'locked_until' => null]);

        Otp::issue('admin', (string) $admin['id'], 'login', $admin);

        session_regenerate_id(true);
        $_SESSION['pending_admin_id'] = (string) $admin['id'];
        $_SESSION['pending_admin_at'] = time();
        unset($_SESSION['pending_admin_2fa'], $_SESSION['admin_id'], $_SESSION['_csrf']);
        Security::csrfToken();

        return [
            'otpRequired' => true,
            'targetMasked' => Otp::maskedTarget($admin),
            'expiresIn' => (int) config('security.otp_ttl', 300),
        ];
    }

    /** @param array<string,mixed> $in */
    public static function adminVerify(array $in): array
    {
        $pendingId = $_SESSION['pending_admin_id'] ?? null;
        if (!is_string($pendingId) || $pendingId === '') {
            json_error('ابتدا مرحله اول ورود را انجام دهید.', 401, 'STEP1_REQUIRED');
        }

        if (time() - (int) ($_SESSION['pending_admin_at'] ?? 0) > 900) {
            self::clearPending();
            json_error('زمان ورود منقضی شده است. دوباره تلاش کنید.', 401, 'LOGIN_EXPIRED');
        }

        $code = preg_replace('/\D+/', '', (string) ($in['otp'] ?? '')) ?? '';
        RateLimit::guard('admin_otp', $pendingId, 5, 600, 'تعداد تلاش‌های کد تایید بیش از حد مجاز است.');

        $admin = Db::one('SELECT * FROM admins WHERE id = :id LIMIT 1', [':id' => $pendingId]);
        if ($admin === null) {
            self::clearPending();
            json_error('حساب یافت نشد.', 401, 'ADMIN_NOT_FOUND');
        }

        if (!Otp::verify('admin', (string) $admin['id'], 'login', $code)) {
            Security::audit('admin_otp_failed', 'admin', (string) $admin['id']);
            json_error('کد تایید اشتباه یا منقضی شده است.', 401, 'OTP_INVALID');
        }

        if (!empty($admin['two_factor_enabled'])) {
            $_SESSION['pending_admin_2fa'] = true;
            return ['twoFactorRequired' => true];
        }

        return self::completeAdminLogin($admin);
    }

    /** @param array<string,mixed> $in */
    public static function adminSecondary(array $in): array
    {
        $pendingId = $_SESSION['pending_admin_id'] ?? null;
        if (!is_string($pendingId) || $pendingId === '' || empty($_SESSION['pending_admin_2fa'])) {
            json_error('درخواست نامعتبر است.', 401, 'STEP2_REQUIRED');
        }
        RateLimit::guard('admin_2fa', $pendingId, 5, 600);

        $secret = (string) ($in['secondaryPassword'] ?? '');
        $admin = Db::one('SELECT * FROM admins WHERE id = :id LIMIT 1', [':id' => $pendingId]);
        if ($admin === null || empty($admin['two_factor_password_hash'])
            || !Security::verifyPassword($secret, (string) $admin['two_factor_password_hash'])) {
            Security::audit('admin_2fa_failed', 'admin', (string) $pendingId);
            json_error('رمز دومرحله‌ای اشتباه است.', 401, 'SECONDARY_INVALID');
        }

        return self::completeAdminLogin($admin);
    }

    /** @param array<string,mixed> $admin */
    private static function completeAdminLogin(array $admin): array
    {
        Security::regenerateSession();
        $_SESSION['admin_id'] = (string) $admin['id'];
        $_SESSION['_last_seen'] = time();
        self::clearPending();
        Db::update('admins', (string) $admin['id'], ['last_login_at' => Db::now(), 'failed_attempts' => 0]);
        Security::audit('admin_login_success', 'admin', (string) $admin['id']);
        RateLimit::clear('id:admin_login:' . strtolower((string) ($admin['email'] ?? '')));

        return [
            'twoFactorRequired' => false,
            'admin' => self::publicAdmin($admin),
            'csrfToken' => Security::csrfToken(),
        ];
    }

    private static function clearPending(): void
    {
        unset(
            $_SESSION['pending_admin_id'],
            $_SESSION['pending_admin_at'],
            $_SESSION['pending_admin_2fa']
        );
    }

    public static function adminSession(): array
    {
        $admin = self::admin();
        return [
            'loggedIn' => $admin !== null,
            'admin' => $admin === null ? null : self::publicAdmin($admin),
            'csrfToken' => Security::csrfToken(),
        ];
    }

    // ── Admin account management (SEC-16, superadmin only) ──────────────────

    public static function admins(): array
    {
        self::requireAdmin(['superadmin']);
        $rows = Db::all(
            'SELECT id, name, email, phone, role, two_factor_enabled, last_login_at, created_at
             FROM admins ORDER BY created_at ASC'
        );
        return ['admins' => array_map([self::class, 'publicAdmin'], $rows)];
    }

    /** @param array<string,mixed> $in */
    public static function adminCreate(array $in): array
    {
        $actor = self::requireAdmin(['superadmin']);

        $name = V::str($in, 'name', 2, 120, 'نام');
        $email = V::email($in);
        $phone = V::phone($in);
        $password = (string) ($in['password'] ?? '');
        $role = V::str($in, 'role', 5, 20, 'نقش');
        $secondary = (string) ($in['secondaryPassword'] ?? '');

        Security::assertPasswordPolicy($password, 'password');
        if (!in_array($role, ['admin', 'support'], true)) {
            throw new ValidationError('role', 'نقش انتخاب‌شده مجاز نیست.');
        }
        if ($secondary !== '') {
            Security::assertPasswordPolicy($secondary, 'secondaryPassword');
        }
        if (Db::val('SELECT id FROM admins WHERE email = :e LIMIT 1', [':e' => $email]) !== null) {
            throw new ValidationError('email', 'این ایمیل قبلاً ثبت شده است.');
        }
        if ($phone !== '' && Db::val('SELECT id FROM admins WHERE phone = :p LIMIT 1', [':p' => $phone]) !== null) {
            throw new ValidationError('phone', 'این شماره قبلاً ثبت شده است.');
        }

        $id = Db::id();
        Db::insert('admins', [
            'id' => $id,
            'name' => $name,
            'email' => $email,
            'phone' => $phone,
            'password_hash' => Security::hashPassword($password),
            'role' => $role,
            'two_factor_enabled' => $secondary !== '' ? 1 : 0,
            'two_factor_password_hash' => $secondary !== '' ? Security::hashPassword($secondary) : null,
            'created_at' => Db::now(),
            'updated_at' => Db::now(),
        ]);

        Security::audit('admin_created', 'admin', $id, ['role' => $role, 'actor' => $actor['id']]);
        return ['id' => $id];
    }

    /** @param array<string,mixed> $in */
    public static function adminUpdate(array $in): array
    {
        $actor = self::requireAdmin(['superadmin']);
        $id = V::str($in, 'id', 1, 64, 'شناسه');
        $target = Db::one('SELECT * FROM admins WHERE id = :id LIMIT 1', [':id' => $id]);
        if ($target === null) {
            json_error('حساب مدیر یافت نشد.', 404, 'NOT_FOUND');
        }

        $updates = [];
        if (array_key_exists('name', $in)) {
            $updates['name'] = V::str($in, 'name', 2, 120, 'نام');
        }
        if (array_key_exists('phone', $in) && (string) $in['phone'] !== '') {
            $updates['phone'] = V::phone($in);
        }
        if (array_key_exists('password', $in) && (string) $in['password'] !== '') {
            Security::assertPasswordPolicy((string) $in['password']);
            $updates['password_hash'] = Security::hashPassword((string) $in['password']);
        }
        if (array_key_exists('secondaryPassword', $in)) {
            $secondary = (string) $in['secondaryPassword'];
            if ($secondary === '') {
                $updates['two_factor_enabled'] = 0;
                $updates['two_factor_password_hash'] = null;
            } else {
                Security::assertPasswordPolicy($secondary, 'secondaryPassword');
                $updates['two_factor_enabled'] = 1;
                $updates['two_factor_password_hash'] = Security::hashPassword($secondary);
            }
        }
        if ($updates === []) {
            throw new ValidationError('id', 'هیچ تغییری ارسال نشده است.');
        }
        $updates['updated_at'] = Db::now();

        Db::update('admins', $id, $updates);
        Security::audit('admin_updated', 'admin', $id, ['fields' => array_keys($updates), 'actor' => $actor['id']]);

        return ['updated' => true];
    }

    /** @param array<string,mixed> $in */
    public static function adminDelete(array $in): array
    {
        $actor = self::requireAdmin(['superadmin']);
        $id = V::str($in, 'id', 1, 64, 'شناسه');

        if ($id === (string) $actor['id']) {
            json_error('نمی‌توانید حساب خودتان را حذف کنید.', 400, 'SELF_DELETE');
        }

        $target = Db::one('SELECT * FROM admins WHERE id = :id LIMIT 1', [':id' => $id]);
        if ($target === null) {
            json_error('حساب مدیر یافت نشد.', 404, 'NOT_FOUND');
        }
        if ((string) $target['role'] === 'superadmin') {
            $count = (int) Db::val('SELECT COUNT(*) FROM admins WHERE role = :r', [':r' => 'superadmin']);
            if ($count <= 1) {
                json_error('حذف آخرین مدیر اصلی مجاز نیست.', 400, 'LAST_SUPERADMIN');
            }
        }

        Db::exec('DELETE FROM admins WHERE id = :id', [':id' => $id]);
        Security::audit('admin_deleted', 'admin', $id, ['actor' => $actor['id']]);
        return ['deleted' => true];
    }
}
