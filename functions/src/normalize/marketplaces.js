// ترينديول ونون وأمازون ← الطلب الموحّد.
// المنصات دي مابتدّيش رقم العميل (ولا عنوانه في أمازون من غير الصلاحية المقيدة)، فالعميل بيبقى المدينة بس.
import { num } from './order.js';

const base = (channel, brandId, ext) => ({ id: `${channel}_${ext}`, brandId, channel, externalId: String(ext), refunded: 0, coupons: [] });
const iso = v => (v == null || v === '' ? null : new Date(typeof v === 'number' ? v : Date.parse(v)).toISOString());
const checks = extra => ({ fraud: false, international: false, bankTransfer: false, cod: false, pickup: false, gift: false, courier: null, addressIncomplete: false, paymentMethod: null, ...extra });

// ─── ترينديول: كل «باكدج» شحنة لوحدها (الطلب الواحد ممكن يتقسم) ───
const TY = { Awaiting: 'pending_payment', Created: 'new', Picking: 'preparing', Invoiced: 'preparing', Shipped: 'shipped',
  AtCollectionPoint: 'shipped', Delivered: 'delivered', UnDelivered: 'failed', Cancelled: 'cancelled', UnSupplied: 'cancelled',
  Returned: 'refunded', Verified: 'new' };
export function normalizeTrendyolOrder(p, { brandId }) {
  const ext = p.shipmentPackageId || p.id;
  const st = p.shipmentPackageStatus || p.status;
  const items = (p.lines || []).map(l => ({ sku: l.stockCode || l.merchantSku || l.barcode || null, name: l.productName, qty: l.quantity || 1,
    price: num(l.lineUnitPrice ?? l.price), total: num(l.lineGrossAmount ?? (l.price * (l.quantity || 1))), productRef: l.barcode || l.productCode ? String(l.barcode || l.productCode) : null }));
  const total = num(p.packageTotalPrice ?? p.totalPrice);
  const discount = num(p.packageTotalDiscount ?? p.totalDiscount);
  return {
    ...base('trendyol', brandId, ext), number: String(p.orderNumber || ext),
    status: TY[st] || 'on_hold', rawStatus: st || null,
    createdAt: iso(p.orderDate), updatedAt: iso(p.lastModifiedDate || p.orderDate),
    currency: p.currencyCode || 'SAR',
    subtotal: num(items.reduce((s, i) => s + i.total, 0)), discount, shippingCharged: 0, tax: 0, total,
    refunded: st === 'Returned' ? total : 0,
    items,
    customer: { name: null, phoneHash: null, city: p.shipmentAddress?.city || null, country: p.shipmentAddress?.countryCode || null, externalId: p.customerId ? String(p.customerId) : null },
    checks: checks({ international: !!(p.shipmentAddress?.countryCode && !['SA', 'AE', 'KW'].includes(p.shipmentAddress.countryCode)) }),
    shipping: p.cargoTrackingNumber || p.cargoProviderName ? { provider: p.cargoProviderName || null, tracking: p.cargoTrackingNumber ? String(p.cargoTrackingNumber) : null, trackingUrl: p.cargoTrackingLink || null, labelUrl: null, status: st || null } : undefined,
    ext: { trendyol: { orderNumber: String(p.orderNumber || ''), storeFront: p.storeFrontCode || null } },
  };
}

