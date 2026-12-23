import test from 'node:test';
import assert from 'node:assert/strict';
import { pagePlan, copyCol, salesMoveHandler, COLS } from '../src/sales-move.js';
import { COLS as NAMES } from '../../src/modules/sales/move.js';
import { salesOn, salesNative, syncMode, nativeFs } from '../src/sales-db.js';
import { SKIP_PATHS } from '../src/backup-model.js';

const d = (id, at) => ({ id, at });
test('قبل التحويل: الجديد والمتعدّل بيتنسخ، واللي اتمسح من القديم بيتمسح', () => {
  assert.deepEqual(pagePlan([d('a', 5), d('b', 9), d('c', 1)], [d('a', 6), d('b', 6), d('x', 6)]), { copy: ['b', 'c'], drop: ['x'] });
});
test('بعد التحويل: شغل المنصة مابيتمسحش، والقديم بيتنسخ لو اتكتب بعد النقل بس', () => {
  assert.deepEqual(pagePlan([d('a', 5), d('b', 9), d('gone', 3), d('late', 8)], [d('a', 7), d('b', 6), d('new', 7)], { native: true, from: 6 }), { copy: ['b', 'late'], drop: [] });
  assert.deepEqual(pagePlan([], [d('new', 7)], { keep: true }).drop, []); // رجع للقديم بعد ما اشتغل على المنصة
});

// قاعدة صغيرة في الذاكرة بنفس نداءات Firestore اللي copyCol بيستخدمها
function mem(cols, now) {
  const C = name => (cols[name] ||= new Map());
  const Q = (name, f = {}) => ({ orderBy: () => Q(name, f), startAfter: x => Q(name, { ...f, a: x }), endAt: x => Q(name, { ...f, z: x }), limit: n => Q(name, { ...f, n }), select: () => Q(name, f), doc: id => ({ name, id }),
    async get() { const docs = [...C(name)].sort(([a], [b]) => (a < b ? -1 : 1)).filter(([id]) => (!f.a || id > f.a) && (!f.z || id <= f.z)).slice(0, f.n ?? Infinity).map(([id, v]) => ({ id, updateTime: { toMillis: () => v.at }, data: () => v.data })); return { docs }; } });
  return { collection: n => Q(n), batch: () => { const ops = []; return { set: (r, data) => ops.push(() => C(r.name).set(r.id, { at: now(), data })), delete: r => ops.push(() => C(r.name).delete(r.id)), commit: async () => ops.forEach(f => f()) }; } };
}
test('النسخ بيعدّي على كل الصفحات، والإعادة مابتكتبش حاجة', async () => {
  const src = { carts: new Map(Array.from({ length: 650 }, (_, i) => [String(1000 + i), { at: 10, data: { n: i } }])) }, dst = { carts: new Map([['1700', { at: 1, data: {} }]]) };
  const S = mem(src, () => 0), D = mem(dst, () => 50);
  assert.deepEqual(await copyCol(S, D, D.batch, 'carts'), { read: 650, copied: 650, dropped: 1, after: null, done: true });
  assert.equal(dst.carts.size, 650); assert.deepEqual(dst.carts.get('1649').data, { n: 649 });
  assert.equal((await copyCol(S, D, D.batch, 'carts')).copied, 0);
});
test('الوقت خلص: بيرجّع مكانه ويكمّل منه', async () => {
  const src = { carts: new Map([['a', { at: 1, data: {} }]]) }, r = await copyCol(mem(src), mem({}), null, 'carts', { after: 'x', budgetMs: 0 });
  assert.deepEqual([r.after, r.done], ['x', false]);
});

const fakeDb = (docs) => ({ doc: p => ({ get: async () => ({ data: () => docs[p] }), collection: c => ({ doc: id => fakeDb(docs).doc(`${p}/${c}/${id}`) }) }) });
test('النقل لمدير النظام بس، ولبراند مربوط بتطبيق قديم بس', async () => {
  const run = (email, brandId, docs) => salesMoveHandler(fakeDb(docs), 'w', () => ({}))({ auth: { token: { email, email_verified: true } }, data: { brandId, action: 'copy', col: 'carts' } });
  const docs = { 'w/members/a@x': { isAdmin: true }, 'w/members/o@x': { isOwner: true }, 'w/brands/b': { modules: { sales: { enabled: true } } }, 'w/brands/n': { modules: { sales: { native: true, legacyUrl: 'https://x' } } } };
  await assert.rejects(run('o@x', 'b', docs), /لمدير النظام/);
  await assert.rejects(run('a@x', 'b', docs), /مش مربوط/);
  await assert.rejects(run('a@x', 'n', docs), /مفيش نقل اتسجل/); // شغال من المنصة من غير نقل قبله
});
test('الشاشة والسيرفر على نفس الأقسام، وأرقام العملاء مابتروحش الشيت', () => {
  assert.deepEqual(Object.keys(NAMES).sort(), [...COLS].sort());
  for (const c of COLS.filter(c => !['config', 'stats', 'dayreports'].includes(c))) assert.ok(SKIP_PATHS.has('m/sales/' + c), c);
});
test('السيرفر بيشغّل المبيعات للبراند اللي بياناته في المنصة من غير لينك قديم', () => {
  assert.ok(salesOn({ enabled: true, native: true })); assert.ok(salesOn({ enabled: true, legacyUrl: 'x' })); assert.ok(salesOn({ enabled: true })); assert.ok(!salesOn({ native: true }));
  assert.ok(salesNative({ enabled: true })); assert.ok(salesNative({ native: true, legacyUrl: 'x' })); assert.ok(!salesNative({ legacyUrl: 'x' })); assert.ok(!salesNative(undefined));
  const on = (sales, ch = [{ type: 'salla', status: 'live' }]) => syncMode({ modules: { sales }, channels: ch });
  assert.equal(on({}), true); assert.equal(on({}, [{ type: 'woocommerce', status: 'live' }]), true); assert.equal(on({}, [{ type: 'noon', status: 'live' }]), false); assert.equal(on({ serverSync: false }), false);
  assert.equal(on({ legacyUrl: 'x' }), undefined); assert.equal(on({ legacyUrl: 'x', serverSync: true }), true); // المربوط بقديم: تجربة لحد ما يتفعّل
  const seen = []; nativeFs({ doc: p => ({ collection: c => seen.push(p + '/' + c) }) }, 'w', 'b').collection('carts'); assert.deepEqual(seen, ['w/brands/b/m/sales/carts']);
});
