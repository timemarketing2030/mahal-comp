// نسخة تلقائية من functions/src/english.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// المنصة بالإنجليزي: قاموس جمل (english-words.js) مش تصريف زي اللهجات. الملف ده والقاموس بيتحمّلوا للي لغته إنجليزي بس.
// الكلام بيتدوّر عليه كامل، وبعدها القوالب ({0} = جزء متغيّر بيتترجم لوحده)، وبعدها بيتقسّم عند · و. و: و، وكل حتة لوحدها.
// اللي مالوش ترجمة (أسامي الناس والمنتجات وكلام كتبه حد) بيفضل زي ما هو. الناقص: node functions/english-missing.mjs
import { WORDS } from './english-words.js';

const AR = /[\u0621-\u064A\u0660-\u0669\u066A-\u066C،؛؟←→]/, W = /[\u0621-\u0652\u0670-\u06D3]+/g;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const arWords = s => (s.match(W) || []).length;

// التواريخ والأرقام والعملات اللي بتتولّد لوحدها
const ATOMS = {
  يناير: 'Jan', فبراير: 'Feb', مارس: 'Mar', أبريل: 'Apr', إبريل: 'Apr', مايو: 'May', يونيو: 'Jun', يوليو: 'Jul', أغسطس: 'Aug', سبتمبر: 'Sep', أكتوبر: 'Oct', نوفمبر: 'Nov', ديسمبر: 'Dec',
  السبت: 'Sat', الأحد: 'Sun', الاثنين: 'Mon', الاتنين: 'Mon', الإثنين: 'Mon', الثلاثاء: 'Tue', التلات: 'Tue', الأربعاء: 'Wed', الأربع: 'Wed', الخميس: 'Thu', الجمعة: 'Fri',
  سبت: 'Sat', أحد: 'Sun', اثنين: 'Mon', اتنين: 'Mon', ثلاثاء: 'Tue', أربعاء: 'Wed', خميس: 'Thu', جمعة: 'Fri',
  و: 'and', من: 'from', لـ: 'to', إلى: 'to', في: 'in', ريال: 'SAR', جنيه: 'EGP', ث: 's', ألف: 'K', مليون: 'M', كجم: 'kg', جم: 'g', مل: 'ml',
};
const SIGNS = [[/ر\.س\.?/g, 'SAR'], [/د\.إ\.?/g, 'AED'], [/د\.ك\.?/g, 'KWD'], [/ر\.ق\.?/g, 'QAR'], [/د\.ب\.?/g, 'BHD'], [/ر\.ع\.?/g, 'OMR'], [/ج\.م\.?/g, 'EGP']];
const PUNCT = { '،': ',', '؛': ';', '؟': '?', '٪': '%', '٫': '.', '٬': ',', '←': '→', '→': '←' };
// كلام مالوش سطر في القاموس: العلامات والأرقام والتواريخ بس
function plain(s) {
  s = s.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[\u200e\u200f\u061c]/g, '');
  for (const [re, x] of SIGNS) s = s.replace(re, x);
  s = s.replace(/(\d)\s*([صم])(?![\u0621-\u0652])/g, (_, d, x) => `${d} ${x === 'م' ? 'PM' : 'AM'}`);
  const ws = s.match(W);
  if (ws && ws.every(w => Object.hasOwn(ATOMS, w)) && /\d/.test(s) || ws?.length === 1 && ATOMS[ws[0]] && s.trim() === ws[0]) s = s.replace(W, w => ATOMS[w]);
  return s.replace(/[،؛؟٪٫٬←→]/g, c => PUNCT[c]);
}

