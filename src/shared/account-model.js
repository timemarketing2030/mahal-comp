// نسخة تلقائية من functions/src/account-model.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «حسابي»: القواعد المشتركة بين الشاشة والسيرفر (الأصل هنا والنسخة في src/shared، شوف sync-shared.mjs).

// أنواع الإشعارات اللي كل واحد يختار توصل موبايله ولا لأ. الجرس جوه المنصة بيفضل فيه كل حاجة.
// اللي مش في القايمة دي (زي تنبيهات الأمان) بيوصل دايمًا.
export const NOTIFY_GROUPS = [
  { id: 'task', icon: '✅', name: 'المهام والمواعيد' },
  { id: 'mention', icon: '📣', name: 'المنشن والمكالمات والاجتماعات' },
  { id: 'chat', icon: '💬', name: 'رسايل الشات العادية' },
  { id: 'order', icon: '📦', name: 'الطلبات والتجهيز والمخزون' },
  { id: 'content', icon: '🎬', name: 'المنتجات والمحتوى' },
  { id: 'report', icon: '📊', name: 'التقارير والتقييمات' },
  { id: 'other', icon: '🔔', name: 'إعلانات الإدارة وباقي التنبيهات' },
];
const TYPES = { task: 'task', order: 'order', fulfillment: 'order', stock: 'order', products: 'content', content: 'content', seo: 'content', report: 'report', low_rating: 'report', accounting: 'report' };

// مجموعة الإشعار. null = بيوصل دايمًا (أمان، تذكير طلبه بنفسه، أو تجربة)
export function groupOf(p = {}) {
  if (p.type === 'security' || p.always || String(p.tag || '').startsWith('remind-')) return null;
  if (p.type === 'chat') return p.strong || String(p.key || '').startsWith('meet:') ? 'mention' : 'chat';
  return TYPES[p.type] || 'other';
}

export function pushAllowed(prefs, p) {
  const g = groupOf(p);
  return !g || !(prefs?.off || []).includes(g);
}

// اللي بيتحفظ في العضو: { off: [مجموعات مقفولة] }
export const cleanNotify = v => ({ off: NOTIFY_GROUPS.map(g => g.id).filter(id => Array.isArray(v?.off) && v.off.includes(id)) });

// الاسم: من غير حروف مخفية ولا مسافات زيادة
export function cleanName(v) {
  const n = String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (n.length < 2) throw new Error('اكتب اسمك.');
  if (n.length > 60) throw new Error('الاسم طويل. خليه لحد 60 حرف.');
  return n;
}
// نفس الاسم بكتابة تانية (أ/ا، ة/ه، ى/ي): عشان محدش ياخد اسم زميله
export const nameKey = v => String(v || '').toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, '');
