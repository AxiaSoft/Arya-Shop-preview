// ═══════════════════════════════════════════════════════════════
// تست منوی همبرگری موبایل + وسط‌چین بودن آیکون/دکمه‌های ✕
// (mobile_menu_icons.test.mjs)
//
// سه گزارش کاربر:
//   ۱) منو در موبایل «از وسط» باز می‌شد و انیمیشن باز/بسته‌شدنش درست نبود.
//   ۲) برخی آیکون‌ها وسط دکمه نبودند (اختلاف baseline حروف).
//   ۳) دکمه‌های ✕ وسط دکمه نبودند (گلیف متنی به‌جای آیکون SVG).
//
// نیازمند jsdom:  npm i -D jsdom
// اجرا:  NODE_PATH=… node --test tests/node/mobile_menu_icons.test.mjs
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

const FILES = ['Arya_api.js', 'Arya_db.js', 'configuration.js', 'global_state_management.js', 'functions.js',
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
  w.eval(FILES.map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  w.state.products = []; w.state.orders = []; w.state.categories = [{ id: '1', title: 'موبایل' }];
  w.state.page = 'home';
  return w;
}

async function withStore(fn) {
  const w = bootStore();
  try { await fn(w); } finally { try { w.close(); } catch (e) {} }
}

/** متن CSS تزریق‌شدهٔ هدر را برمی‌گرداند (همان <style id="gpt5-header-styles">). */
function headerCss(w) {
  const el = w.document.getElementById('gpt5-header-styles');
  return el ? el.textContent : '';
}

// ── ۱) انیمیشن و جای کشو ──────────────────────────────────────────
test('کشو از لبهٔ راست کامل بیرون است و با transform وارد می‌شود', async () => {
  await withStore(async (w) => {
    w.render(); await flush(w);
    const css = headerCss(w);
    assert.ok(css.includes('.mobile-menu'), 'استایل منو تزریق شده باشد');

    // حالت بسته: کامل بیرون از کادر (قبلاً فقط ۲۶px جابه‌جا می‌شد)
    assert.match(css, /\.mobile-menu \.gpt5-drawer\s*\{[^}]*transform:\s*translate3d\(100%,\s*0,\s*0\)/);
    assert.match(css, /\.mobile-menu\.open \.gpt5-drawer\s*\{[^}]*transform:\s*translate3d\(0,\s*0,\s*0\)/);
    assert.ok(!/translateX\(-26px\)/.test(css), 'جابه‌جایی ۲۶ پیکسلی قبلی نباید بماند');

    // بدنهٔ منو دیگر خودش fade نمی‌شود؛ فقط پردهٔ پشت fade دارد
    const menuRule = (css.match(/\.mobile-menu\s*\{[^}]*\}/) || [''])[0];
    assert.ok(!/opacity\s*:\s*0/.test(menuRule), 'کل لایه نباید opacity صفر بگیرد');
    assert.match(menuRule, /visibility\s*:\s*hidden/);
    assert.match(css, /\.mobile-menu\.open\s*\{[^}]*visibility\s*:\s*visible/);

    // بسته‌شدن: بعد از پایان انیمیشن پنهان شود (بدون پرش)
    assert.match(menuRule, /transition:\s*visibility 0s linear 420ms/);

    // پردهٔ پشت کشو: کل صفحه را می‌پوشاند و فقط خودش fade می‌شود
    assert.match(css, /\.mobile-menu > \.mobile-scrim\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0/);
    assert.match(css, /\.mobile-menu > \.mobile-scrim\s*\{[^}]*opacity:\s*0/);
    assert.match(css, /\.mobile-menu\.open > \.mobile-scrim\s*\{[^}]*opacity:\s*1/);
  });
});

test('کشو به لبه چسبیده و پردهٔ تمام‌صفحه پشت کشو است (بستن با تپ بیرون)', async () => {
  await withStore(async (w) => {
    w.render(); await flush(w);
    const menu = w.document.getElementById('mobileMenu');
    const drawer = menu.querySelector('.gpt5-drawer');
    assert.ok(drawer, 'کشو رندر شده است');
    assert.ok(!/(^|\s)ml-auto(\s|$)/.test(drawer.className), 'ml-auto نباید کشو را از لبه جدا کند');
    assert.match(drawer.className, /gpt5-drawer-w/);
    assert.equal(drawer.getAttribute('role'), 'dialog');
    assert.equal(drawer.getAttribute('aria-modal'), 'true');

    const scrim = menu.querySelector('.mobile-scrim');
    assert.ok(scrim, 'پردهٔ تیرهٔ پشت کشو');
    assert.equal(menu.firstElementChild, scrim, 'پرده باید اولین فرزند باشد تا کشو رویش بنشیند');
    assert.match(String(scrim.getAttribute('onclick')), /toggleMenu\(false\)/);
  });
});

