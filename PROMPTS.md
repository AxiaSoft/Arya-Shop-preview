# پرامپت‌های پیاده‌سازی نسخه‌ها — فروشگاه آریا

> فایل عملیاتی. **متن پرامپت‌ها انگلیسی است** تا مستقیم به ایجنت داده شود؛ توضیح‌های دور فایل فارسی می‌مانند.
> جدول قابلیت‌ها و تصمیم‌ها در [`TIERS.md`](TIERS.md) است؛ آن سند مرجع «چه در چه سطحی» و این فایل مرجع «چطور پیاده کنم».
> اگر تصمیمی عوض شد: اول `TIERS.md`، بعد همین فایل.

## نام سطح‌ها

| سطح | نام محصول | کلید داخلی | پرامپت |
|---|---|---|---|
| پیشرفته | **آریا / Aria** | `aria` | — *(همین ریپو، نقطهٔ شروع)* |
| حرفه‌ای | **هما / Homa** | `homa` | پرامپت ۱ |
| میان‌رده | **ارشا / Ersha** | `ersha` | پرامپت ۲ |
| اقتصادی | **مینو / Mino** | `mino` | پرامپت ۳ |

## پیش‌نیاز مشترک (یک‌بار)

هر سه پرامپت فرض می‌کنند `assets/js/edition.js` با `window.ARY_EDITION` و `window.aryHas(feature)` وجود دارد و `const tabs = [...]` در `adminP.js` با آن فیلتر می‌شود. اگر این پایه نیست، اول بخش «پیوست (اختیاری)» انتهای فایل را اجرا کنید.

## قواعدی که در هر سه پرامپت تکرار شده‌اند

1. **حذف واقعی، نه پنهان‌سازی** — تب، مسیر، اکشن `Db.php`، جدول و تست با هم می‌روند.
2. **در هیچ نسخه‌ای تغییر نمی‌کند:** چک‌اوت (عیناً نسخهٔ پیشرفته)، پنل کاربری، پیگیری سفارش مهمان، فاکتور + چاپ، کد تخفیف، مرجوعی/لغو، علاقه‌مندی، تنظیمات ارسال، پنل ادمین جدا، PWA/آفلاین، فونت خودی، دسترس‌پذیری AA، امنیت API.
3. **داشبورد پنل فقط یک طرح** — همان طرح پیشرفته؛ در سطوح پایین‌تر کارت‌های ماژول‌های حذف‌شده رندر نمی‌شوند.
4. **بعد از هر ویرایش:** `node --check` → `npm run build:css` → `npm test` → `npm run check` → `npm run lint:php`؛ استمپ `?v=20261022zNN` یک پله بالا.
5. **تحویل:** فایل‌های تغییریافته، تب‌های نهایی، جدول/اکشن/تست‌های حذف‌شده، خروجی چهار فرمان.

---

## پرامپت ۱ — «هما» (حرفه‌ای) / Homa · Professional (۱۶ → ۱۲ تب)

