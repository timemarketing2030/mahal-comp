// التجميعات: كل طلب بيتصدر من المنصة بيدخل التجميعة المفتوحة لقناته (سلة لوحدها، أمازون لوحدها).
// التجميعة بتفضل مفتوحة لحد ما حد يدوس «اتبعتت»، وأي طلب يتصدر بعدها يبدأ تجميعة جديدة.
// الملفات بتتعمل من السيرفر وقت الطلب: البوليصات PDF واحد بنفس ترتيب الطلبات، والفواتير بيانات بتتطبع في المتصفح.
import { PDFDocument } from 'pdf-lib';
import { courierOf, relay, salla, isTarget, addrOf, withShipments } from './salla-issue.js';
import { spGet, spPost, AMAZON, amazonShipmentBody, amazonRecipient } from './marketplaces.js';
import { GEO_DEF, WRONG_DEF, loadRules } from './rules.js';
import { wooInvoice } from './woo-invoice.js';
import { cleanInvoice, taxReady } from './invoice-model.js';
import { issueInvoice, issuedInvoice, loadTemplate, composeInvoice, saveParts, loadParts } from './invoice-store.js';
import { addInvoice } from './invoice-pages.js';
import { resolveSecret } from './sync.js';
import { aramexCreate, aramexCities } from './aramex.js';
import { logestechsCity, logestechsCreate, logestechsLabel, storeShipment, storeMeta, cityError, courierName } from './logestechs.js';
import { wooGet, WOO_UA } from './woo-http.js';
import { payNeed, noteKey, noteHold, deskHold, CH_NAME, matchCity, missingOf, unswap, swapNote, fromGaps, cleanPhone, channelHold, channelRules, noLabelYet, carrierOf, CARRIERS } from './channel-issue-model.js';
import { packState } from './packing.js';
import { handoffMap, handoffTasks } from './handoff.js';
import { orderLines } from './order-lines.js';
import { pickupChecks, sallaOrderUrl } from './normalize/salla.js';
import { slimItems, withOpts } from './item-options.js';
import { bundleNamer } from './item-names.js';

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
    if (!m) continue;
    // الشركة من نص السجل نفسه: ساعات اللي بيكتب السطر هو المتجر مش الشركة («… لشركة الشحن سمسا رقم الشحنة …»)
    const by = String(h?.created_by?.name || '').trim(), named = String(h.note).match(/شركة الشحن\s+([^(\d][^\d]*?)\s+(?:رقم|برقم)/);
    return { tracking: m[1], courier: by && h.note.includes(by) ? by : named ? named[1].trim() : '' };
  }
  return null;
}


// ليه بوليصة الطلب ماطلعتش أو طلعت غلط؟ (خبرة الإصدار بالمتصفح: الكود الجغرافي، والشركة الغلط)
const GEO_RE = /الكود الجغرافي|كود جغرافي|geo.?code|العنوان الوطني|short.?address|national.?address/i;
const FAIL_RE = /فشل|تعذر|تعذّر|خطأ|رفض|مرفوض|error|failed|invalid/i;
export function diagnose(histories, courier, rules = {}) {
  if (courier && !isTarget(courier, rules) && rules.convertMatch) {
    let re = null; try { re = new RegExp(rules.convertMatch, 'i'); } catch { /* قاعدة غلط */ }
    if (re && re.test(courier)) return { kind: 'wrong', msg: `البوليصة طلعت على «${courier}» والمفروض ${rules.convertToName || 'الشركة البديلة'}. ${rules.wrongLabelSteps || WRONG_DEF}` };
  }
  const notes = (histories || []).map(h => String(h?.note || h?.comment || '')).filter(Boolean);
  const geo = notes.find(n => GEO_RE.test(n));
  if (geo) return { kind: 'geo', msg: `شركة الشحن رفضت العنوان (الكود الجغرافي / العنوان الوطني). ${rules.geoFixSteps || GEO_DEF}` };
  const fail = notes.find(n => FAIL_RE.test(n) && /بوليص|شحن|shipping|policy/i.test(n));
  if (fail) return { kind: 'fail', msg: 'المتجر رفض إصدار البوليصة: ' + fail.slice(0, 160) };
  return null;
}

const riyadh = d => new Date(d.getTime() + 3 * 36e5);
export const bundleId = (channel, d = new Date()) => { const r = riyadh(d).toISOString(); return `${channel}-${r.slice(0, 10).replace(/-/g, '')}-${r.slice(11, 16).replace(':', '')}`; };

export const bundleRow = i => ({ ref: String(i.ref), id: i.id || null, customer: i.customer || '', city: i.city || '', courier: i.courier || '', total: i.total || 0, items: i.items || null, gift: !!i.gift, admin: i.admin || null, at: new Date().toISOString(),
  ...(i.pickup ? { pickup: true, paid: !!i.paid, due: i.paid ? 0 : i.due || 0, courier: '' } : {}),
  ...(i.label ? { tracking: i.label.tracking, labelUrl: i.label.labelUrl || null, checked: true, ...(i.label.via ? { via: i.label.via } : {}) } : {}) }); // بوليصة طلعت من المنصة نفسها

export async function addToBundle(db, WS, brandId, channel, items, by) {
  if (!items?.length) return null;
  const col = db.collection(`${WS}/brands/${brandId}/bundles`);
  // عند المجهز خلاص من غير بوليصة (اتبعتت ناقصة) واتصدر تاني: بوليصته بتظهر في نفس التجميعة عنده، فمايتكررش في واحدة جديدة
  const sent = channel === 'salla' ? (await col.where('createdAt', '>=', new Date(Date.now() - 14 * 864e5)).get()).docs.filter(d => d.data().pack && d.data().pack.status !== 'done') : [];
  const there = new Map(sent.flatMap(d => (d.data().orders || []).filter(o => noLabelYet(channel, o)).map(o => [String(o.ref), d.id])));
  const rows = items.map(bundleRow).filter(o => !there.has(o.ref)), refs = new Set(rows.map(o => o.ref)), at = new Date();
  if (!rows.length) return there.get(String(items[0].ref));
  // الطلب بسطر واحد: لو كان في التجميعة استلام من الفرع واتقلب توصيل (أو بوليصته اتعادت)، السطر الجديد بياخد مكان القديم
  return db.runTransaction(async tx => {
    const open = (await tx.get(col.where('status', '==', 'open').where('channel', '==', channel).limit(1))).docs[0];
    const ref = open ? open.ref : col.doc(bundleId(channel));
    if (open) tx.update(ref, { orders: [...(open.data().orders || []).filter(o => !refs.has(String(o.ref))), ...rows], updatedAt: at });
    else tx.set(ref, { id: ref.id, brandId, channel, status: 'open', orders: rows, createdAt: at, updatedAt: at, by: by || null });
    return ref.id;
  });
}

// أرقام الطلبات اللي في تجميعات آخر شهرين (المفتوحة واللي اتبعتت)
export async function bundledRefs(db, WS, brandId, days = 60) {
  const cut = new Date(Date.now() - days * 864e5), [s, p] = await Promise.all([db.collection(`${WS}/brands/${brandId}/bundles`).where('createdAt', '>=', cut).get(),
    db.collection(`${WS}/brands/${brandId}/pickups`).where('at', '>=', cut.toISOString()).get()]); // والاستلام من الفرع اللي عند المحل (pickups.js)
  return new Set([...s.docs.flatMap(d => (d.data().orders || []).map(o => String(o.ref))), ...p.docs.map(d => d.id)]);
}

