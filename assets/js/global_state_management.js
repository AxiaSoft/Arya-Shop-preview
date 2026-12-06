// ═══════════════════════════════════════════════════════════════
// GLOBAL STATE MANAGEMENT
// File: assets/js/global state management.js
// ═══════════════════════════════════════════════════════════════

(function () {

  // ---------- Persistence keys ----------
  const PERSIST_KEYS = [
    'cart',
    'wishlist',
    'user',
    'currentUser',   // برای حفظ لاگین بعد از رفرش اضافه شد
    'isAdmin',
    'productFilter',
    'productView',
    'userSettings',
    'notifications',
    // محتوای صفحهٔ اصلی (هیرو/شگفت‌انگیزها/معرفی) — حالا تصویر آپلودی هم دارد،
    // پس باید مثل بقیهٔ تنظیمات بعد از رفرش بماند.
    'home',
    'aboutBlocks'
  ];

  const LS_KEY = 'premium_store_state_v1';

  // ---------- Default state ----------
  const DEFAULT_STATE = {
    // Navigation
    page: 'home',
    prevPage: null,

    // Support & Tickets
    tickets: [],
    supportFilter: { status: '' },
    editCategory: null,

    // Data
    products: [],
    orders: [],
    categories: [],

    // Cart
    cart: [],
    wishlist: [],

    // Auth
    user: null,
    currentUser: null,   // نشست مدیر
    isAdmin: false,
    loginStep: 'phone',
    loginPhone: '',
    generatedOtp: '',
    otpTimer: 0,
    otpInterval: null,

    // Admin
    adminTab: 'dashboard',
    editProduct: null,

    // Filters
    productFilter: {
      category: '',
      search: '',
      sort: 'newest',
      minPrice: '',
      maxPrice: '',
      brand: '',
      color: '',
      size: ''
    },
    productView: 'grid',
    orderFilter: { status: '' },

    // UI States
    selectedProduct: null,
    loading: false,
    confirmModal: null,
    mobileMenuOpen: false,
    aiSupportOpen: false,
    notifications: [],

    // Search
    searchOpen: false,
    searchQuery: '',

    // Checkout
    checkoutStep: 'address',
    checkout: {
      address: { fullName: '', phone: '', city: '', addressLine: '', postalCode: '' },
      payment: { method: 'online', gateway: 'demo', paid: false, transactionId: '' },
      summary: { items: [], subtotal: 0, shipping: 0, total: 0 }
    },

    // Reviews
    reviews: [],

    // User settings
    userSettings: { theme: 'dark', language: 'fa', notificationsEnabled: true },

    // Share & SEO
    shareOpen: false,
    metaTags: { title: '', description: '', image: '', url: '' }
  };

  // ---------- Utilities ----------
  const safeJSONParse = (str, fallback) => {
    try { return JSON.parse(str); } catch { return fallback; }
  };

  const clone = (obj) => JSON.parse(JSON.stringify(obj));

  const mergeDeep = (target, source) => {
    if (typeof source !== 'object' || source === null) return target;
    const out = Array.isArray(target) ? [...target] : { ...target };
    for (const k of Object.keys(source)) {
      const v = source[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out[k] = mergeDeep(out[k] || {}, v);
      } else {
        out[k] = v;
      }
    }
    return out;
  };

  // ---------- Event bus ----------
  const subscribers = new Set();

  const notify = (payload) => {
    subscribers.forEach((fn) => {
      try { fn(payload); } catch {}
    });

    // حالت «تایپ بی‌صدا» (پنل): رندر خودکار انجام نشود تا فوکوس/اسکرول نپرد.
    if (typeof window.render === 'function' && !(window.__arySkipRender > 0)) {
      clearTimeout(notify._t);
      notify._t = setTimeout(() => window.render(), 0);
    }
  };

  // ---------- Persistence ----------
  const loadPersisted = () => {
    const raw = localStorage.getItem(LS_KEY);
    const saved = safeJSONParse(raw, null);
    if (!saved) return {};

    const restored = {};
    PERSIST_KEYS.forEach((k) => {
      if (k in saved) restored[k] = saved[k];
    });

    return restored;
  };

  let quotaWarned = false;
  const savePersisted = (state) => {
    const data = {};
    PERSIST_KEYS.forEach((k) => { data[k] = state[k]; });
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
      quotaWarned = false;
    } catch (e) {
      // معمولاً یعنی حافظهٔ مرورگر پر شده (تصویر آپلودی بزرگ). یک‌بار خبر بده،
      // نه در هر تغییر state.
      if (!quotaWarned) {
        quotaWarned = true;
        try { if (typeof toast === 'function') toast('حافظهٔ مرورگر برای ذخیره پر شد — تصویرهای آپلودی را کوچک‌تر کنید.', 'error', 5000); } catch (_) {}
      }
    }
  };

  const saveThrottled = (() => {
    let t;
    return (state) => {
      clearTimeout(t);
      t = setTimeout(() => savePersisted(state), 200);
    };
  })();

  // ---------- Create state ----------
  const initial = mergeDeep(clone(DEFAULT_STATE), loadPersisted());
  window.state = initial;

  // ---------- Public API ----------
  const AppState = {

    get() { return clone(window.state); },

    set(partial) {
      window.state = mergeDeep(window.state, partial);
      saveThrottled(window.state);
      notify({ type: 'state:set', partial });
      return window.state;
    },

    replace(next) {
      window.state = mergeDeep(clone(DEFAULT_STATE), next || {});
      saveThrottled(window.state);
      notify({ type: 'state:replace' });
      return window.state;
    },

    reset() {
      window.state = clone(DEFAULT_STATE);
      try { localStorage.removeItem(LS_KEY); } catch {}
      notify({ type: 'state:reset' });
      return window.state;
    },

    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },

    persistNow() { savePersisted(window.state); },

    setPage(page, data) {
      window.state.prevPage = window.state.page;
      window.state.page = page;

      if (data && page === 'product') {
        window.state.selectedProduct = data;
      }

      saveThrottled(window.state);
      notify({ type: 'nav:page', page, data });
    },

    toggle(key) {
      window.state[key] = !window.state[key];
      saveThrottled(window.state);
      notify({ type: 'state:toggle', key });
    }
  };

  // ---------- Expose ----------
  window.AppState = AppState;

  // ---------- First render ----------
  notify({ type: 'state:init' });

})();