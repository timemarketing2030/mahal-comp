import test from 'node:test';
import assert from 'node:assert/strict';
import { groupOf, inQuiet, pushAllowed, cleanNotify, cleanName, nameKey } from '../src/account-model.js';
import { accountHandlers } from '../src/account.js';
import { phoneHandlers } from '../src/phone.js';

class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const code = c => e => e.code === c;
const SA = '+966501234567', SA2 = '+966509999999';

test('إشعاراتي: كل نوع في مجموعته، والأمان والتذكير بيوصلوا دايمًا', () => {
  assert.equal(groupOf({ type: 'chat' }), 'chat');
  assert.equal(groupOf({ type: 'chat', strong: true }), 'mention');
  assert.equal(groupOf({ type: 'chat', key: 'meet:1' }), 'mention');
  assert.equal(groupOf({ type: 'order', strong: true }), 'order');
  assert.equal(groupOf({ type: 'حاجة جديدة' }), 'other');
  const all = { off: ['task', 'mention', 'chat', 'order', 'content', 'report', 'other'], quiet: null };
  assert.equal(pushAllowed(all, { type: 'task' }), false);
  for (const p of [{ type: 'security' }, { type: 'chat', tag: 'remind-1' }, { type: 'info', always: true }]) assert.equal(pushAllowed(all, p), true);
  assert.equal(pushAllowed(null, { type: 'task' }), true);
});

test('ساعات الهدوء: بتوقيت الشخص وبتعدّي نص الليل', () => {
  const q = { from: '23:00', to: '08:00', tz: 'Asia/Riyadh' }, at = t => new Date(`2026-12-31T${t}:00Z`);
  assert.equal(inQuiet(q, at('19:59')), false); // 22:59
  assert.equal(inQuiet(q, at('20:00')), true);
  assert.equal(inQuiet(q, at('21:00')), true); // 00:00
  assert.equal(inQuiet(q, at('05:00')), false); // 08:00
  assert.equal(inQuiet({ ...q, from: '13:00', to: '15:00' }, at('11:00')), true);
  assert.equal(inQuiet({ ...q, tz: 'x/y' }, at('21:00')), false);
  assert.deepEqual(cleanNotify({ off: ['chat', 'غلط'], quiet: q, x: 1 }), { off: ['chat'], quiet: q });
  assert.throws(() => cleanNotify({ quiet: { ...q, to: '23:00' } }));
  assert.throws(() => cleanNotify({ quiet: { ...q, from: '25:00' } }));
  assert.throws(() => cleanNotify({ quiet: { ...q, tz: 'x/y' } }));
});

test('الاسم: من غير حروف مخفية، ونفس الاسم بكتابة تانية', () => {
  assert.equal(cleanName('  أحمد\u200f \u202e سلام '), 'أحمد سلام');
  assert.throws(() => cleanName('\u200b')); assert.throws(() => cleanName('x'.repeat(61)));
  assert.equal(nameKey('أبو فهد'), nameKey('ابو  فهد'));
});