export async function listBundles(db, WS, brandId) {
  const s = await db.collection(`${WS}/brands/${brandId}/bundles`).orderBy('createdAt', 'desc').limit(40).get();
  const named = await bundleNamer(db, `${WS}/brands/${brandId}`, s.docs.map(d => d.data()));
  return s.docs.map(d => { const b = named(d.data()); return { id: d.id, channel: b.channel, status: b.status, n: (b.orders || []).length, orders: b.orders || [], createdAt: b.createdAt?.toDate?.()?.toISOString() || null, sentAt: b.sentAt?.toDate?.()?.toISOString() || null, sentBy: b.sentBy || null, pack: packState(b) }; });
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
async function fillTracking(db, WS, brandId, b, ctx, rules = {}) {
  let changed = false;
  for (const o of b.orders) {
    if (!o.id || o.pickup || (o.tracking && o.checked)) continue;
    const h = await salla(ctx.r, ctx.token, 'get', `orders/${o.id}/histories`).catch(() => null);
    const list = h?.body?.data || [];
    const t = trackingFromHistory(list);
    if (t) { o.tracking = t.tracking; if (t.courier) o.courier = t.courier; }
    const d = diagnose(t ? [] : list, t ? o.courier : null, rules);
    o.problem = d ? d.msg : null; o.problemKind = d ? d.kind : null; o.checked = !!t && !d;
    o.admin = sallaOrderUrl(o.id) || o.admin || null;
    changed = true;
  }
  // بنكتب بيانات البوليصة بس فوق آخر نسخة: ممكن طلب يكون دخل التجميعة لوحده وإحنا بنسأل سلة
  if (changed) { const ref = db.doc(`${WS}/brands/${brandId}/bundles/${b.id}`), got = new Map(b.orders.map(o => [String(o.ref), o]));
    await db.runTransaction(async tx => {
      const cur = (await tx.get(ref)).data()?.orders || [];
      tx.update(ref, { orders: cur.map(o => { const g = got.get(String(o.ref)); if (!g || o.pickup) return o;
        const { tracking, courier, problem, problemKind, checked, admin } = g; return { ...o, ...Object.fromEntries(Object.entries({ tracking, courier, problem, problemKind, checked, admin }).filter(([, v]) => v !== undefined)) }; }) });
    }); }
}

// ملف البوليصة اللي سلة عملته للطلب (لأي شركة شحن): https://cdn.salla.sa/shipping-policy/….pdf
const SALLA_LABEL = /https:\/\/cdn\.salla\.sa\/shipping-policy\/[\w.-]+\.pdf/i;
export const isSallaLabel = u => new RegExp(`^${SALLA_LABEL.source}$`, 'i').test(String(u || ''));
export const findLabelUrl = data => JSON.stringify(data ?? '').match(SALLA_LABEL)?.[0]
  || (Array.isArray(data) ? data : []).filter(s => s?.type !== 'return').map(s => (typeof s?.label === 'string' ? s.label : s?.label?.url)).find(u => /^https:\/\//.test(u || '')) || null;
// من شحنة الطلب الأول، ولو مش فيها أمر «طباعة البوليصة» مرة واحدة بس لكل طلب
export async function sallaLabel(call, o) {
  const s = await call('get', `orders/${o.id}/shipments`).catch(() => null), ships = s?.status < 300 && Array.isArray(s.body?.data) ? s.body.data : [];
  let url = findLabelUrl(ships);
  if (!url && !o.noLabel) url = findLabelUrl((await call('post', 'orders/actions', { operations: [{ action_name: 'print_shipping_policy' }], filters: { order_ids: [o.id] } }).catch(() => null))?.body);
  return { url, courier: courierOf({ shipments: ships }) };
}
// تعديل سطور في التجميعة فوق آخر نسخة منها
async function patchRows(db, ref, patch) {
  return db.runTransaction(async tx => {
    const cur = (await tx.get(ref)).data()?.orders || [];
    if (!cur.some(o => patch.has(String(o.ref)) && !o.pickup)) return false;
    tx.update(ref, { orders: cur.map(o => (o.pickup || !patch.has(String(o.ref)) ? o : { ...o, ...patch.get(String(o.ref)) })) });
    return true;
  });
}
// رابط بوليصة بإيد اللي بيجهّز، لو سلة ماادتهوش للمنصة
export async function setLabel(db, WS, brandId, id, orderRef, url) {
  const u = String(url || '').trim();
  if (!isSallaLabel(u)) throw new Error('ده مش رابط بوليصة من سلة. افتح الطلب في سلة، دوس «طباعة بوليصة الشحن»، وانسخ رابط الملف اللي هيفتح.');
  if (!await patchRows(db, db.doc(`${WS}/brands/${brandId}/bundles/${id}`), new Map([[String(orderRef), { labelUrl: u, noLabel: false }]]))) throw new Error('الطلب مش في التجميعة دي');
  return { ok: true };
}

export async function bundleLabels(db, WS, brandId, id, rules = {}) {
  const b = (await db.doc(`${WS}/brands/${brandId}/bundles/${id}`).get()).data();
  if (!b) throw new Error('التجميعة مش موجودة');
  b.id = id;
  if (b.channel === 'salla') {
    const ctx = await sallaCtx(db, WS, brandId), patch = new Map();
    await fillTracking(db, WS, brandId, b, ctx, rules);
    // شركة مالهاش رابط معروف: الملف من سلة نفسها، وبيتحفظ في التجميعة
    for (const o of b.orders.filter(o => o.id && !o.pickup && o.tracking && !o.labelUrl && !labelUrlFor(o.courier, o.tracking, rules.labelUrls))) {
      const l = await sallaLabel((m, p, body) => salla(ctx.r, ctx.token, m, p, body), o);
      if (l.courier) o.courier = l.courier;
      if (l.url) o.labelUrl = l.url;
      const known = l.url || labelUrlFor(o.courier, o.tracking, rules.labelUrls);
      patch.set(String(o.ref), { courier: o.courier || '', noLabel: !known, ...(l.url ? { labelUrl: l.url } : {}) });
    }
    if (patch.size) await patchRows(db, db.doc(`${WS}/brands/${brandId}/bundles/${id}`), patch);
  }
  const lt = b.orders.some(o => o.via === 'logestechs') ? await carrierSecret(db, WS, (await db.doc(`${WS}/brands/${brandId}`).get()).data(), 'logestechs').catch(() => null) : null;
  const out = await PDFDocument.create(), missing = [];
  const ship = b.orders.filter(o => !o.pickup); // الاستلام من الفرع مالوش بوليصة
  for (const o of ship) {
    if (o.problem) { missing.push(`${o.ref}: ${o.problem}`); if (o.problemKind !== 'wrong') continue; }
    const url = (lt && o.via === 'logestechs' && o.tracking && await logestechsLabel(lt, o.tracking).catch(() => null)) || o.labelUrl || labelUrlFor(o.courier, o.tracking, rules.labelUrls);
    if (!url) { missing.push(`${o.ref}: ${o.tracking && b.channel !== 'salla' ? 'رابط ملف البوليصة مارجعش من شركة الشحن. اطبعها من موقعها برقم ' + o.tracking : o.tracking ? 'سلة ماادتش المنصة ملف بوليصة «' + (o.courier || 'الشركة') + '». حط رابطه من التجميعة' : 'البوليصة لسه ماطلعتش'}`); continue; }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const src = await PDFDocument.load(Buffer.from(await res.arrayBuffer()), { ignoreEncryption: true });
      for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
    } catch (e) { missing.push(`${o.ref}: الملف ماتحمّلش (${String(e.message || e).slice(0, 60)})`); }
  }
  const pages = out.getPageCount();
  return { name: `${ship.length} بوليصات ${CH_NAME[b.channel] || b.channel}.pdf`, pages, missing, waiting: ship.filter(o => noLabelYet(b.channel, o)).map(o => String(o.ref)), pdf: pages ? Buffer.from(await out.save()).toString('base64') : null };
}

// فواتير متجر ووكومرس من الطلب نفسه في المتجر. اللي معاه فاتورة خلاص مابيتجابش، إلا العادية لو بيانات الضريبة اتكتبت بعدها
async function wooInvoices(db, WS, brandId, b, by) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {}, rules = await loadRules(db, WS, brandId), missing = [], invoices = [];
  const saved = cleanInvoice(brand.invoice || {}), ready = taxReady(saved);
  const inv = { ...saved, name: saved.name || brand.name || '', phone: saved.phone || rules.shipFromPhone || '', address: saved.address || rules.shipFromLine || '' };
  const woo = await wooAccess(db, WS, (brand.channels || []).find(c => c.type === 'woocommerce' && c.status === 'live'));
  if (!woo) throw new Error('المتجر مش متوصل، فماقدرناش نجيب بيانات الفاتورة');
  const pics = new Map(), pic = u => { if (!pics.has(u)) pics.set(u, imgData(u, 1.5e6)); return pics.get(u); };
  for (const row of (b.orders || []).filter(o => !o.invoice || (ready && o.invoiceKind === 'plain'))) {
    try {
      const q = await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', 'woocommerce').where('number', '==', String(row.ref)).limit(1).get();
      const o = (await wooGet(`${woo.url}/${encodeURIComponent(q.docs[0]?.data().externalId || row.ref)}`, woo.H)).body;
      if (['cancelled', 'refunded', 'failed'].includes(o.status)) { missing.push(`${row.ref}: الطلب ملغي أو راجع على المتجر، فماتعملوش فاتورة`); continue; }
      const x = await issueInvoice(db, WS, brandId, inv, wooInvoice(o, row), by);
      if (x.items.length <= PIC_ITEMS && !inv.hide.includes('images')) for (const i of x.items) i.img = await pic(i.imgUrl);
      invoices.push(x);
    } catch (e) { missing.push(`${row.ref}: بيانات الفاتورة ماجتش (${String(e.message || e).slice(0, 100)})`); }
  }
  return { invoices, missing };
}
// ملف فاتورة طلب واحد (لتفاصيل الطلب في المنصة)
export async function orderInvoice(db, WS, brandId, channel, ref) {
  const d = invDoc(db, WS, brandId, channel, ref), m = (await d.get()).data();
  if (!m) return { pdf: null };
  return { pdf: (await loadParts(d, m)).toString('base64'), name: `فاتورة ${ref}.pdf`, number: m.kind === 'tax' ? (await issuedInvoice(db, WS, brandId, channel, ref))?.number || null : null };
}

