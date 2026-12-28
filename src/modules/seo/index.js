// داش السيو لكل براند: الملخص، الأداء، الفرص، المنتجات في جوجل، الذكاء الاصطناعي، شغل السيو.
// القراية من السيرفر (seoSearch) بحساب المنصة. الربط من الإدارة: modules.seo.gscSite و modules.seo.gaProperty.
import { h, empty } from '../../core/ui.js';
import { workTab } from './work.js';
import { oppsTab, topActions, asWork } from './opps.js';
import { productsTab } from './products.js';
import { postsTab, hasPosts } from './posts.js';
import { catsTab } from './cats.js';
import { redirectsTab } from './redirects.js';
import { aiTab } from './ai.js';
import { ui, n0, pct, pos, delta, kpi, kpis, table, bars, pageLink, call, loader, toWork, workIds, NOT_LINKED } from './parts.js';

const TABS = [['home', '🏠 الملخص'], ['gsc', '📈 الأداء'], ['opps', '💡 الفرص'], ['products', '🛍️ المنتجات في جوجل'], ['cats', '🗂️ الأقسام'], ['posts', '📝 المقالات'], ['moves', '↪️ التحويلات'], ['ai', '🤖 الذكاء الاصطناعي'], ['work', '🧹 شغل السيو']];

export async function render(ctx) {
  const want = sessionStorage.getItem('mahal_tab'); // جاي من «صفحتي»
  if (want?.startsWith('seo:')) { sessionStorage.removeItem('mahal_tab'); ui.tab = want.slice(4); }
  const tabs = h('div', { class: 'tabs' }), body = h('div', {});
  let run = 0;
  const go = async t => {
    const me = ++run; ui.tab = t;
    tabs.replaceChildren(...TABS.filter(([k]) => !['posts', 'cats'].includes(k) || hasPosts(ctx.brand)).map(([k, l]) => h('button', { class: k === t ? 'on' : '', onclick: () => go(k) }, l)));
    body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    const el = await ({ home: () => homeTab(ctx, go), gsc: () => perfTab(ctx), opps: () => oppsTab(ctx), products: () => productsTab(ctx), cats: () => catsTab(ctx), posts: () => postsTab(ctx), moves: () => redirectsTab(ctx), ai: () => aiTab(ctx), work: () => workTab(ctx) }[t] || (() => homeTab(ctx, go)))();
    if (me === run) body.replaceChildren(el);
  };
  await go(ui.tab);
  return h('div', { class: 'seo' }, tabs, body);
}

// ─────────── الملخص: أهم الأرقام، وأهم 5 حاجات تتعمل ───────────
function homeTab(ctx, go) {
  const { store, brand } = ctx;
  return loader(async fresh => {
    const part = p => call(store, brand.id, p, { fresh }).catch(e => ({ error: e.message }));
    const [r, o, ai, ids, work] = await Promise.all([part(''), part('opps'), part('ai'), workIds(ctx), store.mdocs(brand.id, 'seo', 'work').catch(() => [])]);
    if (r.error) return h('p', { class: 'err' }, '⚠️ ' + r.error);
    if (!r.linked) return NOT_LINKED();
    const t = r.totals, p = r.prev, g = r.ga, open = work.filter(w => !w.removed && (w.status || 'open') === 'open'), acts = o.counts ? topActions(o) : [];
    const bad = (o.sitemaps || []).filter(s => s.errors);
    const jump = (tab, txt) => h('button', { class: 'btn', onclick: () => go(tab) }, txt);
    return [
      r.gscError ? h('p', { class: 'err' }, '⚠️ ' + r.gscError) : null, r.gaError ? h('p', { class: 'err' }, '⚠️ ' + r.gaError) : null,
      kpis(
        t ? kpi('نقرات من جوجل', n0(t.clicks), delta(t.clicks, p.clicks)) : null,
        o.split ? kpi('منها من غير اسم البراند', n0(o.split.other.clicks), delta(o.split.other.clicks, o.split.pOther.clicks), 'ناس ماكانوش يعرفونا (من الكلمات اللي جوجل بيظهرها)') : null,
        t ? kpi('متوسط الترتيب', pos(t.position), delta(t.position, p.position, false)) : null,
        g ? kpi('إيراد من البحث المجاني', n0(g.organic.purchaseRevenue), delta(g.organic.purchaseRevenue, g.prevOrganic.purchaseRevenue), `${n0(g.organic.sessions)} زيارة`) : null,
        ai.total ? kpi('زيارات من أدوات الذكاء', n0(ai.total.sessions), delta(ai.total.sessions, ai.prev.sessions), ai.engines[0] ? `أكترها ${ai.engines[0].name}` : null) : null,
        kpi('شغل سيو مفتوح', n0(open.length), null, open.filter(w => w.priority === 'high').length ? `${open.filter(w => w.priority === 'high').length} مهم` : null)),
      r.byDate ? bars('النقرات من جوجل يوم بيوم', r.byDate.map(d => ({ k: d.date, v: d.clicks })), 'نقرة') : null,
      h('div', { class: 'card' }, h('h4', {}, '✅ ابدأ بدول'),
        o.error ? h('p', { class: 'err' }, '⚠️ ' + o.error) : o.noGsc ? h('p', { class: 'muted' }, 'محتاج ربط سيرش كونسول.') : acts.length ? h('ol', { class: 'seo-acts' }, acts.map(a => { const w = asWork(a.type, a.x); return h('li', {}, h('div', {}, h('b', {}, w.title), h('p', { class: 'muted small' }, w.detail)), toWork(ctx, w, ids)); })) : h('p', { class: 'muted' }, 'مفيش حاجة مستعجلة في الفترة دي 👌'),
        h('div', { class: 'row' }, jump('opps', '💡 كل الفرص'), jump('products', '🛍️ المنتجات'), jump('work', `🧹 الشغل (${open.length})`))),
      o.sitemaps ? h('div', { class: 'card' }, h('h4', {}, '🗺️ السايت ماب'), !o.sitemaps.length ? h('p', { class: 'muted' }, 'مفيش سايت ماب متبعت لجوجل.') : bad.length ? null : h('p', { class: 'pos' }, `✅ ${o.sitemaps.length} شغالين من غير أخطاء`),
        bad.map(s => h('p', { class: 'err' }, `⚠️ ${s.path}: ${s.errors} خطأ`))) : null,
    ];
  });
}

