import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/item-names.js';
import { bundleImages } from '../src/item-images.js';

const B = 'w/brands/b';
// قاعدة وهمية صغيرة: get/set(merge)/update و where على مستند في مجموعته
function fakeDb(D) {
  const at = (o, f) => f.split('.').reduce((x, k) => x?.[k], o);
  const merge = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge({ ...(a[k] || {}) }, v) : v; return a; };
  const snap = p => ({ id: p.split('/').pop(), ref: ref(p), exists: !!D[p], data: () => (D[p] ? structuredClone(D[p]) : undefined) });
  const ref = p => ({ id: p.split('/').pop(), path: p, get: async () => snap(p), update: async x => { Object.assign(D[p], x); }, set: async (x, o) => { D[p] = o?.merge ? merge({ ...(D[p] || {}) }, x) : x; } });
  const query = (c, f) => ({ where: (k, op, v) => query(c, [...f, d => (op === 'in' ? v.includes(at(d, k)) : at(d, k) === v)]), limit: () => query(c, f),
    get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/') && f.every(t => t(D[p]))).map(snap) }) });
  return { D, doc: ref, collection: c => ({ doc: id => ref(`${c}/${id}`), ...query(c, []) }) };
}
const EN = 'Oud Moroki Premium Natural Available in Multiple Weights (Thaman Kilo)', item = { sku: '5O-BT1Y', productRef: 'B0AAA', name: EN, qty: 1 };
const none = async l => l.map(() => '');

test('الحجم اللي في الاسم الأصلي مابيضيعش من الاسم العربي', () => {
  assert.equal(N.withSize('عود مروكي طبيعي', EN), 'عود مروكي طبيعي (ثمن كيلو)');
  assert.equal(N.withSize('عود مروكي ثُمن كيلو', EN), 'عود مروكي ثُمن كيلو');
  assert.equal(N.withSize('عود مروكي', 'Oud Moroki (Quarter Kilo)'), 'عود مروكي (ربع كيلو)');
  assert.equal(N.withSize('عود ربع كيلو', 'Oud (Kilo)'), 'عود ربع كيلو (كيلو)');
  assert.equal(N.withSize('عطر روند', 'Round Perfume 100ml for men'), 'عطر روند (100 مل)');
  assert.equal(N.withSize('عطر روند ١٠٠ مل', 'Round Perfume 100ml'), 'عطر روند ١٠٠ مل');
  assert.equal(N.withSize('عود', 'Oud Available 3oz and 6oz (3)'), 'عود (3)');
  assert.equal(N.withSize('مخمرية ورد', 'Hair cream (Rose)', true), 'مخمرية ورد'); assert.equal(N.withSize('مخمرية', 'Hair cream (Rose)'), 'مخمرية (Rose)');
});
test('الرقم اللي الترجمة ألّفته بيتشال، وعدد غلط مابيتاخدش', () => {
  assert.deepEqual(N.parseNames('```json\n["عود 100 مل","عود 200 مل","Oud"]\n```', ['Oud 100ml', 'Oud 100ml', 'Oud']), ['عود 100 مل', 'عود', '']);
  assert.deepEqual(N.parseNames('["أ ب"]', ['x', 'y']), ['', '']); assert.deepEqual(N.parseNames('مش عارف', ['x']), ['']);
  for (const t of ['عود مروكي 1/8 كيلو', 'عود مروكي (125 جرام)', 'عود مروكي ١٢٥ جم', '100% عود مروكي']) assert.equal(N.withSize(N.parseNames(JSON.stringify([t]), [N.forTranslate(EN)])[0], EN, true), 'عود مروكي (ثمن كيلو)');
  assert.deepEqual(N.parseNames('[{"name":"عود مروكي"}]', ['x']), ['عود مروكي']);
  assert.equal(N.forTranslate(EN), EN.replace(' (Thaman Kilo)', '')); assert.equal(N.forTranslate('Cream (Rose)'), 'Cream (Rose)'); assert.equal(N.forTranslate('Perfume 100ml (Rose)'), 'Perfume 100ml (Rose)');
});
test('الترتيب: المنصة، ثم الكتالوج، ثم الترجمة، ومابيتسألش مرتين', async () => {
  const run = async (D, amazon, translate) => { const db = fakeDb(D), n = await N.itemNamer(db, 'w', 'b', 'amazon', { sec: {}, amazon, translate }); await n.learn([item, item]); return { db, x: n.apply([item])[0] }; };
  let calls = 0; const tr = async l => { calls++; return l.map(() => 'عود مروكي مترجم'); };
  const cat = { [`${B}/m/products/items/Oud_1`]: { name: 'عود مروكي الكتالوج', links: { amazon: { ref: 'B0AAA' } } } };
  assert.equal((await run({ ...cat }, async () => 'عود مروكي أمازون', tr)).x.name, 'عود مروكي أمازون (ثمن كيلو)');
  assert.equal((await run({ ...cat }, async () => { throw new Error('403'); }, tr)).x.name, 'عود مروكي الكتالوج (ثمن كيلو)');
  assert.equal(calls, 0);
  const { db, x } = await run({}, async () => '', tr);
  assert.equal(x.name, 'عود مروكي مترجم (ثمن كيلو)'); assert.equal(x.nameOrig, EN); assert.equal(x.productRef, 'B0AAA'); assert.equal(calls, 1);
  const again = await N.itemNamer(db, 'w', 'b', 'amazon', { sec: {}, amazon: async () => assert.fail('محفوظ'), translate: tr }); await again.learn([item]);
  assert.equal(again.apply([item])[0].name, x.name); assert.equal(calls, 1);
  assert.deepEqual(again.apply([{ ...item, name: 'اسم عربي أصلًا' }])[0], { ...item, name: 'اسم عربي أصلًا' });
});
test('مصدر وقع: الاسم الأصلي بيفضل، ومابيتجربش كل ربع ساعة، وكود المنتج مابيتترجمش', async () => {
  let t = Date.parse('2026-12-28T00:00:00Z'), asked = []; const db = fakeDb({}), mk = translate => N.itemNamer(db, 'w', 'b', 'noon', { translate, now: () => t });
  const code = { sku: 'ABC-1', productRef: 'ABC-1', name: 'ABC-1' }, bad = async l => { asked.push(l); throw new Error('AI'); };
  let n = await mk(bad); await n.learn([item, code]); assert.deepEqual(n.apply([item, code]), [item, code]); assert.deepEqual(asked, [[EN]]); assert.equal(n.pending([item]), true); assert.equal(n.pending([code]), false);
  n = await mk(bad); await n.learn([item]); assert.equal(asked.length, 1);
  t += 7 * 36e5; n = await mk(async () => ['عود مروكي']); await n.learn([item]); assert.equal(n.apply([item])[0].name, 'عود مروكي (ثمن كيلو)');
});
test('الطلبات والتجميعات القديمة بتتصلّح، والصورة والاسم اليدوي شغالين', async () => {
  const D = { [`${B}/orders/amazon_1`]: { channel: 'amazon', number: '1', status: 'new', createdAt: '2', items: [item] }, [`${B}/orders/amazon_2`]: { channel: 'amazon', number: '2', status: 'shipped', createdAt: '1', items: [item] },
    [`${B}/orders/salla_3`]: { channel: 'salla', number: '3', status: 'new', items: [{ name: 'Oud Sample' }] }, [`${B}/m/products/remote/amazon_5O-BT1Y`]: { name: EN, images: ['https://x/a.jpg'] } };
  const db = fakeDb(D), n = await N.itemNamer(db, 'w', 'b', 'amazon', { translate: async l => l.map(() => 'عود مروكي') });
  assert.equal(await N.healNames(db, 'w', 'b', 'amazon', n), 2);
  assert.equal(D[`${B}/orders/amazon_2`].items[0].name, 'عود مروكي (ثمن كيلو)'); assert.equal(D[`${B}/orders/salla_3`].items[0].name, 'Oud Sample'); assert.ok(D[`${B}/m/amazonNames`].healed);
  assert.equal(await N.healNames(db, 'w', 'b', 'amazon', await N.itemNamer(db, 'w', 'b', 'amazon', { translate: none })), 0);
  const b = { channel: 'amazon', orders: [{ ref: '1', items: [{ name: EN, qty: 1 }] }] }; // اتعملت قبل التعريب
  assert.equal((await N.bundleNamer(db, B, [b]))(b).orders[0].items[0].name, 'عود مروكي (ثمن كيلو)'); assert.equal(b.orders[0].items[0].name, EN);
  assert.deepEqual(await bundleImages(db, B, b), { 1: [['https://x/a.jpg']] });
  await assert.rejects(N.setItemName(db, 'w', 'b', 'amazon', { key: 'B0AAA', orig: EN, name: 'Oud' }, ['new']), /بالعربي/);
  await N.setItemName(db, 'w', 'b', 'amazon', { key: 'B0AAA', orig: EN, name: 'عود مروكي ممتاز' }, ['new']);
  assert.equal(D[`${B}/orders/amazon_1`].items[0].name, 'عود مروكي ممتاز'); assert.equal((await N.bundleNamer(db, B, [b]))(b).orders[0].items[0].name, 'عود مروكي ممتاز');
  await N.setItemName(db, 'w', 'b', 'amazon', { key: 'B0AAA', orig: EN, name: '' }, ['new']); assert.equal(D[`${B}/orders/amazon_1`].items[0].name, 'عود مروكي (ثمن كيلو)');
});
