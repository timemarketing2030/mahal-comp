// نسخة تلقائية من functions/src/brand-traits.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// خصائص البراند (إدارة البراند ← خصائص البراند): الشكل (الاسم، اللوجو، الألوان)، إيه يظهر من الأقسام، إعدادات الأقسام اللي مالك البراند يقدر يغيّرها، والاقتراحات.
// كله على براند واحد، ومن غير أي اسم براند. الأصل هنا والنسخة في src/shared (شوف sync-shared.mjs).

import { cleanLang } from './lang.js';

export const DEFAULT_LOOK = { primary: '#2b2f36', accent: '#c9a227' };
export const CURRENCIES = ['SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'USD'];
export const LOGO_MAX = 30000; // اللوجو المرفوع متحفظ جوه مستند البراند (صورة صغيرة)، والباك أب خانته 45 ألف حرف

// ===== الأقسام اللي بتظهر وبتختفي =====
// «إخفاء» بيشيل القسم من القوايم للكل، والبيانات والسحب شغالين عادي (modules.<id>.hidden). القفل الكامل (enabled) من «الإدارة».
export const SECTIONS = ['channels', 'products', 'stock', 'content', 'influencers', 'series', 'sales', 'csbot', 'inbox', 'fulfillment', 'packing', 'factory', 'daysales', 'ads', 'seo', 'accounting', 'suppliers'];
const FOLLOWS = { channels: 'orders' }, NO_SWITCH = ['suppliers']; // المنصات بتفعيل الطلبات، والموردين موجودة دايمًا
export const sectionOn = (brand, id) => NO_SWITCH.includes(id) || brand?.modules?.[FOLLOWS[id] || id]?.enabled === true;
export const sectionHidden = (brand, id) => brand?.modules?.[id]?.hidden === true;
export const sectionShown = (brand, id) => sectionOn(brand, id) && !sectionHidden(brand, id);
export function sectionPatch(brand, id, on) {
  if (!on) return { [`modules.${id}.hidden`]: true };
  const out = { [`modules.${id}.hidden`]: false };
  if (!sectionOn(brand, id)) out[`modules.${FOLLOWS[id] || id}.enabled`] = true;
  return out;
}

// ===== إعدادات الأقسام المسموحة لمالك البراند (الأسامي والشرح من config القسم في src/modules/index.js) =====
// لينكات الأنظمة والشيتات ومفاتيح الربط مش هنا: دي لمدير النظام
export const FIELDS = {
  sales: ['goods', 'installments'],
  content: ['autoIdeas', 'ideaTerms', 'ideaRules', 'ideaCountries', 'ideaEvery'],
  series: ['label'],
  csbot: ['botName'],
  inbox: ['postsPerWeek', 'instagramUser', 'tiktokUser', 'snapUser', 'no_meta', 'no_tiktok', 'no_youtube', 'no_snap'],
  ads: ['monthTarget', 'targetRoas', 'budgets', 'settleDays'],
  seo: ['brandTerms'],
  daysales: ['taxPct'],
  accounting: ['shipCostPerOrder', 'payFeePct', 'dailyCostPct'],
};
const BOOL = ['autoIdeas', 'no_meta', 'no_tiktok', 'no_youtube', 'no_snap'];

// ===== الألوان =====
const HEX = /^#[0-9a-f]{6}$/i;
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const lum = c => { const [r, g, b] = rgb(c).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
export const READABLE = 4.5;
export const readable = c => contrast(c, '#ffffff') >= READABLE; // الكتابة على اللون الأساسي بيضا في المنصة كلها
export function darken(c) { let a = rgb(c); while (!readable(hex(a))) a = a.map(v => Math.floor(v * .94)); return hex(a); }
export const far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
export const PALETTES = [['بني عود', '#6b4423', '#c9a227'], ['كحلي وذهبي', '#1f3b4d', '#d4a64a'], ['أخضر ملكي', '#1f4d3a', '#c8a951'], ['عنابي', '#6d1f33', '#d9a58a'], ['أسود وذهبي', '#1f1f1f', '#c9a227'], ['بنفسجي', '#4b2e6b', '#d8b4e2'], ['أزرق', '#1d4ed8', '#f59e0b'], ['وردي', '#9d2f5f', '#f2b8c6']];

// لونين من بكسلات اللوجو (RGBA). null = اللوجو أبيض/أسود/رمادي بس
export function pickColors(px) {
  const box = new Map(); let seen = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [r, g, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]]; if (a < 128) continue; seen++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 28 || mn > 235 || mx < 24) continue;
    const k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5), x = box.get(k) || { n: 0, s: [0, 0, 0] };
    x.n++; x.s[0] += r; x.s[1] += g; x.s[2] += b; box.set(k, x);
  }
  const list = [...box.values()].filter(x => x.n >= Math.max(3, seen * .01)).map(x => ({ n: x.n, c: hex(x.s.map(v => v / x.n)) })).sort((a, b) => b.n - a.n).slice(0, 8);
  if (!list.length) return null;
  const main = list.find(x => readable(x.c)) || list[0], primary = darken(main.c);
  const second = list.filter(x => far(x.c, primary) > 90).sort((a, b) => lum(b.c) - lum(a.c))[0];
  return { primary, accent: second?.c || hex(rgb(main.c).map(v => v + (255 - v) * .5)) };
}

