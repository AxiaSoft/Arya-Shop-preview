import { JSDOM } from 'jsdom';
import fs from 'fs';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://shop.test/', runScripts: 'outside-only' });
const { window } = dom;
let pass = 0, fail = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log('PASS ' + label); }
  else { fail++; console.log('FAIL ' + label + ' — expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
}

window.aryIcon = () => '';
window.state = { categories: [], page: 'home' };
window.config = { store_name: 'فروشگاه آکسیاسافت', hero_subtitle: 'زیرعنوان', primary_color: '#2563eb' };
window.socialLinks = {};
window.trustBadges = [];
window.navigate = () => {};
window.eval(fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/site_info.js', 'utf8'));
window.eval(fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/components.js', 'utf8'));

const si = window.AryaSiteInfo;
check('site info exposes display()', typeof si.display, 'function');
check('empty settings → pending', si.display('phone'), 'در حال تکمیل');
check('missing lists all four', si.missing(), ['legal_name', 'email', 'phone', 'address']);
check('not complete', si.complete(), false);
check('return window defaults to 0', si.windowDays(), 0);
check('faNum 14', si.faNum(14), '۱۴');

// ── footer, unconfigured ───────────────────────────────────
let footer = window.renderFooter();
check('footer keeps no fake phone', footer.includes('۰۲۱-۱۲۳۴۵۶۸'), false);
check('footer keeps no fake email', footer.includes('info@premium-shop.ir'), false);
check('footer keeps no fake address', footer.includes('تهران، ایران'), false);
check('footer says pending', (footer.match(/در حال تکمیل/g) || []).length >= 4, true);
check('footer has legal links', footer.includes("navigate('terms')") && footer.includes("navigate('returns')"), true);

// ── footer, configured ─────────────────────────────────────
si.setLocal({
  store_name: 'فروشگاه آریا', legal_name: 'شرکت آریا تجارت', email: 'sales@arya.example',
  phone: '021-91002000', address: 'تهران، خیابان ولیعصر، پلاک ۱۲', working_hours: 'شنبه تا پنج‌شنبه ۹ تا ۱۸',
  return_window_days: 14,
});
const cf = window.renderFooter();
check('footer shows real phone', cf.includes('021-91002000'), true);
check('footer shows real email', cf.includes('sales@arya.example'), true);
check('footer shows real address', cf.includes('خیابان ولیعصر'), true);
check('footer shows hours', cf.includes('۹ تا ۱۸'), true);
check('footer no longer pending', cf.includes('در حال تکمیل'), false);
check('store name applied to config', window.config.store_name, 'فروشگاه آریا');
check('complete now true', si.complete(), true);
check('window 14', si.windowDays(), 14);

// ── legal pages ────────────────────────────────────────────
window.eval(fs.readFileSync('/home/user/Arya-Shop-preview/assets/js/pages.js', 'utf8'));
const returns = window.renderLegalPage('returns');
check('returns mentions 14 days', returns.includes('۱۴ روز'), true);
check('returns shows no sample banner', returns.includes('محتوای نمونه'), false);
const terms = window.renderLegalPage('terms');
check('terms names company', terms.includes('شرکت آریا تجارت'), true);
check('terms shows phone', terms.includes('021-91002000'), true);

// empty again → banner returns (window still 14 from before: setLocal keeps it)
si.setLocal({ legal_name: '', email: '', phone: '', address: '' });
const emptyReturns = window.renderLegalPage('returns');
check('empty data shows sample banner', emptyReturns.includes('محتوای نمونه'), true);
check('empty data keeps known window', emptyReturns.includes('۱۴ روز'), true);

// window 0 → the page says it has not been decided
si.setLocal({ return_window_days: 0 });
const zeroReturns = window.renderLegalPage('returns');
check('window 0 → not set message', zeroReturns.includes('تعیین نشده'), true);
check('window 0 → no day count', /\d روز/.test(zeroReturns.replace('تعیین نشده', '')), false);
check('empty contact rows say pending', (emptyReturns.match(/در حال تکمیل/g) || []).length >= 4, true);

// ── load() from a stubbed server ───────────────────────────
let called = 0;
window.AryaServer = {
  isConfigured: () => true,
  siteInfo: async () => { called++; return { ok: true, data: { settings: {
    store_name: 'فروشگاه سروری', legal_name: 'شرکت سرور', email: 'a@b.co', phone: '02112345678',
    address: 'تهران', return_window_days: 7, missing: [], complete: true } } }; },
};
const settings = await si.load();
check('load() calls server once', called, 1);
check('load() applies legal name', settings.legal_name, 'شرکت سرور');
check('load() applies return window', si.windowDays(), 7);
check('load() marks complete', si.complete(), true);
check('load() sets store name', window.config.store_name, 'فروشگاه سروری');

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
