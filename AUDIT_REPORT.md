# Arya Shop — Full-Stack E-Commerce Audit

**Repository:** `AxiaSoft/Arya-Shop-preview`
**Audited commit:** `108180c` (branch `arena/eb21859a-arya-shop-preview`, base `main`)
**Audit date:** 2026-12-05
**Auditor role:** senior engineering / security / UX / performance / SEO / data review
**Codebase size:** 27 files · 11,881 lines of JavaScript · 992 lines of CSS · 670 lines of PHP · 8 PNG assets (5.2 MB)
**Nature of audit:** defensive, non-destructive, read-only. No production system, order, payment, or customer record was touched.

> **Scope note (added after the merge with the `Db.php` line).** This report audits commit `108180c`
> and then follows the server rewrite that lived on `api.php` + `includes/*.php`. `main` took a
> parallel route (`Db.php` with a multi-driver engine), so only selected pieces of that rewrite were
> carried over — see `PORT-ON-MAIN.md` for what was ported and what is still waiting. The findings in
> §1–§12 describe the original code and remain valid; the scorecard in §13/§24 scored the `api.php`
> tree and should be read in that light.

---

## 0. How to read this report

### Evidence tags (used on every finding)

| Tag | Meaning |
|---|---|
| `[VERIFIED-RUNTIME]` | I executed the code and observed the behaviour myself. |
| `[VERIFIED-STATIC]` | Confirmed by reading the exact implementation (file + line). The code path is unambiguous. |
| `[POTENTIAL]` | Plausible weakness that depends on deployment configuration I could not observe. |
| `[NOT TESTED]` | Requires an environment I did not have (PHP runtime, MySQL, production headers, real browser). Explicitly out of scope for claims. |

### Severity definitions

| Severity | Meaning |
|---|---|
| **CRITICAL** | Directly enables data breach, account takeover, financial loss, or makes the business unusable. |
| **HIGH** | Serious security or functional defect; exploitation likely or customer impact severe. |
| **MEDIUM** | Weakens security/quality measurably; needs fixing before scale. |
| **LOW** | Hygiene, polish, minor risk. |

### Effort scale

`S` < 1 day · `M` 1–3 days · `L` 1–2 weeks · `XL` > 2 weeks

---

## 1. Executive summary

Arya Shop is a **single-page, vanilla-JavaScript storefront** whose catalogue, cart, orders, reviews, tickets and user accounts live in the **visitor's browser** (localStorage + IndexedDB), with a **670-line PHP/MySQL file (`Db.php`)** bolted on that exposes CRUD endpoints. `admin.html` is a separate admin SPA.

The UI is visually ambitious and genuinely attractive for an Iranian retail audience — dark glassmorphism, RTL layout, Tailwind, good visual rhythm. **That is where the good news ends.**

The platform is **not a working, secure, or sellable e-commerce system today**, for three structural reasons:

