// رقم طلب في رسالة الشات (#98432887 أو الرقم لوحده) = لينك: بيفتح ملخص الطلب من الطلبات، ومنه «افتحه في الطلبات» و«افتحه في سلة»
import { h, money, dateShort } from '../core/ui.js';
import { uiError } from '../core/dialog.js';
import { CONNECTORS } from '../connectors/index.js';
import { STATUS } from './orders.js';
import { roleIn } from '../core/permissions.js';

// #رقم (4 أرقام وأكتر) أو رقم لوحده 8–9 أرقام مش بيبدأ بـ 0 أو 5 (عشان مايمسكش أرقام الموبايل)
export const ORDER_RE = /(#\d{4,12}\b|(?<![\d#+])[1-46-9]\d{7,8}(?!\d))/g;
const ref = s => String(s).replace(/\D/g, '');

let ctx = null; // { store, member, brands, chat }
export const setOrderCtx = c => { ctx = { ...(ctx || {}), ...c }; };

// النص العادي → نص + أزرار لأرقام الطلبات
export function orderify(text) {
  const t = String(text);
  if (!ctx || !t.match(ORDER_RE)) return [t];
  return t.split(ORDER_RE).map((p, i) => i % 2 ? h('button', { class: 'ord-ref', title: 'افتح الطلب', onclick: ev => { ev.stopPropagation(); open(ref(p)); } }, '📦 ', p) : p).filter(x => x !== '');
}

// البراندات اللي نِدوّر فيها: براند المحادثة الأول، وبعدين براندات الشخص اللي ليه فيها الطلبات
const brandsFor = () => {
  const { member, brands = [], chat = '' } = ctx, p = chat.split('~');
  const here = (p[0] === 'b' || p[0] === 'bm') ? p[1] : '';
  const mine = brands.filter(b => member?.isAdmin || member?.isOwner || ['orders', 'fulfillment', 'sales', 'accounting', 'inbox'].some(m => roleIn(member, b.id, m)));
  return [...mine.filter(b => b.id === here), ...mine.filter(b => b.id !== here)];
};

let box = null;
const close = () => { box?.remove(); box = null; document.removeEventListener('keydown', esc); };
const esc = e => { if (e.key === 'Escape') close(); };

async function open(n) {
  close();
  const body = h('div', { class: 'ord-body' }, h('p', { class: 'muted' }, 'بيدوّر على الطلب…'));
  box = h('div', { class: 'ord-pop', onclick: e => { if (e.target === box) close(); } },
    h('div', { class: 'ord-card', role: 'dialog' }, h('div', { class: 'ord-head' }, h('b', {}, `📦 طلب #${n}`), h('button', { class: 'link', 'aria-label': 'اقفل', onclick: close }, '✕')), body));
  document.body.append(box); document.addEventListener('keydown', esc);
  const list = brandsFor();
  let found = null;
  for (const b of list) {
    const r = await ctx.store.orderByNumber(b.id, n).catch(() => []);
    if (r?.length) { found = { o: r[0], b }; break; }
  }
  if (!box) return;
  if (!found) {
    // مش في طلبات المنصة (أقدم من اللي اتسحب، أو مالكش صلاحية تقراه): ندوّر في سلة على طول
    const b = list.find(x => (x.channels || []).some(c => c.type === 'salla')) || list[0];
    if (!b) return body.replaceChildren(h('p', { class: 'muted' }, 'مالكش صلاحية على الطلبات.'));
    body.replaceChildren(h('p', { class: 'muted' }, 'مش لاقيه في طلبات المنصة، بدوّر عليه في سلة…'));
    try {
      const s = await ctx.store.call('sallaTools', { brandId: b.id, action: 'order', args: { ref: n } });
      if (!box) return;
      if (!s) return body.replaceChildren(h('p', { class: 'muted' }, 'مفيش طلب بالرقم ده.'));
      return body.replaceChildren(summary({ number: s.ref, status: '', statusName: s.status, createdAt: s.date, customer: { name: s.customer }, total: s.total, currency: s.currency, itemsText: s.items, channel: 'salla', adminUrl: s.admin }, b));
    } catch (e) { if (box) body.replaceChildren(h('p', { class: 'muted' }, 'مش لاقيه: ' + (e.message || e))); }
    return;
  }
  body.replaceChildren(summary(found.o, found.b));
}

function summary(o, b) {
  const [label, color] = STATUS[o.status] || [o.statusName || o.rawStatus || '', 'gray'];
  const c = CONNECTORS[o.channel];
  const items = Array.isArray(o.items) ? o.items.map(i => h('li', {}, i.name, h('small', { class: 'muted' }, ` × ${i.qty}`))) : [];
  const ship = o.shipping;
  const goOrders = () => {
    sessionStorage.setItem('mahal_tab', 'orders:' + (o.channel || ''));
    sessionStorage.setItem('mahal_order_q', String(o.number));
    close(); location.hash = '#/' + b.id + '/channels';
  };
  const goSalla = async ev => {
    if (o.adminUrl) return window.open(o.adminUrl, '_blank', 'noopener');
    // اللينك في سلة رقم مشفّر: بنجيبه من سلة. التاب بيتفتح جوه الضغطة عشان المتصفح مايمنعوش
    const w = window.open('about:blank', '_blank'); const btn = ev.currentTarget; btn.disabled = true;
    try {
      const s = await ctx.store.call('sallaTools', { brandId: b.id, action: 'order', args: { ref: o.number } });
      if (!s?.admin) throw new Error('سلة مارجّعتش لينك الطلب');
      o.adminUrl = s.admin; if (w) w.location.href = s.admin; else window.open(s.admin, '_blank', 'noopener');
    } catch (e) { w?.close(); uiError(e.message || String(e), { title: 'مقدرتش أفتحه في سلة' }); }
    btn.disabled = false;
  };
  return h('div', {},
    h('div', { class: 'ord-meta' }, c ? h('span', {}, c.icon, ' ', c.name) : null, label ? h('span', { class: `pill ${color}` }, label) : null,
      o.createdAt ? h('small', { class: 'muted' }, dateShort(o.createdAt)) : null),
    o.customer?.name ? h('div', {}, '👤 ', o.customer.name, o.customer.city ? h('small', { class: 'muted' }, ' · ', o.customer.city) : null) : null,
    items.length ? h('ul', { class: 'ord-items' }, items) : o.itemsText ? h('p', { class: 'ord-items' }, o.itemsText) : null,
    o.total != null ? h('div', {}, 'الإجمالي ', h('b', {}, money(o.total, o.currency))) : null,
    ship?.provider || ship?.tracking ? h('div', { class: 'muted' }, '🚚 ', ship.provider || '', ship.tracking ? ' · ' : '', ship.trackingUrl ? h('a', { href: ship.trackingUrl, target: '_blank', rel: 'noopener' }, ship.tracking) : (ship.tracking || '')) : null,
    h('div', { class: 'ord-acts' },
      o.id ? h('button', { onclick: goOrders }, '📦 افتحه في الطلبات') : null,
      o.channel === 'salla' ? h('button', { onclick: goSalla }, '🟢 افتحه في سلة') : null));
}