// ─────────── الأداء بالتفصيل ───────────
const DEVICES = { MOBILE: 'موبايل', DESKTOP: 'كمبيوتر', TABLET: 'تابلت' };
const perf = (title, rows, label, link) => table(title, [label, 'النقرات', 'الظهور', 'نسبة النقر', 'الترتيب'], rows.map(r => [link ? pageLink(r.key) : r.key, n0(r.clicks), n0(r.impressions), pct(r.ctr), pos(r.position)]));
function perfTab({ store, brand }) {
  return loader(async fresh => {
    const r = await call(store, brand.id, '', { fresh });
    if (!r.linked) return NOT_LINKED();
    const off = x => h('p', { class: 'muted' }, `${x} مش متربط. اربطه من الإدارة ← «🔎 سيرش كونسول وأناليتكس».`);
    return [h('h3', {}, '🔎 بحث جوجل (سيرش كونسول)'), r.gscError ? h('p', { class: 'err' }, '⚠️ ', r.gscError) : r.totals ? gscBlock(r) : off('سيرش كونسول'),
      h('h3', {}, '📊 الزيارات (أناليتكس)'), r.ga ? gaBlock(r.ga) : r.gaError ? h('p', { class: 'err' }, '⚠️ ', r.gaError) : off('أناليتكس')];
  });
}

const CH = { 'Organic Search': 'بحث جوجل (مجاني)', 'Paid Search': 'إعلانات البحث', 'Direct': 'مباشر', 'Organic Social': 'سوشيال (مجاني)', 'Paid Social': 'إعلانات السوشيال', 'AI Assistant': 'أدوات الذكاء الاصطناعي',
  'Referral': 'مواقع تانية', 'Email': 'إيميل', 'Unassigned': 'مش معروف', 'Cross-network': 'حملات متعددة', 'Organic Shopping': 'جوجل شوبينج', 'Paid Shopping': 'شوبينج مدفوع', 'Display': 'إعلانات عرض', 'Organic Video': 'فيديو', 'SMS': 'رسايل' };
function gaBlock(a) {
  const o = a.organic, po = a.prevOrganic;
  const tbl = (title, list, label, lbl) => table(title, [label, 'الزيارات', 'الزوار', 'أحداث مهمة', 'إيراد'], list.map(x => [lbl(x.key), n0(x.sessions), n0(x.totalUsers), n0(x.keyEvents), n0(x.purchaseRevenue)]));
  return [
    h('p', { class: 'muted small' }, `من ${a.from} لـ ${a.to} · المقارنة بالفترة اللي قبلها`),
    kpis(kpi('زيارات من بحث جوجل', n0(o.sessions), delta(o.sessions, po.sessions)), kpi('أحداث مهمة من البحث', n0(o.keyEvents), delta(o.keyEvents, po.keyEvents)),
      kpi('إيراد من البحث', n0(o.purchaseRevenue), delta(o.purchaseRevenue, po.purchaseRevenue)), kpi('كل الزيارات', n0(a.total.sessions), delta(a.total.sessions, a.prevTotal.sessions))),
    tbl('🚦 الزيارات حسب المصدر', a.channels, 'المصدر', k => CH[k] || k),
    tbl('📄 صفحات الدخول من بحث جوجل', a.pages, 'الصفحة', pageLink)];
}

function gscBlock(r) {
  const t = r.totals, p = r.prev;
  return [
    h('p', { class: 'muted small' }, `${r.site} · من ${r.from} لـ ${r.to} (جوجل بيتأخر يومين تلاتة) · المقارنة بالفترة اللي قبلها`),
    kpis(kpi('النقرات', n0(t.clicks), delta(t.clicks, p.clicks)), kpi('مرات الظهور', n0(t.impressions), delta(t.impressions, p.impressions)),
      kpi('نسبة النقر', pct(t.ctr), delta(t.ctr, p.ctr)), kpi('متوسط الترتيب', pos(t.position), delta(t.position, p.position, false))),
    r.byDate?.length ? null : empty('مفيش أرقام في الفترة دي.'),
    bars('النقرات', r.byDate.map(d => ({ k: d.date, v: d.clicks })), 'نقرة'), bars('مرات الظهور', r.byDate.map(d => ({ k: d.date, v: d.impressions })), 'ظهور'),
    perf('🔑 أهم كلمات البحث', r.queries, 'الكلمة'), perf('📄 أهم الصفحات', r.pages, 'الصفحة', true),
    perf('📱 الأجهزة', r.devices.map(x => ({ ...x, key: DEVICES[x.key] || x.key })), 'الجهاز'), perf('🌍 الدول', r.countries.map(x => ({ ...x, key: String(x.key).toUpperCase() })), 'الدولة')];
}
