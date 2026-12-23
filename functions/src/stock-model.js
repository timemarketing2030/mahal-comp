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

// أقسام المتجر: كل منتج ← [القسم الرئيسي، الفرعي اللي تحته مباشرة أو null]. tree = شجرة المتجر المحفوظة، وبنكمّلها من أقسام المنتجات نفسها.
// قسم أبوه مش معروف بيتعامل كقسم رئيسي، والمنتج اللي عليه اسم قسم من غير رقم بياخد رقم من الاسم.
export function catPlacer(tree = [], remotes = []) {
  const nodes = new Map();
  const add = c => { if (c?.id == null) return; const id = String(c.id), o = nodes.get(id); nodes.set(id, { id, name: c.name || o?.name || '', parent: c.parent ? String(c.parent) : o?.parent || null }); };
  for (const r of remotes) (r.categories || []).forEach(add);
  tree.forEach(add);
  const chain = id => { const out = []; for (let x = nodes.get(String(id)), n = 0; x && n < 12 && !out.includes(x.id); x = x.parent ? nodes.get(x.parent) : null, n++) out.unshift(x.id); return out; };
  const used = new Set();
  const place = r => {
    const ids = (r.categories || []).filter(c => c?.id != null).map(c => String(c.id));
    ids.forEach((id, i) => nodes.has(id) || add(r.categories.filter(c => c?.id != null)[i]));
    if (!ids.length && r.category) { const id = 'n:' + r.category; add({ id, name: r.category }); ids.push(id); }
    let pairs = ids.map(chain).filter(c => c.length).map(c => [c[0], c[1] || null]);
    pairs = pairs.filter(([m, s], i) => (s || !pairs.some(p => p[0] === m && p[1])) && pairs.findIndex(p => p[0] === m && p[1] === s) === i);
    pairs.forEach(([m, s]) => { used.add(m); if (s) used.add(s); });
    return pairs;
  };
  const cats = () => [...used].map(id => { const n = nodes.get(id), top = chain(id)[0] === id; return { id, name: n.name || 'قسم', parent: top ? null : chain(id)[0] }; });
  return { place, cats };
}

// صفوف الشاشة: سعر البيع بس (شامل الضريبة، قبل الخصم وبعده). التكلفة والربح مابيطلعوش هنا خالص
export function deskRows({ brand, settings = {}, items = [], remotes = [], tree = [] }) {
  const home = homeChannel(brand, settings);
  if (!home) return { home: null, others: [], rows: [], cats: [] };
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
  // المخفي من المتجر مابيظهرش في الشاشة خالص. cat: قسم المنتج على المتجر (أول قسم)
  const C = catPlacer(tree, by(home));
  const rows = by(home).filter(r => r.status !== 'hidden').map(r => {
    const it = byRef.get(String(r.ref)) || (r.sku && mainSku.get(P.skuKey(r.sku))) || null;
    return {
      ref: String(r.ref), name: r.name || '', cat: r.category || r.categories?.[0]?.name || null, in: C.place(r), image: r.images?.[0] || null, url: r.url || null, status: r.status, price: r.price ?? null, sale: r.salePrice ?? null, qty: r.qty ?? null, pool: pool(it, r.qty), on: where(it, r.sku), ...(r.variable ? { variable: true } : {}),
      variants: (r.variants || []).map(v => { const vi = v.sku ? bySku.get(P.skuKey(v.sku)) : null; return { id: String(v.id), name: v.name || v.sku || '', known: v.qty !== undefined, qty: v.qty ?? null, pool: pool(vi, v.qty), on: where(vi, v.sku) }; }),
    };
  });
  return { home, others, shared, rows, cats: C.cats() };
}

// ─── إشعار «قرب يخلص»: المنتج (أو المقاس) اللي فاضل منه LOW أو أقل ولسه مانفدش ───
export const LOW = 3;
export function lowList(rows, low = LOW) {
  const hit = q => q != null && q > 0 && q <= low, out = [];
  for (const r of rows) {
    if (r.status === 'out') continue;
    if (r.variants?.length) r.variants.forEach(v => { if (hit(v.qty)) out.push({ key: `${r.ref}:${v.id}`, name: `${r.name} · ${v.name}`, qty: v.qty }); });
    else if (hit(r.qty)) out.push({ key: r.ref, name: r.name, qty: r.qty });
  }
  return out;
}
// الجديد بس: اللي ماكانش في آخر بصمة (لما يتزوّد ويرجع يقل تاني بيتبعت تاني)
export function lowNews(prevKeys, list) {
  const seen = new Set(prevKeys || []), fresh = list.filter(x => !seen.has(x.key));
  if (!fresh.length) return null;
  const body = fresh.length <= 4 ? fresh.map(x => `${x.name} (فاضل ${x.qty})`).join('، ') : `${fresh.slice(0, 3).map(x => `${x.name} (فاضل ${x.qty})`).join('، ')} و${fresh.length - 3} غيرهم`;
  return { fresh, title: fresh.length === 1 ? '⚠️ منتج قرب يخلص' : `⚠️ ${fresh.length} منتجات قربت تخلص`, body };
}

