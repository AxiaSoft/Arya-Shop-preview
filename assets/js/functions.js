// ═══════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS (نسخه به‌روز شده)
// File: assets/js/utility functions.js
// ═══════════════════════════════════════════════════════════════

const utils = {
  // Numbers
  formatNumberFa: (n = 0) => new Intl.NumberFormat('fa-IR').format(n || 0),

  // Price
  formatPrice: (price) => {
    const p = Number.isFinite(price) ? price : 0;
    return `${new Intl.NumberFormat('fa-IR').format(p)} تومان`;
  },
  formatPriceShort: (price) => {
    const p = Number.isFinite(price) ? price : 0;
    if (p >= 1_000_000) return `${utils.formatNumberFa(Math.floor(p / 1_000_000))} میلیون`;
    if (p >= 1_000) return `${utils.formatNumberFa(Math.floor(p / 1_000))} هزار`;
    return utils.formatNumberFa(p);
  },

  // Date & time
  formatDate: (dateStr) => {
    if (!dateStr) return '-';
    try {
      return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' })
        .format(new Date(dateStr));
    } catch { return '-'; }
  },
  formatDateTime: (dateStr) => {
    if (!dateStr) return '-';
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(new Date(dateStr));
    } catch { return '-'; }
  },
  formatTime: (dateStr) => {
    if (!dateStr) return '';
    try {
      return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' })
        .format(new Date(dateStr));
    } catch { return ''; }
  },

  // ── Output encoding (SEC-12) ──────────────────────────────────────────
  // Every dynamic string that is interpolated into innerHTML must pass through
  // one of these two helpers: escapeHtml for plain text, sanitizeHtml for the
  // admin-authored rich text (product description / article).
  escapeHtml: (value) => {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  },

  sanitizeHtml: (html) => {
    const raw = String(html || '');
    if (!raw) return '';
    try {
      const doc = new DOMParser().parseFromString('<div id="arya-root">' + raw + '</div>', 'text/html');
      const root = doc.getElementById('arya-root');
      if (!root) return '';

      const ALLOWED = new Set([
        'A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'P', 'BR', 'HR', 'SPAN', 'DIV',
        'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE',
        'CODE', 'PRE', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH',
        'IMG', 'FIGURE', 'FIGCAPTION', 'VIDEO', 'SOURCE'
      ]);
      const SAFE_URL = /^(https?:|mailto:|tel:|\/|\.|#|data:image\/(png|jpe?g|gif|webp|avif);)/i;

      const clean = (node) => {
        Array.from(node.children).forEach((el) => {
          if (!ALLOWED.has(el.tagName)) {
            el.replaceWith.apply(el, Array.from(el.childNodes));
            return;
          }
          Array.from(el.attributes).forEach((attr) => {
            const name = attr.name.toLowerCase();
            if (name.startsWith('on') || name === 'srcdoc' || name === 'style' || name === 'formaction') {
              el.removeAttribute(attr.name);
              return;
            }
            if ((name === 'href' || name === 'src' || name === 'poster') && !SAFE_URL.test(attr.value.trim())) {
              el.removeAttribute(attr.name);
            }
          });
          if (el.tagName === 'A') {
            el.setAttribute('rel', 'noopener noreferrer');
          }
          clean(el);
        });
      };

      clean(root);
      return root.innerHTML;
    } catch (e) {
      // Fail closed: show the text, not the markup.
      return String(raw).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[ch]));
    }
  },

  // ── Images ────────────────────────────────────────────────────────────
  // Emits a <picture> with a WebP source set and a raster fallback, plus the
  // intrinsic size and lazy loading. `picture { display: contents }` keeps the
  // existing layout rules working on the inner <img>.
  responsiveImage: (opts) => {
    const o = opts || {};
    const alt = utils.escapeHtml(o.alt || '');
    const className = o.className || '';
    const loading = o.loading || 'lazy';
    const fetchPriority = o.priority ? ' fetchpriority="high"' : '';
    const dims = (o.width ? ` width="${o.width}"` : '') + (o.height ? ` height="${o.height}"` : '');
    const sizes = o.sizes ? ` sizes="${o.sizes}"` : '';
    const img = `<img src="${utils.escapeHtml(o.fallback || '')}" alt="${alt}" class="${className}"${dims} loading="${loading}" decoding="async"${fetchPriority}>`;

    if (!o.webp || !o.webp.length) return img;
    return `<picture class="contents"><source type="image/webp" srcset="${o.webp.join(', ')}"${sizes}>${img}</picture>`;
  },

  // Plain <img> with sane defaults (dimensions + lazy loading + async decode).
  imgTag: (opts) => {
    const o = opts || {};
    const dims = (o.width ? ` width="${o.width}"` : '') + (o.height ? ` height="${o.height}"` : '');
    return `<img src="${utils.escapeHtml(o.src || '')}" alt="${utils.escapeHtml(o.alt || '')}"` +
      (o.className ? ` class="${o.className}"` : '') + dims +
      ` loading="${o.loading || 'lazy'}" decoding="async">`;
  },

  // IDs & tokens
  generateId: () => Date.now().toString(36) + Math.random().toString(36).substring(2, 10),

  // Phone (Iran)
  normalizePhone: (phone = '') => phone.replace(/\D/g, '').replace(/^(\+?98|0098)/, '0'),
  isValidPhone: (phone) => /^09[0-9]{9}$/.test(utils.normalizePhone(phone)),

  // Order status info
  getStatusInfo: (status) => {
    const statuses = {
      pending: { label: 'در انتظار تایید', badge: 'badge-pending', icon: '⏳' },
      processing: { label: 'در حال پردازش', badge: 'badge-processing', icon: '⚙️' },
      shipped: { label: 'ارسال شده', badge: 'badge-shipped', icon: '🚚' },
      delivered: { label: 'تحویل داده شده', badge: 'badge-delivered', icon: '✅' }
    };
    return statuses[status] || statuses.pending;
  },

  // Discount
  calculateDiscount: (original, current) => {
    const o = Number(original);
    const c = Number(current);
    if (!Number.isFinite(o) || o <= 0) return 0;
    if (!Number.isFinite(c) || c <= 0) return 0;
    if (c >= o) return 0;
    return Math.round(((o - c) / o) * 100);
  },

  // Totals (cart/order)
  calculateTotals: (items = [], shipping = 0) => {
    const subtotal = items.reduce((sum, it) => sum + (Number(it.price) * Number(it.qty || 1)), 0);
    const total = subtotal + (Number(shipping) || 0);
    return { subtotal, shipping: Number(shipping) || 0, total };
  },

  // Stars
  renderStars: (rating = 0, size = 'text-sm') => {
    const r = Math.max(0, Math.min(5, Number(rating) || 0));
    const full = Math.floor(r);
    const half = r - full >= 0.5;
    let html = '';
    for (let i = 0; i < 5; i++) {
      if (i < full) html += `<span class="star ${size}">★</span>`;
      else if (i === full && half) html += `<span class="star-half ${size}">⯨</span>`;
      else html += `<span class="star-empty ${size}">☆</span>`;
    }
    return html;
  },

  // Async & timing
  debounce: (func, wait) => {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  },
  throttle: (func, wait) => {
    let last = 0, timer;
    return function (...args) {
      const now = Date.now();
      const remaining = wait - (now - last);
      if (remaining <= 0) {
        clearTimeout(timer);
        last = now;
        func.apply(this, args);
      } else if (!timer) {
        timer = setTimeout(() => {
          last = Date.now();
          timer = null;
          func.apply(this, args);
        }, remaining);
      }
    };
  },

  // Storage helpers
  safeJSONParse: (str, fallback = null) => {
    try { return JSON.parse(str); } catch { return fallback; }
  },
  saveLocal: (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  },
  loadLocal: (key, fallback = null) => {
    try { return utils.safeJSONParse(localStorage.getItem(key), fallback); } catch { return fallback; }
  },

  // Strings
  clamp: (val, min, max) => Math.min(max, Math.max(min, val)),
  pluralFa: (n, singular, plural) => (Number(n) === 1 ? singular : plural),
  slugify: (text) => String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^\w\u0600-\u06FF\s-]/g, '')
    .replace(/\s+/g, '-'),

  // Objects
  mergeDeep: (target, source) => {
    if (typeof target !== 'object' || target === null) return source;
    if (typeof source !== 'object' || source === null) return source;
    const out = Array.isArray(target) ? [...target] : { ...target };
    for (const key of Object.keys(source)) {
      const val = source[key];
      out[key] = (typeof val === 'object' && val !== null)
        ? utils.mergeDeep(out[key], val)
        : val;
    }
    return out;
  },

  // Images (avatar/product)
  readImageAsDataUrl: (file) => new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  }),
  validateImageFile: (file, { maxSizeMB = 5, types = ['image/jpeg', 'image/png', 'image/webp'] } = {}) => {
    if (!file) return { ok: false, error: 'No file' };
    const okType = types.includes(file.type);
    const okSize = file.size <= maxSizeMB * 1024 * 1024;
    return { ok: okType && okSize, error: okType ? (okSize ? null : 'حجم فایل بالا است') : 'نوع فایل نامعتبر' };
  },

  // ========== توابع جدید برای مدیریت گالری تصاویر ==========
  
  // استخراج همه تصاویر محصول
  extractAllProductImages: (product) => {
    if (!product) return [];
    
    const allImages = [];
    const seen = new Set();

    // فیلدهای تکی
    const singleFields = [
      product.main_image,
      product.image,
      product.mainImage,
      product.thumbnail,
      product.cover,
      product.featured_image,
      product.primary_image
    ];

    singleFields.forEach(img => {
      if (img && typeof img === 'string' && img.trim() && !seen.has(img)) {
        allImages.push(img.trim());
        seen.add(img);
      }
    });

    // آرایه‌ها
    const arrayFields = ['images', 'gallery', 'pictures', 'media', 'main_image_list'];
    arrayFields.forEach(field => {
      if (Array.isArray(product[field])) {
        product[field].forEach(img => {
          if (img && typeof img === 'string' && img.trim() && !seen.has(img)) {
            allImages.push(img.trim());
            seen.add(img);
          }
        });
      }
    });

    return allImages;
  },

  // نرمال‌سازی URL تصویر
  normalizeImageUrl: (url) => {
    if (!url || typeof url !== 'string') return '';
    
    url = url.trim();
    
    // اگر دیتا URL است
    if (url.startsWith('data:image/')) return url;
    
    // اگر URL کامل است
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    
    // اگر آدرس نسبی است
    if (url.startsWith('/')) return url;
    if (url.startsWith('./')) return url.substring(1);
    if (url.startsWith('../')) return url;
    
    // اگر هیچ کدام نیست، به عنوان آدرس نسبی در نظر بگیر
    return '/' + url;
  },

  // بررسی معتبر بودن تصویر
  isValidImage: (url) => {
    if (!url || typeof url !== 'string') return false;
    
    url = url.trim().toLowerCase();
    
    // دیتا URL
    if (url.startsWith('data:image/')) return true;
    
    // فرمت‌های معتبر
    const validExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp', '.ico'];
    const hasValidExtension = validExtensions.some(ext => url.includes(ext));
    
    // پروتکل معتبر
    const hasValidProtocol = url.startsWith('http://') || 
                             url.startsWith('https://') || 
                             url.startsWith('/') || 
                             url.startsWith('./') || 
                             url.startsWith('../');
    
    return hasValidExtension && hasValidProtocol;
  },

  // Notifications
  pushNotification: (msg, type = 'info') => {
    const note = { id: utils.generateId(), msg, type, at: new Date().toISOString() };
    state.notifications = [note, ...state.notifications].slice(0, 50);
    render?.();
    return note;
  },

  // Smooth scroll top
  scrollTop: (behavior = 'smooth') => window.scrollTo({ top: 0, behavior })
};

