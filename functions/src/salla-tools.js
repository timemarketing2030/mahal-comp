// أدوات سلة للمنصة (بتطبيق سلة بتاعنا، من غير متصفح): حالات الطلب، السلات المتروكة، ملف العميل، كوبون لعميل.
// كل حاجة بتعدّي من وسيط سلة. الكتابة المسموحة في الوسيط: orders/actions، PUT orders/{id}، POST orders/{id}/status، POST coupons.
import { resolveSecret } from './sync.js';
import { relay, salla } from './salla-issue.js';
import { sallaOrderUrl } from './normalize/salla.js';
import { slimItems } from './item-options.js';

const err = b => (b && (b.error?.message || b.message || JSON.stringify(b.error || b).slice(0, 200))) || '';
const phone = c => c ? String((c.mobile_code || '') + (c.mobile || '')).replace(/\D/g, '') : '';

async function conn(db, WS, brandId) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) throw new Error('سلة مش متوصلة للبراند ده');
  const r = await relay();
  return (method, path, payload) => salla(r, sec.accessToken, method, path, payload);
}
async function findOrder(S, ref) {
  const l = await S('get', 'orders?keyword=' + encodeURIComponent(ref));
  return (l.body?.data || []).find(x => String(x.reference_id) === String(ref));
}
const slimOrder = o => ({ id: o.id, ref: o.reference_id, date: o.date?.date || o.created_at || '', status: o.status?.name || '', statusId: o.status?.customized?.id || o.status?.id,
  total: o.total?.amount ?? o.amounts?.total?.amount, currency: o.total?.currency || 'SAR', items: (o.items || []).map(i => `${i.name} × ${i.quantity}`).join('، ') });

// طلب واحد برقمه (من رقم الطلب في الشات): ملخص + لينكه في لوحة سلة
export async function orderCard(S, refIn) {
  const ref = String(refIn || '').replace(/\D/g, '');
  if (!/^\d{5,12}$/.test(ref)) throw new Error('رقم الطلب مش مظبوط');
  const o = await findOrder(S, ref);
  if (!o) return null;
  // رقم العميل من تفاصيل الطلب (القايمة مابتبعتوش). index.js بيشيله من اللي مالوش يشوفه، ومابيتخزنش في المنصة
  const [d, l] = (await Promise.all([`orders/${o.id}`, `orders/items?order_id=${o.id}`].map(p => S('get', p).catch(() => null)))).map(r => r?.body?.data);
  return { ...slimOrder(o), pay: o.payment_method || '', lines: slimItems(l), phone: phone(d?.customer), admin: sallaOrderUrl(o.id), customer: o.customer?.full_name || [o.customer?.first_name, o.customer?.last_name].filter(Boolean).join(' ') || '' };
}

