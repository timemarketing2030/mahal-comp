import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/modules/sales/rep-model.js';

const today = '2027-01-10', now = Date.parse('2027-01-10T12:00:00+03:00'), ago = hrs => new Date(now - hrs * 36e5).toISOString();
const team = { cartSla: 2, shiftEnd: '17:00' };

test('شغلي: السلة الأحدث تسبق الأكبر القديمة', () => {
  const L = [{ id: 'old', total: 400, created: ago(100) }, { id: 'fresh', total: 200, created: ago(2) }, { id: 'mid', total: 300, created: ago(30) }];
  assert.deepEqual(P.byPriority(L, now).map(k => k.id), ['mid', 'fresh', 'old']); // 345 و320 و200
});

test('شغلي: مواعيد السلة (لازم يتكلم، متأخر، معاد المتابعة، اتكلم في المعاد)', () => {
  const line = k => P.cartLines({ outcome: 'open', ...k }, team, today, now);
  assert.match(line({ created: ago(0.5) })[0][1], /لازم يتكلم خلال 2 ساعة/);
  assert.equal(line({ created: ago(1.5) })[0][0], 'warn');
  assert.deepEqual(line({ created: ago(5) })[0], ['bad', '⏰ متأخر 3 ساعة — كان لازم يتكلم خلال 2 ساعة من ترك السلة']);
  const f = line({ created: ago(50), st: 'talked', next: '2027-01-08', firstContact: ago(49) });
  assert.match(f[0][1], /متأخر 2 يوم/); assert.deepEqual(f[1], ['note', 'اتكلم بعد 60 دقيقة من ترك السلة — في المعاد ✓'].map(x => x.replace('60 دقيقة', '1 ساعة')));
  assert.equal(line({ created: ago(50), st: 'talked', next: today, firstContact: ago(10) })[1][0], 'note late');
  assert.equal(P.cartLate({ outcome: 'open', created: ago(3) }, team, today, now), true);
  assert.equal(P.cartLate({ outcome: 'won', created: ago(3) }, team, today, now), false);
  assert.equal(P.cartTodo({ outcome: 'open', st: 'talked', next: '2027-01-11' }, today), false);
});

test('شغلي: كود الخصم من سلة، وبعد ما يخلص مايتنسخش', () => {
  const c = P.couponInfo({ code: 'AB1', pct: 10, ship: true, min: 1500, exp: '2027-01-11 12:00:00' }, now);
  assert.equal(c.live, true); assert.equal(c.what, 'خصم 10% + شحن مجاني للطلب فوق 1,500 ر.س'); assert.match(c.note, /فاضل 1 يوم/);
  assert.equal(P.couponInfo({ code: 'AB1', exp: '2027-01-09 12:00:00' }, now).live, false);
  assert.equal(P.couponInfo({}), null);
});

test('متابعاتي: الأقسام والأرقام والبحث، واللي عدّت مدته بيتحسب ما اشتراش', () => {
  const L = [{ id: 'a', n: 'سارة', p: '966500000001', status: 'open', until: today, lastSt: 'interested', lastAt: today + 'T08:00:00Z' }, { id: 'b', n: 'نورة', p: '966500000002', status: 'open', until: '2027-01-12' },
    { id: 'c', status: 'open', until: '2027-01-08' }, { id: 'd', status: 'won', wonAt: '2027-01-05T10:00:00Z', value: 250 }, { id: 'e', status: 'won', wonAt: '2026-11-01T10:00:00Z', value: 900 }, { id: 'f', status: 'needproof' }];
  const B = P.leadBoard(L, today), ids = k => B.lists[k].map(l => l.id);
  assert.deepEqual([ids('all'), ids('need'), ids('last'), ids('interested'), ids('talked'), ids('today')], [['a', 'b'], ['f'], ['a'], ['a'], ['b'], ['a']]);
  assert.deepEqual([B.won.length, B.revenue, B.conv], [1, 250, 50]);
  assert.deepEqual(P.leadExpired(L, today).map(l => l.id), ['c']);
  assert.deepEqual(P.findLeads(L.slice(0, 2), '٠٠').length, 0); assert.deepEqual(P.findLeads(L.slice(0, 2), '0002').map(l => l.id), ['b']); assert.deepEqual(P.findLeads(L.slice(0, 2), 'سار').map(l => l.id), ['a']);
});

test('تقريري والبيعات: التعديل خلال 3 أيام، وحالة تأكيد الطلب، والردود المحوّلة', () => {
  assert.equal(P.canRedo({ st: 'noanswer', day: '2027-01-07' }, today), true); assert.equal(P.canRedo({ st: 'noanswer', day: '2027-01-06' }, today), false); assert.equal(P.canRedo({ st: 'sold', day: today }, today), false);
  assert.equal(P.checkState({ verified: true })[0], 'ok'); assert.equal(P.checkState({ check: 'claimed', verified: true })[0], 'due');
  assert.equal(P.checkState({ wonAt: ago(100) }, now)[0], 'due'); assert.equal(P.checkState({ wonAt: ago(5) }, now)[0], '');
  assert.deepEqual(P.repliesByRep([{ to: 'a', status: 'open' }, { to: 'a', status: 'done' }, { to: 'b', status: 'open' }], [['a', 'أ']]), [{ e: 'a', n: 'أ', all: 2, open: 1, done: 1 }]);
  assert.equal(P.normP('٠٥٠ ١٢٣ ٤٥٦٧'), '966501234567'); assert.equal(P.initials(' سارة أحمد علي'), 'سأ');
});

test('شغلي: العميل اللي اتنقل لزميل أو اتمسح مابيتحدّثش كارته من تقرير الموظف القديم', () => {
  assert.equal(P.ownedBy({ rep: 'a@x' }, 'a@x'), true);
  assert.equal(P.ownedBy({ rep: 'b@x' }, 'a@x'), false);
  assert.equal(P.ownedBy(null, 'a@x'), false);
});
