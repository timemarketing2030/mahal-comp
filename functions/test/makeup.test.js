import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../src/modules/products/journey.js';
import { makeup, splitNotes, findByName } from '../../src/modules/products/makeup-model.js';

const L = J.rulesOf({}).sentence.labels;
const cfg = J.normalize({ templates: { 'عطور': [{ n: '1', label: 'النوع' }, { n: '2', label: 'المقدمة' }, { n: '3', label: 'القلب' }, { n: '4', label: 'القاعدة' }, { n: '5', label: L.sentence }, { n: '6', label: 'محتويات البوكس' }, { n: '7', label: 'محتويات البوكس' }] } });

test('المكونات من أقسام الوصف، والنوتات تكمّل الناقص، والجملة التسويقية برّه', () => {
  const m = makeup(cfg, { category: 'عطور', custom: { o: 'فرنسا' }, journey: { data: { sections: { 1: 'دو بارفيوم', 2: 'برغموت', 5: 'جملة', 6: 'عطر', 7: 'مخمرية' }, fragNotes: { top: 'قديم', heart: 'ورد' }, notes: 'القاعدة: عنبر\nاستعجلوه' } } }, { fields: [{ id: 'o', label: 'الأصل' }] });
  assert.deepEqual(m.main, [['المقدمة', 'برغموت'], ['محتويات البوكس', 'عطر\nمخمرية'], ['القلب', 'ورد'], ['القاعدة', 'عنبر']]);
  assert.deepEqual(m.more, [['النوع', 'دو بارفيوم'], ['الأصل', 'فرنسا']]);
  assert.equal(m.note, 'استعجلوه');
});
test('من غير أقسام: من وصف المتجر، ومن غير أي حاجة: فاضي', () => {
  assert.deepEqual(makeup(cfg, { category: 'x' }, { html: [['🌸 المكونات:', 'عود']] }).main, [['🌸 المكونات:', 'عود']]);
  assert.deepEqual(makeup(cfg, { category: 'عطور' }).main, []);
  assert.deepEqual(splitNotes('السعر: 100').pairs, []);
});
test('منتج القطعة بالاسم', () => {
  const items = [{ sku: 'A1', name: 'عطر أصيل' }, { sku: 'A2', name: 'عود', deleted: true }, { sku: 'A3', name: 'مسك' }];
  assert.deepEqual(findByName(items, 'عطر اصيل ').map(i => i.sku), ['A1']);
  assert.deepEqual(findByName(items, 'عطر أصيل، مسك').map(i => i.sku), ['A1', 'A3']);
  assert.deepEqual(findByName(items, 'عود'), []);
});
