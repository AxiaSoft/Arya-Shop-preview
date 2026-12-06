import { JSDOM } from 'jsdom';
import fs from 'fs';
const ROOT = process.cwd();
const SEO = fs.readFileSync(ROOT + '/assets/js/seo.js', 'utf8');
const NAV = fs.readFileSync(ROOT + '/assets/js/navigation.js', 'utf8');

let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

function boot(url, state = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url, runScripts: 'outside-only' });
  const w = dom.window;
  w.state = Object.assign({ page: 'home' }, state);
  w.scrollTo = () => {};
  w.eval(SEO);
  return w;
}
const meta = (w, attr, key) => { const el = w.document.head.querySelector(`meta[${attr}="${key}"]`); return el ? el.getAttribute('content') : null; };
const canon = w => { const el = w.document.head.querySelector('link[rel="canonical"]'); return el ? el.getAttribute('href') : null; };

let w = boot('https://shop.test/');
w.AryaSeo.apply(w.state);
check('home title', w.document.title, 'فروشگاه آریا');
check('home description set', (meta(w, 'name', 'description') || '').length > 20, true);
check('home canonical', canon(w), 'https://shop.test/');
check('home og:type', meta(w, 'property', 'og:type'), 'website');
check('home robots', meta(w, 'name', 'robots'), 'index, follow');
check('home twitter card', meta(w, 'name', 'twitter:card'), 'summary');

w = boot('https://shop.test/shop');
w.AryaSeo.apply({ page: 'shop' });
check('shop title', w.document.title, 'فروشگاه | فروشگاه آریا');
check('shop canonical follows path', canon(w), 'https://shop.test/shop');

w = boot('https://shop.test/product');
w.AryaSeo.apply({ page: 'product', selectedProduct: { id: 7, name: 'هدفون بی‌سیم', price: 2500000, description: '<p>صدای <b>شفاف</b> با نویزکنسلینگ فعال</p>' } });
check('product title is product name', w.document.title, 'هدفون بی‌سیم | فروشگاه آریا');
check('product description strips html', /<b>|<\/?p>/.test(meta(w, 'name', 'description')) , false);
check('product desc mentions price', /تومان/.test(meta(w, 'name', 'description')), true);
check('product og:type', meta(w, 'property', 'og:type'), 'product');

w = boot('https://shop.test/article');
w.aryBlogPosts = () => [{ id: 'a1', title: 'چطور هدفون انتخاب کنیم', excerpt: 'راهنمای کوتاه خرید', body: '<p>متن</p>', cover: 'https://img.test/c.jpg' }];
w.state.blogActiveId = 'a1';
w.AryaSeo.apply({ page: 'article', blogActiveId: 'a1' });
check('article title from post', w.document.title, 'چطور هدفون انتخاب کنیم | فروشگاه آریا');
check('article og:type', meta(w, 'property', 'og:type'), 'article');
check('article og:image', meta(w, 'property', 'og:image'), 'https://img.test/c.jpg');
check('article twitter card large', meta(w, 'name', 'twitter:card'), 'summary_large_image');

// long description is truncated
w = boot('https://shop.test/product');
w.AryaSeo.apply({ page: 'product', selectedProduct: { id: 1, name: 'کالا', description: 'طولانی '.repeat(80) } });
const d = meta(w, 'name', 'description');
check('description capped at 160', d.length <= 160, true);

// noindex page
w = boot('https://shop.test/admin.html#/admin/sms', { page: 'admin' });
w.AryaSeo.apply({ page: 'admin' });
check('admin noindex', meta(w, 'name', 'robots'), 'noindex, nofollow');
check('admin canonical has no query/hash', canon(w), 'https://shop.test/admin.html');

// query string does not split canonical
w = boot('https://shop.test/shop?utm_source=x&page=2');
w.AryaSeo.apply({ page: 'shop' });
check('canonical drops query', canon(w), 'https://shop.test/shop');

// index.html is the same document as /
w = boot('https://shop.test/index.html');
w.AryaSeo.apply({ page: 'home' });
check('index.html canonical to root', canon(w), 'https://shop.test/');

// custom store name from the identity settings
w = boot('https://shop.test/');
w.AryaSiteInfo = { get: k => (k === 'store_name' ? 'دیجی‌آریا' : '') };
w.AryaSeo.apply({ page: 'shop' });
check('store name used in title', w.document.title, 'فروشگاه | دیجی‌آریا');

// base path deployment canonical
w = boot('https://shop.test/mystore/blog', { page: 'blog' });
w.ARYA_BASE_PATH = '/mystore';
w.eval(NAV);
w.AryaSeo.apply({ page: 'blog' });
check('canonical keeps base path', canon(w), 'https://shop.test/mystore/blog');

// re-applying updates, not appends
w = boot('https://shop.test/');
w.AryaSeo.apply({ page: 'shop' });
w.AryaSeo.apply({ page: 'cart' });
const metas = w.document.head.querySelectorAll('meta[name="description"]').length;
check('single description tag after 2 applies', metas, 1);
const canonCount = w.document.head.querySelectorAll('link[rel="canonical"]').length;
check('single canonical tag after 2 applies', canonCount, 1);

// integration: goTo updates path and canonical agrees
w = boot('https://shop.test/');
w.render = () => { setTimeout(() => w.AryaSeo.apply(w.state), 0); };
w.eval(NAV);
w.goTo('returns');
await new Promise(r => setTimeout(r, 20));
check('goTo path', w.location.pathname, '/returns');
check('canonical after goTo', canon(w), 'https://shop.test/returns');
check('title after goTo', w.document.title, 'شرایط مرجوعی | فروشگاه آریا');

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
