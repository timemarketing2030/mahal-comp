// سحب الطلبات من المنصات المربوطة للطلب الموحّد.
// كل قناة متوصلة بتتسحب كل ربع ساعة: الطلبات اللي اتعملت أو اتعدّلت من آخر سحب.
// أول مرة بيسحب آخر 90 يوم. كل سحب ليه حد أقصى عشان مايطوّلش، والباقي يكمّل في اللفة الجاية.
import { normalizeWooOrder } from './normalize/woocommerce.js';
import { normalizeSallaOrder } from './normalize/salla.js';
import { transactionsFor } from './normalize/order.js';
import { getFirestore } from 'firebase-admin/firestore';
import { sallaGet } from './salla-http.js';
import { wooGet } from './woo-http.js';
import { makeNotifier, recipients } from './notify.js';
import { normalizeTrendyolOrder, normalizeNoonOrder, normalizeNoonFbnOrder, noonRowsToOrders, normalizeAmazonOrder } from './normalize/marketplaces.js';
import { trendyolOrders, noonSession, noonOrdersCsv, parseCsv, spGet, AMAZON } from './marketplaces.js';
import { LEDGERS } from './ledgers.js';
import { CH_NAME } from './channel-issue-model.js';
import { NAMED, itemNamer, healNames, seedSeen } from './item-names.js';
import { normalizeTikTokOrder } from './normalize/tiktok.js';
import { ttsCall, ttsOrderFees } from './tiktok-shop.js';
import { fetchSallaOrder, saveSallaOrder, keepFullItems, healthRef, healthPatch } from './salla-live.js';

// مفتاح مشترك: سلة أرض الأجداد متوصلة أصلًا بتطبيق «لوحة طلبات أرض الأجداد»، والمفتاح بيتحفظ ويتجدد
// في قاعدة (default) جوه نفس المشروع. بدل ما نغيّر Webhook التطبيق (ونقطع اللوحة القديمة) بنقرا نفس المفتاح.
export const SHARED_DOCS = { salla: 'secrets/salla' };
const pickToken = d => {
  if (!d) return null;
  if (typeof d.json === 'string') { try { d = { ...d, ...JSON.parse(d.json) }; } catch {} } // لوحة الطلبات بتحفظه نص JSON
  return d.accessToken || d.access_token || d.token || d.data?.access_token || d.data?.accessToken || d.value || null;
};
export async function resolveSecret(s) {
  if (!s?.sharedDoc) return s;
  const d = (await getFirestore().doc(s.sharedDoc).get()).data();
  const token = pickToken(d);
  if (!token) throw new Error('المفتاح المشترك مش موجود (' + s.sharedDoc + ')' + (d ? ' — الحقول: ' + Object.keys(d).join(',') : ''));
  return { ...s, accessToken: token };
}
export async function readShared(type) {
  const path = SHARED_DOCS[type];
  if (!path) return null;
  const d = (await getFirestore().doc(path).get()).data();
  let inner = null;
  if (typeof d?.json === 'string') { try { const j = JSON.parse(d.json); inner = Object.keys(j).concat(j.data && typeof j.data === 'object' ? Object.keys(j.data).map(k => 'data.' + k) : []); } catch {} }
  return { path, token: pickToken(d), keys: d ? Object.keys(d).concat(inner || []) : null };
}

const DAY = 864e5;
const MAX_PAGES = 10;

