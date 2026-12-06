// ═══════════════════════════════════════════════════════════════
// تست «متن کنار لوگو» و «نقشهٔ گوگل» قابل‌ویرایش از پنل
// (brand_map.test.mjs)
//
// دو نیاز کاربر:
//   ۱) متن کنار لوگو (هدر و فوتر) از پنل عوض شود، رنگش هم قابل انتخاب باشد؛
//      اگر رنگی انتخاب نشد در دارک‌مود سفید و در لایت‌مود مشکی بماند.
//   ۲) نقشهٔ گوگل فوتر از پنل عوض شود (آدرس embed یا مختصات) و فقط دامنهٔ
//      گوگل‌مپ با https پذیرفته شود.
//
// نیازمند jsdom:  npm i -D jsdom
// اجرا:  NODE_PATH=… node --test tests/node/brand_map.test.mjs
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
  w.state.products = []; w.state.orders = []; w.state.categories = []; w.state.page = 'home';
  return w;
}

async function withStore(fn) {
  const w = bootStore();
  try { await fn(w); } finally { try { w.close(); } catch (e) {} }
}

const htmlNow = async (w) => { w.render(); await flush(w); return w.document.getElementById('app').innerHTML; };
const brandSpans = (w) => [...w.document.querySelectorAll('.ary-brand-text')];

test('متن پیش‌فرض کنار لوگو = نام فروشگاه، بدون رنگ دستی (خودکار)', async () => {
  await withStore(async (w) => {
    await htmlNow(w);
    const spans = brandSpans(w);
    assert.ok(spans.length >= 2, 'هدر و فوتر هر دو باید متن کنار لوگو داشته باشند');
    const expected = w.aryBrandText();
    assert.ok(spans.every((s) => s.textContent.trim() === expected), 'متن باید نام فروشگاه باشد');
    assert.ok(spans.every((s) => !s.getAttribute('style')), 'بدون انتخاب رنگ، هیچ style دستی نباید باشد');
  });
});

test('متن کنار لوگو از پنل عوض می‌شود (هدر و فوتر)', async () => {
  await withStore(async (w) => {
    w.state.home = { brand: { text: 'فروشگاه نمونه من', color: '' } };
    await htmlNow(w);
    const spans = brandSpans(w);
    assert.ok(spans.length >= 2);
    assert.ok(spans.every((s) => s.textContent.trim() === 'فروشگاه نمونه من'), 'هر دو جایگاه باید متن تازه را نشان دهند');
  });
});

