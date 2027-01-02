// سجل الأقسام. قسم جديد = فولدر في src/modules + سطر هنا. مفيش حاجة تانية تتعدّل.
//
// id        المعرّف (بيظهر في اللينك: #/<brand>/<id>)
// scope     brand: جوه كل براند · workspace: على مستوى الشركة (زي الإدارة)
// hub       قسم workspace بيفتح دايمًا من «كل البراندات» (لأي حد ليه براند)
// hubPick   قسم براند بيفتح من مستوى المنصة باختيار البراند (زي الموظف المثالي)
// roles     الأدوار المتاحة في القسم، بالترتيب من الأقل للأعلى
// requires  خصائص لازم البراند ياخدها من موصّلاته عشان القسم يظهر (اختياري)
// ownerMain القسم بيظهر في القايمة الأساسية للمالك (مراقب)؛ الباقي تحت «باقي الأقسام» عشان القايمة ماتتوهوش
// parent    القسم بيظهر تاب جوه قسم تاني (مش في القايمة) بس صلاحياته وبياناته لوحدها
// managersOnly  للمالك ومدير النظام ومدير البراند ده بس: مالوش دور يتوزّع (زي الموردين)
// kin       القسم ماشي مع قسم تاني: بيستخبى معاه وبيدخل في تركيز الشخص عليه (مكتبة الإبداع مع المحتوى)
// under     القسم اتدمج جوه قسم تاني: مش في القايمة ولينكه بيفتح القسم ده (زي الطلبات جوه المنصات)، بس دوره وتفعيله وقناة الشات بتاعته زي ما هي
// status    live: مبني في المنصة · legacy: النظام القديم بيفتح جوه إطار (لينكه في brand.modules[id].legacyUrl، لكل براند لوحده) · planned: جاي
// load      بيجيب كود القسم وقت ما يتفتح بس
// config    إعدادات القسم لكل براند (بتظهر في إعدادات البراند لما القسم يتفعّل)

