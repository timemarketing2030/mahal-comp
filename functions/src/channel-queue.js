// «مستني الرفع» لكل منصة: أول ما منتج أو تعديل يدخل عندها بيوصل إشعار لمسؤولها (channels[].owner)،
// ولو قعد settings.alerts.waitDays أيام (الافتراضي 3، و0 = من غير تصعيد) من غير رفع بيتصعّد لمدير قسم المنتجات.
// الحالة في config/queue_<منصة> = { entries: { <منتج>|new أو edit: { since, esc } } }، عشان كل حاجة تتبعت مرة واحدة.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { makeNotifier, makeClearer } from './notify.js';
import * as P from './products.js';

const WS = 'workspaces/mahal';
const NAME = { salla: 'سلة', woocommerce: 'ووكومرس', trendyol: 'ترينديول', noon: 'نون', amazon: 'أمازون' };
const FIELD = { name: 'الاسم', description: 'الوصف', images: 'الصور', price: 'السعر' };
const keyOf = x => `${x.item.id}|${x.s === 'edit' ? 'edit' : 'new'}`;

// prev = entries المحفوظة، list = P.waitingOn ← { entries, fresh, late }
export function queuePlan(prev = {}, list = [], now = new Date(), days = 3) {
  const entries = {}, fresh = [], late = [];
  for (const x of list) {
    const k = keyOf(x), was = prev[k], e = { since: was?.since || now.toISOString(), esc: !!was?.esc };
    if (!was) fresh.push(x);
    if (days > 0 && !e.esc && now - Date.parse(e.since) >= days * 864e5) { e.esc = true; late.push({ ...x, days: Math.floor((now - Date.parse(e.since)) / 864e5) }); }
    entries[k] = e;
  }
  return { entries, fresh, late };
}
// مين ياخد إيه: الجديد لمسؤول المنصة (ومن غير مسؤول: مدير القسم)، والمتأخر لمدير القسم ومعاه المسؤول.
// لو مفيش مدير قسم غير المسؤول نفسه بيروح لمدير النظام.
export function queueTo(members, brandId, owner) {
  const on = members.filter(m => m.email && !m.disabled), low = e => String(e || '').toLowerCase(), own = low(owner);
  const mgr = on.filter(m => m.brands?.[brandId]?.manager || m.brands?.[brandId]?.modules?.products === 'manager').map(m => low(m.email)).filter(e => e !== own);
  const up = mgr.length ? mgr : on.filter(m => m.isAdmin).map(m => low(m.email));
  const has = own && on.some(m => low(m.email) === own);
  return { fresh: has ? [own] : up, late: [...new Set([...(has ? [own] : []), ...up])] };
}
const lineOf = x => `${x.item.sku} ${x.item.name || ''}: ${x.s === 'edit' ? 'تعديل ' + (x.fields || []).map(f => FIELD[f] || f).join('، ') : x.s === 'prep' ? 'محتاج تجهيز' : 'جاهز للرفع'}${x.days ? ` (من ${x.days} يوم)` : ''}`;
const bodyOf = l => l.slice(0, 6).map(lineOf).join('\n') + (l.length > 6 ? `\n+${l.length - 6} كمان` : '');
// اللينك بيفتح التاب اللي فيه أول حاجة في الإشعار
export const linkOf = (brandId, ch, l, opts) => `#/${brandId}/channels/products:${ch}:${l[0].s === 'wait' ? 'ready' : l[0].s === 'prep' || l[0].fix ? 'prep' : P.isPrimary(ch, opts) || l[0].fields?.includes('price') ? 'diff' : 'ready'}`;

export async function runQueue(db, brandId, brand, members, now = new Date()) {
  const chs = P.liveChannels(brand);
  if (!chs.length) return [];
  const M = `${WS}/brands/${brandId}/m/products`;
  const items = (await db.collection(`${M}/items`).where('status', 'in', ['ready', 'live']).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(i => !i.deleted);
  const settings = (await db.doc(`${M}/config/settings`).get()).data() || {};
  const notify = makeNotifier(db, WS), clear = makeClearer(db, WS), out = [];
  for (const ch of chs) {
    const opts = { taxPct: ch === 'salla' ? 15 : 0, ...(settings.channels?.[ch] || {}), brandName: brand.name };
    // نسخة المنصة بتتقري بس لو فيه حاجة ممكن تكون مستنية (عشان القراية ماتزيدش)
    const maybe = items.some(i => P.wantsOn(i, ch, brand, opts) && ((!i.links?.[ch]?.ref && !i.listed?.[ch]) || i.perChannel?.[ch]?.pending || P.editedSince(i, ch, P.SRC_FIELDS).length));
    const remotes = maybe ? (await db.collection(`${M}/remote`).where('channel', '==', ch).get()).docs.map(d => d.data()) : [];
    const ref = db.doc(`${M}/config/queue_${ch}`), prev = (await ref.get()).data()?.entries || {};
    const list = maybe ? P.waitingOn(items, remotes, ch, brand, opts) : [];
    const { entries, fresh, late } = queuePlan(prev, list, now, P.toNum(settings.alerts?.waitDays) ?? 3);
    if (!list.length && !Object.keys(prev).length) continue;
    const to = queueTo(members, brandId, (brand.channels || []).find(c => c.type === ch)?.owner), nm = NAME[ch] || ch;
    await ref.set({ entries, at: now.toISOString() });
    const key = `pq:${brandId}:${ch}`;
    if (!list.length) { await clear(key); await clear(key + ':late'); }
    if (fresh.length) await notify(to.fresh, { type: 'products', key, title: `🛒 ${fresh.length} جديد مستني الرفع على ${nm}`, body: bodyOf(fresh), link: linkOf(brandId, ch, fresh, opts), brandId });
    if (late.length) await notify(to.late, { type: 'products', key: key + ':late', title: `⏰ ${late.length} مستني الرفع على ${nm} ولسه مااترفعش`, body: bodyOf(late), link: linkOf(brandId, ch, late, opts), brandId });
    out.push({ ch, waiting: list.length, fresh: fresh.length, late: late.length });
  }
  return out;
}

export const productsQueue = onSchedule({ region: 'europe-west1', schedule: 'every 30 minutes', timeoutSeconds: 300, memory: '512MiB' }, async () => {
  const db = getFirestore('mahal');
  const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
  for (const b of (await db.collection(`${WS}/brands`).get()).docs) {
    const x = b.data();
    if (x.archived || !x.modules?.products?.enabled) continue;
    try { const r = await runQueue(db, b.id, x, members); if (r.some(y => y.fresh || y.late)) console.log('productsQueue', b.id, JSON.stringify(r)); }
    catch (e) { console.warn('productsQueue', b.id, e.message); }
  }
});
