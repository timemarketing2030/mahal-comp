import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { cleanKeys, mintToken, joinToken, roomOf, identityOf, testKeys, cleanTrial, TOKEN_TTL, knockKey, knockState, openKnocks, KNOCK_WAIT, KNOCK_NO, KNOCK_OK, hostActions, hostRun, inviteList } from '../src/calls.js';
import { secretProblem } from '../src/calls-check.js';
import { readFileSync } from 'node:fs';
import { meetingOf, meetTime, dueMeetings } from '../src/chat.js';
import { regionUrls, regionPicker } from '../../src/modules/calls-model.js';

const K = { url: 'wss://demo-x1.livekit.cloud', key: 'APIabcdefgh12', secret: 's'.repeat(43) };
const part = (t, i) => JSON.parse(Buffer.from(t.split('.')[i], 'base64url').toString());

test('بيانات الربط: اللينك بأي شكل، وأي دومين تاني مرفوض', () => {
  for (const url of [K.url, 'https://demo-x1.livekit.cloud/', ' demo-x1.livekit.cloud ']) assert.deepEqual(cleanKeys({ ...K, url }), K);
  for (const url of ['', 'wss://evil.com', 'wss://livekit.cloud.evil.com', 'http://demo.livekit.cloud', 'wss://demo.livekit.cloud:8080', 'https://evil.com/a.livekit.cloud', 'https://a.livekit.cloud@evil.com']) assert.ok(cleanKeys({ ...K, url }).error, url);
  assert.match(cleanKeys({ ...K, key: '' }).error, /Key/);
  assert.match(cleanKeys({ ...K, secret: 'قصير' }).error, /Secret/);
  // حروف مخفية ومسافات من النسخ بتتشال، وأي سر شكله مختلف بيعدّي لـ LiveKit يحكم
  assert.deepEqual(cleanKeys({ url: '\u200f' + K.url + '\u200e', key: ' ' + K.key + '\u200b', secret: `\u202b"${K.secret}"\n` }), K);
  assert.equal(secretProblem('aB3+/=.~'.repeat(5)), '');
});

test('رسالة السر بتقول الغلطة بالظبط من غير ما تعرضه', () => {
  assert.match(secretProblem(''), /فاضية/);
  assert.match(secretProblem(K.key, K.key), /هو الـ API Key/);
  assert.match(secretProblem('APIzzzzzzzzzzzz', K.key), /هو الـ API Key/);
  assert.match(secretProblem(mintToken(K, { video: {} })), /Token/);
  assert.match(secretProblem(K.url), /لينك المشروع/);
  assert.match(secretProblem('•'.repeat(40)), /متغطي/);
  assert.match(secretProblem('سر'.repeat(20)), /مش إنجليزي/);
  assert.match(secretProblem('abc12345'), /8 حرف/); assert.ok(!secretProblem('abc12345').includes('abc12345'));
});

test('إذن الدخول: توقيع صح، غرفة واحدة، ومدة قصيرة', () => {
  const now = 1_800_000_000_000;
  const t = joinToken(K, { chatId: 'dm~a@x.test~b@x.test', email: 'a@x.test', name: 'أحمد', device: 'dev1' }, now);
  const [h, p, s] = t.split('.');
  assert.equal(s, createHmac('sha256', K.secret).update(`${h}.${p}`).digest('base64url'));
  const c = part(t, 1);
  assert.equal(c.iss, K.key); assert.equal(c.name, 'أحمد');
  assert.equal(c.exp, now / 1000 + TOKEN_TTL);
  assert.equal(c.video.room, roomOf('dm~a@x.test~b@x.test'));
  assert.ok(c.video.roomJoin); assert.equal(c.video.roomAdmin, undefined);
  assert.ok(!JSON.stringify(c).includes('@')); // مفيش إيميل بيخرج برّه
  assert.ok(!t.includes(K.secret));
});

test('الغرف والأجهزة مابتتخلطش', () => {
  assert.notEqual(roomOf('all'), roomOf('b~nb'));
  assert.equal(roomOf('all'), roomOf('all'));
  assert.notEqual(identityOf('a@x.test', 'one'), identityOf('a@x.test', 'two'));
  assert.notEqual(identityOf('a@x.test', 'one'), identityOf('b@x.test', 'one'));
});

