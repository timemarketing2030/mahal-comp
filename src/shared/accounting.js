// نسخة تلقائية من functions/src/accounting.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// الحسابات: صافي ربح كل براند يوم بيوم.
// صافي الربح = الإيراد (من غير الضريبة) − تكلفة المنتجات − الشحن والعمولات (تقدير من إعدادات البراند)
//              − صرف الإعلانات (قسم الإعلانات) − المصاريف (إدخال في القسم).
// البيانات كلها تحت brands/<b>/m/accounting/…:
//   costs/<channel>_<productRef>  { ref, sku, name, price, cost, source: 'salla'|'woocommerce'|'manual', channel }
//   expenses/<id>                 { date, amount, category, note, recurring: null|'monthly', until: 'YYYY-MM'|null, deleted }
// الإعدادات في brand.modules.accounting: shipCostPerOrder (تكلفة الشحن علينا للطلب اللي شحنه مجاني)، payFeePct (% من الإجمالي)، shipMode.
//   actuals/<provider>_<id>       { kind: payment|shipping, refs, fee, cost, carrier } من ميسر/OTO/تيك توك: الرقم الفعلي بيغلب التقدير (ledgers.js)
// الملف ده حسابات بس (من غير Firebase) عشان يتختبر ببيانات وهمية.
import { actualsIndex } from './ledgers.js';
import { BRANCH, DAILY_APPS, TAX_PCT, pct } from './daily-model.js';

export const EXPENSE_CATEGORIES = {
  salaries: 'رواتب', rent: 'إيجار', packaging: 'تغليف', shipping: 'شحن', subscriptions: 'اشتراكات وبرامج',
  marketing: 'تسويق غير الإعلانات', purchases: 'مشتريات', other: 'أخرى',
};

// الطلبات اللي بتتحسب مبيعات. المرتجع بيتعرض لوحده ومابيدخلش في الإيراد ولا التكلفة.
const NOT_SALE = new Set(['pending_payment', 'cancelled', 'failed', 'refunded']);
export const isSale = o => !NOT_SALE.has(o.status);

