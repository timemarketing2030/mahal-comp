// الدخول بالإيميل والباسورد: مفيش تسجيل مفتوح. الباسورد بيتعمل من لينك بيوصل على الإيميل،
// والسيرفر بيجهّز حساب الدخول للإيميلات اللي متضافة في الفريق بس.
// الرد واحد دايمًا (حتى لو الإيميل مش في الفريق) عشان محدش يعرف مين متسجل.
import { randomBytes } from 'node:crypto';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WAIT_MS = 60_000; // طلب واحد في الدقيقة لكل إيميل

export const OK = { ok: true };

// حساب مش متأكد ممكن يكون حد من برّه عمله بإيميل العضو: قبل ما نأكده بنغيّر الباسورد ونشيل أي طريقة دخول تانية
// مربوطة بيه (رقم موبايل أو حساب خارجي)، عشان اللي عمله مايفضلش يقدر يدخل بيها.
export const claimPatch = u => {
  const other = (u.providerData || []).map(p => p.providerId).filter(p => p !== 'password' && p !== 'phone');
  return { emailVerified: true, password: randomBytes(24).toString('base64url'), phoneNumber: null, ...(other.length ? { providersToUnlink: other } : {}) };
};

// auth: { getUserByEmail, createUser, deleteUser }  — من firebase-admin/auth أو وهمي في الاختبار
export function passwordHandlers({ db, WS, auth, HttpsError, now = () => Date.now() }) {
  // بيتنده قبل sendPasswordResetEmail من المتصفح (أول مرة أو نسيت كلمة المرور)
  async function prepare(req) {
    const email = String(req.data?.email || '').trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 200) throw new HttpsError('invalid-argument', 'اكتب إيميل صحيح.');
    const member = await db.doc(`${WS}/members/${email}`).get();
    if (!member.exists) return OK;
    const lock = db.doc(`${WS}/pwreq/${email}`);
    const last = (await lock.get()).data()?.at || 0;
    // طلب تاني جوه الدقيقة: نفس الرد بالظبط ومن غير ما نعمل حاجة (رسالة مختلفة كانت بتكشف إن الإيميل في الفريق)
    if (now() - last < WAIT_MS) return OK;
    await lock.set({ at: now() });
    let u = null;
    try { u = await auth.getUserByEmail(email); } catch (e) { if (e?.code !== 'auth/user-not-found') throw e; }
    // حساب مش متأكد (زي حسابات تطبيق المنتجات القديم على نفس المشروع، أو حد عمله من برّه):
    // مانمسحوش عشان بياناته القديمة مربوطة بيه، بس نأكده ونغيّر الباسورد لحاجة عشوائية،
    // فأي حد كان عارف الباسورد القديم مايقدرش يدخل، والعضو يعمل باسورد جديد من اللينك.
    if (u && !u.emailVerified) await auth.updateUser(u.uid, claimPatch(u));
    // الإيميل متأكد لأنه في الفريق، والباسورد مش هيتعمل غير من لينك بيوصل على الإيميل نفسه
    if (!u) await auth.createUser({ email, emailVerified: true, displayName: member.data()?.name || undefined });
    return OK;
  }
  return { prepare };
}
