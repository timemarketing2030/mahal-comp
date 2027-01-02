// البلوجرز والمؤثرين (السيرفر): مبيعات أكواد الخصم من الطلبات، ونزول التعاون المدفوع في الحسابات، والباك أب للشيت.
// الحسابات نفسها في influencers-model.js (نسخة من src/modules/influencers/model.js).
import { defaultDue, dueRules } from './task-due.js';
import { APP_ORIGINS } from './origins.js';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { relayCall } from './salla-http.js';
import { driveCall } from './gdrive.js';
import { brandSheet } from './backup-model.js';
import * as M from './influencers-model.js';
import { fetchVideoStats, platformOf, fetchProfileStats, profileSupported } from './video-stats.js';
import { modRole } from './roles.js';
import { makeNotifier } from './notify.js';

const WS = 'workspaces/mahal';
const db = () => getFirestore('mahal');
const ORDERS_DAYS = 400; // الأكواد بتتحسب من طلبات آخر ~سنة

async function roleOf(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db().doc(`${WS}/members/${email}`).get()).data();
  const role = modRole(m, brandId, 'influencers');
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

  // 1) مبيعات الأكواد: كل تعاون من طلبات البراند بتاعه (القسم عام، والكامبين بيحدد البراند)
  const live = collabs.filter(c => !c.deleted && c.couponCode);
  const codes = [...new Set(live.map(c => M.code(c.couponCode)))];
  let stats = (await D.doc(`${I}/stats/coupons`).get()).data() || {};
  if (codes.length && !quick) {
    const since = new Date(Date.now() - ORDERS_DAYS * 864e5).toISOString();
    const groups = new Map();
    for (const c of live) { const b = M.brandOf(c, brandId); if (!groups.has(b)) groups.set(b, new Set()); groups.get(b).add(M.code(c.couponCode)); }
    const all = {}; let orders = 0;
    for (const [b, set] of groups) {
      const os = await D.collection(`${WS}/brands/${b}/orders`).where('createdAt', '>=', since).select('status', 'total', 'coupons', 'createdAt').get().catch(() => null);
      if (!os) continue;
      orders += os.size;
      Object.assign(all, M.couponStatsFrom(os.docs.map(d => d.data()), [...set]));
    }
    stats = { codes: all, at: new Date().toISOString(), orders };
    await D.doc(`${I}/stats/coupons`).set(stats);
  }

  // 2) التعاون المدفوع ← مصروف تسويق في حسابات البراند بتاعه (إلا لو البراند قافل ده)
  let expenses = 0;
  const brandsCache = new Map([[brandId, brand]]);
  const brandDoc = async b => { if (!brandsCache.has(b)) brandsCache.set(b, (await D.doc(`${WS}/brands/${b}`).get()).data() || null); return brandsCache.get(b); };
  const batch = D.batch();
  for (const c of collabs) {
    if (!c.paid && !c.deleted && c.stage !== 'cancelled') continue; // مالوش مصروف ومااتعملّوش قبل كده
    const target = M.brandOf(c, brandId), tb = await brandDoc(target);
    const e = M.expenseFor(c, stats);
    if (tb && !tb.modules?.influencers?.noAccounting) { batch.set(D.doc(`${WS}/brands/${target}/m/accounting/expenses/${e.id}`), { ...e.data, at: new Date().toISOString(), by: 'influencers' }, { merge: true }); expenses++; }
    // لو التعاون اتنقل لبراند تاني: يتشال من حسابات البراند الأساسي
    if (target !== brandId) batch.set(D.doc(`${B}/m/accounting/expenses/${e.id}`), { deleted: true, source: 'influencers', collabId: c.id, at: new Date().toISOString() }, { merge: true });
  }
  if (expenses || collabs.some(c => M.brandOf(c, brandId) !== brandId)) await batch.commit();

  // 3) الباك أب: لو فيه تغيير من آخر مرة (أو طلب يدوي)
  const changed = [...people, ...collabs].some(x => (x.at || '') > (last.at || '')) || (stats.at || '') > (last.at || '');
  let backup = null;
  if ((force || changed) && !quick) {
    const sheet = brandSheet(brand), sheetId = sheet?.id;
    if (!sheetId) backup = { ok: false, error: 'شيت الباك أب للبراند ده لسه مااتعملش.' };
    else {
      try {
        const p = { action: 'backupTabs', sheetId, tabs: M.backupTabs(people, collabs, stats) }, r = await (sheet.own ? driveCall(brandId, p) : relayCall(p));
        backup = r?.ok ? { ok: true } : { ok: false, error: r?.error || 'الوسيط ماردّش صح. (اتأكد إن إضافة backupTabs اتحطت في الوسيط)' };
      } catch (e) { backup = { ok: false, error: e.message }; }
    }
    backup = { ...backup, error: backup.error || null, at: new Date().toISOString(), people: people.filter(p => !p.deleted).length, collabs: collabs.filter(c => !c.deleted).length };
    await D.doc(`${I}/stats/backup`).set(backup);
  }
  return { codes: codes.length, expenses, backup };
}

