// التجميعات: كل طلب بيتصدر من المنصة بيدخل التجميعة المفتوحة لقناته (سلة لوحدها، أمازون لوحدها).
// التجميعة بتفضل مفتوحة لحد ما حد يدوس «اتبعتت»، وأي طلب يتصدر بعدها يبدأ تجميعة جديدة.
// الملفات بتتعمل من السيرفر وقت الطلب: البوليصات PDF واحد بنفس ترتيب الطلبات، والفواتير بيانات بتتطبع في المتصفح.
import { PDFDocument } from 'pdf-lib';
import { FieldValue } from 'firebase-admin/firestore';
import { relay, salla } from './salla-issue.js';
import { resolveSecret } from './sync.js';

// روابط البوليصة العامة حسب منصة شركة الشحن (معرفة عن الشركة نفسها مش عن براند). البراند يقدر يزوّد من «قواعد الشغل».
// السطر: كلمة من اسم الشركة => رابط فيه {tracking}
export const KNOWN_LABELS = 'سحاب|sahab|logestechs => https://media.logestechs.com/359/{tracking}_report.pdf';

export function labelUrlFor(courier, tracking, extra = '') {
  if (!tracking) return null;
  const lines = [String(extra || ''), KNOWN_LABELS].join('\n').split(/\n+/).map(l => l.trim()).filter(Boolean);
  for (const l of lines) {
    const [k, url] = l.split('=>').map(s => (s || '').trim());
    if (!k || !url) continue;
    try { if (new RegExp(k, 'i').test(String(courier || ''))) return url.replace(/\{tracking\}/g, encodeURIComponent(tracking)); } catch { /* كلمة غلط في القاعدة */ }
  }
  return null;
}

// رقم البوليصة من سجل الطلب (سلة بتكتب «… برقم شحنة (100576156528)» لما الشركة تصدر)، لأن تطبيقنا مالوش صلاحية الشحنات
export function trackingFromHistory(list) {
  for (const h of list || []) {
    const m = String(h?.note || '').match(/(?:رقم شحنة|رقم الشحنة|رقم البوليصة|tracking)[^\d]{0,6}(\d{6,})/i);
    if (m) return { tracking: m[1], courier: String(h?.created_by?.name || '').trim() };
  }
  return null;
}

const riyadh = d => new Date(d.getTime() + 3 * 36e5);
const bundleId = (channel, d = new Date()) => { const r = riyadh(d).toISOString(); return `${channel}-${r.slice(0, 10).replace(/-/g, '')}-${r.slice(11, 16).replace(':', '')}`; };

export async function addToBundle(db, WS, brandId, channel, items, by) {
  if (!items?.length) return null;
  const col = db.collection(`${WS}/brands/${brandId}/bundles`);
  const open = (await col.where('status', '==', 'open').where('channel', '==', channel).limit(1).get()).docs[0];
  const ref = open ? open.ref : col.doc(bundleId(channel));
  const rows = items.map(i => ({ ref: String(i.ref), id: i.id || null, customer: i.customer || '', city: i.city || '', courier: i.courier || '', total: i.total || 0, items: i.items || null, gift: !!i.gift, at: new Date().toISOString() }));
  if (open) await ref.update({ orders: FieldValue.arrayUnion(...rows), updatedAt: new Date() });
  else await ref.set({ id: ref.id, brandId, channel, status: 'open', orders: rows, createdAt: new Date(), updatedAt: new Date(), by: by || null });
  return ref.id;
}

export async function listBundles(db, WS, brandId) {
  const s = await db.collection(`${WS}/brands/${brandId}/bundles`).orderBy('createdAt', 'desc').limit(15).get();
  return s.docs.map(d => { const b = d.data(); return { id: d.id, channel: b.channel, status: b.status, n: (b.orders || []).length, orders: b.orders || [], createdAt: b.createdAt?.toDate?.()?.toISOString() || null, sentAt: b.sentAt?.toDate?.()?.toISOString() || null, sentBy: b.sentBy || null }; });
}

export async function closeBundle(db, WS, brandId, id, by) {
  const ref = db.doc(`${WS}/brands/${brandId}/bundles/${id}`);
  const b = (await ref.get()).data();
  if (!b) throw new Error('التجميعة مش موجودة');
  await ref.update({ status: 'sent', sentAt: new Date(), sentBy: by || null });
  return { ok: true };
}

async function sallaCtx(db, WS, brandId) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) throw new Error('سلة مش متوصلة للبراند ده');
  return { r: await relay(), token: sec.accessToken };
}

// رقم البوليصة وشركتها لكل طلب في التجميعة (وبيتحفظوا عشان المرة الجاية ماتسألش سلة تاني)
async function fillTracking(db, WS, brandId, b, ctx) {
  let changed = false;
  for (const o of b.orders) {
    if (o.tracking || !o.id) continue;
    const h = await salla(ctx.r, ctx.token, 'get', `orders/${o.id}/histories`).catch(() => null);
    const t = trackingFromHistory(h?.body?.data);
    if (t) { o.tracking = t.tracking; if (t.courier) o.courier = t.courier; changed = true; }
  }
  if (changed) await db.doc(`${WS}/brands/${brandId}/bundles/${b.id}`).update({ orders: b.orders });
}