// بيانات الفواتير (الفاتورة الضريبية من سلة + أصناف الطلب) والمتصفح بيطبعها بنفس ترتيب الطلبات
export async function bundleInvoices(db, WS, brandId, id, by = null) {
  const b = (await db.doc(`${WS}/brands/${brandId}/bundles/${id}`).get()).data();
  if (!b) throw new Error('التجميعة مش موجودة');
  if (b.channel === 'woocommerce') return wooInvoices(db, WS, brandId, b, by);
  if (b.channel !== 'salla') return { invoices: [], missing: ['فواتير القناة دي لسه مش من المنصة'] };
  const ctx = await sallaCtx(db, WS, brandId), invoices = [], missing = [];
  // بيانات البائع من المتجر نفسه (الاسم واللوجو والرقم الضريبي) عشان الفاتورة تبقى شبه فاتورة المتجر
  const st = (await salla(ctx.r, ctx.token, 'get', 'store/info').catch(() => null))?.body?.data || {};
  const seller = { name: st.name || '', vat: String(st.tax_number || st.licenses?.tax_number || st.vat_number || ''), cr: String(st.commercial_number || st.licenses?.commercial_number || ''),
    logo: await imgData(st.avatar || st.logo || ''), domain: st.domain || '', email: st.email || '', phone: '', country: 'السعودية', city: '', address: '' };
  // «مصدرة من»: عنوان الفرع الافتراضي (زي فاتورة المتجر)
  try {
    const br = (await salla(ctx.r, ctx.token, 'get', 'branches?per_page=50'))?.body?.data || [];
    const d0 = br.find(x => x.is_default) || br[0];
    const bd = d0 ? (await salla(ctx.r, ctx.token, 'get', `branches/${d0.id}`).catch(() => null))?.body?.data || d0 : null;
    if (bd) {
      const nm = v => (typeof v === 'object' ? v?.name : v) || '';
      seller.city = nm(bd.city); seller.country = nm(bd.country) || seller.country;
      seller.address = [bd.address_description || bd.address || '', nm(bd.district) || '', bd.street || '', bd.building_number || '', bd.postal_code || ''].filter(Boolean).join(', ');
      const ct = bd.contacts || {};
      seller.phone = [ct.phone || bd.phone || '', ct.whatsapp || ct.mobile || ''].filter(Boolean).join(' / ');
    }
  } catch { /* الفرع مش متاح */ }
  const thumbs = new Map();
  // صورة المنتج: تفاصيل الطلب الجديدة (light) مافيهاش الأصناف، فبنجيبها من المنتج نفسه بالـ product_id
  const pthumbs = new Map();
  const productThumb = async pid => {
    if (!pid) return '';
    if (!pthumbs.has(pid)) { const p = (await salla(ctx.r, ctx.token, 'get', `products/${pid}`).catch(() => null))?.body?.data || {};
      pthumbs.set(pid, p.thumbnail || p.main_image || p.images?.[0]?.url || p.images?.[0]?.image || ''); }
    return pthumbs.get(pid);
  };
  const thumb = async u => { if (!u) return null; if (!thumbs.has(u)) thumbs.set(u, await imgData(u, 1.5e6)); return thumbs.get(u); };
  for (const o of b.orders) {
    if (!o.id) { missing.push(o.ref + ': مالوش رقم في سلة'); continue; }
    const [iv, d] = await Promise.all([
      salla(ctx.r, ctx.token, 'get', `orders/invoices?order_id=${o.id}`).catch(() => null),
      salla(ctx.r, ctx.token, 'get', `orders/${o.id}`).catch(() => null)]);
    const inv = (iv?.body?.data || [])[0], od = (await withShipments(ctx.r, ctx.token, d?.body?.data)) || {};
    if (!inv) { missing.push(o.ref + ': سلة لسه ماعملتش الفاتورة'); continue; }
    const full = (await salla(ctx.r, ctx.token, 'get', `orders/invoices/${inv.id}`).catch(() => null))?.body?.data || {};
    const c = od.customer || {};
    invoices.push({
      ref: o.ref, number: inv.invoice_number, type: inv.type || 'فاتورة ضريبية', date: inv.date, payment: inv.payment_method,
      customer: (() => { const a = addrOf(od) || {}, nm = v => (v && typeof v === 'object' ? v.name : v) || '';
        return { name: a.name || c.full_name || [c.first_name, c.last_name].filter(Boolean).join(' '), phone: '+' + String(a.phone || ((c.mobile_code || '') + (c.mobile || ''))).replace(/^\+/, ''),
          city: nm(a.city) || c.city || o.city || '', country: nm(a.country) || c.country || 'السعودية', email: a.email || c.email || '',
          address: String(a.address_line || [a.street_number, a.block, a.postal_code, a.short_address].filter(Boolean).join(', ')).trim() }; })(),
      ship: (() => { const sh = (od.shipments || [])[0] || {};
        return { courier: String(o.courier || sh.courier_name || od.shipping?.company?.name || od.shipping?.company || '').replace(/\s*\(.*\)$/, ''), tracking: o.tracking || sh.tracking_number || sh.shipping_number || '' }; })(),
      paid: inv.total?.amount ?? null, orderDate: od.date?.date || null,
      items: await Promise.all((full.items?.length ? full.items : od.items || o.items || []).map(async (i, k) => {
        const oi = (od.items || [])[k] || {};
        return { name: i.name, qty: i.quantity ?? i.qty ?? 1, price: i.price?.amount ?? oi.amounts?.price_without_tax?.amount ?? null,
          tax: i.tax?.amount?.amount ?? oi.amounts?.tax?.amount?.amount ?? null, taxPct: i.tax?.percent ?? 15, total: i.sub_total?.amount ?? i.price?.amount ?? null, withTax: i.total?.amount ?? null,
          img: await thumb(oi.product_thumbnail || oi.thumbnail || oi.product?.thumbnail || oi.images?.[0]?.image || await productThumb(i.product_id || oi.product_id || oi.product?.id)) };
      })),
      issuedAt: full.created_at?.date || od.date?.date || inv.date || null,
      subTotal: inv.sub_total?.amount, shipping: inv.shipping_cost?.amount, discount: inv.discount?.amount, taxPct: inv.tax?.percent, tax: inv.tax?.amount?.amount, total: Math.round((inv.total?.amount || 0) * 100) / 100,
      at: od.date?.date || null,
    });
  }
  return { invoices, missing, seller };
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
    if (pickupChecks(o.checks)) continue; // بيدخل لوحده (pickups.js)، ولو اتشال بإيد حد مايرجعش من هنا
    if (['under_review', 'in_progress'].includes(o.rawStatus)) continue; // لسه مستني الإصدار (زي استلام اتقلب توصيل)
    const id = o.externalId || String(q.docs[0]?.id || '').replace(/^salla_/, '');
    items.push({ ref, id: id || null, customer: o.customer?.name || '', city: o.customer?.city || '', total: o.total || 0, items: slimItems(o.items), gift: !!o.checks?.gift });
  }
  if (!items.length) return { added: 0 };
  const id = await addToBundle(db, WS, brandId, 'salla', items, by);
  return { added: items.length, id };
}

// صورة من رابط ← data URL (عشان المتصفح يرسمها من غير مشاكل CORS). الصور الكبيرة بتتساب.
async function imgData(url, max = 1.5e6) {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > max) return null;
    return `data:${r.headers.get('content-type') || 'image/jpeg'};base64,${buf.toString('base64')}`;
  } catch { return null; }
}

