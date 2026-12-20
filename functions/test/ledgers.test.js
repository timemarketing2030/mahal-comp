import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { moyasarRecord, moyasarSettlement, tabbyRecord, otoRecord, actualsIndex, moyasarHeaders } from '../src/ledgers.js';
import { ttsSign, ttsAuthUrl } from '../src/tiktok-shop.js';
import { normalizeTikTokOrder } from '../src/normalize/tiktok.js';
import { summarize } from '../src/accounting.js';

test('moyasar payment → record (هللة ← ريال، مدى، رقم الطلب من metadata)', () => {
  const r = moyasarRecord({ id: 'pay-1', status: 'paid', amount: 23000, fee: 345, refunded: 0, currency: 'SAR',
    created_at: '2026-12-19T10:00:00Z', source: { type: 'creditcard', company: 'mada' }, metadata: { order_id: '1501' }, description: 'Order #1501' });
  assert.equal(r.amount, 230); assert.equal(r.fee, 3.45); assert.equal(r.method, 'mada');
  assert.deepEqual(r.refs, ['pay-1', '1501']); assert.equal(r.counted, true);
  assert.equal(moyasarRecord({ id: 'x', status: 'paid', amount: 100, fee: 3, source: { type: 'applepay', company: 'visa' } }).method, 'apple_pay');
  assert.equal(moyasarRecord({ id: 'y', status: 'failed', amount: 100, fee: 0, source: {} }).counted, false);
  assert.match(moyasarHeaders({ secretKey: 'sk_test_1' }).Authorization, /^Basic /);
  const st = moyasarSettlement({ id: 's1', amount: 100000, fee: 115, tax: 15, settlement_count: 4, created_at: '2026-12-18T00:00:00Z' });
  assert.equal(st.net, 998.85); assert.equal(st.count, 4);
});

test('tabby payment → record (التحصيل والاسترجاع، من غير عمولة)', () => {
  const r = tabbyRecord({ id: 't1', status: 'CLOSED', amount: '400.00', currency: 'SAR', created_at: '2026-12-19T10:00:00Z',
    order: { reference_id: '1502' }, captures: [{ amount: '400.00' }], refunds: [{ amount: '100.00' }] });
  assert.equal(r.amount, 400); assert.equal(r.refunded, 100); assert.equal(r.fee, null); assert.deepEqual(r.refs, ['t1', '1502']);
});

test('oto shipment → record', () => {
  const r = otoRecord({ shipmentNumber: 'SMSA9', orderId: '#1501', deliveryCompanyName: 'Fastlo', dcCharge: '21.5', currency: 'SAR', shipmentType: 'forward', shipmentCreationDate: '2026-12-19T12:00:00Z' });
  assert.equal(r.cost, 21.5); assert.equal(r.carrier, 'Fastlo'); assert.deepEqual(r.refs, ['1501']); assert.equal(r.kind, 'shipping');
});

test('الحسابات: العمولة والشحن الفعليين بيغلبوا التقدير', () => {
  const orders = [
    // اتدفع بميسر، شحن مجاني، والشحنة على OTO
    { number: '1501', externalId: '1501', status: 'new', createdAt: '2026-12-19T09:00:00Z', total: 230, tax: 30, shippingCharged: 0, items: [], payment: { provider: 'moyasar', method: 'mada', ref: 'pay-1' } },
    // مالوش أرقام فعلية: بيفضل على التقدير
    { number: '1503', externalId: '1503', status: 'new', createdAt: '2026-12-19T09:00:00Z', total: 115, tax: 15, shippingCharged: 0, items: [], payment: { method: 'mada' } },
  ];
  const actuals = [
    moyasarRecord({ id: 'pay-1', status: 'paid', amount: 23000, fee: 345, refunded: 0, source: { type: 'creditcard', company: 'mada' }, metadata: {} }),
    otoRecord({ shipmentNumber: 'A1', orderId: '1501', deliveryCompanyName: 'Fastlo', dcCharge: 18, shipmentType: 'forward' }),
    otoRecord({ shipmentNumber: 'A1', orderId: '1501', deliveryCompanyName: 'Fastlo', dcCharge: 9, shipmentType: 'return' }),
  ];
  const s = summarize({ orders, actuals, settings: { shipCostPerOrder: 25 }, fees: { payments: { mada: { pct: 1, fixed: 1 } } }, from: '2026-12-19', to: '2026-12-19' });
  const d = s.days[0];
  // ميسر الفعلي 3.45 + التقدير للتاني (1% من 115 + 1 = 2.15)
  assert.equal(d.fees, 5.6);
  // OTO الفعلي (رايح + مرتجع 27) + الثابت للتاني (25)
  assert.equal(d.shipping, 52);
  assert.deepEqual(s.seen.actual, { fees: 1, shipping: 1 });
  assert.equal(s.seen.couriers.Fastlo, 1);
  const idx = actualsIndex(actuals);
  assert.equal(idx.fee({ payment: { ref: 'pay-1' } }), 3.45);
  assert.equal(idx.fee({ number: '9999' }), null);
});

test('tiktok shop: التوقيع زي توثيق تيك توك (مسار + مفاتيح مترتبة + بودي، ملفوفين بالسيكرت)', () => {
  const params = { app_key: 'k1', timestamp: '1700000000', shop_cipher: 'C', access_token: 'ignored', sign: 'ignored' };
  const body = { update_time_ge: 1 };
  const want = createHmac('sha256', 'sec').update('sec' + '/order/202309/orders/search' + 'app_keyk1shop_cipherCtimestamp1700000000' + JSON.stringify(body) + 'sec').digest('hex');
  assert.equal(ttsSign('/order/202309/orders/search', params, body, 'sec'), want);
  assert.match(ttsAuthUrl({ serviceId: '7123' }, 'abc'), /service_id=7123&state=abc/);
});

test('tiktok shop order → unified order', () => {
  const o = normalizeTikTokOrder({ id: '5771', status: 'AWAITING_SHIPMENT', create_time: 1797700000, update_time: 1797700500,
    payment: { currency: 'SAR', sub_total: '200', shipping_fee: '10', seller_discount: '20', total_amount: '190', tax: '0', platform_discount: '5' },
    line_items: [{ seller_sku: 'OUD1', product_name: 'عود', sale_price: '100', product_id: 'p1' }, { seller_sku: 'OUD1', product_name: 'عود', sale_price: '100', product_id: 'p1' }],
    recipient_address: { region_code: 'SA', district_info: [{ address_level: 'L1', address_name: 'Riyadh Region' }, { address_level: 'L2', address_name: 'Riyadh' }] },
    shipping_provider: 'SMSA', tracking_number: 'T1', user_id: 'u9' }, { brandId: 'broaq' });
  assert.equal(o.id, 'tiktok_shop_5771'); assert.equal(o.status, 'new'); assert.equal(o.total, 190);
  assert.equal(o.items.length, 1); assert.equal(o.items[0].qty, 2); assert.equal(o.items[0].total, 200);
  assert.equal(o.customer.city, 'Riyadh'); assert.equal(o.customer.phoneHash, null); assert.equal(o.shipping.tracking, 'T1');
  assert.equal(o.checks.paymentMethod, 'tiktok_shop');
});
