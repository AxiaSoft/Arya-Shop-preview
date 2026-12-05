# Porting the server rewrite onto the `Db.php` line

**Why this file exists.** `main` and the working branch both started at `108180c` and then solved the
same problems twice, with different architectures:

| | `main` (82 commits) | this branch (15 commits) |
|---|---|---|
| Backend | `Db.php` — one 1 762-line action router, MySQL/SQLite/Supabase via `includes/db_engine.php`, hosting-panel auto-provisioning | `api.php` + `includes/*.php`, MySQL only, `schema/*.sql` migrations |
| Storefront data | IndexedDB with server sync (`Arya_db.js` + `Arya_api.js`), demo fallback | server-first `api_client.js` |
| Admin auth | 3-step login (+2FA password), sessions, CSRF, throttle | 2-step login, sessions, CSRF, throttle |
| Features | blog, article editor, refund-ticket flow, map picker, r39–r53 header work | real paths (no `#/`), pagination, 404, legal pages, SMS panel, e-mail (SMTP) panel, shop settings, 262 PHP assertions |
| Tests | `tests/aria-regression.test.js`, `tests/engine_dialect.php`, shell e2e | six PHP suites (wasm-runnable) + 18 jsdom harnesses |

A raw `git merge` produced nine conflicted files and a tree with two auth systems, two data layers and
two `adminP.js` — i.e. a working app would have to be rebuilt anyway. So `main` is the base, and the
work from this branch is being **ported piece by piece** onto it instead of merged wholesale.

## Ported in this change

1. **Shop identity & contact settings** — `includes/shop_identity.php` (validation, public/admin
   payloads, `missing`/`complete`), three actions in `Db.php` (`site_info` public, `admin_site_info`,
   `admin_site_info_save`), stored as the `shop_identity` key in the existing `settings` table.
2. **Storefront wiring** — `assets/js/site_info.js` (`AryaSiteInfo`), loaded in `index.html` before
   the first render. The footer, the contact rows and the legal pages now read real values and print
   **«در حال تکمیل»** while a field is empty. The invented `۰۲۱-۱۲۳۴۵۶۸`, `info@premium-shop.ir` and
   «تهران، ایران» are gone from `components.js`.
3. **Legal pages** — `renderLegalPage()` in `pages.js` (قوانین، حریم خصوصی، بازگشت کالا، درباره ما)
   with routes in `functions.js`, footer links, a «محتوای نمونه» banner while the four required
   fields are empty, and the return window taken from the panel (`۱۴ روز`).
4. **Admin tab «اطلاعات و تماس»** — new `identity` tab in `adminP.js`: identity, contact, socials,
   badge links, return window, completeness banner and a sidebar badge with the number of missing
   required fields. Saves through `admin_site_info_save`, server-side validation only.
5. **`includes/compat.php`** is now required at the top of `Db.php`, so a host without `mbstring`
   still works (the polyfills were only used by the test harness before).
6. **Tests** — `tests/php/shop_identity_test.php` (43 checks, wasm, no DB), `/tmp/audit`
   `identity_site.mjs` (33 checks: footer + legal pages) and `identity_admin.mjs` (22 checks: tab,
   prefill, save payload, client-side guards, server error surfacing). main's own
   `tests/aria-regression.test.js` stays green.

Everything from the old line that main already has (auth, sessions, CSRF, OTP, rate limits, audit log,
stock/coupon transactions, reviews moderation, MySQL/SQLite engines) was **not** ported — main's
implementation is the one that stays.

## Still on the branch history, not yet ported

These are real features of the other line, kept in `git log` (commits `9d96947`, `e87c507`,
`c33086e`) for the next port:

- **SMS panel** — cost per segment, hard server-side budget cap, per-event toggles, outbox log.
- **E-mail (SMTP) panel** — encrypted password, test send, masked log, order-status mails.
- **Pagination / load-more** on the shop grid (24 per page).
- **`srcset`/WebP** images (the WebP variants are already in `assets/img/**`).
- **Real path URLs** instead of `#/` — needs `.htaccess`/nginx rewrite, so it is a deployment change
  as much as a code one.
- The **audit scorecard** in `AUDIT_REPORT.md` — it scores the `api.php` line; the numbers do not
  transfer to this tree as they stand.

## Persian summary

`main` و این شاخه هر دو از یک نقطه شروع، مسئله را دو بار و با دو معماری حل کرده‌اند؛ ادغام خام،
دو بک‌اند و دو لایه داده روی هم می‌گذاشت. بنابراین `main` مبنا شد و کارها یکی‌یکی منتقل می‌شوند.
در این مرحله: **تنظیمات هویت و تماس فروشگاه** (backend + تب ادمین)، **صفحه‌های حقوقی** (قوانین،
حریم خصوصی، بازگشت کالا، درباره ما) و **فوتر داده‌محور** منتقل شد؛ شماره/ایمیل/نشانی ساختگی از
فوتر حذف شد و تا پر شدن پنل، «در حال تکمیل» نمایش داده می‌شود. ۹۸ بررسی خودکار تازه (PHP ۴۳،
سایت ۳۳، ادمین ۲۲) و مجموعهٔ رگرسیون خودِ `main` سبز است. پنل پیامک، پنل ایمیل/SMTP، صفحه‌بندی و
تصاویر WebP در تاریخچهٔ شاخه باقی‌اند و مرحلهٔ بعدی انتقال‌اند.
