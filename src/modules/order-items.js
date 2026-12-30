// منتجات الطلب بصورها: صورة كل منتج وكميته. الصور من نسخة المنصة في قسم المنتجات (m/products/remote) أو الكتالوج (items)،
// فمفيش صور بتتخزن جوه الطلب. عام لأي براند ومنصة. اللي مالوش دور في المنتجات القواعد مابتديلوش الصور، فبيشوف 📦 مكانها.
import { h, money, dateShort } from '../core/ui.js';
import { itemId } from './products/model.js';
import { skipSet, isMirror } from '../core/mirror.js';
import { roleIn } from '../core/permissions.js';
import { payOf } from '../core/order-info.js';

const okUrl = u => typeof u === 'string' && /^(https:\/\/|assets\/)/.test(u);
const idOk = id => !!id && !/\//.test(id);

// المستندات اللي ممكن يبقى فيها صورة المنتج، بالترتيب: نسخة المنصة برقم المنتج، ثم بالكود، ثم الكتالوج بالكود
export function imageDocs(channel, i) {
  const ids = [...new Set([i?.productRef, i?.sku].filter(Boolean).map(v => `${channel}_${v}`))].filter(idOk).map(id => ['remote', id]);
  if (i?.sku && idOk(itemId(i.sku))) ids.push(['items', itemId(i.sku)]);
  return ids;
}
// لو مفيش مستند بالرقم: منتج الكتالوج المربوط بالمنصة، ثم نفس الكود على منصة تانية، ثم نفس الاسم (وفي ووكومرس اسم المقاس بييجي بعد « - »)
export function imageQueries(channel, i) {
  const q = [], name = String(i?.nameOrig || i?.name || '').trim(), base = name.replace(/\s+[-–]\s+[^-–]*$/, '');
  for (const v of new Set([i?.productRef, i?.sku].filter(Boolean))) q.push(['items', `links.${channel}.ref`, String(v)]);
  if (i?.sku) q.push(['remote', 'sku', i.sku]);
  for (const n of new Set([name, base].filter(Boolean))) q.push(['remote', 'name', n]);
  return q;
}
const pics = docs => [...new Set(docs.filter(d => d && !d.deleted).map(d => (d.images || []).find(okUrl)).filter(Boolean))];

const cache = new Map(); // نفس المنتج في طلبات كتير بيتقرا مرة واحدة
export function itemImages(store, brandId, channel, i) {
  const key = [store.mode, brandId, channel, i?.productRef, i?.sku, i?.name].join('|');
  if (!cache.has(key)) cache.set(key, (async () => {
    let denied = false, failed = false;
    const safe = p => p.catch(e => { if (e?.code === 'permission-denied') denied = true; else failed = true; return null; });
    let out = pics(await Promise.all(imageDocs(channel, i).map(([c, id]) => safe(store.mdoc(brandId, 'products', c, id)))));
    if (!out.length && !denied) for (const [c, f, v] of imageQueries(channel, i)) { out = pics(await safe(store.mwhere(brandId, 'products', c, f, v)) || []); if (out.length || denied) break; }
    if (!out.length && failed) cache.delete(key); // نت وقع: يتجرب تاني المرة الجاية
    return out;
  })());
  return cache.get(key);
}

// الصورة كبيرة على الشاشة كلها: ضغطة أو Esc بتقفلها
function zoom(src, name) {
  const d = h('dialog', { class: 'oi-zoom', 'aria-label': name, onclick: () => d.close(), onclose: () => d.remove() }, h('img', { src, alt: name }), h('div', {}, name));
  document.body.append(d); d.showModal();
}

// اسم المنتج عندنا، لما اسمه على المنصة مختلف (functions/src/item-names.js)
export const ourName = i => i?.our ? h('span', { class: 'oi-our' }, '🏷️ عندنا: ', h('b', { dir: 'auto' }, i.our)) : null;
export const itemPic = (store, brandId, channel, i) => picBox(okUrl(i.ourImg) ? Promise.resolve([i.ourImg]) : okUrl(i.image) ? Promise.resolve([i.image]) : itemImages(store, brandId, channel, i), i.name || i.sku || '');
// سعر السطر زي ما العميل دفعه، ومعاه سعر الواحدة لو أكتر من واحدة. من غير سعر معروف مابيظهرش حاجة
export const linePrice = (i, cur) => { const f = n => `${+n.toFixed(2)} ${cur}`;
  return typeof i.total !== 'number' ? '' : f(i.total) + (+i.qty > 1 ? ` (الواحدة ${f(i.total / i.qty)})` : ''); };
// images: وعد بقايمة صور المنتج (الأولى اللي بتفتح هي اللي بتظهر)
export function picBox(images, name) {
  const box = h('span', { class: 'oi-pic', 'aria-hidden': 'true' }, '📦');
  images.then(list => {
    const next = k => { // الصورة اللي ماتفتحش بيتجرب اللي بعدها
      if (!list[k]) return box.replaceChildren('📦');
      const img = h('img', { src: list[k], alt: name, loading: 'lazy', decoding: 'async', onerror: () => next(k + 1) });
      box.removeAttribute('aria-hidden');
      box.replaceChildren(h('button', { type: 'button', title: 'كبّر الصورة', onclick: () => zoom(list[k], name) }, img));
    };
    next(0);
  }).catch(() => {});
  return box;
}

