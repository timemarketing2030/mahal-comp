import test from 'node:test';
import assert from 'node:assert/strict';
import { ideaCfg, ideasDue, pickTerms, seconds, candidates, lessons, parseIdeas, ideaChanges, topProducts, readIdeas, ideasRunner, ideaPrompt } from '../src/studio/ideas.js';
import { clipKey, tiktokTime, webClips } from '../src/studio/web-clips.js';
import { COLS, apply, run, stageMoves } from '../src/studio/engine.js';

const now = Date.parse('2026-12-27T05:00:00Z'), row = (o, x) => ({ id: 'ideas__' + String(x.id).toLowerCase(), s: 'الأفكار', o, u: 1, v: COLS.map(k => x[k] ?? '') });
const docs = [{ id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS }, { id: 'team__#head', s: 'الفريق', o: 1, v: ['email', 'name', 'roles', 'active'] }, { id: 'team__a@x.co', s: 'الفريق', o: 2, v: ['a@x.co', 'المعتمد', 'approver', ''] },
  row(2, { id: 'P261223-1', created_at: '2026-12-23T05:00:00Z', created_by_email: 'platform', kind: 'ترند', stage: 'new', log: '[]' }),
  row(3, { id: 'P261223-2', created_at: '2026-12-23T05:00:00Z', created_by_email: 'platform', kind: 'ثابت', stage: 'new', link: 'https://youtu.be/AAAAAAAAAAA' }),
  row(4, { id: 'F001', created_at: '2026-12-20T05:00:00Z', created_by_email: 'a@x.co', kind: 'ترند', stage: 'new' }),
  row(5, { id: 'P261227-1', created_at: '2026-12-27T04:00:00Z', created_by_email: 'platform', kind: 'ثابت', stage: 'archived', summary: 'سكتش سيارة', decision_note: 'مش في النيتش', log: '[{"by":"المعتمد"}]' })];
const V = [{ id: 'BBBBBBBBBBB', title: 'أي عطر جربتوا', channel: 'محل', views: 12345, at: '2026-12-20', fresh: true }, { id: 'CCCCCCCCCCC', title: 'تعبئة', channel: 'محل', views: 9, at: '2026-05-01', fresh: false }];

