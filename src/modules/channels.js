// «المنصات»: تاب لكل منصة بيع متوصلة بالبراند (سلة، أمازون، نون، ترينديول، ووكومرس…)، جواه «📦 الطلبات» (طلبات المنصة دي بس)،
// و«🏷️ المنتجات» (الكتالوج، منتجاتها، الفروق، التجهيز، الرفع، إعداداتها — من products/index.js) لمدير المنتجات ومسؤول المنصة،
// و«📊 نظرة عامة» بخصائصها، وتاب أخير «كل الطلبات» لو البراند على أكتر من منصة. لينك الطلبات القديم (#/<brand>/orders) بيفتح هنا.
// النظرة العامة:
// حالة الربط والمزامنة ومسؤول القناة، أرقام الطلبات، الحالات، طريقة الشحن (زي FBA/من عندنا في أمازون)،
// أكتر المنتجات مبيعًا، والمنتجات اللي لسه مااترفعتش عليها. عام لكل براند: بيتبني من brand.channels.
import { h, money, dateShort, empty } from '../core/ui.js';
import { CONNECTORS, CAPABILITY_LABELS } from '../connectors/index.js';
import { roleIn, productChannels, seesOrders, ordersOnly } from '../core/permissions.js';
import { STATUS, ordersTable } from './orders.js';
import { pendingOn } from './products/model.js';
import { skipSet, isMirror } from '../core/mirror.js';

// الخصائص اللي المنصة بتسحبها فعلاً لكل نوع (الباقي متاح من المنصة نفسها ولسه مش متوصل)
const WORKING = { orders: () => true, products: t => ['salla', 'woocommerce'].includes(t), abandoned_carts: t => t === 'salla',
  shipping_labels: t => t === 'salla', order_status_update: t => t === 'salla', fees: t => t === 'tiktok_shop', fba: t => t === 'amazon' };
const CH_ST = { live: ['متوصلة', 'green'], pending: ['مستنية ربط', 'gray'], error: ['فيها مشكلة', 'red'], off: ['موقوفة', 'gray'] };
const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10);
const ALL = 'all';
const ui = { tab: null, view: 'orders' };

export const salesChannels = brand => (brand.channels || []).filter(ch => CONNECTORS[ch.type]?.kind === 'sales' && ch.status !== 'off');

// يفتح على إيه: want = mahal_tab («orders:<منصة>» أو «channels:<منصة>» أو «products:<منصة>[:ready|prep|diff]»)، tab = 'orders' لما اللينك #/<brand>/orders من غير منصة (كل الطلبات)
export function openAt(want, tab, types) {
  const [kind, type, sub] = String(want || '').split(':');
  if (kind === 'products') return types.includes(type) ? { type, view: 'products', cmp: ['ready', 'prep', 'diff', 'catalog', 'where', 'done', 'cfg'].includes(sub) ? sub : null } : null;
  if (['orders', 'channels'].includes(kind) && types.includes(type)) return { type, view: kind === 'orders' ? 'orders' : 'stats' };
  return kind === 'orders' || tab === 'orders' ? { type: ALL, view: 'orders' } : null;
}

