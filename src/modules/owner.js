// لوحة المالك: المالك مراقب (مالوش شغل جوه الأقسام)، فبدل «مهامي» والتفاصيل التشغيلية بيشوف إجابات أسئلته بس:
// بعنا كام؟ كسبنا كام؟ فيه حاجة واقفة؟ الفريق شغال؟ — وكل إجابة ليها زرار بيودّي على مكان التفاصيل.
// عامة لأي مالك في أي براند (مفيش أسماء ولا براندات ثابتة). مدير النظام مش مراقب، فبيفضل على الشاشات العادية.
import { h, money, brandLogo } from '../core/ui.js';
import { roleIn, hasRoleIn, modulesFor } from '../core/permissions.js';
import { skipSet, isMirror } from '../core/mirror.js';
import { collectTasks } from './home.js';

export const isObserver = m => !!(m?.isOwner && !m?.isAdmin);

const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10); // يوم الرياض
const ymLabel = ym => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long' }).format(new Date(ym + '-15T12:00:00Z'));
const accBrands = (member, brands) => brands.filter(b => b.modules?.accounting?.enabled && roleIn(member, b.id, 'accounting'));
const has = (member, b, id) => modulesFor(member, b).some(m => m.id === id);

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
.own-team summary { cursor:pointer; }
`));

// ===== «صفحتي» للمالك: الشهر كله فوق، وبعده كارت بسيط لكل براند، وتحت «تدوّر على إيه؟» =====
export async function renderHome(ctx) {
  const { member, brands } = ctx;
  const wrap = h('div', { class: 'own' });
  const accs = accBrands(member, brands);
  if (accs.length) wrap.append(monthCard(ctx, accs, { title: accs.length > 1 ? 'كل البراندات مع بعض' : accs[0].name, more: '#/all/finance' }));
  for (const b of brands) wrap.append(brandCard(ctx, b));
  wrap.append(findCard(ctx));
  return wrap;
}

// ===== «الرئيسية» جوه البراند للمالك: نفس الكارت بتاع البراند + الشهر بتاعه =====
export async function renderBrand(ctx) {
  const { member, brand } = ctx;
  const wrap = h('div', { class: 'own' });
  wrap.append(brandCard(ctx, brand, { inside: true }));
  if (accBrands(member, [brand]).length) wrap.append(monthCard(ctx, [brand], { title: brand.name, more: `#/${brand.id}/accounting` }));
  return wrap;
}

// الشهر لحد النهارده: صافي الربح كبير، وجنبه المبيعات والإعلانات، وكل رقم تحته معناه بكلام بسيط
function monthCard({ store }, list, { title, more }) {
  const today = ry(Date.now()), ym = today.slice(0, 7);
  const body = h('div', { class: 'own-stats' }, h('div', { class: 'own-stat' }, h('b', {}, '…'), h('span', {}, 'بيحسب أرقام الشهر…')));
  store.call('accountingSummary', { brandIds: list.map(b => b.id), from: ym + '-01', to: today }).then(r => {
    const tot = r.combined?.totals || r.brands[0]?.totals, cur = r.brands[0]?.currency || list[0].currency;
    if (!tot) return body.replaceChildren();
    body.replaceChildren(
      h('div', { class: 'own-stat hero ' + (tot.net >= 0 ? 'pos' : 'neg') }, h('b', {}, money(tot.net, cur)), h('span', {}, tot.net >= 0 ? 'صافي الربح: اللي فاضل في جيبنا بعد كل التكاليف' : 'خسارة: التكاليف أكتر من المبيعات')),
      h('div', { class: 'own-stat' }, h('b', {}, money(tot.revenue, cur)), h('span', {}, `المبيعات (${tot.orders} طلب، من غير الضريبة والشحن)`)),
      h('div', { class: 'own-stat' }, h('b', {}, money(tot.ads, cur)), h('span', {}, tot.roas ? `صرف الإعلانات · كل ريال إعلان جاب ${tot.roas} ريال مبيعات` : 'صرف الإعلانات')),
      h('div', { class: 'own-stat' }, h('b', {}, tot.margin == null ? '—' : tot.margin + '%'), h('span', {}, 'من كل 100 ريال مبيعات، ده اللي بيفضل ربح')));
  }).catch(() => body.replaceChildren(h('p', { class: 'own-note' }, 'أرقام الشهر مش متاحة دلوقتي. افتح الحسابات من الزرار تحت.')));
  return h('section', { class: 'own-card' },
    h('h3', {}, '📈 ', `${ymLabel(ym)} لحد النهارده — ${title}`),
    h('p', { class: 'own-note' }, 'بعد خصم تكلفة البضاعة والشحن والعمولات والإعلانات والمصاريف.'),
    h('div', { style: 'margin-top:10px' }, body),
    h('div', { class: 'own-btns' }, h('a', { class: 'own-btn', href: more }, '💰 تفاصيل الحسابات ←')));
}

