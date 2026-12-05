<?php
/**
 * Arya Shop — API front controller.
 *
 * Replaces the previous `Db.php` contract with authenticated, authorised,
 * validated and audited endpoints (see AUDIT_REPORT.md, P0).
 *
 *   GET  api.php?action=catalog.products
 *   POST api.php?action=auth.login           (header: X-CSRF-Token)
 *
 * Response envelope: { ok: bool, data?: any, msg: string, code?: string }
 */
declare(strict_types=1);

require_once __DIR__ . '/includes/bootstrap.php';
require_once __DIR__ . '/includes/notify.php';
require_once __DIR__ . '/includes/sms.php';
require_once __DIR__ . '/includes/mailer.php';
require_once __DIR__ . '/includes/settings.php';
require_once __DIR__ . '/includes/otp.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/catalog.php';
require_once __DIR__ . '/includes/payments.php';
require_once __DIR__ . '/includes/coupons.php';
require_once __DIR__ . '/includes/orders.php';
require_once __DIR__ . '/includes/tickets.php';

session_enforce_idle();

$input = request_input();
$action = (string) ($_GET['action'] ?? ($input['action'] ?? 'ping'));

/** @var array<string,array{0:string[],1:bool}> $routes  action => [methods, requiresCsrf] */
$routes = [
    // public
    'ping' => [['GET'], false],
    'csrf' => [['GET'], false],
    'catalog.products' => [['GET'], false],
    'catalog.product' => [['GET'], false],
    'catalog.categories' => [['GET'], false],
    'auth.me' => [['GET'], false],
    'auth.register' => [['POST'], true],
    'auth.login' => [['POST'], true],
    'auth.logout' => [['POST'], true],
    'auth.password.forgot' => [['POST'], true],
    'auth.password.reset' => [['POST'], true],
    'auth.profile.update' => [['POST'], true],
    'auth.account.delete' => [['POST'], true],
    'admin.session' => [['GET'], false],
    'admin.login.start' => [['POST'], true],
    'admin.login.verify' => [['POST'], true],
    'admin.login.secondary' => [['POST'], true],
    'admin.logout' => [['POST'], true],
    // customer orders & payments
    'orders.create' => [['POST'], true],
    'orders.mine' => [['GET'], false],
    'orders.get' => [['GET'], false],
    'coupons.check' => [['POST'], true],
    // support tickets
    'tickets.create' => [['POST'], true],
    'tickets.mine' => [['GET'], false],
    'tickets.get' => [['GET'], false],
    'tickets.reply' => [['POST'], true],
    'tickets.close' => [['POST'], true],
    'payments.sandbox.capture' => [['POST'], true],
    'payments.callback' => [['GET', 'POST'], false], // signed by the gateway, verified server-side
    // admin
    'admin.products.list' => [['GET'], false],
    'admin.products.save' => [['POST'], true],
    'admin.products.delete' => [['POST'], true],
    'admin.categories.save' => [['POST'], true],
    'admin.categories.delete' => [['POST'], true],
    'admin.orders.list' => [['GET'], false],
    'admin.orders.status' => [['POST'], true],
    'admin.tickets.list' => [['GET'], false],
    'site.settings' => [['GET'], false],
    'admin.settings.get' => [['GET'], false],
    'admin.settings.save' => [['POST'], true],
    'admin.email.get' => [['GET'], false],
    'admin.email.log' => [['GET'], false],
    'admin.email.save' => [['POST'], true],
    'admin.email.test' => [['POST'], true],
    'admin.sms.get' => [['GET'], false],
    'admin.sms.log' => [['GET'], false],
    'admin.sms.save' => [['POST'], true],
    'admin.sms.test' => [['POST'], true],
    'admin.coupons.list' => [['GET'], false],
    'admin.coupons.save' => [['POST'], true],
    'admin.coupons.delete' => [['POST'], true],
    'admin.tickets.reply' => [['POST'], true],
    'admin.tickets.status' => [['POST'], true],
    'admin.overview' => [['GET'], false],
    'admin.admins' => [['GET'], false],
    'admin.admins.create' => [['POST'], true],
    'admin.admins.update' => [['POST'], true],
    'admin.admins.delete' => [['POST'], true],
];

if (!isset($routes[$action])) {
    json_error('اکشن ناشناخته است.', 404, 'UNKNOWN_ACTION');
}

[$methods, $csrfRequired] = $routes[$action];
require_method(...$methods);

if ($csrfRequired && strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    Security::requireCsrf();
}

$params = array_merge($_GET, $input);

