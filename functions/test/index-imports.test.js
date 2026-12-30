// index.js مابيتحمّلش في الاختبارات (محتاج Firebase)، فدالة منسية من سطر الاستيراد كانت بتبان بعد النشر بس.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
test('كل دالة index.js بينادي عليها من bundles.js متستوردة', () => {
  const src = read('index.js'), line = src.split('\n').filter(l => /^import .* from '\.\/bundles\.js';/.test(l)).join(' ');
  const names = [...read('bundles.js').matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
  assert.deepEqual(names.filter(n => new RegExp(`(?<![\\w.'])${n}\\(`).test(src) && !new RegExp(`\\b${n}\\b`).test(line) && !new RegExp(`(function|const|as) ${n}\\b`).test(src)), []);
});
