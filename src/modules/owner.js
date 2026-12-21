// لوحة المالك: المالك مراقب (مالوش شغل جوه الأقسام)، فبدل «مهامي» والتفاصيل التشغيلية بيشوف إجابات أسئلته بس:
// بعنا كام؟ كسبنا كام؟ فيه حاجة واقفة؟ الفريق شغال؟ — في صفحة واحدة بنظرة.
// عامة لأي مالك في أي براند (مفيش أسماء ولا براندات ثابتة). مدير النظام مش مراقب، فبيفضل على الشاشات العادية.
import { h, money, brandLogo } from '../core/ui.js';
import { roleIn, hasRoleIn } from '../core/permissions.js';
import { skipSet, isMirror } from '../core/mirror.js';
import { collectTasks } from './home.js';

export const isObserver = m => !!(m?.isOwner && !m?.isAdmin);

const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10); // يوم الرياض
const ymLabel = ym => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long' }).format(new Date(ym + '-15T12:00:00Z'));
const accBrands = (member, brands) => brands.filter(b => b.modules?.accounting?.enabled && roleIn(member, b.id, 'accounting'));

if (!document.getElementById('own-css')) document.head.append(h('style', { id: 'own-css' }, `
.own { display:grid; gap:16px; grid-column:1 / -1; }
.own-card { background:#fff; border:1px solid var(--line, #e6e2d8); border-radius:16px; padding:16px 18px; }
.own-card h3 { margin:0 0 4px; display:flex; align-items:center; gap:8px; font-size:1.15em; }
.own-card h3 a { color:inherit; text-decoration:none; }
.own-q { font-weight:700; margin:14px 0 6px; font-size:.95em; }
.own-stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; }
.own-stat { background:#faf8f3; border-radius:12px; padding:10px 12px; }
.own-stat b { display:block; font-size:1.35em; font-variant-numeric:tabular-nums; }
.own-stat span { color:var(--muted, #777); font-size:.85em; }
.own-stat.hero b { font-size:1.9em; } .own-stat.pos b { color:#1b64be; } .own-stat.neg b { color:#b3261e; }
.own-list { list-style:none; margin:0; padding:0; display:grid; gap:6px; }
.own-list a { display:flex; justify-content:space-between; gap:10px; align-items:center; padding:9px 12px; border-radius:10px; background:#fff7ec; color:inherit; text-decoration:none; border:1px solid #f3dfc2; }
.own-list a:hover { background:#ffefd9; }
.own-list b { font-variant-numeric:tabular-nums; }
.own-ok { padding:9px 12px; border-radius:10px; background:#eef7ee; color:#2e6b2e; }
.own-btns { display:flex; flex-wrap:wrap; gap:8px; margin-top:14px; }
.own-btn { display:inline-flex; align-items:center; gap:6px; padding:9px 14px; border-radius:999px; border:1px solid var(--line, #e6e2d8); background:#fff; color:inherit; text-decoration:none; font-weight:600; }
.own-btn:hover { background:#faf8f3; }
.own-btn.main { background:var(--primary, #2b2f36); color:#fff; border-color:transparent; }
.own-note { color:var(--muted, #777); font-size:.85em; margin:6px 0 0; }
.own-team summary { cursor:pointer; color:var(--muted,#777); font-size:.9em; }
.own-table { width:100%; border-collapse:collapse; }
.own-table th, .own-table td { padding:10px; border-bottom:1px solid var(--line,#e6e2d8); text-align:start; font-variant-numeric:tabular-nums; white-space:nowrap; }
.own-table th { color:var(--muted,#777); font-weight:600; font-size:.85em; }
.own-table tbody tr { cursor:pointer; } .own-table tbody tr:hover { background:#faf8f3; }
.own-table td a { color:inherit; text-decoration:none; font-weight:700; display:inline-flex; align-items:center; gap:6px; }
.own-table td.pos { color:#1b64be; font-weight:700; } .own-table td.neg { color:#b3261e; font-weight:700; }
`));

