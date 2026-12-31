// ووكومرس ← الطلب الموحّد.
// الأساس من حقول ووكومرس القياسية (موجودة في أي متجر).
// اللي فوقها (شحن، دفع، تحقق، حقول خاصة) بييجي من metaMap: إعداد لكل متجر بيقول
// «المفتاح الفلاني في meta_data معناه كذا في الطلب الموحّد». كده متجر جديد بإضافات مختلفة = إعداد مش كود.
import { wooOpts, withOpts } from '../item-options.js';
import { num, hashPhone, couponCodes } from './order.js';

const STATUS = {
  pending: 'pending_payment', 'checkout-draft': 'pending_payment', processing: 'new', 'on-hold': 'on_hold',
  completed: 'completed', cancelled: 'cancelled', refunded: 'refunded', failed: 'failed',
};

// ووكومرس نفسه بيسجّل مصدر الطلب في المفاتيح دي من نسخة 8.5
const WC_ATTRIBUTION = {
  'attribution.source': '_wc_order_attribution_utm_source',
  'attribution.medium': '_wc_order_attribution_utm_medium',
  'attribution.campaign': '_wc_order_attribution_utm_campaign',
  'attribution.landing': '_wc_order_attribution_session_entry',
  'attribution.referrer': '_wc_order_attribution_referrer',
};

// payment_method في ووكومرس ← موصّل الدفع
const PAYMENT = [[/^moyasar_?(.*)$/, 'moyasar'], [/^tabby/, 'tabby'], [/^tamara/, 'tamara'], [/^cod$/, 'cod'], [/^bacs$/, 'bank_transfer']];

// إضافة البكجات (WPC Product Bundles) بتنزّل البكج ومكوناته سطور منفصلة: علامة على كل واحد عشان التكلفة ماتتحسبش مرتين
const bundleOf = i => { const k = (i.meta_data || []).map(m => m.key); return k.includes('_woosb_parent_id') ? { bundle: 'part' } : k.includes('_woosb_ids') ? { bundle: 'pack' } : {}; };

export async function normalizeWooOrder(o, { brandId, metaMap = {} }) {
  const meta = Object.fromEntries((o.meta_data || []).map(m => [m.key, m.value]));
  const pick = path => meta[{ ...WC_ATTRIBUTION, ...metaMap }[path]];

  const [, provider, method] = (() => {
    for (const [re, p] of PAYMENT) { const m = String(o.payment_method || '').match(re); if (m) return [0, p, m[1] || o.payment_method]; }
    return [0, o.payment_method || null, null];
  })();

  const order = {
    id: `woocommerce_${o.id}`, brandId, channel: 'woocommerce', externalId: String(o.id), number: String(o.number || o.id),
    status: STATUS[o.status] || 'on_hold', rawStatus: o.status,
    createdAt: o.date_created_gmt ? o.date_created_gmt + 'Z' : o.date_created,
    updatedAt: o.date_modified_gmt ? o.date_modified_gmt + 'Z' : o.date_modified,
    currency: o.currency,
    subtotal: num((o.line_items || []).reduce((s, i) => s + num(i.subtotal), 0)),
    discount: num(o.discount_total), shippingCharged: num(o.shipping_total), tax: num(o.total_tax), total: num(o.total),
    refunded: num((o.refunds || []).reduce((s, r) => s + Math.abs(num(r.total)), 0)),
    coupons: couponCodes((o.coupon_lines || []).map(c => c.code)),
    items: (o.line_items || []).map(i => withOpts({ sku: i.sku || null, name: i.name, qty: i.quantity, price: num(i.price), total: num(i.total), productRef: String(i.variation_id || i.product_id), ...bundleOf(i) }, wooOpts(i))),
    customer: {
      name: [o.billing?.first_name, o.billing?.last_name].filter(Boolean).join(' ') || null,
      phoneHash: await hashPhone(o.billing?.phone),
      city: pick('delivery.city') || o.shipping?.city || o.billing?.city || null,
      country: o.shipping?.country || o.billing?.country || null,
      externalId: o.customer_id ? String(o.customer_id) : null,
    },
    checks: {
      fraud: false, international: !!(o.shipping?.country && o.shipping.country !== 'SA'),
      bankTransfer: o.payment_method === 'bacs', cod: o.payment_method === 'cod',
      pickup: /local_pickup|pickup/.test(o.shipping_lines?.[0]?.method_id || ''), gift: false, courier: null,
      addressIncomplete: !o.shipping?.address_1 && !o.billing?.address_1, paymentMethod: o.payment_method || null,
    },
    payment: provider ? { provider, method, ref: o.transaction_id || pick('payment.ref') || null, status: o.date_paid ? 'paid' : 'unpaid' } : undefined,
    shipping: {
      method: o.shipping_lines?.[0]?.method_id || null,
      provider: metaMap['shipping.provider'] && pick('shipping.tracking') ? metaMap['shipping.provider'] : null,
      tracking: pick('shipping.tracking') || null, trackingUrl: pick('shipping.trackingUrl') || null,
      labelUrl: pick('shipping.labelUrl') || null, status: pick('shipping.status') || null,
    },
    delivery: { city: pick('delivery.city') || null, district: pick('delivery.district') || null, lat: num(pick('delivery.lat')) || null, lng: num(pick('delivery.lng')) || null },
    attribution: { source: pick('attribution.source') || null, medium: pick('attribution.medium') || null, campaign: pick('attribution.campaign') || null, landing: pick('attribution.landing') || null, referrer: pick('attribution.referrer') || null },
    verification: { phoneVerified: ['1', 'yes', true, 1].includes(pick('verification.phoneVerified')) },
    ext: {},
  };

  // أي مفتاح في metaMap شكله ext.<namespace>.<field> بيروح للملحقات الخاصة
  for (const [path, key] of Object.entries(metaMap)) {
    if (!path.startsWith('ext.') || meta[key] == null) continue;
    const [, ns, field] = path.split('.');
    (order.ext[ns] ||= {})[field] = meta[key];
  }
  return prune(order);
}

// شيل الملحقات الفاضية عشان المستند يفضل نضيف
function prune(o) {
  for (const k of ['payment', 'shipping', 'delivery', 'attribution']) {
    if (o[k] && Object.values(o[k]).every(v => v == null)) delete o[k];
  }
  if (o.verification && !o.verification.phoneVerified) delete o.verification;
  if (!Object.keys(o.ext).length) delete o.ext;
  return o;
}
