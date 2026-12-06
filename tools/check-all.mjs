#!/usr/bin/env node
/**
 * اجراکنندهٔ همهٔ بررسی‌های استاتیک پروژه.
 *
 *   node tools/check-all.mjs
 *
 * هر فایل tools/checks/*.mjs یک بررسی مستقل است؛ خروجی صفر یعنی موفق.
 * خروجی این اسکریپت: خلاصهٔ PASS/FAIL و کد خروج ۱ اگر حتی یک بررسی شکست بخورد.
 * (در CI همین اسکریپت اجرا می‌شود؛ محلی هم بدون هیچ وابستگی اضافه کار می‌کند.)
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dir = path.join(root, 'tools', 'checks');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();

const failures = [];
const started = Date.now();

for (const file of files) {
  const full = path.join(dir, file);
  const t0 = Date.now();
  const res = spawnSync(process.execPath, [full], { cwd: root, encoding: 'utf8' });
  const ms = Date.now() - t0;
  const out = `${res.stdout || ''}${res.stderr || ''}`.trim();
  const lastLine = out.split('\n').filter(Boolean).pop() || '';
  const ok = res.status === 0;
  if (!ok) failures.push({ file, out });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${file.padEnd(20)} ${String(ms).padStart(5)}ms  ${lastLine.slice(0, 110)}`);
}

// بررسی پوشش کلاس‌های Tailwind (خروجی بیلد باید همهٔ کلاس‌های مصرفی را داشته باشد)
const tw = spawnSync(process.execPath, [path.join(root, 'tools', 'check-tailwind.mjs')], { cwd: root, encoding: 'utf8' });
const twLast = `${tw.stdout || ''}${tw.stderr || ''}`.trim().split('\n').filter(Boolean).pop() || '';
console.log(`${tw.status === 0 ? 'PASS' : 'FAIL'}  ${'check-tailwind'.padEnd(20)}          ${twLast.slice(0, 110)}`);
if (tw.status !== 0) failures.push({ file: 'tools/check-tailwind.mjs', out: `${tw.stdout}${tw.stderr}` });

const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log('');
if (failures.length === 0) {
  console.log(`✓ همهٔ ${files.length + 1} بررسی در ${secs} ثانیه بدون خطا تمام شد.`);
  process.exit(0);
}
console.log(`✗ ${failures.length} بررسی شکست خورد:`);
for (const f of failures) {
  console.log(`\n===== ${f.file} =====`);
  console.log(f.out.split('\n').slice(-40).join('\n'));
}
process.exit(1);
