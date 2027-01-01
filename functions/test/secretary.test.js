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
    { title: 'خلصت', done: true, by: 'm@d', assignee: 'a@d' }, { title: 'اتقفلت لوحدها', done: true, by: 'system', assignee: 'a@d' }, { title: 'معتمدة', done: true, approvedAt: ago(1), assignee: 'a@d' }, { title: 'جديدة', due: '2026-12-29', assignee: 'b@d' },
  ] });
  assert.match(t, /^📋 أجندة متابعة براند\nيا مدير/);
  assert.match(t, /🚨 متأخرة ومحدش اتحرك فيها \(1\)\n• قديمة \(عند علي، متأخرة 7 يوم\)/);
  assert.match(t, /⏰ متأخرة \(1\)\n• إمبارح \(عند b، 1 يوم\)/);
  assert.match(t, /✅ خلصت ومستنية اعتماد \(1\)\n• خلصت/);
  assert.match(t, /⏳ نزلت ولسه مااتستلمتش \(1\)\n• جديدة/);
  assert.match(t, /⚠️ واقف في الأقسام \(1\)\n• منتجات واقفة 4/);
  assert.ok(!t.includes('معتمدة'));
});

test('الرواس للأمين العام: نِسب بس، آخر 7 أيام قصاد اللي قبلهم وأحسن يوم', async () => {
  const { roasView } = await import('../src/task-stage.js');
  const days = Array.from({ length: 16 }, (_, k) => ({ date: `2026-12-${String(k + 1).padStart(2, '0')}`, revenue: k < 9 ? 100 : 300, ads: k === 0 ? 0 : 100, orders: 2 }));
  const r = roasView([...days, { date: '2026-12-17', revenue: 999, ads: 1, orders: 9 }], '2026-12-16');
  assert.equal(r.today, 3); assert.equal(r.last7, 3); assert.equal(r.prev7, 1);
  assert.deepEqual(r.best, { date: '2026-12-10', roas: 3 }); assert.deepEqual(r.orders, { today: 2, month: 32 });
  assert.equal(r.days.length, 16); assert.equal(r.days[0].roas, null);
  assert.ok(!JSON.stringify(r).includes('revenue') && !JSON.stringify(r).includes('ads'));
});

test('المحتوى اللي هينزل: النهائي والكامبينات بس، الأقرب ميعادًا الأول', async () => {
  const { finalPieces } = await import('../../src/modules/secretary-model.js');
  const l = finalPieces([{ id: 'F2', stage: 'ready', final_idea: 'ريل\nتفاصيل', publish_date: '2026-12-30', files_link: 'https://drive/x', caption: 'نص' }, { id: 'F1', stage: 'final_ok', summary: 'بوست', publish_date: '2026-12-20' },
    { id: 'C1', stage: 'camp_ready', kind: 'حملة', campaign: 'الشتا' }, { id: 'F3', stage: 'edit' }, { id: 'F4', stage: 'published' }, { id: 'F5', stage: 'ready', files_link: 'javascript:1' }], '2026-12-28');
  assert.deepEqual(l.map(p => [p.id, p.camp, p.late]), [['F1', false, true], ['F2', false, false], ['C1', true, false], ['F5', false, false]]);
  assert.equal(l[1].title, 'ريل'); assert.equal(l[1].files, 'https://drive/x'); assert.equal(l[3].files, ''); assert.equal(l[2].campName, 'الشتا');
});
