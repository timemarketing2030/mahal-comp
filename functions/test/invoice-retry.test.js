import test from 'node:test';
import assert from 'node:assert/strict';
import { again } from '../src/bundles.js';

test('فاتورة سلة: 429 بيتعاد لحد ما ينجح، والرفض العادي مابيتعادش', async () => {
  let n = 0;
  const ok = await again(async () => ({ status: ++n < 3 ? 429 : 200 }), 1);
  assert.equal(ok.status, 200); assert.equal(n, 3);
  n = 0;
  const busy = await again(async () => ({ status: (n++, 429) }), 1);
  assert.equal(busy.status, 429); assert.equal(n, 5);
  n = 0;
  assert.equal((await again(async () => ({ status: (n++, 503) }), 1, 2)).status, 503); assert.equal(n, 2);
  for (const st of [404, 422, 599]) { n = 0; assert.equal((await again(async () => ({ status: (n++, st) }), 1)).status, st); assert.equal(n, 1); }
  n = 0; const t0 = Date.now();
  await again(async () => ({ status: ++n < 2 ? 429 : 200, headers: { get: () => '30' } }), 3);
  assert.ok(Date.now() - t0 >= 25, 'Retry-After من سلة بيتسمع');
});
