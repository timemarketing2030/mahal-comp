import test from 'node:test'; import assert from 'node:assert/strict';
import * as F from '../src/task-files.js'; import { slotName, driveFiles, rowId } from '../src/task-land.js'; import { linkFiles, pullBytes, copyOnDrive } from '../src/drive-pull.js';
const DIR = 'https://drive.google.com/drive/folders/abcdefgh123?usp=drive_link', row = (id, name, more = {}) => ({ id, name, type: 'image/png', size: 10, w: 100, h: 50, path: '', ...more });

test('لينك الدرايف بيتعرف: ملف أو فولدر، والباقي لأ', () => {
  for (const u of [DIR, 'https://drive.google.com/drive/u/1/folders/abcdefgh123', 'https://drive.google.com/file/d/abcdefgh123/view', 'https://drive.google.com/open?id=abcdefgh123']) assert.equal(F.driveRef(u), 'abcdefgh123');
  for (const u of ['https://docs.google.com/spreadsheets/d/abcdefgh123/edit', 'https://drive.google.com.evil.com/file/d/abcdefgh123', 'https://drive.google.com/drive/my-drive', '']) assert.equal(F.driveRef(u), '');
  assert.equal(F.urlBlock(DIR), null); assert.equal(F.urlBlock('https://docs.google.com/spreadsheets/d/x'), null); assert.ok(F.urlBlock('https://we.tl/t-abc')); assert.ok(F.urlBlock('https://www.dropbox.com/s/x')); assert.ok(F.urlBlock('http://a.com'));
});
test('المقاس من الاسم', () => { assert.equal(slotName('/Mobile.png'), 'mobile'); assert.equal(slotName('/pc.png'), 'desktop'); assert.equal(slotName('موبايل/1.jpg'), 'mobile'); assert.equal(slotName('/1.png'), ''); assert.equal(slotName('pc/mobile.png'), ''); });
test('ملفات اللينك: المقفول بيترفض، والكبير بيفضل على الدرايف، والممنوع بيتساب', async () => {
  const say = r => async () => r;
  await assert.rejects(linkFiles(DIR, 'a@x', [], say({ ok: false, code: 'closed' })), /أي شخص لديه الرابط/);
  await assert.rejects(linkFiles(DIR, 'a@x', [], say(undefined)), /ماردّش صح/); await assert.rejects(linkFiles(DIR, 'a@x', [], say({ ok: true, files: [] })), /مافيهوش/);
  let sent; const r = await linkFiles(DIR, 'a@x', [{ src: 'file-one' }], async b => { sent = b; return { ok: true, files: [row('file-one', 'a.png'), row('file-two', 'b.psd', { type: 'image/vnd.adobe.photoshop' }), row('file-big', 'v.mp4', { type: 'video/mp4', size: F.MAX_TASK_FILE + 1 }), row('file-exe', 'x.exe')] }; });
  assert.deepEqual(sent, { action: 'driveList', id: 'abcdefgh123', for: 'a@x' }); assert.deepEqual(r.rows.map(x => [x.id, x.type, !!x.big]), [['file-two', 'application/octet-stream', false], ['file-big', 'video/mp4', true]]); assert.deepEqual(r.skip, ['x.exe']);
  assert.throws(() => F.pullRows([row('file-one', 'a')], [{ src: 'file-one' }]), /بالفعل/); assert.throws(() => F.pullRows(Array.from({ length: 31 }, (_, i) => row('file-' + i + 'x', 'a' + i))), /كتير/);
});
test('السحب حتت، والحتة الناقصة بتتعاد', async () => {
  const size = F.PART + 3, got = []; let bad = 1;
  const thumb = await pullBytes({ id: 'x', size }, async (i, b) => got.push([i, b.length]), async b => (b.start && bad-- > 0 ? { ok: false } : { ok: true, data: Buffer.alloc(b.end - b.start + 1).toString('base64'), ...(b.thumb ? { thumb: 'aGk=' } : {}) }));
  assert.deepEqual(got, [[0, F.PART], [1, 3]]); assert.equal(thumb.toString(), 'hi'); await assert.rejects(pullBytes({ id: 'x', size: 5 }, () => {}, async () => ({ ok: true, data: '' })), /مااتسحبش/);
  await assert.rejects(copyOnDrive({ id: 'x' }, async () => ({ ok: false, error: 'لأ' })), /لأ/);
});
test('الملفات بتاخد مكان اللينك مع آخر ملف بس', () => {
  const L = { id: 'L', type: 'link', url: DIR, fresh: true }, a = { id: '1', src: 'aaaaaa' }, b = { id: '2', src: 'bbbbbb' }; assert.ok(F.pullable(L)); assert.ok(!F.pullable({ ...L, src: 'z' }));
  const one = F.addPulled([L], a, 'L', false); assert.deepEqual(one.map(x => x.id), ['L', '1']); const two = F.addPulled(one, b, 'L', true); assert.deepEqual(two.map(x => [x.id, x.fresh]), [['1', true], ['2', true]]);
  assert.equal(F.addPulled(two, b, 'L', true).length, 2); const { fresh, ...old } = L; assert.deepEqual(F.addPulled([{ ...old, redo: true }], a, 'L', true).map(x => [x.fresh, x.redo]), [[undefined, true]]);
});
test('المعتمد يقدر يسحب وهي مستنية اعتماده، وبعد الاعتماد لأ', () => {
  const t = { assignee: 'd', by: 'b', done: true, reviewers: ['r'] }; for (const e of ['d', 'b', 'r']) assert.equal(F.pullBlock(t, e), null); assert.ok(F.pullBlock(t, 'z')); assert.equal(F.pullBlock(t, 'z', true), null); assert.ok(F.pullBlock({ ...t, approvedAt: 1 }, 'b'));
});
test('الكبير اللي على الدرايف ليه نسخة في فولدر البراند، واللينك العادي لأ', () => {
  const files = [{ id: 'a', type: 'link', src: 'x', url: 'https://drive.google.com/file/d/abcdefgh123/view' }, { id: 'b', type: 'link', url: 'https://youtu.be/dQw4w9WgXcQ' }];
  assert.deepEqual(driveFiles({ files, landed: { state: 'done', kind: 'library', task: 't', undo: { ids: files.map(f => rowId('t', f)) } } }).map(f => f.id), ['a']);
});