const r2 = v => Math.round((+v || 0) * 100) / 100;
export const riyadhDay = iso => new Date(Date.parse(iso) + 3 * 36e5).toISOString().slice(0, 10);
const daysInMonth = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
export function daysBetween(from, to) {
  const out = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

// توحيد الأسماء العربي: الهمزات والتشكيل والتطويل والمسافات، عشان «أمازون» و«امازون» يبقوا نفس الاسم
export const nameKey = v => String(v || '').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim().replace(/\s+/g, ' ').toLowerCase();
// طلب «نسخة» (منتج وهمي زي طلب بريال عشان البوليصة): كل منتجاته من قايمة excludeProducts في إعدادات الحسابات
export const skipSet = settings => new Set(String(settings?.excludeProducts || '').split(/[,،;؛\n]/).map(v => nameKey(v.replace(/["'«»“”‘’]/g, ''))).filter(Boolean));
export const isMirror = (o, skip) => !!(skip?.size && o?.items?.length && o.items.every(i => skip.has(nameKey(i.name))));
export function costIndex(docs) {
  const byKey = new Map(), bySku = new Map(), byName = new Map();
  for (const d of docs) {
    const cost = d.cost == null || d.cost === '' ? null : Number(d.cost);
    if (cost == null || !isFinite(cost) || cost < 0) continue;
    if (d.channel && d.ref) byKey.set(`${d.channel}_${d.ref}`, cost);
    if (d.sku) bySku.set(String(d.sku).trim().toLowerCase(), cost);
    if (d.name && !byName.has(nameKey(d.name))) byName.set(nameKey(d.name), cost);
  }
  // ربط منتج قناة بمنتج تاني (زي منتج أمازون = نفس منتج سلة): { linkTo: '<id مستند التكلفة>' } بياخد تكلفته
  const byId = new Map(docs.filter(d => d.id).map(d => [d.id, d]));
  for (const d of docs) {
    if (!(d.linkTo || d.variantOf) || (d.cost != null && d.cost !== '')) continue;
    const t = byId.get(d.linkTo || d.variantOf), cost = t && t.cost != null && t.cost !== '' ? Number(t.cost) : null;
    if (cost == null || !isFinite(cost) || cost < 0) continue;
    if (d.channel && d.ref) byKey.set(`${d.channel}_${d.ref}`, cost);
    if (d.sku && !bySku.has(String(d.sku).trim().toLowerCase())) bySku.set(String(d.sku).trim().toLowerCase(), cost);
  }
  // الأسامي القديمة (oldNames): طلب بالاسم بس قبل ما المنتج يتغيّر اسمه. اسم شايله منتج تاني دلوقتي، أو كان على منتجين بتكلفتين مختلفتين = مانخمّنش
  const current = new Set(docs.map(d => nameKey(d.name)).filter(Boolean)), old = new Map();
  for (const d of docs) for (const n of d.oldNames || []) {
    const k = nameKey(n), own = d.cost == null || d.cost === '' ? null : Number(d.cost), cost = own ?? byKey.get(`${d.channel}_${d.ref}`);
    if (!k || current.has(k) || cost == null || !isFinite(cost) || cost < 0) continue;
    old.set(k, old.has(k) && old.get(k) !== cost ? null : cost);
  }
  for (const [k, cost] of old) if (cost != null) byName.set(k, cost);
  return { byKey, bySku, byName };
}
// الأسامي القديمة بعد السحب: لو الاسم اتغيّر بنضيف القديم (آخر 10). null = مفيش جديد
export function renamed(old, name) {
  if (!old?.name || !name || nameKey(old.name) === nameKey(name)) return null;
  const list = old.oldNames || [];
  return [...list.filter(n => nameKey(n) !== nameKey(old.name)), old.name].slice(-10);
}

export function orderCogs(order, idx) {
  let cogs = 0; const missing = [];
  const costOf = it => {
    let c = it.productRef ? idx.byKey.get(`${order.channel}_${it.productRef}`) : null;
    if (c == null && it.sku) c = idx.bySku.get(String(it.sku).trim().toLowerCase());
    // آخر حل: اسم المنتج (سلة بتدي الاسم والكمية بس في بعض الطلبات)
    if (c == null && it.name) c = idx.byName?.get(nameKey(it.name)) ?? idx.byName?.get(nameKey(it.nameOrig));
    return c ?? null;
  };
  // البكج (bundle) ومكوناته بينزلوا سطور في نفس الطلب: التكلفة مرة واحدة. البكج ليه تكلفة ← مكوناته ماتتحسبش، وإلا المكونات هي اللي تتحسب
  const items = order.items || [];
  const packs = items.filter(i => i.bundle === 'pack'), hasPart = items.some(i => i.bundle === 'part');
  const packsCosted = packs.length > 0 && packs.every(i => costOf(i) != null);
  for (const it of items) {
    if (it.bundle === 'part' && packsCosted) continue;
    if (it.bundle === 'pack' && hasPart && !packsCosted) continue;
    const qty = +it.qty || 1;
    const c = costOf(it);
    if (c == null) { missing.push({ key: it.productRef ? `${order.channel}_${it.productRef}` : 'name:' + nameKey(it.nameOrig || it.name), sku: it.sku || null, name: it.name || '', qty }); continue; }
    cogs += c * qty;
  }
  return { cogs: r2(cogs), missing };
}

// مصروف اليوم: المرة الواحدة في يومها، والشهري بيتوزّع بالتساوي على أيام الشهر من شهر بدايته لحد «until».
export function expensesForDay(expenses, day) {
  const ym = day.slice(0, 7);
  const byCat = {};
  for (const e of expenses) {
    if (e.deleted) continue;
    const amt = +e.amount || 0;
    if (!amt || !e.date) continue;
    let v = 0;
    if (e.recurring === 'monthly' || e.recurring === 'yearly') {
      // السنوي بيتوزّع على 12 شهر
      if (ym >= e.date.slice(0, 7) && (!e.until || ym <= e.until)) v = amt / (e.recurring === 'yearly' ? 12 : 1) / daysInMonth(ym);
    } else if (e.date === day) v = amt;
    if (v) byCat[e.category || 'other'] = (byCat[e.category || 'other'] || 0) + v;
  }
  return byCat;
}

export const adsSpend = dayDoc => Object.values(dayDoc?.plat || {}).reduce((s, p) => s + (+p?.spend || 0), 0);

const ZERO = () => ({ orders: 0, freeShip: 0, revenue: 0, shippingCharged: 0, refunds: 0, refundOrders: 0, cogs: 0, shipping: 0, fees: 0, ads: 0, expenses: 0, net: 0, missingItems: 0 });
const SUM_KEYS = Object.keys(ZERO());

// مفتاح طريقة الدفع وشركة الشحن في الطلب (عشان تكلفة كل واحدة تتحدد في إعدادات البراند)
export const payKey = o => String(o.checks?.paymentMethod || o.payment?.method || o.payment?.provider || 'unknown').trim().toLowerCase();
export const shipKey = o => String(o.shipping?.provider || o.checks?.courier || 'unknown').trim();
// fees: { payments: { <method>: { pct, fixed } }, couriers: { <name>: cost } } من m/accounting/config/fees
// قواعد القنوات (أمازون، نون، ترينديول…): عمولة المنصة على كل بيعة + تكلفة شحن ثابتة للطلب.
// fees.channels.<channel> = { pct, fixed, min, ship }. لو القناة ليها قاعدة: عمولتها بدل عمولة بوابة الدفع،
// ولو ليها ship: الشحن اللي العميل دفعه إيراد لينا (المنصة بتحوّله) والتكلفة ship على كل طلب.
// الافتراضي لأي قناة من غير قاعدة محفوظة من CHANNEL_DEFAULTS (أرقام منشورة بمصدرها).
export const CHANNEL_DEFAULTS = {
  amazon: { pct: 15, fixed: 0, min: 1, label: 'أمازون — 15% (أغلب الأقسام، أقل عمولة 1 ر.س). راجع نسبة قسم منتجاتك',
    src: 'https://m.media-amazon.com/images/G/41/SA_Referral_Fee_Campaign/Amazonsa_NewSellersFeeReductionTermsandConditionsEnglish.pdf' },
};
export const MARKETPLACES = ['amazon', 'noon', 'trendyol', 'tiktok', ...DAILY_APPS];
export function channelRule(o, fees) {
  const r = fees?.channels?.[o?.channel];
  const d = CHANNEL_DEFAULTS[o?.channel];
  if (!r && !d) return null;
  const pick = k => (r && r[k] != null && r[k] !== '' ? +r[k] : d?.[k] != null ? +d[k] : null);
  return { pct: pick('pct'), fixed: pick('fixed'), min: pick('min'), ship: pick('ship') };
}
export function channelFee(o, rule) {
  if (!rule || (rule.pct == null && rule.fixed == null)) return null;
  const total = +o.total || 0;
  return Math.max(total * (rule.pct || 0) / 100 + (rule.fixed || 0), rule.min || 0);
}
export function orderFee(o, settings, fees) {
  const p = fees?.payments?.[payKey(o)];
  const total = +o.total || 0;
  if (p && (p.pct != null || p.fixed != null)) return total * (+p.pct || 0) / 100 + (+p.fixed || 0);
  // التحويل البنكي مالوش عمولة بوابة، فالنسبة العامة مابتتطبقش عليه
  if (payKey(o) === 'bank') return 0;
  return total * (+settings.payFeePct || 0) / 100;
}
export function shipCost(o, settings, fees) {
  const c = fees?.couriers?.[shipKey(o)];
  return c != null && c !== '' && isFinite(+c) ? +c : (+settings.shipCostPerOrder || 0);
}

// مبيعات فريق السيلز (قاعدة اسلام 2026-12-21): الطلب بيتحسب «سيلز» لو موظف علّم العميل «اشترى» برقم الطلب،
// أو الطلب عليه كوبون عمله موظف من تطبيق المبيعات. السلة اللي اتكملت من غير تواصل بتفضل على المنصة.
// attrib: [{ id: 'o_<رقم الطلب>' | 'c_<الكوبون>', by, name, via }]
export function attribIndex(attrib = []) {
  const orders = new Map(), coupons = new Map();
  for (const a of attrib || []) {
    if (!a?.id || !a.by) continue;
    if (a.id.startsWith('o_')) orders.set(a.id.slice(2), a);
    else if (a.id.startsWith('c_')) coupons.set(a.id.slice(2).toUpperCase(), a);
  }
  return { orders, coupons };
}
// تأكيد اسلام: «اشترى» بتتحسب بس لو العميل اشترى فعلًا بعد التواصل: الطلب يوم التواصل أو بعده،
// ورقم العميل في الطلب هو نفس رقم العميل اللي اتواصل معاه (لو الرقمين موجودين).
export function salesRep(o, att) {
  if (!att) return null;
  const byOrder = att.orders.get(String(o.number || '')) || att.orders.get(String(o.externalId || ''));
  const day = o.createdAt ? riyadhDay(o.createdAt) : '';
  const okDay = !byOrder?.orderAt || !day || day >= byOrder.orderAt;
  const okPhone = !byOrder?.phoneHash || !o.customer?.phoneHash || byOrder.phoneHash === o.customer.phoneHash;
  if (byOrder && okDay && okPhone) return { by: byOrder.by, name: byOrder.name || byOrder.by, via: 'sold' };
  for (const c of o.coupons || []) { const x = att.coupons.get(String(c).toUpperCase()); if (x) return { by: x.by, name: x.name || x.by, via: 'coupon' }; }
  return null;
}

// مصدر الطلب لأرباح الأقسام (قاعدة اسلام 2026-12-21)، أول واحدة تنطبق:
// السيلز ← كوبون بلوجر ← حملة إعلانات ← سيو (عميل أول مرة جاي من بحث/ذكاء اصطناعي من غير إعلان) ← المتجر.
export const SOURCES = { sales: 'فريق السيلز', influencers: 'البلوجرز', ads: 'الإعلانات', seo: 'السيو', store: 'المتجر (مباشر ومتكرر)' };
const PAID = /cpc|ppc|paid|ads?\b|pmax|pmx|shopping|g ads/i;
const ORGANIC = /google|bing|yahoo|duckduckgo|yandex|baidu|ecosia|chatgpt|openai|perplexity|gemini|copilot|claude/i;
export function isAdOrder(a) {
  if (!a) return false;
  if (a.campaign) return true;
  return PAID.test(a.medium || '') || /ads/i.test(a.source || '');
}
export const isOrganic = a => !!a && !isAdOrder(a) && ORGANIC.test(a.source || '');
export function orderSource(o, { att, inf, firstTime }) {
  const sr = salesRep(o, att);
  if (sr) return { src: 'sales', rep: sr };
  for (const c of o.coupons || []) { const x = inf?.get(String(c).toUpperCase()); if (x) return { src: 'influencers', inf: x }; }
  if (isAdOrder(o.attribution)) return { src: 'ads' };
  if (firstTime && isOrganic(o.attribution)) return { src: 'seo' };
  return { src: 'store' };
}

export function summarize({ orders = [], costs = [], adsDays = {}, expenses = [], settings = {}, fees = {}, actuals = [], attrib = [], infCoupons = [], priorCustomers = [], daily = [], taxPct = TAX_PCT, from, to }) {
  const att = attribIndex(attrib);
  const byRep = {}, bySource = {}, byInf = {};
  const inf = new Map((infCoupons || []).filter(x => x?.code).map(x => [String(x.code).toUpperCase(), x]));
  // أول مرة يشتري: رقمه (المشفّر) ماظهرش في أي طلب قبل الفترة ولا قبل الطلب ده
  const seenCust = new Set(priorCustomers || []);
  orders = [...orders].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const idx = costIndex(costs);
  // الأرقام الفعلية من موصّلات الدفع والشحن (ميسر، OTO، تيك توك) بتغلب التقدير لما الطلب يتطابق
  const act = actualsIndex(actuals);
  const seen = { payments: {}, couriers: {}, actual: { fees: 0, shipping: 0 } };
  const days = Object.fromEntries(daysBetween(from, to).map(d => [d, { date: d, ...ZERO(), expByCat: {} }]));
  const missing = new Map();
  let noItems = 0, excluded = 0;
  // صافي كل قناة قبل الإعلانات والمصاريف (دول على البراند كله)
  const byChannel = {};
  const direct = new Set(); // يوم وقناة جالهم طلبات من الربط المباشر
  // منتجات وهمية (زي منتج بيتعمل بيه طلب بريال عشان البوليصة): الطلب اللي كل منتجاته منها مابيدخلش الحسابات خالص
  const skip = skipSet(settings);
  for (const o of orders) {
    if (!o.createdAt) continue;
    if (isMirror(o, skip)) { excluded++; continue; }
    const row = days[riyadhDay(o.createdAt)];
    if (!row) continue;
    direct.add(row.date + '|' + o.channel);
    if (o.status === 'refunded') { row.refunds += +o.total || 0; row.refundOrders++; continue; }
    if (!isSale(o)) continue;
    const total = +o.total || 0, tax = +o.tax || 0, refunded = Math.abs(+o.refunded || 0);
    const shipPaid = +o.shippingCharged || 0;
    row.orders++;
    // الشحن اللي العميل دفعه بيعدّي لشركة الشحن (مش إيراد)، والطلب اللي شحنه مجاني الشحن علينا (shipCostPerOrder).
    // shipMode: 'all' = تكلفة الشحن على كل طلب والشحن المدفوع داخل في الإيراد.
    const rule = channelRule(o, fees);
    // تطبيقات التوصيل: التوصيل على التطبيق، وتكلفة الأكل نسبة من الإيراد لو صنف مالوش تكلفة (زي يومية المبيعات)
    const app = DAILY_APPS.includes(o.channel), foodPct = app || o.channel === 'custom_site' ? pct(settings.dailyCostPct, null) : null;
    const chShip = app || rule?.ship != null;
    const passThrough = settings.shipMode !== 'all' && !chShip;
    const rev = total - tax - refunded - (passThrough ? shipPaid : 0);
    row.revenue += rev;
    row.refunds += refunded;
    row.shippingCharged += shipPaid;
    let c = orderCogs(o, idx);
    if (foodPct != null && (c.missing.length || !o.items?.length)) c = { cogs: rev * foodPct / 100, missing: [] };
    const c0 = () => c.cogs;
    const realShip = act.ship(o), realFee = act.fee(o);
    const onUs = chShip || !passThrough || !shipPaid;
    const shipC = !onUs ? 0 : realShip ? realShip.cost : chShip ? +rule?.ship || 0 : shipCost(o, settings, fees);
    if (onUs) { row.shipping += shipC; if (!chShip) row.freeShip++; }
    const feeC = realFee != null ? realFee : channelFee(o, rule) ?? orderFee(o, settings, fees);
    row.fees += feeC;
    if (realFee != null) seen.actual.fees++;
    if (realShip) seen.actual.shipping++;
    seen.payments[payKey(o)] = (seen.payments[payKey(o)] || 0) + 1;
    const ck = realShip?.carrier || shipKey(o);
    seen.couriers[ck] = (seen.couriers[ck] || 0) + 1;
    if (!o.items?.length) noItems++;
    row.cogs += c.cogs;
    const ph = o.customer?.phoneHash, firstTime = !!ph && !seenCust.has(ph);
    if (ph) seenCust.add(ph);
    const os = orderSource(o, { att, inf, firstTime });
    const sr = os.rep || null;
    const bs = bySource[os.src] ||= { orders: 0, revenue: 0, cogs: 0, shipping: 0, fees: 0, gross: 0 };
    bs.orders++; bs.revenue += rev; bs.cogs += c0(); bs.shipping += shipC; bs.fees += feeC;
    if (os.inf) { const x = byInf[os.inf.personId || os.inf.code] ||= { name: os.inf.name || os.inf.code, orders: 0, revenue: 0, gross: 0, cogs: 0, shipping: 0, fees: 0 };
      x.orders++; x.revenue += rev; x.cogs += c0(); x.shipping += shipC; x.fees += feeC; }
    const ch = byChannel[sr ? 'sales' : o.channel || 'unknown'] ||= { orders: 0, revenue: 0, cogs: 0, shipping: 0, fees: 0, gross: 0, missingItems: 0 };
    ch.orders++; ch.revenue += rev; ch.cogs += c.cogs; ch.shipping += shipC; ch.fees += feeC;
    if (sr) {
      const r = byRep[sr.by] ||= { name: sr.name, orders: 0, revenue: 0, cogs: 0, shipping: 0, fees: 0, gross: 0, sold: 0, coupon: 0 };
      r.orders++; r.revenue += rev; r.cogs += c.cogs; r.shipping += shipC; r.fees += feeC; r[sr.via]++;
    }
    ch.missingItems += c.missing.reduce((a, m) => a + m.qty, 0);
    for (const m of c.missing) {
      row.missingItems += m.qty;
      const x = missing.get(m.key) || { ...m, qty: 0, orders: 0 };
      x.qty += m.qty; x.orders++; missing.set(m.key, x);
    }
  }
  const hand = addDaily({ daily, days, direct, byChannel, bySource, settings, fees, taxPct });
  for (const row of Object.values(days)) {
    row.ads = adsSpend(adsDays[row.date]);
    row.expByCat = expensesForDay(expenses, row.date);
    row.expenses = Object.values(row.expByCat).reduce((s, v) => s + v, 0);
    row.net = row.revenue - row.cogs - row.shipping - row.fees - row.ads - row.expenses;
    for (const k of SUM_KEYS) row[k] = r2(row[k]);
    for (const k in row.expByCat) row.expByCat[k] = r2(row.expByCat[k]);
  }
  const list = Object.values(days);
  // تكلفة كل قسم: صرف الإعلانات على الإعلانات، وفلوس البلوجرز (المصاريف اللي قسم البلوجرز سجلها) على البلوجرز
  const deptCost = { ads: list.reduce((a, d) => a + d.ads, 0), influencers: 0 };
  const infExp = (expenses || []).filter(e => e?.by === 'influencers');
  if (infExp.length) for (const d of list) deptCost.influencers += Object.values(expensesForDay(infExp, d.date)).reduce((a, v) => a + v, 0);
  for (const [k, v] of Object.entries(deptCost)) if (v) bySource[k] ||= { orders: 0, revenue: 0, cogs: 0, shipping: 0, fees: 0, gross: 0 };
  for (const x of [...Object.values(byChannel), ...Object.values(byRep), ...Object.values(bySource), ...Object.values(byInf)]) { for (const k of ['revenue', 'cogs', 'shipping', 'fees']) x[k] = r2(x[k]); x.gross = r2(x.revenue - x.cogs - x.shipping - x.fees); }
  for (const [k, x] of Object.entries(bySource)) { x.cost = r2(deptCost[k] || 0); x.net = r2(x.gross - x.cost); }
  return { days: list, totals: totalsOf(list), byChannel, byRep, bySource, byInf, seen, daily: hand, noItems, excluded, excludeList: [...skip], missing: [...missing.values()].sort((a, b) => b.qty - a.qty).slice(0, 50) };
}

// يومية المبيعات (daily-model.js): إجمالي يوم مكتوب بالإيد للفرع أو تطبيق توصيل. الضريبة جوه الرقم، والعمولة من قاعدة القناة على الإجمالي،
// وتكلفة الأكل نسبة من الإيراد (dailyCostPct). يوم القناة اللي جاله طلبات من الربط المباشر بيتحسب من الطلبات، والمكتوب بالإيد بيتساب.
function addDaily({ daily, days, direct, byChannel, bySource, settings, fees, taxPct }) {
  const out = { orders: 0, revenue: 0, skipped: 0, noFee: [], noCost: false };
  const tax = pct(taxPct, TAX_PCT), cost = pct(settings.dailyCostPct, null), noFee = new Set();
  for (const e of daily || []) {
    const row = days[e?.date], total = +e?.total || 0;
    if (!row || e.deleted || total <= 0) continue;
    if (direct.has(e.date + '|' + e.source)) { out.skipped++; continue; }
    const n = +e.orders || 0, rev = total / (1 + tax / 100), cogs = rev * (cost || 0) / 100;
    const rule = channelRule({ channel: e.source }, fees), known = rule && (rule.pct != null || rule.fixed != null);
    const fee = known ? Math.max(total * (rule.pct || 0) / 100 + (rule.fixed || 0) * n, (rule.min || 0) * n) : e.source === BRANCH ? total * (+settings.payFeePct || 0) / 100 : 0;
    if (!known && e.source !== BRANCH) noFee.add(e.source);
    const ship = (rule?.ship || 0) * n;
    row.orders += n; row.revenue += rev; row.cogs += cogs; row.fees += fee; row.shipping += ship;
    for (const x of [byChannel[e.source] ||= { orders: 0, revenue: 0, cogs: 0, shipping: 0, fees: 0, gross: 0, missingItems: 0 }, bySource.store ||= { orders: 0, revenue: 0, cogs: 0, shipping: 0, fees: 0, gross: 0 }]) {
      x.orders += n; x.revenue += rev; x.cogs += cogs; x.fees += fee; x.shipping += ship;
    }
    out.orders += n; out.revenue += rev;
  }
  out.revenue = r2(out.revenue); out.noFee = [...noFee]; out.noCost = cost == null && out.revenue > 0;
  return out;
}

export function totalsOf(days) {
  const t = { ...ZERO(), expByCat: {} };
  for (const d of days) {
    for (const k of SUM_KEYS) t[k] += d[k] || 0;
    for (const [c, v] of Object.entries(d.expByCat || {})) t.expByCat[c] = (t.expByCat[c] || 0) + v;
  }
  for (const k of SUM_KEYS) t[k] = r2(t[k]);
  for (const c in t.expByCat) t.expByCat[c] = r2(t.expByCat[c]);
  t.margin = t.revenue ? Math.round((t.net / t.revenue) * 1000) / 10 : null;
  t.roas = t.ads ? Math.round((t.revenue / t.ads) * 100) / 100 : null;
  return t;
}

// مجموع كذا براند يوم بيوم (نفس العملة)
export function combine(results) {
  const by = {};
  for (const r of results) for (const d of r.days) {
    const x = by[d.date] ||= { date: d.date, ...ZERO(), expByCat: {} };
    for (const k of SUM_KEYS) x[k] = r2(x[k] + (d[k] || 0));
    for (const [c, v] of Object.entries(d.expByCat || {})) x.expByCat[c] = r2((x.expByCat[c] || 0) + v);
  }
  const days = Object.values(by).sort((a, b) => a.date.localeCompare(b.date));
  return { days, totals: totalsOf(days) };
}

// تكلفة منتج ووكومرس: خانة «التكلفة» بتاعة ووكومرس نفسه (cost_of_goods_sold، من نسخة 10)، وبعدها مفاتيح إضافات التكلفة المشهورة.
// لو الخانة فاضية ووكومرس بيرجّع total_value = 0، فالصفر هنا معناه «مش مكتوبة» مش «ببلاش».
const WOO_COST_KEYS = ['_wc_cog_cost', '_alg_wc_cog_cost', '_purchase_price', '_cogs_total_value', 'yith_cog_cost'];
export function wooCost(p) {
  const core = Number(p?.cost_of_goods_sold?.total_value);
  if (core > 0) return r2(core);
  const meta = Object.fromEntries((p?.meta_data || []).map(m => [m.key, m.value]));
  for (const k of WOO_COST_KEYS) { const v = meta[k] == null || meta[k] === '' ? NaN : Number(meta[k]); if (isFinite(v)) return r2(v); }
  return null;
}
// تكلفة منتج من بيانات المنصة
export const productCostDoc = {
  salla: p => ({ id: `salla_${p.id}`, ref: String(p.id), channel: 'salla', sku: p.sku || null, name: p.name || '',
    price: r2(p.price?.amount ?? p.price), cost: p.cost_price == null || p.cost_price === '' ? null : r2(p.cost_price), source: 'salla' }),
  woocommerce: p => ({ id: `woocommerce_${p.id}`, ref: String(p.id), channel: 'woocommerce', sku: p.sku || null, name: p.name || '',
    price: r2(p.price), cost: wooCost(p), source: 'woocommerce' }),
};

// مقاس/خيار من منتج ووكومرس متغيّر. من غير تكلفة خاصة بيه بياخد تكلفة المنتج الأساسي (variantOf في costIndex)
export const variationCostDoc = (v, p) => ({ ...productCostDoc.woocommerce(v), variantOf: `woocommerce_${p.id}`,
  name: [p.name, ...(v.attributes || []).map(a => a.option)].filter(Boolean).join(' - ') });

// ─────────── شيت التسعير (لكل براند شيته) ───────────
// العمود يتكتب حرف (A، AB) أو اسم العنوان زي ما هو في الشيت.
const AR = '٠١٢٣٤٥٦٧٨٩';
export const toNum = v => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v).replace(/[٠-٩]/g, d => AR.indexOf(d)).replace(/٫/g, '.').replace(/[,\s]|ر\.?س|SAR|ريال/gi, '');
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
};
const colIndex = L => [...L.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const norm = v => String(v ?? '').trim().replace(/\s+/g, ' ');

export function parsePricing(rows, { skuCol, costCol, nameCol } = {}) {
  if (!skuCol || !costCol) throw new Error('حدد عمود الكود وعمود التكلفة في إعدادات الحسابات.');
  const isLetter = c => /^[A-Z]{1,2}$/i.test(String(c).trim());
  let head = -1;
  const find = c => {
    if (!c) return -1;
    if (isLetter(c)) return colIndex(String(c).trim());
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const i = (rows[r] || []).findIndex(x => norm(x) === norm(c));
      if (i >= 0) { head = Math.max(head, r); return i; }
    }
    throw new Error(`مالقيتش عمود «${c}» في أول 15 صف من الشيت.`);
  };
  const si = find(skuCol), ci = find(costCol), ni = find(nameCol);
  const out = new Map();
  for (let r = head + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const sku = norm(row[si]);
    const cost = toNum(row[ci]);
    if (!sku || cost == null || cost < 0) continue;
    out.set(sku.toLowerCase(), { sku, cost: r2(cost), name: ni >= 0 ? norm(row[ni]) : '' });
  }
  return [...out.values()];
}

export const sheetIdOf = url => String(url || '').match(/\/d\/([a-zA-Z0-9_-]{20,})/)?.[1] || (/^[a-zA-Z0-9_-]{30,}$/.test(url || '') ? url : null);

// دمج التكلفة: تعديل المحاسب في المنصة ← نظام المنتجات ← شيت التسعير ← سعر التكلفة في المنصة (سلة/ووكومرس)
// ext: رقم (من الشيت) أو { cost, source } (من نظام المنتجات أو الشيت)
export function mergeCost(platformDoc, old, ext) {
  if (old?.source === 'manual') return { cost: old.cost, source: 'manual' };
  if (ext != null && typeof ext === 'object' && ext.cost != null) return { cost: ext.cost, source: ext.source || 'sheet' };
  if (typeof ext === 'number') return { cost: ext, source: 'sheet' };
  if (platformDoc?.cost != null) return { cost: platformDoc.cost, source: platformDoc.source };
  if (old?.cost != null) return { cost: old.cost, source: old.source };
  return { cost: null, source: platformDoc?.source || old?.source || null };
}

// نظام المنتجات (مستند لكل منتج فيه الكود والتكلفة). أسماء الحقول من إعدادات البراند، والافتراضي sku/cost/pname.
export function productsCosts(docs, { skuField = 'sku', costField = 'cost', nameField = 'pname' } = {}) {
  const out = [];
  for (const d of docs) {
    const sku = norm(d.data?.[skuField] ?? d.id);
    const cost = toNum(d.data?.[costField]);
    if (!sku || cost == null || cost <= 0) continue;
    out.push({ sku, cost: r2(cost), name: norm(d.data?.[nameField] ?? d.data?.name ?? '') });
  }
  return out;
}

// ─────────── صرف الإعلانات من الحسابات الإعلانية (على مستوى الحملة) ───────────
// الحساب الواحد ممكن يخدم أكتر من براند أو جزء من براند، فالبراند بيحدد في modules.ads.sources الحملات اللي تتحسب عليه:
// [{ platform, accountId, segment?, include?: [campaignId], match?: 'كلمات مفصولة بفاصلة', exclude?: [campaignId] }]
// الحملة بتتحسب لو مش مستبعدة، ومختارة بالكود أو اسمها فيه كلمة من match. لو مفيش include ولا match يبقى الحساب كله.
const words = v => (Array.isArray(v) ? v : String(v || '').split(/[,،\n]/)).map(nameKey).filter(Boolean);
export function campaignCounts(c, src) {
  const id = String(c.campaignId ?? '');
  if ((src.exclude || []).map(String).includes(id)) return false;
  const inc = (src.include || []).map(String), m = words(src.match);
  if (!inc.length && !m.length) return true;
  return inc.includes(id) || (m.length > 0 && m.some(w => nameKey(c.name).includes(w)));
}
// الريال والدولار مربوطين (3.75)، أي عملة تانية بتتحسب زي ما هي وبيطلع تحذير
const PEG = { USD: { SAR: 3.75 }, SAR: { USD: 1 / 3.75 } };
export const convert = (amount, from, to) => !from || !to || from === to ? +amount || 0 : PEG[from]?.[to] ? (+amount || 0) * PEG[from][to] : +amount || 0;
// days: { '<platform>_<accountId>': { '<date>': { campaigns:[…], currency } } } ← يرجّع { date: { platform: spend } } + الحملات اللي اتحسبت
export function adsFromAccounts(sources = [], days = {}, accounts = {}, currency = 'SAR', segment = null) {
  const out = {}, used = {}, warn = new Set();
  for (const src of sources) {
    if (segment && src.segment !== segment) continue;
    const key = `${src.platform}_${src.accountId}`;
    for (const [date, d] of Object.entries(days[key] || {})) {
      const cur = d.currency || accounts[key]?.currency || currency;
      if (cur !== currency && !PEG[cur]?.[currency]) warn.add(cur);
      for (const c of d.campaigns || []) {
        if (!campaignCounts(c, src)) continue;
        const v = convert(c.spend, c.currency || cur, currency);
        const slot = src.as || src.platform;
        ((out[date] ||= {})[slot] = (out[date][slot] || 0) + v);
        const u = (used[`${key}:${c.campaignId}`] ||= { platform: src.platform, accountId: src.accountId, campaignId: c.campaignId, name: c.name, spend: 0 });
        u.spend += v;
      }
    }
  }
  return { byDay: out, campaigns: Object.values(used).sort((a, b) => b.spend - a.spend), currencies: [...warn] };
}
// خانات الإدخال اليدوي اللي جوه منصة واحدة: ميتا في قسم الإعلانات متقسمة لحسابين (فيسبوك الجديد والمعاد تفعيله).
// المصدر ممكن ينزل على خانة منهم بـ as، ولو نزل على «meta» كلها بتتشال الخانتين اليدويتين عشان الصرف مايتحسبش مرتين.
export const AD_SLOT_PARTS = { meta: ['fbnew', 'fbre'] };
export const sourceSlot = src => src.as || src.platform;
// المنصة اللي ليها حساب متربط بتاخد رقم الحملات بدل الإدخال اليدوي في اليوم ده؛ والباقي يفضل زي ما هو
// pulled: { '<المنصة>': Set(أيام اتسحبت فعلًا) }. اليوم اللي الربط ماسحبوش (قبل أول سحب، أو السحب واقف) بيفضل على المسجّل
// يدوي أو في ملف الشهر، بدل ما يتحسب صفر. من غير pulled كل الأيام بتتاخد من الربط.
export function mergeAds(adsDays = {}, byDay = {}, platformsWithApi = [], pulled = null) {
  const out = { ...adsDays };
  for (const date of new Set([...Object.keys(adsDays), ...Object.keys(byDay)])) {
    const plats = new Set(platformsWithApi.filter(p => !pulled || pulled[p]?.has(date)));
    const plat = { ...(adsDays[date]?.plat || {}) };
    for (const p of plats) for (const part of AD_SLOT_PARTS[p] || []) if (!plats.has(part) && plat[part]) plat[part] = { ...plat[part], spend: 0, replacedBy: p };
    // التعديل اليدوي (override) بيكسب على رقم الربط؛ غير كده رقم الربط هو اللي بيتحسب
    for (const p of plats) {
      if (plat[p]?.override) { plat[p] = { ...plat[p], edited: true, apiNow: byDay[date]?.[p] || 0 }; continue; }
      if (byDay[date]?.[p] != null || plat[p]) plat[p] = { ...(plat[p] || {}), spend: byDay[date]?.[p] || 0, fromApi: true };
    }
    out[date] = { ...(adsDays[date] || {}), plat };
  }
  return out;
}

// أيام كل منصة اتسحبت (أي حساب من حساباتها)، والأيام الناقصة (حساب واحد على الأقل ماتسحبش فيها) عشان الشاشة تنبّه.
// النهارده مش بيتعدّ ناقص لأن السحب كل كام ساعة. sources: حسابات اتسحبت قبل كده بس.
export function adsCoverage(sources = [], days = {}, from, to, today) {
  const pulled = {}, gaps = {};
  for (const src of sources) {
    const slot = sourceSlot(src), got = days[`${src.platform}_${src.accountId}`] || {};
    pulled[slot] ||= new Set();
    for (const d of daysBetween(from, to)) {
      if (got[d]) pulled[slot].add(d);
      else if (d < today) (gaps[slot] ||= new Set()).add(d);
    }
  }
  return { pulled, gaps: Object.entries(gaps).map(([platform, x]) => ({ platform, days: [...x].sort() })) };
}

// ─────────── الرواتب ───────────
// workspaces/<ws>/payroll/<id> { name, email, amount, from: 'YYYY-MM', until: 'YYYY-MM'|null, split: { <brandId>: نسبة }, note, deleted }
// الموظف اللي شغال على أكتر من براند راتبه بيتوزّع بالنسب (لو مجموعها مش 100 بتتظبط بالتناسب).
// كل براند بياخد نصيبه كمصروف شهري «رواتب» بيتوزّع على أيام الشهر زي أي مصروف ثابت.
export function payrollShare(p, brandId) {
  const s = p?.split || {};
  const tot = Object.values(s).reduce((a, v) => a + Math.max(0, +v || 0), 0);
  return tot > 0 ? Math.max(0, +s[brandId] || 0) / tot : 0;
}
// الراتب ممكن يبقى بعملة غير عملة البراند (ريال أو جنيه): perSar = كام وحدة من العملة تساوي ريال واحد (SAR = 1).
// لو سعر العملة مش متسجّل، الراتب ده مابيدخلش (بدل ما يتحسب غلط) والشاشة بتنبّه.
export function payrollConvert(amount, from = 'SAR', to = 'SAR', perSar = {}) {
  if (from === to) return amount;
  const rate = c => c === 'SAR' ? 1 : +perSar?.[c] > 0 ? +perSar[c] : null;
  const a = rate(from), b = rate(to);
  return a && b ? amount / a * b : null;
}
export function payrollExpenses(payroll, brandId, { currency = 'SAR', perSar = {} } = {}) {
  return (payroll || []).filter(p => p && !p.deleted && +p.amount > 0 && /^\d{4}-\d{2}$/.test(p.from || ''))
    .map(p => { const v = payrollConvert(+p.amount * payrollShare(p, brandId), p.currency || 'SAR', currency, perSar);
      return v == null ? null : { amount: r2(v), date: p.from + '-01', category: 'salaries', recurring: 'monthly', until: p.until || null }; })
    .filter(e => e && e.amount > 0);
}
// نصيب كل براند من رواتب شهر معيّن (للعرض)
export function payrollByBrand(payroll, ym) {
  const out = {};
  for (const p of payroll || []) {
    if (!p || p.deleted || !(+p.amount > 0) || !p.from || ym < p.from || (p.until && ym > p.until)) continue;
    for (const b of Object.keys(p.split || {})) { const v = +p.amount * payrollShare(p, b); if (v) out[b] = r2((out[b] || 0) + v); }
  }
  return out;
}
