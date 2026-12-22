// سحب أرقام الفيديوهات والحسابات + قوة البلوجر — كله بصفحات وأرقام وهمية (من غير نت)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/video-stats.js';
import * as M from '../src/influencers-model.js';

const tt = scope => `<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: scope })}</script></html>`;

test('المنصة من اللينك والأرقام المختصرة', () => {
  assert.equal(V.platformOf('https://www.tiktok.com/@x/video/1'), 'tiktok');
  assert.equal(V.platformOf('https://youtu.be/abc'), 'youtube');
  assert.equal(V.platformOf('https://www.instagram.com/reel/abc/'), 'instagram');
  assert.equal(V.platformOf('https://www.snapchat.com/spotlight/abc'), 'snapchat');
  assert.equal(V.platformOf('https://example.com'), null);
  assert.equal(V.compact('1.2K'), 1200);
  assert.equal(V.compact('3M'), 3000000);
  assert.equal(V.compact('12 ألف'), 12000);
  assert.equal(V.compact('1,234'), 1234);
});

test('تيك توك: أرقام الفيديو والمتابعين وتاريخ النشر', () => {
  const html = tt({ 'webapp.video-detail': { itemInfo: { itemStruct: { createTime: '1766275200', author: { uniqueId: 'lulu' }, authorStats: { followerCount: 3313 },
    stats: { playCount: 15400, diggCount: 820, commentCount: 41, shareCount: 12, collectCount: 30 } } } } });
  const r = V.parseTikTok(html);
  assert.deepEqual([r.views, r.likes, r.comments, r.shares, r.saves, r.followers, r.author], [15400, 820, 41, 12, 30, 3313, 'lulu']);
  assert.equal(r.postedAt, '2025-12-21');
  assert.equal(V.parseTikTok('<html></html>'), null);
});

test('تيك توك: صفحة الحساب ومتوسط اللايكات', () => {
  const r = V.parseTikTokProfile(tt({ 'webapp.user-detail': { userInfo: { user: { nickname: 'ورد', verified: false, privateAccount: false }, stats: { followerCount: 3700, heartCount: 52000, videoCount: 40 } } } }));
  assert.deepEqual([r.followers, r.likes, r.videos, r.avgLikes, r.private], [3700, 52000, 40, 1300, false]);
});

test('يوتيوب وإنستجرام وسناب', () => {
  const yt = V.parseYouTube('{"videoDetails":{"videoId":"a","viewCount":"98765"},"likeCount":"4321","ownerChannelName":"قناة","publishDate":"2026-12-01T00:00"}');
  assert.deepEqual([yt.views, yt.likes, yt.author, yt.postedAt], [98765, 4321, 'قناة', '2026-12-01']);
  const ig = V.parseInstagram('<meta property="og:description" content="1,234 likes, 56 comments - lulu on December 1, 2026">');
  assert.deepEqual([ig.likes, ig.comments, ig.author], [1234, 56, 'lulu']);
  const igp = V.parseInstagramProfile('<meta property="og:description" content="12.6K Followers, 300 Following, 210 Posts - see">');
  assert.deepEqual([igp.followers, igp.videos], [12600, 210]);
  const sc = V.parseSnapchat('<script id="__NEXT_DATA__" type="application/json">{"props":{"viewCount":"5000","shareCount":7,"commentCount":3}}</script>');
  assert.deepEqual([sc.views, sc.shares, sc.comments], [5000, 7, 3]);
});

test('fetchVideoStats: نجاح، رد غلط، ومنصة مش مدعومة', async () => {
  const ok = async () => ({ ok: true, status: 200, text: async () => tt({ 'webapp.video-detail': { itemInfo: { itemStruct: { stats: { playCount: 10, diggCount: 2 } } } } }) });
  const r = await V.fetchVideoStats('https://www.tiktok.com/@x/video/1', { fetchImpl: ok });
  assert.equal(r.views, 10); assert.equal(r.error, null);
  const bad = await V.fetchVideoStats('https://www.tiktok.com/@x/video/1', { fetchImpl: async () => ({ ok: false, status: 403 }) });
  assert.match(bad.error, /403/);
  const x = await V.fetchVideoStats('https://example.com/v', { fetchImpl: ok });
  assert.ok(x.error);
  const p = await V.fetchProfileStats('tiktok', 'nobody', { fetchImpl: async () => ({ ok: false, status: 404 }) });
  assert.equal(p.error, 'الحساب مش موجود');
});

test('الرقم المكتوب بالإيد بيغلب السحب، ومجموع فيديوهات التعاون', () => {
  assert.equal(M.vval({ views: '', auto: { views: 500 } }, 'views'), 500);
  assert.equal(M.vval({ views: 700, auto: { views: 500 } }, 'views'), 700);
  const c = { videos: [{ url: 'https://a', auto: { views: 1000, likes: 100 } }, { url: 'https://b', views: 3000, auto: { likes: 50 } }], results: {} };
  const m = M.collabMetrics(c);
  assert.deepEqual([m.videos, m.views, m.likes, m.comments], [2, 4000, 150, null]);
  assert.equal(M.collabMetrics({ ...c, results: { views: 9 } }).views, 9);
  assert.equal(M.videosOf({ contentUrl: 'https://old' })[0].url, 'https://old');
});

test('قوة البلوجر: من الفيديوهات ومن صفحة الحساب', () => {
  const p = { id: 'p1', platforms: { tiktok: { followers: 10000 } } };
  const collabs = [{ id: 'c1', personId: 'p1', stage: 'published', videos: [{ url: 'https://a', auto: { views: 30000, likes: 2400, comments: 300 } }, { url: 'https://b', auto: { views: 50000, likes: 4000, comments: 500 } }] }];
  const s = M.strengthOf(p, collabs);
  assert.equal(s.videos, 2); assert.equal(s.medianViews, 40000); assert.equal(s.engagement, 9); assert.equal(s.reach, 400);
  assert.equal(s.level.id, 'strong');
  const q = { id: 'p2', platforms: { tiktok: { followers: 3700, avgLikes: 1300 } } };
  const t = M.strengthOf(q, []);
  assert.ok(t.fromProfile); assert.equal(t.avgLikes, 1300); assert.equal(M.engagementOf(q, []), 35.1); assert.equal(t.level.id, 'strong');
  assert.equal(M.strengthOf({ id: 'p3' }, []).level, null);
});
