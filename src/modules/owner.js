// لوحة المالك: المالك مراقب (مالوش شغل جوه الأقسام). اسلام 2026-12-21: «يبص بصة في صفحة واحدة يفهم أهم الحاجات»،
// «مين داوم ومين ماداومش وأداءه، وباع بكام، وصرف كام وفين»، و«شاشته تبقى ديجيتال ورايقة».
// التفاصيل موجودة لو حب: كل مربع بيفتح صفحته، وباقي الأقسام متطوية في القايمة.
// عامة لأي مالك في أي براند (مفيش أسماء ولا براندات ثابتة). مدير النظام مش مراقب، فبيفضل على الشاشات العادية.
import { h, money } from '../core/ui.js';
import { roleIn, hasRoleIn, seesOrders } from '../core/permissions.js';
import { collectTasks } from './home.js';
import { recentOrders } from './order-items.js';
import { flowSection } from './owner-flow.js';
import { filterBar, rangeOf, pickSum, PERIODS } from './owner-filter.js';
import { STATUS } from './orders.js';
import { brandSuccess, successText, managersOf } from './star/brand-success.js';

export const isObserver = m => !!(m?.isOwner && !m?.isAdmin);

const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10); // يوم الرياض
const ymLabel = ym => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long' }).format(new Date(ym + '-15T12:00:00Z'));
const hm = iso => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(iso));
const accBrands = (member, brands) => brands.filter(b => b.modules?.accounting?.enabled && roleIn(member, b.id, 'accounting'));
const CATS = { salaries: 'رواتب', rent: 'إيجار', packaging: 'تغليف', shipping: 'شحن', subscriptions: 'اشتراكات', platform: 'اشتراك المتجر', marketing: 'تسويق', purchases: 'مشتريات', other: 'أخرى' };
const PLAT = { meta: 'ميتا', facebook: 'ميتا', fb: 'ميتا', google: 'جوجل', tiktok: 'تيك توك', snap: 'سناب', snapchat: 'سناب' };
// ألوان هادية على الخلفية الغامقة
const C = { goods: '#6ea8fe', ops: '#f0a868', ads: '#5fd3b0', exp: '#e7c86a' };
const MONO = "ui-monospace,'SF Mono',Consolas,monospace";

