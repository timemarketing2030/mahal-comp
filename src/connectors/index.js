// كتالوج الموصّلات: كل خدمة برة المنصة بنتكلم معاها.
// الموصّل بيتكتب مرة واحدة، وأي براند يفعّله من ملفه.
// التنفيذ الفعلي (السحب والتنبيهات والأفعال) على السيرفر في functions/src/connectors.
//
// kind:          sales | ads | payment | shipping | messaging | publishing
// capabilities:  الخصائص اللي الموصّل ممكن يديها. البراند بياخد منها اللي متاح فعلاً
//                في حسابه (discovered على السيرفر وقت الربط ومتخزنة في brand.channels[].capabilities).
// auth:          نوع الربط اللي بيطلبه من البراند.

export const CONNECTORS = {
  // ─── منصات البيع ───
  salla: {
    kind: 'sales', name: 'سلة', icon: '🟢', auth: 'oauth',
    capabilities: ['orders', 'products', 'inventory', 'customers', 'abandoned_carts',
      'shipping_labels', 'invoices', 'order_status_update', 'webhooks'],
  },
  woocommerce: {
    kind: 'sales', name: 'ووكومرس', icon: '🟣', auth: 'api_key',
    // ووكومرس كل متجر بإضافاته، فالقدرات بتتكشف من system_status لكل متجر
    capabilities: ['orders', 'products', 'inventory', 'customers', 'refunds',
      'order_status_update', 'webhooks', 'order_attribution', 'custom_meta'],
    discover: true,
  },
  amazon: {
    kind: 'sales', name: 'أمازون', icon: '🟠', auth: 'oauth',
    capabilities: ['orders', 'products', 'inventory', 'invoices', 'fees', 'fba'],
    // صفحة الطلب في لوحة المنصة: منها بيانات المستلم بتتنقل للوحة الإصدار بضغطة (src/modules/order-fill.js)
    orderPage: { origins: ['https://sellercentral.amazon.sa', 'https://sellercentral.amazon.ae', 'https://sellercentral.amazon.eg'], number: '\\d{3}-\\d{7}-\\d{7}',
      address: '[data-test-id="shipping-section-buyer-address"]', name: '[data-test-id="shipping-section-recipient-name"]', phone: '[data-test-id="shipping-section-phone"]' },
  },
  noon: {
    kind: 'sales', name: 'نون', icon: '🟡', auth: 'api_key',
    capabilities: ['orders', 'products', 'inventory', 'fees'],
  },
  trendyol: {
    kind: 'sales', name: 'ترينديول', icon: '🔶', auth: 'api_key',
    capabilities: ['orders', 'products', 'inventory', 'fees', 'shipping_labels'],
  },
  zid: {
    kind: 'sales', name: 'زد', icon: '🔷', auth: 'oauth',
    capabilities: ['orders', 'products', 'inventory', 'customers', 'webhooks'],
  },
  shopify: {
    kind: 'sales', name: 'شوبيفاي', icon: '🛍️', auth: 'oauth',
    capabilities: ['orders', 'products', 'inventory', 'customers', 'webhooks'],
  },
  tiktok_shop: {
    kind: 'sales', name: 'تيك توك شوب', icon: '🎵', auth: 'oauth',
    capabilities: ['orders', 'fees', 'costs', 'tracking'],
  },
  // أي موقع مش على منصة جاهزة: الموقع هو اللي بيبعت الطلبات للمنصة بعنوان ومفتاح لكل براند
  custom_site: {
    kind: 'sales', name: 'موقع برمجة خاصة', icon: '🌐', auth: 'webhook', capabilities: ['orders', 'webhooks', 'order_attribution'],
  },
  // تطبيقات التوصيل: كل تطبيق بيدّي بيانات الربط للمطعم بموافقته. wait = المطلوب من التطبيق قبل ما الربط يتبني،
  // وfor = القسم اللي لازم يبقى شغال عشان التطبيق يتعرض على مالك البراند. لحد الربط مبيعاتها بتتكتب في «يومية المبيعات».
  jahez: {
    kind: 'sales', name: 'جاهز', icon: '🔴', auth: 'api_key', for: 'daysales', capabilities: ['orders'],
    wait: 'اطلب من جاهز تفعيل الربط ودليله. بيانات المطعم (Restaurant ID وSecret) من بوابة جاهز: الفروع، وبعدها Partner Credentials.',
  },
  hungerstation: {
    kind: 'sales', name: 'هنقرستيشن', icon: '🟨', auth: 'api_key', for: 'daysales', capabilities: ['orders'],
  },
  ninja: {
    kind: 'sales', name: 'نينجا', icon: '🥷', auth: 'api_key', for: 'daysales', capabilities: ['orders'],
    wait: 'نينجا مش ناشرة دليل ربط. اسأل مندوبك لو يقدروا يبعتوا الطلبات لنظام خارجي، واطلب الدليل.',
  },
  chefz: {
    kind: 'sales', name: 'ذا شيفز', icon: '👨‍🍳', auth: 'api_key', for: 'daysales', capabilities: ['orders'],
    wait: 'ذا شيفز مش ناشرة دليل ربط. اطلب من دعم المطاعم عندهم يبعتوا الطلبات للمنصة، واطلب الدليل ورقم المطعم عندهم.',
  },

  // ─── الإعلانات ───
  meta_ads: { kind: 'ads', name: 'ميتا', icon: '📘', auth: 'oauth', capabilities: ['spend', 'campaigns', 'conversions'] },
  google_ads: { kind: 'ads', name: 'جوجل', icon: '🔍', auth: 'oauth', capabilities: ['spend', 'campaigns', 'conversions'] },
  tiktok_ads: { kind: 'ads', name: 'تيك توك', icon: '🎬', auth: 'oauth', capabilities: ['spend', 'campaigns'] },
  snap_ads: { kind: 'ads', name: 'سناب', icon: '👻', auth: 'oauth', capabilities: ['spend', 'campaigns'] },
  // قديم: الصرف كان بيتقرا من شيت الإعلانات. الإدخال اليدوي بقى من قسم الإعلانات نفسه، فمخفي من الاختيار.
  ads_sheet: { kind: 'ads', name: 'شيت صرف يدوي (قديم)', icon: '📄', auth: 'url', capabilities: ['spend'], hidden: true },

  // ─── الدفع ───
  moyasar: { kind: 'payment', name: 'ميسر', icon: '💳', auth: 'api_key', capabilities: ['payments', 'fees', 'refunds', 'settlements'] },
  // تابي مابتدّيش عمولتها ولا تسوياتها في الـ API (من لوحة التاجر بس)، فالعمولة من رقم العقد
  tabby: { kind: 'payment', name: 'تابي', icon: '🟩', auth: 'api_key', capabilities: ['payments', 'refunds'] },
  tamara: { kind: 'payment', name: 'تمارا', icon: '🟪', auth: 'api_key', capabilities: ['payments', 'fees', 'settlements'] },

  // ─── الشحن ───
  oto: { kind: 'shipping', name: 'OTO', icon: '🚚', auth: 'api_key', capabilities: ['tracking', 'costs'] },
  // Fastlo مالهاش API مفتوح للتجار: الشحنات اللي بتطلع عن طريق OTO بتيجي بتكلفتها من ربط OTO
  fastlo: { kind: 'shipping', name: 'Fastlo', icon: '📦', auth: 'via', capabilities: ['tracking', 'costs'] },
  aramex: { kind: 'shipping', name: 'أرامكس', icon: '🚛', auth: 'api_key', capabilities: ['labels', 'tracking', 'costs'] },
  logestechs: { kind: 'shipping', name: 'سحاب (Logestechs)', icon: '☁️', auth: 'api_key', capabilities: ['labels'] },
  national_address: { kind: 'shipping', name: 'العنوان الوطني (سبل)', icon: '📍', auth: 'api_key', capabilities: [] },
  smsa: { kind: 'shipping', name: 'سمسا', icon: '🚐', auth: 'api_key', capabilities: ['labels', 'tracking', 'costs'] },

  // ─── التواصل والنشر ───
  whatsapp: { kind: 'messaging', name: 'واتساب', icon: '💬', auth: 'api_key', capabilities: ['send', 'receive', 'otp'] },
  telegram: { kind: 'messaging', name: 'تليجرام', icon: '✈️', auth: 'api_key', capabilities: ['send'] },
  oneup: { kind: 'publishing', name: 'OneUp', icon: '🗓️', auth: 'api_key', capabilities: ['schedule', 'analytics'] },
};

