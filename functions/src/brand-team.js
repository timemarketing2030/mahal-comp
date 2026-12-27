// فريق البراند بإيد مدير البراند (brands[b].manager): يضيف أعضاء لبراندُه ويوزّع أدوار أقسامه.
// كل حاجة هنا على براند واحد: مابيلمسش أدوار العضو في براند تاني، ولا مدير النظام والمالك ومديري البراند،
// ولا قسم الحسابات، ومابيدّيش «مدير براند» ولا «مدير نظام» (دول لمدير النظام بس من الإدارة).
import { PRIVATE_MODULES, MANAGER_MODULES } from './roles.js';

const ROLE = /^[a-z_]{2,24}$/, MOD = /^[a-z][a-z0-9_-]{1,30}$/, EMAIL = /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/;
export const isBoss = m => !!(m?.isOwner || m?.isAdmin);
export const managesBrand = (me, brandId) => !!brandId && (isBoss(me) || me?.brands?.[brandId]?.manager === true);
// عضو مدير البراند مايقدرش يغيّره: المالك ومدير النظام والأمين العام ومدير براند (هو نفسه أو غيره)
export const locked = (target, brandId) => isBoss(target) || target?.brands?.[brandId]?.manager === true || target?.brands?.[brandId]?.secretary === true;
// القسم ينفع يتوزّع من مدير البراند: مفعّل في البراند ومش خاص (الحسابات)
export const assignable = (brand, mod) => MOD.test(String(mod || '')) && !PRIVATE_MODULES.includes(mod) && !MANAGER_MODULES.includes(mod) && brand?.modules?.[mod]?.enabled === true;
const view = (id, m, brandId) => ({ email: id, name: m.name || '', phone: m.phone || null, modules: Object.fromEntries(Object.entries(m.brands?.[brandId]?.modules || {}).filter(([k]) => !PRIVATE_MODULES.includes(k))),
  follower: m.brands?.[brandId]?.follower === true, secretary: m.brands?.[brandId]?.secretary === true, manager: m.brands?.[brandId]?.manager === true, locked: locked(m, brandId) });

export function brandTeamHandlers({ db, WS, HttpsError, log, addPhoneMember }) {
  const deny = (code, msg) => { throw new HttpsError(code, msg); };
  async function handle(req) {
    const meEmail = req.auth?.token?.email?.toLowerCase();
    if (!meEmail || !req.auth.token.email_verified) deny('unauthenticated', 'لازم تسجّل دخول.');
    const { action, brandId } = req.data || {};
    if (!brandId || String(brandId).includes('/')) deny('invalid-argument', 'البراند مش معروف.');
    const [meSnap, brandSnap] = await Promise.all([db.doc(`${WS}/members/${meEmail}`).get(), db.doc(`${WS}/brands/${brandId}`).get()]);
    const me = meSnap.data(), brand = brandSnap.data();
    if (!brand) deny('not-found', 'البراند مش موجود.');
    if (!managesBrand(me, brandId)) deny('permission-denied', 'فريق البراند لمدير البراند بس.');
    const by = { email: meEmail, name: me?.name || meEmail };

    if (action === 'list') {
      const s = await db.collection(`${WS}/members`).get();
      const shown = x => x && (x.manager || x.follower || x.secretary || !Object.keys(x.modules || {}).length || Object.keys(x.modules).some(k => !PRIVATE_MODULES.includes(k)));
      return s.docs.filter(d => shown(d.data()?.brands?.[brandId])).map(d => view(d.id, d.data(), brandId)).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    }

    if (action === 'add') {
      const name = String(req.data?.name || '').trim().slice(0, 80), email = String(req.data?.email || '').trim().toLowerCase(), phone = req.data?.phone;
      if (phone) {
        if (!name) deny('invalid-argument', 'اكتب اسم العضو.');
        const r = await addPhoneMember({ name, phone, brands: { [brandId]: { modules: {} } }, by: meEmail });
        await log(`ضاف ${name} لفريق ${brand.name || brandId} برقم الموبايل`, by, r.email);
        return { email: r.email, created: true };
      }
      if (!EMAIL.test(email)) deny('invalid-argument', 'اكتب إيميل صحيح أو رقم موبايل.');
      const ref = db.doc(`${WS}/members/${email}`), snap = await ref.get();
      if (snap.exists) {
        const t = snap.data();
        if (t.brands?.[brandId]) deny('already-exists', `${t.name || email} موجود في الفريق فعلًا.`);
        await ref.update({ brands: { ...(t.brands || {}), [brandId]: { modules: {} } } });
        await log(`ضاف ${t.name || email} لفريق ${brand.name || brandId}`, by, email);
        return { email, created: false };
      }
      if (!name) deny('invalid-argument', 'اكتب اسم العضو.');
      await ref.set({ name, brands: { [brandId]: { modules: {} } } });
      await log(`ضاف ${name} لفريق ${brand.name || brandId}`, by, email);
      return { email, created: true };
    }

    const email = String(req.data?.email || '').toLowerCase();
    if (!email || email.includes('/')) deny('invalid-argument', 'العضو مش معروف.');
    const ref = db.doc(`${WS}/members/${email}`), snap = await ref.get(), t = snap.data();
    if (!snap.exists || !t.brands?.[brandId]) deny('not-found', 'العضو ده مش في فريق البراند.');
    if (email === meEmail && !isBoss(me)) deny('permission-denied', 'ماتقدرش تغيّر أدوارك انت.');
    if (locked(t, brandId) && !isBoss(me)) deny('permission-denied', 'العضو ده أدواره من مدير النظام بس.');
    const who = t.name || email, bn = brand.name || brandId;

    if (action === 'role') {
      const mod = String(req.data?.module || ''), role = req.data?.role ? String(req.data.role) : null;
      if (!assignable(brand, mod)) deny('invalid-argument', 'القسم ده مش متاح للتوزيع من هنا.');
      if (role && !ROLE.test(role)) deny('invalid-argument', 'الدور مش معروف.');
      const modules = { ...(t.brands[brandId].modules || {}) };
      if (role) modules[mod] = role; else delete modules[mod];
      await ref.update({ brands: { ...t.brands, [brandId]: { ...t.brands[brandId], modules } } });
      await log(`${who}: ${mod} في ${bn} ← ${role || 'مالوش دور'}`, by, email);
      return { ok: true, modules };
    }
    if (action === 'follower') {
      const on = req.data?.on === true;
      const x = { ...t.brands[brandId] }; if (on) x.follower = true; else delete x.follower;
      await ref.update({ brands: { ...t.brands, [brandId]: x } });
      await log(`${on ? 'خلّى' : 'شال'} ${who} ${on ? 'متابع فريق' : 'من متابعة فريق'} ${bn}`, by, email);
      return { ok: true, follower: on };
    }
    if (action === 'remove') {
      // بيشيله من البراند ده بس؛ حسابه وأدواره في أي براند تاني زي ما هي. دور الحسابات (لو موجود) مابيتشالش من هنا
      const acc = Object.fromEntries(Object.entries(t.brands[brandId].modules || {}).filter(([k]) => PRIVATE_MODULES.includes(k)));
      const brands = { ...t.brands };
      if (Object.keys(acc).length) brands[brandId] = { modules: acc }; else delete brands[brandId];
      await ref.update({ brands });
      await log(`شال ${who} من فريق ${bn}`, by, email);
      return { ok: true };
    }
    deny('invalid-argument', 'طلب مش مفهوم.');
  }
  return { handle };
}
