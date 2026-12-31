// بيجمع أفعال المنصة المصري من كود الواجهة والسيرفر في functions/src/dialect-words.js (اللي dialect.js بيصرّفها للسعودي واليمني).
// شغّله بعد ما تضيف شاشات أو رسايل جديدة: node functions/dialect-words.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PASSIVE } from './src/dialect-text.js';
import { textsIn } from './english-missing.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(root, 'functions/src/dialect-words.js');
const skip = /(^|\/)(vendor|demo|shared)\/|(dialect(-words|-text)?|english(-words)?|login-lang|lang|lines(-\w+)?)\.js$/;
const files = ['src', 'functions/src'].flatMap(d => readdirSync(join(root, d), { recursive: true }).map(f => `${d}/${String(f).replace(/\\/g, '/')}`)).filter(f => f.endsWith('.js') && !skip.test(f));

// بتبدأ زي الفعل بس هي اسم
const NOUN = /^(ب(ين(ك|ه|ها|هم|نا)?|يه|يها|يهم|يك|يا?نات.*|يان.*|يع|يعات.*|يعة|يعت.*|يت|يوم.*|يضا|ير|يزنس|يشة|نترست|نجوم|ند|نسبة|نفس.*|نفسجي|نكي?|نود|نوع|ني|نت|ت(جديد|حويل|سجيل|طبيق|عديل|فاصيل|وقيت|وكن|جهيز.*|حديث.*|اريخ.*|قرير.*|أكيد.*|رتيب.*|نسيق.*|كلفة.*|عليق.*))|ه(نا|ناك|دي.*|دايا|دف.*|م|ما|و|ي|ات|ل|لا|امش|اشتاج.*|يكل.*|ة|جري|وية|وامش|يبر.*|يلثي)|ات(ساب|صال.*|وا|ورتك|حين|جاه.*|باع|فاق.*|نين|حاد)|م(ا)?ش|معاش|ماليش|مناقش|معلش|هامش|مشمش)$/;
const EXTRA = /^(ي|ت|ن|ا)?(ت?بعت|ت?اخد|ستنى|دوس|بقى|بقوا|ظبط|دّي|ديها|فضل|لاقي|ييجوا)/;
export function verbsIn(text) {
  const out = new Set();
  for (const s of textsIn(text))
    for (const x of s.match(/[\u0621-\u065F\u066E-\u06D3]+/g) || []) {
      const w = x.replace(/^[وف](?=(ما|م|ه|ب|ات|ي|ت|ا)..)/, '');
      if (NOUN.test(w) || /[ةئ]$/.test(w)) continue;
      const neg = /^م(ا.{2,}|[شقفعكرظنب].{2,}|ت?وصلت)ش$/.test(w);
      if (neg || /^ه([يتن].{2,}|[أ-غف-ل].{2,}ك?)$/.test(w) || /^ب[يتن].{2,}$/.test(w) || /^ات.{2,}$/.test(w) || (/^[يتن]ت/.test(w) && PASSIVE.test(w.slice(2))) || (EXTRA.test(w) && /^([يتنا]|بعت)/.test(w))) out.add(w);
    }
  return out;
}
export const everyText = () => files.flatMap(f => textsIn(readFileSync(join(root, f), 'utf8')));
export const collect = () => { const all = new Set(); for (const f of files) for (const w of verbsIn(readFileSync(join(root, f), 'utf8'))) all.add(w); return [...all].sort(); };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = collect();
  writeFileSync(OUT, '// ملف متولّد من functions/dialect-words.mjs: أفعال المنصة المصري. ماتعدّلوش بإيدك.\nexport const VERBS = `\n' + list.join('\n') + '\n`;\n');
  console.log(list.length + ' فعل');
}
