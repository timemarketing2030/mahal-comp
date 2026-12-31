import test from 'node:test';
import assert from 'node:assert/strict';
import { assetRow, canLand, cleanPlace, codesIn, guessPlace, landImages, landView, mediaRow, placeBlock, placesFor, unlandImages } from '../src/task-land.js';
import { diffLog, isTaskId } from '../src/task-edit.js';

const img = { id: 'f1', name: 'a.png', type: 'image/png', size: 10, url: 'https://x/a', thumb: 'https://x/t' }, vid = { id: 'f2', name: 'v.mp4', type: 'video/mp4', size: 9, url: 'https://x/v' }, link = { id: 'f3', name: 'درايف', type: 'link', url: 'https://drive.google.com/file/d/abcdefghij1234567890xyz/view' };
const T = { title: 'صور Prf_019', brandId: 'b1', module: 'products', by: 'boss@x', assignee: 'a@x', files: [img] }, ALL = ['content', 'products'];

test('الأماكن المتاحة: براند وملفات وقسم شغال', () => {
  assert.equal(canLand({ ...T, brandId: null }), false); assert.equal(canLand({ ...T, files: [] }), false);
  assert.deepEqual(placesFor(T, ALL), ['library', 'product', 'newProduct', 'piece']); assert.deepEqual(placesFor({ ...T, files: [vid] }, ['products']), ['newProduct']); assert.deepEqual(placesFor(T, []), []);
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
  assert.ok(guessPlace({ ...T, module: null }, k).ask); g = guessPlace({ ...T, module: 'seo' }, k); assert.ok(!g.ask && !g.sure);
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
