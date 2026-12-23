import test from 'node:test';
import assert from 'node:assert/strict';
import { blockedByHost } from '../src/sync.js';

test('السحب: 403 من ووكومرس بس هو اللي بيطلب نسخة سيرفر جديدة', () => {
  const r = (type, error, brandId = 'b1') => ({ brandId, type, count: 0, error });
  assert.deepEqual(blockedByHost([r('woocommerce', 'السحب وقف: HTTP 403'), r('salla', null)]), ['b1']);
  assert.deepEqual(blockedByHost([r('woocommerce', null), r('woocommerce', 'السحب وقف: HTTP 401'), r('salla', 'السحب وقف: HTTP 403'), { brandId: 'x', type: 'woocommerce', skipped: true }]), []);
  assert.deepEqual(blockedByHost(null), []);
});