test('رنگ انتخابی پنل روی متن می‌نشیند', async () => {
  await withStore(async (w) => {
    w.state.home = { brand: { text: 'برند من', color: '#ff8800' } };
    await htmlNow(w);
    const spans = brandSpans(w);
    assert.ok(spans.every((s) => /color:\s*#ff8800/i.test(s.getAttribute('style') || '')), 'رنگ باید inline اعمال شود');
  });
});

test('رنگ نامعتبر نادیده گرفته می‌شود (بدون تزریق CSS)', async () => {
  await withStore(async (w) => {
    w.state.home = { brand: { text: 'برند', color: 'red;background:url(javascript:alert(1))' } };
    const html = await htmlNow(w);
    assert.doesNotMatch(html, /javascript:alert/i, 'هیچ چیز تزریق نشود');
    assert.ok(brandSpans(w).every((s) => !s.getAttribute('style')), 'رنگ نامعتبر = خودکار');
  });
});

test('CSS تم: بدون رنگ، دارک سفید و لایت مشکی', () => {
  const css = rd('assets/css/theme.css');
  assert.match(css, /html\[data-aria-theme\] \.ary-brand-text \{\s*color:\s*#ffffff/i);
  assert.match(css, /html\[data-aria-theme="light"\] \.ary-brand-text \{\s*color:\s*#000000/i);
});

test('نقشهٔ پیش‌فرض فوتر بدون تنظیم پنل نمایش داده می‌شود', async () => {
  await withStore(async (w) => {
    await htmlNow(w);
    const frame = w.document.querySelector('iframe[title="موقعیت فروشگاه روی نقشه"]');
    assert.ok(frame, 'iframe نقشه باید باشد');
    assert.match(frame.getAttribute('src'), /google\.com\/maps\/embed/);
  });
});

test('نقشهٔ ثبت‌شده در پنل جای پیش‌فرض می‌نشیند', async () => {
  await withStore(async (w) => {
    w.state.home = { map: { embed: 'https://www.google.com/maps/embed?pb=CUSTOM123' } };
    await htmlNow(w);
    const src = w.document.querySelector('iframe[title="موقعیت فروشگاه روی نقشه"]').getAttribute('src');
    assert.match(src, /CUSTOM123/);
    assert.doesNotMatch(src, /Square%202/, 'نقشهٔ پیش‌فرض نباید بماند');
  });
});

test('کد کامل iframe چسبانده‌شده هم پذیرفته می‌شود (فقط src آن)', async () => {
  await withStore(async (w) => {
    w.state.home = { map: { embed: '<iframe src="https://maps.google.com/maps?q=35.7,51.5&output=embed"></iframe>' } };
    await htmlNow(w);
    const src = w.document.querySelector('iframe[title="موقعیت فروشگاه روی نقشه"]').getAttribute('src');
    assert.equal(src, 'https://maps.google.com/maps?q=35.7,51.5&output=embed');
  });
});

test('آدرس ناامن یا غیرگوگل پذیرفته نمی‌شود و نقشهٔ پیش‌فرض می‌ماند', async () => {
  await withStore(async (w) => {
    for (const bad of ['javascript:alert(1)', 'http://www.google.com/maps/embed?pb=x', 'https://evil.example/maps/embed', 'https://www.google.com/search?q=x']) {
      w.state.home = { map: { embed: bad } };
      const html = await htmlNow(w);
      assert.doesNotMatch(html, /evil\.example|javascript:alert/i, 'مقدار ناامن نباید رندر شود: ' + bad);
      assert.match(html, /google\.com\/maps\/embed/, 'نقشهٔ پیش‌فرض باید بماند: ' + bad);
    }
  });
});

test('مختصات به نقشه تبدیل می‌شود و «مخفی» نقشه را برمی‌دارد', async () => {
  await withStore(async (w) => {
    w.state.home = { map: { embed: '', coords: '35.7248, 51.5032' } };
    await htmlNow(w);
    const src = w.document.querySelector('iframe[title="موقعیت فروشگاه روی نقشه"]').getAttribute('src');
    assert.match(src, /maps\.google\.com\/maps\?q=35\.7248,51\.5032/);

    w.state.home = { map: { hidden: true } };
    await htmlNow(w);
    assert.equal(w.document.querySelector('iframe[title="موقعیت فروشگاه روی نقشه"]'), null, 'با مخفی‌کردن، نقشه نباید رندر شود');
  });
});

test('CSP هر دو صفحه دامنهٔ maps.google.com را برای iframe باز می‌کند', () => {
  for (const f of ['index.html', 'admin.html']) {
    const html = rd(f);
    const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
    const frameSrc = (csp.match(/frame-src ([^;]+)/) || [])[1] || '';
    assert.match(frameSrc, /https:\/\/maps\.google\.com/, f + ' باید maps.google.com را اجازه دهد');
  }
});

// ── سوی پنل: ورودی‌ها و دکمه‌ها ──────────────────────────────────
function bootAdminPanel() {
  const html = rd('admin.html');
  const dom = new JSDOM(html, { url: 'http://localhost:8312/admin.html', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.Element.prototype.animate = function () { return { finished: Promise.resolve(), cancel() {} }; };
  w.Image = function () {
    const self = this;
    setTimeout(() => {
      self.naturalWidth = self.naturalWidth || 1200;
      self.naturalHeight = self.naturalHeight || 800;
      if (typeof self.onload === 'function') self.onload();
    }, 0);
  };
  w.eval([...SITE_FILES, 'adminP.js'].map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  const inline = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((x) => x.trim() && !/cdn\.js|tailwind/.test(x));
  for (const code of inline) { try { w.eval(code); } catch (e) {} }
  w.__toasts = [];
  w.toast = (msg, type) => { w.__toasts.push({ msg: String(msg), type: type || 'info' }); };
  w.state.isAdmin = true; w.state.page = 'admin'; w.state.adminTab = 'home';
  w.state.products = []; w.state.orders = []; w.state.users = []; w.state.categories = [];
  return w;
}

async function withAdminPanel(fn) {
  const w = bootAdminPanel();
  try { await fn(w); } finally { try { w.close(); } catch (e) {} }
}

test('پنل: فیلد متن/رنگ کنار لوگو و بخش نقشهٔ گوگل را دارد', async () => {
  await withAdminPanel(async (w) => {
    w.render(); await flush(w);
    const app = w.document.getElementById('app');
    assert.match(app.textContent, /متن کنار لوگو/);
    assert.match(app.textContent, /رنگ متن/);
    assert.match(app.textContent, /نقشهٔ گوگل \(فوتر\)/);
    assert.ok(app.querySelector('input[type="color"]'), 'انتخابگر رنگ باید باشد');
    assert.ok(w.document.getElementById('ary-map-embed-input'), 'ورودی آدرس/کد نقشه باید باشد');
    assert.ok(w.document.getElementById('ary-map-coords-input'), 'ورودی مختصات باید باشد');
    assert.match(app.textContent, /نمایش نقشه در فوتر/);
  });
});

test('پنل: تغییر متن و رنگ در state.home.brand ذخیره و پایدار می‌شود', async () => {
  await withAdminPanel(async (w) => {
    w.render(); await flush(w);
    w.aryHomeBrandSet({ text: 'گوهر شهر', color: '#ffcc00' });
    await flush(w);
    assert.equal(w.state.home.brand.text, 'گوهر شهر');
    assert.equal(w.state.home.brand.color, '#ffcc00');
    await flush(w, 500);
    const saved = JSON.parse(w.localStorage.getItem('premium_store_state_v1') || '{}');
    assert.equal(((saved.home || {}).brand || {}).text, 'گوهر شهر');

    w.aryHomeBrandReset(); await flush(w);
    assert.equal(w.state.home.brand.text, '');
    assert.equal(w.state.home.brand.color, '', 'خودکار باید رنگ دستی را پاک کند');
  });
});

test('پنل: ذخیرهٔ نقشه از آدرس/کد iframe و ساخت نقشه از مختصات', async () => {
  await withAdminPanel(async (w) => {
    w.render(); await flush(w);
    const input = w.document.getElementById('ary-map-embed-input');
    input.value = '<iframe src="https://www.google.com/maps/embed?pb=abc123" width="600"></iframe>';
    assert.equal(w.aryHomeMapApplyUrl(), true);
    await flush(w);
    assert.match(w.state.home.map.embed, /^https:\/\/www\.google\.com\/maps\/embed\?pb=abc123/);
    assert.equal((w.state.home.map.embed.match(/iframe|<|>/g) || []).length, 0, 'فقط src نگه داشته می‌شود');

    assert.equal(w.aryHomeMapApplyUrl('https://evil.example.com/maps/embed'), false, 'دامنهٔ غیرگوگل رد می‌شود');
    assert.equal(w.__toasts.filter((t) => t.type === 'error').length >= 1, true);

    const coords = w.document.getElementById('ary-map-coords-input');
    coords.value = '35.7, 51.4';
    assert.equal(w.aryHomeMapBuild(), true);
    await flush(w);
    assert.match(w.state.home.map.embed, /maps\.google\.com\/maps\?q=35\.7,51\.4/);

    w.aryHomeMapReset(); await flush(w);
    assert.equal(w.state.home.map.embed, '');
  });
});