export const influencersCatalog = onCall({ region: 'europe-west1', timeoutSeconds: 60, memory: '512MiB' }, async req => {
  const { brandId, of } = req.data || {};
  await roleOf(req.auth, brandId);
  // of: كتالوج براند تاني (الكامبين لبراند غير البراند الأساسي للقسم)
  const target = of && /^[\w-]{1,60}$/.test(of) ? of : brandId;
  if (target !== brandId && !(await db().doc(`${WS}/brands/${target}`).get()).exists) throw new HttpsError('not-found', 'البراند مش موجود.');
  return { items: await catalog(target) };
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
    try { const videos = await dailyVideos(b.id); await refreshProfiles(b.id).catch(e => console.warn('profiles', b.id, e.message)); console.log('influencersDaily', b.id, videos, JSON.stringify(await refresh(b.id))); } catch (e) { console.warn('influencersDaily', b.id, e.message); }
  }
});

// ─────────── أرقام الفيديوهات ───────────
// بيسحب أرقام كل فيديو في المستند (تعاون أو بلوجر) ويكتبها في auto، ولو فيديو تيك توك بيحدّث متابعين البلوجر.
const SAMPLE_EVERY_DAYS = 7, COLLAB_WINDOW_DAYS = 45, MAX_FETCH = 60;
async function refreshVideos(brandId, kind, id, { onlyStale = false } = {}) {
  const D = db(), I = `${WS}/brands/${brandId}/m/influencers`;
  const ref = D.doc(`${I}/${kind === 'person' ? 'people' : 'collabs'}/${id}`);
  const doc = (await ref.get()).data();
  if (!doc) throw new Error('مش موجود.');
  const list = kind === 'person' ? (doc.videos || []) : M.videosOf(doc);
  if (!list.length) return { videos: [], fetched: 0 };
  const stale = v => !v.auto?.fetchedAt || Date.now() - Date.parse(v.auto.fetchedAt) > (kind === 'person' ? SAMPLE_EVERY_DAYS : 1) * 864e5 - 36e5;
  let fetched = 0, follow = null;
  const videos = [];
  for (const v of list) {
    if (onlyStale && !stale(v)) { videos.push(v); continue; }
    const r = await fetchVideoStats(v.url);
    fetched++;
    const { followers, author, ...auto } = r;
    // لو السحب فشل نسيب آخر أرقام نجحت ونكتب السبب بس
    videos.push({ ...v, platform: v.platform || r.platform || platformOf(v.url), auto: r.error ? { ...(v.auto || {}), error: r.error, fetchedAt: r.fetchedAt } : { ...auto, author: author || null } });
    if (!r.error && r.platform === 'tiktok' && followers) follow = { user: author, followers };
  }
  const patch = { videos, videosAt: new Date().toISOString() };
  if (kind === 'collab' && !doc.videos?.length) patch.contentUrl = doc.contentUrl || null;
  await ref.set(patch, { merge: true });
  // متابعين تيك توك للبلوجر من صفحة الفيديو
  const personId = kind === 'person' ? id : doc.personId;
  if (follow && personId) {
    const pref = D.doc(`${I}/people/${personId}`), p = (await pref.get()).data();
    const tk = p?.platforms?.tiktok;
    if (p && (!tk?.user || String(tk.user).toLowerCase() === String(follow.user || '').toLowerCase()))
      await pref.set({ platforms: { tiktok: { user: tk?.user || follow.user, followers: follow.followers, followersAt: new Date().toISOString().slice(0, 10) } } }, { merge: true });
  }
  return { videos, fetched };
}

