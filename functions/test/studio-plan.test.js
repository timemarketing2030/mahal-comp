import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../src/modules/content/plan-model.js';

const row = (o = {}) => ({ ...M.blank(), ...o });

test('الخطة الشهرية: الجمعة والتاريخ برّه الشهر والسطر من غير نوع بيوقفوا الإرسال', () => {
  const ok = row({ date: '2027-01-02', type: 'بوست', design: 'فكرة', caption: 'كابشن' });
  assert.equal(M.sendError([ok], '2027-01'), '');
  assert.match(M.sendError([], '2027-01'), /فاضية/);
  assert.match(M.sendError([row({ date: '2027-01-01', type: 'بوست', design: 'x' })], '2027-01'), /سطر 1/); // 1 يناير 2027 جمعة
  assert.match(M.sendError([ok, row({ date: '2027-02-03', type: 'ريل', design: 'x' })], '2027-01'), /سطر 2/);
  assert.match(M.sendError([ok, row({ design: 'من غير نوع' })], '2027-01'), /النوع في سطر 2/);
  assert.equal(M.sendError([ok, row({ type: 'ستوري', design: 'ستوري من غير تاريخ' })], '2027-01'), '');
  assert.match(M.sendError([row({ date: '2027-01-04', type: 'بوست', product: 'منتج بس' })], '2027-01'), /الفكرة أو الكابشن/);
});

test('الخطة الشهرية: شكل الرفع زي الاستوديو، والخانات اللي مش بتاعة النوع بتتشال', () => {
  const up = M.toUpload([row({ date: '2027-01-02', type: 'ستوري', design: 'فكرة', tov: 'كلام', caption: 'مش للستوري', subtitle: 'مش للستوري', ref: 'https://x', shoot: 'تصوير' }), row({ notes: 'فاضي' })]);
  assert.equal(up.length, 1);
  assert.equal(up[0].idea, 'فكرة'); assert.equal(up[0].caption, ''); assert.equal(up[0].shoot, 'تصوير');
  assert.match(up[0].script, /الكلام على التصميم \(Tov\):\nكلام/); assert.match(up[0].script, /المرجع: https:\/\/x/); assert.doesNotMatch(up[0].script, /عنوان الريل/);
  assert.equal(M.toUpload([row({ type: 'ريل', tov: '\nأول سطر\nتاني' })])[0].idea, 'أول سطر');
});

test('الخطة الشهرية: التنبيهات والتوزيع والحالة', () => {
  const rows = [row({ date: '2027-01-02', type: 'بوست', product: 'عود أ', design: 'a' }), row({ date: '2027-01-02', type: 'ريل', product: 'عود  أ', design: 'b' }), row({ date: '2027-01-02', type: 'بوست', design: 'c' }), row({ type: 'بوست', design: 'd' })];
  const h0 = M.hints(rows, 0, '2027-01', '2026-12-21').map(x => x[1]).join('|');
  assert.match(h0, /3 منشورات في نفس اليوم/); assert.match(h0, /متكرر في نفس الشهر \(سطر 2\)/);
  assert.deepEqual(M.hints(rows, 3, '2027-01').map(x => x[0]), ['bad']);
  assert.deepEqual(M.counts(rows), { 'بوست': 3, 'ريل': 1, 'ستوري': 0, 'كاروسيل': 0 });
  const sp = [row({ type: 'بوست' }), row({ type: 'ستوري' }), row({ type: 'ريل' }), row({ type: 'بوست' })];
  assert.equal(M.spread(sp, '2027-01'), 3);
  assert.equal(sp[1].date, ''); assert.ok(sp[0].date < sp[2].date && sp[2].date < sp[3].date);
  assert.ok(sp.filter(r => r.date).every(r => r.date.startsWith('2027-01') && !M.isFriday(r.date)));
  assert.equal(M.batchOf('2027-01-10'), 1); assert.equal(M.batchOf('2027-01-11'), 2); assert.equal(M.batchOf('2027-01-21'), 3);
  assert.equal(M.addMonth('2026-12', 1), '2027-01'); assert.equal(M.addMonth('2027-01', -2), '2026-11');
  const ideas = [{ id: 'M2701-01', plan: '2027-01', stage: 'plan_review' }, { id: 'M2612-01', plan: '2026-12', stage: 'shoot' }, { id: 'F001', plan: '', stage: 'new' }];
  assert.equal(M.planState(ideas, '2027-01').state, 'plan_review'); assert.equal(M.planState(ideas, '2026-12').state, 'live'); assert.equal(M.planState(ideas, '2027-02').state, 'none');
});

test('الخطة الشهرية: قراية شيت المسودات (أول صف عناوين) وتحويل قطع الخطة لسطور', () => {
  const docs = [{ o: 5, v: ['2027-01', 2, '2027-01-05', 'ريل', 'منتج', 'فكرة٢', '', '', '', '', 'تصوير', '', '', 't', 'u'] }, { o: 1, v: ['month', 'n', ...M.PL_F, 'idea_id', 'at', 'by'] },
    { o: 3, v: ['2027-01', 1, '2027-01-04', 'بوست', '', 'فكرة١', '', '', '', '', 'تصميم', '', '', 't', 'u'] }, { o: 4, v: ['2026-12', 1, '', 'بوست', '', 'قديم', '', '', '', '', '', '', '', '', ''] }];
  const d = M.sheetRows(docs, '2027-01');
  assert.deepEqual(d.map(r => r.design), ['فكرة١', 'فكرة٢']);
  assert.equal(M.draftRows(d)[1].shoot, 'تصوير'); assert.equal(M.sheetRows(docs).length, 3);
  const r = M.itemsAsRows([{ id: 'M2701-02', publish_date: '2027-01-05T00:00', content_type: 'ريل', final_idea: 'من القطعة', needs_shoot: 'لا', caption: 'ك' }], d);
  assert.equal(r[0].design, 'فكرة٢'); assert.equal(r[0].shoot, 'تصميم'); assert.equal(r[0].date, '2027-01-05');
});

test('الكامبينات: التقدّم من القطع (المرفوضة برّه الحساب) والترتيب', () => {
  const ps = [{ stage: 'camp_done' }, { stage: 'camp_hold' }, { stage: 'brief', deadlines: { brief: '2026-12-01' } }, { stage: 'edit', deadlines: { edit: '2026-12-30' } }, { stage: 'rejected' }];
  assert.deepEqual(M.campProgress(ps, '2026-12-21'), { total: 4, done: 1, held: 1, working: 2, late: 1, pct: 25 });
  assert.equal(M.campProgress([], '2026-12-21').pct, 0);
  const c = M.sortCamps([{ id: 'a', status: 'done', created_at: '1' }, { id: 'b', status: 'active', due: '2027-02-01' }, { id: 'c', status: 'active', due: '2027-01-01' }, { id: 'd', status: 'done', created_at: '2' }]);
  assert.deepEqual(c.map(x => x.id), ['c', 'b', 'd', 'a']);
});
