import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
let pass = 0, fail = 0;
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); ok ? (pass++, console.log('PASS ' + l)) : (fail++, console.log('FAIL ' + l + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a))); };

// load manifest in a sandbox-ish way
const src = fs.readFileSync(path.join(ROOT, 'assets/js/img_variants.js'), 'utf8');
const window = {};
new Function('window', src)(window);
const V = window.ARY_IMG_VARIANTS;

check('manifest parsed', typeof V, 'object');
check('manifest has product images', Object.keys(V).filter(k => k.startsWith('assets/images/products/')).length, 8);
check('manifest has about/hero/logo', ['assets/img/photo/p1.png','assets/img/home/hero-slide-1.jpg','assets/img/logo/logo.png'].every(k => V[k]), true);

// every variant file exists and is a real WebP
let missing = [], badMagic = [], totalVariantBytes = 0;
for (const [srcPath, e] of Object.entries(V)) {
  if (!fs.existsSync(path.join(ROOT, srcPath))) missing.push(srcPath);
  for (const [w, v] of Object.entries(e.v)) {
    const f = path.join(ROOT, v);
    if (!fs.existsSync(f)) { missing.push(v); continue; }
    const buf = fs.readFileSync(f);
    if (buf.slice(0, 4).toString('ascii') !== 'RIFF' || buf.slice(8, 12).toString('ascii') !== 'WEBP') badMagic.push(v);
    totalVariantBytes += buf.length;
    if (+w > e.w) missing.push(v + ' (wider than source)');
  }
}
check('all variant files exist', missing, []);
check('all variants are real WebP', badMagic, []);
check('variant payload under 1.5 MB', totalVariantBytes < 1.5 * 1024 * 1024, true);

// attrs helper
const attrs = window.aryImgAttrs('assets/images/products/headphone-sonic-pro.jpg', { sizes: '320px' });
check('attrs include srcset', /srcset="[^"]+\.webp 480w/.test(attrs), true);
check('attrs include sizes', attrs.includes('sizes="320px"'), true);
check('attrs include width/height', /width="\d+" height="\d+"/.test(attrs), true);
check('attrs include async decoding', attrs.includes('decoding="async"'), true);
check('unknown image → empty', window.aryImgAttrs('assets/img/whatever.jpg'), '');
check('http image → empty (no local variants)', window.aryImgAttrs('https://cdn.example.com/a.jpg'), '');

// every catalog product can be served a srcset
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/demo-catalog.json'), 'utf8'));
const productImgs = (catalog.products || []).map(p => p.image || (p.images && p.images[0])).filter(Boolean);
check('catalog images all have variants', productImgs.filter(i => !window.aryImgAttrs(i)), []);

// wiring in the render code
const comp = fs.readFileSync(path.join(ROOT, 'assets/js/components.js'), 'utf8');
const pages = fs.readFileSync(path.join(ROOT, 'assets/js/pages.js'), 'utf8');
check('product card uses helper', comp.includes('aryImgAttrs(productImage'), true);
check('about block uses helper', pages.includes('aryImgAttrs(img, { sizes: \'(max-width: 768px) 100vw, 50vw\''), true);
check('gallery thumb uses helper', pages.includes("aryImgAttrs(img, { sizes: '96px' })"), true);
check('index.html loads manifest before components',
  fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').indexOf('img_variants.js') <
  fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').indexOf('components.js'), true);
check('generator script committed', fs.existsSync(path.join(ROOT, 'tools/make-variants.py')), true);

console.log(`\n${pass + fail} checks, ${fail} failure(s)`);
process.exit(fail ? 1 : 0);
