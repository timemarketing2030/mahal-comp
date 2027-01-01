// ملف من عندنا لفولدر على الدرايف بأي حجم: الوسيط بيفتح جلسة رفع (docs/relay/uploads.gs)، والسيرفر بيبعت الملف أجزاء عليها من غير ما يحمّله كله في الذاكرة.
import { relayCall } from './salla-http.js';
export const PART = 8 * 1024 * 1024; // لازم مضاعفات ٢٥٦ كيلو
const URL_OK = /^https:\/\/www\.googleapis\.com\/upload\/drive\//;
// call: بينادي درايف البراند (gdrive.js ← brandCall) أو الوسيط. read(start, end): البايتات من start لـ end (الاتنين داخلين). بيرجّع { id, url, folder }
export async function putOnDrive({ root, path, name, mime, size, read, call = relayCall }) {
  if (!size) throw new Error(`«${name}» فاضي أو مش موجود.`);
  const type = mime || 'application/octet-stream';
  const s = await call({ action: 'uploadStart', folderId: root, path, name: String(name || 'ملف').slice(0, 200), mime: type, size }).catch(e => { throw new Error('الدرايف ماردّش: ' + e.message); });
  if (!s?.ok || !URL_OK.test(String(s.url || ''))) throw new Error(s?.error || 'الدرايف مابدأش الرفع.');
  let at = 0, bad = 0;
  while (at < size) {
    const last = Math.min(at + PART, size) - 1, body = await read(at, last);
    const r = await fetch(s.url, { method: 'PUT', headers: { 'Content-Range': `bytes ${at}-${last}/${size}` }, body, redirect: 'manual', signal: AbortSignal.timeout(120000) }).catch(e => ({ status: 0, error: e.message }));
    if (r.status === 200 || r.status === 201) { const f = await r.json(); return { id: f.id, url: f.webViewLink || '', folder: s.folder?.url || '' }; }
    if (r.status === 308) { const g = r.headers.get('range'), next = g ? Number(g.split('-').pop()) + 1 : 0; bad = next > at ? 0 : bad + 1; at = next; } else bad++;
    if (bad > 2 || (r.status >= 400 && r.status < 500)) throw new Error(`الدرايف وقّف رفع «${name}» (${r.status || r.error}).`);
  }
  throw new Error(`الدرايف مأكّدش رفع «${name}».`);
}
