// نسخة زيادة من مرفقات الشات على الدرايف (باك أب). الشات نفسه بيعتمد على Firebase Storage بس؛
// الدالة دي كل ساعة بتنسخ المرفقات الجديدة لفولدر الباك أب على الدرايف (من غير مشاركة باللينك).
// الخاص والجروبات و«تذكيراتي» مابيتنسخوش: مايتقروش غير لأصحابهم.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { driveCall } from './gdrive.js';
import { relayCall } from './salla-http.js';
import { parseChatId } from './chat.js';

const WS = 'workspaces/mahal';
const PLATFORM = '_platform';
export const CHAT_BUCKET = 'ajdad-products.firebasestorage.app';
export const CHUNK = 4 * 1024 * 1024; // مضاعف 256 كيلو زي ما الدرايف عايز
const db = () => getFirestore('mahal');

const clean = s => String(s || '').replace(/[\/\\:*?"<>|\n\r]+/g, '-').trim().slice(0, 80);
const pad = n => String(n).padStart(2, '0');

// القنوات بس (الكل / فريق البراند / قسم). الباقي null = مايتنسخش
export function backupScope(chatId) {
  const c = parseChatId(chatId);
  if (!c || c.kind !== 'channel') return null;
  if (c.scope === 'all') return { brandId: null, room: 'الكل' };
  if (c.scope === 'brand') return { brandId: c.brandId, room: 'فريق البراند' };
  return { brandId: c.brandId, room: c.module };
}

// البراند رابط درايفه وقافل نسخة الباك أب عنده (صاحب الحساب ممكن يكون حد من الفريق): المرفقات تفضل على درايف المنصة
export const keepCentral = brand => !!brand?.storage?.drive && brand.storage.drive.backup === false;

// الفولدر: باك أب البراند (أو فولدره الرئيسي)، ولـ«الكل» فولدر المنصة
export function backupRoot(scope, brand, platform) {
  if (!scope) return null;
  if (!scope.brandId) return platform?.folder?.id || null;
  const s = keepCentral(brand) ? brand.storage.central : brand?.storage;
  return s?.backup?.id || s?.folder?.id || null;
}

export function backupPath(scope, at) {
  const d = new Date(at);
  return ['الشات', clean(scope.room) || 'عام', `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`];
}

// اسم الملف بالتاريخ والباعت عشان يبان مين بعت إيه
export function backupName(m, at) {
  const d = new Date(new Date(at).getTime() + 3 * 3600e3); // توقيت الرياض
  const stamp = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
  return `${stamp}_${clean(m.name || m.from) || 'مجهول'}_${clean(m.file?.name) || 'ملف'}`.slice(0, 200);
}

// مسار الملف جوه البكت من لينك التحميل بتاعه
export function storagePath(url, bucket = CHAT_BUCKET) {
  const pre = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/`;
  const u = String(url || '');
  if (!u.startsWith(pre)) return null;
  const p = decodeURIComponent(u.slice(pre.length).split('?')[0]);
  return p.startsWith('chat/') ? p : null;
}

export function chunks(size, chunk = CHUNK) {
  const out = [];
  for (let o = 0; o < size; o += chunk) out.push([o, Math.min(o + chunk, size)]);
  return out;
}

export async function upload(root, path, name, mime, buf, call) {
  const s = await call({ action: 'uploadStart', folderId: root, path, name, mime, size: buf.length });
  if (!s?.ok || !s.url) throw new Error(s?.error || 'الوسيط ماردّش');
  let r = null;
  for (const [a, b] of chunks(buf.length)) {
    r = await call({ action: 'uploadChunk', url: s.url, offset: a, total: buf.length, data: buf.subarray(a, b).toString('base64') }, { timeoutMs: 120000 });
    if (!r?.ok) throw new Error(r?.error || 'جزء ماترفعش');
  }
  if (!r?.done) throw new Error('الرفع ماخلصش');
  return r.file;
}

export async function backupChats({ call = null, limit = 100 } = {}) {
  const store = db(), bucket = getStorage().bucket(CHAT_BUCKET);
  const curRef = store.doc(`${WS}/counters/chatBackup`);
  const cursor = (await curRef.get()).data() || {};
  const platform = (await store.doc(`${WS}/backup/${PLATFORM}`).get()).data() || null;
  const brands = new Map();
  const out = {};
  for (const c of (await store.collection(`${WS}/chats`).get()).docs) {
    const scope = backupScope(c.id);
    if (!scope) continue;
    if (scope.brandId && !brands.has(scope.brandId)) brands.set(scope.brandId, (await store.doc(`${WS}/brands/${scope.brandId}`).get()).data() || null);
    const root = backupRoot(scope, brands.get(scope.brandId), platform);
    if (!root) { out[c.id] = { skipped: 'مفيش فولدر باك أب' }; continue; }
    const since = Number(cursor[c.id] || 0);
    const snap = await c.ref.collection('messages').where('at', '>', new Date(since)).orderBy('at').limit(limit).get();
    let done = 0, last = since;
    for (const d of snap.docs) {
      const m = d.data(), at = m.at?.toDate?.()?.getTime() || 0;
      const p = !m.deleted && m.file ? storagePath(m.file.url) : null;
      try {
        if (p) {
          const [buf] = await bucket.file(p).download().catch(e => { if (e.code === 404) return [null]; throw e; });
          if (buf) await upload(root, backupPath(scope, at), backupName(m, at), m.file.type || 'application/octet-stream', buf, call || (keepCentral(brands.get(scope.brandId)) ? relayCall : (p, o) => driveCall(scope.brandId, p, o)));
          if (buf) done++;
        }
        last = at;
      } catch (e) { out[c.id] = { done, error: String(e.message || e).slice(0, 200) }; break; }
    }
    if (last > since) await curRef.set({ [c.id]: last }, { merge: true });
    if (!out[c.id]) out[c.id] = { done };
  }
  return out;
}

export const chatBackup = onSchedule({ region: 'europe-west1', schedule: 'every 60 minutes', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const r = await backupChats();
  console.log('chatBackup', JSON.stringify(r));
});
