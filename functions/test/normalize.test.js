// بيانات وهمية بالكامل بنفس شكل ووكومرس وسلة
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWooOrder } from '../src/normalize/woocommerce.js';
import { normalizeSallaOrder } from '../src/normalize/salla.js';
import { transactionsFor } from '../src/normalize/order.js';

const woo = {
  id: 9001, number: '9001', status: 'completed', currency: 'SAR',
  date_created_gmt: '2026-09-20T10:00:00', date_modified_gmt: '2026-09-21T10:00:00',
  discount_total: '0', shipping_total: '25.00', total_tax: '10.43', total: '107.00', transaction_id: 'pay_demo',
  payment_method: 'moyasar_apple_pay', date_paid: '2026-09-20T10:01:00', customer_id: 0,
  billing: { first_name: 'تجربة', last_name: 'وهمي', phone: '0500000000', city: 'Riyadh', country: 'SA' },
  shipping: { city: '', country: 'SA' },
  line_items: [{ product_id: 11, variation_id: 0, name: 'منتج', quantity: 1, subtotal: '72', total: '72', price: 72, sku: 'X1' }],
  shipping_lines: [{ method_id: 'flat_rate' }], refunds: [],
  meta_data: [
    { key: '_wc_order_attribution_utm_source', value: 'instagram' },
    { key: '_store_fastlo_tracknumber', value: 'TRK1' },
    { key: '_store_city_ar', value: 'الرياض' },
    { key: '_store_phone_verified', value: '1' },
    { key: '_store_rewards', value: '50' },
  ],
};
const metaMap = {
  'shipping.provider': 'fastlo', 'shipping.tracking': '_store_fastlo_tracknumber',
  'delivery.city': '_store_city_ar', 'verification.phoneVerified': '_store_phone_verified',
  'ext.rewards.points': '_store_rewards',
};

test('woocommerce: الأساس والملحقات', async () => {
  const o = await normalizeWooOrder(woo, { brandId: 'b1', metaMap });
  assert.equal(o.id, 'woocommerce_9001');
  assert.equal(o.status, 'completed');
  assert.equal(o.total, 107);
  assert.equal(o.shippingCharged, 25);
  assert.equal(o.createdAt, '2026-09-20T10:00:00Z');
  assert.deepEqual(o.payment, { provider: 'moyasar', method: 'apple_pay', ref: 'pay_demo', status: 'paid' });
  assert.equal(o.shipping.provider, 'fastlo');
  assert.equal(o.shipping.tracking, 'TRK1');
  assert.equal(o.customer.city, 'الرياض');
  assert.equal(o.attribution.source, 'instagram');
  assert.equal(o.verification.phoneVerified, true);
  assert.deepEqual(o.ext, { rewards: { points: '50' } });
  assert.match(o.customer.phoneHash, /^[0-9a-f]{24}$/);
  assert.ok(!JSON.stringify(o).includes('0500000000'), 'الرقم الصريح مايتخزنش');
});

test('woocommerce: من غير metaMap الملحقات الفاضية بتتشال', async () => {
  const o = await normalizeWooOrder({ ...woo, meta_data: [] }, { brandId: 'b1' });
  assert.equal(o.delivery, undefined);
  assert.equal(o.attribution, undefined);
  assert.equal(o.ext, undefined);
  assert.equal(o.shipping.method, 'flat_rate');
});

test('woocommerce: المرتجع بيولّد معاملة سالبة', async () => {
  const o = await normalizeWooOrder({ ...woo, status: 'refunded', refunds: [{ total: '-72' }] }, { brandId: 'b1' });
  assert.equal(o.status, 'refunded');
  assert.deepEqual(transactionsFor(o).map(t => [t.type, t.amount]), [['sale', 107], ['refund', -72]]);
});

test('الطلب الملغي مايتحسبش في الإيراد', async () => {
  const o = await normalizeWooOrder({ ...woo, status: 'cancelled' }, { brandId: 'b1' });
  assert.deepEqual(transactionsFor(o), []);
});

test('salla: نفس الشكل الموحّد', async () => {
  const o = await normalizeSallaOrder({
    id: 555, reference_id: 1001, status: { slug: 'under_review' }, date: { date: '2026-12-19 12:00:00.000000' },
    amounts: { sub_total: { amount: 800, currency: 'SAR' }, shipping_cost: { amount: 40 }, total: { amount: 840, currency: 'SAR' } },
    payment_method: 'mada', customer: { first_name: 'تجربة', mobile_code: '+966', mobile: 500000000, city: 'جدة', id: 7 },
    items: [{ name: 'عود', quantity: 2, sku: 'O1', product_id: 3, amounts: { total: { amount: 800 } } }],
  }, { brandId: 'b2' });
  assert.equal(o.id, 'salla_555');
  assert.equal(o.number, '1001');
  assert.equal(o.status, 'new');
  assert.equal(o.total, 840);
  assert.equal(o.createdAt, '2026-12-19T09:00:00.000Z');
  assert.equal(o.items[0].qty, 2);
  assert.equal(o.customer.city, 'جدة');
});

test('salla: الطلب الممسوح من لوحة سلة = ملغي (لا مفتوح ولا مبيعات)', async () => {
  const o = await normalizeSallaOrder({ id: 1, reference_id: 2, status: { slug: 'deleted' }, amounts: { total: { amount: 50, currency: 'SAR' } }, items: [] }, { brandId: 'x' });
  assert.equal(o.status, 'cancelled'); assert.equal(o.rawStatus, 'deleted');
});
