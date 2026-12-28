// داش السيو: الحسابات اللي فوق أرقام سيرش كونسول وأناليتكس (من غير أي قراية من الداتابيز هنا، عشان تتجرب ببيانات وهمية):
// الفرص (كلمات قريبة، نقر ضعيف، صفحات بتقع، صفحات بتنافس بعض)، حالة كل منتج في جوجل، زيارات أدوات الذكاء الاصطناعي، وفحص الفهرسة.
import { normAr, RULES_DEFAULT } from './checks.js';
import { gscQuery, gaRun, gaRows, periods, shape } from './seo.js';

const r1 = v => Math.round((+v || 0) * 10) / 10;
const dayOf = (d, n = 0) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const squash = s => normAr(s).toLowerCase().replace(/[\s\-_.]+/g, '');

// ─────────── اسم البراند في كلمات البحث ───────────
// الكلمات اللي فيها اسم البراند معناها إن العميل عارفنا أصلًا؛ شغل السيو بيتقاس على الباقي.
// الإعداد modules.seo.brandTerms (بفاصلة)، ولو فاضي: اسم البراند + اسم الدومين.
export function brandTerms(brand, site = '') {
  const set = String(brand?.modules?.seo?.brandTerms || '').split(/[,،\n|]/).map(x => x.trim()).filter(Boolean);
  if (set.length) return set;
  const host = String(site).replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].split('.')[0];
  return [brand?.name, host, host.replace(/\d+$/, '')].map(x => String(x || '').trim()).filter(x => x.length >= 3);
}
export const isBrandQuery = (q, terms) => { const s = squash(q); return (terms || []).some(t => { const k = squash(t); return k.length >= 3 && s.includes(k); }); };

// ─────────── الصفحات ───────────
// نفس الصفحة بتطلع بكذا شكل (/ar و/en، الرابط متشفّر أو لأ، # في الآخر)؛ المفتاح واحد ليهم كلهم
export function pageKey(u) {
  let p = String(u || '');
  try { p = new URL(p).pathname; } catch { p = p.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0]; }
  try { p = decodeURIComponent(p); } catch { /* رابط متكسّر: زي ما هو */ }
  p = p.replace(/^\/(ar|en)(?=\/|$)/i, '').replace(/\/+$/, '').toLowerCase();
  const m = p.match(/\/([pc]\d{5,})$/); // سلة: رقم المنتج أو القسم بيفضل ثابت حتى لو الاسم اتغير
  return m ? m[1] : p || '/';
}

// تجميع صفوف بنفس المفتاح: النقرات والظهور بيتجمعوا، والترتيب متوسط موزون بالظهور
export function merge(rows, keyFn) {
  const by = new Map();
  for (const r of rows) {
    const k = keyFn(r), x = by.get(k) || { clicks: 0, impressions: 0, posSum: 0, top: null };
    const c = +r.clicks || 0, i = +r.impressions || 0;
    x.clicks += c; x.impressions += i; x.posSum += (+r.position || 0) * i;
    if (!x.top || i > x.top.i) x.top = { i, row: r };
    by.set(k, x);
  }
  return new Map([...by].map(([k, x]) => [k, { clicks: x.clicks, impressions: x.impressions, ctr: x.impressions ? r1((x.clicks / x.impressions) * 100) : 0, position: x.impressions ? r1(x.posSum / x.impressions) : 0, top: x.top.row }]));
}

// نسبة النقر المتوقعة حسب الترتيب (متوسطات عامة تقريبية، للمقارنة وترتيب الأولويات بس)
const CTR = [27, 15, 10, 7, 5, 4, 3, 2.5, 2.2, 2];
export const expectedCtr = pos => { const p = Math.max(1, +pos || 1); return p > 20 ? 0.3 : p > 10 ? 1 : CTR[Math.min(9, Math.round(p) - 1)]; };

const clean = ({ top, ...x }) => x;

// ─────────── السحب ───────────
export async function searchRows({ site, days, token, today, fetchFn = fetch }) {
  const p = periods(days, today);
  const q = body => gscQuery(token, site, body, fetchFn).then(r => (r.rows || []).map(x => ({ keys: x.keys, clicks: +x.clicks || 0, impressions: +x.impressions || 0, position: +x.position || 0 })));
  const cur = { startDate: p.from, endDate: p.to }, prev = { startDate: p.pFrom, endDate: p.pTo };
  const [queries, pQueries, pages, pPages, pairs] = await Promise.all([
    q({ ...cur, dimensions: ['query'], rowLimit: 5000 }), q({ ...prev, dimensions: ['query'], rowLimit: 5000 }),
    q({ ...cur, dimensions: ['page'], rowLimit: 5000 }), q({ ...prev, dimensions: ['page'], rowLimit: 5000 }),
    q({ ...cur, dimensions: ['query', 'page'], rowLimit: 10000 }),
  ]);
  return { ...p, queries, pQueries, pages, pPages, pairs };
}

