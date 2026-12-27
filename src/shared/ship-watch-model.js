// نسخة تلقائية من functions/src/ship-watch-model.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// مراقبة ميعاد الشحن (shipDue في الطلب الموحّد): منطق من غير شبكة، مشترك بين السيرفر والشاشة.
// كل منصة بتدي الطلب ميعاد أخير للتسليم لشركة الشحن. لو الشحن اتأكد بعده بيتحسب «متأخر» على الحساب، حتى لو اتأكد بدقيقة.

const H = 36e5;
export const RATE_DAYS = 30, RATE_TARGET = 0.04; // أمازون: التأخير في 30 يوم لازم يبقى أقل من 4%
export const STAGES = ['warn', 'urgent', 'missed'];

// ساعات التنبيه من قواعد المنصة (shipWarn). 0 = المراقبة مقفولة
export const warnHours = (R = {}) => (R.shipWarn === 'off' ? 0 : Number(R.shipWarn) || 12);
export const urgentHours = warn => Math.min(4, warn / 2);

// warn = قرب، urgent = آخر ساعات، missed = فات، null = لسه بدري (أو المنصة مابتديش ميعاد)
export function shipStage(due, now = Date.now(), warn = 12) {
  const left = Date.parse(due || '') - now;
  if (Number.isNaN(left) || !warn) return null;
  return left <= 0 ? 'missed' : left <= urgentHours(warn) * H ? 'urgent' : left <= warn * H ? 'warn' : null;
}
const hours = n => (n < 1 ? 'أقل من ساعة' : n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : n <= 10 ? `${n} ساعات` : n < 48 ? `${n} ساعة` : Math.floor(n / 24) === 2 ? 'يومين' : `${Math.floor(n / 24)} ${Math.floor(n / 24) <= 10 ? 'أيام' : 'يوم'}`);
export const leftText = (due, now = Date.now()) => { const d = Date.parse(due) - now, n = Math.floor(Math.abs(d) / H); return d > 0 ? `فاضل ${hours(n)}` : `فات من ${hours(n)}`; };
export const dueText = due => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Asia/Riyadh', weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(due));

// الطلبات المفتوحة ← حالتها دلوقتي. الشحن المتأكد خارج المراقبة حتى لو المنصة لسه ماحدّثتش حالته.
// prev = { <رقم>: { due, done: [مراحل اتبعتت] } }، ← { entries, lists: { warn, urgent, missed }, fresh: [مراحل دخلها طلب جديد] }
export function shipPlan(prev = {}, orders = [], { now = Date.now(), warn = 12, rows = new Map() } = {}) {
  const entries = {}, lists = { warn: [], urgent: [], missed: [] }, fresh = new Set();
  for (const o of orders) {
    const n = String(o.number), row = rows.get(n);
    if (!o.shipDue || row?.confirmed) continue;
    const was = prev[n], stage = shipStage(o.shipDue, now, warn), done = [...(was?.done || [])];
    // طلب فات ميعاده من زمان وأول مرة نشوفه (أول تشغيل): مفيش حاجة تتلحق، فمن غير تنبيه
    const old = !was && now - Date.parse(o.shipDue) > 72 * H;
    if (stage) {
      if (!old) lists[stage].push({ number: n, due: o.shipDue, city: o.customer?.city || '', tracking: row?.tracking || null, order: o });
      if (!done.includes(stage)) { done.push(stage); if (!old) fresh.add(stage); }
    }
    entries[n] = { due: o.shipDue, done };
  }
  for (const s of STAGES) lists[s].sort((a, b) => a.due.localeCompare(b.due));
  return { entries, lists, fresh: STAGES.filter(s => fresh.has(s)) };
}

// سجل اللي اتشحن: في ميعاده ولا بعده. بيتمسح بعد 60 يوم
export function addShipped(log = [], list = [], now = Date.now()) {
  const by = new Map(log.filter(x => now - Date.parse(x.at) < 60 * 24 * H).map(x => [x.n, x]));
  for (const { number, due, at } of list) if (!by.has(String(number))) by.set(String(number), { n: String(number), due, at, late: Date.parse(at) > Date.parse(due) });
  return [...by.values()].sort((a, b) => a.at.localeCompare(b.at));
}
export function lateStats(log = [], now = Date.now(), days = RATE_DAYS) {
  const l = log.filter(x => now - Date.parse(x.at) < days * 24 * H), late = l.filter(x => x.late).length;
  return { n: l.length, late, rate: l.length ? late / l.length : null };
}

// تقرير أداء البائع من أمازون (accountHealthReport-2020-11-18) ← اللي بنعرضه بس
export function healthOf(report, marketplaceId) {
  const l = report?.performanceMetrics || [], m = l.find(x => x.marketplaceId === marketplaceId) || (l.length === 1 ? l[0] : null), r = m?.lateShipmentRate;
  if (!m) return null;
  return { late: r ? { rate: Number(r.rate) || 0, count: r.lateShipmentCount || 0, orders: r.orderCount || 0, status: r.status || null, target: Number(r.targetValue) || RATE_TARGET, to: r.reportingDateRange?.reportingDateTo || null } : null,
    rating: m.accountHealthRating?.ahrStatus || m.accountHealthRating?.accountHealthRatingStatus || null, score: m.accountHealthRating?.ahrScore ?? null };
}
export const pct = r => `${Math.round(r * 1000) / 10}%`;

// نص التنبيه لكل مرحلة
export function shipNote(stage, list, name) {
  const one = list.length === 1, n = one ? 'طلب' : list.length === 2 ? 'طلبين' : list.length <= 10 ? `${list.length} طلبات` : `${list.length} طلب`;
  const title = { warn: `⏳ ${n} ${name} ميعاد شحنهم قرب`, urgent: `🚨 ${n} ${name} لازم يتأكد شحنهم دلوقتي`, missed: `❌ ${n} ${name} فات ميعاد شحنهم` }[stage];
  const line = x => `#${x.number}${x.city ? ` · ${x.city}` : ''} · ${stage === 'missed' ? 'كان آخره' : 'آخره'} ${dueText(x.due)} بتوقيت السعودية${x.tracking ? ' · البوليصة طالعة والشحن لسه ماتأكدش' : ''}`;
  return { title: one ? title.replace('شحنهم', 'شحنه') : title, body: list.slice(0, 6).map(line).join('\n') + (list.length > 6 ? `\n+${list.length - 6} كمان` : '')
    + (stage === 'missed' ? '\nأكّد شحنهم في أسرع وقت، كل ساعة زيادة بتضر الحساب.' : '') };
}
