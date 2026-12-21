// «المنصات»: تاب لكل منصة بيع متوصلة بالبراند (سلة، أمازون، نون، ترينديول، ووكومرس…) بخصائصها:
// حالة الربط والمزامنة ومسؤول القناة، أرقام الطلبات، الحالات، طريقة الشحن (زي FBA/من عندنا في أمازون)،
// أكتر المنتجات مبيعًا، المنتجات اللي لسه مااترفعتش عليها، وآخر الطلبات. عام لكل براند: بيتبني من brand.channels.
import { h, money, dateShort, empty } from '../core/ui.js';
import { CONNECTORS, CAPABILITY_LABELS } from '../connectors/index.js';
import { roleIn } from '../core/permissions.js';
import { STATUS } from './orders.js';
import { skipSet, isMirror } from '../core/mirror.js';

// الخصائص اللي المنصة بتسحبها فعلاً لكل نوع (الباقي متاح من المنصة نفسها ولسه مش متوصل)
const WORKING = { orders: () => true, products: t => ['salla', 'woocommerce'].includes(t), abandoned_carts: t => t === 'salla',
  shipping_labels: t => t === 'salla', order_status_update: t => t === 'salla', fees: t => t === 'tiktok_shop', fba: t => t === 'amazon' };
const CH_ST = { live: ['متوصلة', 'green'], pending: ['مستنية ربط', 'gray'], error: ['فيها مشكلة', 'red'], off: ['موقوفة', 'gray'] };
const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10);
const ui = { tab: null };

export const salesChannels = brand => (brand.channels || []).filter(ch => CONNECTORS[ch.type]?.kind === 'sales' && ch.status !== 'off');

export async function render({ store, brand, member, user }) {
  const chans = salesChannels(brand);
  if (!chans.length) return empty('مفيش منصة بيع متوصلة بالبراند ده لسه. الربط من الإدارة ← البراند ← القنوات.');
  const em = String(user?.email || '').toLowerCase();
  // مسؤول القناة بتاعته بتظهر الأول
  chans.sort((a, b) => (String(b.owner || '').toLowerCase() === em) - (String(a.owner || '').toLowerCase() === em));
  const key = ch => ch.type + '|' + (ch.label || '');
  if (!chans.some(c => key(c) === ui.tab)) ui.tab = key(chans[0]);
  const since = new Date(Date.now() - 62 * 864e5).toISOString();
  const [orders, items, members] = await Promise.all([
    store.ordersSince(brand.id, since).catch(() => []),
    roleIn(member, brand.id, 'products') && brand.modules?.products?.enabled ? store.mdocs(brand.id, 'products', 'items').catch(() => []) : [],
    (member?.isAdmin || member?.isOwner) ? store.members().catch(() => []) : []]);
  const nameOf = e => members.find(m => m.email === e)?.name || (e ? e.split('@')[0] : '');
  const bar = h('div', { class: 'tabs' }), body = h('div');
  const draw = () => {
    bar.replaceChildren(...chans.map(c => h('button', { class: key(c) === ui.tab ? 'on' : '', onclick: () => { ui.tab = key(c); draw(); } },
      `${CONNECTORS[c.type].icon} ${CONNECTORS[c.type].name}${chans.filter(x => x.type === c.type).length > 1 ? ' · ' + (c.label || '') : ''}`)));
    const ch = chans.find(c => key(c) === ui.tab);
    const skip = skipSet(brand); // طلبات «نسخة» (منتج وهمي عشان بوليصة منصة تانية) مابتتحسبش
    body.replaceChildren(...channelView(ch, orders.filter(o => o.channel === ch.type && !isMirror(o, skip)), items, brand, nameOf));
  };
  draw();
  return h('div', { class: 'channels' }, bar, body);
}