// ═══════════════════════════════════════════════════════════════
// AUTHENTICATION FUNCTIONS
// File: assets/js/authentication functions.js
// ═══════════════════════════════════════════════════════════════

// ── Login / logout ───────────────────────────────────────────────────────
// The old phone+OTP flow lived entirely in the browser (the "code" was
// generated client-side and compared locally). Authentication is now handled
// by api.php; these helpers only keep the UI state in sync.

function logout() {
  state.confirmModal = {
    type: 'logout',
    title: 'خروج از حساب کاربری',
    message: 'آیا مطمئن هستید که می‌خواهید از حساب خود خارج شوید؟',
    icon: '🚪',
    confirmText: 'خروج',
    confirmClass: 'btn-danger',
    onConfirm: async () => {
      state.confirmModal = null;
      if (window.API) {
        try { await API.auth.logout(); } catch (e) { /* the local session is cleared anyway */ }
      }
      state.user = null;
      state.currentUser = null;
      state.isAdmin = false;
      state.adminVerified = false;
      state.loggedIn = false;
      state.myOrders = [];
      if (window.AppState) AppState.set({ user: null, currentUser: null, isAdmin: false, loggedIn: false });
      goTo('home');
      toast('از حساب خارج شدید', 'info');
      render();
    }
  };
  render();
}