test('الإعدادات والميعاد', () => {
  const c = ideaCfg({ market: 'sa', modules: { content: { autoIdeas: true, ideaTerms: 'عطور، بخور,مسك', ideaEvery: '0' } } });
  assert.deepEqual([c.on, c.terms.length, c.countries[0], c.every], [true, 3, 'SA', 2]);
  assert.ok(ideasDue(null, 2)); assert.ok(!ideasDue(new Date(now - 864e5).toISOString(), 2, now)); assert.ok(ideasDue(new Date(now - 2 * 864e5 + 6e5).toISOString(), 2, now));
  assert.equal(pickTerms([1, 2, 3, 4, 5, 6], now).length, 4); assert.equal(seconds('PT1M5S'), 65); assert.equal(clipKey('https://www.youtube.com/shorts/BBBBBBBBBBB?x=1'), 'BBBBBBBBBBB');
});
test('المرشحين: قنوات السوق بس، ومن غير الطويل والمستخدم قبل كده', async () => {
  const ids = ['BBBBBBBBBBB', 'CCCCCCCCCCC', 'DDDDDDDDDDD', 'EEEEEEEEEEE'], fetchFn = async u => { const p = new URL(u), q = p.searchParams.get('id')?.split(','); let items;
    if (p.pathname.endsWith('search')) items = ids.map(videoId => ({ id: { videoId } }));
    else if (p.pathname.endsWith('videos')) items = q.map(id => ({ id, snippet: { channelId: id === 'DDDDDDDDDDD' ? 'eg' : 'sa', channelTitle: 'ق', title: id, publishedAt: '2026-12-20T00:00:00Z' }, statistics: { viewCount: '5' }, contentDetails: { duration: id === 'CCCCCCCCCCC' ? 'PT3M50S' : 'PT30S' } }));
    else items = q.map(id => ({ id, snippet: { country: id === 'eg' ? 'EG' : 'SA' } })); return { ok: true, json: async () => ({ items }) }; };
  assert.deepEqual((await candidates('t', { terms: ['عطر'], countries: ['SA'], used: new Set(['EEEEEEEEEEE']), now, fetchFn })).map(x => x.id), ['BBBBBBBBBBB']);
  await assert.rejects(candidates('t', { terms: ['عطر'], countries: ['SA'], fetchFn: async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'quota exceeded' } }) }) }), /حصة/);
});
test('الرد: لينك متألف أو منتج مش عندنا بيتشال، والمشاهدات من يوتيوب نفسه، والترند للجديد بس', () => {
  const x = o => ({ summary: 'شكل', how: 'خطوات', product: 'مسك سلك', kind: 'ترند', ...o });
  const r = parseIdeas('```json\n' + JSON.stringify({ ideas: [x({ videoId: 'ZZZZZZZZZZZ' }), x({ videoId: 'BBBBBBBBBBB', product: 'منتج وهمي' }), x({ videoId: 'BBBBBBBBBBB' }), x({ videoId: 'CCCCCCCCCCC' })] }) + '\n```', V, ['مِسك سلك']);
  assert.equal(r.ideas.length, 2); assert.match(r.ideas[0].summary, /12,345/); assert.deepEqual(r.ideas.map(i => i.kind), ['ترند', 'ثابت']); assert.throws(() => parseIdeas('آسف', V, []), /مش مفهوم/);
});
test('الصفوف: الترند القديم بتاع المنصة بس بيتأرشف، والجديد بكود اليوم، والاستوديو بيعرف يفلتره', () => {
  const idea = { kind: 'ثابت', product: 'مسك', link: 'https://www.youtube.com/watch?v=BBBBBBBBBBB', summary: 'س', how: 'هـ' };
  const c = ideaChanges(docs, [idea, { ...idea, link: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' }], now);
  assert.equal(c.archived, 1); assert.deepEqual(c.ids, ['P261227-2']); assert.equal(c.changes[0].id, 'ideas__p261223-1');
  assert.deepEqual(stageMoves(docs, c.changes).map(m => m.to), [['a@x.co']]);
  const after = apply(docs, c.changes); assert.equal(readIdeas(after).find(i => i.id === 'P261227-2').stage, 'new');
  const d = run(after, 'decide', { id: 'P261227-2', decision: 'reject', note: 'لا' }, 'a@x.co'); assert.ok(d.ok, d.error);
});
test('التعلم من قرارات الناس، والمنتجات من المبيعات الفعلية', () => {
  const l = lessons(readIdeas(docs)); assert.match(l.bad[0], /مش في النيتش/); assert.equal(l.bad.length, 1);
  assert.deepEqual(topProducts([{ status: 'new', items: [{ name: 'أ', qty: 1 }, { name: 'ب', qty: 3 }] }, { status: 'cancelled', items: [{ name: 'أ', qty: 9 }] }]), ['ب', 'أ']);
  assert.match(ideaPrompt({ brand: { name: 'س' }, cfg: ideaCfg({ modules: { content: { ideaRules: 'ممنوع كشتة' } } }), products: ['أ'], videos: V, learn: l }), /ممنوع كشتة/);
});
test('التشغيل كله: خطأ بيتسجل والقفل بيتفك', async () => {
  const D = new Map([['w/brands/b', { modules: { content: {} } }]]), doc = p => ({ path: p, get: async () => ({ data: () => D.get(p) }), set: async (x, o) => D.set(p, o?.merge ? { ...D.get(p), ...x } : x) });
  const collection = p => { const c = { doc: id => doc(`${p}/${id || 'auto'}`), where: () => c, select: () => c, get: async () => ({ docs: p.endsWith('rows') ? docs.map(({ id, ...x }) => ({ id, data: () => x })) : [{ data: () => ({ status: 'new', items: [{ name: 'مسك', qty: 1 }] }) }] }) }; return c; };
  const db = { doc, collection, runTransaction: fn => fn({ get: r => r.get(), set: (r, x, o) => r.set(x, o) }) }, sent = [];
  const go = (yt, web = async () => ({ videos: [], error: 'الحد خلص' })) => ideasRunner({ db, WS: 'w', withYoutube: yt, web, notifyUsers: async (...a) => sent.push(a), ask: async () => JSON.stringify({ ideas: [{ videoId: 'BBBBBBBBBBB', product: 'مسك', summary: 'س', how: 'هـ' }] }) })('b');
  await assert.rejects(go(async () => { throw new Error('وقع'); })); const s = () => D.get('w/brands/b/m/studio/meta/autoIdeas'); assert.equal(s().error, 'وقع'); assert.equal(s().busyUntil, 0);
  const r = await go(async () => V); assert.equal(r.added.length, 1); assert.equal(sent[0][0][0], 'a@x.co'); assert.equal(s().error, null); assert.match(s().warn, /تيك توك/);
  const T = { id: 'tt:7607956305415769360', net: 'tt', link: 'https://www.tiktok.com/@a/video/7607956305415769360', title: 'عطر', channel: 'a', views: null, at: '2026-02-17', fresh: false };
  await assert.rejects(go(async () => { throw new Error('حصة'); }), /حصة/); assert.equal((await go(async () => { throw new Error('حصة'); }, async () => ({ videos: [T], error: null }))).added.length, 0);
});
test('تيك توك وسناب: لينك فيديو متأكد منه بس، بتاريخه، ومن غير مشاهدات متألفة', async () => {
  const id = n => String((BigInt(Math.floor((now - n * 864e5) / 1000)) << 32n) + 7n), A = id(3), B = id(90), C = id(5), SC = 'W7_EDlXWTBiXAEEniNoMPwAAY', calls = [];
  assert.equal(clipKey(`https://www.tiktok.com/@a.b/video/${A}?x=1`), 'tt:' + A); assert.equal(clipKey('https://www.tiktok.com/discover/x'), null); assert.equal(clipKey('https://www.snapchat.com/@shop'), null); assert.equal(Math.floor(tiktokTime(A) / 1000), Math.floor((now - 3 * 864e5) / 1000));
  const res = (u, title = 'عطر') => ({ url: u, title, content: '' });
  const fetchFn = async (u, o) => { if (u.includes('tavily')) { const b = JSON.parse(o.body); calls.push([b, o.headers]); return { ok: true, status: 200, json: async () => ({ results: b.include_domains[0] === 'snapchat.com' ? [res('https://www.snapchat.com/@shop'), res('https://www.snapchat.com/spotlight/' + SC)]
      : [res(`https://www.tiktok.com/@a/video/${A}?lang=ar`), res(`https://www.tiktok.com/@a/video/${B}`), res(`https://www.tiktok.com/@a/video/${C}`), res(`https://www.tiktok.com/@a/video/${id(9)}`, 'english only')] }) }; }
    return { ok: !decodeURIComponent(u).includes(C), json: async () => ({ html: '<x>', title: 'عنوان حقيقي', author_name: 'المحل' }) }; };
  const r = await webClips({ terms: ['عطور', 'بخور'], countries: ['SA'], used: new Set(['tt:' + B]), now, fetchFn });
  assert.deepEqual(r.videos.map(v => v.id), ['tt:' + A, 'sc:' + SC]); assert.equal(r.videos[0].fresh, true); assert.equal(r.videos[0].link, `https://www.tiktok.com/@a/video/${A}`); assert.equal(r.videos[1].fresh, false);
  assert.equal(calls[0][0].country, 'saudi arabia'); assert.equal(calls[0][1]['X-Tavily-Access-Mode'], 'keyless'); assert.equal(calls.length, 3);
  const p = parseIdeas(JSON.stringify({ ideas: [{ videoId: 'tt:' + A, product: 'مسك', summary: 'س', how: 'هـ', kind: 'ترند' }] }), r.videos, ['مسك']).ideas[0]; assert.match(p.summary, /المشاهدات مش متاحة/); assert.equal(p.kind, 'ترند');
  const c = ideaChanges(docs, [p], now).changes.at(-1).v; assert.equal(c[COLS.indexOf('source_platform')], 'تيك توك');
  const down = await webClips({ terms: ['عطور'], countries: ['SA'], now, fetchFn: async () => ({ ok: false, status: 429, json: async () => ({}) }) }); assert.match(down.error, /مفتاح مجاني/); assert.equal(down.videos.length, 0);
});
