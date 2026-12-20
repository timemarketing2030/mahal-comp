// الدخول بالبصمة (WebAuthn / passkey) من غير أي مكتبة.
// التسجيل: الموبايل بيدّينا المفتاح العام (getPublicKey) ونحفظه. الدخول: نتأكد من التوقيع بالمفتاح ده.
// المتصفح بيسأل عن البصمة/الوش/قفل الشاشة بنفسه، والبصمة نفسها عمرها ما بتطلع من الجهاز.
import { createHash, createPublicKey, verify as cverify, randomBytes } from 'node:crypto';

// المواقع اللي المنصة شغالة عليها. البصمة مربوطة بالدومين، فموقع تاني مايقدرش يستخدمها.
export const ALLOWED_ORIGINS = [
  'https://timemarketing2030.github.io',
  'https://ajdad-products.web.app',
  'https://ajdad-products.firebaseapp.com',
];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const sha256 = b => createHash('sha256').update(b).digest();
const fromB64u = s => Buffer.from(String(s || ''), 'base64url');
export const newChallenge = () => randomBytes(32).toString('base64url');
// معرّف ثابت للشخص جوه البصمة (مش الإيميل نفسه)
export const userHandleFor = email => sha256('mahal:' + email.toLowerCase()).subarray(0, 16).toString('base64url');

class PasskeyError extends Error {}
const fail = msg => { throw new PasskeyError(msg); };

export function checkClientData(b64, { type, challenge, origins = ALLOWED_ORIGINS }) {
  let c;
  try { c = JSON.parse(fromB64u(b64).toString('utf8')); } catch { fail('رد البصمة مش مفهوم.'); }
  if (c.type !== type) fail('نوع الطلب غلط.');
  if (c.challenge !== challenge) fail('الطلب انتهى أو اتستخدم قبل كده. جرّب تاني.');
  if (!origins.includes(c.origin) && !LOCAL.test(c.origin)) fail('الموقع ده مش مسموح له.');
  return c.origin;
}

export function parseAuthData(buf) {
  if (buf.length < 37) fail('بيانات الجهاز ناقصة.');
  const flags = buf[32];
  return { rpIdHash: buf.subarray(0, 32), up: !!(flags & 1), uv: !!(flags & 4), counter: buf.readUInt32BE(33) };
}

function checkAuthData(ad, origin) {
  const a = parseAuthData(ad);
  if (!a.rpIdHash.equals(sha256(new URL(origin).hostname))) fail('البصمة دي مش متسجلة للموقع ده.');
  if (!a.up || !a.uv) fail('لازم تأكيد بالبصمة أو قفل الشاشة.');
  return a;
}

const ALGS = { '-7': 'ES256', '-257': 'RS256', '-8': 'EdDSA' };

// التسجيل: r = { clientDataJSON, authenticatorData, publicKey (SPKI base64url), alg }
export function verifyRegistration(r, { challenge, origins } = {}) {
  const origin = checkClientData(r.clientDataJSON, { type: 'webauthn.create', challenge, origins });
  const a = checkAuthData(fromB64u(r.authenticatorData), origin);
  if (!ALGS[r.alg]) fail('نوع المفتاح ده مش مدعوم على الجهاز ده.');
  try { createPublicKey({ key: fromB64u(r.publicKey), format: 'der', type: 'spki' }); } catch { fail('المتصفح ماادّاش مفتاح صالح. حدّث المتصفح وجرّب تاني.'); }
  return { publicKey: r.publicKey, alg: +r.alg, counter: a.counter, rpId: new URL(origin).hostname };
}

// الدخول: r = { clientDataJSON, authenticatorData, signature }، cred = المحفوظ وقت التسجيل
export function verifyAssertion(r, cred, { challenge, origins } = {}) {
  const origin = checkClientData(r.clientDataJSON, { type: 'webauthn.get', challenge, origins });
  const ad = fromB64u(r.authenticatorData);
  const a = checkAuthData(ad, origin);
  const data = Buffer.concat([ad, sha256(fromB64u(r.clientDataJSON))]);
  const key = createPublicKey({ key: fromB64u(cred.publicKey), format: 'der', type: 'spki' });
  const sig = fromB64u(r.signature);
  let ok = false;
  try {
    ok = cred.alg === -8 ? cverify(null, data, key, sig)
      : cred.alg === -257 ? cverify('sha256', data, key, sig)
        : cverify('sha256', data, { key, dsaEncoding: 'der' }, sig);
  } catch { ok = false; }
  if (!ok) fail('البصمة ماتطابقتش.');
  // العداد لازم يزيد (لو الجهاز بيعدّ). لو رجع لورا يبقى المفتاح منسوخ.
  if (a.counter && cred.counter && a.counter <= cred.counter) fail('البصمة دي اتنسخت على جهاز تاني. امسحها وسجّلها من جديد.');
  return { counter: a.counter };
}

export const isPasskeyError = e => e instanceof PasskeyError;

