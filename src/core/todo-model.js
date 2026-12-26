// «قايمة النهارده»: بنود ثابتة بترجع لوحدها حسب دور العضو في كل براند + بنود مضافة لشخص بعينه + اللي بيكتبه لنفسه.
// البنود الافتراضية هنا بالدور (مش بالاسم)، فأي عضو أو براند جديد ياخد قايمته من أول يوم. مدير النظام بيعدّلها من
// الإدارة ← قوايم الشغل، وبتتحفظ على مستوى المنصة (workspace.routines) كـ JSON: { roles: { <مفتاح>: [بنود] }, people: { <إيميل>: [بنود] } }.
// البند: { id, text, every: 'day' | 'week', src?, mod?, brand? }
//   src  العدّاد اللي collectTasks بيحسبه (stat). لما يوصل صفر البند بيتعلّم لوحده.
//   mod  قسم لازم يبقى مفعّل في البراند عشان البند يظهر (غير قسم الدور نفسه)
//   brand  البراند اللي البند بيتحسب عليه (لبنود الشخص بعينه بس)
const D = (id, text, src, mod) => ({ id, text, every: 'day', ...(src ? { src } : {}), ...(mod ? { mod } : {}) });
const W = (id, text, src, mod) => ({ ...D(id, text, src, mod), every: 'week' });

const ADS = [D('ads_yday', 'راجع صرف ونتايج إعلانات امبارح'), D('ads_camps', 'تابع الكامبينات الشغالة'), W('ads_ideas', 'اقترح فكرة أو كامبين جديدة')];
const SALES = [D('sales_carts', 'كلّم السلات المتروكة', 'sales.carts'), D('sales_follow', 'خلّص المتابعات المفتوحة', 'sales.follow')];
const SERVICE = [...SALES, W('sales_esc', 'راجع تصعيدات العملاء المفتوحة', null, 'csbot')];

// [المفتاح، الاسم في شاشة التعديل، القسم اللي بيتبعه، البنود]
export const TODO_ROLES = [
  ['manager', 'مدير البراند', null, [D('mgr_content', 'راجع الأفكار والمحتوى المستني قرارك', 'content.mine', 'content'), W('mgr_stuck', 'راجع المنتجات الواقفة وعند مين', null, 'products'), W('mgr_team', 'راجع إنجاز فريقك من «متابعة الفريق»')]],
  ['journey', 'اللي عليه مرحلة في رحلة المنتج', 'products', [D('jr_mine', 'خلّص المنتجات الواقفة عندك', 'products.mine')]],
  ['studio', 'فريق استوديو المحتوى', 'content', [D('st_mine', 'خلّص القطع المستنية دورك في الاستوديو', 'content.mine')]],
  ['studio:writer', 'استوديو: كتابة', 'content', [W('st_write', 'جهّز نصوص الأسبوع الجاي')]],
  ['studio:shooter', 'استوديو: تصوير', 'content', [W('st_shoot', 'رتّب تصوير الأسبوع')]],
  ['studio:designer', 'استوديو: تصميم ومونتاج', 'content', [W('st_design', 'رتّب المتأخر عليك مع مديرك')]],
  ['studio:publisher', 'استوديو: نشر', 'content', [D('st_pub', 'اتأكد إن منشورات النهارده نزلت')]],
  ['ads:media_buyer', 'الإعلانات: ميديا باير', 'ads', ADS],
  ['ads:manager', 'الإعلانات: مدير القسم', 'ads', ADS],
  ['seo:seo', 'السيو', 'seo', [D('seo_open', 'اشتغل على بنود السيو المفتوحة', 'seo.open'), W('seo_report', 'ابعت لمديرك اللي خلص واللي واقف')]],
  ['seo:manager', 'السيو: مدير القسم', 'seo', [W('seo_review', 'راجع شغل السيو مع المسؤول عنه')]],
  ['influencers:coordinator', 'البلوجرز: منسق', 'influencers', [D('inf_due', 'تابع البلوجرز اللي ميعاد نشرهم قرب أو فات'), W('inf_links', 'سجّل روابط ونتايج الفيديوهات')]],
  ['influencers:manager', 'البلوجرز: مدير القسم', 'influencers', [D('inf_due', 'تابع البلوجرز اللي ميعاد نشرهم قرب أو فات'), W('inf_links', 'سجّل روابط ونتايج الفيديوهات')]],
  ['sales:sales_agent', 'سيلز', 'sales', SALES],
  ['sales:service_agent', 'خدمة عملاء', 'sales', SERVICE],
  ['sales:agent', 'سيلز + خدمة عملاء', 'sales', SERVICE],
  ['inbox:agent', 'السوشيال: الرد', 'inbox', [D('inbox_reply', 'رد على رسائل وكومنتات السوشيال', 'inbox.left')]],
  ['follower', 'متابع الفريق', null, [D('fl_late', 'فكّر المتأخرين من الفريق', 'team.late'), W('fl_ideas', 'اقترح أفكار محتوى', null, 'content')]],
  ['channel', 'مسؤول منصة بيع', null, [D('ch_open', 'تابع الطلبات المفتوحة على منصاتك', 'channel.open', 'orders'), W('ch_left', 'ارفع المنتجات الناقصة على منصاتك', 'channel.left', 'products')]],
  ['packing:packer', 'مجهز المحل', 'packing', [D('pk_open', 'جهّز التجميعات وعلّم اللي جهز', 'packing.open')]],
  ['stock:keeper', 'مسؤول المخزون', 'stock', [D('sk_low', 'راجع المنتجات اللي قربت تخلص'), W('sk_count', 'جرد سريع للأصناف القليلة')]],
  ['fulfillment:fulfillment', 'تجهيز الطلبات', 'fulfillment', [D('ff_open', 'خلّص الطلبات والتجميعات المفتوحة', 'fulfillment.open'), D('ff_held', 'خد قرار في الطلبات الواقفة', 'fulfillment.held')]],
  ['fulfillment:manager', 'تجهيز الطلبات: مدير القسم', 'fulfillment', [D('ff_open', 'خلّص الطلبات والتجميعات المفتوحة', 'fulfillment.open'), D('ff_held', 'خد قرار في الطلبات الواقفة', 'fulfillment.held')]],
];
export const TODO_MAX = 140;

