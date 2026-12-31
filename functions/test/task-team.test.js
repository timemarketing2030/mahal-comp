import test from 'node:test';
import assert from 'node:assert/strict';
import { teamBlock, teamPeople, teamPatch, partPatch, teamLeft, teamDone, roomPeople, talkTo, execFollow, crewReset, crewPeople, judgeStep, MAX_TEAM } from '../src/task-crew.js';
import { canAttach, attachBlock, waitsFor } from '../src/task-files.js';
import { diffLog } from '../src/task-edit.js';
import { canPost } from '../src/chat.js';
import { seesTask, taskFollowups } from '../src/assistant.js';

const m = (email, role, more = {}) => ({ email, name: email.split('@')[0], brands: { b1: { modules: { content: role }, ...more } } });
const H = m('h@x', 'manager'), D = m('d@x', 'editor'), S = m('s@x', 'editor'), P = { email: 'p@x', name: 'p', brands: { b1: { modules: { products: 'editor' } } } }, Q = { email: 'q@x', brands: { b2: { modules: { content: 'editor' } } } };
const A = { email: 'a@x', name: 'a', isAdmin: true, brands: {} }, ALL = [H, D, S, P, Q, A];
const T = { title: 'بنر', by: 'a@x', assignee: 'd@x', assigneeName: 'd', brandId: 'b1', module: 'content', done: false, follow: 'h@x' };
const add = (to, t = T) => { const p = teamPatch(t, to, teamPeople(H, ALL, t), '2026-01-01T00:00:00Z'); return { ...t, ...p.up, p }; };

test('مين يضيف ناس على المهمة', () => {
  assert.equal(teamBlock(T, A, { boss: true }), null);
  assert.equal(teamBlock(T, H), null);
  assert.ok(teamBlock(T, D), 'المنفّذ اللي مابيقودش حد');
  assert.equal(teamBlock({ ...T, assignee: 'h@x', follow: null }, H), null);
  assert.ok(teamBlock({ ...T, done: true }, H));
  assert.ok(teamBlock({ ...T, cancelled: true }, H));
});
test('مين ينفع ينضم: أي قسم في البراند، من غير صاحبها والمتابع وبراند تاني والإدارة', () => {
  assert.deepEqual(teamPeople(H, ALL, T).map(p => p.email), ['s@x', 'p@x']);
  assert.throws(() => add(['q@x']), /دور في البراند/);
  assert.throws(() => add(Array.from({ length: MAX_TEAM + 1 }, (_, i) => i + '@x')), /أقصى/);
});
test('القايمة بتضيف وتشيل من غير ما تضيّع «خلصت»', () => {
  let t = add(['s@x']); assert.deepEqual(t.p.added.map(p => p.email), ['s@x']);
  t = { ...t, ...partPatch(t, 's@x') }; assert.equal(teamLeft(t).length, 0);
  const u = add(['s@x', 'p@x'], t); assert.ok(u.team[0].done); assert.deepEqual(teamLeft(u).map(p => p.email), ['p@x']);
  assert.deepEqual(add(['p@x'], u).p.gone.map(p => p.email), ['s@x']);
  assert.ok(!teamDone(u).team.some(p => p.done), 'رجعت للتعديل');
  assert.throws(() => partPatch(t, 'd@x')); assert.throws(() => partPatch({ ...t, done: true }, 's@x'), /اتبعتت/);
});
test('كلهم يرفعوا ويتكلموا، وماحدش فيهم يعتمد شغله', () => {
  const t = add(['s@x', 'p@x']);
  for (const e of ['d@x', 's@x', 'p@x']) assert.ok(canAttach(t, e), e);
  assert.ok(attachBlock(t, 'q@x'));
  const team = { ...t, done: true, team: [...t.team, { email: 'k@x' }] };
  assert.equal(judgeStep(team, 'k@x', { judge: true }), null);
  assert.ok(waitsFor({ ...team, reviewers: ['h@x'] }, 'h@x'));
  assert.deepEqual(talkTo(t, 'd@x').slice(0, 2), ['s@x', 'p@x']);
  assert.deepEqual(roomPeople(t, ['a@x', 'v@x']), ['d@x', 's@x', 'p@x', 'h@x', 'a@x', 'v@x']);
  assert.ok(seesTask(P, t, null)); assert.ok(!seesTask(P, T, null));
});
test('لو واحد منهم بقى صاحبها مابيتكررش', () => {
  const t = add(['s@x', 'p@x']), up = { ...execFollow(t, H), ...crewReset(t, 's@x') };
  assert.deepEqual(up.teamIds, ['p@x']);
  assert.ok(crewPeople(H, ALL, T).some(p => p.email === 's@x'));
});
test('السجل: انضم، اتشال، خلص الجزء بتاعه', () => {
  const t = add(['s@x']), me = { email: 'h@x', name: 'h' };
  assert.deepEqual(diffLog(T, { ...t, teamNote: 'موبايل' }, me).map(e => [e.k, e.b, e.x]), [['team', 's', 'موبايل']]);
  assert.deepEqual(diffLog(t, T, me).map(e => e.k), ['unteam']);
  assert.deepEqual(diffLog(t, { ...t, ...partPatch(t, 's@x') }, { email: 's@x', name: 's' }).map(e => e.k), ['part']);
});
test('تنبيه الميعاد لصاحبها وللي لسه ماخلصش', () => {
  const t = { id: 't', ...add(['s@x', 'p@x']), due: '2026-12-31' };
  const l = taskFollowups([{ ...t, ...partPatch(t, 's@x') }], '2026-12-31').notes.flatMap(x => x.to);
  assert.ok(l.includes('p@x') && l.includes('d@x') && !l.includes('s@x'), l.join());
});
test('شات مهمة مقفولة قراية بس', () => {
  const c = { members: ['s@x'], task: 't' };
  assert.ok(canPost(S, 'g~t-123456', c)); assert.ok(!canPost(S, 'g~t-123456', { ...c, closed: 'اتقفل' }));
});
