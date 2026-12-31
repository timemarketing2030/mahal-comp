import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChatId, dmId, canChat, chatRecipients, canMakeGroup, cleanSticker } from '../src/chat.js';
import * as chat from '../src/chat.js';

const owner = { email: 'o@x.com', isOwner: true };
const sales = { email: 's@x.com', brands: { a: { modules: { sales: 'agent' } } } };
const bm = { email: 'm@x.com', brands: { a: { manager: true, modules: {} } } };
const other = { email: 'z@x.com', brands: { b: { modules: { ads: 'manager' } } } };
const team = [owner, sales, bm, other];

test('parseChatId', () => {
  assert.deepEqual(parseChatId('all'), { kind: 'channel', scope: 'all' });
  assert.equal(parseChatId('bm~a~sales').module, 'sales');
  assert.equal(parseChatId('dm~b@x~a@x'), null); // لازم مترتبين
  assert.equal(parseChatId(dmId('b@x', 'a@x')).kind, 'dm');
  assert.equal(parseChatId('x~y'), null);
});

test('canChat حسب الصلاحية', () => {
  assert.ok(canChat(sales, 'all'));
  assert.ok(canChat(sales, 'b~a'));
  assert.ok(!canChat(sales, 'b~b'));
  assert.ok(canChat(sales, 'bm~a~sales'));
  assert.ok(!canChat(sales, 'bm~a~ads'));
  assert.ok(canChat(bm, 'bm~a~ads')); // مدير البراند يشوف كل أقسامه
  assert.ok(canChat(owner, 'bm~b~ads'));
  assert.ok(canChat(sales, dmId('s@x.com', 'o@x.com')));
  assert.ok(!canChat(other, dmId('s@x.com', 'o@x.com')));
  assert.ok(canChat(other, 'g~abcdef12', { members: ['z@x.com'] }));
  assert.ok(!canChat(sales, 'g~abcdef12', { members: ['z@x.com'] }));
});

test('chatRecipients: من غير الباعت والكاتمين', () => {
  assert.deepEqual(chatRecipients(team, 'bm~a~sales', null, 's@x.com'), ['o@x.com', 'm@x.com']);
  assert.deepEqual(chatRecipients(team, 'all', null, 'o@x.com', new Set(['m@x.com'])), ['s@x.com', 'z@x.com']);
});

test('canMakeGroup', () => {
  assert.ok(canMakeGroup(owner) && canMakeGroup(bm) && canMakeGroup(other));
  assert.ok(!canMakeGroup(sales));
});

test('cleanSticker', () => {
  assert.equal(cleanSticker('1f602'), '1f602');
  assert.equal(cleanSticker('1f44d_1f3fb'), '1f44d_1f3fb');
  assert.equal(cleanSticker('../x'), '');
});

import { toggleReaction, replyOf, canEditMsg, canDeleteMsg } from '../src/chat.js';
test('toggleReaction: يزوّد ويشيل ويرفض الغريب', () => {
  let r = toggleReaction({}, '👍', 'a@x.com');
  assert.deepEqual(r, { '👍': ['a@x.com'] });
  r = toggleReaction(r, '👍', 'b@x.com');
  assert.deepEqual(r['👍'], ['a@x.com', 'b@x.com']);
  r = toggleReaction(r, '👍', 'a@x.com');
  assert.deepEqual(r, { '👍': ['b@x.com'] });
  assert.deepEqual(toggleReaction(r, '👍', 'b@x.com'), {});
  assert.equal(toggleReaction({}, '🍕', 'a@x.com'), null);
  assert.deepEqual(toggleReaction({ hack: ['x'] }, '🔥', 'a@x.com'), { '🔥': ['a@x.com'] });
});
test('replyOf: نسخة قصيرة ومفيش رد على رسالة ممسوحة', () => {
  assert.deepEqual(replyOf('m1', { name: 'سارة', text: 'x'.repeat(200) }), { id: 'm1', name: 'سارة', text: 'x'.repeat(120) });
  assert.equal(replyOf('m1', { deleted: true, text: '' }), null);
  assert.equal(replyOf('m1', { name: 'a', sticker: '1f602', text: '' }).text, '🎭 ستيكر');
});
test('تعديل ومسح الرسايل', () => {
  const me = { email: 'a@x.com' }, boss = { email: 'o@x.com', isOwner: true };
  const now = Date.now(), m = { from: 'a@x.com', text: 'hi', at: new Date(now - 1000).toISOString() };
  assert.equal(canEditMsg(me, m, now), true);
  assert.equal(canEditMsg(boss, m, now), false);
  assert.equal(canEditMsg(me, { ...m, at: new Date(now - 8 * 86400000).toISOString() }, now), false);
  assert.equal(canEditMsg(me, { ...m, at: new Date(now - 3 * 86400000).toISOString() }, now), true);
  assert.equal(canDeleteMsg(me, m), true);
  assert.equal(canDeleteMsg(boss, m), true);
  assert.equal(canDeleteMsg({ email: 'z@x.com' }, m), false);
  assert.equal(canDeleteMsg(me, { ...m, deleted: true }), false);
});

