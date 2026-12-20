// الطلبات الموحّدة: كل المنصات في جدول واحد بنفس الحالات.
import { h, money, dateShort, empty } from '../core/ui.js';
import { CONNECTORS } from '../connectors/index.js';

export const STATUS = {
  pending_payment: ['مستني الدفع', 'gray'], new: ['جديد', 'blue'], on_hold: ['معلّق', 'gray'],
  preparing: ['بيتجهز', 'orange'], shipped: ['اتشحن', 'purple'], delivered: ['اتسلّم', 'green'],
  completed: ['مكتمل', 'green'], cancelled: ['ملغي', 'red'], refunded: ['مسترد', 'red'], failed: ['فشل', 'red'],
};

export async function render({ store, brand }) {
  const orders = await store.orders(brand.id, { limit: 300 });
  const state = { channel: '', status: '' };
  const tbody = h('tbody');
  const channels = [...new Set(orders.map(o => o.channel))];

  const draw = () => {
    const rows = orders.filter(o => (!state.channel || o.channel === state.channel) && (!state.status || o.status === state.status));
    tbody.replaceChildren(...(rows.length ? rows.map(row) : [h('tr', {}, h('td', { colspan: 7 }, empty('مفيش طلبات بالفلتر ده')))]));
  };

  const sel = (key, opts) => h('select', { onchange: e => { state[key] = e.target.value; draw(); } },
    h('option', { value: '' }, key === 'channel' ? 'كل المنصات' : 'كل الحالات'),
    opts.map(([v, l]) => h('option', { value: v }, l)));

  const el = h('div', {},
    h('div', { class: 'filters' },
      sel('channel', channels.map(c => [c, CONNECTORS[c]?.name || c])),
      sel('status', Object.entries(STATUS).map(([k, [l]]) => [k, l])),
      h('span', { class: 'muted' }, `${orders.length} طلب`)),
    h('div', { class: 'table-wrap orders-table' }, h('table', {},
      h('thead', {}, h('tr', {}, ['المنصة', 'رقم', 'التاريخ', 'العميل', 'الحالة', 'الإجمالي', 'دفع / شحن'].map(t => h('th', {}, t)))),
      tbody)));
  draw();
  return el;
}

function row(o) {
  const [label, color] = STATUS[o.status] || [o.status, 'gray'];
  const c = CONNECTORS[o.channel];
  const extra = [o.payment?.provider && (CONNECTORS[o.payment.provider]?.name || o.payment.provider),
    o.shipping?.provider && (CONNECTORS[o.shipping.provider]?.name || o.shipping.provider)].filter(Boolean).join(' · ');
  return h('tr', {},
    h('td', { class: 'o-ch' }, c?.icon || '', ' ', c?.name || o.channel),
    h('td', { class: 'o-no' }, '#', o.number),
    h('td', { class: 'o-dt' }, dateShort(o.createdAt)),
    h('td', { class: 'o-cu' }, o.customer?.name || '', h('small', { class: 'muted' }, ' ', o.customer?.city || '')),
    h('td', { class: 'o-st' }, h('span', { class: `pill ${color}` }, label)),
    h('td', { class: 'o-tot' }, money(o.total, o.currency)),
    h('td', { class: 'muted o-ex' }, extra));
}