const GLUE = new Set(['من', 'في', 'على', 'مع', 'أو', 'عن', 'لـ', 'بـ', 'كل', 'يا', 'هو', 'هي', 'بس', 'لحد', 'عند']); // قالب كله حروف ربط مايمسكش كلام حد
const exact = new Map(), byWord = new Map();
function build() {
  const list = [], freq = new Map();
  for (const [ar, en] of WORDS) {
    exact.set(ar, en);
    if (!/\{\d+\}/.test(ar)) continue;
    // كلمة كاملة جوه القالب نلاقيه بيها، من غير ما نجرّب آلاف القوالب على كل سطر
    const words = [...new Set(ar.replace(/[\u0621-\u06D3]*\{\d+\}[\u0621-\u06D3]*/g, ' ').match(W) || [])];
    for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
    list.push({ ar, en, words, lit: ar.replace(/\{\d+\}/g, '').replace(/\s/g, '').length, n: (ar.replace(/\{\d+\}/g, ' ').match(W) || []).filter(w => w.length > 1 && !GLUE.has(w)).length });
  }
  for (const t of list) {
    const key = t.words.sort((a, b) => freq.get(a) - freq.get(b))[0] || '';
    if (!byWord.has(key)) byWord.set(key, []);
    byWord.get(key).push(t);
  }
}
function regex(t) {
  const ids = []; let re = '';
  for (const [i, p] of t.ar.split(/(\{\d+\})/).entries()) {
    if (i % 2) { ids.push(p); re += '([\\s\\S]*?)'; continue; }
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(p);
    if (!m[2]) { re += m[1] ? '\\s*' : ''; continue; }
    re += (m[1] ? '\\s*(?<![\\p{L}\\p{N}]|[\\p{L}]\\.)' : '') + esc(m[2]) + (m[3] ? '(?![\\p{L}\\p{N}])\\s*' : '');
  }
  return { re: new RegExp('^' + re + '$', 'u'), ids };
}
// «1 orders» ← «1 order»
const ONE = /(^|[^\d.,:/+-])1 ((?:new|open|late|more|extra) )?([a-z]+?)(ies|s)(?![a-z])/g, KEEP = /^(i|wa|ha|thi|alway|le|acces|les|plu|minu|to|statu|get|need|goe)$/;
const one = s => s.replace(ONE, (all, b, adj = '', w, e) => KEEP.test(w) || e === 's' && /s$/.test(w) ? all : `${b}1 ${adj}${e === 'ies' ? w + 'y' : /(ch|sh|x|ss)e$/.test(w) ? w.slice(0, -1) : w}`).replace(/(^|[^\d.,:/+-])1 people\b/g, '$11 person').replace(/^([^\w]*1 (?:[a-z]+ ){1,3})(need|are|have)\b/, (_, a, v) => a + { need: 'needs', are: 'is', have: 'has' }[v]);

