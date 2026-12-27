// سلة ← الطلب الموحّد.
// شكل الطلب من Salla Admin API v2 (orders/{id}) وتنبيه order.created / order.updated.
import { sallaOpts, withOpts } from '../item-options.js';
import { num, hashPhone, couponCodes } from './order.js';

const STATUS = {
  payment_pending: 'pending_payment', under_review: 'new', in_progress: 'preparing',
  completed: 'shipped', delivering: 'shipped', delivered: 'delivered', shipped: 'shipped',
  canceled: 'cancelled', cancelled: 'cancelled', refunded: 'refunded', restored: 'refunded',
  deleted: 'cancelled', // اتمسح من لوحة سلة: مش مفتوح ومش مبيعات
};

const amount = v => num(typeof v === 'object' && v ? v.amount : v);

// لوحة سلة الجديدة بتفتح الطلب برقمه الداخلي بس؛ urls.admin من الـ API بقى بيفتح قايمة الطلبات (اتجرب 2026-12-26). نفسها في src/core/order-info.js
export const sallaOrderUrl = id => (/^\d+$/.test(String(id ?? '')) ? `https://s.salla.sa/orders/${id}` : null);

export const sallaItems = items => (items || []).map(i => withOpts({ sku: i.sku || i.product?.sku || null, name: i.name, qty: i.quantity, price: amount(i.amounts?.price_without_tax ?? i.price), total: amount(i.amounts?.total ?? i.total), productRef: i.product_id || i.product?.id ? String(i.product_id || i.product?.id) : null }, sallaOpts(i)));

// مصدر الطلب من تفاصيله في سلة (مش موجود في قايمة الطلبات). type: direct أو google أو coupon أو merchant-dashboard…
export const sallaAttribution = d => (d ? { source: d.utm_source || d.type || null, medium: d.utm_medium || null, campaign: d.utm_campaign || null, device: d.device || null } : undefined);

export async function normalizeSallaOrder(o, { brandId }) {
  const slug = o.status?.slug || o.status?.customized?.slug || o.status;
  const ship = (Array.isArray(o.shipments) ? o.shipments : []).find(s => s?.type !== 'return') || o.shipping || {}; // المرتجع مش هو شحنة التوصيل
  return {
    id: `salla_${o.id}`, brandId, channel: 'salla', externalId: String(o.id), number: String(o.reference_id || o.id),
    status: STATUS[slug] || 'on_hold', rawStatus: slug || null,
    adminUrl: sallaOrderUrl(o.id), // لينك الطلب في لوحة سلة
    createdAt: o.date?.date ? new Date(o.date.date.replace(' ', 'T') + '+03:00').toISOString() : o.created_at || null,
    updatedAt: o.updated_at || null,
    currency: o.amounts?.total?.currency || o.currency || 'SAR',
    subtotal: amount(o.amounts?.sub_total), discount: amount(o.amounts?.discounts?.[0]?.discount ?? o.amounts?.discount),
    shippingCharged: amount(o.amounts?.shipping_cost), tax: amount(o.amounts?.tax?.amount), total: amount(o.amounts?.total ?? o.total),
    refunded: 0,
    coupons: couponCodes([...(o.amounts?.discounts || []).map(d => d?.code), o.coupon?.code, ...(o.coupons || []).map(c => typeof c === 'string' ? c : c?.code)]),
    items: sallaItems(o.items),
    customer: {
      name: [o.customer?.first_name, o.customer?.last_name].filter(Boolean).join(' ') || o.customer?.name || null,
      phoneHash: await hashPhone(`${o.customer?.mobile_code || ''}${o.customer?.mobile || ''}`),
      city: o.customer?.city || ship.city || null, country: o.customer?.country || null,
      externalId: o.customer?.id ? String(o.customer.id) : null,
    },
    checks: sallaChecks(o, ship),
    attribution: sallaAttribution(o.source_details),
    payment: o.payment_method ? { provider: 'salla', method: o.payment_method, ref: null, status: null } : undefined,
    shipping: ship.courier_name || ship.tracking_number ? { provider: ship.courier_name || ship.company || null, tracking: ship.tracking_number || null, trackingUrl: ship.tracking_link || null, labelUrl: ship.label?.url || null, status: ship.status || null } : undefined,
  };
}

