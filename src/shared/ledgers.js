// نسخة تلقائية من functions/src/ledgers.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// موصّلات الدفع والشحن (ميسر، تابي، OTO): مش طلبات، دي «حركات» بتتربط بالطلب وبتدّي الحسابات الرقم الفعلي
// بدل التقدير: عمولة كل عملية دفع، وتكلفة كل شحنة. بتتخزن في brands/<b>/m/accounting/actuals/<provider>_<id>
// { provider, kind: 'payment'|'shipping', refs: [أرقام بتطابق الطلب], fee, amount, refunded, method, carrier, cost, currency, at }
// والتسويات (فلوس نزلت الحساب) في brands/<b>/m/accounting/settlements/<provider>_<id>.
// المفاتيح بتيجي من secrets على السيرفر بس.

const fail = msg => { const e = new Error(msg); e.userMessage = msg; throw e; };
const UA = 'MahalComp/1.0';
async function call(url, opts = {}) {
  let r;
  try { r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(30000) }); }
  catch (e) { fail('مقدرتش أوصل للمنصة: ' + (e.cause?.code || e.message)); }
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body };
}
const r2 = v => Math.round((+v || 0) * 100) / 100;
const iso = v => (v ? new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v).toISOString() : null);
const ref = v => (v == null || v === '' ? null : String(v).trim().replace(/^#/, ''));
const refsOf = (...xs) => [...new Set(xs.map(ref).filter(Boolean))].slice(0, 6);

// ─── ميسر ───
// Basic auth: المفتاح السري (sk_live_…) كاسم مستخدم من غير باسورد. المبالغ بالهللة.
export const MOYASAR_BASE = 'https://api.moyasar.com/v1';
export const moyasarHeaders = s => ({ Authorization: 'Basic ' + Buffer.from(`${s.secretKey}:`).toString('base64') });
export async function moyasarGet(s, path, q = {}) {
  const r = await call(`${MOYASAR_BASE}${path}?${new URLSearchParams(q)}`, { headers: moyasarHeaders(s) });
  if (r.status === 401) fail('ميسر رفضت المفتاح. لازم المفتاح السري (Secret key) اللي بيبدأ بـ sk_live_ مش المفتاح العام pk_.');
  if (r.status !== 200) fail(`ميسر ردت بخطأ (${r.status}): ${String(r.body?.message || '').slice(0, 150)}`);
  return r.body;
}
// طريقة الدفع بنفس مفاتيح الحسابات: mada / credit_card / apple_pay / stc_pay
const MOY_METHOD = { applepay: 'apple_pay', samsungpay: 'samsung_pay', stcpay: 'stc_pay', sadad: 'sadad' };
export function moyasarRecord(p) {
  const src = p.source || {};
  const method = src.company === 'mada' ? 'mada' : MOY_METHOD[src.type] || (src.type === 'creditcard' ? 'credit_card' : src.type || null);
  const m = p.metadata || {};
  const fromDesc = /#\s*(\d{2,})/.exec(p.description || '')?.[1];
  return {
    id: `moyasar_${p.id}`, provider: 'moyasar', kind: 'payment',
    refs: refsOf(p.id, m.order_id, m.order_number, m.woocommerce_order_id, m.wc_order_id, m.cart_id, fromDesc),
    status: p.status || null, method, card: src.company || null,
    amount: r2(p.amount / 100), fee: r2(p.fee / 100), refunded: r2(p.refunded / 100), currency: p.currency || 'SAR',
    at: iso(p.created_at), updatedAt: iso(p.updated_at || p.created_at),
    // العملية اللي مادفعتش مالهاش عمولة
    counted: ['paid', 'captured', 'refunded'].includes(p.status),
  };
}
export function moyasarSettlement(x) {
  return { id: `moyasar_${x.id}`, provider: 'moyasar', amount: r2(x.amount / 100), fee: r2(x.fee / 100), tax: r2(x.tax / 100),
    net: r2((x.amount - x.fee) / 100), count: x.settlement_count || null, currency: x.currency || 'SAR', at: iso(x.created_at),
    invoiceUrl: x.invoice_url || null, csvUrl: x.csv_list_url || null };
}

// ─── تابي ───
// Bearer بالمفتاح السري (sk_…). السعودية على api.tabby.sa والإمارات على api.tabby.ai.
// تابي مابتدّيش عمولتها في الـ API (التسويات من لوحة التاجر بس)، فالعمولة بتتحسب من رقم العقد في «الدفع والشحن».
export const TABBY_HOSTS = ['https://api.tabby.sa', 'https://api.tabby.ai'];
export async function tabbyGet(s, q = {}) {
  const r = await call(`${s.base}/api/v2/payments?${new URLSearchParams(q)}`, { headers: { Authorization: `Bearer ${s.secretKey}` } });
  if (r.status === 401 || r.status === 403) fail('تابي رفضت المفتاح. لازم المفتاح السري (Secret key) اللي بيبدأ بـ sk_ من لوحة تابي.');
  if (r.status !== 200) fail(`تابي ردت بخطأ (${r.status}): ${String(r.body?.error || r.body?.message || '').slice(0, 150)}`);
  return r.body;
}
export function tabbyRecord(p) {
  const sum = list => r2((list || []).reduce((s, x) => s + (+x.amount || 0), 0));
  const captured = sum(p.captures);
  return {
    id: `tabby_${p.id}`, provider: 'tabby', kind: 'payment', refs: refsOf(p.id, p.order?.reference_id),
    status: String(p.status || '').toLowerCase() || null, method: 'tabby',
    amount: captured || r2(p.amount), refunded: sum(p.refunds), fee: null, currency: p.currency || 'SAR',
    at: iso(p.created_at), updatedAt: iso(p.order?.updated_at || p.created_at), test: !!p.is_test,
    counted: ['closed', 'captured', 'refunded', 'authorized'].includes(String(p.status || '').toLowerCase()),
  };
}

// ─── OTO ───
// Refresh token دايم من لوحة OTO (Settings ← API Integrations ← Connect) ← access token ساعة.
export const OTO_BASE = 'https://api.tryoto.com/rest/v2';
export async function otoAccess(s) {
  if (s._access && s._exp > Date.now()) return s._access;
  const r = await call(`${OTO_BASE}/refreshToken`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refreshToken }) });
  const token = r.body?.access_token || r.body?.accessToken;
  if (r.status !== 200 || !token) fail('OTO رفضت الـ Refresh token. من لوحة OTO: Settings ← API Integrations ← Connect، وانسخ التوكن تاني.');
  s._access = token; s._exp = Date.now() + 50 * 60e3;
  return token;
}
export async function otoGet(s, path, q = {}) {
  const r = await call(`${OTO_BASE}${path}?${new URLSearchParams(q)}`, { headers: { Authorization: `Bearer ${await otoAccess(s)}` } });
  if (r.status !== 200 || r.body?.success === false) fail(`OTO ردت بخطأ (${r.status}): ${String(r.body?.otoErrorMessage || r.body?.message || '').slice(0, 150)}`);
  return r.body;
}
// كل شحنة (رايح أو مرتجع) بتكلفتها اللي شركة الشحن حاسبتها (dcCharge)
export function otoRecord(x) {
  return {
    id: `oto_${x.shipmentNumber || x.orderId}_${String(x.shipmentType || 'f').slice(0, 10)}`, provider: 'oto', kind: 'shipping',
    refs: refsOf(x.orderId), carrier: x.deliveryCompanyName || x.dcConnectionName || null,
    cost: r2(x.dcCharge), currency: x.currency || 'SAR', tracking: x.shipmentNumber ? String(x.shipmentNumber) : null,
    type: x.shipmentType || null, status: x.status || null, weight: +x.dcUpdatedWeight || +x.originalWeight || null,
    invoice: x.dcInvoiceNumber || null, at: iso(x.shipmentCreationDate), counted: true,
  };
}

