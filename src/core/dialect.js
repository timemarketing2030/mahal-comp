// نبرة المنصة حسب جنسية العضو (members.dialect): 'sa' = سعودي، غير كده = الكلام العادي (مصري).
// الكود كله مكتوب بالمصري؛ للسعودي بنحوّل الكلام الظاهر وقت العرض بقاموس كلمات كاملة (مش جوه كلمة)،
// والأقسام الجديدة بتتحوّل لوحدها من غير ما حد يكتبها مرتين.
let current = 'eg';
export const dialect = () => current;
export const isSaudi = () => current === 'sa';

// مصري ← سعودي. الكلمة لازم تكون لوحدها (أو قبلها و/ف/ب بس)، عشان مانبوظش كلمة جواها نفس الحروف.
const WORDS = [
  ['النهارده', 'اليوم'], ['النهاردة', 'اليوم'], ['دلوقتي', 'الحين'], ['دلوقت', 'الحين'],
  ['امبارح', 'أمس'], ['إمبارح', 'أمس'], ['إيه', 'وش'], ['ايه', 'وش'], ['ليه', 'ليش'],
  ['فين', 'وين'], ['إزاي', 'كيف'], ['ازاي', 'كيف'], ['مفيش', 'ما فيه'], ['مافيش', 'ما فيه'],
  ['لسه', 'للحين'], ['لسّه', 'للحين'], ['كده', 'كذا'], ['كدا', 'كذا'], ['حاجة', 'شي'], ['حاجه', 'شي'],
  ['حاجات', 'أشياء'], ['بتاع', 'حق'], ['بتاعة', 'حقت'], ['بتاعك', 'حقك'], ['بتاعه', 'حقه'], ['بتاعها', 'حقها'],
  ['بتوع', 'حقين'], ['ده', 'هذا'], ['دي', 'هذي'], ['دول', 'هذول'], ['مش', 'مو'], ['أوي', 'مرة'], ['اوي', 'مرة'],
  ['خالص', 'أبد'], ['برضه', 'بعد'], ['برضو', 'بعد'], ['لحد', 'لين'], ['ميعاد', 'موعد'], ['مواعيد', 'مواعيد'],
  ['عايز', 'تبي'], ['عاوز', 'تبي'], ['عايزه', 'تبيه'], ['عاوزه', 'تبيه'], ['ابعت', 'أرسل'], ['إبعت', 'أرسل'],
  ['اتبعت', 'انرسل'], ['بيحمّل…', 'جاري التحميل…'], ['بيحمل…', 'جاري التحميل…'], ['كمان', 'بعد'],
  ['زي', 'مثل'], ['إزيك', 'شلونك'], ['ازيك', 'شلونك'], ['بص', 'شوف'], ['يلا', 'يلا'], ['هنا', 'هنا'],
  ['اتأخرت', 'تأخرت'], ['متأخرة', 'متأخرة'], ['خلصت', 'خلصت'], ['مانزّلتش', 'ما نزّلت'], ['ماتقدرش', 'ما تقدر'],
  ['المستني', 'المنتظر'], ['مستني', 'منتظر'], ['محدش', 'ما أحد'], ['حد', 'أحد'],
  ['ماينفعش', 'ما يصير'], ['مينفعش', 'ما يصير'], ['ينفع', 'يصير'], ['حلو', 'زين'], ['كويس', 'زين'], ['كويسة', 'زينة'],
].filter(([a, b]) => a !== b);

const L = '\\u0621-\\u065F\\u066E-\\u06D3'; // حروف وتشكيل بس (مش علامات زي ؟ و،)
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new RegExp(`(?<=^|[^${L}]|(?:^|[^${L}])[وفب])(${WORDS.map(([a]) => esc(a)).sort((a, b) => b.length - a.length).join('|')})(?![${L}])`, 'g');
const MAP = Object.fromEntries(WORDS);

export function saudize(text) {
  if (!text || typeof text !== 'string') return text;
  return text.replace(RE, w => MAP[w] ?? w);
}

// الكلام اللي بيظهر للشخص بنبرته. المصري زي ما هو.
export const say = text => (isSaudi() ? saudize(text) : text);

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
const ATTRS = ['placeholder', 'title', 'aria-label'];
function convert(node) {
  if (node.nodeType === 3) {
    const p = node.parentElement;
    if (!p || SKIP.has(p.tagName) || p.closest('.no-dialect,[contenteditable]')) return;
    const t = saudize(node.nodeValue);
    if (t !== node.nodeValue) node.nodeValue = t;
    return;
  }
  if (node.nodeType !== 1 || SKIP.has(node.tagName) && node.tagName !== 'INPUT' && node.tagName !== 'TEXTAREA') return;
  for (const a of ATTRS) if (node.hasAttribute?.(a)) { const v = node.getAttribute(a), t = saudize(v); if (t !== v) node.setAttribute(a, t); }
  if (node.closest?.('.no-dialect')) return;
  for (const c of node.childNodes) convert(c);
}

let observer = null;
// بيتنادى مرة بعد الدخول بجنسية الشخص اللي فاتح المنصة
export function startDialect(d, root = document.body) {
  current = d === 'sa' ? 'sa' : 'eg';
  observer?.disconnect(); observer = null;
  if (current !== 'sa' || typeof MutationObserver === 'undefined') return;
  convert(root);
  document.title = saudize(document.title);
  observer = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') convert(m.target);
      else if (m.type === 'attributes') convert(m.target);
      else m.addedNodes.forEach(convert);
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