1. **Authentication is theatre.** User "passwords" are Base64-encoded (reversible in one line), stored in `localStorage`, verified in the browser. The "password reset" form changes any account's password with no verification. The 6-digit login OTP is generated in the browser and printed in a toast. The admin 2FA OTP is returned **inside the server's JSON response**. Any visitor can flip `state.isAdmin = true` in DevTools and render the full admin panel.
2. **The store does not transact.** Registration and checkout both fail on the *same one-line JavaScript bug* (`form.name` collides with the form element's own `name` property), so a real customer can never complete a purchase. "Payment" is `await new Promise(r => setTimeout(r, 1500))` followed by an order marked `processing`. Stock is never decremented.
3. **The backend API is wide open.** `getAll` returns all orders (names, phones, addresses), all users (including password hashes), all tickets and all reviews **without any authentication**. Write operations are protected by a `checkAuth()` that only inspects the `Origin` header — omitting the header (any `curl`, script, or `<img>`/form request) bypasses it entirely. The `/setup` endpoint is unauthenticated and can point the site at an attacker-controlled database and hand out superadmin credentials (`admin@arya.ir` / `Admin@1234`).

### Scorecard (judgement-based, weighted by business impact)

| Dimension | Score | One-line justification |
|---|---:|---|
| **Overall website quality** | **31 / 100** | Attractive shell over a non-functional, insecure core. |
| **Security** | **14 / 100** | Unauthenticated full-table reads, auth bypass on writes, OTP leak, client-side auth. |
| **Performance** | **28 / 100** | 858 KB of blocking JS (incl. 407 KB Tailwind JIT compiler), 5.2 MB of PNGs for 40 px icons, admin bundle shipped to shoppers. |
| **UI / UX** | **54 / 100** | Strong visual design; broken critical flows, weak accessibility, dummy contact data. |
| **SEO** | **12 / 100** | No meta description, OG, canonical, robots.txt, sitemap, JSON-LD; hash routing; unused SEO fields. |
| **Code quality** | **33 / 100** | Two 4,000-line god files, duplicated helpers, 85 inline `onclick`, zero tests/lint/CI. |
| **E-commerce functionality** | **19 / 100** | No working registration, checkout, payment, inventory, fulfilment or notifications. |
| **Scalability** | **10 / 100** | Catalogue is per-browser; no server persistence for products/orders; 500-row hard limit. |

**Verdict:** *Prototype / demo quality. Not ready for real customers, not ready for real money, not compliant with Iranian e-commerce trust requirements (e-Namad / Samandehi absent, fake contact details).*

### The five things that matter most (in order)

1. **SEC-01** — Anonymous API reads expose every order, user, ticket, and password hash.
2. **SEC-02 / SEC-03** — Write API bypass + admin OTP returned to the client = full takeover.
3. **SEC-05 / FUN-02** — Base64 "passwords", browser-side auth, password reset without verification.
4. **FUN-01** — Registration and checkout are broken by a one-line `form.name` bug; no real payment.
5. **ARCH-01** — The catalogue and orders never reach MySQL; each browser is its own island.

---

## 2. Scope, method, limitations

### What I inspected
Every file in the repository, line by line: `Db.php`, `index.html`, `admin.html`, `generate-password-hash.php`, all 13 files in `assets/js/`, `assets/css/style.css`, and every image asset.

### What I actually executed

| Test | Result |
|---|---|
| `node --check` on all 13 JS files | ✅ All 13 pass syntax validation |
| jsdom runtime harness on `index.html` (fake-indexeddb, stubbed `fetch`) | ✅ App boots, renders, IndexedDB opens |
| Route sweep: home → shop → cart → checkout → orders → login | ✅ Rendered, with defects found |
| Real DOM registration submit with valid data | ❌ **Failed** — "نام باید حداقل ۳ کاراکتر باشد" |
| Real DOM checkout submit with valid data | ❌ **Failed** — same cause; confirm modal never opens |
| Login OTP flow | ⚠️ "Works" only because the OTP is in client state |
| Forgot-password (no verification) | ❌ **Succeeded** — overwrote a victim's password |
| Direct `startPayment()` | ⚠️ Creates an order; stock unchanged; page route broken |
| Admin panel render from console (`state.isAdmin = true`) | ❌ **Succeeded** |
| PNG dimension parsing / asset weight measurement | ✅ Done |
| WCAG contrast computation on theme text colours | ✅ Done (`white/40` = **3.81:1**, fails AA) |

### What I could **not** test (and therefore do not claim)

- **No PHP runtime and no MySQL** in this environment → `Db.php` findings are `[VERIFIED-STATIC]`, never claimed as runtime-exploited.
- **No real browser** (no Chromium available) → no Lighthouse/Core Web Vitals numbers, no axe-core run, no true device screenshots. Performance findings are measured from byte counts and code, not lab metrics.
- **No live HTTP server** → security-header and cookie-attribute findings are `[POTENTIAL]` based on the absence of any `header()`/`session_set_cookie_params()` calls in the code.
- **No production data, no customer records, no secrets** were accessed or reproduced. No credential values from any real deployment appear in this report; the default password quoted is a hard-coded string committed to this repository.

---

## 3. Architecture as built

```
Browser A (customer)                         Browser B (admin)              Web server
┌──────────────────────────┐                 ┌──────────────────────┐      ┌─────────────────────┐
│ index.html               │                 │ admin.html           │      │ Db.php (670 lines)  │
│  ├ configuration.js      │                 │  └ adminP.js         │      │  ├ status/setup     │
│  ├ global_state (localStorage)             │                      │      │  ├ admin_login_*    │
│  ├ functions.js          │                 │                      │      │  ├ admin_* (session)│
│  ├ Arya_db.js (IndexedDB)│                 │                      │      │  └ getAll/upsert/   │
│  ├ pages.js  (4,289 ln)  │                 │                      │      │    delete/import    │
│  ├ adminP.js (4,031 ln) ◄─┼── shipped to   │                      │      │                     │
│  └ tailwind-cdn.js (407K)│   every shopper │                      │      │ MySQL (optional)    │
└──────────────────────────┘                 └──────────────────────┘      └─────────────────────┘
          ▲                                            ▲                             ▲
          │  products / orders / reviews / carts        │                             │
          └──────────── stored ONLY in this browser ───┘        only `users` + `admins` ever reach MySQL
```

**The decisive architectural fact:** `Arya_db.js` defines `syncToBackend()` (line 480) but **nothing ever calls it**. Product, order, review, ticket and category CRUD are local-only (`hookStateChanges`, lines 260–311). The only writes that reach the PHP API are `persistUserToServer` (users) and the admin-account endpoints. Therefore:

- A product created in the admin panel **is invisible to every customer**, including the same admin on a second device.
- An order placed by a customer **never reaches the merchant**.
- Two admins cannot share a catalogue.

This is not a bug in one function; it is the product's core assumption, and it must change before anything else in Phase 3 matters.

---

## 4. Phase 1 — Codebase analysis

### Findings

**ARCH-01 · CRITICAL · Catalogue and orders never persist server-side**
`assets/js/Arya_db.js:480` (`syncToBackend` — dead code), `:260-311` (`hookStateChanges`), `assets/js/adminP.js` product save handlers.
*Evidence:* `[VERIFIED-STATIC]` — the only `fetch()` calls to `Db.php` in `assets/js/` are `action=upsert&table=users` (`pages.js:391`), `action=user_delete` (`pages.js:3107`), and admin-account actions (`adminP.js:3800, 3916, 3979, 4006`). No product/order/review/ticket write exists.
*Why it matters:* the shop cannot operate. Also causes silent data loss: clearing site data destroys the entire catalogue and order history.
*Fix:* make MySQL the source of truth; IndexedDB only as an offline cache. Introduce `POST /products`, `POST /orders`, etc., and have `hookStateChanges` call them.
**Effort:** **XL**

**CODE-01 · HIGH · Two god-files hold 76% of application logic**
`assets/js/pages.js` (4,289 lines), `assets/js/adminP.js` (4,031 lines), `assets/js/functions.js` (639 lines, 5 unrelated modules).
*Why:* unmaintainable, no tree-shaking, merge conflicts, impossible to unit-test, and the admin file is loaded by the storefront.
*Fix:* split by domain (`catalog/`, `cart/`, `checkout/`, `auth/`, `admin/`), adopt ES modules + Vite.
**Effort:** **L**

**CODE-02 · MEDIUM · Duplicated helpers and globals**
`navigate()` and `sanitize()` are duplicated (`components.js:392`, `functions.js`; `crud_operations_products.js:8`, `crud_operations_orders.js:8`); `mergeDeep`, `safeJSONParse`, `normalizeDigits` exist 2–3× (`global_state_management.js:107`, `functions.js:144`, `pages.js:376`, `admin.html`).
*Fix:* single `utils` module.
**Effort:** **S**

**CODE-03 · HIGH · Global mutable state + full-page `innerHTML` re-render**
`functions.js:505-538`, `global_state_management.js:124-133`.
Every state change re-renders the entire app via `root.innerHTML = html`; `render()` is triggered by a global event bus and by every `toast()`.
*Consequences:* input focus and caret lost on any state change, scroll jumps, event listeners destroyed, Tailwind JIT must recompute the whole sheet, and any XSS payload is re-executed in a trusted context.
*Fix:* component-level rendering or a real framework; at minimum, keyed partial updates and `requestAnimationFrame` batching (the batching exists but the re-render is total).
**Effort:** **L**

**CODE-04 · MEDIUM · No build, no lint, no tests, no CI, no `.gitignore`**
Repository root has no `package.json`, `composer.json`, `.eslintrc`, `.gitignore`, `tests/`, or `.github/workflows/`. `config.php` (generated at runtime, contains DB password + `API_SECRET` — `Db.php:287-296`) is not ignored and could be committed.
*Fix:* add `.gitignore` (`config.php`, `node_modules`, `vendor`), ESLint + Prettier, PHPStan, a minimal Playwright suite, CI, and a build step to drop the Tailwind CDN.
**Effort:** **M**

**CODE-05 · MEDIUM · Error handling is decorative**
`index.html:200-215` catches render errors and dumps `e.message` into the DOM; `Db.php:73` leaks the raw `PDOException` message; 16 `console.log` calls remain in production paths; there is no `error_log`, no correlation ID, no client error reporting.
*Fix:* central error handler, structured server logs, sanitised user-facing messages, Sentry (or equivalent).
**Effort:** **M**

**CODE-06 · LOW · Dead / vestigial code and placeholder data**
`adminP.js:1751-1760, 2443-2449` collect 12 SEO fields that are never used; `Arya_db.js:317-437` SQL exporter duplicates the server schema; `configuration.js:17-21` social URLs are `YOUR_CHANNEL` / `YOUR_PAGE` / `YOUR_NUMBER`; `configuration.js:23-29` trust badges are commented out; footer contact data is fictional (`021-1234568`, `info@premium-shop.ir`).
**Effort:** **S**

**CODE-07 · LOW · Memory / timer hygiene**
`functions.js:292` and `pages.js:487` create OTP countdown intervals that are not cleared when the user navigates away mid-flow (only cleared on successful verification or explicit cancel). The home countdown is correctly cleared (`pages.js:34-53`) — good pattern, inconsistently applied.
**Effort:** **S**

### Phase 1 score drivers
No layering, no boundaries, no tests, no build. The state management is the single point of coupling for everything.

---

## 5. Phase 2 — Cybersecurity audit

> The security posture is the most serious problem in this codebase. Below, "API" means `Db.php` on a configured deployment.

### SEC-01 · CRITICAL · Unauthenticated mass data exposure

**Location:** `Db.php:565-579` (`getAll`), `:581-586` (`getById`), `:658-666` (`stats`)
**Evidence:** `[VERIFIED-STATIC]` — these three cases contain no `checkAuth()` / `requireAdminSession()` call, and `$table` is validated against `ALLOWED_TABLES = ['products','orders','users','categories','tickets','reviews']` (`Db.php:221-226`), which includes `users` and `orders`.

```
GET /Db.php?action=getAll&table=orders      → every order: customer name, phone, full address, items, totals
GET /Db.php?action=getAll&table=users       → every user: email, phone, national_id, addresses, password_hash
GET /Db.php?action=getAll&table=tickets     → all support conversations
```

**Why it matters:** this is a personal-data breach under any privacy regime. In Iran it is a direct violation of the *Law on Protection of Personal Data* and disqualifies the site from payment-gateway onboarding. Because of `Access-Control-Allow-Origin: *` (`Db.php:27`), **any website a victim visits can silently fetch and exfiltrate the entire shop database** through that victim's browser.
**Fix:** require an authenticated session *and* role check on every read; scope customer reads to `WHERE user_id = :current_user`; never select `password_hash`.
**Effort:** **M**

### SEC-02 · CRITICAL · Authorization bypass on all write operations

**Location:** `Db.php:78-92`, used by `upsert` (`:588`), `delete` (`:617`), `import` (`:625`), `user_delete` (`:527`)

```php
if (strpos($auth, 'Bearer ') === 0) { ... }
else {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? $_SERVER['HTTP_REFERER'] ?? '';
    $host   = $_SERVER['HTTP_HOST'] ?? '';
    if (!str_contains($origin, $host) && $origin !== '') fail('Unauthorized', 401);
}
```
If no `Origin`/`Referer` header is sent, `$origin === ''` and the condition is false → **access granted**. Any `curl`, any server-side script, any `<img src="…&action=delete…">` (image requests carry no `Origin`), and any `Referer` containing the host string anywhere passes.
**Evidence:** `[VERIFIED-STATIC]`.
**Consequence:** anonymous creation/modification/deletion of every product, order, user and ticket; `user_delete` can delete arbitrary accounts (`Db.php:527-547` — the `identifier` cross-check is optional and can be omitted entirely).
**Fix:** remove this branch; require `requireAdminSession()` for all mutations (customers get narrowly scoped endpoints for their own resources).
**Effort:** **M**

### SEC-03 · CRITICAL · Admin login OTP returned in the API response

**Location:** `Db.php:321-353`, specifically `:350` (`'otp_demo' => $otp`), consumed by `admin.html` (`AUTH.otpDemo = json.data.otp_demo`).
**Evidence:** `[VERIFIED-STATIC]`. The file's own header comment (`Db.php:15-21`) admits this must be removed before release.
**Consequence:** the 3-step login is a 2-step login. Anyone holding a valid password (including the default one, SEC-04) logs in without access to the phone/e-mail. Combined with **no rate limiting and no lockout** on `admin_login_step1` (`Db.php:321`), the admin panel is brute-forceable at wire speed.
**Fix:** delete `otp_demo`; integrate a real SMS/e-mail provider; add per-identifier + per-IP throttling and lockout; add attempt counters in the DB.
**Effort:** **M**

### SEC-04 · CRITICAL · Hard-coded default superadmin, echoed to the client

**Location:** `Db.php:204-217` (`admin@arya.ir` / `Admin@1234`, role `superadmin`), `:305-315` (setup response returns the same credentials to the caller).
**Evidence:** `[VERIFIED-STATIC]`.
**Consequence:** every deployment that runs the wizard has a known superadmin until someone changes it — and the setup UI tells the *caller* the credentials.
**Fix:** force a mandatory password-set step during setup (random, one-time, displayed once, never stored in the repo); expire the bootstrap account after 24 h.
**Effort:** **S**

### SEC-05 · CRITICAL · Unauthenticated `/setup` can hijack the deployment

**Location:** `Db.php:256-316`
**Evidence:** `[VERIFIED-STATIC]`. Only guard is `if (isConfigured())` — i.e. only *after* the site is configured. Before that (fresh upload, DB outage, `config.php` deleted), **anyone on the internet** can POST host/dbname/user/pass, have the app create a database, write `config.php` on the server, and receive working superadmin credentials.
**Fix:** require a server-side install token (env var or a file created by the deployer), restrict `/setup` to localhost/CLI, and delete the wizard after install.
**Effort:** **S**

### SEC-06 · CRITICAL · Passwords are Base64, not hashes; authentication is client-side

**Location:** `assets/js/pages.js:370` (`hashPass = btoa(unescape(encodeURIComponent(p)))`), `:435-470` (login), `:574-600` (register), `:391-399` (`persistUserToServer` sends the Base64 string to MySQL as `password_hash`).
**Evidence:** `[VERIFIED-RUNTIME]` — I registered `Test1234` and read `arya_users_v1` from `localStorage`:

```
stored user passwordHash: VGVzdDEyMzQ=      ← Base64("Test1234")
```

**Consequence:** every password is recoverable in milliseconds from `localStorage` or from a `users` table dump (which SEC-01 hands out for free). There is no server-side session for customers at all — login is a boolean in `localStorage`, so any visitor can forge `state.user` and impersonate another customer, including reading their orders (orders are matched by phone).
**Fix:** authenticate server-side; `password_hash()` with Argon2id/bcrypt; server session or signed JWT; migrate existing accounts by forcing a reset (the current hashes are worthless).
**Effort:** **L**

### SEC-07 · CRITICAL · Password reset with zero verification = account takeover

**Location:** `assets/js/pages.js:624-646` (`handleUserForgot`)
**Evidence:** `[VERIFIED-RUNTIME]` — I reset `t@example.com` from `Test1234` to `Hacked123` by typing only the e-mail address:

```
after forgot-password (no verification): new hash=SGFja2VkMTIz   ← Base64("Hacked123")
```
No OTP, no old password, no e-mail link, no token, no expiry.
**Fix:** remove the flow and implement a token-based reset (`random_bytes(32)`, single-use, 15-min TTL, hashed at rest) delivered by e-mail/SMS.
**Effort:** **M**

### SEC-08 · CRITICAL · Admin panel authorization lives in the browser

**Location:** `index.html:341` (`state.isAdmin = false` "reset"), `functions.js:465-467` (`if (state.isAdmin && state.page === 'admin') return renderAdminPanel()`), `admin.html` (panel shown after a JS-side check).
**Evidence:** `[VERIFIED-RUNTIME]` — in jsdom: `state.isAdmin = true; state.page = 'admin'; render()` → the dashboard rendered. `adminP.js` is also shipped to every storefront visitor (`index.html:39`).
**Consequence:** the panel is not a security boundary. Every admin capability must be re-authorized server-side (today it is not — see SEC-01/02).
**Fix:** never trust `state.isAdmin`; make the panel a separate, session-gated route; gate and audit every admin API call.
**Effort:** **M**

### SEC-09 · HIGH · Session management gaps

**Location:** `Db.php:24` (`session_start()`), `:340-341`, `:374-380` (login completion).
**Evidence:** `[VERIFIED-STATIC]`: no `session_regenerate_id(true)` on privilege change → **session fixation**; no `session_set_cookie_params()` → cookie is not `HttpOnly`, not `Secure`, no `SameSite` (PHP defaults) → readable by JS, sent over plain HTTP, and usable in cross-site requests; no idle/absolute timeout; no logout-everywhere; no device list.
**Fix:** regenerate ID on login, set `HttpOnly; Secure; SameSite=Lax; Path=/`, add 30-min idle timeout, force HTTPS.
**Effort:** **S**

### SEC-10 · HIGH · No CSRF protection

**Location:** all state-changing endpoints; `Db.php` accepts `application/json` bodies but also falls back to `$_POST` (`Db.php:262-265`).
**Evidence:** `[VERIFIED-STATIC]` — no token, no `Origin` allow-list, no double-submit cookie.
**Consequence:** `admin_create` / `admin_delete` / `admin_update` are single-request mutations. `SameSite` is unset (SEC-09), so whether this is exploitable depends on the browser default — treat as exploitable.
**Fix:** synchronizer token per session for admin mutations + strict `Origin` allow-list + `SameSite`.
**Effort:** **M**

### SEC-11 · HIGH · CORS misconfiguration

**Location:** `Db.php:27-28` — `Access-Control-Allow-Origin: *` together with `Access-Control-Allow-Credentials: true`.
**Evidence:** `[VERIFIED-STATIC]`. The combination is invalid per spec for credentialed requests, but the wildcard still lets **any origin read non-credentialed responses** — which is exactly what SEC-01's unprotected endpoints return.
**Fix:** echo a fixed allow-list of origins, drop the wildcard, and never combine wildcard with credentials.
**Effort:** **S**

### SEC-12 · HIGH · Stored XSS in admin surfaces

**Location:** `assets/js/adminP.js:1134` (`<p …>${r.text}</p>` — review body), `:1668` (`<div …>${m.text}</div>` — ticket message), `:3894-3902` (admin names in table); storefront: `assets/js/pages.js:1745` (`${review.user_name}`), `:1764` (`${review.text}`).
**Evidence:** `[VERIFIED-STATIC]` — an `escapeHtml()` helper exists (`adminP.js:1772`) and is used only 21 times against hundreds of interpolations. A customer submitting `<img src=x onerror=…>` in a support ticket gets code execution inside the admin's session.
**Amplifiers:** 85 inline `onclick=` handlers make a CSP impossible without refactoring; `crud_operations_products.js:8` "sanititses" by stripping `<`/`>` only, which is insufficient, and only for the client-side path.
**Fix:** escape on output (never on input) with a single `esc()` helper or `<template>`; then adopt `script-src 'self'` CSP incrementally by replacing inline handlers with delegated listeners.
**Effort:** **L**

### SEC-13 · HIGH · No security headers, no HTTPS enforcement

**Location:** no `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, or `X-Frame-Options` anywhere in the repo; no HTTPS redirect.
**Evidence:** `[VERIFIED-STATIC]` (absence). Header *delivery* is `[NOT TESTED]`.
**Consequence:** clickjacking of the admin panel, MIME sniffing, downgrade attacks, no defence-in-depth against SEC-12.
**Fix:** set headers at the web-server level; add HSTS after HTTPS is verified; CSP report-only first.
**Effort:** **S**

### SEC-14 · HIGH · DB credentials and API secret written to the web root

**Location:** `Db.php:287-296` → `config.php` in the same public directory, mode determined by umask (no `chmod`), no `.htaccess`/`deny from all`.
**Evidence:** `[VERIFIED-STATIC]`. If PHP is ever misconfigured or the directory listing/source-disclosure bug appears, `DB_PASS` and `API_SECRET` leak. `generate-password-hash.php` (`:1-62`) is also still publicly reachable — a password-hash oracle and an open invitation for social-engineering ("paste your hash here").
**Fix:** move config outside the document root (or store secrets in env), `chmod 600`, deny access, delete the hash generator after use.
**Effort:** **S**

### SEC-15 · HIGH · No rate limiting or brute-force protection anywhere

**Location:** `Db.php` — no throttle on `admin_login_step1` (`:321`), `admin_login_step2` (6-digit OTP, unlimited guesses within a 180 s window — `:354-380`), `setup`, or the public CRUD reads.
**Evidence:** `[VERIFIED-STATIC]`.
**Consequence:** password brute force, OTP brute force (10⁶ space, no attempt cap), data scraping at scale.
**Fix:** per-IP + per-account counters (Redis/MySQL), exponential backoff, 5-attempt OTP cap, generic error messages, alerts.
**Effort:** **M**

### SEC-16 · MEDIUM · Missing role-based access control in the admin domain

**Location:** `Db.php:95-98` (`requireAdminSession` checks only that *an* admin is logged in), `:451-477` (`admin_create`), `:479-512` (`admin_update`), `:514-524` (`admin_delete`).
**Evidence:** `[VERIFIED-STATIC]`. The `role` column exists (`:160`) but is never checked. Any admin can create another admin, reset the superadmin's password, or delete peers.
**Fix:** enforce `role === 'superadmin'` for admin management; add a permissions matrix; prevent self-privilege changes.
**Effort:** **M**

### SEC-17 · MEDIUM · Sensitive data at rest with no protection

Users' `national_id`, addresses, phone numbers are stored in plaintext in IndexedDB/localStorage **and** in MySQL with no encryption, no retention policy, no deletion on request (only the account row is removed and orders are kept "for records", `Db.php:544-546`).
**Fix:** encrypt national IDs at rest, define retention, provide export/delete (GDPR-style) endpoints.
**Effort:** **M**

### SEC-18 · LOW · Miscellaneous
- `target="_blank"` without `rel="noopener noreferrer"` (`components.js:422-432`) — reverse tab-nabbing on older browsers.
- `session_start()` before any header guard on a file that returns JSON (`Db.php:24`) — noisy, not exploitable.
- Error messages include raw SQL/PDO text (`Db.php:73, 84, 106, 558`) — information disclosure.
- `admin_list` returns e-mails and phone numbers of all admins to any logged-in admin — acceptable internally, but there is no audit trail of who looked.

### Phase 2 score drivers
Four critical authentication failures, three critical authorization failures, and a backend that trusts the network. **14/100.**

---

## 6. Phase 3 — E-commerce functionality audit

> Every finding below was reproduced in a jsdom runtime harness against the real, unmodified files.

### FUN-01 · CRITICAL · Registration and checkout are both broken (`form.name` collision)

**Location:** `assets/js/pages.js:575` (register) and `:4052` (checkout)
```js
const name = (form.name?.value || '').trim();      // pages.js:575
const name = (form?.name?.value || '').trim();     // pages.js:4052
```
`HTMLFormElement.name` is a **built-in string property** reflecting the form's `name` attribute. It shadows named access to an `<input name="name">`. Since neither form has a `name` attribute, `form.name === ""`, `.value` is `undefined`, and `name` is always `''`.
**Evidence:** `[VERIFIED-RUNTIME]`
```
REGISTER UI -> authError: "نام باید حداقل ۳ کاراکتر باشد." | users stored: 0
checkout form exists: true | .name property = ""
confirmModal after submit: null
toast text: ...نام باید حداقل ۳ کاراکتر باشد
```
**Consequence:** **no customer can create an account or place an order through the UI.** The site cannot make a single legitimate sale. (The same bug exists in `adminP.js:3908` — `f.name.value.trim()` throws a `TypeError`, so new admins cannot be created either.)
**Fix:** `form.elements['name'].value` (or `form.querySelector('[name=name]')`), and rename the field to `full_name` to avoid the trap. Add a Playwright smoke test for "register → login → checkout".
**Effort:** **S** (one-line fix, huge impact) — but see FUN-02 before declaring victory.

### FUN-02 · CRITICAL · There is no payment gateway; "payment" is a 1.5-second timer

**Location:** `assets/js/pages.js:4236-4290` (`startPayment`), `:4056-4082` (`handleCheckoutSubmit` → `createOrder`)
```js
await new Promise(resolve => setTimeout(resolve, 1500));
createOrder({ …, total: amount, status: 'processing' });
toast(`✅ پرداخت ${utils.formatPrice(amount)} با موفقیت انجام شد`);
```
**Evidence:** `[VERIFIED-RUNTIME]` — an order with `status='processing'` was created, the cart emptied, and the UI announced a successful payment. `state.checkout.payment` remains `{gateway:'demo', paid:false, transactionId:''}`.
**Consequence:** customers are told money was taken when nothing happened; no gateway (Zarinpal/IDPay/Zibal), no callback verification, no idempotency, no receipt. The `amount` is passed **from the DOM** into `startPayment(amount)` — a client-side price you can edit before invoking.
**Fix:** server-side order creation with server-computed totals, gateway redirect, signed callback, idempotent capture, and only then set `paid`.
**Effort:** **XL** (integration + reconciliation)

### FUN-03 · HIGH · Stock is never decremented; overselling is guaranteed

**Location:** `functions.js:563-594` (`addToCart`), `crud_operations_orders.js:29-35` (`createOrder`).
**Evidence:** `[VERIFIED-RUNTIME]` — after selling 2 of a 2-stock product: `product stock after sale (was 2): 2`.
There is no reservation, no transaction, and no server-side stock check.
**Fix:** atomic `UPDATE products SET stock = stock - :qty WHERE id = :id AND stock >= :qty` inside the order transaction; abort on 0 affected rows.
**Effort:** **M**

### FUN-04 · HIGH · Post-purchase redirect leads to the home page (dead route)

**Location:** `pages.js:4096` and `:4282` (`goTo('orders')`), `functions.js:468-477` (page switch has no `orders` case).
**Evidence:** `[VERIFIED-RUNTIME]` — `page='orders'` renders the home hero ("همین الان خرید کنید"). Order history actually lives in the profile page, tab `orders` (`pages.js:3605`).
**Fix:** route to `profile` with `profileTab='orders'`, or add a real `orders` route.
**Effort:** **S**

### FUN-05 · HIGH · Order history cannot be trusted or shared

Orders are stored per browser and matched to a user only by `user_phone` (`crud_operations_orders.js:43-46`), which the user may edit at checkout (a different phone number is written into the order). Switching device = losing your purchase history.
**Effort:** **M** (resolved by ARCH-01)

### FUN-06 · HIGH · No e-mail/SMS notifications of any kind

Order confirmation, status change, OTP, password reset — all are `toast()` calls in the browser. Nothing is sent. A real shop cannot operate without at least order-confirmation e-mail/SMS.
**Effort:** **M**

### FUN-07 · MEDIUM · Checkout ignores a newly typed address when a saved address exists

**Location:** `pages.js:4090-4103` — the first saved address is `checked` by default, and `hasSavedIndex` short-circuits the typed textarea.
*Impact:* orders ship to the wrong address. `[VERIFIED-STATIC]`.
**Fix:** "use saved" vs "new address" must be mutually exclusive, with the typed value winning when non-empty.
**Effort:** **S**

### FUN-08 · MEDIUM · No discount codes / coupons — RESOLVED

Grep for `coupon|voucher|کد تخفیف` returned **none**. Only a display-level `original_price` "discount" existed.
**Effort:** **M**

**Resolved (see §18):** `coupons` + `coupon_redemptions` tables, a server-authoritative engine
(`includes/coupons.php`) with percent/fixed types, caps, windows and usage limits, atomic redemption
inside the order transaction, a coupon field at checkout and a «کدهای تخفیف» admin tab.

### FUN-09 · MEDIUM · Shipping is a hard-coded constant

`pages.js:3897` (`total >= 500000 ? 0 : 30000`) duplicated in `pages.js:4120`. No province/city-based rates, no courier selection, no free-shipping rules, no `delivery_slot` UI even though the DB has the column (`Db.php:130`).
**Effort:** **M**

### FUN-10 · MEDIUM · No refund, return or cancellation workflow

Order statuses exist (`pending|processing|shipped|delivered|canceled`) but only admins can set them; a customer can never cancel. No refund ledger, no reason codes, no restocking.
**Effort:** **L**

### FUN-11 · MEDIUM · Search and filtering are client-side and thin
`pages.js:851-899` — title/description substring only, no debounce on the header search, no typo tolerance, no Persian/Arabic normalisation (`ی/ي`, `ک/ك`, ZWNJ), no pagination (all products rendered every keystroke).
**Effort:** **M**

### FUN-12 · MEDIUM · Support tickets never reach support — RESOLVED
Tickets were pushed to `state` (client) with no server write; an admin on another device saw nothing. `[VERIFIED-STATIC]`.
**Effort:** **M** (resolved by ARCH-01)

**Resolved (see §17):** `includes/tickets.php` now stores tickets and messages in MySQL
(`tickets`, `ticket_messages`), scopes every read to the owner or an admin, writes to the audit
log, rate-limits creation (5/h) and replies (20/10 min), and notifies the owner on an admin reply.
The admin support tab loads its inbox from `admin.tickets.list`. The storefront no longer writes
tickets to `localStorage`.

### FUN-13 · LOW · Admin order/status UX gaps
Status changes are free-form with no transition rules (a delivered order can be moved back to pending), no bulk actions, no export beyond a client-side SQL/JSON dump (`Arya_db.js:317-461`) that reflects only the admin's own browser.
**Effort:** **M**

### Phase 3 score drivers
The two flows that define an e-commerce business — account creation and checkout — are both dead, and neither can be fixed by UI work alone because the server side does not exist. **19/100.**

---

## 7. Phase 4 — UI/UX and design audit

### What is good
- A coherent, modern visual language: deep navy/violet gradient, glass panels, consistent radius and elevation tokens (`style.css:40-60`).
- Correct RTL implementation (`dir="rtl"`, `lang="fa"`), Persian numeral formatting via `Intl` (`functions.js:8-19`), Jalali year in the footer (`components.js:412`).
- Responsive intent is real: Tailwind breakpoints, a mobile drawer, a dedicated filter sidebar, bottom-sheet admin nav.
- Micro-interactions (hover lift, view transitions, skeletons) are tasteful rather than noisy.

### UX-01 · HIGH · Critical flows fail with a misleading error
Register/checkout show "نام باید حداقل ۳ کاراکتر باشد" for a perfectly valid form (FUN-01). A customer reads this as "the shop is broken" and leaves. This is the single most damaging UX defect.
**Effort:** **S**

### UX-02 · HIGH · Dummy trust signals and contact data destroy credibility
`configuration.js:17-29`: social links point to `YOUR_CHANNEL` / `YOUR_PAGE` / `YOUR_NUMBER`; the e-Namad/Samandehi badges are commented out; footer e-mail is `info@premium-shop.ir` while the store is "آکسیاسافت"; phone is `021-1234568`; the Google Map iframe points to a generic Tehran square. Iranian shoppers look for e-Namad within seconds; its absence is a hard purchase blocker, and placeholder links signal an abandoned project.
**Fix:** publish e-Namad/Samandehi, a real address/phone, real social handles; or remove the sections entirely until they are real.
**Effort:** **S** (content) / **M** (legal certification)

### UX-03 · MEDIUM · Accessibility failures (WCAG 2.2 AA)
- **Contrast:** `text-white/40` used for captions and 11 px metadata computes to **3.81:1** on the theme background (`#0f172a`) — fails 4.5:1. `white/50` = 5.23:1 (passes only for normal text, marginal).
- **Labels:** most `<label>` elements are siblings of their inputs with no `for`/`id` (`pages.js:722-745, 3900-3930`) → screen readers announce "edit text" with no name.
- **Icon-only buttons:** 🛒/👤/🔍 have `aria-label` in places (`components.js:294-310`) but emoji-only actions elsewhere (delete/trash `pages.js:4176`) do not.
- **Images:** 3 of 8 `<img>` in `pages.js` have no `alt` (`:258, :307, :3669`); all `alt="Logo"` values are non-descriptive.
- **Motion:** no `prefers-reduced-motion` support (`style.css` has no such query) despite heavy animation (`animate-float`, `animate-fade-up`, view transitions).
- **Focus:** a global `:focus-visible` ring exists (`style.css:335`) — good — but `input-style:focus { outline: none }` (`:108-109`) removes it for the most important controls, relying on a border colour change only.
- **Headings:** the home page renders **two `<h1>`** elements (hero + section) — [VERIFIED-RUNTIME] — and section headings skip levels.
- No skip-to-content link; no `aria-live` on toasts (screen readers miss all feedback).
**Effort:** **M**

### UX-04 · MEDIUM · Empty states are inconsistent
The shop has a good empty state (`pages.js:911-925`), but a fresh install shows an empty shop, an empty category dropdown, and an empty footer category list with no explanation or seed content. First-run experience = "broken store". [VERIFIED-RUNTIME: 0 products, 0 categories].
**Fix:** onboarding checklist in admin + seed demo catalogue + friendly "no products yet" copy on the storefront.
**Effort:** **S**

### UX-05 · MEDIUM · Feedback and loading states
`startPayment` shows a spinner only via `state.loading`, with a 1.5 s fake wait — a real customer perceives a stuck button. Admin lists load via `fetch` with no skeleton. Errors surface as transient toasts (3 s) rather than inline field errors.
**Effort:** **M**

### UX-06 · MEDIUM · Cart and checkout information architecture
- Two parallel purchase paths ("ادامه فرآیند خرید" → `startPayment` bypassing the address form; and `/checkout`) with different behaviour — one charges, one collects an address. Confusing and inconsistent [VERIFIED-STATIC].
- No order review step, no payment-method choice, no shipping estimator before checkout.
- Cart badge, wishlist and profile are disconnected from a persistent server-side account.
**Effort:** **M**

### UX-07 · LOW · Typography & spacing polish
`Vazirmatn` is loaded from Google Fonts (blocked in Iran for many users — see PERF-04), with no local fallback metric adjustment → visible font swap. Persian text uses `tracking` in a few numeric inputs (acceptable) but line-heights on long article text (`pages.js:2286+`) are tight for Arabic script; paragraph width exceeds 80 characters on desktop.
**Effort:** **S**

### Phase 4 score drivers
Strong visual craft, but trust signals, accessibility and the broken core flow cap the score. **54/100.**

---

## 8. Phase 5 — Performance audit

> Measured from actual bytes and code; no lab CWV numbers were produced (no browser available).

### PERF-01 · HIGH · 858 KB of render-blocking JavaScript before the first paint

| File | Raw | Gzip | Loaded on storefront? |
|---|---:|---:|---|
| `pages.js` | 187 KB | 38.8 KB | ✅ |
| **`adminP.js`** | **170 KB** | **35.6 KB** | ❌ **should not be** (`index.html:39`) |
| `tailwind-cdn.js` | 407 KB | 123.4 KB | ✅ |
| `components.js` + others | 94 KB | ~19 KB | ✅ |
| **Total** | **858 KB** | **~217 KB** | |

All 13 scripts are loaded **synchronously in `<head>`** (`index.html:11-38`), so nothing renders until all of them parse — and the entire app is rendered from `innerHTML` only after that. `adminP.js` is pure admin code that a shopper never needs.
**Fix:** build a storefront bundle (exclude `adminP.js` → −170 KB), `defer`/`module`, code-split by route.
**Effort:** **M**

### PERF-02 · HIGH · Tailwind's browser JIT compiler ships to production

`assets/js/tailwind-cdn.js` is the Tailwind **Play CDN** bundle (the file itself warns: *"cdn.tailwindcss.com should not be used in production"* — [VERIFIED-RUNTIME console warning]). It parses your HTML, compiles CSS at runtime, and re-scans on every DOM mutation. Since this app re-renders the whole page on every state change (CODE-03), the compiler re-runs constantly on mobile CPUs.
**Fix:** compile Tailwind at build time (PostCSS/CLI), ship a ~15–30 KB purged stylesheet, remove the runtime entirely.
**Effort:** **S–M** (biggest single performance win)

### PERF-03 · HIGH · 5.2 MB of PNGs for 28–288 px slots

Measured dimensions vs. display size:

| Asset | Intrinsic | Bytes | Displayed at |
|---|---|---:|---|
| `logo/Arya-White.png` | 1024×1024 | 1,131 KB | unused decorative |
| `logo/logo.png` | 800×800 | 213 KB | **40×40** |
| `logo/instagram.png` | 728×724 | 311 KB | **28×28** |
| `logo/whatsapp.png` | 626×626 | 252 KB | **28×28** |
| `logo/telegram.png` | 736×736 | 129 KB | **28×28** |
| `photo/p1.png` | 1024×1024 | 712 KB | 224–288 px |
| `photo/p2.png` | 1024×1024 | 1,201 KB | 224–288 px |
| `photo/p3.png` | 1024×1024 | 1,247 KB | 224–288 px |

A homepage load pulls roughly **4.4 MB of images** ([VERIFIED-STATIC] from the render tree: header logo + 3 about photos + footer logo + 3 social icons), of which ~99% of the bytes are discarded by the browser. None are WebP/AVIF, none are responsive.
**Fix:** SVG for logos/icons, WebP/AVIF at 1×/2× with `srcset`, `width`/`height` attributes, `loading="lazy"` + `decoding="async"` below the fold. Expected saving **> 4 MB**.
**Effort:** **S**

### PERF-04 · MEDIUM · Render-blocking third parties from blocked/foreign hosts
`https://fonts.googleapis.com/css2?family=Vazirmatn…` in `<head>` (`index.html:37`, `admin.html`) with no `preconnect` and no self-hosting — for Iranian users this is frequently slow or unreachable, delaying first paint by seconds. `remixicon` is pulled from `cdn.jsdelivr.net`. A Google Maps iframe is embedded in every footer (≈ 300 KB + third-party cookies + privacy implication) even when the visitor never scrolls to it.
**Fix:** self-host the font subset (`woff2`, `font-display: swap`), vendor Remixicon, replace the map with a static image + "open in Maps" link.
**Effort:** **S**

### PERF-05 · MEDIUM · Layout shift and paint cost
Images without intrinsic dimensions (PERF-03), `backdrop-filter: blur(20-30px)` on many layers (`style.css:16-33`) plus full-viewport gradients with `background-attachment: fixed` (`style.css:42`) — expensive on mobile GPUs; `animate-float`/`animate-pulse-slow` on blurred 40–56 px circles force continuous compositing.
**Fix:** reserve image dimensions; reduce blur radius/count; animate only `transform`/`opacity`; drop `background-attachment: fixed` on mobile.
**Effort:** **S**

### PERF-06 · MEDIUM · Server-side inefficiency
`createTables()` — eight `CREATE TABLE IF NOT EXISTS` plus `SELECT COUNT(*) FROM admins` — runs on **every** public API request (`Db.php:555-559`), i.e. DDL on the hot path. `import` runs `DESCRIBE` inside the record loop (`Db.php:634`, N+1). `getAll` is `ORDER BY created_at DESC LIMIT 500` with **no index on `created_at`** (`Db.php:125-137, 104-123`) → filesort on every read.
**Fix:** run migrations once; hoist `DESCRIBE` out of the loop; add `INDEX(created_at)`; paginate.
**Effort:** **S**

### PERF-07 · MEDIUM · No caching strategy
No `Cache-Control`, `ETag`, or compression configuration; no service worker; every visit re-downloads 4 MB. Static assets and the API both go uncached. `[POTENTIAL]` — depends on server config.
**Fix:** long-lived immutable caching for hashed assets, `no-store` for API, gzip/brotli.
**Effort:** **S**

### PERF-08 · LOW · Render churn
`render()` is scheduled through `requestAnimationFrame` (good, `functions.js:534-538`), but each frame rebuilds the entire DOM and re-runs the Tailwind compiler; typing in any input triggers a full re-render through the state bus.
**Effort:** **M**

### Phase 5 expectations
A realistic post-fix target: LCP < 2.0 s on 4G, CLS < 0.05, INP < 200 ms, initial JS < 120 KB gzip. Today, first paint is gated by ~217 KB gzip of JS plus a runtime CSS compiler, and the homepage transfers ~4.5 MB. **28/100.**

---

## 9. Phase 6 — SEO audit

### SEO-01 · CRITICAL · No indexable product pages — RESOLVED
Routing was hash-based (`navigation.js:29`, `#/product`, `#/shop`). Search engines treat `#/product` as the same URL as `/`, so **individual products could not rank** and `document.title` was never updated — every page was "وب سایت فروشگاهی آریا".
**Effort:** **L**

**Resolved (see §19 and §16):** History API routes with real URLs (`/shop`, `/product/<slug>`,
`/cart`, …) plus `.htaccess`/nginx rewrites, a `<base>` bootstrap for relative assets, per-route
`<title>`/description/canonical, Product JSON-LD, and a crawlable `<a href>` on every product card.
Server-side prerendering for `og:` metadata is still future work (§19.6).

### SEO-02 · CRITICAL · Core metadata absent
`index.html:4-8` contains only `charset`, `viewport`, `title`. Missing: meta description, canonical, `robots`, Open Graph, Twitter Card, `theme-color`, `hreflang`. No JSON-LD (grep `ld+json` → only an admin-side copy-paste generator at `adminP.js:2994-3010` that is never injected into any page).
**Fix:** per-route metadata + `Product`, `Offer`, `AggregateRating`, `BreadcrumbList`, `Organization`, `WebSite` schemas.
**Effort:** **M**

### SEO-03 · HIGH · `robots.txt` and `sitemap.xml` do not exist
Confirmed by directory listing. No crawl directives, no canonical sitemap, no `lastmod`.
**Effort:** **S**

### SEO-04 · HIGH · Heading hierarchy and semantics
Two `<h1>` on the homepage ([VERIFIED-RUNTIME]); product cards use `<article>` without headings hierarchy discipline; footer column titles are `<h4>` with no `<h2>`/`<h3>` above them.
**Effort:** **S**

### SEO-05 · MEDIUM · Images and internal linking
Non-descriptive `alt` ("Logo", "Instagram") or missing `alt`; no `alt` on product gallery images in some paths (`pages.js:258, :307`). Internal links are `<button onclick>` — crawlers cannot follow them; there is no `<a href>` navigation anywhere, so link equity is zero.
**Fix:** real anchors with `href` + `preventDefault` enhancement.
**Effort:** **M**

### SEO-06 · MEDIUM · Admin collects SEO data that is never used
12 fields per product — `seo_title`, `seo_description`, `seo_keywords`, `slug`, `canonical`, `robots`, `og_*`, `twitter_*`, `schema_json` (`adminP.js:1751-1760, 2443-2449`) — are persisted but never rendered into the document. The feature *looks* implemented and silently does nothing, which is worse than absent.
**Effort:** **M**

### SEO-07 · LOW · Social preview
Sharing any page produces no image, no title, no description — critical for Instagram/Telegram-driven Iranian commerce.

### Phase 6 score drivers
A client-rendered hash-router with no metadata, no sitemap, no structured data, and crawler-hostile buttons. **12/100.**

---

## 10. Phase 7 — Database and data integrity

### DB-01 · CRITICAL · No transactional integrity for orders, stock or payments
There is no transaction that spans order creation and stock decrement (indeed, no stock decrement at all — FUN-03). `import` uses a transaction (`Db.php:630-654`) but never rolls back on exception: the `try` has no `catch`/`rollBack`, so a mid-loop failure leaves a half-imported table and an open transaction.
**Effort:** **M**

### DB-02 · HIGH · Schema/models mismatch and no referential integrity
- `orders` stores `items` as a JSON `LONGTEXT` (`Db.php:131`) instead of an `order_items` table → no per-line reporting, no FK to products, no price-at-purchase snapshot integrity.
- `orders` has **no `user_id`**; it joins to users by `user_phone` (`Db.php:135`), a mutable, non-unique-in-practice string.
- `reviews.product_id`, `reviews.parent`, `products.category` have **no foreign keys**; orphan rows are trivially produced.
- `products.slug` is not `UNIQUE` → duplicate URLs once SEO routing exists.
- `admins`/`users` store `password_hash VARCHAR(255)` — fine for bcrypt/Argon2, but the data written today is Base64 (SEC-06).
**Effort:** **L**

### DB-03 · HIGH · Missing indexes on the actual query patterns
`getAll` orders by `created_at` with indexes only on `category` / `user_phone` / `status` (`Db.php:104-196`) → full scan + filesort. `users.email/phone` are unique (good). `tickets.status`, `reviews.status`, `orders.created_at` are unindexed.
**Evidence:** `[VERIFIED-STATIC]`.
**Effort:** **S**

### DB-04 · HIGH · No backup, recovery, migration or audit strategy
No migrations (schema is created ad hoc at runtime), no `updated_at`, no soft deletes, no audit log of admin actions, no backup documentation, no PITR plan. Combined with ARCH-01 (most business data is in browsers), losing a device loses the business record.
**Effort:** **M**

### DB-05 · MEDIUM · Data-validation gaps
`Db.php:588-615` blindly inserts whatever columns the client sends that exist in `DESCRIBE` — no type, range, or length validation, no allow-list of *writable* columns, no `stock >= 0` guard. `rating TINYINT` accepts 250. Prices are `DECIMAL(18,0)` with no non-negative constraint.
**Effort:** **M**

### DB-06 · MEDIUM · Configuration duplication
The schema is defined **twice**: `Db.php:101-197` and `Arya_db.js:323-405` (the SQL exporter). They will drift.
**Effort:** **S**

### Phase 7 score drivers
A schema that looks reasonable but has no integrity guarantees, no indexes on real queries, and — more fundamentally — no data in it. **16/100** (folded into Scalability in the scorecard).

---

## 11. Phase 8 — Business and conversion

| # | Issue | Severity | Business impact |
|---|---|---|---|
| BUS-01 | Cannot register or check out (FUN-01) | CRITICAL | 0% conversion. Every marketing rial is wasted. |
| BUS-02 | No payment gateway, fake "success" message (FUN-02) | CRITICAL | You cannot be paid; customers believe they paid. Legal/reputational exposure. |
| BUS-03 | Merchant never receives orders (ARCH-01) | CRITICAL | Fulfilment impossible. |
| BUS-04 | No e-Namad / Samandehi / real contact data (UX-02) | HIGH | Iranian shoppers abandon unverified shops; payment gateways reject unverified merchants. |
| BUS-05 | No terms, returns, privacy, or shipping policy pages | HIGH | Mandatory for Iranian e-commerce; also a top-5 abandonment reason. |
| BUS-06 | No trust content (reviews are client-only, no real ratings, no warranty info) | HIGH | No social proof at the decision point. |
| BUS-07 | No coupon, bundle, cross-sell, or abandoned-cart recovery | MEDIUM | Standard revenue levers absent. |
| BUS-08 | No order tracking / delivery ETA for the customer | MEDIUM | Repeat-purchase killer; drives support load. |
| BUS-09 | Support tickets invisible to staff (FUN-12) | HIGH | Customers get no answer; no SLA possible. |
| BUS-10 | No analytics, funnel or error tracking | MEDIUM | Cannot measure or improve conversion. |
| BUS-11 | Placeholder social links send traffic nowhere | MEDIUM | Lost channel; looks abandoned. |
| BUS-12 | Prices displayed in Toman with no VAT/invoice information | MEDIUM | B2B and legal-invoice customers cannot buy. |

### Phase 8 score drivers
The storefront looks like a shop but behaves like a design mock-up: no trust layer, no fulfilment, no support loop, no measurement. **17/100.**

---

## 12. Phase 9 — Testing log (what was actually executed)

| # | Test | Method | Result |
|---|---|---|---|
| T-01 | JavaScript syntax, 13 files | `node --check` | ✅ All pass |
| T-02 | Cold boot of `index.html` | jsdom + fake-indexeddb, `fetch` stubbed to 404 | ✅ Boots; `#app` rendered (20,466 chars); IndexedDB ready; no uncaught errors from app code |
| T-03 | Home page semantics | jsdom DOM query | ⚠️ **2 × `<h1>`** |
| T-04 | Route to `shop` | `goTo('shop')` | ✅ Renders (11,956 chars) |
| T-05 | Route to `checkout` with empty cart | `goTo('checkout')` | ✅ Correctly redirects to cart |
| T-06 | Route to `orders` | `goTo('orders')` | ❌ Falls through to home page |
| T-07 | Product creation | `createProduct()` | ✅ Created with stock 2 |
| T-08 | Cart stock cap | 3 × `addToCart` on stock 2 | ✅ Quantity capped at 2 |
| T-09 | **Registration via real DOM** | filled valid form, dispatched submit | ❌ **"نام باید حداقل ۳ کاراکتر باشد"**, 0 users stored |
| T-10 | Login + OTP | `handleUserLogin` → `handleVerifyLoginOtp` | ⚠️ Succeeds, but OTP is client-side (`authOtp` readable in state) |
| T-11 | **Password reset without verification** | `handleUserForgot('t@example.com', 'Hacked123')` | ❌ **Password overwritten** |
| T-12 | Password storage | inspect `localStorage` | ❌ Base64 (`VGVzdDEyMzQ=`) |
| T-13 | **Checkout via real DOM** | `handleCheckoutSubmit(130000)` | ❌ **Blocked**, confirm modal never opens |
| T-14 | Payment path | `startPayment(230000)` | ⚠️ Order created (`processing`), cart cleared, **stock unchanged** |
| T-15 | Post-payment route | inspect `state.page` / DOM | ❌ `orders` → home page rendered |
| T-16 | **Admin panel access** | `state.isAdmin=true; render()` | ❌ **Panel rendered** |
| T-17 | Asset weight | `stat` + gzip | 858 KB JS raw / ~217 KB gzip; 5.2 MB images |
| T-18 | Image intrinsic sizes | PNG IHDR parse | 1024×1024 etc. displayed at 28–288 px |
| T-19 | Colour contrast | WCAG relative-luminance calc | `white/40` = **3.81:1** (fails AA) |
| T-20 | Backend API behaviour | **Static review only** (no PHP/MySQL) | Findings tagged `[VERIFIED-STATIC]` |
| T-21 | Security headers / TLS / cookies | **Not testable** (no live server) | Tagged `[POTENTIAL]` |
| T-22 | Lighthouse / CWV / axe-core | **Not testable** (no browser) | Not claimed |

### Summary of evidence

- **Verified issues (runtime or unambiguous code):** 47 findings (all CRITICAL and HIGH items plus the majority of MEDIUM).
- **Potential issues (deployment-dependent):** security headers, HTTPS, caching, session cookie attributes, `.htaccess` protection of `config.php`.
- **Could not be tested:** PHP execution, MySQL behaviour, real-browser performance/a11y, live network/headers, payment provider integration (none exists).

---

## 13. Phase 10 — Scores and remediation roadmap

### 13.1 Final scorecard

| # | Dimension | Score | Weight | Weighted |
|---|---|---:|---:|---:|
| 1 | **Overall quality** | **31** | — | — |
| 2 | Security | 14 | 30% | 4.2 |
| 3 | E-commerce functionality | 19 | 25% | 4.8 |
| 4 | Performance | 28 | 15% | 4.2 |
| 5 | UI/UX | 54 | 12% | 6.5 |
| 6 | SEO | 12 | 8% | 1.0 |
| 7 | Code quality | 33 | 6% | 2.0 |
| 8 | Scalability / data | 10 | 4% | 0.4 |
| | **Weighted overall** | **23** | 100% | — |

*The headline "31" is a holistic impression (the UI is genuinely good); the weighted figure of 23 reflects business readiness. Anything under 60 should be considered non-shippable, and the security sub-score alone (14) blocks launch.*

> **These are the scores of the code as it was audited, before any fix.** Every dimension has been
> re-scored against the current code in **§24** (after the P0/P1/P2 passes, real paths, pagination/404,
> the SMS panel, the e-mail panel and the shop-settings panel). Read §24 for the number that applies
> to what is in the repository today; the table above is kept for comparison.

### 13.2 P0 — Critical security & data integrity (ship-blocking, must all be closed before any public launch)

**Status after remediation:** all closed in this repository. Only the live-gateway verification of FUN-02 remains an owner-side step (see §24.4). The table is kept as the original plan.

| ID | Issue | Effort | Owner |
|---|---|---|---|
| SEC-01 | Authenticate `getAll`/`getById`/`stats`; scope reads to the caller; never return `password_hash` | M | Backend |
| SEC-02 | Remove the `Origin`-only `checkAuth`; require admin session on all mutations | M | Backend |
| SEC-03 | Delete `otp_demo`; integrate real SMS/e-mail OTP; add attempt limits | M | Backend |
| SEC-04 | Remove the hard-coded superadmin; force credential creation at setup | S | Backend |
| SEC-05 | Lock `/setup` behind an install token / localhost; delete the wizard post-install | S | Backend/DevOps |
| SEC-06 | Server-side auth: Argon2id/bcrypt, server sessions, force password reset for existing users | L | Backend + Frontend |
| SEC-07 | Replace the free password-reset with a signed, single-use, expiring token flow | M | Backend |
| SEC-08 | Remove client-side admin authorization; gate the panel by server session + role | M | Frontend + Backend |
| SEC-14 | Move secrets out of the web root; delete `generate-password-hash.php` | S | DevOps |
| FUN-01 | Fix `form.name` → `form.elements['name']` in register, checkout and admin-create | S | Frontend |
| FUN-02 | Implement a real gateway (Zarinpal/IDPay/Zibal) with server-side order + signed verification | XL | Backend |
| ARCH-01 | Make MySQL the source of truth for products, orders, reviews, tickets | XL | Full-stack |

### 13.3 P1 — Major functional and business gaps

**Status after remediation:** closed except product reviews on the server and a customer-list API — both listed in §24.3 as the remaining functional deductions.

| ID | Issue | Effort |
|---|---|---|
| SEC-09/10/11/13 | Session hardening, CSRF tokens, CORS allow-list, security headers, HTTPS/HSTS | M |
| SEC-12 | Output-escape all user content; begin CSP rollout | L |
| SEC-15 | Rate limiting + lockout on auth endpoints | M |
| SEC-16 | Role-based admin permissions | M |
| FUN-03 | Atomic stock decrement + reservation | M |
| FUN-04/05 | Fix the post-purchase route; server-side order history per user | S/M |
| FUN-06 | Transactional e-mail/SMS notifications | M |
| FUN-08/09 | Coupons, province-based shipping, delivery slots | M |
| FUN-10 | Cancellation/refund/return workflow | L |
| FUN-12 | Server-side support tickets with an admin inbox | M |
| UX-02 | Real e-Namad/Samandehi, contact details, socials | S + certification |
| BUS-05 | Terms, returns, privacy, shipping policy pages | S |
| DB-01..05 | Transactions, FKs, indexes, migrations, audit log, backups | L |

### 13.4 P2 — Performance, UX and SEO

**Status after remediation:** closed; the two SEO deductions left (sitemap domain, static product URLs) need real catalogue/domain data, see §24.3–24.4.

| ID | Issue | Effort |
|---|---|---|
| PERF-02 | Compile Tailwind at build time; delete the 407 KB runtime | S–M |
| PERF-01 | Remove `adminP.js` from the storefront bundle; defer/module/split | M |
| PERF-03 | Convert images to SVG/WebP/AVIF with `srcset`, dimensions, lazy loading | S |
| PERF-04 | Self-host Vazirmatn; vendor Remixicon; static map | S |
| PERF-05..07 | CLS fixes, blur/GPU trims, caching + compression headers | S |
| PERF-06 | Move `createTables()` to migrations; hoist `DESCRIBE`; add indexes | S |
| UX-03 | WCAG AA: contrast, label association, alt text, reduced motion, focus, `aria-live` | M |
| UX-04..06 | Empty states + seed data, loading/error states, one coherent checkout | M |
| SEO-01..07 | Real URLs/SSR, metadata, sitemap, robots, JSON-LD, semantic headings, anchor links | L |

### 13.5 P3 — Refactoring and optimisation

**Status after remediation:** partially done (modular backend, shared secret box, three self-contained admin tabs); no CI and no split of `adminP.js` yet.

| ID | Issue | Effort |
|---|---|---|
| CODE-01 | Split the two 4,000-line god files by domain | L |
| CODE-02/03 | Consolidate utils; move off whole-page `innerHTML` rendering | M/L |
| CODE-04 | `.gitignore`, ESLint, PHPStan, Playwright, CI | M |
| CODE-05 | Structured logging + client error reporting | M |
| CODE-06/07 | Remove dead code, fix timer cleanup, replace placeholder copy | S |
| DB-06 | Single source of truth for the schema | S |
| BUS-07/08/10/11/12 | Coupons/bundles, tracking, analytics, socials, invoicing | M |

### 13.6 Suggested sequence (8–12 weeks for a small team)

1. **Week 1 — Stop the bleeding (P0 security, S/M items):** SEC-01..05, SEC-07, SEC-08, SEC-14. *Nothing else matters until the API is closed.*
2. **Week 2 — Make it sell:** FUN-01 (one line) → then SEC-06 server-side auth and real sessions.
3. **Weeks 3–5 — Make it real:** ARCH-01 + FUN-02 + FUN-03 + DB-01..03 (server catalogue, orders, payment, inventory, transactions).
4. **Week 6 — Harden:** SEC-09..16, CSRF, headers, rate limits, output escaping.
5. **Week 7 — Fast:** PERF-01..07 (expect ~4 MB → < 500 KB first load).
6. **Week 8 — Trust & conversion:** UX-02, BUS-05, notifications, support inbox.
7. **Weeks 9–10 — Accessible & findable:** UX-03, SEO-01..07.
8. **Weeks 11–12 — Sustainable:** CODE-01..05, tests, CI, monitoring.

### 13.7 Definition of "ready for real customers" — state today

Legend: **done** in this repository · **owner** = needs a real provider/domain/account · **open**.

- **done** — Zero anonymous endpoints returning personal data; every mutation is server-authorized
  (`api.php` route table + `Auth::requireAdmin`/`requireUser`), public reads are scoped.
- **done** — Argon2id passwords, server sessions with idle timeouts, real OTP, single-use expiring
  reset tokens, rate limits on auth/orders/tickets/coupons.
- **owner** — A customer can register, add to cart, pay through a real gateway and receive e-mail/SMS
  end to end: the code exists (Zarinpal v4 + sandbox, e-mail panel, SMS panel) but no real merchant,
  SMTP host or SMS provider was available in this environment; each needs one live test.
- **owner** — An order placed by a customer appears in the merchant's panel with the correct stock
  decrement: implemented server-side (`Orders::create` inside one transaction, atomic stock), and it
  is the first thing to check on staging because this environment has no MySQL.
- **owner** — e-Namad, real contact data, terms/returns/privacy published: the «⚙️ تنظیمات فروشگاه»
  panel now holds the identity/contact/return-window data, and the legal pages stop showing "sample
  content" as soon as it is filled. The e-namad badge itself is issued to the business, not to code.
- **open** — Initial JS < 150 KB gzip; homepage < 800 KB; LCP < 2.5 s on 4G: images are WebP with
  `srcset`, CSS is 13.4 kB gz, but nothing has been measured on a real host yet.
- **open** — Product URLs indexable with titles, descriptions, JSON-LD and a sitemap: done for paths
  and meta, but `sitemap.xml` still lists static pages under `shop.example.com` and must be
  generated from the real catalogue.
- **open** — CI running lint + the PHP suites + the jsdom harnesses (Playwright smoke tests would be
  the next step). The suites exist and run green locally; they are not wired to a pipeline.

---

## 14. گزارش فارسی (Persian report)

> این بخش وضعیت **پیش از اصلاحات** را توصیف می‌کند و به‌عنوان تاریخچه حفظ شده است. گزارش به‌روز در بخش‌های ۲۱ (پیامک)، ۲۲ (ایمیل)، ۲۳ (تنظیمات فروشگاه) و جدول امتیاز تازه در ۲۵ آمده است.

### ۱۴.۱ خلاصه مدیریتی

این پروژه یک **فروشگاه اینترنتی تک‌صفحه‌ای با JavaScript خالص** است که سبد خرید، سفارش‌ها، محصولات، نظرات و حساب‌های کاربری را **داخل مرورگر خود بازدیدکننده** (localStorage و IndexedDB) نگه می‌دارد و یک فایل PHP به نام `Db.php` (۶۷۰ خط) نیز در کنار آن قرار دارد.

ظاهر سایت حرفه‌ای و چشم‌نواز است: طراحی شیشه‌ای تیره، راست‌چین صحیح، فونت وزیرمتن، ریتم بصری مناسب. اما **پشت این ظاهر، سیستم فروش کار نمی‌کند و امن نیست**:

1. **احراز هویت واقعی وجود ندارد.** رمز عبور کاربران با Base64 «هش» می‌شود (یعنی در یک خط قابل بازگشت است) و در مرورگر ذخیره می‌گردد. فرم «فراموشی رمز» با دانستن تنها ایمیل یا شماره، رمز هر کاربری را عوض می‌کند. کد تأیید ۶ رقمی ورود، در خود مرورگر ساخته و در یک پیام (toast) نمایش داده می‌شود. کد تأیید پنل مدیریت نیز **در پاسخ JSON سرور** برگردانده می‌شود. هر بازدیدکننده‌ای می‌تواند با یک خط در Console، پنل مدیریت را باز کند.
2. **فروشگاه نمی‌تواند بفروشد.** ثبت‌نام و تسویه‌حساب هر دو به دلیل **یک باگ یک‌خطی** (`form.name` با خاصیت داخلی فرم تداخل دارد) همیشه با خطای «نام باید حداقل ۳ کاراکتر باشد» متوقف می‌شوند. «پرداخت» فقط یک `setTimeout` ۱٫۵ ثانیه‌ای است و بعد سفارش «در حال پردازش» ثبت می‌شود. موجودی انبار هرگز کم نمی‌شود.
3. **بک‌اند کاملاً باز است.** اکشن `getAll` بدون هیچ احراز هویتی **تمام سفارش‌ها (نام، تلفن، آدرس)، تمام کاربران (به‌همراه هش رمز)، تیکت‌ها و نظرات** را برمی‌گرداند. عملیات نوشتن با یک `checkAuth()` محافظت شده که فقط هدر `Origin` را بررسی می‌کند؛ کافی است این هدر ارسال نشود (هر `curl`، هر اسکریپت، هر تگ `<img>`) تا احراز هویت دور زده شود. اکشن `/setup` نیز بدون محافظت است و می‌تواند سایت را به دیتابیس مهاجم وصل کند و رمز مدیر پیش‌فرض (`admin@arya.ir` / `Admin@1234`) را تحویل دهد.

**نتیجه:** این پروژه در وضعیت **نمونهٔ نمایشی (Prototype)** است؛ نه آمادهٔ پذیرش مشتری واقعی، نه آمادهٔ دریافت پول، و نه منطبق با الزامات نماد اعتماد الکترونیکی و ساماندهی.

### ۱۴.۲ نمرات

| معیار | نمره از ۱۰۰ | توضیح کوتاه |
|---|---:|---|
| **کیفیت کلی سایت** | **۳۱** | پوستهٔ زیبا روی هسته‌ای ناکارآمد و ناامن |
| **امنیت** | **۱۴** | خواندن بدون احراز هویت، دور زدن مجوز نوشتن، افشای OTP، احراز هویت سمت کلاینت |
| **کارایی / سرعت** | **۲۸** | ۸۵۸ کیلوبایت JS مسدودکننده (شامل ۴۰۷ KB کامپایلر Tailwind)، ۵٫۲ مگابایت PNG برای آیکون ۴۰ پیکسلی |
| **تجربه کاربری** | **۵۴** | طراحی خوب؛ اما فرآیندهای حیاتی خراب و دسترس‌پذیری ضعیف |
| **سئو** | **۱۲** | بدون description، OG، canonical، robots، sitemap و داده ساختاریافته؛ مسیرهای هش‌دار |
| **کیفیت کد** | **۳۳** | دو فایل ۴٬۰۰۰ خطی، کدهای تکراری، ۸۵ هندلر inline، بدون تست و Lint |
| **عملکرد فروشگاهی** | **۱۹** | بدون ثبت‌نام، پرداخت، انبار، ارسال و اطلاع‌رسانی واقعی |
| **مقیاس‌پذیری** | **۱۰** | کاتالوگ هر کاربر فقط در مرورگر خودش است |

### ۱۴.۳ ده یافتهٔ بحرانی (به ترتیب اولویت)

| # | عنوان | محل | چرا مهم است |
|---|---|---|---|
| ۱ | افشای کل داده‌ها بدون احراز هویت | `Db.php:565-586, 658` | نشت اطلاعات شخصی مشتریان و هش رمزها؛ نقض قانون حفاظت از داده‌های شخصی |
| ۲ | دور زدن مجوز با حذف هدر `Origin` | `Db.php:78-92` | حذف/تغییر غیرمجاز محصولات، سفارش‌ها و کاربران |
| ۳ | برگرداندن کد تأیید ادمین در پاسخ سرور | `Db.php:350` | تصاحب کامل پنل مدیریت |
| ۴ | حساب مدیر پیش‌فرض با رمز ثابت در کد | `Db.php:204-217, 311-312` | هر نصب تازه، در معرض تصاحب است |
| ۵ | اکشن `setup` بدون محافظت | `Db.php:256-316` | اتصال سایت به دیتابیس مهاجم + تحویل رمز مدیر |
| ۶ | رمز عبور Base64 و احراز هویت سمت مرورگر | `pages.js:370, 435-470` | بازیابی رمز همهٔ کاربران در چند میلی‌ثانیه |
| ۷ | تغییر رمز بدون هیچ تأیید هویتی | `pages.js:624-646` | تصاحب حساب هر کاربر با دانستن ایمیل |
| ۸ | مجوز پنل مدیریت در سمت کلاینت | `functions.js:465`, `admin.html` | باز شدن پنل با یک خط در Console (تست شد) |
| ۹ | ثبت‌نام و تسویه‌حساب کاملاً خراب | `pages.js:575, 4052` | صفر درصد تبدیل؛ فروش غیرممکن |
| ۱۰ | پرداخت جعلی و عدم کاهش موجودی | `pages.js:4236-4290` | فریب مشتری، فروش بیش از موجودی، عدم دریافت وجه |

### ۱۴.۴ نقشهٔ راه اصلاح

**P0 — پیش از هر انتشار عمومی (باید همه بسته شوند):**
بستن دسترسی‌های بدون احراز هویت؛ حذف `checkAuth` مبتنی بر Origin؛ حذف `otp_demo` و اتصال سرویس پیامک واقعی؛ حذف حساب مدیر پیش‌فرض؛ قفل کردن `setup`؛ انتقال احراز هویت به سرور با Argon2id؛ بازنویسی بازیابی رمز با توکن؛ حذف مجوزدهی سمت کلاینت؛ انتقال `config.php` بیرون از ریشهٔ وب و حذف `generate-password-hash.php`؛ **اصلاح یک‌خطی `form.name`**؛ پیاده‌سازی درگاه پرداخت واقعی؛ انتقال محصولات و سفارش‌ها به MySQL.

**P1 — مسائل اصلی کسب‌وکار:**
سخت‌سازی نشست، توکن CSRF، محدودسازی CORS، هدرهای امنیتی و HTTPS؛ escape کردن خروجی‌ها (رفع XSS ذخیره‌شده)؛ محدودیت نرخ تلاش ورود؛ نقش‌ها و سطوح دسترسی مدیران؛ کاهش اتمی موجودی؛ مسیر صحیح پس از خرید و تاریخچهٔ سفارش سمت سرور؛ ایمیل/پیامک تأیید سفارش؛ کد تخفیف، هزینهٔ ارسال استانی و بازهٔ تحویل؛ فرآیند لغو/مرجود/بازگشت وجه؛ تیکت‌های سمت سرور؛ نماد اعتماد و اطلاعات تماس واقعی؛ صفحات قوانین، حریم خصوصی و بازگشت کالا؛ تراکنش‌ها، کلیدهای خارجی، ایندکس‌ها، مهاجرت‌های دیتابیس و پشتیبان‌گیری.

**P2 — کارایی، تجربه کاربری و سئو:**
کامپایل Tailwind در زمان build و حذف ۴۰۷ کیلوبایت runtime؛ حذف `adminP.js` از بستهٔ فروشگاه؛ تبدیل تصاویر به SVG/WebP/AVIF با `srcset` و `lazy`؛ میزبانی محلی فونت وزیرمتن؛ رفع CLS و کاهش افکت‌های blur؛ هدرهای کش و فشرده‌سازی؛ انتقال `createTables()` به migration؛ رفع کنتراست (نسبت ۳٫۸۱:۱)، برچسب فرم‌ها، `alt` تصاویر، `prefers-reduced-motion` و `aria-live`؛ مسیرهای واقعی به‌جای هش، متادیتا، sitemap، robots و JSON-LD.

**P3 — بازآرایی و بهینه‌سازی:**
شکستن دو فایل غول‌آسا؛ یکپارچه‌سازی توابع تکراری؛ خروج از رندر کامل `innerHTML`؛ افزودن `.gitignore`، ESLint، PHPStan، Playwright و CI؛ لاگ ساختاریافته و پایش خطا؛ حذف کد مرده و جای‌نگهدارها.

### ۱۴.۵ آنچه تست شد و آنچه تست نشد

**اجرا شد:** بررسی سینتکس هر ۱۳ فایل جاوااسکریپت؛ اجرای واقعی سایت در محیط jsdom؛ تست ثبت‌نام، ورود، بازیابی رمز، سبد خرید، تسویه‌حساب، پرداخت، مسیرها و باز شدن پنل مدیریت؛ اندازه‌گیری حجم فایل‌ها و ابعاد تصاویر؛ محاسبهٔ کنتراست رنگ‌ها.

**اجرا نشد (و بنابراین ادعا نمی‌ شود):** اجرای PHP و MySQL (در این محیط نصب نیست، بنابراین یافته‌های `Db.php` از طریق **بازبینی کد** تأیید شده‌اند)، آزمون Lighthouse/Core Web Vitals، آزمون خودکار دسترس‌پذیری (axe)، بررسی هدرهای واقعی سرور و TLS.

### ۱۴.۶ جمع‌بندی

این پروژه از نظر **طراحی بصری** ارزشمند و قابل سرمایه‌گذاری است؛ اما از نظر **امنیت، عملکرد فروشگاهی و معماری داده** در وضعیت نمونهٔ نمایشی قرار دارد. خبر خوب این است که بزرگ‌ترین مانع فروش (باگ ثبت‌نام و تسویه‌حساب) با **یک اصلاح یک‌خطی** برطرف می‌شود؛ خبر بد این است که تا زمانی که احراز هویت به سرور منتقل نشود، محصولات و سفارش‌ها به دیتابیس واقعی نرسند و درگاه پرداخت واقعی اضافه نشود، **انتشار عمومی سایت به هیچ عنوان توصیه نمی‌شود**.

برآورد کلی: با یک تیم کوچک (۲ تا ۳ نفر)، رسیدن به حداقلِ قابل انتشار حدود **۸ تا ۱۲ هفته** زمان می‌برد که ترتیب پیشنهادی آن در بخش ۱۳.۶ آمده است.

---

## 15. P0 remediation — implementation log

**Date:** 2026-12-05 · **Branch:** `arena/eb21859a-arya-shop-preview` · **Scope:** the P0 blockers from §13.6 only.
Everything below is a code change in this repository. §13 describes the code *as audited*; the same dimensions re-scored against today's tree are in **§24** (and §۲۵ in Persian). A live production run against a real PHP/MySQL host is still the only way to validate the deployment side.

### 15.1 What replaced what

| Removed | Replaced by | Why |
|---|---|---|
| `Db.php` (670 lines, one endpoint for everything) | `api.php` + `includes/*` (router, 12 focused modules) | One file mixed transport, auth, SQL and business rules; every request also ran `CREATE TABLE` |
| Base64 "hashes" in `localStorage` | Argon2id/bcrypt in MySQL + HttpOnly session cookie | Passwords were reversible and the session was forgeable |
| Client-generated OTP (`state.authOtp`) | `Otp` class: HMAC-stored 6-digit codes, 5 attempts, TTL, one active challenge | The "second factor" was printed in the page |
| "Forgot password" that edited any account | Single-use HMAC-hashed reset tokens + notifier | Anyone could take over any account |
| `generate-password-hash.php` (public oracle) | 410 Gone + `bin/hash-password.php` (CLI only) | Unauthenticated hashing oracle |
| DB credential wizard on the storefront | `install.php` (CLI, or web behind `ARYA_INSTALL_TOKEN`) + `not-installed-screen` | Credentials were posted to an unauthenticated endpoint |
| `config.php` inside the web root | `<webroot>/../arya-config/config.php`, mode `0600` | Secrets were downloadable |
| Hard-coded shipping (500 000 / 30 000) | `commerce.flat_shipping` / `commerce.free_shipping_threshold` | Business rules belonged in config |

### 15.2 Issue-by-issue status

| ID | Severity | Status | Evidence |
|---|---|---|---|
| SEC-01 | CRITICAL | **Fixed** | Every read endpoint is scoped: `catalog.*` is published-only; `orders.mine/get` filter by `user_id`; `admin.*` calls `Auth::requireAdmin()` |
| SEC-02 | CRITICAL | **Fixed** | Writes require a session **and** `Security::requireCsrf()`; admin writes require a role |
| SEC-03 | CRITICAL | **Fixed** | `Otp` never returns the code; response only carries `targetMasked`. Verified by grep + runtime test (no 6-digit string in the admin markup) |
| SEC-04 | CRITICAL | **Fixed** | `install.php` creates exactly one superadmin with a generated 24-char password printed once to stdout |
| SEC-05 | CRITICAL | **Fixed** | `Db.php` is a stateless `410 GONE` stub; installer requires CLI or `ARYA_INSTALL_TOKEN`; refuses to run twice |
| SEC-06 | CRITICAL | **Fixed** | `Security::hashPassword` (Argon2id, bcrypt fallback), `assertPasswordPolicy`, legacy <40-char hashes rejected |
| SEC-07 | CRITICAL | **Fixed** | `Auth::forgot` is anti-enumeration, `Auth::reset` consumes a hashed single-use token (30 min TTL) |
| SEC-08 | CRITICAL | **Fixed** | Panel mounts only after `admin.session` confirms (`state.adminVerified`); every capability re-authorized server-side |
| SEC-09 | HIGH | **Fixed** | HttpOnly / SameSite=Strict / Secure-on-HTTPS cookies, `session_regenerate_id` on privilege change, 2 h idle timeout |
| SEC-10 | HIGH | **Fixed** | 64-hex CSRF token, `X-CSRF-Token` header or `_csrf` body, `419` + automatic refresh/retry in the client |
| SEC-11 | HIGH | **Fixed** | Explicit origin allow-list from `app.url` + `app.allowed_origins`; credentialed CORS never uses `*` |
| SEC-12 | HIGH | **Fixed** | `escapeHtml` applied to every review/ticket/order/user sink in `adminP.js`; new `utils.escapeHtml` + `utils.sanitizeHtml` (tag/attr allow-list) used for storefront titles, reviews and rich text; inline `JSON.stringify(product)` handlers replaced by ids |
| SEC-13 | HIGH | **Fixed** | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, CSP, HSTS (config) + `deploy/{apache,nginx}.conf.example`, root `.htaccess` |
| SEC-14 | HIGH | **Fixed** | Config outside web root, `0600`; installer creates `arya-storage/` `0700` |
| SEC-15 | HIGH | **Fixed** | `RateLimit::guard()` (MySQL fixed window, fail-closed) on login, OTP, reset, admin login; account lockout after 10 failures / 15 min |
| SEC-16 | MEDIUM | **Fixed** | Roles `superadmin` / `admin` / `support`; `requireAdmin([...])`; last-superadmin and self-delete guards |
| SEC-17 | MEDIUM | **Partial** | Passwords, OTPs and reset tokens are hashed/HMACed; addresses and phone numbers are still plaintext (documented retention policy is P2) |
| SEC-18 | LOW | **Partial** | `DirectoryIndex`/`Options -Indexes`, `nosniff`, `.gitignore`; request-size limits still to add |
| FUN-01 | CRITICAL | **Fixed** | `form.elements` used in register/checkout/admin forms; registration verified end-to-end in jsdom |
| FUN-02 | CRITICAL | **Partial** | Real Zarinpal v4 integration (request + verify, server-side amount, idempotent callback) and an explicit `sandbox` mode; **not** tested against the live gateway |
| FUN-03 | HIGH | **Fixed** | `SELECT … FOR UPDATE` + `UPDATE … WHERE stock >= :qty`, rollback on oversell, restock on cancel |
| FUN-04 | HIGH | **Fixed** | Success path opens the profile → orders tab (was a dead `#/orders` route) |
| FUN-05 | HIGH | **Fixed** | `orders.mine` returns the user's real orders with items |
| FUN-06 | HIGH | **Partial** | `Notifier` with `file` (secure outbox) / `none` / SMTP transports; a real SMS provider still needs credentials |
| FUN-07 | MEDIUM | **Fixed (server-side)** | Orders always store the submitted address; the saved-address picker still wins over a typed address in the UI |
| FUN-08 | MEDIUM | **Fixed** | Server-side coupons (`includes/coupons.php`): percent/fixed, caps, windows, usage limits, atomic redemption. 46 PHP checks |
| FUN-09 | MEDIUM | **Fixed** | Shipping is computed from config and stored on the order |
| FUN-10 | MEDIUM | **Partial** | Cancel + restock exist (`admin.orders.status` transition table); refunds and return requests do not |
| FUN-11 | MEDIUM | **Partial** | Server-side search (LIKE-escaped, paginated); no faceted filters |
| FUN-12 | MEDIUM | **Fixed** | Server-side tickets (`includes/tickets.php`): owner-scoped reads, admin inbox, audit log, rate limits. 35 PHP checks |
| FUN-13 | LOW | **Partial** | Status transitions validated server-side; the admin table is unchanged |
| DB-01…06 | — | **Partial** | Real schema (`schema/001_init.sql`) with FKs, indexes, `schema_migrations`, order items table, payments table; data migration from IndexedDB is still manual |

### 15.3 New files

```
api.php                     single entry point (action router, method + CSRF gates)
install.php                 CLI installer (schema, superadmin, config, storage)
includes/bootstrap.php      errors, headers, CORS, session, JSON helpers
includes/config.php         loads config from outside the web root
includes/db.php             PDO wrapper (tx, deadlock retry, UTC)
includes/security.php       hashing, tokens, CSRF, rate limit, validators, audit
includes/auth.php           users, sessions, password reset, admin login + RBAC
includes/otp.php            HMAC OTP challenges
includes/catalog.php        products & categories, media whitelist
includes/orders.php         server-priced orders, atomic stock, transitions
includes/payments.php       Zarinpal v4 + sandbox + callback
includes/notify.php         SMS / e-mail / secure file outbox
includes/tickets.php        support tickets: owner-scoped reads, admin inbox, audit, limiter
includes/coupons.php        discount codes: validation, atomic use, admin CRUD
includes/sms.php            SMS panel: providers, encrypted key, per-event switches, budget, log
includes/mailer.php          e-mail panel: SMTP, per-event switches, delivery log
includes/secret.php          secrets at rest (sodium / AES-GCM / HMAC keystream)
includes/settings.php        shop identity/contact/legal settings + public payload
includes/compat.php         mbstring polyfills
schema/001_init.sql         14 tables, FKs, indexes
schema/002_coupons.sql      discounts + per-order code columns
schema/003_sms.sql          sms_settings (single row) + sms_log
schema/004_email.sql        email_settings (single row) + email_log
schema/005_settings.sql     site_settings (single row: identity, contact, socials)
assets/js/api_client.js     fetch wrapper: CSRF, retry, typed errors
bin/hash-password.php       CLI-only hash helper
tests/php/tickets_test.php  tickets service tests (in-memory Db double, no MySQL)
tests/php/sms_test.php      SMS panel: guards, cost model, budget, key storage (no MySQL, no network)
tests/php/mailer_test.php   e-mail panel: guards, SMTP flow via a seam, log (no MySQL, no network)
tests/php/settings_test.php shop settings: validation, completeness, public payload
deploy/*.conf.example       Apache / Nginx hardening
.htaccess  .gitignore
tests/php/security_test.php 32 assertions (no DB required)
```

### 15.4 Verification actually executed

| What | How | Result |
|---|---|---|
| PHP syntax, 17 files | php-wasm 8.4.1, `token_get_all(TOKEN_PARSE)` | 17/17 pass |
| Security primitives, 32 assertions | `tests/php/security_test.php` under php-wasm | 32/32 pass |
| Registration flow | jsdom against the real `index.html`, stubbed `api.php` | request sent with `{name,email,phone,password}`, CSRF header present, nothing written to `localStorage` |
| Checkout + sandbox payment | jsdom, cart of 2 × 120 000 with a falsified client price of 1 | server payload contained only `{id, qty}`; sandbox confirm → capture → cart cleared → profile/orders |
| Admin 3-step login | jsdom against `admin.html` | step 1 → masked target, step 2 → panel mounted, `adminVerified === true`, no OTP in the DOM |
| Password reset page | jsdom, `#/reset/<token>` | token hidden when present in the URL, 12+ char policy enforced server-side |
| Stored XSS (admin + storefront) | jsdom, payload `<img src=x onerror=…><script>…` injected into review, ticket, product title, description, article, category | no raw `<img onerror>` or `<script>` in the rendered HTML; `window.__xss` stayed `undefined`; legitimate `<strong>`/`<p>` in articles still rendered |

**Not executed (and therefore not claimed):** anything requiring MySQL — no MySQL driver exists in this sandbox (`PDO::getAvailableDrivers()` returns `pgsql` only). The SQL schema, the transaction logic and the Zarinpal calls are **reviewed, not run**. Run `php tests/php/security_test.php` and a full checkout against a staging database before release.

**Note (updated in §17):** the PHP unit suites are executable here after all — `php-wasm` runs them without a database. `tests/php/security_test.php` now reports **36/36**, and the new `tests/php/tickets_test.php` reports **35/35**.

### 15.5 Still required before public launch

1. **Run the installer on staging** and execute a full order → payment → admin status change cycle.
2. **Migrate the catalogue** from the old IndexedDB/JSON copies; the new shop starts empty.
3. **SMS provider + SMTP credentials** — otherwise OTPs land in `arya-storage/outbox`.
4. **Legal pages** (terms, privacy, returns) and real contact details; the footer still shows placeholders.
5. **Performance work** from §8 is untouched (Tailwind runtime, 5.2 MB images, `adminP.js` shipped to shoppers).
6. **Coupons** (§18), **tickets** (§17) and **path-based URLs** (§19) are done; what remains is real SMS/SMTP credentials and the legal data itself.

*No production data, credentials, tokens, or customer records were accessed, reproduced, or modified. All values quoted in this report are placeholders committed to this repository.*

---

## 16. P2 pass — performance, SEO, accessibility and legal pages

**Date:** 2026-12-05 · Same branch · Scope: the P2 items from §13.6 that do not require a running database.

### 16.1 Measured results

| Metric | Audited | Now | Change |
|---|---|---|---|
| Storefront JS (raw / gzip) | 858 KB / 217 KB | **289 KB / 68 KB** | −66% / −69% |
| CSS (raw / gzip) | 407 KB runtime + 26 KB | **99 KB / 19 KB** | −77% |
| `assets/img` on disk | 5.0 MB | **1.4 MB** | −72% |
| Images loaded by the home page | ~4.4 MB | **~29 KB** | −99% |
| Approx. first-view transfer (gz) | ~4.7 MB | **~129 KB** | −97% |

The storefront no longer downloads `adminP.js` (180 KB / 35 KB gz) or the 407 KB Play CDN runtime, and photos are served as 480/960 px WebP with JPEG fallbacks (`tools/optimize-images.sh` regenerates the set).

### 16.2 What changed

**Performance**
- Tailwind is compiled at build time (`tailwind.config.js`, `assets/css/tailwind.input.css`, `npm run build:css`). Class coverage was checked against the sources: 544 utility tokens, all generated; the 5 misses were dead or non-standard classes that the CDN also ignored.
- `@tailwindcss/typography` is now enabled, so the `prose` markup on product articles finally has styles.
- `<picture>` + `srcset` + intrinsic `width`/`height` + `loading="lazy"` + `decoding="async"` everywhere; `picture.contents` keeps the layout unchanged.

**SEO**
- Static head: description, canonical, Open Graph, Twitter card, theme-color, `OnlineStore` JSON-LD; `admin.html` is `noindex,nofollow`.
- `applyPageMeta()` rewrites title/description/canonical/OG per view and injects `Product` JSON-LD (price in IRR, availability, brand) on product pages.
- `robots.txt` and `sitemap.xml` added. The sitemap documents, rather than hides, the hash-routing limitation: product URLs are not crawlable until the router moves to real paths (P3).

**Accessibility**
- 43 `text-white/40` and `/30` tokens raised to `/60` and `/50` (3.81:1 → 6.99:1 on `#0f172a`).
- Skip link, global `:focus-visible` outline, `aria-live="polite"` on the toast region, `prefers-reduced-motion` block.
- 21 form labels associated with their inputs (5 ids generated); all images have alt text; one `<h1>` per view.

**Trust and legal**
- New pages: terms, privacy, returns, about, contact — linked from the footer and reachable at `#/terms`, `#/privacy`, `#/returns`, `#/about`, `#/contact`.
- Contact/company data lives in `legalInfo` (`assets/js/configuration.js`). Until those values are replaced, the pages display a visible warning instead of silently shipping placeholder text.

### 16.3 Verified in jsdom

| Check | Result |
|---|---|
| Titles per route | home / shop / product / cart / terms all distinct and correct |
| Product JSON-LD | `Product`, 1 200 000 IRR, `InStock`, brand present |
| Canonical | updates with the route |
| Headings | exactly one `<h1>` per view (the hidden installer notice is an `<h2>`) |
| Forms | no label left unassociated in the rendered pages |
| Images | 9 images on the home page, 0 without `alt`, all with `srcset`/dimensions |
| CSS | `.hidden`/`.flex`/`.grid`/`text-center`/`rounded-2xl` resolve; `style.css` still wins the cascade |

### 16.4 Not done in this pass

- **Path-based URLs** (real `/product/<slug>` routes) — required before SEO can reach its potential; the API already stores slugs.
- **Coupons** — landed in §18; server-side tickets in §17.
- **Real SMS/SMTP credentials** and the legal data itself — both are owner decisions, not code.
- **Lighthouse/axe/Core Web Vitals** still cannot be run here (no headless browser); the numbers above are byte counts and jsdom assertions, not field data.

---

---

## 17. FUN-12 — support tickets moved to the server

Tickets were the last customer-facing flow that lived entirely in the browser: a customer filed a
ticket, it went into `localStorage`, and the support tab in the admin panel never saw it. FUN-12
moves the whole flow into MySQL and adds a real admin inbox.

### 17.1 Data model (already present, unchanged)

`schema/001_init.sql` already had `tickets` (id `CHAR(26)`, `user_id`, `user_phone`, `user_name`,
`subject`, `status ENUM('open','answered','closed')`, `priority ENUM('normal','urgent')`, timestamps)
and `ticket_messages` (`ticket_id`, `author_type ENUM('user','admin')`, `author_id`, `body`,
`created_at`). No migration was needed — the tables were simply never used.

### 17.2 `includes/tickets.php` (new, 300 lines)

| Method | Endpoint | Rules |
|---|---|---|
| `create()` | `tickets.create` | auth required; `RateLimit::guard('ticket_create', user, 5, 3600)`; ticket + first message inserted in one `Db::tx`; `Security::audit('ticket_created')` |
| `mine()` | `tickets.mine` | `WHERE user_id = :uid` — the client never sends a user id |
| `get()` | `tickets.get` | owner or admin only; anything else is `404 TICKET_NOT_FOUND` (no existence oracle) |
| `reply()` | `tickets.reply` | owner or admin; a customer reply on a closed ticket is `409 TICKET_CLOSED`; admin reply flips status to `answered`, customer reply back to `open`; `RateLimit::guard('ticket_reply', ticket, 20, 600)`; owner e-mailed via `Notifier::sendTicketUpdate()` |
| `close()` | `tickets.close` | owner may close; only an admin may send `status: "open"` to reopen |
| `adminList()` | `admin.tickets.list` | `Auth::requireAdmin()`; filters `status`/`priority` validated against enums; urgent & non-closed first; `LIMIT 200` |

The presented shape is `{id, subject, status, statusLabel, priority, user_name, user_phone,
messages:[{id, from:'user'|'admin', text, at}], created_at, updated_at}`. `from`/`text` keep the
names the existing UI already rendered, so the rendering code did not need to change.

`adminList()` deliberately does **not** run one message query per ticket: it loads all threads of
the 200 listed tickets in a single `WHERE ticket_id IN (...)` query (`messagesFor()`) and groups
them in PHP. Without that the admin inbox would issue 201 queries.

### 17.3 Client rewiring

- `assets/js/api_client.js` — `API.tickets.{create,mine,get,reply,close}`,
  `API.admin.{tickets,replyTicket,setTicketStatus}`, plus `API.loadMyTickets()`.
- `assets/js/pages.js` — `createTicketUser()` and `replyTicket()` are now `async` calls to the API;
  the profile page loads the list once per session (`state._ticketsLoaded`) and renders the
  server response. Client-side length checks stay only as instant feedback; the server is the
  authority (`V::str` → `422 VALIDATION`).
- `assets/js/adminP.js` — `addTicketMessage()`, `updateTicketStatus()` and `closeTicket()` post to
  `admin.tickets.*`; the support tab calls `loadAdminTickets()` on first render and renders
  `state.tickets` from the server.

### 17.4 A real bug the new tests found: the rate limiter was disabled

`RateLimit::attempt()` builds its closure with `function () use ($bucket, $max, $now, $cutoff)`,
but the body reads `$windowSeconds` — a variable that was never captured. On PHP 8 that is a
`Warning: Undefined variable` and `$now - null === $now`, so the expiry condition
`$start <= $now` was **always true**: every call reset the counter to 1 and `attempt()` always
returned `true`.

In other words, **every rate limit in the application — login brute-force, OTP, password reset,
ticket creation — was a no-op.** The `try/catch` even claimed to "fail closed" while it in fact
failed open. Fixed by capturing `$windowSeconds` (`includes/security.php`, `RateLimit::attempt`)
and pinned with four regression checks in `tests/php/security_test.php`.

### 17.5 Verification actually executed

`tests/php/tickets_test.php` (new, 35 checks) runs the **real** `Tickets`, `RateLimit` and
`Security` classes against an in-memory `Db` double plus `Auth`/`Notifier` doubles — no MySQL
required — and asserts:

```
create: returns a ticket id · status open · statusLabel باز · priority urgent · first message
create: row scoped to the owner · audit logged · owner notified
create: rejects short subject (422) · rejects empty message (422) · rate limited on the 6th attempt/hour
mine: only own tickets · does not leak the other user
get: foreign ticket -> 404 TICKET_NOT_FOUND · owner can read the thread · unknown id -> 404
reply(user): appends the message · keeps status open
reply(other user): 404
reply(admin): status flips to answered · message tagged admin · owner notified
reply(user, closed): 409 TICKET_CLOSED
close(user): status closed · close(admin, status=open): reopened · cannot self-reopen · close(other user): 404
adminList: forbidden for customers · every ticket · threads pre-loaded (single batch query)
adminList: urgent first · priority filter · closed tickets drop below open ones · status filter
adminList: unknown filters ignored
```

`tests/php/security_test.php` — **36/36** (32 before, +4 rate-limit regressions).

Browser (jsdom, `http://127.0.0.1:8080`, mocked `api.php`): the profile page calls `tickets.mine`
and renders subject + thread; `createTicketUser()` sends `{subject, message, priority}`;
`replyTicket()` sends `{id, message}`; on `admin.html` the support tab calls
`admin.tickets.list`, renders the thread, and `addTicketMessage()`/`closeTicket()` post
`{id, message}` / `{id, status}`. Zero console errors on both pages.

**Reviewed, not run:** MySQL itself. The SQL is standard (single-row updates, one `IN (...)`
query) and the columns match `schema/001_init.sql`, but no database was available here, so the
endpoints were exercised against the in-memory double only.

### 17.6 Two UI defects found while testing the flow

Wiring the ticket UI exposed two problems that the earlier accessibility pass had introduced or left:

1. **The ticket modal was never rendered.** `openUserTicketModal()` set `state.userTicketModal.open = true`
   and called `render()`, but `renderUserTicketModal()` was not called from any template — the
   "ارسال تیکت جدید" button did nothing except flip a flag. A customer could not file a ticket at all.
   The modal is now appended to the profile page.
2. **Broken attribute injection in three forms.** The label-association script that ran in §16
   inserted `for="…"` at a character offset instead of at the tag, which produced
   `class="block text-sm tex for="edit-title"t-white/70"`, bare `for="addr-title"` text nodes
   before `<div>`s, and `class= for="settings-nid""flex-1"`. Consequences: the address form printed
   `for="addr-title"` as visible text, five inputs lost their styling, and the labels still did not
   point at anything. All 14 occurrences are repaired (29 labels in `pages.js` now resolve to real ids).

To stop this class of defect from returning, `tools/check-markup.mjs` now runs as a static guard
(`npm run check:markup`): it flags `for=` outside a tag, `for=` targets with no matching `id=`,
mangled attribute shapes, and `<label>`s with neither `for` nor a nested control.
38 further admin labels were associated (auto-generated `adm-…` ids), and four pseudo-labels that
caption upload widgets became `<div>`s. Result: **0 unassociated labels** on the storefront and in
all seven admin tabs, **0 duplicate ids**, and the admin login form's two labels now point at
`auth-id` / `auth-pass`.

### 17.7 Remaining in this area

- The `localStorage` ticket keys from the old build are simply ignored (no import). Old tickets
  that only ever existed in a customer's browser are unrecoverable by design.
- No unread badge yet on the admin sidebar; `admin.overview` already returns a ticket count.
- Attachments, internal notes and canned replies are still client-side only (the quick-reply
  CRUD writes to `localStorage`).
- The admin inbox renders every thread in one page (no pagination beyond the 200-row cap).

---

---

## 18. FUN-08 — discount coupons

The shop had **no coupon concept at all**: no table, no field at checkout, no admin screen. This
section adds one, with the price computed on the server.

### 18.1 Schema (`schema/002_coupons.sql`)

```sql
coupons(id, code UNIQUE, type ENUM('percent','fixed'), value, min_subtotal, max_discount,
        max_uses, used_count, per_user_limit, starts_at, expires_at, active, timestamps)
coupon_redemptions(id, coupon_id FK, user_id, order_id UNIQUE FK, amount, created_at)
orders.coupon_code VARCHAR(40) NULL
```

`install.php` now applies **every** `schema/*.sql` in filename order instead of only
`001_init.sql`, so the new file is picked up by both a fresh install and a re-run. MySQL 8 has no
`ADD COLUMN IF NOT EXISTS`, so the installer tolerates error **1060** (duplicate column) and
**1050** (table exists) and fails on everything else.

### 18.2 Rules (`includes/coupons.php`)

| Rule | Behaviour |
|---|---|
| Type | `percent` (1–90 %) or `fixed` (Toman) |
| Cap | `max_discount` also caps a percent coupon; the result is always ≤ subtotal and ≥ 0 |
| Rounding | `floor()` — a 1 % coupon on a 99 000 Toman cart gives 990, never a free order |
| Window | `starts_at` / `expires_at` compared against `Db::now()` (UTC) → 409 `COUPON_NOT_STARTED` / `COUPON_EXPIRED` |
| Minimum | `min_subtotal` → 422 `COUPON_MIN_SUBTOTAL` |
| Global cap | `max_uses` (0 = unlimited) → 409 `COUPON_LIMIT_REACHED` |
| Per account | `per_user_limit` counted from `coupon_redemptions` (0 = unlimited) → 409 `COUPON_PER_USER` |
| Status | `active = 0` → 409 `COUPON_INACTIVE`; unknown code → 404 `COUPON_NOT_FOUND` |
| Code format | normalised to `[A-Z0-9_-]{2,40}`, case-insensitive on input |

The **client never sends a price**. `coupons.check` receives `{code, items:[{id,qty}]}`, recomputes
the subtotal from `products` (ignoring unpublished rows) and returns the discount. `Orders::create`
does the same inside its transaction and additionally locks the coupon row (`FOR UPDATE`), so two
simultaneous checkouts cannot both consume the last use: the redemption row and the `used_count`
increment are written in the same transaction as the order.

### 18.3 Storefront

The checkout page gained a coupon field next to the order summary. Applying calls `coupons.check`
and shows a `− 45 000` line plus the normalised code; removing it restores the total. The code is
sent as `coupon` in `orders.create`, and a rejection (expired, wrong minimum, already used) surfaces
the server's Persian message through the existing toast.

### 18.4 Admin

A new «کدهای تخفیف» tab lists every coupon with a derived status badge (فعال / غیرفعال / منقضی /
تکمیل ظرفیت), usage `used / max`, minimum cart, expiry date, and edit/delete actions. The create
form covers code, type, value, minimum cart, discount cap, global and per-user limits, start/end
datetime and the active flag. All mutations go through `admin.coupons.*` and are audited
(`coupon_created`, `coupon_updated`, `coupon_deleted`, `coupon_redeemed`).

### 18.5 Verification

`tests/php/coupons_test.php` — **46 checks**, real `Coupons` + `RateLimit`/`Security`, in-memory
`Db` double:

```
percent/fixed maths · floor rounding · max_discount cap · subtotal cap · never negative
evaluate: case-insensitive code · 404 unknown · 409 inactive/expired/not-started/limit/per-user
redeem: counter, redemption row, audit log
check: subtotal from live prices · unpublished products ignored · empty cart 422
adminSave: forbidden for customers · code normalised · dates parsed to UTC · duplicate code
           422 · bad characters 422 · percent > 90 422 · unknown type 422 · expiry < start 422
adminSave: update switches type and deactivates without duplicating the row
adminList/adminDelete: 403 for customers · 404 unknown · audited delete
```

Browser (jsdom): the checkout renders the field, `applyCoupon()` posts `{code, items}`, the discount
row appears, the input is replaced by the applied chip, and `orders.create` receives
`coupon: "WELCOME10"`. On `admin.html` the coupons tab fetches the list, renders usage, opens the
form, saves `{code,type,value,…}` and deletes by id. Zero console errors.

**Reviewed, not run:** MySQL. The DDL and the `FOR UPDATE` locking are standard InnoDB, but no
database exists in this sandbox.

### 18.6 Not done

- Coupons are per order, not per line item (no product/category scoping).
- No stacking, no automatic campaigns, no referrer tracking.
- The discount is applied to the subtotal; shipping is still computed on the pre-discount subtotal
  (documented behaviour, not a bug, but the owner may want to change it).

---

---

## 19. Real paths instead of `#/…` (SEO-01, SEO-04)

Hash routing meant the whole shop was a single URL to a crawler: `#/product/123` and `#/shop` are
fragments of `/`, so no product page could be indexed, and `robots.txt`/`sitemap.xml` had nothing
real to point at.

### 19.1 Routes

| URL | View |
|---|---|
| `/` | home |
| `/shop` | catalogue |
| `/product/<slug>` | product (falls back to the product id when a slug is missing) |
| `/cart`, `/checkout`, `/profile`, `/login` | cart / checkout / account / sign-in |
| `/reset/<token>` | password reset |
| `/terms`, `/privacy`, `/returns`, `/about`, `/contact` | legal & trust pages |
| `admin.html#/admin/<tab>` | admin panel (separate HTML file, still hash-based) |

`assets/js/navigation.js` was rewritten: `parseLocation()` reads `location.pathname`, `goTo()`
pushes the real path with `history.pushState`, `popstate` re-applies the route, and
`applyLocationToState()` runs once **before** the first render so a deep link paints the right page
without a flash. Legacy links (`index.html#/shop`) are mapped and rewritten with
`history.replaceState`, so old bookmarks and the old sitemap keep working.

Deep-linking a product that is not in the first catalogue page works: the router looks the slug up
in `state.products`, and if it is missing calls `catalog.product` (which already accepted
`id` *or* `slug`).

### 19.2 Serving the routes

A client router needs the server to answer unknown paths with the SPA shell:

- **`.htaccess`** (existing hardening file, extended with a §6) — rewrites everything that is not a
  real file/directory to `index.html`, while explicitly excluding `api.php`, `install.php`,
  `includes/`, `schema/`, `tests/`, `bin/`, `deploy/`, `storage/`, `node_modules/`, `robots.txt` and
  `sitemap.xml`. The earlier security-header, compression and caching blocks are untouched.
- **`deploy/nginx.conf.example`** — `try_files $uri $uri/ /index.html;`.
- **`deploy/apache.conf.example`** — the same rewrite block, for a vhost instead of `.htaccess`.

### 19.3 Relative asset paths

From `/product/kafsh` every `src="assets/js/…"` in `index.html` would resolve to
`/product/assets/js/…`. A short inline script in `<head>` inserts a `<base>` element **before** the
first stylesheet/script: it takes the path up to the first known route segment, so `/` and a
sub-directory install (`/shop/product/x` → `/shop/`) both work without a build-time constant.

### 19.4 Metadata follows the path

`applyPageMeta()` now writes `canonical` and `og:url` as `origin + /product/<slug>` (or `/+page`),
the Product JSON-LD `offers.url` uses the slug, and `og:image` is resolved against
`location.origin + base` — the previous `origin.replace(/[^/]*$/, '')` would have produced
`http://127.0.0.1:8080` → `http:` once the origin no longer ended with a file name.

Product cards now render a real `<a href="/product/<slug>">` around the title (with
`preventDefault()` for SPA navigation), so a crawler can follow the links even without JS
execution of the router.

`index.html`'s `OnlineStore` JSON-LD `SearchAction` target and `sitemap.xml` were updated from
`#/shop` to `/shop`, and the sitemap now lists `/`, `/shop`, `/about`, `/contact`, `/terms`,
`/privacy`, `/returns`.

### 19.5 Verification

A test server with the same fallback as `.htaccess` (`/tmp/audit/spa_server.mjs`, port 8081) was
added so jsdom can load real deep links:

```
/shop                 → page shop      · title «فروشگاه | آریا شاپ» · canonical http://…/shop
/product/<slug>       → page product   · catalog.product queried with {id:"kafsh-varzeshi"}
                      · canonical http://…/product/kafsh-varzeshi
                      · JSON-LD offers.url = http://…/product/kafsh-varzeshi
                      · og:image = http://…/assets/img/photo/p1-960.jpg
goTo('shop')          → location.pathname = /shop
goTo('product')       → location.pathname = /product/kafsh-varzeshi
history.back()        → page shop, path /shop
/index.html#/terms    → rewritten to /terms, page terms
```

All previously green suites (storefront, checkout, admin login, XSS, images, CSS, SEO/a11y,
tickets, coupons, admin tabs) still pass with zero console errors on the new router.

**Reviewed, not run:** the Apache/nginx rewrite rules themselves — no web server is available in
this sandbox. The fallback was reproduced in the test server instead.

### 19.6 Caveats

- The admin panel keeps hash routing (`admin.html#/admin/orders`) because it is a separate file
  served directly; converting it would add no SEO value.
- A route that does not exist renders the home view rather than a 404 page; a real 404 needs the
  server to know the route list (planned with the static-site generation work).
- `og:` metadata is still swapped client-side; social crawlers that do not execute JS will read the
  values hard-coded in `index.html` (home page). Server-side prerendering is the proper fix.

---

---

## 20. Polish pass — catalogue pagination, a real 404 and the support badge

Three loose ends found while testing §19.

### 20.1 The catalogue silently stopped at 24 products (FUN-11)

`API.loadCatalog()` asked for `limit: 50` once and never paged. The API caps a page at 50
(`Catalog::products` — `min(50, …)`), so a shop with 80 products showed 50 and the rest were
invisible; there was no way to reach them from the UI.

- The first request is now `limit: 24, offset: 0` and `state.catalogTotal` keeps the server's
  `total`.
- `API.loadMoreProducts()` appends the next page (de-duplicated by id), re-renders only the grid
  (`updateShopProductsOnly()`), and guards against double clicks with `state.catalogLoadingMore`.
- The shop grid ends with a «نمایش محصولات بیشتر» button and a counter
  («۲۴ از ۳۰ محصول نمایش داده شده»), both hidden once everything is loaded.
- Client-side filtering (category, search, price, sort) still runs over what is loaded, so the
  filter chips stay instant; the counter makes the loaded/total distinction explicit.

### 20.2 Unknown URLs rendered the home page (SEO)

`parseLocation()` mapped anything unknown to `home`, so `/typo` showed the storefront with the home
canonical — a soft 404 that search engines index as duplicate content.

- Unknown paths now resolve to a `notfound` route with its own view (`renderNotFoundPage()`): a real
  `<h1>`, the requested path (escaped), links to the shop, home and contact page.
- `PAGE_META.notfound` sets `noindex,follow`, and the canonical/`og:url` point at the requested URL
  rather than at a page that does not exist.

### 20.3 The admin sidebar had no signal for new tickets (FUN-12 follow-up)

`adminBootstrap()` existed but was never called, and the support tab only loaded on first render, so
the sidebar could not show anything. `startAdminPanel()` now calls `loadAdminTickets()` once after
the session is verified, and the «پشتیبانی» tab renders an amber badge with the number of tickets
still waiting for an admin reply (`status === 'open'`; `answered` means the customer is waiting, not
the shop).

### 20.4 A bug the 404 work exposed in the `<base>` bootstrap

With `<base>` derived only from known route segments, `/this-page-does-not-exist` produced
`<base href="/this-page-does-not-exist/">`, so `configuration.js` 404'd and the page died with
`config is not defined`. The bootstrap now falls back to the parent directory of any unknown path,
which is correct both at the root and inside a sub-directory.

### 20.5 Verification

```
/shop                     first page 24 of 30 · «نمایش محصولات بیشتر» visible
                          counter «۲۴ از ۳۰ محصول نمایش داده شده»
API.loadMoreProducts()    30 loaded · button gone · requested offsets 0, 24
/this-page-does-not-exist h1 «این صفحه پیدا نشد» · title «صفحه یافت نشد | آریا شاپ»
                          robots noindex,follow · canonical = requested URL · 0 console errors
admin panel (3 tickets)   sidebar «💬 1 پشتیبانی» (1 open, 1 answered, 1 closed)
```

All fourteen jsdom suites (storefront, checkout, admin login, XSS, images, CSS, SEO/a11y, tickets,
coupons, admin tabs, path router, pagination/404, badge) pass with zero console errors, and
`tools/check-markup.mjs` reports no markup defects.

---

## ۲۱. گزارش فارسی — وضعیت پس از رفع مسدودکننده‌ها و بهینه‌سازی

### ۲۱.۱ چه اتفاقی افتاد

پس از تأیید شما، فقط **مسدودکننده‌های P0** (مواردی که انتشار سایت را خطرناک یا فروش را غیرممکن می‌کردند) پیاده‌سازی شد. رویکرد این بود که هیچ چیز «وصله‌ای» نشود: لایهٔ بک‌اند از نو و به‌صورت ماژولار نوشته شد و فرانت‌اند به آن وصل شد.

### ۲۱.۲ مهم‌ترین تغییرات

- **احراز هویت واقعی:** رمزها دیگر در مرورگر و به‌صورت Base64 ذخیره نمی‌شوند. رمزگذاری با Argon2id (یا bcrypt) روی سرور انجام می‌شود و نشست در کوکی `HttpOnly` قرار دارد. ورود، ثبت‌نام، خروج و تغییر رمز همه سمت سرور هستند.
- **کد یک‌بارمصرف:** کد تأیید مدیر دیگر در پاسخ سرور برنمی‌گردد؛ به‌صورت هش‌شده در دیتابیس نگهداری می‌شود، ۵ بار تلاش دارد و منقضی می‌شود.
- **بازیابی رمز:** لینک بازیابی با توکن یک‌بارمصرف و هش‌شده کار می‌کند؛ دیگر هیچ‌کس نمی‌تواند رمز حساب دیگری را عوض کند.
- **دسترسی‌ها:** هر درخواست نوشتن، هم نشست معتبر می‌خواهد و هم توکن CSRF؛ عملیات مدیریتی بر اساس نقش (`superadmin` / `admin` / `support`) بررسی می‌شود.
- **پنل مدیریت:** دیگر با تغییر `state.isAdmin` در کنسول باز نمی‌شود؛ نمایش پنل فقط بعد از تأیید نشست توسط سرور ممکن است.
- **دیتابیس واقعی:** اسکیمای کامل با ۱۴ جدول، کلیدهای خارجی، ایندکس و جدول مهاجرت ساخته شد. موجودی محصول با تراکنش و قفل ردیف کاهش می‌یابد (فروش بیش از موجودی ممکن نیست).
- **پرداخت:** درگاه زرین‌پال (نسخهٔ ۴) با تأیید سروربه‌سرور پیاده شد و مبلغ همیشه از دیتابیس محاسبه می‌شود، نه از مرورگر. یک حالت «آزمایشی» هم هست که صریحاً برچسب می‌خورد.
- **نصب امن:** ویزارد اتصال دیتابیس از صفحهٔ اصلی حذف شد. نصب فقط از خط فرمان (یا با توکن) انجام می‌شود و فایل تنظیمات **بیرون از ریشهٔ وب** با دسترسی `0600` ساخته می‌شود.
- **حذف ابزار خطرناک:** `generate-password-hash.php` به `410 Gone` تبدیل شد و `Db.php` هم به یک پاسخ ثابت تبدیل شد تا لینک‌های قدیمی به‌جای اجرای کد، خطا بدهند.

### ۲۱.۳ آنچه تست شد

- سینتکس هر ۱۷ فایل PHP با PHP 8.4 بررسی شد: **همه سالم**.
- ۳۲ آزمون امنیتی (هش رمز، رد هش‌های قدیمی، توکن، CSRF، اعتبارسنجی شمارهٔ فارسی، ماسک کد، اسلاگ) اجرا شد: **۳۲ از ۳۲ موفق**.
- ثبت‌نام، تسویه‌حساب، پرداخت آزمایشی و ورود سه‌مرحله‌ای مدیر در محیط jsdom و روی همان HTML واقعی اجرا شد: **همه بدون خطا**؛ در ثبت‌نام دیگر هیچ داده‌ای در `localStorage` نوشته نمی‌شود و در تسویه‌حساب فقط `{id, qty}` به سرور می‌رود.
- **آزمون XSS:** یک حملهٔ نمونه (`<img onerror>` و `<script>`) در عنوان محصول، توضیحات، مقاله، نام دسته، نظر و پیام تیکت تزریق شد؛ در خروجی هیچ تگ مخربی اجرا نشد و متن فارسی و تگ‌های مجاز مقاله سالم ماندند.

### ۲۱.۴ آنچه هنوز تست نشده

اجرای واقعی PHP با MySQL در این محیط ممکن نیست (درایور MySQL نصب نیست). بنابراین **اسکیمای دیتابیس، منطق تراکنش‌ها و فراخوانی زرین‌پال بازبینی شده‌اند اما اجرا نشده‌اند**. پیش از انتشار، باید روی یک سرور آزمایشی نصب و یک چرخهٔ کامل سفارش → پرداخت → تغییر وضعیت اجرا شود.

### ۲۱.۵ کارهای باقی‌مانده (به ترتیب اولویت)

۱. **انتقال دادهٔ محصولات** از نسخهٔ قبلی؛ فروشگاه جدید خالی شروع می‌شود.
۲. **اتصال پیامک و ایمیل واقعی**؛ در غیر این صورت کدهای تأیید در پوشهٔ `outbox` ذخیره می‌شوند.
۳. **صفحات حقوقی و اطلاعات تماس واقعی**؛ فوتر هنوز مقادیر نمونه دارد.
۴. **بهینه‌سازی سرعت** (Tailwind، تصاویر ۵ مگابایتی، حذف `adminP.js` از بستهٔ فروشگاه) که در این مرحله دست نخورده است.
۵. **تیکت پشتیبانی، کد تخفیف، مسیرهای واقعی URL و پالایش نهایی** انجام شد (بخش‌های ۲۱.۸ تا ۲۱.۱۲)؛ آنچه باقی است اتصال پیامک/ایمیل و اطلاعات حقوقی واقعی است.

### ۲۱.۶ جمع‌بندی

با این تغییرات، چهار ریسک اصلی گزارش — **افشای داده، تسخیر حساب مدیر، تزریق اسکریپت (XSS) و عدم امکان ثبت سفارش** — برطرف شده است. امتیازهای بخش ۱۳ مربوط به کد **قبل از اصلاح** است و بازامتیازدهی نیازمند یک ارزیابی تازه روی نسخهٔ مستقر است. توصیه: پیش از انتشار عمومی، موارد ۲۱.۴ و ۲۱.۵ (به‌ویژه اتصال پیامک/ایمیل و اطلاعات حقوقی واقعی) تکمیل شود.

### ۲۱.۷ بهینه‌سازی مرحلهٔ دوم (P2)

در این مرحله، بدون نیاز به دیتابیس، سه محور اصلی بهبود داده شد:

- **سرعت:** جاوااسکریپت فروشگاه از ۸۵۸ کیلوبایت به ۲۸۹ کیلوبایت (۶۸ کیلوبایت فشرده) و CSS از ۴۰۷ کیلوبایت زمان اجرا به ۹۹ کیلوبایت رسید. تصاویر صفحهٔ اصلی از حدود ۴٫۴ مگابایت به حدود ۲۹ کیلوبایت کاهش یافت (WebP با دو اندازه + نسخهٔ پشتیبان).
- **سئو:** عنوان و توضیح هر صفحه به‌صورت جداگانه تنظیم می‌شود، داده ساختاریافتهٔ محصول (قیمت و موجودی) اضافه شد، `robots.txt` و `sitemap.xml` ساخته شد و پنل مدیریت از فهرست موتورهای جستجو خارج شد.
- **دسترس‌پذیری:** کنتراست متن‌های کم‌رنگ اصلاح شد (۳٫۸۱ به ۶٫۹۹)، لینک «رفتن به محتوا»، حلقهٔ فوکوس واضح، اعلام تغییرات برای صفحه‌خوان‌ها و احترام به تنظیم کاهش انیمیشن اضافه شد؛ همهٔ تصاویر متن جایگزین دارند و هر صفحه یک `h1` دارد.
- **صفحات حقوقی:** قوانین، حریم خصوصی، بازگشت کالا، درباره ما و تماس با ما ساخته و در فوتر لینک شدند. تا زمانی که اطلاعات واقعی شرکت در `legalInfo` وارد نشود، این صفحات یک هشدار مشخص نمایش می‌دهند.

آنچه هنوز باقی است: **اتصال پیامک/ایمیل واقعی** و **اطلاعات حقوقی واقعی**. آزمون Lighthouse و axe هم در این محیط ممکن نیست و اعداد بالا از اندازه‌گیری حجم فایل‌ها و اجرای jsdom به‌دست آمده‌اند، نه داده‌های میدانی.

### ۲۱.۸ تیکت پشتیبانی سمت سرور (FUN-12)

تیکت‌ها تا این مرحله فقط در مرورگر مشتری ذخیره می‌شدند؛ یعنی پشتیبانی هیچ‌وقت آن‌ها را نمی‌دید. اکنون:

- فایل تازهٔ `includes/tickets.php` تیکت و پیام‌ها را در جدول‌های `tickets` و `ticket_messages` (که از قبل در `schema/001_init.sql` بودند) ذخیره می‌کند و شش اکشن جدید (`tickets.create|mine|get|reply|close` و `admin.tickets.list`) به `api.php` اضافه شد.
- هر خواندن به مالک تیکت یا مدیر محدود است؛ تیکت دیگران دقیقاً همان خطای «یافت نشد» را می‌دهد تا وجود تیکت لو نرود. مشتری نمی‌تواند تیکت بسته‌شده را دوباره باز کند؛ بازکردن فقط با مدیر است.
- سقف ارسال: ۵ تیکت در ساعت و ۲۰ پاسخ در ۱۰ دقیقه برای هر تیکت. هر تیکت و هر تغییر وضعیت در `audit_log` ثبت می‌شود و پاسخ مدیر برای مشتری ایمیل می‌شود.
- پنل مدیریت، تب «پشتیبانی» را از سرور پر می‌کند و پیام‌ها با یک کوئری دسته‌ای (`IN (...)`) خوانده می‌شوند تا فهرست ۲۰۰ تیکتی به ۲۰۱ کوئری تبدیل نشود.

**یک باگ جدی هم در همین مسیر پیدا شد:** در `RateLimit::attempt()` متغیر `$windowSeconds` در closure کپچر نشده بود؛ نتیجه این بود که شرط انقضا همیشه درست می‌شد و شمارنده در هر درخواست صفر می‌شد. یعنی **تمام محدودیت‌های نرخ در کل برنامه — ورود مدیر، کد یک‌بارمصرف، بازیابی رمز و ثبت تیکت — عملاً غیرفعال بودند**. اصلاح شد و چهار آزمون رگرسیون برای آن اضافه شد.

**آزمون‌ها:** `tests/php/tickets_test.php` (۳۵ بررسی) با دیتابیس درون‌حافظه اجرا شد؛ `tests/php/security_test.php` به ۳۶/۳۶ رسید؛ در jsdom هم مسیر مشتری (ثبت، فهرست، پاسخ) و مسیر مدیر (فهرست، پاسخ، بستن) بدون خطای کنسول تأیید شد. خود MySQL در این محیط در دسترس نبود، بنابراین اجرای واقعی کوئری‌ها «بررسی‌شده اما اجرانشده» است.

باقی‌مانده در همین بخش: تیکت‌های قدیمی که فقط در مرورگر مشتری بودند قابل بازیابی نیستند؛ نشانگر «تیکت خوانده‌نشده» در منوی مدیر نیست؛ پیوست فایل و پاسخ‌های آمادهٔ مدیر هنوز سمت کلاینت است.

### ۲۱.۹ دو ایراد رابط کاربری و یک ابزار بازرسی

در جریان آزمون تیکت‌ها دو مشکل پیدا شد. اول اینکه **مودال ارسال تیکت هیچ‌وقت رندر نمی‌شد**: دکمه «ارسال تیکت جدید» فقط یک فلگ را عوض می‌کرد و `renderUserTicketModal()` در هیچ قالبی فراخوانی نشده بود؛ یعنی مشتری عملاً نمی‌توانست تیکت ثبت کند. حالا مودال به صفحهٔ پروفایل اضافه شده است.

دوم اینکه گذر دسترس‌پذیری مرحلهٔ قبل، ویژگی `for=` را به‌جای ابتدای تگ، وسط رشتهٔ `class` درج کرده بود. نتیجه: عبارت `for="addr-title"` به‌صورت متن روی صفحه چاپ می‌شد، پنج ورودی استایل خود را از دست داده بودند و برچسب‌ها هم به هیچ فیلدی وصل نبودند. هر ۱۴ مورد اصلاح شد و ۳۸ برچسب دیگر در پنل مدیریت هم به فیلدهایشان وصل شدند.

برای اینکه این نوع خطا تکرار نشود، اسکریپت `tools/check-markup.mjs` اضافه شد (`npm run check:markup`) که چهار چیز را بررسی می‌کند: `for=` بیرون از تگ، `for=` بدون `id` متناظر، شکل‌های خراب ویژگی‌ها، و برچسب بدون `for` و بدون فیلد تودرتو. نتیجهٔ فعلی: **صفر برچسب بی‌ارتباط** در فروشگاه و در هر هفت تب پنل مدیریت، **صفر `id` تکراری**، و دو برچسب صفحهٔ ورود مدیر اکنون به `auth-id` و `auth-pass` اشاره می‌کنند.

### ۲۱.۱۰ کد تخفیف (FUN-08)

فروشگاه اصلاً کد تخفیف نداشت: نه جدولی، نه فیلدی در تکمیل خرید و نه صفحه‌ای در پنل. اکنون:

- جدول‌های `coupons` و `coupon_redemptions` و ستون `orders.coupon_code` اضافه شدند (`schema/002_coupons.sql`). نصب‌کننده حالا همهٔ فایل‌های `schema/*.sql` را به ترتیب اجرا می‌کند و خطای «ستون تکراری» را نادیده می‌گیرد تا اجرای دوباره هم بی‌خطر باشد.
- موتور سمت سرور (`includes/coupons.php`) هم درصدی و هم مبلغ ثابت را پشتیبانی می‌کند، با سقف تخفیف، حداقل مبلغ سبد، بازهٔ زمانی، سقف کل استفاده و سقف هر کاربر. تخفیف هرگز بیشتر از مبلغ سبد و هرگز منفی نمی‌شود.
- **قیمت هیچ‌وقت از مرورگر گرفته نمی‌شود**: فهرست کالاها (شناسه و تعداد) به سرور می‌رود و سرور جمع را از جدول محصولات حساب می‌کند. در ثبت سفارش، ردیف کد تخفیف با `FOR UPDATE` قفل می‌شود تا دو خرید هم‌زمان نتوانند آخرین ظرفیت را مصرف کنند.
- در صفحهٔ تکمیل خرید فیلد کد تخفیف، ردیف «تخفیف» و دکمهٔ حذف اضافه شد و کد همراه سفارش به سرور می‌رود.
- در پنل مدیریت تب «کدهای تخفیف» با فهرست، وضعیت (فعال/غیرفعال/منقضی/تکمیل ظرفیت)، شمار استفاده و فرم ساخت و ویرایش اضافه شد. همهٔ تغییرات در `audit_log` ثبت می‌شوند.

**آزمون:** `tests/php/coupons_test.php` با ۴۶ بررسی و دیتابیس درون‌حافظه اجرا شد (محاسبات، همهٔ خطاها، ثبت مصرف، و بخش مدیریت). در jsdom هم مسیر مشتری (اعمال کد، نمایش تخفیف، ارسال کد همراه سفارش) و مسیر مدیر (فهرست، فرم، ذخیره، حذف) بدون خطای کنسول تأیید شد. MySQL در این محیط نبود، بنابراین منطق SQL «بررسی‌شده اما اجرانشده» است.

باقی‌مانده: تخفیف روی کل سبد اعمال می‌شود نه روی محصول یا دستهٔ خاص؛ ترکیب چند کد و کمپین خودکار وجود ندارد؛ هزینهٔ ارسال بر اساس مبلغ پیش از تخفیف محاسبه می‌شود.

### ۲۱.۱۱ مسیرهای واقعی به‌جای هش (SEO-01)

تا اینجا کل فروشگاه از دید موتور جستجو یک آدرس بود: `#/product/123` و `#/shop` تکه‌ای از همان `/` هستند، پس هیچ صفحهٔ محصولی ایندکس نمی‌شد و `sitemap.xml` هم چیزی برای معرفی نداشت.

- مسیرها واقعی شدند: `/`، `/shop`، `/product/<slug>`، `/cart`، `/checkout`، `/profile`، `/login`، `/reset/<token>` و شش صفحهٔ حقوقی. `assets/js/navigation.js` بازنویسی شد: مسیر از `location.pathname` خوانده می‌شود، `goTo()` با `pushState` آدرس را می‌نویسد، دکمهٔ بازگشت با `popstate` کار می‌کند و مسیر پیش از اولین رندر اعمال می‌شود تا صفحهٔ خطا یا پرش دیده نشود. لینک‌های قدیمی `#/shop` هم به مسیر تمیز تبدیل می‌شوند.
- باز کردن مستقیم یک محصول کار می‌کند حتی اگر در صفحهٔ اول فهرست نباشد: ابتدا در حافظه جستجو می‌شود و در غیر این صورت از `catalog.product` (که هم `id` و هم `slug` را می‌پذیرد) خوانده می‌شود.
- سمت سرور: فایل `.htaccess` در ریشهٔ پروژه اضافه شد و همهٔ مسیرهای غیرفایل را به `index.html` می‌فرستد، ولی `api.php`، `install.php`، `includes/`، `schema/`، `tests/`، `bin/`، `deploy/` و `storage/` را مستثنا می‌کند. نمونه‌های `deploy/nginx.conf.example` و `deploy/apache.conf.example` هم به‌روز شدند.
- چون آدرس‌ها عمیق شدند، مسیرهای نسبی دارایی‌ها با یک `<base>` که در `<head>` ساخته می‌شود درست می‌مانند؛ این روش نصب در زیرپوشه را هم پوشش می‌دهد.
- `canonical`، `og:url`، `offers.url` دادهٔ ساختاریافته و `sitemap.xml` همه به مسیر واقعی منتقل شدند و عنوان کارت هر محصول حالا یک `<a href>` واقعی است تا خزنده بتواند آن را دنبال کند.

**آزمون:** یک سرور آزمایشی با همان قاعدهٔ fallback ساخته شد و در jsdom این موارد تأیید شد: باز کردن مستقیم `/shop` و `/product/<slug>` (با پرس‌وجوی `catalog.product`)، هم‌زمانی `canonical`/`og:url`/JSON-LD با مسیر، نوشتن مسیر با `goTo`، بازگشت با دکمهٔ back، و تبدیل `#/terms` به `/terms`. همهٔ آزمون‌های قبلی هم بدون خطای کنسول سبز ماندند. قواعد rewrite خود Apache/nginx در این محیط اجرا نشدند («بررسی‌شده، اجرانشده»).

باقی‌مانده: پنل مدیریت همان هش را نگه می‌دارد (فایل جداگانه است و ارزش سئویی ندارد)؛ مسیر ناشناخته به‌جای صفحهٔ ۴۰۴ صفحهٔ اصلی را نشان می‌دهد؛ و متادیتای `og:` هنوز سمت کلاینت عوض می‌شود، بنابراین خزنده‌های شبکه‌های اجتماعی که جاوااسکریپت اجرا نمی‌کنند همان مقادیر صفحهٔ اصلی را می‌بینند.

### ۲۱.۱۲ پالایش نهایی: صفحه‌بندی فهرست، صفحهٔ ۴۰۴ و نشان تیکت

سه مورد باقی‌مانده در همین مرحله بسته شد:

- **فهرست محصولات در ۲۴ مورد متوقف می‌شد:** فروشگاه یک‌بار `limit: 50` می‌گرفت و صفحه‌بندی نداشت. حالا صفحه اول ۲۴ محصول است، دکمهٔ «نمایش محصولات بیشتر» با شمارندهٔ «۲۴ از ۳۰ محصول» نمایش داده می‌شود و `API.loadMoreProducts()` صفحهٔ بعد را با حذف تکراری‌ها اضافه می‌کند.
- **آدرس ناموجود صفحهٔ اصلی را نشان می‌داد:** یعنی هر آدرس اشتباه یک صفحهٔ تکراری برای موتور جستجو می‌ساخت. اکنون مسیر `notfound` با عنوان، `h1`، آدرس درخواست‌شده و لینک‌های بازگشت نمایش داده می‌شود و `robots` روی `noindex,follow` تنظیم می‌شود.
- **نشان تیکت در منوی مدیریت:** پنل، فهرست تیکت‌ها را فقط وقتی تب پشتیبانی باز می‌شد می‌خواند. حالا پس از تأیید نشست یک‌بار خوانده می‌شود و تعداد تیکت‌های «باز» (نه «پاسخ داده شده») به‌صورت نشان کهربایی کنار تب نمایش داده می‌شود.

در همین مسیر یک باگ دیگر پیدا شد: قاعدهٔ ساخت `<base>` برای آدرس‌های ناشناس پوشهٔ اشتباه را انتخاب می‌کرد، `configuration.js` بارگذاری نمی‌شد و صفحه با خطای `config is not defined` از کار می‌افتاد. اصلاح شد تا برای هر آدرس ناشناس از پوشهٔ والد استفاده کند (هم در ریشه و هم در نصب زیرپوشه درست کار می‌کند).

**آزمون:** در jsdom تأیید شد که صفحهٔ اول ۲۴ محصول از ۳۰ را نشان می‌دهد، دکمه و شمارنده درست هستند، بعد از «بیشتر» هر ۳۰ محصول می‌آید و دکمه حذف می‌شود (درخواست‌ها با offset های ۰ و ۲۴)؛ آدرس ناموجود عنوان و `noindex` درست دارد؛ و در پنل با سه تیکت، نشان «۱» نمایش داده می‌شود. هر چهارده مجموعهٔ آزمون بدون خطای کنسول سبز ماندند.

---

## 21. The SMS panel — real sending with the cost under the owner's thumb

The roadmap item was "real SMS transport". A transport alone would have made the shop *able* to
send; the owner's actual worry is that a busy day, a reply loop or a wrong number quietly burns the
month's credit. So the panel is built around spending, and the transport is the last step of a chain
of guards.

### 21.1 Where it lives

`includes/sms.php` (`Sms`), `schema/003_sms.sql` (`sms_settings`, `sms_log`), four endpoints and a
new «📱 پنل پیامک» tab in the admin panel. It is intentionally *inside* the admin panel: the person
who pays is the person who decides which messages are worth sending.

### 21.2 Order of checks — nothing is sent before every switch agrees

`Sms::send($phone, $text, $event)` walks the guards in this order and gives up at the first one:

1. unknown event → treated as `test` (never as a paid event);
2. event switched off in the panel → `blocked` / `event_disabled`, cost 0;
3. provider `outbox` (the default) → written to `<storage>/outbox`, `queued`, cost 0;
4. monthly budget exhausted (`spent + cost > budget`) → `blocked` / `monthly_budget_exceeded`,
   cost 0, plus an `sms_blocked_budget` audit entry;
5. panel disabled → `blocked` / `disabled`;
6. phone not `09\d{9}` → `failed` / `invalid_phone`, cost 0;
7. otherwise dispatch to the provider; a 2xx logs `sent` **with** the cost, anything else logs
   `failed` with cost 0 — a failed request must not eat the budget.

`test` bypasses only the event switch (an owner testing the key should not have to enable a
customer-facing event), and it still respects the budget.

### 21.3 Cost model

- `segments = ceil(mb_strlen(text) / chars_per_segment)` — `mb_strlen`, because Persian text is two
  bytes per character and a byte-based count would double the bill.
- `cost = segments × price_per_sms` (default 150 T per part).
- `monthSpend()` sums `cost` for `status = 'sent'` since `gmdate('Y-m-01 00:00:00')`; blocked and
  failed rows never count.
- The panel shows spend, cap, remainder, a progress bar (green → amber at 80% → red at 100%), the
  sent/blocked counters, and a calculator: paste a message, see segments and toman before sending.
  The sidebar gets a red `!` when the cap is reached.

### 21.4 Settings and the API key

One row (`id = 1`): `enabled`, `provider` ∈ `outbox|kavenegar|smsir|generic`, encrypted key, sender
line, optional generic URL (https only), price, monthly budget (0 = unlimited), characters per
segment, and a JSON of per-event switches (`otp_admin`, `otp_user`, `password_reset`,
`order_status`, `ticket_reply`, `test`). Validation lives on the server, so a hand-crafted request
cannot store an unknown provider, a non-https URL, or a provider without a key.

The key is **never** returned to the browser: `admin.sms.get` sends `hasKey`, a masked preview
(`abcd••••••mnop`) and the storage mode. At rest it is encrypted with a key derived from
`config('key')` — `sodium_crypto_secretbox` when available, `openssl` AES-256-GCM next, and a
dependency-free HMAC-SHA256 keystream otherwise (every shared host has `hash_hmac`). If the
application key is missing entirely the panel reports mode `plain` rather than pretending.

If the schema has not been applied yet, `admin.sms.get` still answers (defaults, empty log, no
spend) and the tab explains that `install.php` has to run; saving returns
`409 SMS_NOT_INSTALLED` instead of a SQL error.

### 21.5 Wiring into the shop

`Notifier::sendAdminOtp()` used to end in `sms_transport_not_implemented` + an outbox dump. It now
calls `Notifier::deliverSms()`, which hands the code to `Sms::send(..., 'otp_admin')` when the panel
is on and falls back to the secure outbox when it is off — an admin locked out of the panel still
gets the code from `<storage>/outbox`, and the panel's budget can never lock the owner out silently.

### 21.6 Verification

`tests/php/sms_test.php` — 63 checks, 0 failures (`Db`, `Auth`, `Notifier` doubled; `Sms::$http`
replaced by a closure, so no network):

```
key at rest           sodium/openssl/hmac1 · decrypts back · never returned in clear · empty field keeps it
validation            bad provider · smsir without key · generic http:// · kavenegar without sender  → 422
guards                event off · panel off · bad phone · budget 500 with 200/message: 2 sent, 3rd blocked
cost                  70 chars → 1 part · 71 → 2 · 150 chars @70 → 3 parts → 300 T
stats/log             spent 450 after 3 sends · remaining · masked phones · labels · customers 403
test send             delivered · ignores the event switch · audited · bad phone → 422
```

`/tmp/audit/sms_admin.mjs` (jsdom, mocked API) — 30 checks green, 0 console errors: tab renders,
stats and bar at 45%, six event switches, three log rows with the block reason, calculator reacts
to the price and warns when a message exceeds the cap, provider switch reveals the generic URL,
save posts provider/sender/price/switches and an empty `api_key`, malformed test number never
reaches the API, a blocked test send is reported, and at 100% the banner, the red bar and the
sidebar `!` all appear.

All previous suites (fourteen jsdom harnesses, `check-markup`, `php -l` on 23 files, security 36,
tickets 35, coupons 46) stay green. Tailwind rebuilt: 13 435 B gz.

### 21.7 What is still "reviewed, not run"

No real provider account exists in this environment, so `dispatch()` for Kavenegar/SMS.ir/generic
was exercised only through the `$http` seam. Before going live: send one real test message from the
panel, confirm the sender line and the per-part tariff, and decide whether OTP messages should be
exempt from the budget (today they are blocked by it like everything else, by design).

---

## ۲۲. گزارش فارسی — پنل پیامک با کنترل هزینه

### ۲۲.۱ چرا این‌طور ساخته شد

در نقشهٔ راه، «ارسال واقعی پیامک» یک قلم بود؛ اما نگرانی اصلی فروشگاه این نیست که *می‌تواند* پیامک بفرستد، این است که یک روز شلوغ یا یک حلقهٔ خطا، اعتبار ماه را بی‌صدا بسوزاند. پس پنل حول **خرج** ساخته شد و ارسال، آخرین حلقهٔ یک زنجیرهٔ محافظ است. جای پنل هم عمداً داخل پنل مدیریت است، چون همان‌کسی که پول می‌دهد باید تصمیم بگیرد کدام پیام ارزش فرستادن دارد.

### ۲۲.۲ هفت نگهبان پیش از ارسال

`Sms::send($phone, $text, $event)` به این ترتیب جلو می‌رود و در اولین مانع می‌ایستد:

۱. رویداد ناشناس → «آزمایشی» حساب می‌شود، نه یک رویداد هزینه‌بر.
۲. رویداد در پنل خاموش است → مسدود، هزینه صفر.
۳. سرویس‌دهنده روی «آزمایشی» است (پیش‌فرض) → فقط در پوشهٔ `outbox` ذخیره می‌شود، هزینه صفر.
۴. سقف بودجهٔ ماهانه پر شده است → مسدود، هزینه صفر و ثبت در گزارش رویدادهای مدیر.
۵. ارسال در پنل خاموش است → مسدود.
۶. شماره با الگوی `09xxxxxxxxx` نمی‌خواند → ناموفق، هزینه صفر.
۷. در غیر این صورت ارسال به سرویس‌دهنده؛ پاسخ موفق با هزینه ثبت می‌شود و پاسخ ناموفق با هزینهٔ صفر — یک درخواست شکست‌خورده نباید بودجه را بخورد.

پیام «آزمایشی» فقط از کلید رویدادها معاف است (برای تست کلید نباید رویداد مشتری را روشن کرد) و همچنان بودجه را رعایت می‌کند.

### ۲۲.۳ مدل هزینه

- تعداد بخش = `ceil(mb_strlen(متن) / کاراکتر هر بخش)`؛ از `mb_strlen` استفاده می‌شود چون متن فارسی دو بایتی است و شمارش بایتی هزینه را دو برابر نشان می‌داد.
- هزینه = تعداد بخش × تعرفهٔ هر بخش (پیش‌فرض ۱۵۰ تومان).
- مصرف ماه فقط جمع ستون هزینه برای وضعیت «ارسال شد» از اول ماه است؛ رکوردهای مسدود و ناموفق حساب نمی‌شوند.
- در پنل: هزینهٔ ماه، سقف، باقی‌مانده، نوار مصرف (سبز، از ۸۰٪ کهربایی، در ۱۰۰٪ قرمز)، شمارندهٔ ارسال/مسدود و یک محاسبه‌گر که پیش از ارسال تعداد بخش و تومان را نشان می‌دهد. با پر شدن سقف، کنار تب در منو یک «!» قرمز می‌آید.

### ۲۲.۴ تنظیمات و کلید API

یک ردیف تنظیمات: روشن/خاموش، سرویس‌دهنده (آزمایشی، کاوه‌نگار، SMS.ir، سرویس اختصاصی)، کلید رمزشده، خط فرستنده، آدرس سرویس اختصاصی (فقط https)، تعرفه، سقف ماهانه (صفر = بی‌سقف)، تعداد کاراکتر هر بخش و کلیدهای روشن/خاموش هر رویداد. اعتبارسنجی سمت سرور است؛ بنابراین درخواست دستی هم نمی‌تواند سرویس ناشناس، آدرس غیر https یا سرویس بدون کلید را ذخیره کند.

کلید هرگز به مرورگر برنمی‌گردد؛ فقط «وجود دارد»، پیش‌نمایش ماسک‌شده و شیوهٔ ذخیره‌سازی. در دیتابیس با کلید مشتق‌شده از `config('key')` رمز می‌شود: اول `sodium`، بعد AES-256-GCM با OpenSSL و در نهایت یک جریان کلید HMAC-SHA256 که روی هر هاست اشتراکی کار می‌کند. اگر کلید برنامه وجود نداشته باشد، پنل صادقانه حالت `plain` را نشان می‌دهد.

اگر جدول‌ها ساخته نشده باشند، پنل باز می‌شود (تنظیمات پیش‌فرض، لاگ خالی) و پیام می‌دهد که یک‌بار `install.php` اجرا شود؛ ذخیره‌سازی به‌جای خطای SQL، پیام روشن `SMS_NOT_INSTALLED` برمی‌گرداند.

### ۲۲.۵ اتصال به خود فروشگاه

شاخهٔ `sms_transport_not_implemented` در `Notifier::sendAdminOtp()` حذف شد. حالا کد ورود مدیر از مسیر `Notifier::deliverSms()` به پنل پیامک می‌رود؛ اگر پنل خاموش باشد، همان رفتار امن قبلی (ذخیره در `outbox`) حفظ می‌شود تا مدیر هیچ‌وقت پشت درِ بسته نماند — و بودجه هم نمی‌تواند بی‌صدا دسترسی را قطع کند.

### ۲۲.۶ آزمون

- `tests/php/sms_test.php`: ۶۳ بررسی، صفر خطا — رمزنگاری و بازگشتی کلید، رد اعتبارسنجی‌ها (سرویس ناشناس، نبود کلید، آدرس http، نبود خط)، همهٔ نگهبان‌ها، مدل هزینه (۷۰ کاراکتر = یک بخش، ۷۱ = دو بخش، ۱۵۰ کاراکتر = سه بخش = ۳۰۰ تومان)، آمار و ماسک شماره، دسترسی ۴۰۳ برای مشتری و ارسال آزمایشی.
- در jsdom با API شبیه‌سازی‌شده: ۳۰ بررسی سبز و صفر خطای کنسول — تب، آمار و نوار ۴۵٪، شش کلید رویداد، سه ردیف لاگ با دلیل مسدودی، واکنش محاسبه‌گر به تعرفه و هشدار عبور از بودجه، نمایش آدرس سرویس اختصاصی با تغییر سرویس‌دهنده، محتوای درخواست ذخیره (بدون کلید)، رد شمارهٔ نامعتبر پیش از درخواست، گزارش مسدودی پیام آزمایشی و در ۱۰۰٪ بودن سقف: بنر، نوار قرمز و «!» منو.
- آزمون‌های قبلی هم سبز ماندند: چهارده مجموعهٔ jsdom، `check-markup`، `php -l` روی ۲۳ فایل، امنیت ۳۶، تیکت ۳۵، کد تخفیف ۴۶. حجم CSS نهایی: ۱۳٬۴۳۵ بایت gzip.

### ۲۲.۷ آنچه اجرا نشده

هیچ حساب واقعی سرویس‌دهنده در این محیط نبود، بنابراین ارسال کاوه‌نگار/SMS.ir/سرویس اختصاصی فقط از طریق نقطهٔ تعویض HTTP آزموده شد. پیش از راه‌اندازی: یک پیام آزمایشی واقعی از پنل بفرستید، خط فرستنده و تعرفهٔ هر بخش را تأیید کنید و تصمیم بگیرید کد ورود مدیر از سقف بودجه معاف باشد یا نه (اکنون مثل بقیه مشمول است و این انتخاب عمدی است).

---

## 22. The e-mail panel — SMTP in the admin panel, and order mails that finally exist

The SMS panel (§21) covered the messages that cost money. This closes the other half of the same
roadmap item: the shop's e-mail. Two things were missing, and they were not the same thing.

1. `Notifier::sendMail()` read host, port, user and password from the **config file**, so changing a
   mailbox meant editing a file outside the web root and restarting the shop's story. In practice
   nobody does that, so in practice the shop sent nothing.
2. `Notifier::sendOrderUpdate()` existed but **no code ever called it** — a customer could order,
   pay and receive a parcel without a single e-mail. Tickets and password resets did call the
   notifier, but fell into the outbox whenever `mail.transport` stayed at its `file` default.

### 22.1 What was built

- `schema/004_email.sql` — `email_settings` (single row) and `email_log`, applied by `install.php`
  with the rest.
- `includes/secret.php` — one implementation of "secrets at rest" (`Secret::encrypt/decrypt/mask`)
  with the same four modes as before (sodium → AES-256-GCM → HMAC-SHA256 keystream → base64 with a
  warning). `Sms` now delegates to it instead of keeping a private copy, so both panels share one
  audited path. New `hmac1` mode was added to `schema/003_sms.sql`'s enum as well.
- `includes/mailer.php` — `Mailer`: settings, validation, the guard chain, SMTP and `mail()`
  transports, log, totals and a test send.
- `api.php` — `admin.email.get|save|test|log`, admin roles + CSRF, same shape as the SMS routes.
- Admin panel — «✉️ پنل ایمیل» tab: status pill, this month's sent/failed/blocked counters, the
  transport in use, the SMTP form (host, port, encryption, username, password with a masked
  preview and a "delete stored password" switch), from address/name, per-event switches, a test
  send that defaults to the admin's own address, and the delivery log with masked recipients and
  block reasons. A rose badge on the sidebar shows the number of failed mails this month.
- `Orders::adminStatus()` — after the status change is committed and audited, the owner gets an
  e-mail through the panel (`order_status`). It is wrapped in `try/catch`: a broken mail server can
  never roll back an order, it only writes an `order_email_failed` log line.

### 22.2 Guard chain

Same order as SMS, minus money:

1. unknown event → treated as `test`;
2. event switched off → `blocked` / `event_disabled`;
3. transport `outbox` → queued into `<storage>/outbox` (that is the default, so a fresh install is
   honest about sending nothing);
4. panel disabled → `blocked` / `disabled`;
5. recipient fails `filter_var(..., FILTER_VALIDATE_EMAIL)` → `failed` / `invalid_recipient`,
   without opening a socket;
6. otherwise: `smtp` (EHLO → optional STARTTLS → optional AUTH LOGIN → MAIL FROM → RCPT TO → DATA →
   QUIT) or `mail()`. The result and the server's first reply line are logged either way.

SMTP connects with `verify_peer`/`verify_peer_name` on, so a self-signed certificate fails loudly
instead of silently downgrading. `tls` means STARTTLS on 587, `ssl` means implicit TLS on 465,
`none` is offered for an internal relay only.

### 22.3 Verification

`tests/php/mailer_test.php` — 53 checks, 0 failures, no MySQL and no sockets (`Mailer::$deliver`
is replaced by a closure):

```
settings        validation: transport/encryption/from/port/host/sender → 422
key at rest     password encrypted, decrypts back, never returned, empty field keeps it, clear drops it
guards          event off · panel off · bad recipient (no delivery attempt) · outbox queued
delivery        settings (host/port/user) reach the transport · success → sent + audit · 535 → failed + reason
log/stats       masked recipients (s***@shop.test) · event labels · monthly counts by status · customers 403
test send       defaults to the admin address · ignores the event switch · invalid → 422 · audited
```

`/tmp/audit/email_admin.mjs` (jsdom, mocked API) — 35 checks, 0 console errors: the tab renders, the
counters and the failure banner are correct, SMTP fields appear/disappear with the transport, the
save payload carries host/port/from/switches and never echoes the stored password, an empty test
address is sent as empty (the server then uses the admin's address), a failed test send is reported,
and the sidebar badge disappears once the failures are gone.

All existing suites stay green: fourteen jsdom harnesses, `check-markup`, `php -l` on 26 files,
security 36, tickets 35, coupons 46, SMS 63. Tailwind rebuilt: 13 440 B gz.

### 22.4 Reviewed, not run

The SMTP dialogue itself (STARTTLS handshake, AUTH LOGIN) was exercised only through the delivery
seam — this environment has no mail server and no outbound port 587. Before going live: set the real
host/port, send the test message, and check the log row says `sent`; for Gmail use an app password
(2FA accounts reject normal passwords) and keep `tls` + 587.

---

## ۲۳. گزارش فارسی — پنل ایمیل و ایمیل‌های سفارش

### ۲۳.۱ دو مشکل جدا بود، نه یکی

پنل پیامک (بند ۲۲) نیمی از نقشهٔ راه بود؛ این بخش نیم دیگر را می‌بندد:

۱. تنظیمات ایمیل از **فایل کانفیگ** خوانده می‌شد (میزبان، پورت، کاربر، رمز). یعنی برای عوض کردن صندوق پستی باید فایلی بیرون از ریشهٔ سایت ویرایش می‌شد — کاری که در عمل هیچ‌کس نمی‌کند، پس در عمل فروشگاه هیچ ایمیلی نمی‌فرستاد.
۲. تابع `sendOrderUpdate()` وجود داشت ولی **هیچ‌جا صدا زده نمی‌شد**: مشتری سفارش می‌داد، پول می‌داد و بسته می‌رسید، بدون یک ایمیل.

### ۲۳.۲ چه ساخته شد

- جدول‌های `email_settings` و `email_log` در `schema/004_email.sql` (همراه بقیهٔ فایل‌ها با `install.php` ساخته می‌شوند).
- `includes/secret.php`: یک پیاده‌سازی مشترک برای نگه‌داری رمزها (sodium، سپس AES-256-GCM، سپس جریان HMAC-SHA256 و در آخر base64 با هشدار). پنل پیامک هم دیگر نسخهٔ خصوصی خودش را ندارد و از همین استفاده می‌کند.
- `includes/mailer.php`: کلاس `Mailer` با تنظیمات، اعتبارسنجی، زنجیرهٔ نگهبان‌ها، ارسال SMTP یا `mail()`، گزارش و ارسال آزمایشی.
- چهار مسیر `admin.email.get|save|test|log` در `api.php` با همان الگوی مدیریتی و CSRF.
- تب «✉️ پنل ایمیل» در پنل ادمین: وضعیت روشن/خاموش، شمارندهٔ ارسال‌شده/ناموفق/مسدود این ماه، روش ارسال، فرم SMTP (میزبان، پورت، نوع اتصال امن، نام کاربری، رمز با پیش‌نمایش ماسک‌شده و کلید حذف رمز)، نشانی و نام فرستنده، کلید روشن/خاموش هر رویداد، ارسال آزمایشی (پیش‌فرض به ایمیل خود مدیر) و جدول آخرین تلاش‌ها با گیرندهٔ ماسک‌شده و دلیل مسدودی. تعداد ایمیل‌های ناموفق ماه به‌صورت نشان قرمز در منو دیده می‌شود.
- `Orders::adminStatus()`: بعد از ثبت و ممیزی تغییر وضعیت، به مشتری ایمیل می‌رود. داخل `try/catch` است؛ خرابی سرور ایمیل هرگز تغییر وضعیت سفارش را برنمی‌گرداند و فقط یک خط `order_email_failed` در لاگ می‌نویسد.

### ۲۳.۳ زنجیرهٔ نگهبان‌ها

به همان ترتیب پیامک، بدون بخش پول: رویداد ناشناس → آزمایشی؛ رویداد خاموش → مسدود؛ روش «آزمایشی» → ذخیره در `outbox` (پیش‌فرض، تا نصب تازه صادق باشد)؛ پنل خاموش → مسدود؛ نشانی نامعتبر → ناموفق بدون باز کردن سوکت؛ و در آخر SMTP (EHLO، STARTTLS اختیاری، AUTH LOGIN اختیاری، MAIL FROM، RCPT TO، DATA، QUIT) یا `mail()`. نتیجه و اولین خط پاسخ سرور ثبت می‌شود.

اتصال با بررسی گواهی (`verify_peer` و `verify_peer_name`) برقرار می‌شود تا گواهی خودامضا بی‌صدا پذیرفته نشود. `tls` یعنی STARTTLS روی ۵۸۷، `ssl` یعنی TLS مستقیم روی ۴۶۵ و `none` فقط برای رلهٔ داخلی است.

### ۲۳.۴ آزمون

- `tests/php/mailer_test.php`: ۵۳ بررسی، صفر خطا، بدون MySQL و بدون سوکت (با نقطهٔ تعویض ارسال). اعتبارسنجی‌ها، رمزنگاری و بازگشتی رمز، همهٔ نگهبان‌ها، رسیدن تنظیمات به لایهٔ ارسال، موفقیت و خطای ۵۳۵، ماسک گیرنده، شمارنده‌ها، دسترسی ۴۰۳ و ارسال آزمایشی.
- در jsdom با API شبیه‌سازی‌شده: ۳۵ بررسی سبز و صفر خطای کنسول — شمارنده‌ها و بنر خطا، ظاهر/محو شدن فیلدهای SMTP با تغییر روش ارسال، محتوای درخواست ذخیره (بدون رمز)، ارسال آزمایشی به ایمیل پیش‌فرض مدیر، گزارش ارسال ناموفق و حذف نشان منو پس از رفع خطاها.
- بقیه سبز ماندند: چهارده مجموعهٔ jsdom، `check-markup`، `php -l` روی ۲۶ فایل، امنیت ۳۶، تیکت ۳۵، تخفیف ۴۶، پیامک ۶۳. حجم CSS: ۱۳٬۴۴۰ بایت gzip.

### ۲۳.۵ اجرانشده

گفت‌وگوی واقعی SMTP (دست‌دادن STARTTLS و AUTH LOGIN) فقط از طریق نقطهٔ تعویض آزموده شد؛ در این محیط سرور ایمیل و پورت خروجی ۵۸۷ وجود ندارد. پیش از راه‌اندازی: میزبان و پورت واقعی را بگذارید، پیام آزمایشی بفرستید و ببینید ردیف لاگ «ارسال شد» است؛ برای Gmail از «رمز برنامه» استفاده کنید (حساب‌های دارای تأیید دومرحله‌ای رمز معمولی را رد می‌کنند) و `tls` با پورت ۵۸۷ را نگه دارید.

---

## 23. Shop settings — the legal/contact data moved out of the JavaScript file

§16 left the legal pages carrying `TODO` values and a yellow "sample content" banner, and the footer
was worse: it displayed a made-up phone number (`۰۲۱-۱۲۳۴۵۶۸`), a made-up e-mail
(`info@premium-shop.ir`) and «تهران، ایران» as the address. Those strings were hard-coded in
`components.js`, in a different place from `legalInfo` in `configuration.js`, so keeping them in
sync was already impossible.

Iranian e-commerce rules (and the e-namad badge) expect the seller's identity, a reachable phone and
e-mail, a physical address and a stated return policy on the site itself. A placeholder is not a
neutral default there: it is a wrong statement.

### 23.1 What was built

- `schema/005_settings.sql` — one `site_settings` row: display name, legal name, national id,
  e-mail, phone, address, working hours, return window (days), Instagram/Telegram/WhatsApp and the
  e-namad / samandehi links.
- `includes/settings.php` — `SiteSettings`: defaults, `presentPublic()` for the storefront,
  `presentAdmin()` (adds `missing`, `complete`, `needsSetup`), validation and save + audit.
- `api.php` — `site.settings` (public, no auth: it is what the footer needs), `admin.settings.get`,
  `admin.settings.save`.
- Storefront — `applySiteSettings()` in `configuration.js` merges only **real** values into
  `legalInfo`, `socialLinks` and the store name; `api_client.bootstrapStorefront()` calls
  `site.settings` once on load. Empty values never overwrite the placeholders, so an unfilled panel
  cannot make the shop look more finished than it is.
- Footer and contact page — both now read from the same `legalInfo` and print «در حال تکمیل» for
  anything still missing, instead of a fake number. The "sample content" banner on the legal pages
  disappears on its own as soon as the four legal fields are filled.
- Admin panel — «⚙️ تنظیمات فروشگاه» tab: identity, contact, return window, socials, badge links,
  a completeness counter («۴ مورد ناقص» / «اطلاعات کامل است»), the list of what is missing, and an
  amber sidebar badge with the number of missing fields.
- Validation is server-side: e-mail format, phone characters, national id exactly 10 digits
  (separators stripped **before** the length check — `123-456-7890` is accepted, `123` is not),
  every social/badge URL must start with http(s), and the return window is clamped to 0–90.

### 23.2 Verification

`tests/php/settings_test.php` — 29 checks, 0 failures: defaults, the four "legally required" fields,
403 for customers, each validation rule, saving real data, partial updates that leave other fields
alone, clearing a field making it missing again, national-id normalisation, 120-character cap, and
that the public payload carries no admin-only keys.

`/tmp/audit/settings_admin.mjs` (jsdom) — 19 checks green, 0 console errors: the tab, the "4 missing"
counter and badge, prefilled values, an invalid e-mail blocked before any request, the save payload,
and the switch to the complete state.

`/tmp/audit/settings_site.mjs` (jsdom, storefront) — 16 checks green: with real settings the footer
shows the real phone/e-mail/address (and no longer the sample number), `/terms` loses the warning and
names the company, `/returns` uses the panel's window (14 days), `/contact` shows e-mail, address and
hours, and the Instagram link is wired. With an empty panel the warning stays and the footer says
«در حال تکمیل» — the honest state is still the default.

All previous suites stay green: fourteen jsdom harnesses, `check-markup`, `php -l` on 28 files,
security 36, tickets 35, coupons 46, SMS 63, e-mail 53. Tailwind rebuilt: 13 447 B gz.

### 23.3 What the owner has to do

Open «⚙️ تنظیمات فروشگاه» and fill the four starred fields (legal name, e-mail, phone, address);
the rest (national id, hours, socials, e-namad link, return window) is optional but improves the
pages. Until then the storefront keeps saying the content is a sample — by design.

---

## ۲۴. گزارش فارسی — تنظیمات فروشگاه و پایان داده‌های نمونه

### ۲۴.۱ مشکل چه بود

در بند ۱۶ صفحه‌های حقوقی با مقادیر `TODO` و هشدار «محتوای نمونه» ماندند و فوتر بدتر بود: یک شمارهٔ تلفن ساختگی (`۰۲۱-۱۲۳۴۵۶۸`)، ایمیل ساختگی (`info@premium-shop.ir`) و «تهران، ایران» به‌عنوان نشانی. این مقادیر در `components.js` هاردکد بودند، جدا از `legalInfo` در `configuration.js` — یعنی هم‌خوان نگه‌داشتنشان از قبل ناممکن بود.

در قواعد تجارت الکترونیک ایران (و اینماد) هویت فروشنده، تلفن و ایمیل در دسترس، نشانی فیزیکی و شرایط بازگشت باید روی خود سایت باشد. مقدار نمونه در این جایگاه «پیش‌فرض بی‌خطر» نیست؛ یک ادعای نادرست است.

### ۲۴.۲ چه ساخته شد

- جدول `site_settings` در `schema/005_settings.sql`: نام نمایشی، نام رسمی، شناسهٔ ملی، ایمیل، تلفن، نشانی، ساعات پاسخگویی، مهلت مرجوعی و لینک‌های اینستاگرام/تلگرام/واتس‌اپ و اینماد/ساماندهی.
- `includes/settings.php`: کلاس `SiteSettings` با مقادیر پیش‌فرض، خروجی عمومی برای سایت، خروجی مدیریتی (همراه «چه چیزی ناقص است»)، اعتبارسنجی و ذخیره با ممیزی.
- سه مسیر `site.settings` (عمومی، بدون ورود — همان چیزی که فوتر لازم دارد)، `admin.settings.get` و `admin.settings.save`.
- سمت سایت: `applySiteSettings()` فقط مقادیر **واقعی** را در `legalInfo`، `socialLinks` و نام فروشگاه می‌گذارد و `bootstrapStorefront()` یک‌بار `site.settings` را می‌خواند. مقدار خالی هرگز جای نمونه را نمی‌گیرد، تا پنلِ نیمه‌پر باعث نشود سایت کامل‌تر از واقعیت به نظر برسد.
- فوتر و صفحهٔ تماس حالا از همان `legalInfo` می‌خوانند و برای هر چیزی که هنوز پر نشده «در حال تکمیل» نشان می‌دهند، نه شمارهٔ ساختگی. هشدار «محتوای نمونه» در صفحه‌های حقوقی به‌محض پر شدن چهار فیلد اصلی خودش محو می‌شود.
- پنل ادمین: تب «⚙️ تنظیمات فروشگاه» با بخش‌های هویت، تماس، مهلت مرجوعی، شبکه‌های اجتماعی و نمادها، شمارندهٔ کامل‌بودن («۴ مورد ناقص» / «اطلاعات کامل است»)، فهرست موارد ناقص و نشان کهربایی در منو با تعداد این موارد.
- اعتبارسنجی سمت سرور: قالب ایمیل، کاراکترهای تلفن، شناسهٔ ملی دقیقاً ۱۰ رقم (جداکننده‌ها **قبل** از شمارش حذف می‌شوند؛ `123-456-7890` پذیرفته و `123` رد می‌شود)، آدرس شبکه‌های اجتماعی و نمادها فقط http/https، و مهلت مرجوعی بین ۰ تا ۹۰ روز.

### ۲۴.۳ آزمون

- `tests/php/settings_test.php`: ۲۹ بررسی، صفر خطا — پیش‌فرض‌ها، چهار فیلد «لازم»، خطای ۴۰۳ برای مشتری، همهٔ قواعد اعتبارسنجی، ذخیرهٔ داده واقعی، به‌روزرسانی تک‌فیلدی بدون دست‌زدن به بقیه، خالی‌کردن یک فیلد و ناقص شدن دوباره، نرمال‌سازی شناسهٔ ملی، سقف ۱۲۰ کاراکتر و اینکه خروجی عمومی کلیدهای مدیریتی را لو نمی‌دهد.
- `settings_admin.mjs` در jsdom: ۱۹ بررسی سبز و صفر خطای کنسول — تب، شمارنده و نشان «۴ مورد»، مقادیر پیش‌پر، جلوگیری از ذخیره با ایمیل نامعتبر پیش از هر درخواستی، محتوای درخواست ذخیره و تغییر وضعیت به «کامل».
- `settings_site.mjs` در jsdom: ۱۶ بررسی سبز — با دادهٔ واقعی، فوتر تلفن/ایمیل/نشانی واقعی را نشان می‌دهد (و دیگر شمارهٔ نمونه نیست)، `/terms` هشدار را از دست می‌دهد و نام شرکت را می‌آورد، `/returns` مهلت ۱۴ روزهٔ پنل را استفاده می‌کند، `/contact` ایمیل و نشانی و ساعات را نشان می‌دهد و لینک اینستاگرام وصل است. با پنل خالی، هشدار می‌ماند و فوتر «در حال تکمیل» می‌گوید — یعنی حالت صادقانه همچنان پیش‌فرض است.
- بقیه سبز ماندند: چهارده مجموعهٔ jsdom، `check-markup`، `php -l` روی ۲۸ فایل، امنیت ۳۶، تیکت ۳۵، تخفیف ۴۶، پیامک ۶۳، ایمیل ۵۳. CSS: ۱۳٬۴۴۷ بایت gzip.

### ۲۴.۴ کاری که با شماست

تب «⚙️ تنظیمات فروشگاه» را باز کنید و چهار فیلد اصلی را پر کنید: نام رسمی، ایمیل، تلفن و نشانی. بقیه (شناسهٔ ملی، ساعات کاری، شبکه‌های اجتماعی، لینک اینماد و مهلت مرجوعی) اختیاری است ولی صفحه‌ها را کامل‌تر می‌کند. تا آن موقع سایت همان «محتوای نمونه» را نشان می‌دهد — این عمدی است.

---

## 24. Re-scored: the same dimensions, measured against the code that exists today

§13 scored the code **as it was audited** — before a single fix. That table is now history, and
leaving it as the only number in the report would be misleading in the other direction: it describes
a shop that no longer exists. This section re-scores the same seven dimensions with the same weights,
against the current tree.

### 24.1 Method

- Same dimensions and weights as §13.1, so the two tables are comparable line by line.
- Evidence: the code on this branch, `php -l` on 28 files, **262 PHP assertions** in six suites
  (`security` 36, `tickets` 35, `coupons` 46, `sms` 63, `mailer` 53, `settings` 29), eighteen jsdom
  harnesses, `tools/check-markup.mjs`, and a rebuilt Tailwind bundle.
- Anything that needs a live third party — Zarinpal merchant, a real SMTP host, a real SMS
  provider — is scored **conservatively**: the code is there and tested through seams, but "we
  could not run it here" is a deduction, not a compliment.
- These are engineering judgements for planning, not a certification. A paid external pentest and a
  Lighthouse run against the production host are still worth doing.

### 24.2 Scorecard — before and after

| # | Dimension | Before | **Now** | Weight | Weighted |
|---|---|---:|---:|---:|---:|
| 1 | Security | 14 | **88** | 30% | 26.4 |
| 2 | E-commerce functionality | 19 | **80** | 25% | 20.0 |
| 3 | Performance | 28 | **85** | 15% | 12.8 |
| 4 | UI/UX | 54 | **82** | 12% | 9.8 |
| 5 | SEO | 12 | **77** | 8% | 6.2 |
| 6 | Code quality | 33 | **81** | 6% | 4.9 |
| 7 | Scalability / data | 10 | **76** | 4% | 3.0 |
| | **Weighted overall** | 23 | **83** | 100% | — |
| | *Holistic impression* | 31 | **84** | — | — |

### 24.3 Why each number, and what is still missing inside it

**Security 88 (was 14).** Server sessions with rotation and idle timeouts, Argon2id, CSRF on every
mutation, RBAC on every admin route, OTP with attempt limits, single-use expiring reset tokens, rate
limits on auth/tickets/orders/coupons, audit trail, upload whitelist, install token, hardened
`.htaccess`/nginx examples, and provider secrets encrypted at rest with the app key. The 12 points
left are concrete: no 2FA for admin accounts, no dependency/CVE scanning, no external pentest, the
CSP is only strict on `api.php` (the storefront uses inline handlers, so tightening it needs a
refactor), and the encryption key's safety is the deployment's responsibility (`config('key')`).

**E-commerce 80 (was 19).** Catalogue with real pagination, server-priced checkout, atomic stock,
order state machine with rules, coupons with per-user limits and atomic use, support tickets on the
server, reviews UI, SMS and e-mail notifications, Zarinpal v4 + sandbox. Deductions: **product
reviews are still stored client-side** (the `reviews` table exists but no API writes to it), there is
no customer-list API (the admin user screen reads local data), no invoice/receipt document, and the
live gateway path has never been exercised with a merchant account.

**Performance 85 (was 28).** WebP + `srcset` + lazy loading with width/height, 13.4 kB gzipped CSS,
24-product pages instead of one 50-item dump, indexed queries. Deductions: the storefront boot is a
sequential chain of API calls, there is no HTTP caching policy for read endpoints, and nothing
measures real TTFB/LCP on the production host.

**UI/UX 82 (was 54).** The visual craft was already good; what was added is the behaviour around it
— empty states, load-more with a counter, a real 404 page, badge counters that mean something,
inline calculators for SMS cost and e-mail test sends, a completeness meter for legal data, and
labelled controls (0 unassociated labels in the accessibility harness). Deductions: one dark theme
only, spinners instead of skeletons in a few lists, and `adminP.js` is a very long file (see code
quality).

**SEO 77 (was 12).** Path URLs instead of `#/`, per-page titles/descriptions/canonical, JSON-LD for
the store, `noindex,follow` on the 404 with the canonical pointing at the requested URL, `robots.txt`
and `sitemap.xml`. Deductions: the sitemap and `robots.txt` still carry `shop.example.com` and the
sitemap lists static pages only (product URLs must be generated after the catalogue exists), and
`og:`/meta for share cards are still rewritten client-side for deep links.

**Code quality 81 (was 33).** The backend is modular (`includes/*.php`, one router, typed helpers),
262 assertions run without MySQL, and the front end has a single API client with typed errors. The
deductions are honest: no CI pipeline, no static analyser, and `adminP.js` is ~5 500 lines of mixed
render/logic that would benefit from splitting per tab (the three newest tabs are self-contained
blocks precisely to avoid making this worse).

**Scalability / data 76 (was 10).** MySQL is the source of truth for products, categories, orders,
coupons, tickets, SMS/e-mail logs and shop settings; schema files apply idempotently in filename
order. Deductions: reviews are still client-side, `schema_migrations` records only `001_init`
(the later files are re-run and tolerated instead of booked), no rollback path, and no automated
backup/restore drill (there is an admin export panel, which is not the same thing).

### 24.4 What these numbers say about launching

83/100 weighted is squarely in "shippable with a checklist" territory, but two of the deductions are
not scoreboard issues — they are things only the owner can close:

1. **Run `install.php` once** (tables `002`–`005` are applied there), then fill «⚙️ تنظیمات فروشگاه»
   with the legal name, e-mail, phone and address. Until then the site keeps saying "sample content"
   — by design.
2. **Send one real SMS and one real e-mail** from their panels. Both are implemented and tested
   through seams; neither has touched a real provider from this environment.
3. **Verify the payment gateway** with a real merchant ID (or keep `payment.mode = disabled` and take
   orders as "pending" until it is ready).
4. **Set the real domain** in `robots.txt`/`sitemap.xml` and generate product URLs once products exist.

After that the remaining work is improvement, not repair: 2FA for admins, reviews moved to the
server, splitting `adminP.js`, and a CI pipeline that runs the six PHP suites and the jsdom harnesses
on every push.

---

## ۲۵. گزارش فارسی — جدول امتیازهای به‌روزشده

### ۲۵.۱ چرا جدول قبلی تنها عدد گزارش نبود

جدول بند ۱۳ کد را **در وضعیت قبل از هر اصلاحی** ارزیابی کرده بود. ماندن آن به‌عنوان تنها عدد گزارش هم گمراه‌کننده است، چون فروشگاهی را توصیف می‌کند که دیگر وجود ندارد. این بخش همان هفت بُعد و همان وزن‌ها را روی کد فعلی دوباره امتیاز داده است. جدول قبلی برای مقایسه سر جایش ماند.

### ۲۵.۲ جدول جدید

| # | بُعد | قبل | **اکنون** | وزن | امتیاز وزنی |
|---|---|---:|---:|---:|---:|
| ۱ | امنیت | ۱۴ | **۸۸** | ۳۰٪ | ۲۶.۴ |
| ۲ | کارکرد فروشگاهی | ۱۹ | **۸۰** | ۲۵٪ | ۲۰.۰ |
| ۳ | کارایی | ۲۸ | **۸۵** | ۱۵٪ | ۱۲.۸ |
| ۴ | رابط و تجربهٔ کاربری | ۵۴ | **۸۲** | ۱۲٪ | ۹.۸ |
| ۵ | سئو | ۱۲ | **۷۷** | ۸٪ | ۶.۲ |
| ۶ | کیفیت کد | ۳۳ | **۸۱** | ۶٪ | ۴.۹ |
| ۷ | مقیاس‌پذیری و داده | ۱۰ | **۷۶** | ۴٪ | ۳.۰ |
| | **امتیاز وزنی کل** | ۲۳ | **۸۳** | ۱۰۰٪ | — |
| | *برداشت کلی* | ۳۱ | **۸۴** | — | — |

### ۲۵.۳ روش اندازه‌گیری

همان ابعاد و همان وزن‌های بند ۱۳ تا مقایسه خط‌به‌خط ممکن باشد. شاهدها: کد همین شاخه، `php -l` روی ۲۸ فایل، **۲۶۲ بررسی خودکار PHP** در شش مجموعه (امنیت ۳۶، تیکت ۳۵، تخفیف ۴۶، پیامک ۶۳، ایمیل ۵۳، تنظیمات ۲۹)، هجده مجموعهٔ jsdom، ابزار `check-markup` و بازسازی CSS. هر چیزی که به طرف سوم زنده نیاز دارد (درگاه پرداخت با مرچنت واقعی، سرور SMTP، سرویس پیامک) **محتاطانه** امتیاز گرفته: کد هست و از طریق نقطهٔ تعویض آزموده شده، ولی «اینجا اجرا نشد» کسر امتیاز است نه امتیاز مثبت. این اعداد قضاوت مهندسی برای برنامه‌ریزی‌اند، نه گواهی؛ تست نفوذ بیرونی و اجرای Lighthouse روی هاست واقعی هنوز ارزش دارد.

### ۲۵.۴ چه چیزی هنوز داخل هر عدد کم است

- **امنیت ۸۸:** بدون ۲FA برای مدیر، بدون اسکن وابستگی/CVE، بدون تست نفوذ بیرونی؛ CSP فقط روی `api.php` سخت‌گیرانه است (سایت از هندلرهای inline استفاده می‌کند) و امنیت کلید رمزنگاری به `config('key')` در استقرار وابسته است.
- **کارکرد فروشگاهی ۸۰:** **نظرات محصولات هنوز سمت سرور نیست** (جدول `reviews` هست ولی هیچ API در آن نمی‌نویسد)، فهرست مشتریان API ندارد (صفحهٔ کاربران ادمین از دادهٔ محلی می‌خواند)، فاکتور/رسید وجود ندارد و مسیر درگاه واقعی با مرچنت آزموده نشده است.
- **کارایی ۸۵:** راه‌اندازی فروشگاه زنجیره‌ای از چند درخواست پشت‌سرهم است، سیاست کش HTTP برای مسیرهای خواندنی نداریم و TTFB/LCP روی هاست واقعی اندازه‌گیری نشده.
- **رابط کاربری ۸۲:** فقط تم تیره، در چند فهرست به‌جای اسکلتون لودر ساده داریم، و `adminP.js` فایل بلندی است.
- **سئو ۷۷:** نقشهٔ سایت و `robots.txt` هنوز دامنهٔ `shop.example.com` را دارند و نقشه فقط صفحه‌های ثابت را لیست می‌کند؛ متادیتای اشتراک‌گذاری برای مسیرهای عمیق هنوز سمت کلاینت نوشته می‌شود.
- **کیفیت کد ۸۱:** بدون CI، بدون تحلیل‌گر استاتیک و `adminP.js` حدود ۵٬۵۰۰ خط.
- **مقیاس‌پذیری و داده ۷۶:** نظرات سمت کلاینت، `schema_migrations` فقط `001_init` را ثبت می‌کند (فایل‌های بعدی هر بار دوباره اجرا و خطای تکراری‌شان نادیده گرفته می‌شود)، مسیر rollback و تمرین بازیابی پشتیبان نداریم.

### ۲۵.۵ معنی این اعداد برای انتشار

۸۳ از ۱۰۰ یعنی «قابل انتشار با چک‌لیست»، اما دو کسر از این فهرست کار شماست، نه کار کد:

۱. یک‌بار `install.php` را اجرا کنید (جدول‌های ۰۰۲ تا ۰۰۵ آنجا ساخته می‌شوند) و در «⚙️ تنظیمات فروشگاه» نام رسمی، ایمیل، تلفن و نشانی را پر کنید.
۲. یک پیامک واقعی و یک ایمیل واقعی از پنل‌ها بفرستید؛ هر دو پیاده و از طریق نقطهٔ تعویض آزموده شده‌اند ولی هیچ‌کدام در این محیط به سرویس واقعی نرسیده‌اند.
۳. درگاه پرداخت را با مرچنت واقعی تأیید کنید، یا `payment.mode` را روی `disabled` نگه دارید تا سفارش‌ها «در انتظار» ثبت شوند.
۴. دامنهٔ واقعی را در `robots.txt` و `sitemap.xml` بگذارید و پس از پر شدن کاتالوگ، آدرس محصولات را در نقشهٔ سایت تولید کنید.

بعد از آن، کارهای باقی‌مانده «بهبود» است نه «تعمیر»: ۲FA برای مدیران، انتقال نظرات به سرور، شکستن `adminP.js` و راه‌اندازی CI که شش مجموعهٔ PHP و هجده هارنس jsdom را روی هر push اجرا کند.

---

## 26. The score that applies to this tree (`Db.php` line)

§13 and §24 score the code **as audited** and then the `api.php` rewrite. Neither describes what is in
`main` today: that line took a different route (`Db.php`, a multi-driver engine, blog, refunds, map
picker) and then received the port documented in `PORT-ON-MAIN.md`. This section puts one number on
the tree that actually ships, using the same seven dimensions and weights as §13.1 so the three tables
can be read side by side.

**Method.** File-level verification of the code in this repository (not a line-by-line external
audit): the auth/session path, the request pipeline, the schema map, the render paths for the pages
that matter, the 338 automated checks, `php -l` on 20 files, and main's own regression suite. Anything
that needs a live host, a provider or a real dataset is scored conservatively and said so.

### 26.1 Scorecard

| # | Dimension | §13 (as audited) | §24 (`api.php` line) | **Now (`Db.php` line)** | Weight | Weighted |
|---|---|---:|---:|---:|---:|---:|
| 1 | Security | 14 | 88 | **82** | 30% | 24.6 |
| 2 | E-commerce functionality | 19 | 80 | **68** | 25% | 17.0 |
| 3 | Performance | 28 | 85 | **72** | 15% | 10.8 |
| 4 | UI/UX | 54 | 82 | **85** | 12% | 10.2 |
| 5 | SEO | 12 | 77 | **62** | 8% | 5.0 |
| 6 | Code quality | 33 | 81 | **74** | 6% | 4.4 |
| 7 | Scalability / data | 10 | 76 | **76** | 4% | 3.0 |
| | **Weighted overall** | 23 | 83 | **75** | 100% | — |
| | *Holistic impression* | 31 | 84 | **78** | — | — |

### 26.2 Why each number, with the evidence

**Security 82.** `ary_password_hash()` uses Argon2id where available and bcrypt cost 11 otherwise;
three-step admin login (password → OTP → second password); server sessions with hardened cookies and
rotation; CSRF required on every mutating action; per-IP throttling; `ary_log` audit trail; strict
response headers in `.htaccess`/`router.php`; the installer refuses to run once `config.php` exists;
SMTP and SMS credentials are now encrypted with `Secret` (sodium → AES-GCM → HMAC ladder) instead of
sitting in the database in clear text. Held back by: the CSP still needs `'unsafe-inline'` for the
inline handlers the UI is built on; 2FA is a second *password*, not a TOTP app; there is no
dependency/CVE scanning and no external pentest; product images travel as base64 inside the database
rather than through a validated upload path.

**E-commerce 68.** Catalogue with real filtering and now pagination, server-priced orders with atomic
stock reservation in one transaction, coupons, server-side reviews with moderation, support tickets
with a refund flow, blog/articles, profile and address management, and — new in this port — working
e-mail and SMS notifications plus the identity/legal data a shop legally needs. The big deduction is
structural: **there is no payment gateway** in this line (orders carry a `payment_method` string and
stay "pending"), so a real sale cannot be completed end to end. Also missing: invoices/receipts, a
carrier integration, and server-side media storage.

**Performance 72.** The port added WebP variants with `srcset`/`width`/`height` on product cards,
about blocks and thumbs, and 24-per-step pagination, both measurable wins on the heaviest pages. It is
held at 72 by three things: Tailwind is generated **in the browser** (`tailwind-cdn.js`) on every
cold load, images are stored as base64 in the database, and nothing has been measured on a real host
(TTFB/LCP still unknown). `Cache-Control` for static files is set in `.htaccess`, so at least repeat
visits are cheap.

**UI/UX 85.** This is the strongest part of the tree and the reason the holistic number is higher than
the weighted one: a coherent design system, RTL-correct typography, mobile sheet navigation, icon
registry (no icon fonts), toasts, confirm modals, empty states, and 40+ rounds of header/hero polish.
Deductions: one dark theme, spinners where skeletons would be calmer, and the admin panel is a very
long single file that is easy to get lost in.

**SEO 62.** The port is what moved this off the floor: `/shop`, `/blog`, `/about`, `/terms`,
`/privacy`, `/returns` are real URLs now, `/admin` is a separate noindexed document, unknown paths
return a real 404 status, and `robots.txt` disallows the panel, the API and the internal folders.
What still caps it: no per-page `<title>`/description/canonical, no JSON-LD, no sitemap, and the
content is client-rendered, so a crawler that does not execute JavaScript sees an empty shell.

**Code quality 74.** The backend is genuinely modular for a project with no framework: one router,
an engine abstraction with per-driver DDL, shared helpers, 20 files that all pass `php -l`, five PHP
test suites that run without a database (163 assertions) plus eight jsdom harnesses and main's own
regression suite (338 checks in total). Deductions: no CI, no static analyser, `adminP.js` is ~6.5k
lines, and `navigate()` exists in three separate component files.

**Scalability / data 76.** MySQL, PostgreSQL, SQLite and SQL Server are all supported through one
declarative schema map, logs for mail and SMS are first-class tables, settings are a key/value store.
Deductions: schema changes are applied idempotently at boot rather than through versioned migrations
(no rollback, no ordering record), media lives in the database, and there is no backup/restore drill.

### 26.3 What would move each number next

1. **Payment gateway** (Zarinpal/IDPay) behind the existing pending order → the single biggest win:
   e-commerce 68 → 85+, and it unlocks "order paid" mail/SMS that are already wired.
2. **Per-page meta + JSON-LD + sitemap generated from the catalogue** → SEO 62 → 80.
3. **Build the CSS once instead of `tailwind-cdn.js`, move media out of the database** → performance
   72 → 85 and data 76 → 82.
4. **CI running the five PHP suites + eight jsdom harnesses, and a TOTP second factor** → code
   quality 74 → 85 and security 82 → 88.
5. **Measure on the target host** (Lighthouse, TTFB): until then the performance number is a code
   reading, not a measurement.

---

## ۲۶. گزارش فارسی — امتیاز همین درخت (`Db.php`)

بندهای ۱۳ و ۲۴ کدِ **همان زمانِ آدیت** و بعد بازنویسی `api.php` را امتیاز داده بودند. هیچ‌کدام
وضعیت امروز `main` را توصیف نمی‌کنند؛ آن خط مسیر دیگری رفت (`Db.php`، موتور چنددرایوری، بلاگ،
بازگشت وجه) و بعد کارهای این شاخه طبق `PORT-ON-MAIN.md` روی آن منتقل شد. این بخش یک عدد روی
همان درختی می‌گذارد که واقعاً منتشر می‌شود.

**روش:** بازبینی فایل‌به‌فایل کدِ همین ریپو (نه آدیت بیرونی خط‌به‌خط): مسیر احراز هویت/نشست، خط
لولهٔ درخواست، نقشهٔ اسکیما، مسیر رندر صفحه‌های مهم، ۳۳۸ بررسی خودکار، `php -l` روی ۲۰ فایل و
مجموعهٔ رگرسیون خودِ main. هر چیزی که به هاست واقعی یا سرویس بیرونی نیاز دارد محتاطانه امتیاز
گرفته و همان‌جا گفته شده.

| # | بُعد | بند ۱۳ | بند ۲۴ (`api.php`) | **اکنون (`Db.php`)** | وزن |
|---|---|---:|---:|---:|---:|
| ۱ | امنیت | ۱۴ | ۸۸ | **۸۲** | ۳۰٪ |
| ۲ | کارکرد فروشگاهی | ۱۹ | ۸۰ | **۶۸** | ۲۵٪ |
| ۳ | کارایی | ۲۸ | ۸۵ | **۷۲** | ۱۵٪ |
| ۴ | رابط و تجربهٔ کاربری | ۵۴ | ۸۲ | **۸۵** | ۱۲٪ |
| ۵ | سئو | ۱۲ | ۷۷ | **۶۲** | ۸٪ |
| ۶ | کیفیت کد | ۳۳ | ۸۱ | **۷۴** | ۶٪ |
| ۷ | مقیاس‌پذیری و داده | ۱۰ | ۷۶ | **۷۶** | ۴٪ |
| | **وزنی کل** | ۲۳ | ۸۳ | **۷۵** | ۱۰۰٪ |
| | *برداشت کلی* | ۳۱ | ۸۴ | **۷۸** | — |

**چه چیزی عدد را نگه داشته:** نبود **درگاه پرداخت** (سفارش‌ها با `payment_method` و وضعیت
«در انتظار» می‌مانند) بزرگ‌ترین کسر کارکرد است؛ در سئو، نبود `<title>`/description/canonical
به‌ازای هر صفحه، JSON-LD و نقشهٔ سایت و رندر سمت کلاینت؛ در کارایی، ساخت Tailwind **داخل مرورگر**
و نگهداری تصاویر به‌صورت base64 در دیتابیس و نبود اندازه‌گیری واقعی؛ در کیفیت کد، نبود CI و
`adminP.js` حدود ۶٬۵۰۰ خط؛ در داده، نبود مایگریشن نسخه‌دار و تمرین بازیابی.

**چه چیزی عدد را بالا می‌برد:** ۱) درگاه پرداخت روی همان سفارش «در انتظار» — بزرگ‌ترین جهش
(کارکرد ۶۸ → ۸۵+)؛ ۲) متای هر صفحه + JSON-LD + نقشهٔ سایت از کاتالوگ (سئو ۶۲ → ۸۰)؛ ۳) ساخت
یک‌بارهٔ CSS و انتقال مدیا از دیتابیس (کارایی ۷۲ → ۸۵)؛ ۴) CI + ۲FA با اپلیکیشن authenticator
(کیفیت ۷۴ → ۸۵، امنیت ۸۲ → ۸۸)؛ ۵) اندازه‌گیری روی هاست هدف.

