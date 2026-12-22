// الدخول برقم الموبايل (كود SMS من Firebase): مفيش تسجيل مفتوح.
// قبل ما المتصفح يطلب الكود، السيرفر بيتأكد إن الرقم لعضو في الفريق وبيربطه بحساب الدخول بتاع إيميله،
// فالتوكن بيطلع بنفس الإيميل والقواعد والصلاحيات زي ما هي. اللي يعدّي من غير السيرفر بيطلعله حساب من غير إيميل، والقواعد رافضاه.
import { createHash, randomBytes } from 'node:crypto';
import { normalizePhone, phoneMemberId } from './phone-model.js';
import { claimPatch } from './password.js';

const MIN = 60_000, HOUR = 60 * MIN;
export const LIMITS = { gapMs: MIN, perDay: 5, ipPerHour: 20 }; // الرسالة بفلوس، والرد بيقول الرقم متسجل ولا لأ، فلازم حد للاتنين

const hash = v => createHash('sha256').update(String(v)).digest('hex').slice(0, 32);
// آخر عنوان في X-Forwarded-For هو اللي جوجل بيحطه؛ اللي قبله المتصفح يقدر يزوّره
const ipOf = req => String(req.rawRequest?.headers?.['x-forwarded-for'] || '').split(',').pop().trim() || 'unknown';

// auth: من firebase-admin/auth أو وهمي في الاختبار · requireAdmin(auth) بيرجّع إيميل مدير النظام أو يرفض
export function phoneHandlers({ db, WS, auth, HttpsError, requireAdmin, log, now = () => Date.now() }) {
  const members = db.collection(`${WS}/members`);
  const find = async phone => (await members.where('phone', '==', phone).limit(2).get()).docs;
  const orNull = p => p.catch(e => { if (e?.code === 'auth/user-not-found') return null; throw e; });
  const need = raw => {
    const phone = normalizePhone(raw);
    if (!phone) throw new HttpsError('invalid-argument', 'اكتب رقم موبايل سعودي (05…) أو مصري (01…) صحيح.');
    return phone;
  };

  // عدّاد في transaction عشان الطلبات المتوازية ماتعدّيش الحد
  const hit = (key, windowMs, max, gapMs = 0) => db.runTransaction(async tx => {
    const ref = db.doc(`${WS}/pwreq/${key}`), t = now();
    const at = ((await tx.get(ref)).data()?.hits || []).filter(x => t - x < windowMs);
    if (at.length >= max) return 'max';
    if (gapMs && at.length && t - at[at.length - 1] < gapMs) return 'gap';
    tx.set(ref, { hits: [...at, t] });
    return null;
  });

  // يشيل الرقم من حساب دخول ويقفل جلساته (رقم اتغيّر أو اتنقل لعضو تاني)
  async function release(u) {
    if (!u.email) return auth.deleteUser(u.uid); // حساب برقم بس، اتعمل من برّه المنصة
    await auth.updateUser(u.uid, { phoneNumber: null });
    await auth.revokeRefreshTokens(u.uid);
  }

  // قبل إرسال الكود (من غير دخول)
  async function start(req) {
    const phone = need(req.data?.phone);
    if (await hit('ip_' + hash(ipOf(req)), HOUR, LIMITS.ipPerHour)) throw new HttpsError('resource-exhausted', 'محاولات كتير من عندك. استنى ساعة وجرّب تاني.');
    const docs = await find(phone);
    if (!docs.length) throw new HttpsError('not-found', 'الرقم ده مش متسجل في الفريق. ابعته لمدير النظام يضيفه.');
    if (docs.length > 1) throw new HttpsError('failed-precondition', 'الرقم ده متسجل لأكتر من عضو. كلّم مدير النظام.');
    const over = await hit('tel_' + hash(phone), 24 * HOUR, LIMITS.perDay, LIMITS.gapMs);
    if (over === 'gap') throw new HttpsError('resource-exhausted', 'الكود لسه مبعوت. استنى دقيقة وجرّب تاني.');
    if (over) throw new HttpsError('resource-exhausted', 'طلبت أكواد كتير النهارده. ادخل بطريقة تانية أو كلّم مدير النظام.');

    const email = docs[0].id, name = docs[0].data()?.name || undefined;
    const holder = await orNull(auth.getUserByPhoneNumber(phone));
    if (holder && holder.email?.toLowerCase() !== email) await release(holder);
    const u = await orNull(auth.getUserByEmail(email));
    if (!u) await auth.createUser({ email, emailVerified: true, phoneNumber: phone, displayName: name });
    else if (!u.emailVerified) await auth.updateUser(u.uid, { ...claimPatch(u), phoneNumber: phone });
    else if (u.phoneNumber !== phone) await auth.updateUser(u.uid, { phoneNumber: phone });
    return { phone };
  }

  // مدير النظام: add = عضو جديد برقم من غير إيميل · set = رقم عضو موجود (فاضي = شيله)
  async function manage(req) {
    const by = await requireAdmin(req.auth);
    const { action, name, email } = req.data || {};
    const phone = req.data?.phone || action === 'add' ? need(req.data?.phone) : null;
    const taken = phone ? (await find(phone)).find(d => d.id !== email) : null;
    if (taken) throw new HttpsError('already-exists', `الرقم ده متسجل لـ ${taken.data()?.name || taken.id}.`);

    if (action === 'add') {
      const who = String(name || '').trim().slice(0, 80);
      if (!who) throw new HttpsError('invalid-argument', 'اكتب اسم العضو.');
      const id = phoneMemberId(randomBytes(6).toString('hex'));
      // رقم سعودي ← نبرة المنصة سعودي من أول دخول (تتغير من خانة الجنسية)
      await db.doc(`${WS}/members/${id}`).set({ name: who, phone, brands: {}, ...(String(phone).startsWith('+966') ? { dialect: 'sa' } : {}) });
      await log(`ضاف ${who} للفريق برقم الموبايل`, by, id);
      return { email: id, phone };
    }
    if (action !== 'set' || !email || String(email).includes('/')) throw new HttpsError('invalid-argument', 'طلب مش مفهوم.');
    const ref = db.doc(`${WS}/members/${email}`), m = await ref.get();
    if (!m.exists) throw new HttpsError('not-found', 'العضو ده مش موجود.');
    const old = m.data()?.phone || null;
    if (old === phone) return { email, phone };
    await ref.update({ phone });
    const holder = old && await orNull(auth.getUserByPhoneNumber(old));
    if (holder) await release(holder);
    await log(`${phone ? (old ? 'غيّر' : 'سجّل') : 'شال'} رقم موبايل ${m.data()?.name || email}`, by, email);
    return { email, phone };
  }
  return { start, manage };
}
