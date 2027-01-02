import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import * as S from '../src/custom-site.js';
import { normalizeSiteOrder } from '../src/normalize/custom-site.js';
import { branchOfOrder, liveEntries, withLive } from '../src/daily-model.js';
import { summarize } from '../src/accounting.js';
import { TESTERS } from '../src/connectors/index.js';
import { siteGuide } from '../../src/modules/site-connect.js';

const order = (x = {}) => ({ id: '1042', status: 'new', createdAt: '2027-01-02T23:30:00+03:00', updatedAt: '2027-01-02T23:30:00+03:00', total: 115, tax: 15, type: 'pickup', branch: 'north',
  items: [{ id: 'p1', name: 'شاورما', qty: 2, price: 57.5, options: ['جبنة'] }], customer: { name: 'عميل', phone: '0500000000', city: 'الرياض' }, payment: { provider: 'Moyasar', status: 'paid' }, ...x });
function fake(docs) {
  const snap = p => ({ exists: p in docs, data: () => docs[p] }), ref = p => ({ p, get: async () => snap(p) });
  return { docs, doc: ref, runTransaction: f => f({ get: async r => snap(r.p), set: (r, v, o) => { docs[r.p] = o?.merge ? { ...docs[r.p], ...v } : v; }, update: (r, v) => { docs[r.p] = { ...docs[r.p], ...v }; }, delete: r => { delete docs[r.p]; } }) };
}
const B = 'w/brands/rest', O = B + '/orders/custom_site_1042', T = B + '/transactions/custom_site_1042_sale';
const seed = () => fake({ 'w/secrets/rest_custom_site': { webhookSecret: 'k' }, [B]: { currency: 'SAR', channels: [{ type: 'custom_site', status: 'waiting', info: { account: 'x.com', waiting: true } }] } });
const call = (db, body, { key = 'k', ...x } = {}) => { const raw = Buffer.from(JSON.stringify(body)); return S.siteHook({ db, WS: 'w', brandId: 'rest', method: 'POST', raw, body, signature: createHmac('sha256', key).update(raw).digest('hex'), now: () => new Date('2027-01-03T00:00:00Z'), ...x }); };

test('التوقيع: الغلط والفاضي ومن غير مفتاح بيترفضوا، ومفيش حاجة بتتكتب', async () => {
  const db = seed();
  for (const x of [{ key: 'z' }, { signature: '' }, { signature: 'ab' }, { signature: undefined }]) assert.equal((await call(db, order(), x)).status, 401);
  assert.equal((await call(db, order(), { brandId: 'other' })).status, 401);
  assert.equal((await call(db, order(), { brandId: '../x' })).status, 404);
  assert.equal((await call(db, order(), { method: 'GET' })).status, 405);
  assert.ok(!(O in db.docs));
});

test('الطلب الموحّد: من غير رقم العميل، والوقت بتوقيت عالمي', async () => {
  const o = await normalizeSiteOrder(order(), { brandId: 'rest' });
  assert.equal(o.createdAt, '2027-01-02T20:30:00.000Z'); assert.equal(o.items[0].total, 115); assert.equal(o.checks.pickup, true); assert.equal(o.payment.provider, 'moyasar');
  assert.ok(o.customer.phoneHash && !JSON.stringify(o).includes('0500000000'));
});

test('البيانات الناقصة بترجع سبب واضح', async () => {
  const db = seed();
  for (const [x, re] of [[{ total: undefined }, /total/], [{ total: 'abc' }, /total/], [{ total: -1 }, /total/], [{ tax: undefined }, /tax/], [{ status: 'weird' }, /status/], [{ createdAt: '2027-01-02 10:00' }, /createdAt/], [{ id: 'a/b' }, /id/], [{ id: { a: 1 } }, /id/], [{ items: null }, /items/], [{ items: [{ price: 1 }] }, /items\[0\]\.name/]]) {
    const r = await call(db, order(x)); assert.equal(r.status, 400, JSON.stringify(x)); assert.match(r.body.error, re);
  }
  assert.equal((await call(db, { orders: [order(), order({ id: '2', status: 'x' })] })).status, 400);
  assert.ok(!(O in db.docs)); // غلطة في واحد = مفيش حاجة اتسجّلت
});

test('التجربة بتوصّل القناة من غير طلب، والطلب بيتسجّل مرة واحدة', async () => {
  const db = seed();
  assert.equal((await call(db, { test: true })).status, 200);
  assert.equal(db.docs[B].channels[0].status, 'live'); assert.ok(!db.docs[B].channels[0].info.waiting); assert.ok(!(O in db.docs));
  await call(db, order()); await call(db, order());
  assert.equal(db.docs[T].amount, 115); assert.equal(Object.keys(db.docs).filter(k => k.includes('/orders/')).length, 1);
});

