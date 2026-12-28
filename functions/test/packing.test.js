import test from 'node:test';
import assert from 'node:assert/strict';
import { packersOf, packView, issuedOutside, sendToPack, packingHandlers, repack, packState } from '../src/packing.js';
import { stockOnly, deskOf } from '../../src/core/permissions.js';
import * as I from '../src/item-images.js';
import * as C from '../../src/modules/order-items.js';
import { bundleTitle, shippedOf, liteShipped, packGroups } from '../../src/modules/packing.js';

class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const WS = 'w', B = 'w/brands/b/bundles';
function fakeDb(D) {
  const upd = (p, x) => { const d = D[p]; for (const [k, v] of Object.entries(x)) { const ks = k.split('.'), l = ks.pop(); let o = d; for (const s of ks) o = o[s] ||= {}; o[l] = v; } };
  const ref = p => ({ id: p.split('/').pop(), path: p, get: async () => ({ id: p.split('/').pop(), ref: ref(p), data: () => structuredClone(D[p]) }), update: async x => upd(p, x) });
  return { D, doc: ref, collection: c => ({ doc: id => ref(`${c}/${id}`), add: async x => { (D.events ||= []).push(x); },
    where: (f, op, v) => ({ get: async () => ({ docs: await Promise.all(Object.keys(D).filter(k => k.startsWith(c + '/') && D[k][f] >= v).map(k => ref(k).get())) }) }) }),
    runTransaction: async fn => fn({ get: r => r.get(), update: (r, x) => upd(r.path, x) }) };
}
const bundle = () => ({ status: 'open', channel: 'salla', orders: [{ ref: '1', tracking: 'T1', total: 500, admin: 'https://x', items: [{ name: 'أ', qty: 2 }] }, { ref: '2', tracking: 'T2', gift: true }] });
const packer = { email: 'p@x', name: 'مجهز', brands: { b: { modules: { packing: 'packer' } } } }, boss = { email: 'a@x', name: 'مدير', isAdmin: true };
const auth = e => ({ token: { email: e, email_verified: true } });
const setup = () => {
  const db = fakeDb({ [`${B}/b1`]: bundle(), [`${B}/b2`]: { ...bundle(), status: 'sent', sentAt: new Date() }, 'w/members/p@x': packer, 'w/members/a@x': boss, 'w/members/z@x': { brands: { b: { modules: { stock: 'keeper' } } } } });
  const sent = [], cleared = [], notify = async (to, p) => { sent.push({ to, ...p }); };
  const run = packingHandlers({ db, WS, HttpsError, notify, clear: async k => { cleared.push(k); }, files: { labels: async (b, id) => ({ b, id }) } });
  return { db, sent, cleared, notify, run, send: () => sendToPack(db, WS, 'b', 'b1', { email: 'a@x', name: 'مدير' }, { members: [packer, boss], notify }) };
};

