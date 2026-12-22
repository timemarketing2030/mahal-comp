import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandTerms, isBrandQuery, pageKey, merge, opportunities, trackNow, productReport, aiReport, engineOf, inspectUrl } from '../src/seo-insights.js';

const r = (keys, clicks, impressions, position) => ({ keys, clicks, impressions, position });
const U = 'https://x.com';

test('اسم البراند: بيتعرف بأي كتابة، والإعداد بيغلب', () => {
  const t = brandTerms({ name: 'أرض الأجداد' }, 'sc-domain:ajdad2030.com');
  for (const q of ['ارض الاجداد', 'متجر أرض الأجداد', 'ارضالاجداد', 'ajdad 2030', 'Ajdad']) assert.ok(isBrandQuery(q, t), q);
  assert.ok(!isBrandQuery('عود كلمنتان', t));
  assert.deepEqual(brandTerms({ name: 'س', modules: { seo: { brandTerms: 'بروق، broaq' } } }), ['بروق', 'broaq']);
});

test('pageKey: نفس الصفحة بكل أشكالها مفتاح واحد', () => {
  const k = pageKey(U + '/' + encodeURI('عود') + '/p412060399');
  assert.equal(k, 'p412060399');
  assert.equal(pageKey(U + '/ar/اسم-تاني/p412060399?x=1'), k);
  assert.equal(pageKey(U + '/en/shop/'), pageKey('/shop'));
  assert.equal(pageKey(U + '/ar'), '/'); assert.equal(pageKey(U), '/');
  assert.equal(pageKey(U + '/artisan'), '/artisan');
});

test('merge: الترتيب موزون بالظهور', () => {
  assert.equal(merge([r(['a'], 1, 300, 2), r(['a'], 1, 100, 10)], x => x.keys[0]).get('a').position, 4);
});

test('opportunities: كل فرصة في مكانها، واسم البراند برّه', () => {
  const d = { days: 28,
    queries: [r(['براندنا'], 50, 500, 1), r(['ضعيفة'], 1, 1000, 3), r(['قريبة'], 5, 500, 12), r(['صغيرة'], 0, 5, 12), r(['طالعة'], 9, 30, 2)],
    pQueries: [r(['براندنا'], 40, 500, 1), r(['طالعة'], 2, 30, 3)],
    pages: [r([U + '/a'], 2, 400, 8), r([U + '/ok'], 20, 100, 2)], pPages: [r([U + '/a'], 20, 420, 3), r([U + '/ok'], 21, 100, 2), r([U + '/gone'], 6, 50, 3)],
    pairs: [r(['قريبة', U + '/a'], 3, 300, 11), r(['قريبة', U + '/b'], 2, 200, 14), r(['ضعيفة', U + '/a'], 1, 990, 3), r(['ضعيفة', U + '/en/a'], 0, 300, 5)] };
  const o = opportunities(d, ['براندنا']);
  assert.deepEqual(o.lowCtr.map(x => x.key), ['ضعيفة']); assert.ok(o.lowCtr[0].gain > 0); assert.equal(o.lowCtr[0].page, U + '/a');
  assert.deepEqual(o.near.map(x => x.key), ['قريبة']);
  assert.deepEqual(o.rising.map(x => x.key), ['طالعة', 'قريبة']); // القريبة ماكانتش بتجيب نقرات خالص
  assert.deepEqual(o.falling.map(x => [x.key, x.why]), [['/a', 'rank'], ['/gone', 'gone']]);
  assert.deepEqual(o.cannibal.map(x => x.key), ['قريبة'], 'نسخة /en من نفس الصفحة مش منافسة');
  assert.equal(o.split.brand.clicks, 50); assert.equal(o.split.other.clicks, 15); assert.equal(o.split.pOther.clicks, 2);
  const now = trackNow(d, [{ id: '1', track: { kind: 'query', key: 'قريبة' } }, { id: '2', track: { kind: 'page', key: '/ok' } }, { id: '3', track: { kind: 'page', key: '/x' } }, { id: '4' }]);
  assert.equal(now[1].position, 12); assert.equal(now[2].clicks, 20); assert.equal(now[3].clicks, 0); assert.ok(!('4' in now));
});

