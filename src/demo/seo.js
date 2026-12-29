// داش السيو في التجريبي: صفوف وهمية بشكل سيرش كونسول وأناليتكس، ونفس حساب السيرفر بالظبط عليها.
import * as SI from '../../functions/src/seo-insights.js';
import { seoReport, gaReport } from '../../functions/src/seo.js';

const SITE = 'https://example.com';
const Q = [ // كلمة، صفحة، ظهور، نقرات، ترتيب، نقرات الفترة اللي قبلها
  ['فوائد اللبان الحوجري', '/blog/a-1', 5200, 210, 3.1, 120], ['أرض الأجداد', '/', 900, 320, 1.1, 300], ['عود كلمنتان', '/عود-كلمنتان/p100000001', 3100, 22, 6.2, 60],
  ['دهن عود كمبودي', '/دهن-عود/p100000002', 1800, 9, 11.4, 8], ['بخور فاخر', '/بخور/c100000009', 1500, 6, 4.8, 7], ['هدايا رجالية فخمة', '/blog/a-2', 950, 12, 8.9, 4], ['مسك أبيض', '/مسك/p100000003', 700, 14, 9.1, 13]];
const PAIRS = [...Q, ['بخور فاخر', '/بخور-ملكي/p100000004', 900, 2, 7.7, 1]];
const row = (keys, r, prev) => ({ keys, clicks: prev ? r[5] : r[3], impressions: prev ? Math.round(r[2] * 0.9) : r[2], ctr: (prev ? r[5] : r[3]) / r[2], position: r[4] });

function fakeFetch(url, opt) {
  const b = JSON.parse(opt.body), ok = j => Promise.resolve({ ok: true, status: 200, json: async () => j });
  if (url.includes('analyticsdata')) {
    const dim = b.dimensions[0].name, m = (...v) => v.map(x => ({ value: String(x) })), rows = l => ok({ rows: l.map(([k, ...v]) => ({ dimensionValues: [{ value: k }], metricValues: m(...v) })) });
    if (dim === 'sessionSource') return rows([['chatgpt.com', 64, 51, 6, 540], ['perplexity.ai', 18, 15, 1, 0], ['gemini.google.com', 11, 10, 0, 0]]);
    if (dim === 'yearMonth') return rows([0, 1, 2, 3, 4, 5].map(i => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return [d.toISOString().slice(0, 7).replace('-', ''), 93 - i * 15, 1, 1, 1]; }));
    if (dim === 'landingPage') return rows([['/blog/a-1', 40, 33, 2, 120], ['/', 22, 20, 3, 420]]);
    return rows([['Direct', 900, 700, 30, 5200], ['Organic Search', 690, 540, 21, 1400], ['Paid Social', 2100, 1900, 44, 8100]]);
  }
  const dims = b.dimensions || [], prev = (Date.now() - Date.parse(b.endDate)) / 864e5 > 6;
  if (!dims.length) return ok({ rows: [{ clicks: prev ? 505 : 593, impressions: prev ? 12700 : 14150, ctr: 0.04, position: prev ? 6.4 : 5.8 }] });
  if (dims[0] === 'date') { const out = []; for (let d = Date.parse(b.startDate), i = 0; d <= Date.parse(b.endDate); d += 864e5, i++) out.push({ keys: [new Date(d).toISOString().slice(0, 10)], clicks: 14 + (i * 7) % 15, impressions: 420 + (i * 53) % 260, position: 6 }); return ok({ rows: out }); }
  if (dims[0] === 'device') return ok({ rows: [row(['MOBILE'], Q[0]), row(['DESKTOP'], Q[2])] });
  if (dims[0] === 'country') return ok({ rows: [row(['sau'], Q[0]), row(['egy'], Q[3])] });
  if (dims.length === 2) return ok({ rows: PAIRS.map(r => row([r[0], SITE + encodeURI(r[1])], r, prev)) });
  return ok({ rows: (dims[0] === 'page' ? PAIRS : Q).map(r => row([dims[0] === 'page' ? SITE + encodeURI(r[1]) : r[0]], r, prev)) });
}

