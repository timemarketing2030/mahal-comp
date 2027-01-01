// نسخة تلقائية من functions/src/order-no.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// رقم الطلب زي ما المتجر بيكتبه. سلة أرقام بس، وووكومرس ممكن يكون فيه حروف (إضافات الترقيم: AB-35، ab35)، فالحروف مابتتشالش.
const latin = v => String(v ?? '').replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0);
export const digitsOf = v => latin(v).replace(/\D/g, '');
// من غير # ومسافات ورموز الاتجاه المخفية
export const cleanNo = v => latin(v).replace(/[\s#\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
export const numOf = v => +digitsOf(v) || 0; // للترتيب
// اللي مكتوب هو أنهي طلب؟ بالظبط الأول، وبعده من غير فرق حروف كبيرة وصغيرة، وبعده الأرقام لوحدها («35» = «ab35»)
export function findNo(typed, list, no = x => x) {
  const q = cleanNo(typed), low = q.toLowerCase(), key = x => cleanNo(no(x)); if (!q) return null;
  return list.find(x => key(x) === q) || list.find(x => key(x).toLowerCase() === low) || (/^\d+$/.test(q) && list.find(x => /[a-z]/i.test(key(x)) && digitsOf(key(x)) === q)) || null;
}
