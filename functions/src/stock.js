// «مخزون واحد لكل المنصات»: الكمية في الكتالوج هي الأصل. أي بيعة على أي منصة بتخصم منه، والإلغاء بيرجّعها،
// وبعدها الكمية الجديدة بتتبعت لكل المنصات اللي البائع بيشحن منها بنفسه. مخزون FBA (أمازون) وFBN (نون) في مخازنهم فمابيتحسبش.
// الإعداد: m/products/config/settings.stock = { shared: true, since: ISO }. الدفتر: m/products/stock_ledger/<orderId> = { lines: {itemId: qty} }
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import * as P from './products.js';
import { loadSettings, pushChannel } from './products-sync.js';
import { makeNotifier } from './notify.js';

const WS_PATH = 'workspaces/mahal';
const NOT_SOLD = ['pending_payment', 'cancelled', 'refunded', 'failed'];

// الطلب ده مخزونه من مخازن المنصة نفسها (مش بتاعنا)؟
export const channelStock = o => o?.shipping?.provider === 'amazon_fba' || o?.ext?.amazon?.fulfillment === 'AFN'
  || o?.shipping?.provider === 'noon_fbn' || o?.ext?.noon?.fulfillment === 'FBN';

// سطر في الطلب ← منتج في الكتالوج: بالربط على المنصة (رقم/كود المنصة) الأول، وبعدين بالكود
export function itemIndex(items) {
  const bySku = new Map(), byRef = new Map();
  for (const it of items) {
    if (it.deleted) continue;
    if (it.sku) bySku.set(P.skuKey(it.sku), it);
    for (const [ch, l] of Object.entries(it.links || {})) if (l?.ref) byRef.set(`${ch}:${l.ref}`, it);
  }
  return (channel, line) => byRef.get(`${channel}:${line.productRef}`) || byRef.get(`${channel}:${line.sku}`) || (line.sku ? bySku.get(P.skuKey(line.sku)) : null) || null;
}
// اللي المفروض الطلب ياخده من المخزون دلوقتي: {itemId: qty}
export function orderLines(order, find) {
  if (!order || NOT_SOLD.includes(order.status) || channelStock(order)) return {};
  const out = {};
  for (const l of order.items || []) {
    const it = find(order.channel, l);
    const q = Math.round(+l.qty || 0);
    if (it && q > 0) out[it.id] = (out[it.id] || 0) + q;
  }
  return out;
}
// الفرق بين اللي اتخصم قبل كده (الدفتر) واللي المفروض يتخصم دلوقتي ← التغيير في الكمية لكل منتج
export function stockDelta(prev = {}, now = {}) {
  const d = {};
  for (const id of new Set([...Object.keys(prev), ...Object.keys(now)])) {
    const x = (prev[id] || 0) - (now[id] || 0); // موجب = يرجع للمخزون، سالب = يتخصم
    if (x) d[id] = x;
  }
  return d;
}

