// فلاتر جدول الطلبات وأرقامه (من غير واجهة، عشان تتختبر): orders.js بيرسم اللي هنا.
import { payOf } from './order-info.js';
import { isMirror } from './mirror.js';

const DAY = 864e5;
// يوم وساعة الرياض، زي باقي أرقام المنصة
const ry = t => new Date((typeof t === 'number' ? t : Date.parse(t)) + 3 * 36e5);
export const dayOf = iso => { const d = iso ? ry(iso) : null; return d && !isNaN(d) ? d.toISOString().slice(0, 10) : ''; };
const shift = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

export const PERIODS = [['', 'كل المدة'], ['today', 'النهارده'], ['yesterday', 'امبارح'], ['week', 'آخر 7 أيام'], ['month', 'الشهر ده'], ['last', 'الشهر اللي فات'], ['custom', '📅 من يوم ليوم']];
export function periodRange(f, today = dayOf(Date.now())) {
  const m0 = today.slice(0, 8) + '01', prevEnd = shift(m0, -1);
  switch (f.period) {
    case 'today': return [today, today];
    case 'yesterday': return [shift(today, -1), shift(today, -1)];
    case 'week': return [shift(today, -6), today];
    case 'month': return [m0, today];
    case 'last': return [prevEnd.slice(0, 8) + '01', prevEnd];
    // اللي كتب اليومين بالعكس يتفهم برضو
    case 'custom': return f.from && f.to && f.from > f.to ? [f.to, f.from] : [f.from || '', f.to || ''];
    default: return ['', ''];
  }
}

// نفس قاعدة «نظرة عامة» في المنصات: الملغي والمسترد والفاشل مش مبيعات، و«محتاج شغل» = لسه ماتشحنش
export const isSale = o => !['cancelled', 'refunded', 'failed'].includes(o.status);
export const TODO = ['new', 'on_hold', 'preparing'];

// بيجهّز الطلبات مرة واحدة: يوم الرياض، نص البحث، والقيم اللي بيتفلتر بيها
const norm = v => String(v ?? '').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
export function prepare(orders, skip) {
  const bought = {}; // العميل المتكرر: طلبين محسوبين أو أكتر في الطلبات المعروضة
  const list = orders.map(o => {
    const mirror = isMirror(o, skip), who = o.customer?.phoneHash || '';
    if (who && !mirror && isSale(o)) bought[who] = (bought[who] || 0) + 1;
    return { o, mirror, who, day: dayOf(o.createdAt), channel: o.channel || '', status: o.status || '', pay: payOf(o) || '', city: String(o.customer?.city || '').trim(), ship: o.shipping?.provider || '',
      text: norm([o.number, o.customer?.name, o.customer?.city, ...(o.items || []).flatMap(i => [i.name, i.our, i.sku])].filter(Boolean).join(' ')) };
  });
  for (const x of list) x.times = bought[x.who] || 0;
  return list;
}

export const EMPTY = { channel: '', status: '', period: '', from: '', to: '', pay: '', city: '', ship: '', again: false, q: '', sort: 'new' };
const KEYS = ['channel', 'pay', 'city', 'ship'];
// except: فلتر مايتطبقش (عشان عدّاد كل اختيار يبان مع باقي الفلاتر)
export function filterOrders(list, f, { except = '', today } = {}) {
  const [a, b] = except === 'period' ? ['', ''] : periodRange(f, today), q = norm(f.q).replace(/^#/, '');
  return list.filter(x => KEYS.every(k => k === except || !f[k] || x[k] === f[k])
    && (except === 'status' || !f.status || (f.status === 'todo' ? TODO.includes(x.status) : x.status === f.status))
    && (!a || x.day >= a) && (!b || (x.day && x.day <= b)) && (!f.again || x.times > 1) && (!q || x.text.includes(q)));
}
export function sortOrders(list, sort) {
  const at = x => String(x.o.createdAt || ''), tot = x => +x.o.total || 0;
  const by = { new: (x, y) => at(y).localeCompare(at(x)), old: (x, y) => at(x).localeCompare(at(y)), high: (x, y) => tot(y) - tot(x), low: (x, y) => tot(x) - tot(y) };
  return [...list].sort(by[sort] || by.new);
}

// اختيارات فلتر وعدد طلبات كل اختيار (الأكتر الأول). طلب «نسخة» بيظهر اختياره من غير ما يتعدّ
export function options(list, key) {
  const n = {};
  for (const x of list) if (x[key]) n[x[key]] = (n[x[key]] || 0) + (x.mirror ? 0 : 1);
  return Object.entries(n).sort((a, b) => b[1] - a[1]);
}

// الأرقام اللي فوق الجدول. المبيعات بالعملة عشان عملتين مايتجمعوش على بعض
export function summary(list) {
  const real = list.filter(x => !x.mirror), sold = real.filter(x => isSale(x.o)), sales = {}, count = {};
  for (const { o } of sold) { const c = o.currency || ''; sales[c] = Math.round(((sales[c] || 0) + (+o.total || 0)) * 100) / 100; count[c] = (count[c] || 0) + 1; }
  return { count: real.length, copies: list.length - real.length, sold: sold.length, todo: real.filter(x => TODO.includes(x.status)).length,
    sales: Object.entries(sales), avg: Object.entries(sales).map(([c, v]) => [c, v / count[c]]) };
}
export const activeCount = f => ['channel', 'status', 'period', 'pay', 'city', 'ship', 'again', 'q'].filter(k => f[k]).length;

// أنهي خطوة وصلها الطلب (1 جديد، 2 بيتجهز، 3 اتشحن، 4 اتسلّم)، وصفر = مالوش خط سير (ملغي أو مستني الدفع…)
export const stepOf = s => ({ new: 1, preparing: 2, shipped: 3, delivered: 4, completed: 4 })[s] || 0;
export const nOrders = n => n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n >= 3 && n <= 10 ? `${n} طلبات` : `${n} طلب`;
// «النهارده 2:15 م» / «امبارح 9:00 ص» / «16 سبتمبر»
export function whenOf(iso, today = dayOf(Date.now())) {
  const day = dayOf(iso); if (!day) return ['', ''];
  const fmt = o => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { ...o, timeZone: 'Asia/Riyadh' }).format(new Date(iso));
  const time = fmt({ hour: 'numeric', minute: '2-digit' });
  if (day === today) return ['النهارده', time];
  if (day === shift(today, -1)) return ['امبارح', time];
  return [fmt(day.slice(0, 4) === today.slice(0, 4) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }), time];
}
