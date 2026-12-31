import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeStep, waitsCrew, turnOf, followFor, followBlock, execBlock, crewPeople, crewReset, execFollow, talkTo, talkBlock } from '../src/task-crew.js';
import { waitsFor } from '../src/task-files.js';
import { assignPatch, diffLog } from '../src/task-edit.js';
import { taskStage } from '../src/task-stage.js';
import { prepareTasks, seesTask } from '../src/assistant.js';

const C = (r, more = {}) => ({ b1: { modules: { content: r }, ...more } });
const M = [{ email: 'boss@x', name: 'مدير', isAdmin: true, brands: C('manager') }, { email: 'own@x', isOwner: true, brands: C('manager') }, { email: 'sec@x', name: 'مدير القسم', brands: C('manager') }, { email: 'bm@x', name: 'مدير البراند', brands: { b1: { manager: true, modules: {} } } },
  { email: 'fol@x', name: 'متابع', brands: C('editor', { follower: true }) }, { email: 'a@x', name: 'أحمد', brands: C('editor') }, { email: 'seo@x', name: 'سيو', brands: { b1: { modules: { seo: 'editor' } } } }];
const by = e => M.find(m => m.email === e), T = { by: 'boss@x', byName: 'مدير', assignee: 'fol@x', assigneeName: 'متابع', brandId: 'b1', module: 'content', at: '2027-01-01T08:00:00Z' };

test('ضيف منفّذ: صاحبها بيبقى المتابع، ومين يقدر يضيف مين', () => {
  assert.equal(execBlock(T, 'fol@x'), null); assert.match(execBlock(T, 'a@x'), /مش موجودة/); assert.match(execBlock({ ...T, done: true }, 'fol@x'), /للاعتماد/); assert.match(execBlock({ ...T, ref: { kind: 'plan' } }, 'fol@x'), /مكان الشغل/);
  assert.deepEqual(crewPeople(by('fol@x'), M, T).map(m => m.email), ['sec@x', 'a@x']);
  assert.deepEqual(crewPeople(by('a@x'), M, { ...T, assignee: 'a@x' }), []); // موظف من غير دور قيادي مايوزّعش على زمايله
  const t = { ...T, ...assignPatch(T, by('a@x'), { by: by('fol@x'), today: '2027-01-01', note: 'مقاس واحد' }), ...crewReset(T, 'a@x'), ...execFollow(T, by('fol@x')) };
  assert.equal(t.follow, 'fol@x'); assert.equal(t.assignee, 'a@x');
  assert.match(execBlock(t, 'a@x'), /هو اللي يغيّر/); assert.equal(execBlock(t, 'fol@x'), null);
  assert.deepEqual(diffLog(T, t, by('fol@x')).map(e => e.k), ['exec']);
  const back = { ...t, ...assignPatch(t, by('fol@x'), { by: by('fol@x'), today: '2027-01-01' }), ...crewReset(t, 'fol@x') };
  assert.equal(back.follow, null); assert.deepEqual(diffLog(t, back, by('fol@x')).map(e => e.k), ['unexec']);
  assert.deepEqual(execFollow({ ...T, by: 'fol@x' }, by('fol@x')), {}); // منزّلها لنفسه: بيعتمد كصاحبها
});
test('الاعتماد مرحلتين: المتابع ثم اللي نزّلها', () => {
  const t = { ...T, assignee: 'a@x', assigneeName: 'أحمد', follow: 'fol@x', followName: 'متابع', done: true, doneAt: '2027-01-02T08:00:00Z' }, ok = { ...t, followOkAt: '2027-01-02T09:00:00Z' };
  assert.equal(judgeStep(t, 'fol@x'), 'follow'); assert.equal(judgeStep(t, 'sec@x', { judge: true }), 'follow'); assert.equal(judgeStep(t, 'boss@x'), 'final'); assert.equal(judgeStep(t, 'a@x', { judge: true }), null);
  assert.equal(judgeStep(ok, 'fol@x'), null); assert.equal(judgeStep(ok, 'sec@x', { judge: true }), null); assert.equal(judgeStep(ok, 'boss@x'), 'final'); assert.equal(judgeStep({ ...ok, approvedAt: 'x' }, 'boss@x'), null);
  assert.equal(judgeStep({ ...t, by: 'system' }, 'fol@x'), 'final'); // مفيش حد بعده
  assert.ok(waitsCrew(t, 'fol@x') && !waitsFor(t, 'boss@x') && waitsFor(ok, 'boss@x') && !waitsFor(ok, 'fol@x'));
  assert.deepEqual([{ ...t, done: false }, t, ok].map(x => turnOf(x).email), ['a@x', 'fol@x', 'boss@x']); assert.equal(turnOf({ ...ok, approvedAt: 'x' }), null);
  assert.equal(taskStage(t).at, 'متابع'); assert.equal(taskStage(ok).at, 'مدير');
  assert.equal(judgeStep({ ...T, done: true }, 'sec@x', { judge: true }), 'final'); assert.equal(judgeStep({ ...T, done: true }, 'x@x'), null); // من غير متابع زي الأول
});
test('يتابعها مدير القسم', () => {
  const t = { by: 'boss@x', assignee: 'a@x', brandId: 'b1', module: 'content' };
  assert.equal(followFor(M, t).email, 'sec@x'); assert.equal(followFor(M, { ...t, module: 'seo' }).email, 'bm@x'); assert.equal(followFor(M, { ...t, by: 'sec@x' }).email, 'bm@x'); assert.equal(followFor(M, { ...t, brandId: null }), null);
  const p = prepareTasks(by('boss@x'), M, [{ id: 'b1', name: 'ب' }], { tasks: [{ assignee: 'a@x', title: 'بنر', brandId: 'b1', module: 'content', follow: true }, { assignee: 'a@x', title: 'عادية', brandId: 'b1', module: 'content' }] });
  assert.equal(p[0].follow, 'sec@x'); assert.ok(!('follow' in p[1])); assert.ok(seesTask(by('seo@x'), { ...t, follow: 'seo@x' })); assert.ok(!seesTask(by('seo@x'), t));
  assert.match(followBlock(t, 'a@x'), /بيحددها/); assert.equal(followBlock(t, 'boss@x'), null);
});
test('شات المهمة: بينبّه مين وبيقفل إمتى', () => {
  const t = { ...T, assignee: 'a@x', follow: 'fol@x' };
  assert.deepEqual(talkTo(t, 'a@x'), ['fol@x']); assert.deepEqual(talkTo({ ...t, talkers: ['boss@x'] }, 'a@x'), ['fol@x', 'boss@x']); assert.deepEqual(talkTo({ ...t, done: true, followOkAt: 'x' }, 'fol@x'), ['a@x', 'boss@x']); assert.deepEqual(talkTo(T, 'fol@x'), ['boss@x']);
  assert.equal(talkBlock(t), null); assert.match(talkBlock({ ...t, approvedAt: 'x' }), /محفوظ/);
});
