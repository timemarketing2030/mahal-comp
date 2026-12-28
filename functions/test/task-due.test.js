import test from 'node:test';
import assert from 'node:assert/strict';
import { dueRules, dueRulesError, workDay, defaultDue, askDue, moveDue, reworkDue, canAskDue, canSetDue, fillDue, dueView, fixedDue } from '../src/task-due.js';
import { prepareTasks, taskFollowups } from '../src/assistant.js';

// 2026-12-28 = الاتنين، و2027-01-01 = الجمعة
const MON = '2026-12-28', THU = '2026-12-31', R = dueRules();

test('القواعد: البراند فوق العامة فوق الافتراضي، والغلط بيتساب', () => {
  assert.deepEqual(R, { high: 1, normal: 3, low: 7, off: 5, remind: 1 });
  assert.equal(dueRules({ normal: 5 }, { normal: 2 }).normal, 2);
  assert.equal(dueRules({ normal: 5 }, { normal: 'x' }).normal, 5);
  assert.equal(dueRules({ off: -1 }, null).off, -1);
  assert.equal(dueRulesError(R), null);
  assert.ok(dueRulesError({ ...R, high: 9 })); assert.ok(dueRulesError({ ...R, low: NaN }));
});

test('الميعاد التلقائي بأيام شغل: الجمعة مابتتحسبش', () => {
  assert.equal(defaultDue(R, 'high', MON), '2026-12-29');
  assert.equal(defaultDue(R, 'normal', MON), THU);
  assert.equal(defaultDue(R, 'high', THU), '2027-01-02');
  assert.equal(defaultDue(R, 'low', MON), '2027-01-05');
  assert.equal(workDay('2027-01-01', 0, 5), '2027-01-02');
  assert.equal(workDay('2027-01-01', 0, -1), '2027-01-01');
});

test('مهمة من غير ميعاد بتاخد ميعادها، واللي متحدد بيفضل', () => {
  const me = { email: 'o@x', isOwner: true }, w = { email: 'w@x', brands: { a: { modules: { sales: 'agent' } } } }, B = [{ id: 'a', name: 'أ', taskRules: { ...R, high: 2, normal: 4 } }];
  const mk = (t, o) => prepareTasks(me, [me, w], B, { tasks: [{ assignee: 'w@x', title: 'x', brandId: 'a', ...t }] }, { today: MON, ...o })[0];
  assert.deepEqual([mk({ priority: 'high' }).due, mk({ priority: 'high' }).dueAuto], ['2026-12-30', true]);
  const own = mk({ due: '2027-02-01' }); assert.equal(own.due, '2027-02-01'); assert.ok(!('dueAuto' in own));
});

test('طلب وقت: صاحبها بس، بسبب، وبعد الميعاد الحالي', () => {
  const t = { assignee: 'w@x', by: 'b@x', due: '2026-12-30' }, ask = x => askDue(t, 'w@x', { due: THU, why: 'مستني الصور', ...x }, MON);
  assert.equal(ask().dueAsk.due, THU);
  assert.throws(() => ask({ why: ' ' }), /ليه/); assert.throws(() => ask({ due: '2026-12-30' }), /بعد الميعاد/); assert.throws(() => ask({ due: '2026-02-31' }), /بعد النهارده/);
  assert.throws(() => askDue(t, 'z@x', { due: THU, why: 'x' }, MON));
  assert.ok(!canAskDue({ ...t, ref: { kind: 'plan' } }, 'w@x')); assert.ok(!canAskDue({ ...t, by: 'w@x' }, 'w@x')); assert.ok(!canAskDue({ ...t, done: true }, 'w@x'));
});

test('مين يغيّر الميعاد: اللي نزّلها وقائد الفريق، مش صاحبها حتى لو قائد', () => {
  const t = { assignee: 'w@x', by: 'b@x' };
  assert.ok(canSetDue(t, 'b@x')); assert.ok(canSetDue(t, 'm@x', { leads: true })); assert.ok(!canSetDue(t, 'm@x'));
  assert.ok(!canSetDue(t, 'w@x', { leads: true })); assert.ok(canSetDue(t, 'w@x', { boss: true })); assert.ok(!canSetDue(undefined, 'b@x', { boss: true }));
  assert.ok(!canSetDue({ ...t, ref: { kind: 'handoff' } }, 'b@x'));
  assert.ok(fixedDue(dueView({ ref: { kind: 'plan' } })));
});

test('تأجيل: الأصلي محفوظ والعدد بيزيد، والتقديم مش تأجيل', () => {
  const a = moveDue({ due: '2026-12-29', overdueNotified: true, escalatedAt: 1, dueAsk: {} }, THU, MON);
  assert.deepEqual([a.dueMoves, a.firstDue, a.dueAsk, a.overdueNotified, a.escalatedAt], [1, '2026-12-29', null, false, null]);
  const b = moveDue({ due: THU, dueMoves: 1, firstDue: '2026-12-29' }, '2027-01-03', MON); assert.deepEqual([b.dueMoves, b.firstDue], [2, '2026-12-29']);
  assert.ok(!('dueMoves' in moveDue({ due: THU }, '2026-12-29', MON)));
  assert.throws(() => moveDue({}, '2026-12-27', MON), /فات/);
});

test('رجوع للتعديل بعد الميعاد بياخد يوم جديد، وقبله لأ', () => {
  assert.equal(reworkDue({ due: '2026-12-20' }, R, MON).due, '2026-12-29');
  assert.deepEqual(reworkDue({ due: THU }, R, MON), {});
  assert.deepEqual(reworkDue({ due: '2026-12-20', ref: { kind: 'plan' } }, R, MON), {});
});

test('المفتوحة من غير ميعاد بتتملي من النهارده، والتذكير قبل الميعاد', () => {
  const l = fillDue([{ id: '1', assignee: 'a', title: 'أ' }, { id: '2', assignee: 'a', due: THU }, { id: '3', assignee: 'a', done: true }, { id: '4', assignee: 'a', priority: 'high' }], () => R, MON);
  assert.deepEqual(l.map(x => [x.id, x.due]), [['1', THU], ['4', '2026-12-29']]);
  const ts = [{ id: '1', assignee: 'a', title: 'أ', due: '2026-12-29' }, { id: '2', assignee: 'a', title: 'ب', due: THU }];
  assert.deepEqual(taskFollowups(ts, MON, () => 1).notes.map(n => n.id), ['1']);
  assert.match(taskFollowups(ts, MON, () => 1).notes[0].title, /بكرة/);
  assert.equal(taskFollowups(ts, MON).notes.length, 0);
});