// كارت البراند: بعنا كام النهارده وامبارح، فيه حاجة واقفة؟، مين دخل من الفريق، وزراير الأقسام اللي تهمه بس
function brandCard(ctx, b, { inside = false } = {}) {
  const { store, member, user } = ctx;
  const canOrders = b.modules?.orders?.enabled && roleIn(member, b.id, 'orders');
  const sales = h('div', { class: 'own-stats' });
  if (canOrders) {
    sales.append(h('div', { class: 'own-stat' }, h('b', {}, '…'), h('span', {}, 'النهارده')));
    const today = ry(Date.now()), yday = ry(Date.now() - 864e5), skip = skipSet(b);
    store.orders(b.id, { limit: 200 }).catch(() => []).then(orders => {
      const live = orders.filter(o => !isMirror(o, skip) && o.createdAt && !['cancelled', 'refunded', 'failed'].includes(o.status));
      const day = d => { const x = live.filter(o => ry(o.createdAt) === d); return [x.length, x.reduce((s, o) => s + (+o.total || 0), 0)]; };
      const [tn, tm] = day(today), [yn, ym] = day(yday);
      sales.replaceChildren(
        h('div', { class: 'own-stat' }, h('b', {}, money(tm, b.currency)), h('span', {}, `مبيعات النهارده · ${tn} طلب`)),
        h('div', { class: 'own-stat' }, h('b', {}, money(ym, b.currency)), h('span', {}, `مبيعات امبارح · ${yn} طلب`)));
    });
  }

  // «محتاج متابعة»: نفس اللي بيتجمع للمديرين، بس المتأخر والواقف بس (المالك بيتابع، الفريق هو اللي بيتصرف)
  const watch = h('div', {}, h('p', { class: 'own-note' }, '⏳ بيشوف فيه حاجة واقفة…'));
  collectTasks({ store, brand: b, member, user, mine: [] }).then(items => {
    const hot = items.filter(t => t.warn || t.kind === 'team');
    watch.replaceChildren(hot.length
      ? h('ul', { class: 'own-list' }, hot.map(t => h('li', {}, h('a', { href: t.href, onclick: () => t.tab && sessionStorage.setItem('mahal_tab', t.tab) },
        h('span', {}, t.icon, ' ', t.text), t.count != null && t.count !== '!' ? h('b', {}, t.count) : h('span', { class: 'muted small' }, 'شوف ←')))))
      : h('div', { class: 'own-ok' }, '✓ كله ماشي، مفيش حاجة واقفة.'));
  }).catch(() => watch.replaceChildren());

  // الفريق النهارده: العدد واضح، والأسماء لو حب يفتحها
  const team = h('div', { class: 'own-note' }, 'بيشوف مين دخل…');
  const since = new Date(Date.parse(ry(Date.now()) + 'T00:00:00+03:00')).toISOString();
  Promise.all([store.members(), store.sessions({ since })]).then(([mem, ses]) => {
    const staff = mem.filter(m => !m.isOwner && !m.isAdmin && hasRoleIn(m, b));
    const sec = {}; ses.forEach(x => { const e = String(x.email || '').toLowerCase(); sec[e] = (sec[e] || 0) + (+x.activeSec || 0); });
    const inn = staff.filter(m => sec[m.email.toLowerCase()] != null), out = staff.filter(m => sec[m.email.toLowerCase()] == null);
    team.replaceWith(h('details', { class: 'own-team' },
      h('summary', {}, h('b', {}, `${inn.length} من ${staff.length}`), ' من الفريق دخلوا المنصة النهارده', out.length ? h('span', { class: 'muted small' }, ' (اضغط تشوف الأسماء)') : ''),
      h('p', { class: 'small' }, '✓ دخلوا: ', inn.map(m => `${m.name || m.email} (${Math.round(sec[m.email.toLowerCase()] / 60)} د)`).join('، ') || '—'),
      h('p', { class: 'small' }, '✗ لسه مادخلوش: ', out.map(m => m.name || m.email).join('، ') || '—')));
  }).catch(() => team.remove());

  // زراير الأقسام اللي بتجاوب أسئلة المالك بس (لو القسم متاح في البراند ده)
  const btn = (id, label, href = `#/${b.id}/${id}`) => has(member, b, id) ? h('a', { class: 'own-btn', href }, label) : null;
  return h('section', { class: 'own-card', style: `border-top:4px solid ${b.identity?.primary || '#2b2f36'}` },
    h('h3', {}, inside ? [brandLogo(b, 30), ' ', b.name] : h('a', { href: `#/${b.id}/home` }, brandLogo(b, 30), ' ', b.name)),
    canOrders ? [h('div', { class: 'own-q' }, '💵 بعنا كام؟'), sales] : null,
    h('div', { class: 'own-q' }, '⚠️ فيه شغل واقف محتاج متابعة؟'), watch,
    h('div', { class: 'own-q' }, '👥 الفريق شغال؟'), team,
    h('div', { class: 'own-btns' },
      inside ? null : h('a', { class: 'own-btn main', href: `#/${b.id}/home` }, 'ادخل على البراند ←'),
      btn('orders', '📦 الطلبات'), btn('accounting', '💰 الحسابات'), btn('ads', '📊 الإعلانات'), btn('channels', '🏪 المبيعات حسب المنصة')));
}

