// ═══════════════════════════════════════════════════════════════
// تست دارایی‌ها و مسیرهای استاتیک (pages_assets.test.mjs)
//
// دقیقاً همان دو شکایتی را می‌سنجد که روی GitHub Pages دیده شد:
//   ۱) «تصاویر لود نمی‌شوند»  → هر مسیر تصویر/اسکریپت/استایلِ نسبی در
//      HTML و دادهٔ دمو باید در مخزن موجود باشد و هیچ ارجاع مطلقی مثل
//      «/assets/…» (که ریشهٔ دامنه را هدف می‌گیرد و در زیرپوشه ۴۰۴ می‌دهد)
//      وجود نداشته باشد.
//   ۲) «رفرش ۴۰۴ می‌دهد» → ۴۰۴.html باید مسیرهای اپ را با هش به index.html
//      برگرداند؛ منطقش در assets/js/static_404.js است.
//
// اجرا:  node --test tests/node/pages_assets.test.mjs
// ═══════════════════════════════════════════════════════════════
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, String(p).replace(/^\/+/, '').split('?')[0].split('#')[0]));

const catalog = JSON.parse(read('assets/data/demo-catalog.json'));
const SITE_HTML = ['index.html', 'admin.html', '404.html'];
const IMG_EXT = /\.(png|jpe?g|webp|gif|svg|avif)$/i;

test('همهٔ تصاویر محصولات و مقاله‌های دمو موجودند', () => {
  const missing = [];
  for (const p of catalog.products || []) {
    if (p.image && !exists(p.image)) missing.push('product: ' + p.image);
    if (Array.isArray(p.gallery)) {
      for (const g of p.gallery) {
        const src = typeof g === 'string' ? g : (g && (g.url || g.src));
        if (src && IMG_EXT.test(src) && !exists(src)) missing.push('gallery: ' + src);
      }
    }
  }
  for (const b of catalog.posts || catalog.blog || []) {
    const cover = b.cover || b.image;
    if (cover && !exists(cover)) missing.push('post: ' + cover);
  }
  assert.deepEqual(missing, [], 'فایل تصویرِ گمشده: ' + missing.join(', '));
});

test('همهٔ کلیدها و نسخه‌های img_variants.js روی دیسک هستند', () => {
  const src = read('assets/js/img_variants.js');
  const paths = new Set();
  for (const m of src.matchAll(/"(assets\/[^"]+)"/g)) paths.add(m[1]);
  const missing = [...paths].filter((p) => !exists(p));
  assert.deepEqual(missing, [], 'مسیر گمشده در img_variants: ' + missing.join(', '));
  assert.ok(paths.size >= 20, 'انتظار می‌رفت نقشهٔ نسخه‌ها دست‌کم ۲۰ مسیر داشته باشد');
});

test('هیچ ارجاع دارایی مطلقی (ریشهٔ دامنه) در HTML نیست', () => {
  for (const file of SITE_HTML) {
    const html = read(file);
    const bad = [...html.matchAll(/(?:src|href|srcset|poster)\s*=\s*"(\/?assets\/[^"]*)"/g)]
      .map((m) => m[1])
      .filter((v) => v.startsWith('/'));
    assert.deepEqual(bad, [], file + ' ارجاع مطلق دارد: ' + bad.join(', '));
  }
});

test('هر فایلِ ارجاع‌داده‌شده در HTML موجود است', () => {
  const missing = [];
  for (const file of SITE_HTML) {
    const html = read(file);
    for (const m of html.matchAll(/(?:src|href)\s*=\s*"([^"#:]+\.(?:js|css|png|jpe?g|webp|svg|ico|woff2?))(?:\?[^"]*)?"/gi)) {
      const ref = m[1];
      if (/^(https?:)?\/\//i.test(ref) || ref.startsWith('data:')) continue;
      if (!exists(ref)) missing.push(file + ' → ' + ref);
    }
  }
  assert.deepEqual(missing, [], 'دارایی گمشده: ' + missing.join(', '));
});

test('کد جاوااسکریپت، مسیر دارایی را با «/» ریشه‌ای نمی‌سازد', () => {
  // tailwind-cdn.js مینیفای‌شده و پرنویسه است؛ از این بررسی کنار است.
  const files = fs.readdirSync(path.join(ROOT, 'assets/js')).filter((f) => f.endsWith('.js') && f !== 'tailwind-cdn.js');
  const bad = [];
  for (const f of files) {
    const src = read('assets/js/' + f);
    for (const m of src.matchAll(/["'`](\/assets\/[^"'`]+)["'`]/g)) {
      // استثنا: خودِ شناسایی پایه در navigation.js که مسیر اسکریپت را می‌خواند
      if (f === 'navigation.js' && m[1] === '/assets/js/') continue;
      bad.push(f + ' → ' + m[1]);
    }
  }
  assert.deepEqual(bad, [], 'مسیر مطلق دارایی در JS: ' + bad.join(', '));
});

test('404.html مسیرهای اپ را به اپ برمی‌گرداند', () => {
  const html = read('404.html');
  assert.match(html, /assets\/js\/static_404\.js/, '404.html باید منطق بازگردانی را بارگذاری کند');

  const mod = { exports: {} };
  new Function('module', 'exports', read('assets/js/static_404.js'))(mod, mod.exports);
  const { resolve } = mod.exports;

  assert.equal(resolve('/Arya-Shop-preview/shop'), '/Arya-Shop-preview/index.html#/shop');
  assert.equal(resolve('/Arya-Shop-preview/product/12'), '/Arya-Shop-preview/index.html#/shop');
  assert.equal(resolve('/Arya-Shop-preview/article/5'), '/Arya-Shop-preview/index.html#/article/5');
  assert.equal(resolve('/shop'), '/index.html#/shop');
  assert.equal(resolve('/Arya-Shop-preview/'), null, 'ریشهٔ سایت نباید ریدایرکت شود');
  assert.equal(resolve('/Arya-Shop-preview/assets/img/logo/logo.png'), null, 'درخواست دارایی نباید ریدایرکت شود');
});
