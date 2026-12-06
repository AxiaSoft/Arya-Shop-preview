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

## Ported in the second pass

7. **Pagination** — the shop grid and list render 24 products with a «نمایش ۲۴ محصول بیشتر» button and a
   «X از Y» counter; the page resets on any filter/search/sort change and is clamped to the last page.
8. **Images** — `tools/make-variants.py` produces 480/960/1440 WebP variants (5.7 MB of sources → 926 KB)
   and `assets/js/img_variants.js` carries the manifest plus `aryImgAttrs()`, which adds
   `srcset`/`sizes`/`width`/`height`/`decoding=async` only for images it knows. Wired into the product
   card, the about blocks and the gallery thumbnails, so the layout no longer shifts while images load.
9. **E-mail panel** — `includes/mailer.php` + `includes/secret.php` + four actions in `Db.php`
   (`admin_email_get/save/test`, log included): SMTP (STARTTLS/SSL, AUTH LOGIN) or `mail()`, per-event
   switches, test send, masked log and stats. The password is encrypted at rest with `API_SECRET` and
   never leaves the server; the panel only ever shows `secr••••••1234`. `mail_log` was added to the
   declarative schema, so it appears on the next `createSchema()` without a migration. Changing an
   order's status sends «وضعیت سفارش» to the customer (looked up by phone) **after** the commit and
   inside try/catch, so a mail failure can never undo the order.

## Ported in the third pass

10. **SMS panel** — `includes/sms.php` (settings JSON in `settings`, key encrypted with `Secret`, per-event
    switches, segment/cost model, hard monthly budget that blocks **before** any network call) plus
    `admin_sms_get/save/test` and the «پیامک» tab: provider (kavenegar / sms.ir / generic webhook),
    masked key, sender line, price per segment, budget bar with this month's spend, six event switches,
    test send and a masked log. `sms_log` was added to the declarative schema.
11. **One-time codes are finally delivered for real** — `ary_deliver_otp()` is called from
    `rememberPendingOtp()`, so admin login, customer login, password reset and password change all
    attempt an SMS (for a phone) or an e-mail (for an address). The attempt is logged, never thrown:
    a provider outage cannot lock anyone out, and demo mode still shows the code in the UI.

## Still on the branch history, not yet ported

These are real features of the other line, kept in `git log` (commits `9d96947`, `e87c507`,
`c33086e`) for the next port:


- **Real path URLs** instead of `#/` — needs `.htaccess`/nginx rewrite, so it is a deployment change
  as much as a code one.
- The **audit scorecard** in `AUDIT_REPORT.md` — it scores the `api.php` line; the numbers do not
  transfer to this tree as they stand.

## Ported in the fourth pass

12. **Real path URLs** — the storefront now lives at `/shop`, `/product`, `/blog`, `/about`, `/terms`,
    `/privacy`, `/returns`, … instead of `#/shop`. Old `#/` links are still read, so bookmarks and
    anything linked before this change keep working; what gets written is always the real path. The
    admin stays on `admin.html#/admin/<tab>` (separate document, `noindex`). `window.ARYA_BASE_PATH`
    covers sub-folder deployments.
13. **Server rules to match** —
    * `.htaccess`: existing files first, `/admin…` → `admin.html`, the known SPA routes → `index.html`,
      everything else → `ErrorDocument 404` with a real 404 status.
    * `router.php`: same whitelist for `php -S` (previously it answered *every* unknown path with
      `index.html`, which is a soft-404).
    * `deploy/nginx.conf.example`: the same three rules for nginx + PHP-FPM, with the internal folders
      denied and `Db.php` marked `no-store`.
    * `robots.txt`: allows the real paths, disallows `/admin`, `Db.php` and the internal folders.
14. **Per-page metadata** — `assets/js/seo.js` rewrites `document.title`, `meta description`,
    `link rel=canonical` and the `og:*`/`twitter:card` set after every render: the shop pages get their
    own title, a product page takes the product name, price and cover image, an article takes the
    post's title/excerpt/cover, and the admin is `noindex, nofollow`. The canonical drops the query
    string so `?utm=…` cannot mint a duplicate, keeps the base path on sub-folder installs, and treats
    `/index.html` as `/`. `goTo()` now writes the URL *before* rendering, so canonical and `og:url`
    are never one page behind.