import { checkUpload, cleanFile, cleanFileName, canPin } from '../src/chat.js';
test('المرفقات: الحجم والنوع واللينك', () => {
  assert.equal(checkUpload({ name: 'a.jpg', type: 'image/jpeg', size: 1000 }), '');
  assert.match(checkUpload({ name: 'a.jpg', type: 'image/jpeg', size: 11 * 1024 * 1024 }), /10/);
  assert.match(checkUpload({ name: 'x.exe', type: 'application/octet-stream', size: 10 }), /مش مسموح/);
  assert.match(checkUpload({ name: 'x.png', type: 'image/svg+xml', size: 10 }), /مش مسموح/);
  assert.equal(cleanFileName('../../a/b.pdf'), '.._.._a_b.pdf');
  const b = 'bk.app', ok = `https://firebasestorage.googleapis.com/v0/b/${b}/o/${encodeURIComponent('chat/all/')}x.jpg?alt=media&token=abcdefabcdefabcdefabcdef`;
  assert.deepEqual(cleanFile({ url: ok, name: 'x.jpg', type: 'image/jpeg', size: 5, w: 10, h: 20 }, 'all', b), { url: ok, name: 'x.jpg', type: 'image/jpeg', size: 5, w: 10, h: 20 });
  assert.equal(cleanFile({ url: ok }, 'b~x', b), null); // محادثة تانية
  assert.equal(cleanFile({ url: 'https://evil.com/x' }, 'all', b), null);
});
test('مين يثبّت رسالة', () => {
  assert.equal(canPin({ email: 'a@x.com' }, 'dm~a@x.com~b@x.com'), true);
  assert.equal(canPin({ email: 'a@x.com' }, 'all'), false);
  assert.equal(canPin({ email: 'a@x.com', isAdmin: true }, 'all'), true);
});

import { meChat, taskCard, reminderText, lateDays, escalationTargets } from '../src/chat.js';
test('«تذكيراتي»: محادثة الشخص لوحده', () => {
  assert.equal(meChat('A@x.com'), 'me~a@x.com');
  assert.deepEqual(parseChatId('me~a@x.com'), { kind: 'me', members: ['a@x.com'] });
  assert.equal(parseChatId('me~bad'), null);
  assert.equal(canChat({ email: 'a@x.com' }, 'me~a@x.com'), true);
  assert.equal(canChat({ email: 'b@x.com', isOwner: true }, 'me~a@x.com'), false);
});
test('كارت المهمة ونص التذكير والتصعيد', () => {
  const t = { id: 't1', title: 'راجع الطلبات', due: '2026-12-20', assignee: 'a@x.com', assigneeName: 'علي', by: 'm@x.com', byName: 'منى', brandId: 'b1' };
  assert.equal(taskCard(t).due, '2026-12-20');
  assert.equal(taskCard({ ...t, due: 'x' }).due, null);
  assert.equal(lateDays('2026-12-20', '2026-12-23'), 3);
  assert.match(reminderText('escalate', t, { late: 3 }), /علي متأخر 3 يوم في مهمة من منى/);
  assert.match(reminderText('nudge', t, { from: 'اسلام' }), /اسلام بيفكّرك/);
  const members = [{ email: 'a@x.com' }, { email: 'm@x.com', brands: { b1: { manager: true } } }, { email: 'bm@x.com', brands: { b1: { manager: true } } }, { email: 'ad@x.com', isAdmin: true }];
  assert.deepEqual(escalationTargets(members, t), ['bm@x.com']);
  assert.deepEqual(escalationTargets(members.filter(m => m.email !== 'bm@x.com'), t), ['ad@x.com']);
  assert.deepEqual(escalationTargets(members, { ...t, brandId: null }), ['ad@x.com']);
});

