// جدول الطلبات الموحّد: بيظهر جوه مساحة كل منصة في «المنصات» (طلباتها بس)، وفي «كل الطلبات» بكل المنصات. شوف channels.js
import { h, money, empty } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { CONNECTORS } from '../connectors/index.js';
import { skipSet } from '../core/mirror.js';
import { isSecretary } from '../core/permissions.js';
import { EMPTY, PERIODS, prepare, filterOrders, sortOrders, options, summary, activeCount, stepOf, nOrders, whenOf, dayOf } from '../core/orders-filter.js';
import { orderItems, piecesOf, showOrder } from './order-items.js';

export const STATUS = {
  pending_payment: ['مستني الدفع', 'gray'], new: ['جديد', 'blue'], on_hold: ['معلّق', 'gray'],
  preparing: ['بيتجهز', 'orange'], shipped: ['اتشحن', 'purple'], delivered: ['اتسلّم', 'green'],
  completed: ['مكتمل', 'green'], cancelled: ['ملغي', 'red'], refunded: ['مسترد', 'red'], failed: ['فشل', 'red'],
};

const ICON = { pending_payment: '⏳', new: '✨', on_hold: '⏸️', preparing: '📦', shipped: '🚚', delivered: '🏠', completed: '✅', cancelled: '✖️', refunded: '↩️', failed: '⚠️' };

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
  const state = { ...EMPTY, channel: channel || pick, q: q0, n: PAGE, more: false };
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
  // طلب «نسخة» (طلب منصة تانية متعمل في المتجر عشان البوليصة) بيفضل ظاهر للتجهيز، بس بعلامة ومابيتعدّش
  const list = prepare(orders, skipSet(brand)), first = list.reduce((m, x) => x.day && (!m || x.day < m) ? x.day : m, '');
  const chName = c => `${CONNECTORS[c]?.icon || '🛒'} ${CONNECTORS[c]?.name || c}`;
  const seesSales = !isSecretary(member, brand.id); // الأمين العام من غير مبالغ مجمّعة
  const cash = pairs => pairs.length ? pairs.map(([c, v]) => money(v, c || undefined)).join(' + ') : money(0);
  const set = patch => { Object.assign(state, patch, { n: PAGE }); draw(); };
  const clear = () => { search.value = ''; set({ ...EMPTY, channel, sort: state.sort }); };

  const kpis = h('div', { class: 'of-kpis' }), periods = h('div', { class: 'of-row' }), dates = h('div', { class: 'of-dates' }), chans = h('div', { class: 'of-row' }),
    states = h('div', { class: 'of-row' }), extra = h('div', { class: 'of-more' }), bar = h('div', { class: 'of-bar', 'aria-live': 'polite' }), tbody = h('tbody'), more = h('div');
  const search = h('input', { type: 'search', value: state.q, 'aria-label': 'دوّر في الطلبات', placeholder: 'رقم، عميل، مدينة، منتج', oninput: e => set({ q: e.target.value }) });
  const moreBtn = h('button', { class: 'of-btn', onclick: () => { state.more = !state.more; draw(); } });

  const chip = (key, v, label, n, tone = '') => h('button', { class: `of-chip ${tone}${state[key] === v ? ' on' : ''}`, 'data-k': `${key}:${v}`, 'aria-pressed': String(state[key] === v),
    onclick: () => set({ [key]: state[key] === v ? '' : v }) }, label, n == null ? null : h('b', {}, n));
  const real = l => l.filter(x => !x.mirror).length;
  const pickOne = (key, all, opts) => opts.length < 2 && !state[key] ? null : h('label', {}, h('span', {}, all[0]),
    h('select', { 'data-k': key, onchange: e => set({ [key]: e.target.value }) }, h('option', { value: '' }, all[1]), opts.map(([v, n, l]) => h('option', { value: v, selected: state[key] === v }, `${l || v} (${n})`))));

  const draw = () => {
    const focus = document.activeElement?.dataset?.k; // الشرايح بتترسم من جديد، فالكيبورد يفضل مكانه
    const rows = sortOrders(filterOrders(list, state), state.sort), sum = summary(rows);
    const noStatus = filterOrders(list, state, { except: 'status' }), todo = summary(noStatus).todo;
    const tile = (icon, label, value, note, tone, on) => h(on ? 'button' : 'div', { class: `of-kpi ${tone}${on && state.status === 'todo' ? ' on' : ''}`, ...(on ? { onclick: on, 'data-k': 'todo', 'aria-pressed': String(state.status === 'todo') } : {}) },
      h('i', { 'aria-hidden': 'true' }, icon), h('span', {}, label), h('b', {}, value), h('small', {}, note));
    kpis.replaceChildren(...[
      tile('🛍️', 'الطلبات', sum.count, sum.copies ? `ومعاهم ${sum.copies} نسخة مابتتعدّش` : 'حسب الفلاتر', 't-blue'),
      seesSales && tile('💰', 'المبيعات', cash(sum.sales), 'من غير الملغي والمسترد', 't-green'),
      seesSales && tile('🧾', 'متوسط الطلب', cash(sum.avg), 'المبيعات على عدد الطلبات', 't-purple'),
      tile(todo || !real(noStatus) ? '🔥' : '🎉', 'لسه ماتشحنش', todo, todo ? (state.status === 'todo' ? 'دوس تاني للرجوع' : 'دوس تشوفهم بس') : real(noStatus) ? 'كله ماشي تمام' : 'مفيش طلبات بالفلاتر دي', 't-orange', () => set({ status: state.status === 'todo' ? '' : 'todo' })),
    ].filter(Boolean));
    periods.replaceChildren(...PERIODS.map(([v, l]) => chip('period', v, l)));
    dates.hidden = state.period !== 'custom';
    const byCh = options(filterOrders(list, state, { except: 'channel' }), 'channel'), allCh = options(list, 'channel');
    chans.hidden = !!channel || allCh.length < 2;
    chans.replaceChildren(...(chans.hidden ? [] : [chip('channel', '', 'كل المنصات'), ...allCh.map(([c]) => chip('channel', c, chName(c), Object.fromEntries(byCh)[c] || 0))]));
    const has = Object.fromEntries(options(noStatus, 'status')), known = new Set(list.map(x => x.status));
    states.replaceChildren(chip('status', '', 'كل الحالات', real(noStatus)), ...[...Object.keys(STATUS), ...[...known].filter(k => k && !STATUS[k])].filter(k => known.has(k))
      .map(k => chip('status', k, `${ICON[k] || ''} ${STATUS[k]?.[0] || k}`, has[k] || 0, 't-' + (STATUS[k]?.[1] || 'gray'))));
    const extraOn = ['pay', 'city', 'ship', 'again'].filter(k => state[k]).length + (state.sort !== 'new');
    moreBtn.className = 'of-btn' + (state.more || extraOn ? ' on' : ''); moreBtn.setAttribute('aria-expanded', String(state.more));
    moreBtn.replaceChildren('🎛️ فلاتر أكتر', extraOn ? h('b', {}, extraOn) : '');
    extra.hidden = !state.more;
    if (state.more) extra.replaceChildren(...[
      h('label', {}, h('span', {}, 'الترتيب'), h('select', { 'data-k': 'sort', onchange: e => set({ sort: e.target.value }) }, [['new', 'الأحدث الأول'], ['old', 'الأقدم الأول'], ['high', 'الأعلى سعرًا'], ['low', 'الأقل سعرًا']].map(([v, l]) => h('option', { value: v, selected: state.sort === v }, l)))),
      pickOne('pay', ['الدفع', 'كل طرق الدفع'], options(list, 'pay')), pickOne('city', ['المدينة', 'كل المدن'], options(list, 'city')),
      pickOne('ship', ['الشحن', 'كل شركات الشحن'], options(list, 'ship').map(([v, n]) => [v, n, CONNECTORS[v]?.name])),
      list.some(x => x.times > 1) && h('button', { class: 'of-chip' + (state.again ? ' on' : ''), 'data-k': 'again', 'aria-pressed': String(state.again), onclick: () => set({ again: !state.again }) }, '⭐ عملاء متكررين بس'),
    ].filter(Boolean));
    const active = activeCount(state) - (channel ? 1 : 0);
    bar.replaceChildren(h('b', {}, rows.length ? nOrders(sum.count || rows.length) : 'مفيش طلبات'), active ? h('button', { class: 'link', onclick: clear }, `✖ امسح الفلاتر (${active})`) : '',
      first ? h('small', { class: 'muted' }, `المعروض هنا من ${whenOf(first + 'T12:00:00Z')[0]} لحد النهارده`) : '');
    tbody.replaceChildren(...(rows.length ? rows.slice(0, state.n).map(x => row(x, canSet && x.channel === 'salla' ? changeStatus : null, !!channel, store, brand, member))
      : [h('tr', { class: 'of-none' }, h('td', { colspan: 8 }, h('div', { class: 'empty' }, h('div', { class: 'of-face' }, orders.length ? '🔎' : '📭'), orders.length ? 'مفيش طلبات بالفلاتر دي' : 'مفيش طلبات اتسحبت من المنصة دي لسه.',
        active ? h('div', {}, h('button', { class: 'primary small', style: 'margin-top:10px', onclick: clear }, 'امسح الفلاتر')) : null)))]));
    more.replaceChildren(...(rows.length > state.n ? [h('button', { class: 'of-btn of-next', onclick: () => { state.n += PAGE; draw(); } }, `اعرض أكتر (${rows.length - state.n} كمان)`)] : []));
    if (focus && document.activeElement?.dataset?.k !== focus) el.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  };

  const day = (key, label) => h('label', {}, label, h('input', { type: 'date', min: first || null, max: dayOf(Date.now()), onchange: e => set({ [key]: e.target.value }) }));
  dates.append(day('from', 'من'), day('to', 'لحد'));
  const el = h('div', { class: 'of' }, kpis,
    h('div', { class: 'of-box' }, h('div', { class: 'of-top' }, h('div', { class: 'of-search' }, search), moreBtn), extra, periods, dates, chans, states),
    bar,
    h('div', { class: 'table-wrap orders-table' }, h('table', {},
      h('thead', {}, h('tr', {}, [...(channel ? [] : ['المنصة']), 'رقم', 'التاريخ', 'العميل', 'المنتجات', 'الحالة', 'الإجمالي', 'دفع / شحن'].map(t => h('th', {}, t)))),
      tbody)), more);
  draw();
  return el;
}

