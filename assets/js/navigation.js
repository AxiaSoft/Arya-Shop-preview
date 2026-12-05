// ═══════════════════════════════════════════════════════════════
// NAVIGATION + مسیریابی مرورگر (آدرس واقعی به‌جای #/ با پشتیبانی عقب‌رو)
// File: assets/js/navigation.js
//
// این فایل هم در index.html و هم در admin.html بارگذاری می‌شود.
// تشخیص اینکه در کدام صفحه هستیم از روی location.pathname انجام
// می‌شود (نه از روی وجود عناصر DOM)، چون این کد پیش از پردازش کامل
// <body> اجرا می‌شود.
//
// ── آدرس‌ها ──────────────────────────────────────────────────
// ویترین:  /shop  /cart  /checkout  /login  /profile  /blog
//          /article  /about  /terms  /privacy  /returns  /product
// پنل:     admin.html#/admin/<tab>   (فایل جدا، ایندکس نمی‌شود)
//
// آدرس‌های قدیمی `#/shop` هم خوانده می‌شوند تا لینک‌های پیش از این
// تغییر و بوکمارک‌های کاربران نشکنند؛ ولی آدرس تازه‌ای که نوشته می‌شود
// همیشه مسیر واقعی است.
//
// اگر سایت در زیرپوشه سرو می‌شود، پیش از این فایل مقدار
// `window.ARYA_BASE_PATH = '/shop-name'` را بگذارید.
// ═══════════════════════════════════════════════════════════════

function _isAdminHtmlPage() {
  try { return /admin\.html(?:$|[?#])/i.test(location.pathname); }
  catch (e) { return false; }
}

/** مسیر پایه (برای استقرار در زیرپوشه) — خالی یعنی ریشهٔ دامنه. */
function aryBasePath() {
  return String(window.ARYA_BASE_PATH || '').replace(/\/+$/, '');
}

/** بخش اول مسیر واقعی، با حذف base و index.html: '/shop/x' → 'shop'. */
function aryPathSegment() {
  try {
    var p = String(location.pathname || '/');
    var base = aryBasePath();
    if (base && p.indexOf(base) === 0) p = p.slice(base.length);
    p = p.replace(/^\/+/, '').replace(/index\.html?$/i, '').replace(/\/+$/, '');
    return (p.split('/')[0] || '').toLowerCase();
  } catch (e) { return ''; }
}

/** صفحهٔ جاری از روی آدرس: هش قدیمی اول، بعد مسیر واقعی. */
function aryRouteFromLocation() {
  if (_isAdminHtmlPage()) {
    var raw = String(location.hash || '').replace(/^#\/?/, '');
    var parts = raw.split('/').filter(Boolean);
    if (parts[0] === 'admin') return { admin: true, tab: parts[1] || 'dashboard' };
    return { admin: true, tab: 'dashboard' };
  }
  var h = String(location.hash || '').replace(/^#\/?/, '');
  if (h) return { page: (h.split('/')[0] || 'home').toLowerCase() };
  return { page: aryPathSegment() || 'home' };
}

/** آدرسی که باید در نوار مرورگر نوشته شود. */
function computeCanonicalUrl() {
  try {
    if (typeof state === 'undefined') return null;
    var base = aryBasePath();

    if (_isAdminHtmlPage()) {
      // پنل فایل جداست؛ فقط بعد از ورود، مسیرش را هم‌گام کن
      if (!state.isAdmin) return null;
      return '#/admin/' + (state.adminTab || 'dashboard');
    }

    var page = String(state.page || 'home').toLowerCase();
    return (base || '') + '/' + (page === 'home' ? '' : page);
  } catch (e) { return null; }
}

// نام قدیمی، برای سازگاری با فراخوانی‌های موجود
function computeCanonicalHash() { return computeCanonicalUrl(); }

/** بعد از هر رندر، آدرس را با وضعیت هم‌گام می‌کند (بدون حلقه). */
function syncHistoryWithState() {
  var target = computeCanonicalUrl();
  if (!target) return;
  try {
    var currentPath = _isAdminHtmlPage() ? (location.pathname + location.search + location.hash) : String(location.pathname || '/');
    var wanted = _isAdminHtmlPage() ? (location.pathname + location.search + target) : target;
    if (currentPath !== wanted) {
      history.pushState({ __appNav: true, url: target }, '', wanted);
    }
  } catch (e) {}
}

/** دکمهٔ بازگشت/جلو یا ورود مستقیم با آدرس: وضعیت را از آدرس می‌سازد. */
function applyUrlToState() {
  try {
    if (typeof state === 'undefined') return;
    var route = aryRouteFromLocation();

    if (route.admin) {
      if (!_isAdminHtmlPage()) return;
      if (state.adminTab !== route.tab) {
        state.adminTab = route.tab;
        if (typeof render === 'function') render();
      }
      return;
    }

    var page = route.page;
    if (page && page !== state.page) {
      state.prevPage = state.page;
      state.page = page;
      if (typeof render === 'function') render();
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
    }
  } catch (e) {}
}

// نام قدیمی، برای سازگاری
function applyHashToState() { applyUrlToState(); }

// ───────── goTo مشترک بین سایت اصلی و پنل مدیریت ─────────
function resetProductFilters() {
  state.productFilter = { category: '', search: '', sort: 'newest', minPrice: '', maxPrice: '', brand: '', color: '', size: '' };
  try { if (window.AppState) AppState.set({ productFilter: state.productFilter }); } catch (e) {}
}
window.resetProductFilters = resetProductFilters;

function goTo(page, data = null) {
  var _prev = state.page;
  state.prevPage = state.page;
  state.page = page;
  // ترک صفحهٔ فروشگاه/محصول ⇒ پاک‌سازی فیلترها
  if (_prev === 'shop' && page !== 'shop') resetProductFilters();
  if (_prev === 'product' && page !== 'product') resetProductFilters();
  state.mobileMenuOpen = false;

  if (data && page === 'product') {
    state.selectedProduct = data;
  }

  // آدرس پیش از رندر نوشته می‌شود تا canonical و og:url همان لحظه درست باشند
  try { syncHistoryWithState(); } catch (e) { setTimeout(syncHistoryWithState, 0); }
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// اعمال فوری مسیر پیش از اولین رندر واقعی.
// در «ورود اول» فقط لینک‌های عمیق خوانده می‌شوند؛ مسیرهای عمومی مثل /shop که
// از نشست پیشین مانده‌اند نادیده گرفته می‌شوند تا سایت با صفحهٔ هوم باز شود.
try {
  var _p0 = aryPathSegment();
  var _h0 = String(location.hash || '').replace(/^#\/?/, '');
  var _deep = /^(product|article|blog|admin)(\/|$)/.test(_h0) ||
              /^(product|article|blog)(\/|$)/.test(_p0);
  if (_deep) applyUrlToState();
  else if (state.page !== 'home') { state.page = 'home'; }
} catch (e) { applyUrlToState(); }

window.addEventListener('popstate', applyUrlToState);
window.addEventListener('hashchange', applyUrlToState); // لینک‌های قدیمی #/

window.goTo = goTo;
window.syncHistoryWithState = syncHistoryWithState;
window.applyUrlToState = applyUrlToState;
window.applyHashToState = applyHashToState;
window.computeCanonicalUrl = computeCanonicalUrl;
window.aryPathSegment = aryPathSegment;
