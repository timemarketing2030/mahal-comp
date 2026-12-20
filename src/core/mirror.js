// طلب «نسخة»: منتج وهمي بيتعمل بيه طلب في المتجر عشان البوليصة (زي طلب منصة تانية بريال)، والطلب الأصلي بييجي من منصته.
// القايمة من إعدادات الحسابات لكل براند (excludeProducts)، ونفس القاعدة اللي على السيرفر (functions/src/accounting.js).
const nameKey = v => String(v || '').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim().replace(/\s+/g, ' ').toLowerCase();
export const skipSet = brand => new Set(String(brand?.modules?.accounting?.excludeProducts || '').split(/[,،;؛\n]/)
  .map(v => nameKey(v.replace(/["'«»“”‘’]/g, ''))).filter(Boolean));
export const isMirror = (o, skip) => !!(skip?.size && o?.items?.length && o.items.every(i => skip.has(nameKey(i.name))));