const hue = s => [...String(s)].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 360, 7);
function row(x, onStatus, oneChannel, store, brand, member) {
  const { o, mirror } = x, [label, color] = STATUS[o.status] || [o.status, 'gray'], c = CONNECTORS[o.channel], step = stepOf(o.status), [day, time] = whenOf(o.createdAt);
  const name = o.customer?.name || '', open = () => showOrder(o, brand, { store, member });
  const extra = [x.pay && '💳 ' + x.pay, x.ship && '🚚 ' + (CONNECTORS[x.ship]?.name || x.ship)].filter(Boolean).join(' · ');
  // الضغط على أي حتة فاضية في الطلب بيفتح تفاصيله؛ الزراير والصور وتحديد النص زي ما هم
  return h('tr', { class: `o-row t-${color}`, onclick: e => { if (!e.target.closest('button,a,input,select,img,.st-edit') && !String(getSelection())) open(); } },
    oneChannel ? null : h('td', { class: 'o-ch' }, c?.icon || '', ' ', c?.name || o.channel),
    h('td', { class: 'o-no' }, h('button', { class: 'link', title: 'تفاصيل الطلب والتواصل مع العميل', onclick: open }, '#', o.number)),
    h('td', { class: 'o-dt' }, h('span', { class: day === 'النهارده' ? 'o-now' : '' }, day), h('small', { class: 'muted' }, ' ', time)),
    h('td', { class: 'o-cu' }, h('div', { class: 'o-who' }, name ? h('i', { class: 'o-av', 'aria-hidden': 'true', style: `--h:${hue(name)}` }, [...name.trim()][0]) : null,
      h('div', {}, name, x.city ? h('small', { class: 'muted' }, ' ', x.city) : null, x.times > 1 ? h('small', { class: 'o-star', title: 'عدد طلباته في الطلبات المعروضة هنا، من غير الملغي والمسترد' }, `⭐ ${nOrders(x.times)}`) : null))),
    h('td', { class: 'o-it' }, orderItems(store, brand.id, o)),
    (() => { const td = h('td', { class: 'o-st' }, h('span', { class: `pill ${color}` }, `${ICON[o.status] || ''} ${label}`));
      if (onStatus) td.append(' ', h('button', { class: 'link small', title: 'غيّر الحالة في سلة', onclick: () => onStatus(o, td) }, '✏️'));
      if (step) td.append(h('span', { class: 'o-steps', role: 'img', 'aria-label': `الخطوة ${step} من 4` }, [1, 2, 3, 4].map(i => h('i', { class: i <= step ? 'on' : '' }))));
      return td; })(),
    h('td', { class: 'o-tot' }, h('span', { class: 'o-tl' }, 'إجمالي الطلب '), h('b', {}, money(o.total, o.currency)), piecesOf(o) ? h('small', { class: 'muted o-pc' }, `${piecesOf(o)} قطعة`) : null, mirror ? h('small', { class: 'pill gray', title: 'نسخة في المتجر لطلب منصة تانية: مابتتحسبش في المبيعات، والطلب الأصلي ظاهر من منصته' }, ' نسخة') : null),
    h('td', { class: 'muted o-ex' }, extra));
}
