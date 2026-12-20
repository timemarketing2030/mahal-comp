// البلوجرز والمؤثرين (السيرفر): مبيعات أكواد الخصم من الطلبات، ونزول التعاون المدفوع في الحسابات، والباك أب للشيت.
// الحسابات نفسها في influencers-model.js (نسخة من src/modules/influencers/model.js).
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { relayCall } from './salla-http.js';
import * as M from './influencers-model.js';

const WS = 'workspaces/mahal';
const db = () => getFirestore('mahal');
const ORDERS_DAYS = 400; // الأكواد بتتحسب من طلبات آخر ~سنة

async function roleOf(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db().doc(`${WS}/members/${email}`).get()).data();
  const role = (m?.isAdmin || m?.isOwner) ? 'manager' : m?.brands?.[brandId]?.modules?.influencers;
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على البلوجرز.');
  return role;
}

// كتالوج المنتجات للاختيار في التعاون: الاسم والكود والسعر والتكلفة (من تكلفة المنتجات، وبعدين جدول الحسابات بالكود)
async function catalog(brandId) {
  const D = db(), B = `${WS}/brands/${brandId}`;
  const [items, pc, ac] = await Promise.all([D.collection(`${B}/m/products/items`).get(), D.collection(`${B}/m/products/costs`).get(), D.collection(`${B}/m/accounting/costs`).get()]);
  const byId = new Map(pc.docs.map(d => [d.id, d.data().cost]));
  const bySku = new Map(ac.docs.map(d => [String(d.data().sku || d.id).trim().toLowerCase(), d.data().cost]));
  return items.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => !x.deleted && (x.sku || x.name)).map(x => ({
    sku: x.sku || '', name: x.name || '', price: M.n(x.salePrice) || M.n(x.price) || null,
    cost: M.n(byId.get(x.id)) || M.n(bySku.get(String(x.sku || '').trim().toLowerCase())) || null,
  }));
}

async function refresh(brandId, { force = false, quick = false } = {}) {
  const D = db(), B = `${WS}/brands/${brandId}`, I = `${B}/m/influencers`;
  const brand = (await D.doc(B).get()).data();
  if (!brand) throw new Error('البراند مش موجود.');
  const [pSnap, cSnap, bSnap] = await Promise.all([D.collection(`${I}/people`).get(), D.collection(`${I}/collabs`).get(), D.doc(`${I}/stats/backup`).get()]);
  const people = pSnap.docs.map(d => ({ id: d.id, ...d.data() })), collabs = cSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const last = bSnap.data() || {};
  // منتجات التعاون اللي تكلفتها مااتكتبتش: من الكتالوج بالكود
  if (collabs.some(c => (c.products || []).some(p => p.sku && (p.cost == null || p.cost === '')))) {
    const cat = new Map((await catalog(brandId).catch(() => [])).map(x => [x.sku.trim().toLowerCase(), x.cost]));
    for (const c of collabs) for (const p of c.products || []) if (p.sku && (p.cost == null || p.cost === '')) p.cost = cat.get(String(p.sku).trim().toLowerCase()) ?? null;
  }

  // 1) مبيعات الأكواد
  const codes = [...new Set(collabs.filter(c => !c.deleted && c.couponCode).map(c => M.code(c.couponCode)))];
  let stats = (await D.doc(`${I}/stats/coupons`).get()).data() || {};
  if (codes.length && !quick) {
    const since = new Date(Date.now() - ORDERS_DAYS * 864e5).toISOString();
    const os = await D.collection(`${B}/orders`).where('createdAt', '>=', since).select('status', 'total', 'coupons', 'createdAt').get();
    stats = { codes: M.couponStatsFrom(os.docs.map(d => d.data()), codes), at: new Date().toISOString(), orders: os.size };
    await D.doc(`${I}/stats/coupons`).set(stats);
  }

  // 2) التعاون المدفوع ← مصروف تسويق في الحسابات (إلا لو البراند قافل ده)
  let expenses = 0;
  if (!brand.modules?.influencers?.noAccounting) {
    const batch = D.batch();
    for (const c of collabs) {
      if (!c.paid && !c.deleted && c.stage !== 'cancelled') continue; // مالوش مصروف ومااتعملّوش قبل كده
      const e = M.expenseFor(c, stats);
      batch.set(D.doc(`${B}/m/accounting/expenses/${e.id}`), { ...e.data, at: new Date().toISOString(), by: 'influencers' }, { merge: true });
      expenses++;
    }
    if (expenses) await batch.commit();
  }

  // 3) الباك أب: لو فيه تغيير من آخر مرة (أو طلب يدوي)
  const changed = [...people, ...collabs].some(x => (x.at || '') > (last.at || '')) || (stats.at || '') > (last.at || '');
  let backup = null;
  if ((force || changed) && !quick) {
    const sheetId = brand.storage?.sheet?.id;
    if (!sheetId) backup = { ok: false, error: 'شيت الباك أب للبراند ده لسه مااتعملش.' };
    else {
      try {
        const r = await relayCall({ action: 'backupTabs', sheetId, tabs: M.backupTabs(people, collabs, stats) });
        backup = r?.ok ? { ok: true } : { ok: false, error: r?.error || 'الوسيط ماردّش صح. (اتأكد إن إضافة backupTabs اتحطت في الوسيط)' };
      } catch (e) { backup = { ok: false, error: e.message }; }
    }
    backup = { ...backup, error: backup.error || null, at: new Date().toISOString(), people: people.filter(p => !p.deleted).length, collabs: collabs.filter(c => !c.deleted).length };
    await D.doc(`${I}/stats/backup`).set(backup);
  }
  return { codes: codes.length, expenses, backup };
}

export const influencersCatalog = onCall({ region: 'europe-west1', timeoutSeconds: 60, memory: '512MiB' }, async req => {
  const { brandId } = req.data || {};
  await roleOf(req.auth, brandId);
  return { items: await catalog(brandId) };
});

// بعد كل حفظ (المتصفح بينادي) + مرة كل يوم: أكواد الخصم + الحسابات + الباك أب (لو فيه تغيير)
export const influencersRefresh = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, async req => {
  const { brandId, force = false, quick = false } = req.data || {};
  const role = await roleOf(req.auth, brandId);
  if (force && role !== 'manager') throw new HttpsError('permission-denied', 'الباك أب اليدوي لمدير القسم.');
  try { return await refresh(brandId, { force, quick }); } catch (e) { throw new HttpsError('internal', e.message); }
});

// كل يوم الساعة 3 الفجر (الرياض): أكواد الخصم + الحسابات + الباك أب (لو فيه تغيير) لكل براند القسم متفعّل فيه
export const influencersDaily = onSchedule({ region: 'europe-west1', schedule: 'every day 03:00', timeZone: 'Asia/Riyadh', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const brands = await db().collection(`${WS}/brands`).get();
  for (const b of brands.docs) {
    if (b.data().modules?.influencers?.enabled !== true || b.data().archived) continue;
    try { console.log('influencersDaily', b.id, JSON.stringify(await refresh(b.id))); } catch (e) { console.warn('influencersDaily', b.id, e.message); }
  }
});
