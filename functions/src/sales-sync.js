// بيانات مزامنة تطبيق المبيعات من سلة (بتطبيق سلة بتاعنا، من غير متصفح ولا مهمة مجدولة).
// بيرجّع السلات والطلبات بنفس الشكل اللي window.__syncCarts و window.__upsertOrders في تطبيق المبيعات مستنيينه.
// قراءة بس من سلة.
import { resolveSecret } from './sync.js';
import { relay, salla } from './salla-issue.js';
import { loadRules } from './rules.js';

// أرقام حالات الطلب بتختلف من متجر لمتجر، فبنقراها من المتجر نفسه بنوعها (slug). حالة طلبات المنصات الخارجية من قواعد البراند (mirrorStatusId).
const BAD = ['canceled', 'cancelled', 'deleted', 'restored', 'restoring', 'payment_pending', 'request_quote'];
export function statusBook(list, rules = {}) {
  const mirror = String(rules.mirrorStatusId || ''), slugOf = new Map((list || []).map(s => [String(s.id), s.slug]));
  // كل حالات النوع ده في المتجر ما عدا حالة طلبات المنصات. طلب المنصات اللي سعره 1 بيبقى 1.15 بالضريبة.
  const ids = slug => (list || []).filter(s => s.slug === slug && String(s.id) !== mirror).map(s => +s.id);
  const slug = o => o.status?.slug || slugOf.get(String(o.status?.customized?.id || o.status?.id || '')) || '';
  const isMirror = o => (!!mirror && String(o.status?.customized?.id || o.status?.id || '') === mirror) || (rules.mirrorPrice === 'one' && +(o.total?.amount ?? 0) > 0 && +o.total.amount < 1.2);
  return { delivered: ids('delivered'), shipping: ['completed', 'delivering', 'shipped'].flatMap(ids),
    isDelivered: o => slug(o) === 'delivered', isCanceled: o => ['canceled', 'cancelled', 'deleted'].includes(slug(o)),
    skip: o => BAD.includes(slug(o)) || isMirror(o) || /عرض سعر/.test(o.status?.name || '') || (o.items || []).some(i => /[أا]مازون/.test(i.name || '')) };
}
const iso = d => { const s = typeof d === 'string' ? d : d?.date; return s ? s.slice(0, 19).replace(' ', 'T') + '+03:00' : ''; };
const ryDay = (off = 0) => new Date(Date.now() + 3 * 36e5 + off * 864e5).toISOString().slice(0, 10);
const phoneOf = c => c && c.mobile ? (String(c.mobile_code || '').replace(/\D/g, '') + String(c.mobile).replace(/\D/g, '')) : '';

async function pool(list, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } })); return out; }

