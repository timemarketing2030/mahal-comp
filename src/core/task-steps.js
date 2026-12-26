// مراحل المهمة: شغل بيمشي خطوة خطوة (زي نقل المحل). صاحب المهمة بيعلّم كل مرحلة، واللي نزّلها بيشوف وصل لفين.
import { h } from './ui.js';
import { uiError } from './dialog.js';
import { undoToast } from './undo.js';

// after(task): بعد كل تعليم (الكارت يرسم نفسه، أو يقفل المهمة لما آخر مرحلة تخلص)
export function taskSteps(store, t, { off = false, after = null } = {}) {
  const ul = h('ul', { class: 'td-steps' });
  const put = async (s, on) => { t.steps = (await store.call('teamTask', { action: 'step', id: t.id, step: s.id, done: on })).steps; draw(); await after?.(t); };
  function draw() {
    const cur = t.steps.find(s => !s.done);
    ul.replaceChildren(...t.steps.map((s, i) => h('li', { class: (s.done ? 'done' : '') + (s === cur ? ' cur' : '') },
      h('button', { type: 'button', class: 'td-tick', role: 'checkbox', 'aria-checked': String(!!s.done), disabled: off || !!t.done, onclick: async e => {
        const on = !s.done; e.currentTarget.disabled = true;
        try { await put(s, on); if (t.steps.some(x => !x.done) || !on) undoToast(on ? `«${s.text}» خلصت` : `«${s.text}» رجعت مفتوحة`, () => put(s, !on)); } catch (x) { draw(); uiError(x.message); }
      } }, h('span', { class: 'td-box' }, s.done ? '✓' : i + 1), h('span', { class: 'td-text' }, s.text)))));
  }
  draw();
  return ul;
}