```text
You are working in the repo AxiaSoft/Arya-Shop-preview — a Persian (RTL) e-commerce storefront built with vanilla JavaScript (no framework) and a single-entry PHP backend (Db.php + includes/).

TASK
Build the "Homa" edition (product name: هما) — the Professional level — by trimming the current "Aria" edition (the Advanced level — the repo as it is today).
The product/edition name is "Homa": use it in docs, labels and any user-facing edition name. Keep the internal edition key as `homa`. The shared edition flag already exists (assets/js/edition.js exposes window.ARY_EDITION and window.aryHas(feature)), and the admin sidebar tabs are filtered with it.

TARGET ADMIN TABS (12)
Dashboard, Products, Orders, Categories, Reviews, Support, Shipping Settings, Payment Gateway, Blog, Coupons, Home Page, Settings (sub-sections: brand/contact, email, SMS, admin users).

REPO MAP (read before editing)
- index.html = storefront SPA; admin.html = admin panel as a SEPARATE app (adminP.js is loaded only there); 404.html.
- assets/js/functions.js = globals and state; pages.js = all storefront pages including checkout and the customer account panel; components.js = header/footer/mobile drawer; adminP.js = admin panel; the tab list is `const tabs = [...]` around line 852 of adminP.js.
- assets/css/tailwind.css is built from tailwind.config.js + assets/css/tailwind.src.css; style.css / ds.css / theme.css / fonts.css are hand-written.
- Build/verify: npm run build:css, npm test (node --test + jsdom, 79 tests), npm run check (tools/check-all.mjs + tools/checks/*.mjs), npm run lint:php.

WORK ITEMS
1. Database drivers: keep only MySQL and SQLite. Remove PostgreSQL, Supabase and SQL Server from the install wizard (index.html), from includes/db_engine.php and from the Arya_db.js client. Keep the column-migration logic and tests/engine_dialect.php green for the two remaining drivers.
2. Remove the "automatic database provisioning from a hosting panel" feature entirely: cPanel/WHM, DirectAdmin, Plesk, API-token flow, auto-create database. Remove it from the wizard and from the backend action(s) in Db.php. If a helper file becomes dead, delete it.
3. Merge tabs: the content of "Identity & Contact", "Email", "SMS" and "Admin Users" moves into one "Settings" tab with segmented sub-sections. Remove the four standalone tabs.
4. Roles: cap at two (full admin, order operator). Remove any UI for custom roles/permission matrices.
5. Blog editor: replace the heavyweight rich-text editor (wp_editor) with a textarea plus a minimal toolbar (paragraph, heading, list, link, image) while keeping the same stored HTML and the same save path.
6. Keep the "Database" tab but it must only offer MySQL/SQLite (no auto-provisioning).
7. Gate every change behind aryHas() so the Aria edition can still be restored.

HARD CONSTRAINTS (violation = task rejected)
- Do NOT change checkout behaviour, the customer account panel, invoices, coupons, returns/cancellations, shipping settings (base cost, free-over threshold, delivery slots), reviews in the storefront, blog in the storefront, support tickets, wishlist, PWA/service worker, accessibility (skip link, AA contrast, focus trap) or API security.
- The admin panel must stay a separate app; no panel code may ever load on the storefront.
- Deleting a wizard field must not leave a dangling error message or an unreachable code path.

VERIFICATION
Run and paste the output of: node --check on every changed JS file, npm run build:css, npm test, npm run check, npm run lint:php. Bump the asset stamp ?v=20261022zNN in index.html and admin.html.

DELIVERABLES
1) Changed-file list. 2) Final tab list read from the `tabs` array. 3) Anything removed that a user might notice (driver options, provisioning UI), with the exact new user-facing message. 4) Command outputs.
```

## پرامپت ۲ — «ارشا» (میان‌رده) / Ersha · Standard (۱۲ → ۷ تب)