const FETCHERS = {
  // ووكومرس: modified_after بيجيب الجديد والمتعدّل مع بعض
  async *woocommerce(s, since) {
    const H = { Authorization: 'Basic ' + Buffer.from(`${s.consumerKey}:${s.consumerSecret}`).toString('base64') };
    for (let page = 1; page <= MAX_PAGES; page++) {
      const q = new URLSearchParams({ per_page: '100', page: String(page), orderby: 'modified', order: 'asc', modified_after: since.toISOString().slice(0, 19), dates_are_gmt: 'true' });
      const { body, headers } = await wooGet(`${s.url}/wp-json/wc/v3/orders?${q}`, H);
      if (!body.length) return;
      yield body;
      if (page >= (+headers.get('x-wp-totalpages') || 1)) return;
    }
  },
  // سلة: القايمة مختصرة فبنجيب تفاصيل كل طلب (6 مع بعض). بنمشي بشبابيك يومين من الأقدم للأحدث،
  // وبعد كل شباك بنحفظ نقطة الوصول، فلو الوقت خلص اللفة الجاية تكمّل من مكانها.
  async *salla(s, since, deadline) {
    const sget = async url => { const r = await sallaGet(url, s.accessToken); if (r.status !== 200) throw new Error(`HTTP ${r.status}`); return { body: r.body }; };
    const day = d => d.toISOString().slice(0, 10);
    for (let from = new Date(since); from < new Date(); from = new Date(from.getTime() + 2 * DAY)) {
      const to = new Date(Math.min(from.getTime() + 2 * DAY - 1, Date.now()));
      for (let page = 1; page <= 40; page++) {
        if (Date.now() > deadline) return;
        const q = new URLSearchParams({ per_page: '50', page: String(page), from_date: day(from), to_date: day(to) });
        const { body } = await sget(`https://api.salla.dev/admin/v2/orders?${q}`);
        const list = body.data || [];
        const full = [];
        for (let i = 0; i < list.length; i += 6)
          full.push(...await Promise.all(list.slice(i, i + 6).map(async o => {
            // تفاصيل الطلب في سلة مافيهاش المنتجات، فبناخدها من القايمة (الاسم والكمية)
            const d = (await sget(`https://api.salla.dev/admin/v2/orders/${o.id}`)).body.data;
            if (d && !d.items?.length && o.items?.length) d.items = o.items;
            return d;
          })));
        const lastPage = !list.length || page >= (body.pagination?.totalPages || 1);
        yield { orders: full, checkpoint: lastPage ? to.toISOString() : null };
        if (lastPage) break;
      }
    }
  },
  // ترينديول: أقصى شباك أسبوعين، والقديم لحد شهر بس. بنمشي بشبابيك أسبوع من الأقدم مع نقطة حفظ.
  async *trendyol(s, since, deadline) {
    const from0 = Math.max(since.getTime(), Date.now() - 29 * DAY);
    for (let from = from0; from < Date.now(); from += 7 * DAY) {
      const to = Math.min(from + 7 * DAY - 1, Date.now());
      for (let page = 0; page < 50; page++) {
        if (Date.now() > deadline) return;
        const b = await trendyolOrders(s, { start: from, end: to, page, size: 200 });
        const list = b.content || [];
        const lastPage = !list.length || page + 1 >= (b.totalPages || 1);
        yield { orders: list, checkpoint: lastPage ? new Date(to).toISOString() : null };
        if (lastPage) break;
      }
    }
  },
  // نون (FBPI): القايمة بتاريخ الإنشاء، 50 في الصفحة.
  async *noon(s, since, deadline) {
    const ses = await noonSession(s);
    if (!s.warehouseCode) { // FBN: تقرير الطلبات من أول since لحد النهارده
      const rows = parseCsv(await noonOrdersCsv(ses, since, new Date(), deadline - 20e3));
      yield { orders: noonRowsToOrders(rows), checkpoint: new Date().toISOString() };
      return;
    }
    const body = { warehouse_code: s.warehouseCode, created_after: since.toISOString().slice(0, 19) + 'Z' };
    let token = '';
    for (let page = 0; page < 200; page++) {
      if (Date.now() > deadline) return;
      const r = await ses.post('/fbpi/v1/fbpi-orders/list' + (token ? '?next_token=' + encodeURIComponent(token) : ''), body);
      if (r.status !== 200) throw new Error(`نون ${r.status}: ${String(r.body?.message || '').slice(0, 120)}`);
      const list = r.body?.orders || [];
      token = r.body?.next_token || '';
      yield { orders: list, checkpoint: token ? null : new Date().toISOString() };
      if (!token || !list.length) return;
    }
  },
  // أمازون: الطلبات اللي اتعدّلت بعد آخر سحب، ومنتجات كل طلب (orderItems بطيئة: نص طلب في الثانية).
  async *amazon(s, since, deadline) {
    const app = s;
    const ids = (s.marketplaces || ['SA']).map(c => AMAZON.marketplaces[c]).filter(Boolean).join(',');
    let next = null;
    for (let page = 0; page < 30; page++) {
      if (Date.now() > deadline) return;
      const q = next ? { MarketplaceIds: ids, NextToken: next } : { MarketplaceIds: ids, LastUpdatedAfter: since.toISOString(), MaxResultsPerPage: '50' };
      const p = await spGet(s, app, '/orders/v0/orders', q);
      const list = p.Orders || [];
      const done = [];
      for (const o of list) {
        if (Date.now() > deadline) { yield { orders: done, checkpoint: null }; return; }
        try { o._items = (await spGet(s, app, `/orders/v0/orders/${o.AmazonOrderId}/orderItems`)).OrderItems || []; }
        catch { o._items = []; }
        done.push(o);
        await new Promise(r => setTimeout(r, 1500));
      }
      next = p.NextToken || null;
      yield { orders: done, checkpoint: next ? null : (p.LastUpdatedBefore || new Date(Date.now() - 3 * 60e3).toISOString()) };
      if (!next) return;
    }
  },
  // تيك توك شوب: الطلبات المتعدّلة من آخر سحب، وعمولات الطلبات اللي خلصت من الماليات (حركات للحسابات)
  async *tiktok_shop(s, since, deadline, { app }) {
    if (!app?.appKey) throw new Error('تطبيق تيك توك شوب مش متسجّل في المنصة');
    let token = '';
    for (let page = 0; page < 40; page++) {
      if (Date.now() > deadline) return;
      const d = await ttsCall(s, app, 'POST', '/order/202309/orders/search',
        { page_size: '50', sort_field: 'update_time', sort_order: 'ASC', ...(token ? { page_token: token } : {}) },
        { update_time_ge: Math.floor(since.getTime() / 1000) });
      const list = d.orders || [];
      const records = [];
      for (const o of list.filter(o => ['COMPLETED', 'DELIVERED'].includes(o.status)).slice(0, 15)) {
        if (Date.now() > deadline) break;
        try {
          const f = await ttsOrderFees(s, app, o.id);
          if (!f) continue;
          const base = { refs: [String(o.id)], currency: f.currency || o.payment?.currency || null, at: new Date((o.create_time || 0) * 1000).toISOString(), counted: true };
          records.push({ ...base, id: `tiktok_shop_${o.id}`, provider: 'tiktok_shop', kind: 'payment', method: 'tiktok_shop', fee: f.fee, amount: f.settled, refunded: 0 });
          if (f.shipping) records.push({ ...base, id: `tiktok_shop_${o.id}_ship`, provider: 'tiktok_shop', kind: 'shipping', carrier: o.shipping_provider || 'tiktok', cost: f.shipping });
        } catch { /* الماليات بتتأخر لحد التسوية */ }
      }
      token = d.next_page_token || '';
      yield { orders: list, records, checkpoint: token ? null : new Date(Date.now() - 5 * 60e3).toISOString() };
      if (!token || !list.length) return;
    }
  },
};
for (const [k, f] of Object.entries(LEDGERS)) FETCHERS[k] = f;
const NORMALIZE = { tiktok_shop: normalizeTikTokOrder, woocommerce: normalizeWooOrder, salla: normalizeSallaOrder, trendyol: normalizeTrendyolOrder, noon: (o, x) => (o._fbn ? normalizeNoonFbnOrder(o, x) : normalizeNoonOrder(o, x)), amazon: normalizeAmazonOrder };

