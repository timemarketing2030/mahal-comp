// نسخة تلقائية من functions/src/ref-link.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// لينكات المرجع (سناب، تيك توك، بنترست) اللي المنصة بتجيب صورتها بنفسها عشان تبان على كارت الفكرة. السيرفر والواجهة نفس القاعدة.
const HOST = /^(?:[\w-]+\.)*(tiktok\.com|snapchat\.com|pinterest\.[a-z.]{2,6}|pin\.it)$/;
const parse = u => { try { const x = new URL(String(u || '').trim()); return x.protocol === 'https:' ? x : null; } catch { return null; } };
export const refHost = u => HOST.exec(parse(u)?.hostname || '')?.[1].split('.')[0] || ''; // tiktok | snapchat | pinterest | pin
// فيديو أو منشور معيّن (مش صفحة بحث ولا حساب)
export function refAsk(u) {
  const x = parse(u), h = refHost(u); if (!x || !h) return false; const p = x.pathname;
  return h === 'tiktok' ? /^\/(v[tm]\/|t\/)?[\w-]{6,}\/?$/.test(p) && /^v[tm]\./.test(x.hostname) || /^\/t\/[\w-]+/.test(p) || /\/(video|photo)\/\d+/.test(p)
    : h === 'snapchat' ? /\/spotlight\/[\w-]{20,}/.test(p) || /^\/t\/[\w-]+/.test(p) || x.hostname.startsWith('t.') : h === 'pin' ? p.length > 3 : /\/pin\/[\w-]+/.test(p);
}
// لينك بحث (بنترست، يوتيوب): كلمات البحث. null = مش بحث
export function refFind(u) {
  const x = parse(u); if (!x) return null; const q = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (refHost(u) === 'pinterest' && /^\/search\//.test(x.pathname)) return q(x.searchParams.get('q')) ? { net: 'pin', q: q(x.searchParams.get('q')) } : null;
  if (/^(www\.|m\.)?youtube\.com$/.test(x.hostname) && x.pathname === '/results') return q(x.searchParams.get('search_query')) ? { net: 'yt', q: q(x.searchParams.get('search_query')) } : null;
  return null;
}
// رقم ثابت للينك (اسم المستند)
export function refKey(u) { let a = 0x811c9dc5, b = 5381; for (const c of String(u || '').trim()) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 16777619) >>> 0; b = (Math.imul(b, 33) + n) >>> 0; } return 'ref-' + a.toString(36) + b.toString(36); }
// مرجع مكتوب كلام من غير لينك («بنترست: بوستر عطر»، «يوتيوب: تبخير العود») = لينك بحث بنفس الكلام
const NET = /(بنترست|بنتريست|pinterest|يوتيوب|youtube)\s*[:：\-–—]/.source, SAID = new RegExp(`${NET}\\s*(.+?)(?=[\\s/|،,;؛+]*${NET}|$)`, 'gi');
const said = line => [...line.matchAll(SAID)].map(m => { const q = m[2].replace(/\s+/g, ' ').trim().slice(0, 120); if (!/[\p{L}\d]{2}/u.test(q) || /\w\.\w{2,}\//.test(q)) return '';
  return (/^(يوت|you)/i.test(m[1]) ? 'https://www.youtube.com/results?search_query=' : 'https://www.pinterest.com/search/pins/?q=') + encodeURIComponent(q); }).filter(Boolean);
// لينكات المرجع المكتوبة في القطعة، حتى لو قبلها كلام («بنترست: https://…»)
export const linksOf = p => [...new Set(String(p?.link || '').split('\n').flatMap(l => l.match(/https?:\/\//) ? l.match(/https:\/\/[^\s<>"]+/g) || [] : said(l)))];
// البحث مش مرجع: نتيجته بتتكتب كلام بحث ولينك بس، ومابتتجابش صورة منها (كانت بتطلع صور مالهاش علاقة بالفكرة وعليها «مرجع»)
export const refLinks = p => linksOf(p).filter(refAsk).slice(0, 6);
// القطعة مرجعها كلام بحث بس، من غير ولا لينك لحاجة بعينها: { url, net, q }
export function onlySearch(p) { const l = linksOf(p), s = l[0] && refFind(l[0]); return s && l.every(refFind) ? { url: l[0], ...s } : null; }
