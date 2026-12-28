// تعديل عنوان ووصف السيو لمنتج على المتجر نفسه من داش السيو (seoEdit). لأي براند متجره سلة أو ووكومرس.
// ومعاهم رابط الصفحة ووصف الصور. بيبعت اللي اتغيّر بس، ومابيلمسش السعر ولا المخزون، وبيحفظ القيم القديمة عشان الترجيع.
import * as P from './products.js';

export const SEO_STORES = ['salla', 'woocommerce'];
export const LIMITS = { title: 200, desc: 500, alt: 250 }; // حد أمان بس؛ الطول المظبوط (rules.seo) تنبيه في الشاشة
const oneLine = s => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
// آخر جزء من اللينك، مفكوك
const slugKey = s => { let x = String(s ?? '').trim(); try { x = decodeURIComponent(x); } catch { /* رابط متكسّر */ } return x.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '').split('/').pop().toLowerCase(); };
const slugIn = s => slugKey(oneLine(s)).replace(/[\s_]+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 120);
// القيم: title وdesc دايمًا، وslug (رابط الصفحة) وalts ({رقم الصورة: وصفها}) لو مبعوتين
export const cleanSeo = v => ({ title: oneLine(v?.title).slice(0, LIMITS.title), desc: oneLine(v?.desc).slice(0, LIMITS.desc),
  ...(v?.slug != null ? { slug: slugIn(v.slug) } : {}), ...(v?.alts ? { alts: Object.fromEntries(Object.entries(v.alts).filter(([k]) => /^\d{1,15}$/.test(k)).slice(0, 40).map(([k, a]) => [k, oneLine(a).slice(0, LIMITS.alt)])) } : {}) });
// الرابط اللي ماتلمسش في الشاشة بيفضل زي ما هو على المتجر من غير تنضيف
export const keepSlug = (v, before, typed) => typed != null && String(typed).trim() === String(before?.slug || '').trim() ? (({ slug, ...x }) => x)(v) : v;
const altsDiff = (a, b) => Object.keys(b || {}).filter(k => k in (a || {}) && oneLine(a[k]) !== oneLine(b[k]));
// الحقول اللي مختلفة فعلًا بين a وb (اللي مش موجود في b مابيتقارنش)
export const changedSeo = (a, b) => [oneLine(a?.title) !== oneLine(b?.title) && 'title', oneLine(a?.desc) !== oneLine(b?.desc) && 'desc',
  b?.slug != null && slugKey(a?.slug) !== slugKey(b.slug) && 'slug', altsDiff(a?.alts, b?.alts).length > 0 && 'alts'].filter(Boolean);
export const sameSeo = (a, b) => !changedSeo(a, b).length;

