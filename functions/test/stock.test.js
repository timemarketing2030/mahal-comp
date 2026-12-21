import test from 'node:test';
import assert from 'node:assert/strict';
import { itemIndex, orderLines, stockDelta, channelStock, diffAlerts } from '../src/stock.js';
import * as P from '../src/products.js';

const items = [{ id: 'oud_001', sku: 'Oud_001', qty: 10, links: { amazon: { ref: '0D-XJSI' } } }, { id: 'dhn_001', sku: 'Dhn_001', qty: null }];
const find = itemIndex(items);

test('مخزون واحد: سطر الطلب ← منتج الكتالوج (بالربط أو بالكود)، وFBA/FBN مابيتحسبوش', () => {
  const o = { channel: 'amazon', status: 'new', items: [{ sku: '0D-XJSI', qty: 2 }, { sku: 'Dhn_001', qty: 1 }, { sku: 'X', qty: 5 }] };
  assert.deepEqual(orderLines(o, find), { oud_001: 2, dhn_001: 1 });
  assert.deepEqual(orderLines({ ...o, shipping: { provider: 'amazon_fba' } }, find), {});
  assert.ok(channelStock({ ext: { noon: { fulfillment: 'FBN' } } }));
  assert.deepEqual(orderLines({ ...o, status: 'cancelled' }, find), {});
  assert.deepEqual(orderLines({ channel: 'salla', status: 'preparing', items: [{ sku: 'oud_001', qty: 1 }, { sku: 'oud_001', qty: 2 }] }, find), { oud_001: 3 });
});

test('مخزون واحد: الدفتر بيمنع الخصم مرتين، والإلغاء بيرجّع', () => {
  assert.deepEqual(stockDelta({}, { oud_001: 2 }), { oud_001: -2 });
  assert.deepEqual(stockDelta({ oud_001: 2 }, { oud_001: 2 }), {});
  assert.deepEqual(stockDelta({ oud_001: 2 }, {}), { oud_001: 2 });
  assert.deepEqual(stockDelta({ oud_001: 2 }, { oud_001: 3 }), { oud_001: -1 });
});

test('مخزون واحد: التحديث بالكمية بس (only)', () => {
  const it = { sku: 'Oud_001', name: 'عود', price: 300, qty: 7 };
  const remote = { ref: 'B1', channel: 'trendyol', sku: 'Oud_001', name: 'عود', price: 250, qty: 9 };
  const p = P.planPush('trendyol', it, remote, { only: ['qty'] });
  assert.equal(p.action, 'update'); assert.deepEqual(p.changes.map(c => c.field), ['qty']); assert.deepEqual(p.payload, { quantity: 7 });
  assert.equal(P.planPush('trendyol', it, null, { only: ['qty'] }).action, 'skip');
});

test('تنبيه الفروق: سعر وكمية غير الكتالوج، ومنتج خلص على المنصة', () => {
  const cat = [{ id: 'a', sku: 'A1', name: 'a', price: 100, qty: 5, status: 'live' }, { id: 'b', sku: 'B1', name: 'b', price: 50, qty: 3, status: 'live' }];
  const rem = [{ ref: '1', channel: 'trendyol', sku: 'A1', name: 'a', price: 120, qty: 5, status: 'live' }, { ref: '2', channel: 'trendyol', sku: 'B1', name: 'b', price: 50, qty: 0, status: 'out' }];
  const a = diffAlerts(cat, rem, 'trendyol');
  assert.equal(a.length, 3);
  assert.ok(a[0].text.includes('120'));
  assert.ok(a.some(x => x.key === 'b:out'));
});
