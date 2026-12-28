// حسابات تاب «نتائج المنشورات»: من غير واجهة عشان تتختبر لوحدها. الربط نفسه والمعتاد من السيرفر (functions/src/studio/results.js).
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
export const parse = s => { try { return typeof s === 'string' ? JSON.parse(s) : s || []; } catch { return []; } };
// مشاهدات المنشور ÷ المعتاد لنفس الحساب
export const LEVELS = { hot: ['🔥 نجح', 'green'], ok: ['عادي', ''], low: ['أقل من المعتاد', 'orange'] };
export const levelOf = r => r == null ? null : r >= 1.5 ? 'hot' : r >= 0.7 ? 'ok' : 'low';
export const times = r => r == null ? '' : `×${r >= 10 ? Math.round(r) : r.toFixed(1)} من المعتاد`;
export const seen = p => p.views ?? p.reach ?? null;
export const engRate = p => { const v = seen(p); return p.engagement != null && v > 0 ? p.engagement / v * 100 : null; };
// كل المنشورات في قايمة واحدة، ومعاها قطعتها لو مربوطة
export function flatten(results, other, pieces) {
  const by = new Map(pieces.map(p => [String(p.id), p]));
  return [...results.flatMap(r => parse(r.social?.posts).map(p => ({ ...p, piece: r.id, idea: by.get(String(r.id)) || null }))), ...parse(other).map(p => ({ ...p, piece: null, idea: null }))];
}
export const inDays = (posts, days, now = Date.now()) => posts.filter(p => !days || now - Date.parse(p.at) <= days * 864e5);
export function byPiece(posts) {
  const g = new Map(); for (const p of posts) if (p.piece) g.set(p.piece, [...(g.get(p.piece) || []), p]);
  return [...g].map(([id, l]) => { const v = l.map(seen).filter(x => x != null); return { id, idea: l[0].idea, posts: l, views: v.length ? v.reduce((a, b) => a + b, 0) : null, ratio: avg(l.map(p => p.ratio).filter(x => x != null)), at: l.map(p => p.at).sort().at(-1) }; });
}
// «أنهي محتوى نجح»: كام في المية من منشورات المجموعة نجح. مش متوسط المشاهدات، لأن منشور واحد كسّر الدنيا (سحب مثلًا) كان بيرفع المجموعة كلها. أقل من 3 منشورات بتبان بس مش بتتصدّر
export const ENOUGH = 3;
export function groups(posts, key) {
  const g = new Map(); for (const p of posts) { const k = key(p); if (k && p.ratio != null) g.set(k, [...(g.get(k) || []), p]); }
  return [...g].map(([k, l]) => { const hot = l.filter(p => levelOf(p.ratio) === 'hot').length; return { k, n: l.length, hot, share: hot / l.length, eng: avg(l.map(engRate).filter(x => x != null)) }; })
    .sort((a, b) => (b.n >= ENOUGH) - (a.n >= ENOUGH) || b.share - a.share || b.n - a.n);
}
// القطع المرشحة للربط: الأقرب لميعاد المنشور الأول
export const candidates = (pieces, at) => { const t = Date.parse(at), d = p => { const x = Date.parse(String(p.publish_date || p.stage_since || '').slice(0, 10)); return Number.isFinite(x) ? Math.abs(x - t) : Infinity; };
  return pieces.filter(p => ['final_ok', 'ready', 'published'].includes(p.stage) && !p.campaign).sort((a, b) => d(a) - d(b) || 0).slice(0, 100); };
