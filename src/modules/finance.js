// «الحسابات المجمّعة»: تقرير خارجي لكل البراندات مع بعض — كل براند لوحده + المجموع، بشكل مرتب يتطبع أو يتبعت.
// بيظهر لأي حد ليه دور في «الحسابات» في براند واحد على الأقل (والمالك ومدير النظام)، وبيعرض البراندات اللي ليه فيها حسابات بس.
// الأرقام من نفس حساب السيرفر (accountingSummary)، فالتقرير والقسم الداخلي دايمًا متطابقين.
import { h, money, empty, brandLogo } from '../core/ui.js';
import { roleIn } from '../core/permissions.js';
import { payrollTab, deptTable, mergeDepts, adGapText } from './accounting/index.js';

const riyadh = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const ymOf = d => d.slice(0, 7);
const prevYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const nextYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };
const ymLabel = ym => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' }).format(new Date(ym + '-15T12:00:00Z'));
const dayNum = d => +d.slice(8, 10);
const pct = (v, of) => of ? Math.round((v / of) * 1000) / 10 : 0;

// بنود التكلفة بالترتيب، وكل بند لونه ثابت (ألوان متجربة لعمى الألوان)
const PARTS = [
  ['cogs', 'تكلفة المنتجات', '#257de0'],
  ['ops', 'شحن وعمولات', '#f47230'],
  ['ads', 'الإعلانات', '#00b894'],
  ['expenses', 'المصاريف', '#f2a600'],
];
const NET_POS = '#1b64be', NET_NEG = '#e76624';

if (!document.getElementById('fin-css')) document.head.append(h('style', { id: 'fin-css' }, `
.fin { --fin-line:#e6e2d8; }
.fin-head { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px; }
.fin-head h2 { margin:0; }
.fin-month { display:flex; align-items:center; gap:8px; }
.fin-hero { background:#fff; border:1px solid var(--fin-line); border-radius:16px; padding:18px 20px; margin-bottom:16px; }
.fin-hero .big { font-size:2.4em; font-weight:800; font-variant-numeric:tabular-nums; line-height:1.1; }
.fin-hero .big.pos { color:${NET_POS}; } .fin-hero .big.neg { color:#b3261e; }
.fin-stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:10px; margin-top:14px; }
.fin-stats div { background:#faf8f3; border-radius:10px; padding:8px 10px; }
.fin-stats b { display:block; font-size:1.15em; font-variant-numeric:tabular-nums; } .fin-stats span { color:var(--muted); font-size:.85em; }
.fin-bar { display:flex; gap:2px; height:14px; margin:14px 0 6px; }
.fin-bar i { display:block; height:100%; min-width:3px; } .fin-bar i:first-child { border-radius:0 4px 4px 0; } .fin-bar i:last-child { border-radius:4px 0 0 4px; }
.fin-legend { display:flex; flex-wrap:wrap; gap:4px 14px; font-size:.85em; color:var(--muted); }
.fin-legend span::before { content:''; display:inline-block; width:10px; height:10px; border-radius:3px; background:var(--c); margin-inline-end:5px; vertical-align:-1px; }
.fin-brands { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:14px; margin-bottom:16px; }
.fin-brand { background:#fff; border:1px solid var(--fin-line); border-top:4px solid var(--bc); border-radius:14px; padding:14px 16px; }
.fin-brand h3 { display:flex; align-items:center; gap:8px; margin:0 0 8px; font-size:1.1em; }
.fin-brand .net { font-size:1.6em; font-weight:800; font-variant-numeric:tabular-nums; }
.fin-brand .net.pos { color:${NET_POS}; } .fin-brand .net.neg { color:#b3261e; }
.fin-brand dl { display:grid; grid-template-columns:1fr auto; gap:4px 10px; margin:10px 0 0; font-size:.92em; }
.fin-brand dt { color:var(--muted); } .fin-brand dd { margin:0; text-align:end; font-variant-numeric:tabular-nums; }
.fin table { width:100%; border-collapse:collapse; background:#fff; }
.fin th, .fin td { padding:7px 10px; border-bottom:1px solid var(--fin-line); text-align:start; font-variant-numeric:tabular-nums; }
.fin td.num, .fin th.num { text-align:end; } .fin tr.total td { font-weight:800; border-top:2px solid #cfc9bb; }
.fin td.pos { color:${NET_POS}; } .fin td.neg { color:#b3261e; }
.fin h4 { margin:20px 0 8px; }
.fin-days { display:flex; align-items:center; gap:2px; height:140px; background:#fff; border:1px solid var(--fin-line); border-radius:12px; padding:10px; position:relative; }
.fin-days .col { flex:1; height:100%; display:flex; flex-direction:column; cursor:default; }
.fin-days .col .up, .fin-days .col .down { flex:1; display:flex; }
.fin-days .col .up { align-items:flex-end; } .fin-days .col .down { align-items:flex-start; border-top:1px solid #cfc9bb; }
.fin-days .col i { display:block; width:100%; min-height:1px; }
.fin-days .col .up i { background:${NET_POS}; border-radius:4px 4px 0 0; } .fin-days .col .down i { background:${NET_NEG}; border-radius:0 0 4px 4px; }
.fin-days .col:hover i { opacity:.75; }
.fin-tip { position:fixed; z-index:50; background:#191919; color:#fff; padding:6px 9px; border-radius:8px; font-size:.85em; pointer-events:none; white-space:nowrap; }
.fin-axis { display:flex; justify-content:space-between; color:var(--muted); font-size:.8em; padding:4px 10px 0; }
.fin-note { color:var(--muted); font-size:.85em; }
@media print {
  .sidebar, .topbar, nav, .fin-noprint, .install-btn, button { display:none !important; }
  .fin-hero, .fin-brand, .fin table { break-inside:avoid; }
  body, main { background:#fff !important; }
}
`));

