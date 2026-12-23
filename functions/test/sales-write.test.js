import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCarts, applyOrders, satDue, syncDue, runSync, salesStore, libraryItems, updateTplRank } from '../src/sales-write.js';

const A = 'a@x.test', B = 'b@x.test', now = Date.parse('2027-01-10T09:00:00Z'), today = '2027-01-10';
const team = { reps: { [A]: 'أ', [B]: 'ب' }, scope: { [A]: ['cust', 'carts', 'leads'], [B]: ['sat'] }, cartMin: 100, leadDays: 3 };

// Firestore صغير في الذاكرة: نفس الدوال اللي الكود بيناديها
function fakeFs(data) {
  const D = structuredClone(data), col = c => (D[c] ||= {});
  const ok = (d, [k, op, v]) => op === '==' ? d[k] === v : op === 'in' ? v.includes(d[k]) : false;
  const ref = (c, id) => ({ c, id, get: async () => ({ id, exists: id in col(c), data: () => structuredClone(col(c)[id]) }), set: async (v, o) => put(ref(c, id), v, o) });
  const put = (r, v, o) => { col(r.c)[r.id] = o?.merge ? { ...col(r.c)[r.id], ...v } : v; };
  const q = (c, f = []) => ({ doc: id => ref(c, id), where: (...w) => q(c, [...f, w]), get: async () => ({ docs: Object.entries(col(c)).filter(([, d]) => f.every(w => ok(d, w))).map(([id, d]) => ({ id, data: () => structuredClone(d) })) }) });
  const fs = { D, commits: 0, collection: c => q(c), batch: () => { const ops = []; return { set: (r, v, o) => ops.push(() => put(r, v, o)), update: (r, v) => ops.push(() => { if (!(r.id in col(r.c))) throw new Error('مفيش ' + r.id); put(r, v, { merge: true }); }), commit: async () => { fs.commits++; ops.forEach(f => f()); } }; },
    runTransaction: async f => f({ get: r => r.get(), set: put }) };
  return fs;
}
const run = async (fn, data, ...a) => { const fs = fakeFs(data), r = await fn(salesStore(fs), team, ...a, now); return [fs.D, r]; };

test('السلات: الجديدة لموظف السلات، الصغيرة مابتوصلش، والقديمة بتتقفل', async () => {
  const [D, r] = await run(applyCarts, { customers: { 9661: { rep: A, lc: '2027-01-08', st: 'talked' } }, contacts: { x: { p: '9662', st: 'nowa' } },
    carts: { old: { outcome: 'open', st: 'new', total: 300, rep: A, created: '2027-01-05T00:00:00Z' }, talked: { outcome: 'open', st: 'talked', total: 300, rep: A, created: '2027-01-05T00:00:00Z' }, bought: { outcome: 'open', st: 'talked', total: 200, rep: A, created: '2027-01-09T00:00:00Z' } } },
  { carts: [{ id: 'k1', p: '9661', total: 250, created: '2027-01-10T08:00:00Z', items: [{ n: 'عود', q: 1 }] }, { id: 'k2', p: '9662', total: 150, created: '2027-01-10T08:00:00Z' }, { id: 'k3', p: '9663', total: 40, created: '2027-01-10T08:00:00Z' }], won: { bought: 555555 } });
  assert.deepEqual(r, { added: 2, won: 1, lost: 1, small: 1 });
  assert.equal(D.carts.k1.rep, A); assert.equal(D.carts.k1.recent.lc, '2027-01-08'); assert.equal(D.customers[9661].cartAt, today); assert.equal(D.customers[9661].rep, A);
  assert.equal(D.carts.k2.st, 'nowa'); assert.ok(!D.carts.k3);
  assert.equal(D.carts.old.lostWhy, 'expired'); assert.equal(D.carts.talked.outcome, 'open'); assert.equal(D.carts.bought.wonOrder, '555555');
});
test('السلة الموجودة: بتتحدّث من غير ما حالة الموظف تتمسح', async () => {
  const [D, r] = await run(applyCarts, { carts: { k1: { outcome: 'open', st: 'talked', ln: 'مهتم', rep: A, total: 200, created: '2027-01-09T08:00:00Z' } } }, { carts: [{ id: 'k1', total: 220, created: '2027-01-09T08:00:00Z' }] });
  assert.equal(r.added, 0); assert.deepEqual([D.carts.k1.total, D.carts.k1.st, D.carts.k1.ln], [220, 'talked', 'مهتم']);
});

