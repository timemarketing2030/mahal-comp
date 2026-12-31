// كلام الواجهة ورسايل السيرفر اللي مالوش سطر في القاموس الإنجليزي (functions/src/english-words.js).
// node functions/english-missing.mjs            ← الناقص، سطر لكل نص جاهز يتكمّل: ["العربي",""],
// node functions/english-missing.mjs all weak   ← ومعاه اللي ترجمته متركّبة من حتت (تتراجع بالعين)
// من غير مكتبات: بيقرا النصوص اللي بين علامات التنصيص، فاللي بيتلزق بـ + بيتقرا حتت.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORDS } from './src/english-words.js';
import { SKIPPED } from './english-skip.mjs';
import { hasEnglish, toEnglish } from './src/english.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), AR = /[\u0621-\u064A]/;
const skip = /(^|\/)(vendor|demo|shared)\/|(dialect(-words|-text)?|english(-words)?|login-lang|lang|lines(-\w+)?)\.js$/;
const files = d => readdirSync(join(root, d), { recursive: true }).map(f => `${d}/${String(f).replace(/\\/g, '/')}`).filter(f => f.endsWith('.js') && !skip.test(f));
// نصوص الملف: '…' و`…` (الجزء المتغيّر = {0} {1}…)، والتعليقات والـ regex بتتساب
export function textsIn(src) {
  const out = [];
  const str = i => { // i على علامة الفتح. بيرجّع مكان بعد القفلة
    const q = src[i]; let s = '', n = 0; i++;
    for (; i < src.length && src[i] !== q; i++) {
      if (src[i] === '\\') { const c = src[++i]; s += c === 'n' ? '\n' : c === 'u' ? (() => { const x = String.fromCharCode(parseInt(src.slice(i + 1, i + 5), 16)); i += 4; return x; })() : c; continue; }
      if (q === '`' && src[i] === '$' && src[i + 1] === '{') { i = code(i + 2, true) - 1; s += `{${n++}}`; continue; }
      if (q !== '`' && src[i] === '\n') break;
      s += src[i];
    }
    if (AR.test(s)) out.push(s);
    return i + 1;
  };
  const code = (i, inner) => {
    let depth = 0, last = '';
    while (i < src.length) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
      if (c === '/' && (!last || /[(,=:[!&|?{};\n>+]/.test(last) || /\breturn\s*$/.test(src.slice(Math.max(0, i - 8), i)))) { let cls = false; for (i++; i < src.length && (src[i] !== '/' || cls) && src[i] !== '\n'; i++) { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; } i++; last = '/'; continue; }
      if (c === "'" || c === '"' || c === '`') { i = str(i); last = c; continue; }
      if (c === '{') depth++;
      if (c === '}' && inner && !depth--) return i + 1;
      else if (c === '}' && !inner) depth--;
      if (!/\s/.test(c)) last = c;
      i++;
    }
    return i;
  };
  code(0, false);
  return out.map(s => s.replace(/(\{\d+\})(\{\d+\})+/g, '$1').replace(/\s+/g, ' ').trim());
}
// weak = كمان النصوص اللي طلعت متركّبة من حتت أو جزء من سطر تاني: تتراجع بالعين، فيها جمل مظبوطة وفيها اللي محتاج سطر لوحده
export function missing(dirs = ['src'], weak = false) {
  const keys = WORDS.map(w => w[0]), all = keys.join('\n'), have = new Set(keys), skipped = new Set(SKIPPED), out = new Set();
  for (const d of dirs) for (const f of files(d)) for (const s of textsIn(readFileSync(join(root, f), 'utf8'))) {
    if (weak && !hasEnglish(s) && !skipped.has(s) && /[\u0621-\u0652]{2}/.test(s) && !/^[<.[^]/.test(s)) { out.add(s); continue; }
    if (have.has(s) || skipped.has(s) || !/[\u0621-\u0652]{3}/.test(s) || /^[<.[^]/.test(s) || !AR.test(toEnglish(s))) continue;
    if (!all.includes(s)) out.add(s); // مش حتة بتتلزق بـ + والجملة كلها في القاموس
  }
  return [...out];
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const s of missing(process.argv.includes('all') ? ['src', 'functions/src'] : ['src'], process.argv.includes('weak'))) console.log(JSON.stringify([s, process.argv.includes('weak') ? toEnglish(s) : '']) + ',');
