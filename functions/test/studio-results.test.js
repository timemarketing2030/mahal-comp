import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/studio/results.js';
import * as M from '../../src/modules/content/results-model.js';
import { buildPost } from '../src/social-publish.js';

const now = Date.parse('2026-12-28T09:00:00Z'), ago = d => new Date(now - d * 864e5).toISOString();
const post = (net, id, x = {}) => ({ net, id, acc: net + '_a', url: null, text: '', at: ago(10), views: 100, reach: null, engagement: 5, ...x });
const how = (p, pieces, o) => { const [r] = R.assign([p], pieces, o); return [r.piece, r.how]; };

test('رقم المنشور بيتعرف من كل أشكال اللينكات', () => {
  for (const [u, k] of [['https://youtu.be/AAAAAAAAAAA?si=x', 'youtube:AAAAAAAAAAA'], ['https://www.youtube.com/shorts/AAAAAAAAAAA', 'youtube:AAAAAAAAAAA'], ['https://www.youtube.com/watch?v=AAAAAAAAAAA&t=3', 'youtube:AAAAAAAAAAA'],
    ['https://www.instagram.com/reel/DAb_1-x/?igsh=1', 'instagram:DAb_1-x'], ['https://www.instagram.com/demo.store/p/DAb_1-x/', 'instagram:DAb_1-x'], ['https://www.tiktok.com/@a.b/video/7607956305415769360?x=1', 'tiktok:7607956305415769360'],
    ['https://www.facebook.com/reel/123456789012/', 'facebook:123456789012'], ['https://www.facebook.com/61550000000000/posts/pfbid0abc', 'facebook:pfbid0abc'], ['https://www.facebook.com/permalink.php?story_fbid=1234567890&id=99999999999', 'facebook:1234567890'], ['https://www.facebook.com/61550000000000', null], ['https://example.com/p/abc', null], ['مش لينك', null]]) assert.equal(R.urlToken(u), k, u);
  assert.equal(R.isShort('https://vm.tiktok.com/ZS1/'), true); assert.equal(R.isShort('https://vm.tiktok.com.evil.co/x'), false); assert.equal(R.isShort('http://169.254.169.254/'), false);
});
test('الربط بالترتيب: يدوي ثم مجدول ثم لينك ثم نص', () => {
  const cap = 'إزاي تختار العود المناسب لمجلسك من غير ما تتلخبط #عود', pieces = [{ id: 'F1', stage: 'published', caption: cap, publish_date: ago(11), post_link: 'https://vm.tiktok.com/ZS1/' }, { id: 'F2', stage: 'ready', caption: 'كابشن تاني خالص عن دهن الورد الطائفي', publish_date: ago(9), post_link: '' }];
  const p = post('instagram', '1', { text: 'ازاي تختار العود المناسب لمجلسك، من غير ما تتلخبط' });
  assert.deepEqual(how(p, pieces), ['F1', 'text']);
  assert.deepEqual(how(p, pieces, { scheds: [{ piece: 'F2', at: ago(10), texts: [], keys: ['instagram:1'] }] }), ['F2', 'sched']);
  assert.deepEqual(how(p, pieces, { links: { 'instagram:1': 'F2' } }), ['F2', 'manual']); assert.deepEqual(how(p, pieces, { links: { 'instagram:1': 'none' } }), [null, null]);
  assert.deepEqual(how(post('tiktok', '7607956305415769360'), pieces, { short: { 'https://vm.tiktok.com/ZS1/': 'https://www.tiktok.com/@a/video/7607956305415769360' } }), ['F1', 'link']);
  assert.deepEqual(how({ ...p, at: ago(60) }, pieces), [null, null]); // نفس النص بس في وقت بعيد
  assert.deepEqual(how(p, [...pieces, { ...pieces[0], id: 'F3', post_link: '' }]), [null, null]); // قطعتين بنفس الكابشن: مانخمّنش
  assert.deepEqual(how({ ...p, piece: 'F1', how: 'manual' }, [{ id: 'F1', stage: 'published' }]), [null, null]); // الربط اليدوي اتلغى: يرجع للتلقائي
  const s = R.schedOf({ piece: 'F1', when: ago(1), text: 'ن', targets: { a: { net: 'facebook', status: 'published', postId: '77_88', video: '99' }, b: { net: 'tiktok', status: 'failed', postId: '5' } } }); assert.deepEqual(s.keys, ['facebook:77_88', 'facebook:88', 'facebook:99']);
});
test('المعتاد وسيط نفس الحساب، والجديد والقليل مابيتحكمش عليهم', () => {
  const ps = [100, 200, 300, 400, 5000].map((views, i) => post('instagram', 'i' + i, { views })), fresh = post('instagram', 'new', { at: ago(2), views: 900 }), few = post('youtube', 'y', { views: 10 });
  const out = R.build([...ps, fresh, few], now); assert.equal(out.base.instagram_a.views, 300); assert.equal(out.base.youtube_a, undefined);
  const r = Object.fromEntries(out.other.map(p => [p.id, p.ratio])); assert.equal(r.i4, 16.67); assert.equal(r.new, null); assert.equal(r.y, null);
  assert.deepEqual([1.5, 0.7, 0.69, null].map(M.levelOf), ['hot', 'ok', 'low', null]);
});
test('التجميع: المنشور الواحد مابيتصدّرش، والقطعة بتجمع منصاتها', () => {
  const ps = [['video', 2], ['video', 1], ['video', 1], ['image', 116], ['image', 0.9], ['image', 0.8], ['image', 1], ['carousel', 9], ['image', null]].map(([kind, ratio], i) => post('instagram', String(i), { kind, ratio }));
  assert.deepEqual(M.groups(ps, p => p.kind).map(g => [g.k, g.hot, g.n]), [['video', 1, 3], ['image', 1, 4], ['carousel', 1, 1]]); // ×116 مايرفعش مجموعته
  const [x] = M.byPiece([post('instagram', '1', { piece: 'F1', ratio: 2 }), post('tiktok', '2', { piece: 'F1', ratio: null, views: 50 })]); assert.equal(x.views, 150); assert.equal(x.ratio, 2);
});
test('المنشور المجدول بيشيل رقم القطعة، والغلط بيتجاهل', () => {
  const acc = [{ key: 'facebook_1', net: 'facebook', name: 'ص' }], b = piece => buildPost({ keys: ['facebook_1'], kind: 'text', text: 'ن', when: '2026-12-29T20:00', piece }, acc, { now });
  assert.equal(b('F001').piece, 'F001'); assert.equal('piece' in b('../x'), false); assert.equal('piece' in b(''), false);
});
test('المحرك: السحب بيربط ويحفظ، المنصة الواقعة مابتمسحش القديم، والتقييم اليدوي مابيتلمسش', async () => {
  const D = new Map(), B = 'w/brands/b/m/studio', doc = path => ({ path, get: async () => ({ data: () => D.get(path) }), set: async (x, o) => { D.set(path, o?.merge || o?.mergeFields ? { ...D.get(path), ...x } : x); } });
  const collection = p => { let f = () => true; const c = { where: (k, _, v) => { f = x => x[k] === v; return c; }, get: async () => ({ docs: [...D].filter(([k, v]) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/') && f(v)).map(([k, v]) => ({ id: k.split('/').pop(), data: () => v })) }) }; return c; };
  const db = { doc, collection, batch: () => { const w = []; return { set: (...a) => w.push(a), commit: async () => { for (const [r, x, o] of w) await r.set(x, o); } }; } };
  const cols = ['id', 'stage', 'caption', 'publish_date', 'post_link'], row = (o, v) => D.set(`${B}/rows/r${o}`, { s: 'الأفكار', o, v }); row(1, cols); row(2, ['F1', 'published', '', '', 'https://www.instagram.com/p/AB1/']); row(3, ['F2', 'ready', '', '', '']);
  D.set(`${B}/results/F1`, { stars: 4 });
  {
    let feed = { accounts: 2, errors: [], posts: [post('instagram', '1', { url: 'https://www.instagram.com/p/AB1/' }), post('youtube', 'AAAAAAAAAAA')] };
    const run = R.resultsRunner({ db, WS: 'w', fetchPosts: async () => feed });
    assert.equal((await run.sync('b')).linked, 1); const f1 = () => D.get(`${B}/results/F1`); assert.equal(f1().stars, 4); assert.equal(JSON.parse(f1().social.posts)[0].how, 'link');
    assert.deepEqual(await run.sync('b'), { fresh: true });
    await run.link('b', 'youtube:AAAAAAAAAAA', 'F2', 'a@x.co'); assert.equal(JSON.parse(D.get(`${B}/results/F2`).social.posts)[0].how, 'manual'); assert.equal(D.get(`${B}/meta/postResults`).other, '[]');
    feed = { accounts: 2, errors: ['يوتيوب: وقع'], posts: [post('instagram', '1', { url: 'https://www.instagram.com/p/AB1/', views: 700 })] };
    await run.sync('b', { force: true }); assert.equal(JSON.parse(f1().social.posts)[0].views, 700); assert.equal(JSON.parse(D.get(`${B}/results/F2`).social.posts).length, 1);
    await run.link('b', 'youtube:AAAAAAAAAAA', null, 'a@x.co'); assert.equal(D.get(`${B}/results/F2`).social.posts, '[]'); assert.equal(JSON.parse(D.get(`${B}/meta/postResults`).other).length, 1);
    await assert.rejects(run.link('b', 'youtube:zzz', 'F2'), /مش موجود/); await assert.rejects(run.link('b', 'instagram:1', 'F9'), /القطعة/);
  }
});
