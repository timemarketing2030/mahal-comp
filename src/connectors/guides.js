// دليل الربط خطوة بخطوة لكل منصة: بيظهر جنب خانة الربط وفي الإدارة ← «دليل الربط».
// الخطوات عامة لأي براند؛ تطبيقات المطوّر بتاعة المنصة اسمها «Mahal Comp» في كل مكان.
import { h } from '../core/ui.js';

const L = (text, href) => ({ text, href });
export const GUIDES = {
  // ─── منصات البيع (إدارة البراند ← المتجر والدفع والشحن) ───
  salla: { name: 'سلة', where: 'إدارة البراند ← المتجر والدفع والشحن ← سلة ← ربط', steps: [
    'لو المتجر عليه تطبيق «لوحة الطلبات» القديم: دوس «🔑 استخدم مفتاح لوحة الطلبات» وخلاص، السيرفر بياخد نفس المفتاح وبيجدده لوحده.',
    ['متجر جديد: من ', L('بوابة شركاء سلة', 'https://portal.salla.partners/'), ' اعمل تطبيق خاص، وفي إعداداته حط Webhook URL اللي مكتوب في خانة الربط واختار Easy Mode.'],
    'ثبّت التطبيق على المتجر. سلة هتبعت المفتاح للسيرفر لوحدها والقناة هتبقى «متوصلة».',
  ], note: 'أول سحب بياخد آخر 90 يوم على مراحل (كل ربع ساعة).' },
  woocommerce: { name: 'ووكومرس', where: 'القنوات ← ووكومرس ← ربط', steps: [
    'اكتب لينك المتجر ومن «دخول الشركة المشترك» دوس «اربط الإعلانات».',
    'هتفتح صفحة ووردبريس: لازم تكون داخل بحساب أدمن. دوس Approve.',
    'هترجع للمنصة والمتجر متربط، من غير ما تنسخ أي مفاتيح.',
    'بديل يدوي: WooCommerce ← Settings ← Advanced ← REST API ← Add key (Read/Write)، والزق ck_ و cs_.',
  ] },
  amazon: { name: 'أمازون', where: 'القنوات ← أمازون ← ربط', steps: [
    ['ادخل ', L('Solution Provider Portal', 'https://solutionproviderportal.amazon.com/sellingpartner/developerconsole'), ' بحساب البائع الرئيسي (هيطلب كود على الإيميل).'],
    'في صف تطبيق «Mahal Comp»: من عمود LWA credentials دوس View، وانسخ Client identifier و Client secret.',
    'من السهم ▾ جنب Edit App دوس Authorize ← Authorize app، وانسخ الـ Refresh token (بيبدأ بـ Atzr|).',
    'في المنصة الزق التلاتة، واكتب السوق (SA أو AE أو EG)، ودوس «جرّب واربط».',
  ], note: 'أمازون مابتدّيش ربط بضغطة للتطبيقات الخاصة، عشان كده المفاتيح بتتلزق مرة واحدة. عنوان العميل والبوليصات محتاجين صلاحية Direct-to-Consumer Shipping (مقيدة) من بروفايل المطوّر. منتجات أمازون ومخزونها في قسم المنتجات محتاجين صلاحيات Product Listing و Pricing و Amazon Fulfillment في التطبيق، وتحديث السعر والكمية محتاج Merchant Token في المنتجات ← الإعدادات.' },
  trendyol: { name: 'ترينديول', where: 'القنوات ← ترينديول ← ربط', steps: [
    ['ادخل ', L('لوحة بائع ترينديول', 'https://partner.trendyol.com/'), ' بحساب صاحب الحساب الرئيسي (المستخدمين الفرعيين مابيشوفوش المفاتيح).'],
    'من اسم الحساب فوق ← Account Details (معلومات الحساب) ← Integration Details (معلومات التكامل).',
    'انسخ Seller ID و API Key و API Secret. لو صفحة التكامل مش ظاهرة (بائعين الخليج أحيانًا)، اطلب بيانات الـ API من دعم ترينديول.',
    'في المنصة الزقهم، واكتب السوق (SA للسعودية، AE للإمارات، KW للكويت)، ودوس «جرّب واربط».',
  ], note: 'ترينديول بتسمح بسحب آخر شهر بس، فأول سحب بيجيب آخر 30 يوم.' },
  noon: { name: 'نون', where: 'القنوات ← نون ← ربط', steps: [
    ['ادخل ', L('noon partners', 'https://noon.partners/'), ' بحساب الأدمن.'],
    'User & Access (أو Access) ← API Users ← Add Service Account. اكتب اسم (مثلاً mahal) واختار دور Project Viewer (كفاية للقراءة).',
    'دوس Add، هينزل ملف المفاتيح (JSON) مرة واحدة بس. افتحه بأي محرر نصوص وانسخ محتواه كله.',
    'في المنصة الزق المحتوى في خانة الملف. لو نون هي اللي بتشحن (FBN) سيب كود المستودع فاضي. لو انت اللي بتشحن (FBPI) اكتب كود المستودع اللي نون ادّتهولك.',
  ], note: 'في FBN الطلبات بتيجي من تقرير الطلبات اللي نون بتطلّعه، فبتتأخر شوية عن لوحة نون.' },

  tiktok_shop: { name: 'تيك توك شوب', where: 'القنوات ← تيك توك شوب ← ربط', steps: [
    ['أول مرة بس (للمنصة كلها): ادخل ', L('TikTok Shop Partner Center', 'https://partner.tiktokshop.com/'), ' كـ App developer واعمل تطبيق اسمه «Mahal Comp» (Custom service)، واختار السوق.'],
    'في التطبيق فعّل Enable API، وحط Redirect URL اللي مكتوب في خانة الربط، وفعّل صلاحيات: Shop Authorized Information و Order Information و Finance Information.',
    'انسخ App key و App secret و Service ID والزقهم في خانة الربط (مرة واحدة للمنصة).',
    'من «دخول الشركة المشترك» دوس «اربط الإعلانات»، ادخل بحساب صاحب المتجر على تيك توك شوب، ووافق. هترجع للمنصة والمتجر متربط.',
  ], note: 'تيك توك شوب لسه مش متاح للبائعين في السعودية (متوقع أول 2027). الطلبات بتتسحب كل ربع ساعة، وعمولة كل طلب بتظهر بعد ما تيك توك تسوّيه.' },

  // ─── الدفع والشحن (القنوات ← الدفع / الشحن) ───
  moyasar: { name: 'ميسر', where: 'القنوات ← ميسر ← ربط', steps: [
    ['ادخل ', L('لوحة ميسر', 'https://dashboard.moyasar.com/'), ' بحساب صاحب الحساب.'],
    'Settings ← API Keys، وانسخ Secret key (بيبدأ بـ sk_live_). ماتنسخش Publishable key (pk_).',
    'في المنصة الزقه ودوس «جرّب واربط».',
  ], note: 'كل ربع ساعة بيتسحب كل عملية دفع بعمولتها الفعلية (شاملة الضريبة)، والحسابات بتاخدها بدل النسبة التقديرية للطلبات اللي اتدفعت بميسر. التسويات بتتسحب كمان.' },
  tabby: { name: 'تابي', where: 'القنوات ← تابي ← ربط', steps: [
    ['ادخل ', L('لوحة تابي للتاجر', 'https://merchant.tabby.ai/'), ' بحساب الأدمن.'],
    'Settings ← API keys، وانسخ Secret key (بيبدأ بـ sk_). لو مش ظاهر اطلبه من مدير حسابك في تابي.',
    'في المنصة الزقه ودوس «جرّب واربط».',
    'اكتب نسبة عقدك مع تابي في الحسابات ← الدفع والشحن (تابي مابتدّيش العمولة في الـ API).',
  ] },
  oto: { name: 'OTO', where: 'القنوات ← OTO ← ربط', steps: [
    ['ادخل ', L('لوحة OTO', 'https://app.tryoto.com/'), ' بحساب الأدمن.'],
    'Settings ← API Integrations ← Connect، وانسخ الـ Refresh token.',
    'في المنصة الزقه ودوس «جرّب واربط».',
  ], note: 'بيتسحب كل شحنة (رايح ومرتجع) بشركة الشحن وتكلفتها بعد الوزن الفعلي، والحسابات بتاخدها بدل التكلفة الثابتة. لو بتشحن Fastlo عن طريق OTO، تكلفتها بتيجي من هنا.' },
  fastlo: { name: 'Fastlo', where: 'القنوات ← Fastlo ← ربط', steps: [
    'Fastlo مالهاش API مفتوح للتجار.',
    'لو بتشحن معاهم عن طريق OTO: اربط OTO الأول، وبعدين دوس «جرّب واربط» في Fastlo.',
    'لو بتشحن معاهم مباشر: اطلب من مدير حسابك في Fastlo مفاتيح API وتوثيقها، وابعتهم ونضيفهم.',
  ] },

  // ─── الإعلانات (الإدارة ← تطبيقات المنصات) ───
  meta: { name: 'ميتا (فيسبوك وانستجرام)', where: 'الإدارة ← تطبيقات المنصات ← ميتا', steps: [
    ['من ', L('Meta for Developers', 'https://developers.facebook.com/apps/'), ' افتح تطبيق «Mahal Comp» ← App settings ← Basic ← App secret ← Show، وانسخه.'],
    'في المنصة الزقه في خانة السيكرت ودوس «احفظ» (مرة واحدة بس).',
    'من «دخول الشركة المشترك» دوس «اربط الإعلانات»، وفي صفحة ميتا اختار البيزنس والحسابات الإعلانية ووافق.',
    'بعدها من «إدارة البراند ← الإعلانات» اختار البراند بتاع كل حساب، أو «⛔ مش محتاجه».',
  ] },
  snap: { name: 'سناب شات', where: 'الإدارة ← تطبيقات المنصات ← سناب', steps: [
    ['من ', L('Snapchat Business Manager', 'https://business.snapchat.com/'), ' ← Business Details ← OAuth Apps ← «Mahal Comp».'],
    'الـ Client Secret بيظهر مرة واحدة وقت عمل التطبيق. لو ضاع، اعمل OAuth app جديد بنفس رابط الرجوع وابعت الـ Client ID الجديد.',
    'الزق السيكرت في المنصة ودوس «احفظ»، وبعدين «اربط الإعلانات» من «دخول الشركة المشترك» ووافق.',
    'حدد البراند لكل حساب من «إدارة البراند ← الإعلانات».',
  ] },
  tiktok: { name: 'تيك توك', where: 'الإدارة ← تطبيقات المنصات ← تيك توك', steps: [
    ['من ', L('TikTok API for Business', 'https://business-api.tiktok.com/portal/apps'), ' ← My Apps ← «Mahal Comp» ← App detail، وانسخ الـ Secret.'],
    'الزقه في المنصة ودوس «احفظ».',
    'من «دخول الشركة المشترك» دوس «اربط الإعلانات»، اختار الحسابات الإعلانية (Advertisers) ووافق.',
    'حدد البراند لكل حساب من «إدارة البراند ← الإعلانات».',
  ] },
  google: { name: 'جوجل', where: 'الإدارة ← تطبيقات المنصات ← جوجل', steps: [
    ['من ', L('Google Cloud ← Credentials', 'https://console.cloud.google.com/apis/credentials'), ' (مشروع المنصة) افتح عميل OAuth «Mahal Comp Ads» ← Add secret، وانسخ السيكرت الجديد (جوجل مابتعرضش القديم).'],
    ['توكن المطوّر: من حساب المدير في ', L('Google Ads', 'https://ads.google.com/aw/apicenter'), ' ← Tools ← API Center ← Developer token.'],
    'الزق الاتنين في المنصة ودوس «احفظ».',
    'من «دخول الشركة المشترك» دوس «اربط الإعلانات» بالإيميل اللي عليه حساب المدير ووافق. الحسابات اللي تحت المدير هتظهر في «إدارة البراند ← الإعلانات»، حدد البراند لكل واحد.',
    'حساب جديد مش ظاهر؟ ابعتله طلب ربط من حساب المدير (Accounts ← Sub-account settings ← Link) واقبله من الحساب نفسه.',
  ] },
};