// براند واحد: الطلبات اللي اتغيرت من آخر مرة ← الكتالوج ← المنصات
export async function syncStock(db, WS, brandId, { push = true } = {}) {
  const B = `${WS}/brands/${brandId}`;
  const settings = await loadSettings(db, B);
  const st = settings.stock || {};
  if (!st.shared) return { skipped: true };
  const curRef = db.doc(`${B}/m/products/config/stock_cursor`);
  const cur = (await curRef.get()).data() || {};
  const since = [cur.at, st.since].filter(Boolean).sort().pop() || new Date().toISOString();
  const started = new Date().toISOString();
  const orders = (await db.collection(`${B}/orders`).where('updatedAt', '>=', since).orderBy('updatedAt').limit(500).get()).docs.map(d => ({ id: d.id, ...d.data() }))
    .filter(o => (o.createdAt || '') >= (st.since || ''));
  if (!orders.length) { await curRef.set({ at: started }, { merge: true }); return { orders: 0, changed: [] }; }
  const items = (await db.collection(`${B}/m/products/items`).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const find = itemIndex(items);
  const byId = new Map(items.map(i => [i.id, i]));
  const total = {};
  for (const o of orders) {
    const lref = db.doc(`${B}/m/products/stock_ledger/${o.id}`);
    const prev = (await lref.get()).data()?.lines || {};
    const now = orderLines(o, find);
    const d = stockDelta(prev, now);
    if (!Object.keys(d).length) continue;
    const batch = db.batch();
    for (const [id, x] of Object.entries(d)) {
      const it = byId.get(id);
      if (!it || it.qty == null || it.qty === '') continue; // «غير محدود» مابيتخصمش
      batch.update(db.doc(`${B}/m/products/items/${id}`), { qty: FieldValue.increment(x), stockAt: started });
      total[id] = (total[id] || 0) + x;
    }
    batch.set(lref, { lines: now, channel: o.channel, status: o.status, at: started });
    await batch.commit();
  }
  await curRef.set({ at: orders[orders.length - 1].updatedAt || started, ranAt: started }, { merge: true });
  const changed = Object.keys(total);
  const pushed = [];
  if (push && changed.length) {
    const brand = (await db.doc(B).get()).data();
    for (const type of P.PUSH_CHANNELS) {
      if (!(brand.channels || []).some(c => c.type === type && c.status === 'live' && c.secretKey)) continue;
      const linked = changed.filter(id => byId.get(id)?.links?.[type]);
      if (!linked.length) continue;
      try {
        const r = await pushChannel(db, WS, brandId, type, linked, { dryRun: false, by: 'stock-sync', only: ['qty'], noPull: true });
        pushed.push({ type, ok: r.plan.filter(p => p.ok).length, failed: r.plan.filter(p => p.ok === false).map(p => `${p.sku}: ${p.error}`) });
      } catch (e) { pushed.push({ type, error: e.message }); }
    }
    await db.collection(`${WS}/events`).add({ type: 'products', text: `مخزون واحد: ${changed.length} منتج اتغيرت كميته من ${orders.length} طلب`, brandId, by: 'system', byName: 'المخزون', at: new Date(), result: pushed });
  }
  return { orders: orders.length, changed, pushed };
}

export const stockSync = onSchedule({ region: 'europe-west1', schedule: 'every 10 minutes', timeoutSeconds: 300, memory: '512MiB' }, async () => {
  const db = getFirestore('mahal');
  for (const b of (await db.collection(`${WS_PATH}/brands`).get()).docs) {
    if (b.data().archived) continue;
    try { const r = await syncStock(db, WS_PATH, b.id); if (!r.skipped) console.log('stockSync', b.id, r.orders, r.changed?.length, JSON.stringify(r.pushed || [])); }
    catch (e) { console.warn('stockSync', b.id, e.message); }
  }
});

// ─────────── تنبيه الفروق ───────────
// بعد كل سحب: سعر أو كمية على المنصة غير الكتالوج، أو منتج خلص عليها ← إشعار لمسؤول المنصة ومدير قسم المنتجات.
// بيتبعت الجديد بس (بصمة آخر تنبيه في config/alerts_<منصة>).
export function diffAlerts(items, remotes, channel, opts = {}) {
  const { rows } = P.match(items, remotes, channel, opts);
  const out = [];
  for (const { item, remote, diffs } of rows) {
    if (!remote) continue;
    const f = diffs.filter(d => ['price', 'salePrice', 'qty'].includes(d.field));
    if (f.length) out.push({ key: `${item.id}:${f.map(d => `${d.field}=${d.remote}`).join(',')}`, sku: item.sku, name: item.name, text: f.map(d => `${P.FIELD_LABEL[d.field] || d.field} ${d.remote ?? '—'} بدل ${d.local ?? '—'}`).join('، ') });
    if (remote.status === 'out' && item.status === 'live') out.push({ key: `${item.id}:out`, sku: item.sku, name: item.name, text: 'خلص على المنصة' });
  }
  return out;
}
export async function alertDiffs(db, WS, brandId, channel, remotes) {
  const B = `${WS}/brands/${brandId}`;
  const [brand, settings, itemsSnap, prevSnap] = await Promise.all([db.doc(B).get(), loadSettings(db, B), db.collection(`${B}/m/products/items`).get(), db.doc(`${B}/m/products/config/alerts_${channel}`).get()]);
  const b = brand.data() || {};
  if (settings.alerts?.off) return { sent: 0 };
  const items = itemsSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => !i.deleted);
  const opts = { taxPct: channel === 'salla' ? 15 : 0, ...(settings.channels?.[channel] || {}) };
  const list = diffAlerts(items, remotes, channel, opts);
  const seen = new Set(prevSnap.data()?.keys || []);
  const fresh = list.filter(x => !seen.has(x.key));
  await db.doc(`${B}/m/products/config/alerts_${channel}`).set({ keys: list.map(x => x.key).slice(0, 2000), at: new Date().toISOString(), count: list.length });
  if (!fresh.length) return { sent: 0, total: list.length };
  const owner = (b.channels || []).find(c => c.type === channel)?.owner;
  const members = await db.collection(`${WS}/members`).get();
  // مدير قسم المنتجات في البراند (مش المالك ومدير النظام عشان الإشعارات ماتزحمش عليهم)
  const managers = members.docs.filter(m => { const x = m.data().brands?.[brandId]; return !m.data().disabled && (x?.modules?.products === 'manager' || x?.manager); }).map(m => m.id);
  const to = [...new Set([owner, ...managers].filter(Boolean))];
  if (!to.length) return { sent: 0, total: list.length };
  const name = { salla: 'سلة', woocommerce: 'ووكومرس', trendyol: 'ترينديول', noon: 'نون', amazon: 'أمازون' }[channel] || channel;
  const body = fresh.slice(0, 6).map(x => `${x.sku}: ${x.text}`).join('\n') + (fresh.length > 6 ? `\n+${fresh.length - 6} كمان` : '');
  await makeNotifier(db, WS)(to, { type: 'products', title: `⚠️ ${fresh.length} فرق جديد على ${name}`, body, link: `#/${brandId}/products`, brandId });
  return { sent: to.length, total: list.length, fresh: fresh.length };
}