```text
You are working in the repo AxiaSoft/Arya-Shop-preview — a Persian (RTL) e-commerce storefront in vanilla JS with a single-entry PHP backend (Db.php + includes/). The shared edition flag (assets/js/edition.js, window.aryHas()) already exists.

TASK
Build the "Ersha" edition (product name: ارشا) — the Standard level — from the current codebase.
The product/edition name is "Ersha": use it in docs, labels and any user-facing edition name. Keep the internal edition key as `ersha`. The goal is maximum savings in content and payment-configuration modules while the purchase path and basic support stay intact.

TARGET ADMIN TABS (7)
Dashboard, Orders, Products, Categories, Reviews, Coupons, Settings (shipping settings, SMS, one payment gateway, brand).

WORK ITEMS (real removal, never hidden UI)
1. Blog: remove it completely — admin tab, storefront "blog" and "article" pages in pages.js, their routes, the blog actions/tables in Db.php, and blog cards in the footer and home page. Skip the related tests and assert the absence in tools/checks/edition.mjs.
2. Tickets/chat: remove the Support admin tab and the "Support" tab inside the customer account panel. On the storefront, replace it with a simple contact form (name, mobile, message) that submits to the store's email/WhatsApp. Remove the ticket route from the customer path even if the table remains.
3. Email: remove completely (SMTP, email OTP, email notifications). Login/OTP must be SMS-only. Verify no login path still depends on email.
4. Payment gateway: keep exactly one (the default gateway). Remove the other gateway drivers and their settings from the panel and from includes/payments.php.
5. Home page editing: only the hero (title, subtitle, image, CTA) stays editable from the panel. The multi-slide slider, CTA banner, trust logos and footer map fall back to fixed defaults.
6. Reviews: no moderation workflow — a review is published immediately and the admin can only delete it. Remove the "pending" counter.
7. Dashboard: keep the same single dashboard design, but do not render cards for modules that no longer exist (blog, tickets).

HARD CONSTRAINTS (violation = task rejected)
- Checkout must stay IDENTICAL to the Aria edition: saved addresses (up to 10), pick-on-map address, delivery slots with extra cost, coupon line, single gateway, confirm modal, order created before payment, retry payment from "My orders".
- Do NOT change the customer account panel (orders, addresses, profile, wishlist, return/cancel requests), invoices (printable), coupons, returns, shipping settings, PWA/offline, accessibility or API security.
- The admin panel must stay a separate app; no panel code on the storefront.

VERIFICATION
node --check on changed JS, npm run build:css, npm test, npm run check, npm run lint:php. Bump the asset stamp in index.html and admin.html.

DELIVERABLES
1) Changed-file list. 2) Exact list of tables/actions that are no longer created or called, so a fresh Ersha install never creates them. 3) List of skipped tests with the reason. 4) Command outputs.
```

## پرامپت ۳ — «مینو» (اقتصادی) / Mino · Lite (۷ تب)

```text
You are working in the repo AxiaSoft/Arya-Shop-preview — a Persian (RTL) e-commerce storefront in vanilla JS with a single-entry PHP backend (Db.php + includes/). The shared edition flag (assets/js/edition.js, window.aryHas()) already exists.

TASK
Build the "Mino" edition (product name: مینو) — the Lite level. The internal edition key stays `mino`.
This is the most sensitive edition: checkout must remain byte-for-byte equivalent in behaviour to the Aria edition, so the savings come from content/configuration modules only.

TARGET ADMIN TABS (7)
Dashboard, Orders, Products, Categories, Customers, Coupons, Shipping Settings.

WORK ITEMS
1. Remove these modules completely (tab + storefront route + Db.php action + table if unused elsewhere + tests): blog, product reviews, tickets/chat, email, SMS panel, multi-admin users/roles (single admin only), multi-database drivers, live home-page editor, brand/contact settings, multiple payment gateways, multiple shipping carriers.
2. Simple products: no variants (color/size), no multi-image gallery — one main image, description, price, stock. Migration rule: an existing product with variants must render its first variant in the Mino edition without throwing and without losing the price.
3. Customers: a read-only tab (name, mobile, order count, lifetime total) that can open that customer's orders. No editing, no roles.
4. Coupons: one simple type (percentage or fixed amount + minimum order). Drop the "free shipping" coupon and the complex cap rules.
5. Shipping settings: keep this tab fully, exactly like the other editions (this is the one settings tab Mino keeps) — base cost, free-over threshold, delivery time slots and their extra cost. This tab must NOT be removed.
6. Configuration that is no longer editable in the panel moves to config.php and is read-only in Lite: brand name and color, logo, payment gateway credentials, SMS/email credentials, contact numbers, database connection. No admin form may edit these in the Mino edition.
7. Customer account panel: two tabs — "My orders" (details, invoice, return/cancel request) and "My information" (name, mobile, saved addresses, wishlist). Remove the support tab.
8. Storefront trims: remove blog, article, standalone About and Contact pages (contact lives in the footer), product reviews, and advanced shop filters (keep search + category only).

HARD CONSTRAINTS (violation = task rejected)
- Checkout stays IDENTICAL to Aria (the Advanced level): buyer info, saved addresses with pick-on-map, delivery slots with extra cost, coupon line, order-vs-payment separation (order is created even if payment fails), retry payment, invoice access afterwards.
- Do NOT change: customer account panel, guest order tracking, invoice + print, coupons, returns/cancellations, wishlist (guest list must still merge into the account after login), shipping settings, PWA/offline, self-hosted font, accessibility (AA contrast, skip link, focus trap), API security, CSRF and rate limiting.
- The admin panel stays a separate app with its own login; no panel code on the storefront.

VERIFICATION
1. Prove checkout parity: diff the field list of the checkout form and the values produced by aryCartPricing() (subtotal, shipping, discount, total) between Aria and Mino for the same cart fixtures; paste both sides.
2. node --check on changed JS, npm run build:css, npm test, npm run check, npm run lint:php. Bump the asset stamp in index.html and admin.html.

DELIVERABLES
1) Final tab list. 2) Checkout parity evidence. 3) List of new config.php keys with sample values and where each is read. 4) Skipped tests with reasons. 5) Command outputs.
```

