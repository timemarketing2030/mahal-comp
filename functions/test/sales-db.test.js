import test from 'node:test';
import assert from 'node:assert/strict';
import { adminRows, attrRows, cleanAttr, recordAttr, dayNumbers, weekNumbers, readNumbers, readError, salesReader, dStr } from '../src/sales-db.js';
import { cleanReport, formatReport } from '../src/sales-reports.js';
import { hashPhone } from '../src/normalize/order.js';
import * as M from '../../src/modules/sales/manage-model.js';

const A = 'a@x.test', B = 'b@x.test', team = { reps: { [A]: 'موظف أ', [B]: 'موظف ب' } }, today = '2027-01-10';

const contacts = [
  { rep: A, day: today, st: 'sold', verified: true, order: '111111', value: 200, cart: 'k1' },
  { rep: A, day: today, st: 'sold', order: '222222', value: 50 },
  { rep: A, day: '2027-01-05', st: 'talked', followup: 'f1' },
  { rep: A, day: '2027-01-01', st: 'sold', verified: true, order: '999999', value: 900 },
  { rep: B, day: today, st: 'nowa', lead: 'l1' }];
const cartsWon = [
  { rep: A, outcome: 'won', wonCheck: 'rep', wonBy: A, wonOrder: '111111', wonValue: 200, wonAt: today + 'T08:00:00Z' },
  { rep: B, outcome: 'won', wonCheck: 'rep', wonBy: B, wonOrder: '333333', wonValue: 120, wonAt: today + 'T08:00:00Z' },
  { rep: B, outcome: 'won', wonCheck: 'self', wonOrder: '444444', wonValue: 80, wonAt: '2027-01-08T08:00:00Z' }];
const leads = [
  { rep: B, status: 'won', order: '555555', value: 300, wonAt: today + 'T09:00:00Z' }, { rep: B, status: 'open' }, { rep: A, status: 'needproof' }];
const fusDone = [{ rep: B, status: 'done', rating: 2, complaint: true, doneAt: today + 'T07:00:00Z' }, { rep: B, status: 'done', rating: 5, doneAt: today + 'T07:00:00Z' }];

test('قراية بس: القارئ مابيطلّعش غير list و one', () => assert.deepEqual(Object.keys(salesReader()).sort(), ['list', 'one']));

test('نسب البيع: الطلب من الحقل أو من رقم المستند، والغلط بيتشال', () => {
  const rows = attrRows([{ id: 'r123456', rep: A, p: '966500000001', orderAt: '2027-01-02' }, { id: 'r777777', order: 777777, rep: A, soldBy: B }, { id: 'r888888' }]);
  assert.deepEqual(rows.map(r => [r.order, r.by]), [['123456', A], ['777777', B]]);
  assert.deepEqual(cleanAttr([{ order: '12', by: A }, { order: '123456', by: 'مش إيميل' }, null]), []);
});

function fakeDb(data) {
  const writes = [];
  const q = (path, f = []) => ({ where: (k, _o, v) => q(path, [...f, [k, v]]), doc: id => ({ path: path + '/' + id }),
    get: async () => ({ docs: Object.entries(data[path] || {}).filter(([, d]) => f.every(([k, v]) => d[k] === v)).map(([id, d]) => ({ id, data: () => d })) }) });
  return { writes, collection: p => q(p), batch: () => { const b = []; return { set: (r, v) => b.push([r.path, v]), commit: async () => { writes.push(...b); } }; } };
}
test('التسجيل في الحسابات: اللي اتغيّر بس، والرقم بيتخزن بصمة', async () => {
  const phone = '966500000001', col = 'W/brands/x/m/accounting/attrib';
  const db = fakeDb({ 'W/members': { [A]: { name: 'أ' } }, [col]: { o_123456: { by: A, name: 'أ', via: 'sold', orderAt: null, phoneHash: await hashPhone(phone), at: 1 } },
    'W/events': { e1: { type: 'salla_coupon', brandId: 'x', by: A, text: 'عمل كوبون AB-10 (10%) من التطبيق' } } });
  const r = await recordAttr(db, 'W', 'x', [{ order: '123456', by: A, phone }, { order: '654321', by: A, phone }]);
  assert.deepEqual(r, { orders: 2, coupons: 1, changed: 2 });
  assert.deepEqual(db.writes.map(w => w[0]).sort(), [col + '/c_AB-10', col + '/o_654321']);
  assert.ok(!JSON.stringify(db.writes).includes(phone));
});

