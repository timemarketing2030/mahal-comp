// نسخة تلقائية من functions/src/lines.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// قاموس الجمل المتراجعة لكل لهجة: lines-<لهجة>.js فيه سطور [الجملة بالمصري، الجملة زي ما تتقال باللهجة].
// الجملة اللي ليها سطر بتطلع زي ما اتكتبت، واللي مالهاش بتمشي على تحويل الكلمات (dialect-text.js).
// {0} جزء متغيّر، بيتحوّل لوحده. الملفات كبيرة، فبيتحمّل ملف لهجة الشخص بس.
import { toDialect } from './dialect-text.js';

const W = /[\u0621-\u0652\u0670-\u06D3]+/g;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// قالب فيه {0} ← تعبير بيمسك الأجزاء المتغيّرة
export function lineRegex(ar) {
  const ids = []; let re = '';
  for (const [i, p] of ar.split(/(\{\d+\})/).entries()) {
    if (i % 2) { ids.push(p); re += '([\\s\\S]*?)'; continue; }
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(p);
    if (!m[2]) { re += m[1] ? '\\s*' : ''; continue; }
    re += (m[1] ? '\\s*(?<![\\p{L}\\p{N}]|[\\p{L}]\\.)' : '') + esc(m[2]) + (m[3] ? '(?![\\p{L}\\p{N}])\\s*' : '');
  }
  return { re: new RegExp('^' + re + '$', 'u'), ids };
}

const flat = s => s.replace(/\s+/g, ' ').trim();
const EDGE = /^([^\p{L}\p{N}{«(\[]*)([\s\S]*?)([^\p{L}\p{N}}»)\]؟?!…]*)$/u; // الأيقونة قبل الكلام والنقطة بعده
export function makeLines(list, d) {
  const exact = new Map(), cores = new Map(), byWord = new Map(), freq = new Map(), tpl = [], memo = new Map();
  for (const [eg, to] of list) {
    const k = flat(eg); exact.set(k, to);
    const a = EDGE.exec(k), b = EDGE.exec(to);
    if (a[2] && b[2] && a[2] !== k && !cores.has(a[2])) cores.set(a[2], b[2]);
    if (!/\{\d+\}/.test(k)) continue;
    const words = [...new Set(k.replace(/[\u0621-\u06D3]*\{\d+\}[\u0621-\u06D3]*/g, ' ').match(W) || [])];
    const lit = k.replace(/\{\d+\}/g, '').replace(/[^\p{L}]/gu, '').length;
    if (lit < 4) continue; // قالب شبه فاضي بيمسك أي كلام
    for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
    tpl.push({ k, to, words, lit });
  }
  for (const t of tpl) {
    const key = t.words.sort((a, b) => freq.get(a) - freq.get(b))[0] || '';
    byWord.has(key) ? byWord.get(key).push(t) : byWord.set(key, [t]);
  }
  function template(s, depth) {
    const found = [];
    for (const w of new Set([...(s.match(W) || []), ''])) for (const t of byWord.get(w) || []) {
      t.x ||= lineRegex(t.k);
      const m = t.x.re.exec(s);
      if (m) found.push({ t, m });
    }
    const best = found.sort((a, b) => b.t.lit - a.t.lit)[0];
    if (!best) return null;
    const v = {};
    best.t.x.ids.forEach((id, i) => { v[id] = conv(best.m[i + 1], depth + 1); });
    return best.t.to.replace(/\{\d+\}/g, id => v[id] ?? '');
  }
  function hit(s, depth) {
    const k = flat(s), e = exact.get(k) ?? cores.get(k);
    if (e !== undefined) return e;
    const m = EDGE.exec(k);
    if (m[2] && m[2] !== k) { const c = exact.get(m[2]) ?? cores.get(m[2]); if (c !== undefined) return m[1] + c + m[3]; }
    return template(k, depth) ?? (m[1] ? wrap(m[1], template(m[2] + m[3], depth)) : null);
  }
  const wrap = (a, t) => t == null ? null : a + t;
  const CUTS = [/(\s*\n\s*)/, /(\s+[·•|]\s+)/, /((?<=[.؟!…])\s+)/];
  function conv(text, depth = 0) {
    if (!/[\u0621-\u064A]/.test(text)) return text;
    const got = memo.get(text); if (got !== undefined) return got;
    const [, a, mid, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
    let out = hit(mid, depth);
    if (out == null && depth < 4) for (const re of CUTS) {
      const parts = mid.split(re);
      if (parts.length > 2) { out = parts.map((p, i) => i % 2 ? p : conv(p, depth + 1)).join(''); break; }
    }
    out = a + (out ?? toDialect(mid, d)) + z;
    if (memo.size > 5000) memo.clear();
    memo.set(text, out);
    return out;
  }
  return text => typeof text === 'string' && text ? conv(text) : text;
}
const LOAD = { ar: () => import('./lines-ar.js'), sa: () => import('./lines-sa.js'), ye: () => import('./lines-ye.js'), sd: () => import('./lines-sd.js') };
// دالة التحويل للهجة: بالجمل المتراجعة لو ليها ملف، وإلا بتحويل الكلمات
export async function loadDialect(d) {
  return LOAD[d] ? makeLines((await LOAD[d]()).LINES, d) : text => toDialect(text, d);
}
