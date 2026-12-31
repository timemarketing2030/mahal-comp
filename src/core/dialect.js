// عرض المنصة بلغة الشخص: بنحوّل الكلام الظاهر وهو بيترسم. القاموس والتصريف في shared/dialect-text.js،
// والإنجليزي في shared/english.js (بيتحمّل لما حد يختاره بس، والصفحة بتتقلب من الشمال لليمين).
import { toDialect, DIALECTS } from '../shared/dialect-text.js';
import { loginText } from './login-lang.js';

let current = 'eg', login = null; // login: شاشة الدخول ('ar' أو 'en')، قبل ما نعرف لغة الشخص
export const dialect = () => current;
let english = null, loading = null;
export const pageDir = () => globalThis.document?.documentElement?.dir || 'rtl';
// الكلام اللي بيظهر للشخص بلهجته. المصري زي ما هو.
export const say = text => login ? loginText(text, login) : current === 'en' ? (english ? english(text) : text) : toDialect(text, current);
// كلام جوه styles.css (content)، المراقب مابيشوفوش
const CSS_TEXT = { '--t-legacy': '⏳ بيفتح النظام… أول مرة ممكن تاخد لحد 20 ثانية', '--t-drop': '⬇️ سيب الملفات هنا تتبعت' };

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
const TITLED = new Set(['TH', 'BUTTON', 'OPTION', 'LABEL', 'SUMMARY', 'H1', 'H2', 'H3', 'H4']); // عنوان أو زرار بالإنجليزي بيبدأ بحرف كبير
const ATTRS = ['placeholder', 'title', 'aria-label'];
const KEEP = '.no-dialect,.msg-text,.sup-t,.ff-msg-text,[contenteditable]'; // كلام كتبه شخص بنفسه (الشات والدعم) أو رسالة جاهزة لعميل بتتعرض زي ما كتبه
// كلام حوّلناه خلاص مايتحوّلش تاني لو العنصر اتنقل من مكانه («هيظهر» بقت «بيظهر» بالسعودي، ولو اتحوّلت كمان مرة تبقى «يظهر»)
const done = new WeakMap(), kept = (o, k, v) => done.get(o)?.[k] === v, keep = (o, k, v) => { const x = done.get(o) || {}; x[k] = v; done.set(o, x); };
function convert(node) {
  if (node.nodeType === 3) {
    const p = node.parentElement;
    if (!p || kept(node, 't', node.nodeValue) || SKIP.has(p.tagName) || p.closest(KEEP)) return;
    let t = say(node.nodeValue);
    if (current === 'en' && t !== node.nodeValue && TITLED.has(p.tagName) && !node.previousSibling) t = t.replace(/^([^\p{L}\p{N}]*)([a-z])(?=[a-z])/u, (_, a, b) => a + b.toUpperCase());
    if (t === node.nodeValue) return;
    // اختيار من غير value: قيمته هي كلامه، فبنثبّت الأصل قبل ما الكلام يتغيّر
    if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.value);
    keep(node, 't', t); node.nodeValue = t;
    return;
  }
  if (node.nodeType !== 1 || SKIP.has(node.tagName) && node.tagName !== 'INPUT' && node.tagName !== 'TEXTAREA') return;
  for (const a of ATTRS) if (node.hasAttribute?.(a)) { const v = node.getAttribute(a); if (kept(node, a, v)) continue; const t = say(v); if (t !== v) { keep(node, a, t); node.setAttribute(a, t); } }
  if (node.closest?.(KEEP)) return;
  for (const c of node.childNodes) convert(c);
}

const cssText = page => { for (const [k, v] of Object.entries(CSS_TEXT)) page.style?.setProperty(k, JSON.stringify(say(v))); };
// القاموس الإنجليزي كبير، فبيتحمّل مرة واحدة للي محتاجه، وأول ما يوصل بنحوّل اللي اترسم قبله
function loadEnglish(root) {
  if (english) return;
  loading ||= import('../shared/english.js').then(m => { english = m.toEnglish; }).catch(e => { loading = null; console.error(e); });
  loading.then(() => { if (english && current === 'en' && !login) { convert(root); document.title = say(document.title); if (document.documentElement) cssText(document.documentElement); } });
}
// قبل أول رسمة: نستنى القاموس شوية عشان الشاشة ماتظهرش بالعربي وبعدين تتقلب
export const langReady = (ms = 6000) => current === 'en' && !english && loading ? Promise.race([loading, new Promise(r => setTimeout(r, ms))]) : null;

let observer = null;
// بيتنادى بعد الدخول بلغة الشخص. بيرجّع true لو اللغة اتغيّرت والكلام الظاهر محتاج يترسم من جديد
export function startDialect(d, root = document.body, onLogin = null) {
  const was = login ? 'login-' + login : current, page = document.documentElement;
  login = onLogin; current = d === 'en' || DIALECTS.includes(d) ? d : 'eg';
  const now = login ? 'login-' + login : current;
  if (observer && was === now) return false;
  if (page) { const en = (login || current) === 'en'; page.lang = en ? 'en' : 'ar'; page.dir = en ? 'ltr' : 'rtl'; cssText(page); }
  if (now === 'en') loadEnglish(root);
  observer?.disconnect(); observer = null;
  if (now === 'eg' || typeof MutationObserver === 'undefined') return was !== now;
  convert(root);
  document.title = say(document.title);
  observer = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(convert); else convert(m.target);
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  return was !== now;
}
export const startLogin = lang => startDialect(null, document.body, lang);
