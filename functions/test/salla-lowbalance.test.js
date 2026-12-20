import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lowBalanceRefs } from '../src/salla-issue.js';

test('رفض بسبب الرصيد بيطلّع أرقام الطلبات', () => {
  const out = { plan: [{ ref: 1, ok: false, step: 'issue', msg: 'الإصدار اترفض: رصيد المحفظة غير كافٍ' }, { ref: 2, ok: false, skip: true, msg: 'ليه بوليصة قبل كده' }] };
  assert.deepEqual(lowBalanceRefs(out), ['1']);
  assert.deepEqual(lowBalanceRefs({ plan: [{ ref: 5, ok: false, step: 'issue', msg: 'الإصدار اترفض: Insufficient wallet balance' }] }), ['5']);
});
test('رفض لسبب تاني أو نجاح = مفيش إشعار', () => {
  assert.deepEqual(lowBalanceRefs({ plan: [{ ref: 1, ok: false, step: 'issue', msg: 'الإصدار اترفض: حقل الكود الجغرافي للشحن مطلوب' }] }), []);
  assert.deepEqual(lowBalanceRefs({ plan: [{ ref: 1, ok: true, step: 'issue', msg: 'pending' }], operations: [{ status: 'pending' }] }), []);
  assert.deepEqual(lowBalanceRefs({}), []);
});
test('العملية رجعت فشل بسبب الرصيد', () => {
  assert.deepEqual(lowBalanceRefs({ plan: [{ ref: 9, ok: true, step: 'issue' }], operations: [{ status: 'failed', message: 'wallet balance is not enough' }] }), ['9']);
});
