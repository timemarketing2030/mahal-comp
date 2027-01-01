// الباك أب الموحّد للمنصة: كل يوم (ولما مدير النظام يدوس «باك أب دلوقتي») بيلف على كل البيانات
// ويكتبها في شيت الباك أب: شيت «باك أب - <البراند>» لكل براند (تاب لكل مجموعة بيانات في كل قسم)،
// وشيت «المنصة» للبيانات العامة (الفريق، المهام، الشات، آخر الأحداث). النسخة الأساسية على Firebase؛ الشيت للرجوع بس.
// مفيش حاجة خاصة بقسم ولا ببراند هنا: أي قسم جديد بياناته تحت brands/<b>/m/<id>/… بتتنسخ لوحدها.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { relayCall } from './salla-http.js';
import { driveCall } from './gdrive.js';
import * as B from './backup-model.js';
import { bundleForBackup } from './platform-pii.js';
import * as INF from './influencers-model.js';

const WS = 'workspaces/mahal';
const db = () => getFirestore('mahal');
const PLATFORM = '_platform';
const SCAN_SUBS_UNDER = 300;   // المجموعات الصغيرة بس بندوّر جواها على مجموعات فرعية (الطلبات مثلًا لأ)
const EVENTS_DAYS = 30;

// أقسام ليها شكل باك أب مرتب بأسامي عربي (بدل الحقول الخام). القسم بيقول مجموعاته اللي بتتغطى.
const PRETTY = {
  influencers: {
    covers: ['people', 'collabs'],
    async tabs(mod) {
      const [p, c, s] = await Promise.all([mod.collection('people').get(), mod.collection('collabs').get(), mod.collection('stats').doc('coupons').get()]);
      return INF.backupTabs(p.docs.map(d => ({ id: d.id, ...d.data() })), c.docs.map(d => ({ id: d.id, ...d.data() })), s.data() || {});
    },
  },
};

// بيلف على مجموعة ومجموعاتها الفرعية، ويجمّع المستندات حسب «شكل المسار» (معرّفات المستندات بتبقى *)
async function walk(col, rel, groups, depth = 0, skip = new Set()) {
  if (B.SKIP_COLLECTIONS.has(col.id) || B.SKIP_PATHS.has(rel) || skip.has(rel)) return;
  const snap = col.id === 'events' && depth === 0
    ? await col.where('at', '>=', new Date(Date.now() - EVENTS_DAYS * 864e5)).get()
    : await col.get();
  const g = groups.get(rel) || { rel, docs: [], multi: false };
  if (groups.has(rel)) g.multi = true;
  groups.set(rel, g);
  for (const d of snap.docs) g.docs.push({ id: d.id, path: d.ref.path.split('/').slice(-4).join('/'), data: rel === 'bundles' ? bundleForBackup(d.data()) : d.data() });
  if (depth >= 4 || snap.size > SCAN_SUBS_UNDER) return;
  const refs = await col.listDocuments(); // فيها المستندات «الفاضية» اللي ليها مجموعات بس (زي m/<قسم>)
  for (const ref of refs.slice(0, SCAN_SUBS_UNDER)) {
    const subs = await ref.listCollections();
    for (const sub of subs) {
      const key = col.id === 'm' ? `${rel}/${ref.id}/${sub.id}` : `${rel}/*/${sub.id}`;
      await walk(sub, key, groups, depth + 1, skip);
    }
  }
}

