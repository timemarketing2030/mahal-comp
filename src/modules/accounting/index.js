// الحسابات: صافي ربح كل براند يوم بيوم وشهري، لوحده أو كل البراندات مع بعض.
// الحساب على السيرفر (functions/src/accounting.js)، والقسم ده بيعرض ويدخّل التكلفة والمصاريف.
// البيانات: brands/<b>/m/accounting/costs/<id> · brands/<b>/m/accounting/expenses/<id>
import { PAY_NAMES } from '../../core/order-info.js';
import { h, money, empty } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { roleIn } from '../../core/permissions.js';
import { PAY_PRESETS, EXPENSE_PRESETS, payFamily } from './presets.js';

const CATS = { salaries: 'رواتب', rent: 'إيجار', packaging: 'تغليف', shipping: 'شحن', subscriptions: 'اشتراكات وبرامج', platform: 'اشتراك المنصة / المتجر',
  marketing: 'تسويق غير الإعلانات', purchases: 'مشتريات', other: 'أخرى' };
const SRC = { manual: '✍️ متعدّل في المنصة', catalog: '🏷️ كتالوج المنتجات', products: '🗂️ نظام المنتجات القديم', sheet: '📄 شيت التسعير', salla: '🛒 سلة', woocommerce: '🛍️ ووكومرس' };

const CH_NAMES = { sales: '👥 فريق السيلز', salla: 'سلة', woocommerce: 'ووكومرس', custom_site: 'الموقع', amazon: 'أمازون', noon: 'نون', trendyol: 'ترينديول', tiktok: 'تيك توك شوب', zid: 'زد', shopify: 'شوبيفاي', branch: '🏪 الفرع', jahez: 'جاهز', hungerstation: 'هنقرستيشن', ninja: 'نينجا', chefz: 'ذا شيفز', unknown: 'مش معروفة' };
const chName = k => CH_NAMES[k] || k;

// أرباح الأقسام (قاعدة اسلام): كل طلب لقسم واحد بالترتيب سيلز ← كوبون بلوجر ← حملة إعلانات ← سيو (عميل أول مرة جاي أورجانيك) ← المتجر،
// وكل قسم بيتخصم منه تكلفته هو (صرف الإعلانات، فلوس البلوجرز). بيتعرض هنا وفي الحسابات المجمّعة.
const DEPTS = [['sales', '👥 فريق السيلز'], ['influencers', '🤳 البلوجرز'], ['ads', '📣 الإعلانات'], ['seo', '🔎 السيو'], ['store', '🏪 المتجر (مباشر ومتكرر)']];
// أيام مااتسحبش فيها صرف منصة إعلانات (قبل أول سحب، أو السحب واقف): «صرف ميتا مش متسحوب في 6 أيام (21–26 ديسمبر)…»
const AD_NAMES = { google: 'جوجل', meta: 'ميتا', fbnew: 'ميتا', fbre: 'ميتا', snap: 'سناب', tiktok: 'تيك توك' };
export function adGapText({ platform, days = [] }) {
  const f = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
  const n = days.length;
  const count = n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;
  return `صرف ${AD_NAMES[platform] || platform} مااتسحبش في ${count} (${n === 1 ? f(days[0]) : `بين ${f(days[0])} و${f(days[n - 1])}`})، فالإعلانات ممكن تكون أقل من الحقيقي والربح أعلى. مدير النظام يراجع ربط المنصة من الإدارة ويدوس «اسحب آخر 30 يوم».`;
}
export function mergeDepts(list) {
  const out = {}, owners = {};
  for (const b of list) {
    for (const [k, x] of Object.entries(b.bySource || {})) { const o = out[k] ||= { orders: 0, revenue: 0, gross: 0, cost: 0, net: 0 }; for (const f of Object.keys(o)) o[f] += +x[f] || 0; }
    for (const [k, v] of Object.entries(b.owners || {})) owners[k] = [...new Set([...(owners[k] || []), ...v])];
  }
  return { bySource: out, owners };
}
export function deptTable({ bySource = {}, owners = {} }, cur) {
  const rows = DEPTS.filter(([k]) => bySource[k]);
  if (!rows.length) return null;
  const m = v => money(v, cur);
  return h('div', {}, h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['القسم', 'المسؤول', 'الطلبات', 'الإيراد', 'الربح قبل تكلفة القسم', 'تكلفة القسم', 'صافي القسم'].map(x => h('th', {}, x)))),
    h('tbody', {}, rows.map(([k, l]) => { const x = bySource[k]; return h('tr', {},
      h('td', {}, l), h('td', {}, (owners[k] || []).join('، ') || (k === 'store' ? '—' : h('span', { class: 'muted small' }, 'مالوش مسؤول'))),
      h('td', {}, x.orders), h('td', {}, m(x.revenue)), h('td', {}, m(x.gross)), h('td', {}, x.cost ? m(x.cost) : '—'),
      h('td', { class: x.net >= 0 ? 'pos' : 'neg' }, m(x.net))); })))),
    h('p', { class: 'muted small' }, 'كل طلب بيتحسب لقسم واحد بالترتيب: السيلز (الموظف علّمه «اشترى» والعميل اشترى فعلًا بعد التواصل، أو بكوبونه) ← كوبون بلوجر ← حملة إعلانات ← السيو (عميل بيشتري أول مرة وجاي من بحث جوجل أو الذكاء الاصطناعي من غير إعلان) ← المتجر. الربح قبل تكلفة القسم = الإيراد − تكلفة المنتجات والشحن والعمولات. تكلفة القسم: صرف الإعلانات على الإعلانات، وفلوس البلوجرز على البلوجرز. المسؤول = «مدير القسم» في الفريق. الرواتب والمصاريف العامة مش متوزّعة على الأقسام.'));
}
const riyadh = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const ymOf = d => d.slice(0, 7);
const prevYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const nextYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };
const ymLabel = ym => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' }).format(new Date(ym + '-15T12:00:00Z'));
const dayLabel = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d));
const num = v => { const n = parseFloat(String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,\s]/g, '')); return isFinite(n) ? n : null; };
const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };

// شكل القسم (هنا عشان مانلمسش ملف الستايل المشترك)
if (!document.getElementById('acc-css')) document.head.append(h('style', { id: 'acc-css' }, `
.acc .pos { color:#1e7a34; } .acc .neg { color:#b3261e; }
.acc-head { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; }
.acc .small-tabs { margin:0; } .acc .small-tabs button { padding:5px 12px; font-size:.9em; }
.acc-kpis { grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); margin:10px 0; }
.acc-kpis .kpi.pos b { color:#1e7a34; } .acc-kpis .kpi.neg b { color:#b3261e; }
.acc-warn { background:#fff4e0; border:1px solid #f3d19c; border-radius:10px; padding:4px 12px; margin:8px 0; color:#7a4a00; }
.acc-warn p { margin:6px 0; }
.acc-break td.num { text-align:end; font-variant-numeric:tabular-nums; } .acc-break tr.total td { font-weight:700; font-size:1.1em; border-top:2px solid var(--line); }
.acc-days tr.today { background:#faf6e8; } .acc td { font-variant-numeric:tabular-nums; }
.acc .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin:8px 0; }
.acc-help p { margin:6px 0; } .acc .chips { margin:10px 0; } .acc input[placeholder^='دوّر'] { margin:0 0 10px; padding:7px 10px; min-width:240px; }
.acc-break tr.minus td:first-child { color:var(--muted); } .acc h4 { margin:18px 0 8px; }
`));

const ui = { tab: 'profit', ym: null, scope: 'brand', costFilter: 'missing', q: '' };

