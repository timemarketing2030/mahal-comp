import test from 'node:test';
import assert from 'node:assert/strict';
import { packersOf, packView, issuedOutside, sendToPack, packingHandlers } from '../src/packing.js';
import { stockOnly, deskOf } from '../../src/core/permissions.js';

class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const WS = 'w', B = 'w/brands/b/bundles';
function fakeDb(D) {
  const upd = (p, x) => { const d = D[p]; for (const [k, v] of Object.entries(x)) { const ks = k.split('.'), l = ks.pop(); let o = d; for (const s of ks) o = o[s] ||= {}; o[l] = v; } };
  const ref = p => ({ id: p.split('/').pop(), path: p, get: async () => ({ id: p.split('/').pop(), ref: ref(p), data: () => structuredClone(D[p]) }), update: async x => upd(p, x) });
  return { D, doc: ref, collection: c => ({ doc: id => ref(`${c}/${id}`), add: async x => { (D.events ||= []).push(x); },
    where: (f, op, v) => ({ get: async () => ({ docs: await Promise.all(Object.keys(D).filter(k => k.startsWith(c + '/') && D[k][f] >= v).map(k => ref(k).get())) }) }) }),
    runTransaction: async fn => fn({ get: r => r.get(), update: (r, x) => upd(r.path, x) }) };
}
const bundle = () => ({ status: 'open', channel: 'salla', orders: [{ ref: '1', total: 500, admin: 'https://x', items: [{ name: 'أ', qty: 2 }] }, { ref: '2', gift: true }] });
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
