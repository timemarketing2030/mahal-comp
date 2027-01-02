// «موقع برمجة خاصة» ← الطلب الموحّد. الشكل هنا إحنا اللي محددينه، والموقع هو اللي بيبعت بيه (الدليل في src/modules/site-connect.js).
// أي غلط في البيانات بيرجع للمبرمج بسبب واضح بالإنجليزي، ومابيتسجّلش حاجة ناقصة.
import { num, hashPhone, couponCodes, STATUSES } from './order.js';

export class BadOrder extends Error {}
const bad = m => { throw new BadOrder(m); };
const text = (v, n = 120) => { const s = String(v ?? '').trim().slice(0, n); return s || null; };
// أسامي شايعة في المواقع لنفس الحالات
const ALIAS = { pending: 'pending_payment', unpaid: 'pending_payment', paid: 'new', accepted: 'new', confirmed: 'new', processing: 'preparing', ready: 'preparing',
  out_for_delivery: 'shipped', done: 'completed', canceled: 'cancelled', rejected: 'cancelled' };

export const siteStatus = v => { const s = String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_'), x = ALIAS[s] || s;
  return STATUSES.includes(x) ? x : bad(`status must be one of: ${STATUSES.join(', ')}`); };
export function siteId(v, idx = 0) {
  const s = ['string', 'number'].includes(typeof v) ? String(v).trim() : '';
  return /^[\w.-]{1,100}$/.test(s) ? `custom_site${idx || ''}_${s}` : bad('id is required (letters, numbers, - _ . only)');
}
export function siteTime(v, field) {
  const s = String(v ?? '').trim(), t = /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(s) ? Date.parse(s) : NaN;
  return isNaN(t) ? bad(`${field} must be ISO 8601 with a timezone, like 2027-01-02T14:30:00+03:00`) : new Date(t).toISOString();
}
const amount = (v, field, def) => {
  if (v == null || v === '') return def === undefined ? bad(`${field} is required`) : def;
  return Number.isFinite(Number(v)) && Number(v) >= 0 ? num(v) : bad(`${field} must be a number, zero or more`);
};

export async function normalizeSiteOrder(o, { brandId, idx = 0, currency = 'SAR', now = new Date().toISOString() } = {}) {
  const id = siteId(o?.id, idx), status = siteStatus(o.status), createdAt = siteTime(o.createdAt, 'createdAt');
  const total = amount(o.total, 'total'), discount = amount(o.discount, 'discount', 0), shipping = amount(o.deliveryFee, 'deliveryFee', 0);
  if (!Array.isArray(o.items) || o.items.length > 300) bad('items must be a list (300 at most)');
  const items = o.items.map((i, n) => {
    const at = `items[${n}]`, qty = amount(i?.qty, `${at}.qty`, 1), price = amount(i?.price, `${at}.price`), values = (Array.isArray(i.options) ? i.options : []).map(x => text(x)).filter(Boolean).slice(0, 30);
    return { sku: text(i.sku, 60), name: text(i.name, 200) || bad(`${at}.name is required`), qty, price, total: amount(i.total, `${at}.total`, num(price * qty)), productRef: text(i.id, 60), ...(values.length ? { opts: [{ name: 'إضافات', values }] } : {}) };
  });
  const c = o.customer || {}, p = o.payment || {}, a = o.attribution || {}, provider = text(p.provider, 40)?.toLowerCase() || null, type = ['delivery', 'pickup', 'dine_in'].includes(o.type) ? o.type : null;
  return {
    id, brandId, channel: 'custom_site', externalId: String(o.id).trim(), number: text(o.number, 40) || String(o.id).trim(), status, rawStatus: text(o.status, 40),
    createdAt, updatedAt: o.updatedAt ? siteTime(o.updatedAt, 'updatedAt') : now, currency: (text(o.currency, 3) || currency).toUpperCase(),
    subtotal: amount(o.subtotal, 'subtotal', num(items.reduce((s, i) => s + i.total, 0))), discount, shippingCharged: shipping, tax: amount(o.tax, 'tax'), total, refunded: amount(o.refunded, 'refunded', 0),
    coupons: couponCodes(Array.isArray(o.coupons) ? o.coupons.slice(0, 20) : []), items, branch: text(o.branch, 60),
    customer: { name: text(c.name, 80), phoneHash: await hashPhone(c.phone), city: text(c.city, 60), country: text(c.country, 2)?.toUpperCase() || null, externalId: text(c.id, 60) },
    payment: { provider, method: text(p.method, 40), ref: text(p.ref, 100), status: p.status === 'paid' ? 'paid' : 'unpaid' },
    attribution: { source: text(a.source), medium: text(a.medium), campaign: text(a.campaign), landing: text(a.landing, 300), referrer: text(a.referrer, 300) },
    checks: { fraud: false, international: false, bankTransfer: provider === 'bank_transfer', cod: provider === 'cod', pickup: type === 'pickup', gift: false, courier: null, addressIncomplete: false, paymentMethod: provider },
    ext: { custom_site: { type } },
  };
}