export async function render(ctx) {
  const { brand, member, role, brands = [] } = ctx;
  const canEdit = role === 'accountant' || role === 'manager';
  // البراندات اللي الشخص ليه حسابات فيها (للعرض المجمّع)
  const accBrands = brands.filter(b => b.modules?.accounting?.enabled && roleIn(member, b.id, 'accounting'));
  ui.ym ||= ymOf(riyadh());
  const bar = h('div', { class: 'tabs' });
  const body = h('div', {});
  const draw = async () => {
    const tabs = [['profit', '📈 الأرباح'], ['expenses', '🧾 المصاريف'], ['costs', '🏷️ تكلفة المنتجات'], ['fees', '💳 الدفع والشحن'], ['ads', '📣 حملات الإعلانات']];
    if (ui.tab === 'payroll') ui.tab = 'profit'; // الرواتب بقت في «الحسابات المجمّعة» (قسم عام)
    bar.replaceChildren(...tabs.map(([k, l]) => h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    try {
      body.replaceChildren(ui.tab === 'ads' ? await adsTab(ctx, canEdit, draw) : ui.tab === 'fees' ? await feesTab(ctx, canEdit, draw) : ui.tab === 'expenses' ? await expensesTab(ctx, canEdit, draw) : ui.tab === 'costs' ? await costsTab(ctx, canEdit, draw) : await profitTab(ctx, accBrands, draw));
    } catch (e) { body.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); }
  };
  await draw();
  return h('div', { class: 'acc' }, bar, body);
}

// ─────────── الأرباح ───────────
async function profitTab({ store, brand, member }, accBrands, redraw) {
  const today = riyadh();
  const from = ui.ym + '-01';
  const to = ui.ym === ymOf(today) ? today : lastDay(ui.ym);
  const all = ui.scope === 'all' && accBrands.length > 1;
  const ids = all ? accBrands.map(b => b.id) : [brand.id];
  const head = h('div', { class: 'acc-head' },
    h('div', { class: 'star-month' },
      h('button', { class: 'btn', onclick: () => { ui.ym = prevYm(ui.ym); redraw(); } }, '→'),
      h('b', {}, ymLabel(ui.ym)),
      h('button', { class: 'btn', disabled: ui.ym >= ymOf(today), onclick: () => { ui.ym = nextYm(ui.ym); redraw(); } }, '←')),
    accBrands.length > 1 ? h('div', { class: 'tabs small-tabs' },
      h('button', { class: !all ? 'on' : '', onclick: () => { ui.scope = 'brand'; redraw(); } }, brand.name),
      h('button', { class: all ? 'on' : '', onclick: () => { ui.scope = 'all'; redraw(); } }, '🗂️ كل البراندات')) : null);

  if (ui.ym > ymOf(today)) return h('div', {}, head, empty('الشهر ده لسه مابدأش.'));
  let r;
  // مبيعات السيلز: لو الشخص مدير مبيعات البراند، نحدّث الطلبات اللي الموظفين علّموها «اشترى» (مرة في الساعة)
  if (!all) try {
    const { canSyncAttrib, syncSalesAttrib } = await import('../sales/attrib.js');
    if (canSyncAttrib(brand, member)) await Promise.race([syncSalesAttrib(store, brand), new Promise(r => setTimeout(r, 8000))]);
  } catch (e) { console.warn('salesAttr', e); }
  try { r = await store.call('accountingSummary', { brandIds: ids, from, to }); }
  catch (e) { return h('div', {}, head, h('p', { class: 'err' }, '⚠️ ' + e.message)); }

  const view = all ? r.combined : r.brands[0];
  const cur = all ? (r.combined.currencies.length === 1 ? r.combined.currencies[0] : 'SAR') : view.currency;
  const t = view.totals;
  const m = v => money(v, cur);
  const todayRow = view.days.find(d => d.date === today);

  const warns = [], info = [];
  if (all && r.combined.currencies.length > 1) warns.push('البراندات بعملات مختلفة، والمجموع متجمّع من غير تحويل.');
  for (const b of r.brands) {
    const missing = b.days.reduce((s, d) => s + d.missingItems, 0);
    if (missing) warns.push(`${all ? b.name + ': ' : ''}${missing} قطعة اتباعت من غير تكلفة معروفة، فالربح أعلى من الحقيقي. كمّلها من «تكلفة المنتجات».`);
    if (b.excludeList?.length) info.push(`${all ? b.name + ': ' : ''}منتجات مستبعدة (${b.excludeList.join('، ')}): ${b.excluded || 0} طلب متشالين من الحسابات.`);
    if (b.adCampaigns?.length) info.push(`${all ? b.name + ': ' : ''}الإعلانات من ${b.adCampaigns.length} حملة متختارة في «حملات الإعلانات».`);
    if (b.adCurrencies?.length) warns.push(`${all ? b.name + ': ' : ''}فيه حساب إعلاني بعملة ${b.adCurrencies.join('، ')} واتحسب من غير تحويل.`);
    for (const g of b.adGaps || []) warns.push(`${all ? b.name + ': ' : ''}${adGapText(g)}`);
    if (b.noItems) warns.push(`${all ? b.name + ': ' : ''}${b.noItems} طلب جاي من غير منتجات، فتكلفتهم مش محسوبة.`);
    if (!b.totals.ads && b.totals.orders) warns.push(`${all ? b.name + ': ' : ''}مفيش صرف إعلانات متسجّل للفترة دي (لا في المنصة ولا في ملف الشهر).`);
    if (b.daily?.noCost) warns.push(`${all ? b.name + ': ' : ''}تكلفة الأكل مش محسوبة على «يومية المبيعات»، فالربح أعلى من الحقيقي. اكتب النسبة من إدارة البراند ← خصائص البراند ← الحسابات.`);
    if (b.daily?.noFee?.length) warns.push(`${all ? b.name + ': ' : ''}عمولة ${b.daily.noFee.map(chName).join('، ')} مش مكتوبة، فالربح أعلى من الحقيقي. اكتبها من «الدفع والشحن».`);
    if (b.daily?.skipped) info.push(`${all ? b.name + ': ' : ''}${b.daily.skipped} يوم مكتوب في «يومية المبيعات» اتحسب من طلبات الربط المباشر بداله.`);
    if (!b.costCount && !(b.daily?.orders && b.daily.orders === b.totals.orders)) warns.push(`${all ? b.name + ': ' : ''}مفيش تكلفة منتجات خالص لسه. افتح «تكلفة المنتجات» ودوس «حدّث».`);
  }
  if (!all && !brand.modules?.accounting?.shipCostPerOrder && !brand.modules?.accounting?.payFeePct)
    warns.push('تكلفة الشحن وعمولة الدفع مش محسوبين. حطهم من إدارة البراند ← خصائص البراند ← الحسابات.');

  const kpi = (label, v, cls = '') => h('div', { class: 'kpi ' + cls }, h('b', {}, v), h('span', {}, label));
  const kpis = h('div', { class: 'kpis acc-kpis' },
    kpi('صافي الربح', m(t.net), t.net >= 0 ? 'pos' : 'neg'),
    kpi('هامش الربح', t.margin == null ? '—' : t.margin + '%'),
    kpi('الإيراد (من غير الضريبة)', m(t.revenue)),
    kpi('الطلبات', t.orders),
    kpi('صرف الإعلانات', m(t.ads)),
    kpi('العائد على الإعلان', t.roas == null ? '—' : t.roas + '×'));

  const line = (label, v, plus = false) => h('tr', { class: plus ? 'plus' : 'minus' }, h('td', {}, plus ? label : '− ' + label), h('td', { class: 'num' }, v ? m(Math.abs(v)) : '—'));
  const breakdown = h('div', { class: 'table-wrap' }, h('table', { class: 'acc-break' }, h('tbody', {},
    line('الإيراد (المبيعات من غير الضريبة)', t.revenue, true),
    line('تكلفة المنتجات', t.cogs),
    line(`الشحن علينا (${t.freeShip || 0} طلب شحنه مجاني، تقريبي)`, t.shipping),
    line('عمولات الدفع والمنصة (تقريبي)', t.fees),
    line('الإعلانات', t.ads),
    ...Object.entries(t.expByCat).map(([c, v]) => line('مصاريف: ' + (CATS[c] || c), v)),
    h('tr', { class: 'total ' + (t.net >= 0 ? 'pos' : 'neg') }, h('td', {}, 'صافي الربح'), h('td', { class: 'num' }, m(t.net))),
    t.refundOrders || t.refunds ? h('tr', { class: 'muted' }, h('td', {}, `مرتجعات (${t.refundOrders} طلب، مش داخلة في الإيراد)`), h('td', { class: 'num' }, m(t.refunds))) : null)));

  const byBrand = all ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['البراند', 'الطلبات', 'الإيراد', 'تكلفة المنتجات', 'الإعلانات', 'المصاريف', 'صافي الربح', 'الهامش'].map(x => h('th', {}, x)))),
    h('tbody', {}, r.brands.map(b => { const x = b.totals; return h('tr', {},
      h('td', {}, h('a', { href: `#/${b.brandId}/accounting`, onclick: () => { ui.scope = 'brand'; } }, b.name)), h('td', {}, x.orders),
      h('td', {}, money(x.revenue, b.currency)), h('td', {}, money(x.cogs, b.currency)), h('td', {}, money(x.ads, b.currency)),
      h('td', {}, money(x.expenses, b.currency)), h('td', { class: x.net >= 0 ? 'pos' : 'neg' }, money(x.net, b.currency)),
      h('td', {}, x.margin == null ? '—' : x.margin + '%')); })))) : null;

  // صافي كل قناة (قبل الإعلانات والمصاريف، دول على البراند كله)
  const chs = !all ? Object.entries(view.byChannel || {}).sort((a, b) => b[1].revenue - a[1].revenue) : [];
  const byChannel = chs.length > 1 ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['القناة', 'الطلبات', 'الإيراد', 'تكلفة المنتجات', 'الشحن', 'العمولات', 'الربح قبل الإعلانات والمصاريف', 'الهامش'].map(x => h('th', {}, x)))),
    h('tbody', {}, chs.map(([k, x]) => h('tr', {},
      h('td', {}, chName(k), x.missingItems ? h('span', { title: `${x.missingItems} قطعة من غير تكلفة` }, ' ⚠️') : null), h('td', {}, x.orders),
      h('td', {}, m(x.revenue)), h('td', {}, m(x.cogs)), h('td', {}, m(x.shipping)), h('td', {}, m(x.fees)),
      h('td', { class: x.gross >= 0 ? 'pos' : 'neg' }, m(x.gross)), h('td', {}, x.revenue ? Math.round(x.gross / x.revenue * 100) + '%' : '—')))))) : null;

  // فريق السيلز: كل موظف وطلباته (اللي علّمها «اشترى» برقم الطلب أو بكوبونه)
  const reps = !all ? Object.values(view.byRep || {}).sort((a, b) => b.revenue - a.revenue) : [];
  const byRep = reps.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الموظف', 'الطلبات', 'منهم «اشترى»', 'منهم بكوبونه', 'الإيراد', 'الربح قبل الإعلانات والمصاريف'].map(x => h('th', {}, x)))),
    h('tbody', {}, reps.map(x => h('tr', {}, h('td', {}, x.name), h('td', {}, x.orders), h('td', {}, x.sold), h('td', {}, x.coupon),
      h('td', {}, m(x.revenue)), h('td', { class: x.gross >= 0 ? 'pos' : 'neg' }, m(x.gross))))))) : null;

  const daily = h('div', { class: 'table-wrap' }, h('table', { class: 'acc-days' },
    h('thead', {}, h('tr', {}, ['اليوم', 'الطلبات', 'الإيراد', 'تكلفة المنتجات', 'شحن وعمولات', 'الإعلانات', 'المصاريف', 'صافي الربح'].map(x => h('th', {}, x)))),
    h('tbody', {}, [...view.days].reverse().map(d => h('tr', { class: d.date === today ? 'today' : '' },
      h('td', {}, dayLabel(d.date), d.missingItems ? h('span', { class: 'warn-dot', title: `${d.missingItems} قطعة من غير تكلفة` }, ' ⚠️') : null),
      h('td', {}, d.orders), h('td', {}, m(d.revenue)), h('td', {}, m(d.cogs)), h('td', {}, m(d.shipping + d.fees)),
      h('td', {}, m(d.ads)), h('td', {}, m(d.expenses)), h('td', { class: d.net >= 0 ? 'pos' : 'neg' }, m(d.net)))))));

  return h('div', {}, head,
    todayRow ? h('p', { class: 'muted small' }, `النهارده لحد دلوقتي: ${todayRow.orders} طلب · إيراد ${m(todayRow.revenue)} · صافي ${m(todayRow.net)}`) : null,
    warns.length ? h('div', { class: 'acc-warn' }, warns.map(w => h('p', {}, '⚠️ ', w))) : null,
    info.length ? h('p', { class: 'muted small' }, info.join(' · ')) : null,
    kpis, h('h4', {}, 'تفصيل الشهر'), breakdown,
    byBrand ? [h('h4', {}, 'كل براند لوحده'), byBrand] : null,
    byChannel ? [h('h4', {}, '🛒 حسب القناة'), byChannel, h('p', { class: 'muted small' }, 'الإعلانات والمصاريف على البراند كله، فمش متقسمة على القنوات. عمولة وشحن كل قناة من «الدفع والشحن».')] : null,
    !all && view.bySource ? [h('h4', {}, '🏢 أرباح الأقسام'), deptTable({ bySource: view.bySource, owners: view.owners }, cur)] : null,
    byRep ? [h('h4', {}, '👥 فريق السيلز'), byRep, h('p', { class: 'muted small' }, 'الطلب بيتحسب للسيلز لو الموظف علّم العميل «اشترى» برقم الطلب في تطبيق المبيعات، أو الطلب عليه كوبون عمله الموظف. السلة اللي اتكملت من غير تواصل بتفضل على المنصة.')] : null,
    h('h4', {}, 'يوم بيوم'), daily,
    h('p', { class: 'muted small' }, 'الإيراد = إجمالي الطلبات المدفوعة (مش الملغية ولا المرتجعة) من غير الضريبة ومن غير الشحن اللي العميل دفعه (ده بيروح لشركة الشحن). الطلب اللي شحنه مجاني بيتخصم منه تكلفة الشحن. المصاريف الشهرية بتتوزّع على أيام الشهر.'));
}