export const MODULES = [
  {
    id: 'home', ownerMain: true, name: 'الرئيسية', icon: '🏠', scope: 'brand', status: 'live', always: true,
    roles: ['viewer'], load: () => import('./home.js'),
  },
  {
    // «مهمة مباشرة» جوه البراند: مدير البراند أو مدير أي قسم فيه ينزّل مهمة لفريقه هنا بس، ويتابع المفتوح والتودو (طلب اسلام 2026-12-26)
    // brandLeaders: شوف leadsBrand في permissions.js. نفس شاشة tasks، والسيرفر canDirect هو اللي بيحكم
    id: 'brandtasks', name: 'مهام الفريق', icon: '✅', scope: 'brand', status: 'live', brandLeaders: true, always: true,
    roles: ['viewer'], load: () => import('./tasks.js'),
  },
  {
    // مش في القايمة لوحده: الطلبات جوه مساحة كل منصة في «المنصات» (قرار اسلام 22-12). القسم فاضل عشان الأدوار والتفعيل وقناة الشات واللينكات القديمة.
    // مدير البراند بس: صفحة «الطلبات» لوحدها في قايمته (ordersPage في permissions.js، طلب اسلام 31-12)
    id: 'orders', under: 'channels', name: 'الطلبات', icon: '📦', scope: 'brand', status: 'live',
    requires: ['orders'], roles: ['viewer', 'fulfillment', 'manager'], load: () => import('./channels.js'),
  },
  {
    // تاب لكل منصة بيع متوصلة (سلة، أمازون، نون، ترينديول…) جواه طلباتها ومنتجاتها وأرقامها. مالهوش تفعيل: بيظهر لأي حد بيشوف الطلبات
    // أو منتجات منصة (productChannels في permissions.js)، ومسؤول القناة بيلاقي قناته الأول.
    id: 'channels', ownerMain: true, name: 'المنصات', icon: '🏪', scope: 'brand', status: 'live', follows: 'orders',
    roles: ['viewer'], load: () => import('./channels.js'),
  },
  {
    id: 'accounting', ownerMain: true, name: 'الحسابات', icon: '💰', scope: 'brand', status: 'live',
    roles: ['viewer', 'accountant', 'manager'], load: () => import('./accounting/index.js'),
    config: [
      { id: 'productsCollection', label: 'تكلفة من نظام المنتجات القديم (بعد كتالوج المنتجات): اسم المجموعة في Firebase (زي v2_products)' },
      { id: 'productsCostField', label: 'حقل التكلفة في نظام المنتجات (الافتراضي cost)' },
      { id: 'pricingSheet', label: 'أو شيت التسعير (لينك جوجل شيت) للأكواد اللي مش في نظام المنتجات' },
      { id: 'pricingTab', label: 'اسم التاب في شيت التسعير' },
      { id: 'pricingSkuCol', label: 'عمود كود المنتج (حرف زي B أو اسم العنوان)' },
      { id: 'pricingCostCol', label: 'عمود التكلفة (حرف أو اسم العنوان)' },
      { id: 'pricingNameCol', label: 'عمود اسم المنتج (اختياري)' },
      { id: 'excludeProducts', label: 'منتجات وهمية تتشال من الحسابات (أسماء بفاصلة، زي: أمازون)' },
      { id: 'shipCostPerOrder', label: 'تكلفة الشحن علينا للطلب اللي شحنه مجاني (تقريبي، بالعملة)' },
      { id: 'payFeePct', label: 'عمولة الدفع والمنصة % من إجمالي الطلب (تقريبي)' },
      { id: 'dailyCostPct', label: 'تكلفة الأكل % من المبيعات اللي بتتكتب في «يومية المبيعات» (زي 30)' },
    ],
  },
  {
    // إجمالي كل يوم للفرع ولكل تطبيق توصيل، بيتكتب بالإيد لحد ما التطبيق يتربط. بيدخل في صافي الربح (addDaily في accounting.js)
    id: 'daysales', name: 'يومية المبيعات', icon: '🧾', scope: 'brand', status: 'live',
    roles: ['viewer', 'cashier', 'manager'], load: () => import('./daysales.js'),
    config: [{ id: 'taxPct', label: 'الضريبة % اللي جوه مبيعات «يومية المبيعات» (فاضي = 15، واكتب 0 لو من غير ضريبة)' }],
  },
  {
    // في القايمة اسمه «رحلة المنتج» وبيفتح على الرحلة على طول (وفيها «يترفع فين؟» والأعمدة). منتجات كل منصة (الكتالوج، المقارنة، الرفع، إعداداتها)
    // جوه مساحتها في «المنصات» (قرار اسلام 22-12). الدور والبيانات واحدة للاتنين واسمها في الصلاحيات «المنتجات».
    id: 'products', name: 'المنتجات', icon: '🏷️', nav: { name: 'رحلة المنتج', icon: '🧭' }, scope: 'brand', status: 'live',
    roles: ['viewer', 'writer', 'approver', 'manager'], load: () => import('./products/index.js'),
  },
  {
    // شاشة بسيطة لمسؤول المخزون: منتجات المتجر الأساسي بمخزونها و«نفدت الكمية»، و«المخزون» اللي بيغذّي كل المنصات. من غير أسعار ولا تكلفة.
    // كل القراية والكتابة من السيرفر (stockDesk)، فاللي ليه الدور ده بس مابيقراش قسم المنتجات نفسه.
    id: 'stock', name: 'المخزون', icon: '🗃️', scope: 'brand', status: 'live', requires: ['products'],
    roles: ['viewer', 'keeper', 'manager'], load: () => import('./stock.js'),
  },
  {
    // تابات: «الاستوديو» (النظام الحالي جوه إطار، لينكه legacyUrl لكل براند) + أي قسم parent: 'content' (زي البلوجرز)
    id: 'content', name: 'استوديو المحتوى', icon: '🎬', scope: 'brand', status: 'live', sso: 'studio', hasLegacy: true,
    roles: ['viewer', 'member', 'approver', 'manager'], load: () => import('./content/index.js'),
    config: [{ legacy: true, id: 'betaNative', type: 'bool', label: '📋 «مطلوب مني» جوه المنصة (القطع اللي مستنية كل واحد، بإجراءاتها)' },
      { legacy: true, id: 'studioApi', label: 'لينك سيرفر الاستوديو القديم (Apps Script exec) — عشان الإجراءات من «مطلوب مني»' },
      { id: 'autoIdeas', type: 'bool', label: '💡 اقتراح أفكار تلقائي (لحد فكرتين من فيديوهات حقيقية في سوق البراند)' },
      { id: 'ideaTerms', dir: 'rtl', label: 'كلمات البحث عن الأفكار، بفاصلة (مجال المتجر زي: عطور، بخور). فاضي = أسامي المنتجات الأكثر مبيعًا' },
      { id: 'ideaRules', dir: 'rtl', label: 'قواعد الأفكار في البراند ده (الممنوع والمطلوب)' },
      { id: 'ideaCountries', label: 'دول القنوات اللي ناخد منها، بفاصلة (زي SA,KW). فاضي = سوق البراند' },
      { id: 'ideaEvery', label: 'الاقتراح كل كام يوم (الافتراضي 2)' },
      { id: 'freshLabel', label: 'اسم فولدر المنتجات اللي صورها اتجددت في المكتبة (الافتراضي: منتجات 2027)' },
      { legacy: true, id: 'native', type: 'bool', label: '🏠 الاستوديو جوه المنصة (من غير النظام القديم) — بعد ما تنقل الداتا من تاب «نقل الاستوديو»' }],
  },
  {
    // كانت تاب «المكتبة» جوه الاستوديو، وبقت قسم لوحدها (قرار اسلام 31-12) عشان بتستقبل الشغل المعتمد من أي قسم. الصلاحية = دور المحتوى
    id: 'library', name: 'مكتبة الإبداع', icon: '📚', scope: 'brand', status: 'live', always: true, follows: 'content', kin: 'content',
    roles: ['viewer'], load: () => import('./library.js'),
  },
  {
    // قسم لوحده في القايمة (قرار اسلام 21-12: منفصل عن المحتوى، وهيترْبط بحملات الإعلانات). بياناته: brands/<b>/m/influencers/…
    // 22-12 (اسلام): القسم عام عند مسؤولة البلوجرز بقايمة بلوجرز واحدة لكل البراندات، والبراند بيتختار جوه الكامبين/التعاون.
    // البيانات فاضلة تحت «البراند الأساسي» للقسم (modules.influencers.home، أو أول براند مفعّل فيه)، وبيفتح من «صفحتي».
    // 23-12 (اسلام): ويظهر كمان في قايمة كل براند القسم مفعّل فيه، بكامبينات وتعاونات البراند ده بس (hubOne في app.js).
    id: 'influencers', name: 'البلوجرز والمؤثرين', icon: '🤳', scope: 'brand', status: 'live', hubPick: true, hubOne: true,
    roles: ['viewer', 'coordinator', 'manager'], load: () => import('./influencers/index.js'),
    config: [{ id: 'noAccounting', type: 'bool', label: 'ماتنزّلش تكلفة التعاونات المدفوعة في الحسابات (الافتراضي إنها بتنزل كمصروف تسويق)' }],
  },
  {
    // كاركتر المتجر: شخصية البراند وسلاسل حلقاتها (مواعيد نشر وتوليد مع Claude). تاب جوه استوديو المحتوى، بياناته brands/<b>/m/series/…
    // اسم التاب لكل براند من إعداداته (label)، زي اسم الشخصية نفسها.
    id: 'series', name: 'كاركتر المتجر', icon: '🎭', scope: 'brand', status: 'live', parent: 'content',
    roles: ['viewer', 'writer', 'manager'], load: () => import('./series/index.js'),
    config: [{ id: 'label', dir: 'rtl', label: 'اسم التاب في البراند ده (اسم الشخصية، فاضي = «كاركتر المتجر»)' }],
  },
  {
    // شاشات المتابعة جوه المنصة من داتا تطبيق المبيعات، وشغل الموظف لسه من التطبيق (تاب جوه القسم، legacyUrl لكل براند)
    id: 'sales', name: 'المبيعات وخدمة العملاء', icon: '📞', scope: 'brand', status: 'live', sso: 'sales', hasLegacy: true,
    roles: ['viewer', 'sales_agent', 'service_agent', 'agent', 'manager'], load: () => import('./sales/index.js'),
    config: [
      { id: 'goods', dir: 'rtl', label: 'البراند بيبيع إيه (بيتكتب في رسايل العملاء، مثلًا: الأحذية والشنط. فاضي = «منتجاتنا»)' },
      { id: 'installments', dir: 'rtl', label: 'شركات التقسيط اللي في المتجر (مثلًا: تمارا أو تابي. فاضي = رسالة التقسيط ماتظهرش)' },
      { legacy: true, id: 'native', type: 'bool', label: '🏠 بيانات المبيعات جوه المنصة (من غير التطبيق القديم). لو البراند ليه تطبيق قديم، انقل البيانات الأول من تاب «نقل البيانات»' },
      { legacy: true, id: 'nativeMyWork', type: 'bool', label: '📋 «شغلي» جوه المنصة للموظفين (شيل العلامة = يرجعوا للتطبيق القديم بس)', def: true },
      { id: 'serverSync', type: 'bool', label: '🔄 السيرفر يسحب السلات والطلبات من المتجر (سلة أو ووكومرس) لوحده' },
      { legacy: true, id: 'hideLegacy', type: 'bool', label: '🚪 اقفل تاب التطبيق القديم (الشغل كله من المنصة)' },
      { legacy: true, id: 'betaReps', type: 'text', label: 'قصر «شغلي» الجديد على موظفين معينين (إيميلات مفصولة بفاصلة، فاضي = الكل)' },
    ],
  },
  {
    // مساعد الشات في المتجر (زي رفد): التصعيدات بتنزل مهام، الأسئلة اللي ماعرفش يرد عليها، الكوبونات، المهتمين، وتقرير أسبوعي.
    // السيرفر بيتربط بموصّل المساعد (MCP بـ OAuth) ويسحب كل 10 دقايق (csbotSync)، والكتابة من السيرفر بس. شوف functions/src/csbot*.js
    id: 'csbot', name: 'مساعد خدمة العملاء', icon: '💬', scope: 'brand', status: 'live',
    roles: ['viewer', 'agent', 'manager'], load: () => import('./csbot.js'),
    // فريق المبيعات وخدمة العملاء بيشوف القسم ويشتغل فيه بدوره هناك من غير دور منفصل
    inherit: { from: 'sales', map: { sales_agent: 'agent', service_agent: 'agent', agent: 'agent', manager: 'manager' } },
    config: [
      { id: 'botName', label: 'اسم المساعد اللي العملاء بيشوفوه' },
      { id: 'mcpUrl', label: 'لينك موصّل المساعد MCP (للربط المباشر، زي https://…/mcp)' },
      { id: 'dashboardUrl', label: 'لينك لوحة المساعد (صندوق المحادثات)' },
      { id: 'assignees', label: 'مين يستلم التصعيدات والمهتمين (إيميلات بفاصلة). فاضي = سيلز/خدمة العملاء في القسم ده أو المبيعات' },
    ],
  },
  {
    // داشبورد السوشيال (أرقام، منشورات، تعليقات، رسائل) من الحسابات المتربطة مباشرة (socialDash) + متابعة يومية بلينكات الصناديق.
    id: 'inbox', name: 'السوشيال', icon: '📱', scope: 'brand', status: 'live',
    roles: ['viewer', 'agent', 'manager'], load: () => import('./social/index.js'),
    config: [
      { id: 'postsPerWeek', label: 'المستهدف: كام منشور في الأسبوع لكل منصة (فاضي = 3)' },
      { id: 'snapUser', label: 'يوزر سناب (المتابعين من البروفايل العام)' },
      { id: 'tiktokUser', label: 'يوزر تيك توك (من البروفايل العام لحد ما يتربط)' },
      { id: 'instagramUser', label: 'يوزر إنستجرام (من البروفايل العام لحد ما يتربط)' },
      { id: 'metaUrl', label: 'لينك صندوق فيسبوك وإنستجرام (فاضي = ميتا بيزنس سويت)' },
      { id: 'tiktokMsgUrl', label: 'لينك رسائل تيك توك (فاضي = الافتراضي)' },
      { id: 'tiktokCommentsUrl', label: 'لينك كومنتات تيك توك (فاضي = الافتراضي)' },
      { id: 'youtubeUrl', label: 'لينك كومنتات يوتيوب (فاضي = يوتيوب ستوديو)' },
      { id: 'snapUrl', label: 'لينك رسائل سناب (فاضي = الافتراضي)' },
      { id: 'no_meta', type: 'bool', label: 'مفيش فيسبوك وإنستجرام للبراند ده' },
      { id: 'no_tiktok', type: 'bool', label: 'مفيش تيك توك للبراند ده' },
      { id: 'no_youtube', type: 'bool', label: 'مفيش يوتيوب للبراند ده' },
      { id: 'no_snap', type: 'bool', label: 'مفيش سناب للبراند ده' },
    ],
  },
  {
    id: 'fulfillment', name: 'تجهيز الطلبات', icon: '🧾', scope: 'brand', status: 'live',
    roles: ['viewer', 'fulfillment', 'manager'], load: () => import('./fulfillment.js'),
  },
  {
    // شاشة المجهز في المحل: التجميعات اللي اتبعتتله من «تجهيز الطلبات» بملفاتها، ويعلّم اللي جهز. من غير أسعار ولا إصدار.
    // كلها من السيرفر (دالة packing)، والحالة جوه مستند التجميعة.
    id: 'packing', name: 'تجهيز المحل', icon: '📥', scope: 'brand', status: 'live', requires: ['orders'],
    roles: ['viewer', 'packer', 'manager'], load: () => import('./packing.js'),
  },
  {
    // مستلم الطلبات في المصنع: اللي مجهز المحل بعته يتصنّع (طلب كامل أو منتجات منه بالعدد). من غير اسم العميل ولا أسعار. كله من دالة factory.
    id: 'factory', name: 'طلبات المصنع', icon: '🏭', scope: 'brand', status: 'live', requires: ['orders'],
    roles: ['viewer', 'receiver', 'manager'], load: () => import('./factory.js'),
  },
  {
    id: 'ads', ownerMain: true, name: 'الإعلانات', icon: '📊', scope: 'brand', status: 'live',
    roles: ['viewer', 'media_buyer', 'manager'], load: () => import('./ads/index.js'),
    config: [
      { id: 'sheetBackup', type: 'bool', label: 'نسخة احتياطية من الصرف في ملف الشهر (متابعة الإعلانات)' },
      { id: 'monthTarget', label: 'تارجت مبيعات الشهر — رقم واحد (80000) أو لكل شهر: 2026-12=80000|2027-01=95000 (الشهر اللي مش مكتوب بياخد اللي قبله)' },
      { id: 'targetRoas', label: 'تارجت العائد (المبيعات ÷ الصرف، زي 3.5)' },
      { id: 'budgets', label: 'ميزانية الشهر بالسيناريوهات: اسم=عائد:ميزانية بفاصلة | (زي: عادي=2:20000|أداء عالي=3:30000)' },
      { id: 'settleDays', label: 'أيام لحد ما المبيعات والصرف يثبتوا (الافتراضي 2): الأحدث منها «لسه مش نهائي» ومابيدخلش في العائد والميزانية' },
    ],
  },
  {
    // داش السيو: ملخص، أداء، فرص، المنتجات في جوجل، الذكاء الاصطناعي، شغل السيو (functions: seoSearch بأجزائها، seoConnect)
    id: 'seo', name: 'السيو والظهور في الذكاء الاصطناعي', icon: '🔎', scope: 'brand', status: 'live',
    roles: ['viewer', 'seo', 'manager'], taskTab: 'seo:work', load: () => import('./seo/index.js'),
    summary: 'صفحات المتجر ووصف المنتجات وكلماتها، والظهور في جوجل وChatGPT وجيميناي.',
    config: [{ id: 'gscSite', label: 'خاصية سيرش كونسول (زي sc-domain:example.com أو الدومين بس). الأسهل من إدارة البراند ← جوجل والمقالات' },
      { id: 'gaProperty', label: 'رقم خاصية جوجل أناليتكس GA4 (أرقام بس). الأسهل من إدارة البراند ← جوجل والمقالات' },
      { id: 'brandTerms', label: 'اسم البراند زي ما الناس بتكتبه في جوجل، بفاصلة (بيتفصل عن باقي الكلمات). فاضي = اسم البراند واسم الدومين' }],
  },
  {
    // قايمة الموردين لكل براند. managersOnly: للمالك ومدير النظام ومدير البراند بس (طلب اسلام 27-12)، مالهاش دور بيتوزّع،
    // ومن غير تفعيل: موجودة في كل براند وأي براند جديد. نفس القفل في firestore.rules (m/suppliers) و functions/src/roles.js
    id: 'suppliers', ownerMain: true, name: 'الموردين', icon: '🤝', scope: 'brand', status: 'live', managersOnly: true, always: true,
    roles: ['manager'], load: () => import('./suppliers/index.js'),
  },
  {
    // everyone: يظهر لأي حد في البراند (الدور اللي في القسم نفسه للمدير بس: «مدير القسم» يكتب الأرقام والقواعد)
    // hubPick: بياناته لكل براند، بس بيفتح من «صفحتي» (مستوى المنصة) باختيار البراند، مش من قايمة البراند
    id: 'star', ownerMain: true, name: 'الموظف المثالي', icon: '🏆', scope: 'brand', status: 'live', everyone: true, hubPick: true, always: true, central: true,
    roles: ['viewer', 'manager'], load: () => import('./star/index.js'),
  },
  {
    // المساعد الذكي (Claude): للقادة بس (المالك، مدير النظام، مدير البراند، مدير القسم). leaders: شوف isLeader
    id: 'assistant', name: 'المساعد الذكي', icon: '🤖', scope: 'workspace', status: 'live', leaders: true, hub: true,
    roles: ['viewer'], load: () => import('./assistant.js'),
  },
  {
    // مهامي: المهام اللي عليّا من كل البراندات (أول حاجة في «كل البراندات»). hub: بيفتح من «كل البراندات» مش جوه براند
    id: 'mytasks', ownerMain: true, name: 'صفحتي', icon: '👋', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./mytasks.js'),
  },
  {
    // التودو: قايمة كل واحد (المطلوب منه + الثابت بدوره + اللي كاتبه لنفسه). بند لوحده تحت «صفحتي» (طلب اسلام 2026-12-26). notOwner: المالك مراقب
    id: 'todo', notOwner: true, name: 'التودو', icon: '📝', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./todo.js'),
  },
  {
    // مهمة مباشرة: القائد ينزّل مهمة لحد من فريقه (في أي براند ليه صلاحية فيه) ويتابع مين خلّص
    id: 'tasks', name: 'مهمة مباشرة', icon: '✅', scope: 'workspace', status: 'live', leaders: true, hub: true,
    roles: ['viewer'], load: () => import('./tasks.js'),
  },
  {
    // متابعة الفريق: مهام الفريق المفتوحة مقسّمة بالشخص مع «⏰ فكّره». للقادة ولمتابع الفريق (brands[b].follower)
    // فريق البراند: مدير البراند يضيف أعضاء لبراندُه ويوزّع أدوار أقسامه (السيرفر brandTeam هو اللي بيحكم)
    id: 'brandteam', name: 'فريق البراند', icon: '👥', scope: 'brand', status: 'live', brandManager: true, always: true,
    roles: ['viewer'], load: () => import('./brandteam.js'),
  },
  {
    // إدارة البراند: لوحة مالك البراند (brands[b].brandOwner). يربط المتجر والحسابات، ويدير الفريق والأدوار، جوه البراند ده بس
    id: 'brandadmin', name: 'إدارة البراند', icon: '⚙️', scope: 'brand', status: 'live', brandOwner: true, always: true,
    roles: ['viewer'], load: () => import('./brandadmin.js'),
  },
  {
    // لوحة الأمين العام: مديرين البراندات وفرقهم وكل المهام في مكان واحد. لمدير النظام ولأي حد عليه brands[b].secretary (طلب اسلام 27-12)
    id: 'secretary', name: 'الأمين العام', icon: '🏛️', scope: 'workspace', status: 'live', secretary: true, hub: true,
    roles: ['viewer'], load: () => import('./secretary.js'),
  },
  {
    id: 'follow', name: 'متابعة الفريق', icon: '👁️', scope: 'workspace', status: 'live', followers: true, hub: true,
    roles: ['viewer'], load: () => import('./follow.js'),
  },
  {
    // تقرير الحسابات المجمّع لكل البراندات (بيظهر لأي حد ليه دور في «الحسابات» في براند واحد على الأقل)
    id: 'finance', ownerMain: true, name: 'الحسابات المجمّعة', icon: '💼', scope: 'workspace', status: 'live', anyRole: 'accounting', hub: true,
    roles: ['viewer'], load: () => import('./finance.js'),
  },
  {
    // الموردين المجمّعة: موردين كل البراندات في لوحة واحدة، للمالك ومدير النظام (طلب اسلام 27-12)
    id: 'suppliersHub', ownerMain: true, name: 'الموردين المجمّعة', icon: '🤝', scope: 'workspace', status: 'live', adminOnly: true, hub: true,
    roles: ['viewer'], load: () => import('./suppliers/index.js').then(m => ({ render: m.renderAll })),
  },
  {
    // تجهيز الطلبات من كل البراندات في شاشة واحدة، برّه البراندات (طلب اسلام 31-12). قسم التجهيز جوه البراند بطلبات البراند ده بس.
    // workIn: بيظهر للي القسم ده شغله (مش مشاهدة) في أكتر من براند
    id: 'fulfillmentHub', name: 'تجهيز الطلبات المجمّع', icon: '🧾', scope: 'workspace', status: 'live', workIn: 'fulfillment', hub: true,
    roles: ['viewer'], load: () => import('./fulfillment-hub.js'),
  },
  {
    // المنتجات المجمّعة: كل براند ومنصاته وحالة منتجات كل منصة، وبتفتح مساحة المنصة جوه البراند
    id: 'productsHub', name: 'المنتجات المجمّعة', icon: '🏷️', scope: 'workspace', status: 'live', anyRole: 'products', hub: true,
    roles: ['viewer'], load: () => import('./products-hub.js'),
  },
  {
    // الشات الداخلي: قنوات حسب الصلاحية + رسايل خاصة + جروبات. #/all/chat/<المحادثة> = المجمّع، و#/<براند>/chat = شات البراند ده بس (inBrand)
    id: 'chat', ownerMain: true, name: 'الشات', icon: '💬', scope: 'workspace', status: 'live', hub: true, inBrand: true,
    roles: ['viewer'], load: () => import('./chat.js'),
  },
  {
    // تجربة اتصال المكالمات: بتفتح بلينك بس لحد ما المكالمات تدخل الشات نفسه
    id: 'calls', name: 'تجربة المكالمات', icon: '📞', scope: 'workspace', status: 'live', hub: true, unlisted: true,
    roles: ['viewer'], load: () => import('./calls.js'),
  },
  {
    id: 'notifications', ownerMain: true, name: 'الإشعارات', icon: '🔔', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./notifications.js'),
  },
  {
    // ملاحظات على المنصة من أي حد (كلام، صوت، صور) لمدير النظام. زرار الإرسال 🛠️ جنب الجرس في كل الشاشات (core/support.js)
    id: 'support', ownerMain: true, name: 'الدعم الفني', icon: '🛠️', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./support.js'),
  },
  {
    id: 'me', name: 'حسابي', icon: '👤', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./me.js'),
  },
  {
    id: 'admin', name: 'الإدارة', icon: '⚙️', scope: 'workspace', status: 'live', hub: true, adminOnly: true,
    roles: ['admin'], load: () => import('./admin.js'),
  },
];