if (!document.getElementById('own-css')) document.head.append(h('style', { id: 'own-css' }, `
.dash { grid-column:1 / -1; background:#0f1722; color:#e8eef6; border-radius:20px; padding:22px; display:grid; grid-template-columns:minmax(0,1fr); gap:16px;
  font-variant-numeric:tabular-nums; box-shadow:0 10px 30px rgba(15,23,34,.18); }
.dash a { color:inherit; text-decoration:none; }
.dash-top { display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:8px; }
.dash-top h2 { margin:0; font-size:1.25em; font-weight:700; }
.dash-clock { font-family:${MONO}; font-size:1.6em; color:#9fb3c8; letter-spacing:2px; }
.dash-dim { color:#8193a8; font-size:.85em; }
.dash-tiles { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; }
.dash-tile { background:#16212f; border:1px solid #223146; border-radius:16px; padding:16px; display:block; container-type:inline-size; transition:border-color .2s, transform .2s; }
.dash-tile:hover { border-color:#3a5577; transform:translateY(-1px); }
.dash-tile .lb { color:#8193a8; font-size:.85em; display:flex; flex-wrap:wrap; justify-content:space-between; gap:0 8px; } .dash-tile .lb span { white-space:nowrap; }
.dash-tile .v { font-family:${MONO}; font-size:min(2em,10.5cqi); white-space:nowrap; font-weight:700; margin:6px 0 2px; line-height:1.15; }
.dash-tile .s { color:#a9b8c9; font-size:.85em; }
@media (max-width:640px) { .dash { padding:14px; border-radius:16px; } .dash-tiles { grid-template-columns:1fr 1fr; gap:8px; } .dash-tile, .dash-box { padding:12px; } .dash-tile .v { font-family:inherit; font-size:min(1.35em,13cqi); } .dash-clock { font-size:1.2em; } .dash-legend { grid-template-columns:1fr 1fr; }
  .dash-team { grid-template-columns:minmax(0,1fr); } }
.dash-tile.good .v { color:#5fd3b0; } .dash-tile.bad .v { color:#ff8a80; }
.dash-box { background:#16212f; border:1px solid #223146; border-radius:16px; padding:16px; }
.dash-box h3 { margin:0 0 12px; font-size:1em; font-weight:700; display:flex; justify-content:space-between; align-items:baseline; gap:8px; }
.dash-box h3 a { color:#8193a8; font-size:.8em; font-weight:500; }
.dash-bar { display:flex; gap:3px; height:12px; border-radius:6px; overflow:hidden; background:#223146; }
.dash-bar i { display:block; height:100%; }
.dash-legend { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-top:14px; }
.dash-legend div { border-inline-start:3px solid var(--c); padding-inline-start:10px; }
.dash-legend b { display:block; font-family:${MONO}; font-size:1.15em; }
.dash-legend span { color:#8193a8; font-size:.82em; }
.dash-legend small { display:block; color:#a9b8c9; font-size:.78em; margin-top:2px; }
.dash-team { display:grid; grid-template-columns:repeat(auto-fill,minmax(210px,1fr)); gap:10px; }
.dash-p { background:#1b2838; border-radius:12px; padding:10px 12px; display:grid; gap:6px; align-content:start; }
.dash-p.off { opacity:.55; }
.dash-p .nm { display:flex; justify-content:space-between; gap:6px; font-weight:600; }
.dash-p .st { font-size:.8em; color:#a9b8c9; }
.dash-dot { display:inline-block; width:8px; height:8px; border-radius:50%; background:#5fd3b0; margin-inline-end:6px; box-shadow:0 0 6px #5fd3b0; }
.dash-p.off .dash-dot { background:#5b6b7f; box-shadow:none; }
.dash-perf { display:flex; align-items:center; gap:8px; font-size:.8em; color:#a9b8c9; }
.dash-perf .tr { flex:1; height:5px; background:#223146; border-radius:3px; overflow:hidden; }
.dash-perf .tr i { display:block; height:100%; border-radius:3px; }
.dash-perf b { font-family:${MONO}; color:#e8eef6; min-width:2.2em; text-align:end; }
.dash-warn { display:flex; flex-wrap:wrap; gap:8px; }
.dash-warn a { background:#2a2230; border:1px solid #4a3345; color:#f3c4c4; border-radius:999px; padding:6px 12px; font-size:.85em; }
.dash-warn a b { font-family:${MONO}; margin-inline-start:6px; }
.dash-ok { color:#5fd3b0; font-size:.9em; }
`));

// لو «الحسابات المجمّعة» مخفية عنه (hideMods)، المربعات تفضل بأرقامها من غير لينك للقسم
export const renderHome = ctx => dashboard(ctx, ctx.brands, (ctx.member?.hideMods || []).includes('finance') ? null : '#/all/finance');
export const renderBrand = ctx => dashboard(ctx, [ctx.brand], `#/${ctx.brand.id}/accounting`);