const HIDE = /^(transactions|expenses|m\/accounting|m\/products\/costs)\b/;
async function brandTabs(brandId) {
  const ref = db().doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data() || {};
  const tabs = [], index = [];
  const push = (t, source, extra = {}) => { tabs.push(t); index.push({ tab: t.tab, source, rows: t.rows.length, ...extra }); };
  push(B.keyValueTab('إعدادات البراند', brand), `brands/${brandId}`);

  const skip = new Set();
  for (const [mod, p] of Object.entries(PRETTY)) {
    const mref = ref.collection('m').doc(mod);
    try {
      const pt = await p.tabs(mref);
      if (pt.some(t => t.rows.length)) for (const t of pt) push(t, `m/${mod}`);
      for (const c of p.covers) skip.add(`m/${mod}/${c}`);
    } catch (e) { console.warn('backup pretty', mod, e.message); }
  }

  const groups = new Map();
  for (const col of await ref.listCollections()) await walk(col, col.id, groups, 0, skip);
  const used = new Set(tabs.map(t => t.tab));
  for (const g of [...groups.values()].sort((a, b) => a.rel.localeCompare(b.rel))) {
    if (!g.docs.length) continue;
    let name = B.tabName(g.rel), i = 2;
    while (used.has(name)) name = `${B.tabName(g.rel).slice(0, 90)} ${i++}`;
    used.add(name);
    const t = B.toTable(g.docs, { withPath: g.multi || g.rel.includes('*') });
    push({ tab: name, header: t.header, rows: t.rows }, g.rel, { truncated: t.truncated });
  }
  const copy = brand.storage?.drive && brand.storage.drive.backup !== false && brand.storage.copySheet?.id || null; // البراند رابط درايفه: نسخة من الباك أب عنده كمان، إلا لو قفلها
  const closed = copy && (await db().collection(`${WS}/members`).get()).docs.some(d => d.data().brands?.[brandId]?.ownerOff?.includes('accounting')); // الحسابات مقفولة عن مالك البراند: ماتروحش درايفه
  return { tabs, index, sheetId: brand.storage?.sheet?.id || null, name: brand.name || brandId, copy, hide: closed ? new Set(index.filter(x => HIDE.test(x.source)).map(x => x.tab)) : new Set() };
}

async function platformTabs() {
  const ws = db().doc(WS);
  const tabs = [], index = [];
  const groups = new Map();
  for (const col of await ws.listCollections()) if (col.id !== 'brands') await walk(col, col.id, groups);
  for (const g of [...groups.values()].sort((a, b) => a.rel.localeCompare(b.rel))) {
    if (!g.docs.length) continue;
    const t = B.toTable(g.docs, { withPath: g.rel.includes('*') });
    const tab = B.tabName(g.rel);
    tabs.push({ tab, header: t.header, rows: t.rows });
    index.push({ tab, source: g.rel, rows: t.rows.length, truncated: t.truncated, note: g.rel === 'events' ? `آخر ${EVENTS_DAYS} يوم` : '' });
  }
  // الأقسام اللي للإدارة بس (زي الموردين): تاب لكل قسم فيه كل البراندات
  const brands = await db().collection(`${WS}/brands`).get();
  for (const mod of B.MANAGERS_ONLY) {
    const docs = [];
    for (const b of brands.docs) for (const d of (await b.ref.collection('m').doc(mod).collection('list').get()).docs) { const { photos, ...x } = d.data(); docs.push({ id: d.id, data: { brandId: b.id, ...x, photos: photos?.length || 0 } }); } // الصور نفسها على Firebase بس
    if (!docs.length) continue;
    const t = B.toTable(docs), tab = B.tabName(`m/${mod}`);
    tabs.push({ tab, header: t.header, rows: t.rows });
    index.push({ tab, source: `brands/*/m/${mod}/list`, rows: t.rows.length, truncated: t.truncated });
  }
  const sheet = (await db().doc(`${WS}/backup/${PLATFORM}`).get()).data()?.sheet;
  return { tabs, index, sheetId: sheet?.id || null, name: 'المنصة' };
}

