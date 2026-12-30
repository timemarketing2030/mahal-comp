// رقم طلب في رسالة الشات (#98432887 أو الرقم لوحده) = لينك: بيفتح ملخص الطلب من الطلبات، ومنه «افتحه في الطلبات» و«افتحه في سلة»
import { h, money, dateShort } from '../core/ui.js';
import { uiError } from '../core/dialog.js';
import { toFile, saveFiles } from './fulfillment-files.js';
import { CONNECTORS } from '../connectors/index.js';
import { STATUS } from './orders.js';
import { payOf, payName, sallaOrderUrl } from '../core/order-info.js';
import { itemOpts, canContact } from './order-items.js';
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

// الكارت نفسه من أي شاشة معاها الطلب (كروت الرئيسية، جدول الطلبات)
export function openOrder(o, b, { store, member }) {
  setOrderCtx({ store, member });
  shell(o.number).replaceChildren(summary(o, b));
}

function shell(n) {
  close();
  const body = h('div', { class: 'ord-body' });
  box = h('div', { class: 'ord-pop', onclick: e => { if (e.target === box) close(); } },
    h('div', { class: 'ord-card', role: 'dialog' }, h('div', { class: 'ord-head' }, h('b', {}, `📦 طلب #${n}`), h('button', { class: 'link', 'aria-label': 'اقفل', onclick: close }, '✕')), body));
  document.body.append(box); document.addEventListener('keydown', esc);
  return body;
}

async function open(n) {
  const body = shell(n);
  body.replaceChildren(h('p', { class: 'muted' }, 'بيدوّر على الطلب…'));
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
      return body.replaceChildren(summary({ number: s.ref, status: '', statusName: s.status, createdAt: s.date, customer: { name: s.customer }, total: s.total, currency: s.currency, itemsText: s.items, channel: 'salla', externalId: String(s.id || ''), payment: { method: s.pay }, live: s }, b));
    } catch (e) { if (box) body.replaceChildren(h('p', { class: 'muted' }, 'مش لاقيه: ' + (e.message || e))); }
    return;
  }
  body.replaceChildren(summary(found.o, found.b));
}

