import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/social.js';
import * as M from '../../src/modules/social/model.js';

// ردود وهمية حسب المسار. كل نداء بيتسجل عشان نتأكد إن التوكن في الهيدر مش في الرابط
const net = routes => { const calls = [], fetchFn = async (url, init = {}) => { const u = new URL(url); calls.push({ u, init });
  const hit = Object.entries(routes).find(([k]) => u.pathname.endsWith(k)); const v = hit ? (typeof hit[1] === 'function' ? hit[1](u, init) : hit[1]) : { status: 404, body: { error: { message: 'no route ' + u.pathname } } };
  const st = v.status || 200, b = v.body ?? v; return { ok: st < 400, status: st, text: async () => typeof b === 'string' ? b : JSON.stringify(b) }; }; return { calls, fetchFn }; };
const ago = d => new Date(Date.now() - d * 864e5).toISOString();
const tok = { accessToken: 'SECRET', pageId: '10' };

test('الربط: ميتا بترجّع الصفحة وإنستجرام المربوط بيها، كل واحد بتوكن الصفحة', async () => {
  const f = net({ '/oauth/access_token': { access_token: 'U' }, '/me/accounts': { data: [{ id: '10', name: 'صفحة', access_token: 'P', instagram_business_account: { id: '20', username: 'shop' } }, { id: '11', name: 'من غير صلاحية' }] } });
  const r = await S.connect('meta', 'code', 'sec', f);
  assert.deepEqual(r.map(a => [a.net, a.id, a.name, a.token.accessToken, a.token.pageId]), [['facebook', '10', 'صفحة', 'P', '10'], ['instagram', '20', '@shop', 'P', '10']]);
  assert.ok(f.calls.every(c => !/sec|=U/.test(c.u.search)));
});
test('الربط: ميتا محتاجة رقم تكوين، ويوتيوب بصلاحية قراية ورد', () => {
  assert.throws(() => S.authUrl('meta', 's', {}), /تكوين/);
  assert.match(S.authUrl('meta', 's', { configId: '123456789' }), /config_id=123456789/);
  assert.match(S.authUrl('youtube', 's'), /youtube\.force-ssl/);
  assert.match(S.authUrl('tiktok', 's'), /comment\.list/);
});
test('إنستجرام بدخول الحساب نفسه: من غير صفحة فيسبوك، وبتكوين لوحده', async () => {
  const u = new URL(S.authUrl('instagram', 's', { configId: '987654321' }));
  assert.equal(u.host, 'www.facebook.com'); assert.equal(u.searchParams.get('config_id'), '987654321'); assert.equal(u.searchParams.get('prompt'), 'login');
  assert.throws(() => S.authUrl('instagram', 's', {}), /تكوين/); assert.equal(new URL(S.authUrl('meta', 's', { configId: '123456789' })).searchParams.get('prompt'), null);
  const f = net({ '/oauth/access_token': { access_token: 'U' }, '/me/permissions': { data: [{ permission: 'instagram_basic', status: 'granted' }, { permission: 'instagram_content_publish', status: 'declined' }] }, '/me/assigned_instagram_accounts': { data: [{ id: '20', username: 'shop' }] } });
  const r = await S.connect('instagram', 'code', 'sec', f);
  assert.deepEqual(r, [{ net: 'instagram', conn: 'instagram', id: '20', name: '@shop', token: { accessToken: 'U', pageId: null }, canPublish: false }]);
  assert.ok(f.calls.filter(c => !c.u.pathname.endsWith('/debug_token')).every(c => !/sec|=U/.test(c.u.search))); // debug_token عند ميتا مابياخدش التوكن غير في الرابط
  await assert.rejects(S.connect('instagram', 'code', 'sec', net({ '/oauth/access_token': { access_token: 'U' }, '/me/permissions': { data: [] }, '/me/assigned_instagram_accounts': { data: [] } })), /بيزنس/);
});
test('إنستجرام بدخول الحساب نفسه: القايمة مرفوضة = الحساب بيتقري من الموافقة، ولو الصلاحية ناقصة الرسالة بتقول اللي وصل', async () => {
  const no = { status: 400, body: { error: { code: 100, message: '(#100) Requires instagram_basic permission to manage the object' } } }, base = { '/oauth/access_token': { access_token: 'U' }, '/me/permissions': { data: [] }, '/me/assigned_instagram_accounts': no };
  const r = await S.connect('instagram', 'code', 'sec', net({ ...base, '/debug_token': { data: { scopes: ['instagram_basic', 'instagram_content_publish'], granular_scopes: [{ scope: 'instagram_basic', target_ids: ['20'] }] } }, '/20': { id: '20', username: 'shop' } }));
  assert.deepEqual(r.map(a => [a.id, a.name, a.canPublish]), [['20', '@shop', true]]);
  await assert.rejects(S.connect('instagram', 'code', 'sec', net({ ...base, '/debug_token': { data: { scopes: ['public_profile'] } } })), /public_profile.*توكن المختبِر/);
  await assert.rejects(S.connect('instagram', 'code', 'sec', net(base)), /instagram_basic/);
  await assert.rejects(S.connect('instagram', 'code', 'sec', net({ ...base, '/debug_token': { data: { is_valid: true, scopes: [] } } })), /ولا صلاحية/);
});
test('إنستجرام بتوكن المختبِر: بيتراجع عند ميتا قبل ما يتحفظ', async () => {
  const T = 'E'.repeat(60), app = new URL(S.authUrl('instagram', 's', { configId: '987654321' })).searchParams.get('client_id'), dbg = o => ({ data: { is_valid: true, app_id: app, scopes: ['instagram_basic'], ...o } }), list = { data: [{ id: '20', username: 'shop' }] };
  const r = await S.connectToken('instagram', ` ${T} `, 'sec', net({ '/debug_token': dbg(), '/me/assigned_instagram_accounts': list }));
  assert.deepEqual(r, [{ net: 'instagram', conn: 'instagram', id: '20', name: '@shop', token: { accessToken: T, pageId: null }, canPublish: false }]);
  await assert.rejects(S.connectToken('instagram', T, 'sec', net({ '/debug_token': dbg({ app_id: '1' }), '/me/assigned_instagram_accounts': list })), /تطبيق تاني/);
  await assert.rejects(S.connectToken('instagram', T, 'sec', net({ '/debug_token': dbg({ is_valid: false }) })), /خلص/);
  await assert.rejects(S.connectToken('instagram', T, 'sec', net({ '/debug_token': dbg({ scopes: [] }), '/me/assigned_instagram_accounts': { data: [] } })), /ولا صلاحية/);
  await assert.rejects(S.connectToken('instagram', 'قصير', 'sec', net({})), /مش مظبوط/); await assert.rejects(S.connectToken('tiktok', T, 'sec', net({})), /مابتتربطش/);
});
test('إنستجرام بدخول الحساب نفسه: الرسايل على رقم الحساب مش الصفحة', async () => {
  const f = net({ '/20/conversations': { data: [{ id: 'c1', participants: { data: [{ id: '20', username: 'shop' }, { id: '77', username: 'ali' }] }, messages: { data: [{ message: 'هلا', from: { id: '77' } }] } }] }, '/c1': { participants: { data: [{ id: '20' }, { id: '77' }] } }, '/20/messages': { message_id: 'z' } });
  const a = { net: 'instagram', id: '20', name: '@shop' }, t = { accessToken: 'SECRET', pageId: null };
  const c = await S.conversations(a, t, f); assert.deepEqual(c.items.map(x => [x.name, x.mine]), [['ali', false]]);
  await S.sendMessage(a, t, 'c1', 'أهلا', f); assert.equal(JSON.parse(f.calls.at(-1).init.body).recipient.id, '77');
});
test('كل حساب إنستجرام بيظهر تحت طريقة ربطه بس، والقديم تحت الصفحة', () => {
  assert.equal(S.connFor({ net: 'instagram' }), 'meta'); assert.equal(S.connFor({ net: 'instagram', conn: 'instagram' }), 'instagram');
  assert.equal(S.connFor({ net: 'facebook', conn: 'instagram' }), 'meta'); assert.equal(S.connFor({ net: 'tiktok' }), 'tiktok');
});
test('يوتيوب: أرقام الفترتين من التحليلات والمنشورات في فترتها بس', async () => {
  const vids = { a: 2, b: 40, c: 100 };
  const f = net({ '/channels': { items: [{ statistics: { subscriberCount: '50' }, contentDetails: { relatedPlaylists: { uploads: 'UU' } } }] }, '/playlistItems': { items: Object.keys(vids).map(videoId => ({ contentDetails: { videoId } })) },
    '/videos': { items: Object.entries(vids).map(([id, d]) => ({ id, snippet: { title: id, publishedAt: ago(d) }, statistics: { viewCount: '10', likeCount: '2', commentCount: '1' } })) },
    '/reports': u => ({ columnHeaders: ['views', 'likes', 'comments', 'shares', 'subscribersGained', 'subscribersLost'].map(name => ({ name })), rows: [Date.parse(u.searchParams.get('endDate')) > Date.now() - 5 * 864e5 ? [100, 10, 5, 5, 8, 2] : [50, 5, 2, 3, 1, 1]] }) });
  const r = await S.accountStats({ net: 'youtube', id: 'UC1', name: 'ق' }, tok, 30, f);
  assert.equal(r.followers, 50); assert.deepEqual(r.metrics.views, { cur: 100, prev: 50 }); assert.deepEqual(r.metrics.newFollowers, { cur: 6, prev: 0 });
  assert.deepEqual(r.metrics.posts, { cur: 1, prev: 1 }); assert.deepEqual(r.metrics.engagement, { cur: 20, prev: 10 }); assert.deepEqual(r.posts.map(p => p.id), ['a']);
  assert.ok(f.calls.every(c => c.init.headers.Authorization === 'Bearer SECRET' && !c.u.search.includes('SECRET')));
});
test('إنستجرام: لو ميتا رفضت رقم واحد الباقي بيفضل، والمدى مايتجمعش في 90 يوم', async () => {
  const f = net({ '/20/insights': u => { const m = u.searchParams.get('metric'); if (m.includes('saves')) return { status: 400, body: { error: { code: 100, message: 'bad metric' } } }; if (m === 'follower_count') return { data: [{ values: [{ value: 3 }, { value: 4 }] }] }; return { data: m.split(',').map(name => ({ name, total_value: { value: 7 } })) }; },
    '/20/media': { data: [{ id: 'p', media_type: 'VIDEO', caption: 'x', timestamp: ago(3), like_count: 5, comments_count: 1, insights: { data: [{ name: 'views', values: [{ value: 60 }] }] } }] }, '/20': { followers_count: 900 } });
  const a = { net: 'instagram', id: '20', name: '@s' }, r = await S.accountStats(a, tok, 30, f);
  assert.equal(r.metrics.views.cur, 7); assert.equal(r.metrics.reach.cur, 7); assert.equal(r.metrics.newFollowers.cur, 7); assert.equal(r.posts[0].views, 60);
  const q = await S.accountStats(a, tok, 90, f); assert.equal(q.metrics.views.cur, 21); assert.equal(q.metrics.reach, undefined);
});
test('التعليقات: تعليقاتنا مش بتتحسب، والمتردّ عليه بيتعلّم', async () => {
  const C = (id, u, extra = {}) => ({ id, text: 't' + id, username: u, timestamp: ago(1), ...extra });
  const f = net({ '/20/media': { data: [{ id: 'p', caption: 'منشور', permalink: 'https://x/p', username: 'shop', comments: { data: [C('1', 'ali', { replies: { data: [C('9', 'shop')] } }), C('2', 'mona'), C('3', 'shop')] } }] } });
  const r = await S.accountComments({ net: 'instagram', id: '20', name: '@shop' }, tok, f);
  assert.deepEqual(r[0].comments.map(c => [c.id, c.replied]), [['1', true], ['2', false]]); assert.equal(M.waiting(r), 1);
});
test('الرسايل: المستلم من المحادثة نفسها، ومهلة 24 ساعة رسالتها واضحة', async () => {
  const conv = { participants: { data: [{ id: '10', name: 'الصفحة' }, { id: '77', name: 'عميل' }] }, messages: { data: [{ id: 'm2', message: 'ب', from: { id: '10' }, created_time: ago(0) }, { id: 'm1', message: 'أ', from: { id: '77' }, created_time: ago(1) }] } };
  const a = { net: 'facebook', id: '10', name: 'ص' }, f = net({ '/t_1': conv, '/10/messages': { message_id: 'z' } });
  assert.deepEqual((await S.messages(a, tok, 't_1', f)).map(m => [m.text, m.mine]), [['أ', false], ['ب', true]]);
  await S.sendMessage(a, tok, 't_1', 'أهلا', f); assert.equal(JSON.parse(f.calls.at(-1).init.body).recipient.id, '77');
  await assert.rejects(S.sendMessage(a, tok, 't_1', 'x', net({ '/t_1': conv, '/10/messages': { status: 400, body: { error: { code: 10, error_subcode: 2534022, message: 'outside of allowed window' } } } })), e => e.kind === 'window');
  await assert.rejects(S.messages(a, tok, '../me', f), /مش محددة/);
});
test('أخطاء الربط: توكن ملغي = محتاج ربط، وصلاحية ناقصة = لسه ماسمحتش', () => {
  assert.equal(S.metaError({ code: 190 }).kind, 'auth'); assert.equal(S.metaError({ code: 10, message: 'x' }).kind, 'perm');
});
test('تيك توك: التوكن بيتجدد لما يقرب يخلص بس', async () => {
  const f = net({ '/tt_user/oauth2/refresh_token/': { code: 0, data: { access_token: 'N', refresh_token: 'R2', expires_in: 86400 } } });
  assert.equal((await S.freshToken('tiktok', { accessToken: 'A', refreshToken: 'R', expiresAt: Date.now() + 1e7 }, 's', f)).accessToken, 'A');
  const t = await S.freshToken('tiktok', { accessToken: 'A', refreshToken: 'R', expiresAt: 1 }, 's', f); assert.equal(t.accessToken, 'N'); assert.equal(t.refreshed, true);
});
test('سناب من البروفايل العام', async () => {
  assert.equal(S.cleanUser('https://www.snapchat.com/add/my.shop?x=1'), 'my.shop'); assert.equal(S.cleanUser('a b'), null);
  assert.equal((await S.publicStats('snapchat', 'my.shop', net({ '/add/my.shop': { body: '{"subscriberCount":"1.2K"}' } }))).followers, 1200);
  assert.ok((await S.publicStats('snapchat', 'my.shop', net({ '/add/my.shop': { body: '<html>' } }))).error);
});
test('سناب من OneUp: باقة Basic = اللي اتنشر من OneUp بس، والاسم المتكرر مابيتخمّنش', async () => {
  const now = Date.parse('2026-12-22T12:00:00Z'), plan = { status: 403, body: { success: false, message: 'Analytics isn’t included in the Basic plan. Upgrade your OneUp plan' } };
  const row = (id, u, at) => ({ post_id: id, social_network_username: u, content: 'عنوان~~~نص', created_at: at, video_url: 'https://x/v.mp4', content_image: 'NA' });
  const f = net({ '/snapchat/overview': plan, '/snapchat/posts': plan, '/getpublishedposts': { error: false, data: [row(1, '@My.Shop', '2026-12-20 16:30:00'), row(2, 'other', '2026-12-20 16:30:00'), row(3, 'my.shop', '2026-10-01 16:30:00')] } });
  const r = await S.snapOneup({ id: 's1', name: 'المتجر' }, { apiKey: 'K', user: 'my.shop' }, 30, { ...f, now });
  assert.deepEqual(r.posts.map(p => [p.id, p.at, p.kind]), [['1', '2026-12-20T13:30:00.000Z', 'video']]); assert.equal(r.error, undefined); assert.match(r.note, /Basic/); assert.equal(M.score(r, 30).value, null);
  assert.equal((await S.snapOneup({ id: 's1', name: 'my.shop' }, { apiKey: 'K', others: ['My.Shop'] }, 30, { ...f, now })).posts.length, 0);
});
test('سناب من OneUp: الباقة اللي فيها التحليلات بترجّع الأرقام', async () => {
  const m = (key, a, b) => ({ key, value_current_period: a, value_last_period: b });
  const f = net({ '/snapchat/overview': { success: true, data: { total_followers: 8500, metrics: [m('posts', 1, 2), m('views', 100, 50), m('likes', 5, 4), m('comments', 1, 0), m('shares', 2, 1)] } },
    '/snapchat/posts': { success: true, data: { posts: [{ id: 'a', media_type: 'VIDEO', text: 'x', permalink: 'https://s/a', timestamp: '2026-12-20 12:00:00', stats: { views: 100, likes: 5, comments: 1, shares: 2 } }] } } });
  const r = await S.snapOneup({ id: 's1', name: 'my.shop' }, { apiKey: 'K' }, 30, f);
  assert.equal(r.followers, 8500); assert.deepEqual(r.metrics.engagement, { cur: 8, prev: 5 }); assert.equal(r.posts[0].engagement, 8); assert.equal(r.public, false);
  const bad = await S.snapOneup({ id: 's1', name: 'my.shop' }, { apiKey: 'K' }, 30, net({ '/snapchat/overview': { status: 500, body: {} }, '/snapchat/posts': { status: 500, body: {} } })); assert.match(bad.error, /OneUp/); assert.ok(!bad.error.includes('K'));
});

