import { JSDOM } from 'jsdom';
import fs from 'fs';

const dom = new JSDOM('<!doctype html><html><body><div id="shop-products-container"></div><span id="shop-products-count"></span></body></html>', { url: 'https://shop.test/', runScripts: 'outside-only' });
const { window } = dom;
let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

const products = Array.from({ length: 60 }, (_, i) => ({
  id: 'p' + i, title: 'محصول ' + i, description: 'توضیح', price: 1000 + i, category: i % 2 ? 'a' : 'b',
  stock: 5, images: [], rating: 4, reviews: 0,
}));
window.aryIcon = () => '';
window.navigate = () => {};
window.state = {
  products, productView: 'grid', shopPage: 1,
  productFilter: { category: '', search: '', sort: 'newest', minPrice: '', maxPrice: '' },
  categories: [], cart: [], wishlist: [],
};
window.config = { store_name: 'x' };
window.getShamsiYear = () => 1404;
window.eval(fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/pages.js', 'utf8'));

// card renderer stubbed so the test measures pagination, not markup
window.renderProductCard = (p) => `<div class="pcard">${p.title}</div>`;
window.renderProductRow = (p) => `<div class="prow">${p.title}</div>`;

check('page size constant', window.ARY_SHOP_PAGE_SIZE, 24);
let html = window.renderShopProductsOnly();
check('first page renders 24 cards', (html.match(/class="pcard"/g) || []).length, 24);
check('pager shows 24 of 60', html.includes('نمایش ۲۴ از ۶۰ محصول'), true);
check('load-more button present', html.includes('محصول بیشتر'), true);
check('button offers 24', html.includes('نمایش ۲۴ محصول بیشتر'), true);

// load more → 48, then 60, then no button
window.state.shopPage = 2;
html = window.renderShopProductsOnly();
check('second page renders 48', (html.match(/class="pcard"/g) || []).length, 48);
check('pager shows 48 of 60', html.includes('نمایش ۴۸ از ۶۰'), true);
check('button now offers remaining 12', html.includes('نمایش ۱۲ محصول بیشتر'), true);

window.state.shopPage = 3;
html = window.renderShopProductsOnly();
check('third page renders all 60', (html.match(/class="pcard"/g) || []).length, 60);
check('no load-more at the end', html.includes('محصول بیشتر'), false);
check('pager final line', html.includes('نمایش ۶۰ از ۶۰'), true);

// page clamped to the last page
window.state.shopPage = 99;
check('page is clamped', window.aryShopCurrentPage(window.state.products), 3);
window.state.shopPage = -3;
check('page clamps at 1', window.aryShopCurrentPage(window.state.products), 1);

// filter change resets to the first page, via updateShopProductsOnly()
window.state.shopPage = 3;
window.state.productFilter.sort = 'newest';
window.state.__shopFilterKey = window.aryShopFilterKey();
window.state.productFilter.search = 'محصول 1';
window.updateShopProductsOnly();
check('filter change resets page', window.state.shopPage, 1);
const after = window.document.getElementById('shop-products-container').innerHTML;
check('filtered list re-rendered', (after.match(/class="pcard"/g) || []).length > 0, true);
check('count label updated', window.document.getElementById('shop-products-count').textContent, '11 محصول');

// list view also paginates
window.state.productView = 'list';
window.state.productFilter = { category: '', search: '', sort: 'newest', minPrice: '', maxPrice: '' };
window.state.__shopFilterKey = window.aryShopFilterKey();
html = window.renderShopProductsOnly();
check('list view renders 24 rows', (html.match(/class="prow"/g) || []).length, 24);

// empty state untouched
window.state.products = [];
html = window.renderShopProductsOnly();
check('empty state still shows', html.includes('محصولی یافت نشد'), true);
check('no pager when empty', html.includes('data-shop-pager'), false);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