function summary(o, b) {
  const [label, color] = STATUS[o.status] || [o.statusName || o.rawStatus || '', 'gray'];
  const c = CONNECTORS[o.channel];
  const lines = l => l.map(i => h('li', {}, i.name, h('small', { class: 'muted' }, ` × ${i.qty}`), itemOpts(i)));
  const has = o.live?.lines?.length ? o.live.lines : Array.isArray(o.items) ? o.items : [], list = h('ul', { class: 'ord-items' }, lines(has));
  const ship = o.shipping;
  const goOrders = () => {
    sessionStorage.setItem('mahal_tab', 'orders:' + (o.channel || ''));
    sessionStorage.setItem('mahal_order_q', String(o.number));
    close(); location.hash = '#/' + b.id + '/channels';
  };
  const goSalla = async ev => {
    const url = sallaOrderUrl(o.externalId || String(o.id || '').replace(/^salla_/, ''));
    if (url) return window.open(url, '_blank', 'noopener');
    // من غير رقم داخلي: بنجيبه من سلة. التاب بيتفتح جوه الضغطة عشان المتصفح مايمنعوش
    const w = window.open('about:blank', '_blank'); const btn = ev.currentTarget; btn.disabled = true;
    try {
      const s = await live(), u = sallaOrderUrl(s?.id, s?.admin);
      if (!u) throw new Error('سلة مارجّعتش لينك الطلب');
      if (w) w.location.href = u; else window.open(u, '_blank', 'noopener');
    } catch (e) { w?.close(); uiError(e.message || String(e), { title: 'مقدرتش أفتحه في سلة' }); }
    btn.disabled = false;
  };
  // رقم العميل مابيتخزنش في المنصة، فبييجي من سلة لحظة فتح الكارت، للي ليه يشوفه بس (المبيعات والتجهيز والإدارة)
  let got = o.live ? Promise.resolve(o.live) : null;
  const live = () => got ||= ctx.store.call('sallaTools', { brandId: b.id, action: 'order', args: { ref: o.number } });
  const pay = h('div', {}), contact = h('div', { class: 'ord-contact' });
  const setPay = v => pay.replaceChildren(...(v ? ['💳 طريقة الدفع: ', h('b', {}, v)] : []));
  setPay(payOf(o));
  const seesPhone = canContact(ctx.member, b.id, o);
  if (o.channel === 'salla' && (seesPhone || !payOf(o) || !o.itemsFull)) {
    if (seesPhone) contact.replaceChildren(h('small', { class: 'muted' }, 'بيجيب رقم العميل من سلة…'));
    live().then(s => {
      if (!payOf(o)) setPay(payName(s?.pay));
      if (s?.lines?.length) list.replaceChildren(...lines(s.lines)); // طلب قديم محفوظ من غير محتوى البوكس
      if (!seesPhone) return;
      const p = String(s?.phone || '').replace(/\D/g, ''), name = String(o.customer?.name || '').trim();
      if (!p) return contact.replaceChildren(h('small', { class: 'muted' }, 'رقم العميل مش راجع من سلة. افتح الطلب في سلة وكلّمه من هناك.'));
      const text = `هلا ${name} 🌿\nمعك ${b.name}، بخصوص طلبك رقم ${o.number}.`;
      contact.replaceChildren(h('a', { href: `https://wa.me/${p}?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener' }, '💬 واتساب العميل'),
        h('a', { href: 'tel:+' + p }, '📞 ', h('bdi', { dir: 'ltr' }, '+' + p)));
    }).catch(e => { if (seesPhone) contact.replaceChildren(h('small', { class: 'muted' }, 'مقدرتش أجيب رقم العميل: ' + (e.message || e))); });
  }
  // فاتورة الطلب المحفوظة (اتعملت من المنصة مع الإصدار أو اترفعت)
  const seesInvoice = o.id && o.channel !== 'salla' && (ctx.member?.isAdmin || ctx.member?.isOwner || roleIn(ctx.member, b.id, 'fulfillment'));
  const getInvoice = async ev => { const btn = ev.currentTarget; btn.disabled = true;
    try { const r = await ctx.store.call('bundles', { brandId: b.id, action: 'orderInvoice', channel: o.channel, ref: String(o.number) });
      if (r.pdf) saveFiles([toFile(r.pdf, r.name, 'application/pdf')]); else uiError('بتتعمل مع إصدار البوليصة من «تجهيز الطلبات».', { title: 'الطلب ده لسه مالوش فاتورة' });
    } catch (e) { uiError(e.message || String(e)); } btn.disabled = false; };
  return h('div', {},
    h('div', { class: 'ord-meta' }, c ? h('span', {}, c.icon, ' ', c.name) : null, label ? h('span', { class: `pill ${color}` }, label) : null,
      o.createdAt ? h('small', { class: 'muted' }, dateShort(o.createdAt)) : null),
    o.customer?.name ? h('div', {}, '👤 ', o.customer.name, o.customer.city ? h('small', { class: 'muted' }, ' · ', o.customer.city) : null) : null,
    contact,
    has.length ? list : o.itemsText ? h('p', { class: 'ord-items' }, o.itemsText) : null,
    o.total != null ? h('div', {}, 'الإجمالي ', h('b', {}, money(o.total, o.currency))) : null, pay,
    ship?.provider || ship?.tracking ? h('div', { class: 'muted' }, '🚚 ', ship.provider || '', ship.tracking ? ' · ' : '', ship.trackingUrl ? h('a', { href: ship.trackingUrl, target: '_blank', rel: 'noopener' }, ship.tracking) : (ship.tracking || '')) : null,
    h('div', { class: 'ord-acts' },
      o.id ? h('button', { onclick: goOrders }, '📦 افتحه في الطلبات') : null,
      seesInvoice ? h('button', { onclick: getInvoice }, '🧾 الفاتورة PDF') : null,
      o.channel === 'salla' ? h('button', { onclick: goSalla }, '🟢 افتحه في سلة') : null));
}