const acc = (o = {}) => ({ net: 'instagram', followers: 1000, posts: [], metrics: { posts: { cur: 13, prev: 10 }, views: { cur: 100, prev: 100 }, engagement: { cur: 10, prev: 10 }, newFollowers: { cur: 30, prev: 5 } }, ...o });
test('التقييم: موزون ومن غير أرقام كفاية مفيش درجة', () => {
  assert.equal(M.score(acc(), 30).value, 75); // 30 كاملة + نص 25 + نص 25 + 20 كاملة
  assert.equal(M.score(acc({ public: true, metrics: {} }), 30).value, null);
});
test('المجموع: المقارنة من المنصات اللي عندها الفترتين بس', () => {
  const t = M.totals([acc(), acc({ followers: null, metrics: { views: { cur: 500, prev: null } } })]);
  assert.equal(t.views.cur, 600); assert.equal(t.views.change, 0); assert.equal(t.followers, 1000);
});
test('الاقتراحات: من أرقام كفاية بس، وكل واحد معاه سببه', () => {
  const P = (kind, views, i) => ({ kind, views, text: 'م' + i, at: ago(i + 1) });
  const s = M.suggestions([acc({ metrics: { posts: { cur: 6 }, views: { cur: 50, prev: 100 } }, posts: [P('video', 900, 0), P('video', 100, 1), P('video', 110, 2), P('image', 30, 3), P('image', 40, 4), P('image', 35, 5)] })], 30);
  assert.deepEqual(s.map(x => x.icon), ['📉', '📅', '🎬', '🏆']); assert.ok(s.every(x => x.why));
  assert.equal(M.suggestions([acc({ error: 'x', metrics: { posts: { cur: 0 } } })], 30).length, 0);
});
