import { JSDOM } from 'jsdom';
import fs from 'fs';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://shop.test/admin.html', runScripts: 'outside-only' });
const { window } = dom;
let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

window.aryIcon = () => '';
window.escapeHtml = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
window.toast = (m, t) => { window.__toasts = window.__toasts || []; window.__toasts.push([m, t || 'success']); };
window.render = () => {};
window.state = { adminTab: 'sms' };
window.__calls = [];
window.AryaServer = {
  isConfigured: () => true,
  call: async (action, opts) => {
    window.__calls.push([action, opts]);
    if (action === 'admin_sms_save') return window.__saveReply || { ok: true, data: window.__server, msg: 'تنظیمات پیامک ذخیره شد.' };
    if (action === 'admin_sms_test') return window.__testReply || { ok: true, data: { settings: window.__server }, msg: 'پیامک ارسال شد.' };
    return { ok: true, data: window.__server };
  },
};
window.__server = {
  enabled: true, provider: 'kavenegar', hasKey: true, keyPreview: 'kave••••••-key',
  sender: '10004346', genericUrl: '', pricePerSms: 180, monthlyBudget: 50000,
  charsPerSegment: 70,
  events: { otp_admin: true, otp_user: true, password_reset: true, order_status: false, ticket_reply: true, test: true },
  eventsCatalog: {}, providers: ['outbox','kavenegar','smsir','generic'],
  stats: { sent: 4, failed: 1, blocked: 2, queued: 0 },
  spent: 20000, remaining: 30000,
  log: [
    { event: 'otp_user', phone: '0912***89', segments: 1, cost: 180, status: 'sent', detail: 'HTTP 200', createdAt: '2026-12-05T11:00:00Z' },
    { event: 'test', phone: '0935***12', segments: 3, cost: 540, status: 'failed', detail: 'HTTP 401', createdAt: '2026-12-05T10:50:00Z' },
  ],
};

const src = fs.readFileSync('/home/user/Arya-Shop-preview/assets/images/../../assets/js/adminP.js', 'utf8');
const start = src.indexOf('/* ========== پنل پیامک');
const end = src.indexOf('/* ========== Categories:');
if (start < 0 || end < 0) { console.log('FAIL could not locate sms block'); process.exit(1); }
window.eval(src.slice(start, end));

check('sms renderer exported', typeof window.renderAdminSms, 'function');
window.state.adminSms = { ...window.__server };
let html = window.renderAdminSms();
check('title', html.includes('پیامک'), true);
check('active banner', html.includes('ارسال فعال است'), true);
check('provider shown', html.includes('کاوه‌نگار'), true);
check('key preview masked', html.includes('kave••••••-key'), true);
check('key input empty', /id="sms-api-key"[^>]*value=""/.test(html), true);
check('clear key toggle', html.includes('sms-clear-key'), true);
check('budget bar present', html.includes('مصرف این ماه') && html.includes('۴۰٪'), true);
check('spent of budget in persian digits', html.includes('۲۰٬۰۰۰') || html.includes('۲۰۰۰۰'), true);
check('event switches', (html.match(/data-sms-event=/g) || []).length, 6);
check('order_status unchecked', /data-sms-event="order_status"[^>]*?(?<!checked)>/.test(html), true);
check('log masks phone', html.includes('0912***89'), true);
check('log shows segments', html.includes('۳ بخش'), true);
check('stats line', html.includes('ارسال‌شده 4'), true);

window.state.adminSms = null;
check('loading state', window.renderAdminSmsSafe().includes('در حال خواندن تنظیمات'), true);

window.state.adminSms = { ...window.__server, spent: 50000 };
check('budget full warning', window.renderAdminSms().includes('سقف بودجه تکمیل شده'), true);

window.state.adminSms = { ...window.__server, enabled: false, provider: 'outbox' };
check('disabled banner', window.renderAdminSms().includes('خاموش است'), true);

// save payload
window.state.adminSms = { ...window.__server };
window.document.body.innerHTML = `
  <input id="sms-enabled" type="checkbox" checked>
  <select id="sms-provider"><option value="smsir" selected>smsir</option></select>
  <input id="sms-api-key" value="">
  <input id="sms-sender" value="3000">
  <input id="sms-generic-url" value="">
  <input id="sms-price" value="200">
  <input id="sms-budget" value="100000">
  <input id="sms-chars" value="70">
  <input data-sms-event="otp_admin" type="checkbox" checked>
  <input data-sms-event="otp_user" type="checkbox" checked>
  <input data-sms-event="password_reset" type="checkbox">
  <input data-sms-event="order_status" type="checkbox">
  <input data-sms-event="ticket_reply" type="checkbox" checked>
  <input data-sms-event="test" type="checkbox" checked>`;
window.aryAdminSmsSave();
await new Promise(r => setTimeout(r, 30));
const save = window.__calls.find(c => c[0] === 'admin_sms_save');
check('save called', !!save, true);
check('save payload provider', save[1].body.settings.provider, 'smsir');
check('save payload budget', save[1].body.settings.monthly_budget, '100000');
check('blank key not sent', 'api_key' in save[1].body.settings, false);
check('save payload events', save[1].body.settings.events.password_reset, false);
check('state updated', window.state.adminSms.provider, 'kavenegar');

// typed key sent
window.__calls = [];
window.document.getElementById('sms-api-key').value = 'NEW-KEY-123';
window.aryAdminSmsSave();
await new Promise(r => setTimeout(r, 20));
check('typed key sent', window.__calls.find(c => c[0] === 'admin_sms_save')[1].body.settings.api_key, 'NEW-KEY-123');

// generic without url blocked client-side
window.__calls = []; window.__toasts = [];
window.document.getElementById('sms-provider').innerHTML = '<option value="generic" selected>generic</option>';
window.document.getElementById('sms-generic-url').value = 'nope';
window.aryAdminSmsSave();
await new Promise(r => setTimeout(r, 20));
check('generic without url: no request', window.__calls.length, 0);
check('generic without url: warning', (window.__toasts || []).some(t => /آدرس https/.test(t[0])), true);

// provider without line blocked
window.__calls = []; window.__toasts = [];
window.document.getElementById('sms-generic-url').value = 'https://hook.example/sms';
window.document.getElementById('sms-sender').value = '';
window.aryAdminSmsSave();
await new Promise(r => setTimeout(r, 20));
check('missing sender: no request', window.__calls.length, 0);
check('missing sender: warning', (window.__toasts || []).some(t => /فرستنده/.test(t[0])), true);

// test send + server error
window.document.getElementById('sms-sender').value = '3000';
window.__calls = []; window.__toasts = [];
window.aryAdminSmsTest();
await new Promise(r => setTimeout(r, 30));
check('test send calls server', window.__calls.some(c => c[0] === 'admin_sms_test'), true);
check('test toast', (window.__toasts || []).some(t => /ارسال/.test(t[0])), true);

window.__testReply = { ok: false, msg: 'سقف بودجهٔ ماهانه تکمیل شده است (مصرف: ۵۰٬۰۰۰ از ۵۰٬۰۰۰ تومان).' };
window.__toasts = [];
window.aryAdminSmsTest();
await new Promise(r => setTimeout(r, 30));
check('budget error surfaced', (window.__toasts || []).some(t => /بودجه/.test(t[0]) && t[1] === 'error'), true);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