test('كارت المهمة: الحالة والكلام وصلاحية الربط', () => {
  assert.equal(chat.taskCard({ id: 'a', title: 'x' }).state, 'open');
  assert.equal(chat.taskCard({ id: 'a', done: true }).state, 'done');
  assert.equal(chat.taskCard({ id: 'a', done: true, approvedAt: new Date() }).state, 'approved');
  assert.match(chat.taskTalkText('done', { note: 'الصور فوق' }), /خلّصت[\s\S]*الصور فوق[\s\S]*اعتمادك/);
  assert.match(chat.taskTalkText('rework', { note: 'غيّر الخلفية' }), /تعديل[\s\S]*غيّر الخلفية/);
  assert.match(chat.taskTalkText('approve'), /اعتمدت/);
  const t = { assignee: 'a@x', by: 'b@x' };
  assert.ok(chat.canTalkTask('a@x', t) && chat.canTalkTask('b@x', t) && chat.canTalkTask('c@x', t, true));
  assert.ok(!chat.canTalkTask('c@x', t) && !chat.canTalkTask('a@x', null));
});

test('رسالة صوتية: المدة بتتحفظ للصوت بس', () => {
  const url = `https://firebasestorage.googleapis.com/v0/b/bk/o/${encodeURIComponent('chat/all/')}v.webm?alt=media&token=abcdefghijklmnopqrstuvwxyz`;
  assert.equal(chat.cleanFile({ url, name: 'v.webm', type: 'audio/webm', size: 1000, dur: 12.4 }, 'all', 'bk').dur, 12);
  assert.equal(chat.cleanFile({ url, name: 'a.pdf', type: 'application/pdf', size: 1000, dur: 12 }, 'all', 'bk').dur, undefined);
  assert.equal(chat.checkUpload({ name: 'v.webm', type: 'audio/webm', size: 5000 }), '');
});

test('رجّعها مفتوحة: صاحب المهمة بس، وقبل الاعتماد', () => {
  const t = { assignee: 'a@x.co', by: 'b@x.co', done: true };
  assert.equal(chat.reopenBlock(t, 'a@x.co'), null);
  assert.ok(chat.reopenBlock(t, 'b@x.co')); assert.ok(chat.reopenBlock(null, 'a@x.co'));
  assert.ok(chat.reopenBlock({ ...t, done: false }, 'a@x.co')); assert.ok(chat.reopenBlock({ ...t, cancelled: true }, 'a@x.co'));
  assert.match(chat.reopenBlock({ ...t, approvedAt: new Date(), approvedByName: 'سعد' }, 'a@x.co'), /اتعتمد من سعد/);
});

