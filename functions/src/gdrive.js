// درايف البراند الخاص: البراند اللي مالكه ربط حساب جوجل بتاعه، ملفاته بتتعمل على درايفه هو. واللي مش رابط بيفضل على درايف المنصة (الوسيط) زي ما هو.
// أي كود بيكلّم الدرايف بينادي driveCall(brandId, {action, …}) بدل relayCall: نفس الأوامر ونفس الرد، والاختيار بين الاتنين هنا بس.
// الصلاحية drive.file: المنصة بتشوف الملفات اللي هي عملتها بس، مش باقي درايف البراند. عشان كده أي ملف مش باين على درايف البراند بيتجرّب من القديم.
//   brands/<b>.storage       الفولدرات الشغالة دلوقتي { folder, products, content, backup, sheet (باك أب المنصة) }
//   …storage.drive           { key, email, name, by, at, error, quota, backup (false = نسخة الباك أب ماتنزلش عنده) }   الحساب المربوط (key = رقم حساب جوجل، فكذا براند ينفع على نفس الحساب)
//   …storage.central         فولدرات درايف المنصة قبل الربط · storage.prev: حسابات قديمة لسه بتتنسخ · storage.copySheet: نسخة الباك أب عند البراند
//   secrets/_drive_<key>     التوكن (القواعد قافلاه)
import { createHash } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import { relayCall } from './salla-http.js';
import { AD_PLATFORMS } from './ads-oauth.js';
import { backupTabs, sheetMake, sheetRead, sheetState } from './gsheet.js';

const WS = 'workspaces/mahal', UP = 'https://www.googleapis.com/upload/drive/v3/files', GTOKEN = 'https://oauth2.googleapis.com/token';
export const API = 'https://www.googleapis.com/drive/v3';
// لينك المنصة نفسه (firebase.json بيحوّله لدالة hooks): جوجل بتعرض دومين اللينك ده في صفحة الموافقة
export const REDIRECT = 'https://mahal-comp.web.app/hooks/oauth';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DIR = 'application/vnd.google-apps.folder', GDOC = 'application/vnd.google-apps.document', GSHEET = 'application/vnd.google-apps.spreadsheet';
export const PART = 6 * 1024 * 1024; // مضاعف ٢٥٦ كيلو، والوسيط بيقدر عليه
const SESSION = /^https:\/\/www\.googleapis\.com\/upload\/drive\//;

