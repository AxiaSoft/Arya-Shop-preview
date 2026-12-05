// ═══════════════════════════════════════════════════════════════
// NAVIGATION + مسیریابی مرورگر (پشتیبانی از دکمه بازگشت/جلو)
// File: assets/js/navigation.js
//
// این فایل هم در index.html و هم در admin.html بارگذاری می‌شود.
//
// مسیرهای فروشگاه واقعی هستند (مثل /product/kafsh-varzeshi) و با
// history.pushState نوشته می‌شوند؛ لینک‌های قدیمی هش‌دار
// (index.html#/shop) هم خوانده و به مسیر تمیز تبدیل می‌شوند.
// پنل مدیریت همان هش را نگه می‌دارد چون فایل جداگانه‌ای است.
// ═══════════════════════════════════════════════════════════════

// مسیرهایی که ریشهٔ برنامه را مشخص می‌کنند (برای نصب در زیرپوشه)
const APP_ROUTE_SEGMENTS = ['shop', 'product', 'cart', 'checkout', 'profile', 'login', 'reset',
  'terms', 'privacy', 'returns', 'about', 'contact'];

// ریشهٔ برنامه از روی <base> محاسبه می‌شود (که اسکریپت index.html آن را
// بر اساس مسیر فعلی می‌سازد). برای /sub/product/x مقدار /sub/ است.
function appBasePath() {
  try {
    const base = new URL(document.baseURI).pathname;
    return base.endsWith('/') ? base : base + '/';
  } catch (e) {
    return '/';
  }
}

// مسیر صفحه → آدرس واقعی
const PAGE_PATHS = {
  home: '/',
  shop: '/shop',
  cart: '/cart',
  checkout: '/checkout',
  profile: '/profile',
  login: '/login',
  terms: '/terms',
  privacy: '/privacy',
  returns: '/returns',
  about: '/about',
  contact: '/contact'
};

