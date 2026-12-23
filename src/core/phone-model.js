// رقم الموبايل للدخول: توحيد الشكل، وهوية العضو اللي مالوش إيميل.
// نفس الملف بالظبط في src/core/phone-model.js و functions/src/phone-model.js (الاختبار بيتأكد)، فأي تعديل يتعمل في الاتنين.

// الدول المسموح يتبعتلها كود. لازم تطابق SMS region policy في Firebase (SA وEG وYE).
const LOCAL = [
  { code: '966', re: /^5\d{8}$/ },        // السعودية: 05xxxxxxxx
  { code: '20', re: /^1[0125]\d{8}$/ },   // مصر: 01xxxxxxxxx
  { code: '967', re: /^7[01378]\d{7}$/ }, // اليمن: 7xxxxxxxx (9 أرقام)
];
export const PHONE_HINT = 'اكتب رقم موبايل سعودي (05…) أو مصري (01…) أو يمني (7…) صحيح.';

// بيقبل 05… و01… و7… و+966 و00966 والأرقام العربية، وبيرجّع +9665xxxxxxxx / +201xxxxxxxxx / +9677xxxxxxxx أو null
export function normalizePhone(raw) {
  let d = String(raw || '')
    .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0)
    .replace(/[\s\-().\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  if (!/^\+?\d{8,16}$/.test(d)) return null;
  d = d.replace(/^(\+|00)/, '');
  for (const { code, re } of LOCAL) {
    const n = d.startsWith(code) ? d.slice(code.length).replace(/^0/, '') : d.replace(/^0/, '');
    if (re.test(n)) return `+${code}${n}`;
  }
  return null;
}

// الرقم زي ما صاحبه بيكتبه في بلده
export const localPhone = p => String(p || '').replace(/^\+(966|20)/, '0').replace(/^\+967/, '');
// اللي رقمه يمني بياخد لينك العنوان التاني: فيه شبكات هناك قافلة العنوان الأساسي
export const needsAltSite = p => String(p || '').startsWith('+967');

// كل حاجة في المنصة (القواعد، المهام، الشات) ماشية بالإيميل كهوية. اللي مالوش إيميل بياخد هوية داخلية ثابتة
// على دومين .invalid (محجوز عالميًا ومحدش يقدر يملكه)، ومابتتغيرش لو غيّر رقمه.
const PHONE_DOMAIN = '@phone.invalid';
export const phoneMemberId = rand => `m-${rand}${PHONE_DOMAIN}`;
export const isPhoneMember = email => String(email || '').endsWith(PHONE_DOMAIN);