switch ($action) {
    // ── Meta ────────────────────────────────────────────────────────────────
    case 'ping':
        json_ok(['version' => ARYA_VERSION, 'time' => gmdate('c'), 'installed' => true]);

    case 'csrf':
        json_ok(['csrfToken' => Security::csrfToken()]);

    // ── Catalogue (public) ──────────────────────────────────────────────────
    case 'catalog.products':
        handle(static fn (): array => Catalog::products($params));

    case 'catalog.product':
        handle(static fn (): array => Catalog::product($params));

    case 'catalog.categories':
        handle(static fn (): array => Catalog::categories());

    // ── Customer auth ───────────────────────────────────────────────────────
    case 'auth.me':
        json_ok(['user' => ($u = Auth::user()) === null ? null : Auth::publicUser($u), 'csrfToken' => Security::csrfToken()]);

    case 'auth.register':
        handle(static fn (): array => Auth::register($params));

    case 'auth.login':
        handle(static fn (): array => Auth::login($params));

    case 'auth.logout':
        handle(static fn (): array => Auth::logout());

    case 'auth.password.forgot':
        handle(static fn (): array => Auth::forgot($params));

    case 'auth.password.reset':
        handle(static fn (): array => Auth::reset($params));

    case 'auth.profile.update':
        handle(static fn (): array => Auth::updateProfile($params));

    case 'auth.account.delete':
        handle(static fn (): array => Auth::deleteAccount($params));

    // ── Admin auth ──────────────────────────────────────────────────────────
    case 'admin.session':
        json_ok(Auth::adminSession());

    case 'admin.login.start':
        handle(static fn (): array => Auth::adminStart($params));

    case 'admin.login.verify':
        handle(static fn (): array => Auth::adminVerify($params));

    case 'admin.login.secondary':
        handle(static fn (): array => Auth::adminSecondary($params));

    case 'admin.logout':
        handle(static function (): array {
            Auth::requireAdmin();
            Security::audit('admin_logout', 'admin', (string) ($_SESSION['admin_id'] ?? ''));
            unset($_SESSION['admin_id']);
            Security::regenerateSession();
            return ['loggedOut' => true];
        });

    // ── Orders ──────────────────────────────────────────────────────────────
    case 'orders.create':
        handle(static fn (): array => Orders::create($params));

    case 'orders.mine':
        handle(static fn (): array => Orders::mine());

    case 'orders.get':
        handle(static fn (): array => Orders::get($params));

    // ── Shop settings (identity, contact, legal) ────────────────────────────
    case 'site.settings':
        handle(static fn (): array => ['settings' => SiteSettings::presentPublic()]);

    case 'admin.settings.get':
        handle(static function (): array {
            Auth::requireAdmin(['superadmin', 'admin']);
            return ['settings' => SiteSettings::presentAdmin()];
        });

    case 'admin.settings.save':
        handle(static fn (): array => ['settings' => SiteSettings::save($params, Auth::admin())]);

    // ── E-mail panel ────────────────────────────────────────────────────────
    case 'admin.email.get':
        handle(static function (): array {
            Auth::requireAdmin(['superadmin', 'admin']);
            return [
                'settings' => Mailer::presentSettings(),
                'stats' => Mailer::stats(),
                'log' => Mailer::recentLog(30)['items'],
            ];
        });

    case 'admin.email.log':
        handle(static fn (): array => ['items' => Mailer::recentLog((int) ($params['limit'] ?? 100))['items']]);

    case 'admin.email.save':
        handle(static fn (): array => Mailer::saveSettings($params, Auth::admin()));

    case 'admin.email.test':
        handle(static fn (): array => Mailer::sendTest($params, Auth::admin()));

    // ── SMS panel ───────────────────────────────────────────────────────────
    case 'admin.sms.get':
        handle(static function (): array {
            Auth::requireAdmin(['superadmin', 'admin']);
            return [
                'settings' => Sms::presentSettings(),
                'stats' => Sms::stats(),
                'log' => Sms::recentLog(30)['items'],
            ];
        });

    case 'admin.sms.log':
        handle(static function () use ($params): array {
            return ['items' => Sms::recentLog((int) ($params['limit'] ?? 100))['items']];
        });

    case 'admin.sms.save':
        handle(static fn (): array => Sms::saveSettings($params, Auth::admin()));

    case 'admin.sms.test':
        handle(static fn (): array => Sms::sendTest($params, Auth::admin()));

    // ── Coupons (FUN-08) ────────────────────────────────────────────────────
    case 'coupons.check':
        handle(static fn (): array => Coupons::check($params));

    case 'admin.coupons.list':
        handle(static fn (): array => Coupons::adminList($params));

    case 'admin.coupons.save':
        handle(static fn (): array => Coupons::adminSave($params));

    case 'admin.coupons.delete':
        handle(static fn (): array => Coupons::adminDelete($params));

    // ── Support tickets ─────────────────────────────────────────────────────
    case 'tickets.create':
        handle(static fn (): array => Tickets::create($params));

    case 'tickets.mine':
        handle(static fn (): array => Tickets::mine());

    case 'tickets.get':
        handle(static fn (): array => Tickets::get($params));

    case 'tickets.reply':
        handle(static fn (): array => Tickets::reply($params));

    case 'tickets.close':
        handle(static fn (): array => Tickets::close($params));

    case 'admin.tickets.list':
        handle(static fn (): array => Tickets::adminList($params));

    case 'admin.tickets.reply':
        handle(static function () use ($params): array {
            Auth::requireAdmin();
            return Tickets::reply($params);
        });

    case 'admin.tickets.status':
        handle(static function () use ($params): array {
            Auth::requireAdmin();
            return Tickets::close($params);
        });

    case 'payments.sandbox.capture':
        handle(static fn (): array => Payments::sandboxCapture($params));

    case 'payments.callback':
        $result = Payments::callback($params);
        // Browser redirect back to the storefront; the SPA reads the query string.
        $appUrl = rtrim((string) config('app.url', ''), '/');
        $target = $appUrl . '/#/payment-result?paid=' . (!empty($result['paid']) ? '1' : '0')
            . '&order=' . rawurlencode((string) ($result['orderId'] ?? ''));
        if (!headers_sent()) {
            header('Location: ' . $target, true, 302);
        }
        exit;

    // ── Admin: catalogue ────────────────────────────────────────────────────
    case 'admin.products.list':
        Auth::requireAdmin();
        $rows = Db::all('SELECT * FROM products ORDER BY created_at DESC LIMIT 500');
        json_ok(['products' => array_map(static function (array $row): array {
            $product = Catalog::publicProduct($row);
            $product['description'] = (string) ($row['description'] ?? '');
            $product['article'] = (string) ($row['article'] ?? '');
            $product['images'] = json_decode((string) ($row['images'] ?? '[]'), true) ?: [];
            $product['videos'] = json_decode((string) ($row['videos'] ?? '[]'), true) ?: [];
            $product['status'] = (string) ($row['status'] ?? 'published');
            $product['seo_title'] = $row['seo_title'] ?? '';
            $product['seo_description'] = $row['seo_description'] ?? '';
            return $product;
        }, $rows)]);

    case 'admin.products.save':
        handle(static fn (): array => Catalog::saveProduct($params));

    case 'admin.products.delete':
        handle(static fn (): array => Catalog::deleteProduct($params));

    case 'admin.categories.save':
        handle(static fn (): array => Catalog::saveCategory($params));

    case 'admin.categories.delete':
        handle(static fn (): array => Catalog::deleteCategory($params));

    // ── Admin: orders & overview ────────────────────────────────────────────
    case 'admin.orders.list':
        handle(static fn (): array => Orders::adminList($params));

    case 'admin.orders.status':
        handle(static fn (): array => Orders::adminStatus($params));

    case 'admin.overview':
        Auth::requireAdmin();
        $productCount = (int) Db::val("SELECT COUNT(*) FROM products WHERE status = 'published'");
        $orderCount = (int) Db::val('SELECT COUNT(*) FROM orders');
        $userCount = (int) Db::val('SELECT COUNT(*) FROM users');
        $revenue = (int) Db::val(
            "SELECT COALESCE(SUM(total), 0) FROM orders WHERE status IN ('processing','shipped','delivered') AND payment_status = 'paid'"
        );
        $pending = (int) Db::val("SELECT COUNT(*) FROM orders WHERE status = 'pending'");
        $sandbox = (int) Db::val("SELECT COUNT(*) FROM orders WHERE payment_status = 'sandbox_paid'");
        $admins = (int) Db::val('SELECT COUNT(*) FROM admins');
        json_ok([
            'products' => $productCount,
            'orders' => $orderCount,
            'users' => $userCount,
            'categories' => (int) Db::val('SELECT COUNT(*) FROM categories'),
            'reviews' => (int) Db::val('SELECT COUNT(*) FROM reviews'),
            'tickets' => (int) Db::val('SELECT COUNT(*) FROM tickets'),
            'admins' => $admins,
            'revenue' => $revenue,
            'pendingOrders' => $pending,
            'sandboxOrders' => $sandbox,
            'paymentMode' => Payments::mode(),
        ]);

    // ── Admin: accounts ─────────────────────────────────────────────────────
    case 'admin.admins':
        handle(static fn (): array => Auth::admins());

    case 'admin.admins.create':
        handle(static fn (): array => Auth::adminCreate($params));

    case 'admin.admins.update':
        handle(static fn (): array => Auth::adminUpdate($params));

    case 'admin.admins.delete':
        handle(static fn (): array => Auth::adminDelete($params));
}

json_error('اکشن پشتیبانی نمی‌شود.', 400, 'UNHANDLED');
