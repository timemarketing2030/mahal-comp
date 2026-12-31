import test from 'node:test';
import assert from 'node:assert/strict';
import { run, apply, stageMoves, COLS, STAGES } from '../src/studio/engine.js';

// فريق وهمي + شيت أفكار فاضي (بيانات تجربة، مفيش بيانات حقيقية)
const base = () => [
  { id: 'team__#head', s: 'الفريق', o: 1, v: ['email', 'name', 'roles', 'active', 'dept', 'title'] },
  { id: 'team__w@x.test', s: 'الفريق', o: 2, v: ['w@x.test', 'كاتبة', 'writer', '', '', ''] },
  { id: 'team__a@x.test', s: 'الفريق', o: 3, v: ['a@x.test', 'معتمد', 'approver', '', '', ''] },
  { id: 'team__r@x.test', s: 'الفريق', o: 4, v: ['r@x.test', 'مراجعة', 'reviewer', '', '', ''] },
  { id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS },
];
const ideas = docs => docs.filter(d => d.s === 'الأفكار' && d.o > 1).map(d => Object.fromEntries(COLS.map((c, i) => [c, d.v[i]])));
const step = (docs, action, payload, email, opts) => { const r = run(docs, action, payload, email, opts); return { r, docs: r.ok ? apply(docs, r.changes) : docs }; };

test('محرك الاستوديو: فكرة جديدة بتتسجل بمرحلة new وبتاخد كود', () => {
  const { r, docs } = step(base(), 'addIdea', { kind: 'فكرة', summary: 'فكرة تجربة', how_to_apply: 'كده', source_platform: 'تيك توك' }, 'w@x.test');
  assert.equal(r.ok, true);
  const [i] = ideas(docs);
  assert.equal(i.stage, 'new'); assert.match(i.id, /^F\d+/); assert.equal(i.created_by_email, 'w@x.test');
});

test('محرك الاستوديو: الصلاحيات من شيت الفريق، واللي مش في الفريق مرفوض', () => {
  let { docs } = step(base(), 'addIdea', { kind: 'فكرة', summary: 'س', how_to_apply: 'ص' }, 'w@x.test');
  const id = ideas(docs)[0].id;
  assert.equal(run(docs, 'decide', { id, decision: 'approve', content_type: 'ريل', needs_shoot: 'نعم', final_idea: 'ن', product: 'بدون' }, 'w@x.test').ok, false);
  assert.equal(run(docs, 'list', {}, 'stranger@x.test').ok, false);
  assert.equal(run(docs, 'fsDumpToSheets', {}, 'a@x.test').error, 'إجراء غير معروف');
});

test('محرك الاستوديو: الخطة الشهرية (الجمعة حسب إعداد البراند) والقراية مابتكتبش', () => {
  const rows = [{ date: '2027-01-01', type: 'بوست', idea: 'جمعة', caption: 'ك', product: '', shoot: 'لا' }];
  assert.match(run(base(), 'planUpload', { month: '2027-01', rows }, 'w@x.test').error, /جمعة/);
  const { r, docs } = step(base(), 'planUpload', { month: '2027-01', rows }, 'w@x.test', { friday: true });
  assert.equal(r.ok, true); assert.equal(ideas(docs)[0].stage, 'plan_review');
  const l = run(docs, 'list', {}, 'r@x.test');
  assert.equal(l.ok, true); assert.equal(l.changes.length, 0); assert.equal(l.data.ideas.length, 1);
  assert.equal(STAGES.plan_review.role, 'reviewer');
});

test('محرك الاستوديو: مسودة الخطة وكامبين جديد', () => {
  const d = step(base(), 'planDraftSave', { month: '2027-02', rows: [{ date: '2027-02-03', type: 'بوست', idea: 'x' }] }, 'w@x.test');
  assert.equal(d.r.ok, true); assert.ok(d.r.changes.length >= 1);
  const c = run(base(), 'campCreate', { name: 'حملة تجربة', due: '2027-01-20' }, 'a@x.test');
  assert.equal(c.ok, true, c.error);
});

test('الكامبينز: ربطها بحملات الإعلان من الاستوديو، وللي ليه حق فتح الكامبين بس', () => {
  const { r, docs } = step(base(), 'campCreate', { name: 'دهن العود', due: '2027-01-20' }, 'a@x.test'), id = r.data.id;
  assert.ok(run(docs, 'campLink', { id, ads: ['meta:1'] }, 'w@x.test').error);
  const l = step(docs, 'campLink', { id, ads: ['meta:120211234567890123', 'x y', 'snap:ab-1'] }, 'a@x.test');
  assert.equal(l.r.ok, true, l.r.error); assert.equal(l.r.data.campaigns[0].ads, 'meta:120211234567890123,snap:ab-1'); assert.equal(l.r.data.campaigns[0].status, 'active');
  assert.equal(step(l.docs, 'campLink', { id, ads: '-' }, 'a@x.test').r.data.campaigns[0].ads, '-');
});

