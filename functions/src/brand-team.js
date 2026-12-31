// فريق البراند بإيد مدير البراند (brands[b].manager): يضيف أعضاء لبراندُه ويوزّع أدوار أقسامه.
// كل حاجة هنا على براند واحد: مابيلمسش أدوار العضو في براند تاني، ولا مدير النظام والمالك ومديري البراند،
// ولا قسم الحسابات، ومابيدّيش «مدير براند» ولا «مدير نظام» (دول لمدير النظام بس من الإدارة).
// مالك البراند (brands[b].brandOwner) أعلى منه جوه نفس البراند: يعيّن مدير البراند، يوزّع الحسابات (لو مفتوحة له)،
// ويعمل «أدوار جاهزة» = اسم + مجموعة أدوار أقسام، متخزنة في brands/<b>/m/team والسيرفر بس بيكتبها.
import { randomBytes } from 'node:crypto';
import { cleanLang, langName } from './lang.js';
import { PRIVATE_MODULES, MANAGER_MODULES, brandOwnerOf, ownerCan } from './roles.js';

const ROLE = /^[a-z_]{2,24}$/, MOD = /^[a-z][a-z0-9_-]{1,30}$/, EMAIL = /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/;
export const isBoss = m => !!(m?.isOwner || m?.isAdmin);
export const managesBrand = (me, brandId) => !!brandId && (isBoss(me) || me?.brands?.[brandId]?.manager === true);
// فوق مدير البراند في الفريق: مدير النظام والمالك، أو مالك البراند ده (لو «team» مفتوحة له)
export const runsTeam = (me, brandId) => isBoss(me) || ownerCan(me, brandId, 'team');
const seesPrivate = (me, brandId) => isBoss(me) || ownerCan(me, brandId, 'accounting');
// عضو مايقدرش يغيّره: المالك ومدير النظام والأمين العام ومالك البراند دايمًا، ومدير البراند إلا على مالك البراند
export const locked = (target, brandId, me = null) => isBoss(target) || brandOwnerOf(target, brandId) || target?.brands?.[brandId]?.secretary === true
  || (target?.brands?.[brandId]?.manager === true && !runsTeam(me, brandId));
// القسم ينفع يتوزّع: مفعّل في البراند ومش خاص (الحسابات للي مفتوحة له بس)
export const assignable = (brand, mod, brandId = null, me = null) => MOD.test(String(mod || '')) && (!PRIVATE_MODULES.includes(mod) || seesPrivate(me, brandId)) && !MANAGER_MODULES.includes(mod) && brand?.modules?.[mod]?.enabled === true;
const view = (id, m, brandId, me) => ({ email: id, name: m.name || '', phone: m.phone || null, lang: m.dialect || null, modules: Object.fromEntries(Object.entries(m.brands?.[brandId]?.modules || {}).filter(([k]) => seesPrivate(me, brandId) || !PRIVATE_MODULES.includes(k))),
  follower: m.brands?.[brandId]?.follower === true, secretary: m.brands?.[brandId]?.secretary === true, manager: m.brands?.[brandId]?.manager === true, brandOwner: brandOwnerOf(m, brandId), roleSet: m.brands?.[brandId]?.roleSet || null, locked: locked(m, brandId, me) });
const MAX_SETS = 30;

