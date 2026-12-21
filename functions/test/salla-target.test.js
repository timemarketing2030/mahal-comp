import test from 'node:test';
import assert from 'node:assert/strict';
import { isTarget } from '../src/salla-issue.js';
import { matcher } from '../src/rules.js';

const rules = { convertMatch: 'لوجست|أرامكس|ارامكس|فاستلو|fastlo|aramex', convertToId: '2135451995', convertToName: 'سحاب' };
test('الشركة البديلة نفسها مابتتحولش حتى لو اسمها بيطابق القاعدة', () => {
  const name = 'سحاب للحلول اللوجستية (مبرد)';
  assert.ok(matcher(rules.convertMatch).test(name));
  assert.equal(isTarget(name, rules), true);
  assert.equal(isTarget('أرامكس - شحن عادي', rules), false);
  assert.equal(isTarget('', rules), false);
});

import { errMsg, shipToOf } from '../src/salla-issue.js';
test('رسالة رفض سلة بتقول الحقول الناقصة', () => {
  assert.match(errMsg({ error: { message: 'alert.invalid_fields', fields: { 'ship_to.short_address': ['مطلوب'] } } }), /short_address: مطلوب/);
  assert.equal(errMsg({ message: 'x' }), 'x');
});
test('عنوان الشحن بيتبني بس لو فيه أرقام الدولة والمدينة', () => {
  assert.equal(shipToOf({ shipping: { address: { country: 'السعودية', city: 'حائل' } } }), null);
  const t = shipToOf({ ship_to: { country_id: 1473353380, city_id: 45873641, district: { id: 1527098037 }, short_address: 'HAAA3327', building_number: '3327', additional_number: '7299', postal_code: '55412', address_line: 'x', latitude: 27.5, longitude: 41.7 } });
  assert.deepEqual([t.country, t.city, t.district, t.short_address, t.geo_coordinates.lat], [1473353380, 45873641, 1527098037, 'HAAA3327', 27.5]);
});