export const canSync = type => !!FETCHERS[type];

export async function syncChannel(db, WS, brandId, index, budgetMs = 240e3) {
  const deadline = Date.now() + budgetMs;
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[index];
  if (!ch || ch.status !== 'live' || !ch.secretKey || !FETCHERS[ch.type]) return { skipped: true };
  let secret = (await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data();
  if (!secret) return { skipped: true };
  const ctx = { app: ch.type === 'tiktok_shop' ? (await db.doc(`${WS}/secrets/_app_tiktok_shop`).get()).data() : null };
  const M = `${WS}/brands/${brandId}/m/accounting`;

  // سلة بتفلتر بتاريخ الإنشاء، فبنرجع يوم ورا عشان نلقط تغيّر حالة الطلبات الجديدة
  const back = { salla: DAY, trendyol: 7 * DAY, noon: 3 * DAY }[ch.type] || 60e3;
  const since = ch.syncedUntil ? new Date(new Date(ch.syncedUntil).getTime() - back) : new Date(Date.now() - 90 * DAY);
  let count = 0, last = ch.syncedUntil || null, error = null;
  // تنبيه الطلب الجديد لمنصات البيع (سلة ليها تنبيهها في sallaQuick). أول سحب للقناة مابينبّهش عشان الطلبات القديمة
  const watchNew = !!ch.syncedUntil && ch.type !== 'salla' && ch.notifyOrders !== false;
  const fresh = [];
  const saveProgress = async () => {
    const f = (await ref.get()).data(); const c = f.channels[index];
    if (c && c.type === ch.type) { f.channels[index] = { ...c, syncedUntil: last, syncing: true }; await ref.update({ channels: f.channels }); }
  };
  try {
    secret = await resolveSecret(secret);
    const namer = NAMED.includes(ch.type) ? await itemNamer(db, WS, brandId, ch.type, { sec: secret }) : null;
    let unnamed = false;
    for await (const chunk of FETCHERS[ch.type](secret, since, deadline, ctx)) {
      const page = Array.isArray(chunk) ? chunk : chunk.orders || [];
      const batch = db.batch();
      // حركات الدفع والشحن (ميسر، تابي، OTO، عمولات تيك توك) للحسابات
      for (const r of chunk.records || []) { batch.set(db.doc(`${M}/actuals/${r.id}`), { ...r, channel: ch.type, syncedAt: new Date().toISOString() }, { merge: true }); count++; }
      for (const st of chunk.settlements || []) batch.set(db.doc(`${M}/settlements/${st.id}`), st, { merge: true });
      const normed = [];
      for (const raw of page) normed.push(await NORMALIZE[ch.type](raw, { brandId, metaMap: ch.metaMap || {} }));
      if (ch.type === 'salla' && normed.length) {
        const have = await db.getAll(...normed.map(o => db.doc(`${WS}/brands/${brandId}/orders/${o.id}`)));
        await keepFullItems(url => sallaGet(url, secret.accessToken), normed, have.map(d => d.data()), { until: deadline });
      }
      if (namer && normed.length) { // اسم المنتج بالعربي (item-names.js)
        await namer.learn(normed.flatMap(o => o.items || []), deadline).catch(e => console.warn('item names', e.message));
        if (namer.doc.seenAt) await namer.note([...normed].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).flatMap(o => o.items || [])).catch(e => console.warn('item seen', e.message));
        for (const o of normed) if (Array.isArray(o.items)) { if (namer.pending(o.items)) unnamed = true; o.items = namer.apply(o.items); }
      }
      if (watchNew && normed.length) {
        const have = await db.getAll(...normed.map(o => db.doc(`${WS}/brands/${brandId}/orders/${o.id}`)));
        normed.forEach((o, k) => { if (!have[k].exists && isFreshOrder(o)) fresh.push(o); });
      }
      for (const o of normed) {
        o.syncedAt = new Date().toISOString();
        batch.set(db.doc(`${WS}/brands/${brandId}/orders/${o.id}`), o, { merge: true });
        for (const t of transactionsFor(o)) batch.set(db.doc(`${WS}/brands/${brandId}/transactions/${t.id}`), t, { merge: true });
        if (Array.isArray(chunk) && o.updatedAt && (!last || o.updatedAt > last)) last = o.updatedAt;
        count++;
      }
      await batch.commit();
      if (chunk.checkpoint) { last = chunk.checkpoint; await saveProgress(); }
    }
    if (namer) try {
      await seedSeen(db, WS, brandId, ch.type, namer); // أول اسم لكل منتج، من الطلبات القديمة
      if (unnamed && namer.doc.healed) await namer.ref.set({ healed: null, triedAt: new Date().toISOString() }, { merge: true }); // اسم ماعرفناش نجيبه: يتجرب تاني بعدين
      else await healNames(db, WS, brandId, ch.type, namer, { until: Math.min(deadline, Date.now() + 90e3) });
    } catch (e) { console.warn('heal names', e.message); }
  } catch (e) { error = 'السحب وقف: ' + e.message; }
  // التوكن اتجدد في النص (تيك توك شوب): نحفظ الجديد
  if (secret._refreshed) {
    const { _refreshed, ...keep } = secret;
    await db.doc(`${WS}/secrets/${ch.secretKey}`).set({ accessToken: keep.accessToken, accessExp: keep.accessExp, refreshToken: keep.refreshToken, refreshExp: keep.refreshExp }, { merge: true });
  }

  // نقرا البراند تاني قبل الكتابة عشان مانمسحش تعديل حصل في النص
  const cur = (await ref.get()).data();
  const c = cur.channels[index];
  if (c && c.type === ch.type) {
    const { syncing, ...cc } = c;
    cur.channels[index] = { ...cc, syncedUntil: last, lastSync: new Date().toISOString(), lastSyncCount: count, syncError: error,
      syncErrorSince: error ? c.syncErrorSince || new Date().toISOString() : null, // واقف من إمتى (بيتمسح مع أول سحب ناجح)
      syncedTotal: (c.syncedTotal || 0) + count };
    await ref.update({ channels: cur.channels });
  }
  if (fresh.length) await notifyNewOrders(db, WS, brandId, cur || brand, ch, fresh).catch(e => console.warn('new orders notify', e.message));
  return { count, error, fresh: fresh.length };
}