// ─── نون (FBPI): الحالة على مستوى المنتج، فبنحسب حالة الطلب من منتجاته ───
export function normalizeNoonOrder(o, { brandId }) {
  const items = (o.items || []).map(i => ({ sku: i.partner_sku || null, name: i.partner_sku || i.mp_item_nr, qty: 1,
    price: num(i.delivered_invoice_price), total: num(i.delivered_invoice_price), productRef: i.partner_sku || null,
    status: i.integration_status || i.mp_status || null }));
  const all = o.items || [];
  const cancelled = all.length && all.every(i => i.mp_status === 'MP_ITEM_STATUS_CANCELLED' || /OUT_OF_STOCK/.test(i.integration_status || ''));
  const shipped = all.length && all.every(i => /SHIPPED/.test(i.integration_status || '') || i.mp_status === 'MP_ITEM_STATUS_CANCELLED');
  const status = cancelled ? 'cancelled' : shipped ? 'shipped' : all.some(i => /ACKNOWLEDGED/.test(i.integration_status || '')) ? 'preparing' : 'new';
  const live = items.filter((_, k) => all[k].mp_status !== 'MP_ITEM_STATUS_CANCELLED');
  const total = num(live.reduce((s, i) => s + i.total, 0));
  return {
    ...base('noon', brandId, o.fbpi_order_nr), number: String(o.mp_order_nr || o.fbpi_order_nr),
    status, rawStatus: status,
    createdAt: iso(o.order_created_at), updatedAt: iso(o.updated_at || o.order_created_at),
    currency: o.currency_code || 'SAR',
    subtotal: total, discount: 0, shippingCharged: 0, tax: 0, total,
    items,
    customer: { name: null, phoneHash: null, city: null, country: o.customer_country_code || null, externalId: null },
    checks: checks({ international: !!(o.customer_country_code && o.mp_country_code && o.customer_country_code !== o.mp_country_code) }),
    ext: { noon: { marketplace: o.mp_code || 'noon', country: o.mp_country_code || null, warehouse: o.warehouse_code || null } },
  };
}

// ─── أمازون: الطلب + منتجاته (orderItems بتتجاب لوحدها) ───
const AMZ = { Pending: 'pending_payment', PendingAvailability: 'pending_payment', Unshipped: 'new', PartiallyShipped: 'preparing',
  InvoiceUnconfirmed: 'new', Shipped: 'shipped', Canceled: 'cancelled', Unfulfillable: 'failed' };
const money = m => num(m?.Amount);
export function normalizeAmazonOrder(o, { brandId }) {
  const items = (o._items || []).map(i => ({ sku: i.SellerSKU || null, name: i.Title || i.ASIN, qty: i.QuantityOrdered || 0,
    price: i.QuantityOrdered ? num(money(i.ItemPrice) / i.QuantityOrdered) : money(i.ItemPrice), total: money(i.ItemPrice), productRef: i.ASIN || null }));
  const discount = num((o._items || []).reduce((s, i) => s + money(i.PromotionDiscount) + money(i.ShippingDiscount), 0));
  const shippingCharged = num((o._items || []).reduce((s, i) => s + money(i.ShippingPrice), 0));
  const tax = num((o._items || []).reduce((s, i) => s + money(i.ItemTax) + money(i.ShippingTax), 0));
  return {
    ...base('amazon', brandId, o.AmazonOrderId), number: o.AmazonOrderId,
    status: AMZ[o.OrderStatus] || 'on_hold', rawStatus: o.OrderStatus || null,
    createdAt: iso(o.PurchaseDate), updatedAt: iso(o.LastUpdateDate || o.PurchaseDate),
    currency: o.OrderTotal?.CurrencyCode || 'SAR',
    subtotal: num(items.reduce((s, i) => s + i.total, 0)), discount, shippingCharged, tax, total: money(o.OrderTotal),
    items,
    customer: { name: null, phoneHash: null, city: o.ShippingAddress?.City || null, country: o.ShippingAddress?.CountryCode || null, externalId: null },
    checks: checks({ cod: o.PaymentMethod === 'COD', paymentMethod: o.PaymentMethod || null,
      international: !!(o.ShippingAddress?.CountryCode && o.ShippingAddress.CountryCode !== 'SA') }),
    payment: { provider: 'amazon', method: o.PaymentMethod || null, ref: null, status: AMZ[o.OrderStatus] === 'pending_payment' ? 'unpaid' : 'paid' },
    shipping: { provider: o.FulfillmentChannel === 'AFN' ? 'amazon_fba' : null, method: o.ShipServiceLevel || null, tracking: null, trackingUrl: null, labelUrl: null, status: o.OrderStatus || null },
    ext: { amazon: { fulfillment: o.FulfillmentChannel || null, marketplaceId: o.MarketplaceId || null, prime: !!o.IsPrime, business: !!o.IsBusinessOrder } },
  };
}
