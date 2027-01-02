// داشبورد الإعلانات من الربط المباشر (ميتا، سناب، تيك توك، جوجل) + مبيعات البراند الفعلية من المنصة.
// كل الأرقام من Firebase (adsDashboard على السيرفر)، مفيش شيت ولا سكريبت.
import { h, empty, money } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { studioCamps } from './studio-camps.js';
import { storeCard } from './store-card.js';
import { goalsCfg, settledTo, settledRoas, monthPlan, yearRows } from './goals-model.js';
import { byAdCampaign } from '../influencers/model.js';
import { brandSeasons, adSeasons, AD_PHASES, SEASON_KINDS } from '../../core/seasons.js';

const PLAT = { meta: '📘 ميتا', snap: '👻 سناب', tiktok: '🎬 تيك توك', google: '🔍 جوجل' };
const CH = { salla: '🟢 سلة', woocommerce: '🟣 ووكومرس', custom_site: '🌐 الموقع', amazon: '🟠 أمازون', noon: '🟡 نون', trendyol: '🔶 ترينديول', jahez: '🔴 جاهز', hungerstation: '🟨 هنقرستيشن', ninja: '🥷 نينجا', chefz: '👨‍🍳 ذا شيفز' };
const riyadh = (o = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() + o * 864e5));
const ymStart = d => d.slice(0, 8) + '01';
const prevMonth = d => { const x = new Date(Date.parse(ymStart(d)) - 864e5).toISOString().slice(0, 10); return [ymStart(x), x]; };
const PRESETS = {
  today: ['النهارده', () => [riyadh(), riyadh()]],
  yday: ['امبارح', () => [riyadh(-1), riyadh(-1)]],
  d7: ['آخر 7 أيام', () => [riyadh(-7), riyadh(-1)]],
  d30: ['آخر 30 يوم', () => [riyadh(-30), riyadh(-1)]],
  month: ['الشهر ده', () => [ymStart(riyadh()), riyadh()]],
  last: ['الشهر اللي فات', () => prevMonth(riyadh())],
};
const ui = { preset: 'd7', from: null, to: null };
const dayLabel = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d));
const fx = v => (v == null ? '—' : v + '×');
const n0 = v => new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 1 }).format(v || 0);

// التغيير عن الفترة اللي قبلها: سهم ونسبة (أخضر لو في الاتجاه الكويس)
function delta(cur, prev, goodUp = true) {
  if (cur == null || prev == null || !prev) return null;
  const p = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  if (!p) return h('small', { class: 'muted' }, ' ثابت');
  const good = p > 0 === goodUp;
  return h('small', { class: good ? 'pos' : 'neg' }, ` ${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%`);
}