test('المجهزين = دور مجهز الفعلي بس، وشاشته من غير أسعار ولا لينك المتجر', () => {
  assert.deepEqual(packersOf([packer, boss, { email: 'q', brands: { b: { manager: true } } }], 'b').map(p => p.email), ['p@x']);
  const v = JSON.stringify(packView('b1', { ...bundle(), pack: {} })); assert.ok(!/500|https|total/.test(v));
});
test('الإرسال بيقفل التجميعة مرة واحدة وبيبعت إشعار للمجهز', async () => {
  const s = setup(); assert.deepEqual((await s.send()).to, ['مجهز']);
  assert.equal(s.db.D[`${B}/b1`].status, 'sent'); assert.deepEqual(s.sent[0].to, ['p@x']); assert.equal(s.sent[0].link, '#/b/packing');
  await assert.rejects(s.send(), /قبل كده/);
  await assert.rejects(sendToPack(s.db, WS, 'b', 'b2', boss, { members: [boss], notify: s.notify }), /مجهز المحل/);
});
test('طلب بوليصته لسه ماطلعتش مايروحش للمجهز: بيستنى في تجميعة مفتوحة، ولو هو لوحده مفيش إرسال', async () => {
  const mk = orders => { const D = { b1: { status: 'open', channel: 'salla', orders } }, doc = id => ({ id });
    const col = { doc, where: () => col }, db = { doc: p => doc(p.split('/').pop()), collection: () => col,
      runTransaction: fn => fn({ get: async r => (r === col ? { docs: Object.entries(D).filter(([, d]) => d.status === 'open').map(([id, d]) => ({ id, ref: doc(id), data: () => d })) } : { data: () => D[r.id] }), set: (r, x) => { D[r.id] = x; }, update: (r, x) => Object.assign(D[r.id], x) }) };
    return { D, send: () => sendToPack(db, WS, 'b', 'b1', { email: 'a@x' }, { members: [packer], notify: async () => {} }) }; };
  const a = mk([{ ref: '1', tracking: 'T' }, { ref: '2' }, { ref: '3', labelUrl: 'u' }, { ref: '4', pickup: true }]), r = await a.send(), open = Object.values(a.D).filter(d => d.status === 'open');
  assert.deepEqual([r.n, r.left, a.D.b1.orders.map(o => o.ref), a.D.b1.status], [3, ['2'], ['1', '3', '4'], 'sent']);
  assert.deepEqual(open.map(d => d.orders.map(o => o.ref)), [['2']]);
  const b = mk([{ ref: '2' }]); await assert.rejects(b.send(), /ماطلعتش/); assert.equal(b.D.b1.status, 'open');
});
test('المجهز: يشوف المبعوت له بس، يعلّم، ويقفل، واللي بعت يوصله إشعار', async () => {
  const s = setup(); await s.send(); const p = auth('p@x'), k = `${B}/b1`;
  await s.run(auth('a@x'), { brandId: 'b' }); assert.ok(!s.db.D[k].pack.seenAt);
  assert.deepEqual((await s.run(p, { brandId: 'b' })).bundles.map(b => b.id), ['b1']); assert.ok(s.db.D[k].pack.seenAt);
  await assert.rejects(s.run(p, { brandId: 'b', action: 'labels', id: 'b2' }), /ماتبعتتش/);
  await assert.rejects(s.run(auth('z@x'), { brandId: 'b' }), /صلاحية/);
  assert.equal((await s.run(p, { brandId: 'b', action: 'labels', id: 'b1' })).id, 'b1');
  await assert.rejects(s.run(p, { brandId: 'b', action: 'tick', id: 'b1', ref: '9', on: true }), /مش في التجميعة/);
  await s.run(p, { brandId: 'b', action: 'tick', id: 'b1', ref: '1', on: true });
  assert.deepEqual((await s.run(p, { brandId: 'b', action: 'done', id: 'b1' })).left, ['2']);
  assert.deepEqual(s.sent.at(-1).to, ['a@x']); assert.match(s.sent.at(-1).body, /2/); assert.deepEqual(s.cleared, ['pack:b:b1']);
  assert.ok((await s.run(p, { brandId: 'b', action: 'done', id: 'b1' })).already); assert.equal(s.sent.length, 2);
  await assert.rejects(s.run(p, { brandId: 'b', action: 'tick', id: 'b1', ref: '2', on: true }), /اتقفلت/);
});
test('اتصدر من سلة نفسها: تم التنفيذ، مش في تجميعة، ومش استلام فرع', () => {
  const o = (number, x = {}) => ({ number, channel: 'salla', rawStatus: 'completed', createdAt: '2026-12-22', ...x });
  assert.deepEqual(issuedOutside([o('1'), o('2'), o('3', { checks: { pickup: true } }), o('4', { rawStatus: 'delivering' }), o('5', { createdAt: '2026-12-01' })], new Set(['2']), '2026-12-15').map(x => x.number), ['1']);
});
test('اللي شغله في المحل بيفتح على شاشته', () => {
  const b = { id: 'b', modules: { stock: { enabled: true }, packing: { enabled: true } } }, m = x => ({ brands: { b: { modules: x } } });
  assert.equal(stockOnly(m({ stock: 'keeper', packing: 'packer' }), [b]), b); assert.equal(deskOf(m({ stock: 'keeper', packing: 'packer' }), b), 'packing'); assert.equal(deskOf(m({ stock: 'keeper' }), b), 'stock');
});