export const influencerVideos = onCall({ region: 'europe-west1', timeoutSeconds: 180, memory: '512MiB' }, async req => {
  const { brandId, kind, id } = req.data || {};
  const role = await roleOf(req.auth, brandId);
  if (role === 'viewer') throw new HttpsError('permission-denied', 'السحب للمنسق أو مدير القسم.');
  if (!['person', 'collab'].includes(kind) || !id) throw new HttpsError('invalid-argument', 'ناقص بيانات.');
  try { return await refreshVideos(brandId, kind, String(id)); } catch (e) { throw new HttpsError('internal', e.message); }
});

// يوميًا: فيديوهات التعاونات اللي اتنشرت آخر 45 يوم (المشاهدات بتزيد)، وعينات البلوجرز كل أسبوع
async function dailyVideos(brandId) {
  const D = db(), I = `${WS}/brands/${brandId}/m/influencers`;
  const since = new Date(Date.now() - COLLAB_WINDOW_DAYS * 864e5).toISOString().slice(0, 10);
  const [cs, ps] = await Promise.all([D.collection(`${I}/collabs`).get(), D.collection(`${I}/people`).get()]);
  const jobs = [
    ...cs.docs.filter(d => { const c = d.data(); return !c.deleted && M.videosOf(c).length && (c.publishedAt || c.dueDate || '9') >= since; }).map(d => ['collab', d.id]),
    ...ps.docs.filter(d => !d.data().deleted && (d.data().videos || []).length).map(d => ['person', d.id]),
  ];
  let n = 0;
  for (const [kind, id] of jobs) {
    if (n >= MAX_FETCH) break;
    try { n += (await refreshVideos(brandId, kind, id, { onlyStale: true })).fetched; } catch (e) { console.warn('dailyVideos', brandId, kind, id, e.message); }
  }
  return n;
}

// أرقام حسابات البلوجرز (المتابعين واللايكات وعدد الفيديوهات) من صفحاتهم العامة.
// ids: بلوجرز معيّنين، أو كلهم (اللي آخر سحب ليهم أقدم من أسبوع) بحد أقصى MAX_FETCH في المرة.
async function refreshProfiles(brandId, ids = null, { max = MAX_FETCH } = {}) {
  const D = db(), I = `${WS}/brands/${brandId}/m/influencers`;
  const docs = ids ? await Promise.all(ids.map(id => D.doc(`${I}/people/${id}`).get())) : (await D.collection(`${I}/people`).get()).docs;
  const old = x => !x?.statsAt || Date.now() - Date.parse(x.statsAt) > SAMPLE_EVERY_DAYS * 864e5;
  let fetched = 0, ok = 0; const errors = [];
  for (const d of docs) {
    const p = d.data(); if (!p || p.deleted) continue;
    for (const [k, acc] of Object.entries(p.platforms || {})) {
      if (!acc?.user || !profileSupported(k) || (!ids && !old(acc))) continue;
      if (fetched >= max) return { fetched, ok, errors, more: true };
      const r = await fetchProfileStats(k, acc.user); fetched++;
      const patch = { statsAt: r.fetchedAt, statsError: r.error || null };
      if (!r.error) { ok++; Object.assign(patch, { followers: r.followers ?? acc.followers ?? null, likes: r.likes ?? null, videos: r.videos ?? null, avgLikes: r.avgLikes ?? null, verifiedBadge: r.verified || false, private: r.private || false }); }
      else errors.push(`${p.name || d.id} (${k}): ${r.error}`);
      await d.ref.set({ platforms: { [k]: patch } }, { merge: true });
    }
  }
  return { fetched, ok, errors, more: false };
}

export const influencerProfiles = onCall({ region: 'europe-west1', timeoutSeconds: 540, memory: '512MiB' }, async req => {
  const { brandId, ids = null } = req.data || {};
  const role = await roleOf(req.auth, brandId);
  if (role === 'viewer') throw new HttpsError('permission-denied', 'السحب للمنسق أو مدير القسم.');
  try { return await refreshProfiles(brandId, Array.isArray(ids) ? ids.slice(0, 100).map(String) : null, { max: 150 }); } catch (e) { throw new HttpsError('internal', e.message); }
});