// code: gone (مش موجود أو مش باين للمنصة) · auth (الربط اتلغى) · full (المساحة خلصت) · root (فولدر البراند اتمسح) · off (الخدمة مقفولة)
export class DriveError extends Error { constructor(m, code = null) { super(m); this.code = code; } }
const q = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const clean = s => String(s || '').replace(/[\/\\]/g, '-').trim().slice(0, 100);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ─────────── حساب جوجل ───────────
export const authUrl = state => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: AD_PLATFORMS.google.clientId, redirect_uri: REDIRECT, response_type: 'code', scope: DRIVE_SCOPE, access_type: 'offline', prompt: 'consent select_account', state })}`;
async function token(params, secret, fetchFn = fetch) {
  const r = await fetchFn(GTOKEN, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...params, client_id: AD_PLATFORMS.google.clientId, client_secret: secret }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.access_token) throw new DriveError(j?.error === 'invalid_grant' ? 'ربط الدرايف خلص أو اتلغى. اربطه تاني من «إدارة البراند ← درايف البراند».' : 'جوجل: ' + (j?.error_description || j?.error || 'ماردّش'), j?.error === 'invalid_grant' ? 'auth' : null);
  return { accessToken: j.access_token, refreshToken: j.refresh_token || params.refresh_token || null, expiresAt: Date.now() + (j.expires_in || 3600) * 1e3, scope: j.scope || '' };
}
export async function exchange(code, secret, fetchFn) {
  const t = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT }, secret, fetchFn);
  if (!t.scope.split(' ').includes(DRIVE_SCOPE)) throw new DriveError('صلاحية الدرايف ماتعلّمتش في صفحة جوجل. اربط تاني وعلّم عليها.');
  if (!t.refreshToken) throw new DriveError('جوجل مابعتش موافقة دايمة. جرّب تربط تاني.');
  return t;
}

// ─────────── نداء الدرايف ───────────
// get() بيرجّع التوكن. نفس العميل بيتستخدم للدرايف والشيتات
export function client(get, fetchFn = fetch) {
  async function call(url, { method = 'GET', params, json, body, headers = {}, raw, ok = [200, 204], timeout = 60000, waits = [1000, 2000, 4000] } = {}) {
    const u = new URL(url); for (const [k, v] of Object.entries(params || {})) for (const x of [].concat(v)) if (x != null) u.searchParams.append(k, String(x));
    for (let n = 0; ; n++) {
      let r; try { r = await fetchFn(u.href, { method, signal: AbortSignal.timeout(timeout), headers: { Authorization: 'Bearer ' + await get(), ...(json ? { 'content-type': 'application/json; charset=UTF-8' } : {}), ...headers }, body: json ? JSON.stringify(json) : body }); }
      catch (e) { if (e instanceof DriveError) throw e; if (n < 2 && method === 'GET') { await sleep(800 * (n + 1)); continue; } throw new DriveError('الدرايف ماردّش: ' + e.message); }
      if (ok.includes(r.status)) return raw ? r : r.status === 204 ? {} : await r.json().catch(() => ({}));
      const e = (await r.json().catch(() => null))?.error || {}, why = e.errors?.[0]?.reason || e.details?.[0]?.reason || '', busy = r.status === 429 || /rateLimit/i.test(why);
      if ((busy || (r.status >= 500 && method === 'GET')) && n < waits.length) { await sleep(waits[n]); continue; }
      if (r.status === 401) throw new DriveError('ربط الدرايف خلص أو اتلغى. اربطه تاني من «إدارة البراند ← درايف البراند».', 'auth');
      if (r.status === 404) throw new DriveError('الملف مش موجود على درايف البراند، أو المنصة مش شايفاه.', 'gone');
      if (/storageQuota/i.test(why)) throw new DriveError('مساحة درايف البراند خلصت. كبّرها، أو غيّر الدرايف من «إدارة البراند ← درايف البراند».', 'full');
      if (/accessNotConfigured|SERVICE_DISABLED/i.test(why + e.message)) throw new DriveError('خدمة الدرايف لسه مش مفتوحة في مشروع جوجل بتاع المنصة. كلّم مدير النظام.', 'off');
      if (r.status === 403) throw new DriveError('جوجل مارضيش: ' + (e.message || 'مفيش صلاحية'), 'perm');
      throw new DriveError(`الدرايف ردّ ${r.status}${e.message ? ': ' + String(e.message).slice(0, 200) : ''}`);
    }
  }
  const F = 'id,name,mimeType,size,webViewLink,parents';
  const file = (id, fields = F + ',trashed', o = {}) => call(`${API}/files/${encodeURIComponent(id)}`, { params: { fields, supportsAllDrives: true }, ...o });
  const list = async (query, { fields = F, pageToken, pageSize = 100, orderBy } = {}) => call(`${API}/files`, { params: { q: query, fields: `nextPageToken,files(${fields})`, pageSize, pageToken, orderBy } });
  const create = meta => call(`${API}/files`, { method: 'POST', params: { fields: F }, json: meta });
  const kids = (dir, more = '') => `'${q(dir)}' in parents and trashed = false${more}`;
  async function folder(parent, name, props) {
    const hit = (await list(kids(parent, ` and mimeType = '${DIR}' and name = '${q(name)}'`), { pageSize: 1 })).files?.[0];
    return hit || create({ name, mimeType: DIR, parents: [parent], ...(props ? { appProperties: props } : {}) });
  }
  async function path(root, parts) { let f = { id: root }; for (const p of (parts || []).map(clean).filter(Boolean)) f = await folder(f.id, p); return f; }
  // الفولدر الأساسي موجود ومش في سلة المهملات؟ (غير كده الملفات بتروح لمكان محدش شايفه)
  async function root(id) {
    const f = await file(id).catch(e => { if (e.code === 'gone') return null; throw e; });
    if (!f || f.trashed) throw new DriveError('فولدر البراند مش موجود على الدرايف (اتمسح؟). افتح «إدارة البراند ← درايف البراند» ودوس «راجع الفولدرات والمساحة».', 'root');
    return f;
  }
  const share = (id, p) => call(`${API}/files/${encodeURIComponent(id)}/permissions`, { method: 'POST', params: p.type === 'user' ? { sendNotificationEmail: false } : {}, json: p });
  async function multipart({ id, meta, mime, buf, fields = F }) {
    const b = 'mahal' + Date.now().toString(36), head = Buffer.from(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`);
    return call(UP + (id ? '/' + encodeURIComponent(id) : ''), { method: id ? 'PATCH' : 'POST', timeout: 120000, params: { uploadType: 'multipart', fields }, headers: { 'content-type': `multipart/related; boundary=${b}` }, body: Buffer.concat([head, buf, Buffer.from(`\r\n--${b}--`)]) });
  }
  async function session({ meta, mime, size, origin }) {
    const r = await call(UP, { method: 'POST', raw: true, params: { uploadType: 'resumable', fields: 'id,name,mimeType,size,webViewLink' }, json: meta, headers: { 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size), ...(origin ? { Origin: origin } : {}) } });
    const url = r.headers.get('location'); if (!SESSION.test(url || '')) throw new DriveError('الدرايف ماادّاش لينك رفع.');
    return url;
  }
  return { call, file, list, create, kids, folder, path, root, share, multipart, session, fetchFn };
}