export async function demoSeo(db, a, save) {
  const today = new Date().toISOString().slice(0, 10), o = { site: SITE + '/', property: 'properties/1', days: a.days, token: 'demo', today, fetchFn: fakeFetch }, base = { part: a.part, linked: true };
  const S = ((db.m ||= {})[a.brandId] ||= {}).seo ||= {}, brand = db.brands.find(b => b.id === a.brandId);
  if (!a.part) return { linked: true, ...(await seoReport(o)), ga: await gaReport(o) };
  if (a.part === 'ai') return { ...base, ...(await SI.aiReport(o)) };
  if (a.part === 'inspect') { const results = {}; for (const [i, r] of a.refs.entries()) results[r] = (S.index ||= {})[r] = { verdict: i % 2 ? 'PASS' : 'NEUTRAL', coverage: i % 2 ? 'مُرسلة ومفهرسة' : 'تم الزحف إليها ولم تتم فهرستها', at: new Date().toISOString() }; save(); return { ...base, results }; }
  const d = await SI.searchRows(o), terms = SI.brandTerms(brand);
  if (a.part === 'track') return { ...base, now: SI.trackNow(d, Object.entries(S.work || {}).map(([id, x]) => ({ id, ...x }))) };
  if (a.part === 'opps') return { ...base, days: d.days, from: d.from, to: d.to, terms, sitemaps: [{ path: SITE + '/sitemap.xml', errors: 0 }], ...SI.opportunities(d, terms) };
  const long = 'وصف طويل للمنتج فيه تفاصيل '.repeat(15), P = (ref, name, x = {}) => ({ ref, channel: 'salla', status: 'live', name, sku: 'DEMO_' + ref.slice(-2), url: `${SITE}/${name.replace(/ /g, '-')}/p${ref}`, seoTitle: `${name} الأصلي بضمان وشحن سريع`, seoDesc: `${name} بجودة ممتازة وضمان الأصالة. `.padEnd(130, 'ا'), description: long, ...x });
  return { ...base, from: d.from, to: d.to, store: 'salla', pulledAt: new Date().toISOString(), ...SI.productReport(d, demoProducts([P('100000001', 'عود كلمنتان'), P('100000002', 'دهن عود كمبودي', { seoDesc: null }), P('100000003', 'مسك أبيض', { seoTitle: 'مسك' }), P('100000004', 'بخور ملكي'), P('100000005', 'مبخرة كهربائية', { seoTitle: null, description: 'مبخرة' }), P('100000006', 'معطر شعر')], S.demoSeo), { index: S.index || {} }) };
}

// التعديلات في التجريبي: القيمة على «المتجر» الوهمي محفوظة في S.demoSeo، بنفس منطق السيرفر (seo-edit.js)
const demoProducts = (list, over = {}) => list.map(p => over[p.ref] ? { ...p, seoTitle: over[p.ref].title || null, seoDesc: over[p.ref].desc || null } : p);
export async function demoSeoEdit(db, a, user, save) {
  const E = await import('../../functions/src/seo-edit.js'), { RULES_DEFAULT } = await import('../../functions/src/checks.js');
  const S = ((db.m ||= {})[a.brandId] ||= {}).seo ||= {}, over = S.demoSeo ||= {}, edits = S.edits ||= {}, old = a.action === 'undo' ? edits[a.id] : null, ref = old?.ref || a.ref;
  const row = (await demoSeo(db, { brandId: a.brandId, part: 'products', days: 28 }, save)).rows.find(x => x.ref === ref);
  const io = { read: async () => ({ id: ref, slug: over[ref]?.slug ?? 'demo-' + ref, images: [1, 2].map(i => ({ id: i, src: 'assets/icon-192.png', alt: over[ref]?.alts?.[i] ?? '' })), meta_data: [{ key: 'rank_math_title', value: over[ref]?.title ?? row.seoTitle }, { key: 'rank_math_description', value: over[ref]?.desc ?? row.seoDesc }] }), write: async (_, p) => { const m = p.meta_data || []; over[ref] = { title: row.seoTitle || '', desc: row.seoDesc || '', ...over[ref], ...(m.length ? { title: m[0].value, desc: m[1].value } : {}), ...(p.slug ? { slug: p.slug } : {}), ...(p.images ? { alts: Object.fromEntries(p.images.map(i => [i.id, i.alt || ''])) } : {}) }; } };
  if (a.action === 'get') return { ref, name: row.name, images: E.viewOf('woocommerce', await io.read()).images, values: E.seoOf('woocommerce', await io.read(), 'rankmath'), limits: RULES_DEFAULT.seo };
  const r = await E.writeSeo(io, { store: 'woocommerce', plugin: 'rankmath', ref, values: E.cleanSeo(old ? old.before : a.values), before: old ? old.after : a.before }), id = 'e' + Date.now();
  if (old) old.undone = true; else if (!r.same) edits[id] = { ref, name: row.name, before: r.before, after: r.after, at: new Date().toISOString(), byName: user?.name || '', undone: false };
  save(); return { ref, id, same: !!r.same, values: r.after, issues: SI.seoFieldIssues(r.after.title, r.after.desc) };
}