export async function render(ctx) {
  const { store, brand, member, user, tab } = ctx;
  // اللي مالوش دور في الطلبات (مدير منتجات أو مسؤول منصة بس) بيشوف منصات منتجاته من غير طلبات ولا أرقام بيع
  const only = ordersOnly(member, brand); // مدير براند مركّز على أقسام تانية: الطلبات بس
  const withOrders = seesOrders(member, brand), prodOn = only ? [] : productChannels(member, brand);
  const chans = salesChannels(brand).filter(c => withOrders || prodOn.includes(c.type));
  const want = sessionStorage.getItem('mahal_tab'), mine = /^(orders|channels|products):/.test(want || '');
  if (mine) sessionStorage.removeItem('mahal_tab');
  // آخر شهرين من كل المنصات، ولو البراند طلباته قليلة نكمّل بآخر 300 طلب مهما كان تاريخهم
  const since = new Date(Date.now() - 62 * 864e5).toISOString();
  const loadOrders = async () => { if (!withOrders) return []; const a = await store.ordersSince(brand.id, since); return a.length >= 300 ? a : store.orders(brand.id, { limit: 300 }); };
  const ordersP = loadOrders();
  if (!chans.length) { const old = await ordersP; if (old.length) return ordersTable({ store, brand, member, orders: old }); }
  if (!chans.length) return empty('مفيش منصة بيع متوصلة بالبراند ده لسه. الربط من إدارة البراند ← المتجر والدفع والشحن.');
  const em = String(user?.email || '').toLowerCase();
  // مسؤول القناة بتاعته بتظهر الأول
  chans.sort((a, b) => (String(b.owner || '').toLowerCase() === em) - (String(a.owner || '').toLowerCase() === em));
  const key = ch => ch.type + '|' + (ch.label || '');
  const [orders, items, members] = await Promise.all([
    ordersP,
    roleIn(member, brand.id, 'products') && brand.modules?.products?.enabled ? store.mdocs(brand.id, 'products', 'items').catch(() => []) : [],
    (member?.isAdmin || member?.isOwner) ? store.members().catch(() => []) : []]);
  const nameOf = e => members.find(m => m.email === e)?.name || (e ? e.split('@')[0] : '');
  // «كل الطلبات»: لو أكتر من منصة، أو فيه طلبات من منصة اتوقفت أو اتشالت
  const hasAll = withOrders && (chans.length > 1 || orders.some(o => !chans.some(c => c.type === o.channel)));
  const at = openAt(mine ? want : '', tab, chans.map(c => c.type));
  if (at) { ui.view = at.view; ui.tab = at.type === ALL ? ALL : key(chans.find(c => c.type === at.type)); }
  let cmp = at?.cmp || null; // «مستني يتضاف» من لينك «صفحتي»: لأول فتحة بس
  const shared = {}; // داتا المنتجات مشتركة بين المنصات
  let turn = 0;
  if (!(ui.tab === ALL && hasAll) && !chans.some(c => key(c) === ui.tab)) ui.tab = key(chans[0]);
  const bar = h('div', { class: 'tabs' }), body = h('div');
  const draw = () => {
    const skip = skipSet(brand); // طلبات «نسخة» (منتج وهمي عشان بوليصة منصة تانية) مابتتحسبش
    const of = c => orders.filter(o => o.channel === c.type && !isMirror(o, skip));
    const today = ry(Date.now());
    // كل تاب عليه عدد طلبات النهارده عشان يبان فين الشغل من غير ما تفتح كل منصة
    bar.replaceChildren(...chans.map(c => { const n = of(c).filter(o => o.createdAt && ry(o.createdAt) === today).length;
      return h('button', { class: key(c) === ui.tab ? 'on' : '', onclick: () => { ui.tab = key(c); draw(); } },
        `${CONNECTORS[c.type].icon} ${CONNECTORS[c.type].name}${chans.filter(x => x.type === c.type).length > 1 ? ' · ' + (c.label || '') : ''}`,
        n ? h('span', { class: 'ch-badge', title: 'طلبات النهارده' }, n) : null); }),
      ...(hasAll ? [h('button', { class: ui.tab === ALL ? 'on' : '', onclick: () => { ui.tab = ALL; draw(); } }, '📦 كل الطلبات')] : []));
    const my = ++turn; // لو اتنقل قبل ما المنتجات تحمّل، القديم مايكتبش فوق الجديد
    if (ui.tab === ALL) return body.replaceChildren(ordersTable({ store, brand, member, orders }));
    const ch = chans.find(c => key(c) === ui.tab);
    const show = (v, c = null) => () => { ui.view = v; cmp = c; draw(); };
    const views = [withOrders && ['orders', '📦 الطلبات'], prodOn.includes(ch.type) && ['products', '🏷️ المنتجات'], withOrders && !only && ['stats', '📊 نظرة عامة']].filter(Boolean);
    const view = views.some(v => v[0] === ui.view) ? ui.view : views[0][0];
    const box = h('div', {});
    body.replaceChildren(views.length < 2 ? '' : h('div', { class: 'tabs ch-sub' }, views.map(([v, l]) => h('button', { class: view === v ? 'on' : '', onclick: show(v) }, l))), box);
    if (view === 'products') {
      box.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
      const open = cmp; cmp = null;
      import('./products/index.js').then(m => m.render({ ...ctx, role: roleIn(member, brand.id, 'products'), tab: null, channel: ch.type, cmp: open, shared }))
        .then(el => { if (my === turn) box.replaceChildren(el); }, e => { if (my === turn) box.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); });
    } else box.replaceChildren(...(view === 'orders' ? [ordersTable({ store, brand, member, orders, channel: ch.type })]
      : channelView(ch, of(ch), items, brand, nameOf, show('orders'), prodOn.includes(ch.type) ? show : null)));
  };
  draw();
  return h('div', { class: 'channels' }, bar, body);
}

