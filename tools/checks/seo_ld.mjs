import { JSDOM } from 'jsdom';
import fs from 'fs';
const SEO = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/seo.js', 'utf8');

let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

function boot(url) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url, runScripts: 'outside-only' });
  const w = dom.window;
  w.state = { page: 'home' };
  w.eval(SEO);
  return w;
}
const ld = w => { const el = w.document.getElementById('arya-jsonld'); return el ? JSON.parse(el.textContent) : null; };
const nodes = w => { const j = ld(w); if (!j) return []; return j['@graph'] ? j['@graph'] : [j]; };

let w = boot('https://shop.test/');
w.AryaSeo.apply({ page: 'home' });
check('home has json-ld', !!ld(w), true);
const homeNodes = nodes(w);
check('home mentions Store', homeNodes.some(n => n['@type'] === 'Store'), true);
check('home mentions WebSite', homeNodes.some(n => n['@type'] === 'WebSite'), true);
check('home mentions Organization', homeNodes.some(n => n['@type'] === 'Organization'), true);
check('graph drops nested @context', homeNodes.every(n => n['@context'] === undefined), true);
check('home website url', homeNodes.find(n => n['@type'] === 'WebSite').url, 'https://shop.test/');

w = boot('https://shop.test/product');
w.AryaSeo.apply({ page: 'product', selectedProduct: {
  id: 'p7', name: 'هدفون بی‌سیم', price: 2500000, stock: 3,
  description: '<p>صدای شفاف</p>', media: JSON.stringify([{ type: 'image', url: 'https://img.test/a.jpg' }])
} });
const p = nodes(w).find(n => n['@type'] === 'Product');
check('product schema exists', !!p, true);
check('product name', p.name, 'هدفون بی‌سیم');
check('sku is the id', p.sku, 'p7');
check('description stripped of html', /<p>/.test(p.description), false);
check('price in rial (toman×10)', p.offers.price, '25000000');
check('currency is IRR', p.offers.priceCurrency, 'IRR');
check('in stock', p.offers.availability, 'https://schema.org/InStock');
check('image included', p.image, ['https://img.test/a.jpg']);

w = boot('https://shop.test/product');
w.AryaSeo.apply({ page: 'product', selectedProduct: { id: 'p8', name: 'ناموجود', price: 1000, stock: 0 } });
check('out of stock', nodes(w).find(n => n['@type'] === 'Product').offers.availability, 'https://schema.org/OutOfStock');

w = boot('https://shop.test/product');
w.AryaSeo.apply({ page: 'product', selectedProduct: { id: 'p9', name: 'بدون قیمت' } });
check('no price → no offers', nodes(w).find(n => n['@type'] === 'Product').offers, undefined);

w = boot('https://shop.test/article');
w.aryBlogPosts = () => [{ id: 'a1', title: 'راهنمای خرید', excerpt: 'خلاصه', body: '<p>متن</p>', created_at: '2026-11-02T10:00:00Z', author: 'تیم آریا', cover: 'https://img.test/c.jpg' }];
w.AryaSeo.apply({ page: 'article', blogActiveId: 'a1' });
const art = nodes(w).find(n => n['@type'] === 'BlogPosting');
check('article schema', !!art, true);
check('headline', art.headline, 'راهنمای خرید');
check('datePublished', art.datePublished, '2026-11-02T10:00:00Z');
check('author name', art.author.name, 'تیم آریا');
check('article url is canonical path', art.url, 'https://shop.test/article');

w = boot('https://shop.test/admin.html#/admin/sms');
w.AryaSeo.apply({ page: 'admin' });
check('admin has no json-ld', ld(w), null);

// noisy input must not break the script tag
w = boot('https://shop.test/product');
w.AryaSeo.apply({ page: 'product', selectedProduct: { id: 'x"><script>alert(1)</script>', name: '</script><img src=x>', price: 100, stock: 1 } });
const raw = w.document.getElementById('arya-jsonld').textContent;
check('no literal </script> in ld', raw.includes('</script>'), false);
check('json still parses', (() => { try { JSON.parse(raw); return true; } catch (e) { return false; } })(), true);

// re-apply updates in place
w = boot('https://shop.test/shop');
w.AryaSeo.apply({ page: 'shop' });
const first = w.document.querySelectorAll('#arya-jsonld').length;
w.AryaSeo.apply({ page: 'cart' });
check('single json-ld tag after re-apply', w.document.querySelectorAll('#arya-jsonld').length, 1);
check('was one to begin with', first, 1);
check('cart still has website schema', nodes(w).some(n => n['@type'] === 'WebSite'), true);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