// حتة على لينك جلسة رفع. اللينك نفسه فيه الإذن فمش محتاج توكن. بيرجّع { done, file } أو { next } أو { lost: true } (الجلسة خلصت)
export async function putPart(url, { offset, total, buf, query }, fetchFn = fetch) {
  if (!SESSION.test(String(url || ''))) throw new DriveError('لينك رفع غلط');
  const r = await fetchFn(url, { method: 'PUT', redirect: 'manual', signal: AbortSignal.timeout(180000), headers: { 'Content-Range': query ? `bytes */${total}` : `bytes ${offset}-${offset + buf.length - 1}/${total}` }, body: query ? undefined : buf });
  if (r.status === 200 || r.status === 201) return { done: true, file: await r.json() };
  if (r.status === 308) { const g = r.headers.get('range'); return { done: false, next: g ? Number(g.split('-').pop()) + 1 : 0 }; }
  if (r.status === 404 || r.status === 410) return { lost: true };
  const why = (await r.text().catch(() => '')) || ''; if (/storageQuota/i.test(why)) throw new DriveError('مساحة درايف البراند خلصت. كبّرها، أو غيّر الدرايف من «إدارة البراند ← درايف البراند».', 'full');
  throw new DriveError(`الدرايف ردّ ${r.status}`);
}
// ملف من أي مكان لفولدر على الدرايف، حتة حتة، وبيكمّل من مكان ما وقف: saved = { url } من المرة اللي فاتت، وsave(url) بيحفظه. بيرجّع الملف أو null لو الوقت خلص
export async function streamTo(d, { meta, mime, size, read, saved, save = async () => {}, until = Infinity }) {
  let url = saved?.url || null, at = 0, bad = 0;
  if (url) { const s = await putPart(url, { total: size, query: true }, d.fetchFn).catch(() => ({ lost: true })); if (s.done) return s.file; if (s.lost) url = null; else at = s.next; }
  if (!url) await save(url = await d.session({ meta, mime, size }));
  while (at < size) {
    if (Date.now() > until) return null;
    const buf = await read(at, Math.min(at + PART, size) - 1); if (!buf?.length) throw new DriveError('الملف مااتقراش من مكانه القديم.');
    let s; try { s = await putPart(url, { offset: at, total: size, buf }, d.fetchFn); } catch (e) { if (e.code || ++bad > 2) throw e; await sleep(1000 * bad); s = await putPart(url, { total: size, query: true }, d.fetchFn); }
    if (s.done) return s.file; if (s.lost) { await save(null); throw new DriveError('الرفع اتقطع، هيبدأ من الأول.'); }
    if (s.next <= at) { if (++bad > 3) throw new DriveError('الرفع واقف في مكانه.'); } else bad = 0;
    at = s.next;
  }
  throw new DriveError('الدرايف مأكّدش الرفع.');
}

