// قسم المنتجات: الكتالوج الموحّد جوه المنصة ↔ منتجات كل منصة بيع (سلة، ووكومرس…).
// «المنتج الموحّد» بنفس الشكل في الكتالوج وفي نسخة المنصة، فالمقارنة والرفع والاستيراد كلهم بيشتغلوا على نفس الحقول.
// كل الأسعار في الكتالوج = السعر اللي العميل بيدفعه (شامل الضريبة). لو المنصة بتخزن السعر من غير ضريبة
// (زي بعض متاجر سلة) بنقسم/نضرب بـ taxPct من إعدادات القسم للمنصة دي.

import { linkify } from './checks.js';

export const FIELDS = [
  // id، الاسم، النوع، بيتقارن مع المنصة؟
  ['sku', 'الكود', 'text'],
  ['name', 'الاسم', 'text', true],
  ['category', 'القسم', 'text', true],
  ['price', 'السعر قبل الخصم', 'money', true],
  ['salePrice', 'السعر بعد الخصم', 'money', true],
  ['cost', 'التكلفة', 'money', true],
  ['qty', 'الكمية', 'int', true],
  ['weight', 'الوزن (كجم)', 'num', true],
  ['subtitle', 'العنوان الفرعي', 'text', true],
  ['description', 'الوصف', 'html', true],
  ['seoTitle', 'عنوان السيو', 'text', true],
  ['seoDesc', 'وصف السيو', 'text', true],
  ['seoSlug', 'رابط الصفحة', 'text', true],
  ['tags', 'الوسوم', 'list', true],
  ['images', 'الصور', 'list', true],
  ['status', 'الحالة', 'status', true],
];
export const COMPARE = FIELDS.filter(f => f[3]).map(f => f[0]);
export const FIELD_LABEL = Object.fromEntries(FIELDS.map(f => [f[0], f[1]]));

const r2 = n => (n == null || n === '' || !isFinite(+n)) ? null : Math.round(+n * 100) / 100;
const AR = '٠١٢٣٤٥٦٧٨٩';
export const toNum = v => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const n = parseFloat(String(v).replace(/[٠-٩]/g, d => AR.indexOf(d)).replace(/٫/g, '.').replace(/[,\s]|ر\.?س|SAR|ريال/gi, ''));
  return isFinite(n) ? n : null;
};
const amount = v => r2(v && typeof v === 'object' ? v.amount : v);
const withTax = (n, pct) => n == null ? null : r2(n * (1 + (pct || 0) / 100));
const noTax = (n, pct) => n == null ? null : r2(n / (1 + (pct || 0) / 100));
export const stripHtml = s => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const text = s => String(s ?? '').trim().replace(/\s+/g, ' ');
export const skuKey = s => text(s).toLowerCase();
// معرّف المنتج في الكتالوج من الكود (المستند بيتسمى بيه)
export const itemId = sku => text(sku).replace(/[\/\s#?]+/g, '_').slice(0, 120);

// تكلفة منتج ووكومرس: خانة «التكلفة» بتاعة ووكومرس نفسه (cost_of_goods_sold، من نسخة 10)، وبعدها مفاتيح إضافات التكلفة المشهورة.
// لو الخانة فاضية ووكومرس بيرجّع total_value = 0، فالصفر هنا معناه «مش مكتوبة» مش «ببلاش».
// نفس wooCost في functions/src/accounting.js (الاختبار بيتأكد إنهم متطابقين).
const WOO_COST_KEYS = ['_wc_cog_cost', '_alg_wc_cog_cost', '_purchase_price', '_cogs_total_value', 'yith_cog_cost'];
export function wooCost(p) {
  const core = Number(p?.cost_of_goods_sold?.total_value);
  if (core > 0) return r2(core);
  const meta = Object.fromEntries((p?.meta_data || []).map(m => [m.key, m.value]));
  for (const k of WOO_COST_KEYS) { const v = meta[k] == null || meta[k] === '' ? NaN : Number(meta[k]); if (isFinite(v)) return r2(v); }
  return null;
}

// ─────────── من المنصة للمنتج الموحّد ───────────
export const fromChannel = {
  salla(p, { taxPct = 0 } = {}) {
    const st = p.status === 'hidden' ? 'hidden' : p.status === 'out' || p.is_available === false && !p.unlimited_quantity ? 'out' : 'live';
    const regular = amount(p.regular_price) ?? amount(p.price);
    const sale = amount(p.sale_price);
    const optName = new Map((p.options || []).flatMap(o => (o.values || []).map(v => [String(v.id), text(v.name)]))); // اسم قيمة الخيار (المقاس)
    return {
      ref: String(p.id), channel: 'salla', sku: p.sku || null, name: text(p.name),
      category: (p.categories || [])[0]?.name || null, categories: (p.categories || []).map(c => ({ id: String(c.id), name: c.name || '', ...(+c.parent_id ? { parent: String(c.parent_id) } : {}) })),
      price: withTax(regular, taxPct), salePrice: sale && sale < regular ? withTax(sale, taxPct) : null,
      cost: p.cost_price == null || p.cost_price === '' ? null : r2(p.cost_price),
      qty: p.unlimited_quantity ? null : (toNum(p.quantity) ?? 0),
      weight: p.weight_type === 'g' ? r2(p.weight / 1000) : r2(p.weight), subtitle: text(p.subtitle ?? p.promotion?.sub_title) || null, description: p.description || '',
      seoTitle: p.metadata?.title || null, seoDesc: p.metadata?.description || null, seoSlug: p.metadata?.url || null,
      tags: Array.isArray(p.tags) ? p.tags.map(t => t.name || t).filter(x => typeof x === 'string') : null,
      images: [...(p.images || [])].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || (a.sort || 0) - (b.sort || 0)).map(i => i.url || i.original || i.image?.original).filter(Boolean),
      imageIds: [...(p.images || [])].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || (a.sort || 0) - (b.sort || 0)).map(i => i.id != null ? String(i.id) : null),
      brandRef: p.brand?.id ? String(p.brand.id) : null,
      // الخيارات (مقاسات/أحجام): كود كل خيار تحت المنتج الأب
      variants: (p.skus || []).map(x => {
        const reg = amount(x.regular_price) || amount(x.price), sl = amount(x.sale_price);
        const nm = (x.related_option_values || []).map(v => optName.get(String(v?.id ?? v))).filter(Boolean).join(' · ');
        return { id: String(x.id), sku: x.sku || null, price: withTax(reg, taxPct), salePrice: sl && sl < reg ? withTax(sl, taxPct) : null,
          ...(nm ? { name: nm } : {}), ...(x.unlimited_quantity ? { qty: null } : x.stock_quantity != null ? { qty: toNum(x.stock_quantity) ?? 0 } : {}) };
      }),
      status: st, rawStatus: p.status || null, url: p.urls?.customer || p.url || null, adminUrl: p.urls?.admin || null,
    };
  },
  woocommerce(p, { taxPct = 0 } = {}) {
    const meta = Object.fromEntries((p.meta_data || []).map(m => [m.key, m.value]));
    const regular = r2(p.regular_price) ?? r2(p.price);
    return {
      ref: String(p.id), channel: 'woocommerce', sku: p.sku || null, name: text(stripHtml(p.name)),
      category: (p.categories || [])[0]?.name || null, categories: (p.categories || []).map(x => ({ id: String(x.id), name: x.name || '' })),
      price: withTax(regular, taxPct), salePrice: p.sale_price ? withTax(r2(p.sale_price), taxPct) : null,
      cost: wooCost(p),
      qty: p.manage_stock ? (toNum(p.stock_quantity) ?? 0) : null,
      weight: r2(p.weight), subtitle: stripHtml(p.short_description) || null, description: p.description || '',
      seoTitle: meta.rank_math_title || meta._yoast_wpseo_title || null, seoDesc: meta.rank_math_description || meta._yoast_wpseo_metadesc || null, seoSlug: p.slug || null,
      tags: (p.tags || []).map(t => t.name).filter(Boolean),
      images: (p.images || []).map(i => i.src).filter(Boolean),
      status: p.status !== 'publish' ? 'hidden' : p.stock_status === 'outofstock' ? 'out' : 'live',
      url: p.permalink || null, adminUrl: null, ...(p.type === 'variable' ? { variable: true } : {}),
    };
  },  // ترينديول: كل «variant» (باركود) منتج لوحده. الصف = المحتوى + variant واحد (_v). الأسعار شامل الضريبة.
  trendyol(p, { taxPct = 0 } = {}) {
    const v = p._v || {};
    const list = r2(v.price?.listPrice), sale = r2(v.price?.salePrice);
    const st = v.archived || v.blacklisted || v.locked || v.onSale === false ? 'hidden' : (toNum(v.stock?.quantity) ?? 0) <= 0 ? 'out' : 'live';
    const img = u => !u ? null : /^https?:/i.test(u) ? u : 'https://cdn.dsmcdn.com' + (u.startsWith('/') ? '' : '/') + u;
    return {
      ref: String(v.barcode), channel: 'trendyol', sku: v.stockCode || v.barcode || null, name: text(p.title),
      category: p.category?.name || null, categories: p.category?.id ? [{ id: String(p.category.id), name: p.category.name || '' }] : [],
      price: withTax(list ?? sale, taxPct), salePrice: sale != null && list != null && sale < list ? withTax(sale, taxPct) : null,
      cost: null, qty: toNum(v.stock?.quantity) ?? 0, weight: null, subtitle: null, description: p.description || '',
      seoTitle: null, seoDesc: null, seoSlug: null, tags: null,
      images: (p.images || []).map(i => img(i.url)).filter(Boolean),
      brandRef: p.brand?.id ? String(p.brand.id) : null, contentId: p.contentId != null ? String(p.contentId) : null,
      status: st, rawStatus: v.locked ? 'locked' : v.archived ? 'archived' : v.blacklisted ? 'blacklisted' : v.onSale ? 'onSale' : 'notOnSale',
      url: v.productUrl || null, adminUrl: null,
    };
  },
  // نون: صف من تقرير الكتالوج (CSV). أسامي الأعمدة بتختلف شوية، فبناخد أول عمود موجود من كل مجموعة.
  noon(row, { taxPct = 0, warehouseCode = '' } = {}) {
    const pick = (...keys) => { for (const k of keys) { const v = row[k]; if (v != null && String(v).trim() !== '') return String(v).trim(); } return null; };
    const msrp = r2(toNum(pick('msrp', 'was_price', 'list_price'))), price = r2(toNum(pick('price', 'selling_price', 'offer_price', 'sale_price')));
    const regular = msrp && price && msrp > price ? msrp : price ?? msrp;
    const qty = toNum(pick('stock', 'quantity', 'stock_qty', 'available_quantity', 'stock_gross', 'fbn_stock'));
    const liveRaw = String(pick('is_live', 'live', 'is_active', 'active', 'status', 'offer_status') ?? '').toLowerCase();
    const off = /^(0|false|no|inactive|not ?live|offline|disabled)$/.test(liveRaw);
    const ps = pick('partner_sku', 'partnersku', 'sku_partner', 'seller_sku');
    const imgs = Object.keys(row).filter(k => /image/.test(k)).map(k => row[k]).filter(u => /^https?:/i.test(String(u || '')));
    return {
      ref: String(ps), channel: 'noon', sku: ps, name: text(pick('title', 'product_title', 'title_en', 'title_ar', 'name', 'product_name') || ''),
      category: pick('category', 'category_name', 'family', 'product_type'), categories: [],
      price: withTax(regular, taxPct), salePrice: msrp && price && price < msrp ? withTax(price, taxPct) : null,
      cost: null, qty: qty == null ? null : qty, weight: null, subtitle: null, description: '',
      seoTitle: null, seoDesc: null, seoSlug: null, tags: null, images: imgs,
      noonSku: pick('noon_sku', 'sku', 'nsku', 'sku_child'), pskuCode: pick('psku_code'),
      // FBN: المخزون في مخازن نون، فمابيتقارنش ولا بيتبعت (إلا لو فيه كود مستودع للبائع في إعدادات المنصة)
      managedStock: !String(warehouseCode || '').trim(),
      status: off ? 'hidden' : qty != null && qty <= 0 ? 'out' : 'live', rawStatus: liveRaw || null,
      url: pick('url', 'product_url', 'pdp_url'), adminUrl: null,
    };
  },
  // أمازون: صف من تقرير «كل منتجاتي» (GET_MERCHANT_LISTINGS_ALL_DATA). سعر واحد بس (اللي العميل بيدفعه).
  // منتجات FBA مخزونها في مخازن أمازون (_fba من تقرير المخزون)، فمابيتقارنش ولا بيتبعت.
  amazon(row, { taxPct = 0, country = 'SA' } = {}) {
    const pick = (...keys) => { for (const k of keys) { const v = row[k]; if (v != null && String(v).trim() !== '') return String(v).trim(); } return null; };
    const sku = pick('seller-sku', 'sku', 'seller_sku');
    const fc = String(pick('fulfillment-channel', 'fulfillment_channel') || 'DEFAULT').toUpperCase();
    const fba = fc !== 'DEFAULT' && fc !== 'MERCHANT';
    const qty = fba ? toNum(row._fba) : toNum(pick('quantity'));
    const raw = String(pick('status') || '').toLowerCase();
    const asin = pick('asin1', 'asin', 'product-id');
    const host = { SA: 'amazon.sa', AE: 'amazon.ae', EG: 'amazon.eg' }[String(country).toUpperCase()] || 'amazon.sa';
    return {
      ref: String(sku), channel: 'amazon', sku, name: text(pick('item-name', 'item_name', 'title') || ''),
      category: null, categories: [],
      price: withTax(r2(toNum(pick('price'))), taxPct), salePrice: null,
      cost: null, qty: qty == null ? null : qty, weight: null, subtitle: null, description: '',
      seoTitle: null, seoDesc: null, seoSlug: null, tags: null, images: [pick('image-url')].filter(u => /^https?:/i.test(u || '')),
      asin, fba, managedStock: fba,
      status: /inactive|incomplete|closed/.test(raw) ? (qty != null && qty <= 0 ? 'out' : 'hidden') : qty != null && qty <= 0 ? 'out' : 'live', rawStatus: raw || null,
      url: asin ? `https://www.${host}/dp/${asin}` : null, adminUrl: null,
    };
  },
};

