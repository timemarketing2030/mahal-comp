import test from 'node:test';
import assert from 'node:assert/strict';
import { assetRow, canLand, driveDue, driveFiles, drivePath, isSite, libFiles, rowId, slotOf, slotsLeft, cleanPlace, codesIn, guessPlace, landImages, landView, mediaRow, placeBlock, placesFor, unlandImages } from '../src/task-land.js';
import { diffLog, isTaskId } from '../src/task-edit.js';

const img = { id: 'f1', name: 'a.png', type: 'image/png', size: 10, url: 'https://x/a', thumb: 'https://x/t' }, vid = { id: 'f2', name: 'v.mp4', type: 'video/mp4', size: 9, url: 'https://x/v' }, link = { id: 'f3', name: 'درايف', type: 'link', url: 'https://drive.google.com/file/d/abcdefghij1234567890xyz/view' };
const T = { title: 'صور Prf_019', brandId: 'b1', module: 'products', by: 'boss@x', assignee: 'a@x', files: [img] }, ALL = ['content', 'products'];

test('الأماكن المتاحة: براند وملفات وقسم شغال', () => {
  assert.equal(canLand({ ...T, brandId: null }), false); assert.equal(canLand({ ...T, files: [] }), false);
  assert.deepEqual(placesFor(T, ALL), ['library', 'site', 'product', 'newProduct', 'piece']); assert.deepEqual(placesFor({ ...T, files: [vid] }, ['products']), ['newProduct']); assert.deepEqual(placesFor(T, []), []);
});
test('الأكواد من كلام المهمة من غير اللينكات', () => assert.deepEqual(codesIn({ title: 'صور Prf_019 وREQ-067', details: 'https://a.com/z99' }), ['Prf_019', 'REQ-067']));
test('التخمين: واضح ينزل، ومش واضح يسأل', () => {
  const k = placesFor(T, ALL), it = n => ({ items: [{ id: 'Prf_019', sku: 'Prf_019', name: 'عطر', n }] });
  let g = guessPlace(T, k, it(0)); assert.ok(g.sure); assert.equal(g.place.id, 'Prf_019');
  g = guessPlace(T, k, it(3)); assert.ok(g.ask && !g.sure); // ليه صور: نزوّد ولا نبدّل؟
  assert.ok(guessPlace(T, k, {}).ask);
  const C = { ...T, module: 'content' }; g = guessPlace(C, k, {}); assert.ok(g.sure); assert.equal(g.place.kind, 'library');
  g = guessPlace({ ...C, files: [{ ...link, url: 'https://docs.google.com/spreadsheets/d/abc123/edit' }] }, k, {}); assert.ok(!g.sure && !g.ask); assert.ok(guessPlace({ ...C, files: [link] }, k, {}).sure); // لينك شيت مابينزلش لوحده
  g = guessPlace(C, k, { pieces: [{ id: 'P1', name: 'ريل' }] }); assert.ok(g.sure); assert.equal(g.place.kind, 'piece');
  for (const m of [null, 'seo']) { g = guessPlace({ ...T, module: m }, k); assert.ok(g.sure); assert.equal(g.place.kind, 'library'); } g = guessPlace({ ...T, files: [vid] }, k); assert.ok(g.sure); assert.equal(g.place.kind, 'library'); // أي صورة أو فيديو = المكتبة
 
  assert.deepEqual(guessPlace({ ...T, land: { kind: 'none' } }, k), { place: { kind: 'none' }, sure: true });
  assert.deepEqual(guessPlace(T, []), { place: null });
});
test('المكان المختار بيتنضّف', () => {
  assert.equal(cleanPlace({ kind: 'x' }, ['library']), null); assert.equal(cleanPlace({ kind: 'product' }, ['product']), null); assert.equal(cleanPlace({ kind: 'product', id: 'a/b' }, ['product']), null);
  assert.deepEqual(cleanPlace({ kind: 'product', id: 'P', mode: 'zz' }, ['product']), { kind: 'product', id: 'P', mode: 'add' }); assert.equal(cleanPlace({ kind: 'library' }, ['product']), null);
});
test('مين يحدد المكان', () => {
  assert.equal(placeBlock(T, 'boss@x'), null); assert.ok(placeBlock(T, 'a@x')); assert.equal(placeBlock({ ...T, follow: 'f@x' }, 'f@x'), null); assert.ok(placeBlock({ ...T, follow: 'f@x', approvedAt: 1 }, 'f@x'));
  assert.equal(placeBlock({ ...T, approvedBy: 'm@x', approvedAt: 1 }, 'm@x'), null); assert.ok(placeBlock({ ...T, landed: { state: 'busy', at: new Date().toISOString() } }, 'boss@x')); assert.equal(placeBlock({ ...T, landed: { state: 'busy', at: '2020-01-01' } }, 'boss@x'), null);
});
test('الصور: زوّد وبدّل ورجوع من غير ما اللي اتضاف بعدها يضيع', () => {
  assert.deepEqual(landImages(['o'], ['n'], 'add'), ['o', 'n']); assert.deepEqual(landImages(['o'], ['n'], 'swap'), ['n']);
  assert.deepEqual(unlandImages(['o', 'n', { url: 'z' }], { added: ['n'] }), ['o', { url: 'z' }]); assert.deepEqual(unlandImages(['n', 'z'], { added: ['n'], prev: ['o'] }), ['o', 'z']);
});
test('سطر المكتبة والقطعة، والكارت من غير تفاصيل الرجوع', () => {
  assert.equal(mediaRow(T, 't', link, 'now').file_id, 'abcdefghij1234567890xyz'); assert.equal(mediaRow(T, 't', img, 'now').thumb, 'https://x/t'); assert.equal(assetRow(T, vid, 'now', 'raw').sub, 'raw');
  assert.deepEqual(landView({ landed: { state: 'done', undo: { ids: [1] } } }), { landed: { state: 'done' } });
});
test('السجل: نزل واتشال', () => {
  const d = { state: 'done', at: '1', kind: 'library' }, k = (a, b) => diffLog({ ...T, ...a }, { ...T, ...b }, { email: 'boss@x' }).map(e => e.k);
  assert.ok(k({}, { landed: d }).includes('land')); assert.ok(k({ landed: d }, { landed: null }).includes('unland')); assert.deepEqual(k({ landed: d }, { landed: d }), []);
});
test('رقم المهمة: مهام الخطة الأوتوماتيك بتتفتح', () => { for (const i of ['aB3', 'plan~b1~2027-01~b1-edit~a.b@x.co', 'pub_x_snapchat']) assert.ok(isTaskId(i)); for (const i of ['', 'a/b', '..', 'a b', null]) assert.ok(!isTaskId(i)); });
test('بنر واجهة الموقع: بيتعرف من الكلام، والمقاسين', () => {
  for (const x of ['الاشراف على إنشاء بنر للصفحة الرئيسة', 'البنرات الجديدة', 'صورة لواجهة الموقع', 'hero banner', 'للبانر']) assert.ok(isSite({ title: x }), x);
  for (const x of ['صور منتج', 'فيديو ريل', 'بنرجسية', 'واجهة العلبة']) assert.ok(!isSite({ title: x }), x);
  assert.ok(!isSite({ title: 'بنر', land: { kind: 'library' } })); assert.ok(isSite({ title: 'x', land: { kind: 'site' } }));
  const a = { w: 1920, h: 600 }, b = { w: 800, h: 1000 }, c = { w: 900, h: 500 };
  assert.deepEqual([slotOf(a, [a, b]), slotOf(b, [a, b]), slotOf(c, [a, c]), slotOf(c, [c]), slotOf({ slot: 'mobile', ...a }), slotOf({})], ['desktop', 'mobile', 'mobile', 'desktop', 'mobile', '']);
  assert.deepEqual(slotsLeft({ files: [a] }), ['mobile']); assert.deepEqual(slotsLeft({}), ['desktop', 'mobile']); assert.deepEqual(slotsLeft({ files: [a, { ...b, redo: true }, { ...a, fresh: true }] }), ['mobile']);
  const B = { ...T, title: 'بنر', module: null, files: [{ ...img, ...a }] }, g = guessPlace(B, placesFor(B, ['library'])); assert.ok(g.sure); assert.equal(g.place.kind, 'site');
  const r = mediaRow(B, 't', B.files[0], 'now', 'site'); assert.equal(r.section, 'site'); assert.equal(r.slot, 'desktop'); assert.equal(r.banner, 't'); assert.equal(mediaRow(B, 't', B.files[0], 'now').section, undefined);
});
test('المكتبة والدرايف: مين محتاج نسخة', () => {
  const F = { ...T, files: [img, vid, link] }, id = f => rowId('t', f), l = (kind, fs) => ({ state: 'done', kind, id: 'P', task: 't', at: '2026-12-31T10:00:00Z', undo: { ids: fs.map(id) } });
  assert.deepEqual(libFiles(F, 'product'), [vid, link]); assert.deepEqual(libFiles(F, 'piece'), []); assert.equal(libFiles(F, 'newProduct').length, 3);
  assert.deepEqual(driveFiles(F, l('library', [img, vid, link])), [img, vid]); assert.deepEqual(driveFiles(F, l('product', [vid])), [vid]); assert.deepEqual(driveFiles(F, l('product', [])), []); assert.deepEqual(driveFiles(F, { state: 'ask' }), []);
  assert.deepEqual(drivePath({ ...F, title: 'بنر / العيد', landed: l('site', []) }), ['الاستوديو', 'واجهة الموقع', 'بنر العيد (2026-12-31)']); assert.deepEqual(drivePath({ ...F, landed: l('piece', []) }, 'raw'), ['الاستوديو', 'P', 'خام']);
  const D = (state, at) => ({ ...l('library', []), drive: { state, at } }), old = '2020-01-01'; assert.ok(driveDue(D('todo', old))); assert.ok(driveDue(D('stuck', old))); assert.ok(driveDue(D('busy', old))); assert.ok(!driveDue(D('busy', new Date().toISOString()))); assert.ok(!driveDue(D('done', old))); assert.ok(!driveDue(l('library', [])));
});