// ─────────── فولدرات البراند ───────────
export const TREE = { products: 'صور المنتجات', content: 'المحتوى', backup: 'باك أب' };
const pick = f => ({ id: f.id, url: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}` });
// «Mahal Comp/<البراند>/…» على الحساب المربوط. الفولدر بيتعرف بعلامة جواه مش باسمه، فلو صاحبه غيّر الاسم أو نقله يفضل هو هو
export async function provision(d, brandId, name) {
  const mark = async (key, value, parent, title) => {
    const hit = (await d.list(`appProperties has { key='${key}' and value='${q(value)}' } and mimeType = '${DIR}' and trashed = false`, { pageSize: 10 })).files || [];
    return hit.find(f => !parent || f.parents?.includes(parent)) || d.create({ name: title, mimeType: DIR, ...(parent ? { parents: [parent] } : {}), appProperties: { [key]: value } });
  };
  const top = await mark('mahalRoot', '1', null, 'Mahal Comp');
  const mine = (await d.list(`appProperties has { key='mahalBrand' and value='${q(brandId)}' } and mimeType = '${DIR}' and trashed = false`, { pageSize: 1 })).files?.[0];
  const folder = mine || await d.create({ name: clean(name) || brandId, mimeType: DIR, parents: [top.id], appProperties: { mahalBrand: brandId } });
  const out = { folder: pick(folder) };
  for (const [k, title] of Object.entries(TREE)) out[k] = pick(await mark('mahalKind', k, folder.id, title));
  const book = `باك أب - ${clean(name) || brandId}`, old = (await d.list(d.kids(out.backup.id, ` and mimeType = '${GSHEET}' and appProperties has { key='mahalKind' and value='sheet' }`), { pageSize: 1 })).files?.[0];
  const s = old || await d.create({ name: book, mimeType: GSHEET, parents: [out.backup.id], appProperties: { mahalKind: 'sheet' } });
  return { ...out, copySheet: { id: s.id, url: s.webViewLink || `https://docs.google.com/spreadsheets/d/${s.id}/edit` } };
}

