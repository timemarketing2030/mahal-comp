import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY, prepare, filterOrders, sortOrders, options, summary, activeCount, periodRange, dayOf, nOrders, stepOf, whenOf } from '../../src/core/orders-filter.js';
import { skipSet } from '../../src/core/mirror.js';

const today = '2026-12-31';
const O = (number, status, createdAt, total, x = {}) => ({ id: number, number, status, createdAt, total, currency: 'SAR', channel: 'salla', items: [{ name: 'عطر أومبر', qty: 1 }], customer: { name: 'أحمد', city: 'بريدة', phoneHash: 'h1' }, ...x });
const orders = [
  O('100', 'new', '2026-12-30T22:30:00Z', 100), // 1:30 بعد نص الليل بالرياض = يوم 31
  O('101', 'completed', '2026-12-30T10:00:00Z', 300, { payment: { method: 'cc' } }),
  O('102', 'cancelled', '2026-12-01T10:00:00Z', 50, { channel: 'amazon', customer: { name: 'Sara', city: 'جدة', phoneHash: 'h2' } }),
  O('103', 'shipped', '2026-11-30T10:00:00Z', 80, { channel: 'amazon', currency: 'USD', customer: { name: 'Sara', phoneHash: 'h2' }, shipping: { provider: 'aramex' } }),
  O('104', 'new', '2026-12-31T08:00:00Z', 1, { items: [{ name: 'منتج نسخة', qty: 1 }], customer: { name: 'نسخة' } }),
];
const list = prepare(orders, skipSet({ modules: { accounting: { excludeProducts: 'منتج نسخة' } } }));
const nums = (f, o) => filterOrders(list, { ...EMPTY, ...f }, { today, ...o }).map(x => x.o.number);

test('فلتر المدة بيوم الرياض، واليومين بالعكس بيتفهموا', () => {
  assert.equal(dayOf('2026-12-30T22:30:00Z'), today); assert.equal(dayOf('مش تاريخ'), '');
  assert.deepEqual(nums({ period: 'today' }), ['100', '104']); assert.deepEqual(nums({ period: 'yesterday' }), ['101']);
  assert.deepEqual(nums({ period: 'month' }), ['100', '101', '102', '104']); assert.deepEqual(nums({ period: 'last' }), ['103']);
  assert.deepEqual(nums({ period: 'custom', from: '2026-12-05', to: '2026-11-30' }), ['102', '103']); assert.deepEqual(nums({ period: 'custom' }).length, 5);
  assert.deepEqual(periodRange({ period: 'last' }, '2027-01-15'), ['2026-12-01', '2026-12-31']); assert.deepEqual(periodRange({ period: 'week' }, '2027-01-03'), ['2026-12-28', '2027-01-03']);
});

test('البحث بالرقم والعميل والمدينة والمنتج، والهمزات مابتفرقش', () => {
  assert.deepEqual(nums({ q: '#101' }), ['101']); assert.deepEqual(nums({ q: 'احمد' }), ['100', '101']); assert.deepEqual(nums({ q: 'sara' }), ['102', '103']);
  assert.deepEqual(nums({ q: 'جده' }), ['102']); assert.deepEqual(nums({ q: 'اومبر' }).length, 4);
});

test('الفلاتر بتتجمع مع بعض، وعدّاد كل اختيار مع باقي الفلاتر', () => {
  assert.deepEqual(nums({ channel: 'amazon', status: 'shipped' }), ['103']); assert.deepEqual(nums({ status: 'todo' }), ['100', '104']);
  assert.deepEqual(nums({ channel: 'amazon', status: 'new' }, { except: 'status' }), ['102', '103']);
  assert.deepEqual(nums({ pay: 'بطاقة ائتمان' }), ['101']); assert.deepEqual(nums({ ship: 'aramex' }), ['103']);
  assert.deepEqual(nums({ again: true }), ['100', '101']); // Sara طلب منهم ملغي فمش متكررة
  assert.deepEqual(options(list, 'status').find(x => x[0] === 'new'), ['new', 1]); // النسخة مابتتعدّش
  assert.equal(activeCount({ ...EMPTY, q: 'x', period: 'today', sort: 'high' }), 2);
});

test('الأرقام: من غير الملغي والنسخة، وكل عملة لوحدها', () => {
  const s = summary(list);
  assert.deepEqual([s.count, s.copies, s.sold, s.todo], [4, 1, 3, 1]);
  assert.deepEqual(s.sales, [['SAR', 400], ['USD', 80]]); assert.deepEqual(s.avg, [['SAR', 200], ['USD', 80]]);
  assert.deepEqual(summary([]).sales, []);
});

test('الترتيب والكلام', () => {
  assert.deepEqual(sortOrders(list, 'high').slice(0, 2).map(x => x.o.number), ['101', '100']); assert.equal(sortOrders(list, 'old')[0].o.number, '103'); assert.equal(sortOrders(list)[0].o.number, '104');
  assert.deepEqual([1, 2, 5, 11].map(nOrders), ['طلب واحد', 'طلبين', '5 طلبات', '11 طلب']);
  assert.deepEqual(['new', 'shipped', 'completed', 'cancelled'].map(stepOf), [1, 3, 4, 0]);
  assert.equal(whenOf('2026-12-30T22:30:00Z', today)[0], 'النهارده'); assert.equal(whenOf('2026-12-30T10:00:00Z', today)[0], 'امبارح'); assert.deepEqual(whenOf(null), ['', '']);
});