## پیوست (اختیاری) — پیش‌نیاز فنی: edition.js

این پرامپت چهارم نیست؛ فقط راه‌اندازی اولیهٔ feature flag است و تنها اگر `assets/js/edition.js` وجود ندارد لازم است. سه پرامپت بالا به آن وابسته‌اند.

```text
You are working in the repo AxiaSoft/Arya-Shop-preview. Add the edition-flag foundation only — no user-visible behaviour may change.

WORK ITEMS
1. Create assets/js/edition.js exposing:
   - window.ARY_EDITION = read from (a) window.ARYA_EDITION if already set, (b) the data-edition attribute on <html>, default "aria"; allowed values: aria | homa | ersha | mino (Advanced / Professional / Standard / Lite).
   - window.aryHas(feature) backed by a feature map with at least: dashboard, shippingSettings, coupons, invoice, returns, wishlist, reviews, blog, tickets, email, homeEditor, multipleGateways, multipleDrivers, databaseTab, roles, customersTab.
     Rules:
       aria  = everything true (the current repo behaviour).
       homa  = same as aria except multipleDrivers false (MySQL + SQLite only) and databaseTab keeps no auto-provisioning.
       ersha = blog false, tickets false, email false, multipleGateways false, multipleDrivers false, databaseTab false, roles false, customersTab false; homeEditor limited to the hero; reviews true without moderation.
       mino  = only dashboard, shippingSettings, coupons, invoice, returns, wishlist, customersTab; everything else false.
2. Load edition.js before every other project script in index.html and admin.html, and set data-edition on <html> in both files (default "aria").
3. In adminP.js filter the `const tabs = [...]` array with aryHas so a disabled tab is never rendered (not hidden with CSS). In pages.js, block the storefront routes of disabled modules and redirect to home.
4. Make tests edition-aware: in tests/node, wrap blog/reviews/tickets/database test files in a conditional skip based on process.env.ARYA_EDITION. Do not delete any test.
5. Add tools/checks/edition.mjs asserting: every panel tab is aryHas-gated; for each of the four edition values the resulting tab list matches the table in TIERS.md; edition.js is loaded before pages.js and adminP.js in both HTML files.

HARD CONSTRAINTS
- Zero behaviour change for edition "aria". Checkout, customer panel, invoices, coupons, returns, shipping settings, wishlist and PWA must be untouched.
- node --check, npm run build:css, npm test, npm run check, npm run lint:php must pass. Bump the asset stamp.

DELIVERABLES
Changed files, the three resulting tab lists, and how to switch editions (data-edition attribute or the ARYA_EDITION global).
```

## یادداشت استفاده

- قبل از هر پرامپت، آخرین `main` را بگیرید؛ بعد از هر کدام `npm run build:css` را فراموش نکنید (CI اگر CSS با سورس هم‌خوان نباشد قرمز می‌شود).
- ترتیب منطقی: تب‌های پنل → مسیرهای ویترین → اکشن/جدول بک‌اند → تست‌ها → چک‌لیست «نباید تغییر کند».
- بعد از هر نسخه، `TIERS.md` را با واقعیت کد هم‌خوان کنید تا پرامپت‌ها کهنه نشوند.
