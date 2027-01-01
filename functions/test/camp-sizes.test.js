// الكامبينز: المنصات ومقاساتها، الخانات الناقصة، التعديل، والاختيار من المكتبة (بيانات تجربة)
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, apply, COLS } from '../src/studio/engine.js';
import { ratioOf, readTerms, setPlatforms, sizesFor, pieceSizes, sizeState, platformFiles, openSlots, sizeBrief } from '../src/camp-sizes.js';
import { workFiles } from '../../src/modules/content/work-model.js';
import { termsText } from '../../src/modules/content/terms-model.js';

const NOTE = 'المنصات: جوجل، سناب\nالهدف: مبيعات\nالقطع المطلوبة: 2 فيديو (9:16 + 16:9)، 1 تصميم مفرد (4:5)\nhttps://example.test/v\nكلام حر';
const ids = l => l.map(s => s.ratio);

test('المقاس بيتقري من أبعاد الملف، وغير المعروف فاضي', () => {
  assert.equal(ratioOf(1080, 1920), '9:16'); assert.equal(ratioOf(3840, 2160), '16:9'); assert.equal(ratioOf(1200, 628), '1.91:1');
  assert.equal(ratioOf(1080, 1350), '4:5'); assert.equal(ratioOf(500, 500), '1:1'); assert.equal(ratioOf(900, 300), ''); assert.equal(ratioOf(0, 0), '');
});
test('ملاحظة الكامبين: المنصات والقطع واللينكات بتتقري، وتبديل المنصات مابيلمسش الباقي', () => {
  const t = readTerms(NOTE);
  assert.deepEqual(t.platforms, ['google', 'snap']); assert.deepEqual(t.need.map(x => [x.type, x.n]), [['فيديو', 2], ['تصميم مفرد', 1]]);
  assert.deepEqual(t.links, ['https://example.test/v']); assert.equal(t.rest, 'كلام حر');
  const n = setPlatforms(NOTE, ['tiktok']); assert.deepEqual(readTerms(n).platforms, ['tiktok']); assert.match(n, /كلام حر/); assert.equal((n.match(/المنصات:/g) || []).length, 1);
  assert.deepEqual(readTerms('').platforms, []);
});
test('المقاسات من المنصات: المشترك مرة واحدة، وجوجل محتاج 3', () => {
  assert.deepEqual(ids(sizesFor(['google', 'snap'], 'فيديو')).sort(), ['16:9', '1:1', '9:16']);
  assert.deepEqual(sizesFor(['google', 'snap'], 'فيديو').find(s => s.ratio === '9:16').platforms, ['جوجل', 'سناب']);
  assert.deepEqual(ids(sizesFor(['snap', 'tiktok'], 'فيديو')), ['9:16']);
  const st = sizeState(pieceSizes({ note: NOTE }, 'فيديو'), [{ ratio: '9:16' }, { ratio: '' }]); assert.deepEqual(ids(st.missing).sort(), ['16:9', '1:1']); assert.equal(st.unknown, 1);
  const pf = platformFiles({ note: NOTE }, 'فيديو', [{ id: 'a', ratio: '9:16' }]); assert.equal(pf.find(x => x.name === 'سناب').missing.length, 0); assert.equal(pf.find(x => x.name === 'جوجل').missing.length, 2);
  assert.match(sizeBrief({ note: NOTE }, 'فيديو', 'shooter').join(' '), /بالعرض/); assert.match(sizeBrief({ note: NOTE }, 'فيديو', 'designer').join(' '), /1920×1080/);
});
test('القطع المطلوبة اللي ماتبدأتش بتبان خانات، والمرفوضة ماتتحسبش', () => {
  assert.deepEqual(openSlots({ note: NOTE }, [{ content_type: 'فيديو', stage: 'edit' }, { content_type: 'تصميم مفرد', stage: 'archived' }]).map(x => [x.type, x.left]), [['فيديو', 1], ['تصميم مفرد', 1]]);
});
test('فورم الشروط: المنصات سطر، ومقاسات القطعة مع بعض', () => {
  const t = readTerms(termsText({}, { 'فيديو': { n: 1, size: '' } }, '', ['google'])); assert.deepEqual(t.platforms, ['google']); assert.equal(t.need[0].type, 'فيديو');
});