test('رجّعها للاعتماد: اللي طلبها أو اللي اعتمدها أو مدير النظام، في أي وقت', () => {
  const t = { assignee: 'a@x.co', by: 'r@x.co', done: true, approvedBy: 'b@x.co', approvedAt: new Date(Date.now() - 40 * 864e5) };
  assert.equal(chat.unapproveBlock(t, 'b@x.co'), null); assert.equal(chat.unapproveBlock(t, 'r@x.co'), null); assert.equal(chat.unapproveBlock(t, 'c@x.co', true), null);
  assert.ok(chat.unapproveBlock(t, 'c@x.co')); assert.ok(chat.unapproveBlock(t, 'a@x.co'));
  assert.ok(chat.unapproveBlock({ ...t, approvedAt: null }, 'b@x.co')); assert.ok(chat.unapproveBlock({ ...t, done: false }, 'b@x.co'));
  // مرحلة المتابع: هو بس
  const f = { ...t, approvedAt: null, followOkAt: new Date(), followOkBy: 'f@x.co' };
  assert.equal(chat.unapproveBlock(f, 'f@x.co'), null); assert.ok(chat.unapproveBlock(f, 'r@x.co'));
});

test('لينك مكان شغل: جوه المنصة بس', () => {
  assert.deepEqual(chat.cleanLink({ brandId: 'ajdad', module: 'products', tab: 'journey:mine', step: 'desc', label: 'الوصف', icon: '✍️' }), { brandId: 'ajdad', module: 'products', tab: 'journey:mine', step: 'desc', label: 'الوصف', icon: '✍️' });
  assert.equal(chat.cleanLink({ brandId: 'a/b', module: 'products', label: 'x' }), null);
  assert.equal(chat.cleanLink({ brandId: 'a', module: 'https://x', label: 'x' }), null);
  assert.equal(chat.cleanLink({ brandId: 'a', module: 'products', label: '' }), null);
  assert.equal(chat.cleanLink(null), null);
});

test('لينك مكتبة الميديا: sec/open/prod', () => {
  const l = chat.cleanLink({ brandId: 'b', module: 'content', tab: 'content:content-media', lib: { sec: 'pimgs', open: 'عطور رجالي', prod: 'salla_9002' }, label: 'صور المنتجات ← عود', icon: '🖼️' });
  assert.deepEqual(l.lib, { sec: 'pimgs', open: 'عطور رجالي', prod: 'salla_9002' });
  assert.equal(chat.cleanLink({ brandId: 'b', module: 'content', lib: { sec: 'x/../y' }, label: 'x' }).lib, undefined);
  assert.equal(chat.cleanLink({ brandId: 'b', module: 'content', lib: { sec: 'pimgs', prod: 'a b' }, label: 'x' }).lib.prod, undefined);
});

test('لينك شغل منتج في الرحلة: item', () => {
  assert.equal(chat.cleanLink({ brandId: 'b', module: 'products', tab: 'journey:mine', step: 'desc', item: 'it_123', label: 'عود ← الوصف' }).item, 'it_123');
  assert.equal(chat.cleanLink({ brandId: 'b', module: 'products', item: 'a/b', label: 'x' }).item, undefined);
});

test('خيط الرد: الرد على رد بيروح لأصل الموضوع، والممسوحة لأ', async () => {
  const { threadRoot } = await import('../src/chat.js');
  assert.equal(threadRoot('m1', { text: 'x' }), 'm1');
  assert.equal(threadRoot('m2', { text: 'x', thread: 'm1' }), 'm1');
  assert.equal(threadRoot('m1', { deleted: true }), null);
  assert.equal(threadRoot('m1', null), null);
  assert.equal(threadRoot('../x', { text: 'x' }), null);
});

test('إشعار الخيط: صاحب الأصل واللي ردّوا بس، ماعدا الباعت واللي مايشوفش الشات', async () => {
  const { threadRecipients } = await import('../src/chat.js');
  const members = [{ email: 'a@x.c' }, { email: 'b@x.c' }, { email: 'c@x.c' }, { email: 'd@x.c' }];
  const id = 'dm~a@x.c~b@x.c';
  assert.deepEqual(threadRecipients({ from: 'a@x.c', threadPeople: ['b@x.c', 'c@x.c'] }, members, id, null, 'b@x.c'), ['a@x.c']);
  assert.deepEqual(threadRecipients({ from: 'a@x.c', threadPeople: ['c@x.c'] }, members, 'all', null, 'd@x.c'), ['a@x.c', 'c@x.c']);
});

