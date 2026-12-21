// السيو: «الأداء» من سيرش كونسول (بحث جوجل) وأناليتكس GA4 (الزيارات)، «شغل السيو»، و«الربط».
// القراية من السيرفر (seoSearch) بحساب المنصة، والربط إعداد في البراند: modules.seo.gscSite و modules.seo.gaProperty.
import { h, empty } from '../../core/ui.js';
import { workTab } from './work.js';
import { connectTab } from './connect.js';

const ui = { days: 28, tab: 'gsc' };
const n0 = v => new Intl.NumberFormat('en-US').format(Math.round(+v || 0));
const pct = v => (v ?? 0).toFixed(1) + '%';

// التغيير عن الفترة اللي قبلها (في الترتيب: الرقم الأقل أحسن)
function delta(cur, prev, goodUp = true) {
  if (!prev) return null;
  const p = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  if (!p) return h('small', { class: 'muted' }, ' ثابت');
  return h('small', { class: (p > 0) === goodUp ? 'pos' : 'neg' }, ` ${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%`);
}

// أعمدة النقرات يوم بيوم + خط الظهور (كل واحد على مقياسه)
function trend(days) {
  if (days.length < 2) return null;
  const W = 640, H = 150, pad = 16, bw = (W - pad * 2) / days.length;
  const mc = Math.max(1, ...days.map(d => d.clicks)), mi = Math.max(1, ...days.map(d => d.impressions));
  const y = (v, m) => H - pad - (v / m) * (H - pad * 2);
  const pts = days.map((d, i) => `${pad + i * bw + bw / 2},${y(d.impressions, mi)}`).join(' ');
  const box = h('div', { class: 'card' });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="ads-trend" role="img" aria-label="النقرات والظهور يوم بيوم">
    ${days.map((d, i) => `<rect x="${pad + i * bw + bw * 0.15}" y="${y(d.clicks, mc)}" width="${bw * 0.7}" height="${Math.max(0, H - pad - y(d.clicks, mc))}" rx="2" fill="var(--accent,#c9a227)" opacity=".8"><title>${d.date}: ${d.clicks} نقرة</title></rect>`).join('')}
    <polyline points="${pts}" fill="none" stroke="var(--primary,#2b2f36)" stroke-width="2" opacity=".7"/>
    ${days.map((d, i) => `<circle cx="${pad + i * bw + bw / 2}" cy="${y(d.impressions, mi)}" r="2.5" fill="var(--primary,#2b2f36)"><title>${d.date}: ${d.impressions} ظهور</title></circle>`).join('')}
  </svg>`;
  box.append(h('p', { class: 'muted small' }, '▮ النقرات · ━ مرات الظهور'));
  return box;
}

function table(title, rows, label, link = false) {
  if (!rows?.length) return null;
  const cell = k => link && /^https?:\/\//.test(k)
    ? h('a', { href: k, target: '_blank', rel: 'noopener' }, decodeURI(k.replace(/^https?:\/\/[^/]+/, '')) || '/')
    : k;
  return h('div', { class: 'card' }, h('h4', {}, title), h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, label), h('th', {}, 'النقرات'), h('th', {}, 'الظهور'), h('th', {}, 'نسبة النقر'), h('th', {}, 'الترتيب'))),
    h('tbody', {}, rows.map(r => h('tr', {}, h('td', {}, cell(r.key)), h('td', {}, n0(r.clicks)), h('td', {}, n0(r.impressions)), h('td', {}, pct(r.ctr)), h('td', {}, r.position.toFixed(1))))))));
}

const DEVICES = { MOBILE: 'موبايل', DESKTOP: 'كمبيوتر', TABLET: 'تابلت' };

export async function render(ctx) {
  const tabs = h('div', { class: 'tabs' }), body = h('div', {});
  const draw = async () => {
    tabs.replaceChildren(...[['gsc', '📈 الأداء'], ['work', '🧹 شغل السيو'], ['connect', '🔌 الربط']].map(([k, l]) =>
      h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    body.replaceChildren(ui.tab === 'work' ? await workTab(ctx) : ui.tab === 'connect' ? await connectTab(ctx) : await gscTab(ctx));
  };
  await draw();
  return h('div', { class: 'seo' }, tabs, body);
}

async function gscTab({ store, brand }) {
  const wrap = h('div', {});
  const show = (...xs) => wrap.replaceChildren(...xs.flat(Infinity).filter(x => x != null && x !== false && x !== ''));
  const load = async (fresh = false) => {
    const bar = h('div', { class: 'chips' },
      [[7, '7 أيام'], [28, '28 يوم'], [90, '3 شهور']].map(([d, l]) => h('button', { class: d === ui.days ? 'on' : '', onclick: () => { ui.days = d; load(); } }, l)),
      h('button', { onclick: () => load(true), title: 'هات أحدث أرقام من جوجل' }, '🔄'));
    show(bar, h('p', { class: 'muted' }, 'بيحمّل من جوجل…'));
    let r;
    try { r = await store.call('seoSearch', { brandId: brand.id, days: ui.days, fresh }); }
    catch (e) { show(bar, h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    if (!r.linked) {
      show(empty('سيرش كونسول وأناليتكس مش متربطين بالبراند ده لسه.'), h('p', {}, 'الربط من تاب «🔌 الربط» فوق: بياخد دقيقتين ومحتاج إيميل المنصة بس.'));
      return;
    }
    const gscPart = r.gscError ? h('p', { class: 'err' }, '⚠️ ', r.gscError) : r.totals ? gscBlock(r) : null;
    show(bar, h('h3', {}, '🔎 بحث جوجل (سيرش كونسول)'), gscPart || h('p', { class: 'muted' }, 'سيرش كونسول مش متربط. اربطه من «🔌 الربط».'),
      h('h3', {}, '📊 الزيارات (أناليتكس)'), r.ga ? gaBlock(r.ga) : r.gaError ? h('p', { class: 'err' }, '⚠️ ', r.gaError) : h('p', { class: 'muted' }, 'أناليتكس مش متربط. اربطه من «🔌 الربط».'));
  };
  await load();
  return wrap;
}

const CH = { 'Organic Search': 'بحث جوجل (مجاني)', 'Paid Search': 'إعلانات البحث', 'Direct': 'مباشر', 'Organic Social': 'سوشيال (مجاني)', 'Paid Social': 'إعلانات السوشيال',
  'Referral': 'مواقع تانية', 'Email': 'إيميل', 'Unassigned': 'مش معروف', 'Cross-network': 'حملات متعددة', 'Organic Shopping': 'جوجل شوبينج', 'Paid Shopping': 'شوبينج مدفوع', 'Display': 'إعلانات عرض', 'Organic Video': 'فيديو', 'SMS': 'رسايل' };
const kpi = (label, v, d) => h('div', { class: 'kpi' }, h('b', {}, v, d), h('span', {}, label));
function gaBlock(a) {
  const o = a.organic, po = a.prevOrganic;
  const tbl = (title, list, label, lbl = k => k) => !list.length ? null : h('div', { class: 'card' }, h('h4', {}, title), h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, label), h('th', {}, 'الزيارات'), h('th', {}, 'الزوار'), h('th', {}, 'أحداث مهمة'), h('th', {}, 'إيراد'))),
    h('tbody', {}, list.map(x => h('tr', {}, h('td', {}, lbl(x.key)), h('td', {}, n0(x.sessions)), h('td', {}, n0(x.totalUsers)), h('td', {}, n0(x.keyEvents)), h('td', {}, n0(x.purchaseRevenue))))))));
  return [
    h('p', { class: 'muted small' }, `من ${a.from} لـ ${a.to} · المقارنة بالفترة اللي قبلها`),
    h('div', { class: 'kpis' },
      kpi('زيارات من بحث جوجل', n0(o.sessions), delta(o.sessions, po.sessions)),
      kpi('أحداث مهمة من البحث', n0(o.keyEvents), delta(o.keyEvents, po.keyEvents)),
      kpi('إيراد من البحث', n0(o.purchaseRevenue), delta(o.purchaseRevenue, po.purchaseRevenue)),
      kpi('كل الزيارات', n0(a.total.sessions), delta(a.total.sessions, a.prevTotal.sessions))),
    tbl('🚦 الزيارات حسب المصدر', a.channels, 'المصدر', k => CH[k] || k),
    tbl('📄 صفحات الدخول من بحث جوجل', a.pages, 'الصفحة', k => { try { return decodeURI(k) || '/'; } catch { return k || '/'; } }),
  ];
}

function gscBlock(r) {
    const t = r.totals, p = r.prev;
    const kpi = (label, v, d) => h('div', { class: 'kpi' }, h('b', {}, v, d), h('span', {}, label));
    return [
      h('p', { class: 'muted small' }, `${r.site} · من ${r.from} لـ ${r.to} (جوجل بيتأخر يومين تلاتة) · المقارنة بالفترة اللي قبلها`),
      h('div', { class: 'kpis' },
        kpi('النقرات', n0(t.clicks), delta(t.clicks, p.clicks)),
        kpi('مرات الظهور', n0(t.impressions), delta(t.impressions, p.impressions)),
        kpi('نسبة النقر', pct(t.ctr), delta(t.ctr, p.ctr)),
        kpi('متوسط الترتيب', t.position.toFixed(1), delta(t.position, p.position, false))),
      trend(r.byDate),
      table('🔑 أهم كلمات البحث', r.queries, 'الكلمة'),
      table('📄 أهم الصفحات', r.pages, 'الصفحة', true),
      table('📱 الأجهزة', r.devices.map(x => ({ ...x, key: DEVICES[x.key] || x.key })), 'الجهاز'),
      table('🌍 الدول', r.countries.map(x => ({ ...x, key: String(x.key).toUpperCase() })), 'الدولة')];
}
