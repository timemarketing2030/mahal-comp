import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/task-files.js';
import { taskCard, taskTalkText } from '../src/chat.js';

const T = { assignee: 'd@x', by: 'm@x', brandId: 'b1', module: 'content' };
test('مين يرفع: صاحب المهمة وهي مفتوحة بس، ومش مهام ليها قفل خاص', () => {
  assert.equal(F.attachBlock(T, 'd@x'), null);
  assert.ok(F.attachBlock(T, 'm@x')); assert.ok(F.attachBlock(null, 'd@x'));
  assert.match(F.attachBlock({ ...T, done: true }, 'd@x'), /رجّعها مفتوحة/);
  assert.match(F.attachBlock({ ...T, done: true, approvedAt: 1 }, 'd@x'), /اتعتمد/);
  for (const kind of ['handoff', 'plan', 'socialHand']) assert.ok(F.attachBlock({ ...T, ref: { kind } }, 'd@x'));
});
test('الملف: الحجم والنوع واللينك والحتت', () => {
  assert.equal(F.fileBlock({ name: 'a.psd', type: '', size: 5 }), null);
  assert.ok(F.fileBlock({ name: 'a.html', type: 'text/html', size: 5 })); assert.ok(F.fileBlock({ name: 'a.png', size: 0 }));
  assert.match(F.fileBlock({ name: 'a.mp4', size: F.MAX_TASK_FILE + 1 }), /الدرايف/);
  assert.equal(F.partsOf(1), 1); assert.equal(F.partsOf(F.PART), 1); assert.equal(F.partsOf(F.PART + 1), 2); assert.ok(F.partsOf(F.MAX_TASK_FILE) <= 32);
  assert.equal(F.cleanUrl('https://drive.google.com/x'), 'https://drive.google.com/x');
  for (const u of ['javascript:alert(1)', 'http://a.com', 'https://localhost', '']) assert.equal(F.cleanUrl(u), '');
});
test('رفع ← تعديل على ملف واحد ← رفع بديل: المعلّم بس بيتمسح', () => {
  let l = F.addFile(F.addFile([], { id: 'a' }), { id: 'b' });
  let s = F.submitFiles(l); assert.equal(s.gone.length, 0); assert.equal(s.files.length, 2);
  l = F.reworkFiles(s.files, ['b']); assert.deepEqual(l, [{ id: 'a' }, { id: 'b', redo: true }]);
  assert.equal(F.swapPending(l), true);
  l = F.addFile(l, { id: 'c' }); assert.equal(F.swapPending(l), false);
  s = F.submitFiles(l); assert.deepEqual(s.gone.map(f => f.id), ['b']); assert.deepEqual(s.files, [{ id: 'a' }, { id: 'c', fresh: true }]);
});
test('من غير تعليم: الكل محتاج بديل، ولو مارفعش جديد القديم بيفضل', () => {
  const l = F.reworkFiles([{ id: 'a', fresh: true }, { id: 'b' }], ['مش موجود']);
  assert.ok(l.every(f => f.redo && !f.fresh));
  const s = F.submitFiles(l); assert.equal(s.gone.length, 0); assert.deepEqual(s.files, [{ id: 'a' }, { id: 'b' }]);
  assert.throws(() => F.addFile(Array(F.MAX_TASK_FILES).fill({}), {}));
});
test('المعتمد: اللي نزّلها + مدير القسم، وإلا مدير البراند، وإلا مدير النظام', () => {
  const M = [{ email: 'd@x', brands: { b1: { modules: { content: 'member' } } } }, { email: 'lead@x', brands: { b1: { modules: { content: 'manager' } } } }, { email: 'bm@x', brands: { b1: { manager: true } } }, { email: 'other@x', brands: { b2: { manager: true } } }, { email: 'ad@x', isAdmin: true }];
  assert.deepEqual(F.reviewersOf(M, T), ['m@x', 'lead@x']);
  assert.deepEqual(F.reviewersOf(M, { ...T, module: 'seo' }), ['m@x', 'bm@x']);
  assert.deepEqual(F.reviewersOf(M, { ...T, by: 'system', module: null }), ['bm@x']);
  assert.deepEqual(F.reviewersOf(M, { assignee: 'd@x', by: 'd@x' }), ['ad@x']);
  const t = { ...T, done: true, reviewers: ['lead@x'] };
  assert.ok(F.waitsFor(t, 'lead@x') && F.waitsFor(t, 'm@x')); assert.ok(!F.waitsFor(t, 'bm@x') && !F.waitsFor(t, 'd@x') && !F.waitsFor({ ...t, approvedAt: 1 }, 'm@x'));
});
test('كارت الشات: عدد الملفات بس من غير لينكاتها', () => {
  assert.equal(taskCard({ ...T, id: '1', files: [{ url: 'x' }] }).files, 1); assert.equal('files' in taskCard({ ...T, id: '1' }), false);
  assert.match(taskTalkText('done', { files: 2 }), /رفعت الشغل/); assert.match(taskTalkText('done'), /خلّصت/);
});
test('لينك بيتعرض جوه الكارت: ملف درايف ويوتيوب بس', () => {
  assert.equal(F.embedUrl('https://drive.google.com/file/d/abc123XYZ/view?usp=sharing'), 'https://drive.google.com/file/d/abc123XYZ/preview');
  assert.equal(F.embedUrl('https://drive.google.com/open?id=abc123XYZ'), 'https://drive.google.com/file/d/abc123XYZ/preview');
  for (const u of ['https://youtu.be/dQw4w9WgXcQ?t=3', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ']) assert.equal(F.embedUrl(u), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  for (const u of ['https://drive.google.com/drive/folders/abc123XYZ', 'https://evil.com/file/d/abc123XYZ', 'https://drive.google.com.evil.com/file/d/abc123XYZ', 'javascript:1', 'https://youtube.com/@x']) assert.equal(F.embedUrl(u), '');
});
