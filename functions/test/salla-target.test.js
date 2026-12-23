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

import { courierOf, holdReason, isPickup } from '../src/salla-issue.js';
import { RULE_DEFAULTS } from '../src/rules.js';
test('اسم الشركة بيتقري من شحنة الطلب، والمرتجع مابيتحسبش', () => {
  assert.equal(courierOf({ shipments: [{ type: 'return', courier_name: 'س' }, { type: 'shipment', courier_name: 'سحاب' }] }), 'سحاب');
  assert.equal(courierOf({ shipments: [{ type: 'pickup' }] }), '');
  assert.equal(courierOf(null), '');
});
test('استلام من الفرع بيتعرف من سلة حتى لو علامته لسه ماوصلتش، والشحنة هي المرجع', () => {
  assert.equal(isPickup({ features: { pickable: true } }, null), true);
  assert.equal(isPickup({}, [{ type: 'pickup' }]), true);
  assert.equal(isPickup({}, [{ type: 'shipment' }], 'استلام من الفرع'), false); // خدمة العملاء رجّعته شحن والعلامة قديمة
  assert.equal(isPickup({}, [{ type: 'return' }], ''), false);
  assert.equal(holdReason({ features: { pickable: false }, payment_method: 'mada' }, {}, RULE_DEFAULTS), null);
});

import { convertOrder } from '../src/salla-issue.js';
const convRules = { convertToId: '2135451995', convertToName: 'سحاب' };
const convArgs = { id: 5, target: 2135451995, name: 'سحاب', shippingCost: 24, shipTo: { country: 1, city: 2 }, total: 96.6 };
const fake = (put, ships) => { const calls = []; const call = async (m, path, body) => { calls.push({ m, path, body }); return m === 'put' ? put : { status: 200, body: { data: ships } }; }; return { call, calls }; };
test('التحويل بيبعت نفس الشحن والعنوان من غير رقم فرع، وبيتأكد من الشركة', async () => {
  const f = fake({ status: 200, body: { data: { amounts: { total: { amount: 96.6 } } } } }, [{ type: 'shipment', courier_id: 2135451995, courier_name: 'سحاب للحلول اللوجستية (مبرد)' }]);
  assert.equal((await convertOrder(f.call, convArgs, convRules)).ok, true);
  assert.deepEqual(f.calls[0].body, { delivery_method: 'shipping', courier_id: 2135451995, shipping_cost: 24, ship_to: { country: 1, city: 2 } });
});
test('طلب اتقلب استلام من الفرع بيقف ويتعلّم', async () => {
  const f = fake({ status: 200, body: { data: { amounts: { total: { amount: 69 } } } } }, [{ type: 'pickup' }]);
  const c = await convertOrder(f.call, convArgs, convRules);
  assert.equal(c.ok, false); assert.equal(c.flipped, true); assert.match(c.msg, /استلام من الفرع/);
});
test('الرفض، والشركة القديمة، والإجمالي المتغير، وعدم التأكد: مفيش إصدار', async () => {
  const ok = { status: 200, body: { data: { amounts: { total: { amount: 96.6 } } } } }, sahab = [{ type: 'shipment', courier_id: 2135451995, courier_name: 'سحاب' }];
  const run = async (put, ships) => convertOrder(fake(put, ships).call, convArgs, convRules);
  assert.match((await run({ status: 422, body: { error: { message: 'x' } } }, [])).msg, /اترفض: x/);
  assert.match((await run(ok, [{ type: 'shipment', courier_id: 1, courier_name: 'أرامكس' }])).msg, /لسه على «أرامكس»/);
  const none = await run(ok, null); assert.equal(none.ok, false); assert.equal(none.flipped, false);
  assert.match((await run({ status: 200, body: { data: { amounts: { total: { amount: 90 } } } } }, sahab)).msg, /الإجمالي اتغير/);
});

import { pointMissing, pointMsg } from '../src/salla-issue.js';
test('عنوان كامل من غير نقطة على الخريطة (سلة بترجّع 0): بنقول الحل بدل كود الخطأ', async () => {
  const shipTo = shipToOf({ shipments: [{ ship_to: { country_id: 1, city_id: 2, short_address: 'ABCD1234', latitude: 0, longitude: 0 } }] });
  assert.equal(pointMissing(shipTo), true); assert.equal(shipTo.geo_coordinates, undefined);
  const geo = { status: 422, body: { error: { message: 'alert.invalid_fields', fields: { 'ship_to.geo_coordinates': ['حقل الكود الجغرافي للشحن مطلوب'] } } } };
  const c = await convertOrder(fake(geo, []).call, { ...convArgs, shipTo }, convRules);
  assert.deepEqual([c.ok, c.noPoint, c.address], [false, true, true]); assert.match(c.msg, /ABCD1234/); assert.doesNotMatch(c.msg, /invalid_fields/);
  // النقطة موجودة أو الرفض لسبب تاني: رسالة سلة زي ما هي
  assert.match((await convertOrder(fake(geo, []).call, { ...convArgs, shipTo: { ...shipTo, geo_coordinates: { lat: 1, lng: 1 } } }, convRules)).msg, /اترفض/);
  assert.equal((await convertOrder(fake({ status: 422, body: { error: { message: 'x' } } }, []).call, { ...convArgs, shipTo }, convRules)).noPoint, undefined);
  assert.match(pointMsg({}, 'سحاب'), /بالحي والمدينة/);
});
