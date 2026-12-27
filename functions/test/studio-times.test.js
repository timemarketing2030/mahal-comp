import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../src/studio/times.js';
import { run, apply, COLS } from '../src/studio/engine.js';
import { dueNotices } from '../src/studio/due.js';

const C = T.planTimes({});
test('مواعيد الخطة: النسختين متطابقين، والافتراضي 15 و22/29/5', () => {
  assert.equal(readFileSync(new URL('../src/studio/times.js', import.meta.url), 'utf8'), readFileSync(new URL('../../src/modules/content/times.js', import.meta.url), 'utf8'));
  assert.deepEqual(T.planDates('2027-02', C), { plan_draft: '2027-01-10', plan_review: '2027-01-13', plan_ok: '2027-01-15' });
  assert.deepEqual(T.batchDates('2027-02', '2027-01-15', C), { late: false, list: [{ shoot: '2027-01-19', edit: '2027-01-22' }, { shoot: '2027-01-26', edit: '2027-01-29' }, { shoot: '2027-02-02', edit: '2027-02-05' }] });
  assert.equal(T.batchDates('2027-03', '2027-02-15', C).list[1].edit, '2027-02-28'); // فبراير مافيهوش 29
  assert.deepEqual(T.planTimes({ planDay: '20', planBatches: '18,29,5' }).batches, [22, 29, 5]); // دفعة قبل يوم الخطة = الافتراضي
  assert.deepEqual(T.planTimes({ planDay: '12', planBatches: '20، 27، 3', planShootLead: '2' }), { off: false, write: 7, review: 10, day: 12, batches: [20, 27, 3], lead: 2 });
});
test('شهر متأخر: الباقي متقسم على 3 لحد يوم 5، وكل قطعة قبل نشرها', () => {
  assert.deepEqual(T.batchDates('2027-01', '2026-12-27', C), { late: true, list: [{ shoot: '2026-12-28', edit: '2026-12-30' }, { shoot: '2026-12-31', edit: '2027-01-02' }, { shoot: '2027-01-03', edit: '2027-01-05' }] });
  assert.equal(T.pieceTimes('2027-01-01', '2027-01', '2026-12-29', C).edit, '2026-12-31');
  for (const today of ['2026-12-22', '2026-12-31', '2027-01-04', '2027-01-20']) for (let d = 1; d <= 31; d++) {
    const pub = '2027-01-' + String(d).padStart(2, '0'), x = T.pieceTimes(pub, '2027-01', today, C);
    assert.ok(x.shoot >= today && x.shoot <= x.edit && x.edit <= x.final_ok, today + pub);
    if (pub > today) assert.ok(x.edit < pub && x.final_ok <= pub, today + pub);
  }
});
const base = [
  { id: 'team__#head', s: 'الفريق', o: 1, v: ['email', 'name', 'roles', 'active'] },
  ...[['w', 'writer'], ['r', 'reviewer'], ['a', 'approver'], ['s', 'shooter'], ['d', 'designer']].map(([k, r], i) => ({ id: `team__${k}@x.test`, s: 'الفريق', o: i + 2, v: [k + '@x.test', k, r, 'نعم'] })),
  { id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS },
];
const ideas = docs => docs.filter(d => d.s === 'الأفكار' && d.o > 1).map(d => { const o = Object.fromEntries(COLS.map((c, i) => [c, d.v[i]])); o.deadlines = JSON.parse(o.deadlines || '{}'); return o; });
const step = (docs, a, p, who, today) => { const r = run(docs, a, p, who + '@x.test', { friday: true, today }); assert.equal(r.ok, true, r.error); return apply(docs, r.changes); };
const rows = [{ date: '2027-01-03', type: 'ريل', idea: 'ريل', shoot: 'تصوير' }, { date: '2027-01-15', type: 'بوست', idea: 'بوست', shoot: 'تصميم' }, { date: '2027-01-28', type: 'بوست', idea: 'بوست 2', shoot: 'تصميم' }];
test('المحرك: ميعاد لكل خطوة، والاعتماد بيوزّع، وإعادة التوزيع للمعتمد بس', () => {
  let d = step(base, 'planUpload', { month: '2027-01', rows }, 'w', '2026-12-08');
  assert.equal(ideas(d)[0].deadlines.plan_review, '2026-12-13');
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'r', '2026-12-12');
  assert.equal(ideas(d)[0].deadlines.plan_ok, '2026-12-15');
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'a', '2026-12-15');
  assert.deepEqual(ideas(d).map(i => [i.stage, i.deadlines.shoot, i.deadlines.edit]), [['shoot', '2026-12-19', '2026-12-22'], ['edit', '2026-12-26', '2026-12-29'], ['edit', '2027-01-02', '2027-01-05']]);
  assert.equal(run(d, 'planRetime', { month: '2027-01' }, 'd@x.test', { today: '2026-12-27' }).ok, false);
  const e = step(d, 'planRetime', { month: '2027-01' }, 'a', '2026-12-27');
  assert.deepEqual(ideas(e).map(i => i.deadlines.edit), ['2026-12-30', '2027-01-02', '2027-01-05']);
  assert.equal(ideas(e)[1].deadlines.shoot, '2026-12-26'); // التصوير خلص: ميعاده القديم فاضل
  assert.deepEqual(T.batchProgress(ideas(e), '2026-12-31').map(b => [b.shoot.n, b.edit.n, b.edit.late]), [[1, 1, 1], [0, 1, 0], [0, 1, 0]]);
  const n = dueNotices(e, {}, 'b', 'براند', '2027-01-01').send;
  assert.deepEqual(n.map(x => x.to), ['s@x.test', 'd@x.test']); assert.match(n[0].body, /متأخر: 1/); assert.match(n[1].body, /بكرة: 1/);
});
test('تذكير الخطة: الكاتب قبلها بيومين، والمعتمد لما تعدّي 15، والبراند المقفول ساكت', () => {
  const to = (docs, day, c = {}) => dueNotices(docs, c, 'b', 'براند', day).send.map(x => x.to[0]).join('');
  assert.equal(to(base, '2026-12-07'), ''); assert.equal(to(base, '2026-12-08'), 'w'); assert.equal(to(base, '2026-12-16'), 'wa');
  assert.equal(to(base, '2026-12-16', { planOff: true }), '');
  const d = step(base, 'planUpload', { month: '2027-01', rows }, 'w', '2026-12-22');
  assert.equal(to(d, '2026-12-27'), 'ra'); assert.equal(to(d, '2027-01-02'), 'ra');
});
