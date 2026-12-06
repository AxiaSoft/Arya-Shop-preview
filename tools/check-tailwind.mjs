// ═══════════════════════════════════════════════════════════════
// بررسی پوشش Tailwind: هر کلاسِ استفاده‌شده در HTML/JS باید در
// assets/css/tailwind.css بیلد‌شده قاعده داشته باشد.
// اجرا:  node tools/check-tailwind.mjs      (کد خروج ۱ = کلاس گم‌شده)
// ═══════════════════════════════════════════════════════════════
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const files = ['index.html', 'admin.html', '404.html', ...fs.readdirSync(path.join(ROOT, 'assets/js'))
  .filter((f) => f.endsWith('.js') && f !== 'tailwind-cdn.js').map((f) => 'assets/js/' + f)];

// همهٔ CSSهای پروژه: کلاسی که در tailwind.css نباشد ممکن است کلاس سفارشی باشد
const cssFiles = ['assets/css/tailwind.css', 'assets/css/style.css', 'assets/css/theme.css', 'assets/css/ds.css'];
const css = cssFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');

// کلاس‌های موجود در CSS: .foo، .md\:bar، .bg-white\/10 …
const present = new Set();
for (const m of css.matchAll(/\.((?:\\.|[^\s,{>+~:.[\]()#])+)/g)) {
  present.add(m[1].replace(/\\(.)/g, '$1'));
}

// هستهٔ ابزارهایی که باید حتماً بیلد شوند (بقیه ممکن است کلاس سفارشی باشند)
// کلاس‌هایی که فقط «قلاب» هستند (بدون استایل عمدی) یا کلاس داینامیک ناقص
const ALLOW = new Set(['table-wrapper', 'mr-']);
const CORE = /^(?:-?(?:m|p)[trblxy]?-|w-|h-|min-|max-|text-|bg-|border|rounded|flex|grid|gap-|space-|items-|justify-|self-|order-|col-|row-|font-|leading-|tracking-|shadow|ring-|opacity-|z-|top-|bottom-|left-|right-|inset-|translate-|scale-|rotate-|skew-|transition|duration-|ease-|delay-|animate-|cursor-|select-|pointer-|overflow-|whitespace-|break-|truncate|line-clamp-|aspect-|object-|fill-|stroke-|backdrop-|blur|drop-shadow|sr-only|not-sr-only|uppercase|lowercase|capitalize|italic|underline|list-|align-|table|inline|block|hidden|absolute|relative|fixed|sticky|static|container|divide-|from-|via-|to-|outline|accent-|caret-)/;

const missing = new Map();
let scanned = 0;

for (const rel of files) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  // همهٔ رشته‌های داخل class="…" / class='…' / class={`…`}
  const re = /class(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/g;
  let m;
  while ((m = re.exec(src))) {
    let body = (m[1] ?? m[2] ?? m[3] ?? '');
    // حذف عبارات ${…} اما نگه‌داشتن رشته‌های داخلشان
    body = body.replace(/\$\{([^}]*)\}/g, (_, inner) => ' ' + (inner.match(/'([^']*)'|"([^"]*)"/g) || []).map((s) => s.slice(1, -1)).join(' ') + ' ');
    for (const tok of body.split(/[\s"'`]+/)) {
      if (!tok || !/^[a-zA-Z0-9:_./[\]%#!-]+$/.test(tok)) continue;
      scanned++;
      const base = tok.replace(/\/.*$/, '');
      if (present.has(tok) || present.has(base)) continue;
      // فقط ابزارهای هستهٔ Tailwind را گزارش کن (بقیه = کلاس سفارشی پروژه)
      if (ALLOW.has(tok)) continue;
      if (!CORE.test(tok)) continue;
      const key = tok;
      if (!missing.has(key)) missing.set(key, new Set());
      missing.get(key).add(rel);
    }
  }
}

const list = [...missing.entries()].sort((a, b) => b[1].size - a[1].size);
console.log(`checked ${scanned} class tokens · css classes ${present.size} · missing core utilities: ${list.length}`);
for (const [tok, where] of list.slice(0, 40)) {
  console.log('  ✗', tok, '←', [...where].slice(0, 3).join(', '));
}
process.exit(list.length ? 1 : 0);
