// نسخة تلقائية من functions/src/ads-dash.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// داشبورد الإعلانات جوه المنصة: الصرف والنتايج من حسابات الإعلانات المسحوبة بالـ API (adAccounts/*/days)
// + مبيعات البراند الفعلية من الطلب الموحّد، فالعائد الحقيقي = مبيعات المتجر ÷ الصرف.
import { campaignCounts, convert, isMirror } from './accounting.js';

const riyadhDay = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(iso));
const r2 = v => Math.round((+v || 0) * 100) / 100;
const NOT_SOLD = new Set(['pending_payment', 'cancelled', 'failed']);

// sources: [{platform, accountId, include?, exclude?, match?}] ، days: {'<p>_<acct>': {date: {campaigns, currency}}}
export function adsAggregate({ sources = [], days = {}, accounts = {}, currency = 'SAR', from, to }) {
  const byDay = {}, byPlat = {}, byCamp = {}, warn = new Set();
  for (const src of sources) {
    const key = `${src.platform}_${src.accountId}`;
    for (const [date, d] of Object.entries(days[key] || {})) {
      if (date < from || date > to) continue;
      const cur = d.currency || accounts[key]?.currency || currency;
      for (const c of d.campaigns || []) {
        if (!campaignCounts(c, src)) continue;
        const cc = c.currency || cur;
        if (cc !== currency && convert(1, cc, currency) === 1) warn.add(cc);
        const spend = convert(c.spend, cc, currency), value = convert(c.value, cc, currency), purchases = +c.purchases || 0;
        const D = (byDay[date] ||= { spend: 0, purchases: 0, value: 0, plat: {} });
        D.spend += spend; D.purchases += purchases; D.value += value;
        const DP = (D.plat[src.platform] ||= { spend: 0, purchases: 0, value: 0 }); DP.spend += spend; DP.purchases += purchases; DP.value += value;
        const P = (byPlat[src.platform] ||= { platform: src.platform, spend: 0, purchases: 0, value: 0 }); P.spend += spend; P.purchases += purchases; P.value += value;
        const C = (byCamp[`${key}:${c.campaignId}`] ||= { platform: src.platform, account: accounts[key]?.name || src.accountId, campaignId: String(c.campaignId), name: c.name || '', spend: 0, purchases: 0, value: 0, last: '' });
        C.spend += spend; C.purchases += purchases; C.value += value; if (date > C.last) { C.last = date; C.name = c.name || C.name; }
      }
    }
  }
  const fin = o => ({ ...o, spend: r2(o.spend), value: r2(o.value), purchases: r2(o.purchases), roas: o.spend ? r2(o.value / o.spend) : null, cpa: o.purchases ? r2(o.spend / o.purchases) : null });
  return {
    byDay: Object.fromEntries(Object.entries(byDay).map(([d, x]) => [d, { ...fin(x), plat: Object.fromEntries(Object.entries(x.plat).map(([p, v]) => [p, fin(v)])) }])),
    platforms: Object.values(byPlat).map(fin).sort((a, b) => b.spend - a.spend),
    campaigns: Object.values(byCamp).map(fin).sort((a, b) => b.spend - a.spend),
    currencies: [...warn],
  };
}

// الطلبات الحقيقية لكل حملة: الطلب اللي جاي بـ utm_campaign = اسم الحملة (أو رقمها) بيتحسب لها.
// + المبيعات حسب المصدر (جوجل، سناب، تيك توك، ميتا، مباشر…) من بيانات مصدر الطلب في المتجر.
const ck = v => String(v || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '');
const SRC = [[/google|gads|g ads|pmax|cpc/i, 'google'], [/snap/i, 'snap'], [/tiktok/i, 'tiktok'], [/facebook|fb|instagram|\big\b|meta/i, 'meta'],
  [/direct|^$/i, 'direct'], [/chatgpt|perplexity|gemini|claude/i, 'ai']];
export const sourceOf = a => { const t = [a?.source, a?.medium, a?.campaign].filter(Boolean).join(' '); for (const [re, k] of SRC) if (re.test(t)) return k; return t ? 'other' : 'direct'; };
// map: { '<utm بعد التوحيد>': '<campaignId>' } ربط يدوي من الداشبورد لما اسم الـ UTM مايطابقش اسم الحملة
export const utmKey = ck;
export function attribute(campaigns = [], orders = [], from, to, skip = null, map = {}) {
  const byKey = new Map(), byId = new Map();
  for (const c of campaigns) { byId.set(String(c.campaignId), c); for (const k of [ck(c.name), ck(c.campaignId)]) if (k && !byKey.has(k)) byKey.set(k, c); c.orders = 0; c.revenue = 0; }
  const unmatched = {};
  const sources = {};
  let matched = 0, tagged = 0;
  for (const o of orders) {
    if (!o.createdAt || NOT_SOLD.has(o.status) || isMirror(o, skip)) continue;
    const d = riyadhDay(o.createdAt);
    if (d < from || d > to) continue;
    const v = +o.total || 0, a = o.attribution || {};
    const S = (sources[sourceOf(a)] ||= { source: sourceOf(a), orders: 0, revenue: 0 }); S.orders++; S.revenue += v;
    if (!a.campaign) continue;
    tagged++;
    const k = ck(a.campaign);
    const c = map[k] ? byId.get(String(map[k])) : byKey.get(k);
    if (c) { c.orders++; c.revenue += v; matched++; }
    else if (!map[k]) { const U = (unmatched[k] ||= { key: k, utm: String(a.campaign).slice(0, 80), source: sourceOf(a), orders: 0, revenue: 0 }); U.orders++; U.revenue += v; }
  }
  for (const c of campaigns) { c.revenue = r2(c.revenue); c.realRoas = c.spend ? r2(c.revenue / c.spend) : null; }
  return { sources: Object.values(sources).map(x => ({ ...x, revenue: r2(x.revenue) })).sort((a, b) => b.revenue - a.revenue), tagged, matched,
    unmatched: Object.values(unmatched).map(x => ({ ...x, revenue: r2(x.revenue) })).sort((a, b) => b.revenue - a.revenue).slice(0, 30) };
}

