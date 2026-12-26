import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { cleanKeys, mintToken, joinToken, roomOf, identityOf, testKeys, cleanTrial, TOKEN_TTL } from '../src/calls.js';

const K = { url: 'wss://demo-x1.livekit.cloud', key: 'APIabcdefgh12', secret: 's'.repeat(43) };
const part = (t, i) => JSON.parse(Buffer.from(t.split('.')[i], 'base64url').toString());

test('بيانات الربط: اللينك بأي شكل، وأي دومين تاني مرفوض', () => {
  for (const url of [K.url, 'https://demo-x1.livekit.cloud/', ' demo-x1.livekit.cloud ']) assert.deepEqual(cleanKeys({ ...K, url }), K);
  for (const url of ['', 'wss://evil.com', 'wss://livekit.cloud.evil.com', 'http://demo.livekit.cloud', 'wss://demo.livekit.cloud:8080', 'https://evil.com/a.livekit.cloud', 'https://a.livekit.cloud@evil.com']) assert.ok(cleanKeys({ ...K, url }).error, url);
  assert.match(cleanKeys({ ...K, key: '' }).error, /Key/);
  assert.match(cleanKeys({ ...K, secret: 'قصير' }).error, /Secret/);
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
