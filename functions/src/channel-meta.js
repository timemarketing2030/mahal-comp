// تصنيفات وماركات وخصائص كل منصة (لـ «🧩 تجهيز» وإعدادات المنصة)، ومعاينة أمازون قبل الإضافة.
// القراية بس هنا؛ الإضافة نفسها من productsPush.
import * as P from './products.js';
import { channelOf, chOpts, loadSettings, loadCatalog } from './products-sync.js';
import { trendyolCategories, trendyolAttributes, trendyolBrands, trendyolAddresses, amazonProductTypes, amazonProductTypeFields, amazonCatalogSearch,
  amazonPutListing, noonSession, noonCategories, noonCategoryAttributes } from './marketplaces.js';

const norm = x => String(x || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const search = (list, q, n = 60) => { const w = norm(q).split(/\s+/).filter(Boolean); return (w.length ? list.filter(x => w.every(t => norm(x.name).includes(t) || norm(x.id).includes(t))) : list).slice(0, n); };

export async function channelMeta(db, WS, brandId, channel, op, q = '', itemId = null) {
  const B = `${WS}/brands/${brandId}`;
  const brand = (await db.doc(B).get()).data();
  const { s } = await channelOf(db, WS, brand, channel);
  q = String(q || '').trim();
  if (channel === 'trendyol') {
    if (op === 'categories') return search(await trendyolCategories(s), q);
    if (op === 'attributes') return trendyolAttributes(s, q);
    if (op === 'brands') return q.length < 2 ? [] : trendyolBrands(s, q);
    if (op === 'addresses') return trendyolAddresses(s);
  }
  if (channel === 'amazon') {
    if (op === 'categories') return q.length < 2 ? [] : amazonProductTypes(s, q);
    if (op === 'attributes') { const auto = new Set(P.AUTO_ATTRS.amazon); return (await amazonProductTypeFields(s, q)).filter(f => !auto.has(f.id)); }
    if (op === 'catalog') return q.length < 2 ? [] : amazonCatalogSearch(s, q);
    if (op === 'validate') {
      const settings = await loadSettings(db, B);
      const opts = { ...chOpts(settings, 'amazon', s), brandName: brand.name };
      const seller = String(opts.sellerId || '').trim();
      if (!seller) throw new Error('اكتب Merchant Token بتاع أمازون في إعداداتها الأول.');
      const [it] = await loadCatalog(db, B, [String(itemId || '')]);
      if (!it) throw new Error('المنتج مش موجود.');
      const f = P.forChannel(it, 'amazon', opts);
      const miss = P.listingProblems(f, 'amazon', opts);
      if (miss.length) return { status: 'INVALID', errors: miss.map(m => 'ناقص: ' + m), warnings: [] };
      const { _sku, ...body } = P.toCreate.amazon(f, P.listingOf(f, 'amazon', opts), opts);
      return amazonPutListing(s, seller, _sku, body, true);
    }
  }
  if (channel === 'noon') {
    const ses = await noonSession(s);
    if (op === 'categories') return search(await noonCategories(ses), q);
    if (op === 'attributes') { const auto = new Set(P.AUTO_ATTRS.noon); return (await noonCategoryAttributes(ses, q)).filter(f => !auto.has(f.id)); }
  }
  throw new Error('الطلب ده مش متاح للمنصة دي.');
}
