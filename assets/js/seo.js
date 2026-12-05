// ═══════════════════════════════════════════════════════════════
// SEO (seo.js)
// File: assets/js/seo.js
//
// آدرس‌ها حالا واقعی‌اند (`/shop`، `/blog`، …)، ولی یک آدرس واقعی وقتی
// فایده دارد که عنوان، توضیح و canonical هم همراه صفحه عوض شوند. این فایل
// همان کار را بعد از هر رندر انجام می‌دهد:
//   • document.title و meta description
//   • link rel=canonical (بدون query، تا `?utm=…` صفحهٔ تکراری نسازد)
//   • og:title / og:description / og:url / og:type / og:site_name
//   • twitter:card
// نام فروشگاه از هویت تنظیم‌شده در پنل می‌آید؛ تا وقتی پر نشده، همان
// نام پیش‌فرض پیکربندی استفاده می‌شود — هیچ داده‌ای حدس زده نمی‌شود.
// ═══════════════════════════════════════════════════════════════

window.AryaSeo = (function () {
  'use strict';

  var DEFAULT_SITE = 'فروشگاه آریا';
  var MAX_DESC = 160;

  // عنوان و توضیح پایهٔ هر صفحه. product/article بعداً از داده پر می‌شوند.
  var PAGES = {
    home:     { title: '', desc: 'فروشگاه اینترنتی آریا — خرید آنلاین با ارسال سریع، پرداخت امن و امکان مرجوعی.' },
    shop:     { title: 'فروشگاه', desc: 'همهٔ محصولات فروشگاه آریا با فیلتر دسته‌بندی و جستجوی سریع.' },
    product:  { title: 'محصول', desc: 'مشخصات، قیمت و نظرات این محصول در فروشگاه آریا.' },
    cart:     { title: 'سبد خرید', desc: 'سبد خرید شما در فروشگاه آریا.' },
    checkout: { title: 'تکمیل خرید', desc: 'ثبت اطلاعات ارسال و نهایی کردن سفارش.' },
    login:    { title: 'ورود و ثبت‌نام', desc: 'ورود یا ثبت‌نام با شمارهٔ موبایل و کد یک‌بارمصرف.' },
    profile:  { title: 'حساب کاربری', desc: 'سفارش‌ها، نشانی‌ها و تنظیمات حساب شما.' },
    blog:     { title: 'بلاگ', desc: 'مقاله‌ها و راهنمای خرید از تیم فروشگاه آریا.' },
    article:  { title: 'مقاله', desc: 'مقالهٔ منتشرشده در بلاگ فروشگاه آریا.' },
    about:    { title: 'دربارهٔ ما', desc: 'دربارهٔ فروشگاه آریا، شرایط خرید و راه‌های ارتباطی.' },
    terms:    { title: 'قوانین و مقررات', desc: 'شرایط استفاده و قوانین خرید از فروشگاه آریا.' },
    privacy:  { title: 'حریم خصوصی', desc: 'نحوهٔ نگهداری و استفاده از اطلاعات شما در فروشگاه آریا.' },
    returns:  { title: 'شرایط مرجوعی', desc: 'شرایط و مراحل بازگرداندن کالا در فروشگاه آریا.' },
    admin:    { title: 'پنل مدیریت', desc: '', noindex: true }
  };

  function clean(v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function truncate(s, n) {
    s = clean(s);
    if (s.length <= n) return s;
    var cut = s.slice(0, n - 1);
    var sp = cut.lastIndexOf(' ');
    if (sp > n * 0.6) cut = cut.slice(0, sp);
    return cut.replace(/[،,.\s]+$/, '') + '…';
  }

  function siteName() {
    try {
      if (window.AryaSiteInfo && typeof AryaSiteInfo.get === 'function') {
        var n = AryaSiteInfo.get('store_name');
        if (n) return n;
      }
    } catch (e) {}
    try { if (window.config && config.store_name) return String(config.store_name); } catch (e) {}
    return DEFAULT_SITE;
  }

  function priceOf(product) {
    try {
      if (window.formatPrice && product && product.price !== undefined) return formatPrice(product.price);
    } catch (e) {}
    var n = product && product.price !== undefined ? Number(product.price) : NaN;
    return Number.isFinite(n) ? n.toLocaleString('fa-IR') + ' تومان' : '';
  }

  /** عنوان/توضیح/نوع صفحهٔ فعلی بر اساس وضعیت. */
  function describe(state) {
    state = state || {};
    var page = String(state.page || 'home');
    var base = PAGES[page] || PAGES.home;
    var site = siteName();
    var out = { page: page, title: base.title, desc: base.desc, type: 'website', noindex: !!base.noindex, image: '' };

    if (page === 'product') {
      var p = state.selectedProduct;
      if (p) {
        var name = clean(p.name || p.title) || 'محصول';
        var price = priceOf(p);
        out.title = name;
        out.desc = truncate((clean(p.description) || ('خرید ' + name + ' از ' + site + '.')) + (price ? ' قیمت: ' + price : ''), MAX_DESC);
        out.type = 'product';
        out.image = firstImage(p);
      }
    } else if (page === 'article') {
      var post = findPost(state);
      if (post) {
        out.title = clean(post.title) || 'مقاله';
        out.desc = truncate(clean(post.excerpt) || clean(post.body) || base.desc, MAX_DESC);
        out.type = 'article';
        out.image = firstImage(post);
      }
    }

    out.image = absoluteImage(out.image);
    out.fullTitle = out.title ? out.title + ' | ' + site : site;
    return out;
  }

  function findPost(state) {
    var id = state && state.blogActiveId;
    var list = [];
    try { if (typeof aryBlogPosts === 'function') list = aryBlogPosts() || []; } catch (e) {}
    if (!list.length) return null;
    if (id !== undefined && id !== null && id !== '') {
      for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    }
    return list[0];
  }

  function firstImage(obj) {
    if (!obj) return '';
    if (typeof obj.cover === 'string' && obj.cover) return obj.cover;
    if (typeof obj.image === 'string' && obj.image) return obj.image;
    try {
      var media = typeof obj.media === 'string' ? JSON.parse(obj.media) : obj.media;
      if (Array.isArray(media)) {
        for (var i = 0; i < media.length; i++) {
          if (media[i] && media[i].type !== 'embed' && media[i].url) return media[i].url;
        }
      }
    } catch (e) {}
    return '';
  }

  function canonicalPath() {
    var base = '';
    try { base = typeof aryBasePath === 'function' ? aryBasePath() : (window.ARYA_BASE_PATH || ''); } catch (e) { base = ''; }
    base = String(base || '').replace(/\/+$/, '');
    var path;
    try { path = location.pathname || '/'; } catch (e) { path = '/'; }
    // index.html معادل ریشه است
    path = path.replace(/\/index\.html$/, '/');
    // نصب در زیرپوشه: اگر مسیر از قبل با پایه شروع می‌شود، دوباره پیشوند نگیر
    if (base && (path === base || path.indexOf(base + '/') === 0)) return path || '/';
    return base + path;
  }

  function origin() {
    try { return location.origin && location.origin !== 'null' ? location.origin : (location.protocol + '//' + location.host); } catch (e) { return ''; }
  }

  // ── ابزارهای DOM ───────────────────────────────────────────
  function setMeta(attr, key, value) {
    var el = null;
    try { el = document.head.querySelector('meta[' + attr + '="' + key + '"]'); } catch (e) {}
    if (!value) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  }

  function setLink(rel, href) {
    var el = null;
    try { el = document.head.querySelector('link[rel="' + rel + '"]'); } catch (e) {}
    if (!href) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
    if (!el) {
      el = document.createElement('link');
      el.setAttribute('rel', rel);
      document.head.appendChild(el);
    }
    el.setAttribute('href', href);
  }

  // ── دادهٔ ساخت‌یافته (JSON-LD) ─────────────────────────────
  var LD_ID = 'arya-jsonld';

  function ldSafe(obj) {
    // '<' همیشه escape می‌شود تا محتوای کاربر نتواند تگ بسازد
    return JSON.stringify(obj).replace(/</g, '\\u003c');
  }

  function setJsonLd(obj) {
    var el = document.getElementById(LD_ID);
    if (!obj) { if (el && el.parentNode) el.parentNode.removeChild(el); return null; }
    if (!el) {
      el = document.createElement('script');
      el.type = 'application/ld+json';
      el.id = LD_ID;
      document.head.appendChild(el);
    }
    el.textContent = ldSafe(obj);
    return el;
  }

  function siteUrl(path) {
    return origin() + String(path || canonicalPath());
  }

  /** آدرس مطلق یک فایل داخل سایت، با احترام به زیرپوشهٔ استقرار. */
  function assetUrl(path) {
    var p = String(path || '').replace(/^\/+/, '');
    var base = '';
    try { base = typeof aryBasePath === 'function' ? aryBasePath() : (window.ARYA_BASE_PATH || ''); } catch (e) { base = ''; }
    base = String(base || '').replace(/\/+$/, '');
    return origin() + base + '/' + p;
  }

  /** تصویر داده‌شده را اگر نسبی است، مطلق می‌کند (og:image باید مطلق باشد). */
  function absoluteImage(src) {
    var v = String(src || '').trim();
    if (!v) return '';
    if (/^(https?:|data:)/i.test(v)) return v;
    return assetUrl(v.replace(/^\.?\/+/, ''));
  }

  /** JSON-LD صفحهٔ فعلی: سازمان/فروشگاه، محصول، مقاله. */
  function structured(info, state) {
    state = state || {};
    var site = siteName();
    var url = siteUrl();
    var org = {
      '@type': 'Organization',
      '@id': siteUrl('/') + '#organization',
      name: site,
      url: siteUrl('/')
    };
    try {
      if (window.AryaSiteInfo) {
        var logo = AryaSiteInfo.get('logo') || '';
        if (logo) org.logo = logo;
        var tel = AryaSiteInfo.get('phone') || '';
        if (tel) org.telephone = tel;
        var mail = AryaSiteInfo.get('email') || '';
        if (mail) org.email = mail;
        var addr = AryaSiteInfo.get('address') || '';
        if (addr) org.address = { '@type': 'PostalAddress', streetAddress: addr, addressCountry: 'IR' };
      }
    } catch (e) {}

    if (info.page === 'product' && state.selectedProduct) {
      var p = state.selectedProduct;
      var priceToman = Number(p.price);
      var available = p.stock === undefined || p.stock === null || Number(p.stock) > 0;
      var prod = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: clean(p.name || p.title) || 'محصول',
        sku: String(p.id || ''),
        url: url,
        description: truncate(clean(p.description) || ('خرید ' + (clean(p.name || p.title) || 'محصول') + ' از ' + site), 300)
      };
      if (info.image) prod.image = [info.image];
      if (Number.isFinite(priceToman) && priceToman > 0) {
        prod.offers = {
          '@type': 'Offer',
          priceCurrency: 'IRR',           // ریال؛ مبلغ فروشگاه تومان است
          price: String(Math.round(priceToman * 10)),
          availability: available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          url: url,
          seller: { '@type': 'Organization', name: site }
        };
      }
      return [prod, org];
    }

    if (info.page === 'article') {
      var post = findPost(state);
      if (post) {
        var art = {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: clean(post.title) || 'مقاله',
          url: url,
          mainEntityOfPage: { '@type': 'WebPage', '@id': url }
        };
        if (post.excerpt) art.description = truncate(clean(post.excerpt), 300);
        if (info.image) art.image = [info.image];
        if (post.created_at) art.datePublished = String(post.created_at);
        if (post.updated_at) art.dateModified = String(post.updated_at);
        if (post.author) art.author = { '@type': 'Person', name: clean(post.author) || site };
        else art.author = { '@type': 'Organization', name: site };
        art.publisher = { '@type': 'Organization', name: site };
        return [art, org];
      }
    }

    if (info.page === 'admin') return null;

    // فروشگاه/صفحه‌های عمومی: سازمان + وب‌سایت
    var website = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: site,
      url: siteUrl('/'),
      inLanguage: 'fa-IR'
    };
    if (info.page === 'home') {
      var store = {
        '@context': 'https://schema.org',
        '@type': 'Store',
        name: site,
        url: siteUrl('/'),
        image: assetUrl('assets/img/logo/Arya-White.png')
      };
      try {
        if (window.AryaSiteInfo) {
          var t2 = AryaSiteInfo.get('phone'); if (t2) store.telephone = t2;
          var a2 = AryaSiteInfo.get('address'); if (a2) store.address = { '@type': 'PostalAddress', streetAddress: a2, addressCountry: 'IR' };
        }
      } catch (e) {}
      return [store, website, org];
    }
    return [website, org];
  }

  /** اعمال متادیتای صفحهٔ فعلی روی head. */
  function apply(state) {
    state = state || (typeof window.state === 'object' ? window.state : {});
    var info = describe(state);
    var url = origin() + canonicalPath();
    var site = siteName();

    try { document.title = info.fullTitle; } catch (e) {}

    setMeta('name', 'description', info.desc);
    setMeta('name', 'robots', info.noindex ? 'noindex, nofollow' : 'index, follow');

    setLink('canonical', url);

    setMeta('property', 'og:site_name', site);
    setMeta('property', 'og:type', info.type);
    setMeta('property', 'og:locale', 'fa_IR');
    setMeta('property', 'og:title', info.fullTitle);
    setMeta('property', 'og:description', info.desc);
    setMeta('property', 'og:url', url);
    if (info.image) setMeta('property', 'og:image', info.image);
    else setMeta('property', 'og:image', '');

    try {
      var ld = structured(info, state);
      setJsonLd(ld && ld.length ? (ld.length === 1 ? ld[0] : { '@context': 'https://schema.org', '@graph': ld.map(function (x) { delete x['@context']; return x; }) }) : null);
    } catch (e) {}

    setMeta('name', 'twitter:card', info.image ? 'summary_large_image' : 'summary');
    setMeta('name', 'twitter:title', info.fullTitle);
    setMeta('name', 'twitter:description', info.desc);

    return info;
  }

  return { apply: apply, describe: describe, catalog: PAGES };
})();
