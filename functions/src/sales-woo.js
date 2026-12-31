// بيانات المبيعات من أي متجر ووكومرس، بنفس الشكل اللي sales-write.js مستنيه من سلة (sales-sync.js). قراية بس، ماعدا الكوبون.
// - السلة المتروكة: ووكومرس مابيطلّعش السلات نفسها، فبناخد الطلب اللي العميل كتب بياناته فيه وماكملش دفعه
//   (pending / failed / checkout-draft، أو cancelled من غير دفع: ووكومرس بيلغي غير المدفوع لوحده بعد شوية).
// - أول سحب: الطلبات القديمة بتدخل بالترتيب على دفعات (state.from)، وبعدها العملاء المسجلين في المتجر (state.cust).
import { cleanNo, findNo } from './order-no.js';
import { resolveSecret } from './sync.js';
import { normalizePhone } from './phone-model.js';

const DAY = 864e5, HOUR = 36e5, BATCH = 4; // 400 طلب في اللفة
const DIAL = { SA: '966', EG: '20', AE: '971', KW: '965', QA: '974', BH: '973', OM: '968', JO: '962', YE: '967', IQ: '964' };
const digits = v => String(v || '').replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0).replace(/\D/g, '');
// رقم العميل دولي من غير + (مفتاح العميل في المبيعات). اللي مش باين دولته = فاضي، ومابيدخلش
export function wooPhone(raw, country = '') {
  const d = digits(raw).replace(/^00/, ''), cc = DIAL[String(country || '').toUpperCase()];
  // الدولة المكتوبة الأول: 01012345678 مصر، و05 السعودية ممكن تكون 05 الإمارات
  if (cc && !['966', '20'].includes(cc)) { if (d.startsWith(cc) && d.length > cc.length + 6) return d; const n = d.replace(/^0+/, ''); if (n.length >= 7 && n.length <= 10 && !(/^(966|20)/.test(d) && normalizePhone(d))) return cc + n; }
  const p = normalizePhone(d); if (p) return p.slice(1);
  return Object.values(DIAL).some(c => d.startsWith(c) && d.length >= c.length + 7 && d.length <= 13) ? d : '';
}
const riyadh = t => new Date(t + 3 * HOUR).toISOString().slice(0, 19) + '+03:00';
const ms = gmt => (gmt ? Date.parse(gmt + (/Z$/.test(gmt) ? '' : 'Z')) || 0 : 0);
const name = b => [b?.first_name, b?.last_name].filter(Boolean).join(' ').trim();
const phoneOf = o => wooPhone(o.billing?.phone || o.shipping?.phone, o.billing?.country || o.shipping?.country);
const paidAt = o => ms(o.date_paid_gmt);
const itemsOf = o => (o.line_items || []).map(i => i.name).filter(Boolean);
const DELIVERED = /deliver(ed)?$/; // حالات إضافات الشحن (delivered، wc-delivered)