// ─────────── المصاريف ───────────
async function expensesTab({ store, brand }, canEdit, redraw) {
  const list = (await store.mdocs(brand.id, 'accounting', 'expenses')).filter(e => !e.deleted);
  const ym = ui.ym;
  const monthly = list.filter(e => e.recurring === 'monthly' || e.recurring === 'yearly').sort((a, b) => a.date.localeCompare(b.date));
  const once = list.filter(e => !e.recurring && e.date?.slice(0, 7) === ym).sort((a, b) => b.date.localeCompare(a.date));
  const cur = brand.currency || 'SAR';

  const form = canEdit ? (() => {
    const v = { date: riyadh(), amount: '', category: 'other', note: '', recurring: '' };
    const msg = h('span', { class: 'small' });
    const amountIn = h('input', { inputmode: 'decimal', dir: 'ltr', placeholder: 'المبلغ', oninput: e => { v.amount = e.target.value; } });
    const catIn = h('select', { onchange: e => { v.category = e.target.value; } }, Object.entries(CATS).map(([k, l]) => h('option', { value: k, selected: k === v.category }, l)));
    const noteIn = h('input', { placeholder: 'ملاحظة (اختياري)', oninput: e => { v.note = e.target.value; } });
    const recIn = h('select', { onchange: e => { v.recurring = e.target.value; } },
      h('option', { value: '' }, 'مرة واحدة'), h('option', { value: 'monthly' }, 'كل شهر'), h('option', { value: 'yearly' }, 'سنوي (بيتوزّع على 12 شهر)'));
    const srcLink = h('span', { class: 'small muted' });
    const preset = h('select', { onchange: e => {
      const x = EXPENSE_PRESETS[+e.target.value]; if (!x) return;
      v.category = x.category; catIn.value = x.category;
      v.recurring = x.recurring || ''; recIn.value = v.recurring;
      v.note = x.note || ''; noteIn.value = v.note;
      v.amount = x.amount ?? ''; amountIn.value = v.amount;
      srcLink.replaceChildren(...(x.src ? ['المصدر: ', h('a', { href: x.src, target: '_blank', rel: 'noopener' }, new URL(x.src).hostname)] : []));
      if (x.amount == null) amountIn.focus();
    } }, h('option', { value: '' }, '— اختار من الجاهز أو اكتب بنفسك —'), EXPENSE_PRESETS.map((x, i) => h('option', { value: i }, x.label)));
    const go = h('button', { class: 'primary', onclick: async () => {
      const amount = num(v.amount);
      if (!amount || amount <= 0) { msg.textContent = '⚠️ اكتب المبلغ.'; msg.className = 'small err'; return; }
      go.disabled = true;
      const id = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await store.setMdoc(brand.id, 'accounting', 'expenses', id, { date: v.date, amount, category: v.category, note: v.note.trim(), recurring: v.recurring || null, until: null, deleted: false });
      store.log('accounting', `سجّل مصروف ${CATS[v.category]} ${amount}${v.recurring ? ' (' + (v.recurring === 'yearly' ? 'سنوي' : 'شهري') + ')' : ''}`, { brandId: brand.id });
      toast('✅ اتسجّل'); redraw();
    } }, 'سجّل');
    return h('div', { class: 'card acc-form' }, h('h4', {}, 'مصروف جديد'),
      h('div', { class: 'row' }, preset, srcLink),
      h('div', { class: 'row' },
        h('input', { type: 'date', value: v.date, onchange: e => { v.date = e.target.value; } }),
        amountIn, catIn, recIn, noteIn),
      h('div', { class: 'chips' }, go, msg));
  })() : null;

  const row = (e, actions) => h('tr', {}, h('td', {}, e.recurring ? (e.recurring === 'yearly' ? 'سنوي · ' : 'شهري · ') + 'من ' + ymLabel(e.date.slice(0, 7)) + (e.until ? ' لحد ' + ymLabel(e.until) : '') : dayLabel(e.date)),
    h('td', {}, CATS[e.category] || e.category), h('td', {}, money(e.amount, cur)), h('td', {}, e.note || ''), h('td', { class: 'muted small' }, e.by || ''),
    canEdit ? h('td', {}, actions) : null);
  const del = e => h('button', { class: 'btn small', onclick: async () => {
    if (!await uiConfirm('تمسح المصروف ده؟', { ok: 'امسح', danger: true })) return;
    await store.setMdoc(brand.id, 'accounting', 'expenses', e.id, { deleted: true });
    store.log('accounting', `مسح مصروف ${CATS[e.category] || ''} ${e.amount}`, { brandId: brand.id }); redraw();
  } }, 'امسح');
  const stop = e => e.until ? null : h('button', { class: 'btn small', onclick: async () => {
    // بيتحسب لحد الشهر اللي فات، ومن الشهر ده لأ
    await store.setMdoc(brand.id, 'accounting', 'expenses', e.id, { until: prevYm(ymOf(riyadh())) });
    store.log('accounting', `وقّف مصروف شهري ${CATS[e.category] || ''}`, { brandId: brand.id }); redraw();
  } }, 'وقّفه من الشهر ده');
  const table = (rows, mk) => rows.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['التاريخ', 'النوع', 'المبلغ', 'ملاحظة', 'سجّله', ...(canEdit ? [''] : [])].map(x => h('th', {}, x)))),
    h('tbody', {}, rows.map(mk)))) : h('p', { class: 'muted' }, 'مفيش.');

  return h('div', {}, form,
    h('h4', {}, '🔁 مصاريف ثابتة (شهرية وسنوية)'), table(monthly, e => row(e, [stop(e), ' ', del(e)])),
    h('div', { class: 'star-month' },
      h('button', { class: 'btn', onclick: () => { ui.ym = prevYm(ui.ym); redraw(); } }, '→'),
      h('b', {}, 'مصاريف ' + ymLabel(ym)),
      h('button', { class: 'btn', disabled: ui.ym >= ymOf(riyadh()), onclick: () => { ui.ym = nextYm(ui.ym); redraw(); } }, '←')),
    table(once, e => row(e, del(e))),
    h('p', { class: 'muted small' }, 'الإعلانات مش هنا: بتتحسب لوحدها من «تسجيل الصرف» في قسم الإعلانات.'));
}