export function channelStats(os, today = ry(Date.now())) {
  const m0 = today.slice(0, 8) + '01', w0 = new Date(Date.parse(today) - 6 * 864e5).toISOString().slice(0, 10);
  const prev = new Date(Date.parse(m0) - 864e5).toISOString().slice(0, 8) + '01';
  const live = o => !['cancelled', 'refunded', 'failed'].includes(o.status);
  const inR = (a, b) => os.filter(o => o.createdAt && ry(o.createdAt) >= a && ry(o.createdAt) <= b);
  const sum = a => Math.round(a.filter(live).reduce((s, o) => s + (+o.total || 0), 0) * 100) / 100;
  const month = inR(m0, today), last = inR(prev, new Date(Date.parse(m0) - 864e5).toISOString().slice(0, 10));
  const by = (a, f) => a.reduce((r, o) => { const k = f(o) || '—'; r[k] = (r[k] || 0) + 1; return r; }, {});
  const prods = {};
  for (const o of month.filter(live)) for (const i of o.items || []) { const k = i.sku || i.name; if (!k) continue; (prods[k] ||= { name: i.name || k, qty: 0, total: 0 }); prods[k].qty += +i.qty || 0; prods[k].total += +i.total || (+i.price || 0) * (+i.qty || 0); }
  return {
    today: inR(today, today).length, week: inR(w0, today).length, month: month.length, monthRev: sum(month), lastMonth: last.length, lastRev: sum(last),
    avg: month.filter(live).length ? Math.round(sum(month) / month.filter(live).length) : 0,
    cancel: month.length ? Math.round(100 * month.filter(o => !live(o)).length / month.length) : 0,
    statuses: by(month, o => o.status), fulfil: by(month, o => { const x = Object.values(o.ext || {})[0]; return x?.fulfillment || null; }),
    open: os.filter(o => ['new', 'on_hold', 'preparing'].includes(o.status)).length,
    top: Object.values(prods).sort((a, b) => b.qty - a.qty).slice(0, 8),
  };
}

const FULFIL = { AFN: 'شحن أمازون (FBA)', MFN: 'شحن من عندنا', FBN: 'شحن نون (FBN)' };

