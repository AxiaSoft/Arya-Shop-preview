// ═══════════════════════════════════════════════════════════════
// تست پنل فیلتر صفحهٔ محصولات — همان باز/بستهٔ کشوی منوی همبرگری
// (filter_panel.test.mjs)
//
// گزارش کاربر: «پنل فیلتر همون باز و بسته شدنی که پنل منوی همبرگری داره
// رو نداره» → اسلاید ورود/خروج + پردهٔ تمام‌صفحه + قفل اسکرول + Esc.
//
// نیازمند jsdom:  npm i -D jsdom
// اجرا:  NODE_PATH=… node --test tests/node/filter_panel.test.mjs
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

const flush = (w, ms = 120) => new Promise((r) => setTimeout(r, ms));

function bootShop() {
  const html = rd('index.html');
  const dom = new JSDOM(html, { url: 'http://localhost:8312/index.html', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.Element.prototype.animate = function () { return { finished: Promise.resolve(), cancel() {} }; };
  w.eval(FILES.map((f) => rd('assets/js/' + f) + '\n;\n').join('\n'));
  w.state.products = [
    { id: 'p1', title: 'هدفون تست', price: 100000, category: 'c1', stock: 5, image: '' },
    { id: 'p2', title: 'کفش تست', price: 200000, category: 'c2', stock: 3, image: '' }
  ];
  w.state.orders = [];
  w.state.categories = [{ id: 'c1', title: 'صوتی' }, { id: 'c2', title: 'پوشاک' }];
  w.state.page = 'shop';
  return w;
}

async function withShop(fn) {
  const w = bootShop();
  try { await fn(w); } finally { try { w.close(); } catch (e) {} }
}

// ── ۱) استایل: اسلاید در/خروج مثل کشوی منو ────────────────────────
test('CSS: پنل فیلتر از بیرون صفحه اسلاید می‌کند و خروجش قبل از پنهان‌شدن تمام می‌شود', () => {
  const css = rd('assets/css/theme.css');

  // حالت بسته: کاملاً بیرون از لبهٔ راست
  assert.match(css, /#shop-filter-sidebar \.af-panel\s*\{[^}]*transform:\s*translateX\(calc\(100% \+ 2px\)\)/);
  assert.match(css, /#shop-filter-sidebar\.open \.af-panel\s*\{[^}]*transform:\s*translateX\(0\)/);

  // همان easing/زمان کشوی منو (یکدست دیده شود)
  assert.match(css, /#shop-filter-sidebar \.af-panel\s*\{[^}]*transition:\s*transform 420ms cubic-bezier\(\.22,\.9,\.3,1\)/);

  // پنهان‌شدن با تأخیر: اسلاید خروج دیده می‌شود، نه ناپدید شدن آنی
  assert.match(css, /#shop-filter-sidebar\s*\{[^}]*transition:\s*visibility 0s linear 420ms/);
  assert.match(css, /#shop-filter-sidebar\.open\s*\{[^}]*transition-delay:\s*0s/);

  // پردهٔ تمام‌صفحه
  assert.match(css, /#shop-filter-sidebar \.af-backdrop\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/);
  assert.match(css, /#shop-filter-sidebar\.open \.af-backdrop\s*\{[^}]*opacity:\s*1/);

  // نباید با display:none باز/بسته شود (وگرنه انیمیشن ندارد)
  const sidebarRules = css.split('\n').filter((l) => l.includes('shop-filter-sidebar'));
  assert.ok(!sidebarRules.some((l) => /display\s*:\s*none/.test(l)), 'پنل نباید display:none شود');
});

// ── ۲) رفتار باز/بسته ──────────────────────────────────────────────
test('صفحهٔ محصولات: پنل فیلتر و دکمهٔ بازکننده‌اش وجود دارند', async () => {
  await withShop(async (w) => {
    w.render(); await flush(w);
    const sb = w.document.getElementById('shop-filter-sidebar');
    assert.ok(sb, 'پنل فیلتر رندر شده باشد');
    assert.ok(sb.querySelector('.af-panel'), 'کشوی داخلی');
    assert.ok(sb.querySelector('.af-backdrop'), 'پردهٔ پشت');
    assert.ok(sb.querySelector('.af-x'), 'دکمهٔ بستن');

    const openBtn = w.document.getElementById('af-open-btn');
    assert.ok(openBtn, 'دکمهٔ «فیلترها»');
    assert.match(String(openBtn.getAttribute('onclick')), /toggleFilterSidebar\(\)/);
    assert.equal(openBtn.getAttribute('aria-expanded'), 'false', 'حالت اولیه');
  });
});

test('باز/بسته کردن پنل فیلتر: کلاس open، aria، قفل اسکرول و Esc', async () => {
  await withShop(async (w) => {
    w.render(); await flush(w);
    const sb = w.document.getElementById('shop-filter-sidebar');

    w.toggleFilterSidebar();
    assert.ok(sb.classList.contains('open'), 'باز شد');
    assert.equal(sb.getAttribute('aria-hidden'), 'false');
    assert.equal(w.document.body.style.overflow, 'hidden', 'اسکرول صفحه قفل شود');
    assert.equal(w.document.getElementById('af-open-btn').getAttribute('aria-expanded'), 'true');

    w.toggleFilterSidebar();
    assert.ok(!sb.classList.contains('open'), 'بسته شد');
    assert.equal(sb.getAttribute('aria-hidden'), 'true');
    assert.equal(w.document.body.style.overflow, '', 'قفل برداشته شود');

    // بستن با Esc
    w.toggleFilterSidebar(true);
    assert.ok(sb.classList.contains('open'));
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.ok(!sb.classList.contains('open'), 'Esc باید ببندد');
    assert.equal(w.document.body.style.overflow, '');
  });
});

test('پردهٔ پشت پنل فیلتر با تپ بسته می‌شود', async () => {
  await withShop(async (w) => {
    w.render(); await flush(w);
    const back = w.document.querySelector('#shop-filter-sidebar .af-backdrop');
    assert.match(String(back.getAttribute('onclick')), /toggleFilterSidebar\(\)/);
  });
});

// ── ۳) هم‌زیستی با منوی همبرگری (قفل مشترک اسکرول) ────────────────
test('قفل اسکرول مشترک: بستن یکی، دیگری را باز نگه می‌دارد', async () => {
  await withShop(async (w) => {
    w.render(); await flush(w);
    w.toggleMenu(true);
    w.toggleFilterSidebar(true);
    assert.equal(w.document.body.style.overflow, 'hidden');

    w.toggleMenu(false);
    assert.equal(w.document.body.style.overflow, 'hidden', 'پنل فیلتر هنوز باز است → قفل بماند');

    w.toggleFilterSidebar(false);
    assert.equal(w.document.body.style.overflow, '', 'هر دو بسته → قفل برداشته شود');
  });
});