// الوزن من الاسم لو مش مكتوب (زي «عود ... 250 جرام» ← 0.25 كجم)
export function weightFromName(name) {
  const m = String(name || '').replace(/[٠-٩]/g, d => AR.indexOf(d)).match(/(\d+(?:\.\d+)?)\s*(كيلو|كجم|kg|جرام|جم|غرام|g)(?![a-z])/i);
  if (!m) return null;
  return /كيلو|كجم|kg/i.test(m[2]) ? +m[1] : Math.round(+m[1] * 100) / 1e5; // 3 جرام = 0.003 (مش صفر)
}
// وزن الشحن لمنتج جديد: المكتوب على المنتج ← وزن القسم من إعداد «حقول ثابتة حسب القسم» (weight=0.2) ← الوزن من الاسم. الصفر = مفيش وزن
export function newWeight(it, defaults = '') {
  return [it?.weight, createDefaults(defaults).weight, weightFromName(it?.name)].map(toNum).find(w => w > 0) ?? null;
}
// وصف كل صورة (Alt) من مرحلة السيو: سطر لكل صورة بنفس ترتيب الصور
export const altsOf = it => { const v = it?.journey?.data?.alt; return (Array.isArray(v) ? v : String(v || '').split(/\n/)).map(x => String(x).replace(/^\s*[0-9٠-٩]+\s*[-.)]\s*/, '').trim()).filter(Boolean); };
// لينكات الهيبرة اللي اتكتبت في الرحلة ومش موجودة في الوصف: بتتحط وقت الرفع. missing = اللي كلمتها مش لاقيينها في الوصف
export function withLinks(it) {
  const has = (html, u) => String(html || '').replace(/&amp;/g, '&').includes(`href="${u}"`);
  const need = (it?.journey?.data?.links || []).filter(l => text(l?.w) && text(l?.u) && !has(it.description, text(l.u)));
  if (!need.length || !it.description) return { it, missing: [] };
  const description = linkify(it.description, need, 'color: #1155cc; text-decoration: underline');
  return { it: { ...it, description }, missing: need.filter(l => !has(description, text(l.u))).map(l => text(l.w)) };
}
// حقول ثابتة بتتحط على أي منتج جديد على المنصة (إعداد البراند): سطر «المفتاح=القيمة»
export function createDefaults(txt) {
  const out = {};
  for (const line of String(txt || '').split(/\n/)) {
    const i = line.indexOf('='); if (i < 1) continue;
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
    if (!/^[a-z_][a-z0-9_]*$/i.test(k) || v === '') continue;
    out[k] = /^-?\d+(\.\d+)?$/.test(v) ? +v : v === 'true' ? true : v === 'false' ? false : v;
  }
  return out;
}
// حقول ثابتة حسب قسم المنتج (زي تصنيف جوجل): سطر «القسم: المفتاح=القيمة». القسم بيتطابق بالاسم كله أو بأوله.
export function categoryDefaults(txt, category) {
  const cat = text(category);
  if (!cat) return '';
  return String(txt || '').split(/\n/).map(line => { const i = line.indexOf(':'); return i < 1 ? null : [text(line.slice(0, i)), line.slice(i + 1).trim()]; })
    .filter(x => x && x[0] && (cat === x[0] || cat.startsWith(x[0]))).map(x => x[1]).join('\n');
}
const slugOf = s => { let x = String(s ?? '').trim(); try { x = decodeURIComponent(x); } catch {} return x.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '').split('/').pop().toLowerCase(); };
export const tagList = v => (Array.isArray(v) ? v : String(v ?? '').split(/[،,\n]/)).map(t => text(String(t?.name ?? t).trim().replace(/^#+/, ''))).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);

// القسم ممكن يبقى رقم واحد أو أكتر (القسم الأساسي + قسم من رقم الكود، زي نوع العود)
const catIds = c => (Array.isArray(c) ? c : [c]).filter(x => x != null && x !== '').map(String).filter((x, i, a) => a.indexOf(x) === i);

// ─────────── قاعدة الربح ───────────
// الربح = السعر من غير الضريبة − التكلفة − الشحن علينا (لو الشحن مجاني) − عمولة الدفع % من السعر − التسويق % من السعر من غير ضريبة.
// القيم من قواعد البراند (المنتجات)، ولو فاضية: الشحن والعمولة من إعدادات الحسابات، والتسويق 0.
const numOr = v => { const n = toNum(v); return n == null ? null : n; };
export function profitRule(brand) {
  const r = brand?.rules || {}, a = brand?.modules?.accounting || {};
  return { ship: numOr(r.profitShip) ?? numOr(a.shipCostPerOrder) ?? 0, pay: numOr(r.profitPayPct) ?? numOr(a.payFeePct) ?? 0, mkt: numOr(r.profitMktPct) ?? 0 };
}
// الشحن مجاني للعميل؟ (من الكتالوج أو من رحلة المنتج: «نعم»)
export const freeShip = it => /^(نعم|اه|أيوه|ايوه|yes|true|free|مجاني)/i.test(String(it?.freeShip ?? it?.journey?.data?.ship ?? '').trim());

// ─────────── من المنتج الموحّد للمنصة ───────────
// بيرجّع الجسم كامل، والتحديث بياخد منه الحقول اللي اتغيرت بس (PAYLOAD_KEYS).
export const toChannel = {
  salla(it, { taxPct = 0, categoryId = null, brandRef = null, create = false, hidden = false, defaults = '', freeShipTitle = '' } = {}) {
    const unlimited = it.qty == null || it.qty === '';
    const sale = it.salePrice != null && it.price != null && +it.salePrice < +it.price ? noTax(it.salePrice, taxPct) : 0;
    const out = {
      name: it.name, price: noTax(it.price, taxPct), sale_price: sale, cost_price: it.cost ?? undefined,
      sku: it.sku, quantity: unlimited ? undefined : Math.max(0, Math.round(+it.qty)), unlimited_quantity: unlimited,
      weight: it.weight ?? undefined, weight_type: it.weight != null ? 'kg' : undefined,
      subtitle: it.subtitle ? String(it.subtitle).slice(0, 35) : undefined, description: it.description || undefined,
      metadata_title: it.seoTitle || undefined, metadata_description: it.seoDesc || undefined, metadata_url: it.seoSlug ? slugOf(it.seoSlug) : undefined,
      categories: catIds(categoryId).length ? catIds(categoryId).map(Number) : undefined,
      // الوسوم بالأسماء؛ الرفع بيحوّلها لأرقامها على سلة (ويعمل الناقص) قبل ما يبعت
      tags: tagList(it.tags).length ? tagList(it.tags) : undefined,
    };
    if (create) {
      const w = newWeight(it, defaults);
      delete out.weight; delete out.weight_type;
      if (w != null) { out.weight = w; out.weight_type = 'kg'; }
      if (freeShipTitle && freeShip(it)) out.promotion_title = String(freeShipTitle).slice(0, 35);
      for (const [k, v] of Object.entries(createDefaults(defaults))) if (k !== 'weight' && out[k] === undefined) out[k] = v;
      out.product_type = 'product';
      out.require_shipping = true;
      if (brandRef) out.brand_id = +brandRef;
      // الصور بتترفع بعد الإنشاء واحدة واحدة (POST products/{id}/images) من الوسيط، وسلة بتخلي المنتج مخفي لحد أول صورة
      out.status = hidden || it.status === 'hidden' ? 'hidden' : 'sale';
    }
    return out;
  },
  woocommerce(it, { taxPct = 0, categoryId = null, create = false, hidden = false } = {}) {
    const unlimited = it.qty == null || it.qty === '';
    const s = n => n == null ? '' : String(n);
    const out = {
      name: it.name, sku: it.sku, regular_price: s(noTax(it.price, taxPct)),
      sale_price: it.salePrice != null && it.price != null && +it.salePrice < +it.price ? s(noTax(it.salePrice, taxPct)) : '',
      manage_stock: !unlimited, stock_quantity: unlimited ? undefined : Math.max(0, Math.round(+it.qty)),
      weight: it.weight != null ? String(it.weight) : undefined,
      short_description: it.subtitle || undefined, description: it.description || undefined, slug: it.seoSlug ? slugOf(it.seoSlug) : undefined,
      categories: catIds(categoryId).length ? catIds(categoryId).map(id => ({ id: +id })) : undefined,
    };
    if (it.images?.length) out.images = it.images.map(u => ({ src: wooSrc(u) }));
    if (create) {
      out.type = 'simple';
      out.status = hidden || it.status === 'hidden' ? 'draft' : 'publish';
    } else if (it.status === 'hidden' || it.status === 'live') out.status = it.status === 'hidden' ? 'draft' : 'publish';
    return out;
  },  // ترينديول: السعر والمخزون بس (الباركود بيتحط وقت الإرسال). salePrice لازم يبقى ≤ listPrice.
  trendyol(it, { taxPct = 0 } = {}) {
    const list = noTax(toNum(it.price), taxPct);
    const sale = it.salePrice != null && it.price != null && +it.salePrice < +it.price ? noTax(toNum(it.salePrice), taxPct) : list;
    const unlimited = it.qty == null || it.qty === '';
    return { listPrice: list ?? undefined, salePrice: sale ?? undefined, quantity: unlimited ? undefined : Math.max(0, Math.round(+it.qty)) };
  },  // أمازون: سعر واحد (اللي العميل بيدفعه) + الكمية للي بيشحنه البائع بنفسه
  amazon(it, { taxPct = 0 } = {}) {
    const eff = it.salePrice != null && it.price != null && +it.salePrice < +it.price ? it.salePrice : it.price;
    const unlimited = it.qty == null || it.qty === '';
    return { price: noTax(toNum(eff), taxPct) ?? undefined, quantity: unlimited ? undefined : Math.max(0, Math.round(+it.qty)) };
  },
  // نون: السعر اللي العميل بيدفعه (price) + السعر قبل الخصم (msrp)، والكمية للي بيشحنه البائع بنفسه بس
  noon(it, { taxPct = 0 } = {}) {
    const regular = noTax(toNum(it.price), taxPct);
    const sale = it.salePrice != null && it.price != null && +it.salePrice < +it.price ? noTax(toNum(it.salePrice), taxPct) : regular;
    const unlimited = it.qty == null || it.qty === '';
    return { price: sale ?? undefined, msrp: regular ?? undefined, quantity: unlimited ? undefined : Math.max(0, Math.round(+it.qty)) };
  },
};
// ووكومرس بيرفض رابط صورة من غير امتداد (زي صور الدرايف): الامتداد بعد # مابيتبعتش مع الطلب بس بيعدّي الفحص
export const wooSrc = u => /\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(u) ? u : u + '#image.jpg';
// بصمة قايمة الصور: لو الكتالوج اتغير عن آخر رفع/استيراد للمنصة دي، الصور تتبعت تاني
export const imagesSig = list => { let h = 0; for (const c of (list || []).join('|')) h = (h * 31 + c.codePointAt(0)) >>> 0; return (list || []).length + ':' + h.toString(36); };
// صورة من الدرايف: رابط مباشر بيشتغل في المتصفح وبتقراه سلة وووكومرس (الملف لازم يبقى «أي حد معاه اللينك»)
export const driveImageUrl = id => `https://lh3.googleusercontent.com/d/${id}=s2000`;
export const driveIdOf = u => (String(u).match(/lh3\.googleusercontent\.com\/d\/([\w-]{20,})/) || String(u).match(/drive\.google\.com\/.*?(?:id=|\/d\/)([\w-]{20,})/) || [])[1] || null;

// كل حقل موحّد بيروح لأنهي مفاتيح في جسم المنصة (للتحديث الجزئي)
export const PAYLOAD_KEYS = {
  salla: { name: ['name'], price: ['price', 'sale_price'], salePrice: ['price', 'sale_price'], cost: ['cost_price'], qty: ['quantity', 'unlimited_quantity'],
    weight: ['weight', 'weight_type'], subtitle: ['subtitle'], description: ['description'], seoTitle: ['metadata_title'], seoDesc: ['metadata_description'],
    seoSlug: ['metadata_url'], tags: ['tags'], category: ['categories'] },
  woocommerce: { name: ['name'], price: ['regular_price', 'sale_price'], salePrice: ['regular_price', 'sale_price'], qty: ['manage_stock', 'stock_quantity'],
    weight: ['weight'], subtitle: ['short_description'], description: ['description'], seoSlug: ['slug'], category: ['categories'], status: ['status'], images: ['images'] },
  trendyol: { price: ['listPrice', 'salePrice'], salePrice: ['listPrice', 'salePrice'], qty: ['quantity'] },
  amazon: { price: ['price'], salePrice: ['price'], qty: ['quantity'] },
  noon: { price: ['price', 'msrp'], salePrice: ['price', 'msrp'], qty: ['quantity'] },
};
// سلة بتحتاج الاسم والسعر في أي تحديث
const ALWAYS = { salla: ['name', 'price'], woocommerce: [], trendyol: [], amazon: [], noon: [] };

// ─────────── المقارنة ───────────
const numEq = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(+a - +b) < 0.011);
export function sameValue(field, a, b, ctx = null) {
  if (['price', 'salePrice', 'cost', 'weight', 'qty'].includes(field)) return numEq(toNum(a), toNum(b));
  if (field === 'description') return stripHtml(a) === stripHtml(b);
  if (field === 'images') return (a || []).length === (b || []).length;
  if (field === 'tags') return [...tagList(a)].sort().join('|') === [...tagList(b)].sort().join('|');
  if (field === 'seoSlug') return slugOf(a) === slugOf(b);
  if (field === 'category' && Array.isArray(ctx?.categories) && ctx.categories.some(c => catNames(a).includes(text(c.name)))) return true;
  if (field === 'category') return catNames(a).includes(text(b));
  if (field === 'status') return (a || 'live') === (b || 'live') || (a === 'draft' && b === 'hidden') || (a === 'ready' && b === 'live');
  return text(a) === text(b);
}
// الفروق بين منتج الكتالوج ونسخته على المنصة. الحقول الفاضية في الكتالوج مابتتحسبش فرق (مش هنمسح حاجة من المنصة).
export function diff(local, remote, fields = COMPARE) {
  const out = [];
  for (const f of fields) {
    const l = local?.[f], r = remote?.[f];
    if (f === 'status' && !['live', 'hidden'].includes(l)) continue;
    if (l == null || l === '' || (Array.isArray(l) && !l.length)) continue;
    // نسخة المنصة اللي مافيهاش الحقل خالص (القايمة مابترجعهوش) مش فرق
    if (f === 'tags' && remote && remote.tags == null) continue;
    // المخزون اللي المنصة نفسها شايلاه (FBA) مابيتقارنش بالكتالوج
    if (f === 'qty' && remote?.managedStock) continue;
    if (f === 'images') {
      const sig = local.links?.[remote?.channel]?.imagesSig;
      if (sig ? sig !== imagesSig(l) : (l || []).length !== (r || []).length) out.push({ field: f, local: l, remote: r ?? [] });
      continue;
    }
    if (!sameValue(f, l, r, remote)) out.push({ field: f, local: l, remote: r ?? null });
  }
  return out;
}

// ربط الكتالوج بنسخ المنصة: بالرابط المحفوظ (links[channel].ref) الأول، وبعده بالكود.
export function match(items, remotes, channel, opts = null) {
  const byRef = new Map(remotes.map(r => [String(r.ref), r]));
  const bySku = new Map();
  for (const r of remotes) if (r.sku) bySku.set(skuKey(r.sku), r);
  const used = new Set();
  const rows = [];
  for (const it of items) {
    const ref = it.links?.[channel]?.ref;
    // «وزن تاني»: نسخته على المنصة = المنتج الأساسي اللي فيه الخيار ده
    const vr = isVariant(it, channel) ? remotes.find(x => variantOn(x, it)) || null : null;
    const r = isVariant(it, channel) ? vr : (ref && byRef.get(String(ref))) || (it.sku && bySku.get(skuKey(it.sku))) || null;
    if (r) used.add(String(r.ref));
    rows.push({ item: it, remote: r, diffs: !r ? [] : vr ? variantDiff(it, vr) : diff(opts ? forChannel(it, channel, opts) : it, r) });
  }
  const onlyRemote = remotes.filter(r => !used.has(String(r.ref)));
  return { rows, onlyRemote };
}

// التكلفة الفاضية في الكتالوج بتتاخد من المتجر الأساسي (سلة/ووكومرس) للعرض والربح بس: storeCost = المكتوب على المتجر، ومابتتحفظش في الكتالوج
export function withStoreCost(items, remotes) {
  const byRef = new Map(), bySku = new Map();
  for (const r of remotes) if (CAPS[r.channel]?.primary && r.cost != null) { byRef.set(`${r.channel}_${r.ref}`, r.cost); if (r.sku) bySku.set(skuKey(r.sku), r.cost); }
  return items.map(it => {
    if (it.cost != null) return it;
    const ch = Object.keys(it.links || {}).find(c => byRef.has(`${c}_${it.links[c]?.ref}`));
    const c = ch ? byRef.get(`${ch}_${it.links[ch].ref}`) : it.sku ? bySku.get(skuKey(it.sku)) : null;
    return c == null ? it : { ...it, cost: c, storeCost: c };
  });
}

// ─────────── «وزن تاني» = خيار جوه المنتج الأساسي ───────────
// المنصات اللي الوزن التاني بيبقى فيها خيار جوه المنتج الأساسي (الباقي بيترفع منتج لوحده)
export const VARIANT_CHANNELS = ['salla'];
export const isVariant = (it, channel) => !!text(it?.variantOf) && VARIANT_CHANNELS.includes(channel);
export const variantOn = (remote, it) => (remote?.variants || []).find(v => v.sku && skuKey(v.sku) === skuKey(it.sku)) || null;
const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(كيلو|كجم|kg|جرام|جم|غرام|مل|ml|تولة|توله|أونصة|اونصة|g)(?![a-z])/i;
// اسم الخيار اللي العميل بيختاره: الحجم المكتوب، ولو مش مكتوب من الاسم أو الوزن
export function sizeLabel(it) {
  if (text(it?.size)) return text(it.size);
  const m = String(it?.name || '').replace(/[٠-٩]/g, d => AR.indexOf(d)).match(SIZE_RE);
  if (m) return text(m[0]);
  const w = toNum(it?.weight);
  return w == null ? '' : w >= 1 ? `${w} كجم` : `${r2(w * 1000)} جرام`;
}
const variantDiff = (it, remote) => {
  const v = variantOn(remote, it);
  return ['price', 'salePrice'].filter(f => it[f] != null && it[f] !== '' && !sameValue(f, it[f], v?.[f])).map(f => ({ field: f, local: it[f], remote: v?.[f] ?? null }));
};
const variantPayload = (it, taxPct) => clean({
  sku: it.sku, price: noTax(it.price, taxPct),
  sale_price: it.salePrice != null && it.price != null && +it.salePrice < +it.price ? noTax(it.salePrice, taxPct) : undefined,
  cost_price: it.cost ?? undefined, weight: newWeight(it) ?? undefined,
  stock_quantity: it.qty == null || it.qty === '' ? undefined : Math.max(0, Math.round(+it.qty)),
});
// خطة رفع «وزن تاني»: خيار جديد (أو تحديث سعره) جوه المنتج الأساسي. parent = { item, remote }
function planVariant(type, it, { parent = null, taxPct = 0, optionName = '', allowLoss = false, rule = null } = {}) {
  const base = text(it.variantOf);
  const pr = problems(it, { allowLoss: true });
  if (!parent?.item) pr.push(`المنتج الأساسي ${base} مش في الكتالوج`);
  else if (!parent.remote) pr.push(`ارفع المنتج الأساسي ${base} الأول`);
  const value = sizeLabel(it), baseValue = text(it.baseSize) || (parent?.item ? sizeLabel(parent.item) : '');
  if (!value) pr.push('مفيش حجم/وزن للخيار');
  if (parent?.item && !baseValue) pr.push(`مفيش حجم/وزن للمنتج الأساسي ${base}`);
  if (value && baseValue && value === baseValue) pr.push('الحجم زي حجم المنتج الأساسي');
  const on = parent?.remote ? variantOn(parent.remote, it) : null;
  const loss = !(allowLoss || it.allowLoss) && it.cost != null && profit(it, 15, rule) < 0;
  if (loss && !on) pr.push('ربح بالسالب');
  if (pr.length) return { action: 'blocked', problems: pr, ...(parent?.remote ? { ref: parent.remote.ref } : {}) };
  const changes = on ? variantDiff(it, parent.remote) : [{ field: 'variant', local: `${optionName || 'الحجم'}: ${value}`, remote: null }];
  if (on && !changes.length) return { action: 'same', ref: parent.remote.ref };
  return {
    action: 'variant', ref: parent.remote.ref, changes,
    variant: { option: optionName || 'الحجم', value, baseValue, id: on?.id || null, baseSku: parent.item.sku, basePayload: variantPayload(parent.item, taxPct) },
    payload: variantPayload(it, taxPct), ...(loss ? { warn: `ربح بالسالب (${profit(it, 15, rule)})` } : {}),
  };
}

// ─────────── قبل الرفع ───────────
// الناقص اللي يمنع الرفع (رسايل عربي)
export function problems(it, { create = false, allowLoss = false, rule = null } = {}) {
  const p = [];
  if (it.status === 'journey') p.push('لسه في رحلة المنتج (مااتعتمدش)');
  if (!text(it.sku)) p.push('مفيش كود');
  if (!text(it.name)) p.push('مفيش اسم');
  if (toNum(it.price) == null || toNum(it.price) <= 0) p.push('مفيش سعر');
  if (it.salePrice != null && toNum(it.salePrice) > toNum(it.price)) p.push('سعر الخصم أعلى من السعر');
  const sell = toNum(it.salePrice) ?? toNum(it.price);
  if (!allowLoss && it.cost != null && sell != null && profit(it, 15, rule) < 0) p.push('ربح بالسالب');
  if (create && !it.images?.length) p.push('مفيش صور');
  return p;
}
// صافي ربح القطعة بقاعدة البراند (rule من profitRule). من غير rule = السعر من غير الضريبة − التكلفة بس.
export const profit = (it, taxPct = 15, rule = null) => {
  const sell = toNum(it.salePrice) ?? toNum(it.price), c = toNum(it.cost);
  if (sell == null || c == null) return null;
  const net = sell / (1 + taxPct / 100);
  if (!rule) return r2(net - c);
  return r2(net - c - (freeShip(it) ? rule.ship || 0 : 0) - sell * (rule.pay || 0) / 100 - net * (rule.mkt || 0) / 100);
};
// أقل سعر (شامل الضريبة) مايخسرش بنفس القاعدة
export const breakEven = (it, taxPct = 15, rule = null) => {
  const c = toNum(it.cost); if (c == null) return null;
  const R = rule || { ship: 0, pay: 0, mkt: 0 };
  const k = (1 - (R.mkt || 0) / 100) / (1 + taxPct / 100) - (R.pay || 0) / 100;
  return k > 0 ? r2((c + (freeShip(it) ? R.ship || 0 : 0)) / k) : null;
};

// ─────────── المنصات وقدرات كل واحدة في المنتجات ───────────
// أي منصة بيع جديدة = سطر هنا + fromChannel (السحب) + toChannel وPAYLOAD_KEYS (التحديث) + مصدر سحب ومرسِل في products-sync.
// pull: سحب المنتجات والمخزون · push: تحديث الموجود · create: إضافة منتج جديد · auto: السحب المجدول كل 6 ساعات
// singlePrice: المنصة ليها سعر واحد بس (اللي العميل بيدفعه)، فالكتالوج بيتقارن بالسعر بعد الخصم
// fields: إعدادات زيادة للمنصة دي في «الإعدادات» (مش أسرار)
// primary: المتجر الأساسي (المنتج بيروحله زي ما هو من الكتالوج). أي منصة تانية ليها «ربع رحلة»: تجهيز المنتج ليها
//          (العنوان والوصف بصياغة مختلفة والصور والسعر) قبل ما يتضاف. البراند يقدر يغيّر ده من إعدادات المنصة.
export const CAPS = {
  salla: { pull: true, push: true, create: true, auto: true, primary: true },
  woocommerce: { pull: true, push: true, create: true, primary: true },
  trendyol: { pull: true, push: true, create: true, auto: true,
    fields: [{ id: 'deliveryDuration', label: 'مدة التجهيز بالأيام للمنتج الجديد (deliveryDuration)', ltr: true },
      { id: 'cargoProvider', label: 'كود شركة الشحن على ترينديول للمنتج الجديد (اختياري، للسعودية والإمارات)', ltr: true }] },
  noon: { pull: true, push: true, create: true, auto: true,
    fields: [{ id: 'warehouseCode', label: 'كود مستودعك على نون (بس لو بتشحن بنفسك؛ سيبه فاضي لو نون شايلة المخزون FBN)', ltr: true }] },
  amazon: { pull: true, push: true, create: true, auto: true, singlePrice: true,
    fields: [{ id: 'sellerId', label: 'Merchant Token بتاع أمازون (Seller Central ← Settings ← Account Info ← Your Merchant Token). لازم للتحديث والإضافة، السحب شغال من غيره', ltr: true }] },
};
export const PRODUCT_CHANNELS = Object.keys(CAPS);
export const PUSH_CHANNELS = PRODUCT_CHANNELS.filter(c => CAPS[c].push);

// قاعدة السعر لكل منصة (من الإعدادات): زيادة % + مبلغ ثابت + تقريب لأقرب رقم لفوق، وسقف للكمية المعروضة.
// وتعديل خاص للمنتج على منصة واحدة (perChannel) بيغلب القاعدة. ده اللي بيتقارن وبيترفع على المنصة.
export function forChannel(it, channel, opts = {}) {
  const out = { ...it };
  const pct = toNum(opts.markupPct) || 0, add = toNum(opts.markupAdd) || 0, rnd = toNum(opts.roundTo) || 0;
  const adj = v => { const n = toNum(v); if (n == null) return v ?? null; let x = n * (1 + pct / 100) + add; if (rnd > 0) x = Math.ceil(x / rnd - 1e-9) * rnd; return r2(x); };
  if (pct || add || rnd) { out.price = adj(it.price); out.salePrice = adj(it.salePrice); }
  const cap = toNum(opts.qtyMax);
  if (cap != null && out.qty != null && out.qty !== '') out.qty = Math.min(toNum(out.qty) ?? 0, cap);
  const ov = it.perChannel?.[channel] || {};
  for (const k of ['price', 'salePrice', 'qty']) if (ov[k] != null && ov[k] !== '') out[k] = toNum(ov[k]);
  if (ov.off) out.status = 'hidden';
  // المنصة غير الأساسية: العنوان والوصف والصور من تجهيزها (لو اتجهزت أو ليها قالب عنوان)
  if (!isPrimary(channel, opts) && (ov.name || ov.description || ov.images?.length || opts.titleTpl || toNum(opts.maxImages))) {
    const d = channelDraft(it, channel, opts);
    out.name = d.name; out.description = d.description; out.images = d.images;
  }
  if (CAPS[channel]?.singlePrice) { out.price = out.salePrice != null && out.price != null && +out.salePrice < +out.price ? out.salePrice : out.price; out.salePrice = null; }
  return out;
}
// ─────────── «ربع الرحلة»: تجهيز المنتج لمنصة غير المتجر الأساسي ───────────
// إعدادات المنصة: titleTpl (زي «{name} - {brand}»، وأي عمود في الكتالوج أو أعمدة البراند)، maxTitle، minImages، maxImages،
// imageNote (قاعدة الصور للمراجع)، rewrite (الوصف لازم صياغة مختلفة عشان جوجل) + contentRule (تعليمات الصياغة).
// المنتج: perChannel.<منصة> = { name, description, images, price, salePrice, qty, off, prep: { done, at, by }, src: بصمة المحتوى, pending: { fields, at } }
export const isPrimary = (channel, opts = {}) => opts.primary === true || opts.primary === false ? opts.primary : !!CAPS[channel]?.primary;
// منتجات المتجر الأساسي الظاهرة للعميل (مش المخفية) زي ما اتسحبت من المنصة: لأي قسم محتاج «منتجات المتجر» بأقسامه وصوره
export const storefront = (remote = [], settings = {}) => (remote || []).filter(r => r && r.name && r.status !== 'hidden' && isPrimary(r.channel, settings?.channels?.[r.channel] || {}));
const fillTpl = (tpl, it, brandName = '') => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => k === 'brand' ? brandName : text(it[k] ?? it.custom?.[k] ?? ''))
  .replace(/\s+([-|،,])\s*(?=$|[-|،,])/g, '').replace(/^[\s\-|،,]+|[\s\-|،,]+$/g, '').replace(/\s+/g, ' ').trim();
export function channelDraft(it, channel, opts = {}) {
  const ov = it.perChannel?.[channel] || {};
  const name = text(ov.name) || (opts.titleTpl && !isPrimary(channel, opts) ? fillTpl(opts.titleTpl, it, opts.brandName || '') : '') || it.name || '';
  const max = toNum(opts.maxImages);
  const imgs = Array.isArray(ov.images) && ov.images.length ? ov.images : (it.images || []);
  return { name, description: ov.description || it.description || '', images: max ? imgs.slice(0, max) : imgs, rewritten: !!ov.description };
}
// مقاس صور كل منصة (افتراضي، والإعدادات بتغيّره: imageSpec = {w, h, fill, ai}). fill = المنتج واخد قد إيه من الصورة،
// ai = شيل الخلفية بالذكاء الاصطناعي: 'main' للصورة الأولى بس، 'all' للكل، 'off' مفيش (بس تظبيط مقاس وخلفية بيضا للصور اللي خلفيتها بيضا أصلاً).
export const IMG_SPEC = {
  amazon: { w: 2000, h: 2000, fill: 0.85, ai: 'main' },   // الرئيسية خلفية بيضا صافية 255، والمنتج ~85%
  noon: { w: 1320, h: 1800, fill: 0.8, ai: 'main' },      // JPG بس، عرض ≥660، خلفية بيضا للرئيسية
  trendyol: { w: 1200, h: 1800, fill: 0.8, ai: 'off' },   // 2:3
};
export function imageSpec(channel, opts = {}) {
  const d = IMG_SPEC[channel], o = opts.imageSpec || {};
  if (!d && !o.w) return null;
  const n = (v, def, lo, hi) => { const x = toNum(v); return x == null ? def : Math.min(hi, Math.max(lo, x)); };
  const w = Math.round(n(o.w, d?.w ?? 1500, 500, 3000)), h = Math.round(n(o.h, d?.h ?? w, 500, 3000));
  return { w, h, fill: n(o.fill, d?.fill ?? 0.85, 0.5, 1), ai: ['main', 'all', 'off'].includes(o.ai) ? o.ai : (d?.ai || 'off') };
}
export const specSig = sp => sp ? `${sp.w}x${sp.h}@${sp.fill}` : '';
// الصور اتجهزت لمقاس المنصة؟ «🪄 جهّز الصور» بيحفظ imagesFixed (الصور الناتجة) وimagesFor (بصمة المقاس)،
// والصور المختارة كلها لازم تبقى منهم (اختيار جزء منهم أو ترتيبهم عادي).
export const imagesReady = (it, channel, opts = {}) => {
  const sp = imageSpec(channel, opts), ov = it?.perChannel?.[channel] || {};
  if (!sp) return true;
  const fixed = new Set(ov.imagesFixed || []);
  return ov.imagesFor === specSig(sp) && (ov.images || []).length > 0 && ov.images.every(u => fixed.has(u));
};
// اللي ناقص عشان المنتج يبقى جاهز للمنصة دي
export function prepProblems(it, channel, opts = {}) {
  const d = channelDraft(it, channel, opts), out = [];
  const min = toNum(opts.minImages) || 0, maxT = toNum(opts.maxTitle);
  if (!d.name) out.push('مفيش عنوان');
  if (maxT && d.name.length > maxT) out.push(`العنوان ${d.name.length} حرف (الحد ${maxT})`);
  if (d.images.length < Math.max(1, min)) out.push(`الصور ${d.images.length} (محتاج ${Math.max(1, min)} على الأقل)`);
  if (opts.rewrite && !d.rewritten) out.push('الوصف لسه نفس وصف المتجر (محتاج صياغة مختلفة)');
  if (d.images.length && !isPrimary(channel, opts) && !imagesReady(it, channel, opts)) { const sp = imageSpec(channel, opts); out.push(`الصور لسه ماتجهزتش لمقاس المنصة (${sp.w}×${sp.h})`); }
  if (toNum(it.price) == null && toNum(it.perChannel?.[channel]?.price) == null) out.push('مفيش سعر');
  return out;
}
export const prepDone = (it, channel) => !!it?.perChannel?.[channel]?.prep?.done;

// ─────────── يترفع فين؟ والتعديل بعد الرفع ───────────
// منصات البراند المتربطة اللي قسم المنتجات بيشتغل عليها
export const liveChannels = brand => PRODUCT_CHANNELS.filter(t => (brand?.channels || []).some(c => c.type === t && ['live', 'on'].includes(c.status)));
// المنتج متختار للمنصة دي؟ targets.<منصة> = نعم/لا (بيتحدد بعد رحلة المنتج). لسه ماتحددش: المتجر الأساسي بس، أو منصة اتجهز ليها قبل كده
export function wantsOn(it, channel, brand, opts = {}) {
  if (it?.targets) return !!it.targets[channel];
  if (isPrimary(channel, opts) || liveChannels(brand).length < 2) return true;
  const ov = it?.perChannel?.[channel] || {};
  return !!(ov.prep?.done || ov.description || ov.images?.length || ov.listing?.category || ov.listing?.asin);
}
// خلص الرحلة ومتختار للمنصة ولسه مش عليها
export const pendingOn = (items, channel, brand, opts = {}) => (items || []).filter(i => !i.deleted && ['ready', 'live'].includes(i.status)
  && !i.listed?.[channel] && !i.links?.[channel]?.ref && wantsOn(i, channel, brand, opts));
// بصمة المحتوى في الكتالوج (الاسم والوصف والصور). perChannel.<منصة>.src = البصمة اللي المنصة اتجهزت عليها،
// فأي تعديل بعدها بيرجّع المنتج لرحلة المنصة القصيرة (وفي المتجر الأساسي بيستنى الرفع على طول).
const strSig = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return s.length + ':' + h.toString(36); };
// السعر في البصمة بس مايرجّعش لرحلة المنصة: تعديله بيترفع على طول.
const CONTENT = ['name', 'description', 'images'];
export const SRC_FIELDS = [...CONTENT, 'price'];
export const srcSig = it => ({ name: strSig(text(it?.name)), description: strSig(stripHtml(it?.description || '')), images: imagesSig(it?.images), price: [toNum(it?.price), toNum(it?.salePrice)].join('|') });
export function editedSince(it, channel, fields = CONTENT) {
  const was = it?.perChannel?.[channel]?.src;
  if (!was) return [];
  const now = srcSig(it);
  return fields.filter(f => was[f] != null && was[f] !== now[f]);
}
// قبل حفظ تعديل: المنصة اللي مالهاش بصمة بتاخد بصمة المحتوى القديم، عشان التعديل ده يتحسب عليها
export function keepSrc(it, before, channels) {
  const now = srcSig(it);
  if (!before || SRC_FIELDS.every(f => before[f] === now[f])) return it.perChannel;
  const pc = { ...(it.perChannel || {}) };
  for (const c of channels) pc[c] = { ...(pc[c] || {}), src: { ...before, ...(pc[c]?.src || {}) } };
  return pc;
}
// قبل ما منتج مرفوع يدخل تحديث: كل منصة هو عليها بتاخد بصمة المحتوى الحالي، عشان تعديلاته بعد الاعتماد تستنى الرفع عليها
export function pinSrc(it) {
  const on = PRODUCT_CHANNELS.filter(c => it?.links?.[c]?.ref || it?.listed?.[c]);
  if (!on.length) return it?.perChannel || null;
  const now = srcSig(it), pc = { ...(it.perChannel || {}) };
  for (const c of on) pc[c] = { ...(pc[c] || {}), src: { ...now, ...(pc[c]?.src || {}) } };
  return pc;
}
// قيم اتاخدت من المنصة للكتالوج: بصمة المنصة دي بتمشي معاها في الحقول دي بس (مش تعديل مستني يترفع عليها)
export function tookFrom(it, channel, fields = null, before = null) {
  const now = srcSig(it), f = fields ? SRC_FIELDS.filter(x => fields.includes(x) || (x === 'price' && fields.includes('salePrice'))) : SRC_FIELDS;
  const src = { ...(before || {}), ...(it.perChannel?.[channel]?.src || {}), ...Object.fromEntries(f.map(x => [x, now[x]])) };
  return { ...(it.perChannel || {}), [channel]: { ...(it.perChannel?.[channel] || {}), src } };
}
// حالة المنتج على منصة (row من match):
// up مرفوع · hidden مخفي عليها · edit فيه تعديل مارفعش (fields، وfix = محتاج يتظبط بقواعدها الأول) · diff فيه فرق مش من تعديل معروف
// · wait جاهز ومستني الرفع · prep محتاج رحلتها القصيرة · '' مش متختار ليها أو لسه في الرحلة
export function channelState({ item: it, remote, diffs = [] }, channel, brand, opts = {}) {
  const primary = isPrimary(channel, opts), wants = wantsOn(it, channel, brand, opts);
  if (!remote && !it.links?.[channel]?.ref && !it.listed?.[channel]) {
    if (!wants || !['ready', 'live'].includes(it.status)) return { s: '' };
    return { s: primary || (prepDone(it, channel) && !editedSince(it, channel).length) ? 'wait' : 'prep' };
  }
  const off = remote?.status === 'hidden' ? 'hidden' : 'up';
  if (!wants || !remote) return { s: off };
  const has = f => diffs.some(d => d.field === f || (f === 'price' && d.field === 'salePrice'));
  const ed = editedSince(it, channel, SRC_FIELDS), price = ed.includes('price') && has('price') ? ['price'] : [];
  if (CAPS[channel]?.primary) {
    const f = ed.filter(has);
    if (f.length) return { s: 'edit', fields: f, ...(!primary && f.some(x => x !== 'price') ? { fix: true } : {}) };
  } else {
    const fix = ed.filter(f => f !== 'price'), f = [...new Set([...fix, ...(it.perChannel?.[channel]?.pending?.fields || []), ...price])];
    if (f.length) return { s: 'edit', fields: f, ...(fix.length ? { fix: true } : {}) };
  }
  if (off === 'hidden') return { s: off };
  return { s: (primary ? SRC_FIELDS : ['price']).some(has) ? 'diff' : 'up' };
}
// كل اللي مستني على المنصة (جديد أو تعديل)
export const waitingOn = (items, remotes, channel, brand, opts = {}) => match(items.filter(i => !i.deleted), remotes, channel, opts).rows
  .map(r => ({ item: r.item, ...channelState(r, channel, brand, opts) })).filter(x => ['wait', 'prep', 'edit'].includes(x.s));