// ─────────── الرواتب ───────────
// على مستوى المنصة (مش البراند ده بس): الموظف اللي شغال على أكتر من براند راتبه بيتوزّع بالنسب،
// وكل براند بياخد نصيبه في الأرباح كمصروف «رواتب». بيظهر للمالك ومدير النظام والمحاسب بس (السيرفر بيتأكد).
// الرواتب قسم عام: بيتعرض في «💼 الحسابات المجمّعة» (finance.js)، وجوه البراند بيظهر مجموع «رواتب» بس في الأرباح
export async function payrollTab({ store, brand, brands = [] }, redraw) {
  const { rows, brands: mineIds, team = [], hiddenTeam = [], perSar = {} } = await store.call('payroll', { action: 'list' });
  const CUR_NAMES = { SAR: 'ريال', EGP: 'جنيه' };
  const curSel = (val, set) => h('select', { onchange: e => set(e.target.value) }, Object.entries(CUR_NAMES).map(([k, l]) => h('option', { value: k, selected: k === val }, l)));
  // كل راتب بعملته، والمجموع على البراند بعملة البراند (الجنيه بيتحوّل بالسعر اللي تحت)
  const toSar = (v, c) => !c || c === 'SAR' ? v : +perSar[c] > 0 ? v / perSar[c] : null;
  const editBrands = brands.filter(b => !mineIds || mineIds.includes(b.id));
  const nameOf = id => brands.find(b => b.id === id)?.name || id;
  const cur = 'SAR';
  const ym = ymOf(riyadh());
  const active = r => r.from <= ym && (!r.until || r.until >= ym);
  const pct = (r, b) => { const t = Object.values(r.split || {}).reduce((a, v) => a + (+v || 0), 0); return t ? (+r.split[b] || 0) / t : 0; };
  const byBrand = {};
  let noRate = 0;
  for (const r of rows.filter(active)) for (const b of Object.keys(r.split || {})) { const v = toSar(r.amount * pct(r, b), r.currency); if (v == null) { noRate++; continue; } byBrand[b] = (byBrand[b] || 0) + v; }
  const rateIn = h('input', { inputmode: 'decimal', dir: 'ltr', size: 6, value: perSar.EGP || '', placeholder: 'مثلاً 13.5' });
  const rateMsg = h('span', { class: 'small' });
  const rateBox = h('div', { class: 'card' }, h('h4', {}, '💱 سعر الجنيه'),
    h('div', { class: 'row' }, h('span', {}, '1 ريال = '), rateIn, h('span', {}, ' جنيه'),
      h('button', { class: 'btn', onclick: async () => {
        const v = num(rateIn.value); if (!v || v <= 0) { rateMsg.textContent = '⚠️ رقم غلط'; rateMsg.className = 'small err'; return; }
        try { await store.call('payroll', { action: 'settings', perSar: { EGP: v } }); toast('✅ اتحفظ'); redraw(); } catch (e) { rateMsg.textContent = '⚠️ ' + e.message; rateMsg.className = 'small err'; }
      } }, 'احفظ'), rateMsg),
    h('p', { class: 'muted small' }, 'الرواتب اللي بالجنيه بتتحوّل بالسعر ده وهي داخلة في حسابات البراند (بالريال).'),
    noRate ? h('p', { class: 'err small' }, '⚠️ فيه رواتب بالجنيه مش داخلة في الحسابات لحد ما تكتب سعر الجنيه.') : null);

  const form = (r = null) => {
    const v = { name: r?.name || '', email: r?.email || '', amount: r?.amount ?? '', currency: r?.currency || 'SAR', from: r?.from || ym, note: r?.note || '',
      split: { ...(r?.split || (editBrands.length === 1 ? { [editBrands[0].id]: 100 } : { [brand.id]: 100 })) } };
    const msg = h('span', { class: 'small' });
    const splitBox = h('div', { class: 'row' });
    const drawSplit = () => splitBox.replaceChildren(h('span', { class: 'muted small' }, 'بيشتغل على:'), ...editBrands.map(b => {
      const on = v.split[b.id] != null;
      return h('label', { class: 'chip' },
        h('input', { type: 'checkbox', checked: on, onchange: e => {
          if (e.target.checked) v.split[b.id] = 0; else delete v.split[b.id];
          // بالتساوي لحد ما يكتب نسبة بنفسه
          const ks = Object.keys(v.split); ks.forEach(k => { v.split[k] = Math.round(10000 / ks.length) / 100; }); drawSplit();
        } }), ' ', b.name,
        on ? h('input', { inputmode: 'decimal', dir: 'ltr', style: 'width:64px;margin-inline-start:6px', value: v.split[b.id], oninput: e => { v.split[b.id] = num(e.target.value) || 0; } }) : null,
        on ? ' %' : null);
    }));
    drawSplit();
    const go = h('button', { class: 'primary', onclick: async () => {
      const amount = num(v.amount);
      if (!v.name.trim()) { msg.textContent = '⚠️ اكتب الاسم.'; msg.className = 'small err'; return; }
      if (!amount || amount <= 0) { msg.textContent = '⚠️ اكتب الراتب.'; msg.className = 'small err'; return; }
      if (!Object.values(v.split).some(x => x > 0)) { msg.textContent = '⚠️ اختار براند ونسبة.'; msg.className = 'small err'; return; }
      go.disabled = true; msg.textContent = 'بيحفظ…'; msg.className = 'small';
      try { await store.call('payroll', { action: 'save', id: r?.id || null, row: { ...v, amount } }); toast('✅ اتحفظ'); redraw(); }
      catch (e) { go.disabled = false; msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; }
    } }, r ? 'احفظ التعديل' : 'سجّل');
    return h('div', { class: 'card acc-form' }, h('h4', {}, r ? 'تعديل راتب ' + r.name : 'موظف جديد'),
      h('div', { class: 'row' },
        h('input', { placeholder: 'الاسم', value: v.name, oninput: e => { v.name = e.target.value; } }),
        h('input', { placeholder: 'الإيميل (اختياري)', dir: 'ltr', value: v.email, oninput: e => { v.email = e.target.value; } }),
        h('input', { inputmode: 'decimal', dir: 'ltr', placeholder: 'الراتب الشهري', value: v.amount, oninput: e => { v.amount = e.target.value; } }),
        curSel(v.currency, c => { v.currency = c; }),
        h('label', { class: 'small' }, 'من شهر ', h('input', { type: 'month', value: v.from, onchange: e => { v.from = e.target.value; } })),
        h('input', { placeholder: 'ملاحظة (اختياري)', value: v.note, oninput: e => { v.note = e.target.value; } })),
      splitBox, h('div', { class: 'chips' }, go, msg));
  };
  const holder = h('div', {}, form());
  // الفريق اللي لسه مالوش راتب: بيتسحبوا من أعضاء المنصة لوحدهم، تكتب الراتب وتحفظ
  const has = new Set(rows.map(r => (r.email || '').toLowerCase()).filter(Boolean));
  const editIds = new Set(editBrands.map(b => b.id));
  const pending = team.filter(m => !has.has(m.email.toLowerCase()));
  const pendingBox = pending.length ? h('div', { class: 'card' }, h('h4', {}, `👤 الفريق من غير راتب (${pending.length})`),
    h('p', { class: 'muted small' }, 'بيتسحبوا لوحدهم من فريق المنصة. اكتب الراتب الشهري ودوس احفظ، وبيتوزّع بالتساوي على البراندات اللي ليه فيها دور (تقدر تغيّر النسب بعدين من «عدّل»). أي حد يتضاف للفريق بيظهر هنا.'),
    h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['الاسم', 'البراندات', 'الراتب الشهري', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, pending.map(m => {
        const bs = m.brands.length ? m.brands.filter(b => editIds.has(b)) : [...editIds]; // المالك/المدير من غير دور في براند: على كل البراندات
        let amt = '', c = 'SAR';
        const msg = h('span', { class: 'small' });
        const save = h('button', { class: 'btn small primary', disabled: !bs.length, onclick: async () => {
          const amount = num(amt); if (!amount || amount <= 0) { msg.textContent = '⚠️ اكتب الراتب'; msg.className = 'small err'; return; }
          save.disabled = true;
          try { await store.call('payroll', { action: 'save', row: { name: m.name, email: m.email, amount, currency: c, from: ym, note: '', split: Object.fromEntries(bs.map(b => [b, Math.round(10000 / bs.length) / 100])) } }); toast('✅ اتحفظ'); redraw(); }
          catch (e) { save.disabled = false; msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; }
        } }, 'احفظ');
        const skip = h('button', { class: 'btn small', title: 'يتشال من القايمة دي (تقدر ترجّعه من تحت)', onclick: async () => { skip.disabled = true; await store.call('payroll', { action: 'hide', email: m.email }); redraw(); } }, 'مالوش راتب');
        return h('tr', {}, h('td', {}, m.name, h('div', { class: 'muted small', dir: 'ltr' }, m.email)),
          h('td', {}, bs.map(nameOf).join(' · ') || '—'),
          h('td', {}, h('input', { inputmode: 'decimal', dir: 'ltr', size: 9, placeholder: 'الراتب', oninput: e => { amt = e.target.value; } }), ' ', curSel(c, x => { c = x; })),
          h('td', {}, save, ' ', skip, ' ', msg));
      }))))) : null;
  const act = (label, fn) => h('button', { class: 'btn small', onclick: fn }, label);
  const table = rows.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الموظف', 'الراتب', 'البراندات', 'الفترة', 'ملاحظة', ''].map(x => h('th', {}, x)))),
    h('tbody', {}, rows.sort((a, b) => (active(b) - active(a)) || a.name.localeCompare(b.name, 'ar')).map(r => h('tr', { class: active(r) ? '' : 'muted' },
      h('td', {}, r.name, r.email ? h('div', { class: 'muted small', dir: 'ltr' }, r.email) : null),
      h('td', {}, money(r.amount, r.currency || 'SAR')),
      h('td', {}, Object.keys(r.split || {}).map(b => `${nameOf(b)} ${Math.round(pct(r, b) * 100)}%`).join(' · ')),
      h('td', {}, 'من ' + ymLabel(r.from) + (r.until ? ' لحد ' + ymLabel(r.until) : '')),
      h('td', {}, r.note || ''),
      h('td', {}, r.editable ? [
        act('عدّل', () => { holder.replaceChildren(form(r)); holder.scrollIntoView({ behavior: 'smooth' }); }), ' ',
        r.until ? null : act('وقّفه من الشهر ده', async () => { await store.call('payroll', { action: 'stop', id: r.id, row: { until: prevYm(ym) } }); redraw(); }), ' ',
        act('امسح', async () => { if (!await uiConfirm(`تمسح راتب ${r.name}؟`, { ok: 'امسح الراتب', danger: true })) return; await store.call('payroll', { action: 'delete', id: r.id }); redraw(); }),
      ] : h('span', { class: 'muted small' }, 'فيه براند مش من صلاحيتك'))))))) : h('p', { class: 'muted' }, 'لسه مفيش رواتب متسجلة.');

  return h('div', {},
    h('p', { class: 'muted small' }, '🔒 الرواتب بتظهر للمالك ومدير النظام والمحاسب بس. المالك مش بيظهر كموظف. جوه حسابات كل براند بيظهر نصيبه كرقم «رواتب» في المصاريف من غير أسماء.'),
    h('div', { class: 'grid acc-kpis' }, Object.entries(byBrand).map(([b, v]) => h('div', { class: 'kpi' }, h('b', {}, money(v, cur)), h('span', {}, `رواتب ${nameOf(b)} — ${ymLabel(ym)}`)))),
    pendingBox, h('h4', {}, '👥 الموظفين'), table,
    hiddenTeam.length ? h('details', {}, h('summary', { class: 'small' }, `🙈 اللي اتعلّموا «مالوش راتب» (${hiddenTeam.length})`),
      h('ul', {}, hiddenTeam.map(m => h('li', {}, m.name, ' ', h('button', { class: 'btn small', onclick: async () => { await store.call('payroll', { action: 'unhide', email: m.email }); redraw(); } }, '↩ رجّعه'))))) : null,
    rateBox, h('details', {}, h('summary', {}, '➕ موظف من بره فريق المنصة'), holder),
    h('p', { class: 'muted small' }, 'لو كنت مسجّل الرواتب قبل كده في «المصاريف» كمصروف شهري، وقّفه هناك عشان ماتتحسبش مرتين.'));
}

