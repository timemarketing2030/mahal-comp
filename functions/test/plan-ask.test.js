// تعديل قطعة وهي في مراجعة الخطة: الطلب بيروح للكاتب والقطعة مكانها، والكاتب يسلّمه، وكلام القطعة مابيضيعش
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './piece-room-db.mjs';
import * as M from '../../src/modules/content/plan-model.js';
import { splitScript, joinScript } from '../src/plan-script.js';

const P = { id: 'M2701-16', plan: '2027-01', stage: 'plan_review', kind: 'خطة', content_type: 'ستوري', final_idea: 'فكرة', how_to_apply: 'الهدف: تفاعل\nالعنوان: تصويت\nخلّيها هادية', files_link: '', publish_date: '2027-01-09', script: joinScript({ tov: 'عود ولا شوكولاتة؟', design: 'فكرة', ref: 'https://x.co/a' }), deadlines: '{"plan_review":"2027-01-01"}' };
const go = o => { const x = setup({ ...P, ...o }); x.p = (who, a, v) => x.call(who, a, { id: P.id, ...v }); return x; };
const edit = (done, caption = 'الاختيارات: عود / شوكولاتة') => ({ month: '2027-01', changes: [{ id: P.id, fields: { caption }, ...(done ? { done } : {}) }] });

test('المراجع يطلب تعديل: القطعة مكانها، والمهمة والإشعار للكاتب بس، والزيادة على نفس المهمة', async () => {
  const x = go(), r = await x.p('rev@t', 'room');
  assert.deepEqual(r.members.sort(), ['ok@t', 'rev@t', 'wri@t']); assert.deepEqual([r.edit.add, r.edit.names, r.can], [false, ['writer'], { ok: false, tick: false }]);
  assert.equal((await x.p('wri@t', 'room')).edit, null); await assert.rejects(x.p('wri@t', 'planEdit', edit()));
  await x.p('rev@t', 'pieceEdit', { note: 'اكتب الاختيارات' }); await x.p('rev@t', 'pieceEdit', { note: 'وغيّر الخلفية' });
  assert.equal(x.row('stage'), 'plan_review'); assert.equal(x.row('review_note'), 'اكتب الاختيارات\nوغيّر الخلفية');
  assert.deepEqual(x.tasks().map(t => [t.assignee, t.done]), [['wri@t', false]]); assert.match(x.tasks()[0].details, /الاختيارات[\s\S]*الخلفية/);
  assert.deepEqual(x.told.filter(([, n]) => /مطلوب تعديل/.test(n.title)).map(([to]) => to), [['wri@t'], ['wri@t']]); assert.equal(x.chat().edits.length, 2); assert.equal(x.chat().rounds, 1);
  await assert.rejects(x.p('des@t', 'pieceEdit', { note: 'س' })); await assert.rejects(x.p('ok@t', 'pieceEdit', { note: 'س' }));
});
test('الكاتب يعلّم ويسلّم: المهمة بتتقفل، واللي طلب بيعرف، وبعدها مايقدرش يعدّل', async () => {
  const x = go(); await x.p('rev@t', 'pieceEdit', { note: 'اكتب الاختيارات' });
  assert.equal((await x.p('wri@t', 'room')).can.tick, true); await x.p('wri@t', 'editTick', { item: x.chat().edits[0].id });
  await x.p('wri@t', 'planEdit', edit(false, 'مؤقت')); assert.equal(x.tasks()[0].done, false); // حفظ من غير تسليم
  await x.p('wri@t', 'planEdit', edit(true)); assert.equal(x.row('caption'), 'الاختيارات: عود / شوكولاتة'); assert.equal(x.row('review_note'), ''); assert.equal(x.tasks()[0].done, true); assert.equal(x.row('stage'), 'plan_review');
  assert.deepEqual(x.told.filter(([, n]) => /التعديل اتعمل/.test(n.title)).map(([to]) => to), [['rev@t']]);
  await assert.rejects(x.p('wri@t', 'planEdit', edit())); await assert.rejects(x.p('wri@t', 'editTick', { item: x.chat().edits[0].id }));
});
test('التراجع لصاحبه بس، وقرار الخطة بيقفل الطلب، والإرجاع مابيضيّعش كلامه', async () => {
  const x = go(); await x.p('rev@t', 'pieceEdit', { note: 'غلط' }); await assert.rejects(x.p('ok@t', 'editUndo'));
  await x.p('rev@t', 'editUndo'); assert.deepEqual([x.row('review_note'), x.tasks()[0].done, x.chat().edits, x.row('stage')], ['', true, [], 'plan_review']);
  await x.p('rev@t', 'pieceEdit', { note: 'تاني' }); await x.p('rev@t', 'planDecide', { month: '2027-01', decision: 'approve' });
  assert.deepEqual([x.row('stage'), x.row('review_note'), x.tasks()[0].done], ['plan_ok', '', true]);
  await x.p('ok@t', 'pieceEdit', { note: 'من المعتمد' }); await x.p('ok@t', 'planDecide', { month: '2027-01', decision: 'return', note: 'راجعوا' });
  assert.deepEqual([x.row('stage'), x.row('review_note')], ['plan_draft', 'راجعوا\nمن المعتمد']); assert.equal((await x.p('wri@t', 'room')).closed, '');
});
test('كابشن الستوري بيوصل، والناقص بيتعرف، وخانات القطعة بتتفك وتتجمّع من غير تكرار', () => {
  const st = { ...M.blank(), type: 'ستوري', date: '2027-01-09', design: 'ف', tov: 'سؤال؟', caption: 'الاختيارات: أ / ب', ref: 'https://x.co/a' };
  assert.equal(M.toUpload([st])[0].caption, 'الاختيارات: أ / ب');
  assert.deepEqual(M.noCaptionRows([st, { ...st, caption: '' }, { ...st, type: 'ريل', caption: '' }, M.blank()]), [3]);
  const s = { tov: 'سطر\n\nسطر', subtitle: 'ع', design: 'ف', ref: 'r', rest: '' }; assert.deepEqual(splitScript(joinScript(s)), s); assert.equal(splitScript('كلام حر').rest, 'كلام حر');
  const t = M.pieceText(P); assert.deepEqual([t.title, t.goal, t.notes, t.design, t.tov], ['تصويت', 'تفاعل', 'خلّيها هادية', 'فكرة', 'عود ولا شوكولاتة؟']);
  const f = M.pieceFields(P, { ...t, design: 'جديدة', ref: 'https://x.co/b', type: 'بوست', shoot: 'لا', product: 'م' }); assert.deepEqual([splitScript(f.script).design, f.link, f.final_idea], ['جديدة', 'https://x.co/b', 'جديدة']);
});
test('تعديل المراجعة على القطعة بيبان عند الكاتب لو الخطة رجعت، واللي الكاتب كتبه بعده بيفضل', () => {
  const d = [{ ...M.blank(), type: 'بوست', date: '2027-01-09', design: 'قديم', caption: 'قديم' }], i = { ...P, id: 'M2701-01', content_type: 'بوست', caption: 'جديد', log: [{ at: '2027-01-02', text: 'عدّل في الخطة' }] };
  assert.deepEqual([M.keepEdits(d, [i], '2027-01-01')[0].caption, M.keepEdits(d, [i], '2027-01-03')[0].caption, M.keepEdits(d, [{ ...i, log: '[]' }], '')[0].caption], ['جديد', 'قديم', 'قديم']);
});
