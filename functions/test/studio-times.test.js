import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../src/studio/times.js';
import { run, apply, COLS } from '../src/studio/engine.js';
import { planTasks, diffTasks, tellText } from '../src/studio/tasks.js';
import * as M from '../../src/modules/content/plan-model.js';

const C = T.planTimes({});
test('مواعيد الخطة: النسختين متطابقين، والافتراضي 15 و22/29/5', () => {
  assert.equal(readFileSync(new URL('../src/studio/times.js', import.meta.url), 'utf8'), readFileSync(new URL('../../src/modules/content/times.js', import.meta.url), 'utf8'));
  assert.deepEqual(T.planDates('2027-02', C), { plan_draft: '2027-01-10', plan_review: '2027-01-13', plan_ok: '2027-01-15' });
  assert.deepEqual(T.batchDates('2027-02', '2027-01-15', C), { late: false, list: [{ shoot: '2027-01-19', edit: '2027-01-22' }, { shoot: '2027-01-26', edit: '2027-01-29' }, { shoot: '2027-02-02', edit: '2027-02-05' }] });
  assert.equal(T.batchDates('2027-03', '2027-02-15', C).list[1].edit, '2027-02-28'); // فبراير مافيهوش 29
  assert.deepEqual(T.planTimes({ planDay: '20', planBatches: '18,29,5' }).batches.map(b => b.d), [22, 29, 5]); // دفعة قبل يوم الخطة = الافتراضي
  assert.deepEqual(T.planTimes({ planDay: '12', planBatches: '20، 27، 3', planShootLead: '2' }), { off: false, write: 7, review: 10, day: 12, batches: [{ d: 20, pub: false }, { d: 27, pub: false }, { d: 3, pub: true }], lead: 2, okAfter: 1, remind: 1 });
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
  const W = planTasks(e, {}, 'b', '2026-12-27'), at = (k, who) => W.find(t => t.id === `plan~b~2027-01~${k}~${who}@x.test`);
  assert.equal(at('b1-shoot', 's').due, '2026-12-28'); assert.equal(at('b3-edit', 'd').due, '2027-01-05'); assert.equal(at('b2-shoot', 's'), undefined);
  assert.equal(W.length, 1 + 1 + 3 + 3); // تصوير واحد واعتماده + 3 تصميم + 3 اعتماد
  assert.equal(at('b1-raw_ok', 'a').due, '2026-12-29');
  // أول مرة: كله بيتعمل (المونتاج بيستنى التصوير) وكل واحد بيتبلّغ بمواعيده كلها. تاني مرة: مفيش جديد ولا إشعار
  const a = diffTasks(W, [], 'b', '2026-12-27', 1); assert.equal(a.create.length, 3); assert.equal(a.tell['a@x.test'], undefined); // الاعتماد مابينزلش وهي لسه في التصوير والتصميم
  assert.equal(a.tell['d@x.test'].length, 2); assert.match(tellText(a.tell['d@x.test'], 'براند').body, /السبت 2\/1\n.*التلات 5\/1/);
  const b = diffTasks(W, a.create, 'b', '2026-12-27', 1); assert.deepEqual([b.create.length, b.patch.length, Object.keys(b.tell).length], [0, 0, 0]);
  // علّمها «خلصت» والشغل واقف: بترجع مفتوحة
  const c = diffTasks(W, a.create.map(t => ({ ...t, done: t.id === at('b1-shoot', 's').id })), 'b', '2026-12-27', 1); assert.equal(c.patch.length, 1); assert.equal(c.patch[0].up.done, false); assert.ok(c.tell['s@x.test'][0].back);
  // سلّم التصوير فعلًا: بتتقفل لوحدها
  const rows2 = e.map(r => r.v[0] === ideas(e)[0].id ? { ...r, v: r.v.map((x, i) => COLS[i] === 'stage' ? 'edit' : x) } : r);
  const z = diffTasks(planTasks(rows2, {}, 'b', '2026-12-27'), a.create, 'b', '2026-12-27', 1); assert.deepEqual(z.close, [at('b1-shoot', 's').id]);
});
test('مهام الخطة نفسها: الكاتب ثم المراجع ثم المعتمد، والمتأخر بياخد يوم، والمقفول ساكت', () => {
  const w = planTasks(base, {}, 'b', '2026-12-05'); assert.deepEqual(w.map(t => [t.assignee, t.due]), [['w@x.test', '2026-12-10']]);
  const mk = diffTasks(w, [], 'b', '2026-12-05', 1).create; assert.equal(diffTasks(planTasks(base, {}, 'b', '2026-12-27'), [], 'b', '2026-12-27', 1).create[0].due, '2026-12-28');
  assert.equal(diffTasks(planTasks(base, {}, 'b', '2026-12-12'), mk, 'b', '2026-12-12', 1).patch.length, 0); // الميعاد القديم بيفضل: متأخرة مش بتتأجل
  assert.equal(planTasks(base, { planOff: true }, 'b', '2026-12-05').length, 0);
  const d = step(base, 'planUpload', { month: '2027-01', rows }, 'w', '2026-12-08'), x = diffTasks(planTasks(d, {}, 'b', '2026-12-08'), mk, 'b', '2026-12-08', 1);
  assert.deepEqual(x.close, mk.map(t => t.id)); assert.deepEqual(x.create.map(t => [t.assignee, t.due]), [['r@x.test', '2026-12-13']]);
});
test('القواعد إعدادات: العامة وفوقها البراند، وأي عدد دفعات، والتذكير والاعتماد', () => {
  const g = { planDay: 12, planWrite: 6, planReview: 9, planBatches: '20,+2', planShootLead: 2, planOkAfter: 2, planRemind: 3 };
  const t = T.planTimes(T.rulesFor(g, { planShootLead: '4', planDay: '', planOff: false }));
  assert.deepEqual([t.write, t.review, t.day, T.batchText(t.batches), t.lead, t.okAfter, t.remind, t.off], [6, 9, 12, '20,+2', 4, 2, 3, false]);
  assert.equal(T.planTimes(T.rulesFor(g, { planOff: true })).off, true);
  assert.deepEqual(T.batchDates('2027-02', '2027-01-10', t).list, [{ shoot: '2027-01-16', edit: '2027-01-20' }, { shoot: '2027-01-29', edit: '2027-02-02' }]);
  assert.deepEqual([1, 15, 16, 31].map(d => T.batchNo('2027-01-' + String(d).padStart(2, '0'), 2)), [1, 1, 2, 2]);
  for (let d = 1; d <= 31; d++) assert.equal(T.batchNo('2027-01-' + String(d).padStart(2, '0')), d > 20 ? 3 : d > 10 ? 2 : 1); // نفس تقسيم الـ3 القديم
  assert.equal(T.parseBatches('+5', 15)[0].pub, true); assert.equal(T.parseBatches('20,18,16', 15), null); assert.equal(T.parseBatches('16,18,20,22,24,26', 15), null);
  // 5 دفعات وخطة متأخرة: كلهم مرتبين ومفيش تصوير قبل النهارده
  const five = T.planTimes({ planBatches: '18,22,26,+2,+6' }), late = T.batchDates('2027-01', '2026-12-30', five);
  assert.equal(late.list.length, 5); late.list.forEach((b, i, a) => assert.ok(b.shoot >= '2026-12-30' && b.shoot < b.edit && (!i || b.edit > a[i - 1].edit)));
  // قطعة اتوزعت على دفعة 3 والقاعدة بقت دفعتين: لسه بتظهر
  assert.deepEqual(T.batchProgress([{ stage: 'edit', publish_date: '2027-01-28', deadlines: { batch: 3, edit: '2027-01-05' } }], '2027-01-01', 2).map(b => b.edit.n), [0, 0, 1]);
});
test('تغيير القاعدة بيحرّك مهمة الخطة المفتوحة ويبلّغ صاحبها', () => {
  const mk = diffTasks(planTasks(base, {}, 'b', '2026-12-05'), [], 'b', '2026-12-05', 1).create;
  const r = diffTasks(planTasks(base, { planWrite: 12, planReview: 13 }, 'b', '2026-12-05'), mk, 'b', '2026-12-05', 1);
  assert.equal(r.patch[0].up.due, '2026-12-12'); assert.ok(r.tell['w@x.test']);
});
test('إضافة على خطة معتمدة: المعتمد مابيتلمسش، والجزء الجديد بيتراجع ويتعتمد لوحده بأرقام مكمّلة', () => {
  let d = step(base, 'planUpload', { month: '2027-01', rows: rows.slice(0, 2) }, 'w', '2026-12-08');
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'r', '2026-12-12');
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'a', '2026-12-15');
  const old = JSON.stringify(ideas(d));
  assert.match(run(d, 'planUpload', { month: '2027-01', rows }, 'w@x.test', { friday: true }).error, /اتعتمدت/);
  d = step(d, 'planUpload', { month: '2027-01', rows: rows.slice(2), add: true }, 'w', '2026-12-30');
  d = step(d, 'planUpload', { month: '2027-01', rows, add: true }, 'w', '2026-12-30'); // بعتها تاني وهي في المراجعة: بتتبدّل
  assert.deepEqual(ideas(d).map(i => [i.id, i.stage]), [['M2701-01', 'shoot'], ['M2701-02', 'edit'], ['M2701-03', 'plan_review'], ['M2701-04', 'plan_review'], ['M2701-05', 'plan_review']]);
  const W = planTasks(d, {}, 'b', '2026-12-30').map(t => t.id);
  assert.ok(W.includes('plan~b~2027-01~plan_review~r@x.test')); assert.ok(W.some(x => x.includes('~b1-shoot~s')));
  const back = step(d, 'planDecide', { month: '2027-01', decision: 'return', note: 'عدّل' }, 'r', '2026-12-30');
  assert.deepEqual(ideas(back).map(i => i.stage), ['shoot', 'edit', 'plan_draft', 'plan_draft', 'plan_draft']);
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'r', '2026-12-30');
  assert.match(run(d, 'planUpload', { month: '2027-01', rows, add: true }, 'w@x.test', { friday: true }).error, /مستنية الاعتماد/);
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'a', '2026-12-30');
  assert.deepEqual(ideas(d).map(i => i.stage), ['shoot', 'edit', 'shoot', 'edit', 'edit']);
  assert.equal(JSON.stringify(ideas(d).slice(0, 2)), old);
  assert.equal(run(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'a@x.test', {}).ok, false);
});
test('اللي معاه المراجعة والاعتماد بيعتمد مرة واحدة، والإضافة بتتسمّى إضافة مش الخطة رجعت', () => {
  const B = base.map(x => x.id === 'team__a@x.test' ? { ...x, v: ['a@x.test', 'a', 'approver,reviewer', 'نعم'] } : x), yes = { month: '2027-01', decision: 'approve' };
  let d = step(B, 'planUpload', { month: '2027-01', rows: rows.slice(0, 2) }, 'w', '2026-12-08');
  const t1 = planTasks(d, {}, 'b', '2026-12-08').filter(t => t.step && !t.ok && t.month === '2027-01');
  assert.deepEqual(t1.map(t => [t.assigneeName, t.title]), [['r', '📅 راجع خطة محتوى يناير'], ['a', '📅 راجع واعتمد خطة محتوى يناير']]);
  assert.equal(run(d, 'planDecide', yes, 'r@x.test', {}).data.live, false); // المراجع لوحده: لسه محتاجة اعتماد
  const r = run(d, 'planDecide', yes, 'a@x.test', { today: '2026-12-09' }); assert.equal(r.data.live, true);
  d = apply(d, r.changes); assert.deepEqual(ideas(d).map(i => i.stage), ['shoot', 'edit']);
  assert.equal(planTasks(d, {}, 'b', '2026-12-09').some(t => t.step && !t.ok && t.month === '2027-01'), false);
  d = step(d, 'planUpload', { month: '2027-01', rows, add: true }, 'w', '2026-12-30');
  const W = planTasks(d, {}, 'b', '2026-12-30'), w = W.find(t => t.step && !t.ok && t.month === '2027-01' && t.assigneeName === 'a');
  assert.equal(w.title, '📅 راجع واعتمد الإضافة على خطة محتوى يناير (3 قطع)');
  const x = diffTasks([w], [{ id: w.id, title: 'x', done: true }], 'b', '2026-12-30', 1); assert.equal(x.patch[0].up.done, false); assert.equal(x.tell['a@x.test'][0].back, false);
  const back = step(d, 'planDecide', { ...yes, decision: 'return', note: 'عدّل' }, 'a', '2026-12-30'); assert.equal(ideas(back)[2].stage, 'plan_draft');
});
test('لينك المرجع مابيضيعش: الاعتماد والتوزيع ونسخة الأرشيف والإرجاع والإرسال التاني', () => {
  const url = ['https://youtu.be/Ddu7jLfyhaw', 'https://www.pinterest.com/search/pins/?q=story%20quiz%20tech', 'https://www.pinterest.com/pin/12/'], refs = d => ideas(d).map(i => i.link);
  const up = rows.map((r, k) => ({ ...r, ref: url[k] }));
  let d = step(base, 'planDraftSave', { month: '2027-01', rows: rows.map(r => ({ ...r, design: r.idea, ref: 'بنترست: كلمة' })) }, 'w', '2026-12-08'); // المسودة فيها الكلمة بس
  d = step(d, 'planUpload', { month: '2027-01', rows: up }, 'w', '2026-12-08'); assert.deepEqual(refs(d), url);
  d = step(d, 'planEdit', { month: '2027-01', changes: [{ id: 'M2701-01', fields: { caption: 'جديد', link: '' } }] }, 'r', '2026-12-11'); assert.deepEqual(refs(d), url);
  const back = step(d, 'planDecide', { month: '2027-01', decision: 'return', note: 'عدّل' }, 'r', '2026-12-12'); assert.deepEqual(refs(back), url);
  // رجعت للكاتب ومسودته فيها الكلمة: اللينك بيرجع من القطعة، والإرسال التاني بيه
  const draft = up.map(r => ({ ...M.blank(), ...r, design: r.idea, ref: 'بنترست: كلمة' })), kept = M.keepRefs([M.blank(), ...draft], ideas(back));
  assert.deepEqual(kept.slice(1).map(r => r.ref), url); assert.equal(M.keepRefs([{ ...draft[0], date: '2027-01-09' }], ideas(back))[0].ref, 'بنترست: كلمة');
  assert.deepEqual(M.keepRefs(draft.slice(0, 1), [{ ...ideas(back)[0], id: 'M2701-08' }], 7)[0].ref, url[0]);
  assert.deepEqual(refs(step(back, 'planUpload', { month: '2027-01', rows: M.toUpload(kept) }, 'w', '2026-12-12')), url);
  assert.deepEqual(M.itemsAsRows(ideas(d), draft.map((r, k) => ({ ...r, n: k + 1 }))).map(r => r.ref), url);
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'r', '2026-12-12'); assert.deepEqual(refs(d), url);
  d = step(d, 'planDecide', { month: '2027-01', decision: 'approve' }, 'a', '2026-12-15'); assert.deepEqual(refs(d), url);
  assert.deepEqual(d.filter(x => x.s === 'أرشيف الخطط' && x.o > 1).map(x => x.v[9]), url);
  d = step(d, 'planRetime', { month: '2027-01' }, 'a', '2026-12-16'); assert.deepEqual(refs(d), url);
  assert.deepEqual(M.searchRefRows([{ ref: 'مرجع الفكرة' }, { ref: url[0] }, { ref: '' }, { ref: url[1] }]), [1, 4]);
});
test('الاعتماد: بيبان لما القطعة توصله، وأول ما أي معتمد يعتمدها بيختفي عند الباقيين ومعاه اسمه', () => {
  const B = [...base, { id: 'team__a2@x.test', s: 'الفريق', o: 9, v: ['a2@x.test', 'المعتمد التاني', 'approver', 'نعم'] }], yes = { month: '2027-01', decision: 'approve' }, day = '2027-01-10';
  let d = step(B, 'planUpload', { month: '2027-01', rows }, 'w', '2026-12-08'); d = step(d, 'planDecide', yes, 'r', '2026-12-12');
  let have = []; const sync = () => { const r = diffTasks(planTasks(d, {}, 'b', day), have, 'b', day, 1); have = [...have.map(t => ({ ...t, ...r.patch.find(p => p.id === t.id)?.up })), ...r.create]; return r; }, mine = (who, k) => have.find(t => t.id === `plan~b~2027-01~${k}~${who}@x.test`);
  sync(); assert.equal(mine('a2', 'plan_ok').done, false);
  d = step(d, 'planDecide', yes, 'a', '2026-12-15'); sync(); assert.equal(mine('a2', 'plan_ok').done, true); assert.equal(mine('a2', 'plan_ok').note, '👍 اعتمدها a');
  assert.equal(mine('a', 'b2-final_ok'), undefined);
  const move = (id, from, to, by) => { d = d.map(x => x.v[0] !== id || x.s !== 'الأفكار' ? x : { ...x, v: x.v.map((v, i) => COLS[i] === 'stage' ? to : COLS[i] === 'log' && by ? JSON.stringify([...JSON.parse(v || '[]'), { at: '', by, text: from }]) : v) }); };
  move('M2701-02', '', 'final_ok'); let r = sync();
  assert.deepEqual([mine('a', 'b2-final_ok').done, mine('a2', 'b2-final_ok').done, mine('a2', 'b2-final_ok').due], [false, false, '2027-01-11']); assert.match(mine('a2', 'b2-final_ok').title, /\(1 قطعة\)/);
  assert.equal(r.tell['a2@x.test'], undefined); // إشعار القطعة نفسها كفاية
  assert.equal(sync().patch.length, 0);
  move('M2701-02', 'اعتماد التنفيذ ← جاهز للنشر', 'ready', 'المدير'); r = sync();
  assert.deepEqual(r.close.sort(), ['a2', 'a'].map(w => `plan~b~2027-01~b2-final_ok~${w}@x.test`)); assert.equal(mine('a2', 'b2-final_ok').note, '👍 اعتمدها المدير (1 قطعة)'); assert.match(mine('a2', 'b2-final_ok').details, /اعتمدها المدير/);
  // مهمة قديمة مفتوحة والقطع لسه في التصميم: بتتشال من غير ما تتحسب اعتماد، وبترجع لما القطعة توصل
  have.push({ ...mine('a', 'b2-final_ok'), id: 'plan~b~2027-01~b3-final_ok~a@x.test', done: false, approvedAt: null, note: null }); sync();
  assert.deepEqual([mine('a', 'b3-final_ok').cancelled, mine('a', 'b3-final_ok').approvedAt], [true, null]);
  move('M2701-03', '', 'final_ok'); sync(); assert.deepEqual([mine('a', 'b3-final_ok').done, mine('a', 'b3-final_ok').cancelled], [false, false]);
});