test('الاستوديو جوه المنصة: واجهة القراية بتفلتر بالشيت والتاريخ من قاعدة المنصة', async () => {
  const { remoteDb, studioNative } = await import('../../src/core/remote.js');
  const data = { rows: [{ id: 'team__w@x.test', s: 'الفريق', v: ['w@x.test'] }, { id: 'ideas__f1', s: 'الأفكار', v: [] }], chat: [{ id: 'a', at: '2027-01-05T10:00:00.000Z' }, { id: 'b', at: '2026-12-01T10:00:00.000Z' }] };
  const store = { mdocs: async (b, m, c) => (assert.equal(m, 'studio'), data[c] || []), mwhere: async (b, m, c, f, v) => (data[c] || []).filter(d => d[f] === v) };
  const brand = { id: 'b1', modules: { content: { native: true } } };
  assert.equal(studioNative(brand), true); assert.equal(studioNative({ modules: { content: { enabled: true } } }), true); assert.equal(studioNative({ modules: { content: { legacyUrl: 'x' } } }), false); assert.equal(studioNative({ modules: {} }), false);
  const R = await remoteDb(store, 'studio', brand, 'W@x.test');
  assert.equal(R.native, true); assert.equal(R.email, 'w@x.test');
  assert.equal((await R.list('rows', R.F.where('s', '==', 'الأفكار'))).length, 1);
  assert.equal((await R.one('rows', 'team__w@x.test')).s, 'الفريق'); assert.equal(await R.one('rows', 'team__no@x.test'), null);
  assert.deepEqual((await R.list('chat', R.F.where('at', '>=', R.F.Timestamp.fromDate(new Date('2027-01-01T00:00:00+03:00'))))).map(d => d.id), ['a']);
});

test('محرك الاستوديو: تسجيل ملف مرفوع على المكتبة، وإشعار صاحب المرحلة الجديدة من غير اللي عمل الإجراء', () => {
  const lib = run(base(), 'libAdd', { file_id: 'drive123', name: 'خام.mp4', mime: 'video/mp4', size: 10, sub: 'raw' }, 'w@x.test');
  assert.equal(lib.ok, true, lib.error); assert.ok(lib.changes.some(c => c.v?.includes('drive123')));
  const rows = [{ date: '2027-01-02', type: 'بوست', idea: 'سبت', caption: 'ك', product: '', shoot: 'لا' }];
  const r = run(base(), 'planUpload', { month: '2027-01', rows }, 'w@x.test');
  const mv = stageMoves(base(), r.changes, 'w@x.test');
  assert.equal(mv.length, 1); assert.equal(mv[0].stage, 'plan_review'); assert.deepEqual(mv[0].to, ['r@x.test']);
  assert.deepEqual(stageMoves(base(), r.changes, 'r@x.test'), []); // اللي عمل الإجراء مابيتبعتلوش
});

test('شيت الخطة: المشاركة لفريق المحتوى بس (من غير المشاهدين ولا براند تاني)', async () => {
  const { editorsOf } = await import('../src/studio/sheet.js');
  const ms = [{ email: 'W@x.test', brands: { b1: { modules: { content: 'member' } } } }, { email: 'v@x.test', brands: { b1: { modules: { content: 'viewer' } } } },
    { email: 'o@x.test', brands: { b2: { modules: { content: 'manager' } } } }, { email: 'm@x.test', brands: { b1: { manager: true } } }, { email: 'off@x.test', disabled: true, brands: { b1: { modules: { content: 'member' } } } }];
  assert.deepEqual(editorsOf(ms, 'b1'), ['w@x.test', 'm@x.test']);
});

test('محرك الاستوديو: الكاتب يبعت الخطة من جديد وهي في المراجعة، والقديم بيتبدّل من غير تكرار', () => {
  const R = n => Array.from({ length: n }, (_, i) => ({ date: '2027-01-0' + (i + 2), type: 'بوست', idea: 'ف' + i, caption: 'ك', product: '', shoot: 'لا' }));
  const a = step(base(), 'planUpload', { month: '2027-01', rows: R(2) }, 'w@x.test');
  const b = step(a.docs, 'planUpload', { month: '2027-01', rows: R(5) }, 'w@x.test');
  assert.equal(b.r.ok, true, b.r.error); assert.equal(ideas(b.docs).length, 5);
  assert.ok(ideas(b.docs).every(i => i.stage === 'plan_review'));
});
