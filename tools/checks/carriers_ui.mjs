import { JSDOM } from 'jsdom';
import fs from 'fs';
const ADMIN = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/adminP.js', 'utf8');
const PAGES = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/pages.js', 'utf8');

let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

// ── admin block ──────────────────────────────────────────
const s1 = ADMIN.indexOf('// ── حامل و کد رهگیری (پنل)');
const s2 = ADMIN.indexOf('function updateOrderStatus(order, nextStatus) {');
if (s1 < 0 || s2 < 0) { console.error('admin carrier block not found'); process.exit(1); }
const BLOCK = ADMIN.slice(s1, s2);

const CATALOG = [
  { id: 'post', label: 'پست پیشتاز', url: 'https://tracking.post.ir/?id={code}', search: 'https://tracking.post.ir', note: '' },
  { id: 'tipax', label: 'تیپاکس', url: '', search: 'https://tipaxco.com/tracking', note: '' },
  { id: 'peyk', label: 'پیک موتوری', url: '', search: '', note: '' },
];

function bootAdmin(over = {}) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://shop.test/admin.html#/admin/orders', runScripts: 'outside-only' });
  const w = dom.window;
  w.escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  w.toasts = [];
  w.toast = (m, t) => w.toasts.push([String(m), t || 'success']);
  w.updated = [];
  w.updateOrder = (id, patch) => { w.updated.push([id, patch]); return patch; };
  w.renderCount = 0;
  w.render = () => w.renderCount++;
  w.state = Object.assign({ carrierCatalog: CATALOG, orders: [{ id: 'ord1' }] }, over);
  w.AryaServer = {
    call: (action) => {
      w.called = action;
      return Promise.resolve({ ok: true, data: { carriers: CATALOG } });
    }
  };
  w.eval(BLOCK);
  return w;
}

let w = bootAdmin({ carrierCatalog: null });
check('empty catalog → []', w.aryCarrierList(), []);
w.aryLoadCarriers();
await new Promise(r => setTimeout(r, 10));
check('loads via carriers action', w.called, 'carriers');
check('catalog stored', w.state.carrierCatalog.length, 3);

w = bootAdmin();
check('track url built from template', w.aryCarrierTrackUrl('post', '123 456'), 'https://tracking.post.ir/?id=123456');
check('code url-encoded', w.aryCarrierTrackUrl('post', 'a&b'), 'https://tracking.post.ir/?id=a%26b');
check('carrier without template → empty', w.aryCarrierTrackUrl('tipax', '123'), '');
check('unknown carrier → empty', w.aryCarrierTrackUrl('nope', '1'), '');
check('empty code → empty', w.aryCarrierTrackUrl('post', '  '), '');
check('carrier meta lookup', w.aryCarrierMeta('tipax').label, 'تیپاکس');

// save shipment
w = bootAdmin();
w.document.body.innerHTML = '<select id="car-ord1"><option value="post" selected>post</option></select><input id="trk-ord1" value="TRK-1">';
w.arySaveShipment('ord1');
check('saves carrier + tracking', w.updated, [['ord1', { carrier: 'post', tracking_code: 'TRK-1' }]]);
check('success toast', w.toasts.some(t => t[0].includes('ذخیره شد')), true);

w = bootAdmin();
w.document.body.innerHTML = '<select id="car-ord1"><option value="">بدون</option></select><input id="trk-ord1" value="TRK-1">';
w.arySaveShipment('ord1');
check('code without carrier is refused', w.updated.length, 0);
check('warning explains why', w.toasts.some(t => t[1] === 'warning' && t[0].includes('حامل')), true);

w = bootAdmin();
w.document.body.innerHTML = '<select id="car-ord1"><option value="post" selected>post</option></select><input id="trk-ord1" value="12">';
w.arySaveShipment('ord1');
check('too-short code is refused', w.updated.length, 0);

w = bootAdmin();
w.document.body.innerHTML = '<select id="car-ord1"><option value="post" selected>post</option></select><input id="trk-ord1" value="">';
w.arySaveShipment('ord1');
check('carrier alone can be saved', w.updated, [['ord1', { carrier: 'post', tracking_code: '' }]]);

// panel markup
check('admin card has carrier select', ADMIN.includes('id="car-${oid}"'), true);
check('admin card has tracking input', ADMIN.includes('id="trk-${oid}"'), true);
check('admin card has save button', ADMIN.includes("arySaveShipment('${oid}')"), true);
check('admin card shows tracking link when possible', ADMIN.includes('پیگیری مرسوله ↗'), true);
check('admin loads catalog for the orders tab', ADMIN.includes("state.adminTab === 'orders' && !aryCarrierList().length"), true);

// ── storefront ───────────────────────────────────────────
const p1 = PAGES.indexOf('function aryUserCarrierMeta(id)');
const p2 = PAGES.indexOf('function aryUserCopyTracking(orderId)');
if (p1 < 0 || p2 < 0) { console.error('storefront carrier helpers not found'); process.exit(1); }
const FNS = PAGES.slice(p1, p2);

function bootShop(catalog) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://shop.test/profile', runScripts: 'outside-only' });
  const w = dom.window;
  w.state = { carrierCatalog: catalog };
  w.eval(FNS);
  return w;
}
w = bootShop(CATALOG);
check('shop: direct tracking url', w.aryUserTrackUrl('post', '999'), 'https://tracking.post.ir/?id=999');
check('shop: meta found', w.aryUserCarrierMeta('tipax').label, 'تیپاکس');
check('shop: carrier without url is empty', w.aryUserTrackUrl('peyk', '1'), '');
w = bootShop([]);
check('shop: no catalog → empty', w.aryUserTrackUrl('post', '1'), '');
check('shop card renders a tracking link', PAGES.includes('پیگیری مرسوله ↗'), true);
check('shop card loads catalog once', PAGES.includes('aryLoadCarriersOnce();'), true);
check('shop link opens in a new tab safely', PAGES.includes('target="_blank" rel="noopener"'), true);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
