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

test('قطع الخطة في المراجعة أو الاعتماد بتتجمع في مهمة واحدة للشهر، ومقسومة تصميم وتصوير', async () => {
  globalThis.document ??= { createElement: () => ({}) };
  const { planGroups, myCount, COLS } = await import('../../src/modules/content/mine.js');
  const P = (id, needs_shoot, stage = 'plan_review') => ({ id, plan: "'2027-02", needs_shoot, stage, deadlines: { plan_review: '2027-01-13' } });
  const L = [P(1, 'لا'), P(2, 'لا'), P(3, 'نعم'), { id: 4, stage: 'shoot' }];
  const g = planGroups(L, '2027-01-12');
  assert.equal(g.length, 1);
  assert.deepEqual([g[0].n, g[0].design, g[0].shoot, g[0].late, g[0].due], [3, 2, 1, false, '2027-01-13']);
  assert.equal(g[0].title, 'راجع خطة فبراير 2027 (3 قطع)');
  assert.equal(planGroups(L, '2027-01-14')[0].late, true);
  assert.equal(planGroups(L.map(p => ({ ...p, stage: 'edit' }))).length, 0);

  // عدّاد «صفحتي» والتودو: الخطة كلها = 1، وقطعة التصوير لوحدها
  const row = (o, x) => ({ id: 'r' + o, s: 'الأفكار', o, v: COLS.map(c => c === 'deadlines' ? JSON.stringify(x[c] || {}) : x[c] ?? '') });
  const rows = [{ id: 'h', s: 'الأفكار', o: 1, v: COLS }, ...L.map((p, i) => row(i + 2, { ...p, final_idea: 'ق' + p.id })), { id: 'team__m@x', s: 'الفريق', o: 2, v: ['m@x', 'م', 'reviewer,shooter', 'نعم'] }];
  const store = { mwhere: async (b, m, c, f, v) => rows.filter(r => r[f] === v), mdocs: async () => rows };
  const c = await myCount(store, 'm@x', { id: 'b', modules: { content: { native: true } } });
  assert.equal(c.n, 2); assert.equal(c.plans, 1);
  assert.match(c.list[0].text, /راجع خطة فبراير 2027/); assert.equal(c.list[1].text, 'ق4');
});
