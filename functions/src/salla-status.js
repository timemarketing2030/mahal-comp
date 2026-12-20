// حالة منتجات المنصة لتطبيق المنتجات القديم (بدل ملف salla.json اللي كانت بتكتبه مهمة Claude كل يوم).
// المصدر: نسخة منتجات المنصة اللي بيسحبها قسم المنتجات (m/products/remote) — قراءة بس، من غير أي طلب لسلة هنا.
// الشكل اللي التطبيق القديم مستنيه: { "<SKU>": { id, status: "منشور" | "مسودة", url, img } }

// صف واحد من m/products/remote → سطور الخريطة (المنتج نفسه + كل خيار ليه SKU لوحده، تحت بيانات المنتج الأب)
export function statusRows(p) {
  if (!p || !p.ref) return [];
  const id = Number(p.ref) || p.ref;
  const row = { id, status: (p.rawStatus ? p.rawStatus === 'sale' : p.status === 'live') ? 'منشور' : 'مسودة', url: p.url || '', img: (p.images && p.images[0]) || '' };
  const skus = [p.sku, ...(p.variants || []).map(v => v && v.sku)].map(s => String(s || '').trim()).filter(Boolean);
  return [...new Set(skus)].map(sku => [sku, row]);
}

// لو نفس الـ SKU على أكتر من منتج: المنشور يكسب، وبعده الأحدث رقمًا (نفس سلوك الملف القديم تقريبًا)
export function statusMap(products) {
  const out = {};
  for (const p of products) {
    for (const [sku, row] of statusRows(p)) {
      const had = out[sku];
      if (!had || (had.status !== 'منشور' && row.status === 'منشور') || (had.status === row.status && Number(row.id) > Number(had.id))) out[sku] = row;
    }
  }
  return Object.fromEntries(Object.keys(out).sort().map(k => [k, out[k]]));
}

export async function sallaStatusFor(db, WS, brandId) {
  const snap = await db.collection(`${WS}/brands/${brandId}/m/products/remote`).get();
  const docs = snap.docs.filter(d => d.id.startsWith('salla_')).map(d => d.data());
  const pull = (await db.doc(`${WS}/brands/${brandId}/m/products/config/pull_salla`).get()).data() || {};
  const at = pull.at?.toDate ? pull.at.toDate().toISOString() : pull.at || null;
  return { at, count: docs.length, map: statusMap(docs) };
}