test('باز/بسته کردن منو: کلاس open، aria و قفل اسکرول صفحه', async () => {
  await withStore(async (w) => {
    w.render(); await flush(w);
    const menu = w.document.getElementById('mobileMenu');

    w.toggleMenu();
    assert.ok(menu.classList.contains('open'), 'باز شد');
    assert.equal(menu.getAttribute('aria-hidden'), 'false');
    assert.equal(w.document.body.style.overflow, 'hidden', 'صفحهٔ پشت باید قفل شود');

    w.toggleMenu();
    assert.ok(!menu.classList.contains('open'), 'بسته شد');
    assert.equal(menu.getAttribute('aria-hidden'), 'true');
    assert.equal(w.document.body.style.overflow, '', 'قفل اسکرول برداشته شود');

    // صدازدن با آرگومان صریح (دکمهٔ بستن کشو)
    w.toggleMenu(true);
    assert.ok(menu.classList.contains('open'));
    w.toggleMenu(false);
    assert.ok(!menu.classList.contains('open'));
  });
});

test('کلید Escape منو را می‌بندد', async () => {
  await withStore(async (w) => {
    w.render(); await flush(w);
    const menu = w.document.getElementById('mobileMenu');
    w.toggleMenu(true);
    assert.ok(menu.classList.contains('open'));
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.ok(!menu.classList.contains('open'), 'Escape باید ببندد');
    assert.equal(w.document.body.style.overflow, '');
  });
});

// ── ۲) وسط‌چین شدن آیکون‌ها ────────────────────────────────────────
test('CSS: آیکون تنها داخل دکمه با block/margin وسط‌چین می‌شود (بدون شکستن md:hidden)', () => {
  const css = rd('assets/css/theme.css');
  assert.match(css, /button > svg\.ary-ic:only-child[^{]*\{[^}]*display:\s*block[^}]*margin-inline:\s*auto/);
  // نباید display خودِ دکمه را عوض کند (وگرنه md:hidden / lg:hidden می‌شکند)
  const rule = (css.match(/html\[data-aria-theme\] button > svg\.ary-ic:only-child[^{]*\{[^}]*\}/) || [''])[0];
  assert.ok(rule && !/\bdisplay:\s*(inline-flex|flex|inline-grid)\b/.test(rule), 'display دکمه نباید عوض شود');
  assert.match(css, /button > span:only-child:has\(> svg:only-child\)/);
});

test('همبرگر و دکمه‌های آیکونی هدر وسط‌چین‌اند', async () => {
  await withStore(async (w) => {
    w.render(); await flush(w);
    const css = headerCss(w) + rd('assets/css/theme.css');
    assert.match(css, /header \.as-hbtn[^{]*\{[^}]*align-items:\s*center[^}]*justify-content:\s*center/s);

    const hamburger = [...w.document.querySelectorAll('header button')]
      .find((b) => b.getAttribute('aria-label') === 'منو');
    assert.ok(hamburger, 'دکمهٔ همبرگر');
    assert.match(hamburger.className, /as-hbtn/);
    assert.ok(hamburger.querySelector('svg'), 'همبرگر آیکون SVG دارد');
  });
});

// ── ۳) دکمه‌های ✕ ─────────────────────────────────────────────────
test('دکمهٔ بستن منو آیکون SVG دارد، نه گلیف ✕', async () => {
  await withStore(async (w) => {
    w.render(); await flush(w);
    const close = w.document.querySelector('#mobileMenu .ary-float-x');
    assert.ok(close, 'دکمهٔ بستن کشو');
    assert.ok(close.querySelector('svg.ary-ic'), 'باید SVG باشد');
    assert.equal(close.textContent.trim(), '', 'گلیف متنی ✕ نباید بماند');
  });
});

test('کلید جستجو در حالت باز هم آیکون SVG می‌شود', async () => {
  await withStore(async (w) => {
    w.render(); await flush(w);
    const btn = w.document.getElementById('searchToggleBtn');
    assert.ok(btn.querySelector('svg.ary-ic'), 'حالت بسته: آیکون ذره‌بین');
    w.toggleSearchBar(true);
    assert.ok(btn.querySelector('svg.ary-ic'), 'حالت باز: آیکون بستن');
    assert.equal(btn.textContent.trim(), '', 'بدون گلیف ✕');
  });
});

test('در ویترین هیچ دکمه‌ای با گلیف خام ✕ نمی‌ماند', async () => {
  await withStore(async (w) => {
    for (const page of ['home', 'shop', 'cart', 'login']) {
      w.state.page = page;
      w.render(); await flush(w, 120);
      const raw = [...w.document.querySelectorAll('#app button')]
        .filter((b) => b.textContent.trim() === '✕');
      assert.equal(raw.length, 0, 'صفحهٔ ' + page + ' دکمهٔ ✕ متنی دارد: ' + raw.length);
    }
  });
});

test('دکمهٔ پاک‌کردن جستجوی فیلترها آیکون دارد', async () => {
  await withStore(async (w) => {
    w.state.page = 'shop';
    w.render(); await flush(w, 140);
    const btn = w.document.querySelector('#app .af-search-x');
    assert.ok(btn, 'دکمهٔ ✕ جستجو در سایدبار فیلتر');
    assert.ok(btn.querySelector('svg'), 'آیکون SVG دارد');
    assert.equal(btn.textContent.trim(), '');
  });
});
