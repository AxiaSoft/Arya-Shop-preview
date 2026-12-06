import { JSDOM } from 'jsdom';
import fs from 'fs';

const NAV = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/navigation.js', 'utf8');
let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

function boot(url, opts = {}) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url, runScripts: 'outside-only' });
  const w = dom.window;
  w.state = Object.assign({ page: 'home', adminTab: 'dashboard', isAdmin: false, productFilter: {} }, opts.state || {});
  w.render = () => { w.__renders = (w.__renders || 0) + 1; };
  w.scrollTo = () => {};
  if (opts.base) w.ARYA_BASE_PATH = opts.base;
  w.eval(NAV);
  return w;
}

// ── deep links read the real path ─────────────────────────
let w = boot('https://shop.test/blog');
check('deep link /blog sets page', w.state.page, 'blog');
check('deep link renders once, not in a loop', w.__renders || 0, 1);

w = boot('https://shop.test/product');
check('deep link /product sets page', w.state.page, 'product');

w = boot('https://shop.test/');
check('root stays home', w.state.page, 'home');

w = boot('https://shop.test/index.html');
check('index.html is home', w.state.page, 'home');

// public route like /shop is not a deep link on first load
w = boot('https://shop.test/shop');
check('/shop on first load is not forced', w.state.page, 'home');

// ── legacy #/ links still work ────────────────────────────
w = boot('https://shop.test/#/blog');
check('legacy #/blog works', w.state.page, 'blog');

w = boot('https://shop.test/#/article');
check('legacy #/article works', w.state.page, 'article');

// ── goTo writes real paths ────────────────────────────────
w = boot('https://shop.test/');
w.goTo('shop');
await new Promise(r => setTimeout(r, 20));
check('goTo pushes /shop', w.location.pathname, '/shop');
check('hash left empty', w.location.hash, '');
check('render ran', (w.__renders || 0) >= 1, true);

w.goTo('home');
await new Promise(r => setTimeout(r, 20));
check('home is /', w.location.pathname, '/');

w.goTo('returns');
await new Promise(r => setTimeout(r, 20));
check('legal page path', w.location.pathname, '/returns');

// ── back/forward applies the URL to state ────────────────
w = boot('https://shop.test/shop');
w.state.page = 'shop';
w.history.pushState({}, '', '/cart');
w.dispatchEvent(new w.PopStateEvent('popstate'));
check('popstate to /cart applies', w.state.page, 'cart');

// ── unknown path → unknown page (renderNotFoundPage branch) ─
w = boot('https://shop.test/no-such-page');
check('unknown path survives to dispatcher', w.state.page, 'home'); // not a deep link
w.state.page = 'home';
w.history.pushState({}, '', '/cart');
w.dispatchEvent(new w.PopStateEvent('popstate'));
check('nav to known page still works after unknown', w.state.page, 'cart');

// ── base path deployment ──────────────────────────────────
w = boot('https://shop.test/mystore/blog', { base: '/mystore' });
check('base path deep link', w.state.page, 'blog');
w.goTo('shop');
await new Promise(r => setTimeout(r, 20));
check('base path push', w.location.pathname, '/mystore/shop');

// ── admin keeps hash routing and is untouched ─────────────
w = boot('https://shop.test/admin.html#/admin/sms', { state: { isAdmin: true } });
check('admin tab from hash', w.state.adminTab, 'sms');

w = boot('https://shop.test/admin.html', { state: { isAdmin: true } });
w.state.adminTab = 'orders';
w.syncHistoryWithState();
check('admin writes hash', w.location.hash, '#/admin/orders');
check('admin path untouched', w.location.pathname, '/admin.html');

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