export async function salesSyncData(db, WS, brandId, { mode = 'carts', openCarts = [] } = {}) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) throw new Error('سلة مش متوصلة');
  const r = await relay();
  const S = async p => { let last;
    for (let t = 0; t < 4; t++) { try { const x = await salla(r, sec.accessToken, 'get', p); if (x.status === 429 || x.status >= 500) throw new Error(p.split('?')[0] + ': ' + x.status);
        if (x.status >= 300) { const e = new Error(p.split('?')[0] + ': ' + x.status); e.final = true; throw e; } return x.body; }
      catch (e) { last = e; if (e.final) throw e; await new Promise(z => setTimeout(z, 1500 * (t + 1) + Math.random() * 800)); } }
    throw last; };
  const pages = async (base, stop) => { const all = []; for (let p = 1; p <= 40; p++) { const b = await S(base + (base.includes('?') ? '&' : '?') + 'page=' + p); const d = b?.data || []; all.push(...d); if (!d.length || p >= (b?.pagination?.totalPages || 1) || (stop && stop(d))) break; } return all; };
  const book = statusBook((await S('orders/statuses'))?.data, await loadRules(db, WS, brandId)), skipOrder = book.skip;

  // ---- السلات (زي مهمة «مزامنة السلات المتروكة» بالظبط)
  const now = Date.now(), cut26 = now - 26 * 36e5, cut3d = now - 3 * 864e5;
  const oldestOpen = Math.max(cut3d, Math.min(cut26, ...openCarts.map(k => Date.parse(k.created) || now)));
  const raw = await pages('carts/abandoned?per_page=30', d => d.every(k => Date.parse(iso(k.created_at)) < oldestOpen));
  const custCache = new Map();
  const cust = async id => { if (!custCache.has(id)) custCache.set(id, S('customers/' + id).then(b => b?.data || null).catch(() => null)); return custCache.get(id); };
  const fresh = raw.filter(k => k.customer?.id && Date.parse(iso(k.created_at)) >= cut26);
  const openIds = new Set(openCarts.map(k => String(k.id)));
  const keep = raw.filter(k => k.customer?.id && (Date.parse(iso(k.created_at)) >= cut26 || openIds.has(String(k.id))));
  const carts = await pool(keep, 3, async k => {
    const c = await cust(k.customer.id);
    const cp = k.coupon && k.coupon.code ? { code: k.coupon.code, pct: k.coupon.type === 'percentage' ? +(k.coupon.amount?.amount ?? k.coupon.amount ?? 0) : 0, ship: !!k.coupon.free_shipping, min: +(k.coupon.minimum_amount?.amount ?? 0), exp: k.coupon.expiry_date || '' } : null;
    return { id: String(k.id), cid: k.customer.id, n: k.customer.name || '', c: k.customer.city || '', p: phoneOf(c), total: +(k.total?.amount ?? 0), created: iso(k.created_at),
      items: (k.items || []).map(x => ({ n: x.product_name, q: x.quantity, img: x.thumbnail })), coupon: cp, url: /^https:\/\//.test(k.checkout_url || '') ? k.checkout_url : '' };
  });
  // اشترى؟ لكل سلة مفتوحة أو جديدة: طلب لنفس العميل بعد وقت السلة ومش ملغي
  const won = {};
  const toCheck = [...new Map([...openCarts.map(k => [String(k.id), { id: String(k.id), cid: k.cid, created: k.created }]), ...carts.map(k => [k.id, k])]).values()].filter(k => k.cid);
  await pool(toCheck, 3, async k => {
    try { const b = await S(`orders?customer_id=${k.cid}&from_date=${String(k.created).slice(0, 10)}&per_page=30`);
      const t = Date.parse(k.created); const o = (b?.data || []).find(o => !book.isCanceled(o) && Date.parse(iso(o.date)) >= t);
      if (o) won[k.id] = String(o.reference_id); } catch (e) {}
  });

  // ---- الطلبات
  const slim = (o, extra = {}) => ({ ref: String(o.reference_id), date: iso(o.date).slice(0, 10), at: iso(o.date), n: o.customer?.full_name || '', c: o.customer?.city || '',
    total: +(o.total?.amount ?? 0), items: (o.items || []).slice(0, 4).map(i => i.name), delivered: false, p: phoneOf(o.customer), e: o.customer?.email || '', ...extra });
  const orders = new Map();
  const fromToday = await pages(`orders?from_date=${ryDay(mode === 'full' ? -3 : 0)}&per_page=30`);
  for (const o of fromToday) if (!skipOrder(o) && phoneOf(o.customer)) orders.set(String(o.reference_id), slim(o, { delivered: book.isDelivered(o) }));
  let assumedN = 0;
  if (mode === 'full') {
    const del = [], ship = [];
    for (const s of book.delivered) del.push(...await pages(`orders?status=${s}&from_date=${ryDay(-21)}&per_page=30`));
    for (const s of book.shipping) ship.push(...await pages(`orders?status=${s}&from_date=${ryDay(-30)}&to_date=${ryDay(-10)}&per_page=30`));
    const hist = [...del.map(o => [o, false]), ...ship.map(o => [o, true])].filter(([o]) => !skipOrder(o) && phoneOf(o.customer));
    await pool(hist, 3, async ([o, assumed]) => {
      let deliveredAt = '', completedAt = '';
      try { const h = (await S(`orders/${o.id}/histories`))?.data || [];
        for (const x of h.slice().sort((a, b) => iso(a.created_at).localeCompare(iso(b.created_at)))) {
          const nm = x.status || ''; if (!deliveredAt && /تم التوصيل/.test(nm)) deliveredAt = iso(x.created_at); if (!completedAt && /تم التنفيذ/.test(nm)) completedAt = iso(x.created_at); } } catch (e) {}
      if (assumed) assumedN++;
      orders.set(String(o.reference_id), slim(o, { delivered: true, ...(deliveredAt ? { deliveredAt } : {}), ...(completedAt ? { completedAt } : {}), ...(assumed ? { assumed: true, status: o.status?.name || '' } : {}) }));
    });
  }
  return { mode, carts, won, orders: [...orders.values()], stats: { rawCarts: raw.length, freshCarts: fresh.length, couponCarts: carts.filter(k => k.coupon).length, wonN: Object.keys(won).length, orders: orders.size, assumed: assumedN } };
}
