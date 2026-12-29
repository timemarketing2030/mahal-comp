import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, listAll, buildSchedule, whenFmt, statusMap, netName, statusAr, cancelPosts, canCancel, failReasons } from '../src/oneup.js';

const owned = [
  { id: 'UCyt', type: 'YouTube', categoryId: '1' },
  { id: '785', type: 'Facebook', categoryId: '1' },
  { id: '178', type: 'Instagram', categoryId: '1' },
  { id: 'li9', type: 'LinkedIn', categoryId: '2' },
];
const fake = routes => async (url, init = {}) => {
  const u = new URL(url), path = u.pathname.split('/').pop();
  const r = routes[path];
  const params = init.body ? Object.fromEntries(init.body) : Object.fromEntries(u.searchParams);
  const out = typeof r === 'function' ? r(params) : r;
  return { ok: out.status ? out.status < 400 : true, status: out.status || 200, json: async () => out.body ?? out };
};

test('المجموعات وحساباتها من OneUp', async () => {
  const fetchFn = fake({
    listcategory: { message: 'OK', error: false, data: [{ id: 196343, category_name: 'ard al ajdad', isPaused: 0 }] },
    listcategoryaccount: p => ({ error: false, data: p.category_id === '196343'
      ? [{ category_id: 196343, social_network_name: '@ajdad2030', social_network_id: 'UCyn', social_network_type: 'YouTube' }] : [] }),
  });
  const r = await listAll('k', { fetchFn });
  assert.deepEqual(r, [{ id: '196343', name: 'ard al ajdad', paused: false, accounts: [{ id: 'UCyn', name: '@ajdad2030', type: 'YouTube' }] }]);
});

test('مفتاح غلط بيرجّع رسالة واضحة', async () => {
  const fetchFn = fake({ listcategory: { status: 401, body: { error: true, message: 'Invalid API key' } } });
  await assert.rejects(() => call('listcategory', { apiKey: 'x' }, { fetchFn }), /مفتاح OneUp مش شغال/);
});

test('الجدولة: حسابات البراند بس، ومجموعة واحدة لكل طلب', () => {
  assert.throws(() => buildSchedule({ accountIds: ['nope'], text: 'x', when: '2026-12-24T19:30' }, owned), /مش تبع البراند/);
  assert.throws(() => buildSchedule({ accountIds: ['UCyt'], text: 'x', when: '2026-12-24T19:30' }, owned), /محتاجين صورة أو فيديو/);
  assert.throws(() => buildSchedule({ accountIds: ['UCyt'], text: 'x', kind: 'video', media: ['https://a/v.mp4'], when: '2026-12-24T19:30' }, owned), /عنوان/);
  assert.throws(() => buildSchedule({ accountIds: ['785'], text: 'x', kind: 'video', media: ['http://a/v.mp4'], when: '2026-12-24T19:30' }, owned), /https/);
  const jobs = buildSchedule({ accountIds: ['UCyt', '785', 'li9'], text: 'سالفة العود', title: 'مجلس أصيل', kind: 'video', media: ['https://x/v.mp4'], when: '2026-12-24T19:30', draft: true }, owned);
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].path, 'schedulevideopost');
  assert.equal(jobs[0].params.category_id, '1');
  assert.equal(jobs[0].params.social_network_id, '["UCyt","785"]');
  assert.equal(jobs[0].params.scheduled_date_time, '2026-12-24 19:30');
  assert.equal(jobs[0].params.isDraftPost, 'true');
  assert.deepEqual(jobs[0].params.youtube, { privacy: 'public', is_short: true, made_for_kids: false });
  assert.equal(jobs[1].params.social_network_id, '["li9"]');
});

test('صور متعددة بتتفصل بـ ~~ وبتتبعت POST', async () => {
  const [j] = buildSchedule({ accountIds: ['178'], text: 'x', kind: 'image', media: ['https://a/1.jpg', 'https://a/2.jpg'], when: '2026-12-24 08:05' }, owned);
  assert.equal(j.params.image_url, 'https://a/1.jpg~~https://a/2.jpg');
  let sent;
  const fetchFn = async (url, init) => { sent = { url, method: init.method, body: Object.fromEntries(init.body) }; return { ok: true, json: async () => ({ error: false, post_ids: [5, 6] }) }; };
  const r = await call(j.path, { apiKey: 'k', ...j.params }, { method: 'POST', fetchFn });
  assert.deepEqual(r.post_ids, [5, 6]);
  assert.equal(sent.method, 'POST');
  assert.equal(sent.body.apiKey, 'k');
  assert.equal(sent.body.isDraftPost, undefined);
});

test('الميعاد والحالة والأسماء', () => {
  assert.equal(whenFmt('2026-12-24T19:30'), '2026-12-24 19:30');
  assert.throws(() => whenFmt('بكرة'));
  assert.deepEqual(statusMap([{ post_id: 5, isPublished: 'Published' }, { post_id: 6 }, { post_id: 7, isPublished: 'Unknown' }]), { 5: 'Published', 6: 'Scheduled' });
  assert.equal(netName('SnapChat'), 'سناب');
  assert.equal(statusAr('Published'), 'اتنشر');
});

test('خصائص النشر: ستوري، ريل من غير شبكة البروفايل، ومكان سناب', () => {
  const own = [...owned, { id: 'sn1', type: 'Snapchat', categoryId: '1' }];
  const v = { text: 'x', kind: 'video', media: ['https://x/v.mp4'], when: '2026-12-24T19:30' };
  const reel = buildSchedule({ ...v, accountIds: ['178', 'sn1'], igFeed: false, snap: 'both' }, own)[0].params;
  assert.deepEqual(reel.instagram, { addToFeed: 0 });
  assert.deepEqual(reel.snapchat, { isStory: true, isSpotLight: true });
  assert.equal(buildSchedule({ ...v, accountIds: ['178'], igFeed: true }, own)[0].params.instagram, undefined);
  assert.deepEqual(buildSchedule({ ...v, accountIds: ['sn1'], snap: 'spot' }, own)[0].params.snapchat, { isStory: false, isSpotLight: true });
  const st = buildSchedule({ ...v, accountIds: ['178', '785'], story: true, igFeed: false, aiGenerated: true }, own)[0].params;
  assert.deepEqual(st.instagram, { is_ai_generated: true, isStory: true });
  assert.deepEqual(st.facebook, { isStory: true });
});

test('الإلغاء: المتجدول والمسودة بس، واللي OneUp رفضه بيفضل بحالته', async () => {
  const asked = [], fetchFn = fake({ deletescheduledpost: p => { asked.push(p.post_id); return p.post_id === '2' ? { status: 400, body: { error: true, message: 'Post not found' } } : { error: false, data: [] }; } });
  const r = await cancelPosts('k', { 1: 'Scheduled', 2: 'Draft', 3: 'Published' }, { fetchFn });
  assert.deepEqual(asked, ['1', '2']); assert.deepEqual(r.status, { 1: 'Cancelled', 2: 'Draft', 3: 'Published' }); assert.match(r.errors[0], /not found/);
  assert.ok(!canCancel('Cancelled') && !canCancel('Failed')); assert.equal(statusAr('Cancelled'), 'اتلغى');
});
test('سبب الفشل من OneUp للمنشورات بتاعتنا بس', async () => {
  const fetchFn = fake({ getfailedposts: { error: false, data: [{ post_id: 7, fail_reason: 'Video too short' }, { post_id: 8, fail_reason: 'x' }] } });
  assert.deepEqual(await failReasons('k', ['7'], { fetchFn }), { 7: 'Video too short' });
});