export function channelStats(os, today = ry(Date.now())) {
  const m0 = today.slice(0, 8) + '01', w0 = new Date(Date.parse(today) - 6 * 864e5).toISOString().slice(0, 10);
  const prevEnd = new Date(Date.parse(m0) - 864e5).toISOString().slice(0, 10), prev = prevEnd.slice(0, 8) + '01';
  // نفس الفترة من الشهر اللي فات (من أوله لنفس اليوم) عشان المقارنة تبقى عادلة في نص الشهر
  const sameEnd = prev.slice(0, 8) + String(Math.min(+today.slice(8, 10), +prevEnd.slice(8, 10))).padStart(2, '0');
  const live = o => !['cancelled', 'refunded', 'failed'].includes(o.status);
  const inR = (a, b) => os.filter(o => o.createdAt && ry(o.createdAt) >= a && ry(o.createdAt) <= b);
  const sum = a => Math.round(a.filter(live).reduce((s, o) => s + (+o.total || 0), 0) * 100) / 100;
  const month = inR(m0, today), last = inR(prev, prevEnd), same = inR(prev, sameEnd);
  const by = (a, f) => a.reduce((r, o) => { const k = f(o) || '—'; r[k] = (r[k] || 0) + 1; return r; }, {});
  // أكتر المنتجات: بالاسم (نفس المنتج بأكتر من كود/سعر يتجمع في سطر واحد)
  const prods = {};
  for (const o of month.filter(live)) for (const i of Array.isArray(o.items) ? o.items : []) {
    const k = String(i.name || i.sku || '').trim().toLowerCase(); if (!k) continue;
    (prods[k] ||= { name: i.name || i.sku, sku: i.sku || '', qty: 0, total: 0 });
    prods[k].qty += +i.qty || 0; prods[k].total += +i.total || (+i.price || 0) * (+i.qty || 0);
  }
  // آخر 30 يوم يوم بيوم (للرسم)
  const daily = [];
  for (let n = 29; n >= 0; n--) {
    const d = new Date(Date.parse(today) - n * 864e5).toISOString().slice(0, 10), a = inR(d, d);
    daily.push({ d, n: a.length, rev: sum(a) });
  }
  return {
    today: inR(today, today).length, week: inR(w0, today).length, month: month.length, monthRev: sum(month), lastMonth: last.length, lastRev: sum(last),
    sameMonth: same.length, sameRev: sum(same),
    avg: month.filter(live).length ? Math.round(sum(month) / month.filter(live).length) : 0,
    cancel: month.length ? Math.round(100 * month.filter(o => !live(o)).length / month.length) : 0,
    statuses: by(month, o => o.status), fulfil: by(month, o => { const x = Object.values(o.ext || {})[0]; return x?.fulfillment || null; }),
    open: os.filter(o => ['new', 'on_hold', 'preparing'].includes(o.status)).length,
    top: Object.values(prods).sort((a, b) => b.qty - a.qty || b.total - a.total).slice(0, 8),
    daily,
  };
}

