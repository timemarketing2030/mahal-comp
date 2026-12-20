// بصمة وهمية: مفاتيح بتتعمل في الاختبار ونمضي بيها زي الموبايل بالظبط
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createHash, sign } from 'node:crypto';
import { verifyRegistration, verifyAssertion, newChallenge } from '../src/passkey.js';
import { recipients } from '../src/notify.js';

const ORIGIN = 'https://timemarketing2030.github.io';
const sha = b => createHash('sha256').update(b).digest();
const b64u = b => Buffer.from(b).toString('base64url');
const cd = (type, challenge, origin = ORIGIN) => b64u(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
function authData({ host = 'timemarketing2030.github.io', flags = 0x05, counter = 0 } = {}) {
  const b = Buffer.alloc(37); sha(host).copy(b, 0); b[32] = flags; b.writeUInt32BE(counter, 33); return b;
}

for (const [label, gen, alg, signer] of [
  ['ES256', () => generateKeyPairSync('ec', { namedCurve: 'P-256' }), -7, (d, k) => sign('sha256', d, k)],
  ['RS256', () => generateKeyPairSync('rsa', { modulusLength: 2048 }), -257, (d, k) => sign('sha256', d, k)],
  ['EdDSA', () => generateKeyPairSync('ed25519'), -8, (d, k) => sign(null, d, k)],
]) {
  test(`passkey ${label}: تسجيل ودخول`, () => {
    const { publicKey, privateKey } = gen();
    const spki = b64u(publicKey.export({ type: 'spki', format: 'der' }));
    const ch1 = newChallenge();
    const reg = verifyRegistration({ clientDataJSON: cd('webauthn.create', ch1), authenticatorData: b64u(authData()), publicKey: spki, alg }, { challenge: ch1 });
    assert.equal(reg.alg, alg); assert.equal(reg.rpId, 'timemarketing2030.github.io');

    const ch2 = newChallenge();
    const ad = authData({ counter: 5 });
    const cdj = cd('webauthn.get', ch2);
    const signature = b64u(signer(Buffer.concat([ad, sha(Buffer.from(cdj, 'base64url'))]), privateKey));
    const r = { clientDataJSON: cdj, authenticatorData: b64u(ad), signature };
    assert.deepEqual(verifyAssertion(r, reg, { challenge: ch2 }), { counter: 5 });

    // تحدي تاني، موقع تاني، توقيع متلعب فيه، عداد راجع لورا: كله مرفوض
    assert.throws(() => verifyAssertion(r, reg, { challenge: newChallenge() }), /انتهى/);
    const evil = cd('webauthn.get', ch2, 'https://evil.example');
    assert.throws(() => verifyAssertion({ ...r, clientDataJSON: evil }, reg, { challenge: ch2 }), /مش مسموح/);
    const bad = Buffer.from(signature, 'base64url'); bad[bad.length - 1] ^= 1;
    assert.throws(() => verifyAssertion({ ...r, signature: b64u(bad) }, reg, { challenge: ch2 }), /ماتطابقتش/);
    assert.throws(() => verifyAssertion(r, { ...reg, counter: 9 }, { challenge: ch2 }), /اتنسخت/);
  });
}

test('passkey: من غير بصمة (UV) مرفوض، ودومين تاني مرفوض', () => {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spki = b64u(publicKey.export({ type: 'spki', format: 'der' }));
  const ch = newChallenge();
  assert.throws(() => verifyRegistration({ clientDataJSON: cd('webauthn.create', ch), authenticatorData: b64u(authData({ flags: 0x01 })), publicKey: spki, alg: -7 }, { challenge: ch }), /لازم تأكيد/);
  assert.throws(() => verifyRegistration({ clientDataJSON: cd('webauthn.create', ch), authenticatorData: b64u(authData({ host: 'other.io' })), publicKey: spki, alg: -7 }, { challenge: ch }), /مش متسجلة/);
});

test('recipients: حسب الإيميل، الكل، البراند والقسم', () => {
  const ms = [
    { email: 'boss@x', isAdmin: true },
    { email: 'a@x', brands: { b1: { modules: { orders: 'fulfillment', ads: 'manager' } } } },
    { email: 'b@x', brands: { b1: { modules: { ads: 'media_buyer' } } } },
    { email: 'c@x', brands: { b2: { modules: { orders: 'viewer' } } } },
  ];
  assert.deepEqual(recipients(ms, { to: ['A@x', 'nobody@x'] }), ['a@x']);
  assert.equal(recipients(ms, { all: true }).length, 4);
  assert.deepEqual(recipients(ms, { admins: true }), ['boss@x']);
  assert.deepEqual(recipients(ms, { brandId: 'b1' }), ['boss@x', 'a@x', 'b@x']);
  assert.deepEqual(recipients(ms, { brandId: 'b1', module: 'ads', includeAdmins: false }), ['a@x', 'b@x']);
  assert.deepEqual(recipients(ms, { brandId: 'b1', module: 'ads', role: 'media_buyer', includeAdmins: false }), ['b@x']);
  assert.deepEqual(recipients(ms, {}), []);
});
