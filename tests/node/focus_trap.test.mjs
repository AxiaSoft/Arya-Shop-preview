// تلهٔ فوکوس پنل‌های شناور + پیوند «پرش به محتوای اصلی».
// هدف: هر بار که کشوی منو یا پنل فیلتر باز است، Tab نباید فوکوس را به پشت صحنه ببرد
// و با بستن پنل، فوکوس باید به همان عنصری برگردد که پنل را باز کرده بود.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');

const root = process.cwd();
const functionsSrc = fs.readFileSync(`${root}/assets/js/functions.js`, 'utf8');

// functions.js در محیط واقعی به این گلوبال‌ها تکیه می‌کند؛ حداقلِ لازم را می‌سازیم
// تا فقط منطق تلهٔ فوکوس و پیوند پرش آزموده شود.
const PRELUDE = `
var state = { products: [], orders: [], categories: [], page: 'home', cart: [],
              currentUser: null, user: null, isAdmin: false };
var config = {}; var site_info = {};
window.AppState = { set() {}, get() { return {}; } };
function aryIcon() { return ''; }
function render() {}
function navigate() {}
function showToast() {}
`;

function makeWindow(html) {
  const dom = new JSDOM(`<!doctype html><html lang="fa" dir="rtl"><body>${html}</body></html>`, {
    url: 'https://example.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.eval(PRELUDE);
  w.eval(functionsSrc);
  return dom;
}

function pressTab(win, shift) {
  const ev = new win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: !!shift, bubbles: true, cancelable: true });
  (win.document.activeElement || win.document.body).dispatchEvent(ev);
  return ev;
}

test('Tab در پنل باز، بین کنترل‌های همان پنل می‌چرخد', () => {
  const dom = makeWindow(`
    <button id="outside">بیرون</button>
    <div id="panel">
      <button id="a">اول</button>
      <button id="b">دوم</button>
      <button id="c">آخر</button>
    </div>`);
  const win = dom.window;
  const { document } = win;
  const panel = document.getElementById('panel');

  win.aryFocusTrap('t', panel, true);

  document.getElementById('c').focus();
  const ev = pressTab(win, false);
  assert.equal(ev.defaultPrevented, true, 'Tab باید گرفته شود');
  assert.equal(document.activeElement.id, 'a', 'از آخرین کنترل به اولین کنترل برود');

  const ev2 = pressTab(win, true);
  assert.equal(ev2.defaultPrevented, true);
  assert.equal(document.activeElement.id, 'c', 'Shift+Tab از اولین کنترل به آخرین برود');
});

test('بستن پنل فوکوس را به عنصر بازکننده برمی‌گرداند', () => {
  const dom = makeWindow(`
    <button id="opener">باز کن</button>
    <div id="panel"><button id="a">اول</button><button id="b">دوم</button></div>`);
  const win = dom.window;
  const { document } = win;
  const panel = document.getElementById('panel');

  document.getElementById('opener').focus();
  win.aryFocusTrap('t', panel, true);
  document.getElementById('b').focus();
  assert.equal(document.activeElement.id, 'b');

  win.aryFocusTrap('t', panel, false);
  assert.equal(document.activeElement.id, 'opener', 'فوکوس باید به دکمهٔ بازکننده برگردد');

  // پس از بسته‌شدن، Tab دیگر گرفته نمی‌شود
  document.getElementById('opener').focus();
  assert.equal(pressTab(win, false).defaultPrevented, false);
});

test('Esc پنل را می‌بندد (callback)', () => {
  const dom = makeWindow(`<div id="panel"><button id="a">اول</button></div>`);
  const win = dom.window;
  const { document } = win;
  let closed = 0;
  win.aryFocusTrap('t', document.getElementById('panel'), true, () => { closed++; });
  document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(closed, 1);
});

test('پیوند «پرش به محتوای اصلی» فوکوس را به main داخل #app می‌برد', () => {
  const dom = makeWindow(`
    <a class="ary-skip-link" href="#app" data-ary-skip>پرش به محتوای اصلی</a>
    <div id="app"><main><h1>صفحه</h1></main></div>`);
  const win = dom.window;
  const { document } = win;

  const link = document.querySelector('.ary-skip-link');
  link.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));

  const main = document.querySelector('#app main');
  assert.equal(document.activeElement, main, 'فوکوس باید روی main باشد');
  assert.equal(main.getAttribute('tabindex'), '-1');
});

test('کشوی منو و پنل فیلتر به aryFocusTrap وصل‌اند', () => {
  const components = fs.readFileSync(`${root}/assets/js/components.js`, 'utf8');
  const pages = fs.readFileSync(`${root}/assets/js/pages.js`, 'utf8');
  assert.match(components, /aryFocusTrap\('menu'/);
  assert.match(pages, /aryFocusTrap\('filter'/);
});
