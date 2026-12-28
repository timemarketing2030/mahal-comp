// نتائج المنشورات في الوضع التجريبي: نفس منطق السيرفر على منشورات السوشيال الوهمية وقطع الاستوديو اللي في المتصفح.
import { assign, build, pieceRows, keyOf } from '../../functions/src/studio/results.js';
import { demoSocial } from './social.js';
export function demoResults(db, { brandId, action, payload }) {
  const S = ((db.m[brandId] ||= {}).studio ||= {}), M = (S.meta ||= {}), links = ((M.resultLinks ||= {}).links ||= {});
  if (action === 'resultsLink') { if (payload.piece) links[payload.key] = payload.piece; else delete links[payload.key]; }
  const posts = demoSocial({ action: 'stats', days: 90 }, true).accounts.filter(a => a.key).flatMap(a => a.posts.map(p => ({ ...p, acc: a.key })));
  const out = build(assign(posts, pieceRows(Object.values(S.rows || {}).filter(r => r.s === 'الأفكار')), { links }));
  S.results = Object.fromEntries(Object.entries(out.pieces).map(([id, l]) => [id, { social: { posts: JSON.stringify(l) } }]));
  M.postResults = { base: out.base, other: JSON.stringify(out.other), at: new Date().toISOString(), accounts: 4, errors: [] };
  return { ok: true, keys: posts.map(keyOf).length };
}
