import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/task-edit.js';
import { reworkFiles, submitFiles } from '../src/task-files.js';

const T = { title: 'بنر', details: 'قديم', assignee: 'd@x', assigneeName: 'أحمد', by: 'm@x', byName: 'اسلام', brandId: 'b1', module: 'content', due: '2027-01-05', at: '2027-01-01T08:00:00.000Z', done: false };
const M = { email: 'm@x', name: 'اسلام' }, today = '2027-01-02', kinds = l => l.map(e => e.k);

test('مين يعدّل: اللي نزّلها والمدير وقائد فريقها، مش صاحبها ولا المهام الأوتوماتيك', () => {
  assert.equal(E.editBlock(T, 'm@x'), null); assert.equal(E.editBlock(T, 'z@x', { boss: true }), null); assert.equal(E.editBlock(T, 'z@x', { leads: true }), null);
  assert.ok(E.editBlock(T, 'z@x')); assert.ok(E.editBlock(T, 'd@x', { leads: true })); assert.ok(E.editBlock(null, 'm@x'));
  for (const kind of ['plan', 'handoff', 'infScripts']) assert.match(E.editBlock({ ...T, ref: { kind } }, 'm@x'), /لوحدها/);
  assert.match(E.editBlock({ ...T, done: true }, 'm@x'), /خلصت/); assert.match(E.editBlock({ ...T, done: true, cancelled: true }, 'm@x'), /اتلغت/);
  assert.equal(E.restoreBlock({ ...T, done: true, cancelled: true }, 'm@x'), null); assert.ok(E.restoreBlock(T, 'm@x')); assert.ok(E.restoreBlock({ ...T, cancelled: true }, 'd@x'));
});
test('تعديل الخصائص: اللي اتغيّر بس، وبالحدود', () => {
  assert.deepEqual(E.editPatch(T, { title: ' بنر كبير ', details: 'قديم', priority: 'high' }, { today }), { title: 'بنر كبير', priority: 'high' });
  assert.equal(E.editPatch(T, { due: '2027-01-09' }, { today }).dueMoves, 1);
  assert.throws(() => E.editPatch(T, { title: ' ' }, { today }), /عنوان/); assert.throws(() => E.editPatch(T, { due: '2027-01-01' }, { today }), /فات/);
  assert.throws(() => E.editPatch(T, { title: 'بنر' }, { today }), /مفيش/); assert.throws(() => E.editPatch(T, { priority: 'x' }, { today }));
  assert.throws(() => E.editPatch(T, { module: 'seo' }, { mods: [], today }), /القسم/); assert.equal(E.editPatch(T, { module: 'seo' }, { mods: ['seo'], today }).module, 'seo');
  assert.throws(() => E.editPatch({ ...T, ref: { label: 'منتج' } }, { module: 'seo' }, { mods: ['seo'], today }), /مربوطة/);
});
test('التوجيه: بتبدأ من الأول عند الجديد، والسجل بيفضل فيه اللي حصل عند القديم', () => {
  const t = { ...T, viewedAt: '2027-01-01T09:00:00.000Z', seenAt: '2027-01-01T10:00:00.000Z', talk: { chat: 'c', msg: 'm' } };
  const n = { ...t, ...E.assignPatch(t, { email: 's@x', name: 'سارة' }, { note: 'ابدئي بالموبايل', today, by: M }) };
  assert.equal(n.assignee, 's@x'); assert.equal(n.seenAt, null); assert.equal(n.talk, null); assert.equal(n.due, t.due);
  const log = E.nextLog(null, t, E.diffLog(t, n, M, '2027-01-02T08:00:00.000Z'));
  assert.deepEqual(kinds(log), ['new', 'view', 'got', 'assign']); assert.equal(log[2].name, 'أحمد');
  assert.deepEqual([log[3].a, log[3].b, log[3].x, log[3].name], ['أحمد', 'سارة', 'ابدئي بالموبايل', 'اسلام']);
  assert.throws(() => E.assignPatch(t, { email: 'd@x' }, { today, by: M }), /أصلًا/); assert.throws(() => E.assignPatch(t, null, { today, by: M }));
});
test('السجل: دورة الاعتماد كلها محفوظة حتى لو الأوقات اتصفّرت، ومن غير تكرار', () => {
  let t = { ...T, log: null }; const D = { email: 'd@x', name: 'أحمد' };
  let sec = 0; const at = () => new Date(Date.parse('2027-01-02T08:00:00.000Z') + ++sec * 60000).toISOString();
  const go = (who, up) => { const n = { ...t, ...up }, was = t; n.log = E.nextLog(t.log, was, E.diffLog(was, n, who, at())); t = n; };
  go(D, { files: [{ id: '1', name: 'a.png', fresh: true }] });
  let x = at(); go(D, { done: true, doneAt: x, viewedAt: x, seenAt: x, note: 'اتفضل', files: submitFiles(t.files).files });
  go(M, { done: false, doneAt: null, viewedAt: null, seenAt: null, reworkAt: at(), reworkBy: 'm@x', reworkNote: 'كبّر الخط', files: reworkFiles(t.files) });
  go(D, { files: [...t.files, { id: '2', name: 'b.png', fresh: true }] });
  x = at(); go(D, { done: true, doneAt: x, note: null, files: submitFiles(t.files).files }); go(M, { approvedAt: at(), approvedBy: 'm@x', approvedByName: 'اسلام' });
  assert.deepEqual(kinds(E.logView(t)), ['new', 'file', 'done', 'rework', 'file', 'done', 'ok']);
  assert.equal(E.logView(t)[3].name, 'اسلام'); assert.equal(E.logView(t)[3].x, 'كبّر الخط');
});
test('السجل: الإلغاء والترجيع والمهام الفرعية والميعاد، وله حد أقصى', () => {
  const c = { ...T, ...E.cancelPatch() }; assert.deepEqual(kinds(E.diffLog(T, c, M)), ['cancel']); assert.deepEqual(kinds(E.diffLog(c, { ...c, ...E.restorePatch() }, M)), ['restore']);
  assert.deepEqual(kinds(E.diffLog(T, { ...T, due: '2027-01-08', steps: [{ id: 's1', text: 'أ' }] }, M)), ['due', 'addstep']);
  assert.deepEqual(kinds(E.diffLog({ ...T, dueAsk: { due: '2027-01-09', at: 1 } }, { ...T, dueAsk: null }, M)), ['refuse']);
  const l = E.nextLog(Array.from({ length: 300 }, (_, i) => ({ at: new Date(Date.parse(T.at) + i * 6e4).toISOString(), k: i ? 'details' : 'new' })), T, []);
  assert.equal(l.length, E.LOG_MAX); assert.equal(l[0].k, 'new');
});
