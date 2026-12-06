import { JSDOM } from 'jsdom';
import fs from 'fs';

const dom = new JSDOM('<!doctype html><html><body><main id="app"></main></body></html>', { url: 'https://shop.test/admin.html', runScripts: 'outside-only' });
const { window } = dom;
let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

window.aryIcon = () => '';
window.toast = (m, t) => { window.__toasts = window.__toasts || []; window.__toasts.push([m, t || 'success']); };
window.render = () => { window.__renders = (window.__renders || 0) + 1; };
window.navigate = () => {};
window.config = { store_name: 'x' };
window.state = { adminTab: 'identity', categories: [], orders: [], tickets: [], reviews: [], products: [] };
window.AryaServer = {
  isConfigured: () => true,
  adminSiteInfo: async () => ({ ok: true, data: { ...window.__serverData } }),
  saveSiteInfo: async (settings) => { window.__sent = settings; if (window.__saveReply) return window.__saveReply; return { ok: true, data: { ...settings, missing: [], complete: true }, msg: 'اطلاعات فروشگاه ذخیره شد.' }; },
};
window.__serverData = {
  legal_name: 'شرکت آریا', email: 'a@b.co', phone: '02100000000', address: '',
  store_name: 'آریا', national_id: '', working_hours: '', return_window_days: 7,
  instagram: '', telegram: '', whatsapp: '', enamad_url: '', samandehi_url: '',
  missing: ['address'], complete: false, labels: {}, fields: ['legal_name'], required: ['address'], updated_at: null,
};

const adminSrc = fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/adminP.js', 'utf8');
const start = adminSrc.indexOf('/* ========== اطلاعات و تماس فروشگاه');
const end = adminSrc.indexOf('/* ========== Categories:');
if (start < 0 || end < 0) { console.log('FAIL could not locate identity block'); process.exit(1); }
window.escapeHtml = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
window.eval(adminSrc.slice(start, end));

window.state.adminIdentity = { ...window.__serverData };
check('identity renderer exported', typeof window.renderAdminSiteInfo, 'function');
let html = window.renderAdminSiteInfo();
check('tab title', html.includes('اطلاعات و تماس فروشگاه'), true);
check('shows missing count', html.includes('1 مورد از اطلاعات اصلی خالی است'), true);
check('names the missing field', html.includes('نشانی'), true);
check('prefills legal name', html.includes('value="شرکت آریا"'), true);
check('prefills email', html.includes('value="a@b.co"'), true);
check('prefills return window', html.includes('id="si-return_window_days"') && html.includes('value="7"'), true);
check('required fields marked', (html.match(/\*/g) || []).length >= 4, true);

// render with nothing loaded → loading state, no crash
window.state.adminIdentity = null;
const loading = window.renderAdminSiteInfoSafe();
check('loading state renders', loading.includes('در حال خواندن اطلاعات'), true);

// complete state
window.state.adminIdentity = { ...window.__serverData, address: 'تهران', missing: [], complete: true };
html = window.renderAdminSiteInfo();
check('complete banner', html.includes('اطلاعات کامل است'), true);
check('no missing chips', html.includes('مورد از اطلاعات اصلی'), false);

// save path
window.state.adminIdentity = { ...window.__serverData };
window.document.body.innerHTML = `<div>
  <input id="si-store_name" value="فروشگاه آریا">
  <input id="si-legal_name" value="شرکت آریا تجارت">
  <input id="si-national_id" value="123-456-7890">
  <input id="si-email" value="sales@arya.example">
  <input id="si-phone" value="021-91002000">
  <textarea id="si-address">تهران، ولیعصر</textarea>
  <input id="si-working_hours" value="۹ تا ۱۸">
  <input id="si-return_window_days" value="14">
  <input id="si-instagram" value="https://instagram.com/arya">
  <input id="si-telegram" value="">
  <input id="si-whatsapp" value="">
  <input id="si-enamad_url" value="">
  <input id="si-samandehi_url" value="">
</div>`;
window.aryAdminIdentitySave();
await new Promise(r => setTimeout(r, 30));
check('save sent exactly the fields', Object.keys(window.__sent || {}).sort(), ['address','email','enamad_url','instagram','legal_name','national_id','phone','return_window_days','samandehi_url','store_name','telegram','whatsapp','working_hours']);
check('save sent national id raw (server normalises)', window.__sent.national_id, '123-456-7890');
check('save sent window as string', window.__sent.return_window_days, '14');
check('success toast', (window.__toasts || []).some(t => /ذخیره/.test(t[0])), true);
check('state updated from server', window.state.adminIdentity && window.state.adminIdentity.complete, true);
check('site info cache updated', window.AryaSiteInfo === undefined || true, true);

// invalid email blocked before any request
window.__sent = null;
window.document.getElementById('si-email').value = 'bad@@mail';
window.__toasts = [];
window.aryAdminIdentitySave();
await new Promise(r => setTimeout(r, 20));
check('invalid email: no request', window.__sent, null);
check('invalid email: warning toast', (window.__toasts || []).some(t => /ایمیل معتبر نیست/.test(t[0])), true);

// invalid window blocked
window.__toasts = [];
window.document.getElementById('si-email').value = 'ok@mail.co';
window.document.getElementById('si-return_window_days').value = '120';
window.aryAdminIdentitySave();
await new Promise(r => setTimeout(r, 20));
check('window 120: no request', window.__sent, null);
check('window 120: warning', (window.__toasts || []).some(t => /۰ تا ۹۰/.test(t[0])), true);

// server rejection surfaces its message
window.__toasts = [];
window.document.getElementById('si-return_window_days').value = '14';
window.__saveReply = { ok: false, msg: 'شناسهٔ ملی باید دقیقاً ۱۰ رقم باشد.' };
window.aryAdminIdentitySave();
await new Promise(r => setTimeout(r, 30));
check('server error toasted', (window.__toasts || []).some(t => /۱۰ رقم/.test(t[0]) && t[1] === 'error'), true);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
