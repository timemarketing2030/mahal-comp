// seoPosts: {action:'state'|'start'|'off'|'list'|'get'|'save'|'undo'|'trash'|'image'|'cats'|'cat'|'catSave'|'catUndo'|'redirects', brandId, …} ورجوع الموافقة على hooks/wp-auth.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { modRole, canConnect } from './roles.js';
import { rulesOf } from './checks.js';
import { canEditSeo } from './seo-edit.js';
import * as W from './seo-posts.js';
import { BLOCKED_TEXT, dropInstance } from './woo-http.js';
import { postChecks, blockers } from './post-checks.js';
import { hostsOf, checkPairs } from './redirects-check.js';

const WS = 'workspaces/mahal';
const HOOK = 'https://europe-west1-ajdad-products.cloudfunctions.net/hooks/wp-auth';
const secretRef = (db, brandId) => db.doc(`${WS}/secrets/${brandId}_wpposts`);
const wooOf = brand => (brand?.channels || []).find(c => c.type === 'woocommerce' && c.secretKey);

async function start(db, brandId, brand, email) {
  const ch = wooOf(brand);
  if (!ch) throw new Error('البراند ده مالوش متجر ووكومرس متربط.');
  const url = String((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data()?.url || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(url)) throw new Error('لينك المتجر مش محفوظ. اربط المتجر الأول.');
  const { authorize } = await W.siteInfo(url);
  if (!authorize || new URL(authorize).host !== new URL(url).host) throw new Error('الموقع ماردّش أو قافل Application Passwords. لازم تتفتح من إعدادات الحماية في ووردبريس.');
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
  await db.doc(`${WS}/secrets/_wpauth_${nonce}`).set({ brandId, url, by: email, exp: Date.now() + 30 * 60e3 });
  return { url: `${authorize}?${new URLSearchParams({ app_name: 'Mahal Comp', success_url: `${HOOK}?state=${nonce}`, reject_url: `${HOOK}?state=${nonce}&no=1` })}` };
}

// المفتاح بيتبدّل بواحد جديد ويتأكد من الصلاحية قبل ما يتحفظ
async function settle(db, brandId, { url, user, pass, by }) {
  const cred = await W.rotatePassword({ url, user, pass });
  await secretRef(db, brandId).set({ ...cred, by, at: new Date() });
  const me = await W.wpClient(cred)('GET', 'wp/v2/users/me?context=edit');
  if (!me.capabilities?.edit_others_posts || !me.capabilities?.publish_posts) { await unlink(db, brandId); throw new Error('المستخدم ده مالوش صلاحية على المقالات. وافق بحساب أدمن أو محرر.'); }
  return cred;
}
async function unlink(db, brandId) {
  await secretRef(db, brandId).delete();
  await db.doc(`${WS}/brands/${brandId}`).set({ modules: { seo: { posts: FieldValue.delete() } } }, { merge: true });
}

// رجوع الموافقة: بيرجّع لينك الصفحة اللي نروح لها
export async function wpAuthReturn(q, appUrl) {
  const db = getFirestore('mahal');
  let brandId = '';
  try {
    const nonce = String(q.state || '');
    if (!/^[0-9a-f]{36}$/.test(nonce)) throw new Error('اللينك مش سليم.');
    const pref = db.doc(`${WS}/secrets/_wpauth_${nonce}`), p = (await pref.get()).data();
    await pref.delete();
    if (!p || p.exp < Date.now()) throw new Error('الموافقة وقتها خلص. جرّب تاني.');
    brandId = p.brandId;
    if (q.no || !q.user_login || !q.password) throw new Error('الموافقة ماتمتش.');
    const cred = { url: p.url, user: String(q.user_login), pass: String(q.password), by: p.by };
    // الاستضافة رفضت السيرفر دلوقتي: الموافقة بتتحفظ، وتبديل المفتاح بيحصل مع أول فتح للمقالات
    await settle(db, brandId, cred).catch(e => { if (!e.hostBlocked || !e.retry) throw e; return secretRef(db, brandId).set({ ...cred, pending: true, at: new Date() }); });
    await db.doc(`${WS}/brands/${brandId}`).set({ modules: { seo: { posts: { on: true, user: cred.user, at: new Date().toISOString() } } } }, { merge: true });
    await db.collection(`${WS}/events`).add({ type: 'brand', brandId, text: `اتربطت مقالات الموقع (${new URL(p.url).host})`, by: p.by, at: new Date() });
    return `${appUrl}?wp=ok#/${brandId}/admin`;
  } catch (e) { console.error('wp-auth', e.message); return `${appUrl}?wp=err&m=${encodeURIComponent(String(e.message).slice(0, 150))}#/${brandId}/admin`; }
}

export const seoPosts = onCall({ region: 'europe-west1', timeoutSeconds: 180, memory: '512MiB' }, async req => {
  const { action, brandId, id } = req.data || {};
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!brandId || /\//.test(brandId)) throw new HttpsError('invalid-argument', 'البراند مش معروف.');
  const db = getFirestore('mahal'), B = `${WS}/brands/${brandId}`;
  const m = (await db.doc(`${WS}/members/${email}`).get()).data(), role = modRole(m, brandId, 'seo');
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على سيو البراند ده.');
  const brand = (await db.doc(B).get()).data();
  if (!brand) throw new HttpsError('not-found', 'البراند مش موجود.');
  const log = text => db.collection(`${WS}/events`).add({ type: 'seo', brandId, text, by: email, byName: m?.name || email, at: new Date() });
  try {
    if (action === 'start' || action === 'off') {
      if (!canConnect(m, brandId)) throw new HttpsError('permission-denied', 'الربط لمالك البراند أو مدير النظام بس.');
      if (action === 'start') return await start(db, brandId, brand, email);
      await unlink(db, brandId);
      await log('اتفصلت مقالات الموقع عن المنصة'); return { ok: true };
    }
    if (action === 'redirects') { // فحص اللينكات القديمة والجديدة: قراية من الموقع بس، ولأي متجر حتى من غير ربط المقالات
      if (!canEditSeo(role)) throw new HttpsError('permission-denied', 'التحويلات لمسؤول السيو أو مدير القسم.');
      const ch = wooOf(brand), url = ch ? (await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data()?.url : '';
      const rows = await checkPairs(req.data.rows, hostsOf(brand, url));
      if (ch && rows.every(r => r.check.verdict === 'blocked')) throw Object.assign(new Error('الموقع رفض الفحص'), { hostBlocked: true, retry: true });
      return { rows };
    }
    let cred = (await secretRef(db, brandId).get()).data();
    if (!cred?.pass) return { linked: false, canLink: canConnect(m, brandId) && !!wooOf(brand), hasSite: !!wooOf(brand) };
    if (action === 'state') return { linked: true, user: cred.user, site: cred.url };
    if (cred.pending) cred = await settle(db, brandId, cred);
    const wp = W.wpClient(cred), D = db.collection(`${B}/m/seo/postEdits`), metaRef = i => db.doc(`${B}/m/seo/posts/${i}`);
    if (action === 'list') {
      const rows = [];
      for (let page = 1; page <= 5; page++) {
        const l = await wp('GET', `wp/v2/posts?context=edit&status=publish,draft,pending,future&per_page=50&page=${page}&orderby=modified&_fields=id,title,status,link,slug,modified_gmt,date_gmt`);
        rows.push(...l.map(W.listRow)); if (l.length < 50) break;
      }
      return { linked: true, canEdit: canEditSeo(role), rows };
    }
    const CAT = 'wp/v2/product_cat', catF = '_fields=id,name,count,link,parent,description';
    if (action === 'cats') {
      const rows = [];
      for (let page = 1; page <= 5; page++) { const l = await wp('GET', `${CAT}?per_page=100&page=${page}&${catF}`); rows.push(...l.map(W.catRow)); if (l.length < 100) break; }
      return { linked: true, canEdit: canEditSeo(role), rows: rows.map(({ content, ...c }) => ({ ...c, words: content.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length })) };
    }
    if (!canEditSeo(role)) throw new HttpsError('permission-denied', 'تعديل المقالات لمسؤول السيو أو مدير القسم.');
    if (action === 'image') {
      const f = W.imageOf(req.data), x = await wp('POST', 'wp/v2/media', f.buf, { 'Content-Type': req.data.type, 'Content-Disposition': `attachment; filename="${f.file}"` });
      if (req.data.alt) await wp('POST', `wp/v2/media/${x.id}`, { alt_text: String(req.data.alt).slice(0, 200) });
      return { id: x.id, url: x.source_url };
    }
    if (id != null && !/^\d{1,12}$/.test(String(id))) throw new HttpsError('invalid-argument', 'المقال مش معروف.');
    const read = async i => W.fullPost(await wp('GET', `wp/v2/posts/${i}?context=edit`));
    const { plugin } = await W.siteInfo(cred.url), canMeta = plugin === 'rankmath';
    // المنشور: زي ما الصفحة بتعرضه. المسودة: آخر حاجة اتكتبت من هنا
    // الكلمة المفتاحية مابتظهرش في الصفحة، فبتيجي من آخر حفظ من هنا
    const seoNow = async p => { if (!canMeta) return null; const mine = (await metaRef(p.id).get()).data()?.seo || {}; return { title: '', desc: '', ...mine, ...(p.status === 'publish' ? await W.liveSeo(p.link) || {} : {}), kw: mine.kw ?? null }; }; // null = مانعرفهاش، فالترجيع مايلمسهاش
    const lastEdit = async p => (await D.where('postId', '==', p.id).select('at', 'undone', 'afterModified', 'byName').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(e => !e.undone).sort((a, b) => b.at.localeCompare(a.at));
    const view = async p => { const e = (await lastEdit(p))[0]; return { ...p, seo: await seoNow(p), canMeta, last: e && e.afterModified === p.modified ? { id: e.id, at: e.at, byName: e.byName } : null }; };
    if (action === 'get') {
      const [cats, cfg, p] = await Promise.all([wp('GET', 'wp/v2/categories?per_page=100&_fields=id,name'), db.doc(`${B}/m/products/config/journey`).get(), id ? read(id) : null]);
      const img = p?.media ? await wp('GET', `wp/v2/media/${p.media}?_fields=id,source_url`).catch(() => null) : null;
      return { post: p ? { ...await view(p), image: img?.source_url || null } : null, canMeta, host: new URL(cred.url).host, cats: cats.map(c => ({ id: c.id, name: W.decode(c.name) })), limits: rulesOf(cfg.data()).seo };
    }
    if (action === 'cat' || action === 'catSave' || action === 'catUndo') {
      const C = db.collection(`${B}/m/seo/catEdits`), now = W.catRow(await wp('GET', `${CAT}/${id}?${catF}`));
      const seo = canMeta ? await W.liveSeo(now.link) || { title: '', desc: '' } : null;
      const [last, prev] = (await C.where('catId', '==', now.id).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(e => !e.undone).sort((a, b) => b.at.localeCompare(a.at));
      const shape = (c, s, l) => ({ ...c, seo: s, last: l && W.sameCat(l.after, c) ? { id: l.id, at: l.at } : null });
      if (action === 'cat') return { cat: shape(now, seo, last), canMeta, limits: rulesOf((await db.doc(`${B}/m/products/config/journey`).get()).data()).seo };
      const undo = action === 'catUndo', v = req.data.values || {};
      if (undo && !last) throw new Error('مفيش تعديل يترجّع.');
      if (!W.sameCat(undo ? last.after : { content: req.data.was }, now)) throw new Error('القسم اتعدّل من مكان تاني. افتحه من جديد وشوف الجديد.');
      const meta = undo ? last.before.seo : W.cleanMeta(v.seo), content = undo ? last.before.content : W.cleanCat(v, now);
      if (meta && !canMeta) throw new Error('عنوان ووصف جوجل للأقسام بيتكتبوا من هنا لمواقع Rank Math بس.');
      const ref = undo ? null : C.doc();
      if (ref) await ref.set({ catId: now.id, name: now.name, before: { content: now.content, seo: meta ? seo : null }, at: new Date().toISOString(), by: email, byName: m?.name || email, undone: true });
      if (meta) await W.writeMeta(wp, id, meta, 'term');
      // حفظ القسم نفسه كمان لما السيو بس يتغيّر، عشان كاش الصفحة يتجدد
      const next = W.catRow(await wp('POST', `${CAT}/${id}`, { description: content ?? now.content }));
      if (ref) await ref.update({ undone: false, after: { content: next.content } }); else await C.doc(last.id).update({ undone: true, undoneBy: email, undoneAt: new Date().toISOString() });
      await log(`${undo ? 'رجّع آخر تعديل على' : 'عدّل'} قسم: ${now.name}`);
      return { cat: shape(next, meta || seo, undo ? prev : { id: ref.id, at: new Date().toISOString(), after: { content: next.content } }) };
    }
    if (action === 'trash') {
      const p = await read(id);
      if (p.status === 'publish') throw new Error('المقال منشور. رجّعه مسودة الأول.');
      await wp('DELETE', `wp/v2/posts/${id}`); await log(`نقل مسودة مقال لسلة المهملات: ${p.title}`); return { ok: true };
    }
    if (action === 'undo') {
      const p = await read(id), [e, prev] = await lastEdit(p);
      if (!e) throw new Error('مفيش تعديل يترجّع.');
      if (e.afterModified !== p.modified) throw new Error('المقال اتعدّل من الموقع بعد آخر حفظ من هنا، فالترجيع ممكن يضيّع التعديل ده.');
      const b = (await D.doc(e.id).get()).data().before;
      if (b.seo && canMeta) { const { kw, ...rest } = b.seo, seo = kw == null ? rest : b.seo; await W.writeMeta(wp, id, seo); await metaRef(id).set({ seo }, { merge: true }); }
      const n = W.fullPost(await wp('POST', `wp/v2/posts/${id}?context=edit`, W.restoreBody(b)));
      await D.doc(e.id).update({ undone: true, undoneBy: email, undoneAt: new Date().toISOString() });
      if (prev) await D.doc(prev.id).update({ afterModified: n.modified });
      await log(`رجّع آخر تعديل على مقال: ${n.title}`); return { post: await view(n) };
    }
    if (action === 'save') {
      const v = req.data.values || {}, meta = W.cleanMeta(v.seo);
      if (meta && !canMeta) throw new Error('عنوان ووصف جوجل للمقالات بيتكتبوا من هنا لمواقع Rank Math بس.');
      const before = id ? await read(id) : null;
      if (before && req.data.modified !== before.modified) throw new Error('المقال اتعدّل من مكان تاني بعد ما فتحته. انسخ كلامك وافتحه من جديد.');
      const body = W.cleanPost(v, before || {}, !before), seoBefore = before && meta ? await seoNow(before) : null;
      if (body.status === 'publish' && before.status !== 'publish') {
        const lim = rulesOf((await db.doc(`${B}/m/products/config/journey`).get()).data()).seo, s = meta || await seoNow(before);
        const no = blockers(postChecks({ title: body.title ?? before.title, content: body.content ?? before.content, media: body.featured_media ?? before.media, seo: s }, lim, canMeta));
        if (no.length) throw new Error(`المقال لسه مش جاهز للنشر. الناقص:\n${no.join('\n')}`);
      }
      let p = before || W.fullPost(await wp('POST', 'wp/v2/posts?context=edit', body));
      let ref = null;
      if (before) { // النسخة القديمة بتتحفظ قبل أي كتابة
        ref = D.doc(); await ref.set({ postId: before.id, title: before.title, before: W.snapshot(before, seoBefore), at: new Date().toISOString(), by: email, byName: m?.name || email, undone: true });
      }
      if (meta) { await W.writeMeta(wp, p.id, meta); await metaRef(p.id).set({ seo: meta }, { merge: true }); }
      if (before) { p = W.fullPost(await wp('POST', `wp/v2/posts/${id}?context=edit`, Object.keys(body).length ? body : { status: before.status })); await ref.update({ undone: false, afterModified: p.modified }); }
      await log(`${!before ? 'كتب مسودة مقال' : before.status !== 'publish' && p.status === 'publish' ? 'نشر مقال' : before.status === 'publish' && p.status !== 'publish' ? 'رجّع مقال مسودة' : 'عدّل مقال'}: ${p.title}`);
      return { post: await view(p) };
    }
    throw new HttpsError('invalid-argument', 'الطلب مش معروف.');
  } catch (e) { if (e instanceof HttpsError) throw e; if (e.hostBlocked && e.retry) { dropInstance(req); throw new HttpsError('unavailable', BLOCKED_TEXT); } console.error('seoPosts', brandId, action, e.message); throw new HttpsError('failed-precondition', e.message); }
});