// ─────────── الأوامر (نفس أوامر الوسيط) ───────────
const isSku = (name, sku) => { const n = name.trim().toLowerCase(), w = String(sku).trim().toLowerCase(); return n === w || [' ', '—', '-'].some(c => n.startsWith(w + c)); };
async function productFolder(d, root, sku, name, make) {
  let next; do { const p = await d.list(d.kids(root, ` and mimeType = '${DIR}'`), { pageSize: 1000, pageToken: next }), f = (p.files || []).find(x => isSku(x.name, sku)); if (f) return f; next = p.nextPageToken; } while (next);
  const hits = ((await d.list(`mimeType = '${DIR}' and trashed = false and name contains '${q(sku)}'`)).files || []).filter(f => isSku(f.name, sku)); // جوه فولدر قسم
  for (const f of hits) { let up = f.parents?.[0]; for (let i = 0; i < 3 && up; i++) { if (up === root) return f; up = (await d.file(up, 'id,parents').catch(() => null))?.parents?.[0]; } }
  if (!make) return null;
  await d.root(root);
  return d.create({ name: sku + (name ? ' — ' + clean(name) : ''), mimeType: DIR, parents: [root] });
}
const IMG = /\.(jpe?g|png|webp|gif)$/i, PIC = /^(pic|pics|صور|الصور|images?)$/i;
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true });
const imagesOf = async (d, dir) => ((await d.list(d.kids(dir, ` and mimeType != '${DIR}'`), { pageSize: 200, fields: 'id,name,mimeType,permissionIds' })).files || []).filter(f => /^image\//.test(f.mimeType) || IMG.test(f.name)).sort(byName);
async function imagesIn(d, pf) { // نفس قاعدة الوسيط: فولدر pic لو موجود، ولو فاضي أول فولدر جواه فيه صور
  const dirs = async id => ((await d.list(d.kids(id, ` and mimeType = '${DIR}'`))).files || []).sort(byName), sub = (await dirs(pf.id)).find(f => PIC.test(f.name.trim()));
  let dir = sub || pf, files = await imagesOf(d, dir.id);
  if (!files.length && sub) for (const s of await dirs(sub.id)) { const l = await imagesOf(d, s.id); if (l.length) { dir = s; files = l; break; } }
  return { dir, files };
}
const openAll = (d, id) => d.share(id, { role: 'reader', type: 'anyone' }).catch(e => { throw new DriveError('درايف البراند مانع المشاركة باللينك، فالصور مش هتظهر في المتجر. اسمح بيها من إعدادات حساب جوجل. (' + e.message + ')', e.code || 'share'); });
const link = f => f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`;

export const ACTIONS = {
  async uploadStart(d, r) {
    if (!r.folderId || !r.name || !r.size) return { ok: false, error: 'ناقص folderId أو name أو size' };
    await d.root(r.folderId);
    const f = await d.path(r.folderId, r.path), mime = String(r.mime || 'application/octet-stream');
    return { ok: true, url: await d.session({ meta: { name: String(r.name).slice(0, 200), mimeType: mime, parents: [f.id] }, mime, size: r.size, origin: r.origin }), folder: pick(f) };
  },
  async driveImages(d, r) {
    const pf = await productFolder(d, r.root, r.sku, r.name, false); if (!pf) return { ok: true, files: [], folder: null };
    const files = (await imagesIn(d, pf)).files.slice(0, 10); for (const f of files) if (!f.permissionIds?.includes('anyoneWithLink')) await openAll(d, f.id);
    return { ok: true, files: files.map(f => ({ id: f.id, name: f.name })), folder: pick(pf).url };
  },
  async driveUpload(d, r) {
    const pf = await productFolder(d, r.root, r.sku, r.name, true), { dir } = await imagesIn(d, pf), mime = /png$/i.test(r.fileName) ? 'image/png' : /webp$/i.test(r.fileName) ? 'image/webp' : 'image/jpeg';
    const f = await d.multipart({ meta: { name: r.fileName, parents: [dir.id] }, mime, buf: Buffer.from(r.data, 'base64') }); await openAll(d, f.id);
    return { ok: true, file: { id: f.id, name: f.name }, folder: pick(pf).url };
  },
  async driveDoc(d, r) {
    const pf = await productFolder(d, r.root, r.sku, r.name, true), title = String(r.title || r.sku + ' — ملف').slice(0, 200);
    const old = (await d.list(d.kids(pf.id, ` and name = '${q(title)}' and mimeType = '${GDOC}'`), { pageSize: 1 })).files?.[0];
    const buf = Buffer.from(`<html><head><meta charset="utf-8"></head><body dir="rtl">${r.html || ''}</body></html>`);
    const f = await d.multipart({ id: old?.id, meta: old ? {} : { name: title, mimeType: GDOC, parents: [pf.id] }, mime: 'text/html; charset=UTF-8', buf });
    return { ok: true, id: f.id, url: f.webViewLink || `https://docs.google.com/document/d/${f.id}/edit`, folder: pick(pf).url };
  },
  // لينك من موظف: لازم الملف مفتوح باللينك أو متشارك معاه، عشان ماحدش يسحب ملف خاص (ولا ملف براند تاني على نفس الحساب)
  async driveList(d, r) {
    const LK = 'id,name,mimeType,size,imageMediaMetadata(width,height,rotation),videoMediaMetadata(width,height)';
    const m = await d.file(r.id, LK + ',trashed,permissions(type,emailAddress)');
    if (m.trashed) return { ok: false, code: 'closed', error: 'الملف في سلة المهملات' };
    if (!(m.permissions || []).some(p => p.type === 'anyone' || (p.emailAddress && p.emailAddress.toLowerCase() === String(r.for || '').toLowerCase()))) return { ok: false, code: 'private', error: 'الملف خاص بدرايف البراند' };
    const row = (f, path) => { const x = f.imageMediaMetadata || f.videoMediaMetadata || {}, turn = (x.rotation || 0) % 2 === 1; return { id: f.id, name: f.name, type: f.mimeType, size: Number(f.size) || 0, w: (turn ? x.height : x.width) || 0, h: (turn ? x.width : x.height) || 0, path }; };
    if (m.mimeType !== DIR) return { ok: true, files: [row(m, '')] };
    const out = [], queue = [[m.id, '', 0]]; let more = false;
    while (queue.length && !more) { const [id, path, deep] = queue.shift(); let pageToken;
      do { const p = await d.list(d.kids(id), { fields: LK, pageToken, orderBy: 'name_natural' }); pageToken = p.nextPageToken;
        for (const f of p.files || []) { if (f.mimeType === DIR) { if (deep < 2) queue.push([f.id, (path ? path + '/' : '') + f.name, deep + 1]); } else if (!/^application\/vnd\.google-apps\./.test(f.mimeType)) { if (out.length >= 60) more = true; else out.push(row(f, path)); } }
      } while (pageToken && !more); }
    return { ok: true, files: out, more };
  },
  async driveBytes(d, r) {
    const id = `${API}/files/${encodeURIComponent(r.id)}`, res = await d.call(id, { raw: true, ok: [200, 206], params: { alt: 'media', supportsAllDrives: true }, headers: { Range: `bytes=${Number(r.start)}-${Number(r.end)}` }, timeout: 120000 });
    const out = { ok: true, data: Buffer.from(await res.arrayBuffer()).toString('base64') };
    if (r.thumb) try { const t = (await d.file(r.id, 'thumbnailLink')).thumbnailLink; if (t) out.thumb = Buffer.from(await (await d.call(t.replace(/=s\d+$/, '=s480'), { raw: true })).arrayBuffer()).toString('base64'); } catch { /* من غير مصغّرة عادي */ }
    return out;
  },
  async driveCopy(d, r) {
    await d.root(r.folderId); await d.file(r.id, 'id'); // مش باين لحساب البراند = gone، والنسخ بيبقى من المصدر حتة حتة
    const f = await d.path(r.folderId, r.path), c = await d.call(`${API}/files/${encodeURIComponent(r.id)}/copy`, { method: 'POST', params: { fields: 'id,webViewLink', supportsAllDrives: true }, json: { name: String(r.name || 'ملف').slice(0, 200), parents: [f.id] } });
    return { ok: true, id: c.id, url: c.webViewLink, folder: pick(f).url };
  },
  async libUpload(d, r) {
    const name = String(r.fileName).slice(0, 200), dir = await d.path(r.folderId, r.path), same = (await d.list(d.kids(dir.id, ` and name = '${q(name)}'`), { pageSize: 1 })).files?.[0];
    if (same) return { ok: true, id: same.id, url: link(same), existed: true };
    const f = await d.multipart({ meta: { name, parents: [dir.id] }, mime: String(r.mime || 'application/octet-stream'), buf: Buffer.from(r.data, 'base64') });
    return { ok: true, id: f.id, url: link(f) };
  },
  // المشاركة مع الفريق: اللي ناقص بيتضاف، واللي من فريق المنصة ومابقاش ليه دور بيتشال. حد صاحب الدرايف ضايفه بإيده مابيتلمسش (known = كل إيميلات المنصة)
  async syncShares(d, r) {
    const known = new Set((r.known || []).map(e => e.toLowerCase())), failed = [];
    for (const f of Object.values(r.folders || {})) {
      const want = new Map([...f.viewers.map(e => [e.toLowerCase(), 'reader']), ...f.editors.map(e => [e.toLowerCase(), 'writer'])]);
      const at = `${API}/files/${encodeURIComponent(f.id)}/permissions`, have = (await d.call(at, { params: { fields: 'permissions(id,type,role,emailAddress)', pageSize: 100 } })).permissions || [];
      for (const p of have) { const e = String(p.emailAddress || '').toLowerCase(); if (p.type !== 'user' || p.role === 'owner' || !e) continue;
        if (want.get(e) === p.role) want.delete(e); else if (known.has(e)) { const role = want.get(e); await d.call(`${at}/${p.id}`, role ? { method: 'PATCH', json: { role } } : { method: 'DELETE' }); want.delete(e); } else want.delete(e); }
      for (const [emailAddress, role] of want) await d.share(f.id, { type: 'user', role, emailAddress }).catch(e => { if (['auth', 'gone', 'off'].includes(e.code)) throw e; failed.push(emailAddress); });
    }
    return { ok: true, failed: [...new Set(failed)] };
  },
  // فولدر واحد صفحة صفحة بكل اللي فيه (للنقل بس)
  async driveTree(d, r) {
    const p = await d.list(d.kids(r.id), { fields: 'id,name,mimeType,size,permissions(type,role,emailAddress)', pageSize: 200, pageToken: r.next || undefined });
    return { ok: true, next: p.nextPageToken || null, items: (p.files || []).map(f => ({ id: f.id, name: f.name, type: f.mimeType, size: Number(f.size) || 0, pub: (f.permissions || []).some(x => x.type === 'anyone'), editors: (f.permissions || []).filter(x => x.type === 'user' && x.role === 'writer').map(x => x.emailAddress) })) };
  },
  async driveExport(d, r) { const res = await d.call(`${API}/files/${encodeURIComponent(r.id)}/export`, { raw: true, params: { mimeType: r.mime }, timeout: 120000 }); return { ok: true, data: Buffer.from(await res.arrayBuffer()).toString('base64') }; },
  backupTabs, sheetMake, sheetRead, sheetState,
};

