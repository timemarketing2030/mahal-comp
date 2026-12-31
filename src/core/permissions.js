import { MODULES } from '../modules/index.js';
import { brandHas } from '../connectors/index.js';
import { sectionHidden } from '../shared/brand-traits.js';

// المنصات اللي قسم المنتجات بيشتغل عليها = مفاتيح CAPS في products/model.js (مكتوبة هنا عشان الملف الكبير مايتحملش مع كل فتحة؛ فيه اختبار إنهم زي بعض)
export const PRODUCT_CHANNELS = ['salla', 'woocommerce', 'trendyol', 'amazon', 'noon'];

// شكل العضو:
// { email, name, isOwner, isAdmin, brands: { <brandId>: { modules: { <moduleId>: <role> } } } }
// المالك ومدير النظام بيشوفوا كل حاجة. الباقي حسب دوره في كل قسم في كل براند.

export function brandsFor(member, brands) {
  if (!member) return [];
  brands = brands.filter(b => !b.archived);
  if (member.isAdmin) return brands;
  // براند تجريبي (زي حساب مراجعين التطبيق): مايظهرش للمالك المتابع ولا يدخل في أرقامه. مدير النظام وأعضاء البراند نفسه بيشوفوه عادي
  if (member.isOwner) return brands.filter(b => !b.demo);
  return brands.filter(b => hasRoleIn(member, b));
}

// أدوار الشخص في أقسام البراند المفعّلة بس: دور في قسم مقفول في البراند ده مالوش لازمة
export function liveRoles(member, brand) {
  const mods = member?.brands?.[brand?.id]?.modules || {};
  return Object.fromEntries(Object.entries(mods).filter(([id, r]) => r && brand.modules?.[id]?.enabled === true));
}

// ليه دور فعلي في البراند ده؟ (مدير البراند أو دور في قسم مفعّل). غير كده = مالوش دور:
// البراند مايظهرلوش خالص في لوحته، ومش بيتحسب عليه في الموظف المثالي.
export function hasRoleIn(member, brand) {
  if (!member || !brand) return false;
  if (member.isOwner || member.isAdmin) return true;
  return !!(member.brands?.[brand.id]?.manager || member.brands?.[brand.id]?.follower || member.brands?.[brand.id]?.secretary || Object.keys(liveRoles(member, brand)).length);
}

// شغله في كل برانداته شاشات المحل بس (المخزون و/أو تجهيز المحل)؟ بيرجّع أول براند (المنصة بتفتحله على شاشته على طول)
const DESK = ['packing', 'stock', 'factory'];
export const deskOf = (member, brand) => { const r = liveRoles(member, brand); return DESK.find(d => r[d]) || null; };
export function stockOnly(member, brands) {
  if (!member || member.isOwner || member.isAdmin || !brands?.length) return null;
  const only = b => { const r = Object.keys(liveRoles(member, b)); return !member.brands?.[b.id]?.manager && r.length > 0 && r.every(x => DESK.includes(x)); };
  return brands.every(only) ? brands[0] : null;
}

// «مالك البراند» (brands[b].brandOwner، ودايمًا معاها manager): كل اللي عند مدير البراند، وفوقه شاشة «إدارة البراند» والحسابات والأدوار الجاهزة،
// وكله جوه البراند ده بس. مدير النظام يقفل أي اختيار من الأربعة (brands[b].ownerOff). نفس functions/src/roles.js.
export const OWNER_OPTS = [['accounting', 'يشوف الحسابات وصافي الربح'], ['connect', 'يربط المتجر والإعلانات والسوشيال بنفسه'], ['team', 'يعيّن مدير البراند ويعمل أدوار جديدة'], ['traits', 'يغيّر شكل البراند وخصائصه وإيه يظهر من الأقسام']];
export const isBrandOwner = (member, brandId) => { const b = brandId && member?.brands?.[brandId]; return !!b && b.brandOwner === true && b.manager === true; };
export const ownerCan = (member, brandId, what) => isBrandOwner(member, brandId) && !(member.brands[brandId].ownerOff || []).includes(what);