test('الستوري مابيروحش للمصمم، والريل بيدخل مهمته بعد التصوير بس، والعدد بالنوع', () => {
  const B = base.map(x => x.id === 'team__a@x.test' ? { ...x, v: ['a@x.test', 'a', 'approver,reviewer', 'نعم'] } : x), yes = { month: '2027-01', decision: 'approve' };
  const l = [{ date: '2027-01-03', type: 'ريل', idea: 'ريل', shoot: 'تصوير' }, { date: '2027-01-04', type: 'بوست', idea: 'بوست', shoot: 'تصميم' }, { date: '2027-01-05', type: 'ستوري', idea: 'ستوري', shoot: 'تصميم' }, { date: '2027-01-15', type: 'ريل', idea: 'ريل 2', shoot: 'تصوير' }];
  let d = step(step(B, 'planUpload', { month: '2027-01', rows: l }, 'w', '2026-12-08'), 'planDecide', yes, 'a', '2026-12-12');
  assert.deepEqual(ideas(d).map(i => i.stage), ['shoot', 'edit', 'ready', 'shoot']);
  const want = x => planTasks(x, {}, 'b', '2026-12-13').filter(t => t.id.includes('-edit~d@'));
  let w = want(d); assert.match(w[0].title, /دفعة 1 .*\(1 بوست\)/); assert.match(w[0].details, /1 ريل عند التصوير/); assert.ok(!w[0].details.includes('ستوري')); assert.equal(w[1].left, 0);
  let r = diffTasks(w, [], 'b', '2026-12-13', 1); assert.deepEqual(r.create.map(t => t.id.split('~')[3]), ['b1-edit']); // دفعة كلها ريلز لسه ماتصورتش: مفيش مهمة
  const old = { ...w[1], id: w[1].id, done: false, ref: { kind: 'plan' } }; r = diffTasks(w, [old], 'b', '2026-12-13', 1); const up = r.patch.find(p => p.id === old.id).up; assert.deepEqual([up.cancelled, up.approvedAt], [true, null]);
  const id = ideas(d)[3].id; d = step(d, 'advance', { id, fields: { files_link: 'https://drive.google.com/file/d/abc1234/view' } }, 's', '2026-12-20'); d = step(d, 'advance', { id, fields: {} }, 'a', '2026-12-20');
  w = want(d); assert.match(w[1].title, /\(1 ريل\)/); assert.equal(w[1].left, 1);
  // ستوري كان عند المصمم من قبل: بيتنقل لوحده من غير ما مواعيد الباقي تتغيّر
  const cols = ideas(d), sid = cols[2].id, was = d.map(x => x.v?.[0] === sid ? { ...x, v: x.v.map(c => c === 'ready' ? 'edit' : c) } : x), dl = cols[1].deadlines.edit;
  assert.equal(ideas(was)[2].stage, 'edit'); const now = step(was, 'planRetime', { month: '2027-01', stories: true }, 'a', '2026-12-28'); assert.equal(ideas(now)[2].stage, 'ready'); assert.equal(ideas(now)[1].deadlines.edit, dl);
  assert.equal(T.batchProgress(ideas(now), '2026-12-28').reduce((a, b) => a + b.edit.n, 0), 3);
});
