// بيانات «بحث جوجل» لكل براند من Google Search Console.
// المنصة بتقرا بحساب السيرفر: إيميله بيتضاف «محدود» (قراية بس) على خاصية البراند في سيرش كونسول،
// ورابط الخاصية إعداد في البراند (modules.seo.gscSite). مفيش مفاتيح ولا أسرار.
export const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const API = 'https://searchconsole.googleapis.com/webmasters/v3/sites/';

// «ajdad2030.com» أو «sc-domain:…» أو «https://…/» ← الشكل اللي سيرش كونسول بيعرفه
export function siteOf(v) {
  let s = String(v || '').trim();
  if (!s) return '';
  if (/^sc-domain:/i.test(s)) return 'sc-domain:' + s.slice(10).trim().toLowerCase().replace(/^www\./, '').replace(/\/+$/, '');
  if (/^https?:\/\//i.test(s)) {
    try { const u = new URL(s); return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.endsWith('/') ? u.pathname : u.pathname + '/'}`; } catch { return ''; }
  }
  s = s.toLowerCase().replace(/\/.*$/, '').replace(/^www\./, '');
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s) ? 'sc-domain:' + s : '';
}

const day = (d, n = 0) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
// بيانات جوجل بتتأخر يومين تلاتة، فالفترة بتخلص قبل النهارده بـ 3 أيام، والمقارنة بنفس الطول اللي قبلها
export function periods(days, today) {
  const n = [7, 28, 90].includes(+days) ? +days : 28;
  const to = day(today, -3), from = day(to, -(n - 1));
  return { days: n, from, to, pFrom: day(from, -n), pTo: day(from, -1) };
}

const r1 = v => Math.round((+v || 0) * 10) / 10;
export function shape(row = {}) {
  return { clicks: +row.clicks || 0, impressions: +row.impressions || 0, ctr: r1((+row.ctr || 0) * 100), position: r1(row.position) };
}
export const rowsOf = (res, n = 25) => (res?.rows || []).slice(0, n).map(r => ({ key: r.keys?.[0] ?? '', ...shape(r) }));

export async function gscQuery(token, site, body, fetchFn = fetch) {
  const r = await fetchFn(API + encodeURIComponent(site) + '/searchAnalytics/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataState: 'all', ...body }), signal: AbortSignal.timeout(25000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || 'سيرش كونسول رد ' + r.status); e.status = r.status; throw e; }
  return j;
}

// رسالة مفهومة لما الربط مش شغال (أغلب الأسباب: الإيميل مش مضاف، أو الـ API مش متفعّل، أو الرابط غلط)
export function errorText(e, site, email) {
  const m = String(e?.message || '');
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(m)) return 'Search Console API مش متفعّل في مشروع المنصة على جوجل كلاود.';
  if (e?.status === 403) return `المنصة مش شايفة ${site}. ضيف ${email} مستخدم «محدود» على الخاصية دي في سيرش كونسول (الإعدادات ← المستخدمون والأذونات)، واتأكد إن الرابط مكتوب زي ما هو في سيرش كونسول.`;
  if (e?.status === 404) return `الخاصية ${site} مش موجودة في سيرش كونسول. اكتبها زي ما هي هناك (زي sc-domain:example.com أو https://example.com/).`;
  return 'سيرش كونسول: ' + m;
}

export async function seoReport({ site, days, token, today, fetchFn = fetch }) {
  const p = periods(days, today);
  const q = body => gscQuery(token, site, body, fetchFn);
  const cur = { startDate: p.from, endDate: p.to }, prev = { startDate: p.pFrom, endDate: p.pTo };
  const [tot, ptot, byDate, queries, pages, devices, countries] = await Promise.all([
    q(cur), q(prev),
    q({ ...cur, dimensions: ['date'], rowLimit: 200 }),
    q({ ...cur, dimensions: ['query'], rowLimit: 25 }),
    q({ ...cur, dimensions: ['page'], rowLimit: 25 }),
    q({ ...cur, dimensions: ['device'], rowLimit: 5 }),
    q({ ...cur, dimensions: ['country'], rowLimit: 8 }),
  ]);
  return {
    site, ...p,
    totals: shape(tot.rows?.[0]), prev: shape(ptot.rows?.[0]),
    byDate: rowsOf(byDate, 200).map(({ key, ...x }) => ({ date: key, ...x })).sort((a, b) => a.date < b.date ? -1 : 1),
    queries: rowsOf(queries), pages: rowsOf(pages), devices: rowsOf(devices, 5), countries: rowsOf(countries, 8),
  };
}

// ─────────── Google Analytics 4 ───────────
// نفس الفكرة: إيميل المنصة بيتضاف «قارئ» (Viewer) على خاصية GA4، ورقم الخاصية إعداد في البراند (modules.seo.gaProperty)
export const GA_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const GA_API = 'https://analyticsdata.googleapis.com/v1beta/';

// «123456789» أو «properties/123456789» أو لينك فيه p123456789 ← properties/123456789
export function gaPropertyOf(v) {
  const s = String(v || '').trim();
  const m = s.match(/^(?:properties\/)?(\d{5,15})$/) || s.match(/[/?&#]p(\d{5,15})(?:\b|\/)/);
  return m ? 'properties/' + m[1] : '';
}

export async function gaRun(token, property, body, fetchFn = fetch) {
  const r = await fetchFn(GA_API + property + ':runReport', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || 'جوجل أناليتكس رد ' + r.status); e.status = r.status; throw e; }
  return j;
}

export function gaErrorText(e, property, email) {
  const m = String(e?.message || '');
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(m)) return 'Google Analytics Data API مش متفعّل في مشروع المنصة على جوجل كلاود.';
  if (e?.status === 403) return `المنصة مش شايفة ${property}. ضيف ${email} «قارئ» (Viewer) على الخاصية دي في أناليتكس (الإدارة ← إدارة الوصول إلى الموقع).`;
  if (e?.status === 404 || e?.status === 400) return `رقم الخاصية ${property} غلط. خده من أناليتكس: الإدارة ← تفاصيل الخاصية (رقم بس، زي 123456789).`;
  return 'أناليتكس: ' + m;
}

const num = v => +v || 0;
// صفوف GA ← [{key, …metrics}] بنفس ترتيب المقاييس
export function gaRows(res, names) {
  return (res?.rows || []).map(r => ({ key: r.dimensionValues?.[0]?.value ?? '', ...Object.fromEntries(names.map((n, i) => [n, num(r.metricValues?.[i]?.value)])) }));
}
const GA_M = ['sessions', 'totalUsers', 'keyEvents', 'purchaseRevenue'];
export async function gaReport({ property, days, token, today, fetchFn = fetch }) {
  const p = periods(days, today);
  // أناليتكس مابيتأخرش زي سيرش كونسول: الفترة لحد امبارح
  const to = day(today, -1), from = day(to, -(p.days - 1)), pTo = day(from, -1), pFrom = day(pTo, -(p.days - 1));
  const q = body => gaRun(token, property, body, fetchFn);
  const metrics = GA_M.map(name => ({ name }));
  const organic = { filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { value: 'Organic Search' } } };
  const [ch, pch, pages] = await Promise.all([
    q({ dateRanges: [{ startDate: from, endDate: to }], dimensions: [{ name: 'sessionDefaultChannelGroup' }], metrics, limit: 20 }),
    q({ dateRanges: [{ startDate: pFrom, endDate: pTo }], dimensions: [{ name: 'sessionDefaultChannelGroup' }], metrics, limit: 20 }),
    q({ dateRanges: [{ startDate: from, endDate: to }], dimensions: [{ name: 'landingPage' }], metrics, dimensionFilter: organic,
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 20 }),
  ]);
  const channels = gaRows(ch, GA_M).sort((a, b) => b.sessions - a.sessions), prevCh = gaRows(pch, GA_M);
  const sum = rows => Object.fromEntries(GA_M.map(m => [m, rows.reduce((t, r) => t + r[m], 0)]));
  const org = rows => rows.find(r => r.key === 'Organic Search') || Object.fromEntries(GA_M.map(m => [m, 0]));
  return { property, from, to, total: sum(channels), prevTotal: sum(prevCh), organic: org(channels), prevOrganic: org(prevCh), channels, pages: gaRows(pages, GA_M) };
}
