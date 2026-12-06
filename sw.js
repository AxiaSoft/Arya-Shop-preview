/* ── Service Worker فروشگاه آریا ────────────────────────────────────────────
 * هدف: بازدید دوم تقریباً بدون شبکه (CSS/JS/فونت/تصاویر از کش) و صفحهٔ
 * آفلاین به‌جای «خطای شبکه» وقتی اینترنت قطع است.
 *
 * استراتژی‌ها:
 *   • ناوبری (HTML): network-first با مهلت ۴ ثانیه → کش → پاسخ آفلاین
 *   • دارایی‌های استاتیک: stale-while-revalidate (سریع + به‌روزرسانی پس‌زمینه)
 *   • درخواست‌های غیر-GET و دامنه‌های خارجی (API، نقشه، درگاه): دست‌نخورده
 *
 * به‌روزرسانی: CACHE_VERSION را با هر انتشار عوض کنید (همان استمپ HTMLها).
 */
const CACHE_VERSION = 'arya-v20261022z23';
const PRECACHE = [
  './',
  './index.html',
  './404.html',
  './assets/css/fonts.css',
  './assets/css/tailwind.css',
  './assets/css/style.css',
  './assets/css/ds.css',
  './assets/css/theme.css',
  './assets/fonts/Vazirmatn-var.woff2',
  './assets/js/Arya_api.js',
  './assets/js/Arya_db.js',
  './assets/js/configuration.js',
  './assets/js/global_state_management.js',
  './assets/js/functions.js',
  './assets/js/navigation.js',
  './assets/js/toast_notifications.js',
  './assets/js/crud_operations_products.js',
  './assets/js/crud_operations_orders.js',
  './assets/js/img_variants.js',
  './assets/js/components.js',
  './assets/js/map_picker.js',
  './assets/js/confirm_modal.js',
  './assets/js/pages.js',
  './assets/js/site_info.js',
  './assets/img/logo/logo.png',
];

const OFFLINE_HTML = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>آفلاین | فروشگاه آریا</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
font-family:Vazirmatn,Tahoma,sans-serif;background:#060c1e;color:#fff;text-align:center;padding:24px}
.c{max-width:420px}h1{font-size:1.5rem;margin:0 0 .6rem}p{color:rgba(255,255,255,.75);line-height:2}
a{display:inline-block;margin-top:1.2rem;background:#2563eb;color:#fff;text-decoration:none;
padding:.8rem 1.4rem;border-radius:1rem;font-weight:800}</style></head>
<body><div class="c"><h1>اتصال اینترنت قطع است</h1>
<p>صفحه‌های بازدیدشده و تصاویر از حافظهٔ مرورگر نمایش داده می‌شوند. برای ادامه، اتصال را بررسی کنید.</p>
<a href="./index.html">تلاش دوباره</a></div></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      // هر فایل جداگانه تا یک ۴۰۴ کل نصب را خراب نکند
      await Promise.all(
        PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {}))
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING' || (event.data && event.data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
});

function isStaticAsset(url) {
  return /\.(?:css|js|mjs|woff2?|ttf|otf|png|jpe?g|webp|avif|gif|svg|ico)$/i.test(url.pathname);
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const fresh = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
    ]);
    if (fresh && fresh.ok) cache.put(request, fresh.clone()).catch(() => {});
    return fresh;
  } catch (err) {
    const cached = (await cache.match(request)) || (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    return new Response(OFFLINE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then((res) => {
      if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
      return res;
    })
    .catch(() => null);
  return cached || (await network) || new Response('', { status: 504 });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // API/نقشه/درگاه را دست نزن

  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (isStaticAsset(url)) {
    event.respondWith(staleWhileRevalidate(req));
  }
});
