// نسخة تلقائية من functions/src/order-origin.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «الطلب جه منين وعن طريق مين» للعرض على كارت الطلب. نفس الملف بيستخدمه السيرفر (سلة) والشاشة (باقي المتاجر).
import { isAdOrder } from './accounting.js';
import { sourceOf } from './ads-dash.js';

// الطلب اتعمل من لوحة المتجر (موظف)، مش من العميل
export const TEAM_MADE = /^(merchant-)?dashboard$|^admin$/i;
const NAMES = { google: 'جوجل', snap: 'سناب', tiktok: 'تيك توك', meta: 'ميتا', ai: 'ذكاء اصطناعي', direct: 'مباشر' };
const OTHER = [[/^coupon$/i, 'كوبون'], [/whats\s?app/i, 'واتساب'], [/instagram|^ig$/i, 'انستجرام'], [/facebook|^fb$/i, 'فيسبوك'], [/twitter|^x$|x\.com|^t\.co$/i, 'إكس'], [/youtube/i, 'يوتيوب'], [/telegram/i, 'تليجرام'],
  [/e-?mail|newsletter/i, 'إيميل'], [/\bsms\b/i, 'رسالة SMS'], [/affiliate/i, 'تسويق بالعمولة'], [/bing|yahoo|duckduckgo|yandex/i, 'محرك بحث']];

export function sourceLabel(a, coupons = []) {
  const src = String(a?.source || '').trim(), medium = String(a?.medium || '').trim(), camp = String(a?.campaign || '').trim();
  if (!src && !medium && !camp) return '';
  if (TEAM_MADE.test(src)) return 'لوحة المتجر';
  const ad = isAdOrder(a);
  // اسم المصدر الأول لوحده: «snapchat» مع medium=cpc يبقى سناب مش جوجل
  const other = OTHER.find(([re]) => re.test(src))?.[1];
  let k = src ? sourceOf({ source: src }) : 'other';
  if (k === 'other' && !other) k = sourceOf(a);
  const name = other || NAMES[k] || src || medium || camp;
  if (other === 'كوبون' && !ad) return coupons?.[0] ? `كوبون ${coupons[0]}` : 'كوبون';
  if (ad) return `إعلان ${name}${camp ? ` (${camp})` : ''}`;
  return k === 'google' && !other ? 'بحث جوجل' : name;
}

// made: اتعمل من لوحة المتجر · mirror: نسخة من طلب منصة تانية · maker: مين عمله · rep: acc.salesRep (بيع بعد تواصل أو بكوبون موظف)
// cs = اتعمل عن طريق خدمة العملاء/المبيعات: { by, via: made|sold|coupon }
export function orderOrigin({ attribution = null, coupons = [], made = false, mirror = false, maker = '', rep = null } = {}) {
  made = made || TEAM_MADE.test(attribution?.source || '');
  if (mirror) return { source: 'نسخة من طلب منصة تانية', cs: null };
  const cs = made ? { by: maker || rep?.name || '', via: 'made' } : rep ? { by: rep.name || '', via: rep.via } : null;
  return { source: made ? 'لوحة المتجر' : sourceLabel(attribution, coupons), cs };
}
