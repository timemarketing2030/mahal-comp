import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import * as H from '../src/hungerstation.js';
import { normalizeHungerOrder } from '../src/normalize/hungerstation.js';
import { summarize } from '../src/accounting.js';
import { TESTERS } from '../src/connectors/index.js';

const jwt = (secret, claims = { service: 'middleware' }, alg = 'HS512') => { const e = x => Buffer.from(JSON.stringify(x)).toString('base64url'), b = `${e({ typ: 'JWT', alg })}.${e(claims)}`; return `Bearer ${b}.${createHmac('sha512', secret).update(b).digest('base64url')}`; };
// شكل الطلب من دليلهم المنشور، بأرقام وهمية
const order = (x = {}) => ({ token: '5f373562-591a-4db9-8609-7eec7880f28d', code: 'n0s1-w0k1', createdAt: '2027-01-02T17:00:00.000Z', expeditionType: 'delivery', test: false, shortCode: '42',
  customer: { firstName: 'food', lastName: 'panda', mobilePhone: '+49 99999999' }, delivery: { riderPickupTime: '2027-01-02T17:35:00.000Z', address: null },
  discounts: [{ name: 'First Order', amount: '9.00', sponsorships: [{ sponsor: 'PLATFORM', amount: '6' }, { sponsor: 'VENDOR', amount: '3' }] }],
  payment: { status: 'paid', type: 'online' }, platformRestaurant: { id: '99' }, price: { deliveryFees: [{ name: 'delivery fee', value: 10 }, { name: 'packaging fee', value: 1 }], grandTotal: '119.00', vatTotal: '15' },
  products: [{ id: 'p1', name: 'شاورما', quantity: '2', paidPrice: '40.00', unitPrice: '18', remoteCode: null, selectedToppings: [{ name: 'جبنة', price: '2', quantity: 1, children: [{ name: 'حار' }] }] }], ...x });

// Firestore وهمي صغير: doc/get/set/update/delete جوه runTransaction
function fake(docs) {
  const ref = p => ({ p, get: async () => snap(p), set: async (v, o) => { docs[p] = o?.merge ? { ...docs[p], ...v } : v; } }), snap = p => ({ exists: p in docs, data: () => docs[p] });
  return { docs, doc: ref, runTransaction: f => f({ get: async r => snap(r.p), set: (r, v) => { docs[r.p] = v; }, update: (r, v) => { docs[r.p] = { ...docs[r.p], ...v }; }, delete: r => { delete docs[r.p]; } }) };
}
const B = 'w/brands/rest', OID = 'hungerstation_5f373562-591a-4db9-8609-7eec7880f28d';
const seed = () => fake({ 'w/secrets/_hungerstation': { secret: '123' }, [B]: { channels: [{ type: 'hungerstation', status: 'waiting', info: { vendors: ['99'], waiting: true } }] } });
const call = (db, method, path, body, authorization = jwt('123')) => H.hungerHook({ db, WS: 'w', parts: path.split('/'), method, body, authorization });

test('التوقيع: مثال الدليل بيعدّي، والغلط والمنتهي والخوارزمية التانية لأ', () => {
  const doc = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzUxMiJ9.eyJzZXJ2aWNlIjoibWlkZGxld2FyZSJ9.VKb-yT2Zz2e4j7R5ssXzU0Mj5MrQ7yxP1H1YRPFmlVANhOYwadSk-5GepYUBz19KASD0QjwLTWtOKLR63Y_R9g';
  assert.ok(H.hungerVerified('Bearer ' + doc, '123'));
  for (const [t, s] of [[doc, '124'], [doc, ''], [jwt('123', { service: 'x' }), '123'], [jwt('123', { service: 'middleware', exp: 1 }), '123'], [jwt('123', undefined, 'none'), '123'], ['', '123'], ['a.b.c', '123']]) assert.ok(!H.hungerVerified(t, s));
});

test('الطلب الموحّد: رسوم توصيل التطبيق بره، وخصم التطبيق راجع للمطعم، ومفيش بيانات عميل', () => {
  const o = normalizeHungerOrder(order(), { brandId: 'rest', vendor: '99' });
  assert.equal(o.total, 115); assert.equal(o.tax, 15); assert.equal(o.discount, 3); assert.equal(o.subtotal, 118);
  assert.deepEqual(o.items[0], { sku: null, name: 'شاورما', qty: 2, price: 20, total: 40, productRef: 'p1', opts: [{ name: 'إضافات', values: ['جبنة', 'حار'] }] });
  assert.ok(!/panda|9999/.test(JSON.stringify(o)));
  assert.equal(normalizeHungerOrder(order({ delivery: { riderPickupTime: null } }), {}).total, 125); // المطعم اللي بيوصّل
});

