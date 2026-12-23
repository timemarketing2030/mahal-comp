import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineOf, orderLines } from '../src/order-lines.js';

test('سطر منتج من سلة: السعر المدفوع والصورة، والسعر الناقص مايبقاش صفر', () => {
  assert.deepEqual(lineOf({ name: 'أ', quantity: 2, amounts: { total: { amount: 718.2 } }, product: { id: 9, sku: 'S' }, product_thumbnail: 'https://x/1.jpg' }),
    { name: 'أ', qty: 2, total: 718.2, sku: 'S', productRef: '9', image: 'https://x/1.jpg' });
  const x = lineOf({ name: 'ب', thumbnail: 'javascript:1' }); assert.equal(x.total, null); assert.equal(x.image, null); assert.equal(x.qty, 1);
  assert.equal(lineOf({ amounts: { total: { amount: 0 } } }).total, 0);
});
test('منتجات الطلبات: أرقام سليمة بس، من غير تكرار، واللي سلة ماردّتش عليه مابيرجعش', async () => {
  const seen = [], get = async p => { seen.push(p); if (p.endsWith('=2')) throw new Error('net'); return p.endsWith('=3') ? { status: 429, body: {} } : { status: 200, body: { data: [{ name: 'أ', quantity: 1 }] } }; };
  assert.deepEqual(Object.keys(await orderLines(get, ['1', 1, '2', '3', '4/../x', null])), ['1']); assert.equal(seen.length, 3);
  assert.deepEqual(await orderLines(get, 'x'), {});
});
