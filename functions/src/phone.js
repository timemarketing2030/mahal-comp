// الدخول برقم الموبايل (كود SMS من Firebase): مفيش تسجيل مفتوح.
// قبل ما المتصفح يطلب الكود، السيرفر بيتأكد إن الرقم لعضو في الفريق وبيربطه بحساب الدخول بتاع إيميله،
// فالتوكن بيطلع بنفس الإيميل والقواعد والصلاحيات زي ما هي. اللي يعدّي من غير السيرفر بيطلعله حساب من غير إيميل، والقواعد رافضاه.
import { createHash, randomBytes } from 'node:crypto';
import { isPhoneMember, normalizePhone, PHONE_HINT, phoneMemberId } from './phone-model.js';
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
    if (!phone) throw new HttpsError('invalid-argument', PHONE_HINT);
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

  // حساب الدخول بتاع عضو بإيميل من غير رقم (بيتعمل أول مرة)، وبيرجّع الـ uid
  async function account(email, name) {
    const u = await orNull(auth.getUserByEmail(email));
    if (!u) return (await auth.createUser({ email, emailVerified: true, displayName: name || undefined })).uid;
    if (!u.emailVerified) await auth.updateUser(u.uid, claimPatch(u));
    return u.uid;
  }

  // حساب الدخول بتاع العضو مربوط بإيميله ورقمه (بيتعمل أول مرة)، وبيرجّع الـ uid
  async function link(email, name, phone) {
    const holder = await orNull(auth.getUserByPhoneNumber(phone));
    if (holder && holder.email?.toLowerCase() !== email) await release(holder);
    const u = await orNull(auth.getUserByEmail(email));
    if (!u) return (await auth.createUser({ email, emailVerified: true, phoneNumber: phone, displayName: name || undefined })).uid;
    if (!u.emailVerified) await auth.updateUser(u.uid, { ...claimPatch(u), phoneNumber: phone });
    else if (u.phoneNumber !== phone) await auth.updateUser(u.uid, { phoneNumber: phone });
    return u.uid;
  }

  // قبل إرسال الكود (من غير دخول). mode: 'password' = بيدخل برقمه وكلمة مرور: بيرجّع هويته الداخلية بس ومفيش رسالة
  async function start(req) {
    const phone = need(req.data?.phone);
    if (await hit('ip_' + hash(ipOf(req)), HOUR, LIMITS.ipPerHour)) throw new HttpsError('resource-exhausted', 'محاولات كتير من عندك. استنى ساعة وجرّب تاني.');
    const docs = await find(phone);
    if (!docs.length) throw new HttpsError('not-found', 'الرقم ده مش متسجل في الفريق. ابعته لمدير النظام يضيفه.');
    if (docs.length > 1) throw new HttpsError('failed-precondition', 'الرقم ده متسجل لأكتر من عضو. كلّم مدير النظام.');
    if (req.data?.mode === 'password') {
      // إيميل حقيقي مابيتقالش لحد بيسأل برقم؛ الهوية الداخلية بس (مالهاش معنى بره المنصة)
      if (!isPhoneMember(docs[0].id)) throw new HttpsError('failed-precondition', 'حسابك عليه إيميل. اكتب إيميلك بدل الرقم.');
      return { email: docs[0].id };
    }
    const over = await hit('tel_' + hash(phone), 24 * HOUR, LIMITS.perDay, LIMITS.gapMs);
    if (over === 'gap') throw new HttpsError('resource-exhausted', 'الكود لسه مبعوت. استنى دقيقة وجرّب تاني.');
    if (over) throw new HttpsError('resource-exhausted', 'طلبت أكواد كتير النهارده. ادخل بطريقة تانية أو كلّم مدير النظام.');

    await link(docs[0].id, docs[0].data()?.name, phone);
    return { phone };
  }

  // مدير النظام: add = عضو جديد برقم من غير إيميل · set = رقم عضو موجود (فاضي = شيله)
  // password = كلمة مرور لأي عضو (اللي ليه إيميل يقدر يعملها أو يغيّرها بنفسه كمان من «نسيت كلمة المرور»)
  // مستند عضو جديد برقم موبايل. رقم سعودي أو يمني ← لغة المنصة عنده من أول دخول (بتتغيّر من خانة اللغة)
  // lang: null = زي لغة البراند · undefined = من الرقم
  async function create(who, phone, brands = {}, outside = false, lang = { 966: 'sa', 967: 'ye' }[String(phone).slice(1, 4)] || null) {
    const id = phoneMemberId(randomBytes(6).toString('hex'));
    await db.doc(`${WS}/members/${id}`).set({ name: who, phone, brands, ...(outside ? { outside: true } : {}), ...(lang ? { dialect: lang } : {}) });
    return id;
  }
  // إضافة عضو برقم من «فريق البراند» (مدير البراند): اللي بينادي هو اللي اتأكد من الصلاحية وبيسجّل الحركة
  async function addPhoneMember({ name, phone: raw, brands, outside = false, lang }) {
    const phone = need(raw), taken = (await find(phone))[0];
    if (taken) throw new HttpsError('already-exists', `الرقم ده متسجل لـ ${taken.data()?.name || taken.id}.`);
    return { email: await create(String(name).trim().slice(0, 80), phone, brands, outside, lang), phone };
  }
  async function manage(req) {
    const by = await requireAdmin(req.auth);
    const { action, name, email } = req.data || {};
    const phone = req.data?.phone || action === 'add' ? need(req.data?.phone) : null;
    const taken = phone ? (await find(phone)).find(d => d.id !== email) : null;
    if (taken) throw new HttpsError('already-exists', `الرقم ده متسجل لـ ${taken.data()?.name || taken.id}.`);

    if (action === 'add') {
      const who = String(name || '').trim().slice(0, 80);
      if (!who) throw new HttpsError('invalid-argument', 'اكتب اسم العضو.');
      const id = await create(who, phone);
      await log(`ضاف ${who} للفريق برقم الموبايل`, by, id);
      return { email: id, phone };
    }
    if (!['set', 'password'].includes(action) || !email || String(email).includes('/')) throw new HttpsError('invalid-argument', 'طلب مش مفهوم.');
    const ref = db.doc(`${WS}/members/${email}`), m = await ref.get();
    if (!m.exists) throw new HttpsError('not-found', 'العضو ده مش موجود.');
    const old = m.data()?.phone || null;
    if (action === 'password') {
      const pass = String(req.data?.password || '');
      if (!old && isPhoneMember(email)) throw new HttpsError('failed-precondition', 'سجّل رقم موبايله الأول.');
      if (pass.length < 8 || pass.length > 100) throw new HttpsError('invalid-argument', 'كلمة المرور لازم 8 حروف أو أكتر.');
      const uid = old ? await link(email, m.data()?.name, old) : await account(email, m.data()?.name);
      await auth.updateUser(uid, { password: pass }); // Firebase بيقفل الجلسات القديمة لوحده
      await log(`غيّر كلمة مرور ${m.data()?.name || email}`, by, email);
      return { email, phone: old };
    }
    if (old === phone) return { email, phone };
    await ref.update({ phone });
    const holder = old && await orNull(auth.getUserByPhoneNumber(old));
    if (holder) await release(holder);
    await log(`${phone ? (old ? 'غيّر' : 'سجّل') : 'شال'} رقم موبايل ${m.data()?.name || email}`, by, email);
    return { email, phone };
  }
  // «حسابي»: العضو يسجّل أو يغيّر رقمه هو. selfCheck قبل الكود، وبعد ما Firebase يأكد الكود الرقم بيتركّب على حسابه،
  // وselfSave بياخده من حساب الدخول نفسه (مش من كلام المتصفح)، فمفيش رقم بيتحفظ من غير كود صح
  const mineElse = async (phone, email) => (await find(phone)).some(d => d.id !== email);
  async function selfCheck(req, email, m) {
    const phone = need(req.data?.phone);
    if (phone === m.phone) throw new HttpsError('failed-precondition', 'ده رقمك المتسجل فعلًا.');
    if (await hit('ip_' + hash(ipOf(req)), HOUR, LIMITS.ipPerHour)) throw new HttpsError('resource-exhausted', 'محاولات كتير من عندك. استنى ساعة وجرّب تاني.');
    if (await mineElse(phone, email)) throw new HttpsError('already-exists', 'الرقم ده متسجل لعضو تاني. كلّم مدير النظام.');
    for (const key of ['tel_' + hash(phone), 'me_' + hash(email)]) {
      const over = await hit(key, 24 * HOUR, LIMITS.perDay, LIMITS.gapMs);
      if (over === 'gap') throw new HttpsError('resource-exhausted', 'الكود لسه مبعوت. استنى دقيقة وجرّب تاني.');
      if (over) throw new HttpsError('resource-exhausted', 'طلبت أكواد كتير النهارده. جرّب بكرة.');
    }
    return { phone };
  }
  async function selfSave(req, email, m) {
    const u = await auth.getUser(req.auth.uid), phone = normalizePhone(u.phoneNumber);
    if (!phone) throw new HttpsError('failed-precondition', 'الرقم لسه ماتأكدش. اطلب كود جديد.');
    if (await mineElse(phone, email)) { await auth.updateUser(u.uid, { phoneNumber: null }); throw new HttpsError('already-exists', 'الرقم ده متسجل لعضو تاني. كلّم مدير النظام.'); }
    if (phone === m.phone) return { phone, changed: false };
    await db.doc(`${WS}/members/${email}`).update({ phone });
    return { phone, changed: true };
  }
  return { start, manage, addPhoneMember, selfCheck, selfSave };
}
