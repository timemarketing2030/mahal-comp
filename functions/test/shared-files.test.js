// العنوان التاني (web.app) بيقدّم src وassets بس: 27-12 المنصة وقفت عليه لأن store.js كان بيستورد من functions/src.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { posix } from 'node:path';
import { SHARED, copyOf, copyText } from '../sync-shared.mjs';
import { upstreamPath } from '../src/site.js';

const root = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/');

test('نسخ src/shared مطابقة للأصل في functions/src', () => {
  for (const n of SHARED) assert.equal(readFileSync(copyOf(n), 'utf8').replaceAll('\r\n', '\n'), copyText(n), `${n}: شغّل node functions/sync-shared.mjs`);
});

test('كل ملف بتستورده الواجهة موجود ومسموح على العنوان التاني', () => {
  const files = readdirSync(root + 'src', { recursive: true }).map(f => 'src/' + String(f).replaceAll('\\', '/')).filter(f => f.endsWith('.js') && !/^src\/(demo|vendor)\//.test(f));
  const bad = [];
  for (const f of files) {
    let s = readFileSync(root + f, 'utf8');
    // الوضع التجريبي (?demo) مش للفريق، فمسموحله يستورد من السيرفر وقت الاستخدام
    if (f === 'src/core/store.js') s = s.replace(/import\('[./]*functions\/src\/[^']+'\)/g, '');
    for (const [, spec] of s.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"]+)['"]/g)) {
      const p = posix.join(posix.dirname(f), spec);
      if (!upstreamPath('/' + p) || !existsSync(root + p)) bad.push(`${f} ← ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
});
