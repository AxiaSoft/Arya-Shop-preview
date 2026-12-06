/**
 * بررسی «سرعت و آفلاین» (بند ۵ گزارش):
 *  ۱. فونت وزیرمتن خودمیزبان است (هیچ درخواستی به googleapis/gstatic نمی‌رود)
 *  ۲. preload فونت + fonts.css در هر سه صفحه
 *  ۳. sw.js وجود دارد، نسخه‌اش با استمپ HTMLها هم‌خوان است و همهٔ فایل‌های
 *     precache روی دیسک موجودند
 *  ۴. index.html سرویس‌ورکر را ثبت می‌کند
 *  ۵. srcset/WebP در مسیرهای اصلی تصویر (کارت محصول، هیرو، بلاگ) استفاده می‌شود
 *  ۶. تصاویر ثابت HTML ابعاد دارند (جلوگیری از پرش چیدمان)
 */
import fs from 'node:fs';

const root = process.cwd();
const read = (p) => fs.readFileSync(`${root}/${p}`, 'utf8');
const exists = (p) => fs.existsSync(`${root}/${p}`);

let pass = 0, fail = 0;
const check = (label, ok, detail) => {
  if (ok) { pass++; return; }
  fail++;
  console.log(`FAIL ${label}${detail ? ' — ' + detail : ''}`);
};

const index = read('index.html');
const admin = read('admin.html');
const notFound = read('404.html');
const sw = read('sw.js');
const pages = read('assets/js/pages.js');
const components = read('assets/js/components.js');

// ۱) فونت خودمیزبان
const allMarkup = index + admin + notFound;
check('بدون لینک به fonts.googleapis.com', !/fonts\.googleapis\.com/.test(allMarkup));
check('بدون لینک به fonts.gstatic.com', !/fonts\.gstatic\.com/.test(allMarkup));
const csp = (index.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
check('CSP دیگر گوگل‌فونت را مجاز نمی‌داند', !/fonts\.(googleapis|gstatic)\.com/.test(csp));
check('فایل فونت موجود است', exists('assets/fonts/Vazirmatn-var.woff2'));
check('fonts.css تعریف @font-face با font-display:swap دارد',
  /@font-face/.test(read('assets/css/fonts.css')) && /font-display:\s*swap/.test(read('assets/css/fonts.css')));
check('مجوز فونت (OFL) در ریپو هست', exists('assets/fonts/OFL.txt'));

// ۲) preload + استایل فونت در صفحات
for (const [name, html] of [['index.html', index], ['admin.html', admin], ['404.html', notFound]]) {
  check(`${name}: preload فونت woff2`, /rel="preload"[^>]*href="[^"]*Vazirmatn-var\.woff2"[^>]*as="font"/.test(html));
  check(`${name}: لینک assets/css/fonts.css`, /href="assets\/css\/fonts\.css\?v=/.test(html));
}

// ۳) سرویس‌ورکر
check('sw.js موجود است', exists('sw.js'));
const stamp = (index.match(/v=20261022(z\d+)/) || [])[1];
const swVersion = (sw.match(/CACHE_VERSION = 'arya-v20261022(z\d+)'/) || [])[1];
check('نسخهٔ کش sw.js با استمپ HTML یکی است', !!stamp && !!swVersion && stamp === swVersion, `html=z${stamp} sw=z${swVersion}`);
const precacheBlock = (sw.match(/const PRECACHE = \[([\s\S]*?)\];/) || [])[1] || '';
const precache = [...precacheBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((p) => p !== './');
check(`precache حداقل ۲۰ فایل دارد (${precache.length})`, precache.length >= 20);
const missing = precache.filter((p) => !exists(p.replace(/^\.\//, '')));
check('همهٔ فایل‌های precache موجودند', missing.length === 0, missing.join(', '));
check('sw.js ناوigation را network-first می‌کند', /networkFirst/.test(sw) && /mode === 'navigate'/.test(sw));
check('sw.js صفحهٔ آفلاین دارد', /OFFLINE_HTML/.test(sw));
check('sw.js نسخه‌های قدیمی کش را پاک می‌کند', /caches\.delete/.test(sw));
check('درخواست‌های غیر-GET و دامنه‌های خارجی دست‌نخورده‌اند',
  /req\.method !== 'GET'/.test(sw) && /url\.origin !== self\.location\.origin/.test(sw));

// ۴) ثبت سرویس‌ورکر
check('index.html سرویس‌ورکر را ثبت می‌کند', /serviceWorker\.register\('sw\.js'\)/.test(index));

// ۵) srcset/WebP
check('کارت محصول از aryImgAttrs استفاده می‌کند', /aryImgAttrs\(productImage/.test(components));
check('هیرو از imgAttrsFor استفاده می‌کند', /imgAttrsFor\(HERO\.image/.test(pages));
check('گالری محصول srcset دارد', /imgAttrsFor\(img, '\(max-width: 640px\) 100vw, 50vw'\)/.test(pages));
check('کاور بلاگ srcset دارد', /imgAttrsFor\(cover|imgAttrsFor\(p\.cover/.test(pages));
check('imgAttrsFor در functions.js تعریف شده', /window\.imgAttrsFor =/.test(read('assets/js/functions.js')));
check('استفاده از نسخهٔ WebP (فایل واقعی موجود)', exists('assets/images/products/phone-aria-12-480.webp'));

// ۶) ابعاد تصاویر ثابت
for (const [name, html] of [['index.html', index], ['admin.html', admin]]) {
  const imgs = html.match(/<img\b[^>]*>/g) || [];
  const noDims = imgs.filter((t) => !(/width=/.test(t) && /height=/.test(t)));
  check(`${name}: تصاویر ثابت width/height دارند (${imgs.length} تصویر)`, noDims.length === 0, noDims.slice(0, 2).join(' '));
}

console.log(`${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
