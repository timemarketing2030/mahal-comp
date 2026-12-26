// فحص مفاتيح LiveKit قبل التجربة. نفس الملف في functions/src/calls-check.js و src/modules/calls-check.js (العنوان التاني للمنصة
// بيخدّم src بس)، والاختبار بيتأكد إنهم متطابقين.
// النسخ من صفحات وشات ساعات بيجيب معاه مسافات وحروف اتجاه مخفية
export const tidy = v => String(v ?? '').replace(/[\s\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/^["'`]+|["'`]+$/g, '');

// شكل السر مش بنفترضه (LiveKit هو اللي بيحكم وقت التجربة)، بنمسك الغلطات المعروفة بس. الرسالة فيها عدد الحروف من غير السر نفسه.
export function secretProblem(secret, key = '') {
  if (!secret) return 'خانة الـ API Secret فاضية. الـ Secret سطر تاني غير الـ API Key، وبيظهر في الشباك أول ما تعمل المفتاح بس.';
  if (secret === key || /^API[A-Za-z0-9]{8,20}$/.test(secret)) return 'اللي في خانة الـ Secret هو الـ API Key. الـ Secret سطر تاني أطول منه (حوالي 43 حرف).';
  if (/^[\w-]+\.[\w-]+\.[\w-]*$/.test(secret)) return 'ده Token مش Secret. الـ Secret من زرار Create key، مش Generate Token.';
  if (/^(wss|https?):|\.livekit\.cloud/.test(secret)) return 'اللي في خانة الـ Secret هو لينك المشروع. حط مكانه الـ API Secret.';
  if (/[*•●…]/.test(secret)) return 'الـ Secret منسوخ وهو متغطي بنجوم أو نقط. استعمل زرار النسخ اللي جنبه في LiveKit.';
  if (/[^\x21-\x7e]/.test(secret)) return 'الـ Secret فيه حروف مش إنجليزي. انسخه تاني بزرار النسخ من LiveKit.';
  if (secret.length < 20 || secret.length > 400) return `الـ Secret اللي وصل ${secret.length} حرف، والمفروض حوالي 43. انسخه كله بزرار النسخ من LiveKit.`;
  return '';
}
