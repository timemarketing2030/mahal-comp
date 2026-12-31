// النسخ الخفيفة لملفات الدرايف (functions/src/studio/light.js): صورة الكارت وصورة العرض والفيديو المضغوط، بتيجي من المنصة على طول.
// بتتحمّل مع قايمة القطع (core/remote.js)، والملف اللي مالوش نسخة الشاشة بتطلبها مرة وبتعيد رسم صورته لما تجهز.
const DOCS = new Map(), loads = new Map(), jobs = new Map(); let store = null, busy = 0; const line = [];
const FRESH = 6e4, AGAIN = 6 * 36e5, LOCK = 15 * 6e4;
export const lightOf = id => DOCS.get(id) || null;
export const putLight = docs => { for (const [id, d] of Object.entries(docs || {})) if (d) DOCS.set(id, d); };
export const recentErr = d => !!d?.errAt && Date.now() - Date.parse(d.errAt) < AGAIN;
// الجودة الأصلية لسه ماتعملتش (وماتجربتش من قريب)
export const noFull = d => !d?.full && !(d?.fullErr && Date.now() - Date.parse(d.fullErr) < AGAIN);
export const working = d => !!d?.busy && Date.now() - Date.parse(d.busy) < LOCK;
export function loadLight(s, brandId) {
  store = s; const l = loads.get(brandId); if (l && Date.now() - l.at < FRESH) return l.p;
  const p = s.mdocs(brandId, 'studio', 'media').then(l => putLight(Object.fromEntries(l.map(d => [d.id, d])))).catch(e => { loads.delete(brandId); console.warn('light', e.message); });
  loads.set(brandId, { at: Date.now(), p }); return p;
}
const next = () => { while (busy < 3 && line.length) { busy++; line.shift()().finally(() => { busy--; next(); }); } };
const turn = fn => new Promise((ok, no) => { line.push(() => fn().then(ok, no)); next(); });
// what = { piece } أو { file }، sign = الملفات المطلوبة (لو اتغيرت بيطلب تاني). changed بيتنادى بعد الصور، وبعد الفيديو
export function askLight(brandId, what, sign, changed) {
  if (!store?.call || !brandId) return; const key = [brandId, what.piece || what.file, sign].join('|'), old = jobs.get(key);
  if (old) { if (!old.end) old.subs.push(changed); return; }
  const job = { subs: [changed], end: false }; let all = {}; jobs.set(key, job);
  const go = video => store.call('studioMedia', { brandId, ...what, ...(video ? { video } : {}) }).then(r => { all = { ...all, ...r?.docs }; putLight(r?.docs); if (Object.keys(r?.docs || {}).length) job.subs.forEach(f => { try { f(); } catch (e) { console.warn('light', e.message); } }); });
  const vids = ok => Object.values(all).some(d => !d.files && !working(d) && /^video\/|\.(mp4|mov|m4v|webm)$/i.test(d.mime + '|' + d.name) && ok(d));
  turn(() => go(false)).then(() => vids(d => !d.play && !recentErr(d)) ? turn(() => go(true)) : null).then(() => vids(d => d.play && noFull(d)) ? turn(() => go('full')) : null)
    .catch(e => console.warn('light', e.message)).finally(() => { job.end = true; job.subs = []; });
}
