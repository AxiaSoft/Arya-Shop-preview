import { JSDOM } from 'jsdom';
import fs from 'fs';

const ADMIN = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/adminP.js', 'utf8');
const PAGES = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/pages.js', 'utf8');

let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

// ── slice the payments block out of adminP.js ─────────────
const start = ADMIN.indexOf('/* ========== درگاه پرداخت (ایرانی) ========== */');
const end = ADMIN.indexOf('/* ========== Categories:');
if (start < 0 || end < 0) { console.error('payments block not found'); process.exit(1); }
const PAY_BLOCK = ADMIN.slice(start, end);

const CATALOG = [
  { id: 'zarinpal', label: 'زرین‌پال', kind: 'rest', unit: 'rial', sandbox: true, available: true,
    fields: [{ key: 'merchant', label: 'کد مرچنت (Merchant ID)', secret: true }], note: 'زرین‌پال' },
  { id: 'payir', label: 'پی‌آی‌آر (Pay.ir)', kind: 'rest', unit: 'toman', sandbox: false, available: true,
    fields: [{ key: 'api', label: 'کلید API', secret: true }], note: 'پی‌آی‌آر' },
  { id: 'mellat', label: 'به‌پرداخت ملت', kind: 'soap', unit: 'rial', sandbox: false, available: true,
    fields: [
      { key: 'terminal', label: 'شمارهٔ ترمینال', secret: false },
      { key: 'username', label: 'نام کاربری', secret: false },
      { key: 'password', label: 'رمز عبور', secret: true },
    ], note: 'ملت' },
  { id: 'sep', label: 'سامان (سپ)', kind: 'cert', unit: 'rial', sandbox: false, available: false,
    fields: [{ key: 'terminal', label: 'شناسهٔ ترمینال', secret: false }], note: 'نیازمند گواهی' },
];

function boot(over = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'https://shop.test/admin.html#/admin/payments', runScripts: 'outside-only' });
  const w = dom.window;
  w.escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  w.aryIcon = () => '<svg></svg>';
  w.toasts = [];
  w.toast = (m, t) => w.toasts.push([String(m), t || 'success']);
  w.renderCount = 0;
  w.render = () => { w.renderCount++; };
  w.calls = [];
  w.AryaServer = {
    isConfigured: () => true,
    call: (action, opts) => {
      w.calls.push({ action, opts });
      if (action === 'admin_pay_get') return Promise.resolve({ ok: true, data: w.state.adminPay });
      if (action === 'admin_pay_save') return Promise.resolve({ ok: true, data: Object.assign({}, w.state.adminPay, { ready: true }) });
      if (action === 'admin_pay_check') return Promise.resolve({ ok: true, data: w.state.payCheck });
      return Promise.resolve({ ok: false, msg: 'noop' });
    },
  };
  w.state = {
    adminPay: Object.assign({
      enabled: false, gateway: 'zarinpal', gatewayLabel: 'زرین‌پال', unit: 'rial', sandbox: false,
      sandboxSupported: true, callbackBase: '', minAmount: 1000, maxAmount: 500000000,
      fields: [{ key: 'merchant', label: 'کد مرچنت (Merchant ID)', secret: true, filled: false, hint: '' }],
      catalog: CATALOG, updatedAt: null, ready: false,
      stats: { paid: 3, pending: 1, failed: 0, sum30: 450000 },
      log: [
        { id: 'p1', orderId: 'o1', gateway: 'zarinpal', amount: 120000, status: 'paid', refId: 'R1', detail: '', createdAt: '2026-12-01T10:00:00Z' },
        { id: 'p2', orderId: 'o2', gateway: 'payir', amount: 50000, status: 'pending', refId: '', detail: '', createdAt: '2026-12-02T09:00:00Z' },
      ],
    }, over),
    adminPayLoading: false,
  };
  w.eval(PAY_BLOCK);
  return w;
}

