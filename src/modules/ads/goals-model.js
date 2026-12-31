// تارجت الشهر والميزانية بالسيناريوهات وقاعدة «لسه مش نهائي» — منطق صافي من غير واجهة عشان يتختبر.
// الإعدادات من «إدارة البراند ← خصائص البراند ← الإعلانات» (brand.modules.ads): monthTarget, targetRoas, budgets, settleDays.

const num = v => { const n = Number(String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
const r2 = v => Math.round((+v || 0) * 100) / 100;
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

// «عادي=2:20000|أداء عالي=3:30000» ← [{name, roas, budget}] مترتبين من العائد الأقل للأعلى
export function parseBudgets(txt) {
  return String(txt || '').split(/[|\n،]/).map(x => x.trim()).filter(Boolean).map(x => {
    const [name, rest = ''] = x.includes('=') ? x.split('=') : ['', x];
    const [roas, budget] = rest.split(':').map(num);
    return budget ? { name: name.trim() || `ميزانية ${budget}`, roas: roas || 0, budget } : null;
  }).filter(Boolean).sort((a, b) => a.roas - b.roas);
}

// التارجت بيتغيّر كل شهر: «80000» رقم واحد لكل الشهور، أو «2026-12=80000|2027-01=95000».
// الشهر اللي مش مكتوب بياخد آخر شهر قبله، ولو مفيش قبله ياخد الرقم من غير شهر (لو موجود).
export function targetFor(txt, ym) {
  let base = null, best = null;
  for (const x of String(txt ?? '').split(/[|\n،;]/).map(v => v.trim()).filter(Boolean)) {
    const m = x.match(/^(\d{4})-(\d{1,2})\s*[=:]\s*(.+)$/);
    if (!m) { base = num(x) ?? base; continue; }
    const k = `${m[1]}-${m[2].padStart(2, '0')}`, v = num(m[3]);
    if (v && k <= ym && (!best || k > best.k)) best = { k, v };
  }
  return best ? best.v : base;
}

export function goalsCfg(ads = {}, ym = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 7)) {
  const settle = ads.settleDays === '' || ads.settleDays == null ? 2 : Math.max(0, Math.min(7, Math.round(Number(ads.settleDays) || 0)));
  return { target: targetFor(ads.monthTarget, ym), troas: num(ads.targetRoas), scen: parseBudgets(ads.budgets), settle };
}

// آخر يوم «ثابت»: النهارده − أيام الثبات. أي يوم بعده لسه مش نهائي.
export const settledTo = (today, settle) => addDays(today, -settle);

// العائد على الأيام الثابتة بس جوه الفترة
export function settledRoas(byDay = {}, salesByDay = {}, from, to, cut) {
  let spend = 0, rev = 0, n = 0, un = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (d > cut) { un++; continue; }
    spend += byDay[d]?.spend || 0; rev += salesByDay[d]?.revenue || 0; n++;
  }
  return { spend: r2(spend), revenue: r2(rev), days: n, roas: spend ? r2(rev / spend) : null, unsettled: un };
}

// خطة الشهر: r = رد adsDashboard من أول الشهر لحد النهارده
export function monthPlan(r, cfg, today) {
  const ym = today.slice(0, 7), first = ym + '-01';
  const dim = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
  const day = +today.slice(8, 10);
  const days = [];
  let spend = 0, sales = 0;
  for (let i = 1; i <= dim; i++) {
    const d = `${ym}-${String(i).padStart(2, '0')}`;
    const s = d <= today ? (r.byDay?.[d]?.spend || 0) : null, v = d <= today ? (r.salesByDay?.[d]?.revenue || 0) : null;
    if (s != null) { spend += s; sales += v; }
    days.push({ date: d, spend: s, revenue: v, cumSpend: s != null ? r2(spend) : null });
  }
  const cut = settledTo(today, cfg.settle);
  const st = settledRoas(r.byDay, r.salesByDay, first, today, cut);
  // السيناريو المعتمد: أعلى سيناريو العائد الثابت وصله (ولو ماوصلش لأي واحد = الأقل)
  let active = null;
  for (const s of cfg.scen) if (st.roas != null && st.roas >= s.roas) active = s;
  active ||= cfg.scen[0] || null;
  const daysLeft = dim - day + 1;
  const budget = active ? {
    ...active, spent: r2(spend), left: r2(active.budget - spend),
    perDay: r2(Math.max(0, active.budget - spend + (r.byDay?.[today]?.spend || 0)) / daysLeft),
    today: r2(r.byDay?.[today]?.spend || 0),
    plan: days.map((x, i) => ({ date: x.date, plan: r2((active.budget * (i + 1)) / dim), cum: x.cumSpend })),
    over: spend > active.budget,
  } : null;
  // التارجت: المتوقع لحد النهارده بنسبة الأيام اللي عدّت
  const target = cfg.target ? (() => {
    const expected = r2((cfg.target * day) / dim), pct = Math.round((sales / cfg.target) * 100);
    const status = sales >= cfg.target ? 'done' : sales >= expected * 0.95 ? 'on' : 'behind';
    return { goal: cfg.target, sales: r2(sales), pct, expected, status, need: r2(Math.max(0, cfg.target - sales) / Math.max(1, dim - day)) };
  })() : null;
  const roas = cfg.troas ? { goal: cfg.troas, value: st.roas, status: st.roas == null ? null : st.roas >= cfg.troas ? 'on' : 'behind' } : null;
  return { month: ym, dim, day, cut, settled: st, target, roas, budget, scen: cfg.scen, active };
}

// ملخص السنة: ردود adsDashboard (فترة أو أكتر) ← صف لكل شهر
export function yearRows(parts = []) {
  const m = {};
  for (const r of parts) {
    for (const [d, x] of Object.entries(r.byDay || {})) { const k = d.slice(0, 7); (m[k] ||= { month: k, spend: 0, revenue: 0, orders: 0 }).spend += x.spend || 0; }
    for (const [d, x] of Object.entries(r.salesByDay || {})) { const k = d.slice(0, 7); const M = (m[k] ||= { month: k, spend: 0, revenue: 0, orders: 0 }); M.revenue += x.revenue || 0; M.orders += x.orders || 0; }
  }
  return Object.values(m).map(x => ({ ...x, spend: r2(x.spend), revenue: r2(x.revenue), roas: x.spend ? r2(x.revenue / x.spend) : null })).sort((a, b) => a.month < b.month ? -1 : 1);
}