export function roleIn(member, brandId, moduleId) {
  if (!member) return null;
  if (member.isOwner || member.isAdmin) return 'manager';
  if (MODULES.find(m => m.id === moduleId)?.managersOnly) return member.brands?.[brandId]?.manager ? 'manager' : null; // حتى لو فيه دور قديم مكتوب
  // مدير البراند = مدير كل الأقسام ما عدا الحسابات (نفس firestore.rules و functions/src/roles.js)
  if (member.brands?.[brandId]?.manager && (moduleId !== 'accounting' || ownerCan(member, brandId, 'accounting'))) return 'manager';
  const mods = member.brands?.[brandId]?.modules || {};
  // قسم مركزي (الموظف المثالي): مالوش دور بيتوزّع في البراند. مدير البراند = مديره، وأي حد ليه دور في البراند = مشاهد
  if (MODULES.find(m => m.id === moduleId)?.central) {
    const x = member.brands?.[brandId];
    return x?.manager || mods[moduleId] === 'manager' ? 'manager' : Object.values(mods).some(Boolean) ? 'viewer' : null;
  }
  if (mods[moduleId]) return mods[moduleId];
  const inh = MODULES.find(m => m.id === moduleId)?.inherit;
  return (inh && inh.map[mods[inh.from]]) || null;
}

// البراندات اللي القسم ده شغل الشخص فيها (دور شغل، مش مشاهدة). أكتر من براند = شغل القسم بيتجمّع في كارت واحد في «صفحتي»،
// والقسم اللي ليه شاشة مجمّعة (workIn، زي تجهيز الطلبات) بتظهر في مستوى «كل البراندات». الأقسام اللي بتفتح أصلًا بكل البراندات (hub و hubPick) مش هنا.
export function workBrands(member, brands, moduleId) {
  const m = MODULES.find(x => x.id === moduleId);
  if (!m || m.scope !== 'brand' || m.id === 'home' || m.hub || m.hubPick || m.under) return [];
  const works = b => m.brandLeaders || m.brandManager || m.brandOwner || !['viewer', null].includes(roleIn(member, b.id, m.follows || m.id)) || (m.id === 'channels' && productChannels(member, b).length > 0);
  return (brands || []).filter(b => modulesFor(member, b).some(x => x.id === m.id) && works(b));
}

// منصات البيع اللي الشخص ده بيشوف منتجاتها في البراند (جوه «المنصات» و«المنتجات المجمّعة»):
// مدير المنتجات (ومدير البراند والمالك ومدير النظام) كل المنصات المتربطة، ومسؤول المنصة منصاته بس، والباقي ولا واحدة.
export function productChannels(member, brand) {
  const role = brand?.modules?.products?.enabled === true ? roleIn(member, brand.id, 'products') : null;
  if (!role) return [];
  const em = String(member.email || '').toLowerCase();
  const on = (brand.channels || []).filter(c => ['live', 'on'].includes(c.status) && (role === 'manager' || (em && String(c.owner || '').toLowerCase() === em)));
  return PRODUCT_CHANNELS.filter(t => on.some(c => c.type === t));
}

// بيشوف طلبات البراند (قسم الطلبات مفعّل وليه دور فيه)
export function seesOrders(member, brand) {
  const f = MODULES.find(x => x.id === 'orders');
  return brand?.modules?.orders?.enabled === true && f.requires.every(c => brandHas(brand, c)) && !!roleIn(member, brand.id, 'orders');
}