// بيكتب التابات في الشيت على دفعات، ويسجّل النتيجة في workspaces/mahal/backup/<id>
async function write(id, built) {
  const started = Date.now(), at = new Date().toISOString();
  const status = { at, ok: false, error: null, tabs: built.index.length, rows: built.index.reduce((s, e) => s + (e.rows || 0), 0), failed: [] };
  if (!built.sheetId) status.error = id === PLATFORM ? 'شيت باك أب المنصة لسه مااتعملش (من الإدارة).' : 'شيت الباك أب للبراند ده لسه مااتعملش (من إعدادات البراند ← الملفات).';
  else {
    const all = [B.indexTab(built.index, at), ...built.tabs];
    for (const part of B.batches(all)) {
      try {
        const r = await relayCall({ action: 'backupTabs', sheetId: built.sheetId, tabs: part }, { timeoutMs: 300000 });
        if (!r?.ok) status.failed.push(...part.map(t => t.tab)), status.error = r?.error || 'الوسيط ماردّش صح.';
      } catch (e) { status.failed.push(...part.map(t => t.tab)); status.error = e.message; }
    }
    status.ok = !status.failed.length;
  }
  if (built.copy) {
    status.copy = { ok: true, error: null };
    for (const part of B.batches([B.indexTab(built.index.filter(x => !built.hide.has(x.tab)), at), ...built.tabs.filter(t => !built.hide.has(t.tab))])) {
      const r = await driveCall(id, { action: 'backupTabs', sheetId: built.copy, tabs: part }, { timeoutMs: 300000 }).catch(e => ({ ok: false, error: e.message }));
      if (!r?.ok) { status.copy = { ok: false, error: r?.error || 'الدرايف ماردّش صح.' }; break; }
    }
  } else status.copy = null;
  status.ms = Date.now() - started;
  status.index = built.index.slice(0, 200);
  await db().doc(`${WS}/backup/${id}`).set(status, { merge: true });
  return status;
}

export async function backupOne(id) {
  const built = id === PLATFORM ? await platformTabs() : await brandTabs(id);
  return write(id, built);
}

export async function backupAll() {
  const out = {};
  const brands = await db().collection(`${WS}/brands`).get();
  for (const b of brands.docs) {
    if (b.data().archived) continue;
    try { out[b.id] = await backupOne(b.id); } catch (e) { out[b.id] = { ok: false, error: e.message }; await db().doc(`${WS}/backup/${b.id}`).set({ at: new Date().toISOString(), ok: false, error: e.message }, { merge: true }); }
  }
  try { out[PLATFORM] = await backupOne(PLATFORM); } catch (e) { out[PLATFORM] = { ok: false, error: e.message }; }
  return out;
}

async function requireAdmin(auth) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db().doc(`${WS}/members/${email}`).get()).data();
  if (!m?.isAdmin && !m?.isOwner) throw new HttpsError('permission-denied', 'الباك أب للمالك ومدير النظام بس.');
  return email;
}

// كل يوم 2 الفجر بتوقيت الرياض: كل البراندات + المنصة
export const platformBackup = onSchedule({ region: 'europe-west1', schedule: 'every day 02:00', timeZone: 'Asia/Riyadh', timeoutSeconds: 1800, memory: '1GiB' }, async () => {
  const r = await backupAll();
  console.log('platformBackup', JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ok: v.ok, tabs: v.tabs, rows: v.rows, error: v.error }]))));
});

// من الإدارة: { action: 'run', id? } باك أب دلوقتي (براند واحد، أو _platform، أو الكل) · { action: 'provision' } يعمل شيت المنصة
export const backupNow = onCall({ region: 'europe-west1', timeoutSeconds: 1800, memory: '1GiB' }, async req => {
  const email = await requireAdmin(req.auth);
  const { action = 'run', id } = req.data || {};
  if (action === 'provision') {
    let r;
    try { r = await relayCall({ action: 'provisionBrand', brandId: 'platform', name: 'المنصة' }); }
    catch (e) { throw new HttpsError('unavailable', 'الدرايف ماردّش: ' + e.message); }
    if (!r?.ok || !r.sheet?.id) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أعمل الشيت.');
    await db().doc(`${WS}/backup/${PLATFORM}`).set({ sheet: r.sheet, folder: r.folder || null, provisionedBy: email }, { merge: true });
    return { sheet: r.sheet };
  }
  try { return id ? { [id]: await backupOne(id) } : await backupAll(); }
  catch (e) { throw new HttpsError('internal', e.message); }
});