const DAY = 864e5;
const ymd = d => new Date(d).toISOString().slice(0, 10);

// السحب: كل واحد بيرجّع دفعات { records, settlements, checkpoint }
export const LEDGERS = {
  async *moyasar(s, since, deadline) {
    for (let page = 1; page <= 40; page++) {
      if (Date.now() > deadline) return;
      const b = await moyasarGet(s, '/payments', { page: String(page), 'updated[gt]': since.toISOString() });
      const list = b.payments || [];
      const last = !list.length || !b.meta?.next_page;
      yield { records: list.map(moyasarRecord), checkpoint: last ? new Date().toISOString() : null };
      if (last) break;
    }
    // التسويات: آخر 60 يوم (بتتكتب فوق نفسها)
    try {
      const b = await moyasarGet(s, '/settlements', { page: '1', 'created[gt]': new Date(Math.min(since.getTime(), Date.now() - 60 * DAY)).toISOString() });
      yield { records: [], settlements: (b.settlements || []).map(moyasarSettlement) };
    } catch { /* التسويات مش متاحة لكل الحسابات */ }
  },
  // تابي: الأحدث الأول بـ offset، فبنرجع أسبوعين ورا عشان نلقط الاسترجاع والتحصيل اللي حصل بعد الطلب
  async *tabby(s, since, deadline) {
    const from = ymd(since.getTime() - 14 * DAY);
    for (let offset = 0; offset < 4000; offset += 20) {
      if (Date.now() > deadline) return;
      const b = await tabbyGet(s, { created_at__gte: from, limit: '20', offset: String(offset) });
      const list = b.payments || [];
      const last = list.length < 20;
      yield { records: list.map(tabbyRecord).filter(x => !x.test), checkpoint: last ? new Date().toISOString() : null };
      if (last) break;
    }
  },
  // OTO: حركات الشحنات بتاريخ الإنشاء، بنرجع أسبوع ورا عشان الوزن والتكلفة بيتعدّلوا بعد الاستلام
  async *oto(s, since, deadline) {
    const minDate = ymd(since.getTime() - 7 * DAY), maxDate = ymd(Date.now() + DAY);
    for (let page = 1; page <= 50; page++) {
      if (Date.now() > deadline) return;
      const b = await otoGet(s, '/shipmentTransactions', { perPage: '100', page: String(page), minDate, maxDate });
      const list = b.shipments || [];
      const last = list.length < 100;
      yield { records: list.map(otoRecord), checkpoint: last ? new Date().toISOString() : null };
      if (last) break;
    }
  },
};

