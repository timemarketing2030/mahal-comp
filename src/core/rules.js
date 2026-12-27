// قواعد الشغل لكل براند (brand.rules). مكتوبة بالأدوار مش بالأسماء عشان تنفع لأي براند وأي موظف.
// كل قاعدة ليها قيمة افتراضية عامة + اختيارات مقترحة. قيم كل براند بتتحفظ في مستنده وبتتغير من «الإدارة».
// السيرفر عنده نسخة من القيم الافتراضية (functions/src/rules.js) والاختبار بيتأكد إنهم زي بعض.
//
// type: choice (اختيار من options) · text · number · multi (أكتر من اختيار)
// enforced: السيرفر بيطبّقها دلوقتي. الباقي محفوظ للأقسام اللي لسه على النظام القديم لحد ما تتنقل.


// خبرة الإصدار (نفس النصوص في functions/src/rules.js)
const CHANNEL_STEPS_DEF = 'amazon => جهّز المنتجات من الملف ← اطبع البوليصة (من Seller Central «شراء الشحن»، أو من متجرك لو بتشحن بشركتك) ← أكّد الشحن في Seller Central برقم التتبع ← بعد حوالي 6 دقايق نزّل فاتورة أمازون من «إدارة الفاتورة» وحطها مع الطرد\nnoon => جهّز من الملف ← اطبع البوليصة من لوحة نون ← سلّم للمندوب\ntrendyol => جهّز من الملف ← اطبع البوليصة من لوحة ترينديول ← سلّم للمندوب';
const PARCEL_DEF = 'كرتونة 1 · الأبعاد 5×5×5 · نوع الشحنة: قابل للكسر · التغليف: صناديق';
const GEO_DEF = 'افتح الطلب في المتجر ← «تعديل عنوان التوصيل» ← دوّر في الخريطة بالعنوان الوطني المختصر (أو الحي + المدينة)، واتأكد إن المدينة طالعة صح قبل ما تختار الحي ← كمّل الشارع ورقم المبنى ← احفظ ← اختار الشركة البديلة تاني ← احفظ التعديلات ← ارجع صدّره من هنا. لو العنوان مش لاقيه: ابعت للعميل «رسالة العنوان» من كارت الطلب.';
const WRONG_DEF = 'افتح الطلب في المتجر ← السهم جنب «طباعة بوليصة الشحن» ← «إلغاء بوليصة الشحن» ← غيّر الحالة لـ«قيد التنفيذ» (من غير رسالة للعميل) لأن المتجر مابيسمحش بتعديل الشحن في «تم التنفيذ» ← حوّل الشركة للبديلة بنفس سعر الشحن ← ارجع صدّره من هنا (الحالة بترجع «تم التنفيذ» لوحدها).';