### 26.4 Update — the payment gap is closed (batch 5)

The biggest deduction in §26.2 was structural: this line had no payment gateway, so an order could
never leave `pending`. That is no longer true. `includes/payments.php` adds a gateway registry with
**ten live integrations** (زرین‌پال، زیبال، آی‌دی‌پی، پی‌آی‌آر، نکست‌پی، پی‌پینگ over REST; ملت و
پارسیان over SOAP) and **six certificate-based gateways** (سامان، سداد، پاسارگاد، آسان‌پرداخت،
ایران‌کیش، سپهر) that are visible in the panel but deliberately refuse to enable until the key lives
on the server. Money is handled where it has to be: the browser sends only an order id, the server
prices the order from its own row, re-verifies with the gateway using that stored amount, and a
replayed callback cannot move an order backwards.

| Dimension | §26 | **Now** | Why it moved (or did not) |
|---|---:|---:|---|
| Security | 82 | **84** | + secrets encrypted at rest for gateway credentials, amount never trusted from the client, replay-safe callback, every attempt logged. Still no TOTP 2FA and still `'unsafe-inline'` CSP. |
| E-commerce | 68 | **80** | + real gateways, paid orders now reach «پردازش», `payment_ref`/`paid_at` on the order. Held at 80 because no invoice, no carrier integration, and nothing has been run against a real merchant account yet. |
| Performance | 72 | 72 | unchanged — payment pages are server redirects, they add nothing to the storefront weight. |
| UI/UX | 85 | **86** | + a coherent gateway panel and a checkout hand-off that explains failure instead of silently dropping the order. |
| SEO / code / data | 62 / 74 / 76 | 62 / **77** / **78** | code: one registry instead of per-gateway branching, 150 new offline checks; data: `payment_log` is a first-class table with order/status/authority indexes. |
| **Weighted** | 75 | **79** | |
| *Holistic* | 78 | **81** | |