test('productReport: الحالة والناقص، والمخفي والنافد برّه', () => {
  const p = (ref, x = {}) => ({ ref, channel: 'salla', status: 'live', name: 'منتج ' + ref, url: `${U}/n/p${ref}`, seoTitle: `عنوان سيو كويس وطوله مناسب للمنتج ${ref}`, seoDesc: 'و'.repeat(130), description: 'كلمة '.repeat(80), ...x });
  const d = { pages: [r([U + '/قديم/p11111'], 4, 100, 5), r([U + '/n/p22222'], 0, 50, 9)], pPages: [] };
  const o = productReport(d, [p('11111'), p('22222', { seoDesc: '' }), p('33333', { seoTitle: 'قصير', description: 'x' }), p('44444', { status: 'hidden' })], { index: { 33333: { verdict: 'NEUTRAL' } } });
  assert.deepEqual(o.counts, { live: 3, none: 1, seen: 1, clicked: 1, issues: 2, noIndex: 1 });
  assert.deepEqual(o.rows.map(x => x.state), ['clicked', 'seen', 'none']);
  assert.deepEqual(o.rows[1].issues, ['مفيش وصف سيو']); assert.equal(o.rows[2].issues.length, 2);
  const blind = productReport(d, [p('11111', { seoTitle: null, seoDesc: null })]);
  assert.deepEqual([blind.sees.title, blind.counts.issues], [false, 0], 'المنصة مابترجعش السيو = مش ناقص');
  assert.ok(productReport(d, [p('11111', { seoTitle: 'عنوان واحد متكرر على المنتجين هنا' }), p('22222', { seoTitle: 'عنوان واحد متكرر على المنتجين هنا' })]).rows.every(x => x.issues.includes('عنوان سيو متكرر')));
});

test('aiReport: بيجمّع المصادر على الأداة، و6 شهور ورا بعض حتى الفاضي', async () => {
  const fetchFn = async (u, o) => { const b = JSON.parse(o.body), dim = b.dimensions[0].name, R = (k, s) => ({ dimensionValues: [{ value: k }], metricValues: [s, s, 1, 10].map(v => ({ value: String(v) })) });
    const prev = b.dateRanges[0].endDate !== '2026-12-21';
    return { ok: true, status: 200, json: async () => ({ rows: dim === 'sessionSource' ? (prev ? [R('chatgpt.com', 5)] : [R('chatgpt.com', 8), R('chat.openai.com', 2), R('perplexity.ai', 3)]) : dim === 'yearMonth' ? [R('202612', 13), R('202610', 4)] : [R('/a', 7)] }) }; };
  const o = await aiReport({ property: 'properties/1', days: 28, token: 'T', today: '2026-12-22', fetchFn });
  assert.equal(o.total.sessions, 13); assert.equal(o.prev.sessions, 5);
  assert.deepEqual(o.engines.map(e => [e.id, e.sessions, e.prevSessions]), [['chatgpt', 10, 5], ['perplexity', 3, 0]]);
  assert.deepEqual(o.months.map(m => m.month + ':' + m.sessions), ['2026-07:0', '2026-08:0', '2026-09:0', '2026-10:4', '2026-11:0', '2026-12:13']);
  assert.equal(engineOf('google'), null); assert.equal(engineOf('claude.ai'), 'claude');
});

test('inspectUrl: الحالة والسبب، والخطأ بيطلع بكوده', async () => {
  let sent; const ok = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ inspectionResult: { inspectionResultLink: 'https://l', indexStatusResult: { verdict: 'PASS', coverageState: 'مفهرسة' } } }) }; };
  const x = await inspectUrl('T', 'sc-domain:x.com', U + '/a', ok);
  assert.deepEqual(sent, { inspectionUrl: U + '/a', siteUrl: 'sc-domain:x.com', languageCode: 'ar' }); assert.equal(x.verdict, 'PASS'); assert.equal(x.link, 'https://l');
  await assert.rejects(inspectUrl('T', 's', 'u', async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'quota' } }) })), e => e.status === 429);
});