// ═══════════════════════════════════════════════════════════════
// MAIN RENDER FUNCTION (FINAL)
// File: assets/js/main render function.js
// ═══════════════════════════════════════════════════════════════

(function () {
  // ---------- Global login restore (before any render) ----------
  // با استفاده از sessionStorage (که فقط در طول عمر همین تب زنده می‌ماند)
  // تشخیص می‌دهیم که آیا این «رفرش صفحه» است (کاربر باید لاگین بماند) یا
  // «باز شدن یک تب/مرورگر جدید بعد از بسته شدن قبلی» است (کاربر باید
  // به‌صورت خودکار خارج شود).
  const TAB_SESSION_KEY = 'arya_tab_session_active';

  (function restoreLoginGlobal() {
    const saved = (window.AppState ? AppState.get() : {}) || {};
    let tabIsContinuing = false;
    try { tabIsContinuing = sessionStorage.getItem(TAB_SESSION_KEY) === '1'; } catch (e) {}

    if (tabIsContinuing && saved.loggedIn === true && saved.currentUser) {
      // رفرش همان تب — کاربر لاگین باقی می‌ماند
      state.currentUser = saved.currentUser;
      state.user        = saved.user;
      state.isAdmin     = saved.isAdmin || false;
    } else {
      // تب/مرورگر جدید (قبلی بسته شده بود) — خروج خودکار
      state.currentUser = null;
      state.user        = null;
      state.isAdmin     = false;
      if (!tabIsContinuing && window.AppState) {
        AppState.set({ loggedIn: false, currentUser: null, user: null, isAdmin: false });
      }
    }

    try { sessionStorage.setItem(TAB_SESSION_KEY, '1'); } catch (e) {}
  })();

  // ---------- Mount points ----------
  const MOUNT = {
    app: '#app'
  };

  // ---------- Internal state for renderer ----------
  let isScheduled = false;
  let lastHTML = '';
  let lastPage = null;

  // ---------- Safe runner ----------
  function safe(fn, fallback = '') {
    try { return fn(); } catch (err) {
      console.error('[Render Error]', err);
      return `
        <div class="max-w-lg mx-auto p-6 glass rounded-2xl mt-8">
          <div class="text-4xl mb-3">⚠️</div>
          <h2 class="font-bold mb-2">خطا در رندر صفحه</h2>
          <p class="text-white/70 text-sm">لطفاً دوباره تلاش کنید یا صفحه را رفرش کنید.</p>
        </div>
      `;
    }
  }

  // ---------- Compose whole page ----------
  function composePage() {
    const mainHTML = safe(() => {
      // If article editor screen is active, render it first
      if (state.currentScreen === "article-editor") {
        return renderArticleEditor();
      }

      // Admin UI is only mounted after the server confirmed the admin session;
      // flipping state.isAdmin in the console no longer reveals the panel.
      if (state.isAdmin === true && state.adminVerified === true && state.page === 'admin') {
        return typeof renderAdminPanel === 'function' ? renderAdminPanel() : (typeof renderHomePage === 'function' ? renderHomePage() : '');
      }
      switch (state.page) {
        case 'home':    return typeof renderHomePage === 'function' ? renderHomePage() : '';
        case 'shop':    return renderShopPage();
        case 'product': return renderProductPage();
        case 'cart':    return renderCartPage();
        case 'checkout':return renderCheckoutPage();
        case 'login':   return renderLoginPage();
        case 'reset':   return renderLoginPage();
        case 'terms':   return renderLegalPage('terms');
        case 'privacy': return renderLegalPage('privacy');
        case 'returns': return renderLegalPage('returns');
        case 'about':   return renderLegalPage('about');
        case 'contact': return renderLegalPage('contact');
        case 'profile': return renderProfilePage();
        case 'notfound': return typeof renderNotFoundPage === 'function' ? renderNotFoundPage() : '';
        default:        return typeof renderNotFoundPage === 'function' ? renderNotFoundPage() : '';
      }
    });

    const overlays = [
      state.confirmModal ? safe(() => renderConfirmModal()) : '',
      state.editProduct  ? safe(() => renderProductModal()) : '',
      state.videoPlayer  ? safe(() => renderVideoPlayerModal()) : ''
    ].join('');

    return mainHTML + overlays;
  }

  // ---------- DOM writer with optional view transitions ----------
  function writeHTML(root, html) {
    const supportsViewTransition =
      document.startViewTransition &&
      document.documentElement.classList.contains('view-transition');

    if (supportsViewTransition && lastPage !== state.page) {
      document.startViewTransition(() => {
        root.innerHTML = html;
      });
    } else {
      root.innerHTML = html;
    }
  }

  // ---------- Core render (batched with rAF) ----------
  // ── SEO: title, description, canonical and Product structured data ──────
  // A hash-routed SPA still needs per-view metadata: Google renders the app,
  // social crawlers read the static tags in index.html.
  const PAGE_META = {
    home:     { title: 'آریا شاپ | فروشگاه اینترنتی', desc: 'فروشگاه اینترنتی آریا — کفش، پوشاک و اکسسوری با ارسال سریع و پرداخت امن.' },
    shop:     { title: 'فروشگاه | آریا شاپ', desc: 'همه محصولات آریا شاپ با قیمت و موجودی به‌روز.' },
    cart:     { title: 'سبد خرید | آریا شاپ', desc: 'بازبینی سبد خرید و ادامه فرآیند پرداخت.' },
    checkout: { title: 'تسویه حساب | آریا شاپ', desc: 'ثبت اطلاعات ارسال و پرداخت امن سفارش.' },
    login:    { title: 'ورود و ثبت‌نام | آریا شاپ', desc: 'ورود به حساب کاربری یا ایجاد حساب جدید در آریا شاپ.' },
    reset:    { title: 'بازیابی رمز عبور | آریا شاپ', desc: 'تعیین رمز عبور جدید برای حساب کاربری.' },
    profile:  { title: 'حساب کاربری | آریا شاپ', desc: 'سفارش‌ها، آدرس‌ها و تنظیمات حساب شما.' },
    terms:    { title: 'قوانین و مقررات | آریا شاپ', desc: 'شرایط استفاده از فروشگاه اینترنتی آریا.' },
    privacy:  { title: 'حریم خصوصی | آریا شاپ', desc: 'نحوه جمع‌آوری، استفاده و نگهداری اطلاعات شما.' },
    returns:  { title: 'بازگشت و تعویض کالا | آریا شاپ', desc: 'شرایط و مراحل بازگشت یا تعویض کالا.' },
    about:    { title: 'درباره ما | آریا شاپ', desc: 'درباره فروشگاه اینترنتی آریا.' },
    contact:  { title: 'تماس با ما | آریا شاپ', desc: 'راه‌های ارتباط با پشتیبانی آریا شاپ.' },
    notfound: { title: 'صفحه یافت نشد | آریا شاپ', desc: 'آدرس وارد شده در فروشگاه وجود ندارد.', noindex: true }
  };

  function setMeta(selector, attr, value) {
    const el = document.head.querySelector(selector);
    if (el) el.setAttribute(attr, value);
  }

  function applyPageMeta() {
    const page = state.page || 'home';
    const product = page === 'product'
      ? (state.selectedProduct || (state.products || []).find(p => p.id === state.selectedProductId))
      : null;

    const meta = PAGE_META[page] || PAGE_META.home;
    const title = product
      ? (product.title + ' | آریا شاپ')
      : meta.title;
    const description = product
      ? String(product.description || meta.desc).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
      : meta.desc;

    document.title = title;
    setMeta('meta[name="robots"]', 'content', meta.noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large');
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', description);

    // Real paths: canonical/og:url must be the URL the router writes.
    const basePath = typeof appBasePath === 'function' ? appBasePath() : '/';
    const origin = location.origin + basePath.replace(/\/$/, '');
    const pagePath = page === 'product' && product
      ? '/product/' + encodeURIComponent(String(product.slug || product.id || ''))
      : (page === 'home' ? '/' : '/' + page);
    // A 404 has no canonical URL; point it at the address that was requested.
    const canonicalUrl = page === 'notfound'
      ? location.origin + location.pathname
      : origin + pagePath;
    setMeta('link[rel="canonical"]', 'href', canonicalUrl);
    setMeta('meta[property="og:url"]', 'content', canonicalUrl);

    const image = product && product.image ? String(product.image) : 'assets/img/logo/logo-256.webp';
    const absoluteImage = /^https?:/i.test(image) ? image : location.origin + basePath + image.replace(/^\//, '');
    setMeta('meta[property="og:image"]', 'content', absoluteImage);

    // Product structured data (only on the product view)
    let script = document.getElementById('product-jsonld');
    if (product) {
      if (!script) {
        script = document.createElement('script');
        script.type = 'application/ld+json';
        script.id = 'product-jsonld';
        document.head.appendChild(script);
      }
      const price = Number(product.price || 0);
      script.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: String(product.title || ''),
        image: [absoluteImage],
        description: description,
        sku: String(product.id || ''),
        brand: { '@type': 'Brand', name: 'آریا شاپ' },
        aggregateRating: Number(product.rating) > 0 ? {
          '@type': 'AggregateRating',
          ratingValue: Number(product.rating),
          reviewCount: Math.max(1, Number(product.sales) || 1)
        } : undefined,
        offers: {
          '@type': 'Offer',
          priceCurrency: 'IRR',
          price: price * 10, // prices are stored in Toman
          availability: Number(product.stock) > 0
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
          url: origin + '/product/' + encodeURIComponent(String(product.slug || product.id || ''))
        }
      });
    } else if (script) {
      script.remove();
    }
  }

  function doRender() {
    isScheduled = false;

    const appEl = document.querySelector(MOUNT.app);
    if (!appEl) {
      console.warn('[Render] mount element not found:', MOUNT.app);
      return;
    }

    const html = composePage();

    if (html === lastHTML) return;

    writeHTML(appEl, html);
    lastHTML = html;
    lastPage = state.page;

    // هماهنگ‌سازی آدرس نوار مرورگر با وضعیت فعلی (برای پشتیبانی از
    // دکمه بازگشت/جلو در هر دو سایت اصلی و پنل مدیریت)
    if (typeof window.syncHistoryWithState === 'function') {
      window.syncHistoryWithState();
    }

    if (state.prevPage !== state.page) {
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch {}
    }

    try { applyPageMeta(); } catch (e) { console.warn('[SEO] meta update failed', e); }
  }

  // ---------- Public render (schedule) ----------
  function render() {
    if (isScheduled) return;
    isScheduled = true;
    requestAnimationFrame(doRender);
  }

  // ---------- Expose ----------
  window.render = render;

  // ---------- Initial render ----------
  render();

  // ---------- Optional: subscribe to AppState ----------
  if (window.AppState && typeof window.AppState.subscribe === 'function') {
    window.AppState.subscribe(() => render());
  }

  // ---------- Enable view transitions from CSS flag ----------
  try {
    if (CSS && CSS.supports && CSS.supports('view-transition-name: x')) {
      document.documentElement.classList.add('view-transition');
    }
  } catch {}
})();

