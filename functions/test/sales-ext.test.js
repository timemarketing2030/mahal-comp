import test from 'node:test';
import assert from 'node:assert/strict';
import * as X from '../../src/modules/sales/ext-model.js';
import { leadStats } from '../../src/modules/sales/manage-model.js';
import { leadBoard } from '../../src/modules/sales/rep-model.js';
import { extNotice, adminRows } from '../src/sales-db.js';
import { applyOrders } from '../src/sales-write.js';

const A = 'a@x.test', B = 'b@x.test', O = '309500682';
const ask = (o = {}) => ({ id: X.reqId(O, A), ...X.newRequest({ order: O, em: A, name: 'موظف أ', how: 'واتساب', note: ' كلّمني ', found: { found: true, customerName: 'هيا', order: { total: 307.05, date: '2026-12-29 14:46:15' } }, now: '2026-12-31T10:00:00Z' }), ...o });

test('طلب شراء خارجي: مابيتحسبش بيعة ولا متابعة قبل موافقة المدير', () => {
  const r = ask();
  assert.deepEqual([r.rep, r.status, r.value, r.orderDate, r.n, r.note, r.checked], [A, 'asked', 307, '2026-12-29', 'هيا', 'كلّمني', true]);
  assert.equal(r.order, undefined); assert.equal(r.p, undefined); // المزامنة بتدوّر بـ order وp
  const s = leadStats([r]); assert.deepEqual([s.open, s.need, s.won], [0, 0, 0]);
  const b = leadBoard([r]); assert.deepEqual([b.open.length, b.need.length, b.won.length], [0, 0, 0]);
  assert.deepEqual(adminRows([r]), []);
});

test('طلب شراء خارجي: التكرار ومين صاحب الطلب دلوقتي', () => {
  assert.match(X.askBlock(O, A, { leads: [ask()] }), /قبل كده/);
  assert.equal(X.askBlock(O, A, { leads: [ask({ status: 'declined' })] }), null); // اترفض: ينفع يطلب تاني
  assert.match(X.askBlock(O, A, { leads: [], contacts: [{ rep: A, order: O, st: 'sold', verified: true }] }), /باسمك/);
  assert.equal(X.askBlock(O, A, { leads: [], contacts: [{ rep: A, order: O, st: 'sold', verified: false }] }), null);
  const own = X.ownersOf(O, { leads: [{ id: 'adm_' + O, order: O, src: 'admin', status: 'pending', rep: B }, { id: 'm', order: O, status: 'moved', rep: B }], contacts: [], carts: [{ id: 'k', wonOrder: O, wonCheck: 'rep', wonBy: B, rep: A }, { id: 's', wonOrder: O, wonCheck: 'self', rep: B }] });
  assert.deepEqual(own.map(x => [x.col, x.id, x.rep]), [['leads', 'adm_' + O, B], ['carts', 'k', B]]);
});

test('طلب شراء خارجي: الحالة اللي بتظهر للموظف', () => {
  const st = (r, l) => X.reqState(ask(r), l)[1], adm = o => [{ id: 'adm_' + O, ...o }];
  assert.match(st({}), /مستني/); assert.match(st({ status: 'declined' }), /اترفض/);
  assert.match(st({ status: 'approved' }, adm({ status: 'pending' })), /سحب المتجر/);
  assert.match(st({ status: 'approved' }, adm({ status: 'won', verified: true })), /اتحسب/);
  assert.match(st({ status: 'approved', same: true }, []), /اتحسب/);
  assert.match(st({ status: 'approved' }, []), /اتشال/); // المدير لغى التسجيل بعد الموافقة
});

test('طلب شراء خارجي: بعد الموافقة المزامنة بتحسبه لصاحبه، وطلب الإضافة مابيتلمسش', async () => {
  const db = { leads: { [X.reqId(O, A)]: ask({ status: 'approved' }), ['adm_' + O]: { order: O, rep: A, repName: 'موظف أ', src: 'admin', status: 'pending', check: 'pending' } } };
  const c = n => (db[n] ||= {}), before = JSON.stringify(db.leads[X.reqId(O, A)]);
  const S = { one: async (n, id) => c(n)[id] ? { id, ...c(n)[id] } : null, where: async (n, ...w) => Object.entries(c(n)).map(([id, d]) => ({ id, ...d })).filter(d => w.every(([k, op, v]) => op === 'in' ? v.includes(d[k]) : d[k] === v)),
    set: (n, id, d, m) => { c(n)[id] = m ? { ...c(n)[id], ...d } : d; }, update: (n, id, d) => { Object.assign(c(n)[id], d); }, commit: async () => {}, drop() {} };
  const out = await applyOrders(S, { reps: { [A]: 'موظف أ', [B]: 'موظف ب' } }, [{ ref: O, p: '966500000001', n: 'هيا', total: 307.05, date: '2026-12-29', at: '2026-12-29T14:46:15+03:00', items: ['عطر'], delivered: true, deliveredAt: '2026-12-31T10:00:00+03:00' }], Date.parse('2027-01-01T06:00:00Z'));
  assert.equal(out.failed, 0);
  assert.deepEqual([db.leads['adm_' + O].status, db.leads['adm_' + O].value], ['won', 307]);
  assert.equal(db.followups['o' + O].rep, A);
  assert.equal(JSON.stringify(db.leads[X.reqId(O, A)]), before);
});

test('طلب شراء خارجي: الإشعار لصاحب الطلب والمدير بس', () => {
  const me = { email: A, role: 'agent' }, boss = { email: 'm@x.test', role: 'manager' };
  assert.match(extNotice('extAsk', ask(), me).title, /موظف أ/);
  assert.equal(extNotice('extAsk', ask(), { ...me, email: B }), null);
  assert.equal(extNotice('extDone', ask({ status: 'approved' }), me), null);
  assert.equal(extNotice('extDone', ask(), boss), null);
  assert.equal(extNotice('extDone', ask({ status: 'approved' }), boss).to, A);
  assert.match(extNotice('extDone', ask({ status: 'declined', reply: 'مش بتاعك' }), boss).body, /مش بتاعك/);
  assert.equal(extNotice('extAsk', { ...ask(), src: 'admin' }, me), null);
});