## Ported in the fifth pass

15. **Iranian payment gateways** — the storefront can now take money. `includes/payments.php` is a
    registry, not a pile of ifs: every gateway declares its kind, its amount unit (rial vs toman) and
    its credential fields, so adding a PSP is a row, not a new module.
    * **Live code paths (10):** زرین‌پال، زیبال، آی‌دی‌پی، پی‌آی‌آر، نکست‌پی، پی‌پینگ (REST) and
      به‌پرداخت ملت، پارسیان (SOAP, terminal + username/password, no certificate).
    * **Listed but blocked (6):** سامان، سداد، پاسارگاد، آسان‌پرداخت، ایران‌کیش، سپهر — all need a
      certificate/RSA signing; the panel shows them with the reason and refuses to enable them instead
      of pretending. Put the key on the server and they become one registry row each.
    * **Server-side truth:** `pay_start` reads the amount from the order row (the browser only sends an
      id), `pay_callback` re-verifies with the gateway using the stored amount, compares any amount the
      gateway echoes back, and only moves `pending → processing` — a replayed callback leaves a shipped
      order alone. Credentials are encrypted with `Secret`; the browser only ever sees `has/filled` and a
      masked hint. Every attempt lands in `payment_log`.
    * **UI:** a new «درگاه پرداخت» tab (enable switch, gateway picker, per-gateway fields rendered from
      the catalog, sandbox toggle where the gateway supports it, amount bounds, callback URL, last ten
      transactions) and a real checkout hand-off — redirect for REST gateways, hidden-form POST for
      Mellat, a single retry when the freshly created order has not reached the server yet.
    * **Not claimed:** nothing here has been run against a real merchant account. The request/verify
      shapes match the published APIs and are covered by 111 offline checks, but the first live
      transaction per gateway is still a step the shop owner has to take.

## Ported in the sixth pass

16. **Order invoices** — `/invoice?id=…&t=…` renders a standalone, printable receipt: shop identity
    (with «در حال تکمیل» where it is genuinely missing), items, subtotal/shipping/discount/total,
    payment state with gateway label and reference, delivery slot, tracking code, Jalali date and the
    return window. The link is signed (HMAC over order id + creation time) and only issued by
    `invoice_link`, which requires either an admin session or the phone number the order was placed
    with — knowing an order id is not enough. Everything user-supplied is escaped (the test feeds a
    `<script>` name and an `onerror` image through it). Clean route added to `.htaccess`, `router.php`
    and the nginx sample.
17. **SMS on order status** — changing an order's status used to mail the customer and silently stop
    when there was no e-mail on file. Now the SMS goes out first (if the SMS panel is on), then the
    e-mail — customers without an e-mail address finally hear about their order.

## Ported in the seventh pass

18. **Carriers and tracking** — `includes/shipping.php` is a registry of Iranian carriers (post, tipax,
    chapar, mahex, courier, freight, in-person). An order now carries a carrier, and the admin order
    card finally has a place to **enter the tracking code** (it had none — the field existed in the
    database and was never writable). The customer gets a «پیگیری مرسوله» link when the carrier has a
    direct template, or the carrier's own tracking page otherwise — no guessed deep links.
19. **Invoice delivery** — when a payment verifies, the signed invoice link goes out by SMS (and by
    e-mail when the customer has one). A failed send is logged and never fails the payment.
20. **JSON-LD + sitemap** — product pages emit `Product` with price (rial) and availability, articles
    emit `BlogPosting`, the front page emits `Store`/`WebSite`/`Organization`. `/sitemap.xml` is built
    from the static pages, the catalogue and the published articles, with an empty urlset when no
    domain is known rather than fake `example.com` URLs.

## Ported in the eighth pass

21. **The GitHub Pages preview works as a site** — the deployment path is no longer lost. `navigation.js`
    detects the sub-folder prefix (`/Arya-Shop-preview`) from its own script URL, so relative image paths
    resolve under the project path instead of the domain root; `static_404.js` turns a Pages 404 on
    `/Arya-Shop-preview/shop` (or a hard refresh) back into the app with `#/shop`; `seo.js` builds
    `og:image`/`Store.image` from existing files (the old `assets/img/og-default.png` never existed);
    `.nojekyll` stops Jekyll from touching the tree. Tests: `tests/node/pages_assets.test.mjs` (6,
    dependency-free: every catalog/variant/HTML asset must exist, no root-absolute asset URLs) and
    `tests/node/pages_routing.test.mjs` (9, jsdom: base detection, hash mode on static hosts, path mode
    on PHP hosts, `#/article/<id>` survives a reload).

