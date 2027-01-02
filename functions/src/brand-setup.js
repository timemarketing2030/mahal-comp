// ربط البراند بإيد مالكه (brands[b].brandOwner): حدود الربط، وقنوات البراند من غير ما يكتب في مستند البراند بنفسه.
// القاعدة: أي حاجة هنا على براند واحد. حساب مربوط ببراند تاني مابيتلمسش ولا بيظهر، ومفاتيح تطبيقات المنصة لمدير النظام بس.
import { canConnect, canTraits, brandOwnerOf } from './roles.js';

export const BRAND_ID = /^[\w-]{1,40}$/;

// حساب (إعلانات أو سوشيال) رجع من موافقة عملها البراند ده: new جديد · mine بتاعه · free محدش واخده · taken بتاع براند تاني
export function claim(prev, brandId) {
  if (!prev) return 'new';
  if (prev.brandId) return prev.brandId === brandId ? 'mine' : 'taken';
  return prev.via && prev.via !== brandId ? 'taken' : 'free';
}
// الحساب ده يبان للبراند في شاشة الربط بتاعته؟ (بتاعه، أو جه من ربطه ولسه ماتحددش)
export const visibleTo = (a, brandId) => a.brandId ? a.brandId === brandId : a.via === brandId;
// حسابات الإعلانات اللي تبان وقت اختيار الحملات. strict = البراند ليه مالك واللي بيختار مش مدير نظام: حسابات الشركة اللي من غير براند مابتبانش له
export const pickable = (a, brandId, strict = false) => !a.off && (visibleTo(a, brandId) || (!a.brandId && !a.via && !strict));
export const hasBrandOwner = (members, brandId) => members.some(m => brandOwnerOf(m, brandId));

// الموقع ده أو خاصية أناليتكس دي متسجلين لبراند تاني؟ (إيميل السيرفر بيقرا الكل، فمالك براند مايقراش أرقام غيره)
const hostOf = s => String(s || '').trim().toLowerCase().replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
const digits = s => String(s || '').replace(/\D/g, '');
export function seoTaken(brands, brandId, { site, property }) {
  const h = hostOf(site), p = digits(property);
  const near = (a, b) => a === b || a.endsWith('.' + b) || b.endsWith('.' + a);
  return brands.some(b => { if (b.id === brandId) return false; const s = b.modules?.seo || {}, g = hostOf(s.gscSite), q = digits(s.gaProperty);
    return !!((h && g && near(h, g)) || (p && q && p === q)); });
}

// أفعال القنوات: addChannel · label · owner · toggle · remove. type بيتبعت مع الرقم عشان لو القايمة اتغيرت من مكان تاني مانغيّرش قناة غلط
export function brandSetupHandler({ db, WS, HttpsError, log, types, extra = {} }) {
  const deny = (code, msg) => { throw new HttpsError(code, msg); };
  return async req => {
    const email = req.auth?.token?.email?.toLowerCase(), d = req.data || {}, brandId = String(d.brandId || '');
    if (!email || !req.auth.token.email_verified) deny('unauthenticated', 'لازم تسجّل دخول.');
    if (!BRAND_ID.test(brandId)) deny('invalid-argument', 'البراند مش معروف.');
    const me = (await db.doc(`${WS}/members/${email}`).get()).data();
    if (/^trait[A-Z]/.test(String(d.action || ''))) { if (!canTraits(me, brandId)) deny('permission-denied', 'خصائص البراند لمالكه أو مدير النظام بس.'); }
    else if (!canConnect(me, brandId)) deny('permission-denied', 'الربط لمالك البراند أو مدير النظام بس.');
    const by = { email, name: me.name || email };
    if (Object.hasOwn(extra, d.action)) return extra[d.action](brandId, d, by, me);

    const ref = db.doc(`${WS}/brands/${brandId}`), target = d.action === 'owner' && d.email ? (await db.doc(`${WS}/members/${String(d.email).toLowerCase().replace(/\//g, '')}`).get()).data() : null;
    let text = '';
    const out = await db.runTransaction(async tx => {
      const brand = (await tx.get(ref)).data();
      if (!brand) deny('not-found', 'البراند مش موجود.');
      const chs = [...(brand.channels || [])];
      if (d.action === 'addChannel') {
        const type = String(d.type || '');
        if (!types.includes(type)) deny('invalid-argument', 'المنصة دي مش متاحة.');
        if (chs.length >= 40) deny('failed-precondition', 'عدد القنوات كبير. شيل اللي مش محتاجه.');
        chs.push({ type, status: 'pending' }); text = `ضاف قناة ${type}`;
      } else {
        const i = d.index, ch = Number.isInteger(i) ? chs[i] : null;
        if (!ch || ch.type !== d.type) deny('failed-precondition', 'القنوات اتغيّرت من مكان تاني. حدّث الصفحة وجرّب تاني.');
        if (d.action === 'label') { chs[i] = { ...ch, label: String(d.label || '').trim().slice(0, 80) }; text = `غيّر اسم قناة ${ch.type}`; }
        else if (d.action === 'owner') {
          if (d.email && !(target && (target.isAdmin || target.isOwner || target.brands?.[brandId]))) deny('invalid-argument', 'الشخص ده مش في فريق البراند.');
          chs[i] = { ...ch, owner: d.email ? String(d.email).toLowerCase() : null }; text = `مسؤول ${ch.type}: ${target?.name || d.email || 'محدش'}`;
        } else if (d.action === 'toggle') {
          chs[i] = { ...ch, status: d.on === true ? (ch.info ? (ch.info.waiting ? 'waiting' : 'live') : 'pending') : 'off' }; text = `${ch.type}: ${d.on === true ? 'تشغيل' : 'إيقاف'}`;
        } else if (d.action === 'remove') {
          if (ch.secretKey) deny('failed-precondition', 'القناة دي متوصلة. افصلها الأول وبعدين شيلها.');
          // ترقيم القنوات بيدخل في المفتاح المحفوظ ولينك التنبيهات، فالشيل من النص بيلخبط اللي بعدها
          if (chs.slice(i + 1).some(x => x.secretKey)) deny('failed-precondition', 'فيه قنوات متوصلة بعدها. وقّفها بدل ما تشيلها.');
          chs.splice(i, 1); text = `شال قناة ${ch.type}`;
        } else deny('invalid-argument', 'طلب مش مفهوم.');
      }
      tx.update(ref, { channels: chs });
      return { channels: chs, name: brand.name || brandId };
    });
    await log(`${out.name}: ${text}`, brandId, by);
    return { ok: true, channels: out.channels };
  };
}
