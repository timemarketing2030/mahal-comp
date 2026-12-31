// «حسابي»: كل عضو يعدّل بياناته هو بس (الاسم، الصورة، الموبايل، إشعاراته، والخروج من أجهزته التانية).
// الإيميل والأدوار والبراندات مابيتلمسوش من هنا؛ دول للإدارة.
import { cleanName, nameKey, cleanNotify } from './account-model.js';

export const MAX_PHOTO = 4 * 1024 * 1024;

// photos: { make(buf) → buf، save(buf) → url، drop(url) } · phones: selfCheck/selfSave من phone.js · mint(email, name) → توكن دخول
export function accountHandlers({ db, WS, auth, HttpsError, log, photos, phones, mint }) {
  const deny = (code, msg) => { throw new HttpsError(code, msg); };
  const clean = (fn, v) => { try { return fn(v); } catch (e) { return deny('invalid-argument', e.message); } };

  return async function handle(req) {
    const email = req.auth?.token?.email?.toLowerCase();
    if (!email || !req.auth.token.email_verified) deny('unauthenticated', 'لازم تسجّل دخول.');
    const ref = db.doc(`${WS}/members/${email}`), m = (await ref.get()).data(), d = req.data || {}, uid = req.auth.uid;
    if (!m) deny('permission-denied', 'حسابك مش في الفريق.');
    const say = text => log(text, { email, name: m.name || email }, email);

    if (d.action === 'name') {
      const name = clean(cleanName, d.name);
      if (name === m.name) return { name };
      const all = (await db.collection(`${WS}/members`).get()).docs;
      if (all.some(x => x.id !== email && nameKey(x.data().name) === nameKey(name))) deny('already-exists', 'الاسم ده لعضو تاني في الفريق. زوّد اسم العيلة مثلًا.');
      await ref.update({ name });
      await auth.updateUser(uid, { displayName: name }).catch(e => console.warn('displayName', e.message)); // اسمه في سجل النشاط
      await say(`غيّر اسمه من ${m.name || email} لـ ${name}`);
      return { name };
    }
    if (d.action === 'photo') {
      let url = null;
      if (d.data) {
        const buf = Buffer.from(String(d.data), 'base64');
        if (!buf.length || buf.length > MAX_PHOTO) deny('invalid-argument', 'الصورة كبيرة. اختار صورة أقل من 4 ميجا.');
        let out; try { out = await photos.make(buf); } catch { deny('invalid-argument', 'الملف ده مش صورة مفهومة. جرّب JPG أو PNG.'); }
        url = await photos.save(out);
      }
      await ref.update({ photo: url });
      if (m.photo) await photos.drop(m.photo).catch(e => console.warn('photo drop', e.message));
      return { photo: url };
    }
    if (d.action === 'notify') {
      const notify = clean(cleanNotify, d.notify);
      await ref.update({ notify });
      return { notify };
    }
    if (d.action === 'phoneCheck') return phones.selfCheck(req, email, m);
    if (d.action === 'phoneSave') {
      const r = await phones.selfSave(req, email, m);
      if (r.changed) await say(m.phone ? 'غيّر رقم موبايله' : 'سجّل رقم موبايله');
      return { phone: r.phone };
    }
    // يخرج من كل الأجهزة ويرجّع توكن يدخّل الجهاز ده تاني. signOutBefore: التطبيق المفتوح على جهاز تاني بيشوفها ويقفل على طول
    if (d.action === 'signOutOthers') {
      const token = await mint(email, m.name); // الأول: لو فشل مايبقاش خرج من جهازه هو كمان
      await auth.revokeRefreshTokens(uid);
      const at = Date.parse((await auth.getUser(uid)).tokensValidAfterTime) || Date.now();
      await ref.update({ signOutBefore: at });
      // الأجهزة التانية ماتستقبلش إشعاراته بعد الخروج
      const t = (await db.collection(`${WS}/pushTokens`).where('email', '==', email).get()).docs.filter(x => x.id !== d.keepPush);
      await Promise.all(t.map(x => x.ref.delete()));
      await say('خرج من كل أجهزته التانية');
      return { token, at };
    }
    return deny('invalid-argument', 'طلب مش مفهوم.');
  };
}