// إيصال التحويل البنكي اللي العميل رفعه على الطلب. من ملفات سلة بس، والمتصفح مابيقدرش يقراه لوحده (CORS).
const SALLA_FILES = /(^|\.)salla\.(sa|network|dev)$/;
export async function sallaLines(db, WS, brandId, ids) {
  const { r, token } = await sallaCtx(db, WS, brandId);
  return orderLines(path => salla(r, token, 'get', path), ids);
}
export async function orderReceipt(db, WS, brandId, id, { ctx } = {}) {
  const { r, token } = ctx || await sallaCtx(db, WS, brandId);
  const g = await salla(r, token, 'get', `orders/${id}`);
  if (!(g.status < 300) || !g.body?.data) throw new Error('سلة ماردّتش بتفاصيل الطلب');
  const url = g.body.data.receipt_image;
  if (!url) return { data: null };
  const ok = u => { try { const x = new URL(u); return x.protocol === 'https:' && SALLA_FILES.test(x.hostname); } catch { return false; } };
  if (!ok(url)) throw new Error('رابط الإيصال مش من سلة');
  const f = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!f.ok || (f.url && !ok(f.url))) throw new Error('ملف الإيصال مافتحش من سلة');
  const type = String(f.headers.get('content-type') || '').split(';')[0].trim();
  if (!/^image\/(?!svg)|^application\/pdf$/.test(type)) throw new Error('الإيصال مش صورة ولا PDF');
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.length > 7e6) throw new Error('ملف الإيصال كبير، افتحه من سلة');
  return { data: buf.toString('base64'), type };
}