test('الحالة: الإلغاء بيشيل الإيراد، والنداء القديم مابيرجّعوش، والمرتجع بيتسجّل', async () => {
  const db = seed(); await call(db, order());
  assert.equal((await call(db, { id: '1042', status: 'canceled', updatedAt: '2027-01-02T23:50:00+03:00' })).body.saved, 1);
  assert.equal(db.docs[O].status, 'cancelled'); assert.equal(db.docs[O].items.length, 1); assert.ok(!(T in db.docs));
  assert.equal((await call(db, order())).body.skippedOlder, 1); assert.equal(db.docs[O].status, 'cancelled');
  await call(db, { id: '1042', status: 'completed', refunded: 15, updatedAt: '2027-01-03T01:00:00+03:00' });
  assert.equal(db.docs[T].amount, 115); assert.equal(db.docs[B + '/transactions/custom_site_1042_refund'].amount, -15);
  assert.equal((await call(db, { id: '9', status: 'new' })).status, 404);
});

test('القناة الموقوفة مابتسجّلش، والموقع يعيد بعدين', async () => {
  const db = seed(); db.docs[B].channels[0] = { type: 'custom_site', status: 'off', info: {} };
  assert.equal((await call(db, order())).status, 503); assert.ok(!(O in db.docs));
});

test('الربط: مفتاح جديد كل مرة، ومابيتحطش في مستند البراند', async () => {
  const a = await TESTERS.custom_site({ url: 'https://www.Example.com/menu' }, { siteUrl: 'u' }), b = await TESTERS.custom_site({ url: 'example.com' }, { siteUrl: 'u' });
  assert.equal(a.info.account, 'example.com'); assert.match(a.reveal, /^[0-9a-f]{64}$/); assert.notEqual(a.reveal, b.reveal); assert.ok(!JSON.stringify(a.info).includes(a.reveal));
  await assert.rejects(TESTERS.custom_site({ url: 'كلام' }, {}));
  assert.equal(S.siteUrl('h', 'b', 2), 'h/custom_site/b?i=2');
});

test('المثال اللي في دليل المبرمج بيتقبل زي ما هو', async () => {
  const json = siteGuide('u').split('3) ORDER\n')[1].split('\nstatus:')[0].replace(/\s\/\/.*$/gm, '');
  const r = await call(seed(), JSON.parse(json)); assert.deepEqual(r, { status: 200, body: { ok: true, saved: 1 } });
});

test('الفروع: الفرع الواحد بياخد كل حاجة، وأكتر من فرع بالرقم أو الاسم، والمجهول بيبان', () => {
  const two = { branches: [{ id: 'main', name: 'الرئيسي', codes: { hungerstation: '99' } }, { id: 'b2', name: 'الشمال', codes: { custom_site: 'North' } }] };
  const site = b => ({ channel: 'custom_site', branch: b }), hs = { channel: 'hungerstation', ext: { hungerstation: { vendor: '99' } } };
  assert.equal(branchOfOrder(null, site(null)), 'main');
  assert.deepEqual([branchOfOrder(two, site('north')), branchOfOrder(two, site('الشمال')), branchOfOrder(two, hs), branchOfOrder(two, site('x')), branchOfOrder(two, site(null))], ['b2', 'b2', 'main', null, null]);
  const live = liveEntries(two, [{ ...site('north'), createdAt: '2027-01-02T21:30:00Z', total: 50, status: 'new' }, { ...site('north'), createdAt: '2027-01-02T22:30:00Z', total: 20, refunded: 5, status: 'completed' }, { ...site('north'), createdAt: '2027-01-02T22:30:00Z', total: 99, status: 'cancelled' }, { channel: 'salla', createdAt: '2027-01-02T22:30:00Z', total: 9 }], '2027-01');
  assert.deepEqual(live, [{ date: '2027-01-03', branch: 'b2', source: 'custom_site', orders: 2, total: 65, live: true }]);
  assert.equal(withLive([{ date: '2027-01-03', source: 'custom_site', total: 1 }, { date: '2027-01-03', source: 'branch', total: 2 }], live).length, 2);
});

test('صافي الربح: تكلفة الأكل بالنسبة على طلبات الموقع', async () => {
  const s = summarize({ orders: [await normalizeSiteOrder(order(), { brandId: 'rest' })], settings: { dailyCostPct: 30 }, fees: {} , from: '2027-01-02', to: '2027-01-02' });
  assert.equal(s.totals.revenue, 100); assert.equal(s.totals.cogs, 30);
});