test('forwardOf: بينقل النص والمرفق من نفس المحادثة بس، ومش المسموح', () => {
  const B = 'bkt';
  const url = `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent('chat/all/')}x.png?alt=media&token=abcdefghijklmnopqrstuvwxyz`;
  assert.equal(chat.forwardOf(null, 'all', B), null);
  assert.equal(chat.forwardOf({ deleted: true, text: 'x' }, 'all', B), null);
  assert.deepEqual(chat.forwardOf({ text: 'أهلا', task: { title: 'x' } }, 'all', B), { text: 'أهلا' });
  assert.deepEqual(chat.forwardOf({ sticker: '1f602', text: '' }, 'all', B), { text: '', sticker: '1f602' });
  const f = chat.forwardOf({ text: '', file: { url, name: 'x.png', type: 'image/png', size: 10 } }, 'all', B);
  assert.equal(f.file.url, url);
  // مرفق من محادثة تانية غير اللي جاية منها = مايتنقلش
  assert.equal(chat.forwardOf({ text: '', file: { url, name: 'x.png', type: 'image/png', size: 10 } }, 'b~ajdad', B), null);
  assert.deepEqual(chat.forwardOf({ text: '', task: { title: 'صور العود' } }, 'all', B), { text: '📋 صور العود' });
});

test('كارت «تودو»: مهام اللي بيبعت بس، ولشخص واحد شايف المحادثة', () => {
  const t = (id, x = {}) => ({ id, title: 'أ' + id, by: 'm@x.com', assignee: 's@x.com', steps: [{ id: 's1', text: 'ف', done: '2026-12-26' }], ...x }), yes = () => true;
  assert.deepEqual(chat.todoIds(['a', 'a', 'b/c', null, 'd']), ['a', 'null', 'd']);
  const l = chat.todoLines([t('1'), t('2', { done: true })], 'm@x.com', yes);
  assert.deepEqual(l.map(x => x.state), ['open', 'done']); assert.deepEqual(l[0].steps, [{ id: 's1', text: 'ف', done: true }]);
  assert.equal(chat.todoLines([t('1', { by: 'z@x.com' })], 'm@x.com', yes), null);
  assert.equal(chat.todoLines([t('1'), t('2', { assignee: 'o@x.com' })], 'm@x.com', yes), null);
  assert.equal(chat.todoLines([t('1')], 'm@x.com', () => false), null);
  assert.equal(chat.todoLines([null], 'm@x.com', yes), null); assert.equal(chat.todoLines([], 'm@x.com', yes), null);
});

test('presenceOf: متصل = نبضة من أقل من دقيقتين ونص والجلسة مفتوحة، وآخر ظهور = أحدث نبضة', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  const p = chat.presenceOf([
    { email: 'A@x.com', lastSeen: '2026-12-27T11:59:00Z', end: null },
    { email: 'a@x.com', lastSeen: '2026-12-27T09:00:00Z', end: '2026-12-27T09:00:00Z' },
    { email: 'b@x.com', lastSeen: '2026-12-27T11:59:30Z', end: '2026-12-27T11:59:30Z' }, // قفل (خروج)
    { email: 'c@x.com', lastSeen: '2026-12-27T11:50:00Z', end: null }, // سايب التاب
    { email: '', lastSeen: '2026-12-27T11:59:00Z' },
  ], now);
  assert.deepEqual(p['a@x.com'], { seen: '2026-12-27T11:59:00.000Z', on: true });
  assert.equal(p['b@x.com'].on, false);
  assert.equal(p['c@x.com'].on, false);
  assert.equal(p['c@x.com'].seen, '2026-12-27T11:50:00.000Z');
  assert.equal(Object.keys(p).length, 3);
});

