import test from 'node:test';
import assert from 'node:assert/strict';
import { callError } from '../../src/core/call-error.js';

test('خطأ السيرفر: قطع النت غير وقوع الدالة، ورسالتنا بتفضل زي ما هي', () => {
  assert.match(callError(new Error('internal')), /اتقطع/); assert.match(callError(new Error('internal [0]')), /اتقطع/);
  assert.match(callError(new Error('INTERNAL')), /في السيرفر/); assert.match(callError(null), /في السيرفر/);
  assert.equal(callError(new Error('الطلب مش في التجميعة دي')), 'الطلب مش في التجميعة دي');
});
