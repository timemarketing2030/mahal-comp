// صورة/فيديو القطعة في خطة المحتوى: اللي ظاهر هو آخر نسخة، والتبديل وقت الاعتماد، والمعاينة (بيانات تجربة)
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, apply, COLS } from '../src/studio/engine.js';
import { storePreview } from '../src/studio/fn.js';
import { workFiles, rawFiles, fileView, inApp } from '../../src/modules/content/work-model.js';
import { mediaItems } from '../../src/modules/content/plan-model.js';

const at = m => new Date(Date.UTC(2027, 0, 2, 10, m)).toISOString();
const f = (id, m, o = {}) => ({ id: 'drive_' + id, name: id + '.png', mime: 'image/png', url: `https://drive.google.com/file/d/drive_${id}/view`, sub: 'final', at: at(m), ...o });
const ids = p => workFiles(p).map(x => x.id.replace('drive_', ''));

test('شغل القطعة: من غير شغل نهائي مفيش صورة، والخام لوحده', () => {
  assert.deepEqual(workFiles({ assets: '' }), []); assert.deepEqual(workFiles({ assets: 'x{' }), []);
  const p = { content_type: 'ريل', assets: JSON.stringify([f('r', 1, { sub: 'raw' })]) };
  assert.deepEqual(ids(p), []); assert.equal(rawFiles(p).length, 1);
});
test('شغل القطعة: اللي اتبدّل بيختفي (علامة، نفس الاسم، بعد الإرجاع، رفعة جديدة)', () => {
  const p = (l, o = {}) => ({ content_type: 'بوست', assets: JSON.stringify(l), log: '[]', ...o });
  assert.deepEqual(ids(p([f('a', 0, { old: at(1) }), f('b', 1)])), ['b']);
  assert.deepEqual(ids(p([f('a', 0, { name: 'x.png' }), f('b', 1, { name: 'x.png' })])), ['b']);
  assert.deepEqual(ids(p([f('a', 0), f('b', 40)])), ['b']);
  assert.deepEqual(ids(p([f('a', 0), f('b', 3)])), ['b', 'a'], 'مقاسين اترفعوا ورا بعض، والغلاف آخر واحد');
  assert.deepEqual(ids(p([f('a', 0), f('b', 40, { add: true })])), ['b', 'a'], 'زيادة مش بديل');
  assert.deepEqual(ids(p([f('v', 0, { mime: 'video/mp4', name: 'v.mp4' }), f('c', 90)], { content_type: 'ريل' })), ['c', 'v'], 'غلاف الريل مابيخفيش الفيديو');
});
test('الكاروسيل: الغلاف أول شريحة، والشريحة الزيادة مابتخفيش الباقي، والنسخة الكاملة بعد الإرجاع بتحل محله', () => {
  const s = [f('s1', 0), f('s2', 1)], back = JSON.stringify([{ at: at(5), by: 'x', text: 'رجّعها لـ التصميم والمونتاج — لون' }]);
  assert.deepEqual(ids({ content_type: 'كاروسيل', assets: s }), ['s1', 's2']);
  assert.deepEqual(ids({ content_type: 'كاروسيل', assets: [...s, f('s3', 50)] }), ['s1', 's2', 's3']);
  assert.deepEqual(ids({ content_type: 'كاروسيل', log: back, assets: [...s, f('n1', 50), f('n2', 51)] }), ['n1', 'n2']);
});
test('المعاينة: ملف الدرايف بمشغّله، واللي ليه معاينة أو على المنصة على طول، ولينكات السوشيال جوه المنصة', () => {
  assert.match(fileView(f('abc', 0)).embed, /\/file\/d\/drive_abc\/preview$/); assert.match(fileView(f('abc', 0)).type, /^embed/);
  const v = fileView(f('abc', 0, { view: 'https://s/v.jpg', thumb: 'https://s/t.jpg' })); assert.equal(v.url, 'https://s/v.jpg'); assert.equal(v.type, 'image/*'); assert.match(v.link, /drive\.google/);
  assert.equal(fileView({ name: 'x.mp4', id: '', url: 'https://st.x/y.mp4', mime: 'video/mp4' }).type, 'video/*');
  assert.equal(inApp('https://www.instagram.com/reel/ABC_12345/?x=1'), 'https://www.instagram.com/reel/ABC_12345/embed');
  assert.equal(inApp('https://www.tiktok.com/@a/video/7301234567890123456'), 'https://www.tiktok.com/embed/v2/7301234567890123456');
  assert.equal(inApp('https://evil.test/instagram.com/p/ABCDEF'), ''); assert.equal(inApp('javascript:alert(1)'), '');
  assert.equal(workFiles({ files_link: 'https://drive.google.com/file/d/abcdefgh/view' })[0].id, 'abcdefgh'); assert.deepEqual(workFiles({ files_link: 'https://drive.google.com/drive/folders/abcdefgh' }), []);
});

