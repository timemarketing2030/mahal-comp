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

import { shipToOf as shipToOf2, addrOf } from '../src/salla-issue.js';
test('العنوان من shipments[].ship_to (شكل تفاصيل الطلب الجديد)', () => {
  const det = { shipments: [{ ship_to: { name: 'س', country: 'السعودية', city: 'الرياض', address_line: 'شارع', block: 'حي العليا', postal_code: '70633' } }] };
  assert.equal(addrOf(det).city, 'الرياض');
  assert.equal(shipToOf2(det), null); // أسامي من غير أرقام ← بتتحول لأرقام في resolveShipTo
  assert.equal(shipToOf2({ shipments: [{ ship_to: { country_id: 1, city_id: 2, address_line: 'x' } }] }).city, 2);
});

import { courierOf, holdReason } from '../src/salla-issue.js';
import { RULE_DEFAULTS } from '../src/rules.js';
test('اسم الشركة بيتقري من شحنة الطلب، والمرتجع مابيتحسبش', () => {
  assert.equal(courierOf({ shipments: [{ type: 'return', courier_name: 'س' }, { type: 'shipment', courier_name: 'سحاب' }] }), 'سحاب');
  assert.equal(courierOf({ shipments: [{ type: 'pickup' }] }), '');
  assert.equal(courierOf(null), '');
});
test('طلب اتغير في سلة لاستلام من الفرع بيتقال عليه كده حتى لو علامته لسه ماوصلتش', () => {
  assert.match(holdReason({ features: { pickable: true } }, {}, RULE_DEFAULTS), /استلام من الفرع/);
  assert.equal(holdReason({ features: { pickable: false }, payment_method: 'mada' }, {}, RULE_DEFAULTS), null);
});