function _isAdminHtmlPage() {
  try { return /admin\.html(?:$|[?#])/i.test(location.pathname); }
  catch (e) { return false; }
}

function productSlug(product) {
  if (!product) return '';
  const raw = product.slug || product.id || '';
  return String(raw);
}

function productPath(product) {
  const slug = productSlug(product);
  return slug ? '/product/' + encodeURIComponent(slug) : '/shop';
}

// آدرس واقعی برای وضعیت فعلی برنامه
function computeCanonicalPath() {
  try {
    if (typeof state === 'undefined') return null;

    if (_isAdminHtmlPage()) {
      const tab = state.adminTab || 'dashboard';
      return 'admin.html#/admin/' + tab;
    }

    const page = state.page || 'home';
    if (page === 'product') {
      const product = state.selectedProduct
        || (state.products || []).find(p => String(p.id) === String(state.selectedProductId));
      return productPath(product);
    }
    if (page === 'reset') {
      return '/reset/' + encodeURIComponent(state.resetToken || '');
    }
    const known = PAGE_PATHS[page];
    if (known) return known;
    // notfound: keep whatever the user typed so a refresh does not "fix" it to /
    return location.pathname.replace(appBasePath().replace(/\/$/, ''), '') || '/';
  } catch (e) {
    return null;
  }
}

// بعد از هر رندر واقعی صدا زده می‌شود تا آدرس نوار مرورگر با وضعیت
// فعلی برنامه هماهنگ شود. از history.pushState استفاده می‌شود
// (نه location.hash) تا رویداد popstate دوباره تریگر نشود.
function syncHistoryWithState() {
  const target = computeCanonicalPath();
  if (!target) return;
  try {
    if (_isAdminHtmlPage()) {
      const next = location.pathname + '#' + (target.split('#')[1] || '/admin/dashboard');
      if (location.pathname + location.hash !== next) {
        history.pushState({ __appNav: true, path: target }, '', next);
      }
      return;
    }

    const next = appBasePath().replace(/\/$/, '') + target;
    if (location.pathname !== next) {
      history.pushState({ __appNav: true, path: target }, '', next);
    }
  } catch (e) {}
}

// مسیر فعلی مرورگر → { page, slug, token }
function parseLocation() {
  const base = appBasePath();
  let path = location.pathname || '/';
  if (base !== '/' && path.startsWith(base)) {
    path = '/' + path.slice(base.length);
  }
  path = path.replace(/\/index\.html$/i, '/').replace(/\/{2,}/g, '/');

  // سازگاری با لینک‌های قدیمی: #/shop ، #/product/...
  const hashRoute = (location.hash || '').replace(/^#\/?/, '');
  if (hashRoute && (path === '/' || path === '')) {
    path = '/' + hashRoute;
  }

  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return { page: 'home', slug: '', token: '' };

  const head = parts[0].toLowerCase();
  if (head === 'reset') return { page: 'reset', slug: '', token: decodeURIComponent(parts[1] || '') };
  if (head === 'product') return { page: 'product', slug: decodeURIComponent(parts[1] || ''), token: '' };
  if (['shop', 'cart', 'checkout', 'profile', 'login', 'terms', 'privacy', 'returns', 'about', 'contact'].includes(head)) {
    return { page: head, slug: '', token: '' };
  }
  // A real URL that matches nothing is a 404, not the home page.
  return { page: 'notfound', slug: '', token: '' };
}

// اگر محصول این مسیر در حافظه نبود، از سرور گرفته می‌شود (deep link)
function resolveProductFromLocation(slug, attempt) {
  if (!slug) return;
  const n = attempt || 0;
  const local = (state.products || []).find(p => String(p.slug || '') === slug || String(p.id) === slug);
  if (local) {
    if (String(state.selectedProductId || '') !== String(local.id)) {
      state.selectedProduct = local;
      state.selectedProductId = local.id;
      if (typeof render === 'function') render();
    }
    return;
  }
  if (state.selectedProduct && (String(state.selectedProduct.slug || '') === slug || String(state.selectedProduct.id) === slug)) {
    return;
  }
  if (typeof API === 'undefined' || !API.catalog || typeof API.catalog.product !== 'function') return;
  if (n > 1) return; // یک تلاش برای شبکه کافی است

  API.catalog.product(slug)
    .then(function (data) {
      const product = data && data.product;
      if (!product) return;
      state.selectedProduct = product;
      state.selectedProductId = product.id;
      if (typeof render === 'function') render();
    })
    .catch(function () {});
}

// وضعیت برنامه را از روی آدرس فعلی بازسازی می‌کند (popstate/back/forward)
function applyLocationToState() {
  try {
    if (typeof state === 'undefined') return;

    if (_isAdminHtmlPage()) {
      const raw = (location.hash || '').replace(/^#\/?/, '');
      const parts = raw.split('/').filter(Boolean);
      if (parts[0] === 'admin' && state.isAdmin) {
        const tab = parts[1] || 'dashboard';
        if (state.adminTab !== tab) {
          state.adminTab = tab;
          if (typeof render === 'function') render();
        }
      }
      return;
    }

    const route = parseLocation();
    let changed = false;

    if (route.page === 'reset') {
      state.authTab = 'reset';
      state.resetToken = route.token;
      changed = state.page !== 'login';
      if (changed) { state.prevPage = state.page; state.page = 'login'; }
    } else if (route.page === 'product') {
      state.pendingProductSlug = route.slug;
      changed = state.page !== 'product';
      if (changed) { state.prevPage = state.page; state.page = 'product'; }
      resolveProductFromLocation(route.slug, 0);
    } else if (route.page !== state.page) {
      state.prevPage = state.page;
      state.page = route.page;
      changed = true;
    }

    if (changed && typeof render === 'function') {
      render();
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
    }
  } catch (e) {}
}

// ───────── goTo مشترک بین سایت اصلی و پنل مدیریت ─────────
function goTo(page, data = null) {
  state.prevPage = state.page;
  state.page = page;
  state.mobileMenuOpen = false;

  if (data && page === 'product') {
    state.selectedProduct = data;
    state.selectedProductId = data.id || state.selectedProductId;
  }

  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  // هماهنگ‌سازی آدرس با تاخیر کوتاه، بعد از اینکه رندر واقعی انجام شد
  // (doRender در functions.js نیز syncHistoryWithState را صدا می‌زند)
  setTimeout(syncHistoryWithState, 0);
}

// اعمال فوری مسیر پیش از اولین رندر واقعی
applyLocationToState();

// لینک‌های قدیمی #/shop را یک‌بار به مسیر تمیز تبدیل می‌کند
(function migrateLegacyHash() {
  try {
    if (_isAdminHtmlPage()) return;
    const hashRoute = (location.hash || '').replace(/^#\/?/, '');
    if (!hashRoute) return;
    const route = parseLocation();
    const target = route.page === 'product'
      ? '/product/' + encodeURIComponent(route.slug)
      : (route.page === 'reset' ? '/reset/' + encodeURIComponent(route.token) : (PAGE_PATHS[route.page] || '/'));
    const next = appBasePath().replace(/\/$/, '') + target;
    if (next !== location.pathname) {
      history.replaceState({ __appNav: true }, '', next);
    }
  } catch (e) {}
})();

window.addEventListener('popstate', applyLocationToState);
window.addEventListener('hashchange', applyLocationToState);

window.goTo = goTo;
window.syncHistoryWithState = syncHistoryWithState;
window.applyLocationToState = applyLocationToState;
// نام قدیمی برای سازگاری با کدهای دیگر
window.applyHashToState = applyLocationToState;
window.productPath = productPath;