export const CONNECTOR_KINDS = {
  sales: 'منصات البيع',
  ads: 'الإعلانات',
  payment: 'الدفع',
  shipping: 'الشحن',
  messaging: 'التواصل',
  publishing: 'النشر',
};

export const CAPABILITY_LABELS = {
  orders: 'الطلبات', products: 'المنتجات', inventory: 'المخزون', customers: 'العملاء',
  abandoned_carts: 'السلات المتروكة', shipping_labels: 'البوليصات', invoices: 'الفواتير',
  order_status_update: 'تحديث حالة الطلب', webhooks: 'تنبيهات فورية', refunds: 'المرتجعات',
  order_attribution: 'مصدر الطلب', custom_meta: 'حقول خاصة', fees: 'العمولات', fba: 'شحن أمازون',
  spend: 'الصرف', campaigns: 'الحملات', conversions: 'التحويلات', payments: 'المدفوعات',
  settlements: 'التسويات', rates: 'أسعار الشحن', labels: 'البوليصات', tracking: 'التتبع',
  costs: 'تكلفة الشحن', send: 'إرسال', receive: 'استقبال', otp: 'كود تحقق',
  schedule: 'جدولة', analytics: 'تحليلات',
};

// البراند بيستفيد من خاصية لو أي موصّل متفعّل عنده بيديها
export function brandHas(brand, capability) {
  return (brand.channels || []).some(ch =>
    ch.status !== 'off' && (ch.capabilities || CONNECTORS[ch.type]?.capabilities || []).includes(capability));
}