## Ported in the ninth pass

22. **Home images are uploaded, not pasted** — the «صفحه اصلی» tab used to ask for an image URL; it now
    takes a file from the device (hero + every «معرفی مجموعه» block), shows a preview, and offers
    change/remove. Files are validated (image MIME, 12 MB cap) and downscaled to 1600 px JPEG (quality
    0.8) before they enter `state.home` / `state.aboutBlocks`, so the page does not carry a 4 MB photo.
    A URL field is still reachable behind «یا آدرس تصویر» for remote images. Home content is now part of
    the persisted state, so an uploaded hero survives a refresh, and a full quota shows a clear message
    instead of silently dropping the edit.
23. **Dashboard welcomes the signed-in person** — the plain «داشبورد مدیریت» heading became a greeting
    card: «خوش آمدید، <name>» with the role chip (مالک / مدیر اصلی, مدیر, or حساب نمایشی), the e-mail, the
    Persian date, and shortcuts to orders/products/home editor. Identity comes from the admin session
    (`state.user`, filled by `admin.html` on login or session restore) with a safe fallback when absent.

## Ported in the tenth pass

24. **Every home image is editable from the panel** — the «صفحه اصلی» tab now also owns the hero slider
    (add/remove slides up to 8, replace a default slide by uploading, reset to the shipped slides), the
    closing CTA banner, and the site logos (header, footer, Instagram, Telegram, WhatsApp). `aryHome()`
    resolves these with the shipped defaults, so an empty value never blanks the site; `pages.js` and
    `components.js` read the resolved values (slider backgrounds, CTA background, header/footer logos and
    social icons). New test: `tests/node/home_media_customize.test.mjs` (6, storefront render from
    `state.home`), plus 3 more cases in `admin_home_upload.test.mjs` (11 total).

## Brand text and footer map (panel)

The home editor now also owns the text next to the logo (header **and** footer) and the footer Google Map.
`state.home.brand = {text, color}` — empty text falls back to `config.store_name`; empty/invalid colour means
"auto" (white in dark mode, black in light mode via `html[data-aria-theme] .ary-brand-text` in `theme.css`), an
explicit `#hex`/`rgb()`/`hsl()` becomes an inline `color:`. `state.home.map = {embed, coords, hidden}` —
an embed URL or a pasted `<iframe>` (only its `src` survives validation: `https` + `(www.|maps.)google.com/maps`),
or coordinates turned into an embed URL, or `hidden` to drop the map; all empty keeps `ARYA_DEFAULT_MAP_EMBED`.
CSP `frame-src` on both pages now allows `https://maps.google.com`. New test:
`tests/node/brand_map.test.mjs` (14 — storefront render, CSS auto-colour, map sanitising, admin handlers).

## About section and a panel that stops jumping

The «معرفی مجموعه» block on the home page is now fully panel-owned: `home.about_badge`, `home.about_title`,
`home.about_sub` plus per-block `title` / `text` / `stat_n` / `stat_l` / `image`, with add, delete and a
«پیش‌فرض» reset. Block title and image URL are escaped/sanitised on render (the title used to be
interpolated raw — a stored-XSS hole that the new test covers).

Panel typing no longer re-renders the whole panel: `aryQuietWrite()` raises `window.__arySkipRender` while the
setter runs, and both the `AppState` subscriber and the `notify()` fallback render are skipped, so the field
keeps focus and the page keeps its scroll. Two related fixes in `functions.js`: the "scroll to top" now only
fires when the *page* actually changed (`!samePage` instead of `state.prevPage !== state.page`, which was true
forever in the panel), and focus restore now works for fields without an `id` (by `oninput` signature + index).
New test: `tests/node/about_editor.test.mjs` (11) — including focus/caret restoration through
`window.aryKeepState`, a hook that only exists when `__ARY_TEST_HOOKS` is set.

## Mobile menu animation and icon centring

