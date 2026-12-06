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
window.state = { adminTab: 'email' };
window.__calls = [];
window.AryaServer = {
  isConfigured: () => true,
  call: async (action, opts) => {
    window.__calls.push([action, opts]);
    if (action === 'admin_email_save') return window.__saveReply || { ok: true, data: window.__server, msg: 'تنظیمات ایمیل ذخیره شد.' };
    if (action === 'admin_email_test') return window.__testReply || { ok: true, data: { settings: window.__server }, msg: 'ایمیل ارسال شد.' };
    return { ok: true, data: window.__server };
  },
};
window.__server = {
  enabled: true, transport: 'smtp', host: 'smtp.shop.test', port: 587, encryption: 'tls',
  username: 'shop@shop.test', hasPassword: true, passwordPreview: 'secr••••••1234',
  fromAddress: 'shop@shop.test', fromName: 'فروشگاه آریا',
  events: { password_reset: true, order_status: true, ticket_reply: false, test: true },
  eventsCatalog: {}, transports: ['outbox', 'smtp', 'mail'],
  log: [
    { event: 'order_status', to: 's***@shop.test', status: 'sent', detail: 'accepted', createdAt: '2026-12-05T10:00:00Z' },
    { event: 'test', to: 'a*@x.co', status: 'failed', detail: 'connect_failed', createdAt: '2026-12-05T09:58:00Z' },
  ],
  stats: { sent: 1, failed: 1, blocked: 0, queued: 2 },
};

const src = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/adminP.js', 'utf8');
const start = src.indexOf('/* ========== پنل ایمیل');
const end = src.indexOf('/* ========== Categories:');
if (start < 0 || end < 0) { console.log('FAIL could not locate email block'); process.exit(1); }
window.eval(src.slice(start, end));

check('email renderer exported', typeof window.renderAdminEmail, 'function');
window.state.adminEmail = { ...window.__server };
let html = window.renderAdminEmail();
check('title', html.includes('ایمیل'), true);
check('active banner', html.includes('ارسال فعال است'), true);
check('shows transports', html.includes('SMTP') && html.includes('outbox'), true);
check('prefills host', html.includes('value="smtp.shop.test"'), true);
check('prefills port', html.includes('value="587"'), true);
check('password field blank', html.includes('id="em-password"') && /id="em-password"[^>]*value=""/.test(html), true);
check('masked preview shown', html.includes('secr••••••1234'), true);
check('no raw password anywhere', html.includes('passwordPreview') === false, true);
check('clear-password toggle', html.includes('em-clear-password'), true);
check('event switches render', (html.match(/data-email-event=/g) || []).length, 4);
check('ticket event unchecked', /data-email-event="ticket_reply"[^>]*?(?<!checked)>/.test(html), true);
check('log table shows sent row', html.includes('ارسال شد'), true);
check('log masks recipient', html.includes('s***@shop.test'), true);
check('log shows failure', html.includes('ناموفق'), true);
check('stats line', html.includes('ارسال‌شده 1'), true);

// loading state
window.state.adminEmail = null;
check('loading state', window.renderAdminEmailSafe().includes('در حال خواندن تنظیمات'), true);

// disabled state banner
window.state.adminEmail = { ...window.__server, enabled: false };
check('disabled banner', window.renderAdminEmail().includes('خاموش است'), true);

// save payload
window.state.adminEmail = { ...window.__server };
window.document.body.innerHTML = `
  <input id="em-enabled" type="checkbox" checked>
  <input type="radio" name="em-transport" value="smtp" checked>
  <input id="em-host" value="smtp.shop.test">
  <input id="em-port" value="465">
  <select id="em-encryption"><option value="ssl" selected>ssl</option></select>
  <input id="em-username" value="shop@shop.test">
  <input id="em-password" value="">
  <input id="em-from-address" value="shop@shop.test">
  <input id="em-from-name" value="آریا">
  <input data-email-event="password_reset" type="checkbox" checked>
  <input data-email-event="order_status" type="checkbox">
  <input data-email-event="ticket_reply" type="checkbox">
  <input data-email-event="test" type="checkbox" checked>`;
window.aryAdminEmailSave();
await new Promise(r => setTimeout(r, 30));
const saveCall = window.__calls.find(c => c[0] === 'admin_email_save');
check('save called', !!saveCall, true);
check('save sends settings key', Object.keys(saveCall[1].body), ['settings']);
check('save payload host', saveCall[1].body.settings.host, 'smtp.shop.test');
check('save payload port', saveCall[1].body.settings.port, '465');
check('save payload events', saveCall[1].body.settings.events, { password_reset: true, order_status: false, ticket_reply: false, test: true });
check('blank password not sent', 'password' in saveCall[1].body.settings, false);
check('state updated after save', window.state.adminEmail.host, 'smtp.shop.test');

// password typed → sent
window.__calls = [];
window.document.getElementById('em-password').value = 'New#Pass1';
window.aryAdminEmailSave();
await new Promise(r => setTimeout(r, 20));
check('typed password sent', window.__calls.find(c => c[0] === 'admin_email_save')[1].body.settings.password, 'New#Pass1');

// smtp without host blocked before request
window.__calls = [];
window.document.getElementById('em-host').value = '';
window.__toasts = [];
window.aryAdminEmailSave();
await new Promise(r => setTimeout(r, 20));
check('smtp without host: no request', window.__calls.length, 0);
check('smtp without host: warning', (window.__toasts || []).some(t => /آدرس سرور/.test(t[0])), true);

// test send
window.__calls = [];
window.document.getElementById('em-host').value = 'smtp.shop.test';
window.aryAdminEmailTest();
await new Promise(r => setTimeout(r, 30));
check('test send calls server', window.__calls.some(c => c[0] === 'admin_email_test'), true);
check('test toast', (window.__toasts || []).some(t => /ارسال/.test(t[0])), true);

// server rejection surfaces
window.__testReply = { ok: false, msg: 'ارسال ناموفق: connect_failed' };
window.__toasts = [];
window.aryAdminEmailTest();
await new Promise(r => setTimeout(r, 30));
check('server error toasted', (window.__toasts || []).some(t => /connect_failed/.test(t[0]) && t[1] === 'error'), true);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