// السعر على المنصة دي مختلف عن الكتالوج (قاعدة أو تعديل خاص)؟ ساعتها «خد السعر من المنصة» يبوّظ الكتالوج
export const priceAdjusted = (it, channel, opts = {}) => !!(toNum(opts.markupPct) || toNum(opts.markupAdd) || toNum(opts.roundTo) || CAPS[channel]?.singlePrice
  || ['price', 'salePrice'].some(k => it?.perChannel?.[channel]?.[k] != null && it.perChannel[channel][k] !== ''));

// منصات بنقرا منها بس لحد دلوقتي، ومنصات التحديث فيها للموجود بس (الإضافة الجديدة محتاجة تصنيف وخصائص المنصة)
export const NO_PUSH = {};

// ─────────── إضافة منتج جديد على منصة غير المتجر الأساسي ───────────
// كل منصة ليها تصنيفها وماركتها وخصائصها. بتتختار من «🧩 تجهيز» (لكل منتج) أو من إعدادات المنصة (افتراضي لكل المنتجات):
// listing = { category, categoryName, brand, brandName, barcode, asin, attrs: { <خاصية>: قيمة | {id,name} | [..] }, fields: [{id,name,required,lang,multi}] }
// أمازون: category = نوع المنتج (productType)، ولو المنتج موجود على أمازون من بائع تاني يكفي asin (عرض بس من غير محتوى).
const filled = v => v != null && v !== '' && !(Array.isArray(v) && !v.length);
export function listingOf(it, channel, opts = {}) {
  const d = opts.listing || {}, l = it?.perChannel?.[channel]?.listing || {};
  const out = { ...d };
  for (const [k, v] of Object.entries(l)) if (filled(v)) out[k] = v;
  out.attrs = { ...(d.attrs || {}), ...(l.attrs || {}) };
  for (const k of Object.keys(out.attrs)) if (!filled(out.attrs[k])) delete out.attrs[k];
  out.fields = l.category && l.category !== d.category ? (l.fields || []) : (l.fields?.length ? l.fields : d.fields || []);
  return out;
}
export const barcodeOf = (it, L = {}) => text(L.barcode || it.barcode || it.custom?.barcode || it.sku || '') || null;
// الخصايص اللي بنملاها لوحدنا من المنتج نفسه (مش محتاجة تتكتب)
export const AUTO_ATTRS = { amazon: ['item_name', 'brand', 'product_description', 'condition_type', 'purchasable_offer', 'fulfillment_availability', 'merchant_suggested_asin',
  'main_product_image_locator', 'other_product_image_locator_1', 'other_product_image_locator_2', 'other_product_image_locator_3', 'other_product_image_locator_4',
  'other_product_image_locator_5', 'other_product_image_locator_6', 'other_product_image_locator_7', 'other_product_image_locator_8',
  'externally_assigned_product_identifier', 'supplier_declared_has_product_identifier_exemption', 'list_price', 'skip_offer'],
  noon: ['product_title', 'brand', 'partner_sku'], trendyol: [] };