function channelView(ch, os, items, brand, nameOf) {
  const c = CONNECTORS[ch.type], s = channelStats(os), cur = os[0]?.currency || 'SAR';
  const st = CH_ST[ch.status === 'on' ? 'live' : ch.status] || CH_ST.pending;
  const kpi = (label, v, sub) => h('div', { class: 'kpi' }, h('b', {}, v), h('span', {}, label), sub ? h('small', { class: 'muted' }, sub) : null);
  // مترفوع = متعلّم يدوي (listed) أو مربوط بمنتج على المنصة نفسها (links من السحب/الرفع)
  const on = i => !!(i.listed?.[ch.type] || i.links?.[ch.type]?.ref);
  const pending = items.filter(i => !i.deleted && ['ready', 'live'].includes(i.status) && !on(i));
  const listed = items.filter(i => !i.deleted && on(i));
  const caps = ch.capabilities || c.capabilities || [];
  const fulfil = Object.entries(s.fulfil).filter(([k]) => k !== '—');
  return [
    h('div', { class: 'card' },
      h('div', { class: 'ff-o-head' }, h('b', { style: 'font-size:1.15em' }, `${c.icon} ${c.name}`), h('span', { class: 'pill ' + st[1] }, st[0]),
        ch.info?.account ? h('span', { class: 'muted' }, ch.info.account) : null),
      h('div', { class: 'small', style: 'margin-top:6px;line-height:1.9' },
        ch.owner ? h('div', {}, '👤 مسؤول القناة: ', h('b', {}, nameOf(ch.owner))) : h('div', { class: 'muted' }, '👤 مالهاش مسؤول لسه (من الإدارة ← البراند ← القنوات)'),
        ch.lastSync ? h('div', {}, `🔄 آخر مزامنة ${new Date(ch.lastSync).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · اتسحب ${ch.syncedTotal || 0} طلب لحد دلوقتي`) : h('div', { class: 'muted' }, '🔄 لسه مااتسحبش طلبات'),
        ch.syncError || ch.lastError ? h('div', { class: 'err' }, '⚠️ ', ch.syncError || ch.lastError) : null,
        ch.info?.markets?.length ? h('div', {}, '🌍 الأسواق: ', ch.info.markets.join('، ')) : null)),
    h('div', { class: 'kpis' }, kpi('النهارده', s.today), kpi('آخر 7 أيام', s.week), kpi('الشهر ده', s.month, `الشهر اللي فات ${s.lastMonth}`),
      kpi('مبيعات الشهر', money(s.monthRev, cur), `اللي فات ${money(s.lastRev, cur)}`), kpi('متوسط الطلب', money(s.avg, cur)),
      kpi('ملغي/مرتجع', s.cancel + '%'), s.open ? kpi('مفتوحة', s.open, 'محتاجة تجهيز') : null),
    h('div', { class: 'card' }, h('b', {}, 'حالات طلبات الشهر'), h('div', { class: 'chips', style: 'margin-top:6px' },
      Object.entries(s.statuses).length ? Object.entries(s.statuses).map(([k, n]) => h('span', { class: 'chip' }, `${STATUS[k]?.[0] || k}: ${n}`)) : h('span', { class: 'muted' }, 'مفيش طلبات الشهر ده')),
      fulfil.length ? [h('b', { style: 'display:block;margin-top:10px' }, 'طريقة الشحن'), h('div', { class: 'chips', style: 'margin-top:6px' }, fulfil.map(([k, n]) => h('span', { class: 'chip' }, `${FULFIL[k] || k}: ${n}`)))] : null),
    s.top.length ? h('div', { class: 'card' }, h('b', {}, 'أكتر المنتجات مبيعًا الشهر ده'),
      h('div', { class: 'table-wrap' }, h('table', {}, h('tr', {}, h('th', {}, 'المنتج'), h('th', {}, 'الكمية'), h('th', {}, 'المبيعات')),
        s.top.map(p => h('tr', {}, h('td', {}, p.name), h('td', {}, p.qty), h('td', {}, p.total ? money(p.total, cur) : '—')))))) : null,
    items.length ? h('div', { class: 'card' }, h('b', {}, `المنتجات على ${c.name}`),
      h('div', { class: 'small', style: 'margin-top:6px' }, `✓ متعلّم إنه مترفوع: ${listed.length} · ⏳ جاهز ولسه مااترفعش: ${pending.length}`),
      pending.length ? h('div', { class: 'chips', style: 'margin-top:6px' }, pending.slice(0, 12).map(i => h('span', { class: 'chip' }, i.sku || i.id, i.name ? ' · ' + String(i.name).slice(0, 30) : '')), pending.length > 12 ? h('span', { class: 'muted' }, `+${pending.length - 12}`) : null) : null,
      h('a', { class: 'btn small', href: `#/${brand.id}/products`, onclick: () => sessionStorage.setItem('mahal_tab', 'market'), style: 'margin-top:8px;display:inline-block' }, '🛒 علّم المترفوع من المنتجات')) : null,
    h('div', { class: 'card' }, h('b', {}, `📣 إعلانات ${c.name}`),
      (brand.channels || []).some(x => x.type === ch.type + '_ads' && x.status !== 'off')
        ? h('a', { class: 'btn small', href: `#/${brand.id}/ads`, style: 'margin-top:6px;display:inline-block' }, 'افتح الإعلانات ←')
        : h('div', { class: 'small muted', style: 'margin-top:6px' }, `إعلانات ${c.name} لسه مش متوصلة بالمنصة. صرفها يتسجّل يدوي في قسم الإعلانات لحد ما ربطها يتعمل.`)),
    h('div', { class: 'card' }, h('b', {}, `خصائص ${c.name}`),
      h('div', { class: 'chips', style: 'margin-top:6px' }, caps.map(k => { const on = WORKING[k]?.(ch.type); return h('span', { class: 'chip' + (on ? '' : ' off'), title: on ? 'شغالة في المنصة' : 'المنصة بتديها ولسه مش متوصلة في Mahal Comp' }, (on ? '✓ ' : '○ ') + (CAPABILITY_LABELS[k] || k)); })),
      h('div', { class: 'small muted', style: 'margin-top:6px' }, '✓ شغالة في المنصة · ○ المنصة بتديها ولسه متوصلتش هنا')),
    h('div', { class: 'card' }, h('b', {}, `آخر طلبات ${c.name}`),
      os.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('tr', {}, ['الطلب', 'التاريخ', 'الحالة', 'الإجمالي', 'المدينة', 'المنتجات'].map(x => h('th', {}, x))),
        os.slice(0, 40).map(o => h('tr', {}, h('td', { dir: 'ltr' }, o.number), h('td', {}, dateShort(o.createdAt)),
          h('td', {}, h('span', { class: 'pill ' + (STATUS[o.status]?.[1] || 'gray') }, STATUS[o.status]?.[0] || o.status)),
          h('td', {}, money(o.total, o.currency)), h('td', {}, o.customer?.city || ''),
          h('td', { class: 'small' }, (o.items || []).map(i => `${i.name || i.sku} ×${i.qty}`).join('، ').slice(0, 120)))))) : empty('مفيش طلبات اتسحبت من المنصة دي في آخر شهرين.'),
      h('a', { class: 'btn small', href: `#/${brand.id}/orders`, onclick: () => sessionStorage.setItem('mahal_tab', 'orders:' + ch.type), style: 'margin-top:8px;display:inline-block' }, 'كل الطلبات ←')),
  ].filter(Boolean);
}
