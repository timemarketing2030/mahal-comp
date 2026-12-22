import test from 'node:test';
import assert from 'node:assert/strict';
import { queuePlan, queueTo, linkOf, runQueue } from '../src/channel-queue.js';

const X = (id, s = 'wait', x = {}) => ({ item: { id, sku: id }, s, ...x });
const day = n => new Date(Date.UTC(2026, 11, 1 + n));

test('مستني الرفع: الجديد مرة واحدة، والتصعيد بعد 3 أيام مرة واحدة', () => {
  const a = queuePlan({}, [X('a', 'prep')], day(0)); assert.equal(a.fresh.length, 1); assert.equal(a.late.length, 0);
  const b = queuePlan(a.entries, [X('a', 'wait'), X('b')], day(2)); // اتجهز: نفس العدّاد من أول ما دخل
  assert.deepEqual(b.fresh.map(x => x.item.id), ['b']); assert.equal(b.late.length, 0);
  const c = queuePlan(b.entries, [X('a'), X('b')], day(3)); assert.deepEqual(c.late.map(x => [x.item.id, x.days]), [['a', 3]]);
  assert.equal(queuePlan(c.entries, [X('a'), X('b')], day(4)).late.length, 0);
  assert.equal(queuePlan(b.entries, [X('a')], day(30), 0).late.length, 0); // 0 = من غير تصعيد
  // اترفع وبعدين اتعدّل: يتحسب جديد
  const d = queuePlan(c.entries, [], day(5)); assert.deepEqual(d.entries, {});
  assert.equal(queuePlan(d.entries, [X('a', 'edit')], day(6)).fresh.length, 1);
});

test('مستني الرفع: المسؤول ياخد الجديد، والمتأخر يطلع لمدير القسم أو مدير النظام', () => {
  const ms = [{ email: 'boss@x', isAdmin: true }, { email: 'pm@x', brands: { b: { modules: { products: 'manager' } } } }, { email: 'd@x', brands: { b: { modules: { products: 'viewer' } } } }];
  assert.deepEqual(queueTo(ms, 'b', 'D@x'), { fresh: ['d@x'], late: ['d@x', 'pm@x'] });
  assert.deepEqual(queueTo(ms, 'b', null), { fresh: ['pm@x'], late: ['pm@x'] });
  assert.deepEqual(queueTo([ms[0], ms[2]], 'b', 'd@x').late, ['d@x', 'boss@x']);
  assert.deepEqual(queueTo([{ ...ms[2], disabled: true }, ms[1]], 'b', 'd@x').fresh, ['pm@x']); // المسؤول موقوف
  assert.equal(linkOf('b', 'salla', [X('a', 'edit', { fields: ['name'] })]), '#/b/channels/products:salla:diff');
  assert.equal(linkOf('b', 'noon', [X('a', 'edit', { fields: ['name'], fix: true })]), '#/b/channels/products:noon:prep');
  assert.equal(linkOf('b', 'noon', [X('a', 'edit', { fields: ['name'] })]), '#/b/channels/products:noon:ready');
});

// داتابيز وهمية صغيرة: مستندات بالمسار، وquery بـ where
function fakeDb(docs) {
  let n = 0;
  const q = (path, fs = []) => ({ where: (f, op, v) => q(path, [...fs, [f, op, v]]), limit: () => q(path, fs), doc: id => ref(`${path}/${id || 'auto' + ++n}`),
    get: async () => ({ docs: Object.entries(docs).filter(([k, d]) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/') && fs.every(([f, op, v]) => op === 'in' ? v.includes(d[f]) : d[f] === v)).map(([k, d]) => ({ id: k.split('/').pop(), ref: ref(k), data: () => d })) }) });
  const ref = path => ({ path, get: async () => ({ data: () => docs[path] }), set: async d => { docs[path] = d; }, delete: async () => { delete docs[path]; } });
  return { doc: ref, collection: p => q(p), batch: () => { const ops = []; return { set: (r, d) => ops.push(() => r.set(d)), delete: r => ops.push(() => r.delete()), commit: async () => { for (const o of ops) await o(); } }; } };
}
test('مستني الرفع: دورة كاملة (إشعار، مايتكررش، يتصعّد، ويتشال لما يترفع)', async () => {
  const W = 'workspaces/mahal', M = `${W}/brands/b/m/products`, brand = { name: 'ب', channels: [{ type: 'salla', status: 'live', owner: 'd@x' }] };
  const docs = { [`${M}/items/a`]: { sku: 'A_1', name: 'عود', status: 'ready', price: 1 } }, db = fakeDb(docs);
  const ms = [{ email: 'd@x', brands: { b: {} } }, { email: 'boss@x', isAdmin: true }], notes = () => Object.entries(docs).filter(([k]) => k.startsWith(`${W}/notifications/`)).map(([, d]) => d);
  await runQueue(db, 'b', brand, ms, day(0)); assert.deepEqual(notes().map(x => x.to), ['d@x']); assert.match(notes()[0].body, /A_1/);
  await runQueue(db, 'b', brand, ms, day(1)); assert.equal(notes().length, 1);
  await runQueue(db, 'b', brand, ms, day(3)); assert.deepEqual(notes().map(x => x.to).sort(), ['boss@x', 'd@x', 'd@x']);
  docs[`${M}/items/a`].links = { salla: { ref: '9' } };
  await runQueue(db, 'b', brand, ms, day(4)); assert.equal(notes().length, 0); assert.deepEqual(docs[`${M}/config/queue_salla`].entries, {});
});