export async function sallaTool(db, WS, brandId, action, a = {}, rules = null) {
  const S = await conn(db, WS, brandId);
  if (action === 'statuses') {
    const r = await S('get', 'orders/statuses');
    return (r.body?.data || []).filter(s => s.is_active !== false && s.slug !== 'deleted').map(s => ({ id: s.id, name: s.name, slug: s.slug }));
  }
  if (action === 'setStatus') {
    const out = [];
    // رقم الحالة بيختلف من متجر لمتجر، فالحالة العامة (زي «ملغي») بتتبعت بنوعها وبناخد رقمها من المتجر نفسه
    if (a.slug && !a.statusId) {
      const l = (await S('get', 'orders/statuses')).body?.data || [], want = a.slug === 'cancelled' ? 'canceled' : a.slug;
      const st = l.find(s => (s.slug === 'cancelled' ? 'canceled' : s.slug) === want && !s.parent) || l.find(s => (s.slug === 'cancelled' ? 'canceled' : s.slug) === want);
      if (!st) throw new Error('الحالة دي مش موجودة في المتجر');
      a = { ...a, statusId: st.id };
    }
    for (const ref of a.refs || []) {
      const o = await findOrder(S, ref);
      if (!o) { out.push({ ref, ok: false, msg: 'مش لاقيه في سلة' }); continue; }
      const r = await S('post', `orders/${o.id}/status`, { status_id: Number(a.statusId), ...(a.note ? { note: a.note } : {}) });
      out.push({ ref, ok: r.status < 300, msg: r.status < 300 ? 'اتغيرت' : err(r.body) });
    }
    return out;
  }
  if (action === 'order') return orderCard(S, a.ref);
  if (action === 'orderStates') { // حالة طلبات في سلة دلوقتي (عشان نخفي من «محتاج تدخلك» اللي خلص)
    const refs = [...new Set((a.refs || []).map(String).filter(x => /^\d{6,12}$/.test(x)))].slice(0, 40);
    const out = {}; let i = 0;
    await Promise.all(Array.from({ length: 4 }, async () => { while (i < refs.length) { const ref = refs[i++];
      try { const o = await findOrder(S, ref); out[ref] = o ? { slug: o.status?.slug || '', name: o.status?.name || '', statusId: o.status?.customized?.id || o.status?.id, pay: o.payment_method || '' } : null; } catch { out[ref] = null; } } }));
    return out;
  }
  if (action === 'carts') {
    const r = await S('get', `carts/abandoned?per_page=${Math.min(+a.perPage || 50, 65)}&page=${+a.page || 1}`);
    if (r.status >= 300) throw new Error('السلات: ' + err(r.body));
    return { pagination: r.body?.pagination || null, carts: (r.body?.data || []).map(c => ({
      id: c.id, total: c.total?.amount ?? c.total, currency: c.total?.currency || 'SAR', ageMin: c.age_in_minutes, at: c.updated_at?.date || c.updated_at || c.created_at?.date || '',
      status: c.status, url: c.checkout_url, reminded: !!(c.reminder && (c.reminder.count || c.reminder.sent || c.reminder.length)),
      customer: c.customer ? { id: c.customer.id, name: c.customer.name || c.customer.full_name || '', phone: phone(c.customer), city: c.customer.city || '' } : null,
      items: (c.items || []).map(i => ({ name: i.product?.name || i.name || '', qty: i.quantity || 1 })),
      coupon: c.coupon?.code || '' })) };
  }
  if (action === 'customer') {
    const q = String(a.q || '').trim(); if (!q) throw new Error('اكتب جوال أو رقم طلب أو اسم');
    let cust = null, orders = [];
    if (/^\d{6,10}$/.test(q) && !/^0?5/.test(q)) { // رقم طلب
      const o = await findOrder(S, q);
      if (o?.customer?.id) cust = (await S('get', 'customers/' + o.customer.id)).body?.data || null;
    }
    if (!cust) {
      const l = await S('get', 'customers?keyword=' + encodeURIComponent(q.replace(/^\+?966|^0/, '')));
      cust = (l.body?.data || [])[0] || null;
    }
    if (!cust) return { customer: null, orders: [] };
    const ol = await S('get', `orders?customer_id=${cust.id}&per_page=30`);
    orders = (ol.body?.data || []).map(slimOrder);
    return { customer: { id: cust.id, name: cust.full_name || [cust.first_name, cust.last_name].join(' '), phone: phone(cust), city: cust.city || '', since: cust.created_at?.date || cust.created_at || '', groups: (cust.groups || []).map(g => g.name || g).join('، ') }, orders };
  }
  if (action === 'coupon') { // كوبون لعميل واحد، استخدام مرة، صلاحيته أيام قليلة
    // نسبة بس، وأقصاها من قواعد البراند (rules.couponMax، الافتراضي 10%)
    const max = Number(rules?.couponMax) > 0 ? Number(rules.couponMax) : 10;
    const amount = Number(a.amount); if (!(amount > 0 && amount <= max)) throw new Error(`الخصم أقصاه ${max}%`);
    const type = 'percentage';
    const code = (a.code || ('AJ' + Math.random().toString(36).slice(2, 7))).toUpperCase();
    const d = n => new Date(Date.now() + n * 864e5 + 3 * 36e5).toISOString().slice(0, 10);
    const r = await S('post', 'coupons', { code, type, amount, free_shipping: !!a.freeShipping, start_date: d(0), expiry_date: d(+a.days || 3),
      usage_limit: 1, usage_limit_per_user: 1, ...(a.customerId ? { customer_id: a.customerId } : {}) });
    if (r.status >= 300) throw new Error('الكوبون اترفض: ' + err(r.body));
    return { code: r.body?.data?.code || code, expiry: d(+a.days || 3) };
  }
  throw new Error('أمر مش معروف');
}
