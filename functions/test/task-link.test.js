import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canStart, linkBlock, withKid, openKids, kidLine, MAX_KIDS } from '../src/task-link.js';
import { taskStage } from '../src/task-stage.js';

const P = { id: 'p', title: 'جهّز الكامبين', assignee: 'mgr@x', by: 'boss@x', at: '2026-12-28T06:00:00Z' };
const K = { id: 'k', title: 'صمّم الصور', assignee: 'des@x', assigneeName: 'المصمم', by: 'mgr@x', at: '2026-12-28T07:00:00Z', due: '2026-12-30' };

test('شغال عليها: صاحبها بس وهي مفتوحة', () => {
  assert.equal(canStart(P, 'mgr@x'), true);
  assert.equal(canStart(P, 'boss@x'), false);
  assert.equal(canStart({ ...P, done: true }, 'mgr@x'), false);
  const s = taskStage({ ...P, viewedAt: P.at, seenAt: P.at, startedAt: '2026-12-28T08:00:00Z' });
  assert.equal(s.key, 'doing'); assert.equal(s.label, 'شغال عليها'); assert.equal(s.since, Date.parse('2026-12-28T08:00:00Z'));
});

test('الربط: مهمة نزّلها هو على غيره، وتحت مهمة عليه', () => {
  assert.equal(linkBlock(P, K, 'mgr@x'), null);
  assert.match(linkBlock(P, K, 'boss@x'), /مش عليك/);
  assert.match(linkBlock(P, { ...K, by: 'boss@x' }, 'mgr@x'), /وزّعتها/);
  assert.match(linkBlock(P, { ...K, assignee: 'mgr@x' }, 'mgr@x'), /وزّعتها/);
  assert.match(linkBlock({ ...P, done: true }, K, 'mgr@x'), /اتقفلت/);
  assert.match(linkBlock(P, { ...K, done: true }, 'mgr@x'), /اتقفلت/);
  assert.match(linkBlock(P, { ...K, parentId: 'z' }, 'mgr@x'), /تانية/);
  assert.match(linkBlock(P, { ...K, ref: { kind: 'handoff' } }, 'mgr@x'), /لوحدها/);
  assert.match(linkBlock(P, K, 'mgr@x', ['k']), /بالعكس/);
  assert.match(linkBlock({ ...P, kids: Array.from({ length: MAX_KIDS }, (_, i) => ({ id: 'x' + i })) }, K, 'mgr@x'), /أقصى/);
  assert.match(linkBlock(null, K, 'mgr@x'), /مش عليك/);
});

test('حالة الموزّعة بتبان في الأصلية من غير تكرار', () => {
  const base = { ...P, seenAt: P.at, kids: withKid(null, K) };
  assert.equal(base.kids[0].key, 'new');
  const s = taskStage(base); assert.equal(s.key, 'doing'); assert.match(s.label, /0 من 1/); assert.match(s.at, /صمّم الصور.*المصمم/);
  const fin = { ...base, kids: withKid(base.kids, { ...K, done: true, doneAt: P.at }) };
  assert.equal(fin.kids.length, 1); assert.equal(openKids(fin).length, 0); assert.match(taskStage(fin).label, /فاضل يقفلها/);
  assert.equal(taskStage({ ...base, kids: [{ ...kidLine(K), key: 'cancelled' }] }).key, 'got');
});

test('رجعت للتعديل: لازم يستلمها ويبدأ من الأول، والمربوط مابيضيعش', () => {
  const t = { ...P, reworkAt: '2026-12-28T09:00:00Z', seenAt: null, viewedAt: null, startedAt: null, kids: [kidLine({ ...K, done: true })] };
  assert.equal(taskStage(t).key, 'new');
});
test('مهمة خطة المحتوى بتودّي على الاستوديو: التنفيذ لـ«مطلوب مني» والخطة نفسها للخطة', async () => {
  const { planHref, planLabel } = await import('../src/task-link.js'), t = (k, x = {}) => ({ id: `plan~b1~2027-01~${k}~d@x.test`, brandId: 'b1', ref: { kind: 'plan' }, ...x });
  assert.equal(planHref(t('b1-edit')), '#/b1/content/content:content-mine'); assert.equal(planHref(t('plan_review')), '#/b1/content/content:content-plan');
  assert.match(planLabel(t('b2-edit')), /ارفعه/); assert.match(planLabel(t('b2-final_ok')), /اعتمده/); assert.match(planLabel(t('b2-raw_ok')), /اعتمده/); assert.match(planLabel(t('plan_ok')), /الخطة/);
  assert.equal(planHref(t('b1-edit', { ref: { kind: 'note' } })), '');
});
