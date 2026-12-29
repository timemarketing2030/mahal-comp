// كاتب المقال: الكلام جوه iframe مقفول (sandbox من غير سكريبت)، فأي كود جوه مقال الموقع مابيشتغلش في المنصة.
// بيحافظ على اللي في المقال أصلًا (جداول، classes، تعليقات القوالب)، وبينضّف التنسيق اللي بييجي مع اللصق من وورد أو صفحة تانية.
import { h } from '../../core/ui.js';
import { uiPrompt, uiError, uiForm } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { EMOJI } from '../content/caption-tools.js';

const CSS = 'body{font:17px/1.9 system-ui,"Segoe UI",Tahoma,sans-serif;margin:0;padding:14px;color:#23252a;overflow-wrap:anywhere;outline:none}img,video{max-width:100%;height:auto}table{border-collapse:collapse;display:block;overflow-x:auto;max-width:100%}td,th{border:1px solid #d8d3c8;padding:6px 10px}h2{font-size:1.35em}h3{font-size:1.15em}a{color:#0b57d0}blockquote{margin:12px 0;padding:4px 14px;border-inline-start:4px solid #d8d3c8;color:#55585f}hr{border:0;border-top:1px solid #d8d3c8;margin:18px 0}';
const KEEP = 'data-mc0';

// اللي اتضاف بعد الفتح: من غير style وفونتات وألوان. القديم زي ما هو.
export function tidy(root) {
  for (const el of [...root.querySelectorAll('*')]) {
    if (el.hasAttribute(KEEP)) { el.removeAttribute(KEEP); continue; }
    if (/^(script|style|meta|link|iframe|object|embed|form|title)$/i.test(el.tagName)) { el.remove(); continue; }
    const al = (el.style?.textAlign || el.getAttribute('align') || '').toLowerCase();
    for (const a of [...el.attributes]) if (!/^(href|src|alt|title|colspan|rowspan|target|rel)$/i.test(a.name)) el.removeAttribute(a.name);
    if (/^(center|left|right|justify)$/.test(al) && !/^(span|font|div|h1)$/i.test(el.tagName)) el.setAttribute('style', `text-align:${al}`);
    if (/^(span|font|o:p)$/i.test(el.tagName)) el.replaceWith(...el.childNodes);
    else if (/^h1$/i.test(el.tagName) || /^div$/i.test(el.tagName)) { const n = root.ownerDocument.createElement(/^h1$/i.test(el.tagName) ? 'h2' : el.querySelector('p,h2,h3,ul,ol,table,div') ? 'section' : 'p'); n.append(...el.childNodes); if (n.tagName === 'SECTION') el.replaceWith(...n.childNodes); else el.replaceWith(n); }
  }
  return root;
}