export const RULE_GROUPS = [
  {
    id: 'issue', title: '🧾 إصدار البوليصات',
    rules: [
      { id: 'issueWho', label: 'مين يقدر يصدر', def: 'manager', enforced: true, options: [
        ['admin', 'مدير النظام بس'],
        ['prep', 'موظف التجهيز ومدير النظام بس (مش المديرين)'],
        ['manager', 'مدير قسم التجهيز ومدير النظام'],
        ['fulfillment', 'أي موظف تجهيز'] ] },
      { id: 'issueDays', label: 'أيام الإصدار', def: 'any', enforced: true, options: [
        ['any', 'أي وقت'],
        ['sat-thu', 'من السبت للخميس بس (الجمعة يتأجل للسبت)'] ] },
      { id: 'bank', label: 'الدفع بتحويل بنكي', def: 'hold', enforced: true, options: [
        ['hold', 'مايتصدرش لحد ما المالك يأكد إن الفلوس وصلت'],
        ['issue', 'يتصدر عادي'] ] },
      { id: 'bankTeam', label: 'تحويل بنكي على طلب عمله حد من الفريق في سلة (مش العميل)', def: 'team', enforced: true, options: [
        ['team', 'اللي عمله يختار: متأكد (جاهز على طول) أو محتاج تأكيد المالك'],
        ['owner', 'زي أي تحويل: المالك يأكد'] ] },
      { id: 'cod', label: 'الدفع عند الاستلام', def: 'hold', enforced: true, options: [
        ['hold', 'مايتصدرش'],
        ['issue', 'يتصدر عادي'] ] },
      { id: 'fraud', label: 'طلب عليه تنبيه احتيال من المتجر', def: 'hold', enforced: true, options: [
        ['hold', 'يستنى قرار مدير النظام'],
        ['issue', 'يتصدر عادي'] ] },
      { id: 'international', label: 'الشحن الدولي', def: 'hold', enforced: true, options: [
        ['hold', 'مايتصدرش لحد ما شركة الدولي تتفعّل'],
        ['issue', 'يتصدر على شركته'] ] },
      { id: 'gift', label: 'طلبات الإهداء', def: 'issue', enforced: true, options: [
        ['issue', 'تتصدر عادي، ومع التجميعة ملف إهداءات منفصل (صورة لكل طلب باسم رقمه)'],
        ['hold', 'تستنى رسالة الدعم الأول'] ] },
      { id: 'address', label: 'طلب عنوانه ناقص (من غير حي/شارع/عنوان وطني)', def: 'hold', enforced: true, options: [
        ['hold', 'مايتصدرش، ويظهر عليه زرار تحويله لخدمة العملاء (الطلب السليم مابيظهرش عليه)'],
        ['issue', 'يتصدر عادي (غالبًا شركة الشحن هترفضه)'] ] },
      { id: 'pickup', label: 'طلب استلام من الفرع (مدفوع أو غير مدفوع)', def: 'bundle', enforced: true, options: [
        ['bundle', 'يظهر في «تجهيز المحل» أول ما يوصل، ومكتوب عليه مدفوع ولا هيتحصّل كام، ولما المجهز يأكد إن العميل استلم حالته في سلة تبقى «تم التنفيذ»'],
        ['hold', 'يستنى قرار'] ] },
      { id: 'afterStatus', label: 'حالة الطلب في المتجر بعد الإصدار', def: 'keep', enforced: true, options: [
        ['keep', 'تفضل «تم التنفيذ» زي ما المتجر بيعملها'],
        ['in_progress', 'ترجع «قيد التنفيذ»'] ] },
      { id: 'ownerPhone', type: 'text', label: 'رقم واتساب المالك اللي بيأكد التحويلات البنكية', def: '', enforced: true, placeholder: 'مثلاً: 9665xxxxxxxx' },
      { id: 'supportPhone', type: 'text', label: 'رقم واتساب الدعم اللي بيتكتب في رسايل العملاء', def: '', enforced: true, placeholder: 'مثلاً: 9665xxxxxxxx' },
      { id: 'handoffTo', type: 'text', label: 'مين يستلم الطلبات والعملاء اللي بيتحولوا لخدمة العملاء (إيميله في الفريق)', def: '', enforced: true, placeholder: 'فاضي = أقل حد عنده شغل في خدمة العملاء' },
      { id: 'handoffWatch', type: 'text', label: 'مين ياخد علم بيهم للمتابعة بس (إيميلات بينها فاصلة)', def: '', enforced: true },
      { id: 'lateHours', type: 'number', label: 'الطلب يتعلّم «متأخر» لو فضل من غير بوليصة أكتر من (ساعة)', def: 24, enforced: true },
      // التجميعة جزء من الإصدار: كل طلب بيتصدر بيدخل التجميعة المفتوحة لقناته لحد ما حد يدوس «اتبعتت»
      { id: 'bundleBy', label: 'التجميعة', def: 'channel', enforced: true, options: [
        ['channel', 'تجميعة مفتوحة لكل قناة (المتجر لوحده وأمازون لوحده)، وتتقفل لما تدوس «اتبعتت»'] ] },
      { id: 'labelUrls', type: 'text', label: 'روابط بوليصات شركات تانية (سطر لكل شركة: كلمة من اسمها => رابط فيه {tracking})', def: '', enforced: true,
        placeholder: 'سحاب معروفة لوحدها. مثلاً: سمسا => https://…/{tracking}.pdf' },
      { id: 'invoiceSeller', type: 'text', label: 'اسم البائع على الفاتورة المطبوعة', def: '', enforced: true, placeholder: 'فاضي = اسم البراند' },
      { id: 'invoiceVat', type: 'text', label: 'الرقم الضريبي على الفاتورة المطبوعة', def: '', enforced: true },
      { id: 'invoiceCopies', type: 'number', label: 'نسخ الفاتورة لكل طلب', def: 1, enforced: true },
      { id: 'giftFile', label: 'ملف الإهداءات في التجميعة', def: 'image', enforced: true, options: [
        ['image', 'صورة لكل طلب إهداء باسم رقمه (نص الإهداء والمستلم وصورة الإهداء لو فيه)'], ['off', 'من غير ملف'] ] },
      { id: 'amazonPrep', label: 'ملف تجهيز طلبات المنصات (أمازون ونون وترينديول…)', def: 'images', enforced: true, options: [
        ['images', 'صفحة لكل طلب فيها صورة المنتج واسمه والكمية (من غير «طلب X من N»)'], ['off', 'من غير ملف'] ] },
      { id: 'amazonConfirm', label: 'تأكيد الشحن على أمازون بعد بوليصة أرامكس المباشر', def: 'auto', enforced: true, options: [
        ['auto', 'أوتوماتيك: المنصة تبعت رقم التتبع لأمازون أول ما البوليصة تطلع (ولو فشل يظهر زرار إعادة في التجميعة)'], ['off', 'يدوي من Seller Central'] ] },
      { id: 'channelSteps', type: 'text', label: 'خطوات تجهيز وشحن كل منصة (سطر لكل منصة: amazon => الخطوات)', def: CHANNEL_STEPS_DEF, enforced: true,
        placeholder: 'amazon => …\nnoon => …\ntrendyol => …' },
      { id: 'parcel', type: 'text', label: 'بيانات الطرد وقت إصدار البوليصة يدوي من المتجر', def: PARCEL_DEF, enforced: true },
      { id: 'geoFixSteps', type: 'text', label: 'خطوات حل «الكود الجغرافي / العنوان الوطني» لما شركة الشحن ترفض العنوان', def: GEO_DEF, enforced: true },
      { id: 'wrongLabelSteps', type: 'text', label: 'خطوات إلغاء بوليصة طلعت على شركة غلط وإعادة إصدارها', def: WRONG_DEF, enforced: true },
    ],
  },
  {
    id: 'shipping', title: '🚚 شركات الشحن',
    rules: [
      { id: 'convertMatch', type: 'text', label: 'شركات تتحول عند الإصدار (كلمات من اسمها مفصولة بـ |)', def: '', enforced: true,
        placeholder: 'مثلاً: لوجست|أرامكس|فاستلو' },
      { id: 'convertToId', type: 'text', label: 'رقم الشركة اللي بنحوّل لها في المتجر', def: '', enforced: true },
      { id: 'convertToName', type: 'text', label: 'اسمها', def: '', enforced: true },
      { id: 'convertPrice', label: 'سعر الشحن بعد التحويل', def: 'same', enforced: true, options: [
        ['same', 'نفس اللي دفعه العميل (المجاني يفضل مجاني، والإجمالي مايتغيرش)'] ] },
      { id: 'internationalMatch', type: 'text', label: 'كلمات بتعرّف الشحن الدولي', def: 'دولي|international', enforced: true },
      { id: 'shippingNote', type: 'text', label: 'ملاحظة على التحويل', def: '', placeholder: 'مثلاً: مؤقت لحد تفعيل عقد الشركة' },
      { id: 'shipFromName', type: 'text', label: 'الشحن من: الاسم على البوليصة (للربط المباشر مع شركة الشحن)', def: '', enforced: true, placeholder: 'فاضي = اسم المتجر' },
      { id: 'shipFromPhone', type: 'text', label: 'الشحن من: الجوال', def: '', enforced: true, placeholder: 'فاضي = جوال الفرع الافتراضي في المتجر' },
      { id: 'shipFromCity', type: 'text', label: 'الشحن من: المدينة (بالإنجليزي زي ما شركة الشحن عايزاها)', def: '', enforced: true, placeholder: 'مثلاً: Unayzah' },
      { id: 'shipFromLine', type: 'text', label: 'الشحن من: العنوان', def: '', enforced: true, placeholder: 'الحي، الشارع، رقم المبنى' },
    ],
  },
  {
    id: 'marketplace', title: '🛒 طلبات المنصات الخارجية (اللي بتتعمل في المتجر)',
    rules: [
      { id: 'mirrorPrice', label: 'سعر المنتج في طلب المتجر', def: 'one', enforced: true, options: [
        ['one', 'ريال واحد (والطلب بيتعرف بيه)'],
        ['real', 'سعر المنصة الحقيقي (والطلب بيتعرف بحالته)'] ] },
      { id: 'mirrorStatusId', type: 'text', label: 'رقم الحالة المخصصة لطلبات المنصات في المتجر', def: '', enforced: true },
    ],
  },
  {
    id: 'sales', title: '📞 المبيعات وخدمة العملاء',
    rules: [
      { id: 'reviewsFolder', type: 'text', label: 'فولدر مكتبة آراء العملاء على الدرايف (لينك الفولدر؛ آراء الرضا من تطبيق المبيعات بتترفع فيه كل يوم)', def: '', enforced: true, placeholder: 'https://drive.google.com/drive/folders/…' },
      { id: 'couponWho', label: 'مين يعمل كوبون للعميل', def: 'agent', enforced: true, options: [
        ['agent', 'موظف المبيعات وخدمة العملاء ومدير القسم'],
        ['manager', 'مدير القسم بس'],
        ['off', 'مقفول'] ] },
      { id: 'couponMax', type: 'number', label: 'أقصى خصم للكوبون (%)', def: 10, enforced: true },
      { id: 'couponPerDay', type: 'number', label: 'حد الكوبونات لكل موظف في اليوم (0 = مفتوح)', def: 0, enforced: true },
    ],
  },
  {
    id: 'products', title: '🏷️ المنتجات',
    rules: [
      { id: 'uploadVisible', label: 'المنتج لما يترفع على المتجر', def: 'visible', options: [
        ['visible', 'ظاهر للعملاء على طول'],
        ['hidden', 'مخفي لحد موافقة مدير النظام'] ] },
      { id: 'profitShip', type: 'text', placeholder: 'مثلاً 25', label: 'قاعدة الربح: تكلفة الشحن علينا للمنتج اللي شحنه مجاني (فاضي = من إعدادات الحسابات)', def: '', enforced: true },
      { id: 'profitPayPct', type: 'text', placeholder: 'مثلاً 4', label: 'قاعدة الربح: عمولة الدفع % من السعر (فاضي = من إعدادات الحسابات)', def: '', enforced: true },
      { id: 'profitMktPct', type: 'text', placeholder: 'مثلاً 20', label: 'قاعدة الربح: التسويق % من السعر من غير الضريبة', def: '', enforced: true },
    ],
  },
  {
    id: 'content', title: '🎬 المحتوى والكامبينات',
    rules: [
      { id: 'campaignApprovers', type: 'multi', label: 'مين لازم يعتمد الكامبين', def: ['admin', 'projectManager', 'ads'], options: [
        ['admin', 'مدير النظام'],
        ['projectManager', 'مدير المشروع (مدير البراند)'],
        ['ads', 'مسؤول الإعلانات'],
        ['owner', 'المالك'] ] },
    ],
  },
];

export const RULE_DEFAULTS = Object.fromEntries(RULE_GROUPS.flatMap(g => g.rules.map(r => [r.id, r.def])));

// قواعد البراند = الافتراضي + اللي اتحفظ في مستنده
export const rulesOf = brand => ({ ...RULE_DEFAULTS, ...(brand?.rules || {}) });

// مين يقدر يصدر بوليصات — نفس canIssue في functions/src/rules.js (السيرفر هو اللي بيمنع فعلًا، هنا الزراير بس)
// R: قواعد منصة معينة (channelRules)، ومن غيرها قواعد البراند
export const canIssue = (brand, member, role, R = rulesOf(brand)) => {
  const w = R.issueWho, admin = !!(member?.isAdmin || member?.isOwner), sys = !!member?.isAdmin;
  return w === 'admin' ? sys : w === 'prep' ? role === 'fulfillment' || sys : w === 'fulfillment' ? ['manager', 'fulfillment'].includes(role) || admin : role === 'manager' || admin;
};
