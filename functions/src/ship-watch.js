// مراقبة ميعاد الشحن لطلبات منصات البيع اللي بنشحنها احنا، كل ربع ساعة ولأي براند:
// قرب الميعاد ← مسؤول المنصة وفريق التجهيز، آخر ساعات أو فات ← معاهم مدير القسم والمالك ومدير النظام. كل مرحلة بتتبعت مرة واحدة، وبتتشال من الجرس لما الشحن يتأكد.
// الحالة في m/fulfillment/status/ship_<المنصة> = { entries, log: [{ n, due, at, late }], official, … } والشاشة بتقرا منها نسبة التأخير.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { makeNotifier, makeClearer } from './notify.js';
import { orderPeople, orderPanelUrl } from './sync.js';
import { CH_NAME, channelRules } from './channel-issue-model.js';
import { PREP_OPEN, selfShipped } from './bundles.js';
import { spGet, spCall, amazonReportText, amazonMarketOf } from './marketplaces.js';
import { STAGES, warnHours, shipPlan, addShipped, shipNote, healthOf, pct } from './ship-watch-model.js';

const WS = 'workspaces/mahal', H = 36e5;
const REPORT = 'GET_V2_SELLER_PERFORMANCE_REPORT', R = '/reports/2021-06-30';

// قرب: مسؤول المنصة واللي بيجهز (من غير المالك ومدير النظام، إلا لو مفيش غيرهم). باقي المراحل: الكل ومعاهم مدير البراند
export function shipTo(members, brandId, owner) {
  const on = members.filter(m => m.email && !m.disabled), all = orderPeople(on, brandId, owner);
  const top = e => { const m = on.find(x => x.email === e); return (m?.isOwner || m?.isAdmin) && e !== owner; };
  const team = all.filter(e => !top(e)), mgr = on.filter(m => m.brands?.[brandId]?.manager).map(m => m.email);
  return { warn: team.length ? team : all, all: [...new Set([...all, ...mgr])] };
}

// أرقام أمازون الرسمية مرة في اليوم: بنطلب التقرير في لفة ونقراه في اللفة اللي بعدها. محتاجة دور «Selling Partner Insights»، ومن غيره المراقبة شغالة بحسابنا.
export async function amazonHealth(sec, st = {}, now = Date.now(), api = { spCall, amazonReportText }) {
  const age = t => (t ? now - Date.parse(t) : Infinity), at = new Date(now).toISOString();
  try {
    if (st.report?.id) {
      const r = await api.spCall(sec, sec, 'GET', `${R}/reports/${st.report.id}`, null, null, 'تقرير أداء الحساب');
      if (r.processingStatus === 'DONE') return { report: null, official: { ...healthOf(JSON.parse(await api.amazonReportText(sec, r.reportDocumentId)), amazonMarketOf(sec).marketplaceId), at }, officialError: null };
      if (['CANCELLED', 'FATAL'].includes(r.processingStatus) || age(st.report.at) > 6 * H) return { report: null, officialError: { text: 'أمازون ماطلّعتش تقرير الأداء', at } };
      return {};
    }
    if (age(st.official?.at) < 20 * H || age(st.officialError?.at) < 20 * H) return {};
    const { reportId } = await api.spCall(sec, sec, 'POST', `${R}/reports`, null, { reportType: REPORT, marketplaceIds: [amazonMarketOf(sec).marketplaceId] }, 'طلب تقرير الأداء');
    return reportId ? { report: { id: reportId, at } } : {};
  } catch (e) {
    const m = String(e.userMessage || e.message);
    return { report: null, officialError: { text: /\(403\)/.test(m) ? 'تطبيق أمازون ناقصه صلاحية «Selling Partner Insights»' : m.slice(0, 200), at } };
  }
}

