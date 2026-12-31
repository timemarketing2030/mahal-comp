// عرض المنصة بلغة الشخص: بنحوّل الكلام الظاهر وهو بيترسم. القاموس والتصريف في shared/dialect-text.js.
import { toDialect, DIALECTS } from '../shared/dialect-text.js';
import { loginText } from './login-lang.js';

let current = 'eg', login = null; // login: شاشة الدخول ('ar' أو 'en')، قبل ما نعرف لغة الشخص
export const dialect = () => current;
// الكلام اللي بيظهر للشخص بلهجته. المصري زي ما هو.
export const say = text => login ? loginText(text, login) : toDialect(text, current);
// كلام جوه styles.css (content)، المراقب مابيشوفوش
const CSS_TEXT = { '--t-legacy': '⏳ بيفتح النظام… أول مرة ممكن تاخد لحد 20 ثانية', '--t-drop': '⬇️ سيب الملفات هنا تتبعت' };

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
const ATTRS = ['placeholder', 'title', 'aria-label'];
const KEEP = '.no-dialect,.msg-text,.sup-t,[contenteditable]'; // كلام كتبه شخص بنفسه (الشات والدعم) بيتعرض زي ما كتبه
// كلام حوّلناه خلاص مايتحوّلش تاني لو العنصر اتنقل من مكانه («هيظهر» بقت «بيظهر» بالسعودي، ولو اتحوّلت كمان مرة تبقى «يظهر»)
const done = new WeakMap(), kept = (o, k, v) => done.get(o)?.[k] === v, keep = (o, k, v) => { const x = done.get(o) || {}; x[k] = v; done.set(o, x); };
function convert(node) {
  if (node.nodeType === 3) {
    const p = node.parentElement;
    if (!p || kept(node, 't', node.nodeValue) || SKIP.has(p.tagName) || p.closest(KEEP)) return;
    const t = say(node.nodeValue);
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

let observer = null;
// بيتنادى بعد الدخول بلغة الشخص. بيرجّع true لو اللغة اتغيّرت والكلام الظاهر محتاج يترسم من جديد
export function startDialect(d, root = document.body, onLogin = null) {
  const was = login ? 'login-' + login : current, page = document.documentElement;
  login = onLogin; current = DIALECTS.includes(d) ? d : 'eg';
  const now = login ? 'login-' + login : current;
  if (observer && was === now) return false;
  if (page) { page.lang = login === 'en' ? 'en' : 'ar'; page.dir = login === 'en' ? 'ltr' : 'rtl'; for (const [k, v] of Object.entries(CSS_TEXT)) page.style?.setProperty(k, JSON.stringify(say(v))); }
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