const team = [['d@x.test', 'designer'], ['w@x.test', 'writer'], ['a@x.test', 'approver']];
const base = stage => [{ id: 'team__#head', s: 'الفريق', o: 1, v: ['email', 'name', 'roles', 'active', 'dept', 'title'] }, ...team.map(([e, r], i) => ({ id: 'team__' + e, s: 'الفريق', o: i + 2, v: [e, r, r, '', '', ''] })),
  { id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS }, { id: 'ideas__M1', s: 'الأفكار', o: 2, v: COLS.map(c => ({ id: 'M1', stage, content_type: 'بوست', log: '[]' })[c] ?? '') }];
const piece = docs => Object.fromEntries(COLS.map((c, i) => [c, docs.find(d => d.id === 'ideas__M1').v[i]]));
const add = (docs, id, email, o = {}) => run(docs, 'libAdd', { id: 'M1', file_id: 'drive_' + id, name: id + '.png', mime: 'image/png', size: 9, sub: 'final', ...o }, email);
test('السيرفر: المصمم بيبدّل شغله وهو مستني الاعتماد، والقديم بيتعلّم عليه، ومش أي حد يقدر', () => {
  let d = base('final_ok'); let r = add(d, 'aaa', 'd@x.test'); assert.equal(r.ok, true, r.error); d = apply(d, r.changes);
  r = add(d, 'bbb', 'd@x.test', { swap: true, thumb: 'https://s/t.jpg' }); assert.equal(r.ok, true, r.error); d = apply(d, r.changes);
  assert.deepEqual(ids(piece(d)), ['bbb']); assert.equal(workFiles(piece(d))[0].thumb, 'https://s/t.jpg'); assert.equal(piece(d).stage, 'final_ok'); assert.match(piece(d).log, /بدّل الملف نهائي/);
  assert.equal(add(d, 'ccc', 'w@x.test').ok, false); assert.equal(add(base('ready'), 'ccc', 'd@x.test').ok, false);
});
test('السيرفر: معاينة JPEG بس، ومابياخدش لينك من الطلب', async () => {
  const jpg = Buffer.from([0xff, 0xd8, 1]).toString('base64'), saved = [], save = async (b, buf) => { saved.push(b); return 'https://ok/' + saved.length; };
  const p = { thumb: 'https://evil', view: 'https://evil', preview: { thumb: jpg, view: Buffer.from('<svg>').toString('base64') } }; await storePreview(p, save, 'b', 'e');
  assert.deepEqual(p, { thumb: 'https://ok/1' });
  const q = { preview: { thumb: jpg } }; await storePreview(q, async () => { throw new Error('x'); }, 'b', 'e'); assert.deepEqual(q, {});
});
test('المكتبة: صف الشيت بياخد معاينة القطعة', () => {
  const l = mediaItems([{ id: 'L1', file_id: 'drive_a', name: 'a', mime: 'image/png', idea_id: 'M1' }], [{ id: 'M1', assets: JSON.stringify([f('a', 0, { thumb: 'https://s/t.jpg' })]) }]);
  assert.equal(l.length, 1); assert.equal(l[0].thumb, 'https://s/t.jpg');
});
