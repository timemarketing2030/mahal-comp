// داشبورد الإعلانات من الربط المباشر (ميتا، سناب، تيك توك، جوجل) + مبيعات البراند الفعلية من المنصة.
// كل الأرقام من Firebase (adsDashboard على السيرفر)، مفيش شيت ولا سكريبت.
import { h, empty, money } from '../../core/ui.js';

const PLAT = { meta: '📘 ميتا', snap: '👻 سناب', tiktok: '🎬 تيك توك', google: '🔍 جوجل' };
const CH = { salla: '🟢 سلة', woocommerce: '🟣 ووكومرس', amazon: '🟠 أمازون', noon: '🟡 نون', trendyol: '🔶 ترينديول' };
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
function trend(days, cur) {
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
  const box = h('div', { class: 'card' });
  box.innerHTML = svg;
  box.append(h('p', { class: 'muted small' }, '▮ الصرف · ━ مبيعات المتجر (', cur, ')'));
  return box;
}

export async function nativeDashboard({ store, brand }, legacy) {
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
    if (!r.accounts.length) {
      show(bar, empty('مفيش حساب إعلاني متربط بالبراند ده. من الإدارة ← «ربط الإعلانات» اربط المنصة وحدد البراند لكل حساب.'), legacy || '');
      return;
    }
    const kpi = (label, v, d) => h('div', { class: 'kpi' }, h('b', {}, v, d), h('span', {}, label));
    const kpis = h('div', { class: 'kpis ads-kpis' },
      kpi('الصرف', m(t.spend), delta(t.spend, p.spend, false)),
      kpi('مبيعات المتجر', m(t.revenue), delta(t.revenue, p.revenue)),
      kpi('العائد الحقيقي (المبيعات ÷ الصرف)', fx(t.roas), delta(t.roas, p.roas)),
      kpi('الطلبات', n0(t.orders), delta(t.orders, p.orders)),
      kpi('تكلفة الطلب', t.costPerOrder == null ? '—' : m(t.costPerOrder), delta(t.costPerOrder, p.costPerOrder, false)),
      kpi('عائد المنصات (اللي بتقوله)', fx(t.platformRoas), delta(t.platformRoas, p.platformRoas)));
    const plats = h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['المنصة', 'الصرف', 'نصيبها', 'مشتريات (المنصة)', 'تكلفة الشراء', 'قيمة (المنصة)', 'عائد المنصة'].map(x => h('th', {}, x)))),
      h('tbody', {}, r.platforms.map(x => h('tr', {}, h('td', {}, PLAT[x.platform] || x.platform), h('td', {}, m(x.spend)),
        h('td', {}, t.spend ? Math.round((x.spend / t.spend) * 100) + '%' : '—'), h('td', {}, n0(x.purchases)),
        h('td', {}, x.cpa == null ? '—' : m(x.cpa)), h('td', {}, m(x.value)), h('td', {}, fx(x.roas)))))));
    const dates = [];
    for (let d = r.from; d <= r.to; d = new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10)) dates.push(d);
    const days = dates.map(d => ({ date: d, spend: r.byDay[d]?.spend || 0, revenue: r.salesByDay[d]?.revenue || 0, orders: r.salesByDay[d]?.orders || 0, purchases: r.byDay[d]?.purchases || 0, plat: r.byDay[d]?.plat || {} }));
    const used = r.platforms.map(x => x.platform);
    const daily = dates.length > 1 ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['اليوم', 'الصرف', ...used.map(p => PLAT[p] || p), 'الطلبات', 'المبيعات', 'العائد'].map(x => h('th', {}, x)))),
      h('tbody', {}, [...days].reverse().map(d => h('tr', {}, h('td', {}, dayLabel(d.date)), h('td', {}, m(d.spend)),
        ...used.map(p => h('td', {}, d.plat[p] ? m(d.plat[p].spend) : '—')), h('td', {}, d.orders), h('td', {}, m(d.revenue)),
        h('td', {}, d.spend ? fx(Math.round((d.revenue / d.spend) * 100) / 100) : '—')))))) : null;
    const camps = r.campaigns.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['الحملة', 'المنصة', 'الصرف', 'مشتريات (المنصة)', 'تكلفة الشراء', 'عائد المنصة', 'طلبات المتجر', 'مبيعات المتجر', 'العائد الحقيقي'].map(x => h('th', {}, x)))),
      h('tbody', {}, r.campaigns.slice(0, 30).map(c => h('tr', {}, h('td', { title: c.account }, c.name || c.campaignId), h('td', {}, PLAT[c.platform] || c.platform),
        h('td', {}, m(c.spend)), h('td', {}, n0(c.purchases)), h('td', {}, c.cpa == null ? '—' : m(c.cpa)), h('td', {}, fx(c.roas)),
        h('td', {}, c.orders ? n0(c.orders) : '—'), h('td', {}, c.revenue ? m(c.revenue) : '—'), h('td', { class: c.realRoas == null ? '' : c.realRoas >= 1 ? 'pos' : 'neg' }, c.orders ? fx(c.realRoas) : '—')))))) : null;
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
            catch (err) { alert(err.message); e.target.disabled = false; }
          } }, h('option', { value: '' }, 'اختار الحملة…'),
            r.campaigns.map(c => h('option', { value: c.campaignId }, `${PLAT[c.platform] || c.platform} · ${c.name || c.campaignId}`)))))))))) : null;
    const notes = [
      r.picked ? 'الصرف من الحملات المتختارة في الحسابات ← «حملات الإعلانات».' : 'الصرف من كل الحسابات الإعلانية المتربطة بالبراند (تقدر تختار حملات بعينها من الحسابات ← «حملات الإعلانات»).',
      r.lastSync ? 'آخر سحب ' + new Date(r.lastSync).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) + ' (كل 3 ساعات).' : null,
      'المقارنة بالفترة اللي قبلها بنفس الطول.'].filter(Boolean);
    show(bar,
      r.errors.length ? h('div', { class: 'acc-warn' }, r.errors.map(e => h('p', {}, '⚠️ ', e))) : null,
      r.currencies.length ? h('p', { class: 'err small' }, `⚠️ فيه حساب بعملة ${r.currencies.join('، ')} واتحسب من غير تحويل.`) : null,
      kpis, trend(days, r.currency), h('h4', {}, 'المنصات'), plats, chans, srcs, unm,
      daily ? [h('h4', {}, 'يوم بيوم'), daily] : null,
      camps ? [h('h4', {}, 'الحملات'), camps] : null,
      r.edits?.length ? [h('h4', {}, '✏️ تعديلات يدوية فوق الربط'), h('ul', { class: 'small' }, r.edits.map(e =>
        h('li', {}, `${e.date} · ${PLAT[e.platform] || e.platform}: ${m(e.spend)} بدل ${m(e.api)} من الربط`, e.by ? ` — ${e.by}` : '')))] : null,
      h('p', { class: 'muted small' }, notes.join(' ')),
      h('p', { class: 'muted small' }, 'العائد الحقيقي = كل مبيعات المتجر المدفوعة (من غير الملغية) ÷ صرف الإعلانات. عائد المنصة = اللي كل منصة بتقول إنه جه منها، وغالبًا بيتعدّ مرتين بين المنصات.'),
      legacy || '');
  };
  await load();
  return wrap;
}