const ui = { ym: null };
let tip;
const showTip = (e, text) => {
  tip ||= document.body.appendChild(h('div', { class: 'fin-tip' }));
  tip.textContent = text; tip.style.display = 'block';
  tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY - 36) + 'px';
};
const hideTip = () => { if (tip) tip.style.display = 'none'; };

// شريط «الفلوس راحت فين»: كل بند بنسبته من الإيراد، والباقي صافي الربح
function moneyBar(t, cur) {
  const parts = PARTS.map(([k, label, c]) => [label, k === 'ops' ? t.shipping + t.fees : t[k], c]);
  const base = Math.max(t.revenue, parts.reduce((s, p) => s + p[1], 0)) || 1;
  if (t.net > 0) parts.push(['صافي الربح', t.net, NET_POS]);
  return [
    h('div', { class: 'fin-bar', role: 'img', 'aria-label': 'توزيع الإيراد' },
      parts.filter(p => p[1] > 0).map(([label, v, c]) => h('i', { style: `width:${(v / base) * 100}%;background:${c}`,
        onmousemove: e => showTip(e, `${label}: ${money(v, cur)} (${pct(v, t.revenue)}% من الإيراد)`), onmouseleave: hideTip }))),
    h('div', { class: 'fin-legend' }, parts.filter(p => p[1] > 0).map(([label, v, c]) => h('span', { style: `--c:${c}` }, `${label} ${pct(v, t.revenue)}%`))),
  ];
}

function dailyChart(days, cur, today) {
  const max = Math.max(1, ...days.map(d => Math.abs(d.net)));
  return [
    h('div', { class: 'fin-days', role: 'img', 'aria-label': 'صافي الربح يوم بيوم' }, days.map(d => {
      const hgt = `${(Math.abs(d.net) / max) * 100}%`;
      return h('div', { class: 'col', onmousemove: e => showTip(e, `${d.date}${d.date === today ? ' (النهارده)' : ''} · صافي ${money(d.net, cur)} · ${d.orders} طلب · إيراد ${money(d.revenue, cur)}`), onmouseleave: hideTip },
        h('div', { class: 'up' }, d.net > 0 ? h('i', { style: `height:${hgt}` }) : null),
        h('div', { class: 'down' }, d.net < 0 ? h('i', { style: `height:${hgt}` }) : null));
    })),
    h('div', { class: 'fin-axis' }, h('span', {}, days.length ? dayNum(days[0].date) : ''), h('span', {}, 'فوق الخط = ربح · تحت الخط = خسارة'), h('span', {}, days.length ? dayNum(days.at(-1).date) : '')),
  ];
}

