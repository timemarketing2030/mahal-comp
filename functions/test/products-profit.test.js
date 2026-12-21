import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profit, breakEven, profitRule, freeShip, skuCategories, planPush } from '../src/products.js';

const rule = { ship: 25, pay: 4, mkt: 20 };
test('قاعدة الربح: شحن مجاني + عمولة + تسويق (زي المحرك القديم)', () => {
  const it = { price: 230, cost: 100, journey: { data: { ship: 'نعم' } } };
  const net = 230 / 1.15; // 200
  assert.equal(profit(it, 15, rule), Math.round((net - 100 - 25 - 230 * 0.04 - net * 0.2) * 100) / 100); // 25.8
  assert.equal(profit(it), 100); // من غير قاعدة: السعر من غير الضريبة − التكلفة
  assert.equal(freeShip({ price: 1 }), false);
  const be = breakEven(it, 15, rule);
  assert.ok(Math.abs(profit({ ...it, price: be }, 15, rule)) < 0.05);
});

test('profitRule: الفاضي بياخد من إعدادات الحسابات', () => {
  assert.deepEqual(profitRule({ rules: { profitMktPct: '20' }, modules: { accounting: { shipCostPerOrder: '25', payFeePct: '4' } } }), rule);
  assert.deepEqual(profitRule({ rules: { profitShip: '0', profitPayPct: '', profitMktPct: '' } }), { ship: 0, pay: 0, mkt: 0 });
});

test('ربح بالسالب بالقاعدة بيمنع الرفع', () => {
  const it = { sku: 'Oud_001', name: 'x', price: 150, cost: 100, images: ['a'], journey: { data: { ship: 'نعم' } } };
  assert.equal(planPush('salla', it, null, { taxPct: 15 }).action, 'create');
  assert.deepEqual(planPush('salla', it, null, { taxPct: 15, rule }).problems, ['ربح بالسالب']);
});

test('skuCategories: قسم من رقم الكود', () => {
  const map = 'عود=1550780995\nOud_001-005=111\nOud_006-010=222\nDhn_1-9=333';
  assert.deepEqual(skuCategories(map, 'Oud_003'), ['111']);
  assert.deepEqual(skuCategories(map, 'Oud_010'), ['222']);
  assert.deepEqual(skuCategories(map, 'Oud_011'), []);
  assert.deepEqual(skuCategories(map, 'Dhn_004'), ['333']);
  const p = planPush('salla', { sku: 'Oud_003', name: 'x', price: 300, cost: 10, images: ['a'] }, null, { taxPct: 15, categoryId: ['900', '111'] });
  assert.deepEqual(p.payload.categories, [900, 111]);
});

test('ربح بالسالب: الموجود على المنصة بيتحدّث بتحذير، والجديد بيفضل مقفول', () => {
  const it = { sku: 'Oud_001', name: 'x', price: 150, cost: 100, description: 'جديد', images: ['a'], journey: { data: { ship: 'نعم' } } };
  const remote = { ref: '9', sku: 'Oud_001', name: 'x', price: 150, description: 'قديم' };
  const p = planPush('salla', it, remote, { taxPct: 15, rule });
  assert.equal(p.action, 'update');
  assert.match(p.warn, /ربح بالسالب/);
  assert.equal(planPush('salla', it, null, { taxPct: 15, rule }).action, 'blocked');
  assert.equal(planPush('salla', { ...it, allowLoss: true }, remote, { taxPct: 15, rule }).warn, undefined);
  assert.equal(planPush('salla', { ...it, name: '' }, remote, { taxPct: 15, rule }).action, 'blocked');
});