// بيانات الإهداء من تفاصيل الطلب: المتجر بيحطها في أماكن مختلفة (الهدية، المستلم، خيارات المنتج، الملاحظات)، فبندوّر في الكل
export function giftOf(od = {}) {
  const texts = [], images = [];
  const pushT = v => { const t = String(v ?? '').trim(); if (t && !texts.includes(t) && !/^https?:\/\//.test(t)) texts.push(t); };
  const pushI = v => { const t = String(v ?? '').trim(); if (/^https:\/\/.+/.test(t) && !images.includes(t)) images.push(t); };
  const walk = (x, gifty, depth = 0) => {
    if (x == null || depth > 5) return;
    if (Array.isArray(x)) return x.forEach(y => walk(y, gifty, depth + 1));
    if (typeof x === 'object') {
      for (const [k, v] of Object.entries(x)) {
        const g = gifty || /gift|هدي|إهدا|اهدا|بطاق/i.test(k) || (typeof x.name === 'string' && /هدي|إهدا|اهدا|بطاق|عبار/i.test(x.name));
        if ((/url|link|thumbnail/i.test(k) && !/image/i.test(k)) || (k === 'name' && 'value' in x)) continue;
        walk(v, g, depth + 1);
        if (g && typeof v === 'string') { /image|img|photo|صور/i.test(k) || /\.(png|jpe?g|webp)(\?|$)/i.test(v) ? pushI(v) : /text|message|note|value|msg|عبار|نص|name/i.test(k) && pushT(v); }
      }
    }
  };
  walk({ gift: od.gift, is_gift: od.is_gift, gift_message: od.gift_message, items: (od.items || []).map(i => ({ options: i.options, notes: i.notes })) }, false);
  const rc = od.receiver || od.gift?.receiver || null;
  const receiver = rc ? { name: rc.name || [rc.first_name, rc.last_name].filter(Boolean).join(' ') || '', phone: String((rc.mobile_code || rc.country_code || '') + (rc.mobile || rc.phone || '')) } : null;
  if (od.notes && /هدي|إهدا|اهدا|بطاق/.test(String(od.notes))) pushT(od.notes);
  return { texts: texts.slice(0, 6), images: images.slice(0, 2), receiver };
}

export async function bundleGifts(db, WS, brandId, id) {
  const b = (await db.doc(`${WS}/brands/${brandId}/bundles/${id}`).get()).data();
  if (!b) throw new Error('التجميعة مش موجودة');
  const gifts = b.orders.filter(o => o.gift);
  if (!gifts.length || b.channel !== 'salla') return { gifts: [], missing: [] };
  const ctx = await sallaCtx(db, WS, brandId), out = [], missing = [];
  for (const o of gifts) {
    const od = o.id ? (await salla(ctx.r, ctx.token, 'get', `orders/${o.id}`).catch(() => null))?.body?.data : null;
    if (!od) { missing.push(o.ref + ': تفاصيل الطلب ماوصلتش'); continue; }
    const g = giftOf(od), c = od.customer || {};
    const imgs = (await Promise.all(g.images.map(u => imgData(u)))).filter(Boolean);
    if (!g.texts.length && !imgs.length) missing.push(o.ref + ': مالقيتش نص الإهداء في الطلب (اتأكد من صفحة الطلب)');
    out.push({ ref: o.ref, from: c.full_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || o.customer || '', to: g.receiver, texts: g.texts, images: imgs, city: c.city || o.city || '' });
  }
  return { gifts: out, missing };
}

// نظام تجهيز لكل منصة بيع (عام لأي براند): خصائص كل منصة معرفة عن المنصة نفسها، والبراند بيزوّد خطواته من «قواعد الشغل».
// self = قيم fulfillment اللي المنصة بتشحنها بنفسها (مش عندنا)، orderUrl = صفحة الطلب في لوحة البائع، catalog = صور من كتالوج المنصة.
export const CHANNEL_PREP = {
  amazon: { self: ['AFN'], orderUrl: 'https://sellercentral.amazon.sa/orders-v3/order/{number}', catalog: true },
  noon: { self: ['FBN'], orderUrl: null },
  trendyol: { self: [], orderUrl: null },
  tiktok_shop: { self: ['FULFILLMENT_BY_TIKTOK', 'FBT'], orderUrl: null },
  woocommerce: { self: [], orderUrl: null },
  zid: { self: [], orderUrl: null },
  shopify: { self: [], orderUrl: null },
};
export const PREP_OPEN = ['new', 'preparing', 'on_hold'];
export const selfShipped = o => (CHANNEL_PREP[o.channel]?.self || ['AFN', 'FBN']).includes(Object.values(o.ext || {})[0]?.fulfillment);
export const prepOrderUrl = o => { const u = CHANNEL_PREP[o.channel]?.orderUrl; return u ? u.replace('{number}', encodeURIComponent(o.number)) : null; };

// روابط صور منتجات المنصة (كتالوج المنصة لو متاح، وإلا من متجر البراند بالـ SKU)، وبتتحفظ عشان المرة الجاية وشاشة المجهز
async function channelPics(db, WS, brandId, channel, ch) {
  const sec = CHANNEL_PREP[channel]?.catalog && ch.secretKey ? (await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data() : null;
  const cache = db.doc(`${WS}/brands/${brandId}/m/${channel === 'amazon' ? 'amazonImages' : channel + 'Images'}`), known = (await cache.get()).data() || {};
  let sctx = null; const fresh = {};
  const urlFor = async it => {
    const key = String(it.productRef || it.sku || '').replace(/[./]/g, '_');
    if (key && known[key]) return known[key];
    let url = it.image || null;
    if (!url && sec && channel === 'amazon' && it.productRef) {
      try { const p = await spGet(sec, sec, `/catalog/2022-04-01/items/${encodeURIComponent(it.productRef)}`, { marketplaceIds: AMAZON.marketplaces.SA, includedData: 'images' });
        const imgs = (p.images || []).flatMap(x => x.images || []).filter(x => x.variant === 'MAIN' || !x.variant).sort((a, b) => Math.abs((a.width || 0) - 600) - Math.abs((b.width || 0) - 600));
        url = imgs[0]?.link || null; } catch { /* الكتالوج مش في صلاحيات التطبيق */ }
    }
    if (!url && it.sku) {
      try { sctx = sctx || await sallaCtx(db, WS, brandId);
        const r = await salla(sctx.r, sctx.token, 'get', `products/sku/${encodeURIComponent(it.sku)}`);
        const p = r.body?.data || {}; url = p.main_image || p.thumbnail || p.images?.[0]?.url || null; } catch { /* مش لاقيه أو المتجر مش متوصل */ }
    }
    if (key && url) fresh[key] = url;
    return url;
  };
  return { urlFor, save: async () => { if (Object.keys(fresh).length) await cache.set(fresh, { merge: true }); } };
}

// ملف تجهيز منصة: طلباتها اللي بنشحنها إحنا ولسه ماتشحنتش، بصورة كل منتج (كتالوج المنصة لو متاح، وإلا من متجر البراند بالـ SKU)
export async function channelPrep(db, WS, brandId, channel = 'amazon') {
  if (channel === 'salla') throw new Error('طلبات المتجر بتتجهز من الإصدار والتجميعة');
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
  const ch = (brand.channels || []).find(c => c.type === channel && c.status === 'live');
  if (!ch) throw new Error('المنصة دي مش متوصلة للبراند ده');
  const q = await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', channel).where('status', 'in', PREP_OPEN).limit(80).get();
  const orders = q.docs.map(d => d.data()).filter(o => !selfShipped(o)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  if (!orders.length) return { orders: [], missing: [] };
  const missing = [], { urlFor, save } = await channelPics(db, WS, brandId, channel, ch);
  const out = [];
  for (const o of orders) {
    const items = [];
    for (const it of o.items || []) {
      const url = it.ourImg || await urlFor(it);
      const img = await imgData(url);
      if (!img) missing.push(`${o.number}: مالقيتش صورة «${String(it.name || it.sku).slice(0, 40)}»`);
      items.push({ name: it.name || it.sku || it.productRef, sku: it.sku || '', asin: it.productRef || '', qty: it.qty || 1, img, ...(it.our ? { our: it.our } : {}) });
    }
    out.push({ number: o.number, at: o.createdAt, city: o.customer?.city || '', status: o.status, url: prepOrderUrl(o), items });
  }
  await save();
  return { orders: out, missing };
}
export const amazonPrep = (db, WS, brandId) => channelPrep(db, WS, brandId, 'amazon');

const notesOf = (db, WS, brandId) => db.collection(`${WS}/brands/${brandId}/m/fulfillment/notes`);
// تأكيد فلوس الطلب (تحويل بنكي وصل، أو دفع عند الاستلام اتراجع). بيتكتب من السيرفر بس (القواعد قافلاه على المتصفح)
const payOks = (db, WS, brandId) => db.collection(`${WS}/brands/${brandId}/payOks`);
const payOkOf = async (db, WS, brandId, channel, ref) => (await payOks(db, WS, brandId).doc(noteKey(channel, ref)).get()).data() || null;
export async function setPayOk(db, WS, brandId, channel, number, ok, rules, who) {
  if (!CHANNEL_PREP[channel] || !/^[\w-]{1,60}$/.test(String(number || ''))) throw new Error('رقم الطلب ناقص');
  const o = (await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', channel).where('number', '==', String(number)).limit(1).get()).docs[0]?.data();
  if (!o || !PREP_OPEN.includes(o.status)) throw new Error('الطلب ده مابقاش مفتوح (اتشحن أو اتلغى)');
  const kind = payNeed(o, rules), ref = payOks(db, WS, brandId).doc(noteKey(channel, number));
  if (!kind) throw new Error('الطلب ده مش محتاج تأكيد فلوس');
  if (ok) await ref.set({ kind, by: who.email, byName: who.name || who.email, at: new Date().toISOString() }); else await ref.delete();
  return { ok: true, kind };
}
// الوقف على طلبات منصة: ملاحظة موقفاه، أو مهمة مفتوحة عند خدمة العملاء
async function holdsOf(db, WS, brandId, channel) {
  const [ns, tasks] = await Promise.all([notesOf(db, WS, brandId).get(), handoffTasks(db, WS, brandId)]), notes = new Map(ns.docs.map(d => [d.id, d.data()])), desk = handoffMap(tasks);
  return ref => { const k = noteKey(channel, ref); return noteHold(notes.get(k)) || deskHold(desk.get(k)); };
}
// كارت طلب المنصة في شاشة التجهيز: صور المنتجات والملاحظات (الطلب نفسه الشاشة بتقراه لوحدها)
export async function channelBoard(db, WS, brandId, channel) {
  if (!CHANNEL_PREP[channel]) throw new Error('منصة مش معروفة');
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {}, ch = (brand.channels || []).find(c => c.type === channel) || {};
  const [q, ns] = await Promise.all([db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', channel).where('status', 'in', PREP_OPEN).limit(80).get(), notesOf(db, WS, brandId).get()]);
  const pays = q.docs.map(d => d.data()).filter(o => o.checks?.bankTransfer || o.checks?.cod), oks = await Promise.all(pays.map(o => payOkOf(db, WS, brandId, channel, o.number)));
  const { urlFor, save } = await channelPics(db, WS, brandId, channel, ch), images = {}, tried = new Set(), pre = noteKey(channel, '');
  for (const i of q.docs.map(d => d.data()).filter(o => !selfShipped(o)).flatMap(o => (Array.isArray(o.items) ? o.items : []))) {
    const k = String(i.productRef || i.sku || ''); if (!k || tried.has(k)) continue;
    tried.add(k); const url = await urlFor(i).catch(() => null); if (url) images[k] = url;
  }
  await save();
  return { images, payOk: Object.fromEntries(pays.map((o, k) => [String(o.number), oks[k]]).filter(([, v]) => v)), open: q.docs.map(d => String(d.data().number)), notes: Object.fromEntries(ns.docs.filter(d => d.id.startsWith(pre)).map(d => [d.id.slice(pre.length), d.data()])) };
}

// «اتجهزوا»: طلبات منصة بتدخل التجميعة المفتوحة للمنصة دي (زي ما طلبات المتجر بتدخلها وقت الإصدار)
export async function addChannelOrders(db, WS, brandId, channel, numbers, by, rules = {}) {
  const want = new Set((numbers || []).map(String));
  if (!want.size) throw new Error('مفيش طلبات متحددة');
  const q = await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', channel).where('status', 'in', PREP_OPEN).limit(200).get();
  const list = q.docs.map(d => d.data()).filter(o => want.has(String(o.number)) && !selfShipped(o));
  const open = (await db.collection(`${WS}/brands/${brandId}/bundles`).where('status', '==', 'open').where('channel', '==', channel).limit(1).get()).docs[0];
  const have = new Set((open?.data()?.orders || []).map(o => String(o.ref)));
  const items = list.filter(o => !have.has(String(o.number))).map(o => ({ ref: String(o.number), id: null, customer: o.customer?.name || '', city: o.customer?.city || '',
    courier: o.shipping?.provider || '', total: o.total || 0, items: (o.items || []).map(i => withOpts({ name: i.name || i.sku, qty: i.qty || 1 }, i.opts, i)), admin: prepOrderUrl(o) }));
  const holdOf = await holdsOf(db, WS, brandId, channel);
  for (const o of list.filter(x => !have.has(String(x.number)))) { const h = channelHold(o, rules, payNeed(o, rules) && await payOkOf(db, WS, brandId, channel, o.number)); if (h) throw new Error(`الطلب ${o.number} موقوف: ${h}`); }
  for (const i of items) { const h = holdOf(i.ref); if (h) throw new Error(`الطلب ${i.ref} ${h}`); }
  const id = await addToBundle(db, WS, brandId, channel, items, by);
  return { added: items.length, id };
}

// فواتير المتجر الأصلية: سلة بتعمل PDF الفاتورة (POST orders/{id}/print-invoice ← رابط الملف) وبندمجهم بنفس ترتيب الطلبات
export async function bundleOriginalInvoices(db, WS, brandId, id) {
  const b = (await db.doc(`${WS}/brands/${brandId}/bundles/${id}`).get()).data();
  if (!b) throw new Error('التجميعة مش موجودة');
  if (b.channel !== 'salla') return channelInvoices(db, WS, brandId, b);
  return originalInvoices(db, WS, brandId, b.orders, `${b.orders.length} فواتير سلة.pdf`);
}

// ===== فواتير منصة خارجية (أمازون): المنصة بتعملها بعد تأكيد الشحن ومابتديهاش في الـ API، فبتترفع PDF على الطلب مرة واحدة =====
// الملف فيه بيانات العميل، فبيتحفظ أجزاء في مستندات القواعد قافلاها (السيرفر بس)، من غير رابط عام.
const PIC_ITEMS = 3; // أكتر من كده الشاشة بترسم الأصناف سطور من غير صور
const invDoc = (db, WS, brandId, channel, ref) => db.doc(`${WS}/brands/${brandId}/channelInvoices/${channel}_${String(ref).replace(/\//g, '_')}`);
export async function setInvoice(db, WS, brandId, id, orderRef, b64, { made = false, pages: draw = null } = {}) {
  const bref = db.doc(`${WS}/brands/${brandId}/bundles/${id}`), b = (await bref.get()).data(), ref = String(orderRef);
  if (!b || b.channel === 'salla' || !(b.orders || []).some(o => String(o.ref) === ref)) throw new Error('الطلب مش في التجميعة دي');
  let buf = Buffer.from(String(b64 || ''), 'base64');
  if (made && draw) { // على شكل البراند المرفوع: الشاشة بتبعت الكلام، والتركيب هنا
    const tpl = await loadTemplate(db, WS, brandId); if (!tpl) throw new Error('شكل الفاتورة مش موجود. ارفعه تاني من إدارة البراند.');
    buf = await composeInvoice(draw, tpl, cleanInvoice((await db.doc(`${WS}/brands/${brandId}`).get()).data()?.invoice || {}));
  }
  if (buf.length > 8 * 1024 * 1024 || (!made && buf.length > 4 * 1024 * 1024)) throw new Error('الملف كبير (الحد 4 ميجا)');
  let pages = 0; try { if (buf.subarray(0, 5).toString() === '%PDF-') pages = (await PDFDocument.load(buf, { ignoreEncryption: true })).getPageCount(); } catch { /* مش PDF سليم */ }
  if (!pages) throw new Error('ده مش ملف PDF سليم. نزّل الفاتورة من لوحة المنصة وارفعها زي ما هي.');
  const at = new Date().toISOString(), kind = made ? ((await issuedInvoice(db, WS, brandId, b.channel, ref)) ? 'tax' : 'plain') : null;
  await saveParts(invDoc(db, WS, brandId, b.channel, ref), buf, { pages, at, kind });
  await patchRows(db, bref, new Map([[ref, { invoice: at, invoiceKind: kind }]]));
  return { ok: true, pages, kind };
}
async function channelInvoices(db, WS, brandId, b) {
  const out = await PDFDocument.create(), missing = [], nm = CH_NAME[b.channel] || b.channel;
  const mode = channelRules(await loadRules(db, WS, brandId), b.channel).invoicePages;
  for (const o of b.orders || []) {
    const d = invDoc(db, WS, brandId, b.channel, o.ref), m = o.invoice ? (await d.get()).data() : null;
    if (!m) { missing.push(`${o.ref}: فاتورة ${nm} لسه ماترفعتش`); continue; }
    try {
      const src = await PDFDocument.load(await loadParts(d, m), { ignoreEncryption: true });
      await addInvoice(out, src, mode);
    } catch (e) { missing.push(`${o.ref}: ملف الفاتورة ماتقراش، ارفعه تاني (${String(e.message || e).slice(0, 60)})`); }
  }
  const pages = out.getPageCount();
  return { name: `${(b.orders || []).filter(o => o.invoice).length} فواتير ${nm}.pdf`, pages, missing, pdf: pages ? Buffer.from(await out.save()).toString('base64') : null };
}

// فواتير سلة الأصلية لأي طلبات [{ref, id}] في ملف واحد (التجميعة، أو طلب استلام من الفرع مالوش بوليصة)
// سلة بتحدّ عدد الطلبات في الدقيقة: 429 (أو عطل 5xx) = استنى وجرّب تاني بدل ما الفاتورة تتعلّم ناقصة
export async function again(call, wait = 3000, tries = 5) {
  let r;
  for (let i = 0; i < tries; i++) {
    r = await call();
    if (r.status !== 429 && !(r.status >= 500 && r.status < 599)) return r;
    if (i === tries - 1) break;
    // لو سلة قالت تستنى قد إيه (Retry-After) بنسمع كلامها لحد نص دقيقة، وإلا بنطوّل الانتظار كل مرة
    const ask = Number(r.headers?.get?.('retry-after')) || 0;
    await new Promise(ok => setTimeout(ok, ask > 0 ? Math.min(ask, 30) * (wait / 3) : wait * 2 ** i));
  }
  return r;
}

export async function originalInvoices(db, WS, brandId, orders, name, wait) {
  const ctx = await sallaCtx(db, WS, brandId), out = await PDFDocument.create(), missing = [];
  // الدالة مهلتها 5 دقايق: بعد 3 دقايق بنبطّل نعيد عشان نرجّع اللي اتجمع بدل ما كله يقع
  const until = Date.now() + 180000, tries = () => (Date.now() < until ? 5 : 1);
  for (const o of orders) {
    if (!o.id) { missing.push(o.ref + ': مالوش رقم في سلة'); continue; }
    const r = await again(() => salla(ctx.r, ctx.token, 'post', `orders/${o.id}/print-invoice`, {}).catch(e => ({ status: 599, body: { message: e.message } })), wait, tries());
    let url = r.body?.data?.url || r.body?.data?.link || '';
    if (r.status >= 300 || !url) { missing.push(`${o.ref}: سلة ماطلعتش الفاتورة (${r.status}) ${String(r.body?.error?.message || (typeof r.body?.error === 'string' ? r.body.error : '') || r.body?.message || JSON.stringify(r.body || '')).slice(0, 160)}`); continue; }
    if (!/^https?:/.test(url)) url = 'https://cdn.salla.sa/' + url.replace(/^\/+/, '');
    try {
      const res = await again(() => fetch(url, { signal: AbortSignal.timeout(30000) }), wait, tries());
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const src = await PDFDocument.load(Buffer.from(await res.arrayBuffer()), { ignoreEncryption: true });
      for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
    } catch (e) { missing.push(`${o.ref}: ملف الفاتورة ماتحمّلش (${/429/.test(String(e.message)) ? 'سلة بتقول «براحة»، جرّب بعد دقيقة' : String(e.message || e).slice(0, 60)}${(() => { try { return ' · ' + new URL(url).host; } catch { return ''; } })()})`); }
    // مهلة بين كل فاتورة والتانية عشان مانضغطش على سلة ورا بعض
    if (o !== orders[orders.length - 1]) await new Promise(ok => setTimeout(ok, (wait ?? 3000) / 3));
  }
  const pages = out.getPageCount();
  return { name, pages, missing, pdf: pages ? Buffer.from(await out.save()).toString('base64') : null };
}

// ===== بوليصة من هنا بحساب البراند عند شركة الشحن (أرامكس أو سحاب حسب قاعدة shipBy): بوليصة لطلب منصة (أمازون، نون، ترينديول…) أو أي قناة =====
// العنوان «من»: قواعد البراند (shipFrom*) وإلا فرع المتجر الافتراضي. العنوان «إلى»: من الطلب أو من الفورم (أمازون مابتديش العنوان من غير الصلاحيات المقيدة).
async function shipFrom(db, WS, brandId, rules = {}) {
  const f = { name: rules.shipFromName || '', phone: rules.shipFromPhone || '', city: rules.shipFromCity || '', line: rules.shipFromLine || '', country: 'SA' };
  if (f.name && f.phone && f.city && f.line) return f;
  try {
    const ctx = await sallaCtx(db, WS, brandId);
    const st = (await salla(ctx.r, ctx.token, 'get', 'store/info').catch(() => null))?.body?.data || {};
    const br = (await salla(ctx.r, ctx.token, 'get', 'branches?per_page=50'))?.body?.data || [];
    const d0 = br.find(x => x.is_default) || br[0];
    const bd = d0 ? (await salla(ctx.r, ctx.token, 'get', `branches/${d0.id}`).catch(() => null))?.body?.data || d0 : {};
    const nm = v => (typeof v === 'object' ? v?.name_en || v?.name : v) || '';
    const ct = bd.contacts || {};
    f.name ||= st.name || ''; f.phone ||= String(ct.phone || ct.mobile || bd.phone || '').replace(/\s/g, ''); f.city ||= nm(bd.city);
    f.line ||= [bd.address_description || bd.address || '', nm(bd.district), bd.street || '', bd.building_number || ''].filter(Boolean).join(', ');
    f.postCode = bd.postal_code || '';
  } catch { /* المتجر مش متوصل */ }
  return f;
}

// حساب شركة الشحن اللي القاعدة بتقول عليها. القاعدة القديمة من غير shipBy = أرامكس
async function carrierSecret(db, WS, brand, type) {
  const c = (brand?.channels || []).find(c => c.type === type && c.status === 'live' && c.secretKey);
  if (!c) throw new Error(`${CARRIERS[type].name} مش متوصلة للبراند ده (الإدارة ← البراند ← القنوات والربط)`);
  return (await db.doc(`${WS}/secrets/${c.secretKey}`).get()).data();
}
const carrierFor = rules => { if (rules.shipBy === 'platform') throw new Error('قواعد المنصة بتقول البوليصة من لوحة المنصة نفسها'); return carrierOf(rules) || 'aramex'; };

// بيانات المستلم من متجر ووكومرس نفسه وقت الإصدار (مابتتحفظش عندنا). null = المتجر ماردّش
async function wooAccess(db, WS, ch) {
  const s = ch?.type === 'woocommerce' && ch.secretKey ? await resolveSecret((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data()) : null;
  return s?.consumerKey ? { url: `${s.url}/wp-json/wc/v3/orders`, H: { Authorization: 'Basic ' + Buffer.from(`${s.consumerKey}:${s.consumerSecret}`).toString('base64') } } : null;
}
const wooRecipient = o => { const a = o.shipping?.address_1 ? o.shipping : o.billing || {}, b = o.billing || {}, t = v => String(v || '').trim();
  return { name: [a.first_name, a.last_name].map(t).filter(Boolean).join(' ') || [b.first_name, b.last_name].map(t).filter(Boolean).join(' '), phone: cleanPhone(a.phone || b.phone), city: t(a.city), line: [a.address_1, a.address_2].map(t).filter(Boolean).join('، '), postCode: t(a.postcode), country: t(a.country) || 'SA' }; };
// رقم تتبع مسجّل على طلب المتجر نفسه (الخانة من metaMap بتاع القناة): الطلب اتشحن من لوحة المتجر، فمايطلعلوش بوليصة تانية
const storeTracked = (ch, src) => { const v = p => { const k = ch?.metaMap?.[p]; return k ? String((src?.meta_data || []).find(m => m.key === k)?.value || '').trim() : ''; };
  return /cancel|ملغ/i.test(v('shipping.status')) ? '' : v('shipping.tracking'); }; // الملغية عند الشركة بيتطلع غيرها
const recentBundles = async (db, WS, brandId, channel) => (await db.collection(`${WS}/brands/${brandId}/bundles`).orderBy('createdAt', 'desc').limit(80).get()).docs.map(d => d.data()).filter(b => b.channel === channel);

// «أصدر» لمنصة (معاينة من غير أي إصدار): الطلبات اللي محتاجة بوليصة، وبيانات المستلم مليانة من المنصة لو بتديها، والمدينة باسمها عند شركة الشحن
export async function channelPlan(db, WS, brandId, channel, rules = {}) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
  const carrier = carrierFor(rules), free = carrier === 'logestechs', cSec = await carrierSecret(db, WS, brand, carrier), ch = (brand.channels || []).find(c => c.type === channel && c.status === 'live');
  if (!ch) throw new Error('المنصة دي مش متوصلة للبراند ده');
  const [q, bs, sec, woo] = await Promise.all([
    db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', channel).where('status', 'in', PREP_OPEN).limit(80).get(), recentBundles(db, WS, brandId, channel),
    channel === 'amazon' && ch.secretKey ? db.doc(`${WS}/secrets/${ch.secretKey}`).get().then(d => d.data()) : null, wooAccess(db, WS, ch).catch(() => null)]);
  const rows = bs.flatMap(b => (b.orders || []).map(o => ({ ref: String(o.ref), tracking: o.tracking, sent: b.status !== 'open' })));
  const orders = q.docs.map(d => d.data()).filter(o => !selfShipped(o) && !rows.some(r => r.ref === String(o.number) && r.tracking)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  if (!orders.length) return { orders: [], cities: [], from: { missing: [] }, auto: null, carrier };
  const [cities, from, holdOf] = await Promise.all([free ? [] : aramexCities(cSec), free ? { name: cSec.sender || '', city: '' } : shipFrom(db, WS, brandId, rules), holdsOf(db, WS, brandId, channel)]);
  const { urlFor, save } = await channelPics(db, WS, brandId, channel, ch), out = [];
  // المتجر: كل الطلبات في نداء واحد
  let store = null, storeErr = '';
  if (woo) try { const l = (await wooGet(`${woo.url}?per_page=100&include=${orders.map(o => o.externalId || o.number).join(',')}`, woo.H)).body; store = new Map(l.map(x => [String(x.id), x])); } catch (e) { storeErr = String(e.message || e).slice(0, 200); }
  const cityAt = new Map(), findCity = c => { if (!cityAt.has(c)) cityAt.set(c, logestechsCity(cSec, c)); return cityAt.get(c); };
  let auto = store ? { ok: true } : storeErr ? { ok: false, why: 'error', error: storeErr } : sec ? { ok: true } : { ok: false, why: 'role' }; // أول «ممنوع» = مانسألش على الباقي
  for (const o of orders) {
    let got = null;
    const src = store?.get(String(o.externalId || o.number));
    if (src) got = wooRecipient(src);
    else if (sec && auto.ok) try { got = await amazonRecipient(sec, o.number); if (!got) auto = { ok: false, why: 'role' }; } catch (e) { auto = { ok: false, why: 'error', error: String(e.userMessage || e.message).slice(0, 200) }; }
    const country = (got?.country || o.customer?.country || 'SA').toUpperCase(), raw = got?.city || o.customer?.city || '';
    const to = { name: got?.name || o.customer?.name || '', phone: got?.phone || '', city: free || country !== 'SA' ? raw : matchCity(raw, cities), line: got?.line || '', postCode: got?.postCode || '', country };
    // سحاب: المدينة بتتأكد بالبحث من دلوقتي، والمش موجودة بتفضى عشان حد يكتبها. والطلب اللي إضافة المتجر بعتته قبل كده بيكمّل ببوليصته
    let warn = '', stop = null; const had = free && src ? storeShipment(src.meta_data) : null;
    if (free && raw && !had) try { const c = await findCity(raw); if (!c.cityId) {
      warn = cityError(cSec, raw, c.near); to.city = '';
      if (to.line && to.line.length <= 40 && (await findCity(to.line)).cityId) { const l = to.line; warn = swapNote(raw, l); to.city = l; to.line = `${raw}، ${l}`; }
    } } catch (e) { warn = String(e.message || e).slice(0, 240); }
    if (!free && country === 'SA') { const l = to.line, x = unswap(to, raw, cities); if (x) { Object.assign(to, x); warn = swapNote(raw, l); } }
    if (had && !had.awb) stop = `اتبعت لـ${courierName(cSec)} من لوحة المتجر ولسه من غير رقم بوليصة`;
    const done = !had && storeTracked(ch, src); if (done) stop = `ليه بوليصة من لوحة المتجر (${done})`;
    const items = []; for (const i of o.items || []) items.push(withOpts({ name: i.name || i.sku || '', qty: i.qty || 1, image: await urlFor(i).catch(() => null) }, i.opts, i));
    out.push({ number: String(o.number), at: o.createdAt || null, city: raw, total: o.total || 0, currency: o.currency || 'SAR', cod: o.checks?.cod || o.payment?.method === 'COD' ? o.total || 0 : 0, items, to, filled: !!got, ...(warn ? { warn } : {}), ...(had?.awb ? { had: had.awb } : {}), hold: stop || holdOf(o.number) || channelHold(o, rules, payNeed(o, rules) && await payOkOf(db, WS, brandId, channel, o.number)), url: prepOrderUrl(o),
      sent: rows.some(r => r.ref === String(o.number) && r.sent) }); // اتبعت قبل كده من غير بوليصة من هنا: مايتعلّمش لوحده
  }
  await save();
  return { orders: out, cities, cityFree: free, carrier, auto, from: { name: from.name, city: from.city, missing: free ? [] : fromGaps(from, cities) } };
}

// قفل لكل طلب عشان ضغطتين (أو شخصين) مايطلعوش بوليصتين. لو الشركة طلّعت البوليصة وحاجة وقعت بعدها، المحاولة الجاية بتكمّل بنفس البوليصة.
const LOCK_MS = 5 * 60e3, UNSURE_MS = 15 * 60e3;
async function takeLock(db, ref, by, who) {
  return db.runTransaction(async tx => {
    const l = (await tx.get(ref)).data(), age = l ? Date.now() - Date.parse(l.at) : 0;
    if (l?.awb) return l;
    if (l?.unsure && age < UNSURE_MS) throw new Error(`المحاولة اللي فاتت انقطعت قبل رد ${who}، وممكن البوليصة تكون طلعت. راجع حسابك عندهم، ولو مش هناك جرّب تاني بعد ربع ساعة.`);
    if (l && !l.unsure && age < LOCK_MS) throw new Error('الطلب ده بيتصدر دلوقتي من ضغطة تانية. استنى شوية وحدّث.');
    tx.set(ref, { at: new Date().toISOString(), by: by || null });
    return null;
  });
}

export async function channelShip(db, WS, brandId, { channel, number, to = {}, cod = 0, pieces = 1, weight }, rules = {}, by) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {}, carrier = carrierFor(rules), free = carrier === 'logestechs', sec = await carrierSecret(db, WS, brand, carrier), who = free ? courierName(sec) : CARRIERS[carrier].name;
  if (!channel || !number || /\//.test(`${channel}${number}`)) throw new Error('ناقص المنصة أو رقم الطلب');
  // ماتتصدرش مرتين: لو الطلب في أي تجميعة وعليه بوليصة
  const prev = (await recentBundles(db, WS, brandId, channel)).flatMap(b => b.orders || []).find(o => String(o.ref) === String(number) && o.tracking);
  if (prev) throw new Error(`الطلب ${number} ليه بوليصة قبل كده (${prev.tracking})`);
  const q = await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', channel).where('number', '==', String(number)).limit(1).get();
  const o = q.docs[0]?.data();
  if (!o) throw new Error('الطلب مش موجود في المنصة');
  if (selfShipped(o)) throw new Error('الطلب ده المنصة نفسها بتشحنه');
  if (!PREP_OPEN.includes(o.status)) throw new Error('الطلب ده مابقاش مفتوح (اتشحن أو اتلغى)');
  const stop = (await holdsOf(db, WS, brandId, channel))(number);
  if (stop) throw new Error(`الطلب ${number} ${stop}`);
  const hold = channelHold(o, rules, payNeed(o, rules) && await payOkOf(db, WS, brandId, channel, number));
  if (hold) throw new Error(`الطلب ${number} موقوف: ${hold}`);
  const consignee = { name: to.name || o.customer?.name || '', phone: cleanPhone(to.phone), city: to.city || o.customer?.city || '', line: to.line || '', country: (to.country || o.customer?.country || 'SA').toUpperCase(), postCode: to.postCode || '' };
  const desc = (o.items || []).map(i => `${i.nameOrig || i.name || i.sku} x${i.qty || 1}`).join(', '), kg = Number(weight) || Number(rules.shipWeight) || 0.5;
  let make, after = null, had = null;
  const ch = (brand.channels || []).find(c => c.type === channel && c.status === 'live'), woo = await wooAccess(db, WS, ch), oid = encodeURIComponent(o.externalId || number);
  // الإضافة اللي على المتجر ممكن تكون بعتت الطلب: لو مش عارفين نتأكد مانصدرش
  if (woo) {
    let src; try { src = (await wooGet(`${woo.url}/${oid}`, woo.H)).body; } catch (e) { throw new Error(`ماقدرناش نتأكد من المتجر إن الطلب مالوش بوليصة: ${e.message}`); }
    if (free) had = storeShipment(src.meta_data);
    const out = !had && storeTracked(ch, src);
    if (out) throw new Error(`الطلب ${number} ليه بوليصة من لوحة المتجر (${out})`);
    if (had && !had.awb) throw new Error(`الطلب ${number} اتبعت لـ${who} من لوحة المتجر ولسه من غير رقم بوليصة`);
  }
  if (free) {
    if (!had) {
      const gap = missingOf(consignee, null);
      if (gap.length) throw new Error('بيانات المستلم ناقصة: ' + gap.join('، '));
      const city = await logestechsCity(sec, consignee.city);
      if (!city.cityId) throw new Error(cityError(sec, consignee.city, city.near));
      make = () => logestechsCreate(sec, { ref: number, to: consignee, city, items: o.items || [], pieces, weight: kg, desc, cod });
      if (woo) after = x => fetch(`${woo.url}/${oid}`, { method: 'POST', headers: { ...woo.H, 'User-Agent': WOO_UA, 'Content-Type': 'application/json' }, body: JSON.stringify({ meta_data: storeMeta(sec, x) }), signal: AbortSignal.timeout(20000) })
        .then(z => { if (!z.ok) throw new Error('HTTP ' + z.status); });
    }
  } else {
    const cities = await aramexCities(sec), shipper = await shipFrom(db, WS, brandId, rules), gap = missingOf(consignee, cities);
    if (gap.length) throw new Error('بيانات المستلم ناقصة: ' + gap.join('، '));
    if (consignee.country === 'SA') consignee.city = matchCity(consignee.city, cities);
    const fromGap = fromGaps(shipper, cities);
    if (fromGap.length) throw new Error(`عنوان الشحن «من» ناقص (${fromGap.join('، ')}): اكتبه في قواعد الشغل ← 🚚 شركات الشحن`);
    shipper.city = matchCity(shipper.city, cities);
    make = () => aramexCreate(sec, { ref: `${channel}-${number}`, shipper, consignee, pieces, weight: kg, desc: desc.slice(0, 100) || 'Goods', cod: Number(cod) || 0, value: o.total || 0, currency: o.currency || 'SAR' });
  }
  const lock = db.doc(`${WS}/brands/${brandId}/shipLocks/${channel}_${number}`);
  let r = had ? { awb: had.awb, labelUrl: null } : await takeLock(db, lock, by, who), storeNote = null;
  if (!r) {
    try { r = await make(); }
    catch (e) { await (e.unknown ? lock.set({ at: new Date().toISOString(), by: by || null, unsure: true }) : lock.delete()).catch(() => {}); throw e; }
    await lock.set({ at: new Date().toISOString(), by: by || null, awb: r.awb, labelUrl: r.labelUrl || null });
    // البوليصة طلعت خلاص: لو المتجر ماقبلش التسجيل بنقول، ومانوقّفش
    if (after) await after(r).catch(e => { console.warn('storeMeta', e.message); storeNote = `رقم البوليصة ماتسجلش على الطلب في المتجر (${e.message})، فماتبعتوش من لوحة المتجر تاني.`; });
  }
  const id = await addToBundle(db, WS, brandId, channel, [{ ref: String(number), id: null, customer: consignee.name, city: consignee.city, courier: who, total: o.total || 0,
    items: (o.items || []).map(i => withOpts({ name: i.name || i.sku, qty: i.qty || 1 }, i.opts, i)), admin: prepOrderUrl(o), label: { tracking: r.awb, labelUrl: r.labelUrl, ...(free ? { via: carrier } : {}) } }], by);
  // أمازون: نأكد الشحن برقم التتبع على طول (لو فشل، البوليصة فاضلة والزرار في التجميعة يعيد)
  let confirm = null;
  if (channel === 'amazon' && rules.amazonConfirm !== 'off') confirm = await amazonConfirm(db, WS, brandId, number, by).catch(e => ({ ok: false, error: e.userMessage || e.message }));
  return { ok: true, awb: r.awb, labelUrl: r.labelUrl, bundle: id, confirm, carrier, ...(had ? { reused: true } : {}), ...(storeNote ? { storeNote } : {}) };
}

// تأكيد شحن طلب أمازون (Self-Ship) برقم تتبع البوليصة اللي في التجميعة. النتيجة بتتسجل على سطر الطلب (confirmed / confirmError).
export async function amazonConfirm(db, WS, brandId, number, by) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
  const ch = (brand.channels || []).find(c => c.type === 'amazon' && c.status === 'live' && c.secretKey);
  const docs = (await db.collection(`${WS}/brands/${brandId}/bundles`).orderBy('createdAt', 'desc').limit(80).get()).docs.filter(d => d.data().channel === 'amazon');
  const hit = docs.find(d => (d.data().orders || []).some(o => String(o.ref) === String(number) && o.tracking));
  if (!hit) throw new Error(`الطلب ${number} مالوش بوليصة في تجميعات أمازون`);
  const row = hit.data().orders.find(o => String(o.ref) === String(number));
  const mark = patch => patchRows(db, hit.ref, new Map([[String(number), patch]]));
  if (row.confirmed) return { ok: true, already: true };
  try {
    if (!ch) throw new Error('أمازون مش متوصلة للبراند ده (الإدارة ← البراند ← القنوات)');
    const sec = (await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data();
    const id = encodeURIComponent(String(number));
    const items = (await spGet(sec, sec, `/orders/v0/orders/${id}/orderItems`)).OrderItems || [];
    // اتأكد بإيدنا من لوحة أمازون قبل كده: نسجّلها متأكدة بدل ما نبعت تأكيد تاني
    if (items.length && items.every(i => Number(i.QuantityOrdered) - Number(i.QuantityShipped || 0) <= 0)) {
      await mark({ confirmed: new Date().toISOString(), confirmError: null });
      return { ok: true, already: true };
    }
    const q = await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', 'amazon').where('number', '==', String(number)).limit(1).get();
    const marketplaceId = q.docs[0]?.data()?.ext?.amazon?.marketplaceId || AMAZON.marketplaces.SA;
    const body = amazonShipmentBody({ marketplaceId, items, tracking: row.tracking, carrier: row.courier, shipDate: row.at || new Date() });
    await spPost(sec, sec, `/orders/v0/orders/${id}/shipmentConfirmation`, body);
    await mark({ confirmed: new Date().toISOString(), confirmError: null });
    await db.collection(`${WS}/events`).add({ type: 'amazon_confirm', brandId, by: by || null, at: new Date(), text: `تأكيد شحن أمازون ${number} برقم ${row.tracking}` });
    return { ok: true };
  } catch (e) {
    const msg = String(e.userMessage || e.message).slice(0, 300);
    await mark({ confirmError: msg });
    return { ok: false, error: msg };
  }
}