test('أرقام اليوم', () => {
  const r = dayNumbers({ team, contacts: contacts.filter(c => c.day === today), sends: [{ rep: A, logged: true }, { rep: A }], leads, cartsWon, plans: [{ rep: A, byRep: true, ids: ['1', '2'], done: ['1'] }] }, today);
  const [a, b] = r.reps;
  assert.deepEqual([a.plan, a.contacts, a.carts, a.opened, a.noReport, a.sold, a.soldValue, a.cartsWon, a.needProof], ['1/2', 2, 1, 2, 1, 2, 250, 1, 1]);
  assert.deepEqual([b.plan, b.contacts, b.leadsWon, b.openLeads, b.cartsWon], ['ما فتحش', 1, 1, 1, 1]);
  assert.deepEqual([r.cartsWonToday, r.cartsWonByReps, r.cartsWonAlone], [2, 2, 0]);
  assert.match(formatReport(cleanReport('day', r)).body, /موظف أ: خطة 1\/2/);
});

test('أرقام الأسبوع زي شاشة «الأسبوع والشهر» بالظبط', () => {
  const leadsWon = leads.filter(l => l.status === 'won'), r = weekNumbers({ team, contacts, cartsWon, leadsWon, fusDone }, today);
  const m = M.weekReport({ reps: Object.entries(team.reps), contacts, cartsWon, leadsWon, fusDone, days: 7, today });
  const K = ['name', 'activeDays', 'contacts', 'orders', 'salesValue', 'satRated', 'satAvg', 'complaints'], pick = o => K.map(k => o[k]);
  assert.deepEqual(r.reps.map(pick), m.reps.map(pick));
  assert.deepEqual([r.from, r.cartsWon, r.cartsWonByReps, r.cartsWonByRepsValue, r.cartsWonAlone, r.cartsWonAloneValue], [m.from, m.cartsWon, m.cartsByReps, m.cartsByRepsValue, m.cartsAlone, m.cartsAloneValue]);
  assert.deepEqual(r.reps.map(x => [x.orders, x.salesValue]), [[1, 200], [2, 420]]);
});

test('القراية بتطلب فترة التقرير بس، واليوم بتوقيت الرياض', async () => {
  const asked = [], R = { one: async () => team, list: async (c, ...w) => { asked.push([c, ...w.flat()].join(' ')); return []; } };
  assert.equal((await readNumbers(R, 'day', Date.parse('2027-01-09T21:30:00Z'))).date, today);
  assert.ok(asked.includes('contacts day == ' + today));
  asked.length = 0; await readNumbers(R, 'week', Date.parse(today + 'T15:00:00Z'));
  assert.ok(asked.includes('contacts day >= 2027-01-04'));
  assert.equal(dStr('2027-01-09T22:00:00Z'), today);
});

test('رسالة الصلاحية الناقصة مفهومة', () => assert.match(readError({ code: 7, message: '7 PERMISSION_DENIED' }), /مالوش صلاحية/));

test('طلب سجّلته الإدارة لموظف بيدخل نسب البيع بعد ما يتأكد بس', () => {
  assert.deepEqual(adminRows([{ order: '308', rep: 'a@x.com', status: 'won', verified: true, orderDate: '2026-12-27', p: '9665' }, { order: '309', rep: 'a@x.com', status: 'pending' }, { order: '310', rep: 'a@x.com', status: 'moved', verified: false }]),
    [{ order: '308', by: 'a@x.com', at: '2026-12-27', phone: '9665' }]);
});