test('استطلاع: تنضيف وأصوات', () => {
  assert.equal(chat.cleanPoll({ q: 'نطلب إيه؟', opts: ['عود'] }), null);
  const p = chat.cleanPoll({ q: ' نطلب إيه؟ ', opts: ['عود', 'عود', ' مسك ', '', 'بخور'], multi: false });
  assert.deepEqual(p, { q: 'نطلب إيه؟', opts: ['عود', 'مسك', 'بخور'], multi: false, votes: {} });
  let v = chat.votePoll(p, [1, 2], 'a@x');
  assert.deepEqual(v.votes, { 1: ['a@x'] });
  v = chat.votePoll(v, [0], 'b@x'); v = chat.votePoll(v, [2], 'a@x');
  assert.deepEqual(v.votes, { 0: ['b@x'], 2: ['a@x'] });
  assert.deepEqual(chat.votePoll(v, [], 'a@x').votes, { 0: ['b@x'] });
  const m = chat.votePoll({ ...p, multi: true }, [0, 2, 9], 'c@x');
  assert.deepEqual(m.votes, { 0: ['c@x'], 2: ['c@x'] });
});

test('فكّرني: الميعاد لازم يكون جاي وفي خلال 60 يوم', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  assert.equal(chat.remindTime('2026-12-27T11:00:00Z', now), null);
  assert.equal(chat.remindTime('2027-06-01T00:00:00Z', now), null);
  assert.equal(chat.remindTime('x', now), null);
  assert.equal(chat.remindTime('2026-12-27T13:00:00Z', now).toISOString(), '2026-12-27T13:00:00.000Z');
});

test('معاينة اللينك: أول لينك، العناوين الداخلية، وقراية og', () => {
  assert.equal(chat.firstUrl('شوف https://ajdad.sa/p/1). تمام'), 'https://ajdad.sa/p/1');
  assert.equal(chat.firstUrl('مفيش'), '');
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.20.0.1', '192.168.1.1', '::1', '::ffff:10.0.0.1', 'fd00::1', 'fe80::1', '0.0.0.0', 'bad']) assert.equal(chat.privateIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2a00:1450::1']) assert.equal(chat.privateIp(ip), false, ip);
  const html = '<html><head><title>صفحة</title><meta property="og:title" content="عود ملكي &amp; مسك"><meta content="أفضل عود" name="description"><meta property="og:image" content="/img/a.jpg"><meta property="og:site_name" content="أرض الأجداد"></head>';
  assert.deepEqual(chat.parsePreview(html, 'https://ajdad.sa/p/1'), { url: 'https://ajdad.sa/p/1', title: 'عود ملكي & مسك', desc: 'أفضل عود', img: 'https://ajdad.sa/img/a.jpg', site: 'أرض الأجداد' });
  assert.equal(chat.parsePreview('<html></html>', 'https://x.com'), null);
  assert.equal(chat.parsePreview('<title>T</title><meta property="og:image" content="http://x.com/a.jpg">', 'https://x.com').img, undefined);
});

test('الأخبار (all): الكل يشوف، والمالك ومدير النظام بس اللي يكتبوا', () => {
  assert.ok(chat.canPost(owner, 'all') && chat.canPost({ email: 'd@x.com', isAdmin: true }, 'all'));
  assert.ok(canChat(bm, 'all') && !chat.canPost(bm, 'all') && !chat.canPost(sales, 'all'));
  assert.ok(chat.canPost(sales, 'b~a') && !chat.canPost(sales, 'b~b'));
});

test('groupBrand: الجروب بياخد براند المكان اللي اتعمل منه، لو من حقه', () => {
  assert.equal(chat.groupBrand(bm, { brandId: 'a' }), 'a');
  assert.equal(chat.groupBrand(bm, { brandId: 'b' }), null);
  assert.equal(chat.groupBrand(sales, { from: 'bm~a~sales' }), 'a');
  assert.equal(chat.groupBrand(sales, { from: 'g~abcdef12' }, { brandId: 'a' }), 'a');
  assert.equal(chat.groupBrand(sales, { brandId: 'a', from: 'all' }), null);
  assert.equal(chat.groupBrand(bm, {}), null);
});