// ─────────── التوصيل: أنهي حساب لأنهي براند ───────────
const db = () => getFirestore('mahal');
export const tokRef = (key, store = db()) => store.doc(`${WS}/secrets/_drive_${key}`);
const hot = new Map(); // التوكن الشغال في الذاكرة
export function driveOf(key, { store = db(), fetchFn = fetch } = {}) {
  return client(async () => {
    const h = hot.get(key); if (h && h.until > Date.now()) return h.token;
    const t = (await tokRef(key, store).get()).data(); if (!t?.refreshToken) throw new DriveError('درايف البراند مش مربوط. اربطه من «إدارة البراند ← درايف البراند».', 'auth');
    let now = t;
    if (!(t.expiresAt > Date.now() + 120e3)) {
      const secret = (await store.doc(`${WS}/secrets/_oauthapp_google`).get()).data()?.clientSecret; if (!secret) throw new DriveError('سيكرت تطبيق جوجل مش متحفوظ. كلّم مدير النظام.', 'off');
      now = await token({ grant_type: 'refresh_token', refresh_token: t.refreshToken }, secret, fetchFn);
      await tokRef(key, store).set({ accessToken: now.accessToken, refreshToken: now.refreshToken, expiresAt: now.expiresAt }, { merge: true });
    }
    hot.set(key, { token: now.accessToken, until: Math.min(now.expiresAt - 60e3, Date.now() + 10 * 60e3) });
    return now.accessToken;
  }, fetchFn);
}
export const forget = key => hot.delete(key);