export const ROLE_LABELS = {
  viewer: 'مشاهد', manager: 'مدير القسم', fulfillment: 'تجهيز', accountant: 'محاسب',
  writer: 'كاتب', approver: 'معتمد', member: 'عضو فريق', agent: 'سيلز + خدمة عملاء', sales_agent: 'سيلز', service_agent: 'خدمة عملاء',
  media_buyer: 'ميديا باير', coordinator: 'منسق', seo: 'سيو', keeper: 'مسؤول المخزون', cashier: 'كاشير', packer: 'مجهز المحل', receiver: 'مستلم طلبات المصنع', buyer: 'مشتريات', admin: 'مدير النظام',
};

// nav     اسم وأيقونة القسم في القايمة لو غير اسمه في الصلاحيات
export const navOf = m => ({ name: m.nav?.name || m.name, icon: m.nav?.icon || m.icon });
export const moduleById = id => MODULES.find(m => m.id === id);
// اسم القسم في براند معيّن: لو البراند كاتب اسم خاص في إعدادات القسم (label) بيغلب
export const modLabel = (brand, mod) => String(brand?.modules?.[mod.id]?.label || '').trim() || mod.name;

// كل دور بيشوف إيه في كل قسم (بيظهر في «إدارة البراند ← الفريق» عشان اللي بيوزّع الأدوار مايتلخبطش).
// القاعدة: الموظف يشوف شغله وتخصصه بس، والإدارة (مدير القسم، مدير البراند، المالك، مدير النظام) تشوف القسم كله.
export const SECRETARY_HELP = 'الأمين العام: يتابع شغل كل فريق البراند ومدير البراند نفسه، ينزّل مهام للكل، يفكّرهم، ويعتمد الشغل أو يرجّعه للتعديل (والتنزيل والاعتماد ومهام المدير اختيارات تتقفل له من هنا). مابيفتحش بيانات قسم مالوش دور فيه، ولا الحسابات ولا الإدارة.';
export const BRAND_OWNER_HELP = 'مالك البراند: كل اللي عند مدير البراند، وفوقه شاشة «إدارة البراند» يربط منها المتجر والدفع والشحن والإعلانات والسوشيال بنفسه، يضيف موظفين، يعيّن مدير البراند، ويعمل أدوار جديدة. كله جوه البراند ده بس، ومايشوفش أي براند تاني ولا «الإدارة» ولا المرتبات.';
export const BRAND_MANAGER_HELP = 'مدير البراند: مدير في كل أقسام البراند ما عدا الحسابات، ويستخدم المساعد الذكي وينزّل مهام لفريق البراند، ويكتب أرقام وتقييم الموظف المثالي لفريق البراند (الموظف المثالي قسم مركزي مالوش دور بيتوزّع).';
export const ROLE_HELP = {
  orders: { viewer: 'متابعة: يشوف الطلبات وحالتها من غير ما يغيّر', fulfillment: 'تجهيز: يشوف الطلبات اللي هيجهزها', manager: 'كل الطلبات + تغيير الحالة' },
  accounting: { viewer: 'يشوف الأرباح والمصاريف قراية بس', accountant: 'يسجّل المصاريف والتكلفة', manager: 'كل الحسابات وإعداداتها' },
  daysales: { viewer: 'يشوف مبيعات كل يوم قراية بس', cashier: 'يكتب مبيعات اليوم للفرع والتطبيقات', manager: 'زي الكاشير + يضيف الفروع ويوقّفها' },
  products: { viewer: 'متابعة: المنتجات وصلت فين وواقفة عند مين (رحلة المنتج ← المتابعة)', writer: 'كاتب: المنتجات اللي مستنياه بس (مطلوب مني)', approver: 'معتمد: المنتجات اللي مستنية اعتماده بس (مطلوب مني)', manager: 'الكتالوج والرفع على المنصات والمقارنة والإعدادات والتكلفة' },
  stock: { viewer: 'يشوف المنتجات ومخزونها قراية بس', keeper: 'يعلّم «نفدت الكمية» ويزوّد ويقلّل المخزون على كل المنصات (من غير أسعار ولا تكلفة)', manager: 'زي مسؤول المخزون + سجل الحركات' },
  content: { viewer: 'متابعة: الشغل واقف فين في الاستوديو', member: 'شغله هو في الاستوديو حسب تخصصه', approver: 'يعتمد الأفكار والمحتوى', manager: 'الاستوديو كله + لوحة المتابعة' },
  influencers: { viewer: 'يشوف البلوجرز والتعاونات قراية بس', coordinator: 'يضيف ويتابع التعاونات', manager: 'كله + الدفع والاستيراد والباك أب' },
  series: { viewer: 'يشوف الشخصية وحلقاتها', writer: 'يكتب الحلقات', manager: 'يضيف سلاسل ويظبط الشخصية وإعداداتها' },
  sales: { viewer: 'متابعة: يشوف فريق المبيعات النهارده قراية بس', sales_agent: 'سيلز: شغله هو بس (عملاؤه والسلات والمتابعات)', service_agent: 'خدمة عملاء: شغله هو بس (الرضا والمشاكل)', agent: 'سيلز + خدمة عملاء: شغله هو بس', manager: 'الفريق كله والسلات والرضا وشغل كل موظف' },
  csbot: { viewer: 'يشوف اللوحة قراية بس', agent: 'التصعيدات (خدمة العملاء) أو المهتمين (السيلز) اللي عليه بس', manager: 'اللوحة وكل التصعيدات والمهتمين والكوبونات والتقارير' },
  inbox: { viewer: 'يشوف الأرقام والمنشورات والتعليقات والرسائل قراية بس', agent: 'يرد على التعليقات والرسائل ويعلّم إنه راجع كل منصة', manager: 'كله + متابعة آخر 7 أيام' },
  fulfillment: { viewer: 'متابعة: يشوف لوحة التجهيز قراية بس', fulfillment: 'تجهيز: يجهّز ويأكد التجميعات (من غير إصدار)', manager: 'الإصدار والملفات وأوامر Claude' },
  packing: { viewer: 'يشوف التجميعات المبعوتة قراية بس', packer: 'توصله التجميعات بملفاتها وإشعار، ويعلّم اللي جهز (من غير أسعار ولا إصدار)', manager: 'يشوف كل التجميعات المبعوتة' },
  factory: { viewer: 'يشوف طلبات المصنع قراية بس', receiver: 'توصله الطلبات من المحل بإشعار، يبدأ ويحدد ميعاد ويعلّم اللي خلص فيرجع للمحل، ويسجّل الخامات الناقصة (من غير أسعار ولا بيانات العميل)', manager: 'زي مستلم الطلبات، من غير إشعار بكل طلب' },
  ads: { viewer: 'يشوف داشبورد الإعلانات', media_buyer: 'ميديا باير: يسجّل الصرف + داشبورد حملاته', manager: 'كل الحسابات الإعلانية وإعداداتها' },
  seo: { viewer: 'يشوف تقارير السيو', seo: 'شغل السيو', manager: 'السيو كله' },
  star: { viewer: 'يشوف درجته هو', manager: 'يشوف ترتيب الفريق ويكتب تقييم المدير' },
};
