// لوحة الأمين العام: رسمة الإنجاز، «محتاجة تدخلك»، وأجندة الاجتماع (بيانات وهمية)
import test from 'node:test';
import assert from 'node:assert/strict';
import { taskFlow } from '../src/task-stage.js';
import { needsHand, agendaText } from '../../src/modules/secretary-model.js';

const NOW = Date.parse('2026-12-27T12:00:00+03:00'), DAY = '2026-12-27', ago = d => new Date(NOW - d * 864e5).toISOString();

test('الإنجاز: بيعدّ اللي نزل واللي اتقفل كل يوم بتوقيت الرياض، والملغي والقديم برّه', () => {
  const f = taskFlow([
    { at: ago(0) }, { at: ago(1), done: true, doneAt: ago(0) }, { at: ago(40), done: true, doneAt: ago(2) },
    { at: ago(1), cancelled: true }, { at: ago(3), doneAt: ago(1) }, { at: '2026-12-26T22:30:00Z' },
  ], 14, NOW);
  assert.equal(f.length, 14);
  assert.equal(f[13].date, DAY);
  assert.deepEqual(f.slice(-4).map(d => [d.opened, d.closed]), [[1, 0], [0, 1], [1, 0], [2, 1]]);
});

test('محتاجة تدخلك: متأخرة أكتر من 3 أيام ومحدش اتحرك فيها من 3 أيام', () => {
  const l = needsHand([
    { id: 'a', due: '2026-12-20' },                         // 7 أيام ومحدش لمسها
    { id: 'b', due: '2026-12-20', nudgedAt: ago(1) },       // اتفكّر بيها إمبارح
    { id: 'c', due: '2026-12-24' },                         // 3 أيام بس
    { id: 'd', due: '2026-12-15', stepAt: ago(5) },         // آخر خطوة من 5 أيام
    { id: 'e', due: '2026-12-10', done: true }, { id: 'f' },
  ], DAY, NOW);
  assert.deepEqual(l.map(x => [x.t.id, x.late, x.quiet]), [['d', 12, 5], ['a', 7, null]]);
});

test('أجندة الاجتماع: أقسام بالواقف، وفاضية لو مفيش حاجة', () => {
  assert.equal(agendaText({ brandName: 'براند', name: 'مدير', tasks: [{ title: 'ماشية', due: '2026-12-30', seenAt: ago(1), assignee: 'x@d' }], day: DAY, now: NOW }), '');
  const t = agendaText({ brandName: 'براند', name: 'مدير', day: DAY, now: NOW, stuck: [{ text: 'منتجات واقفة', count: 4 }], tasks: [
    { title: 'قديمة', due: '2026-12-20', assignee: 'a@d', assigneeName: 'علي' }, { title: 'إمبارح', due: '2026-12-26', assignee: 'b@d' },
    { title: 'خلصت', done: true, assignee: 'a@d' }, { title: 'معتمدة', done: true, approvedAt: ago(1), assignee: 'a@d' }, { title: 'جديدة', due: '2026-12-29', assignee: 'b@d' },
  ] });
  assert.match(t, /^📋 أجندة متابعة براند\nيا مدير/);
  assert.match(t, /🚨 متأخرة ومحدش اتحرك فيها \(1\)\n• قديمة \(عند علي، متأخرة 7 يوم\)/);
  assert.match(t, /⏰ متأخرة \(1\)\n• إمبارح \(عند b، 1 يوم\)/);
  assert.match(t, /✅ خلصت ومستنية اعتماد \(1\)\n• خلصت/);
  assert.match(t, /⏳ نزلت ولسه مااتستلمتش \(1\)\n• جديدة/);
  assert.match(t, /⚠️ واقف في الأقسام \(1\)\n• منتجات واقفة 4/);
  assert.ok(!t.includes('معتمدة'));
});