test('تجربة المفاتيح بتفرّق بين مفتاح غلط ولينك مش واصل', async () => {
  let seen;
  const ok = await testKeys(K, async (u, o) => { seen = [u, o]; return { ok: true, status: 200 }; });
  assert.deepEqual(ok, { ok: true });
  assert.equal(seen[0], 'https://demo-x1.livekit.cloud/twirp/livekit.RoomService/ListRooms');
  assert.equal(part(seen[1].headers.Authorization.slice(7), 1).video.roomList, true);
  assert.match((await testKeys(K, async () => ({ ok: false, status: 401 }))).error, /رفض المفتاح/);
  assert.match((await testKeys(K, async () => { throw new Error('x'); })).error, /ماقدرناش/);
  assert.match((await testKeys(K, async () => ({ ok: false, status: 404 }))).error, /404/);
});

test('نتيجة التجربة بتتنضّف قبل الحفظ', () => {
  const r = cleanTrial({ ok: true, path: 'relay-tls', proto: 'tls', rtt: 88.6, secs: -4, people: 'x', region: '<b>UAE', extra: 'زيادة', error: 'قديم' });
  assert.equal(r.rtt, 89); assert.equal(r.secs, null); assert.equal(r.people, null); assert.equal(r.region, 'bUAE'); assert.equal(r.error, ''); assert.equal(r.extra, undefined);
  assert.equal(cleanTrial({ path: 'zz' }).path, null); assert.equal(cleanTrial(null).ok, false);
});

test('نسخة الفحص في الواجهة هي هي بتاعة السيرفر', () => {
  const r = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(r('../../src/modules/calls-check.js'), r('../src/calls-check.js'));
});

test('سيرفرات الخليج بس: أول محاولة واللي بعدها والرجوع بعد القطع', async () => {
  const urls = regionUrls('wss://my-proj-1.livekit.cloud');
  assert.equal(urls[0], 'wss://my-proj-1.ojeddah1a.production.livekit.cloud');
  assert.ok(urls.every(u => /\.(ojeddah1|odubai1)[ab]\.production\.livekit\.cloud$/.test(u)));
  const p = regionPicker(urls), got = [];
  for (let u; (u = await p.getNextBestRegionUrl());) got.push(u);
  assert.deepEqual(got, urls.slice(1));
  p.setServerReportedRegions({ regionSettings: { regions: [{ url: 'wss://other' }] } }); p.resetAttempts();
  assert.equal(await p.getNextBestRegionUrl(), urls[0]);
  assert.deepEqual(regionUrls('ws://127.0.0.1:7880'), ['ws://127.0.0.1:7880']);
});

test('اجتماع المكالمة: أي عضو من محادثة هو فيها، وأعضاؤه من اللي شايفينها بس', () => {
  const a = { email: 'a@x.test' }, b = { email: 'b@x.test' }, c = { email: 'c@x.test' }, team = [a, b, c];
  const dm = 'dm~a@x.test~b@x.test';
  assert.deepEqual(meetingOf(a, { name: '📞 متابعة', members: ['B@x.test', 'c@x.test'], from: dm }, null, team), { name: '📞 متابعة', members: ['a@x.test', 'b@x.test'] });
  assert.equal(meetingOf(c, { name: 'x', members: ['a@x.test'], from: dm }, null, team), null); // مش في المحادثة
  assert.equal(meetingOf(a, { name: ' ', members: ['b@x.test'], from: dm }, null, team), null);
  assert.equal(meetingOf(a, { name: 'x', members: ['b@x.test'], from: 'me~a@x.test' }, null, team), null);
  assert.equal(meetingOf(a, { name: 'كل الفريق', members: ['b@x.test', 'c@x.test', 'z@x.test'], from: 'all' }, null, team).members.length, 3);
  assert.equal(meetingOf(a, { name: 'x', members: ['c@x.test'], from: 'g~1' }, { members: ['a@x.test', 'b@x.test'] }, team), null); // c مش في الجروب، فمفيش حد غيره
});

test('دخول باللينك: طلب الإذن بيستنى، بيتسمح أو يترفض، وبيخلص بوقته', () => {
  const now = Date.parse('2026-12-26T18:00:00Z'), e = 'guest@x.test', key = knockKey(e);
  assert.match(key, /^k[0-9a-f]{16}$/);
  assert.notEqual(key, knockKey('other@x.test'));
  const chat = k => ({ callKnocks: { [key]: { email: e, name: 'ضيف', at: new Date(now - 60e3), ...k } } });
  assert.equal(knockState(null, e, now), 'none');
  assert.equal(knockState(chat({}), e, now), 'wait');
  assert.equal(knockState(chat({ ok: true }), e, now), 'ok');
  assert.equal(knockState(chat({ no: true }), e, now), 'no');
  assert.equal(knockState(chat({}), e, now + KNOCK_WAIT), 'none');
  assert.equal(knockState(chat({ no: true }), e, now + KNOCK_NO), 'none');
  assert.equal(knockState(chat({ ok: true }), e, now + KNOCK_OK), 'none');
  // طلب محطوط تحت مفتاح حد تاني مايتحسبش
  assert.equal(knockState({ callKnocks: { [key]: { email: 'other@x.test', at: new Date(now), ok: true } } }, e, now), 'none');
  assert.deepEqual(openKnocks(chat({}), now), [{ key, email: e, name: 'ضيف' }]);
  assert.deepEqual(openKnocks(chat({ ok: true }), now), []);
  assert.deepEqual(openKnocks(chat({}), now + KNOCK_WAIT), []);
});