export function brandTeamHandlers({ db, WS, HttpsError, log, addPhoneMember }) {
  const deny = (code, msg) => { throw new HttpsError(code, msg); };
  async function handle(req) {
    const meEmail = req.auth?.token?.email?.toLowerCase();
    if (!meEmail || !req.auth.token.email_verified) deny('unauthenticated', 'لازم تسجّل دخول.');
    const { action, brandId } = req.data || {};
    const langIn = () => { try { return cleanLang(req.data?.lang); } catch (e) { return deny('invalid-argument', e.message); } };
    // كل واحد يختار لغة المنصة لنفسه («حسابي»). مابتغيّرش غير الخانة دي في مستنده هو
    if (action === 'myLang') {
      const lang = langIn(), ref = db.doc(`${WS}/members/${meEmail}`), m = (await ref.get()).data();
      if (!m) deny('permission-denied', 'حسابك مش في الفريق.');
      await ref.update({ dialect: lang });
      await log(`غيّر لغة المنصة عنده لـ ${lang ? langName(lang) : 'لغة البراند'}`, { email: meEmail, name: m.name || meEmail }, meEmail);
      return { ok: true, lang };
    }
    if (!brandId || String(brandId).includes('/')) deny('invalid-argument', 'البراند مش معروف.');
    const [meSnap, brandSnap] = await Promise.all([db.doc(`${WS}/members/${meEmail}`).get(), db.doc(`${WS}/brands/${brandId}`).get()]);
    const me = meSnap.data(), brand = brandSnap.data();
    if (!brand) deny('not-found', 'البراند مش موجود.');
    if (!managesBrand(me, brandId)) deny('permission-denied', 'فريق البراند لمدير البراند بس.');
    const by = { email: meEmail, name: me?.name || meEmail };

    if (action === 'list') {
      const s = await db.collection(`${WS}/members`).get();
      const shown = x => x && (x.manager || x.follower || x.secretary || !Object.keys(x.modules || {}).length || seesPrivate(me, brandId) || Object.keys(x.modules).some(k => !PRIVATE_MODULES.includes(k)));
      return s.docs.filter(d => shown(d.data()?.brands?.[brandId])).map(d => view(d.id, d.data(), brandId, me)).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    }

    // «الأدوار الجاهزة»: القراية لأي حد بيدير الفريق، والتعديل لمالك البراند ومدير النظام
    const teamRef = db.doc(`${WS}/brands/${brandId}/m/team`);
    const readSets = async () => { const l = (await teamRef.get()).data()?.sets; return Array.isArray(l) ? l : []; };
    // أدوار مسموح للشخص ده يوزّعها بس (قسم اتقفل أو حسابات مش مفتوحة له بتتشال)
    const allowed = mods => Object.fromEntries(Object.entries(mods || {}).filter(([k, r]) => assignable(brand, k, brandId, me) && ROLE.test(String(r || ''))).map(([k, r]) => [k, String(r)]));
    const bn = brand.name || brandId;
    // الدور الجاهز بيستبدل أدوار الأقسام كلها، ودور الحسابات اللي مش شايفه بيفضل زي ما هو
    const withSet = (x, s) => { const keep = seesPrivate(me, brandId) ? {} : Object.fromEntries(Object.entries(x.modules || {}).filter(([k]) => PRIVATE_MODULES.includes(k)));
      const y = { ...x, modules: { ...allowed(s.modules), ...keep }, roleSet: { id: s.id, title: s.title } }; if (s.follower) y.follower = true; else delete y.follower; return y; };
    const holders = async id => (await db.collection(`${WS}/members`).get()).docs.filter(d => d.data()?.brands?.[brandId]?.roleSet?.id === id);
    if (action === 'sets') return { sets: (await readSets()).map(s => seesPrivate(me, brandId) ? s : { ...s, modules: Object.fromEntries(Object.entries(s.modules || {}).filter(([k]) => !PRIVATE_MODULES.includes(k))) }), canEdit: runsTeam(me, brandId) };
    if (action === 'setSave' || action === 'setDelete') {
      if (!runsTeam(me, brandId)) deny('permission-denied', 'الأدوار الجاهزة لمالك البراند ومدير النظام بس.');
      const sets = await readSets(), id = req.data?.id ? String(req.data.id) : null, i = id ? sets.findIndex(s => s.id === id) : -1;
      if (id && i < 0) deny('not-found', 'الدور ده مش موجود.');
      if (action === 'setDelete') {
        if (i < 0) deny('invalid-argument', 'اختار الدور.');
        await teamRef.set({ sets: sets.filter(s => s.id !== id) });
        // اللي عليه الدور بتفضل أدواره زي ما هي، وبيتشال اسم الدور بس
        const on = await holders(id);
        for (const d of on) { const b = d.data().brands, { roleSet, ...x } = b[brandId]; await db.doc(`${WS}/members/${d.id}`).update({ brands: { ...b, [brandId]: x } }); }
        await log(`مسح دور «${sets[i].title}» من ${bn}`, by, null);
        return { ok: true };
      }
      const title = String(req.data?.title || '').trim().slice(0, 40), modules = allowed(req.data?.modules);
      if (!title) deny('invalid-argument', 'اكتب اسم الدور.');
      if (!Object.keys(modules).length) deny('invalid-argument', 'اختار قسم واحد على الأقل للدور.');
      if (sets.some(s => s.id !== id && s.title === title)) deny('already-exists', 'فيه دور بنفس الاسم.');
      if (!id && sets.length >= MAX_SETS) deny('failed-precondition', `أقصى عدد ${MAX_SETS} دور.`);
      // دور حسابات مكتوب في الدور الجاهز ومش شايفه: بيفضل، مايضيعش مع الحفظ
      const kept = i < 0 || seesPrivate(me, brandId) ? {} : Object.fromEntries(Object.entries(sets[i].modules || {}).filter(([k]) => PRIVATE_MODULES.includes(k)));
      const s = { id: id || randomBytes(6).toString('hex'), title, modules: { ...modules, ...kept }, follower: req.data?.follower === true };
      await teamRef.set({ sets: i < 0 ? [...sets, s] : sets.map(x => x.id === id ? s : x) });
      // التعديل بيوصل لكل اللي عليهم الدور
      let people = 0;
      if (id) for (const d of await holders(id)) { const t = d.data(); if (d.id === meEmail || locked(t, brandId, me)) continue;
        await db.doc(`${WS}/members/${d.id}`).update({ brands: { ...t.brands, [brandId]: withSet(t.brands[brandId], s) } }); people++; }
      await log(`${id ? 'عدّل' : 'عمل'} دور «${title}» في ${bn}${people ? ` (اتطبق على ${people})` : ''}`, by, null);
      return { set: s, people };
    }

    if (action === 'add') {
      const outside = me?.outside === true && !isBoss(me); // فريق مالك من بره الشركة = من بره الشركة
      const name = String(req.data?.name || '').trim().slice(0, 80), email = String(req.data?.email || '').trim().toLowerCase(), phone = req.data?.phone, lang = langIn();
      if (phone) {
        if (!name) deny('invalid-argument', 'اكتب اسم العضو.');
        const r = await addPhoneMember({ name, phone, brands: { [brandId]: { modules: {} } }, outside, by: meEmail, ...(lang || brand.lang ? { lang } : {}) });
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
      await ref.set({ name, brands: { [brandId]: { modules: {} } }, ...(outside ? { outside: true } : {}), ...(lang ? { dialect: lang } : {}) });
      await log(`ضاف ${name} لفريق ${brand.name || brandId}`, by, email);
      return { email, created: true };
    }

    const email = String(req.data?.email || '').toLowerCase();
    if (!email || email.includes('/')) deny('invalid-argument', 'العضو مش معروف.');
    const ref = db.doc(`${WS}/members/${email}`), snap = await ref.get(), t = snap.data();
    if (!snap.exists || !t.brands?.[brandId]) deny('not-found', 'العضو ده مش في فريق البراند.');
    if (email === meEmail && !isBoss(me)) deny('permission-denied', 'ماتقدرش تغيّر أدوارك انت.');
    if (locked(t, brandId, me) && !isBoss(me)) deny('permission-denied', runsTeam(me, brandId) || !t.brands[brandId].manager || brandOwnerOf(t, brandId) ? 'العضو ده أدواره من مدير النظام بس.' : 'مدير البراند أدواره من مالك البراند أو مدير النظام.');
    const who = t.name || email;

    // لغة المنصة عنده (في كل براند هو فيه). null = زي لغة البراند
    if (action === 'lang') {
      const lang = langIn();
      await ref.update({ dialect: lang });
      await log(`${who}: لغة المنصة ← ${lang ? langName(lang) : 'لغة البراند'}`, by, email);
      return { ok: true, lang };
    }
    if (action === 'role') {
      const mod = String(req.data?.module || ''), role = req.data?.role ? String(req.data.role) : null;
      if (!assignable(brand, mod, brandId, me)) deny('invalid-argument', 'القسم ده مش متاح للتوزيع من هنا.');
      if (role && !ROLE.test(role)) deny('invalid-argument', 'الدور مش معروف.');
      const modules = { ...(t.brands[brandId].modules || {}) };
      if (role) modules[mod] = role; else delete modules[mod];
      const { roleSet, ...x } = t.brands[brandId]; // تغيير دور قسم لوحده = مابقاش على الدور الجاهز
      await ref.update({ brands: { ...t.brands, [brandId]: { ...x, modules } } });
      await log(`${who}: ${mod} في ${bn} ← ${role || 'مالوش دور'}`, by, email);
      return { ok: true, modules };
    }
    if (action === 'setApply') {
      const s = (await readSets()).find(x => x.id === String(req.data?.id || ''));
      if (!s) deny('not-found', 'الدور ده مش موجود.');
      const x = withSet(t.brands[brandId], s);
      await ref.update({ brands: { ...t.brands, [brandId]: x } });
      await log(`${who}: دور «${s.title}» في ${bn}`, by, email);
      return { ok: true, modules: x.modules };
    }
    // رجوع بعد دور جاهز: الأدوار اللي كانت عليه قبله (زرار «تراجع»)
    if (action === 'roles') {
      const x = withSet(t.brands[brandId], { modules: req.data?.modules, follower: req.data?.follower === true });
      const back = (await readSets()).find(s => s.id === String(req.data?.id || ''));
      if (back) x.roleSet = { id: back.id, title: back.title }; else delete x.roleSet;
      await ref.update({ brands: { ...t.brands, [brandId]: x } });
      await log(`${who}: رجّع أدواره في ${bn}`, by, email);
      return { ok: true };
    }
    if (action === 'manager') {
      if (!runsTeam(me, brandId)) deny('permission-denied', 'تعيين مدير البراند لمالك البراند أو مدير النظام.');
      const on = req.data?.on === true, x = { ...t.brands[brandId] };
      if (!on && x.brandOwner) deny('failed-precondition', 'ده مالك البراند. بيتغيّر من الإدارة ← الفريق.');
      if (on) x.manager = true; else delete x.manager;
      await ref.update({ brands: { ...t.brands, [brandId]: x } });
      await log(`${on ? 'خلّى' : 'شال'} ${who} ${on ? 'مدير براند' : 'من إدارة براند'} ${bn}`, by, email);
      return { ok: true, manager: on };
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
      const acc = Object.fromEntries(Object.entries(t.brands[brandId].modules || {}).filter(([k]) => PRIVATE_MODULES.includes(k) && !seesPrivate(me, brandId)));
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