// ─────────── تنبيه «طلب جديد» على منصة بيع ───────────
// رابط الطلب على لوحة المنصة نفسها (للرد أو التأكيد من هناك)
export function orderPanelUrl(type, o) {
  const n = encodeURIComponent(o.number || '');
  if (!n) return null;
  if (type === 'amazon') return `https://sellercentral.amazon.${({ SA: 'sa', AE: 'ae', EG: 'eg' })[o.customer?.country] || 'sa'}/orders-v3/order/${n}`;
  return null;
}
// طلب اتعمل في آخر يومين ومش ملغي (عشان تحديث طلبات قديمة مايطلعش تنبيه)
export const isFreshOrder = (o, now = Date.now()) => !!o.createdAt && now - Date.parse(o.createdAt) < 2 * DAY && !['cancelled', 'refunded', 'failed'].includes(o.status);
export function newOrdersNote(type, list, cur = 'SAR') {
  const name = CH_NAME[type] || type;
  const line = o => `#${o.number}${o.items?.length ? ` · ${o.items.reduce((s, i) => s + (+i.qty || 0), 0)} قطعة` : ''}${o.total ? ` · ${o.total} ${o.currency || cur}` : ''}${o.customer?.city ? ` · ${o.customer.city}` : ''}${o.shipping?.provider === 'amazon_fba' ? ' · FBA' : ''}`;
  return { title: list.length === 1 ? `🛒 طلب جديد على ${name}` : `🛒 ${list.length} طلبات جديدة على ${name}`, body: list.slice(0, 10).map(line).join('\n') + (list.length > 10 ? `\n+${list.length - 10}` : '') };
}
// مسؤول المنصة + اللي ليهم شغل في تجهيز الطلبات أو الطلبات (مش مشاهدين) + المالك ومدير النظام
export function orderPeople(members, brandId, owner = null) {
  return [...new Set([owner, ...recipients(members, { brandId, module: 'fulfillment' }), ...recipients(members, { brandId, module: 'orders' })].filter(Boolean))]
    .filter(e => { const m = members.find(x => x.email === e); if (!m) return false; if (m.isOwner || m.isAdmin || e === owner) return true;
      const mods = m.brands?.[brandId]?.modules || {}; return ['fulfillment', 'orders'].some(k => mods[k] && mods[k] !== 'viewer'); });
}
async function notifyNewOrders(db, WS, brandId, brand, ch, list) {
  const members = (await db.collection(`${WS}/members`).get()).docs.map(x => ({ email: x.id, ...x.data() }));
  const to = orderPeople(members, brandId, ch.owner);
  const { title, body } = newOrdersNote(ch.type, list, brand?.currency);
  const url = list.length === 1 ? orderPanelUrl(ch.type, list[0]) : null;
  await makeNotifier(db, WS)(to, { type: 'order', title: `${title} · ${brand?.name || ''}`.trim(), body, link: `#/${brandId}/fulfillment`, url, brandId, tag: `neworder-${brandId}-${ch.type}` },
    { email: 'system', name: 'الطلبات' });
}

