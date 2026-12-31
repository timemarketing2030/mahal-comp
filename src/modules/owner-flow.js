// «الصرف والعائد» في لوحة المالك (طلب اسلام 31-12): صرف الإعلانات والمبيعات والعائد وعدد الطلبات، النهارده وامبارح والشهر،
// المجمّع فوق وكل براند لوحده تحته، ومن كل براند زرار يفتح متابعة طلباته. الأرقام كلها من accountingSummary (نفس الحسابات).
import { h, money, brandLogo } from '../core/ui.js';
import { seesOrders } from '../core/permissions.js';
import { skipSet, isMirror } from '../core/mirror.js';

const NOT_SALE = ['pending_payment', 'cancelled', 'failed', 'refunded']; // نفس accounting.js على السيرفر
const ryDay = iso => new Date(Date.parse(iso) + 3 * 36e5).toISOString().slice(0, 10);
export const dayBefore = d => new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
export const moveYm = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
export const lastDay = ym => dayBefore(moveYm(ym, 1) + '-01');

const roas = x => x.ads > 0 ? Math.round((x.revenue / x.ads) * 100) / 100 : null;
// سطر واحد من يوم أو من مجموع: صرف الإعلانات، المبيعات، العائد، الطلبات، وكل المصروفات
export const flowOf = x => ({ ads: x.ads || 0, revenue: x.revenue || 0, orders: x.orders || 0, roas: roas(x),
  spent: (x.cogs || 0) + (x.shipping || 0) + (x.fees || 0) + (x.ads || 0) + (x.expenses || 0) });
// x = براند (أو المجمّع) من accountingSummary. الشهر الحالي: النهارده وامبارح والشهر، والشهر القديم: الشهر بس.
// extra = يوم امبارح لو كان في الشهر اللي فات (أول يوم في الشهر)
export function flowRows(x, { today, month, extra = null }) {
  const on = d => x.days.find(y => y.date === d), rows = [], t = on(today);
  if (t) {
    const y = on(dayBefore(today)) || extra;
    // صرف النهارده صفر والشهر فيه صرف = المنصات لسه مابعتتش صرف اليوم، مش «ماصرفناش»
    rows.push({ label: 'النهارده', ...flowOf(t), waiting: !t.ads && x.totals.ads > 0 });
    if (y) rows.push({ label: 'امبارح', ...flowOf(y) });
  }
  return [...rows, { label: month, total: true, ...flowOf(x.totals) }];
}
// طلبات براند حساباته مش مفعّلة: العدد من الطلبات نفسها بنفس قاعدة «الطلب اللي بيتحسب بيع»
export function countOrders(orders, brand, today) {
  const skip = skipSet(brand), os = orders.filter(o => o.createdAt && !NOT_SALE.includes(o.status) && !isMirror(o, skip));
  return { today: os.filter(o => ryDay(o.createdAt) === today).length, month: os.length };
}

if (!document.getElementById('own-flow-css')) document.head.append(h('style', { id: 'own-flow-css' }, `
.of { display:grid; gap:12px; grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr)); }
.of-c { background:#1b2838; border-radius:14px; padding:12px 14px; min-width:0; display:grid; gap:10px; align-content:start; }
.of-c.all { grid-column:1 / -1; border:1px solid #3a5577; }
.of-n { display:flex; align-items:center; gap:8px; font-weight:700; min-width:0; }
.of-t { display:grid; grid-template-columns:minmax(0,1.15fr) minmax(0,1.15fr) minmax(0,1.15fr) minmax(0,1fr) minmax(0,.7fr); gap:0; align-items:stretch; }
.of-t > * { padding:7px 0; border-top:1px solid #223146; min-width:0; }
.of-t > .hd { color:#8193a8; font-size:.76em; border-top:0; padding-top:0; }
.of-t > .nu { font-family:ui-monospace,'SF Mono',Consolas,monospace; font-weight:600; white-space:nowrap; }
.of-t > .tt { font-weight:700; } .of-c.all .of-t > .nu { font-size:1.15em; }
.of-t > .ro { color:#5fd3b0; } .of-t > .ro.low { color:#ff8a80; }
.of-t > .wait { color:#8193a8; font-weight:400; }
.of-f { color:#a9b8c9; font-size:.84em; line-height:1.7; }
.of-go { display:flex; flex-wrap:wrap; gap:8px; }
.dash .of-go a, .of-m button, .of-pick button { background:#223146; color:#e8eef6; border:1px solid #3a5577; border-radius:10px; min-height:40px; padding:6px 14px; font:inherit; font-size:.9em; display:inline-flex; align-items:center; gap:6px; cursor:pointer; }
.dash .of-go a:hover, .of-m button:hover:not(:disabled), .of-pick button:hover { background:#2c405a; }
.of-m { display:flex; align-items:center; gap:8px; font-size:.95em; } .of-m button { padding:6px 12px; } .of-m button:disabled { opacity:.35; cursor:default; }
.of-pick { display:flex; flex-wrap:wrap; gap:8px; margin:10px 0; } .of-pick button.on { background:#5fd3b0; border-color:#5fd3b0; color:#0f1722; font-weight:700; }
.of-days { margin-top:12px; } .of-days summary { cursor:pointer; padding:8px 0; color:#c7d3e0; }
.of-warn { color:#f0c49a; font-size:.84em; line-height:1.7; margin:10px 0 0; }
.of h4 { margin:0; }
@media (max-width:640px) { .of-c { padding:10px; } .of-t { font-size:.86em; } .of-t > .nu, .of-c.all .of-t > .nu { font-family:inherit; font-size:1em; } }
`));