// التعديل اليدوي فوق الربط: لو حد سجّل صرف منصة بإيده وعلّمه «تعديل» (override) في يوم، الرقم ده بيكسب على السحب في اليوم ده.
// manual: { date: { plat: { meta|google|snap|tiktok: { spend, override, by, byName, at } } } }
export function applyOverrides(ads, manual = {}, from, to) {
  const edits = [];
  const P = Object.fromEntries(ads.platforms.map(x => [x.platform, x]));
  for (const [date, doc] of Object.entries(manual)) {
    if (date < from || date > to) continue;
    for (const [p, m] of Object.entries(doc?.plat || {})) {
      if (!m?.override || m.spend == null) continue;
      const D = (ads.byDay[date] ||= { spend: 0, purchases: 0, value: 0, plat: {} });
      const cur = D.plat[p]?.spend || 0, delta = (+m.spend || 0) - cur;
      if (!delta) continue;
      D.spend = r2(D.spend + delta);
      D.plat[p] = { ...(D.plat[p] || { purchases: 0, value: 0 }), spend: r2(+m.spend), edited: true };
      const X = (P[p] ||= { platform: p, spend: 0, purchases: 0, value: 0 });
      X.spend = r2(X.spend + delta); X.edited = true;
      edits.push({ date, platform: p, spend: r2(+m.spend), api: r2(cur), by: m.byName || m.by || null, at: m.at || null });
    }
  }
  for (const x of Object.values(P)) { x.roas = x.spend ? r2(x.value / x.spend) : null; x.cpa = x.purchases ? r2(x.spend / x.purchases) : null; }
  ads.platforms = Object.values(P).sort((a, b) => b.spend - a.spend);
  ads.edits = edits.sort((a, b) => a.date < b.date ? 1 : -1);
  return ads;
}

// الطلبات ← مبيعات لكل يوم (بتوقيت الرياض) ولكل منصة بيع
// skip: طلبات «النسخة» (زي طلب أمازون اللي بيتعمل في المتجر بريال) مابتتحسبش، الطلب الأصلي بييجي من منصته
// isCS: الطلب جاي من خدمة العملاء/السيلز (العميل اشترى فعلًا بعد تواصل الموظف، أو بكوبونه) ← بيتخصم من مبيعات الإعلانات
// وبيتعد لوحده (csOrders/csRevenue) عشان الداشبورد يعرض الرقم قبل وبعد الخصم (طلب اسلام 2026-12-22).
export function salesAggregate(orders = [], from, to, skip = null, isCS = null) {
  const byDay = {}, byChannel = {};
  for (const o of orders) {
    if (!o.createdAt || NOT_SOLD.has(o.status) || isMirror(o, skip)) continue;
    const d = riyadhDay(o.createdAt);
    if (d < from || d > to) continue;
    const v = +o.total || 0;
    if (isCS && isCS(o)) { const D = (byDay[d] ||= { orders: 0, revenue: 0 }); D.csOrders = (D.csOrders || 0) + 1; D.csRevenue = (D.csRevenue || 0) + v; continue; }
    const D = (byDay[d] ||= { orders: 0, revenue: 0 }); D.orders++; D.revenue += v;
    const C = (byChannel[o.channel || 'other'] ||= { channel: o.channel || 'other', orders: 0, revenue: 0 }); C.orders++; C.revenue += v;
  }
  for (const x of [...Object.values(byDay), ...Object.values(byChannel)]) { x.revenue = r2(x.revenue); if (x.csRevenue != null) x.csRevenue = r2(x.csRevenue); }
  return { byDay, channels: Object.values(byChannel).sort((a, b) => b.revenue - a.revenue) };
}

export function totals(ads, sales) {
  const t = { spend: 0, purchases: 0, value: 0, orders: 0, revenue: 0, csOrders: 0, csRevenue: 0 };
  for (const x of Object.values(ads.byDay)) { t.spend += x.spend; t.purchases += x.purchases; t.value += x.value; }
  for (const x of Object.values(sales.byDay)) { t.orders += x.orders; t.revenue += x.revenue; t.csOrders += x.csOrders || 0; t.csRevenue += x.csRevenue || 0; }
  for (const k of Object.keys(t)) t[k] = r2(t[k]);
  return { ...t, roas: t.spend ? r2(t.revenue / t.spend) : null, platformRoas: t.spend ? r2(t.value / t.spend) : null,
    costPerOrder: t.orders ? r2(t.spend / t.orders) : null, cpa: t.purchases ? r2(t.spend / t.purchases) : null };
}