export function listingProblems(it, channel, opts = {}) {
  const L = listingOf(it, channel, opts), out = [];
  if (channel === 'amazon') {
    if (!L.asin && !L.category) out.push('نوع المنتج على أمازون (أو ASIN لو المنتج موجود عليها)');
    if (!L.asin && !L.brand && !L.brandName) out.push('الماركة');
  } else {
    if (!L.category) out.push('التصنيف على المنصة');
    if (!L.brand && !L.brandName) out.push('الماركة');
  }
  if (channel === 'trendyol' && !barcodeOf(it, L)) out.push('الباركود');
  if (!(channel === 'amazon' && L.asin)) {
    const auto = new Set(AUTO_ATTRS[channel] || []);
    for (const f of L.fields || []) if (f.required && !auto.has(f.id) && !filled(L.attrs[f.id])) out.push(`خاصية «${f.name || f.id}»`);
  }
  return out;
}
const attrVals = v => [].concat(v).filter(filled);
const valId = v => v && typeof v === 'object' ? v.id : v;
const valName = v => v && typeof v === 'object' ? (v.name ?? v.id) : v;
// جسم الإنشاء لكل منصة. it هنا بعد forChannel (السعر بقاعدة المنصة والعنوان والوصف والصور من التجهيز)
export const toCreate = {
  trendyol(it, L, opts = {}) {
    const p = toChannel.trendyol(it, opts);
    const attributes = Object.entries(L.attrs || {}).flatMap(([k, v]) => attrVals(v).map(x => x && typeof x === 'object'
      ? { attributeId: +k, attributeValueId: +x.id } : { attributeId: +k, customAttributeValue: String(x) }));
    return {
      barcode: barcodeOf(it, L), title: text(it.name).slice(0, 100), productMainId: String(it.sku || barcodeOf(it, L)).slice(0, 40), brandId: +L.brand, categoryId: +L.category,
      quantity: p.quantity ?? 0, stockCode: String(it.sku || '').slice(0, 100), listPrice: p.listPrice, salePrice: p.salePrice, vatRate: toNum(opts.taxPct) || 0,
      description: it.description || text(it.name), images: (it.images || []).slice(0, 8).map(url => ({ url })), attributes,
      ...(toNum(opts.deliveryDuration) ? { deliveryOption: { deliveryDuration: toNum(opts.deliveryDuration) } } : {}),
      ...(opts.cargoProvider ? { cargoProviders: [String(opts.cargoProvider)] } : {}),
      ...(toNum(L.shipmentAddressId || opts.shipmentAddressId) ? { shipmentAddressId: toNum(L.shipmentAddressId || opts.shipmentAddressId) } : {}),
      ...(toNum(L.returningAddressId || opts.returningAddressId) ? { returningAddressId: toNum(L.returningAddressId || opts.returningAddressId) } : {}),
    };
  },
  // أمازون: putListingsItem. marketplaceId/currency/lang من السيرفر
  amazon(it, L, { taxPct = 0, marketplaceId, currency = 'SAR', lang = 'ar_AE' } = {}) {
    const p = toChannel.amazon(it, { taxPct });
    const mk = o => ({ ...o, marketplace_id: marketplaceId });
    const attrs = {
      condition_type: [mk({ value: L.condition || 'new_new' })],
      purchasable_offer: [mk({ currency, audience: 'ALL', our_price: [{ schedule: [{ value_with_tax: p.price }] }] })],
      fulfillment_availability: [{ fulfillment_channel_code: 'DEFAULT', quantity: p.quantity ?? 0 }],
    };
    if (L.asin) {
      attrs.merchant_suggested_asin = [mk({ value: String(L.asin).trim() })];
      return { _sku: String(it.sku), productType: L.category || 'PRODUCT', requirements: 'LISTING_OFFER_ONLY', attributes: attrs };
    }
    const meta = new Map((L.fields || []).map(f => [f.id, f]));
    Object.assign(attrs, {
      item_name: [mk({ value: text(it.name), language_tag: lang })],
      brand: [mk({ value: text(L.brandName || L.brand), language_tag: lang })],
      product_description: [mk({ value: stripHtml(it.description || it.name).slice(0, 2000), language_tag: lang })],
    });
    const imgs = it.images || [];
    if (imgs[0]) attrs.main_product_image_locator = [mk({ media_location: imgs[0] })];
    imgs.slice(1, 9).forEach((u, i) => { attrs[`other_product_image_locator_${i + 1}`] = [mk({ media_location: u })]; });
    const code = text(L.barcode || it.barcode || it.custom?.barcode || '');
    if (/^\d{8,14}$/.test(code)) attrs.externally_assigned_product_identifier = [mk({ type: code.length === 12 ? 'upc' : 'ean', value: code })];
    else attrs.supplier_declared_has_product_identifier_exemption = [mk({ value: true })];
    for (const [k, v] of Object.entries(L.attrs || {})) {
      const f = meta.get(k) || {};
      attrs[k] = attrVals(v).map(x => mk({ value: valId(x), ...(f.lang ? { language_tag: lang } : {}) }));
    }
    return { _sku: String(it.sku), productType: L.category, requirements: 'LISTING', attributes: attrs };
  },
  // نون: Content API UpsertProduct (المحتوى) وبعده السعر (pricing) بيتبعت لوحده
  noon(it, L, { taxPct = 0 } = {}) {
    const meta = new Map((L.fields || []).map(f => [f.id, f]));
    const loc = (v, f) => f?.lang ? [{ value: v, language: 'LANGUAGE_AR' }] : [{ value: v }];
    const attributes = { product_title: { values: [{ value: text(it.name), language: 'LANGUAGE_AR' }] } };
    const descKey = (L.fields || []).find(f => /description/i.test(f.id) && !filled(L.attrs?.[f.id]))?.id;
    if (descKey && it.description) attributes[descKey] = { values: loc(stripHtml(it.description).slice(0, 4000), meta.get(descKey)) };
    for (const [k, v] of Object.entries(L.attrs || {})) attributes[k] = { values: attrVals(v).flatMap((x, i) => loc(valName(x), meta.get(k)).map(o => ({ ...o, ...(attrVals(v).length > 1 ? { sort: i + 1 } : {}) }))) };
    return { product: { skus: [{ partner_sku: String(it.sku) }], brand: text(L.brandName || L.brand), category: L.category,
      images: (it.images || []).slice(0, 8).map((url, i) => ({ url, sort: i + 1 })), attributes }, price: toChannel.noon(it, { taxPct }) };
  },
};
// خطة الرفع لمنتج واحد على منصة: إنشاء ولا تحديث الحقول اللي اتغيرت ولا مفيش حاجة.
// remote = نسخته على المنصة لو موجود. opts: taxPct, categoryId, brandRef, hidden, allowLoss
export function planPush(type, it, remote, opts = {}) {
  // اللينكات للمتجر الأساسي بس (الأسواق بترفض لينكات بره في الوصف)
  const L = isPrimary(type, opts) && !opts.only ? withLinks(it) : { it, missing: [] };
  const p = planOne(type, L.it, remote, opts);
  if (L.missing.length && ['create', 'update'].includes(p.action)) p.warn = [p.warn, `لينك الهيبرة ماتحطش (الكلمة مش في الوصف): ${L.missing.join('، ')}`].filter(Boolean).join(' · ');
  return p;
}
const altsFor = it => { const alts = altsOf(it); return alts.length ? { alts } : {}; };
function planOne(type, it, remote, opts) {
  const to = toChannel[type];
  if (!to) return { action: 'skip', reason: NO_PUSH[type] || 'المنصة دي لسه مش مدعومة للرفع' };
  if (opts.only && isVariant(it, type)) return { action: 'skip', reason: 'خيار جوه منتج' };
  if (isVariant(it, type)) return planVariant(type, it, opts);
  it = forChannel(it, type, opts); // قاعدة سعر المنصة + التعديل الخاص بالمنتج عليها
  if (!remote && opts.only) return { action: 'skip', reason: 'مش على المنصة' };
  if (!remote && !CAPS[type]?.create) return { action: 'blocked', problems: ['الإضافة الجديدة على المنصة دي لسه مش متاحة من هنا (التحديث للموجود بس)'] };
  if (!remote && toCreate[type]) {
    const pr = [...(isPrimary(type, opts) || prepDone(it, type) ? [] : [`لسه ماتجهّزش للمنصة دي (من «🧩 تجهيز»)`]), ...listingProblems(it, type, opts), ...problems(it, { create: true, allowLoss: opts.allowLoss || it.allowLoss, rule: opts.rule })];
    if (pr.length) return { action: 'blocked', problems: [...new Set(pr)] };
    return { action: 'create', payload: toCreate[type](it, listingOf(it, type, opts), opts) };
  }
  if (!remote) {
    const pr = problems(it, { create: true, allowLoss: opts.allowLoss || it.allowLoss, rule: opts.rule });
    // سلة بترفض المنتج الجديد من غير وزن (422 weight)
    if (type === 'salla' && newWeight(it, opts.defaults) == null) pr.push('مفيش وزن (سلة بتشترطه للمنتج الجديد)');
    if (pr.length) return { action: 'blocked', problems: pr };
    return { action: 'create', payload: clean(to(it, { ...opts, create: true })), ...(type === 'salla' && it.images?.length ? { images: { add: it.images, remove: [], ...altsFor(it) } } : {}) };
  }
  // الموجود على المنصة: الربح بالسالب مايقفلش التحديث، بيعدّي بتحذير (الجديد بس هو اللي بيتقفل)
  const pr = problems(it, { allowLoss: true });
  if (pr.length) return { action: 'blocked', problems: pr, ref: remote.ref };
  const lossWarn = !(opts.allowLoss || it.allowLoss) && problems(it, { rule: opts.rule }).includes('ربح بالسالب') ? `ربح بالسالب (${profit(it, 15, opts.rule)})` : null;
  // سلة: الإظهار/الإخفاء ليه أمر لوحده (POST products/{id}/status)، فبيتبعت بعد التحديث
  const all = diff(it, remote);
  // منتج اتعلّم «نفدت الكمية» على سلة وكميته في الكتالوج مفتوحة أو صفر: الرفع مايرجّعهوش متاح
  const soldOut = remote.status === 'out' && it.status !== 'hidden' && !(toNum(it.qty) > 0);
  const statusTo = !soldOut && (!opts.only || opts.only.includes('status')) && type === 'salla' && all.some(d => d.field === 'status') ? (it.status === 'hidden' ? 'hidden' : 'sale') : null;
  // سلة: الصور الجديدة بتترفع واحدة واحدة وبعدين القديمة بتتمسح (عشان المنتج مايفضلش من غير صور)
  const images = !opts.only && type === 'salla' && all.some(d => d.field === 'images') ? { add: it.images, remove: (remote.imageIds || []).filter(Boolean), ...altsFor(it) } : null;
  // only: تحديث حقول معيّنة بس (زي الكمية من «مخزون واحد»)
  const changes = all.filter(d => PAYLOAD_KEYS[type][d.field] || (statusTo && d.field === 'status') || (images && d.field === 'images')).filter(d => !opts.only || opts.only.includes(d.field));
  if (!changes.length) return { action: 'same', ref: remote.ref };
  const full = clean(to(it, { ...opts, create: false }));
  const keys = new Set([...changes.flatMap(d => PAYLOAD_KEYS[type][d.field] || []), ...ALWAYS[type]]);
  const payload = Object.fromEntries(Object.entries(full).filter(([k]) => keys.has(k)));
  // القسم: بنضيف القسم الجديد على أقسام المنتج اللي على المنصة (مش بنشيلها)
  if (payload.categories && remote.categories?.length) {
    const ids = [...new Set([...remote.categories.map(c => String(c.id)), ...catIds(opts.categoryId)])];
    payload.categories = type === 'salla' ? ids.map(Number) : ids.map(id => ({ id: +id }));
  }
  if (!payload.categories && keys.has('categories')) delete payload.categories;
  return { action: 'update', ref: remote.ref, changes, payload, ...(statusTo ? { statusTo } : {}), ...(images ? { images } : {}), ...(lossWarn ? { warn: lossWarn } : {}) };
}
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

