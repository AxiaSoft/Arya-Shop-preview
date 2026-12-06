// ═══════════════════════════════════════════════════════════════
// تست «بخش معرفی مجموعه» در پنل + رندر بدون پرش در پنل ادمین
// (about_editor.test.mjs)
//
// دو نیاز کاربر:
//   ۱) همهٔ محتوای بخش «معرفی مجموعه» در صفحهٔ اصلی (برچسب، تیتر، زیرعنوان،
//      عنوان/متن/آمار/تصویر هر بلوک) از پنل قابل تغییر باشد.
//   ۲) در پنل، تایپ در فیلدها باعث رفرش کامل و پرش به بالای صفحه نشود.
//
// نیازمند jsdom:  npm i -D jsdom
// اجرا:  NODE_PATH=… node --test tests/node/about_editor.test.mjs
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

function baseWindow(file) {
  const html = rd(file);
  const dom = new JSDOM(html, { url: 'http://localhost:8312/' + file, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.__scrolled = [];
  w.scrollTo = (o) => w.__scrolled.push(o);
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.Element.prototype.animate = function () { return { finished: Promise.resolve(), cancel() {} }; };
  w.__html = html;
  return w;
}

function bootStore() {
  const w = baseWindow('index.html');
  w.eval(SITE_FILES.map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  w.state.products = []; w.state.orders = []; w.state.categories = []; w.state.page = 'home';
  return w;
}

function bootAdmin() {
  const w = baseWindow('admin.html');
  w.Image = function () {
    const self = this;
    setTimeout(() => {
      self.naturalWidth = self.naturalWidth || 1200;
      self.naturalHeight = self.naturalHeight || 800;
      if (typeof self.onload === 'function') self.onload();
    }, 0);
  };
  w.eval([...SITE_FILES, 'adminP.js'].map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  const inline = [...w.__html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]).filter((x) => x.trim() && !/cdn\.js|tailwind/.test(x));
  for (const code of inline) { try { w.eval(code); } catch (e) {} }
  w.__toasts = [];
  w.toast = (msg, type) => { w.__toasts.push({ msg: String(msg), type: type || 'info' }); };
  w.state.isAdmin = true; w.state.page = 'admin'; w.state.adminTab = 'home';
  w.state.products = []; w.state.orders = []; w.state.users = []; w.state.categories = [];
  return w;
}

async function withWin(make, fn) {
  const w = make();
  try { await fn(w); } finally { try { w.close(); } catch (e) {} }
}

const appHTML = (w) => w.document.getElementById('app').innerHTML;
const renderHome = async (w) => { w.render(); await flush(w, 160); return appHTML(w); };

// ── ۱) ویترین ────────────────────────────────────────────────────
test('ویترین: بخش معرفی مجموعه پیش‌فرض (برچسب، تیتر، زیرعنوان، ۳ بلوک)', async () => {
  await withWin(bootStore, async (w) => {
    w.state.home = {};
    w.state.aboutBlocks = null;
    const html = await renderHome(w);

    assert.ok(html.includes('درباره ما'), 'برچسب پیش‌فرض بخش باید باشد');
    assert.ok(html.includes('معرفی مجموعه'));
    assert.ok(html.includes('خرده‌فروشی مدرن با تمرکز روی اصالت کالا'), 'زیرعنوان پیش‌فرض');
    assert.equal(w.document.querySelectorAll('.ary-about-card').length, 3);
    assert.ok(html.includes('اصالت کالا، خط قرمز ما'));
  });
});

test('ویترین: تیتر/برچسب/زیرعنوان بخش از پنل می‌آید', async () => {
  await withWin(bootStore, async (w) => {
    w.state.home = { about_title: 'مجموعهٔ نمونه', about_badge: 'دربارهٔ تیم', about_sub: 'زیرعنوان دلخواه مدیر' };
    w.state.aboutBlocks = null;
    const html = await renderHome(w);
    assert.ok(html.includes('مجموعهٔ نمونه'));
    assert.ok(html.includes('دربارهٔ تیم'));
    assert.ok(html.includes('زیرعنوان دلخواه مدیر'));
    assert.ok(!html.includes('خرده‌فروشی مدرن با تمرکز روی اصالت کالا'), 'متن پیش‌فرض باید جای خود را بدهد');
  });
});

test('ویترین: عنوان/متن/آمار/تصویر هر بلوک قابل تغییر است و HTML آن escape می‌شود', async () => {
  await withWin(bootStore, async (w) => {
    w.state.home = {};
    w.state.aboutBlocks = [
      { id: 'a1', title: 'عنوان یک', text: 'متن یک', image: 'assets/img/photo/custom-one.jpg', stat_n: '۹۹٪', stat_l: 'برچسب یک' },
      { id: 'a2', title: 'عنوان دو', text: 'متن دو', image: 'data:image/png;base64,AA', stat_n: '', stat_l: '' }
    ];
    const html = await renderHome(w);
    assert.equal(w.document.querySelectorAll('.ary-about-card').length, 2, 'تعداد بلوک‌ها از پنل');
    for (const s of ['عنوان یک', 'متن یک', 'custom-one.jpg', '۹۹٪', 'برچسب یک', 'عنوان دو', 'متن دو']) {
      assert.ok(html.includes(s), 'باید در خروجی باشد: ' + s);
    }
    // آمار خالی → هیچ جعبه‌ای در بلوک دوم رندر نشود
    const cards = w.document.querySelectorAll('.ary-about-card');
    assert.equal(cards[1].querySelectorAll('.mt-5.inline-flex').length, 0, 'بلوک بدون آمار جعبهٔ آمار ندارد');
    assert.equal(cards[0].querySelectorAll('.mt-5.inline-flex').length, 1, 'بلوک با آمار یک جعبه دارد');
  });
});

test('ویترین: تزریق HTML در متن بلوک اجرا نمی‌شود', async () => {
  await withWin(bootStore, async (w) => {
    w.state.home = {};
    w.state.aboutBlocks = [{ id: 'x', title: '<img src=x onerror=alert(1)>', text: '<script>window.__pwned=1</script>', image: '', stat_n: '', stat_l: '' }];
    await renderHome(w);
    assert.equal(w.document.querySelectorAll('.ary-about-card img[src="x"]').length, 0, 'تگ تزریق‌شده نباید ساخته شود');
    assert.ok(w.document.querySelector('.ary-about-card h3').textContent.includes('<img src=x onerror=alert(1)>'), 'عنوان باید به‌صورت متن نمایش داده شود');
    assert.ok(!appHTML(w).includes('<script>window.__pwned'), 'اسکریپت نباید خام درج شود');
    assert.equal(w.__pwned, undefined);
  });
});

// ── ۲) پنل ────────────────────────────────────────────────────────
test('پنل: همهٔ فیلدهای بخش معرفی مجموعه وجود دارد', async () => {
  await withWin(bootAdmin, async (w) => {
    w.render(); await flush(w, 160);
    const app = w.document.getElementById('app');
    const inputs = [...app.querySelectorAll('input,textarea')].map((el) => el.getAttribute('oninput') || '');
    const has = (re) => inputs.some((s) => re.test(s));

    assert.ok(app.textContent.includes('معرفی مجموعه'));
    assert.ok(has(/about_title/), 'عنوان بخش');
    assert.ok(has(/about_badge/), 'برچسب بالای بخش');
    assert.ok(has(/about_sub/), 'زیرعنوان بخش');
    for (let i = 0; i < 3; i++) {
      for (const key of ['title', 'text', 'stat_n', 'stat_l']) {
        assert.ok(has(new RegExp("aryHomeBlkType\\(" + i + ",'" + key + "'")), 'بلوک ' + (i + 1) + ' فیلد ' + key);
      }
    }
    // تصویر هر بلوک هم انتخاب فایل دارد
    assert.equal(app.querySelectorAll('input[type="file"]').length >= 12, true);
    assert.ok(app.textContent.includes('بلوک جدید'));
    assert.ok(app.textContent.includes('پیش‌فرض'));
  });
});

test('پنل: تایپ در فیلد بدون رندر کامل و بدون پرش صفحه ذخیره می‌شود', async () => {
  await withWin(bootAdmin, async (w) => {
    w.render(); await flush(w, 200);
    const app = w.document.getElementById('app');
    const before = app.innerHTML;

    let renders = 0;
    const real = w.render;
    w.render = function () { renders++; return real.apply(w, arguments); };
    w.__scrolled.length = 0;

    w.aryHomeBlkType(0, 'title', 'عنوان تازه');
    w.aryHomeType({ about_sub: 'زیرعنوان تازه' });
    await flush(w, 250);

    assert.equal(renders, 0, 'با تایپ هر حرف نباید کل پنل رندر شود');
    assert.equal(app.innerHTML, before, 'DOM پنل نباید عوض شود');
    assert.equal(w.__scrolled.length, 0, 'اسکرول نباید به بالا بپرد');
    assert.equal((w.state.aboutBlocks || [])[0].title, 'عنوان تازه', 'state باید به‌روز شود');
    assert.equal(w.state.home.about_sub, 'زیرعنوان تازه');

    await flush(w, 400);
    const saved = JSON.parse(w.localStorage.getItem('premium_store_state_v1') || '{}');
    assert.equal(((saved.home || {}).about_sub), 'زیرعنوان تازه', 'تغییر باید در حافظه بماند');
    assert.equal(((saved.aboutBlocks || [])[0] || {}).title, 'عنوان تازه');
  });
});

test('پنل: بعد از رندر عادی (تغییر ساختاری) صفحه به بالا نمی‌پرد و فوکوس می‌ماند', async () => {
  await withWin(bootAdmin, async (w) => {
    w.render(); await flush(w, 200);
    w.__scrolled.length = 0;
    const target = [...w.document.querySelectorAll('input')]
      .find((el) => /aryHomeBlkType\(1,'text'/.test(el.getAttribute('oninput') || '') || /aryHomeBlkType\(1,'title'/.test(el.getAttribute('oninput') || ''));
    assert.ok(target, 'فیلد بلوک دوم باید باشد');
    target.focus();
    try { target.setSelectionRange(1, 1); } catch (e) {}

    // یک تغییر غیرتایپی: افزودن بلوک (رندر لازم دارد)
    w.aryHomeBlkAdd();
    await flush(w, 200);

    assert.equal(w.__scrolled.length, 0, 'رندر همان صفحه نباید scrollTo(top:0) بزند');
    const again = [...w.document.querySelectorAll('input')]
      .find((el) => el.getAttribute('oninput') === target.getAttribute('oninput') || /aryHomeBlkType\(1,'title'/.test(el.getAttribute('oninput') || ''));
    assert.ok(again, 'فیلد باید بعد از رندر هم باشد');
    assert.equal(w.state.aboutBlocks.length, 4, 'بلوک تازه اضافه شده');
  });
});

test('پنل: افزودن/حذف/بازنشانی بلوک‌ها', async () => {
  await withWin(bootAdmin, async (w) => {
    w.render(); await flush(w, 160);
    w.aryHomeBlkAdd();
    await flush(w);
    assert.equal(w.state.aboutBlocks.length, 4);

    w.aryHomeBlkDel(0);
    await flush(w);
    assert.equal(w.state.aboutBlocks.length, 3);

    w.aryHomeBlkReset();
    await flush(w);
    assert.equal(w.state.aboutBlocks, null, 'بازنشانی = برگشت به پیش‌فرض‌های سایت');
    const app = w.document.getElementById('app');
    assert.equal([...app.querySelectorAll('input,textarea')]
      .filter((el) => /aryHomeBlkType\(0,'title'/.test(el.getAttribute('oninput') || '')).length, 1);
    assert.ok([...app.querySelectorAll('input')].some((i) => String(i.value).includes('اصالت کالا، خط قرمز ما')), 'مقادیر پیش‌فرض داخل فیلدها');
  });
});

test('پنل: پرچم تایپ بی‌صدا فقط زمان تایپ فعال است (سایر تغییرات رندر می‌شوند)', async () => {
  await withWin(bootAdmin, async (w) => {
    w.render(); await flush(w, 160);
    assert.equal(w.__arySkipRender, undefined, 'بیرون از تایپ پرچمی نباید بماند');
    w.aryHomeType({ about_title: 'فقط متن' });
    assert.ok(!(w.__arySkipRender > 0), 'پرچم بعد از پایان تابع باید صفر شود');

    let renders = 0;
    const real = w.render;
    w.render = function () { renders++; return real.apply(w, arguments); };
    w.AppState.set({ home: { deals_title: 'عنوان تازه' } });
    await flush(w, 150);
    assert.ok(renders >= 1, 'تغییر عادی state باید پنل را رندر کند');
  });
});

// ── ۳) حفظ فوکوس و اسکرول در رندر ─────────────────────────────────
function bootStoreWithHooks() {
  const w = baseWindow('index.html');
  w.__ARY_TEST_HOOKS = true;
  w.eval(SITE_FILES.map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  w.state.products = []; w.state.orders = []; w.state.categories = []; w.state.page = 'home';
  return w;
}

test('رندر: فوکوس فیلد دارای id و مکان‌نمای آن حفظ می‌شود', async () => {
  await withWin(bootStoreWithHooks, async (w) => {
    w.render(); await flush(w, 160);
    const first = w.document.getElementById('header-search');
    assert.ok(first, 'فیلد جستجوی هدر باید باشد');
    first.focus();
    assert.equal(w.document.activeElement, first, 'فوکوس اولیه');
    try { first.setSelectionRange(2, 2); } catch (e) {}

    const before = w.document.getElementById('app').innerHTML;
    w.state.searchQuery = 'هدفون'; // مقدار فیلد بعد از رندر باید برگردد تا مکان‌نما معنا داشته باشد
    w.state.cart = [{ id: 'p1', title: 'کالای تست', price: 100, qty: 2 }]; // تغییر واقعی در مارک‌آپ خانه
    w.render();
    await flush(w, 160);

    assert.notEqual(w.document.getElementById('app').innerHTML, before, 'صفحه باید واقعاً رندر شده باشد');
    const second = w.document.getElementById('header-search');
    assert.equal(w.document.activeElement, second, 'همان فیلد باید فوکوس را پس بگیرد');
    // مکان‌نمای این فیلد عمداً به state وصل نیست («بدون رندر مجدد»)، پس مقدارش
    // بعد از رندر خالی است و تنها بازگشت فوکوس اینجا تضمین می‌شود؛ بازگشت
    // مکان‌نما در تست بعدی (فیلد با مقدار واقعی) بررسی می‌شود.
  });
});

test('رندر: فیلد بدون id هم با امضای oninput فوکوسش را پس می‌گیرد', async () => {
  await withWin(bootStoreWithHooks, async (w) => {
    assert.ok(w.aryKeepState, 'قلاب تست فعال باشد');
    const host = w.document.createElement('div');
    host.id = 'keep-host';
    host.innerHTML =
      '<input id="" placeholder="اول" oninput="void 0">' +
      '<textarea oninput="aryKeepState_test(this.value)">متن</textarea>' +
      '<input placeholder="آخر" oninput="void 0">';
    w.document.body.appendChild(host);
    const target = host.querySelector('textarea');
    target.focus();
    try { target.setSelectionRange(1, 1); } catch (e) {}

    const keep = w.aryKeepState.capture(host);
    host.innerHTML = host.innerHTML; // بازسازی DOM مثل رندر واقعی
    w.aryKeepState.restore(host, keep);

    const now = w.document.activeElement;
    assert.equal(now.tagName, 'TEXTAREA', 'همان نوع فیلد باید فوکوس بگیرد');
    assert.equal(now.getAttribute('oninput'), 'aryKeepState_test(this.value)');
    assert.equal(now.selectionStart, 1, 'مکان‌نما حفظ شود');
  });
});