// «تدوّر على إيه؟»: كل سؤال بيودّي على مكانه، عشان مايدوّرش في القايمة
function findCard({ member, brands }) {
  const any = id => brands.some(b => has(member, b, id));
  const rows = [
    accBrands(member, brands).length ? ['💰', 'كسبنا كام الشهر ده وفين راحت الفلوس؟', '#/all/finance'] : null,
    ['🏆', 'مين أحسن واحد في الفريق ومين مقصّر؟', '#/all/star'],
    any('orders') && brands.length === 1 ? ['📦', 'طلب معيّن وصل فين؟', `#/${brands[0].id}/orders`] : null,
    any('ads') && brands.length === 1 ? ['📊', 'الإعلانات جايبة فلوس ولا لأ؟', `#/${brands[0].id}/ads`] : null,
    ['💬', 'عايز تكلّم حد من الفريق', '#/all/chat'],
    ['🔔', 'آخر التنبيهات', '#/all/notifications'],
  ].filter(Boolean);
  return h('section', { class: 'own-card' },
    h('h3', {}, '🧭 تدوّر على إيه؟'),
    brands.length > 1 ? h('p', { class: 'own-note' }, 'الطلبات والإعلانات لكل براند: من الزراير اللي في كارت البراند فوق.') : null,
    h('ul', { class: 'own-list', style: 'margin-top:10px' }, rows.map(([ic, q, href]) =>
      h('li', {}, h('a', { href, style: 'background:#fff;border-color:var(--line,#e6e2d8)' }, h('span', {}, ic, ' ', q), h('span', { class: 'muted small' }, '←'))))));
}
