// تيك توك شوب ← الطلب الموحّد. كل line_item قطعة واحدة، فبنجمّع القطع بنفس الـ SKU.
// تيك توك مابتدّيش رقم العميل للبائع، فالعميل بيبقى المدينة والدولة بس.
import { num } from './order.js';

const ST = { UNPAID: 'pending_payment', ON_HOLD: 'on_hold', AWAITING_SHIPMENT: 'new', PARTIALLY_SHIPPING: 'preparing',
  AWAITING_COLLECTION: 'preparing', IN_TRANSIT: 'shipped', DELIVERED: 'delivered', COMPLETED: 'completed', CANCELLED: 'cancelled' };

export function normalizeTikTokOrder(o, { brandId }) {
  const by = new Map();
  for (const l of o.line_items || []) {
    const key = l.seller_sku || l.sku_id || l.product_name;
    const cur = by.get(key) || { sku: l.seller_sku || null, name: l.product_name || l.sku_name || key, qty: 0, price: num(l.sale_price), total: 0, productRef: l.product_id ? String(l.product_id) : null };
    cur.qty++; cur.total = num(cur.total + num(l.sale_price));
    by.set(key, cur);
  }
  const items = [...by.values()];
  const p = o.payment || {};
  const cancelledLines = (o.line_items || []).length && (o.line_items || []).every(l => l.is_gift || /CANCEL/.test(l.display_status || ''));
  const status = ST[o.status] || (cancelledLines ? 'cancelled' : 'on_hold');
  const addr = o.recipient_address || {};
  const level = n => (addr.district_info || []).find(d => d.address_level === n)?.address_name || null;
  const refundedTotal = (o.line_items || []).filter(l => /RETURN|REFUND/.test(l.display_status || '')).reduce((s, l) => s + num(l.sale_price), 0);
  return {
    id: `tiktok_shop_${o.id}`, brandId, channel: 'tiktok_shop', externalId: String(o.id), number: String(o.id),
    status, rawStatus: o.status || null,
    createdAt: o.create_time ? new Date(o.create_time * 1000).toISOString() : null,
    updatedAt: new Date((o.update_time || o.create_time || 0) * 1000).toISOString(),
    currency: p.currency || 'SAR',
    subtotal: num(p.sub_total ?? items.reduce((s, i) => s + i.total, 0)),
    discount: num(p.seller_discount), shippingCharged: num(p.shipping_fee), tax: num(p.tax ?? p.product_tax),
    total: num(p.total_amount), refunded: num(refundedTotal), coupons: [],
    items,
    customer: { name: null, phoneHash: null, city: level('L2') || level('L1') || null, country: addr.region_code || null, externalId: o.user_id ? String(o.user_id) : null },
    checks: { fraud: false, international: false, bankTransfer: false, cod: !!o.is_cod, pickup: false, gift: false, courier: o.shipping_provider || null,
      addressIncomplete: false, paymentMethod: 'tiktok_shop' },
    payment: { provider: 'tiktok_shop', method: o.payment_method_name || null, ref: String(o.id), status: status === 'pending_payment' ? 'unpaid' : 'paid' },
    shipping: { provider: o.shipping_provider || (o.fulfillment_type === 'FULFILLMENT_BY_TIKTOK' ? 'tiktok' : null), method: o.delivery_option_name || null,
      tracking: o.tracking_number || null, trackingUrl: null, labelUrl: null, status: o.status || null },
    ext: { tiktok_shop: { fulfillment: o.fulfillment_type || null, platformDiscount: num(p.platform_discount), deliveryType: o.delivery_type || null } },
  };
}
