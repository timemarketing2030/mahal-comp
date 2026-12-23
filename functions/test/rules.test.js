// قواعد البراند: القيم الافتراضية متطابقة بين الواجهة والسيرفر، وفحص الإصدار بيمشي على قواعد البراند.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULE_DEFAULTS, mergeRules, matcher, isFridayRiyadh } from '../src/rules.js';
import { RULE_DEFAULTS as UI_DEFAULTS, RULE_GROUPS } from '../../src/core/rules.js';
import { holdReason } from '../src/salla-issue.js';

test('القيم الافتراضية زي بعض في الواجهة والسيرفر', () => {
  assert.deepEqual(RULE_DEFAULTS, UI_DEFAULTS);
  for (const g of RULE_GROUPS) for (const r of g.rules)
    if (r.options && r.type !== 'multi') assert.ok(r.options.some(([v]) => v === r.def), r.id + ': الافتراضي مش من الاختيارات');
});

test('براند من غير rules بيكمّل بالقيم القديمة، وبراند محفوظ بياخد قيمه', () => {
  const old = mergeRules({ name: 'x' });
  assert.equal(old.legacy, true);
  assert.ok(matcher(old.convertMatch).test('لوجستي'));
  const saved = mergeRules({ rules: { convertMatch: '', couponMax: 5 } });
  assert.equal(saved.legacy, undefined);
  assert.equal(matcher(saved.convertMatch), null);
  assert.equal(saved.couponMax, 5);
  assert.equal(saved.bank, 'hold');
});

test('matcher بيهرّب الرموز', () => {
  assert.ok(matcher('a.b|ج').test('A.B'));
  assert.ok(!matcher('a.b').test('axb'));
});

const order = (o = {}) => ({ payment_method: 'mada', total: { amount: 200 }, status: { id: 1 }, ...o });
test('فحص الإصدار بقواعد البراند', () => {
  const R = mergeRules({ rules: {} });
  assert.match(holdReason(order({ payment_method: 'bank' }), {}, R), /تحويل بنكي/);
  assert.equal(holdReason(order({ payment_method: 'bank', total: { amount: 1 } }), {}, R), null); // طلب منصة خارجية بريال
  assert.match(holdReason(order({ payment_method: 'cod' }), {}, R), /عند الاستلام/);
  assert.equal(holdReason(order(), { flags: '🏪 استلام فرع' }, R), null);
  assert.equal(holdReason(order({ payment_method: 'cod' }), { flags: 'استلام من الفرع عنوان ناقص' }, R), null); // بيتحصّل في الفرع
  assert.match(holdReason(order({ payment_method: 'bank' }), { flags: 'استلام من الفرع' }, R), /تحويل بنكي/);
  assert.match(holdReason(order(), { flags: 'استلام من الفرع' }, mergeRules({ rules: { pickup: 'hold' } })), /الفرع/);
  assert.match(holdReason(order(), { courier: 'شحن دولي' }, R), /دولي/);
  assert.match(holdReason(order(), { flags: '⚠️ تنبيه احتيال' }, R), /مدير النظام/);
  assert.equal(holdReason(order(), { flags: '🎁 إهداء' }, R), null);
  const R2 = mergeRules({ rules: { bank: 'issue', cod: 'issue', international: 'issue', gift: 'hold', mirrorPrice: 'real', mirrorStatusId: '77' } });
  assert.equal(holdReason(order({ payment_method: 'bank' }), {}, R2), null);
  assert.equal(holdReason(order({ payment_method: 'cod' }), {}, R2), null);
  assert.equal(holdReason(order(), { courier: 'دولي' }, R2), null);
  assert.match(holdReason(order(), { flags: 'إهداء' }, R2), /الدعم/);
  const R3 = mergeRules({ rules: { mirrorPrice: 'real', mirrorStatusId: '77' } });
  assert.match(holdReason(order({ payment_method: 'bank', total: { amount: 1 } }), {}, R3), /تحويل بنكي/);
  assert.equal(holdReason(order({ payment_method: 'bank', status: { customized: { id: 77 } } }), {}, R3), null);
});

test('الجمعة بتوقيت الرياض', () => {
  assert.equal(isFridayRiyadh(new Date('2026-12-25T10:00:00Z')), true);
  assert.equal(isFridayRiyadh(new Date('2026-12-24T22:00:00Z')), true); // 1 بالليل الجمعة في الرياض
  assert.equal(isFridayRiyadh(new Date('2026-12-26T10:00:00Z')), false);
});

test('مين يصدر: نفس القرار في الواجهة والسيرفر حسب issueWho', async () => {
  const { canIssue } = await import('../src/rules.js');
  const { canIssue: uiCan } = await import('../../src/core/rules.js');
  const cases = [
    ['admin', { role: 'manager', isAdmin: false }, false], ['admin', { role: 'manager', isAdmin: true }, true],
    ['manager', { role: 'manager', isAdmin: false }, true], ['manager', { role: 'fulfillment', isAdmin: false }, false],
    ['fulfillment', { role: 'fulfillment', isAdmin: false }, true],
    ['prep', { role: 'fulfillment', isAdmin: false }, true], ['prep', { role: 'manager', isAdmin: false }, false], ['prep', { role: 'manager', isAdmin: true }, true],
    [undefined, { role: 'viewer', isAdmin: false }, false],
  ];
  for (const [w, who, want] of cases) {
    assert.equal(canIssue(w ? { issueWho: w } : {}, who), want, `${w} ${who.role}`);
    assert.equal(uiCan({ rules: w ? { issueWho: w } : undefined }, { isAdmin: who.isAdmin }, who.role), want, `ui ${w} ${who.role}`);
  }
});
