import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { phoneHandlers, LIMITS } from '../src/phone.js';
import { localPhone, normalizePhone, isPhoneMember, phoneMemberId } from '../src/phone-model.js';
import { claimPatch } from '../src/password.js';

class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const SA = '+966501234567', EG = '+201012345678';

function fakes({ members = {}, users = [] } = {}) {
  const docs = new Map(Object.entries(members).map(([e, m]) => [`ws/members/${e}`, m]));
  const snap = p => ({ id: p.split('/').pop(), exists: docs.has(p), data: () => docs.get(p) });
  const ref = p => ({ path: p, get: async () => snap(p), set: async v => { docs.set(p, v); }, update: async v => { docs.set(p, { ...docs.get(p), ...v }); } });
  const db = {
    doc: ref,
    collection: c => ({ where: (f, _, v) => ({ limit: n => ({ get: async () => ({ docs: [...docs.keys()].filter(k => k.startsWith(c + '/') && docs.get(k)[f] === v).slice(0, n).map(snap) }) }) }) }),
    runTransaction: fn => fn({ get: r => r.get(), set: (r, v) => { docs.set(r.path, v); } }),
  };
  const list = users.map(u => ({ emailVerified: true, providerData: [], ...u })), log = [];
  const get = async f => { const u = list.find(f); if (!u) throw Object.assign(new Error('x'), { code: 'auth/user-not-found' }); return u; };
  const auth = {
    getUserByEmail: e => get(u => u.email === e), getUserByPhoneNumber: p => get(u => u.phoneNumber === p),
    createUser: async u => { log.push(['create', u.email]); const n = { uid: 'new', providerData: [], ...u }; list.push(n); return n; },
    updateUser: async (uid, v) => { log.push(['update', uid, v]); Object.assign(list.find(u => u.uid === uid), v); },
    deleteUser: async uid => { log.push(['delete', uid]); list.splice(list.findIndex(u => u.uid === uid), 1); },
    revokeRefreshTokens: async uid => { log.push(['revoke', uid]); },
  };
  let t = 1_000_000;
  const h = phoneHandlers({ db, WS: 'ws', auth, HttpsError, now: () => t, log: async (...a) => { log.push(['log', ...a]); },
    requireAdmin: async a => { if (!a?.admin) throw new HttpsError('permission-denied', 'x'); return 'admin@x.com'; } });
  const start = (phone, ip = '1.1.1.1') => h.start({ data: { phone }, rawRequest: { headers: { 'x-forwarded-for': ip } } });
  const manage = (data, admin = true) => h.manage({ data, auth: { admin } });
  const byPass = phone => h.start({ data: { phone, mode: 'password' }, rawRequest: { headers: { 'x-forwarded-for': '1' } } });
  return { start, byPass, manage, docs, list, log, tick: ms => { t += ms; } };
}
const code = c => e => e.code === c;

test('موبايل: توحيد شكل الرقم', () => {
  for (const v of ['0501234567', '501234567', '+966501234567', '00966 50 123 4567', '9660501234567', '٠٥٠١٢٣٤٥٦٧']) assert.equal(normalizePhone(v), SA, v);
  for (const v of ['01012345678', '1012345678', '+20 101 234 5678', '201012345678']) assert.equal(normalizePhone(v), EG, v);
  for (const v of ['771234567', '0771234567', '+967 771 234 567', '00967771234567', '٧٧١٢٣٤٥٦٧']) assert.equal(normalizePhone(v), '+967771234567', v);
  assert.deepEqual([SA, EG, '+967771234567'].map(localPhone), ['0501234567', '01012345678', '771234567']);
  for (const v of ['', null, '12345', '0112345678', '+15551234567', '+971501234567', 'a@x.com', '05012345678', '721234567', '+96777123456', '01771234567']) assert.equal(normalizePhone(v), null, String(v));
});

test('موبايل: نسخة المتصفح هي نفسها نسخة السيرفر', () => {
  const r = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(r('../src/phone-model.js'), r('../../src/core/phone-model.js'));
  assert.ok(isPhoneMember(phoneMemberId('ab')) && !isPhoneMember('a@x.com'));
});

