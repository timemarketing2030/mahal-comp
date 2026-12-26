import test from 'node:test';
import assert from 'node:assert/strict';
import { taskStage, gotPatch, stageTimes } from '../src/task-stage.js';
import { applyShare } from '../src/shared-todo.js';
import { todoLine } from '../src/chat.js';

const T = h => `2026-12-26T${h}:00:00.000Z`, key = t => taskStage(t).key;
test('المهمة بتمشي: لسه ماشافهاش ← شافها ← استلمها ← شغال ← خلصت ← اتعتمدت', () => {
  const t = { at: T('08'), steps: [{ id: 's1', text: 'تغليف' }, { id: 's2', text: 'نقل' }] };
  assert.equal(key(t), 'new'); assert.equal(taskStage(t).since, Date.parse(T('08')));
  Object.assign(t, gotPatch(t, T('09'), true)); assert.equal(key(t), 'viewed'); assert.equal(t.seenAt, undefined);
  Object.assign(t, gotPatch(t, T('10'))); assert.equal(key(t), 'got'); assert.equal(t.viewedAt, T('09')); assert.equal(gotPatch(t, T('11')), null);
  t.steps[0].done = t.stepAt = T('11');
  const s = taskStage(t); assert.deepEqual([s.key, s.at, s.since], ['doing', 'نقل', Date.parse(T('11'))]); assert.match(s.label, /1 من 2/);
  Object.assign(t, { done: true, doneAt: T('12') }); assert.equal(key(t), 'done');
  t.approvedAt = T('13'); assert.equal(key(t), 'approved'); assert.equal(key({ ...t, cancelled: true }), 'cancelled');
});
test('بعد الترجيع للتعديل بيتسأل من جديد: شافها واستلمها ولا لأ', () => {
  const t = { at: T('08'), reworkAt: T('12'), viewedAt: null, seenAt: null, stepAt: T('10'), steps: [{ id: 's1', text: 'أ', done: T('10') }] };
  assert.equal(key(t), 'new'); assert.match(taskStage(t).label, /للتعديل/); assert.equal(taskStage(t).since, Date.parse(T('12')));
  assert.equal(key({ ...t, viewedAt: T('13'), seenAt: T('13') }), 'got');
});
test('الأوقات من فايرستور بترجع ISO، وكارت الشات والقايمة المشتركة بيعرفوا مين شاف', () => {
  assert.deepEqual(stageTimes({ at: { toMillis: () => Date.parse(T('08')) }, seenAt: null, title: 'x' }), { at: T('08') });
  assert.equal(todoLine({ id: '1', title: 'x', viewedAt: 1 }).got, 'viewed'); assert.equal(todoLine({ id: '1', title: 'x', viewedAt: 1, seenAt: 1 }).got, 'got'); assert.equal('got' in todoLine({ id: '1', title: 'x' }), false);
  const a = { email: 'a@x.test', name: 'أ' }, b = { email: 'b@x.test', name: 'ب' };
  let d = applyShare(null, a, { op: 'create', title: 'نقل', with: [b.email] }, [b], T('08')).doc; assert.deepEqual(Object.keys(d.seen), [a.email]);
  const r = applyShare(d, b, { op: 'seen' }, [], T('09')); assert.equal(r.doc.seen[b.email], T('09')); assert.equal(r.tell, undefined); assert.equal(r.doc.updatedAt, T('08'));
  assert.equal(applyShare(r.doc, b, { op: 'seen' }, [], T('10')).doc.seen[b.email], T('09'));
  assert.throws(() => applyShare(d, { email: 'c@x.test' }, { op: 'seen' }), /مش موجودة/);
});