const team = [['a@x.test', 'admin'], ['d@x.test', 'designer'], ['s@x.test', 'shooter']];
const start = () => [{ id: 'team__#head', s: 'الفريق', o: 1, v: ['email', 'name', 'roles', 'active', 'dept', 'title'] }, ...team.map(([e, r], i) => ({ id: 'team__' + e, s: 'الفريق', o: i + 2, v: [e, r, r, '', '', ''] })), { id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS }];
const go = (docs, action, p, email = 'a@x.test') => { const r = run(docs, action, p, email); assert.equal(r.ok, true, r.error); return [apply(docs, r.changes), r.data]; };
const piece = (docs, id) => { const d = docs.find(x => x.s === 'الأفكار' && x.v[0] === id); return Object.fromEntries(COLS.map((c, i) => [c, d.v[i]])); };
const camp = () => { const [d, r] = go(start(), 'campCreate', { name: 'تجربة', due: '2027-03-01', note: NOTE }); return [d, r.id]; };
const pick = { file_id: 'FILE_12345', name: 'قديم', mime: 'video/mp4', url: 'https://drive.google.com/file/d/FILE_12345/view', ratio: '9:16' };

test('قطعة من المكتبة: تعديل للمصمم على طول، زي ما هو لاعتماد الإعلانات، وشبهه بريف بمرجع', () => {
  const [d, id] = camp(), make = (mode, x = {}) => { const [e, o] = go(d, 'campAdd', { campaign: id, summary: 'قطعة', content_type: 'فيديو', pick, mode, ...x }); return piece(e, o.id); };
  assert.match(run(d, 'campAdd', { campaign: id, summary: 'x', pick, mode: 'edit' }, 'a@x.test').error, /التعديل المطلوب/);
  const e = make('edit', { how_to_apply: 'قصّر البداية' }); assert.equal(e.stage, 'edit'); assert.equal(JSON.parse(e.assets)[0].sub, 'raw'); assert.equal(JSON.parse(e.assets)[0].lib, true);
  const u = make('use'); assert.equal(u.stage, 'camp_ok'); assert.equal(workFiles(u)[0].ratio, '9:16');
  const l = make('like'); assert.equal(l.stage, 'brief'); assert.equal(l.link, pick.url); assert.equal(l.assets, '');
  assert.match(run(d, 'campAdd', { campaign: id, summary: 'x', pick: { url: 'javascript:1' }, mode: 'use' }, 'a@x.test').error, /لينك/);
});
test('تعديل الكامبين: الميعاد بيحرّك القطع اللي عليه بس، والمصمم مايقدرش يعدّل', () => {
  let [d, id] = camp(), a, b; [d, a] = go(d, 'campAdd', { campaign: id, summary: 'على الميعاد', content_type: 'فيديو', due: '2027-03-01' }); [d, b] = go(d, 'campAdd', { campaign: id, summary: 'ميعاد تاني', content_type: 'فيديو', due: '2027-02-20' });
  assert.match(run(d, 'campEdit', { id, name: 'x' }, 'd@x.test').error, /للإدارة/);
  const [e, r] = go(d, 'campEdit', { id, name: 'اسم جديد', due: '2027-04-01', note: setPlatforms(NOTE, ['meta']) }), c = r.campaigns.find(x => x.id === id);
  assert.equal(c.name, 'اسم جديد'); assert.match(String(c.due), /2027-04-01/); assert.deepEqual(readTerms(c.note).platforms, ['meta']);
  assert.match(String(piece(e, a.id).publish_date), /2027-04-01/); assert.match(String(piece(e, b.id).publish_date), /2027-02-20/);
});
test('تبديل مقاس واحد بيسيب باقي المقاسات، والمصمم يرفع الناقص وهي مستنية الاعتماد', () => {
  let [d, id] = camp(), o; [d, o] = go(d, 'campAdd', { campaign: id, summary: 'قطعة', content_type: 'فيديو', pick, mode: 'edit', how_to_apply: 'قص' });
  const up = (f, ratio, x = {}) => { [d] = go(d, 'libAdd', { id: o.id, file_id: f, name: f + '.mp4', mime: 'video/mp4', size: 5, sub: 'final', ratio, ...x }, 'd@x.test'); };
  up('TALL_00001', '9:16'); up('WIDE_00001', '16:9'); up('TALL_00002', '9:16', { swap: true, same: true });
  assert.deepEqual(workFiles(piece(d, o.id)).map(f => f.ratio).sort(), ['16:9', '9:16']);
  [d] = go(d, 'advance', { id: o.id, fields: {} }, 'd@x.test'); assert.equal(piece(d, o.id).stage, 'camp_ok');
  up('SQUARE_0001', '1:1'); assert.deepEqual(workFiles(piece(d, o.id)).map(f => f.ratio).sort(), ['16:9', '1:1', '9:16']);
  assert.equal(run(d, 'libAdd', { id: o.id, file_id: 'X_0000001', name: 'x', mime: 'video/mp4', size: 1, sub: 'final' }, 's@x.test').ok, false);
});