// مقالات وهمية للتجريبي، بنفس قواعد السيرفر (seo-posts.js)
export async function demoPosts(db, a, save) {
  const { cleanPost } = await import('../../functions/src/seo-posts.js'), { RULES_DEFAULT } = await import('../../functions/src/checks.js');
  const S = ((db.m ||= {})[a.brandId] ||= {}).seo ||= {}, now = () => new Date().toISOString().slice(0, 23);
  if (a.action === 'redirects') { // موقع وهمي: أي لينك فيه old بيرجّع 404، وdone متحوّل خلاص
    const { cleanPair, verdict } = await import('../../functions/src/redirects.js');
    const probe = (u, to) => /old/.test(u) ? { status: 404, final: u, hops: [] } : /done/.test(u) ? { status: 200, final: to, hops: [301] } : { status: 200, final: u, hops: [] };
    return { rows: a.rows.map(x => { const p = cleanPair(x, ['example.com']), o = probe(p.from, p.to), n = probe(p.to); return { ...p, check: { verdict: verdict(o, n), oldStatus: o.hops[0] || o.status, newStatus: n.status, final: o.hops.length ? o.final : null, at: new Date().toISOString() } }; }) };
  }
  if (/^cat/.test(a.action)) {
    const cs = S.demoCats ||= { 1: { id: 1, name: 'عطور', count: 12, link: 'https://example.com/c/1', content: '<p>عطور شرقية.</p>', seo: { title: '', desc: '' } }, 2: { id: 2, name: 'بخور ومعطرات المنزل والسيارة', count: 5, link: 'https://example.com/c/2', content: '', seo: { title: '', desc: '' } } }, c = cs[a.id];
    if (a.action === 'cats') return { linked: true, canEdit: true, rows: Object.values(cs).map(({ content, ...x }) => ({ ...x, words: content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length })) };
    if (a.action === 'catSave') Object.assign(c, { old: { content: c.content, seo: c.seo }, ...(a.values.content != null ? { content: a.values.content } : {}), ...(a.values.seo ? { seo: a.values.seo } : {}) });
    if (a.action === 'catUndo') Object.assign(c, c.old, { old: null });
    save(); const { old, ...x } = c; return { cat: { ...structuredClone(x), last: old ? { id: 'x' } : null }, canMeta: true, limits: RULES_DEFAULT.seo };
  }
  const all = S.demoPosts ||= { 1: { id: 1, title: 'العود والمسك والعنبر: كيف تختار بينهم؟', slug: 'oud-musk-amber', status: 'publish', link: 'https://example.com/oud/', modified: now(), categories: [1], media: 0, content: '<p>العود والمسك والعنبر مش روائح واحدة.</p>\n<h2 id="a" class="x">الطابع العودي</h2>\n<p>خشبي وعميق.</p>\n<table><tbody><tr><td>عودي</td><td>خشبي</td></tr></tbody></table>', seo: { title: 'العود والمسك والعنبر: الفرق بينهم', desc: '' } }, 2: { id: 2, title: 'مسودة: دليل البخور', slug: '', status: 'draft', link: '', modified: now(), categories: [], media: 0, content: '<p>بداية.</p>', seo: { title: '', desc: '' } } };
  const p = all[a.id], view = x => { const { old, ...r } = x; return { ...structuredClone(r), canMeta: true, last: old ? { id: 'x' } : null }; };
  if (a.action === 'list') return { linked: true, canEdit: true, rows: Object.values(all).map(view) };
  if (a.action === 'get') return { post: p ? view(p) : null, canMeta: true, host: 'example.com', cats: [{ id: 1, name: 'دليل العطور' }], limits: RULES_DEFAULT.seo };
  if (a.action === 'image') return { id: 9, url: 'assets/icon-512.png' };
  if (a.action === 'trash') { delete all[a.id]; save(); return { ok: true }; }
  if (a.action === 'undo') { Object.assign(p, p.old, { old: null, modified: now() }); save(); return { post: view(p) }; }
  if (a.action !== 'save') throw new Error('الربط بيشتغل على المنصة الحقيقية بس.');
  if (a.values.status === 'publish') { const { postChecks, blockers } = await import('../../functions/src/post-checks.js'), v = a.values, no = blockers(postChecks({ title: v.title ?? p.title, content: v.content ?? p.content, media: v.media ?? p.media, seo: v.seo || p.seo }, RULES_DEFAULT.seo)); if (no.length) throw new Error('المقال لسه مش جاهز للنشر. الناقص:\n' + no.join('\n')); }
  const b = cleanPost(a.values, p || {}, !p), id = p?.id || Date.now(), { old, ...cur } = p || {};
  all[id] = { id, slug: '', link: '', categories: [], media: 0, content: '', seo: { title: '', desc: '' }, ...cur, ...b, ...(b.featured_media != null ? { media: b.featured_media } : {}), ...(a.values.seo ? { seo: a.values.seo } : {}), old: p ? cur : null, modified: now() };
  save(); return { post: view(all[id]) };
}