// ─── اقتراح منتج: مسؤول المخزون بيقترح، ومدير القسم يعتمده فيدخل «طلب» في رحلة المنتج ───
export function cleanIdea(a = {}) {
  const t = (v, n) => String(v ?? '').trim().slice(0, n);
  const name = t(a.name, 300), notes = t(a.notes, 1000), raw = t(a.price, 20).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace('٫', '.');
  if (raw && !(/^\d{1,7}(\.\d{1,2})?$/.test(raw) && +raw > 0)) throw new Error('السعر لازم يبقى رقم.');
  const image = a.image ? String(a.image) : '';
  if (image && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) throw new Error('الصورة مش مقروءة. جرّب صورة تانية.');
  if (image.length > 700000) throw new Error('الصورة كبيرة. جرّب صورة أصغر.');
  if (!name && !image) throw new Error('اكتب اسم المنتج أو حط صورته.');
  return { name, notes, price: raw ? +raw : null, image };
}
// شكل الطلب اللي بيدخل الرحلة من اقتراح اتعتمد
export function ideaRequest(idea) {
  const notes = [`اقتراح من ${idea.byName || idea.by} (المخزون)`, idea.price != null ? `السعر المقترح: ${idea.price}` : '', idea.notes || '', idea.image ? `الصورة: ${idea.image}` : ''].filter(Boolean).join('\n');
  return { name: idea.name || 'منتج مقترح (شوف الصورة)', notes };
}
// المدير يشوف الكل، وغيره اقتراحاته بس. المستني أول، وبعده الأحدث
export function ideaRows(ideas, role, email) {
  const pend = x => x.status === 'new' || x.status === 'approving';
  return ideas.filter(x => role === 'manager' || x.by === email).sort((a, b) => pend(b) - pend(a) || String(b.at).localeCompare(String(a.at)))
    .map(({ id, name, image, price, notes, byName, at, status, reqCode, reason, decidedByName }) => ({ id, name: name || '', image: image || null, price: price ?? null, notes: notes || '', byName: byName || '', at, status: status === 'approving' ? 'new' : status, reqCode: reqCode || null, reason: reason || '', decidedByName: decidedByName || '' }));
}

// ─── طلب تعديل السعر: مسؤول المخزون يطلب، ومدير القسم يعتمد فالسعر يتغيّر على المتجر الأساسي ───
// الأسعار كلها شاملة الضريبة زي ما العميل بيدفعها. sale = السعر بعد الخصم (فاضي = من غير خصم)
export function cleanPrice(a = {}) {
  const num = (v, label, must) => {
    const raw = String(v ?? '').trim().slice(0, 20).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace('٫', '.');
    if (!raw) { if (must) throw new Error(`اكتب ${label}.`); return null; }
    if (!(/^\d{1,7}(\.\d{1,2})?$/.test(raw) && +raw > 0)) throw new Error(`${label} لازم يبقى رقم أكبر من صفر.`);
    return +raw;
  };
  const price = num(a.price, 'السعر قبل الخصم', true), sale = num(a.sale, 'السعر بعد الخصم', false);
  if (sale != null && sale >= price) throw new Error('السعر بعد الخصم لازم يبقى أقل من السعر قبل الخصم. لو مفيش خصم سيبه فاضي.');
  return { price, sale, notes: String(a.notes ?? '').trim().slice(0, 300) };
}
export const samePrice = (a, b) => { const eq = (x, y) => (x == null && y == null) || (x != null && y != null && Math.abs(x - y) < 0.011); return eq(a?.price ?? null, b?.price ?? null) && eq(a?.sale ?? null, b?.sale ?? null); };
// المدير يشوف الكل، وغيره طلباته بس. المستني أول، وبعده الأحدث
export function priceRows(list, role, email) {
  const pend = x => x.status === 'new' || x.status === 'approving';
  return list.filter(x => role === 'manager' || x.by === email).sort((a, b) => pend(b) - pend(a) || String(b.at).localeCompare(String(a.at)))
    .map(({ id, ref, name, image, from, to, notes, byName, at, status, reason, decidedByName }) => ({ id, ref: String(ref), name: name || '', image: image || null, from: from || {}, to: to || {}, notes: notes || '', byName: byName || '', at, status: status === 'approving' ? 'new' : status, reason: reason || '', decidedByName: decidedByName || '' }));
}
