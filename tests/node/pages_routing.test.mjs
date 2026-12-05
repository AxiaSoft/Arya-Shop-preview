// ═══════════════════════════════════════════════════════════════
// تست مسیرها روی زیرپوشه / هاست استاتیک (pages_routing.test.mjs)
//
// روی GitHub Pages سایت در زیرپوشه‌ای مثل /Arya-Shop-preview/ سرو می‌شود.
// اگر اپ این پیشوند را از دست بدهد، آدرس به ریشهٔ دامنه می‌پرد، تصاویر
// نسبی ۴۰۴ می‌شوند و رفرش روی مسیرهای اپ هم شکست می‌خورد. این تست‌ها
// همان سه چیز را قفل می‌کنند:
//   • تشخیص خودکار پایه از آدرس assets/js/navigation.js
//   • حالت هش روی هاست‌های استاتیک (رفرش ۴۰۴ نشود)
//   • حفظ مسیر واقعی روی هاست PHP (رفتار قبلی عوض نشود)
//
// نیازمند jsdom:  npm i -D jsdom
// اجرا:  node --test tests/node/pages_routing.test.mjs
// ═══════════════════════════════════════════════════════════════
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NAV = fs.readFileSync(path.join(ROOT, 'assets/js/navigation.js'), 'utf8');
// از require استفاده می‌کنیم تا NODE_PATH هم برای jsdom کار کند (مثل تست a11y موجود).
const { JSDOM } = createRequire(import.meta.url)('jsdom');

/**
 * صفحهٔ ساختگی با یک اسکریپت navigation.js در آدرس مشخص می‌سازد و
 * فایل را در همان پنجره اجرا می‌کند (مثل بارگذاری واقعی مرورگر).
 */
function boot(opts) {
  const { url, scriptSrc, base, hashRouting } = opts;
  const dom = new JSDOM(
    `<!doctype html><html lang="fa" dir="rtl"><body><div id="app"></div>` +
    `<script src="${scriptSrc}"></script></body></html>`,
    { url, runScripts: 'outside-only', pretendToBeVisual: true }
  );
  const w = dom.window;
  if (base !== undefined) w.ARYA_BASE_PATH = base;
  if (hashRouting !== undefined) w.ARYA_HASH_ROUTING = hashRouting;
  w.state = { page: 'home' };
  w.eval(NAV);
  // بعد از بارگذاری، مثل goTo واقعی صفحه را عوض می‌کنیم (بارگذاری اول خودش
  // مسیرهای عمومی را نادیده می‌گیرد و روی خانه می‌نشیند).
  if (opts.page && opts.page !== 'home') w.state.page = opts.page;
  return { dom, w };
}

const PAGES_DEPLOY = {
  url: 'https://axiasoft.github.io/Arya-Shop-preview/',
  scriptSrc: 'https://axiasoft.github.io/Arya-Shop-preview/assets/js/navigation.js'
};

test('پایهٔ استقرار از آدرس اسکریپت تشخیص داده می‌شود', () => {
  const { w } = boot({ ...PAGES_DEPLOY });
  assert.equal(w.aryBasePath(), '/Arya-Shop-preview');
});

test('روی GitHub Pages مسیرها هش‌اند تا رفرش ۴۰۴ نشود', () => {
  const { w } = boot({ ...PAGES_DEPLOY, page: 'shop' });
  assert.equal(w.aryHashRouting(), true);
  assert.equal(w.computeCanonicalUrl(), '#/shop');

  w.syncHistoryWithState();
  assert.equal(w.location.pathname, '/Arya-Shop-preview/', 'مسیر واقعی نباید عوض شود');
  assert.equal(w.location.hash, '#/shop');
});

test('صفحهٔ خانه روی هاست استاتیک هش اضافه نمی‌کند', () => {
  const { w } = boot({ ...PAGES_DEPLOY });
  w.history.pushState({}, '', '/Arya-Shop-preview/#/shop');
  assert.equal(w.computeCanonicalUrl(), '');
  w.syncHistoryWithState();
  assert.equal(w.location.hash, '', 'هش صفحهٔ خانه باید پاک شود');
  assert.equal(w.location.pathname, '/Arya-Shop-preview/');
});

test('روی هاست PHP همان مسیر واقعی قبلی حفظ می‌شود', () => {
  const { w } = boot({
    url: 'http://localhost/Arya-Shop-preview/shop',
    scriptSrc: '/Arya-Shop-preview/assets/js/navigation.js',
    page: 'shop'
  });
  assert.equal(w.aryBasePath(), '/Arya-Shop-preview');
  assert.equal(w.aryHashRouting(), false);
  assert.equal(w.computeCanonicalUrl(), '/Arya-Shop-preview/shop');

  w.syncHistoryWithState();
  assert.equal(w.location.pathname, '/Arya-Shop-preview/shop');
  assert.equal(w.location.hash, '');
});

test('استقرار در ریشهٔ دامنه، مسیر بدون پیشوند می‌سازد', () => {
  const { w } = boot({
    url: 'https://shop.example.com/blog',
    scriptSrc: 'https://shop.example.com/assets/js/navigation.js',
    page: 'blog'
  });
  assert.equal(w.aryBasePath(), '');
  assert.equal(w.aryHashRouting(), false);
  assert.equal(w.computeCanonicalUrl(), '/blog');
  assert.equal(w.aryRouteFromLocation().page, 'blog');
});

test('ARYA_BASE_PATH دستی بر تشخیص خودکار مقدم است', () => {
  const { w } = boot({ ...PAGES_DEPLOY, base: '/custom/', hashRouting: false, page: 'cart' });
  assert.equal(w.aryBasePath(), '/custom');
  assert.equal(w.computeCanonicalUrl(), '/custom/cart');
});

test('ورود مستقیم با #/article/<id> مقاله را نگه می‌دارد و لینک را حفظ می‌کند', () => {
  const { w } = boot({
    ...PAGES_DEPLOY,
    url: 'https://axiasoft.github.io/Arya-Shop-preview/#/article/7'
  });
  w.applyUrlToState();
  assert.equal(w.state.page, 'article');
  assert.equal(String(w.state.blogActiveId), '7');
  assert.equal(w.computeCanonicalUrl(), '#/article/7');
});

test('رفرش روی #/shop صفحه را نگه می‌دارد (بعد از ۴۰۴ هم)', () => {
  for (const page of ['shop', 'cart', 'blog', 'about']) {
    const { w } = boot({
      ...PAGES_DEPLOY,
      url: 'https://axiasoft.github.io/Arya-Shop-preview/#/' + page
    });
    assert.equal(w.state.page, page, 'هش #/' + page + ' باید بعد از بارگذاری بماند');
  }
});

test('لینک‌های قدیمی #/… همچنان کار می‌کنند', () => {
  const map = { '#/shop': 'shop', '#/cart': 'cart', '#/checkout': 'checkout', '#/login': 'login', '#/profile': 'profile' };
  for (const [hash, page] of Object.entries(map)) {
    const { w } = boot({
      ...PAGES_DEPLOY,
      url: 'https://axiasoft.github.io/Arya-Shop-preview/' + hash
    });
    w.applyUrlToState();
    assert.equal(w.state.page, page, 'هش ' + hash + ' باید صفحهٔ ' + page + ' را بدهد');
  }
});

test('آدرس محصول با query در هش، صفحه را درست می‌خواند', () => {
  const { w } = boot({
    ...PAGES_DEPLOY,
    url: 'https://axiasoft.github.io/Arya-Shop-preview/#/product?id=3'
  });
  assert.equal(w.aryRouteFromLocation().page, 'product');
});