export async function bundleLabels(db, WS, brandId, id, rules = {}) {
  const b = (await db.doc(`${WS}/brands/${brandId}/bundles/${id}`).get()).data();
  if (!b) throw new Error('التجميعة مش موجودة');
  b.id = id;
  if (b.channel === 'salla') await fillTracking(db, WS, brandId, b, await sallaCtx(db, WS, brandId));
  const out = await PDFDocument.create(), missing = [];
  for (const o of b.orders) {
    const url = labelUrlFor(o.courier, o.tracking, rules.labelUrls);
    if (!url) { missing.push(`${o.ref}: ${o.tracking ? 'مش عارف رابط بوليصة «' + (o.courier || 'الشركة') + '»' : 'البوليصة لسه ماطلعتش'}`); continue; }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const src = await PDFDocument.load(Buffer.from(await res.arrayBuffer()), { ignoreEncryption: true });
      for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
    } catch (e) { missing.push(`${o.ref}: الملف ماتحمّلش (${String(e.message || e).slice(0, 60)})`); }
  }
  const pages = out.getPageCount();
  return { name: `${b.orders.length} بوليصات ${b.channel === 'salla' ? 'سلة' : b.channel}.pdf`, pages, missing, pdf: pages ? Buffer.from(await out.save()).toString('base64') : null };
}

// بيانات الفواتير (الفاتورة الضريبية من سلة + أصناف الطلب) والمتصفح بيطبعها بنفس ترتيب الطلبات
export async function bundleInvoices(db, WS, brandId, id) {
  const b = (await db.doc(`${WS}/brands/${brandId}/bundles/${id}`).get()).data();
  if (!b) throw new Error('التجميعة مش موجودة');
  if (b.channel !== 'salla') return { invoices: [], missing: ['فواتير القناة دي لسه مش من المنصة'] };
  const ctx = await sallaCtx(db, WS, brandId), invoices = [], missing = [];
  for (const o of b.orders) {
    if (!o.id) { missing.push(o.ref + ': مالوش رقم في سلة'); continue; }
    const [iv, d] = await Promise.all([
      salla(ctx.r, ctx.token, 'get', `orders/invoices?order_id=${o.id}`).catch(() => null),
      salla(ctx.r, ctx.token, 'get', `orders/${o.id}`).catch(() => null)]);
    const inv = (iv?.body?.data || [])[0], od = d?.body?.data || {};
    if (!inv) { missing.push(o.ref + ': سلة لسه ماعملتش الفاتورة'); continue; }
    const c = od.customer || {};
    invoices.push({
      ref: o.ref, number: inv.invoice_number, type: inv.type || 'فاتورة ضريبية', date: inv.date, payment: inv.payment_method,
      customer: { name: c.full_name || [c.first_name, c.last_name].filter(Boolean).join(' '), phone: String((c.mobile_code || '') + (c.mobile || '')), city: c.city || o.city || '' },
      items: (od.items || o.items || []).map(i => ({ name: i.name, qty: i.quantity ?? i.qty ?? 1, price: i.amounts?.total?.amount ?? i.price?.amount ?? null })),
      subTotal: inv.sub_total?.amount, shipping: inv.shipping_cost?.amount, discount: inv.discount?.amount, taxPct: inv.tax?.percent, tax: inv.tax?.amount?.amount, total: Math.round((inv.total?.amount || 0) * 100) / 100,
      at: od.date?.date || null,
    });
  }
  return { invoices, missing };
}

// الطلبات اللي اتصدرت من المنصة (سجل salla_issue) في آخر أيام ومش في أي تجميعة بتدخل التجميعة المفتوحة
export async function collectIssued(db, WS, brandId, by, days = 3) {
  const since = new Date(Date.now() - days * 864e5);
  const ev = await db.collection(`${WS}/events`).where('at', '>=', since).limit(3000).get(); // فلتر النوع هنا عشان مانحتاجش فهرس مركّب
  const refs = new Set();
  for (const d of ev.docs) { const e = d.data(); if (e.type !== 'salla_issue' || e.brandId !== brandId) continue; for (const r of e.result || []) if (r.ok) refs.add(String(r.ref)); }
  const bs = await db.collection(`${WS}/brands/${brandId}/bundles`).where('createdAt', '>=', new Date(since.getTime() - 864e5)).get();
  for (const d of bs.docs) for (const o of d.data().orders || []) refs.delete(String(o.ref));
  if (!refs.size) return { added: 0 };
  const items = [];
  for (const ref of refs) {
    const q = await db.collection(`${WS}/brands/${brandId}/orders`).where('number', '==', ref).limit(1).get();
    const o = q.docs[0]?.data() || {};
    const id = o.externalId || String(q.docs[0]?.id || '').replace(/^salla_/, '');
    items.push({ ref, id: id || null, customer: o.customer?.name || '', city: o.customer?.city || '', total: o.total || 0, items: (o.items || []).slice(0, 8).map(i => ({ name: i.name, qty: i.qty })), gift: !!o.checks?.gift });
  }
  const id = await addToBundle(db, WS, brandId, 'salla', items, by);
  return { added: items.length, id };
}
