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
  const it = { sku: 'Oud_001', name: 'x', price: 150, cost: 100, weight: 0.1, images: ['a'], journey: { data: { ship: 'نعم' } } };
  assert.equal(planPush('salla', it, null, { taxPct: 15 }).action, 'create');
  assert.deepEqual(planPush('salla', it, null, { taxPct: 15, rule }).problems, ['ربح بالسالب']);
});

test('skuCategories: قسم من رقم الكود', () => {
  const map = 'عود=1550780995\nOud_001-005=111\nOud_006-010=222\nDhn_1-9=333';
  assert.deepEqual(skuCategories(map, 'Oud_003'), ['111']);
  assert.deepEqual(skuCategories(map, 'Oud_010'), ['222']);
  assert.deepEqual(skuCategories(map, 'Oud_011'), []);
  assert.deepEqual(skuCategories(map, 'Dhn_004'), ['333']);
  const p = planPush('salla', { sku: 'Oud_003', name: 'x', price: 300, cost: 10, weight: 0.1, images: ['a'] }, null, { taxPct: 15, categoryId: ['900', '111'] });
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

test('وزن تاني: خيار جوه المنتج الأساسي على سلة', async () => {
  const P = await import('../src/products.js');
  const { pushVariant } = await import('../src/products-sync.js');
  const base = { id: 'Oud_050', sku: 'Oud_050', name: 'عود كمبودي', size: 'ربع تولة', price: 200, cost: 50, status: 'live' };
  const it = { id: 'Oud_051', sku: 'Oud_051', name: 'عود كمبودي', size: 'نص تولة', variantOf: 'Oud_050', baseSize: 'ربع تولة', price: 380, cost: 90, status: 'ready' };
  const remote = { ref: '77', channel: 'salla', sku: 'Oud_050', name: 'عود كمبودي', price: 200, variants: [] };
  // من غير الأساسي على المنصة = مقفول
  assert.match(P.planPush('salla', it, null, { taxPct: 15, parent: { item: base, remote: null } }).problems.join(), /ارفع المنتج الأساسي/);
  const p = P.planPush('salla', it, null, { taxPct: 15, parent: { item: base, remote } });
  assert.equal(p.action, 'variant');
  assert.equal(p.ref, '77');
  assert.deepEqual([p.variant.option, p.variant.baseValue, p.variant.value], ['الحجم', 'ربع تولة', 'نص تولة']);
  assert.equal(p.payload.sku, 'Oud_051');
  // منصة تانية: منتج لوحده زي الأول
  assert.equal(P.planPush('woocommerce', { ...it, images: ['a'] }, null, {}).action, 'create');
  // اتعمل قبل كده وسعره زي ما هو = مفيش حاجة؛ السعر اتغير = تحديث الخيار
  const r2 = { ...remote, variants: [{ id: '9', sku: 'Oud_051', price: 380, salePrice: null }] };
  assert.equal(P.planPush('salla', it, null, { taxPct: 15, parent: { item: base, remote: r2 } }).action, 'same');
  const up = P.planPush('salla', { ...it, price: 400 }, null, { taxPct: 15, parent: { item: base, remote: r2 } });
  assert.equal(up.action, 'variant'); assert.equal(up.variant.id, '9');
  assert.equal(P.match([it], [r2], 'salla').rows[0].remote.ref, '77');
  // التنفيذ: خيار جديد بقيمتين، وبعدين كود وسعر كل variant
  const calls = []; let made = false;
  const io = {
    call: async (m, path, body) => { calls.push([m, path, body]); if (/options$/.test(path)) made = true; return {}; },
    get: async () => ({ id: 77, options: made ? [{ id: 5, name: 'الحجم', values: [{ id: 51, name: 'ربع تولة' }, { id: 52, name: 'نص تولة' }] }] : [] }),
    variants: async () => [{ id: 901, sku: null, related_option_values: [51] }, { id: 902, sku: null, related_option_values: [52] }],
  };
  const out = await pushVariant(io, '77', p.variant, p.payload);
  assert.equal(out.id, '902');
  assert.deepEqual(calls.map(c => `${c[0]} ${c[1]}`), ['POST products/77/options', 'PUT products/variants/901', 'PUT products/variants/902']);
  assert.equal(calls[1][2].sku, 'Oud_050');
  assert.equal(calls[2][2].sku, 'Oud_051');
});

test('سلة: المنتج الجديد من غير وزن مقفول، والوزن من الاسم بيكفي', async () => {
  const P = await import('../src/products.js');
  const it = { sku: 'N1', name: 'منتج', price: 100, images: ['a'], status: 'ready' };
  assert.match(P.planPush('salla', it, null, { taxPct: 15 }).problems.join(), /مفيش وزن/);
  assert.equal(P.planPush('salla', { ...it, weight: 0.2 }, null, { taxPct: 15 }).action, 'create');
  assert.equal(P.planPush('salla', { ...it, name: 'منتج 250 جرام' }, null, { taxPct: 15 }).action, 'create');
  assert.equal(P.planPush('woocommerce', it, null, {}).action, 'create');
});