// ── render: catalog, fields, stats ───────────────────────
let w = boot();
let html = w.renderAdminPaySafe();
check('renders heading', html.includes('درگاه پرداخت'), true);
check('shows paid stat', /۳/.test(html), true);
check('shows sum30 formatted', html.includes('۴۵۰٬۰۰۰') || html.includes('450,000'), true);
check('available gateways in select', html.includes('زرین‌پال') && html.includes('پی‌آی‌آر (Pay.ir)'), true);
check('cert gateway rendered disabled', html.includes('disabled>سامان (سپ)') || html.includes('value="sep" disabled'), true);
check('fields for selected gateway', html.includes('data-pay-field="merchant"'), true);
check('secret field is password', html.includes('type="password"'), true);
check('log rows rendered', html.includes('R1') && html.includes('o2'), true);
check('status labels translated', html.includes('پرداخت‌شده') && html.includes('در انتظار'), true);
check('empty state when no log', boot({ log: [] }).renderAdminPaySafe().includes('تراکنشی ثبت نشده'), true);

// filled secret shows masked hint, never the secret
w = boot({ fields: [{ key: 'merchant', label: 'کد مرچنت (Merchant ID)', secret: true, filled: true, hint: '••••••••1234' }] });
html = w.renderAdminPaySafe();
check('masked hint shown', html.includes('••••••••1234'), true);
check('no plaintext secret rendered', html.includes('MERCHANT'), false);

// ── switching gateway re-renders that gateway's fields ──
w = boot();
w.aryAdminPaySwitch('mellat');
check('switch updates state gateway', w.state.adminPay.gateway, 'mellat');
check('switch loads mellat fields', w.state.adminPay.fields.map(f => f.key), ['terminal', 'username', 'password']);
check('switch re-renders', w.renderCount > 0, true);
html = w.renderAdminPaySafe();
check('mellat field inputs present', html.includes('pay-field-terminal') && html.includes('pay-field-password'), true);

// ── payload from DOM ────────────────────────────────────
w = boot();
w.state.adminPay.gateway = 'zarinpal';
html = w.renderAdminPaySafe();
w.document.getElementById('app').innerHTML = html;
w.document.getElementById('pay-enabled').checked = true;
w.document.getElementById('pay-callback-base').value = 'https://shop.test';
w.document.getElementById('pay-field-merchant').value = 'M-NEW';
w.document.getElementById('pay-min').value = '2000';
w.document.getElementById('pay-max').value = '9000000';
const payload = w.aryAdminPayPayload();
check('payload enabled', payload.enabled, true);
check('payload gateway', payload.gateway, 'zarinpal');
check('payload callback base', payload.callback_base, 'https://shop.test');
check('payload creds capture', payload.creds, { merchant: 'M-NEW' });
check('payload min/max', [payload.min_amount, payload.max_amount], ['2000', '9000000']);
check('empty secret not sent', (() => { w.document.getElementById('pay-field-merchant').value = ''; return w.aryAdminPayPayload().creds; })(), {});

// ── save guards + happy path ────────────────────────────
w = boot();
w.document.getElementById('app').innerHTML = w.renderAdminPaySafe();
w.document.getElementById('pay-enabled').checked = true;
w.aryAdminPaySave();
check('enabled without base warns locally', w.toasts.some(t => t[1] === 'warning' && t[0].includes('آدرس پایه')), true);
check('no network call when guard trips', w.calls.filter(c => c.action === 'admin_pay_save').length, 0);

w = boot();
w.document.getElementById('app').innerHTML = w.renderAdminPaySafe();
w.document.getElementById('pay-callback-base').value = 'https://shop.test';
w.document.getElementById('pay-min').value = '5000';
w.document.getElementById('pay-max').value = '1000';
w.aryAdminPaySave();
check('min>max blocked locally', w.toasts.some(t => t[0].includes('حداقل')), true);

