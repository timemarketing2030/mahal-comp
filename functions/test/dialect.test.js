// نبرة المنصة للسعودي: القاموس بيغيّر الكلمة لوحدها بس، ومابيبوظش كلمات جواها نفس الحروف.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saudize } from '../../src/core/dialect.js';
import * as ai from '../src/assistant.js';

test('مصري ← سعودي بكلمات كاملة', () => {
  assert.equal(saudize('مفيش مهام مفتوحة عليك دلوقتي'), 'ما فيه مهام مفتوحة عليك الحين');
  assert.equal(saudize('طلبات النهارده'), 'طلبات اليوم');
  assert.equal(saudize('إيه أخبار المبيعات النهارده مقارنة بامبارح؟'), 'وش أخبار المبيعات اليوم مقارنة بأمس؟');
  assert.equal(saudize('والنهارده كده'), 'واليوم كذا');
  assert.equal(saudize('القسم ده للمديرين'), 'القسم هذا للمديرين');
});
test('مابيلمسش كلمات جواها نفس الحروف', () => {
  for (const w of ['مشروع', 'دليل', 'ديسمبر', 'فيديو', 'دولار', 'بيده', 'عشان', 'مشترك']) assert.equal(saudize(w), w);
  assert.equal(saudize(''), '');
});
test('المساعد بيتكلم سعودي مع السعودي', () => {
  const base = { brands: [], today: '2026-12-20', modules: '' };
  assert.match(ai.systemPrompt({ ...base, me: { email: 'a@x', isOwner: true, dialect: 'sa' } }), /اللهجة السعودية/);
  assert.match(ai.systemPrompt({ ...base, me: { email: 'b@x', isAdmin: true } }), /العامية المصرية/);
});
