// المهام الفرعية تحت مهمة أو بند شخصي، بالترتيب (زي مراحل نقل المحل). صاحبها بيعلّم كل واحدة، واللي نزّلها بيشوف وصل لفين.
import { h } from './ui.js';
import { uiError } from './dialog.js';
import { undoToast } from './undo.js';

// شريط تراجع واحد للمهام الفرعية: الجديد بياخد مكان اللي قبله بدل ما يتراصوا فوق القايمة
let last = null;
const toast = (...a) => { last?.(); last = undoToast(...a); };

// add: يظهر سطر «ضيف مهمة فرعية». me: إيميل اللي فاتح (بيشيل اللي ضافه هو بس)، و null = كلها بتاعته.
// tick: false = بيضيف ويشيل من غير ما يعلّم (اللي نزّل المهمة).
// save(op, x): حفظ مختلف عن مهام المدير (البنود الشخصية). op = on | off | add | drop. after(op): بعد كل حركة
export function taskSteps(store, t, { off = false, tick = true, me = '', add = false, save = null, after = null } = {}) {
  const box = h('div', {}), send = save || (async (op, x) => (await store.call('teamTask', { action: 'step', id: t.id, ...(op === 'add' ? { add: x } : { step: x.id, ...(op === 'drop' ? { drop: true } : { done: op === 'on' }) }) })).steps);
  const run = async (op, x) => { t.steps = await send(op, x); draw(); await after?.(op); };
  const input = h('input', { class: 'td-input', maxlength: 140, placeholder: 'ضيف مهمة فرعية…', 'aria-label': 'مهمة فرعية جديدة' });
  const form = add && !off ? h('form', { class: 'td-add td-subadd', onsubmit: async e => {
    e.preventDefault(); const v = input.value.trim(); if (!v) return input.focus();
    input.disabled = true;
    // بعد الإضافة الكارت بيترسم من جديد، فالكتابة بتكمّل في السطر الجديد
    const li = form.closest('.td-item'), i = li ? [...document.querySelectorAll('.td-item')].indexOf(li) : -1;
    try { await run('add', v); input.value = ''; } catch (x) { uiError(x.message); }
    input.disabled = false; (input.isConnected ? input : document.querySelectorAll('.td-item')[i]?.querySelector('.td-subadd input'))?.focus();
  } }, input, h('button', { class: 'btn' }, 'ضيف')) : null;
  function draw() {
    const l = t.steps || [], cur = l.find(s => !s.done);
    const ul = h('ul', { class: 'td-steps' }, l.map((s, i) => h('li', { class: (s.done ? 'done' : '') + (s === cur ? ' cur' : '') },
      h('button', { type: 'button', class: 'td-tick', role: 'checkbox', 'aria-checked': String(!!s.done), disabled: off || !tick || !!t.done, onclick: async e => {
        const op = s.done ? 'off' : 'on'; e.currentTarget.disabled = true;
        try { await run(op, s); if (op === 'off' || (t.steps || []).some(x => !x.done)) toast(op === 'on' ? `«${s.text}» خلصت` : `«${s.text}» رجعت مفتوحة`, () => run(op === 'on' ? 'off' : 'on', s)); } catch (x) { draw(); uiError(x.message); }
      } }, h('span', { class: 'td-box' }, s.done ? '✓' : i + 1), h('span', { class: 'td-text' }, s.text)),
      add && !off && (me === null || (s.by && s.by === me)) ? h('button', { type: 'button', class: 'td-del', title: 'شيلها', 'aria-label': 'شيل ' + s.text, onclick: async e => {
        e.currentTarget.disabled = true;
        try { await run('drop', s); toast(`«${s.text}» اتشالت`, () => run('add', s.text)); } catch (x) { draw(); uiError(x.message); }
      } }, '✕') : null)));
    box.replaceChildren(...[l.length ? ul : null, form].filter(Boolean));
  }
  draw();
  return box;
}
