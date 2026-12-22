import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/modules/products/model.js';
import { modulesFor, productChannels, seesOrders, PRODUCT_CHANNELS } from '../../src/core/permissions.js';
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

test('المنصات: لينك منتجات منصة بيفتح منتجاتها جوه مساحتها', () => {
  const t = ['salla', 'noon'];
  assert.deepEqual(openAt('products:noon', null, t), { type: 'noon', view: 'products', cmp: null });
  assert.deepEqual(openAt('products:salla:ready', null, t), { type: 'salla', view: 'products', cmp: 'ready' });
  assert.deepEqual(openAt('products:noon:prep', null, t), { type: 'noon', view: 'products', cmp: 'prep' });
  assert.equal(openAt('products:amazon', null, t), null);
});

test('المنصات: مين بيشوف منتجات أنهي منصة', () => {
  assert.deepEqual([...PRODUCT_CHANNELS].sort(), [...P.PRODUCT_CHANNELS].sort());
  const b = { id: 'b', modules: { orders: { enabled: true }, products: { enabled: true } },
    channels: [{ type: 'salla', status: 'on' }, { type: 'noon', status: 'live', owner: 'D@x' }, { type: 'trendyol', status: 'pending', owner: 'd@x' }] };
  const mem = (email, modules, extra = {}) => ({ email, brands: { b: { modules, ...extra } } });
  const sees = m => modulesFor(m, b).some(x => x.id === 'channels');
  assert.deepEqual(productChannels({ email: 'a', isAdmin: true }, b), ['salla', 'noon']);
  assert.deepEqual(productChannels(mem('m@x', { products: 'manager' }), b), ['salla', 'noon']);
  assert.deepEqual(productChannels(mem('d@x', { products: 'viewer' }), b), ['noon']); // مسؤول المنصة: منصته بس
  assert.deepEqual(productChannels(mem('d@x', { orders: 'viewer' }), b), []);          // من غير دور في المنتجات
  assert.deepEqual(productChannels(mem('w@x', { products: 'writer' }), b), []);
  // «المنصات» بتظهر لمدير المنتجات ومسؤول المنصة حتى من غير دور في الطلبات، ومابتظهرش للكاتب
  assert.ok(sees(mem('m@x', { products: 'manager' }))); assert.ok(sees(mem('d@x', { products: 'viewer' }))); assert.ok(sees(mem('o@x', { orders: 'viewer' })));
  assert.ok(!sees(mem('w@x', { products: 'writer' })));
  assert.ok(!seesOrders(mem('m@x', { products: 'manager' }), b));
  assert.deepEqual(productChannels({ email: 'a', isAdmin: true }, { ...b, modules: {} }), []);
});