const order = { ref: '123456', p: '9661', n: 'سعد', date: today, at: '2027-01-10T08:00:00Z', total: 300, items: ['دهن عود'], delivered: false };
test('الطلب: رقم كتبه الموظف بيتأكد لو كلّم العميل قبله، وإلا السبب', async () => {
  const talk = when => ({ contacts: { c1: { p: '9661', rep: A, st: 'sold', order: '123456', when } } });
  let [D, r] = await run(applyOrders, talk('2027-01-09T08:00:00Z'), [order]);
  assert.equal(r.ordersVerified, 1); assert.deepEqual([D.contacts.c1.verified, D.contacts.c1.value], [true, 300]);
  [D] = await run(applyOrders, talk('2027-01-10T10:00:00Z'), [order]); assert.equal(D.contacts.c1.check, 'before_contact');
  [D] = await run(applyOrders, talk('2027-01-02T10:00:00Z'), [order]); assert.equal(D.contacts.c1.check, 'too_late');
});
test('الطلب: متابعة مفتوحة وسلة اتكلم صاحبها بيتحسبوا للموظف، والسلة من غير تواصل اشترت لوحدها', async () => {
  const base = { contacts: { c1: { p: '9661', rep: A, st: 'talked', when: '2027-01-09T08:00:00Z' } }, leads: { l1: { p: '9661', rep: A, status: 'open', from: '2027-01-09', until: '2027-01-12' } }, carts: { k1: { p: '9661', rep: A, st: 'talked', created: '2027-01-09T07:00:00Z', outcome: 'open' } } };
  let [D, r] = await run(applyOrders, base, [order]);
  assert.equal(r.leadsWon, 1); assert.equal(D.leads.l1.order, '123456'); assert.deepEqual([D.carts.k1.wonCheck, D.carts.k1.wonBy], ['rep', A]);
  [D] = await run(applyOrders, { carts: { k1: { p: '9661', rep: A, st: 'new', created: '2027-01-09T07:00:00Z', outcome: 'open' } } }, [order]);
  assert.equal(D.carts.k1.wonCheck, 'self'); assert.ok(!('wonBy' in D.carts.k1));
});
test('العميل: الطلب نفسه مابيتعدّش مرتين، وطلبين جداد لنفس العميل بيتجمعوا', async () => {
  const [D, r] = await run(applyOrders, {}, [order, order, { ...order, ref: '123457', total: 100 }]);
  assert.deepEqual([r.created, r.updated, D.customers[9661].o, D.customers[9661].s, D.customers[9661].rep, D.customers[9661].next], [1, 1, 2, 400, A, '2027-02-24']);
});
test('الرضا: الطلب المتسلّم لموظف الرضا تاني يوم، ومرة واحدة', async () => {
  const d = { ...order, delivered: true, deliveredAt: '2027-01-10T08:00:00Z' };
  const [D, r] = await run(applyOrders, {}, [d, d]);
  assert.equal(r.followups, 1); assert.deepEqual([D.followups.o123456.rep, D.followups.o123456.due, D.followups.o123456.status], [B, '2027-01-11', 'open']);
  const [N] = await run(applyOrders, { contacts: { x: { p: '9661', st: 'nowa' } } }, [d]); assert.equal(N.followups.o123456.status, 'call');
  const [W] = await run(applyOrders, { followups: { r123456: { rep: A, status: 'wait', value: 1 } } }, [d]); assert.equal(W.followups.r123456.status, 'open'); assert.ok(!W.followups.o123456);
  assert.equal(satDue({ completedAt: '2027-01-05T08:00:00Z' }, today), '2027-01-15');
});

