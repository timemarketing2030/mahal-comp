// جدول الطلبات الموحّد: بيظهر جوه مساحة كل منصة في «المنصات» (طلباتها بس)، وفي «كل الطلبات» بكل المنصات. شوف channels.js
import { h, money, dateShort, empty } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { CONNECTORS } from '../connectors/index.js';
import { skipSet, isMirror } from '../core/mirror.js';
import { payOf } from '../core/order-info.js';
import { orderItems, piecesOf, showOrder } from './order-items.js';

export const STATUS = {
  pending_payment: ['مستني الدفع', 'gray'], new: ['جديد', 'blue'], on_hold: ['معلّق', 'gray'],
  preparing: ['بيتجهز', 'orange'], shipped: ['اتشحن', 'purple'], delivered: ['اتسلّم', 'green'],
  completed: ['مكتمل', 'green'], cancelled: ['ملغي', 'red'], refunded: ['مسترد', 'red'], failed: ['فشل', 'red'],
};

// آخر شهرين من كل المنصات، ولو البراند طلباته قليلة نكمّل بآخر 300 طلب مهما كان تاريخهم
export async function latestOrders(store, brandId) {
  const a = await store.ordersSince(brandId, new Date(Date.now() - 62 * 864e5).toISOString());
  return a.length >= 300 ? a : store.orders(brandId, { limit: 300 });
}

// صفحة «📦 الطلبات» لمدير البراند (ordersPage في permissions.js): كل طلبات البراند من كل منصاته. mahal_tab «orders:<منصة>» بيفتحها على منصة معيّنة
export async function render({ store, brand, member }) {
  const want = /^(orders|channels):(.*)/.exec(sessionStorage.getItem('mahal_tab') || '');
  if (want) sessionStorage.removeItem('mahal_tab');
  const orders = await latestOrders(store, brand.id);
  if (!orders.length) return empty('مفيش طلبات وصلت للبراند ده لسه. أول ما طلب ينزل من المتجر هيظهر هنا.');
  return ordersTable({ store, brand, member, orders, pick: want && orders.some(o => o.channel === want[2]) ? want[2] : '' });
}

