// نسخة تلقائية من functions/src/daily-model.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// يومية المبيعات: إجمالي يوم لكل فرع ومصدر (الفرع نفسه أو تطبيق توصيل) بيتكتب بالإيد، لأي براند مبيعاته مش جاية من ربط مباشر.
// البيانات: brands/<b>/m/daysales/days/<YYYY-MM-DD>_<الفرع>_<المصدر> { date, branch, source, orders, total (شامل الضريبة), deleted }
//           brands/<b>/m/daysales/config/main { branches: [{ id, name, off }] }
// نسبة الضريبة (modules.daysales.taxPct) ونسبة تكلفة الأكل (modules.accounting.dailyCostPct) إعدادات في مستند البراند.
// الأصل هنا والنسخة في src/shared (شوف sync-shared.mjs).
export const BRANCH = 'branch';
export const DAILY_APPS = ['jahez', 'hungerstation', 'ninja', 'chefz'];
export const SOURCES = [BRANCH, ...DAILY_APPS];
export const MAIN = { id: 'main', name: 'الفرع الرئيسي' };
export const TAX_PCT = 15;
const r2 = v => Math.round((+v || 0) * 100) / 100;

// رقم مكتوب بالإيد (عربي أو إنجليزي). فاضي = null، ومش مفهوم أو سالب = NaN
export function amount(v) {
  const s = String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
  return s === '' ? null : /^\d+(\.\d+)?$/.test(s) ? +s : NaN;
}
export const pct = (v, def) => { const n = amount(v); return n == null || isNaN(n) || n > 100 ? def : n; };
export const entryId = (date, branch, source) => `${date}_${branch}_${source}`;
export const branchesOf = cfg => cfg?.branches?.length ? cfg.branches : [MAIN];
export const isDay = d => /^\d{4}-\d\d-\d\d$/.test(String(d || '')) && !isNaN(Date.parse(d));
// القناة متوصلة وطلباتها بتيجي لوحدها، فمبيعاتها ماتتكتبش بالإيد
export const isLive = (brand, source) => (brand?.channels || []).some(c => c.type === source && c.status === 'live');

// خانة واحدة ← { orders, total } أو null لو فاضية. بيرمي سبب بالعربي
export function cleanEntry({ orders, total }) {
  const o = amount(orders), t = amount(total);
  if (Number.isNaN(o) || Number.isNaN(t) || (o != null && !Number.isInteger(o))) throw new Error('اكتب أرقام بس.');
  if (!o && !t) return null;
  if (!t) throw new Error('اكتب إجمالي المبيعات جنب عدد الطلبات.');
  return { orders: o || 0, total: r2(t) };
}

// أيام الشهر من الأحدث: [{ date, orders, total, by: { <المصدر>: { orders, total } } }]
export function daysOf(entries, branch = null) {
  const out = {};
  for (const e of entries) {
    if (e.deleted || !e.date || (branch && e.branch !== branch)) continue;
    const d = out[e.date] ||= { date: e.date, orders: 0, total: 0, by: {} }, s = d.by[e.source] ||= { orders: 0, total: 0 };
    for (const x of [d, s]) { x.orders += +e.orders || 0; x.total = r2(x.total + (+e.total || 0)); }
  }
  return Object.values(out).sort((a, b) => b.date.localeCompare(a.date));
}