test('العميل: طلبين قريبين مابيزيدوش مع كل سحب، حتى لو الأحدث جه الأول', async () => {
  const list = [{ ...order, ref: '222', at: '2027-01-10T08:00:00Z' }, { ...order, ref: '111', date: '2027-01-09', at: '2027-01-09T08:00:00Z' }];
  const fs = fakeFs({});
  for (let i = 0; i < 3; i++) await applyOrders(salesStore(fs), team, list, now);
  assert.deepEqual([fs.D.customers[9661].o, fs.D.customers[9661].s, fs.D.customers[9661].lastOrder, fs.D.customers[9661].ls], [2, 600, '222', today]);
  await applyOrders(salesStore(fs), team, [...list, { ...order, ref: '333', at: '2027-01-10T08:30:00Z' }], now); // طلب جديد في نفس اليوم
  assert.equal(fs.D.customers[9661].o, 3);
});
test('الرضا: الطلب اللي اتحسب قبل ما يتسلّم بتتفتح مكالمته لما يتسلّم، والقديم لأ', async () => {
  const fs = fakeFs({ followups: { r444: { rep: A, status: 'wait', order: '444' } } });
  const at = (ref, p, delivered) => ({ ...order, ref, p, ...delivered });
  const go = d => applyOrders(salesStore(fs), team, [at('123', '9661', d('2027-01-09T10:00:00Z')), at('444', '9662', d('2027-01-09T10:00:00Z')), at('555', '9663', d('2026-12-20T10:00:00Z'))], now);
  assert.equal((await go(() => ({}))).followups, 0);
  assert.equal((await go(deliveredAt => ({ delivered: true, deliveredAt }))).followups, 2);
  assert.equal(fs.D.followups.o123.status, 'open'); assert.equal(fs.D.followups.r444.status, 'open'); assert.ok(!fs.D.followups.o555);
  assert.equal((await go(deliveredAt => ({ delivered: true, deliveredAt }))).followups, 0);
  assert.equal(fs.D.customers[9661].o, 1);
});
test('المواعيد والقفل: كامل مرة بعد 8 الصبح، سلات كل ساعتين، ومفيش سحبين مع بعض', async () => {
  assert.equal(syncDue({ fullDay: '2027-01-09' }, now), 'full');
  assert.equal(syncDue({ fullDay: today, carts: '2027-01-10T08:00:00Z' }, now), null);
  assert.equal(syncDue({ fullDay: today, carts: '2027-01-10T06:30:00Z' }, now), 'carts');
  const locked = fakeFs({ config: { team, sync: { autoLock: '2027-01-10T08:55:00Z' } } });
  assert.equal(await runSync(locked, async () => assert.fail('المفروض مايسحبش'), { now }), null);
});
test('التجربة من غير كتابة مابتغيّرش أي حاجة، والتشغيل بيسجّل ويفك القفل', async () => {
  const pull = async () => ({ carts: [{ id: 'k1', p: '9661', total: 250, created: '2027-01-10T08:00:00Z' }], won: {}, orders: [order] });
  const dry = fakeFs({ config: { team, sync: {} } }), before = JSON.stringify(dry.D), r = await runSync(dry, pull, { dry: true, now });
  assert.deepEqual([r.carts.added, r.orders.created, dry.commits], [1, 1, 0]); assert.deepEqual(JSON.parse(before).config, dry.D.config); assert.ok(!Object.keys(dry.D.carts || {}).length);
  const on = fakeFs({ config: { team, sync: {} } }); await runSync(on, pull, { now });
  assert.deepEqual([on.D.config.sync.autoLock, on.D.config.sync.fullDay, on.D.carts.k1.rep], ['', today, A]);
  const bad = fakeFs({ config: { team, sync: {} } }); await assert.rejects(runSync(bad, async () => { throw new Error('سلة وقفت'); }, { now }));
  assert.deepEqual([bad.D.config.sync.autoLock, bad.D.config.sync.lastAutoErr.msg], ['', 'سلة وقفت']);
});
test('مكتبة الآراء: المختار اللي مااترفعش بس، بصورته وفويسه', async () => {
  const C = [{ id: 'a', st: 'sat', rating: 5, n: 'سعد', hasAudio: true, day: today }, { id: 'b', st: 'sat', rating: 2 }, { id: 'c', st: 'sat', rating: 5, driveAt: 'x' }];
  const P = { a: { proof: 'data:image/jpeg;base64,AA' }, a_a: { proof: 'data:audio/mpeg;base64,BB' } };
  const L = await libraryItems({ list: async () => C, one: async (_c, id) => P[id] || null });
  assert.deepEqual(L.map(x => [x.id, x.files.map(f => f.kind + f.ext)]), [['a', ['screenshotjpg', 'voicemp3']]]);
});
test('ترتيب الرسايل: الأعلى بيعًا الأول، واللي أقل من 10 مرات برّه، ومايتكتبش غير لو اتغيّر', async () => {
  const many = (tpl, n, sold) => Array.from({ length: n }, (_, i) => ({ tpl, st: i < sold ? 'sold' : 'talked' }));
  let C = [...many('أ', 10, 1), ...many('ب', 20, 6), ...many('ج', 9, 9), { st: 'sold' }], asked, writes = [];
  const T = { tplRank: ['أ', 'ب'] }, R = { list: async (_c, w) => { asked = w; return C; }, one: async () => T };
  const fs = { collection: c => ({ doc: id => ({ update: async v => { writes.push([c, id, v]); Object.assign(T, v); } }) }) };
  assert.deepEqual(await updateTplRank(fs, R, today), ['ب', 'أ']); assert.deepEqual(asked, ['day', '>=', '2027-01-01']);
  assert.equal(await updateTplRank(fs, R, today), null);
  C = many('أ', 10, 5); assert.equal(await updateTplRank(fs, R, today), null);
  assert.deepEqual(writes, [['config', 'team', { tplRank: ['ب', 'أ'] }]]);
});
