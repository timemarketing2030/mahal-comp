// نسخة تلقائية من functions/src/redirects.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// التحويلات 301: لينك قديم اتمسح ← لينك شغال. المنصة بتفحص الاتنين وبتجهّز الملف، والرفع على المتجر بإيد حد من الفريق.
// هنا الحساب بس (مشترك مع الواجهة)، والفحص نفسه في redirects-check.js.
const PERM = [301, 308], decode = s => { try { return decodeURI(s); } catch { return s; } };
const bare = h => String(h || '').toLowerCase().replace(/^www\./, '');
export const onSite = (u, hosts) => hosts.some(h => bare(u.hostname) === bare(h) || u.hostname.toLowerCase().endsWith('.' + bare(h)));
// نفس الصفحة؟ من غير فرق www ولا الشرطة الأخيرة ولا الحروف العربي المشفّرة
export const sameKey = v => { const u = new URL(v); return bare(u.host) + (decode(u.pathname).replace(/\/+$/, '') || '/') + decode(u.search); };
export const pathOf = v => { const u = new URL(v); return decode(u.pathname) + decode(u.search); };

function link(v, what, hosts) {
  const s = String(v || '').trim();
  let u; try { u = new URL(/^https?:\/\//i.test(s) ? s : s.startsWith('/') && hosts[0] ? `https://${hosts[0]}${s}` : 'https://' + s); } catch { u = null; }
  if (!s || !u || s.length > 1500 || /\s/.test(s)) throw new Error(`${what} مش مظبوط. انسخه كامل من المتصفح.`);
  if (u.port || u.username || !onSite(u, hosts)) throw new Error(`${what} لازم يكون من موقع البراند (${hosts[0]}).`);
  u.protocol = 'https:'; u.hash = ''; return u.href;
}
export function cleanPair(v, hosts) {
  const from = link(v?.from, 'اللينك القديم', hosts), to = link(v?.to, 'اللينك الجديد', hosts);
  if (sameKey(from) === sameKey(to)) throw new Error('اللينك القديم والجديد نفس الصفحة.');
  if (new URL(from).pathname === '/') throw new Error('الصفحة الرئيسية ماينفعش تتحوّل.');
  return { from, to };
}

// a = فحص القديم، b = فحص الجديد: {status, final, hops:[كود كل تحويلة], blocked, error}
export function verdict(a, b) {
  if (a.blocked || b.blocked) return 'blocked';
  if (a.error || b.error) return 'down';
  if (b.status !== 200) return 'newBad';
  if (a.hops.length) return sameKey(a.final) !== sameKey(b.final) ? 'other' : a.hops.every(s => PERM.includes(s)) ? 'done' : 'temp';
  return [404, 410].includes(a.status) ? 'ready' : a.status === 200 ? 'oldOk' : 'down';
}
export const VERDICTS = {
  ready: ['جاهز للرفع', 'orange'], done: ['التحويل شغال', 'green'], temp: ['بيحوّل مؤقت مش 301', 'orange'], other: ['بيحوّل على صفحة تانية', 'red'],
  oldOk: ['القديم لسه بيفتح', 'orange'], newBad: ['الجديد مابيفتحش', 'red'], blocked: ['الموقع رفض الفحص', 'gray'], down: ['الموقع ماردّش صح', 'gray'],
};
// القديم مايتكررش، ومايبقاش فيه سلسلة: الجديد بتاع سطر = القديم بتاع سطر تاني (أو العكس)
export function clash(pair, rows) {
  const k = sameKey(pair.from), t = sameKey(pair.to);
  for (const r of rows) {
    if (sameKey(r.from) === k) return 'اللينك القديم ده موجود في القايمة.';
    if (sameKey(r.from) === t) return 'اللينك الجديد نفسه متحوّل في القايمة لصفحة تانية. حط الصفحة الأخيرة على طول.';
    if (sameKey(r.to) === k) return 'فيه لينك تاني في القايمة بيتحوّل على القديم ده. شيله الأول وحوّله على الصفحة الأخيرة.';
  }
  return null;
}
export const waiting = r => !r.removed && r.check?.verdict !== 'done';
// اللي ينزل في الملف: اللي الجديد بتاعه بيفتح ولسه مابيتحوّلش عليه
export const exportable = r => waiting(r) && ['ready', 'temp', 'other', 'oldOk'].includes(r.check?.verdict);

const cell = v => /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
// ملف استيراد Rank Math: العناوين دي بالظبط وحروف صغيرة، والقديم مسار من غير الشرطة الأولى
export const rankMathCsv = rows => [['source', 'matching', 'destination', 'type', 'status'], ...rows.map(r => [pathOf(r.from).replace(/^\/+|\/+$/g, ''), 'exact', r.to, '301', 'active'])].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
// صفوف تتلزق في نموذج سلة تحت العناوين: مسار الرابط المخصص، النوع، لينك الصفحة. النموذج نفسه من سلة لأنها بترفض أي عناوين مختلفة.
export const sallaType = to => { const p = pathOf(to); return /\/p\d+\/?$/.test(p) ? 'منتج' : /\/c\d+\/?$/.test(p) ? 'تصنيف' : /\/page-\d+\/?$/.test(p) ? 'صفحة تعريفية' : ''; };
export const sallaRows = rows => rows.map(r => [pathOf(r.from), sallaType(r.to), r.to].join('\t')).join('\n');
