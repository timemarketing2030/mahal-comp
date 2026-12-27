// تجميع أيام المتجر (store-reports.js) لفترة: صافي من غير أي مكتبة سيرفر.
const PLATS = ['meta', 'google', 'snap', 'tiktok'];
export const n = v => Math.round((+v || 0) * 100) / 100;
export const emptyPlats = () => Object.fromEntries(PLATS.map(p => [p, { visits: 0, orders: 0, sales: 0 }]));

export function aggregateStore(days = {}, from, to) {
  const t = { visits: 0, addToCart: 0, cartViews: 0, checkouts: 0, orders: 0 }, L = { sources: {}, cities: {}, pays: {} }, plats = emptyPlats(), src = new Set(), byDay = {}; let count = 0, noCart = false;
  for (const [d, x] of Object.entries(days)) {
    if (d < from || d > to) continue;
    count++; src.add(x.src); byDay[d] = { visits: x.visits || 0, orders: x.orders || 0 }; if (x.cartViews == null) noCart = true;
    for (const k of Object.keys(t)) t[k] += +x[k] || 0;
    for (const p of PLATS) for (const k of ['visits', 'orders', 'sales']) plats[p][k] = n(plats[p][k] + (+x.plats?.[p]?.[k] || 0));
    for (const k of Object.keys(L)) for (const r of x[k] || []) { const o = (L[k][r.name] ||= { name: r.name }); for (const m of ['visits', 'orders', 'sales']) if (r[m] != null) o[m] = n((o[m] || 0) + r[m]); }
  }
  if (!count) return null;
  const top = (o, k) => Object.values(o).sort((a, b) => (b[k] || 0) - (a[k] || 0) || (b.sales || 0) - (a.sales || 0)).slice(0, 8), rate = v => t.visits ? n(v / t.visits * 100) : null;
  return { days: count, src: [...src], ...t, cartViews: noCart ? null : t.cartViews, rates: { addToCart: rate(t.addToCart), checkouts: rate(t.checkouts), orders: rate(t.orders) }, byDay,
    sources: top(L.sources, 'visits'), cities: top(L.cities, 'sales'), pays: top(L.pays, 'sales'), plats: PLATS.map(p => ({ platform: p, ...plats[p] })).filter(p => p.visits || p.orders) };
}
