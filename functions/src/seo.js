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