export async function render({ store, member, brands = [] }) {
  const mine = brands.filter(b => b.modules?.accounting?.enabled && roleIn(member, b.id, 'accounting'));
  if (!mine.length) return empty('مالكش حسابات على أي براند. مسؤول الحسابات أو مدير النظام يقدر يضيفك.');
  const today = riyadh();
  ui.ym ||= ymOf(today);
  const box = h('div', { class: 'fin' }, h('p', { class: 'muted' }, 'بيحمّل…'));
  // الرواتب قسم عام هنا (مش جوه حسابات البراند): للمالك ومدير النظام والمحاسب/مدير الحسابات بس، والسيرفر بيتأكد تاني
  // قاعدة اسلام: المالك ومدير النظام والمحاسب بس (مدير الحسابات أو مشاهدها لأ)
  const canPay = !!(member?.isOwner || member?.isAdmin) || mine.some(b => member?.brands?.[b.id]?.modules?.accounting === 'accountant');
  if (!canPay) ui.view = 'report';
  const outer = h('div', {});
  const viewBar = h('div', { class: 'tabs fin-noprint' });
  const show = async () => {
    viewBar.replaceChildren(...[['report', '📊 التقرير'], ['payroll', '👥 الرواتب']].map(([k, l]) =>
      h('button', { class: (ui.view || 'report') === k ? 'on' : '', onclick: () => { ui.view = k; show(); } }, l)));
    if (ui.view !== 'payroll') { outer.replaceChildren(box); return draw(); }
    outer.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    try { outer.replaceChildren(h('div', { class: 'acc' }, await payrollTab({ store, brand: mine[0], brands: mine }, show))); }
    catch (e) { outer.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); }
  };

  const draw = async () => {
    const from = ui.ym + '-01', to = ui.ym === ymOf(today) ? today : lastDay(ui.ym);
    const head = h('div', { class: 'fin-head' },
      h('span', { class: 'muted' }, 'كل براند لوحده والمجموع، بنفس أرقام قسم الحسابات'),
      h('div', { class: 'fin-month fin-noprint' },
        h('button', { class: 'btn', onclick: () => { ui.ym = prevYm(ui.ym); draw(); } }, '→'),
        h('b', {}, ymLabel(ui.ym)),
        h('button', { class: 'btn', disabled: ui.ym >= ymOf(today), onclick: () => { ui.ym = nextYm(ui.ym); draw(); } }, '←'),
        h('button', { class: 'btn', onclick: () => print() }, '🖨️ اطبع / PDF')));
    box.replaceChildren(head, h('p', { class: 'muted' }, 'بيحسب…'));
    let r;
    try { r = await store.call('accountingSummary', { brandIds: mine.map(b => b.id), from, to }); }
    catch (e) { box.replaceChildren(head, h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }

    const multi = r.brands.length > 1;
    const total = multi ? r.combined : r.brands[0];
    const cur = multi ? (r.combined.currencies.length === 1 ? r.combined.currencies[0] : 'SAR') : total.currency;
    const t = total.totals;
    const brandOf = id => mine.find(b => b.id === id) || {};

    const hero = h('section', { class: 'fin-hero' },
      h('div', { class: 'muted' }, multi ? `صافي الربح — ${r.brands.length} براند` : `صافي الربح — ${r.brands[0].name}`, ' · ', ymLabel(ui.ym), ui.ym === ymOf(today) ? ' (لحد النهارده)' : ''),
      h('div', { class: 'big ' + (t.net >= 0 ? 'pos' : 'neg') }, money(t.net, cur)),
      h('div', { class: 'fin-stats' },
        [['الإيراد', money(t.revenue, cur)], ['الطلبات', t.orders], ['هامش الربح', t.margin == null ? '—' : t.margin + '%'],
          ['صرف الإعلانات', money(t.ads, cur)], ['العائد على الإعلان', t.roas == null ? '—' : t.roas + '×'], ['متوسط الطلب', t.orders ? money(t.revenue / t.orders, cur) : '—']]
          .map(([l, v]) => h('div', {}, h('b', {}, v), h('span', {}, l)))),
      moneyBar(t, cur),
      multi && r.combined.currencies.length > 1 ? h('p', { class: 'acc-warn' }, '⚠️ البراندات بعملات مختلفة، والمجموع متجمّع من غير تحويل.') : null);

    const cards = multi ? h('div', { class: 'fin-brands' }, r.brands.map(b => {
      const x = b.totals, bb = brandOf(b.brandId);
      return h('section', { class: 'fin-brand', style: `--bc:${bb.identity?.primary || '#2b2f36'}` },
        h('h3', {}, brandLogo(bb, 26), b.name),
        h('div', { class: 'net ' + (x.net >= 0 ? 'pos' : 'neg') }, money(x.net, b.currency)),
        h('div', { class: 'muted small' }, 'صافي الربح', x.margin == null ? '' : ` · هامش ${x.margin}%`, ` · ${pct(x.revenue, t.revenue)}% من إيراد الكل`),
        moneyBar(x, b.currency),
        h('dl', {},
          h('dt', {}, 'الإيراد'), h('dd', {}, money(x.revenue, b.currency)),
          h('dt', {}, 'الطلبات'), h('dd', {}, x.orders),
          h('dt', {}, 'الإعلانات'), h('dd', {}, money(x.ads, b.currency), x.roas == null ? '' : ` (${x.roas}×)`)),
        h('p', { class: 'fin-noprint', style: 'margin:10px 0 0' }, h('a', { href: `#/${b.brandId}/accounting` }, 'التفاصيل ←')));
    })) : null;

    // قايمة الدخل: البنود صفوف، وكل براند عمود + المجموع
    const cols = multi ? [...r.brands.map(b => [b.name, b.totals, b.currency]), ['المجموع', t, cur]] : [[r.brands[0].name, t, cur]];
    const row = (label, f, cls = '') => h('tr', { class: cls }, h('td', {}, label), cols.map(([, x, c]) => {
      const v = f(x); return h('td', { class: 'num' + (cls === 'total' ? (v >= 0 ? ' pos' : ' neg') : '') }, typeof v === 'number' ? money(v, c) : v);
    }));
    const pl = h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'البند'), cols.map(([n]) => h('th', { class: 'num' }, n)))),
      h('tbody', {},
        row('الإيراد (من غير الضريبة والشحن)', x => x.revenue),
        row('− تكلفة المنتجات', x => x.cogs),
        row('− الشحن علينا', x => x.shipping),
        row('− عمولات الدفع', x => x.fees),
        row('− الإعلانات', x => x.ads),
        row('− المصاريف', x => x.expenses),
        row('صافي الربح', x => x.net, 'total'),
        row('هامش الربح', x => x.margin == null ? '—' : x.margin + '%'),
        row('الطلبات', x => String(x.orders)),
        row('مرتجعات (مش داخلة في الإيراد)', x => x.refunds))));

    const gaps = r.brands.flatMap(b => (b.adGaps || []).map(g => (multi ? b.name + ': ' : '') + adGapText(g)));
    const warn = r.brands.filter(b => b.days.some(d => d.missingItems)).map(b => b.name);
    box.replaceChildren(h('div', {}, head, hero,
      gaps.length ? h('div', { class: 'acc-warn' }, gaps.map(g => h('p', {}, '⚠️ ', g))) : null,
      cards ? [h('h4', {}, 'كل براند لوحده'), cards] : null,
      h('h4', {}, 'قايمة الدخل'), pl,
      (() => { const d = deptTable(mergeDepts(r.brands), cur); return d ? [h('h4', {}, multi ? '🏢 أرباح الأقسام (كل البراندات)' : '🏢 أرباح الأقسام'), d] : null; })(),
      h('h4', {}, 'صافي الربح يوم بيوم'), dailyChart(total.days, cur, today),
      h('p', { class: 'fin-note' },
        'الأرقام من قسم الحسابات بنفس طريقة الحساب: الإيراد من غير الضريبة ومن غير الشحن اللي العميل دفعه، والشحن علينا للطلبات اللي شحنها مجاني بس، والمصاريف الشهرية والسنوية متوزّعة على أيام الشهر.',
        warn.length ? ` فيه منتجات اتباعت من غير تكلفة في: ${warn.join('، ')}، فالربح هناك أعلى من الحقيقي شوية.` : '',
        ` اتعمل ${new Intl.DateTimeFormat('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date())}.`)));
  };
  if (!canPay) { draw(); return box; }
  show();
  return h('div', {}, viewBar, outer);
}
