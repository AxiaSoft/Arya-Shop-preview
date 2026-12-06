/**
 * بررسی دسترس‌پذیری (a11y) — چیزهایی که به‌راحتی با یک رندر مجدد از بین می‌روند:
 *  ۱. پیوند «پرش به محتوای اصلی» در هر دو صفحه (ویترین و پنل) و اولین عنصر قابل‌فوکوس بودن
 *  ۲. هدف فوکوس (#app / main) موجود باشد
 *  ۳. استایل فوکوس سراسری (:focus-visible) و استایل پیوند پرش
 *  ۴. نبودِ رنگ‌های کم‌کنتراست (text-white/40 و کمتر) در ویترین و پنل
 *  ۵. تلهٔ فوکوس در کشوی منو و پنل فیلتر
 *  ۶. کشو با aria-modal/aria-hidden و دکمهٔ بستن برچسب‌دار
 *  ۷. احترام به prefers-reduced-motion
 *  ۸. alt روی تصاویر ثابت HTML
 */
import fs from 'node:fs';

const read = (p) => fs.readFileSync(process.cwd() + '/' + p, 'utf8');
const strip = (h) => h.replace(/<!--[\s\S]*?-->/g, '');

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; return; }
  fail++;
  console.log(`FAIL ${label}${detail ? ' — ' + detail : ''}`);
}

const index = strip(read('index.html'));
const admin = strip(read('admin.html'));
const style = read('assets/css/style.css');
const functions = read('assets/js/functions.js');
const components = read('assets/js/components.js');
const pages = read('assets/js/pages.js');
const cssAll = ['assets/css/style.css', 'assets/css/theme.css', 'assets/css/ds.css', 'assets/css/tailwind.css']
  .map(read).join('\n');

// ۱) پیوند پرش
for (const [name, html] of [['index.html', index], ['admin.html', admin]]) {
  const m = html.match(/<a class="ary-skip-link"[^>]*href="#([^"]+)"/);
  check(`${name}: پیوند پرش به محتوای اصلی`, !!m, 'href پیدا نشد');
  check(`${name}: پیوند پرش داخل <body> و پیش از محتواست`,
    !!m && html.indexOf('ary-skip-link') < html.indexOf('id="app"'));
  check(`${name}: هدف پیوند (#${m ? m[1] : 'app'}) موجود است`,
    !!m && html.includes(`id="${m[1]}"`));
  // اولین لینک بدنه باید همین باشد
  const firstLink = (html.match(/<body[\s\S]*?<a\b[^>]*>/i) || [''])[0];
  check(`${name}: پیوند پرش اولین لینک بدنه است`, firstLink.includes('ary-skip-link'), firstLink.slice(0, 80));
  check(`${name}: lang و dir تعریف شده`, /<html[^>]+lang="fa"/.test(html) && /dir="rtl"/.test(html));
}

// ۳) استایل فوکوس
check('style.css: استایل .ary-skip-link', /\.ary-skip-link\s*\{/.test(style));
check('style.css: نمایان‌شدن پیوند با فوکوس', /\.ary-skip-link:focus(-visible)?[^{]*\{[^}]*opacity:\s*1/.test(style));
check('استایل فوکوس سراسری :focus-visible', /(^|\})\s*:focus-visible\s*\{/.test(style) || /:where\(button, a, \[role="button"\]/.test(cssAll));
// حلقهٔ فوکوس می‌تواند outline باشد یا box-shadow؛ اما نه «هیچ‌کدام».
const noOutlineRules = cssAll.match(/:focus-visible[^{]*\{[^}]*\}/g) || [];
check(
  ':focus-visible همیشه نشانهٔ دیداری دارد (outline یا box-shadow)',
  noOutlineRules.every((r) => !/outline:\s*none/.test(r) || /box-shadow:\s*(?!none)/.test(r)),
  noOutlineRules.filter((r) => /outline:\s*none/.test(r) && !/box-shadow:\s*(?!none)/.test(r)).join(' ')
);

// ۴) کنتراست: نسبت شفافیت متن سفید روی پس‌زمینهٔ تیره
const LOW = /text-white\/(?:[0-3]\d|4[0-4])\b/g;
for (const [name, src] of [
  ['index.html', index], ['admin.html', admin],
  ['assets/js/pages.js', pages], ['assets/js/components.js', components],
  ['assets/js/adminP.js', read('assets/js/adminP.js')],
]) {
  const hits = (src.match(LOW) || []).filter((t) => {
    const n = Number(t.split('/')[1]);
    return n < 45; // ۴۵٪ روی پس‌زمینهٔ تیره ≈ 4.6:1
  });
  check(`${name}: بدون متن کم‌کنتراست (text-white/<45٪)`, hits.length === 0, `${hits.length} مورد: ${hits.slice(0, 5).join(', ')}`);
}

// ۵) تلهٔ فوکوس
check('functions.js: aryFocusTrap تعریف شده', /window\.aryFocusTrap\s*=/.test(functions));
check('functions.js: تله Tab را می‌گیرد', /e\.key !== 'Tab'/.test(functions) && /preventDefault\(\)[\s\S]{0,80}first\.focus\(\)/.test(functions));
check('functions.js: فوکوس قبلی بازگردانده می‌شود', /restore[\s\S]{0,120}focus\(\{ preventScroll: true \}\)/.test(functions));
check('components.js: کشوی منو تلهٔ فوکوس دارد', /aryFocusTrap\('menu'/.test(components));
check('pages.js: پنل فیلتر تلهٔ فوکوس دارد', /aryFocusTrap\('filter'/.test(pages));

// ۶) نقش‌ها و برچسب‌های کشو
check('کشو: role="dialog" و aria-modal', /role="dialog"[^>]*aria-modal="true"/.test(components) || /aria-modal="true"[^>]*role="dialog"/.test(components));
check('کشو: aria-hidden هنگام باز/بسته شدن به‌روز می‌شود', /setAttribute\('aria-hidden'/.test(components));
check('کشو: دکمهٔ بستن با aria-label', /class="[^"]*gpt5-drawer-close[^"]*"[^>]*aria-label|aria-label="بستن منو"/.test(components));
check('پنل فیلتر: aria-hidden و aria-expanded به‌روز می‌شوند',
  /setAttribute\('aria-hidden'/.test(pages) && /setAttribute\('aria-expanded'/.test(pages));

// ۷) کاهش حرکت
check('prefers-reduced-motion پشتیبانی می‌شود', (cssAll.match(/prefers-reduced-motion/g) || []).length >= 3);

// ۸) alt در HTMLهای ثابت
for (const [name, html] of [['index.html', index], ['admin.html', admin]]) {
  const imgs = html.match(/<img\b[^>]*>/g) || [];
  const bad = imgs.filter((t) => !/\balt=/.test(t));
  check(`${name}: همهٔ imgها alt دارند (${imgs.length} تصویر)`, bad.length === 0, bad.slice(0, 2).join(' '));
}

console.log(`${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
