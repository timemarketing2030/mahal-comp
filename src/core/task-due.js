// ميعاد المهمة على الشاشة: صاحبها يطلب وقت زيادة بسبب، واللي نزّلها أو قائد فريقها يغيّر الميعاد أو يرد على الطلب. المنطق في functions/src/task-due.js
import { h } from './ui.js';
import { uiConfirm, uiError, uiForm, uiPrompt } from './dialog.js';
import { dayKey, dayText } from './todo-model.js';
import { canAskDue, canSetDue, dayAdd, defaultDue, dueRules, isDay } from '../shared/task-due.js';

export { canAskDue };
// القواعد الشغالة: rules(brandId) من القاعدة العامة والبراند. لو القراية وقعت بيرجع للافتراضي والسيرفر هو اللي بيحسب
export const loadDueRules = async (store, brands) => { const g = (await store.workspace().catch(() => null))?.taskRules; return id => dueRules(g, brands.find(b => b.id === id)?.taskRules); };
export const autoDue = (rules, priority = 'normal') => defaultDue(rules, priority, dayKey());
const leads = (t, m) => { const r = m?.brands?.[t.brandId]; return !!r?.manager || (r?.secretary === true && !(r.secretaryOff || []).includes('assign') && t.module !== 'accounting') || r?.modules?.[t.module] === 'manager'; };
export const canMoveDue = (t, member, me) => canSetDue(t, me, { boss: !!(member?.isOwner || member?.isAdmin), leads: leads(t, member) });
const call = async (store, t, data, after) => { try { const r = await store.call('teamTask', { id: t.id, ...data }); const { ok, ...up } = r || {}; Object.assign(t, up); await after?.(); return true; } catch (e) { uiError(e.message); return false; } };
const dateIn = (value, min) => h('input', { type: 'date', value, min });
const nowText = t => isDay(t.due) ? `الميعاد الحالي ${dayText(t.due)}.` : 'مالهاش ميعاد دلوقتي.';

// صاحب المهمة: «📅 محتاج وقت»
export function askDueBtn(store, t, after, cls = 'btn') {
  return h('button', { type: 'button', class: cls, title: 'اطلب ميعاد جديد من اللي نزّلها', onclick: async e => {
    e.stopPropagation(); const min = dayAdd(isDay(t.due) && t.due > dayKey() ? t.due : dayKey(), 1);
    const v = await uiForm(`${nowText(t)} الميعاد مابيتغيّرش غير لما ${t.byName || 'المدير'} يوافق.`, { due: ['الميعاد اللي محتاجه', dateIn(min, min)], why: ['محتاج وقت ليه؟', h('textarea', { rows: 2, maxlength: 300 })] },
      { title: 'تطلب وقت زيادة؟', ok: 'ابعت الطلب', check: x => !x.due || x.due < min ? 'اختار ميعاد بعد الحالي.' : !x.why ? 'اكتب السبب.' : null });
    if (v) await call(store, t, { action: 'askDue', ...v }, after);
  } }, '📅 محتاج وقت');
}
// اللي بيدير المهمة: ميعاد جديد
export function moveDueBtn(store, t, after, cls = 'tk-chat', label = '📅') {
  return h('button', { type: 'button', class: cls, title: 'غيّر الميعاد', 'aria-label': 'غيّر الميعاد', onclick: async e => {
    e.stopPropagation(); const today = dayKey();
    const v = await uiForm(`${nowText(t)} ${t.assigneeName || 'صاحب المهمة'} هيوصله الميعاد الجديد.`, { due: ['الميعاد الجديد', dateIn(t.dueAsk?.due || (t.due >= today ? t.due : today), today)] },
      { title: 'تغيّر الميعاد؟', ok: 'غيّره', check: x => !x.due || x.due < today ? 'اختار النهارده أو يوم جاي.' : null });
    if (v && v.due !== t.due) await call(store, t, { action: 'setDue', due: v.due }, after);
  } }, label);
}
// طلب الوقت: صاحبه بيشوف إنه مستني، واللي بيدير بيرد عليه
export function dueAskBox(store, t, { judge = false, after } = {}) {
  if (!t.dueAsk || t.done || t.cancelled) return null;
  const { due, why } = t.dueAsk, dead = due < dayKey();
  return h('div', { class: 'tk-ask' }, h('div', {}, judge ? `📅 طالب وقت لحد ${dayText(due)}: ` : `📅 طلبت وقت لحد ${dayText(due)}، ومستني الرد: `, h('b', { dir: 'auto' }, why)),
    judge ? h('div', { class: 'chips' },
      dead ? null : h('button', { type: 'button', class: 'btn small', onclick: async () => { if (await uiConfirm(`الميعاد هيبقى ${dayText(due)}، و${t.assigneeName || 'صاحبها'} هيوصله الرد.`, { title: 'توافق على الوقت؟', ok: 'وافق' })) await call(store, t, { action: 'setDue', due }, after); } }, '✓ وافق'),
      moveDueBtn(store, t, after, 'btn small', '📅 ميعاد تاني'),
      h('button', { type: 'button', class: 'btn small', onclick: async () => { const note = await uiPrompt(`الميعاد هيفضل زي ما هو${isDay(t.due) ? ' (' + dayText(t.due) + ')' : ''}. تحب تكتب له السبب؟ (اختياري)`, '', { title: 'تثبّت الميعاد؟', long: true, ok: 'ثبّته' }); if (note !== null) await call(store, t, { action: 'refuseDue', note }, after); } }, '✕ ثبّت الميعاد')) : null);
}
export const movedText = t => t.dueMoves ? (t.dueMoves === 1 ? 'اتأجلت مرة' : t.dueMoves === 2 ? 'اتأجلت مرتين' : `اتأجلت ${t.dueMoves} مرات`) : '';