// الأقسام اللي تظهر للشخص ده في البراند ده
// «يركّز على»: أقسام معيّنة بس هي اللي تبان للشخص في البراند ده (القايمة وصفحتي)، من غير ما صلاحيته تتغير.
// مثلًا مدير براند بيتابع رحلة المنتج والمحتوى بس. مالهاش أثر على مدير النظام والمالك. brands[b].focus = [moduleId]
export function inFocus(member, brandId, moduleId) {
  const f = member?.brands?.[brandId]?.focus;
  // مستلم طلبات المصنع شغله لازم يبان له حتى لو بيركّز على أقسام تانية (مدير براند ماسك المصنع كمان)
  if (moduleId === 'factory' && member?.brands?.[brandId]?.modules?.factory === 'receiver') return true;
  return member?.isAdmin || member?.isOwner || !Array.isArray(f) || !f.length || f.includes(moduleId);
}
// الشخص متحددله أقسام يركّز عليها في البراند ده (شاشته مبسّطة: متابعة أكتر من إدارة)
export const hasFocus = (member, brandId) => !member?.isAdmin && !member?.isOwner && Array.isArray(member?.brands?.[brandId]?.focus) && member.brands[brandId].focus.length > 0;
// مدير البراند بيشوف طلبات برانده دايمًا، حتى لو «يركّز على» أقسام تانية (قرار اسلام 23-12).
// لو «المنصات» مش من أقسام تركيزه بيشوف صفحة «الطلبات» بس، من غير المنصات ومنتجاتها. القاعدة على الدور، لأي براند.
export const ordersOnly = (member, brand) => !!member?.brands?.[brand?.id]?.manager && !inFocus(member, brand.id, 'channels') && seesOrders(member, brand);
// «📦 الطلبات» صفحة لوحدها في قايمة مدير البراند (طلب اسلام 31-12): كل طلبات البراند متابعة، غير «تجهيز الطلبات» اللي بيصدر البوليصات.
// بتظهر حتى لو «المنصات» مخفية من خصائص البراند. الباقي بيشوفوا الطلبات جوه «المنصات» زي ما هي.
export const ordersPage = (member, brand) => member?.brands?.[brand?.id]?.manager === true && seesOrders(member, brand) && !(Array.isArray(member.hideMods) && ['orders', 'channels'].some(x => member.hideMods.includes(x)));
// أقسام مخفية من «إدارة البراند ← خصائص البراند» مابتظهرش لحد في البراند ده (والتابات اللي جواها معاها). raw: من غير الفلتر ده
export function modulesFor(member, brand, { raw = false } = {}) {
  const only = ordersOnly(member, brand), page = ordersPage(member, brand);
  return MODULES.filter(m => {
    // hideMods: أقسام مخفية عن الشخص ده بالاسم (حتى لو مالك أو مدير نظام)، مدير النظام بيحددها من الإدارة ← الفريق
    if (Array.isArray(member?.hideMods) && member.hideMods.includes(m.id)) return false;
    if (m.id === 'orders' && page) return true;
    if (!raw && m.scope === 'brand' && [m.id, m.parent, m.under, m.kin].some(id => id && sectionHidden(brand, id))) return false;
    // managersOnly: للمالك ومدير النظام ومدير البراند ده دايمًا (حتى لو «يركّز على» أقسام تانية)
    if (m.managersOnly) return roleIn(member, brand.id, m.id) === 'manager';
    if (only && m.id === 'channels') return false;
    // «إدارة البراند»: لمالك البراند ده ومدير النظام، والمالك بيشوفها قراية. وفيها فريق البراند، فتاب «فريق البراند» لوحده بيستخبى من عند مالك البراند
    if (m.brandOwner) return !!(member?.isAdmin || member?.isOwner) || isBrandOwner(member, brand.id);
    if (m.id === 'brandteam' && !member?.isAdmin && isBrandOwner(member, brand.id)) return false;
    // brandManager: قسم جوه البراند لمدير البراند ده ومدير النظام بس (فريق البراند)، من غير تفعيل ولا دور بيتوزّع
    if (m.brandManager) return !!(member?.isAdmin || member?.brands?.[brand.id]?.manager === true);
    // brandLeaders: مدير البراند ده، أو مدير أي قسم مفعّل فيه (مهام الفريق)
    if (m.brandLeaders) return leadsBrand(member, brand);
    if (m.scope === 'brand' && (m.kin || !m.always) && !m.central && !inFocus(member, brand.id, m.kin || m.parent || m.id)) return false;
    if (m.scope === 'workspace') {
      if (m.adminOnly) return !!(member?.isAdmin || member?.isOwner);
      // anyRole: القسم بيظهر لو الشخص ليه دور في القسم ده في أي براند
      if (m.anyRole) return !!(member?.isAdmin || member?.isOwner || Object.values(member?.brands || {}).some(b => b?.modules?.[m.anyRole]));
      // workIn: شغله في القسم ده في أكتر من براند. عدد البراندات اللي القسم شغال فيها فعلًا بيتراجع في app.js (workBrands)
      if (m.workIn) return !!(member?.isAdmin || member?.isOwner) || Object.keys(member?.brands || {}).filter(id => !['viewer', null].includes(roleIn(member, id, m.workIn))).length > 1;
      if (m.notOwner && member?.isOwner && !member?.isAdmin) return false;
      if (m.leaders) return isLeader(member);
      if (m.followers) return canNudge(member);
      if (m.secretary) return seesSecretary(member);
      return true;
    }
    // «المنصات»: لأي حد بيشوف الطلبات، أو بيشوف منتجات منصة (مديرها أو مسؤولها) حتى لو مالوش دور في الطلبات
    if (m.id === 'channels') return seesOrders(member, brand) || productChannels(member, brand).length > 0;
    // follows: القسم بيظهر لكل اللي بيشوف قسم تاني (من غير تفعيل لوحده)
    if (m.follows) { const f = MODULES.find(x => x.id === m.follows); return !!f && brand.modules?.[f.id]?.enabled === true && (!f.requires || f.requires.every(c => brandHas(brand, c))) && !!roleIn(member, brand.id, f.id); }
    if (!m.always && brand.modules?.[m.id]?.enabled !== true) return false;
    if (m.requires && !m.requires.every(c => brandHas(brand, c))) return false;
    return m.always || (m.everyone && !!brandsFor(member, [brand]).length) || !!roleIn(member, brand.id, m.id);
  }).map(m => page && m.id === 'orders' ? { ...m, under: null, pin: true, load: () => import('../modules/orders.js') }
    : m.followers && seesSecretary(member) ? { ...m, unlisted: true } : m); // «الأمين العام» فيها كل «متابعة الفريق»، فالقديمة بتفتح باللينك بس
}

