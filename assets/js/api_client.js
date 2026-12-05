// ═══════════════════════════════════════════════════════════════
// API CLIENT — talks to the hardened PHP backend (api.php)
// File: assets/js/api_client.js
//
// * same-origin cookies (server-side sessions)
// * automatic CSRF token handling
// * typed errors with a Persian message from the server
// ═══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  const ENDPOINT = 'api.php';
  let csrfToken = null;
  let csrfPromise = null;

  class ApiError extends Error {
    constructor(message, status, code, field) {
      super(message || 'خطای نامشخص');
      this.name = 'ApiError';
      this.status = status || 0;
      this.code = code || 'ERROR';
      this.field = field || null;
    }
  }

  function buildUrl(action, query) {
    let url = ENDPOINT + '?action=' + encodeURIComponent(action);
    if (query && typeof query === 'object') {
      Object.keys(query).forEach(function (key) {
        const value = query[key];
        if (value === undefined || value === null || value === '') return;
        url += '&' + encodeURIComponent(key) + '=' + encodeURIComponent(String(value));
      });
    }
    return url;
  }

  async function ensureCsrf(force) {
    if (csrfToken && !force) return csrfToken;
    if (csrfPromise) return csrfPromise;

    csrfPromise = fetch(buildUrl('csrf'), { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (res) { return res.json(); })
      .then(function (json) {
        if (json && json.data && json.data.csrfToken) {
          csrfToken = json.data.csrfToken;
        }
        return csrfToken;
      })
      .catch(function () { return null; })
      .finally(function () { csrfPromise = null; });

    return csrfPromise;
  }

  async function request(action, options) {
    const opts = options || {};
    const method = (opts.method || 'GET').toUpperCase();
    const headers = { Accept: 'application/json' };
    const init = { method: method, credentials: 'same-origin', headers: headers };

    if (method !== 'GET') {
      const token = await ensureCsrf(opts.refreshCsrf === true);
      if (token) headers['X-CSRF-Token'] = token;
      if (opts.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(opts.body || {});
      }
    }

    let response;
    try {
      response = await fetch(buildUrl(action, opts.query), init);
    } catch (networkError) {
      throw new ApiError('ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.', 0, 'NETWORK');
    }

    let json = null;
    try { json = await response.json(); } catch (parseError) { json = null; }

    if (json && json.data && json.data.csrfToken) {
      csrfToken = json.data.csrfToken;
    }

    // Expired CSRF token: refresh once and retry transparently.
    if (response.status === 419 && !opts.__retried) {
      csrfToken = null;
      await ensureCsrf(true);
      return request(action, Object.assign({}, opts, { __retried: true }));
    }

    if (!response.ok || !json || json.ok === false) {
      const message = (json && json.msg) || 'خطا در ارتباط با سرور (' + response.status + ')';
      throw new ApiError(message, response.status, (json && json.code) || 'HTTP_' + response.status, json && json.field);
    }

    return json.data;
  }

  // ── Public API surface ────────────────────────────────────────────────────

  const API = {
    ApiError: ApiError,
    request: request,

    auth: {
      me: function () { return request('auth.me'); },
      register: function (payload) { return request('auth.register', { method: 'POST', body: payload }); },
      login: function (payload) { return request('auth.login', { method: 'POST', body: payload }); },
      logout: function () { return request('auth.logout', { method: 'POST', body: {} }); },
      forgot: function (payload) { return request('auth.password.forgot', { method: 'POST', body: payload }); },
      reset: function (payload) { return request('auth.password.reset', { method: 'POST', body: payload }); },
      updateProfile: function (payload) { return request('auth.profile.update', { method: 'POST', body: payload }); },
      deleteAccount: function (payload) { return request('auth.account.delete', { method: 'POST', body: payload }); }
    },

    catalog: {
      products: function (query) { return request('catalog.products', { query: query }); },
      product: function (id) { return request('catalog.product', { query: { id: id } }); },
      categories: function () { return request('catalog.categories'); }
    },

    tickets: {
      create: function (payload) { return request('tickets.create', { method: 'POST', body: payload }); },
      mine: function () { return request('tickets.mine'); },
      get: function (id) { return request('tickets.get', { query: { id: id } }); },
      reply: function (id, message) { return request('tickets.reply', { method: 'POST', body: { id: id, message: message } }); },
      close: function (id) { return request('tickets.close', { method: 'POST', body: { id: id } }); }
    },

    orders: {
      create: function (payload) { return request('orders.create', { method: 'POST', body: payload }); },
      mine: function () { return request('orders.mine'); },
      get: function (id) { return request('orders.get', { query: { id: id } }); },
      sandboxCapture: function (orderId) {
        return request('payments.sandbox.capture', { method: 'POST', body: { orderId: orderId } });
      }
    },

    admin: {
      session: function () { return request('admin.session'); },
      loginStart: function (payload) { return request('admin.login.start', { method: 'POST', body: payload, refreshCsrf: true }); },
      loginVerify: function (payload) { return request('admin.login.verify', { method: 'POST', body: payload }); },
      loginSecondary: function (payload) { return request('admin.login.secondary', { method: 'POST', body: payload }); },
      logout: function () { return request('admin.logout', { method: 'POST', body: {} }); },

      products: function () { return request('admin.products.list'); },
      saveProduct: function (payload) { return request('admin.products.save', { method: 'POST', body: payload }); },
      deleteProduct: function (id) { return request('admin.products.delete', { method: 'POST', body: { id: id } }); },
      saveCategory: function (payload) { return request('admin.categories.save', { method: 'POST', body: payload }); },
      deleteCategory: function (id) { return request('admin.categories.delete', { method: 'POST', body: { id: id } }); },

      orders: function (query) { return request('admin.orders.list', { query: query }); },
      tickets: function (query) { return request('admin.tickets.list', { query: query }); },
      coupons: function () { return request('admin.coupons.list'); },
      saveCoupon: function (payload) { return request('admin.coupons.save', { method: 'POST', body: payload }); },
      deleteCoupon: function (id) { return request('admin.coupons.delete', { method: 'POST', body: { id: id } }); },
      replyTicket: function (id, message) { return request('admin.tickets.reply', { method: 'POST', body: { id: id, message: message } }); },
      setTicketStatus: function (id, status) { return request('admin.tickets.status', { method: 'POST', body: { id: id, status: status } }); },
      bootstrap: function () { return API.adminBootstrap(); },
      setOrderStatus: function (id, status) {
        return request('admin.orders.status', { method: 'POST', body: { id: id, status: status } });
      },
      overview: function () { return request('admin.overview'); },

      sms: function () { return request('admin.sms.get'); },
      saveSms: function (payload) { return request('admin.sms.save', { method: 'POST', body: payload }); },
      testSms: function (payload) { return request('admin.sms.test', { method: 'POST', body: payload }); },
      smsLog: function (limit) { return request('admin.sms.log', { query: { limit: limit } }); },

      email: function () { return request('admin.email.get'); },
      saveEmail: function (payload) { return request('admin.email.save', { method: 'POST', body: payload }); },
      testEmail: function (payload) { return request('admin.email.test', { method: 'POST', body: payload }); },
      emailLog: function (limit) { return request('admin.email.log', { query: { limit: limit } }); },

      settings: function () { return request('admin.settings.get'); },
      saveSettings: function (payload) { return request('admin.settings.save', { method: 'POST', body: payload }); },

      admins: function () { return request('admin.admins'); },
      createAdmin: function (payload) { return request('admin.admins.create', { method: 'POST', body: payload }); },
      updateAdmin: function (payload) { return request('admin.admins.update', { method: 'POST', body: payload }); },
      deleteAdmin: function (id) { return request('admin.admins.delete', { method: 'POST', body: { id: id } }); }
    },

    // ── Bootstrapping ──────────────────────────────────────────────────────
    /**
     * Restores the server session and loads the catalogue from MySQL.
     * Falls back to the local cache silently when the API is unreachable.
     */
    bootstrapStorefront: async function () {
      const result = { user: null, online: true };

      try {
        const me = await request('auth.me');
        if (me && me.user) {
          result.user = me.user;
          if (typeof state !== 'undefined' && state) {
            state.user = me.user;
            state.currentUser = me.user;
            state.loggedIn = true;
          }
        }
      } catch (e) {
        if (e && e.code === 'NOT_INSTALLED') throw e;
        if (e && e.status === 0) result.online = false;
      }

      if (!result.online) return result;

      // Shop identity and contact details are owned by the admin panel now.
      // Until they are filled in the front-end keeps its placeholders, so this
      // never makes the shop look more finished than it is.
      try {
        const site = await request('site.settings');
        if (site && site.settings && typeof applySiteSettings === 'function') {
          applySiteSettings(site.settings);
          if (typeof state !== 'undefined' && state) state.siteSettings = site.settings;
        }
      } catch (e) {
        if (e && e.code === 'NOT_INSTALLED') throw e;
        console.warn('[API] shop settings unavailable:', e.message);
      }

      try {
        // PAGE_SIZE products at a time: the API caps a page at 50, so asking for
        // 50 in one go silently hid everything after the first page (FUN-11).
        const products = await request('catalog.products', { query: { limit: 24, offset: 0 } });
        if (products && Array.isArray(products.products) && typeof state !== 'undefined' && state) {
          state.products = products.products;
          state.catalogTotal = Number(products.total) || products.products.length;
          state.catalogLoadingMore = false;
        }
        const categories = await request('catalog.categories');
        if (categories && Array.isArray(categories.categories) && typeof state !== 'undefined' && state) {
          state.categories = categories.categories;
        }
      } catch (e) {
        if (e && e.code === 'NOT_INSTALLED') throw e;
        console.warn('[API] catalogue unavailable:', e.message);
      }

      return result;
    },

    /**
     * Pulls only what the sidebar badges need (SMS budget, failed e-mails).
     * Called once when the admin panel starts, so the badges are honest before
     * the corresponding tab has ever been opened.
     */
    adminPanelBadges: async function () {
      if (typeof state === 'undefined' || !state) return {};
      const out = {};

      const results = await Promise.allSettled([
        request('admin.sms.get'),
        request('admin.email.get'),
        request('admin.settings.get')
      ]);

      if (results[0].status === 'fulfilled' && results[0].value) {
        state.adminSms = {
          settings: results[0].value.settings || null,
          stats: results[0].value.stats || null,
          log: Array.isArray(results[0].value.log) ? results[0].value.log : []
        };
        out.sms = state.adminSms;
      }
      if (results[1].status === 'fulfilled' && results[1].value) {
        state.adminEmail = {
          settings: results[1].value.settings || null,
          stats: results[1].value.stats || null,
          log: Array.isArray(results[1].value.log) ? results[1].value.log : []
        };
        out.email = state.adminEmail;
      }
      if (results[2].status === 'fulfilled' && results[2].value && results[2].value.settings) {
        state.adminSettings = results[2].value.settings;
        out.settings = state.adminSettings;
      }

      return out;
    },

    /**
     * Loads everything the admin panel needs from MySQL.
     * IndexedDB is only a cache, so a fresh browser still shows real data.
     */
    adminBootstrap: async function () {
      if (typeof state === 'undefined' || !state) return {};
      const out = {};

      const results = await Promise.allSettled([
        request('admin.products.list'),
        request('catalog.categories'),
        request('admin.orders.list'),
        request('admin.overview'),
        // Needed for the "open tickets" badge on the sidebar before the tab is opened.
        request('admin.tickets.list'),
        // SMS panel: settings + this month's spend, so the "budget finished"
        // badge is correct before the tab is ever opened.
        request('admin.sms.get'),
        // E-mail panel: settings + this month's delivery counts for the
        // "failed mails" badge.
        request('admin.email.get')
      ]);

      if (results[0].status === 'fulfilled' && results[0].value && Array.isArray(results[0].value.products)) {
        state.products = results[0].value.products;
        out.products = state.products;
      }
      if (results[4] && results[4].status === 'fulfilled' && results[4].value && Array.isArray(results[4].value.tickets)) {
        state.tickets = results[4].value.tickets;
        state._adminTicketsLoaded = true;
        out.tickets = state.tickets;
      }
      if (results[1].status === 'fulfilled' && results[1].value && Array.isArray(results[1].value.categories)) {
        state.categories = results[1].value.categories;
      }
      if (results[2].status === 'fulfilled' && results[2].value && Array.isArray(results[2].value.orders)) {
        state.orders = results[2].value.orders;
        out.orders = state.orders;
      }
      if (results[3].status === 'fulfilled' && results[3].value) {
        state.adminOverview = results[3].value;
      }
      if (results[5] && results[5].status === 'fulfilled' && results[5].value) {
        state.adminSms = {
          settings: results[5].value.settings || null,
          stats: results[5].value.stats || null,
          log: Array.isArray(results[5].value.log) ? results[5].value.log : []
        };
        state._adminSmsLoaded = true;
        out.sms = state.adminSms;
      }
      if (results[6] && results[6].status === 'fulfilled' && results[6].value) {
        state.adminEmail = {
          settings: results[6].value.settings || null,
          stats: results[6].value.stats || null,
          log: Array.isArray(results[6].value.log) ? results[6].value.log : []
        };
        state._adminEmailLoaded = true;
        out.email = state.adminEmail;
      }

      const failure = results.find(function (r) { return r.status === 'rejected'; });
      if (failure && failure.reason && failure.reason.status === 401) {
        throw failure.reason;
      }
      return out;
    },

    /** Appends the next catalogue page (server-side pagination). */
    loadMoreProducts: async function () {
      if (typeof state === 'undefined' || !state) return false;
      if (state.catalogLoadingMore) return false;
      if (state.products.length >= (state.catalogTotal || 0)) return false;

      state.catalogLoadingMore = true;
      if (typeof renderShopProductsOnly === 'function' && typeof updateShopProductsOnly === 'function') {
        updateShopProductsOnly();
      }

      try {
        const page = await request('catalog.products', { query: { limit: 24, offset: state.products.length } });
        const rows = (page && Array.isArray(page.products)) ? page.products : [];
        const known = new Set(state.products.map(p => String(p.id)));
        state.products = state.products.concat(rows.filter(p => !known.has(String(p.id))));
        if (page && Number(page.total)) state.catalogTotal = Number(page.total);
        return rows.length > 0;
      } catch (e) {
        if (typeof toast === 'function') toast(e.message || 'دریافت محصولات بیشتر ناموفق بود', 'error');
        return false;
      } finally {
        state.catalogLoadingMore = false;
        if (typeof renderShopProductsOnly === 'function' && typeof updateShopProductsOnly === 'function') {
          updateShopProductsOnly();
        }
      }
    },

    /** Coupon preview; the cart is sent as ids + quantities so the server owns the price. */
    checkCoupon: function (code, items) {
      return request('coupons.check', { method: 'POST', body: { code: code, items: items } });
    },

    /** Loads the signed-in user's support tickets into state.tickets. */
    loadMyTickets: async function () {
      try {
        const data = await request('tickets.mine');
        if (typeof state !== 'undefined' && state) {
          state.tickets = (data && data.tickets) || [];
          if (typeof render === 'function') render();
        }
        return data;
      } catch (e) {
        return { tickets: [] };
      }
    },

    /** Loads the current user's orders into state.myOrders. */
    loadMyOrders: async function () {
      try {
        const data = await request('orders.mine');
        if (typeof state !== 'undefined' && state) {
          state.myOrders = (data && data.orders) || [];
          if (typeof render === 'function') render();
        }
        return data;
      } catch (e) {
        return { orders: [] };
      }
    }
  };

  window.API = API;
})();