const low = s => s.replace(/^(In|Today|Tomorrow|Yesterday|Now|Less than|Late|Since|Over)(?= |$)/, w => w.toLowerCase()); // جزء جوه نص الجملة
const memo = new Map();
const better = (a, b) => !a ? b : !b ? a : b.left < a.left ? b : a;
// { s: الكلام بعد الترجمة، left: كام كلمة عربي فضلت، hit: اتترجم منه حاجة }
function tr(s, depth = 0) {
  const e = exact.get(s);
  if (e !== undefined) return { s: e, left: arWords(e), hit: true };
  if (!AR.test(s)) return { s, left: 0, hit: false };
  if (memo.has(s)) return memo.get(s);
  let r = null;
  const p = plain(s), pl = arWords(p);
  if (!pl) r = { s: p, left: 0, hit: true };
  else if (depth < 6) {
    r = template(s, depth);
    if (r?.left !== 0) r = better(r, edges(s, depth));
    if (r?.left !== 0) r = better(r, split(s, depth));
  }
  r ||= { s, left: pl, hit: false };
  if (memo.size > 4000) memo.clear();
  memo.set(s, r);
  return r;
}
function template(s, depth) {
  const found = [];
  for (const w of new Set([...(s.match(W) || []), ''])) for (const t of byWord.get(w) || []) {
    t.x ||= regex(t);
    const m = t.x.re.exec(s);
    if (m && (t.lit > 1 || m.slice(1).every(x => /^[\d.,٠-٩\s]+$/.test(x)))) found.push({ t, m }); // «{0} س» (ساعة) للأرقام بس
  }
  found.sort((a, b) => b.t.lit - a.t.lit);
  let best = null;
  for (const { t, m } of found.slice(0, 4)) {
    const v = {}; let left = 0;
    t.x.ids.forEach((id, i) => { const [, a, c, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(m[i + 1]), x = tr(c, depth + 1); v[id] = a + x.s + z; left += x.left; });
    if (left > (t.n && t.n * 3 + 3)) continue; // كلمة أو اتنين من القاموس جوه كلام طويل كتبه حد: مش قالبنا
    best = better(best, { s: one(t.en.replace(/\{\d+\}/g, (id, at) => /[\p{L},] $/u.test(t.en.slice(0, at)) ? low(v[id] ?? '') : v[id] ?? '')).replace(/ {2,}/g, ' ').replace(/ ([.,])(?=\s|$)/g, '$1').trim(), left, hit: true });
    if (!best.left) break;
  }
  return best;
}
// رموز وأرقام قبل الكلام أو بعده: «✓ اتحفظ» و«الطلبات (12)» و«المجموع:»
function edges(s, depth) {
  const m = /^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}]*)$/u.exec(s);
  if (!m || !m[2]) return null;
  let best = null;
  // الأول الرمز اللي قبل بس (النقطة اللي في الآخر ممكن تكون من الجملة نفسها)، وبعدها اللي بعد، وبعدها الاتنين
  const icon = /^([^\p{L}\p{N}\s]+\s+)([\s\S]+)$/u.exec(s);
  for (const [a, mid, z] of [...(icon ? [[icon[1], icon[2], '']] : []), [m[1], m[2] + m[3], ''], ['', m[1] + m[2], m[3]], [m[1], m[2], m[3]]]) {
    if (!a && !z) continue;
    const x = tr(mid, depth + 1);
    if (x.hit) best = better(best, { ...x, s: plain(a) + x.s + plain(z) });
    if (best?.left === 0) break;
  }
  return best;
}
const CUTS = [/(\s*\n\s*|\s+[·•|]\s+)/, /(\s+[—–-]\s+|\s*[←→]\s*)/, /((?<=[.؟!…])\s+)/, /(:\s+)/, /(\s*[«»()[\]]\s*)/, /(\s*[،؛]\s*)/, /(\s+\+\s+|\s*\/\s*)/, /((?:\s+|(?<=\s))[\w@$%+#&.,:/-]*[\w%](?=\s|$)(?:\s+[\w@$%+#&.,:/-]*[\w%](?=\s|$))*\s*)/];
function split(s, depth) {
  for (const [i, re] of CUTS.entries()) {
    const parts = s.split(re);
    if (parts.length < 3) continue;
    const xs = parts.map((p, j) => j % 2 ? { s: plain(p), left: 0 } : p ? tr(p, depth + 1) : { s: '', left: 0 });
    if (!xs.some(x => x.hit)) continue;
    const left = xs.reduce((n, x) => n + x.left, 0);
    const head = xs.find(x => x.s.trim()); // «المحتوى (اسم)» و«المورّد: اسم»
    if (i > 1 && left * 2 > arWords(s) && !((i === 3 || i === 4) && head?.hit && !head.left)) continue; // أغلبه كلام مش بتاعنا: مانقلبش نصه
    return { s: xs.map((x, j) => j % 2 && /[«»]/.test(parts[j]) ? parts[j].replace('«', '“').replace('»', '”') : x.s).join(''), left, hit: true };
  }
  // «سلة ونون وأمازون»
  const and = s.split(/\s*[،,]?\s+و(?=[\u0621-\u064A]{2})/);
  if (and.length > 1) { const xs = and.map(p => tr(p, depth + 1)); if (xs.every(x => x.hit && !x.left)) return { s: xs.slice(0, -1).map(x => x.s).join(', ') + ' and ' + xs.at(-1).s, left: 0, hit: true }; }
  return null;
}
export function toEnglish(text) {
  if (!AR.test(text = String(text ?? ''))) return text;
  const src = text.replace(/(\.[سإكقبعم])\.\u200f/g, '$1').replace(/[\u200e\u200f\u061c]/g, '');
  if (!exact.size) build();
  const [, a, mid, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(src);
  // السطور بتتساب زي ما هي لو الكلام مش في القاموس كامل
  const flat = mid.replace(/[ \t]+/g, ' ');
  const e = exact.get(flat.replace(/\s+/g, ' '));
  return a + (e !== undefined ? e : flat.includes('\n') ? flat.split('\n').map(l => tr(l.trim()).s).join('\n') : tr(flat).s) + b;
}
export const hasEnglish = key => { if (!exact.size) build(); return exact.has(key); };
