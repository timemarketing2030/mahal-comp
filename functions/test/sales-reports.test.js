import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanReport, formatReport, dueKinds } from '../src/sales-reports.js';

const rep = (o = {}) => ({ name: 'أحمد', plan: '3/10', contacts: 4, carts: 2, sat: 1, opened: 5, noReport: 1, sold: 1, soldValue: 250, leadsWon: 0, cartsWon: 1, needProof: 0, ...o });

test('start: بيتبعت بس لو فيه حد ما بدأش', () => {
  const ok = cleanReport('start', { date: '2026-12-20', reps: [rep()] });
  assert.equal(formatReport(ok), null);
  const r = cleanReport('start', { date: '2026-12-20', reps: [rep(), rep({ name: 'سارة', contacts: 0, opened: 0, plan: 'ما فتحش' })] });
  const f = formatReport(r);
  assert.match(f.title, /سارة لسه ما بدأش/);
  assert.match(f.body, /⚠️ سارة لسه ما بدأش — خطته ما فتحش/);
  assert.match(f.body, /✅ بدأ: أحمد \(4 تقرير\)/);
});

test('day: سطر لكل موظف وتنبيهات وسلات', () => {
  const r = cleanReport('day', { date: '2026-12-20', reps: [rep(), rep({ name: 'سارة', contacts: 0, opened: 0, noReport: 0, sold: 0, soldValue: 0, cartsWon: 0, needProof: 2 })], cartsWonToday: 3, cartsWonByReps: 1, cartsWonAlone: 2 });
  const f = formatReport(r, 'المتجر');
  assert.equal(f.title, '📊 تقرير مبيعات المتجر — 2026-12-20');
  assert.match(f.body, /أحمد: خطة 3\/10 · 4 تقرير \(سلات 2 \/ رضا 1\) · واتساب 5 · باع 2 بـ 250 ر.س/);
  assert.match(f.body, /تقارير ناقصة: أحمد 1/);
  assert.match(f.body, /ما بدأش خالص: سارة/);
  assert.match(f.body, /محتاج إثبات: سارة 2/);
  assert.match(f.body, /سلات اشترت النهارده 3 \(بعد تواصل الفريق 1 — لوحدها 2\)/);
});

test('day: يوم فاضي = سطر واحد', () => {
  const f = formatReport(cleanReport('day', { date: '2026-12-19', reps: [rep({ contacts: 0, opened: 0, sold: 0, cartsWon: 0 })] }));
  assert.equal(f.body, 'مفيش شغل متسجل النهارده (إجازة؟).');
});

test('week: أرقام ونسبة السلات وملاحظات', () => {
  const r = cleanReport('week', { from: '2026-12-14', to: '2026-12-20', reps: [{ name: 'أحمد', activeDays: 6, contacts: 40, cust: 20, carts: 10, sat: 5, follow: 5, orders: 7, salesValue: 1234.4, satRated: 3, satAvg: 4.3, complaints: 1 }, { name: 'سارة', activeDays: 2, contacts: 5 }],
    cartsWonByReps: 3, cartsWonByRepsValue: 900, cartsWonAlone: 1, cartsWonAloneValue: 300 });
  const f = formatReport(r);
  assert.match(f.title, /2026-12-14 → 2026-12-20/);
  assert.match(f.body, /أحمد: اشتغل 6 من 6 أيام · 40 عميل .* 7 طلب بـ 1,234 ر.س · رضا 3 تقييم متوسط 4.3\/5/);
  assert.match(f.body, /\(75% بعد التواصل\)/);
  assert.match(f.body, /ملاحظات: الأنشط أحمد \(40 عميل\) · أيام قليلة: سارة 2/);
});

test('cleanReport بيرفض التاريخ الغلط والنوع الغلط وبينضف الأسماء والأرقام', () => {
  assert.throws(() => cleanReport('x', { date: '2026-12-20' }));
  assert.throws(() => cleanReport('day', { date: 'today' }));
  const r = cleanReport('day', { date: '2026-12-20', reps: [{ name: '<b>' + 'x'.repeat(100), contacts: 'abc', opened: '3' }] });
  assert.equal(r.reps[0].name.length, 40);
  assert.equal(r.reps[0].contacts, 0);
  assert.equal(r.reps[0].opened, 3);
});

test('dueKinds بتوقيت الرياض والجمعة إجازة', () => {
  const at = (iso) => Date.parse(iso); // UTC؛ الرياض +3
  assert.deepEqual(dueKinds(at('2026-12-20T10:12:00Z')), []);            // 13:12 الحد
  assert.deepEqual(dueKinds(at('2026-12-20T10:13:00Z')), ['start']);     // 13:13
  assert.deepEqual(dueKinds(at('2026-12-20T13:00:00Z')), []);            // 16:00
  assert.deepEqual(dueKinds(at('2026-12-20T15:20:00Z')), ['day']);       // 18:20 الحد
  assert.deepEqual(dueKinds(at('2026-12-24T15:50:00Z')), ['day', 'week']); // الخميس 18:50
  assert.deepEqual(dueKinds(at('2026-12-25T15:50:00Z')), []);            // الجمعة
});