// ═══════════════════════════════════════════════════════════════
// CART FUNCTIONS
// File: assets/js/cart functions.js
// ═══════════════════════════════════════════════════════════════
function addToCart(product) {
  if (!product) return;
  
  const existingIndex = state.cart.findIndex(item => item.id === product.id);
  
  if (existingIndex >= 0) {
    if (state.cart[existingIndex].qty < (product.stock || 99)) {
      state.cart[existingIndex].qty++;
      toast('تعداد محصول افزایش یافت');
    } else {
      toast('موجودی انبار کافی نیست', 'warning');
      return;
    }
  } else {
    if ((product.stock || 0) <= 0) {
      toast('این محصول موجود نیست', 'warning');
      return;
    }
    
    state.cart.push({
      id: product.id,
      title: product.title,
      price: product.price,
      original_price: product.original_price,
      image: product.image,
      qty: 1
    });
    toast('به سبد خرید اضافه شد 🛒');
  }
  
  render();
}

function updateCartQuantity(productId, newQty) {
  const index = state.cart.findIndex(item => item.id === productId);
  
  if (index >= 0) {
    if (newQty <= 0) {
      state.cart.splice(index, 1);
      toast('محصول از سبد حذف شد', 'info');
    } else {
      const product = state.products.find(p => p.id === productId);
      if (product && newQty > (product.stock || 99)) {
        toast('موجودی انبار کافی نیست', 'warning');
        return;
      }
      state.cart[index].qty = newQty;
    }
    render();
  }
}

function removeFromCart(productId) {
  state.cart = state.cart.filter(item => item.id !== productId);
  toast('محصول از سبد حذف شد', 'info');
  render();
}

function getCartTotal() {
  return state.cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
}

function getCartOriginalTotal() {
  return state.cart.reduce((sum, item) => {
    const originalPrice = item.original_price || item.price;
    return sum + (originalPrice * item.qty);
  }, 0);
}

function getCartCount() {
  return state.cart.reduce((sum, item) => sum + item.qty, 0);
}

function getCartDiscount() {
  const original = getCartOriginalTotal();
  const current = getCartTotal();
  return original - current;
}