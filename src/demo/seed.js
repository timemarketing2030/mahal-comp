// بيانات تجريبية للوضع التجريبي بس. مفيهاش أي بيانات عملاء حقيقية.
const day = n => new Date(Date.now() - n * 864e5).toISOString();

export const SEED = {
  workspace: { id: 'mahal', name: 'Mahal Comp' },

  brands: [
    {
      id: 'ajdad', name: 'أرض الأجداد', tagline: 'عطور وعود وبخور',
      identity: { primary: '#7a4b1e', accent: '#c9a227', logo: '🏺' },
      currency: 'SAR',
      channels: [
        { type: 'salla', label: 'ajdad2030.com', status: 'on' },
        { type: 'amazon', label: 'أمازون السعودية', status: 'on' }, { type: 'noon', label: 'نون', status: 'on' }, { type: 'aramex', label: 'أرامكس', status: 'on' },
        { type: 'google_ads', label: 'حساب جوجل', status: 'on' },
      ],
      modules: {
        orders: { enabled: true },
        products: { enabled: true }, stock: { enabled: true }, packing: { enabled: true }, factory: { enabled: true },
        content: { enabled: true, legacyUrl: 'https://timemarketing2030.github.io/ajdad-content/' },
        influencers: { enabled: true, home: true }, series: { enabled: true, label: 'أصيل' },
        sales: { enabled: true, legacyUrl: 'https://timemarketing2030.github.io/ajdad-sales/' },
        fulfillment: { enabled: true, legacyUrl: 'https://timemarketing2030.github.io/ajdad-orders/' },
        ads: { enabled: true },
        accounting: { enabled: true }, seo: { enabled: true }, star: { enabled: true }, inbox: { enabled: true },
      },
      extensions: ['ajdad.pricing', 'ajdad.whitening'],
      // قواعد الشغل (قرارات المالك 2026-12-20). الشرح والاختيارات التانية في src/core/rules.js
      rules: {
        issueWho: 'manager', issueDays: 'any', bank: 'hold', cod: 'hold', fraud: 'hold', international: 'hold', gift: 'issue', afterStatus: 'keep',
        convertMatch: 'لوجست|أرامكس|ارامكس|فاستلو|fastlo|aramex', convertToId: '2135451995', convertToName: 'سحاب', convertPrice: 'same',
        internationalMatch: 'دولي|international', shippingNote: 'أرامكس المحلي مؤقت لحد ما عقد أرامكس يتفعّل، وبعدها يرجع يتصدر أرامكس والدولي يتصدر عليه.',
        mirrorPrice: 'one', mirrorStatusId: '338109418',
        couponWho: 'agent', couponMax: 10, couponPerDay: 0,
        uploadVisible: 'visible', campaignApprovers: ['admin', 'projectManager', 'ads'],
        profitShip: '25', profitPayPct: '4', profitMktPct: '20',
      },
    },
    {
      id: 'broaq', name: 'بروق', tagline: 'العطور والعود والبخور',
      identity: { primary: '#1f3b4d', accent: '#d4a64a', logo: '🌙' },
      currency: 'SAR',
      channels: [
        {
          type: 'woocommerce', label: 'broaq.com', status: 'on',
          // القدرات اللي اتكشفت من المتجر نفسه وقت الربط
          capabilities: ['orders', 'products', 'inventory', 'customers', 'refunds',
            'order_status_update', 'webhooks', 'order_attribution', 'custom_meta'],
        },
        { type: 'tiktok_shop', label: 'تيك توك شوب', status: 'on' },
        { type: 'moyasar', label: 'ميسر', status: 'on' },
        { type: 'tabby', label: 'تابي', status: 'on' },
        { type: 'oto', label: 'OTO', status: 'on' },
        { type: 'fastlo', label: 'Fastlo', status: 'on' }, { type: 'logestechs', label: 'سحاب', status: 'on' },
      ],
      modules: {
        influencers: { enabled: true }, orders: { enabled: true }, accounting: { enabled: true }, seo: { enabled: true }, fulfillment: { enabled: true } },
      rules: { channels: { woocommerce: { cod: 'review', shipBy: 'logestechs' } } },
      extensions: [],
    },
  ],

  members: [
    { email: 'owner@demo', name: 'أبو فهد', isOwner: true },
    { email: 'admin@demo', name: 'إسلام', isAdmin: true },
    { email: 'rehab@demo', name: 'رحاب', brands: { ajdad: { modules: { sales: 'agent', content: 'member', orders: 'viewer', products: 'writer', inbox: 'agent' } } } },
    { email: 'packer@demo', name: 'المجهز', brands: { ajdad: { modules: { orders: 'fulfillment', fulfillment: 'fulfillment' } }, broaq: { modules: { orders: 'fulfillment', fulfillment: 'fulfillment' } } } },
    { email: 'manager@demo', name: 'مدير البراند', brands: { ajdad: { manager: true, focus: ['products', 'content'], modules: {} } } },
    { email: 'abdullah@demo', name: 'عبد الله', brands: { ajdad: { modules: { ads: 'media_buyer' } } } },
    { email: 'stock@demo', name: 'مسؤول المخزون', brands: { ajdad: { modules: { stock: 'keeper', packing: 'packer' } } } },
    { email: 'factory@demo', name: 'مستلم المصنع', brands: { ajdad: { modules: { factory: 'receiver' } } } },
    { email: 'bmgr@demo', name: 'مدير براند', brands: { ajdad: { manager: true, modules: {} } } },
    { email: 'bowner@demo', name: 'مالك البراند', outside: true, brands: { ajdad: { brandOwner: true, manager: true, modules: {} } } },
    { email: 'secretary@demo', name: 'الأمين العام', brands: { ajdad: { secretary: true, modules: { products: 'viewer' } } } },
    { email: 'follow@demo', name: 'المتابع', brands: { ajdad: { follower: true, modules: { sales: 'agent', products: 'viewer', content: 'viewer', orders: 'viewer' } } } },
    { email: 'mona@demo', name: 'منى', brands: { ajdad: { modules: { influencers: 'manager' } }, broaq: { modules: { influencers: 'manager' } } } },
  ],

  // طلبات موحّدة: نفس الشكل مهما كانت المنصة (شوف functions/src/normalize)
  orders: [
    { id: 'salla_1001', brandId: 'ajdad', channel: 'salla', number: '1001', status: 'new', total: 840, currency: 'SAR', items: [{ opts: [{ name: 'محتوى البوكس', values: ['عود تجريبي', 'دهن تجريبي'] }], sku: 'Dhn_009', name: 'دهن عود هندي معتّق تجربة اسم طويل شوية عشان يبان على الموبايل', qty: 1, productRef: '9004' }, { sku: 'Atr_001', name: 'عطر شيرو', qty: 3, productRef: '9005' }, { sku: 'Oud_001', name: 'عود مروكي فاخر', qty: 1, productRef: '9001' }, { sku: 'Mkh_001', name: 'مبخرة نحاس', qty: 1, productRef: '9003' }], customer: { name: 'عميل تجريبي 1', city: 'الرياض' }, createdAt: day(0), payment: { provider: 'salla', method: 'mada' }, coupons: ['LULU10'] },
    { id: 'salla_1000', brandId: 'ajdad', channel: 'salla', number: '1000', status: 'preparing', total: 315, currency: 'SAR', items: [{ sku: 'Atr_001', name: 'عطر شيرو', qty: 2, productRef: '9005' }], customer: { name: 'عميل تجريبي 2', city: 'جدة' }, createdAt: day(1), coupons: ['LULU10'] },
    ...[['402-5550001-0000001', 'جدة', 143, 'منتج تجريبي أمازون باسم طويل عشان نشوف السطر', 1, false, 5], ['402-5550002-0000002', 'الرياض', 286, 'منتج تجريبي أ', 2, true, 30]].map(([number, city, total, name, qty, cod, hrs]) => ({ id: 'amazon_' + number, brandId: 'ajdad', channel: 'amazon', number, status: 'new', total, currency: 'SAR', items: [{ sku: 'DEMO', name, qty, total, ...(qty === 2 ? { our: 'منتج تجريبي باسمه الأصلي في المحل · Demo_029', ourImg: 'assets/icon-192.png' } : { nameOrig: 'Demo Product With A Long English Marketplace Title (Quarter Kilo)' }) }], customer: { name: '', city, country: 'SA' }, payment: { method: cod ? 'COD' : 'Other' }, checks: { cod }, ext: { amazon: { fulfillment: 'MFN' } }, shipDue: new Date(Date.now() + (cod ? 3 : 30) * 36e5).toISOString(), createdAt: new Date(Date.now() - hrs * 36e5).toISOString() })),
    { id: 'noon_1', brandId: 'ajdad', channel: 'noon', number: 'NSAD0001', status: 'new', total: 120, currency: 'SAR', items: [{ sku: 'DEMO', name: 'منتج تجريبي ب', qty: 1, total: 120 }], customer: { name: '', city: 'الدمام', country: 'SA' }, payment: {}, checks: {}, ext: { noon: { fulfillment: 'FBP' } }, createdAt: new Date(Date.now() - 2 * 36e5).toISOString() },
    { id: 'amazon_402', brandId: 'ajdad', channel: 'amazon', number: '402-77', status: 'shipped', total: 260, currency: 'SAR', items: [{ sku: 'Dhn_009', name: 'Aged Hindi Dehn Oud', qty: 1, productRef: 'B0DEMO' }], customer: { name: 'عميل تجريبي 3', city: 'الدمام' }, createdAt: day(2) },
    ...[['2801', { bankTransfer: true }, 'bank_transfer', 'on_hold'], ['2802', { cod: true }, 'cod', 'new'], ['2803', {}, 'card', 'new'], ['2804', {}, 'card', 'new'], ['2805', {}, 'card', 'new']].map(([number, checks, method, status]) => ({ id: 'woocommerce_' + number, brandId: 'broaq', channel: 'woocommerce', number, status, total: 96, currency: 'SAR', checks,
      items: [{ sku: 'DEMO', name: 'منتج تجريبي ج', qty: 1, total: 96 }], customer: { name: 'عميل تجريبي ' + number, city: 'الرياض', country: 'SA' }, createdAt: day(0), payment: { provider: 'other', method, status: method === 'card' ? 'paid' : 'unpaid' } })),
    { id: 'woocommerce_2766', brandId: 'broaq', channel: 'woocommerce', number: '2766', status: 'completed', total: 107, currency: 'SAR', items: 1, customer: { name: 'عميل تجريبي 4', city: 'الرياض' }, createdAt: day(3),
      payment: { provider: 'moyasar', method: 'apple_pay' }, shipping: { provider: 'fastlo', tracking: 'DEMO123' }, attribution: { source: 'instagram', medium: 'social' } },
    { id: 'woocommerce_4171', brandId: 'broaq', channel: 'woocommerce', number: '4171', status: 'refunded', total: 72, currency: 'SAR', items: 1, customer: { name: 'عميل تجريبي 5', city: 'مكة' }, createdAt: day(5),
      payment: { provider: 'moyasar', method: 'card' } },
  ],

  tasks: [
    { id: 't1', brandId: 'ajdad', module: 'fulfillment', assignee: 'packer@demo', title: 'جهّز طلب 1001', due: day(0).slice(0, 10) },
    { id: 't2', brandId: 'ajdad', module: 'sales', assignee: 'rehab@demo', title: 'كلّمي 4 سلات متروكة', due: day(0).slice(0, 10) },
    { id: 't3', brandId: 'ajdad', module: 'ads', assignee: 'abdullah@demo', title: 'سجّل صرف إمبارح', due: day(0).slice(0, 10) },
    { id: 't4', brandId: 'broaq', module: 'orders', assignee: 'packer@demo', title: 'راجع مرتجع 4171', due: day(1).slice(0, 10) },
    { id: 't5', brandId: 'ajdad', module: 'sales', assignee: 'rehab@demo', title: 'ردّي على شكوى عميل الأسبوع اللي فات', due: day(6).slice(0, 10), at: day(9) },
  ],
  // رسمة «الإنجاز» في لوحة الأمين العام: [نزلت، اتقفلت] لكل يوم من آخر 14 يوم (تجريبي)
  taskFlow: [[3, 1], [2, 2], [4, 2], [1, 3], [0, 1], [3, 2], [5, 2], [2, 4], [3, 3], [1, 2], [4, 1], [2, 3], [3, 2], [2, 1]],
  // قسم المنتجات: كتالوج تجريبي + نسخة «منصة» وهمية فيها فروق عشان المقارنة تبان
  m: {
    ajdad: {
      fulfillment: { status: { ship_amazon: { entries: {}, at: day(0), log: [[2, 0], [5, 0], [9, 1], [12, 0]].map(([d, late], k) => ({ n: `402-000000${k}`, due: new Date(Date.now() - d * 864e5).toISOString(), at: new Date(Date.now() - d * 864e5 + (late ? 1 : -9) * 36e5).toISOString(), late: !!late })) } } },
      influencers: {
        people: {
          p1: { name: 'لولو', platforms: { tiktok: { user: 'its.lulee', followers: 48000 }, snapchat: { user: 'lulee.s', followers: 22000 } }, niche: 'لايف ستايل وعطور', city: 'عنيزة', country: 'السعودية', contactVia: 'whatsapp', contact: '0500000001', rates: { story: 600, reel: 1500 }, status: 'active', verify: 'ok', tags: ['عطور'], deleted: false },
          p2: { name: 'نجلاء', platforms: { tiktok: { user: 'blogger_najla', followers: 7800 } }, niche: 'تجارب منتجات', city: 'بريدة', contactVia: 'whatsapp', contact: '0500000002', rates: { reel: 500 }, status: 'contacted', verify: 'pending', tags: [], deleted: false },
          p3: { name: 'غيمة نجد', platforms: { instagram: { user: 'ghaimat.najd', followers: 310000 } }, niche: 'تراث وضيافة', city: 'الرياض', contactVia: 'agent', contact: 'وكالة نجد', agent: 'وكالة نجد', rates: { reel: 6000, visit: 9000 }, status: 'candidate', verify: 'pending', tags: ['ضيافة'], deleted: false },
        },
        collabs: {
          c1: { personId: 'p1', personName: 'لولو', title: 'تجربة عود مروكي', type: 'paid', stage: 'published', platform: 'tiktok', deliverables: 'ريل + 3 ستوري', products: [{ name: 'عود مروكي فاخر', sku: 'Oud_001', qty: 1, cost: 95 }], fee: 1500, shipCost: 25, couponCode: 'LULU10', dueDate: '2026-12-10', publishedAt: '2026-12-10', contentUrl: 'https://www.tiktok.com/@its.lulee', results: { views: 86000, likes: 5200, comments: 310 }, paid: true, paidAt: '2026-12-11', rating: 5, deleted: false },
          c2: { personId: 'p2', personName: 'نجلاء', title: 'دهن العود', type: 'gift', stage: 'shipped', platform: 'tiktok', products: [{ name: 'دهن عود كمبودي', sku: 'Dhn_001', qty: 1, cost: 380 }], shipCost: 25, couponCode: 'NAJLA', dueDate: '2026-12-15', results: {}, paid: false, deleted: false },
          c3: { personId: 'p3', personName: 'غيمة نجد', title: 'زيارة المحل', brandId: 'broaq', type: 'paid', stage: 'negotiating', platform: 'instagram', fee: 9000, results: {}, paid: false, deleted: false },
        },
      },
      products: {
        items: {
          Oud_001: { sku: 'Oud_001', name: 'عود مروكي فاخر', category: 'عود', price: 230, salePrice: 199, qty: null, weight: 0.05, status: 'live', images: ['https://cdn.salla.sa/demo/1.jpg'], custom: { origin: 'مروكي' }, links: { salla: { ref: '9001', url: 'https://ajdad2030.com' } } },
          Oud_002: { sku: 'Oud_002', name: 'عود دقة', category: 'عود', price: 180, salePrice: null, qty: 12, weight: 0.05, status: 'live', images: ['https://cdn.salla.sa/demo/2.jpg'], custom: {} },
          Dhn_001: { sku: 'Dhn_001', name: 'دهن عود كمبودي', category: 'دهن العود', price: 450, salePrice: 399, qty: 4, weight: 0.03, status: 'ready', images: [], custom: {} },
        },
        costs: { Oud_001: { cost: 95 }, Oud_002: { cost: 70 }, Dhn_001: { cost: 380 }, remote__salla_9001: { cost: 90 }, remote__salla_9002: { cost: 70 }, remote__salla_9003: { cost: 45 } },
        config: { settings: { fields: [{ id: 'origin', label: 'الأصل', type: 'text' }], channels: { salla: { taxPct: 15 } } }, cats_salla: { list: [{ id: '100', name: 'العود ومشتقاته', parent: null }, { id: '1550780995', name: 'عود', parent: '100' }, { id: '101', name: 'دهن العود', parent: '100' }, { id: '77', name: 'مباخر', parent: null }] } },
        remote: {
          salla_9001: { channel: 'salla', ref: '9001', sku: 'Oud_001', name: 'عود مروكي فاخر', category: 'عود', categories: [{ id: '1550780995', name: 'عود' }], price: 230, salePrice: 210, qty: null, weight: 0.05, status: 'live', images: ['x'], url: 'https://ajdad2030.com' },
          salla_9002: { channel: 'salla', ref: '9002', sku: 'Oud_002', name: 'عود دقة', category: 'عود', categories: [{ id: '1550780995', name: 'عود' }], price: 180, salePrice: null, qty: 12, weight: 0.05, status: 'live', images: ['x'], url: 'https://ajdad2030.com' },
          salla_9003: { channel: 'salla', ref: '9003', sku: 'Mkh_001', name: 'مبخرة نحاس', category: 'مباخر', categories: [{ id: '77', name: 'مباخر' }], price: 120, salePrice: null, qty: 6, weight: 0.4, status: 'live', images: ['x'], url: 'https://ajdad2030.com' },
          salla_9004: { channel: 'salla', ref: '9004', sku: 'Dhn_009', name: 'دهن عود هندي معتّق تجربة اسم طويل شوية عشان يبان على الموبايل', category: 'دهن العود', categories: [{ id: '101', name: 'دهن العود' }], price: 450, salePrice: null, qty: 6, status: 'live', images: ['assets/icon-192.png'], url: 'https://ajdad2030.com', variants: [{ id: '1', sku: 'Dhn_009_3', name: '3 جرام (ربع تولة)', qty: 4 }, { id: '2', sku: 'Dhn_009_12', name: 'تولة', qty: 2 }] },
          salla_9005: { channel: 'salla', ref: '9005', sku: 'Atr_001', name: 'عطر شيرو', category: 'عطور', categories: [], price: 143, salePrice: null, qty: 0, status: 'out', images: ['assets/icon-192.png'], url: 'https://ajdad2030.com' },
          amazon_A1: { channel: 'amazon', ref: 'A1', sku: 'Oud_002', name: 'Oud Daqqa', price: 180, qty: 12, status: 'live', images: [], categories: [] },
        },
      },
    },
  },
};