export async function runShipWatch(db, brandId, brand, members, now = Date.now(), api) {
  const B = `${WS}/brands/${brandId}`, notify = makeNotifier(db, WS), clear = makeClearer(db, WS), out = [];
  const chs = (brand.channels || []).filter(c => c.status === 'live' && c.type !== 'salla' && CH_NAME[c.type]);
  for (const ch of chs) {
    const warn = warnHours(channelRules(brand.rules || {}, ch.type)), ref = db.doc(`${B}/m/fulfillment/status/ship_${ch.type}`), st = (await ref.get()).data() || {};
    const key = `ship:${brandId}:${ch.type}`, nm = CH_NAME[ch.type];
    if (!warn) { if (Object.keys(st.entries || {}).length) { for (const s of [...STAGES, 'blind']) await clear(`${key}:${s}`); await ref.set({ ...st, entries: {}, blind: false }); } continue; }
    const orders = (await db.collection(`${B}/orders`).where('channel', '==', ch.type).where('status', 'in', PREP_OPEN).limit(200).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(o => !selfShipped(o));
    const sec = ch.type === 'amazon' && ch.secretKey ? (await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data() : null;
    // طلبات اتسحبت قبل ما نسجّل الميعاد: بنجيبه من أمازون مرة واحدة
    if (sec) for (const o of orders.filter(x => !x.shipDue).slice(0, 10)) {
      try { const d = (await (api?.spGet || spGet)(sec, sec, `/orders/v0/orders/${encodeURIComponent(o.number)}`)).LatestShipDate; if (d) { o.shipDue = new Date(d).toISOString(); await db.doc(`${B}/orders/${o.id}`).set({ shipDue: o.shipDue }, { merge: true }); } }
      catch (e) { console.warn('shipDue', o.number, e.message); break; }
    }
    if (!orders.some(o => o.shipDue) && !Object.keys(st).length && !sec) continue; // منصة مابتديش ميعاد

    const bs = (await db.collection(`${B}/bundles`).orderBy('createdAt', 'desc').limit(80).get()).docs.map(d => d.data()).filter(b => b.channel === ch.type);
    const rows = new Map(bs.flatMap(b => b.orders || []).filter(r => r.tracking || r.confirmed).map(r => [String(r.ref), r]));
    const { entries, lists, fresh } = shipPlan(st.entries, orders, { now, warn, rows });

    // اللي خرج من المراقبة: اتشحن (بيتسجل في ميعاده ولا لأ) أو اتلغى
    const shipped = [];
    for (const [n, e] of Object.entries(st.entries || {})) {
      if (entries[n]) continue;
      const o = orders.find(x => String(x.number) === n) || (await db.doc(`${B}/orders/${ch.type}_${n}`).get()).data(), row = rows.get(n);
      if (row?.confirmed || ['shipped', 'delivered', 'completed'].includes(o?.status)) shipped.push({ number: n, due: e.due, at: row?.confirmed || new Date(Math.min(now, Date.parse(o.updatedAt) || now)).toISOString() });
    }
    const log = addShipped(st.log, shipped, now), next = { ...st, entries, log, at: new Date(now).toISOString() };

    const to = shipTo(members, brandId, ch.owner), base = { type: 'order', brandId, link: `#/${brandId}/fulfillment` };
    for (const s of STAGES) {
      const l = lists[s];
      if (fresh.includes(s)) await notify(s === 'warn' ? to.warn : to.all, { ...base, key: `${key}:${s}`, strong: s !== 'warn', url: l.length === 1 ? orderPanelUrl(ch.type, l[0].order) : null, ...shipNote(s, l, nm) }, { email: 'system', name: 'ميعاد الشحن' });
      else if (!l.length && Object.values(st.entries || {}).some(e => e.done?.includes(s))) await clear(`${key}:${s}`);
    }
    // السحب واقف = المراقبة مش شايفة الطلبات الجديدة، فلازم حد يعرف
    const last = Date.parse(ch.lastSync || ''), since = Date.parse(ch.syncErrorSince || ''), blind = now - (since || last || now) > 2 * H;
    if (blind && !st.blind) await notify(to.all, { ...base, key: `${key}:blind`, strong: true, title: `⚠️ مراقبة شحن ${nm} واقفة`, body: `طلبات ${nm} مابتتسحبش من أكتر من ساعتين، فالمواعيد الجديدة مش باينة. راجع الطلبات من لوحة ${nm} لحد ما السحب يرجع.` }, { email: 'system', name: 'ميعاد الشحن' });
    if (!blind && st.blind) await clear(`${key}:blind`);
    next.blind = blind;

    if (sec) Object.assign(next, await amazonHealth(sec, st, now, api));
    const L = next.official?.late, bad = L?.status === 'BAD';
    if (bad && !st.rateBad) await notify(to.all, { ...base, key: `${key}:rate`, title: `📉 نسبة تأخير الشحن على ${nm} ${pct(L.rate)}`, body: `${L.count} من ${L.orders} طلب اتأكدوا متأخر، والمسموح أقل من ${pct(L.target)}.` }, { email: 'system', name: 'ميعاد الشحن' });
    if (L && !bad && st.rateBad) await clear(`${key}:rate`);
    if (L) next.rateBad = bad;

    await ref.set(next);
    out.push({ ch: ch.type, open: Object.keys(entries).length, ...Object.fromEntries(STAGES.map(s => [s, lists[s].length])), shipped: shipped.length, blind, ...(next.officialError ? { official: next.officialError.text } : {}) });
  }
  return out;
}

export const shipWatch = onSchedule({ region: 'europe-west1', schedule: 'every 15 minutes', timeoutSeconds: 300, memory: '512MiB' }, async () => {
  const db = getFirestore('mahal');
  const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
  for (const b of (await db.collection(`${WS}/brands`).get()).docs) {
    const x = b.data();
    if (x.archived) continue;
    try { const r = await runShipWatch(db, b.id, x, members); if (r.length) console.log('shipWatch', b.id, JSON.stringify(r)); }
    catch (e) { console.warn('shipWatch', b.id, e.message); }
  }
});