w = boot();
w.document.getElementById('app').innerHTML = w.renderAdminPaySafe();
w.document.getElementById('pay-callback-base').value = 'https://shop.test';
w.document.getElementById('pay-field-merchant').value = 'M1';
w.aryAdminPaySave();
await new Promise(r => setTimeout(r, 20));
check('save posts admin_pay_save', w.calls.some(c => c.action === 'admin_pay_save'), true);
check('saved payload nested under settings', (w.calls.find(c => c.action === 'admin_pay_save')?.opts?.body?.settings?.gateway), 'zarinpal');
check('save toast', w.toasts.some(t => t[0].includes('ذخیره شد')), true);

// ── check button diagnostics ────────────────────────────
w = boot();
w.state.payCheck = { ready: false, missing: ['کد مرچنت (Merchant ID)'], callbackUrl: 'https://shop.test/Db.php?action=pay_callback' };
w.aryAdminPayCheck();
await new Promise(r => setTimeout(r, 10));
check('check reports missing fields', w.toasts.some(t => t[1] === 'warning' && t[0].includes('کد مرچنت')), true);

w = boot();
w.state.payCheck = { ready: true, missing: [], callbackUrl: 'https://shop.test/Db.php?action=pay_callback' };
w.aryAdminPayCheck();
await new Promise(r => setTimeout(r, 10));
check('check reports ready + callback url', w.toasts.some(t => t[1] === 'success' && t[0].includes('action=pay_callback')), true);

// ── checkout side: redirect + form + retry ──────────────
const pageStart = PAGES.indexOf('// ── پرداخت آنلاین (درگاه‌های ایرانی)');
const pageEnd = PAGES.indexOf('function renderCheckoutPage()');
const PAY_FNS = PAGES.slice(pageStart, pageEnd);

function bootCheckout(responses) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://shop.test/checkout', runScripts: 'outside-only' });
  const w = dom.window;
  w.renderCount = 0; w.render = () => w.renderCount++;
  w.state = {};
  w.__nav = [];
  w.aryGoExternal = u => w.__nav.push(u);
  w.__calls = 0;
  w.AryaServer = {
    isConfigured: () => true,
    call: () => {
      const r = responses[Math.min(w.__calls, responses.length - 1)];
      w.__calls++;
      return Promise.resolve(r);
    },
    crud: { upsert: () => Promise.resolve({ ok: true }) },
  };
  w.eval(PAY_FNS);
  return w;
}

w = bootCheckout([{ ok: true, data: { mode: 'redirect', redirect: 'https://gateway.test/pay/1' } }]);
check('startPayment success', await w.aryStartPayment('ord1'), true);
check('redirect hook used', w.__nav, ['https://gateway.test/pay/1']);

w = bootCheckout([{ ok: true, data: { mode: 'form', form: { action: 'https://bpm.test/startpay', method: 'POST', fields: { RefId: 'REF1' } } } }]);
let submitted = null;
Object.defineProperty(w.HTMLFormElement.prototype, 'submit', { value: function () { submitted = { action: this.action, inputs: Array.from(this.querySelectorAll('input')).map(i => [i.name, i.value]) }; } });
check('form mode returns true', await w.aryStartPayment('ord2'), true);
check('form action used', submitted.action, 'https://bpm.test/startpay');
check('form field carried', submitted.inputs, [['RefId', 'REF1']]);

w = bootCheckout([{ ok: false, msg: 'سفارش یافت نشد' }, { ok: true, data: { mode: 'redirect', redirect: 'https://gateway.test/pay/2' } }]);
check('retry once when server lags', await w.aryStartPayment('ord3'), true);
check('retried call count', w.__calls, 2);
check('second attempt redirected', w.__nav, ['https://gateway.test/pay/2']);

w = bootCheckout([{ ok: false, msg: 'x' }]);
check('gives up after one retry', await w.aryStartPayment('ord4'), false);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
