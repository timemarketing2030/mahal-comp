// الشغل جوه الشات: بنود التعديل، العلامات على الصورة، قبل وبعد، وملخص الاعتماد
import test from 'node:test';
import assert from 'node:assert/strict';
import { addEdits, askOf, cleanPins, dropRound, editsLeft, linesOf, markEdit, pairFiles, verWork, wrapLine, wrapOf, MAX_EDITS } from '../src/work-chat.js';

const me = { email: 'ok@t', name: 'المعتمد' }, des = { email: 'des@t', name: 'المصمم' };
test('كل سطر بند، من غير الترقيم والعنوان', () => {
  assert.deepEqual(linesOf('التعديلات:\n- كبّر اللوجو\n2) الخط أوضح\n٣. غيّر اللون\n\n'), ['كبّر اللوجو', 'الخط أوضح', 'غيّر اللون']);
  assert.deepEqual(linesOf('50 مل بدل 100'), ['50 مل بدل 100']); assert.deepEqual(linesOf('2.5 سم'), ['2.5 سم']); assert.deepEqual(linesOf('  '), []);
  assert.equal(linesOf(Array.from({ length: 30 }, (_, i) => 'س' + i).join('\n')).length, 20);
});
test('العلامة لازم تبقى على ملف من الشغل، واللينك من الملف نفسه', () => {
  const files = [{ id: 'a', type: 'image/png', url: 'https://x/a.png', thumb: 'https://x/a.t' }];
  assert.deepEqual(cleanPins([{ file: 'a', x: .5, y: .25, text: ' كبّر ده ', img: 'https://evil' }, { file: 'zz', x: 0, y: 0, text: 'س' }, { file: 'a', x: 2, y: 0, text: 'س' }, { file: 'a', x: .1, y: .1, text: '' }, { file: 'a', text: 'س' }], files),
    [{ text: 'كبّر ده', file: 'a', x: .5, y: .25, img: 'https://x/a.png', thumb: 'https://x/a.t' }]);
  assert.deepEqual(askOf({ note: 'الخط أوضح', pins: [{ file: 'a', x: 0, y: 1, text: 'كبّر' }] }, files).note, '• كبّر\n• الخط أوضح');
  assert.equal(askOf({ note: ' سطر\nتاني ' }).note, 'سطر\nتاني'); assert.equal(askOf({}).list.length, 0);
});
test('البنود: الترقيم بيكمّل، و«اتعمل»، والتراجع بيشيل بنود الدورة بس', () => {
  let c = {}; const add = (l, back) => { const r = addEdits(c, l.map(text => ({ text })), me, 'T', { back }); c = { ...c, ...r.up }; return r.fresh; };
  const [a] = add(['أ', 'ب'], true); add(['ج'], false); assert.deepEqual(c.edits.map(e => [e.n, e.round]), [[1, 1], [2, 1], [3, 1]]);
  c.edits = markEdit(c, a.id, true, des, 'D'); assert.equal(editsLeft(c.edits), 2); assert.equal(c.edits[0].doneName, 'المصمم');
  assert.equal(markEdit(c, a.id, false, des, 'D')[0].done, undefined); assert.throws(() => markEdit(c, 'zz', true, des, 'D'));
  add(['د'], true); assert.equal(c.rounds, 2); c = { ...c, ...dropRound(c) }; assert.deepEqual([c.rounds, c.edits.length], [1, 3]);
  for (let i = 0; i < 5; i++) add(Array(10).fill('س'), true); assert.equal(c.edits.length, MAX_EDITS); assert.equal(new Set(c.edits.map(e => e.id)).size, MAX_EDITS);
});
test('قبل وبعد: نفس المقاس ثم الاسم ثم النوع بالترتيب', () => {
  const img = (id, o = {}) => ({ id, type: 'image/png', url: 'https://x/' + id, ...o });
  assert.deepEqual(pairFiles([img('m', { slot: 'mobile' }), img('d', { slot: 'desk' })], [img('d2', { slot: 'desk' }), img('m2', { slot: 'mobile' })]).map(p => p.was?.id), ['d', 'm']);
  assert.deepEqual(pairFiles([img('a'), { id: 'v', type: 'video/mp4' }], [img('b'), img('c')]).map(p => p.was?.id), ['a', undefined]);
  assert.equal(verWork(2, Array.from({ length: 15 }, (_, i) => img('f' + i, { by: 'x' })), []).more, 3); assert.equal(verWork(1, [img('a', { by: 'x' })]).files[0].by, undefined);
});
test('الملخص: عدد المرات واللي اتطلب', () => {
  assert.equal(wrapLine(wrapOf(null)), 'اتعتمدت من أول مرة من غير تعديل');
  assert.equal(wrapLine(wrapOf({ rounds: 2, edits: [{ text: 'العطر يصغر' }, { text: 'الخط أوضح' }] })), 'اتعدّلت مرتين: العطر يصغر · الخط أوضح');
  assert.match(wrapLine(wrapOf({ rounds: 1, edits: Array(9).fill({ text: 'س' }) })), /^اتعدّلت مرة: .* و3 كمان$/);
});
