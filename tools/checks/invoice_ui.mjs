import { JSDOM } from 'jsdom';
import fs from 'fs';

const PAGES = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/pages.js', 'utf8');
const ADMIN = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/adminP.js', 'utf8');

let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

// ── wiring exists ────────────────────────────────────────
check('profile exports aryOpenInvoice', PAGES.includes('window.aryOpenInvoice        = aryOpenInvoice;'), true);
check('order card has an invoice button', /onclick="aryOpenInvoice\('\$\{aryEsc\(String\(order\.id\)\)\}'\)"/.test(PAGES), true);
check('admin card has an invoice button', ADMIN.includes("aryOpenInvoice('${oid}')"), true);
check('invoice button is labelled فاکتور', PAGES.includes('فاکتور') && ADMIN.includes('فاکتور</button>'), true);

// ── behaviour of the extracted helper ────────────────────
const start = PAGES.indexOf('function aryOpenInvoice(orderId)');
const end = PAGES.indexOf('function aryUserCopyTracking(orderId)');
if (start < 0 || end < 0) { console.error('helper not found'); process.exit(1); }
const FN = PAGES.slice(start, end);

function boot(server) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://shop.test/profile', runScripts: 'outside-only' });
  const w = dom.window;
  w.toasts = [];
  w.toast = (m, t) => w.toasts.push([String(m), t || 'success']);
  w.opened = [];
  w.open = (u) => { w.opened.push(u); return null; };
  w.state = { user: { phone: '09121234567' } };
  if (server) w.AryaServer = server;
  w.eval(FN);
  return w;
}

let seenOpts = null;
let w = boot({ call: (action, opts) => { seenOpts = { action, opts }; return Promise.resolve({ ok: true, data: { url: 'https://shop.test/invoice?id=ord1&t=abc' } }); } });
w.aryOpenInvoice('ord1');
await new Promise(r => setTimeout(r, 10));
check('calls invoice_link with the order id', seenOpts.action, 'invoice_link');
check('sends the customer phone', seenOpts.opts.params.phone, '09121234567');
check('opens the signed url', w.opened, ['https://shop.test/invoice?id=ord1&t=abc']);

w = boot({ call: () => Promise.resolve({ ok: false, msg: 'امضای لینک معتبر نیست' }) });
w.aryOpenInvoice('ord1');
await new Promise(r => setTimeout(r, 10));
check('failure toasts the server message', w.toasts.some(t => t[0].includes('امضا') && t[1] === 'warning'), true);
check('failure opens nothing', w.opened.length, 0);

w = boot({ call: () => Promise.reject(new Error('offline')) });
w.aryOpenInvoice('ord1');
await new Promise(r => setTimeout(r, 10));
check('network error is reported', w.toasts.some(t => t[1] === 'error'), true);

w = boot(null);
w.aryOpenInvoice('ord1');
check('demo mode explains why', w.toasts.some(t => t[0].includes('حالت سرور') && t[1] === 'warning'), true);

// phone missing (admin) still asks the server
let adminOpts = null;
w = boot({ call: (a, o) => { adminOpts = o; return Promise.resolve({ ok: true, data: { url: 'https://shop.test/invoice?id=o2&t=x' } }); } });
w.state.user = null;
w.aryOpenInvoice('o2');
await new Promise(r => setTimeout(r, 10));
check('admin link sends empty phone (session decides)', adminOpts.params.phone, '');

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
