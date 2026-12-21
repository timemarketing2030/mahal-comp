// قواعد الشغل لكل براند على السيرفر. الشرح والاختيارات في src/core/rules.js، والقيم الافتراضية هنا لازم تبقى زيها (الاختبار بيتأكد).
export const RULE_DEFAULTS = {
  issueWho: 'manager', issueDays: 'any', bank: 'hold', cod: 'hold', fraud: 'hold', international: 'hold', gift: 'issue', address: 'hold', afterStatus: 'keep',
  convertMatch: '', convertToId: '', convertToName: '', convertPrice: 'same', internationalMatch: 'دولي|international', shippingNote: '',
  mirrorPrice: 'one', mirrorStatusId: '',
  bundleBy: 'channel', labelUrls: '', invoiceSeller: '', invoiceVat: '', invoiceCopies: 1,
  couponWho: 'agent', couponMax: 10, couponPerDay: 0, supportPhone: '', lateHours: 24,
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
