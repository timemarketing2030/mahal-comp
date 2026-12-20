// سجل الأقسام. قسم جديد = فولدر في src/modules + سطر هنا. مفيش حاجة تانية تتعدّل.
//
// id        المعرّف (بيظهر في اللينك: #/<brand>/<id>)
// scope     brand: جوه كل براند · workspace: على مستوى الشركة (زي الإدارة)
// hub       قسم workspace بيفتح دايمًا من «كل البراندات» (لأي حد ليه براند)
// hubPick   قسم براند بيفتح من مستوى المنصة باختيار البراند (زي الموظف المثالي)
// roles     الأدوار المتاحة في القسم، بالترتيب من الأقل للأعلى
// requires  خصائص لازم البراند ياخدها من موصّلاته عشان القسم يظهر (اختياري)
// parent    القسم بيظهر تاب جوه قسم تاني (مش في القايمة) بس صلاحياته وبياناته لوحدها
// status    live: مبني في المنصة · legacy: النظام القديم بيفتح جوه إطار (لينكه في brand.modules[id].legacyUrl، لكل براند لوحده) · planned: جاي
// load      بيجيب كود القسم وقت ما يتفتح بس
// config    إعدادات القسم لكل براند (بتظهر في إعدادات البراند لما القسم يتفعّل)

