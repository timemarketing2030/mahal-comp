// طلب هنقرستيشن (Delivery Hero POS Plugin API) ← الطلب الموحّد.
// مبيعات المطعم = إجمالي الطلب، ناقص رسوم التطبيق (التوصيل والخدمة) لو التطبيق هو اللي بيوصّل، زائد الجزء من الخصم اللي التطبيق متكفّل بيه.
// بيانات العميل اللي بيبعتوها وهمية حسب دليلهم، فمابتتخزنش.
import { num, couponCodes } from './order.js';
import { TAX_PCT, pct } from '../daily-model.js';

export const hungerId = token => 'hungerstation_' + String(token || '').replace(/[^\w.-]/g, '_').slice(0, 512);
const sum = (a, f) => (a || []).reduce((s, x) => s + num(f(x)), 0);
const names = list => (list || []).flatMap(t => [t.name, ...names(t.children)]).filter(Boolean);

export function normalizeHungerOrder(o, { brandId, vendor, taxPct, updatedAt } = {}) {
  const p = o.price || {}, grand = num(p.grandTotal);
  const own = o.expeditionType === 'delivery' && !!o.delivery?.riderPickupTime; // مندوب التطبيق
  const fees = sum(p.deliveryFees, f => f.value), notOurs = own ? sum((p.deliveryFees || []).filter(f => !/pack|تغليف/i.test(f.name || '')), f => f.value) : 0;
  const discount = sum(o.discounts, d => d.amount);
  const sponsored = sum((o.discounts || []).flatMap(d => d.sponsorships || []).filter(s => String(s.sponsor).toUpperCase() !== 'VENDOR'), s => s.amount);
  const total = num(Math.max(0, grand - notOurs + sponsored)), rate = pct(taxPct, TAX_PCT);
  return {
    id: hungerId(o.token), brandId, channel: 'hungerstation', externalId: String(o.token), number: String(o.code || o.token),
    status: 'completed', rawStatus: 'accepted', createdAt: o.createdAt, updatedAt: updatedAt || o.createdAt, currency: 'SAR',
    subtotal: num(total + discount - sponsored), discount: num(discount - sponsored), shippingCharged: 0, tax: num(total - total / (1 + rate / 100)), total, refunded: 0,
    coupons: couponCodes([]),
    items: (o.products || []).map(i => { const qty = num(i.quantity) || 1, opts = names(i.selectedToppings);
      return { sku: i.remoteCode || i.sku || null, name: i.name || '', qty, price: num(num(i.paidPrice) / qty), total: num(i.paidPrice), productRef: i.id ? String(i.id) : null, ...(opts.length ? { opts: [{ name: 'إضافات', values: opts }] } : {}) }; }),
    customer: { name: null, phoneHash: null, city: null, country: 'SA', externalId: null },
    payment: { provider: 'hungerstation', method: o.payment?.type || null, ref: null, status: o.payment?.status === 'paid' ? 'paid' : 'unpaid' },
    ext: { hungerstation: { vendor, type: o.expeditionType === 'pickup' ? 'pickup' : own ? 'app' : 'vendor', shortCode: o.shortCode || null, grandTotal: grand, fees: num(fees), sponsored: num(sponsored), vat: num(p.vatTotal) } },
  };
}
