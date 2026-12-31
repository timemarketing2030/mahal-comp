// «تراجع» بعد الضغطة: أي زرار بيخفي حاجة أو بيغيّر حالتها بضغطة واحدة يطلّع الشريط ده بدل رسالة عادية.
//   undoToast('اتنقل لـ«خلص»', () => save('open'));
// اللي مالوش رجوع (رسالة بتتبعت لعميل، طلب بيتنفذ على منصة) ياخد uiConfirm قبلها بدل التراجع بعدها.
import { h } from './ui.js';
import { uiError } from './dialog.js';

let box = null;
// الحوار المفتوح بيقفل اللي وراه، فالشريط لازم يبقى جواه، ولما يتقفل يرجع للصفحة
function place() {
  box ||= h('div', { class: 'undo-box', role: 'status' });
  const open = [...document.querySelectorAll('dialog[open]')].at(-1), host = open || document.body;
  if (box.parentNode !== host) { host.append(box); open?.addEventListener('close', place, { once: true }); }
  return box;
}

export function undoToast(text, undo, { secs = 12, label = '↩️ تراجع' } = {}) {
  const el = h('div', { class: 'undo-bar' }, h('span', {}, text));
  const close = () => { clearTimeout(tm); el.remove(); };
  const b = h('button', { type: 'button', class: 'undo-go', onclick: async () => {
    b.disabled = true; clearTimeout(tm);
    try { await undo(); el.replaceChildren(h('span', {}, '↩️ رجعت زي ما كانت')); setTimeout(close, 2500); }
    catch (e) { close(); uiError(e.message || String(e)); }
  } }, label);
  const x = h('button', { type: 'button', class: 'undo-x', title: 'إغلاق', 'aria-label': 'إغلاق', onclick: close }, '✕');
  el.append(...(undo ? [b, x] : [x])); // من غير undo = تأكيد بس
  const tm = setTimeout(close, secs * 1000);
  const host = place(); host.append(el);
  while (host.children.length > 3) host.firstChild.remove();
  return close;
}
