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

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = (now, tz) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(now);
const goodTz = tz => { try { hhmm(new Date(), tz); return !!tz; } catch { return false; } };

// دلوقتي جوه ساعات الهدوء؟ (بتوقيت صاحبها، والفترة ممكن تعدّي نص الليل). من = لحد مابتتقبلش في الحفظ
export function inQuiet(q, now = new Date()) {
  if (!q || !TIME.test(q.from) || !TIME.test(q.to) || !goodTz(q.tz)) return false;
  const t = hhmm(now, q.tz);
  return q.from < q.to ? t >= q.from && t < q.to : t >= q.from || t < q.to;
}
export function pushAllowed(prefs, p, now = new Date()) {
  const g = groupOf(p);
  return !g || !((prefs?.off || []).includes(g) || inQuiet(prefs?.quiet, now));
}

// اللي بيتحفظ في العضو: { off: [مجموعات مقفولة], quiet: {from,to,tz} أو null }
export function cleanNotify(v) {
  const off = NOTIFY_GROUPS.map(g => g.id).filter(id => Array.isArray(v?.off) && v.off.includes(id)), q = v?.quiet;
  if (!q) return { off, quiet: null };
  if (!TIME.test(q.from) || !TIME.test(q.to)) throw new Error('اختار ساعة البداية والنهاية.');
  if (q.from === q.to) throw new Error('ساعة البداية والنهاية زي بعض. غيّر واحدة فيهم.');
  if (!goodTz(q.tz)) throw new Error('توقيت الجهاز مش معروف.');
  return { off, quiet: { from: q.from, to: q.to, tz: q.tz } };
}

// الاسم: من غير حروف مخفية ولا مسافات زيادة
export function cleanName(v) {
  const n = String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (n.length < 2) throw new Error('اكتب اسمك.');
  if (n.length > 60) throw new Error('الاسم طويل. خليه لحد 60 حرف.');
  return n;
}
// نفس الاسم بكتابة تانية (أ/ا، ة/ه، ى/ي): عشان محدش ياخد اسم زميله
export const nameKey = v => String(v || '').toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, '');