// ─────────── تكلفة المنتجات ───────────
async function costsTab({ store, brand }, canEdit, redraw) {
  const cfg = brand.modules?.accounting || {};
  const [docs, synced] = await Promise.all([store.mdocs(brand.id, 'accounting', 'costs'), store.mdoc(brand.id, 'accounting', 'config', 'costSync').catch(() => null)]);
  const list = docs.filter(c => !c.variantOf || c.cost != null); // المقاس اللي بياخد تكلفة منتجه الأساسي مايتعرضش لوحده
  const cur = brand.currency || 'SAR';
  const missing = list.filter(c => c.cost == null && !c.linkTo);
  const msg = h('div', { class: 'small' });
  const sync = canEdit ? h('button', { class: 'primary', onclick: async () => {
    sync.disabled = true; sync.textContent = 'بيحدّث… (ممكن ياخد دقيقة)';
    try {
      const r = await store.call('syncCosts', { brandId: brand.id });
      const parts = Object.entries(r.channels || {}).map(([k, x]) => `${k}: ${x.products} منتج، ${x.withCost} ليهم تكلفة${x.error ? ' ⚠️ ' + x.error : ''}`);
      if (r.catalog) parts.push(r.catalog.error ? '⚠️ كتالوج المنتجات: ' + r.catalog.error : `كتالوج المنتجات: ${r.catalog.rows} منتج ليه تكلفة`);
      if (r.products) parts.push(r.products.error ? '⚠️ نظام المنتجات: ' + r.products.error : `نظام المنتجات: ${r.products.rows} منتج ليه تكلفة`);
      if (r.sheet) parts.push(r.sheet.error ? '⚠️ شيت التسعير: ' + r.sheet.error : `شيت التسعير: ${r.sheet.rows} كود`);
      parts.push(`${r.matched || 0} كود اتربط بمنتج في المتجر`);
      toast('✅ اتحدّث'); ui.lastSync = parts; redraw();
    } catch (e) { msg.className = 'small err'; msg.textContent = '⚠️ ' + e.message; sync.disabled = false; sync.textContent = '🔄 حدّث من الشيت والمنصات'; }
  } }, '🔄 حدّث من الشيت والمنصات') : null;

  let server = null;
  if (canEdit && cfg.pricingSheet && !ui.serverEmail) { try { ui.serverEmail = (await store.call('accountingInfo', { brandId: brand.id })).serverEmail; } catch {} }
  server = ui.serverEmail;

  const help = h('div', { class: 'card acc-help small' },
    h('p', {}, 'التكلفة بتتاخد بالترتيب ده: ', h('b', {}, 'تعديلك هنا'), ' ← ', h('b', {}, 'كتالوج المنتجات'), ' ← ', h('b', {}, 'نظام المنتجات القديم'), ' ← ', h('b', {}, 'شيت التسعير'), ' ← ', h('b', {}, 'سعر التكلفة في المنصة'), ' (سلة أو ووكومرس). الطلب بيتربط بالمنتج أو بكوده (SKU).'),
    h('p', {}, '🔄 بتتسحب لوحدها كل 6 ساعات. ', synced?.at ? `آخر سحب: ${new Date(synced.at).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' })}` : 'لسه ماتسحبتش لوحدها.',
      Object.entries(synced?.channels || {}).map(([k, x]) => x.error ? ` · ⚠️ ${chName(k)}: ${x.error}` : ` · ${chName(k)}: ${x.withCost} من ${x.products} منتج ليهم تكلفة`)),
    cfg.productsCollection ? h('p', {}, '🏷️ نظام المنتجات: ', h('code', { dir: 'ltr' }, cfg.productsCollection), ' · حقل التكلفة: ', h('code', { dir: 'ltr' }, cfg.productsCostField || 'cost')) : null,
    cfg.pricingSheet
      ? h('p', {}, '📄 شيت التسعير: ', h('a', { href: cfg.pricingSheet, target: '_blank', rel: 'noopener' }, 'افتحه'),
          ` · التاب: ${cfg.pricingTab || 'الأول'} · الكود: ${cfg.pricingSkuCol || '؟'} · التكلفة: ${cfg.pricingCostCol || '؟'}`,
          server ? h('span', {}, ' · لازم يكون متشارك «عرض» مع ', h('code', { dir: 'ltr' }, server)) : null)
      : cfg.productsCollection ? null : h('p', {}, '🏷️ التكلفة بتتاخد من قسم المنتجات (عمود التكلفة)، وبعده من سعر التكلفة على المنصة.'),
    ui.lastSync ? h('ul', {}, ui.lastSync.map(x => h('li', {}, x))) : null);

  const q = h('input', { placeholder: 'دوّر بالاسم أو الكود', value: ui.q, oninput: e => { ui.q = e.target.value; fill(); } });
  const filt = h('div', { class: 'tabs small-tabs' }, [['missing', `من غير تكلفة (${missing.length})`], ['all', `الكل (${list.length})`]].map(([k, l]) =>
    h('button', { class: ui.costFilter === k ? 'on' : '', onclick: () => { ui.costFilter = k; redraw(); } }, l)));
  const tbody = h('tbody');
  const fill = () => {
    const s = ui.q.trim().toLowerCase();
    const rows = (ui.costFilter === 'missing' ? missing : list)
      .filter(c => !s || (c.name || '').toLowerCase().includes(s) || (c.sku || '').toLowerCase().includes(s))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar')).slice(0, 300);
    tbody.replaceChildren(...rows.map(c => {
      const margin = c.cost != null && c.price ? Math.round((1 - c.cost / c.price) * 100) : null;
      const input = h('input', { inputmode: 'decimal', dir: 'ltr', size: 8, value: c.cost ?? '', disabled: !canEdit, placeholder: '—',
        onchange: async e => {
          const v = e.target.value.trim() === '' ? null : num(e.target.value);
          if (v != null && v < 0) return toast('⚠️ رقم غلط');
          await store.setMdoc(brand.id, 'accounting', 'costs', c.id, v == null ? { cost: c.platformCost ?? null, source: c.platformCost != null ? c.channel : null } : { cost: v, source: 'manual' });
          store.log('accounting', `عدّل تكلفة ${c.name || c.sku} إلى ${v ?? 'الافتراضي'}`, { brandId: brand.id });
          c.cost = v; c.source = v == null ? null : 'manual'; toast('✅ اتحفظ');
        } });
      return h('tr', {}, h('td', {}, c.name || '—'), h('td', { dir: 'ltr' }, c.sku || '—'), h('td', {}, c.price ? money(c.price, cur) : '—'),
        h('td', {}, input), h('td', { class: margin == null ? '' : margin < 10 ? 'neg' : 'pos' }, margin == null ? '—' : margin + '%'),
        h('td', { class: 'small muted' }, SRC[c.source] || c.source || '—'));
    }));
  };
  fill();

  const add = canEdit ? (() => {
    const v = {};
    return h('details', { class: 'card' }, h('summary', {}, '➕ تكلفة لكود مش موجود في القايمة'),
      h('div', { class: 'row' },
        h('input', { placeholder: 'الكود (SKU)', dir: 'ltr', oninput: e => { v.sku = e.target.value.trim(); } }),
        h('input', { placeholder: 'الاسم', oninput: e => { v.name = e.target.value.trim(); } }),
        h('input', { placeholder: 'التكلفة', inputmode: 'decimal', dir: 'ltr', oninput: e => { v.cost = num(e.target.value); } }),
        h('button', { class: 'btn', onclick: async () => {
          if (!v.sku || v.cost == null) return toast('⚠️ اكتب الكود والتكلفة');
          const id = 'manual_' + v.sku.toLowerCase().replace(/[^a-z0-9_-]/gi, '_').slice(0, 80);
          await store.setMdoc(brand.id, 'accounting', 'costs', id, { id, sku: v.sku, name: v.name || v.sku, channel: null, ref: null, price: null, cost: v.cost, source: 'manual' });
          store.log('accounting', `أضاف تكلفة ${v.sku}`, { brandId: brand.id }); redraw();
        } }, 'أضف')));
  })() : null;

  // ربط منتجات القنوات (أمازون، نون…) بمنتج من نفس البراند عشان ياخد تكلفته
  const linkBox = canEdit ? h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'بيدوّر على منتجات القنوات اللي من غير تكلفة…')) : null;
  if (linkBox) (async () => {
    let miss = [];
    try {
      const to = riyadh(), from = new Date(Date.parse(to) - 89 * 864e5).toISOString().slice(0, 10);
      miss = ((await store.call('accountingSummary', { brandIds: [brand.id], from, to, light: true })).brands[0].missing || []).filter(x => !x.key.startsWith('name:'));
    } catch (e) { return linkBox.replaceChildren(h('p', { class: 'err small' }, '⚠️ ' + e.message)); }
    const linked = list.filter(c => c.linkTo);
    const targets = list.filter(c => c.cost != null && !c.linkTo).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
    const label = c => `${c.name || c.sku}${c.sku ? ' · ' + c.sku : ''} — ${money(c.cost, cur)}`;
    const dl = h('datalist', { id: 'acc-link-targets' }, targets.map(c => h('option', { value: label(c) })));
    const link = async (x, val) => {
      const t = targets.find(c => label(c) === val); if (!t) return toast('⚠️ اختار منتج من القايمة');
      const [channel, ...ref] = x.key.split('_');
      await store.setMdoc(brand.id, 'accounting', 'costs', x.key, { id: x.key, channel, ref: ref.join('_'), sku: x.sku || null, name: x.name || '', price: null, cost: null, linkTo: t.id, source: 'link' });
      store.log('accounting', `ربط ${x.name || x.sku} (${chName(channel)}) بـ ${t.name || t.sku}`, { brandId: brand.id });
      toast('✅ اتربط'); redraw();
    };
    const row = x => { let v = ''; return h('tr', {}, h('td', {}, chName(x.key.split('_')[0])), h('td', { dir: 'auto' }, x.name || '—'), h('td', { dir: 'ltr' }, x.sku || '—'), h('td', {}, x.qty),
      h('td', {}, h('input', { list: 'acc-link-targets', placeholder: 'اكتب اسم المنتج أو كوده', style: 'min-width:260px', oninput: e => { v = e.target.value; } }), ' ', h('button', { class: 'btn small', onclick: () => link(x, v) }, 'اربط'))); };
    const byId = new Map(list.map(c => [c.id, c]));
    linkBox.replaceChildren(dl,
      h('h4', {}, '🔗 ربط منتجات القنوات'),
      h('p', { class: 'muted small' }, 'منتج القناة (زي أمازون) اللي هو نفس منتج المتجر: اربطه بيه وهياخد تكلفته، ولو التكلفة اتغيرت هناك بتتغير هنا.'),
      miss.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['القناة', 'المنتج', 'الكود', 'قطع آخر 3 شهور', 'هو نفس'].map(x => h('th', {}, x)))), h('tbody', {}, miss.map(row))))
        : h('p', { class: 'ok small' }, '✓ كل منتجات القنوات اللي اتباعت آخر 3 شهور ليها تكلفة.'),
      linked.length ? h('details', {}, h('summary', {}, `المربوط (${linked.length})`), h('div', { class: 'table-wrap' }, h('table', {}, h('tbody', {}, linked.map(c => h('tr', {},
        h('td', {}, chName(c.channel)), h('td', { dir: 'auto' }, c.name), h('td', {}, '← ', byId.get(c.linkTo)?.name || c.linkTo), h('td', {}, byId.get(c.linkTo)?.cost != null ? money(byId.get(c.linkTo).cost, cur) : '—'),
        h('td', {}, h('button', { class: 'btn small', onclick: async () => { const was = c.linkTo, set = async v => { await store.setMdoc(brand.id, 'accounting', 'costs', c.id, { linkTo: v }); redraw(); }; await set(null); undoToast('اتشال الربط', () => set(was)); } }, 'شيل الربط')))))))) : null);
  })();

  // شيت: تنزّل المنتجات (اللي من غير تكلفة أو الكل) في ملف يتفتح في إكسل/جوجل شيت، تملا عمود التكلفة، وترفعه
  const csvCell = v => { const t = String(v ?? ''); return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const sheetBox = canEdit ? (() => {
    const out = h('div', { class: 'small' });
    const down = h('button', { class: 'btn', onclick: () => {
      const rows = (ui.costFilter === 'missing' ? missing : list).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
      const csv = '\ufeff' + [['id', 'المنتج', 'الكود', 'سعر البيع', 'التكلفة'], ...rows.map(c => [c.id, c.name || '', c.sku || '', c.price ?? '', c.cost ?? ''])]
        .map(r => r.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = h('a', { href: url, download: `costs-${brand.id}-${ui.costFilter === 'missing' ? 'missing' : 'all'}-${riyadh()}.csv` });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    } }, `⬇️ نزّل ${ui.costFilter === 'missing' ? 'اللي من غير تكلفة' : 'الكل'} في شيت`);
    const parse = text => {
      const rows = []; let row = [], cell = '', q = false;
      text = text.replace(/^\ufeff/, '');
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
        if (ch === '"') q = true; else if (ch === ',' || ch === ';' || ch === '\t') { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += ch;
      }
      if (cell || row.length) { row.push(cell); rows.push(row); }
      return rows.filter(r => r.some(x => x.trim()));
    };
    const file = h('input', { type: 'file', accept: '.csv,text/csv', style: 'display:none', onchange: async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      const rows = parse(await f.text());
      const head = (rows.shift() || []).map(x => x.trim());
      const iId = head.indexOf('id'), iCost = head.findIndex(x => /التكلفة|cost/i.test(x)), iSku = head.findIndex(x => /الكود|sku/i.test(x));
      if (iCost < 0 || (iId < 0 && iSku < 0)) { out.className = 'small err'; out.textContent = '⚠️ الملف لازم يبقى فيه عمود «التكلفة» وعمود «id» أو «الكود» (نزّل الشيت من هنا الأول).'; return; }
      const byId = new Map(list.map(c => [c.id, c])), bySku = new Map(list.filter(c => c.sku).map(c => [String(c.sku).trim().toLowerCase(), c]));
      const changes = [], bad = [];
      for (const r of rows) {
        const raw = (r[iCost] || '').trim(); if (!raw) continue;
        const v = num(raw);
        const c = (iId >= 0 && byId.get((r[iId] || '').trim())) || (iSku >= 0 && bySku.get((r[iSku] || '').trim().toLowerCase()));
        if (!c) { bad.push(r[iSku] || r[iId] || '؟'); continue; }
        if (v == null || v < 0) { bad.push((c.name || c.sku) + ' (رقم غلط)'); continue; }
        if (c.cost != null && Math.abs(+c.cost - v) < 0.005 && c.source === 'manual') continue;
        changes.push([c, v]);
      }
      out.className = 'small';
      if (!changes.length) { out.textContent = `مفيش تكلفة جديدة في الملف.${bad.length ? ' ⚠️ مش لاقيين: ' + bad.slice(0, 10).join('، ') : ''}`; return; }
      const go = h('button', { class: 'primary', onclick: async () => {
        go.disabled = true; go.textContent = 'بيحفظ…';
        for (const [c, v] of changes) await store.setMdoc(brand.id, 'accounting', 'costs', c.id, { cost: v, source: 'manual' });
        store.log('accounting', `حدّث تكلفة ${changes.length} منتج من شيت`, { brandId: brand.id });
        toast(`✅ اتحدّث ${changes.length} منتج`); redraw();
      } }, `احفظ ${changes.length} تكلفة`);
      out.replaceChildren(h('p', {}, `هيتحدّث ${changes.length} منتج:`),
        h('div', { class: 'table-wrap', style: 'max-height:260px;overflow:auto' }, h('table', {}, h('tbody', {}, changes.slice(0, 200).map(([c, v]) => h('tr', {},
          h('td', {}, c.name || '—'), h('td', { dir: 'ltr' }, c.sku || ''), h('td', { class: 'muted' }, c.cost != null ? money(c.cost, cur) : '—'), h('td', {}, '← ', h('b', {}, money(v, cur)))))))),
        bad.length ? h('p', { class: 'err' }, `⚠️ ${bad.length} سطر مش لاقيين منتجه أو الرقم غلط: ${bad.slice(0, 10).join('، ')}`) : null,
        h('div', { class: 'chips' }, go, h('button', { class: 'btn', onclick: () => out.replaceChildren() }, 'إلغاء')));
    } });
    return h('div', { class: 'card' }, h('h4', {}, '📄 املا التكلفة من شيت'),
      h('p', { class: 'muted small' }, 'نزّل الشيت، افتحه في إكسل أو جوجل شيت، اكتب التكلفة في عمودها، واحفظه CSV وارفعه. بيتطابق بالـ id أو الكود، والسطر اللي التكلفة فيه فاضية بيتساب زي ما هو. هتشوف اللي هيتغير قبل الحفظ.'),
      h('div', { class: 'chips' }, down, h('button', { class: 'btn', onclick: () => file.click() }, '⬆️ ارفع الشيت بعد ما تملاه'), file), out);
  })() : null;

  return h('div', {}, help, h('div', { class: 'chips' }, sync, msg), sheetBox, linkBox, filt, q,
    list.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'acc-costs' },
      h('thead', {}, h('tr', {}, ['المنتج', 'الكود', 'سعر البيع', 'التكلفة', 'الهامش', 'المصدر'].map(x => h('th', {}, x)))), tbody))
      : empty(canEdit ? 'لسه مفيش منتجات. دوس «حدّث من الشيت والمنصات».' : 'لسه محدش حدّث التكلفة.'),
    add);
}