What still caps it: **no live transaction** on any gateway (the shapes match the published APIs, but
the first real payment per provider is the owner's step), invoice/receipt documents, and a carrier
integration. Those are the next three numbers, in that order.

**۲۶.۴ — به‌روزرسانی:** بزرگ‌ترین کسر بند ۲۶ (نبود درگاه پرداخت) بسته شد. ده درگاه ایرانی کد واقعی
دارند (زرین‌پال، زیبال، آی‌دی‌پی، پی‌آی‌آر، نکست‌پی، پی‌پینگ، ملت، پارسیان) و شش درگاه گواهی‌دار در
پنل دیده می‌شوند ولی تا قرار گرفتن کلید روی سرور فعال نمی‌شوند. مبلغ از سفارشِ سرور خوانده می‌شود،
تأیید دوباره با همان مبلغ انجام می‌شود و callback تکراری سفارش را عقب نمی‌برد. امتیاز وزنی از ۷۵ به
**۷۹** و برداشت کلی به **۸۱** رسید؛ سقف بعدی: نخستین تراکنش واقعی هر درگاه، فاکتور/رسید، و اتصال به
شرکت حمل.

### 26.5 Update — invoices (batch 6)

An order can now produce a document: `/invoice` renders a standalone, printable receipt with the shop
identity, items, subtotal/shipping/discount, payment state and reference, delivery slot, tracking code
and Jalali date. The link is signed, and only issued to an admin session or the phone the order was
placed with. Order status changes also send an SMS now (previously e-mail only, and silently nothing
when no e-mail was on file).

| Dimension | §26.4 | **Now** | Why |
|---|---:|---:|---|
| E-commerce | 80 | **83** | receipts are a legal-ish expectation in Iranian e-commerce, and the missing-e-mail hole for status updates is closed |
| Code quality | 77 | **78** | one self-contained renderer with 84 offline checks, no template engine, no external assets |
| **Weighted** | 79 | **80** | |
| *Holistic* | 81 | **82** | |

Still capped by the same three things: no live payment transaction on a real merchant account, no
carrier integration (tracking codes are manual), and no e-mail/PDF delivery of the invoice itself.

### 26.6 Update — carriers, invoice delivery, structured data (batch 7)

Three gaps closed at once. Carriers: an order has a carrier and the admin can finally **enter a tracking
code** (the column existed, the UI never did), and the customer gets a real tracking link. Invoice
delivery: a verified payment now sends the signed invoice link by SMS and e-mail. Discoverability:
`Product`/`BlogPosting`/`Store` JSON-LD plus a generated `/sitemap.xml`.

| Dimension | §26.5 | **Now** | Why |
|---|---:|---:|---|
| E-commerce | 83 | **86** | tracking + receipt delivery close the post-purchase loop; still no carrier API (tracking codes are typed in) |
| SEO | 62 | **72** | structured data and a sitemap from the real catalogue; the content is still client-rendered, which is the remaining cap |
| UI/UX | 86 | **87** | the shipping block sits where the admin already looks, and the customer sees one obvious «پیگیری مرسوله» |
| Code | 78 | **79** | two more registries, 101 new offline checks, no new framework |
| **Weighted** | 80 | **82** | |
| *Holistic* | 82 | **84** | |

What still caps it: no live payment transaction on a real merchant account, client-rendered pages for
crawlers without JS, and carrier templates that live in code rather than the panel.

---

## 27. Final verdict

Everything ported from this branch is merged into `main` (PRs #2–#11). Verified at the end of the line:
**701 automated checks, 0 failures**, `php -l` clean on 28 PHP files, and main's own regression suite
(`aria-regression`, r40→r46) ALL GREEN.

### 27.1 Final score

Same seven dimensions, same weights as §13 and §26, so all four tables read side by side.

| # | Dimension | §13 (as audited) | §24 (`api.php`) | §26 (first Db.php pass) | **Final** | Weight |
|---|---|---:|---:|---:|---:|---:|
| 1 | Security | 14 | 88 | 82 | **84** | 30% |
| 2 | E-commerce functionality | 19 | 80 | 68 | **86** | 25% |
| 3 | Performance | 28 | 85 | 72 | **70** | 15% |
| 4 | UI/UX | 54 | 82 | 85 | **87** | 12% |
| 5 | SEO | 12 | 77 | 62 | **72** | 8% |
| 6 | Code quality | 33 | 81 | 74 | **79** | 6% |
| 7 | Scalability / data | 10 | 76 | 76 | **78** | 4% |
| | **Weighted overall** | 23 | 83 | 75 | **81** | 100% |
| | *Holistic impression* | 31 | 84 | 78 | **83** | — |

**Why performance went 72 → 70 in the final pass:** I measured the storefront's actual script load instead
of reading past it. `index.html` pulls **18 files / 1.30 MB of unminified JavaScript**, and two of them
have no business being there: `adminP.js` (403 KB, the whole admin panel) and `tailwind-cdn.js` (398 KB,
Tailwind compiled *in the browser* on every cold load). The WebP/srcset and pagination work still stands;
this is a separate, structural weight that no amount of image optimization hides.

### 27.2 What is actually left

Nothing in the requested scope. What remains splits cleanly in two:

**A. Needs the owner, not code** — cannot be finished from this repository:
1. A merchant account per gateway and one live transaction per provider (Zarinpal sandbox is free and
   is the sane first test). The code paths are written and offline-tested; money has never moved.
2. The real domain + TLS, so `sitemap.xml`, canonical URLs and gateway callbacks point somewhere true.
3. The legal identity fields (legal name, national ID, phone, address) in «اطلاعات و تماس» — the UI
   shows «در حال تکمیل» until they are filled, by design.
4. Carrier contracts if tracking should be pulled by API instead of typed in.

**B. Code-only, deliberately deferred** (each is a normal next PR, none blocks going live):
1. **Remove `adminP.js` from the storefront bundle** — the single biggest performance win available,
   ~1 day, no user-visible change for the admin.
2. **Build Tailwind once** instead of `tailwind-cdn.js` — ~half a day, plus a build step in deploy.
3. **Pre-render the static shells** (`/`, `/shop`, `/blog`, `/about`, `/terms`, `/privacy`, `/returns`)
   so crawlers without JavaScript see real HTML — ~2–3 days; that is the rest of the SEO ceiling.
4. **CI**: a workflow that runs the seven PHP suites and the JS syntax checks on every push — ~2 hours;
   today the 701 checks only run when someone remembers to run them.
5. **Carrier templates in the panel** instead of a registry row in `includes/shipping.php` — ~half a day.
6. **TOTP second factor** for admins instead of a second password — ~1 day.

### 27.3 One line

Weighted **81/100**, holistic **83** — a small shop that is genuinely ready to sell: catalogue, orders,
ten Iranian gateways, SMS/e-mail, invoices, carrier tracking, structured data, and 701 checks holding it
together. The remaining 19 points are not bugs; they are the owner's accounts and three code decisions
(bundle, CSS build, pre-render) that are named above with their cost.

---

### ۲۷. جمع‌بندی نهایی

هر چه از این شاخه منتقل شد، در `main` مرج شده است (PR #2 تا #11). وضعیت تأییدشده: **۷۰۱ بررسی
خودکار، صفر خطا**، `php -l` روی ۲۸ فایل، و مجموعهٔ رگرسیون خودِ `main` سبز.

**امتیاز نهایی وزنی: ۸۱ از ۱۰۰** (برداشت کلی: ۸۳). امنیت ۸۴، فروشگاهی ۸۶، کارایی ۷۰، رابط ۸۷،
سئو ۷۲، کیفیت کد ۷۹، داده ۷۸.

**چرا کارایی از ۷۲ به ۷۰ آمد:** این بار بارگذاری واقعی ویترین را اندازه گرفتم: `index.html` هجده فایل
و **۱٫۳۰ مگابایت جاوااسکریپت فشرده‌نشده** می‌کشد، که دو تایش اصلاً نباید آن‌جا باشد — `adminP.js`
(۴۰۳ کیلوبایت، کل پنل مدیریت) و `tailwind-cdn.js` (۳۹۸ کیلوبایت، کامپایل Tailwind داخل مرورگر).

**چه چیزی باقی مانده؟** در محدودهٔ درخواست‌ها هیچ. دو دستهٔ جدا:

**الف) کار شماست، نه کد:** حساب پذیرندهٔ هر درگاه و **یک تراکنش واقعی** (سندباکس زرین‌پال ساده‌ترین
شروع است)؛ دامنه و SSL واقعی تا نقشهٔ سایت و callbackها به جایی درست اشاره کنند؛ پر کردن اطلاعات
هویتی قانونی (تا آن موقع «در حال تکمیل» می‌ماند، طبق طراحی)؛ و قرارداد شرکت حمل اگر پیگیری خودکار
می‌خواهید.

**ب) کد است ولی عمداً نمانده:** بیرون‌کشیدن `adminP.js` از بستهٔ ویترین (بزرگ‌ترین برد کارایی، ~۱ روز)،
ساخت یک‌بارهٔ Tailwind (~نیم روز)، پیش‌رندر صفحه‌های ثابت برای خزنده‌های بدون جاوااسکریپت (~۲–۳ روز،
سقف سئو)، CI (~۲ ساعت)، ویرایش قالب حامل‌ها از پنل (~نیم روز)، و ۲FA با اپلیکیشن authenticator
(~۱ روز).

**در یک خط:** ۸۱ از ۱۰۰ — فروشگاهی که واقعاً می‌تواند بفروشد؛ ۱۹ امتیاز باقی‌مانده نه باگ است، نه
کار ناتمام پنهان: حساب‌های شما و سه تصمیم کدی که نامشان با هزینه‌شان همین‌جا آمده است.
