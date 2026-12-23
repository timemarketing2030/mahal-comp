// قواعد الشغل لكل براند على السيرفر. الشرح والاختيارات في src/core/rules.js، والقيم الافتراضية هنا لازم تبقى زيها (الاختبار بيتأكد).
// خبرة الإصدار بالمتصفح مكتوبة كقواعد (البراند يعدّلها من «قواعد الشغل»). نفس النصوص في src/core/rules.js.
export const CHANNEL_STEPS_DEF = 'amazon => جهّز المنتجات من الملف ← اطبع البوليصة (من Seller Central «شراء الشحن»، أو من متجرك لو بتشحن بشركتك) ← أكّد الشحن في Seller Central برقم التتبع ← بعد حوالي 6 دقايق نزّل فاتورة أمازون من «إدارة الفاتورة» وحطها مع الطرد\nnoon => جهّز من الملف ← اطبع البوليصة من لوحة نون ← سلّم للمندوب\ntrendyol => جهّز من الملف ← اطبع البوليصة من لوحة ترينديول ← سلّم للمندوب';
export const PARCEL_DEF = 'كرتونة 1 · الأبعاد 5×5×5 · نوع الشحنة: قابل للكسر · التغليف: صناديق';
export const GEO_DEF = 'افتح الطلب في المتجر ← «تعديل عنوان التوصيل» ← دوّر في الخريطة بالعنوان الوطني المختصر (أو الحي + المدينة)، واتأكد إن المدينة طالعة صح قبل ما تختار الحي ← كمّل الشارع ورقم المبنى ← احفظ ← اختار الشركة البديلة تاني ← احفظ التعديلات ← ارجع صدّره من هنا. لو العنوان مش لاقيه: ابعت للعميل «رسالة العنوان» من كارت الطلب.';
export const WRONG_DEF = 'افتح الطلب في المتجر ← السهم جنب «طباعة بوليصة الشحن» ← «إلغاء بوليصة الشحن» ← غيّر الحالة لـ«قيد التنفيذ» (من غير رسالة للعميل) لأن المتجر مابيسمحش بتعديل الشحن في «تم التنفيذ» ← حوّل الشركة للبديلة بنفس سعر الشحن ← ارجع صدّره من هنا (الحالة بترجع «تم التنفيذ» لوحدها).';

export const RULE_DEFAULTS = {
  issueWho: 'manager', issueDays: 'any', bank: 'hold', bankTeam: 'team', cod: 'hold', fraud: 'hold', international: 'hold', gift: 'issue', address: 'hold', pickup: 'bundle', afterStatus: 'keep',
  convertMatch: '', convertToId: '', convertToName: '', convertPrice: 'same', internationalMatch: 'دولي|international', shippingNote: '', shipFromName: '', shipFromPhone: '', shipFromCity: '', shipFromLine: '',
  mirrorPrice: 'one', mirrorStatusId: '',
  bundleBy: 'channel', labelUrls: '', invoiceSeller: '', invoiceVat: '', invoiceCopies: 1,
  parcel: PARCEL_DEF, geoFixSteps: GEO_DEF, wrongLabelSteps: WRONG_DEF, giftFile: 'image', amazonPrep: 'images', amazonConfirm: 'auto', channelSteps: CHANNEL_STEPS_DEF,
  reviewsFolder: '', couponWho: 'agent', couponMax: 10, couponPerDay: 0, supportPhone: '', handoffTo: '', handoffWatch: '', ownerPhone: '', lateHours: 24,
  uploadVisible: 'visible', profitShip: '', profitPayPct: '', profitMktPct: '',
  campaignApprovers: ['admin', 'projectManager', 'ads'],
};

// براند اتعمل قبل ما القواعد تبقى إعدادات (مستنده مافيهوش rules): بيكمّل بالقيم اللي كانت مكتوبة في الكود وقتها،
// لحد ما مدير النظام يفتح «قواعد الشغل» ويحفظ. أول حفظ بيكتب rules في المستند والقيم دي مابتتقراش تاني.
const BEFORE_SETTINGS = {
  convertMatch: 'لوجست|أرامكس|ارامكس|فاستلو|fastlo|aramex', convertToId: '2135451995', convertToName: 'سحاب',
  mirrorStatusId: '338109418',
};

export function mergeRules(brand) {
  if (!brand || brand.rules == null) return { ...RULE_DEFAULTS, ...BEFORE_SETTINGS, legacy: true };
  return { ...RULE_DEFAULTS, ...brand.rules };
}

export async function loadRules(db, WS, brandId) {
  const s = await db.doc(`${WS}/brands/${brandId}`).get();
  return mergeRules(s.exists ? s.data() : null);
}

// regex آمن من نص الإعدادات (كلمات مفصولة بـ |)
export function matcher(text) {
  const parts = String(text || '').split('|').map(x => x.trim()).filter(Boolean).map(x => x.replace(/[.*+?^${}()[\]\\]/g, '\\$&'));
  return parts.length ? new RegExp(parts.join('|'), 'i') : null;
}

// يوم الجمعة بتوقيت الرياض
export const isFridayRiyadh = (now = new Date()) => new Date(now.getTime() + 3 * 36e5).getUTCDay() === 5;

// مين يقدر يصدر بوليصات (قاعدة issueWho). who = { role: دوره في التجهيز, isAdmin: مدير نظام أو مالك }.
// نفس الدالة في المتصفح (src/core/rules.js) عشان الزراير تستخبى عند اللي مالوش.
export const canIssue = (rules, who) => {
  const w = rules?.issueWho || RULE_DEFAULTS.issueWho;
  const sys = who?.sysAdmin ?? who?.isAdmin; // مدير النظام نفسه (من غير المالك)
  return !!who && (w === 'admin' ? !!sys : w === 'prep' ? who.role === 'fulfillment' || !!sys : w === 'fulfillment' ? ['manager', 'fulfillment'].includes(who.role) || !!who.isAdmin : who.role === 'manager' || !!who.isAdmin);
};
// أوامر لوحة التجهيز اللي بتعمل إصدار (لازم تعدّي على نفس القاعدة)
export const ISSUE_COMMANDS = ['أصدر', 'وافق على الإصدار', 'إصدار استثنائي'];
