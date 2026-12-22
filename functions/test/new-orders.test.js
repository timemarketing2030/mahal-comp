import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFreshOrder, newOrdersNote, orderPanelUrl } from '../src/sync.js';

test('isFreshOrder: آخر يومين ومش ملغي', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  assert.equal(isFreshOrder({ createdAt: '2026-12-22T10:00:00Z', status: 'new' }, now), true);
  assert.equal(isFreshOrder({ createdAt: '2026-12-19T10:00:00Z', status: 'new' }, now), false);
  assert.equal(isFreshOrder({ createdAt: '2026-12-22T10:00:00Z', status: 'cancelled' }, now), false);
  assert.equal(isFreshOrder({ status: 'new' }, now), false);
});

test('newOrdersNote + orderPanelUrl', () => {
  const o = { number: '403-1234567-1234567', total: 150, currency: 'SAR', items: [{ qty: 2 }, { qty: 1 }], customer: { city: 'Riyadh', country: 'SA' }, shipping: { provider: 'amazon_fba' } };
  const n = newOrdersNote('amazon', [o]);
  assert.equal(n.title, '🛒 طلب جديد على أمازون');
  assert.equal(n.body, '#403-1234567-1234567 · 3 قطعة · 150 SAR · Riyadh · FBA');
  assert.match(newOrdersNote('noon', [o, o]).title, /2 طلبات جديدة على نون/);
  assert.equal(newOrdersNote('amazon', Array(12).fill(o)).body.split('\n').length, 11);
  assert.equal(orderPanelUrl('amazon', o), 'https://sellercentral.amazon.sa/orders-v3/order/403-1234567-1234567');
  assert.equal(orderPanelUrl('amazon', { ...o, customer: { country: 'AE' } }), 'https://sellercentral.amazon.ae/orders-v3/order/403-1234567-1234567');
  assert.equal(orderPanelUrl('noon', o), null);
});

test('parseAmazonMail: رقم الطلب والاسم ولينك الرد، ومن غير إيميلات', async () => {
  const { parseAmazonMail, brandFor } = await import('../src/market-messages.js');
  const m = parseAmazonMail({ id: 'g1', from: '"Sara - Amazon Marketplace" <abc123@marketplace.amazon.sa>', subject: 'Inquiry from Amazon customer Sara (Order: 403-1234567-7654321)',
    text: 'Hi, where is my order?\nreply to abc123@marketplace.amazon.sa\n\n\n\nthanks', links: ['https://sellercentral.amazon.sa/help', 'https://sellercentral.amazon.sa/messaging/thread?id=9'], date: '2026-12-22T10:00:00Z' });
  assert.equal(m.orderId, '403-1234567-7654321');
  assert.equal(m.fromName, 'Sara');
  assert.equal(m.link, 'https://sellercentral.amazon.sa/messaging/thread?id=9');
  assert.ok(!/@/.test(m.text) && !/\n{3}/.test(m.text));
  const ae = parseAmazonMail({ id: 'g2', from: 'x <y@marketplace.amazon.ae>', subject: 'hello', text: 'no order' });
  assert.equal(ae.orderId, null);
  assert.equal(ae.link, 'https://sellercentral.amazon.ae/messaging/inbox');
  const db = { doc: p => ({ get: async () => ({ exists: p === 'W/brands/b2/orders/amazon_403-1234567-7654321' }) }) };
  assert.equal((await brandFor(db, 'W', [{ id: 'b1' }, { id: 'b2' }], m)).id, 'b2');
  assert.equal(await brandFor(db, 'W', [{ id: 'b1' }, { id: 'b2' }], ae), null);
  assert.equal((await brandFor(db, 'W', [{ id: 'b1' }], ae)).id, 'b1');
});
