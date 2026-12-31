// المنصة بالإنجليزي: القاموس سليم، والقوالب والتواريخ بتتترجم، وكلام الناس بيفضل زي ما هو.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toEnglish } from '../src/english.js';
import { WORDS } from '../src/english-words.js';
import { missing, textsIn } from '../english-missing.mjs';
import { pushText, needLang } from '../src/notify.js';

test('كل سطر في القاموس فيه نفس الأجزاء المتغيّرة، ومن غير تكرار ولا عربي باقي', () => {
  const ph = s => (s.match(/\{\d+\}/g) || []).sort().join(), seen = new Set();
  for (const [ar, en] of WORDS) {
    assert.equal(ph(ar), ph(en), ar); assert.ok(en.trim(), ar);
    assert.ok(!seen.has(ar), 'مكرر: ' + ar); seen.add(ar);
  }
});
test('كامل، وقالب، ومتقسّم، وحوالين الكلام رموز', () => {
  assert.equal(toEnglish('صفحتي'), 'My page');
  assert.equal(toEnglish(' ✓ اتحفظ '), ' ✓ Saved ');
  assert.equal(toEnglish('بعد 3 أيام'), 'In 3 days');
  assert.equal(toEnglish('1 طلب'), '1 order');
  assert.equal(toEnglish('إدارة البراند ← المتجر'), 'Brand admin → Store');
});
test('تواريخ وأرقام وعملات', () => {
  assert.equal(toEnglish('٣١\u200f/١٢\u200f/٢٠٢٦، ٧:٣٠ م'), '31/12/2026, 7:30 PM');
  assert.equal(toEnglish('الخميس، 31 ديسمبر'), 'Thu, 31 Dec');
  assert.equal(toEnglish('1,250 ر.س'), '1,250 SAR');
});
test('أسامي المنتجات والناس وكلام كتبه حد زي ما هو', () => {
  for (const s of ['مسك أبيض', 'أبو فهد', 'شكراً يا جماعة على الشغل الجميل ده كله النهارده']) assert.equal(toEnglish(s), s);
});
test('الإشعار بالإنجليزي للي لغته إنجليزي، وكلام الشات زي ما هو', async () => {
  await needLang('en');
  assert.equal(pushText({ type: 'task', title: 'مهمة جديدة: x', body: 'مفيش مهام.' }, '', 'en').body, 'No tasks.');
  assert.equal(pushText({ type: 'chat', title: '💬 فلان', body: 'فين الطلب' }, 'chat-1', 'en').body, 'فين الطلب');
});
test('القارئ بيفهم القوالب والتعليقات والـ regex', () => {
  assert.deepEqual(textsIn("const a = 'أهلا'; // 'لا'\nconst b = `عندك ${x ? 'واحد' : `${n}`} طلب`; if (/['ب]/.test(s)) go(\"تمام\");"), ['أهلا', 'واحد', 'عندك {0} طلب', 'تمام']);
});
test('القاموس مش ناقص كتير (الناقص: node functions/english-missing.mjs all)', () => {
  const m = missing(['src', 'functions/src']);
  assert.ok(m.length < 80, `${m.length} نص جديد من غير إنجليزي`);
});
