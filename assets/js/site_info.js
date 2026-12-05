// ═══════════════════════════════════════════════════════════════
// SHOP IDENTITY (site_info)
// File: assets/js/site_info.js
//
// هویت فروشنده، تلفن/ایمیل/نشانی، ساعات پاسخگویی و مهلت مرجوعی از
// پنل مدیریت می‌آید (action=site_info). تا وقتی مقداری پر نشده،
// «در حال تکمیل» نمایش داده می‌شود — هیچ شماره/ایمیل ساختگی‌ای
// جای دادهٔ واقعی نمی‌نشیند.
// ═══════════════════════════════════════════════════════════════

window.AryaSiteInfo = (function () {
  const PENDING = 'در حال تکمیل';
  const FIELDS = ['store_name', 'legal_name', 'national_id', 'email', 'phone', 'address',
    'working_hours', 'return_window_days', 'instagram', 'telegram', 'whatsapp',
    'enamad_url', 'samandehi_url'];
  const REQUIRED = ['legal_name', 'email', 'phone', 'address'];

  let data = {};
  let loaded = false;

  function clean(v) {
    if (v === null || v === undefined) return '';
    return String(v).trim();
  }

  function get(key) {
    if (!key) return '';
    if (key === 'return_window_days') {
      const n = parseInt(data[key], 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    }
    return clean(data[key]);
  }

  /** مقدار آماده نمایش: مقدار واقعی، وگرنه متن جانشین. */
  function display(key, fallback) {
    const v = get(key);
    if (v === '' || v === null) return fallback || PENDING;
    return v;
  }

  function has(key) { const v = get(key); return v !== '' && v !== 0; }

  function missing() {
    return REQUIRED.filter(k => !has(k));
  }

  function complete() { return missing().length === 0; }

  function windowDays() {
    const n = get('return_window_days');
    // ۰ یعنی «بدون بازگشت» — خودش انتخاب درستی است، صفر معتبر می‌ماند.
    return Number.isFinite(n) ? n : 0;
  }

  function faNum(n) {
    const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    return String(n).replace(/\d/g, d => map[+d]);
  }

  /** لینک‌ها؛ تا پر شدن، undefined برمی‌گردد تا لینک خالی رندر نشود. */
  function link(key) {
    const v = get(key);
    return /^https?:\/\//i.test(v) ? v : '';
  }

  function applyStoreName() {
    const name = get('store_name');
    if (name && typeof config !== 'undefined' && config) {
      config.store_name = name;
    }
  }

  async function load(opts) {
    const silent = opts && opts.silent;
    try {
      if (!window.AryaServer || typeof AryaServer.siteInfo !== 'function') return data;
      if (typeof AryaServer.isConfigured === 'function' && !AryaServer.isConfigured()) return data;
      const r = await AryaServer.siteInfo();
      if (r && r.ok && r.data && r.data.settings && typeof r.data.settings === 'object') {
        data = r.data.settings;
        loaded = true;
        applyStoreName();
      }
    } catch (e) {
      if (!silent && typeof console !== 'undefined') console.warn('site_info:', e && e.message);
    }
    return data;
  }

  function all() { return Object.assign({}, data); }

  function setLocal(next) {
    if (!next || typeof next !== 'object') return;
    FIELDS.forEach(f => { if (Object.prototype.hasOwnProperty.call(next, f)) data[f] = next[f]; });
    loaded = true;
    applyStoreName();
  }

  return {
    PENDING, FIELDS, REQUIRED,
    load, reload: load, get, display, has, missing, complete,
    windowDays, faNum, link, all, setLocal, applyStoreName,
    isLoaded: () => loaded,
  };
})();
