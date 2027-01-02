// نسخة تلقائية من functions/src/brand-types.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// أنواع البراندات: النوع اللي يتختار وقت الإنشاء بيشغّل أقسامه لوحده، ومن غير أي اسم براند. نوع جديد = سطر هنا.
// الأصل هنا والنسخة في src/shared (شوف sync-shared.mjs). الأقسام بتتغيّر بعد كده من «خصائص البراند»، والنوع نفسه مابيقفلش حاجة.
// البلوجرز مش في أي نوع: قايمته واحدة لكل البراندات، فبيتفتح باختيار مدير النظام.
import { DEFAULT_LOOK } from './brand-traits.js';
import { cleanLang } from './lang.js';

export const BRAND_TYPES = [
  { id: 'store', icon: '🛒', name: 'متجر إلكتروني', hint: 'بيبيع منتجات أونلاين وبيشحنها', modules: ['orders', 'products', 'stock', 'fulfillment', 'content', 'inbox', 'ads', 'seo', 'sales', 'accounting'] },
  { id: 'factory', icon: '🏭', name: 'مصنع', hint: 'بيصنّع ويبيع، وعنده طلبات تصنيع', modules: ['orders', 'products', 'stock', 'factory', 'fulfillment', 'content', 'inbox', 'seo', 'sales', 'accounting'] },
  { id: 'restaurant', icon: '🍽️', name: 'مطعم', hint: 'مبيعات الفرع وتطبيقات التوصيل، ومنيو ومحتوى', modules: ['daysales', 'orders', 'products', 'content', 'inbox', 'ads', 'seo', 'sales', 'accounting'] },
  { id: 'agency', icon: '📣', name: 'وكالة إعلانية', hint: 'محتوى وحملات وسيو، ومتابعة عملاء', modules: ['content', 'inbox', 'ads', 'seo', 'sales', 'accounting'] },
  { id: 'charity', icon: '🤲', name: 'جمعية خيرية', hint: 'محتوى وحملات وحسابات، من غير بيع', modules: ['content', 'inbox', 'ads', 'seo', 'accounting'] },
  { id: 'services', icon: '🧰', name: 'خدمات', hint: 'بيقدّم خدمة وبيتابع عملاء، من غير منتجات تتشحن', modules: ['content', 'inbox', 'ads', 'seo', 'sales', 'accounting'] },
  { id: 'media', icon: '🎬', name: 'محتوى وسوشيال', hint: 'صفحات ومحتوى ونشر بس', modules: ['content', 'inbox', 'ads'] },
  { id: 'blank', icon: '📄', name: 'فاضي', hint: 'من غير أقسام، تشغّلها إنت واحد واحد', modules: [] },
];
export const brandType = id => BRAND_TYPES.find(t => t.id === id) || null;
export const BRAND_ID = /^[a-z0-9][a-z0-9-]{1,30}$/;
export const RESERVED_IDS = ['all', 'platform']; // «كل البراندات» في اللينك، وفولدر المنصة في الباك أب
export const idFrom = name => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 31).replace(/-+$/, '');
export function idProblem(id, used = []) {
  if (!BRAND_ID.test(id)) return 'المعرّف حروف إنجليزي صغيرة أو أرقام أو -، من 2 لـ 31 حرف.';
  return RESERVED_IDS.includes(id) || used.includes(id) ? 'المعرّف ده مستخدم. جرّب غيره.' : null;
}
// مستند البراند الجديد كامل، بيرمي سبب بالعربي لو البيانات ناقصة
export function newBrand({ id, name, type, lang }, used = []) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60), t = brandType(type), bad = idProblem(id, used);
  if (!n) throw new Error('اكتب اسم البراند الأول.');
  if (!t) throw new Error('اختار نوع البراند.');
  if (bad) throw new Error(bad);
  return { id, name: n, type: t.id, tagline: '', identity: { ...DEFAULT_LOOK, logo: '⭐' }, currency: 'SAR', lang: cleanLang(lang) || 'eg', channels: [], modules: Object.fromEntries(t.modules.map(m => [m, { enabled: true }])), extensions: [], rules: {} };
}

// ===== اشتراك مالك البراند: كام براند ليه (members.brandLimit، بيحدده مدير النظام) =====
// المؤرشف مابيتحسبش. من غير رقم = من غير حد. live: معرّفات البراندات الشغالة
export const LIMITS = [1, 2, 3, 4, 5, 10];
export function brandSlots(m, live) {
  const used = live.filter(id => m?.brands?.[id]?.brandOwner === true).length, limit = Number(m?.brandLimit) > 0 ? Number(m.brandLimit) : null;
  return { used, limit, left: limit == null ? Infinity : Math.max(0, limit - used) };
}
export const slotsText = s => s.limit == null ? (s.used ? `عنده ${s.used}، من غير حد` : 'من غير حد') : `عنده ${s.used} من ${s.limit}`;
// مالك البراند بيتحفظ معاه manager دايمًا. شغله كله في براند واحد = من بره الشركة (مايشوفش غرفة «كل الفريق» في الشات)
export function setOwner(m, id) {
  m.brands ||= {}; const x = m.brands[id] ||= { modules: {} };
  x.brandOwner = true; x.manager = true; if (Object.keys(m.brands).length === 1) m.outside = true;
  return m;
}