// أعمدة صرف بسيطة + خط مبيعات لكل يوم (SVG من غير مكتبات)
function trend(days, cur, notes = {}) {
  if (days.length < 2) return null;
  const W = 640, H = 160, pad = 18, bw = (W - pad * 2) / days.length;
  const max = Math.max(1, ...days.map(d => Math.max(d.spend, d.revenue)));
  const y = v => H - pad - (v / max) * (H - pad * 2);
  const pts = days.map((d, i) => `${pad + i * bw + bw / 2},${y(d.revenue)}`).join(' ');
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="ads-trend" role="img" aria-label="الصرف والمبيعات يوم بيوم">
    ${days.map((d, i) => `<rect x="${pad + i * bw + bw * 0.15}" y="${y(d.spend)}" width="${bw * 0.7}" height="${Math.max(0, H - pad - y(d.spend))}" rx="2" fill="var(--accent,#c9a227)" opacity=".75"><title>${d.date}: صرف ${Math.round(d.spend)}</title></rect>`).join('')}
    <polyline points="${pts}" fill="none" stroke="var(--primary,#2b2f36)" stroke-width="2"/>
    ${days.map((d, i) => `<circle cx="${pad + i * bw + bw / 2}" cy="${y(d.revenue)}" r="2.5" fill="var(--primary,#2b2f36)"><title>${d.date}: مبيعات ${Math.round(d.revenue)}</title></circle>`).join('')}
  </svg>`;
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const marks = days.map((d, i) => notes[d.date] ? `<text x="${pad + i * bw + bw / 2}" y="${pad - 4}" text-anchor="middle" font-size="11" fill="#b26a00">◆<title>${esc(d.date + ': ' + notes[d.date])}</title></text>` : '').join('');
  const box = h('div', { class: 'card' });
  box.innerHTML = svg.replace('</svg>', marks + '</svg>');
  box.append(h('p', { class: 'muted small' }, '▮ الصرف · ━ مبيعات المتجر (', cur, ')'));
  return box;
}

export async function nativeDashboard(ctx, legacy) {
  const { store, brand, member } = ctx, studio = studioCamps(ctx); // الكامبينز من الاستوديو: قراية واحدة، والأرقام بتتغير مع الفترة
  if (!ui.from) [ui.from, ui.to] = PRESETS[ui.preset][1]();
  const wrap = h('div', { class: 'ads-native' });
  const show = (...xs) => wrap.replaceChildren(...xs.flat(Infinity).filter(x => x != null && x !== false && x !== ''));
  const load = async () => {
    const bar = h('div', { class: 'chips' },
      Object.entries(PRESETS).map(([k, [l, f]]) => h('button', { class: k === ui.preset ? 'on' : '', onclick: () => { ui.preset = k; [ui.from, ui.to] = f(); load(); } }, l)),
      h('input', { type: 'date', value: ui.from, max: riyadh(), onchange: e => { ui.preset = null; ui.from = e.target.value; if (ui.from > ui.to) ui.to = ui.from; load(); } }),
      h('span', {}, '←'),
      h('input', { type: 'date', value: ui.to, max: riyadh(), onchange: e => { ui.preset = null; ui.to = e.target.value; if (ui.to < ui.from) ui.from = ui.to; load(); } }));
    show(bar, h('p', { class: 'muted' }, 'بيحمّل…'));
    let r;
    try { r = await store.call('adsDashboard', { brandId: brand.id, from: ui.from, to: ui.to }); }
    catch (e) { show(bar, h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    const m = v => money(v, r.currency), t = r.totals, p = r.prev;
    const shop = storeCard(r, { m, delta, admin: !!member?.isAdmin, spanDays: Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1 });
    if (!r.accounts.length) {
      show(bar, shop, studio.card([], m), empty('مفيش حساب إعلاني متربط بالبراند ده. اربطه من إدارة البراند ← الإعلانات.'), legacy || '');
      return;
    }
    const kpi = (label, v, d) => h('div', { class: 'kpi' }, h('b', {}, v, d), h('span', {}, label));
    const kpis = h('div', { class: 'kpis ads-kpis' },
      kpi('الصرف', m(t.spend), delta(t.spend, p.spend, false)),
      kpi('مبيعات المتجر' + (t.csRevenue ? ' (من غير خدمة العملاء)' : ''), m(t.revenue), delta(t.revenue, p.revenue)),
      kpi('العائد الحقيقي (المبيعات ÷ الصرف)', fx(t.roas), delta(t.roas, p.roas)),
      kpi('الطلبات', n0(t.orders), delta(t.orders, p.orders)),
      kpi('تكلفة الطلب', t.costPerOrder == null ? '—' : m(t.costPerOrder), delta(t.costPerOrder, p.costPerOrder, false)),
      kpi('عائد المنصات (اللي بتقوله)', fx(t.platformRoas), delta(t.platformRoas, p.platformRoas)));
    // مبيعات خدمة العملاء/السيلز مش من الإعلانات، فبتتخصم والرقم قبل الخصم ظاهر هنا
    const csNote = t.csOrders ? h('p', { class: 'muted small ads-cs' }, '📞 اتخصم من المبيعات ', h('b', {}, `${m(t.csRevenue)} (${n0(t.csOrders)} طلب)`),
      ' جايين من خدمة العملاء والسيلز (العميل اشترى بعد تواصل الموظف أو بكوبونه). المبيعات قبل الخصم ', h('b', {}, m(t.revenue + t.csRevenue)),
      ` (${n0(t.orders + t.csOrders)} طلب)، والعائد قبل الخصم ${fx(t.spend ? Math.round((t.revenue + t.csRevenue) / t.spend * 100) / 100 : null)}.`) : null;
    const plats = h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['المنصة', 'الصرف', 'نصيبها', 'مشتريات (المنصة)', 'تكلفة الشراء', 'قيمة (المنصة)', 'عائد المنصة'].map(x => h('th', {}, x)))),
      h('tbody', {}, r.platforms.map(x => h('tr', {}, h('td', {}, PLAT[x.platform] || x.platform), h('td', {}, m(x.spend)),
        h('td', {}, t.spend ? Math.round((x.spend / t.spend) * 100) + '%' : '—'), h('td', {}, n0(x.purchases)),
        h('td', {}, x.cpa == null ? '—' : m(x.cpa)), h('td', {}, m(x.value)), h('td', {}, fx(x.roas)))))));
    // قاعدة الثبات: آخر N يوم (الافتراضي 2) لسه مبيعاتهم وصرفهم بيتعدّلوا، فالعائد «الثابت» من غيرهم
    const cfg = goalsCfg(brand.modules?.ads, riyadh().slice(0, 7)), cut = settledTo(riyadh(), cfg.settle);
    const st = settledRoas(r.byDay, r.salesByDay, r.from, r.to, cut);
    const settle = st.unsettled && cfg.settle ? h('div', { class: 'acc-warn' }, h('p', {},
      `⏳ آخر ${st.unsettled} يوم في الفترة لسه مش نهائي (المبيعات والصرف بيثبتوا بعد ${cfg.settle} يوم). `,
      st.days ? h('b', {}, `العائد على الأيام الثابتة (${st.days} يوم): ${fx(st.roas)}`) : 'مفيش أيام ثابتة في الفترة دي لسه.')) : null;
    const goals = h('div', {});
    goalsCard(goals, store, brand, cfg, m);
    const notesList = r.notes && Object.keys(r.notes).length ? h('details', { class: 'card' }, h('summary', {}, `📝 ملاحظات الأيام (${Object.keys(r.notes).length})`),
      h('ul', { class: 'small' }, Object.entries(r.notes).sort((a, b) => a[0] < b[0] ? 1 : -1).map(([d, t]) => h('li', {}, h('b', {}, dayLabel(d)), ' — ', t)))) : null;
    const year = h('details', { class: 'card', ontoggle: e => { if (e.target.open && !e.target.dataset.done) { e.target.dataset.done = 1; yearSummary(e.target, store, brand, m); } } },
      h('summary', {}, `📅 ملخص السنة ${riyadh().slice(0, 4)}`), h('p', { class: 'muted small' }, 'بيحمّل لما تفتحه…'));
    const dates = [];
    for (let d = r.from; d <= r.to; d = new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10)) dates.push(d);
    const days = dates.map(d => ({ date: d, spend: r.byDay[d]?.spend || 0, revenue: r.salesByDay[d]?.revenue || 0, orders: r.salesByDay[d]?.orders || 0, purchases: r.byDay[d]?.purchases || 0, plat: r.byDay[d]?.plat || {} }));
    const used = r.platforms.map(x => x.platform);
    const daily = dates.length > 1 ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['اليوم', 'الصرف', ...used.map(p => PLAT[p] || p), 'الطلبات', 'المبيعات', 'العائد'].map(x => h('th', {}, x)))),
      h('tbody', {}, [...days].reverse().map(d => h('tr', { class: d.date > cut ? 'muted' : null, title: r.notes?.[d.date] || '' }, h('td', {}, dayLabel(d.date), d.date > cut ? h('small', {}, ' · لسه مش نهائي') : null, r.notes?.[d.date] ? h('span', { style: 'color:#b26a00' }, ' ◆') : null), h('td', {}, m(d.spend)),
        ...used.map(p => h('td', {}, d.plat[p] ? m(d.plat[p].spend) : '—')), h('td', {}, d.orders), h('td', {}, m(d.revenue)),
        h('td', {}, d.spend ? fx(Math.round((d.revenue / d.spend) * 100) / 100) : '—')))))) : null;
    const camps = r.campaigns.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['الحملة', 'المنصة', 'الصرف', 'مشتريات (المنصة)', 'تكلفة الشراء', 'عائد المنصة', 'طلبات المتجر', 'مبيعات المتجر', 'العائد الحقيقي'].map(x => h('th', {}, x)))),
      h('tbody', {}, r.campaigns.slice(0, 30).map(c => h('tr', {}, h('td', { title: c.account }, c.name || c.campaignId), h('td', {}, PLAT[c.platform] || c.platform),
        h('td', {}, m(c.spend)), h('td', {}, n0(c.purchases)), h('td', {}, c.cpa == null ? '—' : m(c.cpa)), h('td', {}, fx(c.roas)),
        h('td', {}, c.orders ? n0(c.orders) : '—'), h('td', {}, c.revenue ? m(c.revenue) : '—'), h('td', { class: c.realRoas == null ? '' : c.realRoas >= 1 ? 'pos' : 'neg' }, c.orders ? fx(c.realRoas) : '—')))))) : null;
    // البلوجرز المربوطين بحملات: تكلفتهم ومبيعات أكوادهم جنب صرف الحملة (بيتحمّل لوحده ولو القسم مش متاح بيتخطى)
    const infl = h('div', {});
    inflCard(infl, store, brand, r.campaigns, m);
    const chans = r.channels.length > 1 ? h('p', { class: 'muted small' }, 'المبيعات حسب المنصة: ', r.channels.map(c => `${CH[c.channel] || c.channel} ${m(c.revenue)} (${c.orders})`).join(' · ')) : null;
    const SRCN = { google: '🔍 جوجل', snap: '👻 سناب', tiktok: '🎬 تيك توك', meta: '📘 ميتا', direct: '↪️ مباشر', ai: '🤖 ذكاء اصطناعي', other: 'تاني' };
    const at = r.attribution;
    const srcs = at?.sources?.length ? h('p', { class: 'muted small' }, 'المبيعات حسب المصدر (من بيانات الطلب في المتجر): ', at.sources.map(x => `${SRCN[x.source] || x.source} ${m(x.revenue)} (${x.orders})`).join(' · '),
      at.tagged ? ` — ${at.matched} من ${at.tagged} طلب عليهم اسم حملة اتربطوا بحملة.` : '', at.from && at.from > r.from ? ` (الطلبات من ${at.from}، أول يوم فيه داتا صرف متسحبة)` : '') : null;
    // اسم الحملة في رابط الإعلان (UTM) ساعات بيختلف عن اسمها في المنصة: اربطهم مرة واحدة وتتحسب على طول
    const unm = at?.unmatched?.length && r.campaigns.length ? h('details', { class: 'utm-map' },
      h('summary', {}, `🔗 أسامي حملات في طلبات المتجر مش مربوطة (${at.unmatched.length}) — اربطها بالحملة عشان عائدها يتحسب`),
      h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['الاسم في الطلب (UTM)', 'المصدر', 'طلبات', 'مبيعات', 'الحملة'].map(x => h('th', {}, x)))),
        h('tbody', {}, at.unmatched.map(u => h('tr', {}, h('td', { dir: 'ltr' }, u.utm), h('td', {}, SRCN[u.source] || u.source), h('td', {}, u.orders), h('td', {}, m(u.revenue)),
          h('td', {}, h('select', { onchange: async e => {
            e.target.disabled = true;
            try { await store.call('adsUtmMap', { brandId: brand.id, utm: u.utm, campaignId: e.target.value }); await load(); }
            catch (err) { uiError(err.message); e.target.disabled = false; }
          } }, h('option', { value: '' }, 'اختار الحملة…'),
            r.campaigns.map(c => h('option', { value: c.campaignId }, `${PLAT[c.platform] || c.platform} · ${c.name || c.campaignId}`)))))))))) : null;
    const notes = [
      r.picked ? 'الصرف من الحملات المتختارة في الحسابات ← «حملات الإعلانات».' : 'الصرف من كل الحسابات الإعلانية المتربطة بالبراند (تقدر تختار حملات بعينها من الحسابات ← «حملات الإعلانات»).',
      r.lastSync ? 'آخر سحب ' + new Date(r.lastSync).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) + ' (كل 3 ساعات).' : null,
      'المقارنة بالفترة اللي قبلها بنفس الطول.'].filter(Boolean);
    show(bar,
      r.errors.length ? h('div', { class: 'acc-warn' }, r.errors.map(e => h('p', {}, '⚠️ ', e))) : null,
      r.currencies.length ? h('p', { class: 'err small' }, `⚠️ فيه حساب بعملة ${r.currencies.join('، ')} واتحسب من غير تحويل.`) : null,
      settle, kpis, csNote, goals, studio.card(r.campaigns, m), seasonsCard(brand, load), trend(days, r.currency, r.notes || {}), shop, h('h4', {}, 'المنصات'), plats, chans, srcs, unm,
      notesList,
      daily ? [h('h4', {}, 'يوم بيوم'), daily] : null,
      year,
      camps ? [h('h4', {}, 'الحملات'), camps] : null,
      infl,
      r.edits?.length ? [h('h4', {}, '✏️ تعديلات يدوية فوق الربط'), h('ul', { class: 'small' }, r.edits.map(e =>
        h('li', {}, `${e.date} · ${PLAT[e.platform] || e.platform}: ${m(e.spend)} بدل ${m(e.api)} من الربط`, e.by ? ` — ${e.by}` : '')))] : null,
      h('p', { class: 'muted small' }, notes.join(' ')),
      h('p', { class: 'muted small' }, 'العائد الحقيقي = كل مبيعات المتجر المدفوعة (من غير الملغية) ÷ صرف الإعلانات. عائد المنصة = اللي كل منصة بتقول إنه جه منها، وغالبًا بيتعدّ مرتين بين المنصات.'),
      legacy || '');
  };
  await load();
  return wrap;
}

async function inflCard(box, store, brand, campaigns, m) {
  let rows;
  try {
    const [collabs, st] = await Promise.all([store.mdocs(brand.id, 'influencers', 'collabs'), store.mdocs(brand.id, 'influencers', 'stats').catch(() => [])]);
    rows = byAdCampaign(collabs, st.find(x => x.id === 'coupons') || {});
  } catch { return; }
  if (!rows.length) return;
  const spend = Object.fromEntries(campaigns.map(c => [String(c.campaignId), c]));
  box.replaceChildren(h('h4', {}, '🤝 بلوجرز مربوطين بحملات'), h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الحملة', 'البلوجرز', 'تكلفة البلوجرز', 'صرف الإعلان (الفترة)', 'الإجمالي', 'مبيعات الأكواد', 'محتوى ينفع إعلان'].map(x => h('th', {}, x)))),
    h('tbody', {}, rows.map(g => { const ad = spend[g.id]?.spend || 0; return h('tr', {}, h('td', {}, PLAT[g.platform] ? PLAT[g.platform] + ' · ' : '', spend[g.id]?.name || g.name),
      h('td', { title: g.people.join('، ') }, `${g.count} (${g.people.slice(0, 3).join('، ')}${g.people.length > 3 ? '…' : ''})`), h('td', {}, m(g.cost)), h('td', {}, ad ? m(ad) : '—'), h('td', {}, m(g.cost + ad)),
      h('td', {}, g.revenue ? `${m(g.revenue)} (${g.orders})` : '—'), h('td', {}, g.usable || '—')); })))),
    h('p', { class: 'muted small' }, 'تكلفة البلوجرز ومبيعات أكوادهم للتعاون كله (مش للفترة المختارة). الربط من قسم البلوجرز ← التعاون ← «حملة الإعلانات».'));
}

// كارت المواسم: مواسم سوق البراند بمراحل الإعلان (تجهيز ← تسخين ← قمة ← آخر فرصة ← مراجعة)، والضغط على موسم بدأ بيعرض أرقام فترته
function seasonsCard(brand, load) {
  const today = riyadh(), list = adSeasons(brandSeasons(brand), today);
  if (!list.length) return null;
  const dm = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d));
  const when = s => s.phase === 'review' ? `خلص ${dm(s.e)}` : s.daysTo > 0 ? `بعد ${s.daysTo} يوم (${dm(s.s)})` : s.len > 1 ? `شغال، فاضل ${s.daysLeft + 1} يوم` : 'النهارده';
  const live = list.filter(s => s.phase !== 'soon'), soon = list.filter(s => s.phase === 'soon');
  const row = s => h('div', { class: 'ads-season ' + s.phase },
    h('div', {}, h('b', {}, (SEASON_KINDS[s.k] || SEASON_KINDS.custom)[0], ' ', s.n), ' ', h('span', { class: 'chip' }, AD_PHASES[s.phase].join(' ')), h('small', { class: 'muted' }, ' · ', when(s), s.ap ? ' · التاريخ تقريبي' : '')),
    h('small', { class: 'muted' }, s.tip),
    s.daysTo <= 0 ? h('button', { class: 'small', onclick: () => { ui.preset = null; ui.from = s.s; ui.to = s.e > today ? today : s.e; load(); } }, '📊 أرقام فترة الموسم') : null);
  return h('details', { class: 'card ads-seasons', open: live.length ? '' : null },
    h('summary', {}, `🗓 المواسم (${live.length} دلوقتي`, soon.length ? ` · ${soon.length} جاي` : '', ')'),
    live.map(row), soon.length ? h('p', { class: 'muted small' }, 'جاي: ', soon.map(s => `${s.n} (التجهيز يبدأ ${dm(s.prepFrom)})`).join(' · ')) : null,
    h('p', { class: 'muted small' }, 'نفس تقويم خطة المحتوى، حسب سوق البراند. الإعلان بيبدأ قبل الموسم بمدة التجهيز.'));
}

// كارت تارجت الشهر والميزانية: بيقرا الشهر الحالي لوحده (مهما كانت الفترة المختارة)
async function goalsCard(box, store, brand, cfg, m) {
  if (!cfg.target && !cfg.troas && !cfg.scen.length) {
    box.replaceChildren(h('p', { class: 'muted small' }, '🎯 تارجت الشهر والميزانية: حددهم من إدارة البراند ← خصائص البراند ← الإعلانات (تارجت المبيعات، تارجت العائد، والميزانية بالسيناريوهات).'));
    return;
  }
  const today = riyadh(), first = today.slice(0, 8) + '01';
  let r;
  try { r = await store.call('adsDashboard', { brandId: brand.id, from: first, to: today }); }
  catch (e) { box.replaceChildren(h('p', { class: 'err small' }, '⚠️ تارجت الشهر: ' + e.message)); return; }
  const p = monthPlan(r, cfg, today);
  const bar = (pct, cls) => h('div', { class: 'goal-bar' }, h('i', { class: cls, style: `width:${Math.max(0, Math.min(100, pct))}%` }));
  const ST = { done: ['✅ اتحقق', 'pos'], on: ['🟢 ماشي على الهدف', 'pos'], behind: ['🔴 متأخر', 'neg'] };
  const cards = [];
  if (p.target) cards.push(h('div', { class: 'kpi goal' },
    h('span', {}, '🎯 مبيعات الشهر'), h('b', {}, m(p.target.sales), h('small', { class: 'muted' }, ` من ${m(p.target.goal)} (${p.target.pct}%)`)),
    bar(p.target.pct, ST[p.target.status][1]), h('small', { class: ST[p.target.status][1] }, ST[p.target.status][0]),
    h('small', { class: 'muted' }, ` · المفروض لحد النهارده ${m(p.target.expected)}`, p.target.status !== 'done' ? ` · محتاج ${m(p.target.need)} في اليوم` : '')));
  if (p.roas) cards.push(h('div', { class: 'kpi goal' },
    h('span', {}, '📈 العائد الثابت للشهر'), h('b', {}, fx(p.roas.value), h('small', { class: 'muted' }, ` من ${fx(p.roas.goal)}`)),
    p.roas.value != null ? bar((p.roas.value / p.roas.goal) * 100, p.roas.status === 'on' ? 'pos' : 'neg') : null,
    h('small', { class: 'muted' }, `محسوب لحد ${p.cut} (الأحدث لسه مش نهائي)`)));
  if (p.budget) {
    const b = p.budget;
    cards.push(h('div', { class: 'kpi goal' },
      h('span', {}, `💰 ميزانية الشهر — «${b.name}» (من عائد ${fx(b.roas)})`),
      h('b', {}, m(b.spent), h('small', { class: 'muted' }, ` من ${m(b.budget)}`)), bar((b.spent / b.budget) * 100, b.over ? 'neg' : 'pos'),
      h('small', { class: b.over ? 'neg' : 'muted' }, b.over ? `⚠️ عدّت الميزانية بـ ${m(-b.left)}` : `المتبقي ${m(b.left)} · المسموح في اليوم ${m(b.perDay)} · صرف النهارده ${m(b.today)}`),
      p.scen.length > 1 ? h('small', { class: 'muted' }, ' · السيناريوهات: ', p.scen.map(s => `${s.name} ${fx(s.roas)} = ${m(s.budget)}`).join(' · ')) : null));
  }
  const W = 640, H = 120, pad = 14;
  const chart = p.budget ? (() => {
    const pts = p.budget.plan, max = Math.max(p.budget.budget, ...pts.map(x => x.cum || 0)), bw = (W - pad * 2) / pts.length;
    const y = v => H - pad - (v / max) * (H - pad * 2);
    const line = (k, col, dash) => `<polyline points="${pts.filter(x => x[k] != null).map((x, i) => `${pad + i * bw + bw / 2},${y(x[k])}`).join(' ')}" fill="none" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="4 4"' : ''}/>`;
    const c = h('div', {}); c.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="ads-trend" role="img" aria-label="الصرف التراكمي مقابل الخطة">${line('plan', '#999', true)}${line('cum', 'var(--accent,#c9a227)')}</svg>`;
    c.append(h('p', { class: 'muted small' }, '━ الصرف التراكمي · ┅ الخطة (الميزانية موزّعة على أيام الشهر)'));
    return c;
  })() : null;
  box.replaceChildren(h('div', { class: 'card' }, h('h4', {}, `🎯 الشهر ده (${p.day} من ${p.dim} يوم)`), h('div', { class: 'kpis ads-kpis' }, cards), chart));
}

// ملخص السنة: كل شهر صرفه ومبيعاته وعائده (طلبين لأن أقصى فترة 6 شهور)
async function yearSummary(box, store, brand, m) {
  const today = riyadh(), y = today.slice(0, 4);
  const ranges = [[`${y}-01-01`, `${y}-06-30`], [`${y}-07-01`, `${y}-12-31`]].map(([a, b]) => [a, b > today ? today : b]).filter(([a, b]) => a <= b);
  let parts;
  try { parts = await Promise.all(ranges.map(([from, to]) => store.call('adsDashboard', { brandId: brand.id, from, to }))); }
  catch (e) { box.replaceChildren(box.firstChild, h('p', { class: 'err small' }, '⚠️ ' + e.message)); return; }
  const rows = yearRows(parts);
  const tot = rows.reduce((t, x) => ({ spend: t.spend + x.spend, revenue: t.revenue + x.revenue, orders: t.orders + x.orders }), { spend: 0, revenue: 0, orders: 0 });
  const mn = k => new Intl.DateTimeFormat('ar-EG', { month: 'long', timeZone: 'UTC' }).format(new Date(k + '-01'));
  box.replaceChildren(box.firstChild, h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الشهر', 'الصرف', 'الطلبات', 'المبيعات', 'العائد'].map(x => h('th', {}, x)))),
    h('tbody', {}, rows.map(x => h('tr', {}, h('td', {}, mn(x.month)), h('td', {}, m(x.spend)), h('td', {}, n0(x.orders)), h('td', {}, m(x.revenue)), h('td', {}, fx(x.roas)))),
      h('tr', {}, h('th', {}, 'الإجمالي'), h('th', {}, m(tot.spend)), h('th', {}, n0(tot.orders)), h('th', {}, m(tot.revenue)), h('th', {}, fx(tot.spend ? Math.round((tot.revenue / tot.spend) * 100) / 100 : null)))))),
    h('p', { class: 'muted small' }, 'الصرف من الربط المباشر والتسجيل اليدوي في المنصة بس (الشهور اللي قبل الربط ممكن تبان ناقصة).'));
}