// أقسام من رقم الكود: سطر في إعداد الأقسام زي «Oud_001-005=1550780995» (الكود من 1 لـ 5 بياخد القسم ده كمان)
export function skuCategories(manual = '', sku = '') {
  const m = String(sku || '').trim().match(/^([A-Za-z]+)[_-]?0*(\d+)$/);
  if (!m) return [];
  const out = [];
  for (const line of String(manual || '').split(/\n|،|,/)) {
    const [k, v] = line.split('=').map(x => text(x));
    const r = k && v && k.match(/^([A-Za-z]+)[_-]?0*(\d+)\s*-\s*(?:[A-Za-z]+[_-]?)?0*(\d+)$/);
    if (r && r[1].toLowerCase() === m[1].toLowerCase() && +m[2] >= +r[2] && +m[2] <= +r[3]) out.push(v);
  }
  return out;
}

// اسم القسم ممكن يبقى مسار «الأب › الابن»: الاسم كامل، وبعده آخر جزء (القسم نفسه)
export const catNames = name => { const full = text(name), parts = full.split(/\s*[›>]\s*/).map(text).filter(Boolean); return [...new Set([full, parts[parts.length - 1]].filter(Boolean))]; };
export const categoryIdOf = (index, name) => { for (const n of catNames(name)) if (index.get(n)) return index.get(n); return null; };
// القسم بالاسم ← رقمه على المنصة: من الإعدادات (اسم=رقم) الأول، وبعده من أقسام المنتجات اللي اتسحبت.
// tree = شجرة أقسام المتجر: عشان القسم الفاضي (لسه مفيهوش منتجات) يتعرف. الاسم المكرر في الشجرة بيتعرف بالمسار «الأب › الابن» بس.
export function categoryIndex(remotes, manual = '', tree = []) {
  const m = new Map();
  for (const r of remotes) for (const c of r.categories || []) if (c.name && !m.has(text(c.name))) m.set(text(c.name), c.id);
  const names = new Map((tree || []).map(c => [String(c.id), text(c.name)])), count = {};
  for (const n of names.values()) count[n] = (count[n] || 0) + 1;
  for (const c of tree || []) {
    const n = text(c.name), up = names.get(String(c.parent)); if (!n) continue;
    if (up) m.set(`${up} › ${n}`, String(c.id));
    if (count[n] === 1 && !m.has(n)) m.set(n, String(c.id));
  }
  for (const line of String(manual || '').split(/\n|،|,/)) {
    const [k, v] = line.split('=').map(x => text(x));
    if (k && v) m.set(k, v);
  }
  return m;
}