// ─────────── الفرص ───────────
export function opportunities(d, terms, n = 15) {
  const minImp = d.days <= 7 ? 15 : d.days <= 28 ? 40 : 100; // أقل ظهور عشان الرقم يبقى ليه معنى
  const Q = merge(d.queries, r => r.keys[0]), PQ = merge(d.pQueries, r => r.keys[0]);
  const P = merge(d.pages, r => pageKey(r.keys[0])), PP = merge(d.pPages, r => pageKey(r.keys[0]));
  const byQuery = new Map();
  for (const r of d.pairs) { const k = r.keys[0]; if (!byQuery.has(k)) byQuery.set(k, []); byQuery.get(k).push({ ...r, keys: [r.keys[1]] }); }
  const pagesOf = k => [...merge(byQuery.get(k) || [], r => pageKey(r.keys[0]))].map(([key, v]) => ({ key, url: v.top.keys[0], ...clean(v) })).sort((a, b) => b.impressions - a.impressions);
  const gain = (v, pos) => Math.max(0, Math.round(v.impressions * (expectedCtr(pos) - v.ctr) / 100));

  const lowCtr = [], near = [], rising = [], split = { brand: { clicks: 0, impressions: 0 }, other: { clicks: 0, impressions: 0 }, pBrand: { clicks: 0, impressions: 0 }, pOther: { clicks: 0, impressions: 0 } };
  const add = (t, v) => { t.clicks += v.clicks; t.impressions += v.impressions; };
  for (const [k, v] of PQ) add(isBrandQuery(k, terms) ? split.pBrand : split.pOther, v);
  for (const [k, v] of Q) {
    const br = isBrandQuery(k, terms); add(br ? split.brand : split.other, v);
    if (br) continue;
    const prev = PQ.get(k), row = { key: k, ...clean(v) };
    if (v.impressions >= minImp) {
      if (v.position <= 10 && v.ctr < expectedCtr(v.position) / 2) lowCtr.push({ ...row, expected: expectedCtr(v.position), gain: gain(v, v.position) });
      else if (v.position > 3 && v.position <= 20) near.push({ ...row, gain: gain(v, 3) });
    }
    if (v.clicks >= 3 && v.clicks >= (prev?.clicks || 0) * 1.5) rising.push({ ...row, prevClicks: prev?.clicks || 0 });
  }
  const falling = [];
  for (const [k, pv] of PP) {
    const v = P.get(k) || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
    if (pv.clicks < 5 || v.clicks > pv.clicks * 0.7) continue;
    const why = !v.impressions ? 'gone' : v.position - pv.position >= 1.5 ? 'rank' : v.impressions < pv.impressions * 0.7 ? 'demand' : 'ctr';
    falling.push({ key: k, url: (v.top || pv.top).keys[0], ...clean(v), prevClicks: pv.clicks, prevImpressions: pv.impressions, prevPosition: pv.position, lost: pv.clicks - v.clicks, why });
  }
  const cannibal = [];
  for (const [k, v] of Q) {
    if (v.impressions < minImp || isBrandQuery(k, terms)) continue;
    const all = pagesOf(k), tot = all.reduce((s, x) => s + x.impressions, 0), pg = all.filter(x => x.impressions >= tot * 0.2);
    if (pg.length >= 2) cannibal.push({ key: k, ...clean(v), pages: pg.slice(0, 4) });
  }
  const top = (list, by) => list.sort((a, b) => b[by] - a[by]).slice(0, n);
  const withPage = list => list.map(x => { const p = pagesOf(x.key)[0]; return p ? { ...x, page: p.url } : x; });
  return {
    split, counts: { lowCtr: lowCtr.length, near: near.length, falling: falling.length, cannibal: cannibal.length, rising: rising.length },
    lowCtr: withPage(top(lowCtr, 'gain')), near: withPage(top(near, 'gain')), falling: top(falling, 'lost'), cannibal: top(cannibal, 'impressions'), rising: withPage(top(rising, 'clicks')),
  };
}