const num = v => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(v || 0);
const HEAD = ['', 'صرف الإعلانات', 'المبيعات', 'العائد', 'الطلبات'];
const table = rows => h('div', { class: 'of-t', role: 'table' }, HEAD.map(t => h('span', { class: 'hd' }, t)),
  rows.map(r => [h('span', { class: r.total ? 'tt' : '' }, r.label),
    h('span', { class: 'nu' + (r.waiting ? ' wait' : '') }, r.waiting ? 'لسه' : num(r.ads)), h('span', { class: 'nu' }, num(r.revenue)),
    h('span', { class: 'nu ro' + (r.roas != null && r.roas < 1 ? ' low' : '') }, r.roas == null ? '—' : r.roas + '×'), h('span', { class: 'nu' }, num(r.orders))]));
const ordersLink = (b, text) => h('a', { href: `#/${b.id}/orders` }, text);

// first = وعد accountingSummary بتاع الشهر الحالي (نفس اللي باقي اللوحة بتستخدمه)، accs = البراندات اللي حساباتها مفعّلة
export function flowSection({ store, member, brands, accs, first, today, monthName }) {
  const now = today.slice(0, 7), many = brands.length > 1, got = new Map();
  let ym = now, turn = 0;
  const body = h('div', {}), label = h('b', {});
  const nav = n => h('button', { type: 'button', 'aria-label': n < 0 ? 'الشهر اللي قبله' : 'الشهر اللي بعده', onclick: () => { ym = moveYm(ym, n); draw(); } }, n < 0 ? '→' : '←');
  const prev = nav(-1), next = nav(1);
  const sum = (from, to, light) => store.call('accountingSummary', { brandIds: accs.map(b => b.id), from, to, light });
  const load = m => {
    if (!got.has(m)) {
      const p = !accs.length ? Promise.resolve(null) : m === now ? first : sum(m + '-01', lastDay(m));
      // أول يوم في الشهر: امبارح في الشهر اللي فات
      const y = accs.length && m === now && today.endsWith('-01') ? sum(dayBefore(today), dayBefore(today), true).catch(() => null) : null;
      const rest = brands.filter(b => !accs.includes(b) && seesOrders(member, b));
      const counts = Promise.all(rest.map(async b => [b.id, await store.ordersSince(b.id, new Date(m + '-01T00:00:00+03:00').toISOString())
        .then(os => countOrders(os.filter(o => ryDay(o.createdAt).startsWith(m)), b, today), () => null)]));
      const all = Promise.all([p, y, counts]);
      all.catch(() => got.delete(m)); // وقع: يتجرب تاني المرة الجاية
      got.set(m, all);
    }
    return got.get(m);
  };

  const cardOf = (x, b, extra) => {
    const rows = flowRows(x, { today, month: monthName(ym), extra: extra?.days?.[0] }), cur = x.currency, day = rows.length > 1 ? rows[0] : null, m = rows.at(-1);
    return h('div', { class: 'of-c' },
      h('a', { class: 'of-n', href: `#/${b.id}/home` }, brandLogo(b, 24), b.name),
      table(rows),
      h('div', { class: 'of-f' }, `كل المصروفات (بضاعة وشحن وإعلانات ومصاريف): ${day ? `النهارده ${money(day.spent, cur)} · ` : ''}${monthName(ym)} ${money(m.spent, cur)}`, h('br'), `صافي الربح في ${monthName(ym)}: ${money(x.totals.net, cur)}`),
      seesOrders(member, b) ? h('div', { class: 'of-go' }, ordersLink(b, '📦 تابع الطلبات ←')) : null);
  };
  const plainCard = (b, c) => h('div', { class: 'of-c' }, h('a', { class: 'of-n', href: `#/${b.id}/home` }, brandLogo(b, 24), b.name),
    h('div', { class: 'of-f' }, c ? `الطلبات: ${ym === now ? `النهارده ${c.today} · ` : ''}${monthName(ym)} ${c.month}` : null, c ? h('br') : null, 'الصرف والعائد بيظهروا لما حسابات البراند تتفعّل.'),
    seesOrders(member, b) ? h('div', { class: 'of-go' }, ordersLink(b, '📦 تابع الطلبات ←')) : null);

  // يوم بيوم: بيتفتح لو حب، باختيار المجمّع أو براند
  let scope = 'all', opened = false;
  const daily = scopes => {
    if (!scopes.some(s => s.id === scope)) scope = scopes[0].id;
    const list = h('div', {}), pick = h('div', { class: 'of-pick' });
    const show = () => {
      pick.replaceChildren(...(scopes.length > 1 ? scopes.map(s => h('button', { type: 'button', class: s.id === scope ? 'on' : '', 'aria-pressed': String(s.id === scope), onclick: () => { scope = s.id; show(); } }, s.name)) : []));
      const s = scopes.find(y => y.id === scope);
      list.replaceChildren(table(s.x.days.slice().reverse().map(d => ({ label: +d.date.slice(8) + ' ' + monthName(ym), ...flowOf(d), waiting: d.date === today && !d.ads && s.x.totals.ads > 0 }))));
    };
    show();
    return h('details', { class: 'of-days', open: opened, ontoggle: e => { opened = e.target.open; } }, h('summary', {}, `📅 ${monthName(ym)} يوم بيوم`), pick, list);
  };

  const draw = async () => {
    const my = ++turn, gone = () => my !== turn;
    label.textContent = monthName(ym); next.disabled = ym >= now;
    body.replaceChildren(h('div', { class: 'dash-dim' }, 'بيحسب…'));
    let r, extra, counts;
    try { [r, extra, counts] = await load(ym); }
    catch (e) { if (!gone()) body.replaceChildren(h('div', { class: 'dash-dim' }, 'الأرقام مش متاحة دلوقتي: ' + e.message)); return; }
    const gapText = r?.brands.some(b => b.adGaps?.length) ? (await import('./accounting/index.js')).adGapText : null;
    if (gone()) return;
    const by = Object.fromEntries((r?.brands || []).map(x => [x.brandId, x])), orderCounts = Object.fromEntries(counts), off = brands.filter(b => !by[b.id]);
    const C = r?.combined, mixed = C && C.currencies.length > 1;
    const all = C ? h('div', { class: 'of-c all' }, h('div', { class: 'of-n' }, '🧮 المجمّع: كل البراندات مع بعض'),
      table(flowRows(C, { today, month: monthName(ym), extra: (extra?.combined || extra)?.days?.[0] })),
      off.length ? h('div', { class: 'of-f' }, `من غير ${off.map(b => b.name).join(' و')} (الحسابات لسه مش متفعّلة).`) : null,
      mixed ? h('div', { class: 'of-warn' }, '⚠️ البراندات بعملات مختلفة، والمجموع من غير تحويل.') : null) : null;
    const cards = brands.map(b => by[b.id] ? cardOf(by[b.id], b, extra?.brands.find(x => x.brandId === b.id)) : plainCard(b, orderCounts[b.id]));
    const scopes = [...(C ? [{ id: 'all', name: 'المجمّع', x: C }] : []), ...(r?.brands || []).map(x => ({ id: x.brandId, name: x.name, x }))];
    const gaps = gapText ? r.brands.flatMap(b => (b.adGaps || []).map(g => (many ? b.name + ': ' : '') + gapText(g))) : [];
    body.replaceChildren(h('div', { class: 'of' }, all, cards),
      ...gaps.map(g => h('p', { class: 'of-warn' }, '⚠️ ', g)),
      ...(scopes.length ? [daily(scopes)] : []),
      h('div', { class: 'dash-dim', style: 'margin-top:10px' }, `${mixed ? '' : `المبالغ بـ ${currencyName(r?.brands[0]?.currency || brands[0]?.currency)}. `}العائد = المبيعات ÷ صرف الإعلانات (كل ريال إعلانات جاب كام). «لسه» = منصات الإعلانات لسه مابعتتش صرف النهارده.`));
  };
  draw();
  return h('section', { class: 'dash-box' }, h('h3', { style: 'align-items:center;flex-wrap:wrap' }, 'الصرف والعائد والطلبات', h('div', { class: 'of-m' }, prev, label, next)), body);
}
const currencyName = c => new Intl.DisplayNames(['ar'], { type: 'currency' }).of(c || 'SAR');