The drawer used to sit 26 px inside the viewport and fade in, which read as "opening from the middle":
it now starts fully outside the right edge (`translate3d(100%, 0, 0)`) and slides in over 420 ms; only the
scrim fades, the leftover strip is a real tap target again (the `ml-auto` that starved it is gone), the page
behind is scroll-locked while open, and `Esc` closes. Close buttons on the storefront moved from the `✕`
text glyph to `aryIcon('x')`, and `button > svg.ary-ic:only-child` is now `display:block; margin-inline:auto`
so baseline/leading no longer pushes single icons off-centre — deliberately *not* touching the button's own
`display`, so the `md:hidden` hamburger still hides on desktop. New test:
`tests/node/mobile_menu_icons.test.mjs` (10).

## Overlay scrim and the shop filter panel

The drawer is translucent (a gradient at 84–90% alpha), so the strip beside it was the only darkened area and
the page showed through the panel itself. The scrim is now its own absolutely positioned layer (`inset:0`)
underneath the drawer (z-index 1), so the whole page behind is dimmed regardless of the panel's alpha.

The shop filter panel now opens and closes exactly like the drawer: same 420 ms `cubic-bezier(.22,.9,.3,1)`
slide off the right edge, a delayed `visibility` transition so the exit animation is visible (it used to vanish
instantly), body scroll lock, focus moved into the panel, `aria-hidden` / `aria-expanded`, and `Esc` to close.
Scroll locking is shared through `window.aryBodyLock(key, on)`, so closing one overlay keeps the other's lock.
New test: `tests/node/filter_panel.test.mjs` (5).

## What is left

Final numbers and the full list are in `AUDIT_REPORT.md` §27 (EN) and ۲۷ (FA): weighted **81**, holistic
**83**. Nothing in the ported scope is open. What remains is either the owner's (merchant accounts, real
domain/TLS, legal identity fields, carrier contracts) or a named, costed code decision:
remove `adminP.js` from the storefront bundle (1.3 MB of JS today), build Tailwind once instead of in the
browser, pre-render the static pages for crawlers, add CI, move carrier templates into the panel, and a
TOTP second factor.

## Test totals

`tests/php/shop_identity_test.php` 43 · `tests/php/mailer_test.php` 56 · `tests/php/sms_test.php` 64 ·
`identity_site` 33 · `identity_admin` 22 · `pagination` 19 · `images` 18 · `email_admin` 31 ·
`sms_admin` 31 · `routing` 21 · `seo` 28 · `payments` 111 · `payments_admin` 39 · `invoice` 72 · `invoice_ui` 12 · `shipping` 28 · `sitemap` 19 · `seo_ld` 27 · `carriers_ui` 27 → **701 checks**, plus main's `tests/aria-regression.test.js` (r40→r46 ALL GREEN),
`php -l` on 22 files, and the Node suites `tests/node/pages_assets.test.mjs` (6) + `tests/node/pages_routing.test.mjs` (10)
+ `tests/node/admin_home_upload.test.mjs` (11) + `tests/node/home_media_customize.test.mjs` (6) + `tests/node/brand_map.test.mjs` (14) + `tests/node/about_editor.test.mjs` (11) + `tests/node/mobile_menu_icons.test.mjs` (10) + `tests/node/filter_panel.test.mjs` (5).

## Persian summary

`main` و این شاخه هر دو از یک نقطه شروع، مسئله را دو بار و با دو معماری حل کرده‌اند؛ ادغام خام،
دو بک‌اند و دو لایه داده روی هم می‌گذاشت. بنابراین `main` مبنا شد و کارها یکی‌یکی منتقل می‌شوند.
در این مرحله: **تنظیمات هویت و تماس فروشگاه** (backend + تب ادمین)، **صفحه‌های حقوقی** (قوانین،
حریم خصوصی، بازگشت کالا، درباره ما) و **فوتر داده‌محور** منتقل شد؛ شماره/ایمیل/نشانی ساختگی از
فوتر حذف شد و تا پر شدن پنل، «در حال تکمیل» نمایش داده می‌شود. ۹۸ بررسی خودکار تازه (PHP ۴۳،
سایت ۳۳، ادمین ۲۲) و مجموعهٔ رگرسیون خودِ `main` سبز است. پنل پیامک، پنل ایمیل/SMTP، صفحه‌بندی و
تصاویر WebP در تاریخچهٔ شاخه باقی‌اند و مرحلهٔ بعدی انتقال‌اند.