test('صافي الربح: تكلفة الأكل بالنسبة، ومفيش شحن علينا', () => {
  const s = summarize({ orders: [normalizeHungerOrder(order(), { brandId: 'rest', vendor: '99' })], settings: { dailyCostPct: 30, shipCostPerOrder: 18 }, fees: { channels: { hungerstation: { pct: 20 } } }, from: '2027-01-02', to: '2027-01-02' });
  assert.deepEqual([s.totals.revenue, s.totals.cogs, s.totals.shipping, s.totals.fees, s.totals.net], [100, 30, 0, 23, 47]);
});

test('استقبال طلب: بيتسجّل مرة واحدة، والقناة بتبقى متوصلة، والإلغاء بيشيل الإيراد', async () => {
  const db = seed(), r = await call(db, 'POST', 'order/rest_99', order());
  assert.deepEqual(r, { status: 200, body: { remoteResponse: { remoteOrderId: OID } } });
  assert.equal(db.docs[B].channels[0].status, 'live'); assert.ok(!db.docs[B].channels[0].info.waiting);
  assert.equal(db.docs[`${B}/transactions/${OID}_sale`].amount, 115);
  const st = `remoteId/rest_99/remoteOrder/${OID}/posOrderStatus`;
  assert.equal((await call(db, 'PUT', st, { status: 'ORDER_PICKED_UP' })).status, 200);
  assert.equal((await call(db, 'PUT', st, { status: 'PRODUCT_ORDER_MODIFICATION_SUCCESSFUL', updatedOrder: order({ discounts: [], price: { grandTotal: '57.5', deliveryFees: [] } }) })).status, 200);
  assert.equal(db.docs[`${B}/orders/${OID}`].total, 57.5); assert.equal(db.docs[`${B}/transactions/${OID}_sale`].amount, 57.5);
  assert.equal((await call(db, 'PUT', st, { status: 'ORDER_CANCELLED' })).status, 200);
  assert.ok(!db.docs[`${B}/transactions/${OID}_sale`]);
  await call(db, 'POST', 'order/rest_99', order()); // إعادة إرسال متأخرة
  assert.equal(db.docs[`${B}/orders/${OID}`].status, 'cancelled');
});

test('الرفض: توقيع غلط، فرع مش مربوط، طلب ناقص، وطلب التجربة مابيتسجلش', async () => {
  const db = seed(), n = () => Object.keys(db.docs).length, before = n();
  assert.equal((await call(db, 'POST', 'order/rest_99', order(), jwt('bad'))).status, 401);
  for (const [p, b] of [['order/rest_98', order()], ['order/other_99', order()], ['order/x', order()], ['order/rest_99', {}]]) assert.equal((await call(db, 'POST', p, b)).status, 400, p);
  assert.equal((await call(db, 'POST', 'order/rest_99', order({ test: true }))).status, 200);
  assert.equal((await call(db, 'PUT', 'remoteId/rest_99/availability', {})).status, 200);
  assert.equal((await call(db, 'PUT', `remoteId/rest_99/remoteOrder/${OID}/posOrderStatus`, { status: 'ORDER_CANCELLED' })).status, 404);
  assert.equal(n(), before);
});

test('ربط الفرع بضغطة: أرقام الفروع بس، ومن غير تسجيل المنصة بيقول السبب', async () => {
  const t = (vendors, hungerReady = true) => TESTERS.hungerstation({ vendors }, { brand: { id: 'my-rest' }, hungerReady });
  const r = await t('٩٩٤، 995, 994');
  assert.deepEqual(r.info.vendors, ['994', '995']); assert.deepEqual(r.info.remoteIds, ['my-rest_994', 'my-rest_995']); assert.ok(r.info.waiting);
  assert.deepEqual(H.parseRemoteId('my_rest_994'), { brandId: 'my_rest', vendor: '994' });
  await assert.rejects(t('')); await assert.rejects(t('99/4')); await assert.rejects(t('994', false), /مدير النظام/);
});

test('تسجيل المنصة: الرسالة المتشفّرة بتتفك على السيرفر، والسر والمفتاح الخاص مابيرجعوش', async () => {
  const P = await import('openpgp'), db = fake({}), ref = db.doc('s'), act = (data, admin = true) => H.hungerAppAct({ ref, data, admin, url: 'u' });
  await assert.rejects(act({ action: 'key' }, false));
  const k = await act({ action: 'key' }); assert.match(k.publicKey, /PUBLIC KEY/);
  assert.equal((await act({ action: 'key' })).publicKey, k.publicKey);
  const text = await P.encrypt({ message: await P.createMessage({ text: 'Username: u1\nPassword: p1\nSecret: s3cret!' }), encryptionKeys: await P.readKey({ armoredKey: k.publicKey }) });
  const r = await act({ action: 'save', text });
  assert.equal(r.ready, true); assert.ok(!/s3cret|PRIVATE/.test(JSON.stringify(r)));
  assert.deepEqual([db.docs.s.username, db.docs.s.password, db.docs.s.secret], ['u1', 'p1', 's3cret!']);
  assert.deepEqual(await act({}, false), { ready: true });
  await assert.rejects(act({ action: 'save', text: 'hello there world' }), /السر/);
});