test('موبايل: رقم مش في الفريق مرفوض ومفيش حساب بيتعمل', async () => {
  const f = fakes();
  await assert.rejects(f.start(SA), code('not-found'));
  assert.equal(f.log.length, 0);
});

test('موبايل: أول دخول بيعمل حساب بإيميل العضو ورقمه', async () => {
  const f = fakes({ members: { 'a@x.com': { name: 'أ', phone: SA } } });
  assert.deepEqual(await f.start('0501234567'), { phone: SA });
  assert.equal(f.list[0].email, 'a@x.com'); assert.equal(f.list[0].phoneNumber, SA); assert.equal(f.list[0].emailVerified, true);
});

test('موبايل: حساب جوجل موجود بياخد الرقم من غير ما يتغيّر فيه حاجة', async () => {
  const f = fakes({ members: { 'a@x.com': { phone: SA } }, users: [{ uid: 'g', email: 'a@x.com' }] });
  await f.start(SA);
  assert.deepEqual(f.log, [['update', 'g', { phoneNumber: SA }]]);
});

test('موبايل: رقم ماسكه حساب تاني بيتشال منه الأول وجلساته تتقفل', async () => {
  const f = fakes({ members: { 'a@x.com': { phone: SA } }, users: [{ uid: 'old', email: 'old@x.com', phoneNumber: SA }] });
  await f.start(SA);
  assert.equal(f.list.find(u => u.uid === 'old').phoneNumber, null);
  assert.ok(f.log.some(x => x[0] === 'revoke' && x[1] === 'old'));
  const g = fakes({ members: { 'a@x.com': { phone: SA } }, users: [{ uid: 'stray', phoneNumber: SA }] });
  await g.start(SA);
  assert.deepEqual(g.log.map(x => x[0]), ['delete', 'create']);
});

test('موبايل: حساب مش متأكد بتتشال منه طرق الدخول اللي حد من برّه ممكن يكون ربطها', async () => {
  const f = fakes({ members: { 'a@x.com': { phone: SA } }, users: [{ uid: 'u', email: 'a@x.com', emailVerified: false, phoneNumber: EG, providerData: [{ providerId: 'password' }, { providerId: 'phone' }, { providerId: 'google.com' }] }] });
  await f.start(SA);
  const p = f.log[0][2];
  assert.equal(p.phoneNumber, SA); assert.deepEqual(p.providersToUnlink, ['google.com']); assert.ok(p.password.length >= 20);
  assert.equal(claimPatch({ providerData: [{ providerId: 'phone' }] }).phoneNumber, null);
});

test('موبايل: كود واحد في الدقيقة، وحد في اليوم للرقم، وحد في الساعة للجهاز', async () => {
  const f = fakes({ members: { 'a@x.com': { phone: SA } } });
  await f.start(SA, '1');
  await assert.rejects(f.start(SA, '1'), code('resource-exhausted'));
  for (let i = 1; i < LIMITS.perDay; i++) { f.tick(61_000); await f.start(SA, '1'); }
  f.tick(61_000); await assert.rejects(f.start(SA, '1'), code('resource-exhausted'));
  f.tick(24 * 3600_000); await f.start(SA, '1');
  // العنوان اللي المتصفح بيزوّره في الأول مابيفرقش
  for (let i = 0; i < LIMITS.ipPerHour; i++) await assert.rejects(f.start(EG, `${i}, 9.9.9.9`), code('not-found'));
  await assert.rejects(f.start(EG, 'x, 9.9.9.9'), code('resource-exhausted'));
});

test('موبايل: تسجيل الرقم لمدير النظام بس، ومن غير تكرار', async () => {
  const f = fakes({ members: { 'a@x.com': { name: 'أ', phone: SA }, 'b@x.com': { name: 'ب' } } });
  await assert.rejects(f.manage({ action: 'set', email: 'b@x.com', phone: EG }, false), code('permission-denied'));
  await assert.rejects(f.manage({ action: 'set', email: 'b@x.com', phone: SA }), code('already-exists'));
  await f.manage({ action: 'set', email: 'b@x.com', phone: '01012345678' });
  assert.equal(f.docs.get('ws/members/b@x.com').phone, EG);
  await assert.rejects(f.manage({ action: 'add', name: 'ج', phone: EG }), code('already-exists'));
  await assert.rejects(f.manage({ action: 'add', name: 'ج' }), code('invalid-argument'));
});

