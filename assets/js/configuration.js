// ═══════════════════════════════════════════════════════════════
// CONFIGURATION
// File: assets/js/configuration.js
// ═══════════════════════════════════════════════════════════════
const defaultConfig = {
  store_name: 'فروشگاه آکسیاسافت',
  hero_title: 'سایت فروشگاهی آریا آماده خدمت رسانی!',
  hero_subtitle: 'مدرن ، زیبا ، راحت در سایت فروشگاهی آریا راحت بخر و راحت بفروش!',
  primary_color: '#6366f1',
  secondary_color: '#8b5cf6',
  accent_color: '#a855f7',
  bg_color: '#0f172a',
  text_color: '#ffffff'
};
let config = { ...defaultConfig };

const socialLinks = {
  telegram: "https://t.me/YOUR_CHANNEL",
  instagram: "https://instagram.com/YOUR_PAGE",
  whatsapp: "https://wa.me/YOUR_NUMBER"
};

// ── اطلاعات حقوقی و تماس ────────────────────────────────────────────────
// مقادیر زیر باید با اطلاعات واقعی کسب‌وکار جایگزین شوند؛ تا زمانی که با
// TODO شروع شوند، در صفحه‌های حقوقی یک هشدار «محتوای نمونه» نمایش داده می‌شود.
const legalInfo = {
  company: 'TODO نام رسمی شرکت / فروشگاه',
  nationalId: 'TODO شناسه ملی',
  email: 'TODO info@example.com',
  phone: 'TODO 021-00000000',
  address: 'TODO نشانی دفتر',
  workingHours: 'شنبه تا پنجشنبه، ۹ تا ۱۸',
  returnWindowDays: 7,
  updatedAt: 'TODO ۱۴۰۴/۰۹/۱۴'
};

// ── تنظیمات فروشگاه از پنل ادمین ─────────────────────────────────────────
// تا وقتی صاحب فروشگاه چیزی در پنل ذخیره نکرده باشد، همان مقادیر بالا (با TODO)
// نمایش داده می‌شود؛ هر مقدار واقعی جای نمونه را می‌گیرد و هشدار «محتوای نمونه»
// در صفحه‌های حقوقی فقط زمانی که همهٔ فیلدهای لازم پر شوند از بین می‌رود.
const shopSettings = { loaded: false, payload: null, complete: false };

function legalValue(value, fallback = '') {
  const raw = value === null || value === undefined ? '' : String(value).trim();
  if (raw === '' || raw.startsWith('TODO')) return fallback;
  return raw;
}

function applySiteSettings(settings) {
  if (!settings || typeof settings !== 'object') return false;

  shopSettings.loaded = true;
  shopSettings.payload = settings;

  if (legalValue(settings.storeName) !== '') {
    defaultConfig.store_name = settings.storeName;
    config.store_name = settings.storeName;
  }
  if (legalValue(settings.legalName) !== '') legalInfo.company = settings.legalName;
  if (legalValue(settings.nationalId) !== '') legalInfo.nationalId = settings.nationalId;
  if (legalValue(settings.email) !== '') legalInfo.email = settings.email;
  if (legalValue(settings.phone) !== '') legalInfo.phone = settings.phone;
  if (legalValue(settings.address) !== '') legalInfo.address = settings.address;
  if (legalValue(settings.workingHours) !== '') legalInfo.workingHours = settings.workingHours;
  if (legalValue(settings.updatedAt) !== '') legalInfo.updatedAt = String(settings.updatedAt).slice(0, 10);
  if (Number(settings.returnWindowDays) > 0) legalInfo.returnWindowDays = Number(settings.returnWindowDays);
  if (legalValue(settings.enamadUrl) !== '') legalInfo.enamadUrl = settings.enamadUrl;
  if (legalValue(settings.samandehiUrl) !== '') legalInfo.samandehiUrl = settings.samandehiUrl;

  if (legalValue(settings.instagram) !== '') socialLinks.instagram = settings.instagram;
  if (legalValue(settings.telegram) !== '') socialLinks.telegram = settings.telegram;
  if (legalValue(settings.whatsapp) !== '') socialLinks.whatsapp = settings.whatsapp;

  shopSettings.complete = ['company', 'email', 'phone', 'address']
    .every((key) => legalValue(legalInfo[key]) !== '');

  return true;
}

const trustBadges = [
  //{ img: "assets/img/badges/enamad.png", alt: "نماد اعتماد الکترونیکی" },
  //{ img: "assets/img/badges/samandehi.png", alt: "نماد ساماندهی" },
  //{ img: "assets/img/badges/digital-media.png", alt: "رسانه‌های دیجیتال" },
  { img: "assets/img/logo/Arya-White.png", alt: "لوگوی آریا" },
  
];