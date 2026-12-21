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
