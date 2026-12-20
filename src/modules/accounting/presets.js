// قيم افتراضية جاهزة للحسابات. كل رقم ليه مصدره وتاريخ قرايته، وأي براند يقدر يختار غيره أو يكتب رقم مخصص.
// الأرقام اللي مش منشورة رسميًا مكتوب جنبها «تقديري». اتراجعت 2026-12-20.

const SALLA_PLANS = 'https://salla.com/plans';
const TABBY_TAMARA = 'https://saudisellerhub.com/tabby-tamara-fees-sellers/';
const SALLA_FEES = 'https://raqman.ai/guides/salla-fees';
const MOYASAR = 'https://lkwjd.com/moyasar-review';

// عمولات الدفع: family بتتطابق مع اسم طريقة الدفع في الطلب (tabby_installment ← tabby)
export const PAY_PRESETS = [
  { family: 'mada', label: 'مدى عن طريق سلة: 1% + 1 ر.س', pct: 1, fixed: 1, src: SALLA_PLANS },
  { family: 'mada', label: 'مدى عن طريق ميسّر: 1.5% + 1 ر.س (تقديري)', pct: 1.5, fixed: 1, src: MOYASAR },
  { family: 'mada', label: 'أقصى حد البنك المركزي: 1.75%', pct: 1.75, fixed: 0, src: 'https://www.ijjad.com/payment-gateway-fees-saudi-arabia-2026' },
  { family: 'credit_card', label: 'فيزا/ماستركارد عن طريق سلة: 2.2% + 1 ر.س', pct: 2.2, fixed: 1, src: SALLA_PLANS },
  { family: 'credit_card', label: 'فيزا/ماستركارد عن طريق ميسّر: 2.7% + 1 ر.س (تقديري)', pct: 2.7, fixed: 1, src: MOYASAR },
  { family: 'apple_pay', label: 'Apple Pay بسعر البطاقة: 2.2% + 1 ر.س', pct: 2.2, fixed: 1, src: SALLA_FEES },
  { family: 'apple_pay', label: 'Apple Pay بسعر مدى: 1% + 1 ر.س', pct: 1, fixed: 1, src: SALLA_FEES },
  { family: 'stc_pay', label: 'STC Pay عن طريق سلة: 1.3% + 1 ر.س', pct: 1.3, fixed: 1, src: SALLA_PLANS },
  { family: 'stc_pay', label: 'STC Pay عن طريق ميسّر: 2.2% + 1 ر.س (تقديري)', pct: 2.2, fixed: 1, src: MOYASAR },
  { family: 'tabby', label: 'تابي: 4% + 1 ر.س (تقديري، أقل حد)', pct: 4, fixed: 1, src: TABBY_TAMARA },
  { family: 'tabby', label: 'تابي: 6% + 1 ر.س (تقديري، المتوسط)', pct: 6, fixed: 1, src: TABBY_TAMARA },
  { family: 'tabby', label: 'تابي: 8% + 1 ر.س (تقديري، أعلى حد)', pct: 8, fixed: 1, src: TABBY_TAMARA },
  { family: 'tamara', label: 'تمارا: 4% (تقديري، أقل حد)', pct: 4, fixed: 0, src: TABBY_TAMARA },
  { family: 'tamara', label: 'تمارا: 5.5% (تقديري، المتوسط)', pct: 5.5, fixed: 0, src: TABBY_TAMARA },
  { family: 'tamara', label: 'تمارا: 7% (تقديري، أعلى حد)', pct: 7, fixed: 0, src: TABBY_TAMARA },
  { family: 'cod', label: 'الدفع عند الاستلام (سمسا): 2% + 8 ر.س', pct: 2, fixed: 8, src: SALLA_FEES },
  { family: 'bank', label: 'تحويل بنكي: من غير عمولة', pct: 0, fixed: 0, src: null },
];
export const payFamily = key => ['tabby', 'tamara', 'mada', 'apple_pay', 'stc_pay', 'cod', 'bank', 'credit_card']
  .find(f => String(key).toLowerCase().includes(f)) || (/visa|master|card/i.test(key) ? 'credit_card' : null);

// مصاريف ثابتة جاهزة (اشتراكات المنصات)
export const EXPENSE_PRESETS = [
  { label: 'سلة بلس شهري: 99 ر.س', category: 'platform', amount: 99, recurring: 'monthly', note: 'اشتراك سلة بلس', src: SALLA_PLANS },
  { label: 'سلة بلس سنوي: 990 ر.س', category: 'platform', amount: 990, recurring: 'yearly', note: 'اشتراك سلة بلس سنوي', src: SALLA_PLANS },
  { label: 'سلة برو شهري: 299 ر.س', category: 'platform', amount: 299, recurring: 'monthly', note: 'اشتراك سلة برو', src: SALLA_PLANS },
  { label: 'سلة برو سنوي: 2,990 ر.س', category: 'platform', amount: 2990, recurring: 'yearly', note: 'اشتراك سلة برو سنوي', src: SALLA_PLANS },
  { label: 'ووكومرس: الإضافة مجانية، اكتب الاستضافة والدومين', category: 'platform', amount: null, recurring: 'yearly', note: 'استضافة ودومين ووكومرس', src: 'https://woocommerce.com/' },
  { label: 'رواتب (اكتب المبلغ)', category: 'salaries', amount: null, recurring: 'monthly', note: '', src: null },
  { label: 'إيجار (اكتب المبلغ)', category: 'rent', amount: null, recurring: 'monthly', note: '', src: null },
];