// upload(file?) بترفع صورة وترجّع { url, alt } (من غير file = يختار من جهازه). onTick(html) كل ما الكلام يتغيّر.
// المتابعة بالوقت مش بأحداث الكتابة: سفاري مابيشغّلش أحداث جوه iframe من غير سكريبت.
export function bodyEditor(html, { upload, onTick } = {}) {
  const frame = h('iframe', { class: 'seo-frame', sandbox: 'allow-same-origin', title: 'كلام المقال' }), code = h('textarea', { class: 'seo-code', dir: 'ltr', rows: 16, hidden: true, 'aria-label': 'كود المقال' });
  const shots = h('div', { class: 'seo-shots' });
  let raw = html, start = null, mode = 'view', seen = null, moving = false;
  const doc = () => frame.contentDocument;
  const read = () => { const b = doc()?.body; if (!b || start == null) return raw; return tidy(b.cloneNode(true)).innerHTML.trim(); };
  const fill = () => {
    const d = doc(); d.open(); d.write(`<!doctype html><html lang="ar" dir="rtl"><head><base target="_blank"><style>${CSS}</style></head><body></body></html>`); d.close();
    d.body.innerHTML = raw || '<p><br></p>'; for (const el of d.body.querySelectorAll('*')) el.setAttribute(KEEP, '');
    d.body.contentEditable = 'true'; d.execCommand?.('defaultParagraphSeparator', false, 'p');
    start = read(); seen = null;
  };
  frame.addEventListener('load', () => { if (start == null && mode === 'view') { fill(); tick(); } });
  const cmd = (c, v) => { doc().body.focus(); doc().execCommand(c, false, v); tick(); };
  const B = (label, title, fn, cls = '') => h('button', { type: 'button', class: 'btn small ' + cls, title, 'aria-label': title, onmousedown: e => e.preventDefault(), onclick: fn }, label);
  // الرسالة بتاخد التركيز، فمكان المؤشر بيتحفظ ويرجع
  const hold = () => { const s = doc().getSelection(), r = s?.rangeCount ? s.getRangeAt(0).cloneRange() : null; return () => { doc().body.focus(); if (r) { s.removeAllRanges(); s.addRange(r); } }; };
  const imgTag = x => { const i = doc().createElement('img'); i.src = x.url; i.alt = x.alt || ''; return i.outerHTML; };
  const addImage = async () => { const back = hold(); try { const x = await upload(); if (!x) return; back(); cmd('insertHTML', `<p>${imgTag(x)}</p><p><br></p>`); } catch (e) { uiError(e.message); } };
  const link = async () => {
    const back = hold(); if (!String(doc().getSelection() || '').trim()) { uiError('علّم على الكلام اللي عايز تحط عليه اللينك الأول.'); return; }
    const u = await uiPrompt('اللينك؟', '', { ltr: true, placeholder: 'https://', ok: 'حط اللينك', check: x => /^(https?:\/\/|\/)\S+$/.test(x) ? null : 'اللينك لازم يبدأ بـ https:// أو /' });
    if (u) { back(); cmd('createLink', u.trim()); }
  };
  const table = async () => {
    const back = hold(), n = h('select', {}, [2, 3, 4].map(x => h('option', { value: x }, x))), m = h('select', {}, [2, 3, 4, 5, 6, 8].map(x => h('option', { value: x }, x))); n.value = 3; m.value = 4;
    const v = await uiForm('جدول جديد', { cols: ['الأعمدة', n], rows: ['الصفوف (أولهم العناوين)', m] }, { ok: 'حط الجدول' }); if (!v) return;
    const row = t => `<tr>${`<${t}><br></${t}>`.repeat(+v.cols)}</tr>`;
    back(); cmd('insertHTML', `<table><thead>${row('th')}</thead><tbody>${row('td').repeat(+v.rows - 1)}</tbody></table><p><br></p>`);
  };
  const block = h('select', { class: 'seo-block', title: 'شكل الكلام', 'aria-label': 'شكل الكلام', onchange: () => { cmd('formatBlock', `<${block.value}>`); } },
    [['p', 'كلام عادي'], ['h2', 'عنوان'], ['h3', 'عنوان أصغر'], ['blockquote', 'اقتباس']].map(([v, l]) => h('option', { value: v }, l)));
  const emo = h('div', { class: 'seo-emo', hidden: true }, EMOJI.map(([n, l]) => h('div', {}, h('small', { class: 'muted' }, n), h('div', {}, l.map(x => B(x, x, () => cmd('insertText', x), 'emo'))))));
  const G = (...x) => h('span', { class: 'seo-grp' }, x);
  const tools = h('div', { class: 'seo-tools2' },
    G(B('↶', 'رجّع', () => cmd('undo')), B('↷', 'عيد', () => cmd('redo'))),
    G(upload ? B('🖼️ صورة', 'صورة جوه المقال', addImage) : null, B('😊 إيموجي', 'إيموجي', () => { emo.hidden = !emo.hidden; })), block,
    G(B(h('b', {}, 'B'), 'خط عريض', () => cmd('bold')), B(h('i', {}, 'I'), 'خط مايل', () => cmd('italic')), B(h('u', {}, 'U'), 'خط تحت الكلام', () => cmd('underline'))),
    G(B('• قايمة', 'قايمة نقط', () => cmd('insertUnorderedList')), B('1. قايمة', 'قايمة أرقام', () => cmd('insertOrderedList'))),
    G(B('يمين', 'الكلام يمين', () => cmd('justifyRight')), B('وسط', 'الكلام في النص', () => cmd('justifyCenter')), B('شمال', 'الكلام شمال', () => cmd('justifyLeft'))),
    G(B('🔗 لينك', 'لينك على الكلام المتعلّم', link), B('شيل اللينك', 'شيل اللينك', () => cmd('unlink'))),
    G(B('▦ جدول', 'جدول', table), B('― خط', 'خط فاصل', () => cmd('insertHorizontalRule'))),
    B('امسح التنسيق', 'امسح التنسيق من الكلام المتعلّم', () => { cmd('removeFormat'); }));
  const sw = h('button', { type: 'button', class: 'btn small', onclick: () => {
    if (mode === 'view') { code.value = read(); mode = 'code'; sw.textContent = 'ارجع للشكل العادي'; }
    else { const v = code.value, s = start; mode = 'view'; if (v !== read()) { raw = v; fill(); start = s; } sw.textContent = 'HTML'; }
    code.hidden = mode !== 'code'; frame.hidden = tools.hidden = shots.hidden = mode === 'code'; if (mode === 'code') emo.hidden = true; tick();
  } }, 'HTML');
  const cur = () => mode === 'code' ? code.value.trim() : read();

  // صور المقال في شريط تحت الكلام: وصف كل صورة وشيلها، من غير ما تدوّر عليها جوه الكود
  const drawShots = () => {
    if (shots.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const imgs = [...doc().body.querySelectorAll('img')];
    shots.replaceChildren(...(imgs.length ? [h('small', { class: 'muted' }, 'صور جوه المقال ووصفها لجوجل'), ...imgs.map(i => {
      const alt = h('input', { value: i.getAttribute('alt') || '', placeholder: 'الصورة فيها إيه؟', dir: 'auto', 'aria-label': 'وصف الصورة', oninput: () => { i.setAttribute('alt', alt.value); } });
      return h('div', { class: 'seo-shot' }, h('img', { src: i.getAttribute('src'), alt: '' }), alt, h('button', { type: 'button', class: 'btn small', onclick: () => { const at = i.nextSibling, box = i.parentNode; i.remove(); tick(); undoToast('الصورة اتشالت من المقال', () => { box.insertBefore(i, at && at.parentNode === box ? at : null); tick(); }); } }, 'شيلها'));
    })] : []));
  };
  // صورة اتلصقت أو اتسحبت جوه الكلام: بتترفع على الموقع لوحدها ويتبدّل مكانها
  const liftPasted = async () => {
    if (moving || !upload) return; const i = doc().body.querySelector('img[src^="data:image/"]'); if (!i) return;
    moving = true;
    try { const b = await (await fetch(i.src)).blob(), x = await upload(new File([b], 'image.' + (b.type.split('/')[1] || 'png'), { type: b.type })); if (x) { i.src = x.url; i.alt = x.alt || ''; } else i.remove(); }
    catch (e) { i.remove(); uiError('الصورة الملصوقة مااترفعتش: ' + e.message); }
    moving = false; tick();
  };
  function tick() {
    if (start == null) return;
    if (mode === 'view') {
      const n = doc().getSelection()?.anchorNode, el = n && (n.nodeType === 1 ? n : n.parentElement)?.closest?.('h2,h3,blockquote'); if (document.activeElement !== block) block.value = el ? el.tagName.toLowerCase() : 'p';
      liftPasted();
    }
    const now = cur(); if (now === seen) return;
    seen = now; if (mode === 'view') drawShots(); onTick?.(now);
  }
  let shown = false; const clock = setInterval(() => { if (frame.isConnected) { shown = true; tick(); } else if (shown) clearInterval(clock); }, 700);
  return { el: h('div', {}, h('div', { class: 'seo-body' }, h('div', { class: 'seo-bodybar' }, tools, sw), emo, frame, code), upload ? shots : null),
    html: cur, changed: () => start != null && cur() !== start, mark: () => { start = cur(); } };
}
