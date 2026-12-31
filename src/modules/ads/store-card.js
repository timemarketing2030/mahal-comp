// «من الزيارة للشراء» في داشبورد الإعلانات: زيارات المتجر وخطوات الشراء والمصادر والمدن (functions: store-reports.js).
import { h } from '../../core/ui.js';

const PLAT = { meta: '📘 ميتا', snap: '👻 سناب', tiktok: '🎬 تيك توك', google: '🔍 جوجل' };
const n0 = v => new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 0 }).format(v || 0);
const pc = v => (v == null ? '—' : `${Math.round(v * 100) / 100}%`);
const SRC = { store: 'تقارير المتجر', ga: 'أناليتكس' };
const srcName = v => ({ direct: 'مباشر', google: 'جوجل', '(not set)': 'غير محدد' }[v] || v);

export function storeCard(r, { m, delta, ask = true, admin = false, spanDays = 0 }) {
  const s = r.store, p = r.prevStore;
  if (!s) return ask ? h('div', { class: 'card ads-store' }, h('h4', {}, '🛒 من الزيارة للشراء'),
    h('p', { class: 'muted small' }, 'لسه مفيش أرقام زيارات للفترة دي. ', admin ? 'اربط «تقارير المتجر» من إدارة البراند ← المتجر والدفع والشحن، أو أناليتكس من إدارة البراند ← جوجل والمقالات.' : 'مدير النظام بيربطها من الإدارة.')) : null;
  // المقارنة ليها معنى بس لو الفترة اللي قبلها متسحبة بنفس عدد الأيام ومن نفس المصدر
  const cmp = p && p.days === s.days && p.src.join() === s.src.join() ? p : null;
  const steps = [['زيارات', s.visits, cmp?.visits, null], ['ضافوا للسلة', s.addToCart, cmp?.addToCart, s.rates.addToCart], s.cartViews == null ? null : ['فتحوا السلة', s.cartViews, cmp?.cartViews, s.visits ? s.cartViews / s.visits * 100 : null],
    ['بدأوا الدفع', s.checkouts, cmp?.checkouts, s.rates.checkouts], ['اشتروا', s.orders, cmp?.orders, s.rates.orders]].filter(Boolean);
  const table = (heads, rows) => h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(c => h('tr', {}, c.map(x => h('td', {}, x)))))));
  const more = (title, body) => h('details', {}, h('summary', {}, title), body);
  return h('div', { class: 'card ads-store' }, h('h4', {}, '🛒 من الزيارة للشراء'),
    h('div', { class: 'funnel' }, steps.map(([l, v, pv, rate]) => h('div', { class: 'funnel-row' }, h('span', {}, l), h('i', {}, h('b', { style: `width:${s.visits ? Math.max(1.5, Math.min(100, v / s.visits * 100)) : 0}%` })),
      h('strong', {}, n0(v), delta(v, pv)), h('small', { class: 'muted' }, rate == null ? '' : pc(rate))))),
    s.sources.length ? [h('h4', {}, 'الزيارات والمبيعات حسب المصدر'), table(['المصدر', 'زيارات', 'طلبات', 'نسبة الشراء', 'مبيعات'], s.sources.map(x => [srcName(x.name), n0(x.visits), n0(x.orders), x.visits ? pc(x.orders / x.visits * 100) : '—', m(x.sales || 0)]))] : null,
    s.plats.length ? [h('h4', {}, 'اللي جه من الإعلانات فعلًا'), table(['المنصة', 'زيارات', 'طلبات', 'مبيعات'], s.plats.map(x => [PLAT[x.platform], n0(x.visits), n0(x.orders), m(x.sales)])),
      h('p', { class: 'muted small' }, s.src.includes('ga') ? 'زيارات عليها علامة إعلان مدفوع في أناليتكس.' : 'زيارات عليها اسم حملة في رابطها، زي ما المتجر سجّلها.')] : null,
    s.cities.length ? more('🏙 المبيعات حسب المدينة', table(['المدينة', 'مبيعات'], s.cities.map(x => [x.name, m(x.sales || 0)]))) : null,
    s.pays.length ? more('💳 المبيعات حسب طريقة الدفع', table(['الطريقة', 'طلبات', 'مبيعات'], s.pays.map(x => [x.name, n0(x.orders), m(x.sales || 0)]))) : null,
    h('p', { class: 'muted small' }, `المصدر: ${s.src.map(x => SRC[x] || x).join(' + ')}.`, spanDays > s.days ? ` متسحب ${s.days} يوم من ${spanDays} في الفترة دي.` : '', ' الأرقام دي بتتأخر شوية عن الطلبات الحية، فممكن تفرق عن عدد الطلبات فوق.'));
}