export const piecesOf = o => Array.isArray(o.items) ? o.items.reduce((n, i) => n + (+i.qty || 0), 0) : +o.items || 0;

// اختيارات العميل جوه المنتج (محتوى البوكس، المقاس، نص مكتوب): كل اختيار باسمه، وكل قيمة في سطر عشان تتجهز بالعدد. opts من functions/src/item-options.js
export const itemOpts = i => i?.opts?.length ? h('div', { class: 'oi-opts' }, i.opts.map(o => h('div', { class: 'oi-opt' },
  h('span', { class: 'oi-ol' }, `${o.name || 'الاختيار'}${o.values.length > 1 ? ` (${o.values.length})` : ''}:`), o.values.map(v => h('span', { class: 'oi-ov', dir: 'auto' }, v))))) : null;
// نفس الاختيارات كنص في سطر واحد (كارت الاستلام، التجميعات اللي اتبعتت)
export const optsText = i => (i?.opts || []).map(o => `${o.name ? o.name + ': ' : ''}${o.values.join('، ')}`).join(' · ');

// قايمة منتجات الطلب: صورة + اسم + الكمية. الأكتر من max بيتفتح بزرار
export function orderItems(store, brandId, o, max = 3, cur = '') {
  const all = Array.isArray(o.items) ? o.items : [];
  if (!all.length) return h('span', { class: 'muted small' }, piecesOf(o) ? `${piecesOf(o)} قطعة` : '—');
  const line = i => h('div', { class: 'oi' }, itemPic(store, brandId, o.channel, i),
    h('span', { class: 'oi-t' }, h('span', { class: 'oi-n', dir: 'auto', title: i.name || i.sku || '' }, i.name || i.sku || 'منتج'),
      ourName(i),
      itemOpts(i),
      h('span', { class: 'oi-q' + (+i.qty > 1 ? ' many' : '') }, 'الكمية: ', h('b', {}, i.qty ?? 1)),
      cur && linePrice(i, cur) ? h('span', { class: 'oi-p' }, 'السعر: ', h('b', {}, linePrice(i, cur))) : null));
  const el = h('div', { class: 'oi-list' }, all.slice(0, max).map(line));
  if (all.length > max) {
    const more = h('button', { class: 'link small', onclick: () => more.replaceWith(...all.slice(max).map(line)) }, `+${all.length - max} منتج كمان`);
    el.append(more);
  }
  return el;
}

// كارت تفاصيل الطلب (الدفع، التواصل مع العميل، محتوى البوكس، لينك سلة). بيتحمّل ساعة الضغطة عشان chat-order بيستورد الملف ده
export const showOrder = (o, brand, ctx) => import('./chat-order.js').then(m => m.openOrder(o, brand, ctx));

// مين يشوف رقم العميل: الإدارة والمبيعات والتجهيز، ولطلبات سلة بس (نفس شرط السيرفر في sallaTools)
export const canContact = (m, brandId, o) => o.channel === 'salla' && !!(m?.isAdmin || m?.isOwner || ['sales', 'fulfillment'].some(k => { const r = roleIn(m, brandId, k); return r && r !== 'viewer'; }));

// «آخر الطلبات» بالصور في الرئيسية (المالك ومدير البراند ومدير الطلبات). list = طلبات البراند لو متحمّلة
export async function recentOrders({ store, member, brand, list = null, max = 5, STATUS }) {
  const skip = skipSet(brand);
  const os = (list || await store.orders(brand.id, { limit: 30 })).filter(o => !isMirror(o, skip)).slice(0, max);
  if (!os.length) return h('div', { class: 'muted small' }, 'مفيش طلبات لسه.');
  return h('div', { class: 'ro' }, os.map(o => { const n = piecesOf(o), [st, color] = STATUS[o.status] || [o.status, 'gray'];
    return h('div', { class: 'ro-o' },
      h('div', { class: 'ro-h' }, h('b', {}, '#', o.number), h('span', { class: 'ro-dim' }, dateShort(o.createdAt)), h('span', { class: `pill ${color}` }, st)),
      orderItems(store, brand.id, o, 2),
      h('div', { class: 'ro-f' }, h('span', { class: 'ro-dim' }, n ? `${n} قطعة` : ''), h('span', {}, 'إجمالي الطلب ', h('b', {}, money(o.total, o.currency)))),
      payOf(o) ? h('div', { class: 'ro-pay' }, '💳 ', h('span', { class: 'ro-dim' }, 'الدفع: '), h('b', {}, payOf(o))) : null,
      h('button', { class: 'ro-more', onclick: () => showOrder(o, brand, { store, member }) }, canContact(member, brand.id, o) ? '💬 التفاصيل والتواصل مع العميل' : '📦 تفاصيل الطلب')); }));
}
