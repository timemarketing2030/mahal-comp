import test from 'node:test';
import assert from 'node:assert/strict';
import { taskPlace } from '../../src/core/task-place.js';

const brands = [{ id: 'b1', modules: { seo: { enabled: true }, ads: { enabled: true } } }];
const t = { brandId: 'b1', module: 'seo' }, who = modules => ({ email: 'x@y', brands: { b1: { modules } } });
test('مهمة السيو بتفتح على شغل السيو مش الملخص', () => assert.deepEqual(taskPlace(t, who({ seo: 'manager' }), brands), { href: '#/b1/seo/seo:work' }));
test('قسم مش مفتوح للشخص: بنقول مقفول بدل لينك بيرميه على الرئيسية', () => assert.deepEqual(taskPlace(t, who({ ads: 'manager' }), brands), { locked: true }));
test('قسم من غير تاب محدد، ومهمة من غير براند', () => {
  assert.equal(taskPlace({ brandId: 'b1', module: 'ads' }, who({ ads: 'manager' }), brands).href, '#/b1/ads');
  assert.equal(taskPlace({ module: 'seo' }, who({}), brands), null);
});
