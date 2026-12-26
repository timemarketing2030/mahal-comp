import test from 'node:test';
import assert from 'node:assert/strict';
import { sallaOpts, wooOpts, slimItems } from '../src/item-options.js';
import { lineOf } from '../src/order-lines.js';
import { normalizeSallaOrder } from '../src/normalize/salla.js';
import { fetchSallaOrder, saveSallaOrder, keepFullItems } from '../src/salla-live.js';
import { packView, needsLines, fillLines } from '../src/packing.js';

const box = { name: 'بوكس 5 من اختيارك', quantity: 1, sku: 'B', options: [{ id: 1, name: 'اختر 5 مخمريات:', type: 'checkbox', value: [{ id: 9, name: 'خمرية أ', price: { amount: 12.5 } }, { id: 8, name: 'خمرية ب' }] }] };
const want = [{ name: 'اختر 5 مخمريات', values: ['خمرية أ', 'خمرية ب'] }];

test('اختيارات سلة بكل أشكالها، من غير أسعار ولا روابط ملفات', () => {
  assert.deepEqual(sallaOpts(box), want);
  assert.deepEqual(sallaOpts({ options: [{ name: 'خمرية 1', type: 'radio', value: { id: 1, name: 'أ', price: { amount: 0 } } }, { name: 'نص', type: 'text', value: 'مبروك' }, { name: 'فاصل', type: 'splitter', value: null }, { name: 'صورة', type: 'image', value: 'https://x/y.png' }] }),
    [{ name: 'خمرية 1', values: ['أ'] }, { name: 'نص', values: ['مبروك'] }, { name: 'صورة', values: ['ملف مرفق (في لوحة المتجر)'] }]);
  assert.deepEqual(sallaOpts({ options: [{ name: 'اختر', values: [{ name: 'ديلينا', price: { amount: 0 }, value: '' }] }] }), [{ name: 'اختر', values: ['ديلينا'] }]); // شكل منتجات الشحنة
  for (const x of [null, {}, { options: null }, { options: [] }]) assert.deepEqual(sallaOpts(x), []);
});
test('ووكومرس: الإضافات بس، من غير الداخلي ولا المقاس اللي في الاسم', () => {
  assert.deepEqual(wooOpts({ name: 'عطر - 50 مل', meta_data: [{ key: '_x', value: '1' }, { key: 'size', display_key: 'المقاس', display_value: '50 مل' }, { key: 'c', display_key: 'كارت', display_value: '<p>مبروك</p>' }, { key: 'o', value: { a: 1 } }] }), [{ name: 'كارت', values: ['مبروك'] }]);
});
test('الاختيارات بتوصل للطلب الموحّد وسطر التجهيز والتجميعة، والمنتج العادي شكله ماتغيّرش', async () => {
  const o = await normalizeSallaOrder({ id: 1, items: [box, { name: 'عادي', quantity: 2 }] }, { brandId: 'b' });
  assert.deepEqual(o.items[0].opts, want); assert.ok(!('opts' in o.items[1]));
  assert.deepEqual(lineOf(box).opts, want);
  assert.deepEqual(slimItems(o.items), [{ name: box.name, qty: 1, opts: want }, { name: 'عادي', qty: 2 }]);
  assert.equal(slimItems(Array.from({ length: 12 }, (_, i) => ({ name: 'م' + i, qty: 1 }))).length, 12);
  const v = packView('x', { channel: 'salla', orders: [{ ref: '1', items: slimItems(o.items) }], pack: {} });
  assert.deepEqual(v.orders[0].items[0].opts, want); assert.doesNotMatch(JSON.stringify(v), /12\.5/);
});
test('تجميعة ناقصة بتتكمّل مرة واحدة، واللي سلة ماردّتش عليه بيفضل', () => {
  const b = { channel: 'salla', orders: [{ ref: '1', id: 5, items: [{ name: box.name, qty: 1 }] }, { ref: '2', id: 6, items: [{ name: 'أ', qty: 1 }] }, { ref: '3', items: [] }] };
  assert.deepEqual(needsLines(b), ['5', '6']); assert.deepEqual(needsLines({ ...b, channel: 'amazon' }), []);
  const r = fillLines(b.orders, { 5: [lineOf(box)] });
  assert.deepEqual(r[0].items, [{ name: box.name, qty: 1, opts: want }]); assert.equal(r[1], b.orders[1]);
  assert.deepEqual(needsLines({ ...b, orders: r }), ['6']);
});
test('السحب: سطور الطلب قبل القايمة، والقايمة احتياطي ومابتمسحش الكامل', async () => {
  const row = { items: [{ name: box.name, quantity: 1 }] };
  const get = ok => async u => /items\?/.test(u) ? (ok ? { status: 200, body: { data: [box] } } : { status: 429 }) : /shipments/.test(u) ? { status: 200, body: { data: [] } } : { status: 200, body: { data: { id: 5, amounts: {} } } };
  const save = async (ok, prev) => { let out; await saveSallaOrder({ doc: p => p }, 'w', 'b', {}, await fetchSallaOrder(get(ok), 5, row), { set: (p, d) => { if (/orders/.test(p)) out = d; } }, prev); return out; };
  const full = await save(true); assert.deepEqual(full.items[0].opts, want); assert.equal(full.itemsFull, true);
  assert.equal((await save(false)).items.length, 1); assert.ok(!('items' in await save(false, { itemsFull: true })));
  let n = 0; const list = [{ externalId: '1', items: [1] }, { externalId: '2', items: [2] }, { externalId: '3', items: [3] }];
  await keepFullItems(async u => { n++; return /=2$/.test(u) ? { status: 200, body: { data: [box] } } : { status: 500 }; }, list, [{ itemsFull: true }, undefined, {}]);
  assert.equal(n, 2); assert.ok(!('items' in list[0])); assert.deepEqual(list[1].items[0].opts, want); assert.deepEqual(list[2].items, [3]);
});
test('لينك الطلب في سلة بالرقم الداخلي، زي بعضه في الواجهة والسيرفر، وطريقة الدفع بالعربي', async () => {
  const S = await import('../src/normalize/salla.js'), C = await import('../../src/core/order-info.js');
  for (const id of [195007428, '5', null, 'demo1', '5/x']) assert.equal(C.sallaOrderUrl(id), S.sallaOrderUrl(id));
  assert.equal(S.sallaOrderUrl(195007428), 'https://s.salla.sa/orders/195007428');
  assert.equal(C.sallaOrderUrl(null, 'https://x/1'), 'https://x/1'); assert.equal(C.sallaOrderUrl(null, 'javascript:1'), null);
  assert.equal((await normalizeSallaOrder({ id: 7, urls: { admin: 'https://s.salla.sa/orders/order/abc' } }, { brandId: 'b' })).adminUrl, 'https://s.salla.sa/orders/7');
  assert.equal(C.payOf({ channel: 'salla', payment: { provider: 'salla', method: 'tabby_installment' } }), 'تابي');
  assert.equal(C.payOf({ channel: 'salla', payment: { provider: 'salla' } }), ''); assert.equal(C.payOf({ channel: 'amazon', checks: { cod: true } }), 'الدفع عند الاستلام');
});
test('ملخص الطلب من سلة: محتوى البوكس وطريقة الدفع ورقم العميل واللينك الصح', async () => {
  const { orderCard } = await import('../src/salla-tools.js');
  const S = async (_m, p) => ({ body: { data: /keyword/.test(p) ? [{ id: 5, reference_id: 777777, payment_method: 'mada', items: [] }] : /items\?/.test(p) ? [box] : { customer: { mobile_code: '+966', mobile: 500000000 } } } });
  const r = await orderCard(S, '#777777');
  assert.deepEqual([r.pay, r.phone, r.admin, r.lines[0].opts], ['mada', '966500000000', 'https://s.salla.sa/orders/5', want]);
  assert.equal(await orderCard(S, '888888'), null); await assert.rejects(orderCard(S, 'x'));
});