test('تحكم المضيف: طلبات نضيفة بس، وإذن roomAdmin لغرفة المحادثة دي', async () => {
  const id = 'u-0123456789abcdef-dev1';
  assert.deepEqual(hostActions({ act: 'mute', targets: [{ identity: id, sid: 'TR_abc123' }] }), [{ path: 'MutePublishedTrack', body: { identity: id, track_sid: 'TR_abc123', muted: true } }]);
  assert.deepEqual(hostActions({ act: 'kick', targets: [{ identity: id }] }), [{ path: 'RemoveParticipant', body: { identity: id } }]);
  assert.deepEqual(hostActions({ act: 'mute', targets: [{ identity: id }] }), []); // كتم من غير رقم التراك
  assert.deepEqual(hostActions({ act: 'kick', targets: [{ identity: 'x"}, {"room":"other' }] }), []);
  assert.deepEqual(hostActions({ act: 'delete', targets: [{ identity: id }] }), []);
  assert.deepEqual(hostActions({ act: 'kick' }), []);
  const calls = [];
  const keys = { url: 'wss://demo.livekit.cloud', key: 'APIabcdefgh', secret: 's'.repeat(40) };
  const r = await hostRun(keys, 'g~abcd', hostActions({ act: 'kick', targets: [{ identity: id }] }), async (url, o) => { calls.push({ url, o }); return { ok: true }; });
  assert.deepEqual(r, { ok: true, done: 1 });
  assert.equal(calls[0].url, 'https://demo.livekit.cloud/twirp/livekit.RoomService/RemoveParticipant');
  const body = JSON.parse(calls[0].o.body), grant = JSON.parse(Buffer.from(calls[0].o.headers.Authorization.split('.')[1], 'base64url').toString());
  assert.equal(body.room, roomOf('g~abcd')); assert.equal(body.identity, id);
  assert.deepEqual(grant.video, { room: roomOf('g~abcd'), roomAdmin: true });
  assert.equal((await hostRun(keys, 'g~abcd', [{ path: 'RemoveParticipant', body: { identity: id } }], async () => { throw new Error('net'); })).ok, false);
});

test('اجتماع بميعاد: الميعاد لازم جاي، والتذكير قبله بـ10 دقايق مرة واحدة', () => {
  const now = Date.parse('2026-12-27T09:00:00Z');
  assert.equal(meetTime('2026-12-27T08:00:00Z', now), null);
  assert.equal(meetTime('كلام', now), null);
  assert.equal(meetTime('2027-06-01T09:00:00Z', now), null);
  assert.equal(meetTime('2026-12-27T10:00:00Z', now).toISOString(), '2026-12-27T10:00:00.000Z');
  const c = (id, mins, more = {}) => ({ id, meeting: true, name: '📞 ' + id, members: ['a@x.test', 'b@x.test'], meetAt: new Date(now + mins * 60e3), ...more });
  const due = dueMeetings([c('soon', 8), c('later', 30), c('done', 5, { meetReminded: true }), c('late', -3), c('old', -20), { ...c('plain', 5), meeting: false }], now);
  assert.deepEqual(due.map(d => d.id), ['soon', 'late']);
  assert.deepEqual(due[0], { id: 'soon', name: 'soon', members: ['a@x.test', 'b@x.test'], mins: 8 });
  assert.equal(due[1].mins, 0);
});

test('أسماء مخارج الصوت: سبيكر، سماعة الجوال، بلوتوث', async () => {
  const src = readFileSync(new URL('../../src/core/call.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export const outName'), src.indexOf('async function drawDevices'));
  const outName = new Function(body.replace('export const outName =', 'return') )();
  assert.equal(outName('Speakerphone'), '🔊 سبيكر');
  assert.equal(outName('Headset earpiece'), '📱 سماعة الجوال');
  assert.equal(outName('iPhone Receiver'), '📱 سماعة الجوال');
  assert.equal(outName('Bluetooth'), '🎧 بلوتوث');
  assert.match(outName('AirPods Pro (Bluetooth)'), /^🎧 بلوتوث · AirPods Pro/);
  assert.equal(outName('Wired headset'), '🎧 سماعة سلك');
  assert.equal(outName('Fake Audio Output 1'), 'Fake Audio Output 1');
});