// الطلب ده إيه؟ sale = بيعة، cart = بدأ وماكملش دفع، null = مالوش علاقة بالمبيعات (اترجّع، أو العميل لغاه، أو تحويل لسه مااتأكدش)
export function wooKind(o) {
  const s = String(o.status || ''), offline = ['cod', 'bacs', 'cheque'].includes(o.payment_method);
  if (['refunded', 'trash', 'auto-draft'].includes(s)) return null;
  if (['pending', 'failed', 'checkout-draft'].includes(s)) return paidAt(o) ? null : 'cart';
  if (s === 'cancelled') return paidAt(o) || offline ? null : 'cart';
  if (s === 'on-hold') return paidAt(o) || o.payment_method === 'cod' ? 'sale' : null;
  return 'sale';
}
export function wooSale(o, shipStatus = '') {
  const at = Math.max(ms(o.date_created_gmt), paidAt(o)), done = ms(o.date_completed_gmt), got = DELIVERED.test(o.status) || /delivered|تم التوصيل|تم التسليم/i.test(shipStatus);
  return { ref: String(o.number || o.id), date: riyadh(at).slice(0, 10), at: riyadh(at), n: name(o.billing), c: o.shipping?.city || o.billing?.city || '', total: +o.total || 0,
    items: itemsOf(o).slice(0, 4), p: phoneOf(o), e: o.billing?.email || '', delivered: got || o.status === 'completed',
    ...(got ? { deliveredAt: riyadh(ms(o.date_modified_gmt)) } : {}), ...(done ? { completedAt: riyadh(done) } : {}) };
}
export function wooCart(o) {
  return { id: 'woo_' + o.id, cid: o.customer_id || null, n: name(o.billing), c: o.shipping?.city || o.billing?.city || '', p: phoneOf(o), total: +o.total || 0, created: riyadh(ms(o.date_created_gmt)),
    items: (o.line_items || []).map(i => ({ n: i.name || '', q: i.quantity || 1, img: i.image?.src || '' })), coupon: null,
    url: ['pending', 'failed'].includes(o.status) && /^https:\/\//.test(o.payment_url || '') ? o.payment_url : '' };
}

// السلات من الطلبات اللي ماكملتش: آخر 3 أيام، عدّى عليها نص ساعة (ممكن لسه بيدفع)، وآخر محاولة بس لكل عميل، ومن غير اللي اشترى بعدها
export function wooCarts(orders, openCarts = [], now = Date.now()) {
  const sales = orders.filter(o => wooKind(o) === 'sale').map(o => ({ id: o.id, p: phoneOf(o), ref: String(o.number || o.id), at: Math.max(ms(o.date_created_gmt), paidAt(o)) }));
  const bought = (p, t, id) => sales.find(s => (id && 'woo_' + s.id === id) || (p && s.p === p && s.at >= t));
  const won = {}, open = new Map(openCarts.map(k => [String(k.id), k])), busy = new Set();
  for (const [id, k] of open) { const s = bought(k.p, Date.parse(k.created) || now, id); if (s) won[id] = s.ref; else if (k.p) busy.add(k.p); }
  const carts = [];
  for (const o of orders.filter(o => wooKind(o) === 'cart').sort((a, b) => ms(b.date_created_gmt) - ms(a.date_created_gmt))) {
    const k = wooCart(o), t = ms(o.date_created_gmt);
    if (!k.p || won[k.id]) continue;
    if (open.has(k.id)) { carts.push(k); continue; }
    if (t < now - 3 * DAY || t > now - 30 * 6e4 || busy.has(k.p) || bought(k.p, t)) continue;
    busy.add(k.p); carts.push(k);
  }
  return { carts, won };
}

export function wooClient(sec) {
  const H = { Authorization: 'Basic ' + Buffer.from(`${sec.consumerKey}:${sec.consumerSecret}`).toString('base64'), 'Content-Type': 'application/json' };
  return async (path, q = {}, body = null) => {
    let last;
    for (let t = 0; t < 3; t++) {
      let r;
      try { r = await fetch(`${sec.url}/wp-json/wc/v3/${path}?${new URLSearchParams(q)}`, { method: body ? 'POST' : 'GET', headers: H, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) }); }
      catch (e) { last = e; if (body) throw e; await new Promise(z => setTimeout(z, 1500 * (t + 1))); continue; }
      if (r.ok) return { body: await r.json(), pages: +r.headers.get('x-wp-totalpages') || 1 };
      last = Object.assign(new Error(`المتجر رد بخطأ ${r.status} (${path.split('/')[0]})`), { status: r.status });
      if (body || (r.status !== 429 && r.status < 500)) throw last;
      await new Promise(z => setTimeout(z, 1500 * (t + 1)));
    }
    throw last;
  };
}
export async function wooSecret(db, WS, brand) {
  const ch = (brand?.channels || []).find(c => c.type === 'woocommerce' && c.secretKey), s = ch && await resolveSecret((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data());
  if (!s?.consumerKey) throw new Error('متجر ووكومرس مش متوصل');
  return { sec: s, metaMap: ch.metaMap || {} };
}

// W: عميل القراية (path, query). state: نقطة الوصول المحفوظة في config/sync.src
export async function wooSyncData(W, { mode = 'carts', openCarts = [], state = {} } = {}, { metaMap = {}, now = Date.now() } = {}) {
  const all = async (path, q, max = 20) => { const out = []; for (let page = 1; page <= max; page++) { const r = await W(path, { per_page: '100', page: String(page), ...q }); out.push(...r.body); if (r.body.length < 100 || page >= r.pages) return { list: out, more: false }; } return { list: out, more: true }; };
  const ship = o => metaMap['shipping.status'] ? String((o.meta_data || []).find(m => m.key === metaMap['shipping.status'])?.value || '') : '';
  const gmt = t => new Date(t).toISOString().slice(0, 19);
  const next = { ...state }; let orders = [], raw = [], prospects = [];

  if (!state.ready) { // الطلبات القديمة: من الأقدم للأحدث، لأن عدد طلبات العميل بيتحسب بالترتيب
    const r = await all('orders', { orderby: 'date', order: 'asc', status: 'any', dates_are_gmt: 'true', ...(state.from ? { after: state.from } : {}) }, BATCH);
    raw = r.list; const last = raw.at(-1);
    if (last) next.from = gmt(ms(last.date_created_gmt) - 1000); // ثانية ورا، عشان طلبين في نفس اللحظة مايضيعش واحد منهم. المتكرر مابيتعدّش مرتين
    if (!r.more) next.ready = true;
    if (r.more && next.from === state.from) throw new Error('سحب الطلبات القديمة واقف مكانه');
    const cut = now - 21 * DAY; // الطلب القديم بيدخل في تاريخ العميل بس، من غير مكالمة رضا متأخرة
    orders = raw.filter(o => wooKind(o) === 'sale').map(o => { const s = wooSale(o, ship(o)); return ms(o.date_created_gmt) < cut ? { ...s, delivered: false } : s; });
    prospects = raw.filter(o => wooKind(o) === 'cart' && ms(o.date_created_gmt) < now - 3 * DAY).map(o => ({ p: phoneOf(o), n: name(o.billing), c: o.billing?.city || '', e: o.billing?.email || '', pr: itemsOf(o).slice(0, 4).join('، '), seg: 'بدأ طلب وماكملش' }));
  } else {
    const since = Math.min(now - (mode === 'full' ? 30 : 4) * DAY, ...openCarts.map(k => Date.parse(k.created) || now));
    raw = (await all('orders', { orderby: 'modified', order: 'desc', status: 'any', dates_are_gmt: 'true', modified_after: gmt(since) }, 30)).list;
    orders = raw.filter(o => wooKind(o) === 'sale').map(o => wooSale(o, ship(o)));
    if (mode === 'full' || !state.custDone) { // العملاء المسجلين في المتجر: الجديد بس كل مرة
      const at = Math.max(0, +state.cust || 0), list = [];
      let done = false;
      for (let i = 0; i < 5 && !done; i++) { const r = await W('customers', { per_page: '100', offset: String(at + i * 100), orderby: 'id', order: 'asc', role: 'customer' }); list.push(...r.body); done = r.body.length < 100; }
      next.cust = Math.max(0, at + list.length - (done ? 20 : 0)); next.custDone = done; // 20 ورا عشان لو حساب اتمسح
      prospects = list.map(c => ({ p: wooPhone(c.billing?.phone || c.shipping?.phone, c.billing?.country || c.shipping?.country), n: name(c.billing) || name(c), c: c.billing?.city || '', e: c.email || '', pr: '', seg: 'مسجّل في المتجر من غير طلب' }));
    }
  }
  const { carts, won } = next.ready ? wooCarts(raw, openCarts, now) : { carts: [], won: {} };
  next.more = !next.ready || !next.custDone;
  return { mode, carts, won, orders: orders.filter(o => o.p), prospects: prospects.filter(x => x.p), state: next,
    stats: { rawOrders: raw.length, orders: orders.length, noPhone: orders.filter(o => !o.p).length, carts: carts.length, wonN: Object.keys(won).length, prospects: prospects.length } };
}
export async function wooSales(db, WS, brandId, args) {
  const { sec, metaMap } = await wooSecret(db, WS, (await db.doc(`${WS}/brands/${brandId}`).get()).data());
  return wooSyncData(wooClient(sec), args, { metaMap });
}

// ملف العميل والكوبون لشاشة الموظف: نفس ردود sallaTool. a.kind: 'order' = رقم طلب، غير كده رقم جوال
const AR = { pending: 'مستني الدفع', processing: 'قيد التنفيذ', 'on-hold': 'معلّق', completed: 'مكتمل', cancelled: 'ملغي', refunded: 'مسترجع', failed: 'الدفع فشل', 'checkout-draft': 'مسودة' };
export async function wooTool(W, action, a = {}, rules = null) {
  if (action === 'customer') {
    const isNo = a.kind === 'order', q = isNo ? cleanNo(a.q).slice(0, 40) : digits(a.q); if (q.length < (isNo ? 2 : 3)) throw new Error('اكتب رقم الجوال أو رقم الطلب');
    let p = isNo ? '' : wooPhone(q), hit = null;
    if (isNo) {
      const no = o => o.number || o.id, byId = /^\d+$/.test(q) ? await W('orders/' + q).then(r => r.body).catch(e => { if (e.status === 404) return null; throw e; }) : null;
      hit = byId && String(no(byId)) === q ? byId : findNo(q, (await W('orders', { search: q, per_page: '20', status: 'any' })).body, no);
      // متجر بيرقّم بحروف: بحث ووكومرس ممكن مايشوفش الرقم ده، فبندوّر في آخر الطلبات
      for (let page = 1; !hit && page <= 5; page++) { const l = (await W('orders', { per_page: '100', page: String(page), orderby: 'date', order: 'desc', status: 'any' })).body; if (!l.some(o => String(no(o)) !== String(o.id))) break; hit = findNo(q, l, no); if (l.length < 100) break; }
      if (!hit) return { customer: null, orders: [] };
      p = phoneOf(hit);
    }
    const found = p ? (await W('orders', { search: p.slice(-9), per_page: '50', status: 'any' })).body.filter(o => phoneOf(o) === p) : [];
    const orders = [...new Map([...(hit ? [hit] : []), ...found].map(o => [o.id, o])).values()], b = orders[0];
    if (!b) return { customer: null, orders: [] };
    return { ...(hit ? { ref: String(hit.number || hit.id) } : {}), customer: { id: b.customer_id || null, name: name(b.billing), phone: p, city: b.billing?.city || '', since: '', groups: '' },
      orders: orders.map(o => ({ id: o.id, ref: String(o.number || o.id), date: riyadh(ms(o.date_created_gmt)), status: AR[o.status] || o.status, statusId: o.status, total: +o.total || 0, currency: o.currency, items: (o.line_items || []).map(i => `${i.name} × ${i.quantity}`).join('، ') })) };
  }
  if (action === 'coupon') { // نسبة بس، وأقصاها من قواعد البراند، زي سلة
    const max = Number(rules?.couponMax) > 0 ? Number(rules.couponMax) : 10, amount = Number(a.amount);
    if (!(amount > 0 && amount <= max)) throw new Error(`الخصم أقصاه ${max}%`);
    const code = 'VIP' + Math.random().toString(36).slice(2, 8).toUpperCase(), day = new Date(Date.now() + (+a.days || 3) * DAY + 3 * HOUR).toISOString().slice(0, 10);
    try { const r = await W('coupons', {}, { code, discount_type: 'percent', amount: String(amount), date_expires: day + 'T23:59:59', usage_limit: 1, usage_limit_per_user: 1, individual_use: true }); return { code: String(r.body.code || code).toUpperCase(), expiry: day }; }
    catch (e) { throw new Error([401, 403].includes(e.status) ? 'مفتاح المتجر قراية بس، فالكوبون لازم يتعمل من لوحة المتجر.' : 'الكوبون اترفض: ' + e.message); }
  }
  throw new Error('الأمر ده مش متاح لمتاجر ووكومرس.');
}