// ===== الحفظ: بيرجّع { patch, text } أو بيرمي سبب بالعربي =====
const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const LOOK = {
  name: v => { const x = line(v, 60); if (!x) throw new Error('اسم البراند ماينفعش يبقى فاضي.'); return x; },
  tagline: v => line(v, 120),
  currency: v => { if (!CURRENCIES.includes(v)) throw new Error('العملة مش معروفة.'); return v; },
  lang: v => cleanLang(v) || 'eg',
  primary: v => { if (!HEX.test(v)) throw new Error('اللون مش مظبوط.'); return v.toLowerCase(); },
  accent: v => LOOK.primary(v),
  logo: v => [...line(v, 24)].slice(0, 8).join(''),
  logoBg: v => { if (v && v !== 'transparent' && !HEX.test(v)) throw new Error('لون الخلفية مش مظبوط.'); return v || ''; },
  logoUrl: v => { const s = String(v || '').trim(); if (!s) return '';
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(s)) { if (s.length > LOGO_MAX) throw new Error('صورة اللوجو كبيرة. جرّب صورة أبسط.'); return s; }
    if (/^https:\/\/[^\s"'<>]+$/.test(s) && s.length <= 500) return s;
    throw new Error('اللوجو لازم يبقى صورة، أو رابط بيبدأ بـ https://'); },
};
const NAMES = { name: 'الاسم', tagline: 'الوصف القصير', currency: 'العملة', lang: 'اللغة', primary: 'اللون الأساسي', accent: 'لون التمييز', logo: 'الرمز', logoUrl: 'اللوجو', logoBg: 'خلفية اللوجو' };
export function lookPatch(set) {
  const keys = Object.keys(set || {}).filter(k => Object.hasOwn(LOOK, k));
  if (!keys.length) throw new Error('مفيش حاجة تتحفظ.');
  return { patch: Object.fromEntries(keys.map(k => [['name', 'tagline', 'currency', 'lang'].includes(k) ? k : 'identity.' + k, LOOK[k](set[k])])), text: 'غيّر ' + keys.map(k => NAMES[k]).join(' و') };
}
export function fieldPatch(mod, field, v) {
  if (!Object.hasOwn(FIELDS, mod) || !FIELDS[mod].includes(field)) throw new Error('الإعداد ده من مدير النظام بس.');
  return { [`modules.${mod}.${field}`]: BOOL.includes(field) ? v === true : String(v ?? '').trim().slice(0, 1000) };
}
export const TIP_ID = /^[a-z][\w-]{1,40}$/i;
export const offList = (list, id, off) => { const s = new Set(Array.isArray(list) ? list : []); off ? s.add(id) : s.delete(id); return [...s].slice(-60); };
// اللي بيرجع للشاشة بعد الحفظ
export const traitsOf = b => ({ name: b.name || '', tagline: b.tagline || '', currency: b.currency || 'SAR', lang: b.lang || 'eg', identity: b.identity || {}, modules: b.modules || {}, tipsOff: b.tipsOff || [] });

// ===== الاقتراحات =====
// ctx: { logo فيه لوجو؟, colors: لونين اللوجو أو null, team: [{ manager, brandOwner, modules }] أو null, has(cap) الموصّلات فيها القدرة دي, can(id) القسم متاح للشخص ده }
// كل اقتراح: { id, icon, title, why, ok اسم الزرار, act: { look } أو { section, on } أو { open } }
const STAFF = ['packing', 'factory', 'stock', 'sales', 'csbot', 'influencers', 'inbox', 'seo']; // أقسام شغلها على ناس: من غير حد عليها بتبقى زحمة
export function suggest(b, { logo = true, colors = null, team = null, has = () => false, can = () => true, nameOf = id => id } = {}) {
  const out = [], tip = (id, icon, title, why, ok, act) => out.push({ id, icon, title, why, ok, act });
  const primary = HEX.test(b.identity?.primary) ? b.identity.primary : DEFAULT_LOOK.primary, shown = id => sectionShown(b, id);
  if (!logo) tip('logo', '🖼️', 'ارفع لوجو البراند', 'بيظهر في القايمة وعلى فواتيرك بدل الرمز.', 'ارفع اللوجو', { open: 'logo' });
  if (!readable(primary)) tip('contrast', '👓', 'غمّق اللون الأساسي شوية', 'الكتابة عليه بيضا، واللون الفاتح بيخلّيها صعبة القراية.', 'غمّقه', { look: { primary: darken(primary) } });
  if (colors && far(colors.primary, primary) > 60) tip('logocolors', '🎨', 'استخدم ألوان اللوجو بتاعك', 'لونين مأخوذين من صورة اللوجو، فالمنصة تبقى شبه متجرك.', 'طبّق الألوان', { look: colors });
  if (!b.tagline) tip('tagline', '✍️', 'اكتب وصف قصير للبراند', 'سطر زي «عطور وعود وبخور»، بيظهر تحت الاسم في الرئيسية.', 'اكتبه', { open: 'tagline' });
  if (has('orders') && can('channels') && !shown('channels')) tip('show-channels', '🏪', `أظهر «${nameOf('channels')}»`, 'متجرك متوصل وطلباته بتيجي، بس الفريق مش شايفها.', 'أظهره', { section: 'channels', on: true });
  if (has('orders') && can('fulfillment') && !shown('fulfillment')) tip('show-fulfillment', '🧾', `أظهر «${nameOf('fulfillment')}»`, 'متجرك متوصل، ومنه بتطلع البوليصات والفواتير.', 'أظهره', { section: 'fulfillment', on: true });
  if (shown('sales') && !b.modules?.sales?.goods) tip('goods', '📞', 'اكتب البراند بيبيع إيه', 'بيتكتب في رسايل العملاء بدل كلمة «منتجاتنا».', 'اكتبه', { open: 'sales.goods' });
  if (shown('content') && b.modules?.content?.autoIdeas === true && !b.modules.content.ideaTerms) tip('ideaterms', '💡', 'حدد كلمات البحث عن أفكار المحتوى', 'من غيرها الاقتراح التلقائي بيدوّر بأسامي المنتجات بس.', 'اكتبها', { open: 'content.ideaTerms' });
  if (team) for (const id of STAFF) if (shown(id) && can(id) && !team.some(m => m.modules?.[id])) tip('hide-' + id, '🙈', `اخفي «${nameOf(id)}» لحد ما تحتاجه`, 'ظاهر في القايمة ومفيش حد في الفريق ماسكه. بياناته بتفضل زي ما هي.', 'اخفيه', { section: id, on: false });
  return out;
}

// ===== السيرفر: أفعال brandSetup اللي بتبدأ بـ trait (مالك البراند أو مدير النظام، شوف canTraits في roles.js) =====
export function traitsSetup({ db, WS, HttpsError, log, seesAccounting }) {
  const bad = (m, code = 'invalid-argument') => { throw new HttpsError(code, m); };
  const tryOr = f => { try { return f(); } catch (e) { return bad(e.message); } };
  const money = (id, me, brandId) => { if (id === 'accounting' && !seesAccounting(me, brandId)) bad('الحسابات مقفولة من مدير النظام.', 'permission-denied'); };
  // كل فعل بيقرا البراند ويكتب الحقول اللي اتغيرت بس، في معاملة واحدة
  const write = async (brandId, by, make) => {
    const ref = db.doc(`${WS}/brands/${brandId}`); let text = '';
    await db.runTransaction(async tx => { const b = (await tx.get(ref)).data(); if (!b) bad('البراند مش موجود.', 'not-found'); const r = make(b); text = r.text; tx.update(ref, r.patch); });
    if (text) await log(text, brandId, by);
    return { ok: true, brand: traitsOf((await ref.get()).data()) };
  };
  return {
    traitLook: (brandId, d, by) => write(brandId, by, () => tryOr(() => lookPatch(d.set))),
    traitSection: (brandId, d, by, me) => { const id = String(d.id || ''); if (!SECTIONS.includes(id)) bad('القسم ده مش معروف.'); money(id, me, brandId);
      return write(brandId, by, b => ({ patch: sectionPatch(b, id, d.on === true), text: `${d.on === true ? 'أظهر' : 'أخفى'} قسم ${id}` })); },
    traitField: (brandId, d, by, me) => { money(d.mod, me, brandId); return write(brandId, by, () => ({ patch: tryOr(() => fieldPatch(String(d.mod), String(d.field), d.value)), text: `غيّر إعداد ${d.mod}.${d.field}` })); },
    traitTip: (brandId, d, by) => { if (!TIP_ID.test(String(d.id || ''))) bad('الاقتراح مش معروف.'); return write(brandId, by, b => ({ patch: { tipsOff: offList(b.tipsOff, d.id, d.off === true) }, text: '' })); },
  };
}