// ─────────── مكتبة البلوجرز: رفع الفيديو الخام على درايف البراند ───────────
// الملف بيروح «<فولدر المحتوى>/البلوجرز/<اسم البلوجر>»، والسجل في m/influencers/media (المتصفح بيكتبه بعد ما الرفع يخلص).
export const influencerUploadStart = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const { brandId, personId, name, mime, size, origin } = req.data || {};
  const role = await roleOf(req.auth, brandId);
  if (role === 'viewer') throw new HttpsError('permission-denied', 'الرفع للمنسق أو مدير القسم.');
  if (!name || !(size > 0)) throw new HttpsError('invalid-argument', 'ناقص اسم الملف أو حجمه.');
  if (size > 5 * 1024 ** 3) throw new HttpsError('invalid-argument', 'أكبر حجم 5 جيجا.');
  const B = `${WS}/brands/${brandId}`, brand = (await db().doc(B).get()).data() || {};
  const root = brand.storage?.content?.id || brand.storage?.folder?.id;
  if (!root) throw new HttpsError('failed-precondition', 'فولدر الدرايف للبراند ده لسه مااتعملش (الإدارة ← البراند ← الملفات والباك أب).');
  const p = personId ? (await db().doc(`${B}/m/influencers/people/${personId}`).get()).data() : null;
  let r;
  try { r = await driveCall(brandId, { action: 'uploadStart', folderId: root, path: ['البلوجرز', p?.name || 'عام'], name: String(name).slice(0, 200), mime: mime || 'application/octet-stream', size, origin: APP_ORIGINS.includes(origin) ? origin : null }); }
  catch (e) { throw new HttpsError('unavailable', 'الدرايف ماردّش: ' + e.message); }
  if (!r?.ok) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أبدأ الرفع. (اتأكد إن إضافة uploadStart اتحطت في الوسيط)');
  return { url: r.url, folder: r.folder };
});

export const influencerUploadChunk = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, async req => {
  const { brandId, url, offset = 0, total, data, query = false } = req.data || {};
  const role = await roleOf(req.auth, brandId);
  if (role === 'viewer') throw new HttpsError('permission-denied', 'الرفع للمنسق أو مدير القسم.');
  if (!/^https:\/\/www\.googleapis\.com\/upload\/drive\//.test(String(url || ''))) throw new HttpsError('invalid-argument', 'لينك رفع غلط.');
  const r = await driveCall(brandId, { action: 'uploadChunk', url, offset, total, data, query }).catch(e => ({ ok: false, error: e.message }));
  if (!r?.ok) throw new HttpsError('unavailable', r?.error || 'الجزء ماترفعش.');
  return r;
});

