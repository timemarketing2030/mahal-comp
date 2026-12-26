// 🧪 كارت «مكونات المنتج»: في مرحلة الصور في رحلة المنتج، وفي قطعة الاستوديو اللي عليها منتج.
import { h } from '../../core/ui.js';
import * as J from './journey.js';
import { makeup, findByName } from './makeup-model.js';

const css = () => document.getElementById('mk-css') || document.head.append(h('style', { id: 'mk-css' }, `
.mk { border:1px solid var(--line,#d9d2c3); border-radius:12px; background:#faf8f3; padding:10px 12px; margin:8px 0; overflow-wrap:anywhere; }
.mk dl { display:grid; grid-template-columns:minmax(80px,max-content) 1fr; gap:6px 12px; margin:8px 0 0; } .mk dt { font-weight:700; max-width:38vw; } .mk dd { margin:0; white-space:pre-line; }
.mk details { margin-top:8px; } .mk summary { cursor:pointer; }
`));

const dom = html => new DOMParser().parseFromString(String(html || ''), 'text/html').body;
// وصف جاهز ← أزواج: صفوف الجداول، والعناوين اللي تحتها قايمة أو فقرة
function pairsOf(html) {
  const out = [], b = dom(html);
  for (const tr of b.querySelectorAll('tr')) { const c = tr.querySelectorAll('th,td'); if (c.length === 2) out.push([c[0].textContent, c[1].textContent]); }
  for (const t of b.querySelectorAll('h2,h3,h4')) { const n = t.nextElementSibling; if (n && /^(UL|OL|P)$/.test(n.tagName)) out.push([t.textContent, n.tagName === 'P' ? n.textContent : [...n.querySelectorAll('li')].map(x => x.textContent.trim()).join('\n')]); }
  return out;
}
const linesOf = html => [...dom(html).querySelectorAll('h1,h2,h3,h4,p,li,tr')].filter(n => !n.closest('td,th')).slice(0, 80).map(n => n.tagName === 'TR' ? [...n.children].map(c => c.textContent.trim()).join(': ') : n.textContent.trim()).filter(Boolean);
const dl = rows => h('dl', {}, rows.flatMap(([l, v]) => [h('dt', {}, l), h('dd', {}, v)]));

export function makeupCard(cfg, item, { fields = [], title = '' } = {}) {
  css();
  const m = makeup(cfg, item, { fields, html: pairsOf(item.description) });
  const lines = !m.more.length && item.description ? linesOf(item.description) : [];
  return h('div', { class: 'mk' }, h('b', {}, '🧪 مكونات المنتج'), title ? h('span', { class: 'small muted' }, ' · ', title) : null,
    m.main.length ? dl(m.main) : h('div', { class: 'small muted', style: 'margin-top:6px' }, 'لسه المكونات مااتكتبتش للمنتج ده. هتظهر هنا لوحدها أول ما تتكتب في الوصف.'),
    m.main.length && m.from ? h('div', { class: 'small muted' }, `النوتات تلقائي من ${m.from}، راجعها`) : null,
    m.more.length ? h('details', { open: !m.main.length }, h('summary', {}, 'باقي مواصفات المنتج'), dl(m.more))
      : lines.length ? h('details', { open: !m.main.length }, h('summary', {}, 'وصف المنتج'), lines.map(x => h('div', { class: 'small' }, x))) : null);
}

// كارت لقطعة استوديو: product = اسم المنتج المكتوب عليها. بيتملى لوحده، ولو العضو مالوش قراية على المنتجات أو الاسم مش في الكتالوج مابيظهرش
export function makeupFor(store, brand, product, items) {
  const box = h('div');
  if (!String(product || '').trim() || !brand?.modules?.products?.enabled) return box;
  (async () => {
    try {
      const [list, config] = await Promise.all([items || store.mdocs(brand.id, 'products', 'items'), store.mdocs(brand.id, 'products', 'config')]);
      let found = findByName(list, product);
      // الاسم متاخد من المتجر ومش في الكتالوج بنفس الشكل: المنتج المربوط بيه، وإلا نسخة المتجر نفسها
      if (!found.length) {
        const r = (await store.mwhere(brand.id, 'products', 'remote', 'name', String(product).trim()))[0];
        if (r) found = [list.find(i => !i.deleted && r.sku && i.sku === r.sku) || r];
      }
      const cfg = J.normalize(config.find(x => x.id === 'journey') || {}), fields = config.find(x => x.id === 'settings')?.fields || [];
      box.replaceChildren(...found.map(i => makeupCard(cfg, i, { fields: fields.filter(f => f?.id && f.label), title: i.name })));
    } catch { /* مالوش قراية على المنتجات: القطعة تفتح عادي من غير الكارت */ }
  })();
  return box;
}