test('موبايل: تغيير الرقم أو شيله بيقفل القديم فورًا', async () => {
  const f = fakes({ members: { 'a@x.com': { phone: SA } }, users: [{ uid: 'u', email: 'a@x.com', phoneNumber: SA }] });
  await f.manage({ action: 'set', email: 'a@x.com', phone: null });
  assert.equal(f.list[0].phoneNumber, null); assert.equal(f.docs.get('ws/members/a@x.com').phone, null);
  assert.ok(f.log.some(x => x[0] === 'revoke'));
  await assert.rejects(f.start(SA), code('not-found'));
});

test('موبايل: عضو من غير إيميل بياخد هوية داخلية ويدخل بيها', async () => {
  const f = fakes();
  const { email } = await f.manage({ action: 'add', name: 'مخزن', phone: '0501234567' });
  assert.ok(isPhoneMember(email));
  await f.start(SA);
  assert.equal(f.list[0].email, email); assert.equal(f.list[0].emailVerified, true);
});

test('موبايل: كلمة مرور لعضو من غير إيميل من مدير النظام بس، وبتشتغل برقمه من غير رسالة', async () => {
  const f = fakes({ members: { 'a@x.com': { phone: EG } } });
  const { email } = await f.manage({ action: 'add', name: 'مخزن', phone: SA });
  await assert.rejects(f.manage({ action: 'password', email, password: 'abcd2345' }, false), code('permission-denied'));
  await assert.rejects(f.manage({ action: 'password', email, password: 'short' }), code('invalid-argument'));
  await f.manage({ action: 'password', email, password: 'abcd2345' });
  assert.equal(f.list[0].email, email); assert.equal(f.list[0].password, 'abcd2345');
  assert.ok(!JSON.stringify(f.log.filter(x => x[0] === 'log')).includes('abcd2345'), 'كلمة المرور ماتتسجلش في السجل');
  assert.deepEqual(await f.byPass('0501234567'), { email });
  assert.ok(![...f.docs.keys()].some(k => k.includes('/tel_')), 'مابيتحسبش من أكواد اليوم');
  // عضو بإيميل حقيقي: إيميله مايطلعش لحد بيسأل برقمه
  await assert.rejects(f.byPass(EG), e => e.code === 'failed-precondition' && !e.message.includes('a@x.com'));
  await assert.rejects(f.byPass('0509999999'), code('not-found'));
});

test('كلمة مرور لعضو بإيميل: مدير النظام بس، بحساب جديد أو موجود، وحساب مش متأكد بيتنضف الأول', async () => {
  const f = fakes({ members: { 'a@x.com': { name: 'أ' } } });
  const set = (x, admin = true) => x.manage({ action: 'password', email: 'a@x.com', password: 'abcd2345' }, admin);
  await assert.rejects(set(f, false), code('permission-denied'));
  await assert.rejects(f.manage({ action: 'password', email: 'no@x.com', password: 'abcd2345' }), code('not-found'));
  await set(f);
  assert.equal(f.list[0].password, 'abcd2345'); assert.equal(f.list[0].emailVerified, true);
  assert.ok(!JSON.stringify(f.log.filter(x => x[0] === 'log')).includes('abcd2345'));
  const g = fakes({ members: { 'a@x.com': {} }, users: [{ uid: 'g', email: 'a@x.com' }] });
  await set(g);
  assert.deepEqual(g.log[0], ['update', 'g', { password: 'abcd2345' }]);
  const u = fakes({ members: { 'a@x.com': {} }, users: [{ uid: 'u', email: 'a@x.com', emailVerified: false, phoneNumber: EG, providerData: [{ providerId: 'google.com' }] }] });
  await set(u);
  assert.deepEqual(u.log[0][2].providersToUnlink, ['google.com']);
  assert.equal(u.list[0].phoneNumber, null); assert.equal(u.list[0].emailVerified, true); assert.equal(u.list[0].password, 'abcd2345');
});