// ─────────── جدول سكريبتات الكامبين ───────────
// مدير القسم/المنسق يملاه بنفسه، أو يبعته لكاتب المحتوى (مهمة + إشعار). الكاتب بيكتب من مهمته حتى لو مالوش دور في البلوجرز،
// وبعد ما يسلّم المدير بيراجع: يعتمد (السكريبت ينزل على تعاون كل بلوجر) أو يرجّعه بملاحظة.
async function meOf(auth) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db().doc(`${WS}/members/${email}`).get()).data();
  if (!m) throw new HttpsError('permission-denied', 'مش في الفريق.');
  return { ...m, email, name: m.name || email };
}
const nameOf = m => m?.name || m?.email || '';
export const influencerScripts = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const { action, brandId, id } = req.data || {};
  if (!/^[\w-]{1,60}$/.test(String(brandId || ''))) throw new HttpsError('invalid-argument', 'البراند ناقص.');
  const me = await meOf(req.auth), role = modRole(me, brandId, 'influencers');
  const editor = role && role !== 'viewer';
  const notify = makeNotifier(db(), WS), from = { email: me.email, name: me.name };
  const I = `${WS}/brands/${brandId}/m/influencers`;
  if (action === 'writers') {
    if (!editor) throw new HttpsError('permission-denied', 'للمنسق أو مدير القسم.');
    const ms = await db().collection(`${WS}/members`).get();
    return ms.docs.map(d => ({ email: d.id, name: d.data().name || d.id, off: !!d.data().disabled })).filter(x => !x.off && x.email !== me.email)
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }
  if (!/^[\w-]{1,80}$/.test(String(id || ''))) throw new HttpsError('invalid-argument', 'الكامبين ناقص.');
  const ref = db().doc(`${I}/campaigns/${id}`), camp = (await ref.get()).data();
  if (!camp || camp.deleted) throw new HttpsError('not-found', 'الكامبين مش موجود.');
  const sc = camp.scripts || {}, isWriter = sc.by === 'writer' && sc.writer === me.email;
  if (!editor && !isWriter && !(role === 'viewer' && action === 'get')) throw new HttpsError('permission-denied', 'الجدول ده مش ليك.');
  const cs = (await db().collection(`${I}/collabs`).where('campaignId', '==', id).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(c => !c.deleted && c.stage !== 'cancelled');
  const ids = [...new Set(cs.map(c => c.personId))].filter(pid => M.termsFor(camp, pid).mode === 'script'); // الجدول للي عليهم سكريبت بس
  const link = '#/all/influencers'; // البيانات تحت البراند الأساسي، والكامبين ممكن يكون لبراند تاني
  const taskRef = db().collection(`${WS}/tasks`);

  if (action === 'get') {
    const ps = await Promise.all(ids.map(pid => db().doc(`${I}/people/${pid}`).get()));
    const brand = camp.brandId && camp.brandId !== brandId ? (await db().doc(`${WS}/brands/${camp.brandId}`).get()).data() : (await db().doc(`${WS}/brands/${brandId}`).get()).data();
    return {
      name: camp.name, brandName: brand?.name || '', date: camp.date || '', delivery: camp.delivery || '', deliverables: camp.deliverables || '', notes: camp.notes || '',
      products: (camp.products || []).map(x => x.name || x.sku).filter(Boolean), general: camp.script?.text || '',
      scripts: { by: sc.by || 'self', writerName: sc.writerName || '', status: sc.status || 'draft', due: sc.due || '', note: sc.note || '', ref: sc.ref || '', reviewNote: sc.reviewNote || '', rows: sc.rows || {} },
      people: ps.map((d, i) => { const p = d.data() || {}; const acc = Object.entries(p.platforms || {}).filter(([, a]) => a?.user).map(([k, a]) => `${k}: @${a.user}`); const T = M.termsFor(camp, ids[i]); return { id: ids[i], name: p.name || cs.find(c => c.personId === ids[i])?.personName || '', accounts: acc, notes: p.notes || '', deliverables: T.deliverables, time: T.time, delivery: T.delivery }; }),
      me: { editor: !!editor, writer: isWriter },
    };
  }

  if (action === 'save') { // submit: الكاتب بيسلّم
    const rows = M.cleanRows(req.data.rows || {}, ids, { refs: !!editor });
    const merged = {}; for (const pid of ids) merged[pid] = { ...(sc.rows?.[pid] || {}), ...(rows[pid] || {}) };
    const up = { rows: merged, at: new Date().toISOString(), atBy: me.email };
    if (editor && typeof req.data.ref === 'string') up.ref = /^https:\/\/\S{3,500}$/.test(req.data.ref.trim()) ? req.data.ref.trim() : '';
    if (editor && !sc.by) { up.by = 'self'; up.status = 'draft'; }
    if (req.data.submit && isWriter) {
      if (!['requested', 'changes'].includes(sc.status)) throw new HttpsError('failed-precondition', 'الجدول مش مستني منك حاجة دلوقتي.');
      if (ids.some(pid => !String(merged[pid]?.text || '').trim())) throw new HttpsError('failed-precondition', 'فيه بلوجر لسه من غير سكريبت.');
      up.status = 'written'; up.writtenAt = new Date().toISOString();
      if (sc.taskId) await taskRef.doc(sc.taskId).set({ done: true, doneAt: new Date(), note: 'سلّم جدول السكريبتات' }, { merge: true }).catch(() => {});
      if (sc.requestedBy) await notify([sc.requestedBy], { type: 'task', key: 'infscripts:' + id, title: `✍️ ${me.name} سلّم سكريبتات «${camp.name}»`, body: 'راجعها واعتمدها أو رجّعها بملاحظة.', link, brandId }, from);
    }
    await ref.set({ scripts: up }, { merge: true });
    return { ok: true, status: up.status || sc.status || 'draft' };
  }

  if (!editor) throw new HttpsError('permission-denied', 'للمنسق أو مدير القسم.');
  if (action === 'request') {
    const writer = String(req.data.writer || '').toLowerCase();
    const w = writer && (await db().doc(`${WS}/members/${writer}`).get()).data();
    if (!w) throw new HttpsError('invalid-argument', 'اختار الكاتب.');
    if (!ids.length) throw new HttpsError('failed-precondition', 'مفيش بلوجر في الكامبين عليه سكريبت.');
    const [ws, br] = await Promise.all([db().doc(WS).get(), db().doc(`${WS}/brands/${brandId}`).get()]);
    const due = /^\d{4}-\d{2}-\d{2}$/.test(req.data.due || '') ? req.data.due : defaultDue(dueRules(ws.data()?.taskRules, br.data()?.taskRules), 'normal', new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10));
    const note = String(req.data.note || '').slice(0, 1500);
    if (sc.taskId && sc.writer !== writer) await taskRef.doc(sc.taskId).set({ cancelled: true, done: true, doneAt: new Date(), note: 'الجدول اتحوّل لحد تاني' }, { merge: true }).catch(() => {});
    const t = sc.taskId && sc.writer === writer ? taskRef.doc(sc.taskId) : taskRef.doc();
    const label = `سكريبتات ${camp.name}`.slice(0, 120);
    await t.set({ assignee: writer, assigneeName: nameOf(w), title: `✍️ اكتب سكريبتات كامبين «${camp.name}» (${ids.length} بلوجر)`, details: note, due: due || null,
      brandId, module: 'influencers', ref: { kind: 'infScripts', id, label, key: `${brandId}/influencers/${id}` }, done: false, cancelled: false, by: me.email, byName: me.name, at: new Date() }, { merge: true });
    await ref.set({ scripts: { by: 'writer', writer, writerName: nameOf(w), status: 'requested', due, note, requestedBy: me.email, requestedAt: new Date().toISOString(), taskId: t.id } }, { merge: true });
    await notify([writer], { type: 'task', key: 'task:' + t.id, title: `✍️ مطلوب منك سكريبتات كامبين «${camp.name}»`, body: [note, due && `لحد ${due}`].filter(Boolean).join('\n'), long: true, link: '#/all/mytasks', brandId }, from);
    return { ok: true, status: 'requested' };
  }
  if (action === 'review') {
    const ok = !!req.data.approve, note = String(req.data.note || '').slice(0, 1500);
    if (ok) {
      const rows = sc.rows || {};
      if (ids.some(pid => !String(rows[pid]?.text || camp.script?.text || '').trim())) throw new HttpsError('failed-precondition', 'فيه بلوجر لسه من غير سكريبت.');
      const b = db().batch(); const next = { ...camp, id, scripts: { ...sc, status: 'approved' } };
      for (const c of cs) b.set(db().doc(`${I}/collabs/${c.id}`), { script: M.scriptFor(next, c.personId) }, { merge: true });
      b.set(ref, { scripts: { status: 'approved', approvedAt: new Date().toISOString(), approvedBy: me.email, reviewNote: '' } }, { merge: true });
      await b.commit();
      if (sc.by === 'writer' && sc.writer) await notify([sc.writer], { type: 'notice', key: 'infscripts:' + id, title: `✅ ${me.name} اعتمد سكريبتات «${camp.name}»`, body: note, link: '#/all/mytasks', brandId }, from);
      return { ok: true, status: 'approved' };
    }
    if (sc.by !== 'writer' || !sc.writer) throw new HttpsError('failed-precondition', 'الجدول مش عند كاتب عشان يرجعله.');
    if (!note.trim()) throw new HttpsError('invalid-argument', 'اكتب المطلوب يتعدّل.');
    await ref.set({ scripts: { status: 'changes', reviewNote: note } }, { merge: true });
    if (sc.taskId) await taskRef.doc(sc.taskId).set({ done: false, doneAt: null, reworkNote: note, reopenedAt: new Date() }, { merge: true }).catch(() => {});
    await notify([sc.writer], { type: 'task', key: 'task:' + (sc.taskId || id), title: `↩️ سكريبتات «${camp.name}» رجعت للتعديل`, body: note, long: true, link: '#/all/mytasks', brandId }, from);
    return { ok: true, status: 'changes' };
  }
  throw new HttpsError('invalid-argument', 'طلب مش معروف.');
});
