import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelStats, salesChannels, openAt } from '../../src/modules/channels.js';

test('المنصات: القنوات البيع بس ومن غير الموقوفة، لأي براند', () => {
  const b = { channels: [{ type: 'salla' }, { type: 'amazon' }, { type: 'meta_ads' }, { type: 'noon', status: 'off' }] };
  assert.deepEqual(salesChannels(b).map(c => c.type), ['salla', 'amazon']);
});

test('المنصات: أرقام الشهر والحالات وطريقة الشحن والمنتجات', () => {
  const o = (d, st, t, f, items) => ({ createdAt: d + 'T10:00:00Z', status: st, total: t, ext: f ? { amazon: { fulfillment: f } } : {}, items });
  const s = channelStats([
    o('2026-12-21', 'shipped', 100, 'MFN', [{ sku: 'A', name: 'مسك', qty: 2, total: 100 }]),
    o('2026-12-10', 'cancelled', 50, 'MFN', [{ sku: 'B', name: 'عود', qty: 1, total: 50 }]),
    o('2026-12-02', 'new', 80, 'AFN', [{ sku: 'A', name: 'مسك', qty: 1, total: 80 }]),
    o('2026-11-20', 'delivered', 70, 'MFN', []),
  ], '2026-12-21');
  assert.equal(s.today, 1); assert.equal(s.month, 3); assert.equal(s.monthRev, 180); assert.equal(s.lastMonth, 1); assert.equal(s.lastRev, 70);
  assert.equal(s.cancel, 33); assert.equal(s.avg, 90); assert.equal(s.open, 1);
  assert.deepEqual(s.fulfil, { MFN: 2, AFN: 1 });
  assert.equal(s.top[0].name, 'مسك'); assert.equal(s.top[0].qty, 3); assert.equal(s.top.length, 1);
});

test('المنصات: لينكات الطلبات القديمة بتفتح طلبات المنصة أو «كل الطلبات»', () => {
  const t = ['salla', 'amazon'];
  assert.deepEqual(openAt('orders:amazon', 'orders', t), { type: 'amazon', view: 'orders' });
  assert.deepEqual(openAt('channels:amazon', null, t), { type: 'amazon', view: 'stats' });
  assert.deepEqual(openAt('', 'orders', t), { type: 'all', view: 'orders' });
  assert.deepEqual(openAt('orders:noon', null, t), { type: 'all', view: 'orders' });
  assert.equal(openAt('', null, t), null);
});