function setup({ user = {} } = {}) {
  const docs = new Map(Object.entries({ 'w/members/a@x.com': { name: 'أحمد', phone: null, brands: { b: {} } }, 'w/members/b@x.com': { name: 'أبو فهد', phone: SA2 },
    'w/pushTokens/here': { email: 'a@x.com' }, 'w/pushTokens/lost': { email: 'a@x.com' }, 'w/pushTokens/other': { email: 'b@x.com' } }));
  const snap = p => ({ id: p.split('/').pop(), exists: docs.has(p), data: () => docs.get(p), ref: { delete: async () => docs.delete(p) } });
  const ref = p => ({ path: p, get: async () => snap(p), update: async v => { docs.set(p, { ...docs.get(p), ...v }); } });
  const query = (c, f, v) => ({ where: (g, _, x) => query(c, g, x), limit: () => query(c, f, v), get: async () => ({ docs: [...docs.keys()].filter(k => k.startsWith(c + '/') && (!f || docs.get(k)[f] === v)).map(snap) }) });
  const db = { doc: ref, collection: c => query(c), runTransaction: fn => fn({ get: r => r.get(), set: (r, v) => docs.set(r.path, v) }) };
  const u = { uid: 'u1', email: 'a@x.com', tokensValidAfterTime: 'Thu, 31 Dec 2026 10:00:00 GMT', ...user }, calls = [];
  const auth = { getUser: async () => u, updateUser: async (_, v) => { calls.push(['update', v]); Object.assign(u, v); }, revokeRefreshTokens: async () => { calls.push(['revoke']); } };
  const phones = phoneHandlers({ db, WS: 'w', auth, HttpsError, requireAdmin: null, log: null });
  let mintFails = false;
  const run = accountHandlers({ db, WS: 'w', auth, HttpsError, phones, log: async t => { calls.push(['log', t]); },
    mint: async () => { if (mintFails) throw new Error('x'); return 'tok'; },
    photos: { make: async b => { if (b.toString() === 'bad') throw new Error('x'); return b; }, save: async () => 'https://p/new', drop: async x => { calls.push(['drop', x]); } } });
  const as = (data, email = 'a@x.com', verified = true) => run({ data, rawRequest: { headers: {} }, auth: { uid: 'u1', token: { email, email_verified: verified } } });
  return { as, docs, calls, u, me: () => docs.get('w/members/a@x.com'), failMint: () => { mintFails = true; } };
}

test('حسابي: الاسم والصورة على صاحبها بس، والباقي مابيتلمسش', async () => {
  const f = setup();
  await assert.rejects(f.as({ action: 'name', name: 'س ص' }, 'ghost@x.com'), code('permission-denied'));
  await assert.rejects(f.as({ action: 'name', name: 'س ص' }, 'a@x.com', false), code('unauthenticated'));
  await assert.rejects(f.as({ action: 'name', name: 'ابو فهد' }), code('already-exists'));
  await f.as({ action: 'name', name: ' أحمد  سلام ', email: 'b@x.com', isAdmin: true });
  assert.deepEqual(f.me(), { name: 'أحمد سلام', phone: null, brands: { b: {} } });
  await assert.rejects(f.as({ action: 'photo', data: Buffer.from('bad').toString('base64') }), code('invalid-argument'));
  await f.as({ action: 'photo', data: Buffer.from('ok').toString('base64') });
  assert.equal(f.me().photo, 'https://p/new');
  await f.as({ action: 'photo' });
  assert.equal(f.me().photo, null); assert.ok(f.calls.some(c => c[0] === 'drop'));
  await assert.rejects(f.as({ action: 'roles' }), code('invalid-argument'));
});

test('رقمي: بيتحفظ من حساب الدخول بعد الكود، مش من كلام المتصفح', async () => {
  const f = setup();
  await assert.rejects(f.as({ action: 'phoneSave', phone: SA }), code('failed-precondition'));
  await assert.rejects(f.as({ action: 'phoneCheck', phone: SA2 }), code('already-exists'));
  assert.deepEqual(await f.as({ action: 'phoneCheck', phone: '0501234567' }), { phone: SA });
  await assert.rejects(f.as({ action: 'phoneCheck', phone: '0501234567' }), code('resource-exhausted'));
  assert.equal(f.me().phone, null);
  f.u.phoneNumber = SA;
  await f.as({ action: 'phoneSave' }); assert.equal(f.me().phone, SA);
  f.u.phoneNumber = SA2; // رقم زميله اتركّب على الحساب من برّه المنصة
  await assert.rejects(f.as({ action: 'phoneSave' }), code('already-exists'));
  assert.equal(f.me().phone, SA); assert.equal(f.u.phoneNumber, null);
});

test('الخروج من الأجهزة التانية: توكن للجهاز ده، وإشعارات الباقي بتقف', async () => {
  const f = setup();
  const r = await f.as({ action: 'signOutOthers', keepPush: 'here' });
  assert.equal(r.token, 'tok'); assert.equal(f.me().signOutBefore, Date.parse('2026-12-31T10:00:00Z'));
  assert.deepEqual([...f.docs.keys()].filter(k => k.includes('pushTokens')), ['w/pushTokens/here', 'w/pushTokens/other']);
  const g = setup(); g.failMint();
  await assert.rejects(g.as({ action: 'signOutOthers' })); assert.ok(!g.calls.some(c => c[0] === 'revoke'));
});
