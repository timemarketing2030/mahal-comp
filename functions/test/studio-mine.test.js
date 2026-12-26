import test from 'node:test';
import assert from 'node:assert/strict';

test('صفوف شيت الأفكار بتتحول لقطع، والعناوين من أول صف', async () => {
  globalThis.document ??= { createElement: () => ({}) };
  const { piecesFrom, rolesOf } = await import('../../src/modules/content/mine.js');
  const rows = [{ o: 2, v: ['I2', '', '', '', '', '', '', 'فكرة', '', 'brief', '2026-12-20', '', '', '', '', '', 'ريل', '', '', '', '', '', '', '', '', '', '', '{"brief":"2026-12-22"}'] },
    { o: 0, v: ['id', 'created_at', 'created_by_email', 'created_by_name', 'kind', 'source_platform', 'link', 'summary', 'how_to_apply', 'stage', 'stage_since', 'decision', 'decision_note', 'final_idea', 'merged_from', 'merged_into', 'content_type', 'needs_shoot', 'brief', 'script', 'review_note', 'files_link', 'publish_date', 'post_link', 'updated_at', 'log', 'product', 'deadlines'] },
    { o: 3, v: [''] }];
  const p = piecesFrom(rows);
  assert.equal(p.length, 1);
  assert.equal(p[0].stage, 'brief'); assert.equal(p[0].content_type, 'ريل'); assert.equal(p[0].deadlines.brief, '2026-12-22');
  assert.deepEqual(rolesOf({ v: ['a', 'b', 'manager, member'] }), ['manager', 'member']);
});

test('مدير النظام: اللي مش بدوره بيتعدّ «واقف عند غيره» باسم صاحب المرحلة', async () => {
  globalThis.document ??= { createElement: () => ({}) };
  const { splitMine, waitingBy } = await import('../../src/modules/content/mine.js');
  const L = [{ id: 1, stage: 'new' }, { id: 2, stage: 'plan_review' }, { id: 3, stage: 'plan_review' }];
  const a = splitMine(L, ['admin']);
  assert.equal(a.own.length, 0);
  assert.deepEqual(waitingBy(a.others, [{ name: 'س', roles: ['reviewer'] }]).map(x => [x.stage, x.n, x.who]), [['new', 1, []], ['plan_review', 2, ['س']]]);
  assert.deepEqual(splitMine(L, ['admin', 'approver']).own.map(p => p.id), [1]);
  const m = splitMine(L.filter(p => p.stage === 'plan_review'), ['reviewer']);
  assert.equal(m.own.length, 2); assert.equal(m.others.length, 0);
});