// ─────────── الاستيراد من المنصة للكتالوج ───────────
// منتج المنصة ← صف كتالوج. لو المنتج موجود في الكتالوج، الحقول المختارة بس هي اللي بتتاخد من المنصة.
export function importRow(remote, existing = null, fields = null) {
  const take = fields || [...new Set(COMPARE.concat(['sku', 'tags', 'seoSlug']))];
  const base = existing ? { ...existing } : { sku: remote.sku || `${remote.channel}_${remote.ref}`, status: remote.status === 'hidden' ? 'hidden' : 'live', custom: {} };
  // الفاضي على المنصة مابيمسحش اللي في الكتالوج، إلا لو الحقل اتختار بالاسم
  for (const f of take) if (remote[f] !== undefined && (remote[f] != null || (existing && fields))) base[f] = remote[f];
  if (!base.sku) base.sku = `${remote.channel}_${remote.ref}`;
  base.links = { ...(existing?.links || {}), [remote.channel]: { ...(existing?.links?.[remote.channel] || {}), ref: String(remote.ref), url: remote.url || null,
    ...(take.includes('images') ? { imagesSig: imagesSig(base.images) } : {}) } };
  return base;
}

// ─────────── ربط بالجملة: منتجات المنصة اللي أكوادها غير الكتالوج (زي أكواد أمازون التلقائية) ───────────
// المساعد بيقترح لكل منتج على المنصة منتج من الكتالوج (بالاسم والحجم والسعر)، والمسؤول بيراجع ويوافق مرة واحدة.
// سطر الرد: «رقم المنصة | كود الكتالوج أو - | الثقة 0-100 | السبب»
export function matchPrompt(remotes, items) {
  const r = remotes.map(x => `${x.ref} | ${text(x.name)} | ${x.price ?? ''}`).join('\n');
  const c = items.map(x => `${x.sku} | ${text(x.name)} | ${x.price ?? ''}${x.salePrice != null ? '/' + x.salePrice : ''}${x.weight ? ' | ' + x.weight : ''}`).join('\n');
  return `منتجات المنصة (رقم | الاسم | السعر):\n${r}\n\nمنتجات الكتالوج (الكود | الاسم | السعر/بعد الخصم | الوزن):\n${c}`;
}
export const MATCH_SYSTEM = 'إنت بتطابق منتجات متجر على منصة بيع (أساميها ممكن تكون إنجليزي أو عربي أو مكتوبة بشكل تاني) مع كتالوج نفس المتجر. لكل منتج منصة رجّع سطر واحد بالشكل ده بالظبط: رقم المنصة | كود الكتالوج | الثقة من 0 لـ 100 | سبب قصير. لو مفيش منتج مطابق اكتب - مكان الكود. خلي بالك من الحجم والوزن (3 تولة غير 6 تولة، 12 مل غير 50 مل) والنوع (عود غير دهن غير بخور). ماتستخدمش نفس كود الكتالوج لمنتجين إلا لو هما فعلاً نفس المنتج. رجّع السطور بس من غير أي كلام تاني.';
export function parseMatches(out, remotes, items) {
  const refs = new Set(remotes.map(r => String(r.ref)));
  const bySku = new Map(items.map(i => [skuKey(i.sku), i]));
  const res = new Map();
  for (const line of String(out || '').split(/\n/)) {
    const parts = line.split('|').map(x => x.trim().replace(/^[-*•\s]+(?=\S)/, ''));
    if (parts.length < 2 || !refs.has(parts[0])) continue;
    const it = parts[1] && parts[1] !== '-' ? bySku.get(skuKey(parts[1])) : null;
    res.set(parts[0], { ref: parts[0], sku: it?.sku || null, id: it?.id || null, confidence: it ? Math.max(0, Math.min(100, Math.round(toNum(parts[2]) ?? 50))) : 0, why: parts[3] || '' });
  }
  return remotes.map(r => res.get(String(r.ref)) || { ref: String(r.ref), sku: null, id: null, confidence: 0, why: '' });
}