const known = new Map(), FRESH = 15e3; // تخزين البراند ثواني بس: سحب فيديو بينادي هنا لكل حتة
async function storageOf(brandId, store) {
  const k = known.get(brandId); if (k && Date.now() - k.at < FRESH) return k.v;
  const v = (await store.doc(`${WS}/brands/${brandId}`).get()).data()?.storage || {}; known.set(brandId, { at: Date.now(), v }); return v;
}
export const refresh = brandId => known.delete(brandId);

const BY_ID = new Set(['driveList', 'driveBytes', 'sheetRead', 'sheetState']), where = new Map(); // الملف ده على أنهي حساب
const fail = e => ({ ok: false, error: String(e?.message || e), code: e?.code || 'fail' });
// opts: { timeoutMs } زي الوسيط، وdeps للاختبار
export async function driveCall(brandId, payload, opts = {}, { store = db(), relay = relayCall, drive = driveOf, fetchFn = fetch } = {}) {
  let st = brandId ? await storageOf(brandId, store) : {}; const at = payload.folderId || payload.root;
  if (at && !JSON.stringify(st).includes(at)) { refresh(brandId); st = await storageOf(brandId, store); } // اتربط أو اتغيّر من ثواني
  const key = st.drive?.key, { action } = payload;
  if (!key) return relay(payload, opts);
  const moved = at && [st.central, ...(st.prev || [])].flatMap(o => ['folder', 'products', 'content', 'backup'].filter(k => o?.[k]?.id === at).map(k => st[k].id))[0];
  if (moved) payload = { ...payload, [payload.folderId ? 'folderId' : 'root']: moved }; // حد قرا الفولدر القديم قبل الربط بلحظة
  const on = async (k, p = payload) => { try { return await ACTIONS[p.action](drive(k, { store, fetchFn }), p); } catch (e) { if (!(e instanceof DriveError)) console.warn('drive', p.action, e.message); return fail(e); } };
  if (action === 'uploadChunk') {
    try { const s = await putPart(payload.url, { offset: payload.offset, total: payload.total, query: payload.query, buf: payload.query ? null : Buffer.from(payload.data || '', 'base64') }, fetchFn); return s.lost ? { ok: false, error: 'الرفع اتقطع. ارفع الملف تاني.' } : { ok: true, ...s }; } catch (e) { return fail(e); }
  }
  if (!ACTIONS[action]) return relay(payload, opts);
  if (BY_ID.has(action)) {
    const all = [key, ...(st.prev || []).map(p => p.key), 'central'], id = brandId + '|' + payload.id, first = where.get(id); let bad = null;
    for (const k of first ? [first, ...all.filter(x => x !== first)] : all) {
      const r = k === 'central' ? await relay(payload, opts) : await on(k);
      if (r?.ok || r?.code === 'private') { if (where.size > 5000) where.clear(); where.set(id, k); return r; }
      if (r?.code !== 'gone') bad ||= r;
    }
    return bad || { ok: false, code: 'closed', error: 'الملف مش موجود على الدرايف.' };
  }
  if (action === 'driveImages') { // صور لسه ماتنسختش من القديم
    const r = await on(key); if (!r.ok || r.files.length) return r;
    for (const p of st.prev || []) { const o = await on(p.key, { ...payload, root: p.products?.id }); if (o.ok && o.files.length) return o; }
    const root = st.central?.images || st.central?.products?.id, c = root ? await relay({ ...payload, root }, opts).catch(() => null) : null;
    return c?.ok && c.files?.length ? c : r;
  }
  if (action === 'libUpload') return on(key, { ...payload, folderId: st.content.id, path: ['آراء العملاء'] });
  if (action === 'driveCopy') { const r = await on(key); return r.code === 'gone' ? copyIn(brandId, key, st, payload, { store, relay, drive, fetchFn }) : r; }
  return on(key);
}
export const brandCall = brandId => (payload, opts) => driveCall(brandId, payload, opts);