const FULFIL = { AFN: 'شحن أمازون (FBA)', MFN: 'شحن من عندنا', FBN: 'شحن نون (FBN)' };
const TONE = { blue: '#3b82f6', green: '#16a34a', orange: '#f59e0b', purple: '#8b5cf6', red: '#dc2626', gray: '#9ca3af' };
const pct = (a, b) => b ? Math.round(100 * (a - b) / b) : null;

// فرق عن نفس الفترة الشهر اللي فات: سهم ولون + الرقم القديم
function delta(now, before, fmt = x => x) {
  const p = pct(now, before);
  if (p == null) return h('small', { class: 'muted' }, before ? '' : 'مفيش مقارنة');
  const cls = p > 0 ? 'up' : p < 0 ? 'down' : '';
  return h('small', { class: 'ch-delta ' + cls, title: 'مقارنة بنفس الفترة من الشهر اللي فات' },
    (p > 0 ? '▲ ' : p < 0 ? '▼ ' : '') + Math.abs(p) + '%', h('span', { class: 'muted' }, ` (كان ${fmt(before)})`));
}

// رسم أعمدة بسيط: طلبات كل يوم في آخر 30 يوم، الوقوف على العمود بيوري التفاصيل
function dailyChart(daily, cur) {
  const max = Math.max(1, ...daily.map(x => x.n));
  const total = daily.reduce((s, x) => s + x.n, 0);
  if (!total) return h('div', { class: 'small muted', style: 'padding:18px 0' }, 'مفيش طلبات في آخر 30 يوم.');
  const tip = h('div', { class: 'ch-tip small muted' }, 'وقّف على أي يوم تشوف طلباته');
  return h('div', {},
    h('div', { class: 'ch-bars', role: 'img', 'aria-label': `طلبات آخر 30 يوم: ${total}` },
      daily.map(x => {
        const label = `${dateShort(x.d + 'T12:00:00Z')}: ${x.n} طلب${x.rev ? ' · ' + money(x.rev, cur) : ''}`;
        const show = () => { tip.textContent = label; tip.classList.remove('muted'); };
        return h('div', { class: 'ch-bar' + (x.n ? '' : ' zero'), title: label, onmouseenter: show, onclick: show },
          h('i', { style: `height:${x.n ? Math.max(6, Math.round(100 * x.n / max)) : 2}%` }));
      })),
    h('div', { class: 'ch-axis small muted' }, h('span', {}, dateShort(daily[0].d + 'T12:00:00Z')), h('span', {}, 'النهارده')),
    tip);
}

// شريط الحالات: كل حالة بلونها وعددها، والأسماء مكتوبة جنبها (مش بالألوان بس)
function statusBar(statuses) {
  const list = Object.entries(statuses).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((s, [, n]) => s + n, 0);
  if (!total) return h('div', { class: 'small muted' }, 'مفيش طلبات الشهر ده');
  const col = k => TONE[STATUS[k]?.[1]] || TONE.gray;
  return [
    h('div', { class: 'ch-stack' }, list.map(([k, n]) => h('i', { style: `flex:${n};background:${col(k)}`, title: `${STATUS[k]?.[0] || k}: ${n}` }))),
    h('div', { class: 'ch-legend small' }, list.map(([k, n]) => h('span', {}, h('i', { style: `background:${col(k)}` }), `${STATUS[k]?.[0] || k} `, h('b', {}, n),
      h('span', { class: 'muted' }, ` ${Math.round(100 * n / total)}%`)))),
  ];
}