// رنة المكالمة والمنصة مقفولة: sw.js بيحوّل منشن «📞 مكالمة» لإشعار رنة بيتكرر، وأي رسالة بعدها بتشيله
test('sw: رنة المكالمة بتظهر باسم المتصل وبتتكرر لحد ما تتشال', async () => {
  const src = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  const run = async (ua, data, { closeAfter = 99 } = {}) => {
    const on = {}, shown = []; let open = [];
    const self = { addEventListener: (n, f) => { on[n] = f; }, skipWaiting() {}, location: { href: 'https://x.test/' },
      registration: { scope: 'https://x.test/', showNotification: async (title, o) => { shown.push({ title, ...o }); open = shown.length >= closeAfter ? [] : [{ title, close() { open = []; shown.push({ closed: title }); } }]; }, getNotifications: async () => open },
      clients: { matchAll: async () => [] } };
    new Function('self', 'caches', 'navigator', 'location', 'setTimeout', src)(self, {}, { userAgent: ua, onLine: true }, self.location, f => setTimeout(f, 0));
    let p; on.push({ data: { json: () => ({ data }) }, waitUntil: x => { p = x; } }); await p;
    return shown;
  };
  const ringMsg = { title: '📣 إسلام عملك منشن', body: '📞 مكالمة ليك. دوس «ادخل المكالمة» ورد.', tag: 'mention-dm~a~b', link: '#/all/chat/dm~a~b', strong: '1' };
  const android = await run('Android', ringMsg);
  assert.equal(android.length, 5);
  assert.equal(android[0].title, '📞 إسلام بيتصل بيك');
  assert.equal(android[0].data.link, '#/all/chat/answer~dm~a~b');
  assert.deepEqual(android[0].actions.map(a => a.action), ['answer', 'later']);
  assert.equal((await run('Android', ringMsg, { closeAfter: 2 })).length, 2); // اتشال: الرنة تقف
  assert.equal((await run('iPhone', ringMsg)).length, 1);
  const group = await run('Android', { ...ringMsg, title: '📣 إسلام عملك منشن في «الفريق»', body: '📞 مكالمة بدأت: اجتماع. دوس «ادخل المكالمة».', tag: 'mention-g~1', link: '#/all/chat/g~1' }, { closeAfter: 1 });
  assert.equal(group[0].title, '📞 إسلام بيتصل'); assert.match(group[0].body, /اجتماع/);
  const plain = await run('Android', { title: '📣 إسلام عملك منشن', body: 'راجع الطلب', tag: 'mention-dm~a~b', link: '#/all/chat/dm~a~b', strong: '1' });
  assert.equal(plain.length, 1); assert.equal(plain[0].title, '📣 إسلام عملك منشن');
});
test('الرد من إشعار الرنة: الرنة الجديدة بس هي اللي بتدخّل المكالمة', () => {
  const src = readFileSync(new URL('../../src/core/call.js', import.meta.url), 'utf8');
  const line = src.split('\n').find(l => l.startsWith('export const freshRing'));
  const freshRing = new Function('isCallMsg', 'CALL_TEXT', line.replace('export const freshRing =', 'return'))(m => m?.link?.tab === 'call', '📞 مكالمة');
  const now = Date.parse('2026-12-29T10:00:00Z'), at = s => new Date(now - s * 1000).toISOString(), ring = s => ({ id: 'r', at: at(s), text: '📞 مكالمة ليك.', link: { tab: 'call' } });
  assert.equal(freshRing([ring(20)], now)?.id, 'r');
  assert.equal(freshRing([ring(200)], now), null);
  assert.equal(freshRing([ring(20), { id: 'm', at: at(5), text: 'مكالمة فائتة 📞' }], now), null);
  assert.equal(freshRing([{ id: 's', at: at(5), text: '📅 اجتماع «س»', link: { tab: 'call' } }], now), null);
});

test('إضافة ناس للمكالمة: إيميلات نضيفة من غير تكرار ومن غيري ولحد 20', () => {
  assert.deepEqual(inviteList(['A@x.test', 'a@x.test ', 'me@x.test', 'bad', 'x~y@z.test', null], 'Me@x.test'), ['a@x.test']);
  assert.deepEqual(inviteList('b@x.test'), ['b@x.test']);
  assert.equal(inviteList(Array.from({ length: 40 }, (_, i) => `u${i}@x.test`)).length, 20);
  assert.deepEqual(inviteList(), []);
});