// ─── للحسابات: فهرس الأرقام الفعلية بأي رقم يطابق الطلب ───
// الطلب بيتطابق برقمه أو رقمه في المنصة أو رقم عملية الدفع (ووكومرس بيحط رقم عملية ميسر/تابي في transaction_id)
export function actualsIndex(records = []) {
  const pay = new Map(), ship = new Map();
  for (const x of records) {
    if (!x || x.counted === false) continue;
    if (x.kind === 'payment' && x.fee != null) for (const k of x.refs || []) if (!pay.has(k)) pay.set(k, x);
    if (x.kind === 'shipping' && x.cost != null) {
      const k = (x.refs || [])[0]; if (!k) continue;
      const cur = ship.get(k) || { cost: 0, carrier: null, n: 0 };
      cur.cost = r2(cur.cost + x.cost); cur.carrier ||= x.carrier; cur.n++;
      ship.set(k, cur);
    }
  }
  return {
    size: pay.size + ship.size,
    keys: o => refsOf(o.number, o.externalId, o.payment?.ref),
    fee(o) { for (const k of this.keys(o)) if (pay.has(k)) return pay.get(k).fee; return null; },
    ship(o) { for (const k of this.keys(o)) if (ship.has(k)) return ship.get(k); return null; },
  };
}