// بيانات الربط بالـ API لكل منصة (اللي الربط بتاعها جاهز على السيرفر). المفاتيح بتتبعت للسيرفر مرة واحدة وبتتحفظ هناك بس.
export const CONNECT_FIELDS = {
  custom_site: {
    help: 'لأي موقع معمول برمجة خاصة، مش سلة ولا ووكومرس. اكتب لينك الموقع ودوس «جرّب واربط»، وهيطلعلك مفتاح ودليل جاهز للمبرمج. الموقع بعدها يبعت كل طلب للمنصة لحظة ما يتعمل.',
    fields: [{ id: 'url', label: 'لينك الموقع', placeholder: 'example.com', required: true }],
  },
  hungerstation: {
    help: 'اكتب رقم الفرع في هنقرستيشن: بيظهر بين قوسين جنب اسم الفرع فوق في لوحة الشركاء. لو عندك أكتر من فرع، حط بينهم فاصلة.',
    fields: [{ id: 'vendors', label: 'رقم الفرع', placeholder: '12345', required: true }],
  },
  woocommerce: {
    help: 'من لوحة ووردبريس: WooCommerce ← Settings ← Advanced ← REST API ← Add key. اختار مستخدم أدمن وصلاحية Read/Write.',
    fields: [
      { id: 'url', label: 'لينك المتجر', placeholder: 'https://example.com' },
      { id: 'consumerKey', label: 'Consumer key', placeholder: 'ck_...' },
      { id: 'consumerSecret', label: 'Consumer secret', placeholder: 'cs_...', secret: true },
    ],
  },
  salla: {
    help: 'الأسهل: في بوابة شركاء سلة اعمل تطبيق خاص، وفي إعداداته خلّي Webhook URL هو: https://europe-west1-ajdad-products.cloudfunctions.net/hooks/salla/{brand} واختار Easy Mode، وبعدين ثبّته على متجرك. سلة هتبعت التوكن للسيرفر لوحدها والحالة هتبقى «متوصلة». وبعدها سجّل سر التنبيهات وبيانات التطبيق في «وصلة تجهيز الطلبات» تحت، عشان الطلبات توصل فورًا والمفتاح يتجدد لوحده. أو حط التوكن هنا لو معاك.',
    fields: [{ id: 'accessToken', label: 'Access token', placeholder: 'ory_at_...', secret: true }],
    shared: { label: 'استخدم مفتاح تطبيق لوحة الطلبات المتثبّت', note: 'لو المتجر متثبّت عليه تطبيق لوحة طلبات خاص بالبراند، السيرفر بياخد نفس مفتاحه المحفوظ (وبيتجدد لوحده) من غير ما نغيّر حاجة في سلة.' },
  },
  trendyol: {
    help: 'من لوحة بائع ترينديول (بحساب صاحب الحساب الرئيسي): Account Details ← Integration Details. هتلاقي Seller ID و API Key و API Secret. لو الصفحة مش ظاهرة عندك (بائعين الخليج أحيانًا)، اطلبهم من دعم ترينديول. ترينديول مابتدّيش ربط بضغطة، فدول بيتلزقوا مرة واحدة.',
    fields: [
      { id: 'sellerId', label: 'Seller ID', placeholder: '123456' },
      { id: 'apiKey', label: 'API Key', placeholder: '' },
      { id: 'apiSecret', label: 'API Secret', placeholder: '', secret: true },
      { id: 'storeFront', label: 'السوق (SA / AE / KW)', placeholder: 'SA' },
    ],
  },
  noon: {
    help: 'من noon partners: User & Access (أو Access) ← API Users ← Add Service Account، اختار دور Project Viewer (كفاية للقراءة) ← Add، هينزل ملف المفاتيح (JSON) مرة واحدة بس؛ الزق محتواه كله هنا. لو نون هي اللي بتشحن (FBN) سيب كود المستودع فاضي، والطلبات هتيجي من تقرير الطلبات كل ربع ساعة. كود مستودع FBPI بس لو انت اللي بتشحن.',
    fields: [
      { id: 'keyJson', label: 'محتوى ملف المفاتيح (JSON)', placeholder: '{"key_id": …}', secret: true },
      { id: 'warehouseCode', label: 'كود مستودع FBPI (فاضي لو FBN)', placeholder: '' },
    ],
  },
  amazon: {
    help: 'من Solution Provider Portal (بحساب البائع اللي عليه التطبيق): Develop Apps ← تطبيق «Mahal Comp» ← عمود LWA credentials ← View، وانسخ Client identifier و Client secret. وبعدين من السهم جنب Edit App ← Authorize ← Authorize app، وانسخ الـ Refresh token. الزق التلاتة هنا مرة واحدة (أمازون مابتدّيش ربط بضغطة للتطبيقات الخاصة).',
    fields: [
      { id: 'clientId', label: 'Client identifier', placeholder: 'amzn1.application-oa2-client.…' },
      { id: 'clientSecret', label: 'Client secret', placeholder: 'amzn1.oa2-cs.v1.…', secret: true },
      { id: 'refreshToken', label: 'Refresh token', placeholder: 'Atzr|…', secret: true },
      { id: 'country', label: 'السوق (SA / AE / EG)', placeholder: 'SA' },
    ],
  },
  moyasar: {
    help: 'من لوحة ميسر (dashboard.moyasar.com) بحساب صاحب الحساب: Settings ← API Keys، وانسخ Secret key اللي بيبدأ بـ sk_live_ (مش المفتاح العام pk_). المفتاح ده بيقرا المدفوعات وعمولة كل عملية والتسويات.',
    fields: [{ id: 'secretKey', label: 'Secret key', placeholder: 'sk_live_...', secret: true }],
  },
  tabby: {
    help: 'من لوحة تابي للتاجر (merchant.tabby.ai): Settings ← API keys، وانسخ Secret key اللي بيبدأ بـ sk_ (مش pk_). لو مش ظاهر، اطلبه من مدير حسابك في تابي. ملحوظة: تابي مابتدّيش عمولتها في الـ API، فالعمولة بتتحسب من رقم العقد في الحسابات ← الدفع والشحن.',
    fields: [{ id: 'secretKey', label: 'Secret key', placeholder: 'sk_...', secret: true }],
  },
  oto: {
    help: 'من لوحة OTO (app.tryoto.com): Settings ← API Integrations ← Connect، وانسخ الـ Refresh token. ده بيجيب كل شحنة بشركة الشحن وتكلفتها الفعلية (بعد الوزن).',
    fields: [{ id: 'refreshToken', label: 'Refresh token', placeholder: '', secret: true }],
  },
  national_address: {
    help: 'عشان المنصة تحدد نقطة العنوان على الخريطة لوحدها وقت الإصدار. سجّل في api.address.gov.sa، اشترك في خدمة العنوان الوطني، وانسخ المفتاح من «Your Subscriptions» في صفحة حسابك.',
    fields: [{ id: 'apiKey', label: 'مفتاح الـ API', placeholder: '', secret: true, required: true }],
  },
  aramex: {
    help: 'عقد أرامكس المباشر: اطلب من مدير حسابك في أرامكس «بيانات Shipping API»: إيميل وباسورد حسابك على aramex.com، رقم الحساب (Account Number)، الـ PIN، وكود الفرع (Account Entity زي RUH أو JED). بعد الربط زرار «🚚 أرامكس» بيظهر في تجهيز طلبات المنصات.',
    fields: [
      { id: 'username', label: 'إيميل حسابك على aramex.com', placeholder: '', required: true },
      { id: 'password', label: 'باسورد حسابك على aramex.com', placeholder: '', secret: true, required: true },
      { id: 'accountNumber', label: 'رقم الحساب (Account Number)', placeholder: '', required: true },
      { id: 'accountPin', label: 'الـ PIN', placeholder: '', secret: true, required: true },
      { id: 'accountEntity', label: 'كود الفرع (Account Entity)', placeholder: 'اكتبه بإيدك، زي RUH أو JED', required: true },
      { id: 'accountCountryCode', label: 'الدولة (اختياري)', placeholder: 'فاضي = SA' },
      { id: 'domType', label: 'نوع الشحن المحلي (اختياري)', placeholder: 'فاضي = CDS', reject: { DOM: 'ده اسم المجموعة مش النوع؛ اكتب CDS أو سيبها فاضية' } },
      { id: 'intlType', label: 'نوع الشحن الدولي (اختياري)', placeholder: 'فاضي = EPX', reject: { EXP: 'ده اسم المجموعة مش النوع؛ اكتب EPX أو سيبها فاضية' } },
      { id: 'reportId', label: 'Report ID للبوليصة (اختياري)', placeholder: 'فاضي = 9729' },
    ],
  },
  logestechs: {
    help: 'لسحاب وأي شركة شحن شغالة على نظام Logestechs. من لوحة الشركة (سحاب: sahab.logestechs.com) هات مفتاح الربط بمتجر ووكومرس. بعد الربط: تجهيز الطلبات، تاب المنصة، «⚙️ قواعد إصدار»، واختار إن البوليصة تطلع من هنا بحساب سحاب.',
    fields: [{ id: 'apiKey', label: 'مفتاح ووكومرس', placeholder: 'psk_woocommerce_...', secret: true, required: true }],
  },
  fastlo: {
    help: 'Fastlo مالهاش API مفتوح للتجار. لو بتشحن معاهم عن طريق OTO، اربط OTO الأول ودوس «جرّب واربط» هنا: تكلفة شحنات Fastlo هتيجي من OTO لوحدها من غير مفاتيح.',
    fields: [],
  },
  tiktok_shop: {
    help: 'ربط بضغطة: صاحب المتجر بيوافق من صفحة تيك توك شوب نفسها. تيك توك شوب لسه مافتحش للبائعين المحليين في السعودية (متوقع أول 2027)، فالربط ده للمتجر لما يتفتح أو لمتجر في سوق تاني.',
    fields: [],
  },
};