test('صور التجميعة: من كود المنتج في الطلب نفسه، والمنتج من غير صورة مايوقفش الباقي', async () => {
  const P = 'w/brands/b', D = { [`${P}/orders/salla_7`]: { channel: 'salla', number: '1', items: [{ name: 'ب', sku: 'B', productRef: '20' }, { name: 'أ', sku: 'A', productRef: '10' }] },
    [`${P}/m/products/remote/salla_10`]: { name: 'أ', images: ['https://x/a.jpg'] }, [`${P}/m/products/remote/salla_30`]: { name: 'ج', images: ['https://x/c.jpg'] } };
  const doc = p => ({ get: async () => ({ data: () => D[p] }) });
  const db = { collection: c => ({ doc: id => doc(`${c}/${id}`), where: (f, op, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(D).filter(k => k.startsWith(c + '/') && f.split('.').reduce((o, s) => o?.[s], D[k]) === v).map(k => ({ data: () => D[k] })) }) }) }) }) };
  const r = await I.bundleImages(db, P, { channel: 'salla', orders: [{ ref: '1', id: 7, items: [{ name: 'أ', qty: 2 }, { name: 'ب', qty: 1 }] }, { ref: '9', items: [{ name: 'ج' }] }, { ref: '8' }] });
  assert.deepEqual(r, { 1: [['https://x/a.jpg'], []], 9: [['https://x/c.jpg']], 8: [] });
});
test('ترتيب البحث عن الصورة زي بعض في الواجهة والسيرفر', () => {
  for (const i of [{ productRef: '9', sku: 'Oud 1', name: 'عطر - 50 مل' }, { sku: 'a/b' }, { name: 'x' }, {}]) for (const c of ['salla', 'woocommerce']) {
    assert.deepEqual(I.imageDocs(c, i), C.imageDocs(c, i)); assert.deepEqual(I.imageQueries(c, i), C.imageQueries(c, i)); }
});
test('اسم التجميعة: اليوم والساعة بتوقيت الرياض من المعرّف', () => {
  const t = bundleTitle({ id: 'salla-20261222-1412', at: '2026-12-23T01:00:00Z' });
  assert.match(t.day, /22/); assert.match(t.time, /2:12/); assert.equal(t.no, 'salla-20261222-1412');
  assert.match(bundleTitle({ id: 'x', at: '2026-12-22T22:30:00Z' }).day, /23/); assert.equal(bundleTitle({ id: 'x' }).day, '');
});

test('آخر طلب يتعلّم = التجميعة تتقفل لوحدها، والرجوع بيفتحها، و«مشحونة» بترجّع اللي اتجهز', async () => {
  const s = setup(); await s.send(); const p = auth('p@x'), k = `${B}/b1`, t = (ref, on) => s.run(p, { brandId: 'b', action: 'tick', id: 'b1', ref, on });
  assert.equal((await s.run(p, { brandId: 'b', action: 'shipped' })).bundles.length, 0);
  assert.equal((await t('1', true)).done, false); assert.equal((await s.run(p, { brandId: 'b', action: 'shipped' })).bundles.length, 1);
  assert.equal((await t('2', true)).done, true); assert.equal(s.db.D[k].pack.status, 'done'); assert.deepEqual(s.cleared, ['pack:b:b1']); assert.match(s.sent.at(-1).title, /اتجهزت/);
  assert.equal((await t('2', false)).reopened, true); assert.equal(s.db.D[k].pack.status, 'new'); assert.match(s.sent.at(-1).title, /رجع/);
});
test('بحث الطلبات المشحونة: رقم الطلب أو اسم العميل أو يوم التجهيز بتوقيت الرياض', () => {
  const o = (ref, customer, readyAt) => ({ ref, customer, ready: !!readyAt, readyAt }), L = [{ id: 'x', status: 'new', orders: [o('101', 'أحمد علي', '2026-12-22T21:30:00Z'), o('102', 'منى', null)] },
    { id: 'y', status: 'done', orders: [o('201', 'هدى', '2026-12-20T10:00:00Z'), { ref: '202', customer: 'سعد', ready: false, readyAt: '2026-12-20T11:00:00Z' }] }];
  const refs = f => shippedOf(L, f).flatMap(b => b.shipped.map(x => x.ref));
  assert.deepEqual(refs(), ['101', '201', '202']); assert.deepEqual(refs({ q: 'احمد' }), ['101']); assert.deepEqual(refs({ q: '٢٠١' }), ['201']);
  assert.deepEqual(refs({ day: '2026-12-23' }), ['101']); assert.deepEqual(refs({ day: '2026-12-20', q: 'سعد' }), ['202']); assert.deepEqual(refs({ q: '102' }), []);
});
test('«طلبات مشحونة» بتتفلتر بالمنصة، ومع البحث كمان', () => {
  const b = (channel, ref) => ({ id: `${channel}-1`, channel, status: 'done', orders: [{ ref, customer: 'منى', readyAt: '2026-12-28T06:00:00Z' }] }), L = [b('salla', '1'), b('amazon', '2'), b('noon', '3')];
  const refs = f => shippedOf(L, f).flatMap(x => x.shipped.map(o => o.ref));
  assert.deepEqual(refs({ ch: 'amazon' }), ['2']); assert.deepEqual(refs({ ch: 'noon', q: 'منى' }), ['3']); assert.deepEqual(refs({ ch: 'salla', q: '2' }), []); assert.equal(refs({ ch: '' }).length, 3);
});
test('رجوع طلب من تجميعة اتقفلت من غير علامات بيرجّع الطلب ده بس', async () => {
  const s = setup(); await s.send(); const p = auth('p@x');
  await s.run(p, { brandId: 'b', action: 'done', id: 'b1' }); await s.run(p, { brandId: 'b', action: 'tick', id: 'b1', ref: '1', on: false });
  const { bundles: [x] } = await s.run(p, { brandId: 'b', action: 'shipped' });
  assert.equal(x.status, 'new'); assert.deepEqual(x.orders.map(o => o.ready), [false, true]);
});
test('«مشحونة» من سيرفر قديم: وقت القفل بيبقى وقت التجهيز، واللي لسه ماتعلّمش مايظهرش', () => {
  const L = liteShipped([{ id: 'x', status: 'done', doneAt: '2026-12-22T10:00:00Z', orders: [{ ref: '1', ready: true }, { ref: '2', ready: false }] }, { id: 'y', status: 'new', orders: [{ ref: '3', ready: true }, { ref: '4', ready: false }] }]);
  assert.deepEqual(shippedOf(L).flatMap(b => b.shipped.map(o => o.ref)), ['1', '2', '3']); assert.deepEqual(shippedOf(L, { day: '2026-12-22' }).flatMap(b => b.shipped.map(o => o.ref)), ['1', '2']);
});
test('مجموعات التجميعة: الشحن، والاستلام من الفرع لوحده، والإهداءات لوحدها', () => {
  const g = packGroups([{ ref: '1' }, { ref: '2', gift: true }, { ref: '3', pickup: true }, { ref: '4', pickup: true, gift: true }]);
  assert.deepEqual(g.map(x => [x.id, x.orders.map(o => o.ref)]), [['ship', ['1']], ['pickup', ['3', '4']], ['gift', ['2']]]); assert.deepEqual(packGroups([{ ref: '1' }]).map(x => x.id), ['ship']);
});
test('طلب اتبعت للمجهز من غير بوليصة واتصدر تاني: مايتكررش في تجميعة جديدة', async () => {
  const { addToBundle } = await import('../src/bundles.js'); const D = { old: { status: 'sent', pack: { status: 'new' }, orders: [{ ref: '1' }, { ref: '2', tracking: 'T' }] } };
  const col = { where: () => col, limit: () => col, doc: id => ({ id }), get: async () => ({ docs: [{ id: 'old', data: () => D.old }] }) }, none = { docs: [] };
  const db = { collection: () => col, runTransaction: fn => fn({ get: async () => none, set: (r, x) => { D[r.id] = x; } }) };
  assert.equal(await addToBundle(db, 'w', 'b', 'salla', [{ ref: '1', id: 1 }], 'x'), 'old'); assert.equal(Object.keys(D).length, 1);
  const id = await addToBundle(db, 'w', 'b', 'salla', [{ ref: '1', id: 1 }, { ref: '3', id: 3 }], 'x'); assert.deepEqual(D[id].orders.map(o => o.ref), ['3']);
});

