#!/usr/bin/env node
/**
 * php -l روی همهٔ فایل‌های PHP پروژه (بدون نیاز به نصب چیزی جز خود PHP).
 * خروجی صفر = همه سالم. در CI و محلی یکسان کار می‌کند.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const SKIP = new Set(['.git', 'node_modules', 'vendor', '.github']);
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.php')) files.push(p);
  }
})(root);

const probe = spawnSync('php', ['-v'], { encoding: 'utf8' });
if (probe.error) {
  console.log('SKIP: php نصب نیست — بررسی نحوی PHP اجرا نشد (در CI نصب است).');
  process.exit(0);
}

let bad = 0;
for (const f of files) {
  const r = spawnSync('php', ['-l', f], { encoding: 'utf8' });
  if (r.status !== 0) {
    bad++;
    console.log(`✗ ${path.relative(root, f)}\n${(r.stdout || '') + (r.stderr || '')}`);
  }
}
console.log(`${files.length} فایل PHP بررسی شد، ${bad} خطای نحوی.`);
process.exit(bad ? 1 : 0);