// إضافة السيو على ووكومرس: من الـ namespaces اللي الموقع بيعلنها في wp-json
export const SEO_PLUGINS = {
  rankmath: { ns: /^rankmath\//, title: 'rank_math_title', desc: 'rank_math_description' },
  yoast: { ns: /^yoast\//, title: '_yoast_wpseo_title', desc: '_yoast_wpseo_metadesc' },
};
export const pluginOf = namespaces => Object.keys(SEO_PLUGINS).find(k => (namespaces || []).some(n => SEO_PLUGINS[k].ns.test(n))) || null;

// fields: الحقول اللي اتغيّرت بس. raw = المنتج زي ما هو على المتجر دلوقتي (لترتيب الصور)
export function seoPayload(store, v, plugin, fields = ['title', 'desc'], raw = {}) {
  const has = f => fields.includes(f);
  if (store === 'salla') {
    if (has('alts')) throw new Error('سلة مابتسمحش بتعديل وصف الصور من بره المتجر.');
    return { ...(has('title') || has('desc') ? { metadata_title: v.title, metadata_description: v.desc } : {}), ...(has('slug') ? { metadata_url: v.slug } : {}) };
  }
  const k = SEO_PLUGINS[plugin], meta = [];
  if (has('title') || has('desc')) {
    if (!k) throw new Error('مش لاقي إضافة سيو معروفة (Rank Math أو Yoast) على الموقع.');
    meta.push({ key: k.title, value: v.title }, { key: k.desc, value: v.desc });
  }
  // ووكومرس بياخد قايمة الصور كاملة: كل الصور بنفس ترتيبها، والوصف بيتغيّر للي اتعدّل بس
  return { ...(meta.length ? { meta_data: meta } : {}), ...(has('slug') ? { slug: v.slug } : {}),
    ...(has('alts') ? { images: (raw.images || []).filter(i => +i.id > 0).map(i => ({ id: i.id, ...(v.alts[i.id] != null ? { alt: v.alts[i.id] } : {}) })) } : {}) };
}
// القيم من رد المتجر. ووكومرس: من الإضافة الشغالة بس (ممكن يكون فيه بواقي إضافة قديمة)
export function seoOf(store, raw, plugin) {
  if (store === 'salla') return { title: raw.metadata?.title || '', desc: raw.metadata?.description || '', slug: raw.metadata?.url || '' };
  const k = SEO_PLUGINS[plugin], meta = Object.fromEntries((raw.meta_data || []).map(m => [m.key, m.value]));
  return { title: String(meta[k?.title] || ''), desc: String(meta[k?.desc] || ''), slug: slugKey(raw.slug), alts: Object.fromEntries((raw.images || []).filter(i => +i.id > 0).map(i => [String(i.id), i.alt || ''])) };
}

// io = { read(ref), write(ref, payload) }
export async function writeSeo(io, { store, ref, plugin, values, before }) {
  const live = await io.read(ref), now = seoOf(store, live, plugin);
  // حد غيّرها من المتجر بعد ما الشاشة اتفتحت: مانكتبش فوقه
  if (before && !sameSeo(now, before)) { const e = new Error('العنوان أو الوصف اتغيّر على المتجر بعد ما فتحت التعديل. افتحه تاني وشوف الجديد.'); e.conflict = true; throw e; }
  if (sameSeo(now, values)) return { before: now, after: now, same: true };
  if (values.slug === '' && now.slug) throw new Error('رابط الصفحة ماينفعش يبقى فاضي.');
  const payload = seoPayload(store, values, plugin, changedSeo(now, values), live);
  try { await io.write(ref, payload); } catch (e) {
    // سلة ساعات بتطلب الاسم والسعر مع أي تحديث: بنبعت نفس قيمهم اللي على المتجر دلوقتي
    if (store !== 'salla' || !/\b422\b/.test(e.message)) throw e;
    const price = live.regular_price?.amount || live.price?.amount;
    if (!live.name || !price) throw e;
    await io.write(ref, { ...payload, name: live.name, price });
  }
  const raw = await io.read(ref), after = seoOf(store, raw, plugin);
  if (!sameSeo(after, values)) throw new Error('المتجر استلم التعديل بس القيمة مارجعتش زي ما اتكتبت. راجع صفحة المنتج قبل ما تعيد.');
  return { before: now, after, url: store === 'woocommerce' ? raw.permalink || null : null };
}

export const remotePatch = v => ({ seoTitle: v.title || null, seoDesc: v.desc || null, ...(v.slug ? { seoSlug: v.slug } : {}) });
// نفس تعديل السيو في الكتالوج، عشان رفع المنتج بعد كده مايرجّعش القديم
export const catalogOf = (docs, store, ref) => docs.filter(d => !d.deleted && String(d.links?.[store]?.ref ?? '') === String(ref));
export const storeOf = brand => (brand?.channels || []).map(c => c.type).find(t => SEO_STORES.includes(t)) || null;
export const canEditSeo = role => role === 'seo' || role === 'manager';
export const viewOf = (store, raw) => ({ name: P.stripHtml(raw.name || ''), images: store === 'woocommerce' ? (raw.images || []).filter(i => +i.id > 0).map(i => ({ id: String(i.id), src: i.src })) : [] });