// ─────────── عمولات الدفع وتكلفة الشحن (لكل براند) ───────────
// m/accounting/config/fees: { payments: { <طريقة الدفع>: { pct, fixed } }, couriers: { <شركة الشحن>: تكلفة } }
const KNOWN_PAY = ['mada', 'credit_card', 'apple_pay', 'tabby_installment', 'tamara_installment', 'stc_pay', 'cod', 'bank'];

async function feesTab({ store, brand }, canEdit, redraw) {
  const cfg = brand.modules?.accounting || {};
  const saved = (await store.mdocs(brand.id, 'accounting', 'config')).find(d => d.id === 'fees') || {};
  const fees = { payments: structuredClone(saved.payments || {}), couriers: structuredClone(saved.couriers || {}), channels: structuredClone(saved.channels || {}) };
  // الطرق والشركات والقنوات اللي ظهرت في طلبات آخر 3 شهور
  let seen = { payments: {}, couriers: {} }, chSeen = {};
  try {
    const to = riyadh(), from = new Date(Date.parse(to) - 89 * 864e5).toISOString().slice(0, 10);
    const b0 = (await store.call('accountingSummary', { brandIds: [brand.id], from, to, light: true })).brands[0];
    seen = b0.seen || seen; chSeen = b0.byChannel || {};
  } catch {}
  const inp = (val, on, ph) => h('input', { inputmode: 'decimal', dir: 'ltr', size: 7, value: val ?? '', placeholder: ph, disabled: !canEdit,
    oninput: e => on(e.target.value.trim() === '' ? null : num(e.target.value)) });
  const { CHANNEL_DEFAULTS, MARKETPLACES } = await import('../../shared/accounting.js');
  // كل قناة البراند عليها أو ظهرت في الطلبات، والمنصات الوسيطة (أمازون، نون…) قواعدها بتتطبق على أي براند يتربط بيها
  const chList = [...new Set([...Object.keys(chSeen), ...(brand.channels || []).map(c => c.type), ...Object.keys(fees.channels)])].filter(k => k && k !== 'unknown' && k !== 'sales' && (CH_NAMES[k] || chSeen[k]));
  const chTable = chList.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['القناة', 'طلبات آخر 3 شهور', 'عمولة المنصة %', 'ثابت لكل طلب', 'أقل عمولة', 'شحن علينا لكل طلب', 'الافتراضي'].map(x => h('th', {}, x)))),
    h('tbody', {}, chList.map(k => {
      const r = fees.channels[k] ||= {}, d = CHANNEL_DEFAULTS[k];
      const f = (key, ph) => inp(r[key], v => { r[key] = v; }, d?.[key] != null ? String(d[key]) : ph);
      return h('tr', {}, h('td', {}, chName(k)), h('td', {}, chSeen[k]?.orders || 0),
        h('td', {}, f('pct', MARKETPLACES.includes(k) ? '⚠️ اكتبها' : 'بوابة الدفع')), h('td', {}, f('fixed', '0')), h('td', {}, f('min', '0')),
        h('td', {}, f('ship', 'حسب شركة الشحن')),
        h('td', { class: 'small muted' }, d ? h('a', { href: d.src, target: '_blank', rel: 'noopener' }, d.label) : MARKETPLACES.includes(k) ? '⚠️ مفيش رقم منشور، اكتب عقدك' : '—'));
    })))) : null;
  const pays = [...new Set([...Object.keys(seen.payments).sort((a, b) => seen.payments[b] - seen.payments[a]), ...Object.keys(fees.payments), ...KNOWN_PAY])];
  const couriers = [...new Set([...Object.keys(seen.couriers).sort((a, b) => seen.couriers[b] - seen.couriers[a]), ...Object.keys(fees.couriers)])];
  const refs = new Map();
  // قايمة الاختيارات الجاهزة لكل طريقة دفع، واختيار منها بيملا الخانتين (وتقدر تعدّل بعدها)
  const presetFor = (k, p) => {
    const fam = payFamily(k);
    const list = PAY_PRESETS.filter(x => x.family === fam);
    if (!list.length) return h('span', { class: 'muted small' }, 'اكتب رقمك');
    const cur = list.findIndex(x => x.pct === p.pct && x.fixed === (p.fixed ?? 0));
    const sel = h('select', { disabled: !canEdit, onchange: e => {
      const x = list[+e.target.value]; if (!x) return;
      p.pct = x.pct; p.fixed = x.fixed; refs.get(p).pct.value = x.pct; refs.get(p).fixed.value = x.fixed;
    } }, h('option', { value: '' }, cur < 0 && (p.pct != null || p.fixed != null) ? 'رقم مخصص' : '— اختار —'),
      list.map((x, i) => h('option', { value: i, selected: i === cur, title: x.src || '' }, x.label)));
    return sel;
  };
  const payTable = h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['طريقة الدفع', 'طلبات آخر 3 شهور', 'اختيار جاهز', 'العمولة %', 'مبلغ ثابت لكل طلب'].map(x => h('th', {}, x)))),
    h('tbody', {}, pays.map(k => { const p = fees.payments[k] ||= { pct: null, fixed: null }; return h('tr', {},
      h('td', {}, PAY_NAMES[k] || k, PAY_NAMES[k] ? h('small', { class: 'muted', dir: 'ltr' }, ' ', k) : null), h('td', {}, seen.payments[k] || 0),
      h('td', {}, presetFor(k, p)),
      h('td', {}, refs.set(p, { pct: inp(p.pct, v => { p.pct = v; }, cfg.payFeePct ? `${cfg.payFeePct} (العام)` : '—'), fixed: inp(p.fixed, v => { p.fixed = v; }, '0') }).get(p).pct), h('td', {}, refs.get(p).fixed)); }))));
  const shipTable = couriers.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['شركة الشحن', 'طلبات آخر 3 شهور', 'التكلفة علينا للطلب'].map(x => h('th', {}, x)))),
    h('tbody', {}, couriers.map(k => h('tr', {}, h('td', {}, k === 'unknown' ? 'مش معروفة' : k), h('td', {}, seen.couriers[k] || 0),
      h('td', {}, inp(fees.couriers[k], v => { fees.couriers[k] = v; }, cfg.shipCostPerOrder ? `${cfg.shipCostPerOrder} (العام)` : '—'))))))) : h('p', { class: 'muted' }, 'لسه مفيش شركات شحن ظهرت في الطلبات.');
  const add = canEdit ? (() => { let n = ''; return h('div', { class: 'row' }, h('input', { placeholder: 'شركة شحن أو طريقة دفع تانية', oninput: e => { n = e.target.value.trim(); } }),
    h('button', { class: 'btn', onclick: () => { if (n) { fees.couriers[n] ??= null; save(true); } } }, '+ شركة شحن'),
    h('button', { class: 'btn', onclick: () => { if (n) { fees.payments[n.toLowerCase()] ??= { pct: null, fixed: null }; save(true); } } }, '+ طريقة دفع')); })() : null;
  const save = async again => {
    await store.setMdoc(brand.id, 'accounting', 'config', 'fees', fees);
    store.log('accounting', 'عدّل عمولات الدفع وتكلفة الشحن', { brandId: brand.id });
    toast('✅ اتحفظ'); if (again) redraw();
  };
  return h('div', {},
    h('p', { class: 'muted small' }, 'اختار من الأرقام الجاهزة أو اكتب رقم عقدك. الجاهز ليه مصدر (حط الماوس على الاختيار)، وتابي وتمارا وميسّر مش بينشروا أسعارهم فأرقامهم «تقديري»، فالأحسن تكتب اللي في عقدك. أي خانة فاضية بتاخد الرقم العام من إعدادات البراند. تكلفة الشحن بتتخصم بس من الطلب اللي شحنه مجاني.'),
    seen.actual && (seen.actual.fees || seen.actual.shipping) ? h('p', { class: 'small ok' }, `🔗 من الربط المباشر (آخر 3 شهور): ${seen.actual.fees} طلب عمولته فعلية من بوابة الدفع، و${seen.actual.shipping} طلب تكلفة شحنه فعلية من شركة الشحن. الأرقام دي بتغلب الجدول تحت، والجدول للباقي.`) : null,
    chTable ? [h('h4', {}, '🛒 القنوات (أمازون، نون، …)'),
      h('p', { class: 'muted small' }, 'القناة اللي ليها عمولة هنا بتتحسب عليها عمولة المنصة بدل عمولة الدفع. ولو ليها «شحن علينا»: الشحن اللي العميل دفعه بيبقى إيراد (المنصة بتحوّله لينا) والتكلفة الرقم ده على كل طلب. الخانة الفاضية بتاخد الافتراضي اللي جنبها. أي قناة تتربط بعد كده بتظهر هنا لوحدها.'),
      chTable] : null,
    h('h4', {}, '💳 عمولات الدفع'), payTable,
    h('h4', {}, '🚚 تكلفة الشحن علينا'), shipTable, add,
    canEdit ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: () => save(false) }, 'احفظ')) : null,
    h('p', { class: 'muted small' }, 'اشتراك المنصة والرواتب والإيجار: من «المصاريف» كمصروف شهري بيتكرر.'));
}

