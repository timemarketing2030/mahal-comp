// كاتب المقال: الكلام جوه iframe مقفول (sandbox من غير سكريبت)، فأي كود جوه مقال الموقع مابيشتغلش في المنصة.
// بيحافظ على اللي في المقال أصلًا (جداول، classes، تعليقات القوالب)، وبينضّف التنسيق اللي بييجي مع اللصق من وورد أو صفحة تانية.
import { h } from '../../core/ui.js';
import { uiPrompt, uiError } from '../../core/dialog.js';

const CSS = 'body{font:17px/1.9 system-ui,"Segoe UI",Tahoma,sans-serif;margin:0;padding:14px;color:#23252a;overflow-wrap:anywhere;outline:none}img,video{max-width:100%;height:auto}table{border-collapse:collapse;display:block;overflow-x:auto;max-width:100%}td,th{border:1px solid #d8d3c8;padding:6px 10px}h2{font-size:1.35em}h3{font-size:1.15em}a{color:#0b57d0}';
const KEEP = 'data-mc0';

// اللي اتضاف بعد الفتح: من غير style وفونتات وألوان. القديم زي ما هو.
export function tidy(root) {
  for (const el of [...root.querySelectorAll('*')]) {
    if (el.hasAttribute(KEEP)) { el.removeAttribute(KEEP); continue; }
    if (/^(script|style|meta|link|iframe|object|embed|form|title)$/i.test(el.tagName)) { el.remove(); continue; }
    for (const a of [...el.attributes]) if (!/^(href|src|alt|title|colspan|rowspan|target|rel)$/i.test(a.name)) el.removeAttribute(a.name);
    if (/^(span|font|o:p)$/i.test(el.tagName)) el.replaceWith(...el.childNodes);
    else if (/^h1$/i.test(el.tagName) || /^div$/i.test(el.tagName)) { const n = root.ownerDocument.createElement(/^h1$/i.test(el.tagName) ? 'h2' : el.querySelector('p,h2,h3,ul,ol,table,div') ? 'section' : 'p'); n.append(...el.childNodes); if (n.tagName === 'SECTION') el.replaceWith(...n.childNodes); else el.replaceWith(n); }
  }
  return root;
}

export function bodyEditor(html, { upload }) {
  const frame = h('iframe', { class: 'seo-frame', sandbox: 'allow-same-origin', title: 'كلام المقال' }), code = h('textarea', { class: 'seo-code', dir: 'ltr', rows: 16, hidden: true, 'aria-label': 'كود المقال' });
  let raw = html, start = null, mode = 'view';
  const doc = () => frame.contentDocument;
  const read = () => { const b = doc()?.body; if (!b || start == null) return raw; return tidy(b.cloneNode(true)).innerHTML.trim(); };
  const fill = () => {
    const d = doc(); d.open(); d.write(`<!doctype html><html lang="ar" dir="rtl"><head><base target="_blank"><style>${CSS}</style></head><body></body></html>`); d.close();
    d.body.innerHTML = raw || '<p><br></p>'; for (const el of d.body.querySelectorAll('*')) el.setAttribute(KEEP, '');
    d.body.contentEditable = 'true'; d.execCommand?.('defaultParagraphSeparator', false, 'p');
    start = read();
  };
  frame.addEventListener('load', () => { if (start == null && mode === 'view') fill(); });
  const cmd = (c, v) => { doc().body.focus(); doc().execCommand(c, false, v); };
  const B = (label, title, fn) => h('button', { type: 'button', class: 'btn small', title, onmousedown: e => e.preventDefault(), onclick: fn }, label);
  // الرسالة بتاخد التركيز، فمكان المؤشر بيتحفظ ويرجع
  const hold = () => { const s = doc().getSelection(), r = s?.rangeCount ? s.getRangeAt(0).cloneRange() : null; return () => { doc().body.focus(); if (r) { s.removeAllRanges(); s.addRange(r); } }; };
  const tools = h('div', { class: 'seo-tools2' },
    B('عنوان', 'عنوان فرعي', () => cmd('formatBlock', '<h2>')), B('عنوان أصغر', 'عنوان أصغر', () => cmd('formatBlock', '<h3>')), B('فقرة', 'كلام عادي', () => cmd('formatBlock', '<p>')),
    B(h('b', {}, 'عريض'), 'خط عريض', () => cmd('bold')), B('• قايمة', 'قايمة نقط', () => cmd('insertUnorderedList')), B('1. قايمة', 'قايمة أرقام', () => cmd('insertOrderedList')),
    B('🔗 لينك', 'لينك على الكلام المتعلّم', async () => {
      const back = hold(); if (!String(doc().getSelection() || '').trim()) { uiError('علّم على الكلام اللي عايز تحط عليه اللينك الأول.'); return; }
      const u = await uiPrompt('اللينك؟', '', { ltr: true, placeholder: 'https://', ok: 'حط اللينك', check: x => /^(https?:\/\/|\/)\S+$/.test(x) ? null : 'اللينك لازم يبدأ بـ https:// أو /' });
      if (u) { back(); cmd('createLink', u.trim()); }
    }), B('شيل اللينك', 'شيل اللينك', () => cmd('unlink')),
    upload ? B('🖼️ صورة', 'صورة جوه المقال', async () => {
      const back = hold();
      try { const x = await upload(); if (!x) return; back(); const img = doc().createElement('img'); img.src = x.url; img.alt = x.alt || ''; cmd('insertHTML', img.outerHTML); } catch (e) { uiError(e.message); }
    }) : null, B('↶', 'رجّع آخر كتابة', () => cmd('undo')));
  const sw = h('button', { type: 'button', class: 'btn small', onclick: () => {
    if (mode === 'view') { code.value = read(); mode = 'code'; sw.textContent = 'ارجع للشكل العادي'; }
    else { const v = code.value, s = start; mode = 'view'; if (v !== read()) { raw = v; fill(); start = s; } sw.textContent = 'HTML'; }
    code.hidden = mode !== 'code'; frame.hidden = tools.hidden = mode === 'code';
  } }, 'HTML');
  const cur = () => mode === 'code' ? code.value.trim() : read();
  return { el: h('div', { class: 'seo-body' }, h('div', { class: 'seo-bodybar' }, tools, sw), frame, code),
    html: cur, changed: () => start != null && cur() !== start, mark: () => { start = cur(); } };
}
