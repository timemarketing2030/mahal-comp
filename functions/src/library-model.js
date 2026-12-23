// صور المنتجات جوه مكتبة الاستوديو (منطق صافي، بيستخدمه السيرفر والواجهة والتجريبي):
// منتجات المتجر الأساسي + منتجات الكتالوج اللي لسه مانزلتش، بصورها وقسمها بس. المنتج اللي ليه صور جديدة في الكتالوج بيعرضها هي بس. من غير أسعار ولا تكلفة ولا كميات.
const key = s => String(s || '').trim().toLowerCase();
const ok = u => typeof u === 'string' && /^https:\/\//.test(u);
const pics = (...lists) => [...new Set(lists.flatMap(l => (Array.isArray(l) ? l : []).map(i => typeof i === 'string' ? i : i?.url).filter(ok)))].slice(0, 30);
export const NO_CAT = 'من غير قسم';
const cat = c => String(c || '').split('›').pop().trim() || NO_CAT;

export function productImages({ items = [], remotes = [], home = null } = {}) {
  const alive = items.filter(i => !i.deleted && !i.variantOf), used = new Set(), out = [];
  const byRef = new Map(alive.filter(i => home && i.links?.[home]?.ref).map(i => [String(i.links[home].ref), i]));
  const bySku = new Map(alive.filter(i => i.sku).map(i => [key(i.sku), i]));
  for (const r of home ? remotes.filter(r => r.channel === home && !r.deleted) : []) {
    const it = byRef.get(String(r.ref)) || (r.sku ? bySku.get(key(r.sku)) : null) || null;
    if (it) used.add(it.id);
    // «المتجدد» = مرحلة الصور في رحلة المنتج خلصت، أو صور الكتالوج/الرحلة بقت غير صور المتجر. صوره الجديدة بتتعرض هي بس (own)، وصور المتجر القديمة في old.
    // لو الجديدة مش متسجلة روابط (على الدرايف بس) بتتعرض صور المتجر ومعاها فولدر الدرايف.
    const store = pics(r.images), differs = l => l.length && !(l.length === store.length && l.every(u => store.includes(u))), mine = pics(it?.images), jr = pics(it?.journey?.data?.images);
    const fresh = differs(mine) ? mine : differs(jr) ? jr : [], isFresh = !!fresh.length || it?.journey?.steps?.images?.done === true, images = fresh.length ? fresh : store, old = fresh.length ? store.filter(u => !fresh.includes(u)) : [];
    if (images.length) out.push({ fresh: isFresh, own: !!fresh.length, old, id: `${home}_${r.ref}`, sku: String(r.sku || it?.sku || ''), name: String(r.name || it?.name || ''), category: cat(r.category || it?.category), images, folder: ok(it?.imagesFolder) ? it.imagesFolder : '', hidden: r.status === 'hidden' });
  }
  // في الكتالوج ولسه مانزلش المتجر (في الرحلة أو جاهز للرفع)
  for (const it of alive) { if (used.has(it.id)) continue; const images = pics(it.images, it.journey?.data?.images);
    if (images.length) out.push({ id: String(it.id), sku: String(it.sku || ''), name: String(it.name || ''), category: cat(it.category), images, folder: ok(it.imagesFolder) ? it.imagesFolder : '', soon: true, fresh: true, own: true, old: [] }); }
  return out.sort((a, b) => a.category.localeCompare(b.category, 'ar') || a.name.localeCompare(b.name, 'ar'));
}
// أقسام المتجر كفولدرات: [{ key, label, products }] و«من غير قسم» في الآخر
export function productCats(products) {
  const m = new Map();
  for (const p of products) { if (!m.has(p.category)) m.set(p.category, { key: p.category, label: p.category, products: [] }); m.get(p.category).products.push(p); }
  return [...m.values()].sort((a, b) => (a.key === NO_CAT) - (b.key === NO_CAT) || b.products.length - a.products.length || a.label.localeCompare(b.label, 'ar'));
}
export const matchProduct = (p, q) => !q || [p.name, p.sku, p.category].join(' ').toLowerCase().includes(String(q).toLowerCase());