export async function syncAll(db, WS) {
  const brands = await db.collection(`${WS}/brands`).get();
  const out = [];
  for (const b of brands.docs) {
    const d = b.data();
    if (d.archived) continue;
    for (const [i, ch] of (d.channels || []).entries()) {
      if (ch.status === 'live' && FETCHERS[ch.type]) out.push({ brandId: b.id, type: ch.type, ...(await syncChannel(db, WS, b.id, i, 200e3)) });
    }
  }
  return out;
}

// حماية استضافة المتجر ساعات بتحجب عنوان نسخة السيرفر الشغالة (403) والمفتاح نفسه سليم. النسخة بتفضل شغالة بنفس العنوان
// بين اللفّات، فالحل إنها تقفل بعد ما تخلص، واللفة الجاية تبدأ من نسخة جديدة بعنوان غالبًا مختلف.
export const blockedByHost = results => (results || []).filter(r => r.type === 'woocommerce' && /HTTP 403\b(?!: ووكومرس رفض)/.test(r.error || '')).map(r => r.brandId);

// الطلبات اللي اتمسحت من سلة قبل ما نعرف الحالة دي اتحفظت «معلّق»، فكانت بتتعدّ مفتوحة ومبيعات. بتتصلّح مرة مع أول تشغيلة لكل نسخة سيرفر.
const healed = new Set();
export async function healDeleted(db, WS, brandId) {
  if (healed.has(brandId)) return 0;
  const l = (await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', 'salla').where('rawStatus', '==', 'deleted').get()).docs.filter(d => d.data().status !== 'cancelled');
  for (let i = 0; i < l.length; i += 400) { const w = db.batch(); l.slice(i, i + 400).forEach(d => w.update(d.ref, { status: 'cancelled' })); await w.commit(); }
  healed.add(brandId);
  return l.length;
}

// سلة «شبه لحظي»: كل دقيقتين بنقرا أول صفحة طلبات من سلة (طلب واحد للوسيط)، وأي طلب جديد أو حالته اتغيّرت
// بنجيب تفاصيله وشحنته ونحفظه. شغال حتى لو تنبيهات سلة لسه رايحة لمكان تاني أو وقفت، وبيسجّل صحة الوصلة (healthRef).
// الطلب «المش نضيف» اللي محتاج حد يبص عليه قبل الإصدار (زي إشعار لوحة الطلبات القديمة)
export function uncleanReasons(c = {}) {
  return [c.fraud && 'تنبيه احتيال', c.bankTransfer && 'تحويل بنكي', c.cod && 'دفع عند الاستلام', c.international && 'شحن دولي',
    c.pickup && 'استلام من الفرع', c.gift && 'إهداء', c.addressIncomplete && 'عنوان ناقص'].filter(Boolean);
}

export async function sallaQuick(db, WS) {
  const out = [];
  let members = null; const notify = makeNotifier(db, WS);
  for (const b of (await db.collection(`${WS}/brands`).get()).docs) {
    const d = b.data(); if (d.archived) continue;
    for (const [i, ch] of (d.channels || []).entries()) {
      if (ch.type !== 'salla' || ch.status !== 'live' || !ch.secretKey) continue;
      const mark = async r => { try { const h = healthRef(db, WS, b.id), p = healthPatch((await h.get()).data(), r); if (p) await h.set(p, { merge: true }); } catch (e) { console.warn('salla health', e.message); } };
      try {
        await healDeleted(db, WS, b.id).catch(e => console.warn('salla deleted', e.message));
        const s = await resolveSecret((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data());
        if (!s?.accessToken) continue;
        const r = await sallaGet('https://api.salla.dev/admin/v2/orders?per_page=30&page=1', s.accessToken);
        if (r.status !== 200) throw new Error('HTTP ' + r.status);
        const list = r.body?.data || [];
        const refs = list.map(o => db.doc(`${WS}/brands/${b.id}/orders/salla_${o.id}`));
        const have = refs.length ? await db.getAll(...refs) : [];
        const changed = list.filter((o, k) => !have[k].exists || have[k].data().rawStatus !== (o.status?.slug || o.status?.customized?.slug || null));
        await mark({ ok: true });
        if (!changed.length) { out.push({ brandId: b.id, n: 0 }); continue; }
        const batch = db.batch(), unclean = [];
        for (const o of changed) {
          const det = await fetchSallaOrder(url => sallaGet(url, s.accessToken), o.id, o).catch(() => null);
          if (!det) continue;
          const n = await saveSallaOrder(db, WS, b.id, ch, det, batch, have[list.indexOf(o)]?.data());
          const isNew = !have[list.indexOf(o)]?.exists, why = uncleanReasons(n.checks);
          if (isNew && why.length && ['new', 'preparing', 'on_hold'].includes(n.status)) unclean.push(`${n.number} (${why.join('، ')})`);
        }
        await batch.commit();
        if (unclean.length && unclean.length <= 15) {
          members ??= (await db.collection(`${WS}/members`).get()).docs.map(x => ({ email: x.id, ...x.data() }));
          const to = recipients(members, { brandId: b.id, module: 'fulfillment' }).filter(e => { const m = members.find(x => x.email === e); return m?.isOwner || m?.isAdmin || (m?.brands?.[b.id]?.modules?.fulfillment || 'viewer') !== 'viewer'; });
          await notify(to, { type: 'order', title: `⚠️ ${unclean.length === 1 ? 'طلب جديد محتاج' : unclean.length + ' طلبات جديدة محتاجين'} نظرة قبل الإصدار`, body: unclean.join('\n'), link: `#/${b.id}/fulfillment`, brandId: b.id }, { email: 'system', name: 'تجهيز الطلبات' }).catch(e => console.warn('unclean notify', e.message));
        }
        out.push({ brandId: b.id, n: changed.length, unclean: unclean.length });
      } catch (e) { await mark({ ok: false, error: e.message }); out.push({ brandId: b.id, error: e.message }); }
    }
  }
  return out;
}
