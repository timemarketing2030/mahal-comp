// الإدارة ← مواعيد المهام: أي مهمة تنزل من غير ميعاد بتاخده من هنا حسب أهميتها. القاعدة العامة في workspace.taskRules (لكل البراندات والجديد)،
// واللي البراند مخالف فيه في brand.taskRules. الحساب نفسه في functions/src/task-due.js.
import { h, card } from '../core/ui.js';
import { ownRules } from './plan-rules.js';
import { uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { dayKey, dayText } from '../core/todo-model.js';
import { dueRules, dueRulesError, defaultDue, DUE_KEYS } from '../shared/task-due.js';

const OFF = [[-1, 'مفيش'], [5, 'الجمعة'], [6, 'السبت'], [0, 'الأحد']];
const REMIND = [[0, 'يوم الميعاد بس'], [1, 'قبله بيوم'], [2, 'قبله بيومين'], [3, 'قبله بـ3 أيام']];
const withCur = (l, v, f) => l.some(([k]) => k === v) ? l : [...l, [v, f(v)]];

function form(R0, { save, label }) {
  const R = { ...R0 }, msg = h('p', { class: 'small err', role: 'alert' }), preview = h('div', { class: 'pr-preview' });
  const btn = h('button', { class: 'primary', disabled: true, onclick: async () => { btn.disabled = true; try { await save({ ...R }); } catch (e) { uiError(e.message); btn.disabled = false; } } }, label);
  const num = (k, aria, max) => h('input', { type: 'number', inputmode: 'numeric', min: 0, max, value: R[k], 'aria-label': aria, oninput: e => { R[k] = e.target.value === '' ? NaN : Number(e.target.value); check(); } });
  const sel = (k, opts, aria) => h('select', { 'aria-label': aria, onchange: e => { R[k] = +e.target.value; check(); } }, opts.map(([v, l]) => h('option', { value: v, selected: v === R[k] }, l)));
  const row = (text, ...f) => h('div', { class: 'pr-row' }, h('span', { class: 'pr-l' }, text), h('span', { class: 'pr-f' }, ...f));
  function check() {
    const err = dueRulesError(R); msg.textContent = err ? '⚠️ ' + err : ''; btn.disabled = !!err || DUE_KEYS.every(k => R[k] === R0[k]);
    if (err) return preview.replaceChildren();
    const d = p => dayText(defaultDue(R, p, dayKey()));
    preview.replaceChildren(h('b', {}, 'مهمة تنزل النهارده من غير ميعاد'), h('ul', {}, h('li', {}, `🔥 مهمة: ${d('high')}`), h('li', {}, `عادية: ${d('normal')}`), h('li', {}, `على مهلها: ${d('low')}`)));
  }
  check();
  return h('div', { class: 'pr-form' }, h('p', { class: 'muted small' }, 'بعد كام يوم شغل من نزولها (0 = نفس اليوم).'),
    row('🔥 المهمة', num('high', 'أيام المهمة المستعجلة', 30)), row('العادية', num('normal', 'أيام المهمة العادية', 60)), row('اللي على مهلها', num('low', 'أيام المهمة اللي على مهلها', 90)),
    row('يوم الأجازة (مابيتحسبش)', sel('off', withCur(OFF, R.off, v => ['', 'الاتنين', 'التلات', 'الأربع', 'الخميس'][v]), 'يوم الأجازة')),
    row('التذكير', sel('remind', withCur(REMIND, R.remind, v => `قبله بـ${v} أيام`), 'التذكير قبل الميعاد')), preview, msg, h('div', { class: 'chips' }, btn));
}

// only = براند واحد (من «إدارة البراند»): قواعده الخاصة بس. من غيره = القاعدة العامة، وتحتها لينك للبراندات المخالفة
export async function taskRulesView({ store, only = null }) {
  const [ws, all] = await Promise.all([store.workspace(), only ? [only] : store.brands()]);
  let general = ws?.taskRules || {};
  const brands = all.filter(b => !b.archived), box = h('div', { class: 'td-admin' }), openSet = new Set();
  const put = async (b, rules, what) => { const before = b.taskRules; b.taskRules = rules; try { await store.saveBrand(b, `${b.name}: ${what}`); } catch (e) { b.taskRules = before; draw(); throw e; } draw(); };
  const brandRow = b => {
    const own = !!b.taskRules || openSet.has(b.id);
    const pick = h('select', { 'aria-label': `مواعيد ${b.name}`, onchange: async e => {
      if (e.target.value === 'own') { openSet.add(b.id); return draw(); }
      openSet.delete(b.id); const back = b.taskRules; if (!back) return draw();
      try { await put(b, null, 'رجّع مواعيد المهام للقاعدة العامة'); undoToast(`${b.name}: رجع للقاعدة العامة`, () => put(b, back, 'رجّع مواعيد المهام الخاصة')); } catch (x) { uiError(x.message); }
    } }, [['same', 'زي القاعدة العامة'], ['own', 'مواعيد خاصة']].map(([k, l]) => h('option', { value: k, selected: (k === 'own') === own }, l)));
    return h('div', { class: 'pr-brand' }, h('div', { class: 'pr-row' }, h('b', { class: 'pr-l' }, 'المواعيد'), h('span', { class: 'pr-f' }, pick)),
      own ? form(dueRules(general, b.taskRules), { label: `احفظ مواعيد ${b.name}`, save: r => put(b, r, 'عدّل مواعيد المهام') }) : null);
  };
  function draw() {
    if (only) return box.replaceChildren(h('h4', {}, '📅 المهام'), brandRow(only));
    box.replaceChildren(
      card('📅 القاعدة العامة لمواعيد المهام', h('p', { class: 'muted small' }, 'أي مهمة تنزل من غير ميعاد بتاخده لوحدها من هنا. بتمشي على كل البراندات وأي براند جديد.'),
        form(dueRules(general), { label: 'احفظ القاعدة العامة', save: async r => { await store.saveWorkspace({ taskRules: r }, 'عدّل القاعدة العامة لمواعيد المهام'); general = r; draw(); } }),
        h('p', { class: 'muted small' }, 'التعديل بيمشي على المهام الجديدة بس. خطة المحتوى ليها مواعيدها في «قواعد خطة المحتوى»، والمراحل الواقفة في رحلة المنتج ليها عدد أيام في إعدادات الرحلة.')),
      ownRules(brands.filter(b => b.taskRules)));
  }
  draw();
  return box;
}