// ─────────── الدوال (بتتنادى من index.js) ───────────
// المجموعات: passkeys/{credId} = { email, publicKey, alg, counter, device, rpId, createdAt, lastUsed }
//            passkeyChallenges/{id} = { challenge, mode, email, exp } — السيرفر بس
export function passkeyHandlers({ db, WS, HttpsError, memberOf, mint, notifyUsers }) {
  const err = e => { if (isPasskeyError(e)) throw new HttpsError('permission-denied', e.message); throw e; };
  const authed = async auth => {
    const email = auth?.token?.email?.toLowerCase();
    if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول الأول.');
    const m = await memberOf(email);
    if (!m) throw new HttpsError('permission-denied', 'الإيميل ده مش في الفريق.');
    return { email, m };
  };
  const takeChallenge = async (id, mode) => {
    const ref = db.doc(`${WS}/passkeyChallenges/${String(id || 'x').replace(/\//g, '')}`);
    const s = await ref.get();
    if (!s.exists) throw new HttpsError('failed-precondition', 'الطلب انتهى. جرّب تاني.');
    await ref.delete(); // كل طلب يتستخدم مرة واحدة
    const c = s.data();
    if (c.mode !== mode || c.exp < Date.now()) throw new HttpsError('failed-precondition', 'الطلب انتهى. جرّب تاني.');
    return c;
  };

  return {
    // بداية: تسجيل بصمة جديدة (لازم دخول) أو دخول/فتح قفل
    async options({ auth, data }) {
      const mode = data?.mode === 'register' ? 'register' : data?.mode === 'unlock' ? 'unlock' : 'login';
      let email = null, name = '', exclude = [];
      if (mode !== 'login') {
        ({ email } = await authed(auth)); name = auth.token.name || '';
        exclude = (await db.collection(`${WS}/passkeys`).where('email', '==', email).get()).docs.map(d => d.id);
      }
      const challenge = newChallenge();
      const ref = await db.collection(`${WS}/passkeyChallenges`).add({ challenge, mode, email, exp: Date.now() + 3 * 60e3 });
      return { id: ref.id, challenge, mode, ...(mode === 'register' ? { user: { id: userHandleFor(email), name: email, displayName: name || email } } : {}), credIds: exclude };
    },

    async register({ auth, data }) {
      const { email } = await authed(auth);
      const c = await takeChallenge(data?.id, 'register');
      if (c.email !== email) throw new HttpsError('permission-denied', 'الطلب ده مش بتاعك.');
      const credId = String(data?.credential?.id || '');
      if (!/^[A-Za-z0-9_-]{8,400}$/.test(credId)) throw new HttpsError('invalid-argument', 'معرّف البصمة غلط.');
      let v; try { v = verifyRegistration(data.credential, { challenge: c.challenge }); } catch (e) { err(e); }
      const device = String(data?.device || '').slice(0, 60);
      await db.doc(`${WS}/passkeys/${credId}`).set({ email, ...v, device, createdAt: new Date(), lastUsed: null });
      await db.collection(`${WS}/events`).add({ type: 'security', text: `سجّل بصمة جديدة (${device || 'جهاز'})`, by: email, at: new Date() });
      notifyUsers?.([email], { type: 'security', title: 'اتضافت بصمة لحسابك', body: `من ${device || 'جهاز جديد'}. لو مش انت، امسحها من «حسابي».`, link: '#/all/me' }).catch(() => {});
      return { ok: true };
    },

    // الدخول بالبصمة: بيرجّع مفتاح دخول للمنصة. فتح القفل: بيتأكد إن البصمة بتاعة نفس الشخص الداخل.
    async login({ auth, data }) {
      const unlock = data?.unlock === true;
      const c = await takeChallenge(data?.id, unlock ? 'unlock' : 'login');
      const credId = String(data?.credential?.id || '');
      if (!/^[A-Za-z0-9_-]{8,400}$/.test(credId)) throw new HttpsError('invalid-argument', 'معرّف البصمة غلط.');
      const ref = db.doc(`${WS}/passkeys/${credId}`);
      const s = await ref.get();
      if (!s.exists) throw new HttpsError('not-found', 'البصمة دي مش متسجلة. ادخل بجوجل وسجّلها من «حسابي».');
      const cred = s.data();
      let v; try { v = verifyAssertion(data.credential, cred, { challenge: c.challenge }); } catch (e) { err(e); }
      await ref.update({ counter: v.counter, lastUsed: new Date() });
      if (unlock) {
        const { email } = await authed(auth);
        if (email !== cred.email || c.email !== email) throw new HttpsError('permission-denied', 'البصمة دي مش بتاعة الحساب ده.');
        return { ok: true };
      }
      const m = await memberOf(cred.email);
      if (!m) throw new HttpsError('permission-denied', 'الإيميل ده اتشال من الفريق.');
      return { token: await mint(cred.email, m.name), email: cred.email };
    },
  };
}
