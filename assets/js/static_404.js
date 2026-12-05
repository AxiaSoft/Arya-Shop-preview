// ═══════════════════════════════════════════════════════════════
// بازگردانی مسیرهای اپ روی هاست‌های استاتیک (static_404.js)
// File: assets/js/static_404.js
//
// روی GitHub Pages (و هر هاست استاتیک دیگر) هیچ rewrite‌ای وجود ندارد:
// رفرش روی آدرسی مثل /Arya-Shop-preview/shop به 404.html می‌رسد، چون
// فایلی با آن نام نیست. این فایل همان ۴۰۴ را به «ورود دوباره به اپ»
// تبدیل می‌کند: مسیر را می‌شناسد و کاربر را با هش به index.html همان
// زیرپوشه برمی‌گرداند (مثلاً /Arya-Shop-preview/index.html#/shop).
//
// منطق به‌صورت تابع خالص (resolve) جدا شده تا در تست‌های Node هم
// بدون مرورگر قابل بررسی باشد.
// ═══════════════════════════════════════════════════════════════
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.AryaStatic404 = api;
  try {
    // فقط وقتی به‌عنوان اسکریپت صفحه بارگذاری شده باشد، خودش ریدایرکت می‌کند.
    if (root && root.document && root.document.currentScript && root.location) {
      var target = api.resolve(root.location.pathname);
      if (target) root.location.replace(target);
    }
  } catch (e) {}
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  // مسیرهایی که اپ می‌شناسد و در حالت عادی فایلی با این نام وجود ندارد.
  var PAGES = {
    shop: 1, cart: 1, checkout: 1, login: 1, profile: 1,
    blog: 1, about: 1, terms: 1, privacy: 1, returns: 1
  };

  // مسیرهایی که نام صفحه‌شان با روت اپ یکی نیست.
  var ALIAS = { product: 'shop', article: 'blog', admin: 'admin' };

  /**
   * مسیر درخواستی را به آدرس ورود دوباره به اپ تبدیل می‌کند.
   * @param {string} pathname مسیر واقعی درخواست، مثل «/Arya-Shop-preview/shop»
   * @returns {string|null} آدرس مقصد، یا null اگر مسیر روت اپ نباشد.
   */
  function resolve(pathname) {
    var parts = String(pathname || '/').split('/').filter(function (s) { return !!s; });
    var at = -1;
    for (var i = 0; i < parts.length; i++) {
      var seg = String(parts[i] || '').toLowerCase();
      if (PAGES[seg] || ALIAS[seg]) { at = i; break; }
    }
    if (at < 0) return null;

    // ریشهٔ استقرار = هر چیزی که پیش از بخش روت آمده (مثلاً /Arya-Shop-preview)
    var base = '/' + parts.slice(0, at).join('/');
    if (base === '/') base = '';

    var seg0 = String(parts[at] || '').toLowerCase();
    if (seg0 === 'admin') {
      return base + '/admin.html';
    }

    var page = ALIAS[seg0] || seg0;
    var id = parts[at + 1] || '';
    if ((seg0 === 'article' || seg0 === 'blog') && id) {
      // /article/<id> یا /blog/<id> → مقالهٔ مشخص
      return base + '/index.html#/article/' + encodeURIComponent(id);
    }
    return base + '/index.html#/' + page;
  }

  return { resolve: resolve, PAGES: PAGES };
});