async function dashboard({ store, member, user }, brands, moneyHref) {
  const today = ry(Date.now()), ym = today.slice(0, 7), mon = ymLabel(ym);
  const cur = brands[0]?.currency || 'SAR';
  const dash = h('div', { class: 'dash' });

  // ===== فوق: الساعة والتاريخ =====
  const clock = h('span', { class: 'dash-clock' });
  let timer = null;
  const tick = () => {
    if (timer && !clock.isConnected) return clearInterval(timer);
    clock.textContent = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date());
  };
  tick(); timer = setInterval(tick, 20000);
  dash.append(h('div', { class: 'dash-top' },
    h('div', {}, h('h2', {}, brands.length > 1 ? 'الصورة كاملة' : brands[0].name),
      h('div', { class: 'dash-dim' }, new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Riyadh' }).format(new Date()))),
    clock));

  // ===== 4 مربعات: باع، صرف، صافي الربح، الفريق — وكل مربع بيفتح تفاصيله =====
  const tile = (href, label, side) => {
    const v = h('div', { class: 'v' }, '··'), s = h('div', { class: 's' }, ' ');
    const at = h('span', {}, side || '');
    return { el: h(href ? 'a' : 'div', { class: 'dash-tile', href: href || undefined }, h('div', { class: 'lb' }, h('span', {}, label), at), v, s), v, s, at };
  };
  const tSold = tile(moneyHref, 'باع', mon), tSpent = tile(moneyHref, 'كل المصروفات', mon), tNet = tile(moneyHref, 'صافي الربح', mon), tTeam = tile('#/all/star', 'الفريق', 'النهارده');
  const filter = filterBar({ brands, today, onChange: () => apply() });
  dash.append(filter.el, h('div', { class: 'dash-tiles' }, tSold.el, tSpent.el, tNet.el, tTeam.el));

  // الصرف والعائد والطلبات: النهارده والشهر، المجمّع وكل براند
  const accs = accBrands(member, brands);
  const accP = accs.length ? store.call('accountingSummary', { brandIds: accs.map(b => b.id), from: ym + '-01', to: today }) : null;
  const flow = flowSection({ store, member, brands, accs, first: accP, today, monthName: ymLabel }), lasts = [];
  dash.append(flow.el);

  // آخر الطلبات بصور المنتجات والكمية والإجمالي (طلب اسلام 23-12)
  for (const b of brands.filter(x => seesOrders(member, x))) {
    const last = h('div', {}, h('div', { class: 'dash-dim' }, 'بيحمّل…'));
    const box = h('section', { class: 'dash-box' }, h('h3', {}, brands.length > 1 ? `آخر طلبات ${b.name}` : 'آخر الطلبات', (member.hideMods || []).includes('channels') ? null : h('a', { href: `#/${b.id}/orders` }, 'كل الطلبات ←')), last);
    lasts.push([b.id, box]); dash.append(box);
    recentOrders({ store, member, brand: b, max: brands.length > 1 ? 3 : 6, STATUS }).then(el => last.replaceChildren(el), () => last.replaceChildren(h('div', { class: 'dash-dim' }, 'الطلبات مش متاحة دلوقتي.')));
  }

  const whereAt = h('span', { class: 'dash-dim' }, mon);
  const where = h('div', {}, h('div', { class: 'dash-dim' }, 'بيحسب…'));
  dash.append(h('section', { class: 'dash-box' }, h('h3', {}, h('span', {}, 'الفلوس راحت فين؟ ', whereAt), moneyHref ? h('a', { href: moneyHref }, 'التفاصيل ←') : null), where));

  const team = h('div', { class: 'dash-team' }, h('div', { class: 'dash-dim' }, 'بيجيب الفريق…'));
  const teamNote = h('div', { class: 'dash-dim', style: 'margin-top:10px' });
  dash.append(h('section', { class: 'dash-box' }, h('h3', {}, `مين داوم النهارده وأداؤه في ${mon}`, h('a', { href: '#/all/star' }, 'الموظف المثالي ←')), team, teamNote));

  const warn = h('div', { class: 'dash-warn' }, h('span', { class: 'dash-dim' }, 'بيشوف فيه حاجة واقفة…'));
  dash.append(h('section', { class: 'dash-box' }, h('h3', {}, 'محتاج متابعة', h('span', { class: 'dash-dim' }, 'الفريق بيتصرف فيها')), warn));

  // ----- الفلوس (نفس أرقام الحسابات المجمّعة) على الفترة والبراند المختارين -----
  const got = new Map(accP ? [[`${ym}-01 ${today}`, accP]] : []), money3 = [tSold, tSpent, tNet];
  const load = ({ from, to }) => {
    const k = `${from} ${to}`;
    if (!got.has(k)) { const p = store.call('accountingSummary', { brandIds: accs.map(b => b.id), from, to }); p.catch(() => got.delete(k)); got.set(k, p); }
    return got.get(k);
  };
  const dm = d => `${+d.slice(8)}/${+d.slice(5, 7)}`;
  const blank = text => { money3.forEach(t => { t.v.textContent = '—'; t.s.textContent = ' '; t.el.classList.remove('good', 'bad'); }); where.replaceChildren(h('div', { class: 'dash-dim' }, text)); };
  let turn = 0;
  const apply = async () => {
    const my = ++turn, { period, brand } = filter.state, range = rangeOf(filter.state, today);
    flow.only(brand);
    for (const [id, box] of lasts) box.hidden = brand !== 'all' && brand !== id;
    if (range.error) { [...money3.map(t => t.at), whereAt].forEach(x => { x.textContent = ''; }); return blank(range.error); }
    const at = period === 'month' ? mon : period === 'last' ? ymLabel(range.from.slice(0, 7)) : period === 'custom' ? (range.from === range.to ? dm(range.from) : `${dm(range.from)} – ${dm(range.to)}`) : PERIODS.find(p => p[0] === period)[1];
    [...money3.map(t => t.at), whereAt].forEach(x => { x.textContent = at; });
    if (!accs.length || (brand !== 'all' && !accs.some(b => b.id === brand))) return blank('الحسابات مش متفعّلة هنا.');
    money3.forEach(t => { t.v.textContent = '··'; t.s.textContent = ' '; t.el.classList.remove('good', 'bad'); });
    where.replaceChildren(h('div', { class: 'dash-dim' }, 'بيحسب…'));
    try { const [r, month] = await Promise.all([load(range), accP.catch(() => null)]); if (my === turn) fill(r, brand, range, month && pickSum(month, brand)); }
    catch (e) { if (my === turn) blank('الأرقام مش متاحة دلوقتي: ' + e.message); }
  };
  const fill = (r, brand, range, month) => {
    const x = pickSum(r, brand), T = x.totals, M = v => money(v, x.currency || r.brands[0].currency || cur);
    const td = range.to === today && range.from !== today ? x.days.find(d => d.date === today) || { revenue: 0, orders: 0 } : null;
    const spent = T.cogs + T.shipping + T.fees + T.ads + T.expenses;
    tSold.v.textContent = M(T.revenue); tSold.s.textContent = td ? `${T.orders} طلب · النهارده ${M(td.revenue)} من ${td.orders} طلب` : `${T.orders} طلب`;
    // منصات الإعلانات بتبعت صرف اليوم متأخر، فالصفر النهارده مش معناه إن مفيش صرف
    const wait = range.from === today && !T.ads && month?.totals.ads > 0;
    tSpent.v.textContent = M(spent); tSpent.s.textContent = wait ? 'صرف إعلانات النهارده لسه ماوصلش' : `منها إعلانات ${M(T.ads)}`;
    tNet.v.textContent = M(T.net); tNet.el.classList.add(T.net >= 0 ? 'good' : 'bad');
    tNet.s.textContent = wait ? 'من غير صرف إعلانات النهارده' : T.net < 0 ? 'التكاليف لسه أكتر من المبيعات' : T.revenue ? `من كل 100 ريال مبيعات بيفضل ${T.margin ?? 0} ربح` : 'مفيش مبيعات في الفترة دي';
    // الإعلانات بالمنصة (من الحملات المسحوبة)، والباقي اللي بيتسجل باليد
    const byPlat = {};
    for (const b of r.brands.filter(y => brand === 'all' || y.brandId === brand)) for (const c of b.adCampaigns || []) { const k = PLAT[String(c.platform).toLowerCase()] || c.platform; byPlat[k] = (byPlat[k] || 0) + (+c.spend || 0); }
    const known = Object.values(byPlat).reduce((a, v) => a + v, 0);
    if (T.ads - known > 1) byPlat['متسجّل باليد'] = T.ads - known;
    const adsTxt = Object.entries(byPlat).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${M(v)}`).join(' · ');
    const expTxt = Object.entries(T.expByCat || {}).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${CATS[k] || k} ${M(v)}`).join(' · ');
    const parts = [
      ['البضاعة', T.cogs, C.goods, 'تكلفة المنتجات اللي اتباعت'],
      ['الشحن والعمولات', T.shipping + T.fees, C.ops, `شحن ${M(T.shipping)} · عمولات ${M(T.fees)}`],
      ['الإعلانات', T.ads, C.ads, adsTxt || (T.roas ? `كل ريال جاب ${T.roas} ريال` : '')],
      ['المصاريف', T.expenses, C.exp, expTxt],
    ];
    where.replaceChildren(
      spent > 0 ? h('div', { class: 'dash-bar' }, parts.filter(p => p[1] > 0).map(([l, v, c]) => h('i', { style: `width:${(v / spent) * 100}%;background:${c}`, title: l }))) : null,
      h('div', { class: 'dash-legend' }, parts.map(([l, v, c, sub]) => h('div', { style: `--c:${c}` },
        h('b', {}, M(v)), h('span', {}, l, spent ? ` · ${Math.round((v / spent) * 100)}%` : ''), sub ? h('small', {}, sub) : null))));
  };
  apply();

  // ----- الفريق: الدخول النهارده من سجل الجلسات + درجة الموظف المثالي للشهر -----
  const since = new Date(Date.parse(today + 'T00:00:00+03:00')).toISOString();
  Promise.all([store.members(), store.sessions({ since }), import('./star/central.js').then(S => S.centralRows(store, brands)).catch(() => []),
    accP?.catch(() => null), store.workspace().then(w => JSON.parse(w?.starRules || '{}').successMargin).catch(() => null)]).then(([mem, ses, perf, acc, margin]) => {
    // نجاح البراند لمديره (برّه ترتيب الموظفين)
    const succ = brands.map(b => ({ b, ms: managersOf(mem, b.id).map(m => m.email) })).filter(x => x.ms.length)
      .map(({ b, ms }) => brandSuccess({ brand: b, sum: acc?.brands.find(x => x.brandId === b.id), rows: perf || [], managers: ms, to: today, marginTarget: margin ?? undefined }));
    const staff = mem.filter(m => !m.isOwner && !m.isAdmin && brands.some(b => hasRoleIn(m, b)));
    const first = {}, secs = {};
    for (const s of ses) { const e = String(s.email || '').toLowerCase(); if (!first[e] || s.start < first[e]) first[e] = s.start; secs[e] = (secs[e] || 0) + (+s.activeSec || 0); }
    const score = Object.fromEntries((perf || []).map(r => [String(r.email).toLowerCase(), r]));
    const on = m => !!first[m.email.toLowerCase()], sc = m => score[m.email.toLowerCase()]?.score ?? -1;
    tTeam.v.textContent = `${staff.filter(on).length}/${staff.length}`; tTeam.s.textContent = 'دخلوا المنصة النهارده';
    const color = s => s >= 85 ? '#5fd3b0' : s >= 65 ? '#e7c86a' : '#ff8a80';
    const perfBar = (l, v) => h('div', { class: 'dash-perf' }, h('span', {}, l), h('span', { class: 'tr' }, v != null ? h('i', { style: `width:${Math.min(100, v)}%;background:${color(v)}` }) : null), h('b', {}, v != null ? Math.round(v) : '—'));
    teamNote.textContent = 'الأداء من 100: الشغل المطلوب من كل واحد + الالتزام + تقييم المدير. الأيام اللي قبل ما المنصة تبدأ تسجّل الدخول محسوبة التزام للكل.';
    team.replaceChildren(...staff.slice().sort((a, b) => on(b) - on(a) || sc(b) - sc(a)).map(m => {
      const e = m.email.toLowerCase(), p = score[e], mine = succ.filter(s => s.managers.includes(m.email));
      return h('div', { class: 'dash-p' + (on(m) ? '' : ' off') },
        h('div', { class: 'nm' }, h('span', {}, h('i', { class: 'dash-dot' }), m.name || m.email), p?.rank && p.rank <= 3 ? h('span', {}, ['🥇', '🥈', '🥉'][p.rank - 1]) : null),
        h('div', { class: 'st' }, on(m) ? `دخل ${hm(first[e])} · ${Math.round(secs[e] / 60)} دقيقة شغل` : 'مادخلش النهارده'),
        !p && mine.length ? null : perfBar('الأداء', p?.score),
        mine.map(s => [perfBar('نجاح ' + s.brandName, s.score), h('div', { class: 'st' }, successText(s))]));
    }));
    if (!staff.length) team.replaceChildren(h('div', { class: 'dash-dim' }, 'مفيش فريق متسجل لسه.'));
  }).catch(() => team.replaceChildren(h('div', { class: 'dash-dim' }, 'الفريق مش متاح دلوقتي.')));

  // ----- محتاج متابعة: المتأخر والواقف بس من كل البراندات -----
  Promise.all(brands.map(b => collectTasks({ store, brand: b, member, user, mine: [] }).catch(() => []).then(items => items.filter(t => t.warn || t.kind === 'team').map(t => ({ ...t, b })))))
    .then(lists => {
      const hot = lists.flat();
      warn.replaceChildren(...(hot.length ? hot.map(t => h('a', { href: t.href, onclick: () => t.tab && sessionStorage.setItem('mahal_tab', t.tab) },
        t.icon, ' ', t.text, brands.length > 1 ? ` · ${t.b.name}` : '', t.count != null && t.count !== '!' ? h('b', {}, t.count) : null))
        : [h('span', { class: 'dash-ok' }, '✓ كله ماشي، مفيش حاجة واقفة.')]));
    });

  return dash;
}