export const MODULES = [
  {
    id: 'home', name: 'الرئيسية', icon: '🏠', scope: 'brand', status: 'live', always: true,
    roles: ['viewer'], load: () => import('./home.js'),
  },
  {
    id: 'orders', name: 'الطلبات', icon: '📦', scope: 'brand', status: 'live',
    requires: ['orders'], roles: ['viewer', 'fulfillment', 'manager'], load: () => import('./orders.js'),
  },
  {
    id: 'accounting', name: 'الحسابات', icon: '💰', scope: 'brand', status: 'live',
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
    ],
  },
  {
    // الكتالوج الموحّد (شيت جوه المنصة) + الرفع على المنصات والمقارنة. legacyUrl لو موجود بيفتح رحلة المنتج القديمة كتاب جوه القسم.
    id: 'products', name: 'المنتجات', icon: '🏷️', scope: 'brand', status: 'live',
    roles: ['viewer', 'writer', 'approver', 'manager'], load: () => import('./products/index.js'),
  },
  {
    // تابات: «الاستوديو» (النظام الحالي جوه إطار، لينكه legacyUrl لكل براند) + أي قسم parent: 'content' (زي البلوجرز)
    id: 'content', name: 'استوديو المحتوى', icon: '🎬', scope: 'brand', status: 'live', sso: 'studio', hasLegacy: true,
    roles: ['viewer', 'member', 'approver', 'manager'], load: () => import('./content/index.js'),
  },
  {
    // تاب جوه استوديو المحتوى (parent)، بس صلاحياته وبياناته لوحدها: brands/<b>/m/influencers/…
    id: 'influencers', name: 'البلوجرز والمؤثرين', icon: '🤳', scope: 'brand', status: 'live', parent: 'content',
    roles: ['viewer', 'coordinator', 'manager'], load: () => import('./influencers/index.js'),
    config: [{ id: 'noAccounting', type: 'bool', label: 'ماتنزّلش تكلفة التعاونات المدفوعة في الحسابات (الافتراضي إنها بتنزل كمصروف تسويق)' }],
  },
  {
    // سلاسل الحلقات (شخصية ثابتة ومواعيد نشر): تاب جوه استوديو المحتوى، بياناته brands/<b>/m/series/…
    id: 'series', name: 'السلاسل', icon: '🎞️', scope: 'brand', status: 'live', parent: 'content',
    roles: ['viewer', 'writer', 'manager'], load: () => import('./series/index.js'),
  },
  {
    // شاشات المتابعة جوه المنصة من داتا تطبيق المبيعات، وشغل الموظف لسه من التطبيق (تاب جوه القسم، legacyUrl لكل براند)
    id: 'sales', name: 'المبيعات وخدمة العملاء', icon: '📞', scope: 'brand', status: 'live', sso: 'sales', hasLegacy: true,
    roles: ['viewer', 'sales_agent', 'service_agent', 'agent', 'manager'], load: () => import('./sales/index.js'),
  },
  {
    // مساعد الشات في المتجر (زي رفد): التصعيدات بتنزل مهام، الأسئلة اللي ماعرفش يرد عليها، الكوبونات، المهتمين، وتقرير أسبوعي.
    // السيرفر بيتربط بموصّل المساعد (MCP بـ OAuth) ويسحب كل 10 دقايق (csbotSync)، والكتابة من السيرفر بس. شوف functions/src/csbot*.js
    id: 'csbot', name: 'مساعد خدمة العملاء', icon: '💬', scope: 'brand', status: 'live',
    roles: ['viewer', 'agent', 'manager'], load: () => import('./csbot.js'),
    // فريق المبيعات وخدمة العملاء بيشوف القسم ويشتغل فيه بدوره هناك من غير دور منفصل
    inherit: { from: 'sales', map: { viewer: 'viewer', sales_agent: 'agent', service_agent: 'agent', agent: 'agent', manager: 'manager' } },
    config: [
      { id: 'botName', label: 'اسم المساعد اللي العملاء بيشوفوه' },
      { id: 'mcpUrl', label: 'لينك موصّل المساعد MCP (للربط المباشر، زي https://…/mcp)' },
      { id: 'dashboardUrl', label: 'لينك لوحة المساعد (صندوق المحادثات)' },
      { id: 'assignees', label: 'مين يستلم التصعيدات والمهتمين (إيميلات بفاصلة). فاضي = سيلز/خدمة العملاء في القسم ده أو المبيعات' },
    ],
  },
  {
    id: 'fulfillment', name: 'تجهيز الطلبات', icon: '🧾', scope: 'brand', status: 'live',
    roles: ['viewer', 'fulfillment', 'manager'], load: () => import('./fulfillment.js'),
  },
  {
    id: 'ads', name: 'الإعلانات', icon: '📊', scope: 'brand', status: 'live',
    roles: ['viewer', 'media_buyer', 'manager'], load: () => import('./ads/index.js'),
    config: [{ id: 'sheetBackup', type: 'bool', label: 'نسخة احتياطية من الصرف في ملف الشهر (متابعة الإعلانات)' }],
  },
  {
    id: 'seo', name: 'السيو والظهور في الذكاء الاصطناعي', icon: '🔎', scope: 'brand', status: 'planned',
    roles: ['viewer', 'seo', 'manager'],
    summary: 'صفحات المتجر ووصف المنتجات وكلماتها، والظهور في جوجل وChatGPT وجيميناي.',
  },
  {
    id: 'suppliers', name: 'الموردين والمشتريات', icon: '🤝', scope: 'brand', status: 'planned',
    roles: ['viewer', 'buyer', 'manager'],
    summary: 'الموردين، طلبات الشراء، الزيارات الميدانية، وحد إعادة الطلب.',
  },
  {
    // everyone: يظهر لأي حد في البراند (الدور اللي في القسم نفسه للمدير بس: «مدير القسم» يكتب الأرقام والقواعد)
    // hubPick: بياناته لكل براند، بس بيفتح من «صفحتي» (مستوى المنصة) باختيار البراند، مش من قايمة البراند
    id: 'star', name: 'الموظف المثالي', icon: '🏆', scope: 'brand', status: 'live', everyone: true, hubPick: true,
    roles: ['viewer', 'manager'], load: () => import('./star/index.js'),
  },
  {
    // المساعد الذكي (Claude): للقادة بس (المالك، مدير النظام، مدير البراند، مدير القسم). leaders: شوف isLeader
    id: 'assistant', name: 'المساعد الذكي', icon: '🤖', scope: 'workspace', status: 'live', leaders: true, hub: true,
    roles: ['viewer'], load: () => import('./assistant.js'),
  },
  {
    // مهامي: المهام اللي عليّا من كل البراندات (أول حاجة في «كل البراندات»). hub: بيفتح من «كل البراندات» مش جوه براند
    id: 'mytasks', name: 'صفحتي', icon: '👋', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./mytasks.js'),
  },
  {
    // مهمة مباشرة: القائد ينزّل مهمة لحد من فريقه (في أي براند ليه صلاحية فيه) ويتابع مين خلّص
    id: 'tasks', name: 'مهمة مباشرة', icon: '✅', scope: 'workspace', status: 'live', leaders: true, hub: true,
    roles: ['viewer'], load: () => import('./tasks.js'),
  },
  {
    // تقرير الحسابات المجمّع لكل البراندات (بيظهر لأي حد ليه دور في «الحسابات» في براند واحد على الأقل)
    id: 'finance', name: 'الحسابات المجمّعة', icon: '💼', scope: 'workspace', status: 'live', anyRole: 'accounting', hub: true,
    roles: ['viewer'], load: () => import('./finance.js'),
  },
  {
    // الشات الداخلي: قنوات حسب الصلاحية (كل الفريق، البراند، القسم) + رسايل خاصة + جروبات. اللينك #/all/chat/<المحادثة>
    id: 'chat', name: 'الشات', icon: '💬', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./chat.js'),
  },
  {
    id: 'notifications', name: 'الإشعارات', icon: '🔔', scope: 'workspace', status: 'live', hub: true,
    roles: ['viewer'], load: () => import('./notifications.js'),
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
  media_buyer: 'ميديا باير', coordinator: 'منسق', seo: 'سيو', buyer: 'مشتريات', admin: 'مدير النظام',
};

export const moduleById = id => MODULES.find(m => m.id === id);
