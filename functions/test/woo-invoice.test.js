import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wooInvoice } from '../src/woo-invoice.js';
import { channelRules, bundleGaps } from '../src/channel-issue-model.js';

const order = { id: 9, number: '1001', currency: 'SAR', date_created_gmt: '2026-12-29T10:00:00', date_paid_gmt: '2026-12-29T10:05:00', payment_method_title: 'بطاقة', total: '207.00', total_tax: '27.00', discount_total: '20.00', shipping_total: '25.00',
  tax_lines: [{ rate_percent: 15 }], fee_lines: [], billing: { first_name: 'عميل', last_name: 'تجريبي', phone: '0500000000', email: 'a@example.com', city: 'الرياض', address_1: 'شارع' }, shipping: { address_1: '' },
  line_items: [{ name: 'زيت', quantity: 2, subtotal: '175.00', subtotal_tax: '26.25', total: '155.00', image: { src: 'https://x/y.jpg' } }] };

test('فاتورة ووكومرس: الأرقام من الطلب والمجموع بيقفل', () => {
  const i = wooInvoice(order, { ref: '1001', courier: 'أرامكس', tracking: '55' });
  assert.equal(i.subTotal - i.discount + i.shipping + i.fees + i.tax, i.total);
  assert.deepEqual([i.items[0].price, i.items[0].total, i.items[0].withTax, i.taxPct], [87.5, 175, 201.25, 15]);
  assert.equal(i.customer.name, 'عميل تجريبي'); assert.equal(i.customer.city, 'الرياض');
  assert.deepEqual(i.ship, { courier: 'أرامكس', tracking: '55' });
});
test('متجر من غير ضريبة: مفيش ضريبة متألفة، والطلب غير المدفوع مابيتكتبش مدفوع', () => {
  const i = wooInvoice({ ...order, total_tax: '0.00', tax_lines: [], date_paid_gmt: null, total: '180.00' });
  assert.deepEqual([i.tax, i.taxPct, i.items[0].tax, i.items[0].withTax, i.paid], [0, 0, null, null, 0]);
});
test('ووكومرس فاتورته بتتعمل من المنصة، والتجميعة ناقصة من غيرها إلا لو القاعدة «مش مطلوبة»', () => {
  assert.equal(channelRules({}, 'woocommerce').platformInvoice, 'make'); assert.equal(channelRules({}, 'amazon').platformInvoice, 'need');
  const b = { channel: 'woocommerce', orders: [{ ref: '1', tracking: '5', labelUrl: 'x' }] };
  assert.match(bundleGaps(b, channelRules({}, 'woocommerce')).join(), /ماتعملتش/);
  assert.doesNotMatch(bundleGaps(b, channelRules({ channels: { woocommerce: { platformInvoice: 'off' } } }, 'woocommerce')).join(), /الفاتورة/);
});
