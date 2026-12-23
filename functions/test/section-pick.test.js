import test from 'node:test';
import assert from 'node:assert/strict';
import { shopSections, toggleSection, pickText } from '../../src/modules/content/section-model.js';

const tree = [{ id: '1', name: 'العود', parent: null }, { id: '11', name: 'العود', parent: '1' }, { id: '12', name: 'دهن العود', parent: '1' }, { id: '111', name: 'عود مروكي', parent: '11' },
  { id: '2', name: 'البخور والمعمول', parent: null }, { id: '21', name: 'المعمول', parent: '2' }, { id: '3', name: 'معطرات', parent: null }];
const P = (name, ...ids) => ({ name, categories: ids.map(id => ({ id, name: tree.find(t => t.id === id).name })) });
const S = shopSections([P('مروكي', '111'), P('تايقر', '11', '1'), P('كمبودي', '12'), P('دوسري', '21'), P('معطر', '3'), P('معطر', '3'), { name: 'سايب', category: 'من غير قسم' }], tree);

test('الأقسام: رئيسي وتحته فرعي بعدد منتجاته، والمستوى التالت بيتحسب على الفرعي', () => {
  assert.deepEqual(S.secs.map(s => [s.name, s.count]), [['العود', 3], ['البخور والمعمول', 1], ['معطرات', 1]]);
  assert.deepEqual(S.secs[0].subs.map(s => [s.label, s.count]), [['قسم العود › العود', 2], ['قسم دهن العود', 1]]);
  assert.equal(S.products.length, 6);
});
test('اختيار أكتر من قسم، والرئيسي بيشمل فروعه', () => {
  let p = ['11', '12', '21'].reduce((a, id) => toggleSection(a, S.secs, id), new Set());
  assert.equal(pickText(p, S.secs, ['معطر']), 'قسم العود › العود + قسم دهن العود + قسم المعمول + معطر');
  p = toggleSection(p, S.secs, '1');
  assert.equal(pickText(p, S.secs, []), 'كل قسم العود + قسم المعمول');
  p = toggleSection(p, S.secs, '12');
  assert.equal(pickText(p, S.secs, []), 'قسم دهن العود + قسم المعمول');
  assert.equal(pickText(toggleSection(p, S.secs, '12'), S.secs, []), 'قسم المعمول');
});
test('براند من غير منتجات: مفيش أقسام ولا خطأ', () => assert.deepEqual(shopSections(), { secs: [], products: [] }));