// «آخر الطلبات» في «صفحتي»: لمدير البراند ده، لو البراند ليه طلبات والقسم مش مخفي عنه بالاسم (نفس شرط صفحة «الطلبات»)
export const homeOrders = ordersPage;

export function can(member, brandId, moduleId, minRole) {
  const role = roleIn(member, brandId, moduleId);
  if (!role) return false;
  if (role === 'manager') return true;
  const mod = MODULES.find(m => m.id === moduleId);
  const order = mod?.roles || [];
  return order.indexOf(role) >= order.indexOf(minRole);
}

// «قائد»: المالك أو مدير النظام أو مدير براند (brands[b].manager) أو مدير قسم في أي براند.
// هو اللي يستخدم المساعد الذكي وينزّل مهام. نفس قرار canUseAssistant في السيرفر (functions/src/assistant.js).
export function isLeader(member) {
  if (!member) return false;
  if (member.isOwner || member.isAdmin) return true;
  return Object.values(member.brands || {}).some(b => b?.manager || b?.secretary === true || Object.values(b?.modules || {}).includes('manager'));
}

// قائد في البراند ده بالذات: يقدر ينزّل مهام لفريقه فيه
export const leadsBrand = (member, brand) => !!member && !!(member.isOwner || member.isAdmin || member.brands?.[brand?.id]?.manager || isSecretary(member, brand?.id) || Object.values(liveRoles(member, brand)).includes('manager'));

// «متابع الفريق» (brands[b].follower): يشوف مهام فريق البراند ويفكّرهم (من غير اللي فوقه: مدير البراند والأمين العام ومدير النظام)، من غير ما ينزّل مهام أو يعتمد أو يعدّل.
// دور عام على مستوى البراند بيتدّي من الإدارة ← أدوار العضو، وأقسام المتابعة نفسها بتفضل بدور «مشاهد» في كل قسم.
// من غير brandId: متابع في أي براند. نفس قرار followsBrand في السيرفر (functions/src/assistant.js).
export const isFollower = (member, brandId) => brandId ? member?.brands?.[brandId]?.follower === true : Object.values(member?.brands || {}).some(b => b?.follower === true);

// «الأمين العام» (brands[b].secretary): فوق مديري البراند في متابعة الشغل. يشوف مهام كل فريق البراند ومديره، ينزّل مهام للكل
// (حتى مدير البراند)، يفكّر، ويعتمد أو يرجّع للتعديل. مابيديش صلاحية على بيانات الأقسام (دي بأدواره فيها) ولا الحسابات ولا الإدارة.
// من غير brandId: أمين عام في أي براند. نفس قرار secretaryOf في السيرفر (functions/src/assistant.js).
export const isSecretary = (member, brandId) => brandId ? member?.brands?.[brandId]?.secretary === true : Object.values(member?.brands || {}).some(b => b?.secretary === true);
// اختياراته اللي مدير النظام يقدر يقفلها لكل براند (brands[b].secretaryOff). نفس secretaryCan في السيرفر. المتابعة والتذكير ثابتين
export const SECRETARY_OPTS = [['assign', 'ينزّل مهام للفريق'], ['judge', 'يعتمد الشغل أو يرجّعه'], ['managers', 'ينزّل مهام لمدير البراند نفسه']];
export const secretaryCan = (member, brandId, what) => isSecretary(member, brandId) && !!brandId && !(member.brands[brandId].secretaryOff || []).includes(what);
// لوحته: لمدير النظام دايمًا (على كل البراندات)، ولأي حد عليه العلامة (على برانداته بس)
export const seesSecretary = member => !!member?.isAdmin || isSecretary(member);
// يقدر يشوف مهام غيره ويفكّره: القائد أو متابع الفريق
export const canNudge = member => isLeader(member) || isFollower(member);

