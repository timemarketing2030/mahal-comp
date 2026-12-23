// «الكامبين على إيه؟»: أقسام المتجر (رئيسي وفرعي) تتختار بالضغط، أكتر من قسم، ومعاها منتجات معيّنة لو محتاج.
import { h, empty } from '../../core/ui.js';
import { storefront } from '../products/model.js';
import { shopSections, toggleSection, sectionLabels, pickText } from './section-model.js';

const pic = l => (Array.isArray(l) ? l : []).map(x => typeof x === 'string' ? x : x?.url).find(u => /^https:\/\//.test(u || '')) || '';

// منتجات المتجر الأساسي بأقسامه. اللي مالوش دور في «المنتجات» بياخدها من دالة libraryProducts (من غير أسعار)
export async function loadShop(ctx) {
  const { store, brand } = ctx;
  if (!brand?.modules?.products?.enabled) return shopSections();
  const get = c => store.mdocs(brand.id, 'products', c).catch(() => []);
  const [remote, cfg] = await Promise.all([get('remote'), get('config')]);
  const shop = storefront(remote, cfg.find(x => x.id === 'settings') || {}), tree = cfg.find(x => x.id === 'cats_' + shop[0]?.channel)?.list || [];
  if (shop.length) return shopSections(shop.map(r => ({ ...r, img: pic(r.images) })), tree);
  const r = await store.call('libraryProducts', { brandId: brand.id }).catch(() => ({}));
  return shopSections((r.products || []).filter(p => !p.hidden).map(p => ({ ...p, img: pic(p.images) })), r.tree || []);
}

export function sectionPicker(shop) {
  let D = null, picked = new Set(), q = ''; const names = new Set();
  const sel = h('div', { class: 'chips sec-sel' }), secBox = h('div', { class: 'sec-list' }, h('div', { class: 'small muted' }, 'بيحمّل أقسام المتجر…')), list = h('div', { class: 'pl-plist' });
  const search = h('input', { placeholder: '🔍 اسم المنتج', oninput: e => { q = e.target.value.trim(); fillList(); } });
  const more = h('details', {}, h('summary', {}, 'منتجات معيّنة (اختياري)'), search, list);
  const el = h('div', { class: 'sec-pick' }, h('div', { class: 'f' }, h('span', {}, 'الكامبين على إيه؟ اختار قسم أو أكتر')), sel, secBox, more);
  const hits = () => (D?.products || []).filter(p => p.name.toLowerCase().includes(q.toLowerCase()));
  const chip = (label, off) => h('span', { class: 'chip' }, label, h('button', { type: 'button', class: 'x', 'aria-label': 'شيل ' + label, onclick: () => { off(); paint(); } }, '✕'));
  const secBtn = (s, cls, inside) => h('button', { type: 'button', class: 'sec-b' + cls + (picked.has(s.id) ? ' on' : inside ? ' in' : ''), 'aria-pressed': String(picked.has(s.id) || !!inside), onclick: () => { picked = toggleSection(picked, D.secs, s.id); paint(); } },
    picked.has(s.id) ? '✓ ' : '', cls ? s.label.replace(/^(كل )?قسم /, '$1') : s.name, h('small', {}, ` (${s.count})`));
  const fillSecs = () => { const top = secBox.scrollTop;
    secBox.replaceChildren(...D.secs.map(s => h('div', { class: 'sec-g' }, secBtn(s, ' main'), s.subs.length ? h('div', { class: 'sec-subs' }, s.subs.map(x => secBtn(x, '', picked.has(s.id)))) : null)));
    secBox.scrollTop = top; };
  const add = n => { names.has(n) ? names.delete(n) : names.add(n); paint(); };
  const fillList = () => { const top = list.scrollTop, l = hits(), shown = l.slice(0, 120), done = new Set(), groups = [];
    const card = p => h('button', { type: 'button', class: 'pl-pitem' + (names.has(p.name) ? ' on' : ''), title: p.name, 'aria-pressed': String(names.has(p.name)), onclick: () => add(p.name) },
      p.img ? h('img', { class: 'pl-pimg', src: p.img, loading: 'lazy', alt: '' }) : h('span', { class: 'pl-pimg pl-noimg' }, '🏷️'), h('span', { class: 'pl-pname' }, p.name));
    // كل منتج مرة واحدة تحت أول قسم ليه
    const group = (title, ok) => { const ps = shown.filter(p => !done.has(p) && ok(p)); ps.forEach(p => done.add(p)); if (ps.length) groups.push(h('div', { class: 'pl-pcat' }, title), h('div', { class: 'pl-pgrid' }, ps.map(card))); };
    for (const s of D?.secs || []) { for (const x of s.subs) group(`${s.name} › ${x.name}`, p => p.places[0]?.[1] === x.id); group(s.name, p => p.places[0]?.[0] === s.id); }
    group('من غير قسم', () => true);
    list.replaceChildren(...groups, ...(q && !l.length ? [h('button', { type: 'button', class: 'btn', onclick: () => { const n = q; q = search.value = ''; add(n); } }, `➕ ضيف «${q}»`)] : !l.length ? [empty('مفيش منتجات متسحبة من المتجر. اكتب الاسم فوق وضيفه.')] : []),
      ...(l.length > shown.length ? [h('div', { class: 'small muted' }, `و${l.length - shown.length} كمان: دوّر بالاسم.`)] : []));
    list.scrollTop = top; };
  const paint = () => {
    const on = [...sectionLabels(picked, D.secs).map(s => chip('📁 ' + s.label, () => picked.delete(s.id))), ...[...names].map(n => chip('🏷️ ' + n, () => names.delete(n)))];
    sel.replaceChildren(...(on.length ? on : [h('span', { class: 'small muted' }, 'لسه ماخترتش. تقدر تسيبها فاضية لو الكامبين عامة.')])); fillSecs(); fillList(); };
  shop.catch(() => shopSections()).then(d => { D = d; if (!d.secs.length) { secBox.hidden = true; more.open = true; } paint(); });
  // اسم اتكتب في البحث ومالوش منتج ومااتضافش بالزرار بيتحسب برضه
  return { el, value: () => pickText(picked, D?.secs || [], [...names, ...(q && !hits().length ? [q] : [])]) };
}
