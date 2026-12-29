// قواعد الرفع على المتجر الأساسي: الوزن، وصف الصور، لينكات الهيبرة، والأقسام الفاضية
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/products.js';
import { linkify } from '../src/checks.js';

const base = { sku: 'D1', name: 'دهن عود 3 جرام', price: 350, images: ['a', 'b'], description: '<p>وصف</p>', status: 'ready' };

test('الوزن: 3 جرام مش صفر، ووزن القسم بيغلب الاسم، والمكتوب على المنتج بيغلب الكل', () => {
  assert.equal(P.weightFromName('دهن عود 3 جرام'), 0.003);
  assert.equal(P.weightFromName('عود 125 جرام'), 0.125);
  const w = (it, defaults) => P.planPush('salla', { ...base, ...it }, null, { taxPct: 15, defaults }).payload?.weight;
  assert.equal(w({}), 0.003);
  assert.equal(w({}, 'weight=0.2'), 0.2);
  assert.equal(w({ weight: 0.5 }, 'weight=0.2'), 0.5);
  assert.equal(w({ weight: 0 }, 'weight=0.2'), 0.2);
  assert.equal(w({ name: 'عطر 50مل' }, 'weight=0.1'), 0.1);
  assert.match(P.planPush('salla', { ...base, name: 'عطر 50مل', weight: 0 }, null, { taxPct: 15 }).problems.join(), /مفيش وزن/);
});

test('وصف الصور من مرحلة السيو بيروح مع الصور بالترتيب', () => {
  const p = P.planPush('salla', { ...base, journey: { data: { alt: '1- صورة أولى\n\n2) صورة تانية' } } }, null, { taxPct: 15 });
  assert.deepEqual(p.images.alts, ['صورة أولى', 'صورة تانية']);
  assert.equal(P.planPush('salla', base, null, { taxPct: 15 }).images.alts, undefined);
});

test('الهيبرة: اللينك الناقص بيتحط وقت الرفع، والموجود مايتكررش، واللي كلمته مش موجودة بيطلع تنبيه', () => {
  const it = (description, w = 'عطر مستوحى', u = 'https://x.com/a?b=1&c=2') => ({ ...base, description, journey: { data: { links: [{ w, u }] } } });
  const a = P.planPush('salla', it('<h2>عطر مستوحى</h2><p>ده عطر مستوحى فاخر</p>'), null, { taxPct: 15 });
  assert.match(a.payload.description, /<p>ده <a href="https:\/\/x\.com\/a\?b=1&amp;c=2"[^>]*>عطر مستوحى<\/a> فاخر/);
  const b = P.planPush('salla', it(a.payload.description), null, { taxPct: 15 });
  assert.equal(b.payload.description, a.payload.description);
  const c = P.planPush('salla', it('<p>حاجة تانية</p>'), null, { taxPct: 15 });
  assert.equal(c.action, 'create'); assert.match(c.warn, /لينك الهيبرة ماتحطش/);
  // الأسواق: الوصف زي ما هو
  assert.ok(!JSON.stringify(P.planPush('noon', it('<p>عطر مستوحى</p>'), null, {})).includes('href'));
});

test('linkify بيلاقي الكلمة مع اختلاف الهمزة والتاء المربوطة وبيسيب النص زي ما هو', () => {
  assert.equal(linkify('<p>رائحة أصلية هنا</p>', [{ w: 'رائحه اصليه', u: 'https://x.com' }]), '<p><a href="https://x.com">رائحة أصلية</a> هنا</p>');
  assert.equal(linkify('<p>سعر (10) كويس</p>', [{ w: '(10)', u: 'https://x.com' }]), '<p>سعر <a href="https://x.com">(10)</a> كويس</p>');
});

test('القسم الفاضي بيتعرف من شجرة المتجر، والاسم المكرر بالمسار بس', () => {
  const tree = [{ id: '1', name: 'عطور', parent: null }, { id: '2', name: 'مجموعات', parent: '1' }, { id: '3', name: 'أجمل', parent: null }, { id: '4', name: 'رجالي', parent: '1' }, { id: '5', name: 'رجالي', parent: '3' }];
  const ix = P.categoryIndex([], '', tree);
  assert.equal(P.categoryIdOf(ix, 'عطور › مجموعات'), '2');
  assert.equal(P.categoryIdOf(ix, 'مجموعات'), '2');
  assert.equal(P.categoryIdOf(ix, 'رجالي'), null);
  assert.equal(P.categoryIdOf(ix, 'أجمل › رجالي'), '5');
  assert.equal(P.categoryIdOf(P.categoryIndex([], 'مجموعات=9', tree), 'مجموعات'), '9');
});
