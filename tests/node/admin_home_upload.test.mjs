// ═══════════════════════════════════════════════════════════════
// تست آپلود تصویر صفحهٔ اصلی + پیام خوشامدگویی داشبورد
// (admin_home_upload.test.mjs)
//
// دو نیاز کاربر را قفل می‌کند:
//   ۱) در «صفحه اصلی» پنل، تصویر با آپلود از دستگاه انتخاب شود
//      (نه با چسباندن لینک) و فایل فشرده/اعتبارسنجی شود.
//   ۲) داشبورد برای هر کسی که لاگین کرده (مالک/مدیر/نمایشی) پیام
//      خوشامدگویی با نام و نقش او نشان دهد.
//
// نیازمند jsdom:  npm i -D jsdom
// اجرا:  NODE_PATH=… node --test tests/node/admin_home_upload.test.mjs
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
  'map_picker.js', 'components.js', 'confirm_modal.js', 'wp_editor.js', 'pages.js', 'adminP.js'];

const flush = (w, ms = 80) => new Promise((r) => setTimeout(r, ms));

function bootAdmin() {
  const html = rd('admin.html');
  const dom = new JSDOM(html, { url: 'http://localhost:8312/admin.html', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.Element.prototype.animate = function () { return { finished: Promise.resolve(), cancel() {} }; };
  // تصویرساز جعلی: jsdom تصویر را دیکود نمی‌کند، پس اندازه را خودمان می‌دهیم.
  w.Image = function () {
    const self = this;
    setTimeout(() => {
      self.naturalWidth = self.naturalWidth || 1200;
      self.naturalHeight = self.naturalHeight || 800;
      if (typeof self.onload === 'function') self.onload();
    }, 0);
  };

  w.eval(SITE_FILES.map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  const inline = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((x) => x.trim() && !/cdn\.js|tailwind/.test(x));
  for (const code of inline) { try { w.eval(code); } catch (e) {} }

  // جاسوس پیام‌ها بعد از بارگذاری اسکریپت‌ها (وگرنه toast خودِ سایت جایگزین می‌شود)
  w.__toasts = [];
  w.toast = (msg, type) => { w.__toasts.push({ msg: String(msg), type: type || 'info' }); };

  w.state.isAdmin = true;
  w.state.page = 'admin';
  w.state.adminTab = 'home';
  w.state.products = [];
  w.state.orders = [];
  w.state.users = [];
  w.state.categories = [];
  return w;
}

/** پنجرهٔ پنل می‌سازد، بدنهٔ تست را اجرا و بعد پنجره را می‌بندد (تایمرها نبند). */
async function withAdmin(fn) {
  const w = bootAdmin();
  try { await fn(w); } finally { try { w.close(); } catch (e) {} }
}

const fakeFile = (w, bytes, name, type) => new w.File([new Uint8Array(bytes)], name, { type });
const bodyText = (w) => w.document.getElementById('app').textContent;

test('بخش «صفحه اصلی» به‌جای لینک، آپلود تصویر دارد', async () => {
  await withAdmin(async (w) => {
    w.render(); await flush(w);
    const app = w.document.getElementById('app');
    const imageInputs = [...app.querySelectorAll('input[type="file"]')].filter((i) => /image/.test(i.getAttribute('accept') || ''));
    assert.ok(imageInputs.length >= 4, 'هیرو + سه بلوک معرفی باید انتخاب فایل داشته باشند (یافت‌شده: ' + imageInputs.length + ')');
    assert.equal(app.textContent.includes('آدرس تصویر پس‌زمینه'), false, 'فیلد «آدرس» نباید ورودی اصلی باشد');
    assert.equal(app.querySelectorAll('input[placeholder^="https://… یا assets"]').length, 0);
    w.aryHomeUrlToggle('hero'); await flush(w);
    assert.equal(w.document.querySelectorAll('input[placeholder^="https://… یا assets"]').length, 1, 'آدرس اختیاری باید در دسترس بماند');
  });
});

test('آپلود تصویر هیرو، فایل را در state.home می‌نشاند', async () => {
  await withAdmin(async (w) => {
    w.render(); await flush(w);
    w.aryHomeHeroImg({ files: [fakeFile(w, 2048, 'hero.png', 'image/png')], value: 'x' });
    await flush(w, 150);
    const img = String((w.state.home && w.state.home.hero && w.state.home.hero.image) || '');
    assert.match(img, /^data:image\/png;base64,/, 'تصویر باید به شکل data URL ذخیره شود');
    assert.ok(w.__toasts.some((t) => t.type === 'success'), 'باید پیام موفقیت نشان دهد');
  });
});

test('تصویر بلوک معرفی هم آپلود می‌شود', async () => {
  await withAdmin(async (w) => {
    w.render(); await flush(w);
    w.aryHomeBlkImg(1, { files: [fakeFile(w, 1024, 'about.jpg', 'image/jpeg')], value: '' });
    await flush(w, 150);
    const blocks = w.state.aboutBlocks || [];
    assert.match(String((blocks[1] && blocks[1].image) || ''), /^data:image\/jpeg;base64,/);
  });
});

test('فایل غیرتصویری یا بیش از حد بزرگ رد می‌شود', async () => {
  await withAdmin(async (w) => {
    w.render(); await flush(w);
    w.__toasts = [];
    w.aryHomeHeroImg({ files: [fakeFile(w, 512, 'note.pdf', 'application/pdf')], value: '' });
    await flush(w);
    assert.ok(w.__toasts.some((t) => t.type === 'error' && /تصویری/.test(t.msg)), 'فایل غیرتصویری باید رد شود');
    assert.equal(w.state.home && w.state.home.hero && w.state.home.hero.image, undefined);

    w.__toasts = [];
    w.aryHomeHeroImg({ files: [{ name: 'huge.jpg', type: 'image/jpeg', size: 20 * 1024 * 1024 }], value: '' });
    await flush(w);
    assert.ok(w.__toasts.some((t) => t.type === 'error' && /مگابایت/.test(t.msg)), 'فایل بزرگ باید رد شود');
  });
});

test('داشبورد به مالک/مدیر خوش‌آمد می‌گوید (نام + نقش)', async () => {
  await withAdmin(async (w) => {
    w.state.user = { name: 'مریم رضایی', email: 'maryam@shop.ir', phone: '09120000000', role: 'superadmin' };
    w.state.adminTab = 'dashboard';
    w.render(); await flush(w, 120);
    const body = bodyText(w);
    assert.match(body, /خوش آمدید، مریم رضایی/);
    assert.match(body, /مالک \/ مدیر اصلی/);
    assert.match(body, /maryam@shop\.ir/);
  });
});

test('مدیر عادی «مدیر» و حساب دمو «حساب نمایشی» دیده می‌شود', async () => {
  await withAdmin(async (w) => {
    w.state.user = { name: 'حسین', email: 'hossein@shop.ir', role: 'admin' };
    w.state.adminTab = 'dashboard';
    w.render(); await flush(w, 120);
    let body = bodyText(w);
    assert.match(body, /خوش آمدید، حسین/);
    assert.match(body, /مدیر/);

    w.state.user = { name: 'مدیر دمو', email: 'demo@arya.local', role: 'superadmin' };
    w.render(); await flush(w, 120);
    body = bodyText(w);
    assert.match(body, /حساب نمایشی/);
    assert.match(body, /همین مرورگر/);
  });
});

test('بدون هویت هم داشبورد پیام خوشامدگویی امن نشان می‌دهد', async () => {
  await withAdmin(async (w) => {
    w.state.user = null;
    w.state.currentUser = null;
    w.state.adminTab = 'dashboard';
    w.render(); await flush(w, 120);
    assert.match(bodyText(w), /خوش\s*آمدید، مدیر/);
  });
});

test('اسلایدر، بنر پایانی و لوگوها هم در همان تب آپلود دارند', async () => {
  await withAdmin(async (w) => {
    w.render(); await flush(w);
    const app = w.document.getElementById('app');
    const txt = app.textContent;
    assert.match(txt, /اسلایدر صفحهٔ اصلی/);
    assert.match(txt, /بنر پایانی \(CTA\)/);
    assert.match(txt, /لوگوها و متن کنار لوگو/);
    // هیرو ۱ + اسلاید پیش‌فرض ۲ + CTA ۱ + بلوک معرفی ۳ + لوگو ۵ = ۱۲
    assert.equal(app.querySelectorAll('input[type="file"]').length, 12);
  });
});

test('آپلود روی اسلاید پیش‌فرض، فهرست را می‌سازد و جایگزین می‌کند', async () => {
  await withAdmin(async (w) => {
    w.render(); await flush(w);
    w.aryHomeSlideImg(0, { files: [fakeFile(w, 900, 's1.png', 'image/png')], value: '' });
    await flush(w, 150);
    const slides = w.state.home.slides || [];
    assert.equal(slides.length, 2, 'هر دو اسلاید پیش‌فرض باید ماده‌ی‌یافته بمانند');
    assert.match(String(slides[0].img), /^data:image\/png;base64,/);
    assert.match(String(slides[1].img), /hero-slide-2/, 'اسلاید دوم باید همان پیش‌فرض باشد');

    w.aryHomeSlideAdd(); await flush(w);
    assert.equal((w.state.home.slides || []).length, 3);
    w.aryHomeSlideDel(0); await flush(w);
    assert.equal((w.state.home.slides || []).length, 2);
    w.aryHomeSlidesReset(); await flush(w);
    assert.equal(w.state.home.slides, null, 'بازنشانی باید اسلایدر را به پیش‌فرض برگرداند');
  });
});

test('آپلود لوگو و بنر پایانی در state می‌نشیند', async () => {
  await withAdmin(async (w) => {
    w.render(); await flush(w);
    w.aryHomeLogoImg('header', { files: [fakeFile(w, 700, 'logo.png', 'image/png')], value: '' });
    await flush(w, 150);
    assert.match(String(w.state.home.logos.header), /^data:image\/png;base64,/);
    w.aryHomeLogoReset('header'); await flush(w);
    assert.equal(w.state.home.logos.header, '', 'بازگشت به پیش‌فرض یعنی مقدار خالی');

    w.aryHomeCtaImg({ files: [fakeFile(w, 800, 'cta.jpg', 'image/jpeg')], value: '' });
    await flush(w, 150);
    assert.match(String(w.state.home.cta.image), /^data:image\/jpeg;base64,/);
  });
});

test('محتوای صفحهٔ اصلی (با تصویر آپلودی) بعد از رفرش می‌ماند', () => {
  const gs = rd('assets/js/global_state_management.js');
  const keys = gs.slice(gs.indexOf('PERSIST_KEYS'), gs.indexOf('];', gs.indexOf('PERSIST_KEYS')));
  assert.match(keys, /'home'/);
  assert.match(keys, /'aboutBlocks'/);
});
