// منطق شاشة المخزون من غير سيرفر (بيستخدمه stock-desk.js والوضع التجريبي): المتجر الأساسي، ربط المنتج بالكتالوج وبباقي المنصات، وحساب الكمية الجديدة.
import * as P from './products.js';

const live = brand => P.PRODUCT_CHANNELS.filter(t => (brand?.channels || []).some(c => c.type === t && ['live', 'on'].includes(c.status)));
// المتجر الأساسي (سلة أو ووكومرس): مخزونه هو اللي بيظهر في الشاشة
export const homeChannel = (brand, settings = {}) => live(brand).find(t => ['salla', 'woocommerce'].includes(t) && P.isPrimary(t, settings.channels?.[t] || {})) || null;
export const otherChannels = (brand, settings = {}) => { const h = homeChannel(brand, settings); return live(brand).filter(t => t !== h && P.CAPS[t].push); };

// منتج الكتالوج اللي قصاد منتج المتجر (أو مقاس منه)
export function findItem(items, remote, home, variant = null) {
  const key = s => s ? P.skuKey(s) : null;
  if (variant) return variant.sku ? items.find(i => !i.deleted && key(i.sku) === key(variant.sku)) || null : null;
  const on = items.filter(i => !i.deleted && !P.isVariant(i, home));
  return on.find(i => String(i.links?.[home]?.ref || '') === String(remote.ref)) || (remote.sku ? on.find(i => key(i.sku) === key(remote.sku)) : null) || null;
}
// نسخة المنتج على منصة تانية. null = مش عليها، أو مخزونه في مخازن المنصة نفسها (FBA/FBN)
export function onChannel(item, sku, remotes, channel) {
  const probe = item || (sku ? { sku } : null);
  if (!probe) return null;
  const r = P.match([probe], remotes, channel).rows[0].remote;
  return r && !r.managedStock ? r : null;
}
// الكمية اللي تتبعت لمنصة: بسقفها أو كمية المنتج الخاصة بيها، والصفر صفر على الكل
export const channelQty = (item, qty, channel, opts = {}) => qty <= 0 ? 0 : Math.max(0, Math.round(+P.forChannel({ ...(item || {}), qty }, channel, opts).qty));

// base: الكمية الحالية (null = مفتوحة) ← الكمية الجديدة، أو رسالة غلط
export function nextQty(base, { mode, n }) {
  if (mode === 'out') return 0;
  const v = Number(n);
  if (!Number.isInteger(v) || Math.abs(v) > 1e6) throw new Error('اكتب عدد صحيح.');
  if (mode === 'set') { if (v < 0) throw new Error('الكمية ماينفعش تبقى أقل من صفر.'); return v; }
  if (mode !== 'add') throw new Error('أمر مش معروف.');
  if (base == null) throw new Error('المنتج ده كميته مفتوحة. اكتب العدد اللي عندك بدل الزيادة والتقليل.');
  if (base + v < 0) throw new Error(`مفيش غير ${base} دلوقتي، ماينفعش تقلّل ${-v}.`);
  return base + v;
}

// صفوف الشاشة: من غير أي سعر أو تكلفة
export function deskRows({ brand, settings = {}, items = [], remotes = [] }) {
  const home = homeChannel(brand, settings);
  if (!home) return { home: null, others: [], rows: [] };
  const others = otherChannels(brand, settings), shared = !!settings.stock?.shared;
  const alive = items.filter(i => !i.deleted), by = t => remotes.filter(r => r.channel === t);
  const lists = Object.fromEntries(others.map(t => [t, by(t)]));
  // فهرس لكل منصة بدل المطابقة منتج منتج
  const idx = Object.fromEntries(others.map(t => [t, { ref: new Map(lists[t].map(r => [String(r.ref), r])), sku: new Map(lists[t].filter(r => r.sku).map(r => [P.skuKey(r.sku), r])) }]));
  const where = (it, sku) => others.filter(t => {
    const s = it?.sku || sku, l = it?.links?.[t]?.ref;
    const r = (l && idx[t].ref.get(String(l))) || (s && idx[t].sku.get(P.skuKey(s)));
    return r && !r.managedStock;
  });
  const bySku = new Map(alive.filter(i => i.sku).map(i => [P.skuKey(i.sku), i]));
  const main = alive.filter(i => !P.isVariant(i, home)), byRef = new Map(main.filter(i => i.links?.[home]?.ref).map(i => [String(i.links[home].ref), i])), mainSku = new Map(main.filter(i => i.sku).map(i => [P.skuKey(i.sku), i]));
  const pool = (it, q) => shared && it && P.toNum(it.qty) != null ? P.toNum(it.qty) : q ?? null;
  const rows = by(home).map(r => {
    const it = byRef.get(String(r.ref)) || (r.sku && mainSku.get(P.skuKey(r.sku))) || null;
    return {
      ref: String(r.ref), name: r.name || '', image: r.images?.[0] || null, url: r.url || null, status: r.status, qty: r.qty ?? null, pool: pool(it, r.qty), on: where(it, r.sku), ...(r.variable ? { variable: true } : {}),
      variants: (r.variants || []).map(v => { const vi = v.sku ? bySku.get(P.skuKey(v.sku)) : null; return { id: String(v.id), name: v.name || v.sku || '', known: v.qty !== undefined, qty: v.qty ?? null, pool: pool(vi, v.qty), on: where(vi, v.sku) }; }),
    };
  });
  return { home, others, shared, rows };
}