// ===== صفحة واحدة بنظرة (اسلام: «يبص بصة في صفحة واحدة يفهم أهم الحاجات، من غير تفاصيل كتير») =====
// فوق: 4 أرقام كبيرة بس. تحتها: سطر لكل براند. وتحت: اللي محتاج متابعة في سطور قليلة. مفيش زراير كتير ولا شرح طويل.
export const renderHome = ctx => glance(ctx, ctx.brands, '#/all/finance');
export const renderBrand = ctx => glance(ctx, [ctx.brand], `#/${ctx.brand.id}/accounting`);

async function glance({ store, member, user }, brands, moneyHref) {
  const today = ry(Date.now()), yday = ry(Date.now() - 864e5), ym = today.slice(0, 7);
  const cur = brands[0]?.currency || 'SAR';
  const st = { todayM: 0, todayN: 0, net: null, rev: null, hot: 0, inn: 0, staff: 0 };
  const big = (v, l, cls = '') => h('div', { class: 'own-stat hero ' + cls }, h('b', {}, v), h('span', {}, l));
  const hero = h('div', { class: 'own-stats' });
  const paint = () => hero.replaceChildren(
    big(money(st.todayM, cur), `مبيعات النهارده · ${st.todayN} طلب`),
    big(st.net == null ? '…' : money(st.net, cur), `صافي ربح ${ymLabel(ym)} (بعد كل التكاليف)`, st.net == null ? '' : st.net >= 0 ? 'pos' : 'neg'),
    big(st.hot ? String(st.hot) : '✓', st.hot ? 'حاجات محتاجة متابعة (تحت)' : 'مفيش حاجة واقفة', st.hot ? 'neg' : 'pos'),
    big(`${st.inn} من ${st.staff}`, 'من الفريق دخلوا النهارده'));
  paint();

  // سطر لكل براند: النهارده · امبارح · ربح الشهر · محتاج متابعة — والسطر كله بيدخل على البراند
  const rows = new Map(brands.map(b => [b.id, { today: '…', yday: '…', net: '…', hot: '…' }]));
  const table = h('table', { class: 'own-table' });
  const drawTable = () => table.replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'النهارده'), h('th', {}, 'امبارح'), h('th', {}, `ربح ${ymLabel(ym)}`), h('th', {}, 'متابعة'))),
    h('tbody', {}, brands.map(b => { const r = rows.get(b.id); return h('tr', { onclick: () => { location.hash = `#/${b.id}/orders`; } },
      h('td', {}, h('a', { href: `#/${b.id}/orders`, onclick: e => e.stopPropagation() }, brandLogo(b, 24), ' ', b.name)),
      h('td', {}, r.today), h('td', {}, r.yday), h('td', { class: r.netCls || '' }, r.net), h('td', {}, r.hot)); })));
  drawTable();

  const watch = h('ul', { class: 'own-list' }, h('li', { class: 'own-note' }, '⏳ بيشوف فيه حاجة واقفة…'));
  const hotAll = [];

  // المبيعات من الطلبات (زي سلة)
  brands.forEach(b => {
    const r = rows.get(b.id);
    if (!(b.modules?.orders?.enabled && roleIn(member, b.id, 'orders'))) { r.today = r.yday = '—'; drawTable(); return; }
    const skip = skipSet(b);
    store.orders(b.id, { limit: 200 }).catch(() => []).then(orders => {
      const live = orders.filter(o => !isMirror(o, skip) && o.createdAt && !['cancelled', 'refunded', 'failed'].includes(o.status));
      const day = d => { const x = live.filter(o => ry(o.createdAt) === d); return [x.length, x.reduce((s, o) => s + (+o.total || 0), 0)]; };
      const [tn, tm] = day(today), [yn, yms] = day(yday);
      r.today = `${money(tm, b.currency)} (${tn})`; r.yday = `${money(yms, b.currency)} (${yn})`;
      st.todayM += tm; st.todayN += tn; paint(); drawTable();
    });
  });

  // ربح الشهر من الحسابات (نفس رقم الحسابات المجمّعة)
  const accs = accBrands(member, brands);
  brands.filter(b => !accs.includes(b)).forEach(b => { rows.get(b.id).net = '—'; });
  if (accs.length) store.call('accountingSummary', { brandIds: accs.map(b => b.id), from: ym + '-01', to: today }).then(res => {
    for (const x of res.brands) { const r = rows.get(x.brandId); if (r) { r.net = money(x.totals.net, x.currency); r.netCls = x.totals.net >= 0 ? 'pos' : 'neg'; } }
    st.net = (res.combined?.totals || res.brands[0]?.totals)?.net ?? null; paint(); drawTable();
  }).catch(() => { accs.forEach(b => { rows.get(b.id).net = '—'; }); drawTable(); });
  else drawTable();

  // محتاج متابعة: المتأخر والواقف بس، من كل البراندات في قايمة واحدة قصيرة
  Promise.all(brands.map(b => collectTasks({ store, brand: b, member, user, mine: [] }).catch(() => [])
    .then(items => { const hot = items.filter(t => t.warn || t.kind === 'team'); rows.get(b.id).hot = hot.length ? `⚠️ ${hot.length}` : '✓'; hotAll.push(...hot.map(t => ({ ...t, b }))); drawTable(); })))
    .then(() => {
      st.hot = hotAll.length; paint();
      watch.replaceChildren(...(hotAll.length ? hotAll.map(t => h('li', {}, h('a', { href: t.href, onclick: () => t.tab && sessionStorage.setItem('mahal_tab', t.tab) },
        h('span', {}, t.icon, ' ', t.text, brands.length > 1 ? h('span', { class: 'muted small' }, ' · ', t.b.name) : null),
        t.count != null && t.count !== '!' ? h('b', {}, t.count) : h('span', { class: 'muted small' }, '←'))))
        : [h('li', { class: 'own-ok' }, '✓ كله ماشي، مفيش حاجة واقفة.')]));
    });

  // الفريق: العدد بس فوق، والأسماء لو فتحها
  const team = h('details', { class: 'own-team' }, h('summary', {}, 'مين دخل ومين لا؟'));
  const since = new Date(Date.parse(today + 'T00:00:00+03:00')).toISOString();
  Promise.all([store.members(), store.sessions({ since })]).then(([mem, ses]) => {
    const staff = mem.filter(m => !m.isOwner && !m.isAdmin && brands.some(b => hasRoleIn(m, b)));
    const on = new Set(ses.map(x => String(x.email || '').toLowerCase()));
    const inn = staff.filter(m => on.has(m.email.toLowerCase())), out = staff.filter(m => !on.has(m.email.toLowerCase()));
    st.inn = inn.length; st.staff = staff.length; paint();
    team.append(h('p', { class: 'small' }, '✓ دخلوا: ', inn.map(m => m.name || m.email).join('، ') || '—'),
      h('p', { class: 'small' }, '✗ لسه مادخلوش: ', out.map(m => m.name || m.email).join('، ') || '—'));
  }).catch(() => {});

  return h('div', { class: 'own' },
    h('section', { class: 'own-card' }, hero, h('div', { class: 'own-btns' }, h('a', { class: 'own-btn', href: moneyHref }, '💰 تفاصيل الفلوس ←'))),
    h('section', { class: 'own-card' }, h('h3', {}, brands.length > 1 ? '🏷️ كل براند' : '🏷️ ' + brands[0].name), h('div', { class: 'table-wrap' }, table)),
    h('section', { class: 'own-card' }, h('h3', {}, '⚠️ محتاج متابعة'), h('p', { class: 'own-note', style: 'margin-bottom:8px' }, 'الفريق هو اللي بيتصرف فيها؛ دي عشان تعرف بس.'), watch, h('div', { style: 'margin-top:10px' }, team)));
}

