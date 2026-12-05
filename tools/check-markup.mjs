#!/usr/bin/env node
/**
 * Static markup guard for the hand-written template strings in assets/js.
 *
 *   node tools/check-markup.mjs
 *
 * The storefront renders thousands of lines of HTML from JS template literals,
 * so a misplaced attribute is invisible until somebody opens that exact view.
 * A real example this catches: an accessibility pass inserted `for="…"` at a
 * character offset that landed *inside* `class="…"`, which both broke the
 * styling and printed `for="addr-title"` as visible text on the page.
 *
 * Checks:
 *   1. every `for="…"` lives inside a tag (not in text content)
 *   2. every `for="…"` target has a matching `id="…"` in the same file
 *   3. no attribute mangled into `class= for=` / `="…""…"` / `class="…"for=`
 *   4. no `<label>` without `for=` and without a nested control
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const files = [
  'assets/js/pages.js',
  'assets/js/adminP.js',
  'assets/js/components.js',
  'assets/js/functions.js',
  'assets/js/confirm_modal.js',
];

let problems = 0;
const report = (file, line, message, snippet) => {
  problems++;
  console.log(`FAIL  ${file}:${line}  ${message}`);
  if (snippet) console.log(`      ${snippet.trim().slice(0, 160)}`);
};

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

for (const rel of files) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const src = fs.readFileSync(file, 'utf8');

  // 1 + 2: `for=` must be an attribute and must resolve to an id
  const ids = new Set([...src.matchAll(/\bid="([^"$]+)"/g)].map((m) => m[1]));
  for (const m of src.matchAll(/\bfor="([^"]+)"/g)) {
    const i = m.index;
    const insideTag = src.lastIndexOf('<', i) > src.lastIndexOf('>', i);
    if (!insideTag) {
      report(rel, lineOf(src, i), '`for=` appears outside a tag (rendered as text)', src.slice(i - 60, i + 40));
      continue;
    }
    const target = m[1];
    if (target.includes('$')) continue; // template interpolation, checked at runtime
    if (!ids.has(target)) {
      report(rel, lineOf(src, i), `\`for="${target}"\` has no matching id`, src.slice(i - 40, i + 60));
    }
  }

  // 3: attribute shapes that cannot be intentional
  const mangled = [
    [/class=\s+for=/, '`class= for=` — attribute order corrupted'],
    [/class="[^"]*\bfor="[^"]*"[a-zA-Z]/, '`for=` injected inside a class attribute'],
    [/=\s*"([^"]*)"\s*"[a-zA-Z-]+="/, 'two quoted values back to back'],
  ];
  for (const [re, message] of mangled) {
    for (const m of src.matchAll(new RegExp(re, 'g'))) {
      report(rel, lineOf(src, m.index), message, src.slice(m.index - 40, m.index + 80));
    }
  }

  // 4: labels must be associated (for= or a nested control)
  for (const m of src.matchAll(/<label\b[^>]*>/g)) {
    const tag = m[0];
    const rest = src.slice(m.index + tag.length, m.index + tag.length + 3000);
    const closes = rest.indexOf('</label>');
    const nested = closes !== -1 && /<(input|select|textarea)\b/.test(rest.slice(0, closes));
    if (!/\bfor="/.test(tag) && !nested) {
      report(rel, lineOf(src, m.index), '<label> without for= and without a nested control', tag);
    }
  }
}

console.log(
  problems === 0
    ? `\nOK — ${files.length} files scanned, no markup defects`
    : `\n${problems} markup problem(s)\n`
);
process.exit(problems === 0 ? 0 : 1);