// العنوان ناقص = سلة قالت كده، أو عنوان داخل السعودية من غير حي ولا شارع ولا عنوان وطني مختصر (البوليصة بتترفض بـ«الكود الجغرافي مطلوب»).
// طلب الإهداء اللي المستلم لسه ماكتبش عنوانه: سلة بتملا address_line بالمدينة والرموز بس («جدة, MQ, SA»)، وده مش عنوان
const cityOnly = line => { const p = String(line ?? '').split(/[,،]/).map(x => x.trim()).filter(Boolean), n = p.length;
  while (p.length && /^[A-Z]{2,3}$/.test(p.at(-1))) p.pop();
  return !p.length || (p.length === 1 && n > 1 && !/\d/.test(p[0])); };
export function addressIncomplete(o, to = {}) {
  if (o.address_incomplete) return true;
  if (!to || typeof to !== 'object' || !Object.keys(to).length) return false;
  if (to.country_code && to.country_code !== 'SA') return false;
  const has = k => (k === 'address_line' ? !cityOnly(to[k]) : String(to[k] ?? '').trim().length > 0);
  return !['district', 'street', 'street_number', 'short_address', 'address_line', 'block', 'geo_coordinates'].some(has);
}

// المتجر ممكن يعمل «الاستلام من الفرع» كشركة شحن باسمها، فسلة بترجّع الشحنة type: shipment وpickable: false. الاسم هو العلامة الوحيدة.
const PICKUP_NAME = /استلام\s+(من\s+)?(ال)?(فرع|محل|معرض|متجر)|(store|branch|local)\s*pick\s?-?up/i;
export const pickupShip = s => s?.type !== 'return' && (s?.type === 'pickup' || PICKUP_NAME.test(String(s?.courier_name || '')));
// على الطلب المحفوظ: السحب الدوري من القايمة مابيشوفش الشحنة فبيكتب pickup: false، واسم الشركة بيفضل محفوظ
export const pickupChecks = c => !!c?.pickup || PICKUP_NAME.test(String(c?.courier || ''));

// علامات الفرز للتجهيز (نفس قواعد لوحة الطلبات القديمة). مابنخزنش العنوان نفسه، بس النتيجة.
const OK_COURIERS = /سحاب|لوجستيك|سمسا|smsa|sahab|logistic/i;
function sallaChecks(o, ship) {
  const pm = String(o.payment_method || '');
  const courier = o.shipping?.company?.name || o.shipping?.company || ship.courier_name || null;
  const to = ship.ship_to || o.shipping?.address || {};
  return {
    fraud: !!(o.features?.has_suspicious_alert || o.fraud_reasons?.length),
    international: !!(o.features?.is_international || (to.country_code && to.country_code !== 'SA')),
    bankTransfer: pm === 'bank',
    cod: pm === 'cod',
    pickup: !!(o.features?.pickable || o.shipping?.type === 'pickup' || o.delivery_method === 'pickup' || pickupShip(ship) || PICKUP_NAME.test(String(courier || '')) || o.order_branches?.length),
    gift: !!(o.receiver || o.urls?.gift_confirmation || o.is_gift),
    // مفيش بيانات شحن في الرد ده (السحب الدوري) = مانعرفش، فمانمسحش اللي اتعرف قبل كده من شحنة الطلب
    courier: courier ? (OK_COURIERS.test(String(courier)) ? null : String(courier)) : undefined,
    addressIncomplete: addressIncomplete(o, to) || (Object.keys(to).length ? false : undefined),
    paymentMethod: pm || null,
  };
}
