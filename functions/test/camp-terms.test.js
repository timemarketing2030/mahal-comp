import test from 'node:test';
import assert from 'node:assert/strict';
import { TERMS, toggleTerm, termsText } from '../../src/modules/content/terms-model.js';

const [goal, offer, who] = TERMS;
test('شروط الكامبين: الهدف واحد بس، و«من غير عرض» بيشيل باقي العروض والعكس', () => {
  let p = toggleTerm(toggleTerm({}, goal, 'مبيعات'), goal, 'تصفية مخزون');
  assert.deepEqual(Object.keys(p.goal), ['تصفية مخزون']);
  p = toggleTerm(toggleTerm(toggleTerm(p, offer, 'خصم'), offer, 'شحن مجاني'), offer, 'من غير عرض');
  assert.deepEqual(Object.keys(p.offer), ['من غير عرض']);
  assert.deepEqual(Object.keys(toggleTerm(p, offer, 'كوبون').offer), ['كوبون']);
  assert.deepEqual(toggleTerm(p, goal, 'تصفية مخزون').goal, {});
});
test('شروط الكامبين: النص سطور مرتبة، والفاضي مابيتكتبش', () => {
  let p = toggleTerm(toggleTerm(toggleTerm({}, goal, 'مبيعات'), offer, 'خصم'), who, 'رجال'); p.offer['خصم'] = ' 20% ';
  assert.equal(termsText(p, { 'ريل': { n: 3, size: '9:16' }, 'بوست': { n: 0, size: '4:5' } }, ' ملاحظة '),
    'الهدف: مبيعات\nالعرض أو الخصم: خصم 20%\nالجمهور: رجال\nالقطع المطلوبة: 3 ريل (9:16)\nملاحظة');
  assert.equal(termsText(), '');
});
