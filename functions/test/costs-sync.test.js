// سحب التكلفة لكل براند: ووكومرس (بالمقاسات)، وتعديل المحاسب مايتغيرش، والسحب التاني من غير تغيير مابيكتبش
import test from 'node:test';
import assert from 'node:assert/strict';
import { syncBrandCosts } from '../src/costs-sync.js';
import { costIndex, orderCogs, renamed } from '../src/accounting.js';
import { withStoreCost } from '../src/products.js';

function fakeDb(data) {
  const snap = (p, v) => ({ id: p.split('/').pop(), exists: !!v, data: () => v, get: k => v?.[k] });
  const set = (p, v, o) => { data[p] = o?.merge ? { ...data[p], ...v } : v; };
  const doc = p => ({ path: p, get: async () => snap(p, data[p]), set: async (v, o) => set(p, v, o) });
  let writes = 0;
  return { data, writes: () => writes, doc,
    collection: c => ({ get: async () => ({ docs: Object.keys(data).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(k => snap(k, data[k])) }) }),
    batch: () => { const ops = []; return { set: (r, v, o) => ops.push([r.path, v, o]), commit: async () => ops.forEach(o => { writes++; set(...o); }) }; } };
}

test('syncBrandCosts على ووكومرس', async t => {
  const B = 'w/brands/b', C = B + '/m/accounting/costs/';
  const db = fakeDb({ [B]: { name: 'b', channels: [{ type: 'woocommerce', status: 'live', secretKey: 'k' }] }, 'w/secrets/k': { url: 'https://shop.test', consumerKey: 'a', consumerSecret: 'b' },
    [C + 'woocommerce_2']: { id: 'woocommerce_2', cost: 99, source: 'manual' } });
  const cogs = v => ({ cost_of_goods_sold: { total_value: v } });
  const products = [{ id: 1, name: 'أ', sku: 'A', price: '96', type: 'simple', ...cogs(38) }, { id: 2, name: 'ب', price: '57', type: 'simple', ...cogs(33) }, { id: 3, name: 'ج', price: '80', type: 'variable', ...cogs(20) }];
  t.mock.method(globalThis, 'fetch', async url => new Response(JSON.stringify(String(url).includes('/3/variations') ? [{ id: 31, price: '80', attributes: [], ...cogs(25) }] : products), { status: 200, headers: { 'x-wp-totalpages': '1' } }));
  const r = await syncBrandCosts(db, 'w', 'b');
  assert.deepEqual(r.channels.woocommerce, { products: 3, withCost: 3, error: null });
  assert.equal(db.data[C + 'woocommerce_1'].cost, 38);
  assert.equal(db.data[C + 'woocommerce_2'].cost, 99); assert.equal(db.data[C + 'woocommerce_2'].source, 'manual'); assert.equal(db.data[C + 'woocommerce_2'].platformCost, 33);
  assert.equal(db.data[C + 'woocommerce_31'].cost, 25);
  assert.equal(db.data[B + '/m/accounting/config/costSync'].channels.woocommerce.withCost, 3);
  const n = db.writes();
  products[0].cost_of_goods_sold.total_value = 40;
  await syncBrandCosts(db, 'w', 'b');
  assert.equal(db.writes(), n + 1); assert.equal(db.data[C + 'woocommerce_1'].cost, 40);
  // اسم اتغيّر على المتجر: القديم بيتحفظ مرة واحدة، والسحب اللي بعده مابيكتبش
  products[0].name = 'أ 12 مل';
  await syncBrandCosts(db, 'w', 'b');
  assert.equal(db.writes(), n + 2); assert.deepEqual(db.data[C + 'woocommerce_1'].oldNames, ['أ']);
  await syncBrandCosts(db, 'w', 'b');
  assert.equal(db.writes(), n + 2); assert.deepEqual(db.data[C + 'woocommerce_1'].oldNames, ['أ']);
});

test('الكتالوج: التكلفة الفاضية من المتجر، والمكتوبة بتفضل', () => {
  const rem = [{ channel: 'woocommerce', ref: '5', sku: 'X', cost: 12 }, { channel: 'amazon', ref: '6', sku: 'Y', cost: 9 }];
  const [a, b, c, d] = withStoreCost([{ links: { woocommerce: { ref: '5' } }, cost: null }, { sku: 'x', cost: null }, { sku: 'X', cost: 7 }, { sku: 'Y', cost: null }], rem);
  assert.equal(a.cost, 12); assert.equal(a.storeCost, 12); assert.equal(b.cost, 12); assert.equal(c.cost, 7); assert.equal(c.storeCost, undefined); assert.equal(d.cost, null);
});

test('الأسامي القديمة: طلب بالاسم القديم بياخد تكلفة المنتج، ومن غير تخمين', () => {
  const cogs = (docs, name) => orderCogs({ channel: 'salla', items: [{ name, qty: 3 }] }, costIndex(docs));
  const a = { id: 'salla_1', channel: 'salla', ref: '1', name: 'دهن 12 مل', cost: 35, oldNames: ['دهن'] };
  assert.equal(cogs([a], 'دهن').cogs, 105);
  assert.equal(cogs([a, { id: 'salla_2', name: 'دهن', cost: 20 }], 'دهن').cogs, 60);
  assert.equal(cogs([a, { id: 'salla_2', name: 'دهن', cost: null }], 'دهن').missing.length, 1);
  assert.equal(cogs([a, { id: 'salla_3', name: 'تاني', cost: 50, oldNames: ['دهن'] }], 'دهن').missing.length, 1);
  assert.equal(renamed({ name: 'عطرة' }, 'عطره'), null);
  assert.deepEqual(renamed({ name: 'ب', oldNames: ['أ'] }, 'ج'), ['أ', 'ب']);
});