// ─────────── الحملات اللي تتحسب على البراند ───────────
// الحساب الإعلاني الواحد ممكن يخدم أكتر من براند أو جزء من براند (زي متجر وتصنيع)، فهنا بنختار من كل حساب
// الحملات اللي تتحسب هنا: بالاسم (كلمة في اسم الحملة) أو بالاختيار من القايمة. بيتحفظ في modules.ads.sources.
async function adsTab({ store, brand }, canEdit, redraw) {
  const sources = structuredClone(brand.modules?.ads?.sources || []);
  let accounts = [];
  try { accounts = (await store.call('adCampaigns', { brandId: brand.id })).accounts || []; } catch (e) { return h('p', { class: 'err' }, '⚠️ ' + e.message); }
  const keyOf = x => `${x.platform}_${x.accountId}`;
  const accName = k => { const a = accounts.find(a => a.key === k); return a ? `${a.platform} · ${a.name}${a.currency ? ' (' + a.currency + ')' : ''}` : k; };
  const box = h('div', {});
  const save = async () => {
    try { const r = await store.call('saveAdSources', { brandId: brand.id, sources }); brand.modules = { ...brand.modules, ads: { ...(brand.modules?.ads || {}), sources } }; toast(`✅ اتحفظ (${r.count} حساب)`); }
    catch (e) { toast('⚠️ ' + e.message); }
  };
  const card = (src, i) => {
    const list = h('div', { class: 'muted small' }, 'بيحمّل الحملات…');
    store.call('adCampaigns', { brandId: brand.id, account: keyOf(src) }).then(({ campaigns = [] }) => {
      if (!campaigns.length) return list.replaceChildren('لسه مفيش حملات متسحبة من الحساب ده آخر 60 يوم.');
      src.include ||= [];
      list.replaceChildren(h('table', { class: 'acc-break' }, h('tr', {}, h('th', {}, 'تتحسب؟'), h('th', {}, 'الحملة'), h('th', {}, 'صرف 60 يوم')),
        campaigns.map(c => h('tr', {},
          h('td', {}, h('input', { type: 'checkbox', disabled: !canEdit, checked: src.include.includes(c.campaignId),
            onchange: e => { src.include = e.target.checked ? [...new Set([...src.include, c.campaignId])] : src.include.filter(x => x !== c.campaignId); } })),
          h('td', {}, c.name || c.campaignId), h('td', { class: 'num' }, money(c.spend, accounts.find(a => a.key === keyOf(src))?.currency || brand.currency || 'SAR'))))));
    }).catch(e => list.replaceChildren('⚠️ ' + e.message));
    return h('div', { class: 'acc-warn', style: 'background:#fff;border-color:var(--line);color:inherit' },
      h('div', { class: 'row' }, h('b', {}, accName(keyOf(src))),
        canEdit ? h('button', { class: 'link', onclick: () => { sources.splice(i, 1); draw(); } }, 'شيل') : null),
      h('div', { class: 'row' },
        h('label', {}, 'الجزء من البراند (اختياري): ', h('input', { value: src.segment || '', placeholder: 'مثلاً: المتجر أو التصنيع', disabled: !canEdit, oninput: e => { src.segment = e.target.value.trim() || null; } })),
        h('label', {}, 'كلمة في اسم الحملة: ', h('input', { value: src.match || '', placeholder: 'مثلاً: تصنيع، مصنع', disabled: !canEdit, oninput: e => { src.match = e.target.value.trim() || null; } })),
        // ميتا في قسم الإعلانات متقسمة لحسابين يدويًا، فنحدد الصرف ده بيحل محل أنهي خانة
        src.platform === 'meta' ? h('label', {}, 'يتحسب مكان: ', h('select', { disabled: !canEdit, onchange: e => { src.as = e.target.value || null; } },
          [['', 'ميتا كلها (بيشيل فيسبوك الجديد والمعاد تفعيله اليدوي)'], ['fbnew', 'فيسبوك الجديد'], ['fbre', 'فيسبوك المعاد تفعيله']].map(([v, l]) => h('option', { value: v, selected: (src.as || '') === v }, l)))) : null),
      h('p', { class: 'muted small' }, 'الحملة بتتحسب هنا لو اسمها فيه كلمة من اللي فوق أو متعلّم عليها تحت. لو مفيش كلمة ولا علامة، كل حملات الحساب بتتحسب.'),
      list);
  };
  const draw = () => {
    const free = accounts.filter(a => !sources.some(x => keyOf(x) === a.key));
    const pick = h('select', {}, h('option', { value: '' }, '+ ضيف حساب إعلاني'), free.map(a => h('option', { value: a.key }, accName(a.key))));
    pick.onchange = () => { const a = accounts.find(a => a.key === pick.value); if (!a) return; sources.push({ platform: a.platform, accountId: a.accountId, include: [], match: null, segment: null }); draw(); };
    box.replaceChildren(...[
      h('p', { class: 'muted' }, 'لو حساب إعلاني بيخدم أكتر من براند أو أكتر من جزء (زي المتجر والتصنيع)، اختار هنا الحملات اللي صرفها يتحسب على البراند ده. المنصة اللي ليها حساب هنا بتتحسب من الحملات بدل الصرف اللي بيتكتب بإيدك.'),
      accounts.length ? null : h('p', { class: 'acc-warn' }, 'لسه مفيش حسابات إعلانية متسحبة بالـ API. أول ما ربط ميتا أو سناب أو تيك توك أو جوجل يشتغل، حساباتها وحملاتها هتظهر هنا. لحد كده الإعلانات بتتحسب من الصرف اليومي في قسم الإعلانات.'),
      ...sources.map(card),
      canEdit && free.length ? h('div', { class: 'row' }, pick) : null,
      canEdit && (sources.length || brand.modules?.ads?.sources?.length) ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: save }, 'احفظ')) : null].filter(Boolean));
  };
  draw();
  return box;
}