function channelView(ch, os, items, brand, nameOf, openOrders, show) {
  const c = CONNECTORS[ch.type], s = channelStats(os), cur = os[0]?.currency || brand.currency || 'SAR';
  const st = CH_ST[ch.status === 'on' ? 'live' : ch.status] || CH_ST.pending;
  // مترفوع = متعلّم يدوي (listed) أو مربوط بمنتج على المنصة نفسها (links من السحب/الرفع)
  const on = i => !!(i.listed?.[ch.type] || i.links?.[ch.type]?.ref);
  const pending = pendingOn(items, ch.type, brand); // خلص الرحلة ومتختار للمنصة دي ولسه مش عليها
  const listed = items.filter(i => !i.deleted && on(i));
  const caps = ch.capabilities || c.capabilities || [];
  const fulfil = Object.entries(s.fulfil).filter(([k]) => k !== '—');
  const hasAds = (brand.channels || []).some(x => x.type === ch.type + '_ads' && x.status !== 'off');
  const kpi = (label, v, sub, cls = '') => h('div', { class: 'ch-kpi ' + cls }, h('span', {}, label), h('b', {}, v), sub || null);
  const sync = ch.lastSync ? new Date(ch.lastSync).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : null;
  const maxQ = Math.max(1, ...s.top.map(p => p.qty));

  return [
    // الراس: اسم المنصة وحالتها ومسؤولها والمزامنة + اختصارات
    h('div', { class: 'card ch-head' },
      h('div', { class: 'ch-id' },
        h('div', { class: 'ch-logo' }, c.icon),
        h('div', {},
          h('div', { class: 'ff-o-head' }, h('b', { style: 'font-size:1.2em' }, c.name), h('span', { class: 'pill ' + st[1] }, st[0]),
            ch.label || ch.info?.account ? h('span', { class: 'muted small' }, ch.info?.account || ch.label) : null),
          h('div', { class: 'ch-meta small' },
            ch.owner ? h('span', {}, '👤 ', h('b', {}, nameOf(ch.owner))) : h('span', { class: 'muted', title: 'من إدارة البراند ← المتجر والدفع والشحن' }, '👤 مالهاش مسؤول'),
            sync ? h('span', { title: `اتسحب ${ch.syncedTotal || 0} طلب لحد دلوقتي` }, '🔄 آخر مزامنة ', sync) : h('span', { class: 'muted' }, '🔄 لسه مااتسحبش طلبات'),
            ch.info?.markets?.length ? h('span', {}, '🌍 ', ch.info.markets.join('، ')) : null))),
      h('div', { class: 'ch-actions' },
        h('button', { class: 'btn primary small', onclick: openOrders }, '📦 الطلبات'),
        show ? h('button', { class: 'btn small', onclick: show('products') }, '🏷️ المنتجات') : null,
        hasAds ? h('a', { class: 'btn small', href: `#/${brand.id}/ads` }, '📣 الإعلانات') : null),
      ch.syncError || ch.lastError ? h('div', { class: 'err', style: 'flex-basis:100%;overflow-wrap:anywhere' }, '⚠️ ', ch.syncError || ch.lastError, ch.syncError && ch.syncErrorSince ? ` (من ${new Date(ch.syncErrorSince).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })})` : null) : null),

    s.open ? h('button', { class: 'ch-alert', onclick: openOrders },
      h('b', {}, `⏳ ${s.open} طلب مفتوح`), h('span', {}, ' محتاج تجهيز أو متابعة'), h('span', { class: 'ch-go' }, 'افتح ←')) : null,

    h('div', { class: 'ch-kpis' },
      kpi('مبيعات الشهر', money(s.monthRev, cur), delta(s.monthRev, s.sameRev, v => money(v, cur)), 'main'),
      kpi('طلبات الشهر', s.month, delta(s.month, s.sameMonth)),
      kpi('النهارده', s.today, h('small', { class: 'muted' }, `آخر 7 أيام: ${s.week}`)),
      kpi('متوسط الطلب', money(s.avg, cur)),
      kpi('ملغي/مرتجع', s.cancel + '%', null, s.cancel >= 15 ? 'warn' : ''),
      kpi('الشهر اللي فات كله', money(s.lastRev, cur), h('small', { class: 'muted' }, `${s.lastMonth} طلب`))),

    h('div', { class: 'card' }, h('div', { class: 'ch-title' }, h('b', {}, 'الطلبات يوم بيوم'), h('span', { class: 'muted small' }, 'آخر 30 يوم')), dailyChart(s.daily, cur)),

    h('div', { class: 'ch-grid' },
      h('div', { class: 'card' }, h('div', { class: 'ch-title' }, h('b', {}, 'حالات طلبات الشهر')), statusBar(s.statuses),
        fulfil.length ? [h('div', { class: 'ch-title', style: 'margin-top:16px' }, h('b', {}, 'طريقة الشحن')),
          h('div', { class: 'chips' }, fulfil.map(([k, n]) => h('span', { class: 'chip' }, `${FULFIL[k] || k}: `, h('b', {}, n))))] : null),
      h('div', { class: 'card' }, h('div', { class: 'ch-title' }, h('b', {}, 'أكتر المنتجات مبيعًا'), h('span', { class: 'muted small' }, 'الشهر ده')),
        s.top.length ? h('ol', { class: 'ch-top' }, s.top.map(p => h('li', {},
          h('div', { class: 'ch-top-row' }, h('span', { class: 'ch-top-name', dir: 'auto', title: p.name + (p.sku ? ` (${p.sku})` : '') }, p.name),
            h('span', { class: 'ch-top-n' }, h('b', {}, p.qty), ' قطعة', p.total ? h('span', { class: 'muted' }, ' · ' + money(p.total, cur)) : null)),
          h('div', { class: 'ch-meter' }, h('i', { style: `width:${Math.round(100 * p.qty / maxQ)}%` })))))
          : h('div', { class: 'small muted' }, 'مفيش مبيعات الشهر ده لسه.'))),

    items.length ? h('div', { class: 'card' }, h('div', { class: 'ch-title' }, h('b', {}, `المنتجات على ${c.name}`),
        h('span', { class: 'small muted' }, `${listed.length} مترفوع من ${listed.length + pending.length}`)),
      h('div', { class: 'ch-meter big' }, h('i', { style: `width:${listed.length + pending.length ? Math.round(100 * listed.length / (listed.length + pending.length)) : 0}%` })),
      pending.length ? [h('div', { class: 'small', style: 'margin-top:10px' }, `⏳ جاهز ولسه مااترفعش (${pending.length}):`),
        h('div', { class: 'chips', style: 'margin-top:6px' }, pending.slice(0, 12).map(i => h('span', { class: 'chip', title: i.name || '' }, i.sku || i.id, i.name ? ' · ' + String(i.name).slice(0, 30) : '')),
          pending.length > 12 ? h('span', { class: 'muted' }, `+${pending.length - 12}`) : null)]
        : h('div', { class: 'small muted', style: 'margin-top:8px' }, '✓ كل المنتجات الجاهزة مترفوعة.'),
      show ? h('button', { class: 'btn small', onclick: show('products', 'ready'), style: 'margin-top:10px' }, '🛒 علّم المترفوع من المنتجات') : null) : null,

    // تفاصيل ثانوية: مقفولة لحد ما حد يفتحها
    h('details', { class: 'card ch-more' }, h('summary', {}, h('b', {}, `خصائص ${c.name} والإعلانات`)),
      h('div', { class: 'chips', style: 'margin-top:10px' }, caps.map(k => { const ok = WORKING[k]?.(ch.type); return h('span', { class: 'chip' + (ok ? '' : ' off'), title: ok ? 'شغالة في المنصة' : 'المنصة بتديها ولسه مش متوصلة في Mahal Comp' }, (ok ? '✓ ' : '○ ') + (CAPABILITY_LABELS[k] || k)); })),
      h('div', { class: 'small muted', style: 'margin-top:6px' }, '✓ شغالة في المنصة · ○ المنصة بتديها ولسه متوصلتش هنا'),
      h('div', { class: 'small', style: 'margin-top:12px' }, hasAds
        ? h('a', { href: `#/${brand.id}/ads` }, `📣 إعلانات ${c.name} متوصلة ← افتح الإعلانات`)
        : `📣 إعلانات ${c.name} لسه مش متوصلة بالمنصة. صرفها يتسجّل يدوي في قسم الإعلانات لحد ما ربطها يتعمل.`)),
  ].filter(Boolean);
}