test('«رجّعه للتجهيز» من تجهيز الطلبات لأي منصة: بيفتح التجميعة، المجهز بيتبلّغ، والبوليصة زي ما هي، والتراجع بيقفلها', async () => {
  const s = setup(), k = `${B}/b1`; s.db.D[k].channel = 'amazon'; await s.send(); const p = auth('p@x'), who = { email: 'a@x', name: 'مدير' };
  const back = (ref, on = false) => repack(s.db, WS, 'b', 'b1', ref, on, who, { notify: s.notify, clear: async x => { s.cleared.push(x); } });
  assert.equal((await back('1')).already, true);
  await s.run(p, { brandId: 'b', action: 'done', id: 'b1' }); s.sent.length = 0;
  const orders = structuredClone(s.db.D[k].orders);
  assert.equal((await back('1')).reopened, true);
  const st = packState(s.db.D[k]); assert.equal(st.status, 'new'); assert.deepEqual(st.ticks, ['2']);
  assert.deepEqual(s.db.D[k].orders, orders); assert.deepEqual(s.sent[0].to, ['p@x']); assert.match(s.sent[0].title, /أمازون.*\(1\)/);
  // تجميعة اتبعتت من زمان ورجع منها طلب: بتظهر للمجهز برضو
  s.db.D[k].sentAt = new Date(Date.now() - 40 * 864e5);
  s.db.D[k]['pack.reopenedAt'] = s.db.D[k].pack.reopenedAt; // القاعدة الوهمية مابتقراش المسار المتداخل
  assert.equal((await s.run(p, { brandId: 'b', action: 'count' })).orders, 1);
  assert.equal((await back('1', true)).done, true); assert.equal(s.db.D[k].pack.doneBy, 'مجهز'); assert.equal(s.cleared.at(-1), 'repack:b:b1:1');
  await assert.rejects(back('9'), /مش في التجميعة/);
});