const PAGE = 40; // كل طلب بصور منتجاته، فالصفحة أقصر
// channel: منصة واحدة (فاضي = كل المنصات بفلتر المنصة) · pick: الفلتر يفتح على منصة
export function ordersTable({ store, brand, member, orders, channel = '', pick = '' }) {
  if (channel) orders = orders.filter(o => o.channel === channel);
  // جاي من رقم طلب في الشات: الجدول يفتح متفلتر على الطلب ده
  const q0 = sessionStorage.getItem('mahal_order_q') || ''; if (q0) sessionStorage.removeItem('mahal_order_q');
  const state = { channel: channel || pick, status: '', q: q0, n: PAGE };
  // تغيير حالة طلب سلة من هنا: مدير النظام أو مدير التجهيز (نفس صلاحية السيرفر)
  const canSet = !!(member?.isAdmin || member?.isOwner || member?.brands?.[brand.id]?.modules?.fulfillment === 'manager');
  let statuses = null;
  const changeStatus = async (o, cell) => {
    try {
      statuses ||= await store.call('sallaTools', { brandId: brand.id, action: 'statuses' });
      const pick = h('select', {}, h('option', { value: '' }, 'اختار الحالة الجديدة…'), statuses.map(s => h('option', { value: s.id }, s.name)));
      const note = h('input', { placeholder: 'ملاحظة (اختياري)', style: 'width:100%;margin-top:6px' });
      const go = h('button', { class: 'primary small', onclick: async () => {
        const st = statuses.find(s => String(s.id) === pick.value); if (!st) return;
        if (!await uiConfirm(`تغيّر حالة طلب #${o.number} في سلة لـ «${st.name}»؟ العميل ممكن يوصله إشعار من سلة.`, { ok: 'غيّر الحالة' })) return;
        go.disabled = true; go.textContent = 'بيغيّر…';
        try {
          const r = await store.call('sallaTools', { brandId: brand.id, action: 'setStatus', args: { refs: [String(o.number)], statusId: st.id, note: note.value.trim().slice(0, 200) || undefined } });
          const x = (r || [])[0] || r?.[0];
          if (x && x.ok === false) throw new Error(x.msg || 'ماتغيّرتش');
          cell.replaceChildren(h('span', { class: 'pill green' }, st.name), h('small', { class: 'muted' }, ' ✓ اتغيرت'));
        } catch (e) { go.disabled = false; go.textContent = 'غيّر'; uiError(e.message, { title: 'الحالة ماتغيّرتش' }); }
      } }, 'غيّر');
      cell.replaceChildren(h('div', { class: 'st-edit' }, pick, note, h('div', { class: 'chips', style: 'margin-top:6px' }, go, h('button', { class: 'link', onclick: draw }, 'إلغاء'))));
    } catch (e) { uiError(e.message); }
  };
  const tbody = h('tbody'), more = h('div');
  // طلب «نسخة» (طلب منصة تانية متعمل في المتجر عشان البوليصة) بيفضل ظاهر للتجهيز، بس بعلامة ومابيتعدّش
  const skip = skipSet(brand);
  const channels = [...new Set(orders.map(o => o.channel))];

  const draw = () => {
    const q = state.q.trim().toLowerCase();
    const rows = orders.filter(o => (!state.channel || o.channel === state.channel) && (!state.status || o.status === state.status) && (!q || String(o.number).includes(q) || String(o.customer?.name || '').toLowerCase().includes(q)));
    tbody.replaceChildren(...(rows.length ? rows.slice(0, state.n).map(o => row(o, canSet && o.channel === 'salla' ? changeStatus : null, isMirror(o, skip), !!channel, store, brand, member)) : [h('tr', {}, h('td', { colspan: 8 }, empty(orders.length ? 'مفيش طلبات بالفلتر ده' : 'مفيش طلبات اتسحبت من المنصة دي لسه.')))]));
    more.replaceChildren(...(rows.length > state.n ? [h('button', { class: 'link', style: 'margin-top:8px', onclick: () => { state.n += PAGE; draw(); } }, `اعرض أكتر (${rows.length - state.n} كمان)`)] : []));
  };

  const sel = (key, opts) => h('select', { onchange: e => { state[key] = e.target.value; state.n = PAGE; draw(); } },
    h('option', { value: '' }, key === 'channel' ? 'كل المنصات' : 'كل الحالات'),
    opts.map(([v, l]) => h('option', { value: v, selected: state[key] === v }, l)));

  const el = h('div', {},
    h('div', { class: 'filters' },
      channel ? null : sel('channel', channels.map(c => [c, CONNECTORS[c]?.name || c])),
      sel('status', Object.entries(STATUS).map(([k, [l]]) => [k, l])),
      h('input', { type: 'search', value: state.q, placeholder: 'دوّر برقم الطلب أو اسم العميل', oninput: e => { state.q = e.target.value; state.n = PAGE; draw(); } }),
      h('span', { class: 'muted' }, `${orders.filter(o => !isMirror(o, skip)).length} طلب`)),
    h('div', { class: 'table-wrap orders-table' }, h('table', {},
      h('thead', {}, h('tr', {}, [...(channel ? [] : ['المنصة']), 'رقم', 'التاريخ', 'العميل', 'المنتجات', 'الحالة', 'الإجمالي', 'دفع / شحن'].map(t => h('th', {}, t)))),
      tbody)), more);
  draw();
  return el;
}

function row(o, onStatus, mirror = false, oneChannel = false, store, brand, member) {
  const [label, color] = STATUS[o.status] || [o.status, 'gray'];
  const c = CONNECTORS[o.channel];
  const extra = [payOf(o) && '💳 ' + payOf(o),
    o.shipping?.provider && (CONNECTORS[o.shipping.provider]?.name || o.shipping.provider)].filter(Boolean).join(' · ');
  return h('tr', {},
    oneChannel ? null : h('td', { class: 'o-ch' }, c?.icon || '', ' ', c?.name || o.channel),
    h('td', { class: 'o-no' }, h('button', { class: 'link', title: 'تفاصيل الطلب والتواصل مع العميل', onclick: () => showOrder(o, brand, { store, member }) }, '#', o.number)),
    h('td', { class: 'o-dt' }, dateShort(o.createdAt)),
    h('td', { class: 'o-cu' }, o.customer?.name || '', h('small', { class: 'muted' }, ' ', o.customer?.city || '')),
    h('td', { class: 'o-it' }, orderItems(store, brand.id, o)),
    (() => { const td = h('td', { class: 'o-st' }, h('span', { class: `pill ${color}` }, label));
      if (onStatus) td.append(' ', h('button', { class: 'link small', title: 'غيّر الحالة في سلة', onclick: () => onStatus(o, td) }, '✏️'));
      return td; })(),
    h('td', { class: 'o-tot' }, h('span', { class: 'o-tl' }, 'إجمالي الطلب '), h('b', {}, money(o.total, o.currency)), piecesOf(o) ? h('small', { class: 'muted o-pc' }, `${piecesOf(o)} قطعة`) : null, mirror ? h('small', { class: 'pill gray', title: 'نسخة في المتجر لطلب منصة تانية: مابتتحسبش في المبيعات، والطلب الأصلي ظاهر من منصته' }, ' نسخة') : null),
    h('td', { class: 'muted o-ex' }, extra));
}
