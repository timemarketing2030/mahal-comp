// صورة منتج الطلب من نسخة المنصة في قسم المنتجات (m/products/remote) أو الكتالوج (items).
// نفس ترتيب imageDocs/imageQueries في src/modules/order-items.js (الاختبار بيتأكد إنهم زي بعض). هنا للي بيشوف الطلب من السيرفر من غير دور في المنتجات.
import { itemId } from './products.js';

const okUrl = u => typeof u === 'string' && /^https:\/\//.test(u);
const idOk = id => !!id && !/\//.test(id);
export function imageDocs(channel, i) {
  const ids = [...new Set([i?.productRef, i?.sku].filter(Boolean).map(v => `${channel}_${v}`))].filter(idOk).map(id => ['remote', id]);
  if (i?.sku && idOk(itemId(i.sku))) ids.push(['items', itemId(i.sku)]);
  return ids;
}
export function imageQueries(channel, i) {
  const q = [], name = String(i?.nameOrig || i?.name || '').trim(), base = name.replace(/\s+[-–]\s+[^-–]*$/, '');
  for (const v of new Set([i?.productRef, i?.sku].filter(Boolean))) q.push(['items', `links.${channel}.ref`, String(v)]);
  if (i?.sku) q.push(['remote', 'sku', i.sku]);
  for (const n of new Set([name, base].filter(Boolean))) q.push(['remote', 'name', n]);
  return q;
}
const pics = docs => [...new Set(docs.filter(d => d && !d.deleted).map(d => (d.images || []).find(okUrl)).filter(Boolean))];

export async function itemImages(db, brandPath, channel, i) {
  const col = c => db.collection(`${brandPath}/m/products/${c}`);
  let out = pics((await Promise.all(imageDocs(channel, i).map(([c, id]) => col(c).doc(id).get()))).map(s => s.data()));
  if (!out.length) for (const [c, f, v] of imageQueries(channel, i)) { out = pics((await col(c).where(f, '==', v).limit(3).get()).docs.map(d => d.data())); if (out.length) break; }
  return out;
}

// صور طلبات تجميعة: { <رقم الطلب>: [[صور المنتج الأول], …] } بنفس ترتيب منتجات الطلب في التجميعة.
// التجميعة فيها الاسم والكمية بس، فبنجيب كود المنتج من الطلب نفسه. طلب أو منتج مش موجود = من غير صورة، ومايوقفش الباقي.
export async function bundleImages(db, brandPath, b) {
  // صور كتالوج المنصة اللي اتجابت وقت الإصدار (channelPics في bundles.js) للمنتج اللي مش مربوط بالكتالوج
  const saved = b.channel === 'salla' ? {} : await db.doc(`${brandPath}/m/${b.channel}Images`).get().then(s => s.data() || {}, () => ({}));
  const fallback = i => [saved[String(i.productRef || i.sku || '').replace(/[./]/g, '_')]].filter(okUrl);
  const memo = new Map(), key = v => String(v || '').trim();
  const one = i => { const k = [i.productRef, i.sku, i.name].join('|'); if (!memo.has(k)) memo.set(k, itemImages(db, brandPath, b.channel, i).catch(e => { console.warn('item image', e.message); return []; }).then(l => (l.length ? l : fallback(i)))); return memo.get(k); };
  const rows = await Promise.all((b.orders || []).map(async o => {
    const items = (Array.isArray(o.items) ? o.items : o.items ? [o.items] : []).map(i => (typeof i === 'object' ? i : { name: String(i) }));
    let full = [];
    try {
      const s = o.id ? await db.collection(`${brandPath}/orders`).doc(`${b.channel}_${o.id}`).get() : null;
      const od = s?.data() || (await db.collection(`${brandPath}/orders`).where('number', '==', String(o.ref)).limit(3).get()).docs.map(d => d.data()).find(x => x.channel === b.channel);
      full = Array.isArray(od?.items) ? od.items : [];
    } catch (e) { console.warn('bundle order', o.ref, e.message); }
    const same = (x, i) => !!x && [x.name, x.nameOrig].some(n => n && key(n) === key(i.name)); // الطلب اسمه اتعرّب بعد ما دخل التجميعة
    return [String(o.ref), await Promise.all(items.map((i, k) => one((same(full[k], i) && full[k]) || full.find(x => same(x, i)) || { name: i.name })))];
  }));
  return Object.fromEntries(rows);
}
