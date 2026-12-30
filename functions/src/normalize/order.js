// «الطلب الموحّد»: أساس ثابت لكل المنصات + ملحقات حسب الموصّلات.
// كل موصّل بيترجم طلب منصته للشكل ده، والأقسام (الطلبات، المبيعات، الحسابات) بتشتغل عليه بس.
//
// {
//   id:          '<channel>_<externalId>'   ← مفتاح ثابت، فالتحديث بيكتب فوق نفس المستند
//   brandId, channel, externalId, number,
//   status:      واحدة من STATUSES
//   rawStatus:   الحالة زي ما هي في المنصة
//   createdAt, updatedAt (ISO)
//   shipDue?:    آخر ميعاد لتأكيد الشحن عند المنصة (ISO) — ship-watch.js بيراقبه
//   currency, subtotal, discount, shippingCharged, tax, total, refunded
//   coupons:     ['CODE', …]  أكواد الخصم اللي اتستخدمت (كبيرة، من غير تكرار) — البلوجرز بيحسبوا مبيعاتهم منها
//   items:       [{ sku, name, qty, price, total, productRef, opts?, nameOrig?, our? }] — opts = اختيارات العميل (item-options.js)، our = اسم المنتج عندنا (item-names.js)
//   customer:    { name, phoneHash, city, country, externalId }   ← مفيش رقم أو إيميل صريح في الطلب
//   payment?:    { provider, method, ref, status }
//   shipping?:   { provider, method, tracking, trackingUrl, labelUrl, status }
//   delivery?:   { city, district, lat, lng }
//   attribution?:{ source, medium, campaign, landing, referrer }
//   verification?:{ phoneVerified }
//   ext:         { <namespace>: {...} }   ← أي حاجة خاصة بمتجر أو إضافة (حسب metaMap)
//   raw:         { ...الطلب الأصلي }      ← بيتخزن في مجموعة منفصلة orders_raw مش هنا
// }

export const STATUSES = ['pending_payment', 'new', 'on_hold', 'preparing', 'shipped',
  'delivered', 'completed', 'cancelled', 'refunded', 'failed'];

// أكواد الخصم: كبيرة ومن غير تكرار
export const couponCodes = list => [...new Set((list || []).map(c => String(c || '').trim().toUpperCase()).filter(Boolean))];

export const num = v => Math.round((parseFloat(v) || 0) * 100) / 100;

// بصمة للرقم بدل الرقم نفسه، عشان نربط العميل بين المنصات من غير ما نخزن بيانات شخصية في كل طلب
export async function hashPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^0+/, '').replace(/^(966|20)?/, '');
  if (!digits) return null;
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(digits).digest('hex').slice(0, 24);
}

// المعاملات المالية اللي الطلب بيولّدها (الحسابات بتقرا منها)
export function transactionsFor(order) {
  const base = { brandId: order.brandId, channel: order.channel, orderId: order.id, currency: order.currency, at: order.createdAt };
  const tx = [];
  const counted = !['pending_payment', 'cancelled', 'failed'].includes(order.status);
  if (counted) tx.push({ ...base, id: `${order.id}_sale`, type: 'sale', amount: order.total });
  if (order.refunded) tx.push({ ...base, id: `${order.id}_refund`, type: 'refund', amount: -Math.abs(order.refunded) });
  return tx;
}