// ملف من بره درايف البراند (لينك موظف أو درايف المنصة) لفولدر البراند. الكبير بيكمّل في المرة الجاية: { ok: false, code: 'more' }
async function copyIn(brandId, key, st, r, deps) {
  const keep = deps.store.doc(`${WS}/secrets/_driveup_${createHash('sha1').update([brandId, key, r.id, r.folderId, ...(r.path || [])].join('|')).digest('hex').slice(0, 24)}`);
  try {
    let { size, mime } = r;
    if (!size) { const m = await driveCall(brandId, { action: 'driveList', id: r.id, for: r.for || '' }, {}, deps); if (!m?.ok || !m.files?.[0]?.size) throw new DriveError(m?.error || 'الملف مش مقري.'); ({ size, type: mime } = m.files[0]); }
    const d = deps.drive(key, deps); await d.root(r.folderId);
    const dir = await d.path(r.folderId, r.path), type = mime || 'application/octet-stream';
    const read = async (start, end) => { let why = ''; for (let i = 0; i < 3; i++) { const b = await driveCall(brandId, { action: 'driveBytes', id: r.id, start, end }, { timeoutMs: 120000 }, deps).catch(fail); if (b?.ok) return Buffer.from(b.data, 'base64'); why = b?.error; } throw new DriveError(why || 'الملف مااتقراش'); };
    const f = await streamTo(d, { meta: { name: String(r.name || 'ملف').slice(0, 200), mimeType: type, parents: [dir.id] }, mime: type, size, read, saved: (await keep.get()).data(), save: url => url ? keep.set({ url, at: new Date() }) : keep.delete(), until: Date.now() + 150e3 });
    if (!f) return { ok: false, code: 'more', error: 'الملف كبير ولسه بيتنسخ.' };
    await keep.delete();
    return { ok: true, id: f.id, url: link(f), folder: pick(dir).url };
  } catch (e) { return fail(e); }
}
