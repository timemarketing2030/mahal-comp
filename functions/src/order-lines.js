import { sallaOpts, withOpts } from './item-options.js';

// منتجات الطلب من سلة نفسها بالصورة والسعر. الطلب المتخزن عندنا بييجي من قايمة الطلبات، وهي مابتبعتش سعر كل منتج.
const url = v => (/^https:\/\//.test(String(v || '')) ? String(v) : null);
const num = v => { const n = v && typeof v === 'object' ? v.amount : v; return n === null || n === undefined || n === '' || !Number.isFinite(+n) ? null : +n; };

// total = اللي العميل دفعه في السطر كله (بعد الخصم وشامل الضريبة)، ولو سلة ماقالتش السعر بيبقى null مش صفر
export const lineOf = i => withOpts({ name: i.name || '', qty: +i.quantity || 1, total: num(i.amounts?.total ?? i.total), sku: i.sku || i.product?.sku || null,
  productRef: i.product_id || i.product?.id ? String(i.product_id || i.product?.id) : null,
  image: url(i.product_thumbnail) || url(i.thumbnail) || url(i.product?.thumbnail) || url(i.images?.[0]?.image) }, sallaOpts(i));

// get(path) ← {status, body}. ids = أرقام الطلبات الداخلية في سلة. الطلب اللي سلة ماردّتش عليه مابيرجعش، فالشاشة تجربه تاني
export async function orderLines(get, ids, { max = 60, at = 5 } = {}) {
  const todo = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(x => /^\d+$/.test(x)).slice(0, max), out = {};
  const worker = async () => {
    for (let id; (id = todo.shift());) {
      const r = await get(`orders/items?order_id=${id}`).catch(() => null);
      if (r?.status === 200 && Array.isArray(r.body?.data) && r.body.data.length) out[id] = r.body.data.map(lineOf);
    }
  };
  await Promise.all(Array.from({ length: at }, worker));
  return out;
}