export function parseRoutines(raw) {
  let r = raw; try { if (typeof raw === 'string') r = JSON.parse(raw || '{}'); } catch { r = {}; }
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  return { roles: obj(r?.roles), people: obj(r?.people) };
}
export const cleanItems = l => (Array.isArray(l) ? l : []).filter(x => x?.id && String(x.text || '').trim()).map(x => ({ ...x, text: String(x.text).trim().slice(0, TODO_MAX), every: x.every === 'week' ? 'week' : 'day' }));
export const roleItems = (R, key) => cleanItems(Array.isArray(R?.roles?.[key]) ? R.roles[key] : TODO_ROLES.find(x => x[0] === key)?.[3]);

// مفاتيح القوايم اللي على العضو في البراند. duty = اسمه على مرحلة في رحلة المنتج.
export function todoKeys(member, brand, { duty = false } = {}) {
  const x = member?.brands?.[brand?.id] || {}, mods = x.modules || {}, em = String(member?.email || '').toLowerCase(), keys = [];
  if (x.manager === true) keys.push('manager');
  if (duty) keys.push('journey');
  for (const [m, r] of Object.entries(mods)) {
    if (!r || r === 'viewer') continue;
    if (m === 'content') {
      keys.push('studio');
      // التخصص الافتراضي لعضو الاستوديو كل التخصصات، فبنود التخصص بتظهر للي اتحدد تخصصه بس
      if (r === 'member' && Array.isArray(x.studio)) keys.push(...x.studio.map(s => 'studio:' + s));
    } else keys.push(m + ':' + r);
  }
  if (x.follower === true) keys.push('follower');
  if (em && (brand?.channels || []).some(c => c.status !== 'off' && String(c.owner || '').toLowerCase() === em)) keys.push('channel');
  return keys;
}

// بنود العضو في البراند (الثابت بالدور). focus: inFocus(member, brandId, moduleId)
export function brandItems(R, member, brand, { duty = false, focus = () => true } = {}) {
  const on = m => !m || (brand.modules?.[m]?.enabled === true && focus(m)), out = [], seen = new Set();
  for (const k of todoKeys(member, brand, { duty })) {
    const role = TODO_ROLES.find(x => x[0] === k);
    if (!role || !on(role[2])) continue;
    for (const i of roleItems(R, k)) {
      // نفس العدّاد مايتكررش (مدير براند وهو كمان عضو استوديو)
      if (!on(i.mod) || seen.has(i.id) || (i.src && seen.has(i.src))) continue;
      seen.add(i.id); if (i.src) seen.add(i.src);
      out.push(i);
    }
  }
  out.push(...personItems(R, member?.email).filter(i => i.brand === brand.id));
  return out;
}
export const personItems = (R, email) => cleanItems(R?.people?.[String(email || '').toLowerCase()]);

// ===== المواعيد (الرياض، والأسبوع بيبدأ السبت) =====
const DAY = 864e5, ry = t => new Date(t + 3 * 36e5);
export const dayKey = (t = Date.now()) => ry(t).toISOString().slice(0, 10);
export const weekKey = (t = Date.now()) => { const d = ry(t); return 'w' + new Date(d.getTime() - ((d.getUTCDay() + 1) % 7) * DAY).toISOString().slice(0, 10); };
export const periodOf = (item, t) => item.every === 'week' ? weekKey(t) : dayKey(t);

// حالة البند: mark = اللي متسجّل ('auto' أو وقت الضغطة)، n = العدد الحالي (undefined = مش معروف)
export function itemState(mark, n) {
  if (mark && mark !== 'auto') return { done: true, auto: false };
  if (n === 0) return { done: true, auto: true };
  if (n > 0) return { done: false, auto: false };
  return { done: mark === 'auto', auto: mark === 'auto' };
}
// كام خلص من كام: بيعدّ البنود الحالية بس (علامة على بند اتشال ماتتحسبش)
export const progress = (items, marks) => ({ total: items.length, done: items.filter(i => marks?.[i.id]).length });
// بنود العضو الشخصية: المفتوح، واللي خلص النهارده بس
export const ownList = (own, t = Date.now()) => Object.entries(own || {}).map(([id, x]) => ({ id, ...x }))
  .filter(x => x.text && (!x.done || dayKey(Date.parse(x.done)) === dayKey(t))).sort((a, b) => String(a.at).localeCompare(String(b.at)));
// اللي خلص من أكتر من أسبوعين بيتمسح مع أول كتابة جديدة
export const staleOwn = (own, t = Date.now()) => Object.entries(own || {}).filter(([, x]) => x?.done && Date.parse(x.done) < t - 14 * DAY).map(([id]) => id);