const part = x => typeof x === 'string' ? x : x.href ? h('a', { href: x.href, target: '_blank', rel: 'noopener' }, x.text) : x.text;
export function guideBox(id, open = false) {
  const g = GUIDES[id];
  if (!g) return null;
  return h('details', { class: 'guide', open },
    h('summary', {}, `📘 دليل ربط ${g.name} خطوة بخطوة`),
    h('ol', {}, g.steps.map(s => h('li', {}, (Array.isArray(s) ? s : [s]).map(part)))),
    g.note ? h('p', { class: 'muted small' }, g.note) : null);
}
// صفحة كل الأدلة (الإدارة ← الإضافات ودليلها)
export function guidesPage() {
  const sec = (title, ids) => h('div', {}, h('h4', {}, title), ids.map(id => h('div', {}, h('p', { class: 'muted small' }, '📍 ', GUIDES[id].where), guideBox(id))));
  return h('section', { class: 'card' }, h('h3', {}, 'دليل الربط'),
    h('p', { class: 'muted small' }, 'المفاتيح بتتلزق مرة واحدة وبتتحفظ على السيرفر بس، ومحدش يقدر يشوفها تاني من المنصة. كل براند بيربط حساباته هو.'),
    sec('منصات البيع', ['salla', 'woocommerce', 'amazon', 'trendyol', 'noon']),
    sec('الإعلانات', ['meta', 'snap', 'tiktok', 'google']));
}
