// شاشة الدخول قبل ما نعرف الشخص مين: العربية البيضاء أو الإنجليزي بس (اختيار اسلام). بعد الدخول المنصة بتقلب للغة الشخص.
// السطر: الكلام في الكود | العربية البيضاء | الإنجليزي. {0} = جزء متغيّر. نص جديد في شاشة الدخول = سطر هنا (فيه اختبار بيقع لو ناقص).
import { toDialect } from '../shared/dialect-text.js';

export const LOGIN_TEXT = `
منصة إدارة البراندات|منصة إدارة البراندات|Brand management platform
الدخول بحساب جوجل|الدخول بحساب جوجل|Continue with Google
📱 الدخول برقم الموبايل|📱 الدخول برقم الجوال|📱 Sign in with phone number
🔐 الدخول بالبصمة|🔐 الدخول بالبصمة|🔐 Sign in with passkey
الدخول بطريقة تانية|الدخول بطريقة أخرى|Sign in another way
أو|أو|or
الإيميل|البريد الإلكتروني|Email
الإيميل أو رقم الموبايل|البريد الإلكتروني أو رقم الجوال|Email or phone number
الباسورد|كلمة المرور|Password
إظهار|إظهار|Show
إخفاء|إخفاء|Hide
دخول|دخول|Sign in
نسيت كلمة المرور / أول مرة؟|نسيت كلمة المرور / أول مرة؟|Forgot password / first time?
بيدخل…|جارٍ الدخول…|Signing in…
بيبعت…|جارٍ الإرسال…|Sending…
بيبعت الكود…|جارٍ إرسال الرمز…|Sending the code…
بيتأكد من البصمة…|جارٍ التحقق من البصمة…|Checking your passkey…
البصمة بتتسجل مرة واحدة من «حسابي» بعد أول دخول بأي طريقة تانية.|تُسجَّل البصمة مرة واحدة من «حسابي» بعد أول دخول بأي طريقة أخرى.|Set up your passkey once from “My account” after your first sign-in.
البصمة بتتسجل مرة واحدة من «حسابي» بعد أول دخول بالإيميل أو جوجل.|تُسجَّل البصمة مرة واحدة من «حسابي» بعد أول دخول بالبريد الإلكتروني أو جوجل.|Set up your passkey once from “My account” after signing in with email or Google.
مدير النظام هو اللي بيعمل كلمة مرور جديدة للي بيدخل برقمه. أو ادخل بكود من «📱 الدخول برقم الموبايل».|مدير النظام ينشئ كلمة مرور جديدة لمن يدخل برقمه. أو ادخل برمز من «📱 الدخول برقم الجوال».|If you sign in with your phone number, the system admin sets your new password. Or use a code from “📱 Sign in with phone number”.
اكتب إيميلك الأول وبعدين دوس «نسيت كلمة المرور».|اكتب بريدك الإلكتروني أولًا ثم اضغط «نسيت كلمة المرور».|Enter your email first, then tap “Forgot password”.
✓ لو {0} متضاف في الفريق، هيوصله إيميل فيه لينك تعمل منه باسورد جديد. بُص في الـ Spam كمان.|✓ إذا كان {0} مضافًا في الفريق فستصله رسالة فيها رابط لإنشاء كلمة مرور جديدة. راجع البريد غير المرغوب (Spam) أيضًا.|✓ If {0} is on the team, it will get an email with a link to set a new password. Check Spam too.
رقم الموبايل|رقم الجوال|Phone number
الكود|الرمز|Code
ابعتلي الكود|أرسل لي الرمز|Send me the code
ابعت الكود تاني|أرسل الرمز مرة أخرى|Resend code
ابعت الكود تاني ({0})|أرسل الرمز مرة أخرى ({0})|Resend code ({0})
غيّر الرقم|تغيير الرقم|Change number
✓ الكود اتبعت في رسالة على|✓ أُرسل الرمز في رسالة إلى|✓ Code sent by text to
الكود 6 أرقام.|الرمز مكوّن من 6 أرقام.|The code is 6 digits.
اكتب رقم موبايل سعودي (05…) أو مصري (01…) أو يمني (7…) صحيح.|اكتب رقم جوال صحيحًا: سعودي (05…) أو مصري (01…) أو يمني (7…).|Enter a valid Saudi (05…), Egyptian (01…) or Yemeni (7…) mobile number.
الإيميل {0} مش متسجل في الفريق.|البريد الإلكتروني {0} غير مسجّل في الفريق.|{0} is not on the team.
الرقم|الرقم|The number
مش متسجل في الفريق.|غير مسجّل في الفريق.|is not on the team.
ابعته لمدير النظام يضيفك.|أرسله إلى مدير النظام ليضيفك.|Send it to the system admin to be added.
خروج|خروج|Sign out
بيانات الدخول أو الباسورد غلط. لو أول مرة أو ناسيه، دوس «نسيت كلمة المرور».|بيانات الدخول أو كلمة المرور غير صحيحة. إذا كانت أول مرة أو نسيتها، اضغط «نسيت كلمة المرور».|Wrong sign-in details or password. First time or forgot it? Tap “Forgot password”.
محاولات كتير. استنى شوية أو اعمل باسورد جديد من «نسيت كلمة المرور».|محاولات كثيرة. انتظر قليلًا أو أنشئ كلمة مرور جديدة من «نسيت كلمة المرور».|Too many attempts. Wait a little or set a new password from “Forgot password”.
اكتب إيميل صحيح.|اكتب بريدًا إلكترونيًا صحيحًا.|Enter a valid email.
الحساب ده متوقف. كلّم مدير النظام.|هذا الحساب متوقف. تواصل مع مدير النظام.|This account is disabled. Contact the system admin.
الدخول بالباسورد لسه مش متفعّل. ادخل بجوجل.|الدخول بكلمة المرور غير مفعّل بعد. ادخل بحساب جوجل.|Password sign-in is not enabled yet. Use Google.
مفيش نت. جرّب تاني.|لا يوجد اتصال بالإنترنت. حاول مرة أخرى.|No internet connection. Try again.
الكود غلط. راجعه وجرّب تاني.|الرمز غير صحيح. راجعه وحاول مرة أخرى.|Wrong code. Check it and try again.
الكود انتهى. اطلب كود جديد.|انتهت صلاحية الرمز. اطلب رمزًا جديدًا.|The code expired. Request a new one.
محاولات كتير. استنى شوية أو ادخل بطريقة تانية.|محاولات كثيرة. انتظر قليلًا أو ادخل بطريقة أخرى.|Too many attempts. Wait a little or sign in another way.
شبكة رقمك مابتستقبلش الكود دلوقتي. ادخل بكلمة مرور أو بجوجل، أو كلّم مدير النظام.|شبكة رقمك لا تستقبل الرمز الآن. ادخل بكلمة المرور أو بجوجل، أو تواصل مع مدير النظام.|Your network can’t receive the code right now. Use a password or Google, or contact the system admin.
التحقق من المتصفح مانفعش. حدّث الصفحة وجرّب تاني.|لم ينجح التحقق من المتصفح. حدّث الصفحة وحاول مرة أخرى.|The browser check failed. Refresh the page and try again.
الدخول برقم الموبايل مش متفعّل للرقم ده. كلّم مدير النظام.|الدخول برقم الجوال غير مفعّل لهذا الرقم. تواصل مع مدير النظام.|Phone sign-in is not enabled for this number. Contact the system admin.
اتلغت أو الوقت خلص. جرّب تاني.|أُلغيت العملية أو انتهى الوقت. حاول مرة أخرى.|Canceled or timed out. Try again.
الجهاز ده عليه بصمة متسجلة لحسابك بالفعل.|توجد على هذا الجهاز بصمة مسجّلة لحسابك.|This device already has a passkey for your account.
البصمة شغالة من لينك المنصة الأساسي بس.|تعمل البصمة من رابط المنصة الأساسي فقط.|Passkeys only work from the main platform link.
المتصفح ده قديم ومش بيدعم البصمة. حدّثه وجرّب تاني.|هذا المتصفح قديم ولا يدعم البصمة. حدّثه وحاول مرة أخرى.|This browser is too old for passkeys. Update it and try again.
الطلب انتهى. جرّب تاني.|انتهت المهلة. حاول مرة أخرى.|The request expired. Try again.
البصمة دي مش متسجلة. ادخل بجوجل وسجّلها من «حسابي».|هذه البصمة غير مسجّلة. ادخل بحساب جوجل وسجّلها من «حسابي».|This passkey isn’t registered. Sign in with Google and add it from “My account”.
البصمة دي مش بتاعة الحساب ده.|هذه البصمة لا تخص هذا الحساب.|This passkey belongs to another account.
الإيميل ده اتشال من الفريق.|أُزيل هذا البريد الإلكتروني من الفريق.|This email was removed from the team.
المنصة ماعرفتش تفتح|تعذّر فتح المنصة|The platform couldn’t open
جرّب تاني|حاول مرة أخرى|Try again
بيحمّل…|جارٍ التحميل…|Loading…
📲 نزّل التطبيق|📲 ثبّت التطبيق|📲 Install the app
وضع تجريبي: اختار تدخل بمين عشان تشوف المنصة بعينه.|وضع تجريبي: اختر الشخص الذي تريد رؤية المنصة بعينه.|Demo mode: choose who to sign in as.
المالك|المالك|Owner
مدير النظام|مدير النظام|System admin
رجّع البيانات التجريبية للأول|إعادة البيانات التجريبية إلى البداية|Reset demo data
مش متاح في الوضع التجريبي.|غير متاح في الوضع التجريبي.|Not available in demo mode.
`;
const ROWS = LOGIN_TEXT.trim().split('\n').map(l => l.split('|'));
const EXACT = new Map(ROWS.filter(r => !r[0].includes('{0}')).map(r => [r[0], r]));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TPL = ROWS.filter(r => r[0].includes('{0}')).map(r => [new RegExp('^' + esc(r[0]).replace('\\{0\\}', '(.+)') + '$'), r]);

export const LOGIN_LANGS = ['ar', 'en'];
// نص من شاشة الدخول بالعربية البيضاء أو الإنجليزي. المسافات و«⚠️» اللي قبله بتفضل مكانها
export function loginText(text, lang) {
  const [, pre, body, post] = /^(\s*(?:⚠️ )?)([\s\S]*?)(\s*)$/.exec(String(text)), col = lang === 'en' ? 2 : 1;
  const row = EXACT.get(body); if (row) return pre + row[col] + post;
  for (const [re, r] of TPL) { const m = re.exec(body); if (m) return pre + r[col].replace('{0}', () => m[1]) + post; }
  return lang === 'en' ? text : toDialect(text, 'ar');
}
const KEY = 'mahal_login_lang';
export const loginLang = () => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar'; } catch { return 'ar'; } };
export const setLoginLang = l => { try { localStorage.setItem(KEY, l === 'en' ? 'en' : 'ar'); } catch {} };
