// ═══════════════════════════════════════════════════════════════
// تست ویترین: تصاویر هوم/اسلایدر/لوگو از پنل خوانده شوند
// (home_media_customize.test.mjs)
//
// مدیر باید بتواند تصویر هیرو، اسلایدهای اسلایدر، بنر پایانی و لوگوهای
// هدر/فوتر/شبکه‌های اجتماعی را از تب «صفحه اصلی» عوض کند؛ این تست ثابت
// می‌کند ویترین همان مقدار را نشان می‌دهد و در نبودِ مقدار، پیش‌فرض‌ها
// دست‌نخورده می‌مانند.
//
// نیازمند jsdom:  npm i -D jsdom
// اجرا:  NODE_PATH=… node --test tests/node/home_media_customize.test.mjs
// ═══════════════════════════════════════════════════════════════
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const { JSDOM } = require('jsdom');

const SITE_FILES = ['Arya_api.js', 'Arya_db.js', 'configuration.js', 'global_state_management.js', 'functions.js',
  'navigation.js', 'toast_notifications.js', 'crud_operations_products.js', 'crud_operations_orders.js',
  'map_picker.js', 'components.js', 'confirm_modal.js', 'wp_editor.js', 'pages.js'];

const flush = (w, ms = 90) => new Promise((r) => setTimeout(r, ms));

function bootStore() {
  const html = rd('index.html');
  const dom = new JSDOM(html, { url: 'http://localhost:8312/index.html', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.Element.prototype.animate = function () { return { finished: Promise.resolve(), cancel() {} }; };
  w.eval(SITE_FILES.map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  w.state.products = [];
  w.state.orders = [];
  w.state.categories = [];
  w.state.page = 'home';
  return w;
}

async function withStore(fn) {
  const w = bootStore();
  try { await fn(w); } finally { try { w.close(); } catch (e) {} }
}

const htmlNow = async (w) => { w.render(); await flush(w); return w.document.getElementById('app').innerHTML; };

const IMG = {
  hero: 'data:image/png;base64,HEROAAAA',
  slide1: 'data:image/png;base64,SLIDEAAA1',
  slide2: 'data:image/png;base64,SLIDEAAA2',
  cta: 'data:image/png;base64,CTAAAAAA',
  header: 'data:image/png;base64,HEADLOGO',
  footer: 'data:image/png;base64,FOOTLOGO',
  instagram: 'data:image/png;base64,INSTAICO'
};

test('بدون سفارشی‌سازی، تصاویر پیش‌فرض سایت نمایش داده می‌شوند', async () => {
  await withStore(async (w) => {
    const html = await htmlNow(w);
    assert.match(html, /assets\/img\/home\/hero-slide-1\.jpg/, 'اسلاید پیش‌فرض باید باشد');
    assert.match(html, /assets\/img\/home\/cta-banner\.jpg/, 'بنر پایانی پیش‌فرض باید باشد');
    assert.match(html, /assets\/img\/logo\/logo\.png/, 'لوگوی پیش‌فرض هدر باید باشد');
    assert.match(html, /assets\/img\/logo\/instagram\.png/, 'آیکون اینستاگرام پیش‌فرض باید باشد');
  });
});

test('اسلایدهای آپلودی جای اسلایدر پیش‌فرض می‌نشینند', async () => {
  await withStore(async (w) => {
    w.state.home = { slides: [{ img: IMG.slide1, link: 'shop' }, { img: IMG.slide2, link: 'shop' }] };
    const html = await htmlNow(w);
    assert.ok(html.includes(IMG.slide1) && html.includes(IMG.slide2), 'هر دو اسلاید سفارشی باید رندر شوند');
    assert.doesNotMatch(html, /hero-slide-1\.jpg/, 'اسلاید پیش‌فرض نباید بماند');
    assert.match(html, /ary-hero-slide/, 'کلاس اسلایدر باید حفظ شود');
  });
});

test('لوگوی هدر/فوتر و آیکون‌های شبکه‌های اجتماعی از پنل می‌آیند', async () => {
  await withStore(async (w) => {
    w.state.home = { logos: { header: IMG.header, footer: IMG.footer, instagram: IMG.instagram } };
    const html = await htmlNow(w);
    assert.ok(html.includes(IMG.header), 'لوگوی هدر باید سفارشی باشد');
    assert.ok(html.includes(IMG.footer), 'لوگوی فوتر باید سفارشی باشد');
    assert.ok(html.includes(IMG.instagram), 'آیکون اینستاگرام باید سفارشی باشد');
    assert.match(html, /assets\/img\/logo\/telegram\.png/, 'آیکون تنظیم‌نشده باید پیش‌فرض بماند');
    assert.match(html, /assets\/img\/logo\/whatsapp\.png/, 'آیکون تنظیم‌نشده باید پیش‌فرض بماند');
  });
});

test('تصویر بنر پایانی از پنل می‌آید', async () => {
  await withStore(async (w) => {
    w.state.home = { cta: { image: IMG.cta } };
    const html = await htmlNow(w);
    assert.ok(html.includes(IMG.cta), 'بنر سفارشی باید رندر شود');
    assert.doesNotMatch(html, /cta-banner\.jpg/, 'بنر پیش‌فرض نباید بماند');
  });
});

test('تصویر ثابت هیرو و تصویر بلوک معرفی هم از پنل می‌آیند', async () => {
  await withStore(async (w) => {
    w.state.home = { hero: { image: IMG.hero } };
    w.state.aboutBlocks = [{ id: 'a1', title: 'بلوک', text: '', image: IMG.slide1, stat_n: '', stat_l: '' }];
    const html = await htmlNow(w);
    assert.ok(html.includes(IMG.hero), 'تصویر هیرو باید سفارشی باشد');
    assert.ok(html.includes(IMG.slide1), 'تصویر بلوک معرفی باید سفارشی باشد');
  });
});

test('مقدار خالی لوگو یعنی همان فایل پیش‌فرض (شکستن سایت ممنوع)', async () => {
  await withStore(async (w) => {
    w.state.home = { logos: { header: '', footer: '' } };
    const html = await htmlNow(w);
    assert.match(html, /assets\/img\/logo\/logo\.png/, 'لوگو خالی نباید تصویر را حذف کند');
    assert.doesNotMatch(html, /src=""/, 'هیچ img خالی نباید ساخته شود');
  });
});
