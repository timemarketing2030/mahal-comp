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

test('قطعة من غير شغل بيبان مرجعها ويشتغل: يوتيوب وتيك توك وصورة، ولينك مالوش عرض بيتساب', async () => {
  const { lookOf, refFiles } = await import('../../src/modules/content/work-model.js');
  const yt = lookOf({ stage: 'new', link: 'https://www.youtube.com/shorts/abcdefghijk — لقطة حلوة\nhttps://example.com/x' });
  assert.equal(yt.how, 'ref'); assert.equal(yt.files.length, 1); assert.equal(yt.files[0].kind, 'video');
  assert.equal(yt.files[0].thumb, 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg'); assert.match(yt.files[0].embed, /embed\/abcdefghijk$/);
  assert.equal(refFiles({ link: 'https://www.tiktok.com/@x/video/7300000000000000001' })[0].kind, 'video');
  assert.equal(refFiles({ link: 'https://cdn.site.com/a.jpg?x=1' })[0].kind, 'image');
  assert.equal(lookOf({ stage: 'new', link: 'javascript:alert(1)' }), null);
  assert.equal(lookOf({ stage: 'final_ok', link: 'https://youtu.be/abcdefghijk', assets: JSON.stringify([{ id: 'drivefile12', name: 'a.png', mime: 'image/png', sub: 'final', at: '2026-12-30T10:00:00Z' }]) }).how, 'work');
});

test('السحب والإفلات: المرحلة الجاية والناقص زي السيرفر', async () => {
  const { nextStage, missingFor } = await import('../../src/modules/content/work-model.js');
  assert.equal(nextStage({ stage: 'final_ok' }), 'ready'); assert.equal(nextStage({ stage: 'edit', campaign: 'C1' }), 'camp_ok'); assert.equal(nextStage({ stage: 'edit' }), 'final_ok');
  assert.equal(nextStage({ stage: 'review', needs_shoot: 'لا' }), 'edit'); assert.equal(nextStage({ stage: 'script_ok', needs_shoot: 'نعم' }), 'shoot'); assert.equal(nextStage({ stage: 'published' }), '');
  assert.equal(missingFor({ stage: 'final_ok' }), ''); assert.ok(missingFor({ stage: 'ready' })); assert.ok(missingFor({ stage: 'new' })); assert.equal(missingFor({ stage: 'new', product: 'عطر' }), ''); assert.ok(missingFor({ stage: 'edit' }));
});

test('«مطلوب مني»: أفكار الفريق ثم الكامبينات ثم الخطة ثم الباقي', async () => {
  const { MINE_ORDER, mineKind } = await import('../../src/modules/content/mine.js');
  assert.deepEqual(MINE_ORDER.map(x => x[0]), ['team', 'camp', 'plan', 'rest']);
  assert.equal(mineKind({ id: 'F12', kind: 'ترند', stage: 'new' }), 'team'); assert.equal(mineKind({ id: 'C1', kind: 'حملة', campaign: 'C1', stage: 'edit' }), 'camp');
  assert.equal(mineKind({ id: 'M2701-01', kind: 'خطة', plan: '2027-01', stage: 'edit' }), 'plan'); assert.equal(mineKind({ id: 'P9', kind: 'ترند', stage: 'new' }), 'rest');
});

test('التصوير الخام بيتعتمد قبل المونتاج، وبعد المونتاج الاعتماد النهائي', async () => {
  const { lookOf, nextStage, workFiles: wf, missingFor } = await import('../../src/modules/content/work-model.js');
  const { STAGES: UI } = await import('../../src/modules/content/mine.js'), { STAGES } = await import('../src/studio/engine.js');
  assert.deepEqual(UI.raw_ok, [STAGES.raw_ok.label, STAGES.raw_ok.role]);
  const E = await import('../src/studio/engine.js'), { COLS } = E;
  const who = [['a', 'approver'], ['s', 'shooter'], ['d', 'designer']].map(([k, r], i) => ({ id: `team__${k}@x.test`, s: 'الفريق', o: i + 2, v: [`${k}@x.test`, k, r, '', '', ''] }));
  const start = o => [{ id: 'team__#head', s: 'الفريق', o: 1, v: ['email', 'name', 'roles', 'active', 'dept', 'title'] }, ...who, { id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS },
    { id: 'ideas__M1', s: 'الأفكار', o: 2, v: COLS.map(c => ({ id: 'M1', stage: 'shoot', needs_shoot: 'نعم', final_idea: 'ريل', content_type: 'ريل', log: '[]', deadlines: '{"shoot":"2099-01-02","edit":"2099-01-05"}', ...o })[c] ?? '') }];
  const get = d => { const r = d.find(x => x.id === 'ideas__M1').v; return Object.fromEntries(COLS.map((c, i) => [c, r[i]])); };
  let d = start({});
  const go = (action, p, k) => { const r = E.run(d, action, { id: 'M1', ...p }, k + '@x.test'); if (r.ok) d = E.apply(d, r.changes); return r; };
  const raw = 'https://drive.google.com/file/d/rawfile12345/view';
  assert.equal(go('advance', { fields: {} }, 's').ok, false, 'من غير تصوير مايتسلّمش');
  let r = go('advance', { fields: { files_link: raw } }, 's'); assert.equal(r.ok, true, r.error);
  assert.equal(get(d).stage, 'raw_ok'); assert.ok(JSON.parse(get(d).deadlines).raw_ok, 'ميعاد للاعتماد حتى لو القطعة قديمة');
  assert.equal(lookOf(get(d)).how, 'raw'); assert.equal(nextStage(get(d)), 'edit');
  assert.equal(go('advance', { fields: {} }, 'd').ok, false, 'المعتمد بس');
  // المصوّر يبدّل وهو مستني، والمصمم لأ
  const add = (k, id) => go('libAdd', { file_id: id, name: id + '.mp4', mime: 'video/mp4', size: 5, sub: 'raw', swap: true }, k);
  assert.equal(add('d', 'newraw1').ok, false); r = add('s', 'newraw1'); assert.equal(r.ok, true, r.error); assert.deepEqual(lookOf(get(d)).files.map(f => f.id), ['newraw1']);
  // إرجاع ثم تسليم ثم اعتماد
  r = go('sendBack', { note: 'الإضاءة' }, 'a'); assert.equal(r.ok, true, r.error); assert.equal(get(d).stage, 'shoot');
  r = go('advance', { fields: {} }, 's'); assert.equal(r.ok, true, r.error);
  r = go('advance', { fields: {} }, 'a'); assert.equal(r.ok, true, r.error); assert.equal(get(d).stage, 'edit');
  // الخام مايتحسبش نهائي
  assert.equal(wf(get(d)).length, 0); assert.ok(missingFor(get(d))); assert.equal(go('advance', { fields: {} }, 'd').ok, false);
  r = go('advance', { fields: { files_link: 'https://drive.google.com/file/d/finalfile123/view' } }, 'd'); assert.equal(r.ok, true, r.error); assert.equal(get(d).stage, 'final_ok');
  r = go('advance', { fields: {} }, 'a'); assert.equal(get(d).stage, 'ready');
});

test('شغل متسلّم بلينك فولدر: بيبان من الدرايف بعد التسليم، وقبله لأ، وفولدر القطعة نفسه مايتحسبش', async () => {
  const { lookOf } = await import('../../src/modules/content/work-model.js'), link = 'https://drive.google.com/drive/folders/abcdefghij?usp=sharing';
  const l = lookOf({ stage: 'final_ok', files_link: link }); assert.equal(l.how, 'work'); assert.equal(l.files[0].embed, 'https://drive.google.com/embeddedfolderview?id=abcdefghij#grid');
  assert.equal(lookOf({ stage: 'edit', files_link: link }), null); assert.equal(lookOf({ stage: 'final_ok', files_link: link, folder: link }), null);
  assert.equal(workFiles({ stage: 'final_ok', files_link: link, assets: JSON.stringify([f('a', 0)]) }).length, 1);
});
