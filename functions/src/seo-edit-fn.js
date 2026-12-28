// seoEdit: {action:'get'|'save'|'undo', brandId, ref, values, before, id}
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore } from 'firebase-admin/firestore';
import { modRole } from './roles.js';
import { channelOf, senderFor } from './products-sync.js';
import { rulesOf } from './checks.js';
import { seoFieldIssues } from './seo-insights.js';
import * as E from './seo-edit.js';
import { WOO_UA, BLOCKED_TEXT, dropInstance } from './woo-http.js';

const WS = 'workspaces/mahal';

const PLUGIN_DAYS = 7;
// المنتج بيتقري الأول، وإضافة السيو بتتعرف مرة كل أسبوع: طلبات أقل على الموقع
async function ioFor(db, brandId, brand, store, ref) {
  const { s } = await channelOf(db, WS, brand, store), send = await senderFor(store, s);
  const read = async id => { const p = await send.get(id); if (!p?.id) throw new Error('المتجر مارجّعش المنتج ده دلوقتي. جرّب تاني.'); return p; };
  const raw = await read(ref);
  let plugin = null;
  if (store === 'woocommerce') {
    const site = db.doc(`${WS}/brands/${brandId}/m/seo/site/plugin`), known = (await site.get()).data();
    if (known?.url === s.url && known.at > Date.now() - PLUGIN_DAYS * 864e5) plugin = known.plugin;
    else {
      const r = await fetch(`${s.url}/wp-json/`, { headers: { 'User-Agent': WOO_UA }, signal: AbortSignal.timeout(20000) }).catch(() => null);
      plugin = E.pluginOf(r?.ok ? (await r.json().catch(() => null))?.namespaces : null);
      if (plugin) await site.set({ plugin, url: s.url, at: Date.now() });
    }
    if (!plugin) throw new Error('مش لاقي إضافة سيو معروفة (Rank Math أو Yoast) على الموقع، أو الموقع ماردّش.');
  }
  return { plugin, raw, io: {
    read,
    write: (ref, payload) => send('update', ref, payload) } };
}

export const seoEdit = onCall({ region: 'europe-west1', timeoutSeconds: 180, memory: '512MiB' }, async req => {
  const { action, brandId, id } = req.data || {};
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!brandId || /\//.test(brandId)) throw new HttpsError('invalid-argument', 'البراند مش معروف.');
  const db = getFirestore('mahal'), B = `${WS}/brands/${brandId}`;
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (!E.canEditSeo(modRole(m, brandId, 'seo'))) throw new HttpsError('permission-denied', 'تعديل السيو لمسؤول السيو أو مدير القسم.');
  const brand = (await db.doc(B).get()).data(), store = E.storeOf(brand);
  if (!store) throw new HttpsError('failed-precondition', 'البراند ده مالوش متجر سلة أو ووكومرس متربط.');
  try {
    let ref = String(req.data.ref || ''), edit = null;
    if (action === 'undo') {
      if (!/^[\w-]{1,40}$/.test(String(id || ''))) throw new HttpsError('invalid-argument', 'التعديل مش معروف.');
      edit = (await db.doc(`${B}/m/seo/edits/${id}`).get()).data();
      if (!edit || edit.undone) throw new HttpsError('failed-precondition', 'التعديل ده اترجّع قبل كده.');
      ref = String(edit.ref);
    }
    if (!/^\d{1,20}$/.test(ref)) throw new HttpsError('invalid-argument', 'المنتج مش معروف.');
    const { io, plugin, raw } = await ioFor(db, brandId, brand, store, ref);
    if (action === 'get') {
      const cfg = await db.doc(`${B}/m/products/config/journey`).get();
      return { ref, store, ...E.viewOf(store, raw), values: E.seoOf(store, raw, plugin), limits: rulesOf(cfg.data()).seo };
    }
    if (action !== 'save' && action !== 'undo') throw new HttpsError('invalid-argument', 'الطلب مش معروف.');
    const values = edit ? edit.before : E.keepSlug(E.cleanSeo(req.data.values), req.data.before, req.data.values?.slug), before = edit ? edit.after : req.data.before;
    if (!before) throw new HttpsError('invalid-argument', 'افتح التعديل من الأول.');
    if (!edit && ((before.title && !values.title) || (before.desc && !values.desc))) throw new HttpsError('invalid-argument', 'العنوان أو الوصف بقى فاضي. اكتبه أو سيبه زي ما كان.');
    const r = await E.writeSeo(io, { store, ref, plugin, values, before });
    const at = new Date().toISOString(), batch = db.batch();
    const rem = db.doc(`${B}/m/products/remote/${store}_${ref}`);
    const [snap, cfg, items] = await Promise.all([rem.get(), db.doc(`${B}/m/products/config/journey`).get(), db.collection(`${B}/m/products/items`).where(`links.${store}.ref`, '==', ref).get()]);
    if (snap.exists) batch.update(rem, { ...E.remotePatch(r.after), ...(r.url ? { url: r.url } : {}) });
    const cat = E.catalogOf(items.docs.map(d => ({ id: d.id, ...d.data() })), store, ref);
    for (const c of cat) {
      const old = edit?.catalog?.find(x => x.id === c.id);
      batch.update(db.doc(`${B}/m/products/items/${c.id}`), old ? { seoTitle: old.seoTitle, seoDesc: old.seoDesc, seoSlug: old.seoSlug ?? null } : E.remotePatch(r.after));
    }
    let editId = null;
    if (edit) batch.update(db.doc(`${B}/m/seo/edits/${id}`), { undone: true, undoneAt: at, undoneBy: email });
    else if (!r.same) {
      const doc = db.collection(`${B}/m/seo/edits`).doc(); editId = doc.id;
      batch.set(doc, { ref, store, name: snap.data()?.name || '', before: r.before, after: r.after, catalog: cat.map(c => ({ id: c.id, seoTitle: c.seoTitle ?? null, seoDesc: c.seoDesc ?? null, seoSlug: c.seoSlug ?? null })), at, by: email, byName: m?.name || email, undone: false });
    }
    if (edit || !r.same) batch.set(db.collection(`${WS}/events`).doc(), { type: 'seo', brandId, text: `${edit ? 'رجّع' : 'عدّل'} سيو منتج على المتجر: ${snap.data()?.name || ref}`, by: email, byName: m?.name || email, at: new Date() });
    await batch.commit();
    return { ref, id: editId, same: !!r.same, url: r.url || null, values: r.after, issues: seoFieldIssues(r.after.title, r.after.desc, rulesOf(cfg.data()).seo) };
  } catch (e) { if (e instanceof HttpsError) throw e; if (e.hostBlocked && e.retry) { dropInstance(req); throw new HttpsError('unavailable', BLOCKED_TEXT); } console.error('seoEdit', brandId, action, e.message); throw new HttpsError('failed-precondition', e.message); }
});
