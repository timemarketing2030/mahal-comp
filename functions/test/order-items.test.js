import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageDocs, imageQueries, itemImages, piecesOf } from '../../src/modules/order-items.js';
import { modulesFor, ordersOnly, inFocus, homeOrders } from '../../src/core/permissions.js';

test('صورة منتج الطلب: نسخة المنصة بالرقم ثم بالكود ثم الكتالوج', () => {
  assert.deepEqual(imageDocs('salla', { productRef: '9', sku: 'Oud 1' }), [['remote', 'salla_9'], ['remote', 'salla_Oud 1'], ['items', 'Oud_1']]);
  assert.deepEqual(imageDocs('noon', { sku: 'a/b' }), [['items', 'a_b']]); // «/» مش مسموحة في اسم المستند
  assert.deepEqual(imageDocs('salla', {}), []);
  assert.ok(imageQueries('woocommerce', { name: 'عطر - 50 مل' }).some(q => q[1] === 'name' && q[2] === 'عطر'));
});

const store = (docs, by = {}, err = null) => ({ mode: 't' + Math.random(), n: 0,
  async mdoc(b, m, c, id) { this.n++; if (err) throw err; return docs[`${c}/${id}`] || null; },
  async mwhere(b, m, c, f, v) { this.n++; if (err) throw err; return by[`${c}/${f}/${v}`] || []; } });

test('صورة منتج الطلب: بترجع من الكتالوج المربوط لو نسخة المنصة من غير صورة، وبتتقرا مرة واحدة', async () => {
  const s = store({ 'remote/amazon_S1': { images: [] } }, { 'items/links.amazon.ref/S1': [{ images: ['https://x/1.jpg'] }] });
  assert.deepEqual(await itemImages(s, 'b', 'amazon', { sku: 'S1' }), ['https://x/1.jpg']);
  const n = s.n; await itemImages(s, 'b', 'amazon', { sku: 'S1' }); assert.equal(s.n, n);
});

test('صورة منتج الطلب: اللي مالوش صلاحية المنتجات مابيقعش وبيرجع من غير صور ولا استعلامات زيادة', async () => {
  const s = store({}, {}, Object.assign(new Error('x'), { code: 'permission-denied' }));
  assert.deepEqual(await itemImages(s, 'b', 'salla', { productRef: '1', sku: 'A' }), []);
  assert.equal(s.n, 3);
});

test('عدد القطع', () => { assert.equal(piecesOf({ items: [{ qty: 2 }, { qty: 1 }] }), 3); assert.equal(piecesOf({}), 0); });

test('مدير البراند بيشوف الطلبات حتى لو مركّز على أقسام تانية، والعضو العادي لأ', () => {
  const b = { id: 'b', modules: { orders: { enabled: true }, products: { enabled: true }, ads: { enabled: true } }, channels: [{ type: 'salla', status: 'on' }] };
  const mgr = focus => ({ email: 'm', brands: { b: { manager: true, focus, modules: {} } } });
  const ids = (m, x = b) => modulesFor(m, x).map(y => y.id);
  const m = mgr(['products']);
  assert.ok(ordersOnly(m, b)); assert.ok(!ids(m).includes('channels') && ids(m).includes('orders')); assert.ok(!ids(m).includes('ads'));
  assert.ok(!modulesFor(m, b).find(x => x.id === 'orders').under);
  const all = modulesFor(mgr(undefined), b); assert.ok(!all.find(x => x.id === 'orders').under && all.some(x => x.id === 'channels')); // صفحة لوحدها جنب المنصات
  assert.ok(ids(mgr(['channels'])).includes('orders'));
  assert.ok(ids(mgr(undefined), { ...b, modules: { ...b.modules, channels: { hidden: true } } }).includes('orders')); // المنصات مخفية، والطلبات لأ
  assert.equal(modulesFor({ email: 'v', brands: { b: { modules: { orders: 'viewer' } } } }, b).find(x => x.id === 'orders').under, 'channels'); // غير المدير زي ما هو
  assert.equal(modulesFor({ isAdmin: true }, b).find(x => x.id === 'orders').under, 'channels');
  assert.ok(!inFocus(m, 'b', 'channels'));
  assert.ok(!ordersOnly(mgr(undefined), b)); assert.ok(!ordersOnly(mgr(['channels']), b));
  assert.ok(!ids(m, { ...b, modules: { products: { enabled: true } } }).includes('channels'));
  assert.ok(!ids({ email: 'v', brands: { b: { focus: ['products'], modules: { orders: 'viewer', products: 'viewer' } } } }).includes('channels'));
  assert.ok(!ids({ ...m, hideMods: ['channels'] }).includes('channels') && !ids({ ...m, hideMods: ['channels'] }).includes('orders'));
});

test('«آخر الطلبات» في صفحتي: لمدير البراند في برانده بس، ووكومرس زي سلة', () => {
  const b = (id, type, on = true) => ({ id, modules: { orders: { enabled: on } }, channels: [{ type, status: 'on' }] });
  const m = { email: 'm', brands: { b: { manager: true, modules: {} }, c: { modules: { orders: 'viewer' } } } };
  assert.ok(homeOrders(m, b('b', 'woocommerce'))); assert.ok(homeOrders(m, b('b', 'salla')));
  assert.ok(homeOrders({ brands: { b: { manager: true, focus: ['content'] } } }, b('b', 'woocommerce')));
  assert.ok(!homeOrders(m, b('c', 'salla')) && !homeOrders(m, b('x', 'salla')) && !homeOrders(m, b('b', 'salla', false)));
  assert.ok(!homeOrders({ ...m, hideMods: ['channels'] }, b('b', 'salla')));
});