// بنود الشغل اللي اتاخدت من الفرص: رقمها دلوقتي عشان يتقارن بيوم ما اتضافت
export function trackNow(d, items) {
  const Q = merge(d.queries, r => r.keys[0]), P = merge(d.pages, r => pageKey(r.keys[0]));
  const zero = { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  return Object.fromEntries(items.filter(i => i?.track?.key).map(i => { const v = (i.track.kind === 'page' ? P : Q).get(i.track.key); return [i.id, v ? clean(v) : zero]; }));
}

// ─────────── المنتجات في جوجل ───────────
const wordsOf = html => { const t = String(html || '').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').trim(); return t ? t.split(/\s+/).length : 0; };
export const THIN_WORDS = 60;

// مشاكل عنوان ووصف السيو نفسهم (التقرير، وبعد التعديل من seoEdit)
export function seoFieldIssues(t, ds, S = RULES_DEFAULT.seo, sees = { title: true, desc: true }) {
  const out = [];
  if (sees.title) { if (!t) out.push('مفيش عنوان سيو'); else if (t.length < S.titleMin) out.push(`عنوان قصير (${t.length})`); else if (t.length > S.titleMax) out.push(`عنوان طويل (${t.length})`); }
  if (sees.desc) { if (!ds) out.push('مفيش وصف سيو'); else if (ds.length < S.descMin) out.push(`وصف سيو قصير (${ds.length})`); else if (ds.length > S.descMax) out.push(`وصف سيو طويل (${ds.length})`); }
  return out;
}

// remotes: منتجات المتجر الأساسي من المنصة (m/products/remote) · index: آخر فحص فهرسة لكل منتج {ref: {verdict,…}}
export function productReport(d, remotes, { rules = RULES_DEFAULT, index = {} } = {}) {
  const S = rules.seo, P = merge(d.pages, r => pageKey(r.keys[0])), PP = merge(d.pPages, r => pageKey(r.keys[0]));
  const live = remotes.filter(r => r.status === 'live' && r.url);
  // لو المنصة مابترجعش حقل السيو لأي منتج يبقى مش «ناقص»، إحنا اللي مش شايفينه
  const sees = { title: live.some(r => r.seoTitle), desc: live.some(r => r.seoDesc), body: live.some(r => r.description) };
  const rows = live.map(r => {
    const v = P.get(r.channel === 'salla' ? 'p' + r.ref : pageKey(r.url)) || P.get(pageKey(r.url)), pv = PP.get(r.channel === 'salla' ? 'p' + r.ref : pageKey(r.url)) || PP.get(pageKey(r.url));
    const t = String(r.seoTitle || '').trim(), ds = String(r.seoDesc || '').trim(), issues = [];
    issues.push(...seoFieldIssues(t, ds, S, sees));
    if (sees.body && wordsOf(r.description) < THIN_WORDS) issues.push('وصف المنتج ضعيف');
    const g = v ? clean(v) : { clicks: 0, impressions: 0, ctr: 0, position: 0 };
    return { ref: String(r.ref), sku: r.sku || null, name: r.name || '', url: r.url, category: r.category || null, ...g, prevClicks: pv?.clicks || 0,
      state: !g.impressions ? 'none' : !g.clicks ? 'seen' : 'clicked', issues, seoTitle: t || null, seoDesc: ds || null, index: index[r.ref] || null };
  });
  // عنوانين سيو زي بعض بالظبط: جوجل بيختار واحد بس
  const seen = new Map(); for (const r of live) { const t = normAr(r.seoTitle || '').trim(); if (t) seen.set(t, [...(seen.get(t) || []), String(r.ref)]); }
  const dup = new Set([...seen.values()].filter(x => x.length > 1).flat());
  for (const r of rows) if (dup.has(r.ref)) r.issues.push('عنوان سيو متكرر');
  const n = f => rows.filter(f).length;
  return { sees, counts: { live: rows.length, none: n(r => r.state === 'none'), seen: n(r => r.state === 'seen'), clicked: n(r => r.state === 'clicked'), issues: n(r => r.issues.length), noIndex: n(r => r.index && r.index.verdict !== 'PASS') },
    rows: rows.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.name.localeCompare(b.name)) };
}

// ─────────── فحص الفهرسة (URL Inspection) ───────────
// بيرجّع آخر حالة عند جوجل. طلب الفهرسة نفسه مالوش API: بيتعمل من سيرش كونسول بلينك الفحص.
export async function inspectUrl(token, site, url, fetchFn = fetch) {
  const r = await fetchFn('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ inspectionUrl: url, siteUrl: site, languageCode: 'ar' }), signal: AbortSignal.timeout(40000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || 'فحص الفهرسة رد ' + r.status); e.status = r.status; throw e; }
  const x = j.inspectionResult?.indexStatusResult || {};
  return { verdict: x.verdict || 'VERDICT_UNSPECIFIED', coverage: x.coverageState || '', lastCrawl: x.lastCrawlTime || null, canonical: x.googleCanonical || null, link: j.inspectionResult?.inspectionResultLink || null };
}

export async function sitemaps(token, site, fetchFn = fetch) {
  const r = await fetchFn('https://searchconsole.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/sitemaps', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || 'السايت ماب رد ' + r.status); e.status = r.status; throw e; }
  return (j.sitemap || []).map(s => ({ path: s.path, last: s.lastDownloaded || null, errors: +s.errors || 0, warnings: +s.warnings || 0, pending: !!s.isPending, urls: (s.contents || []).reduce((t, c) => t + (+c.submitted || 0), 0) }));
}

// ─────────── زيارات أدوات الذكاء الاصطناعي ───────────
// بالمصدر نفسه مش بقناة «AI Assistant» الجاهزة، لأنها مابتعدّش Perplexity ولا الجلسات اللي من غير medium.
// ملخصات جوجل (AI Overviews) محسوبة عند جوجل ضمن البحث العادي ومالهاش مصدر لوحدها.
export const AI_ENGINES = [
  ['chatgpt', 'ChatGPT', /chatgpt|chat-gpt|openai/], ['gemini', 'جيميناي', /gemini|bard\.google/], ['perplexity', 'بربلكسيتي', /perplexity/],
  ['copilot', 'كوبايلوت', /copilot|edgeservices|edgepilot/], ['claude', 'كلود', /claude\.ai|^claude$/], ['deepseek', 'ديب سيك', /deepseek/], ['grok', 'جروك', /grok/],
];
const AI_RE = 'chatgpt|chat-gpt|openai|gemini|bard\\.google|perplexity|copilot|edgeservices|edgepilot|claude\\.ai|^claude$|deepseek|grok';
export const engineOf = s => { const x = String(s || '').toLowerCase(); return AI_ENGINES.find(e => e[2].test(x))?.[0] || null; };
const M = ['sessions', 'totalUsers', 'keyEvents', 'purchaseRevenue'];
export async function aiReport({ property, days, token, today, fetchFn = fetch }) {
  const n = periods(days, today).days, to = dayOf(today, -1), from = dayOf(to, -(n - 1)), pTo = dayOf(from, -1), pFrom = dayOf(pTo, -(n - 1));
  const t = new Date(today + 'T00:00:00Z'), since = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 5, 1)).toISOString().slice(0, 10);
  const metrics = M.map(name => ({ name }));
  const dimensionFilter = { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'PARTIAL_REGEXP', value: AI_RE, caseSensitive: false } } };
  const q = (startDate, endDate, dim, limit = 100) => gaRun(token, property, { dateRanges: [{ startDate, endDate }], dimensions: [{ name: dim }], metrics, dimensionFilter, limit }, fetchFn).then(r => gaRows(r, M));
  const [src, psrc, pages, months] = await Promise.all([q(from, to, 'sessionSource'), q(pFrom, pTo, 'sessionSource'), q(from, to, 'landingPage', 200), q(since, to, 'yearMonth')]);
  const zero = () => Object.fromEntries(M.map(m => [m, 0])), plus = (a, b) => { for (const m of M) a[m] += b[m] || 0; return a; };
  const by = rows => { const o = {}; for (const r of rows) { const e = engineOf(r.key); if (e) plus(o[e] ||= zero(), r); } return o; };
  const c = by(src), p = by(psrc), sum = o => Object.values(o).reduce(plus, zero());
  const mm = Object.fromEntries(months.map(r => [r.key, r.sessions])), series = [];
  for (let i = 5; i >= 0; i--) { const k = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1)).toISOString().slice(0, 7); series.push({ month: k, sessions: mm[k.replace('-', '')] || 0 }); }
  return { from, to, total: sum(c), prev: sum(p), months: series,
    engines: AI_ENGINES.filter(e => c[e[0]] || p[e[0]]).map(e => ({ id: e[0], name: e[1], ...(c[e[0]] || zero()), prevSessions: p[e[0]]?.sessions || 0 })).sort((a, b) => b.sessions - a.sessions),
    pages: pages.sort((a, b) => b.sessions - a.sessions).slice(0, 15) };
}
