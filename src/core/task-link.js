// «شغال عليها» وربط المهام: اللي عليه مهمة ووزّع منها على فريقه يربط الموزّعة بيها، وحالتها تبان له وللي نزّل الأصلية. المنطق في functions/src/task-link.js
import { h } from './ui.js';
import { uiConfirm, uiError, uiSheet } from './dialog.js';
import { undoToast } from './undo.js';
import { dayText } from './todo-model.js';
import { canStart, canHoldKids, canBeKid, openKids } from '../shared/task-link.js';

const call = (store, data) => store.call('teamTask', data);

// زرار بحالتين: بيفضل ظاهر، فاللي داسه بالغلط يوقّفه من نفس المكان
export function startBtn(store, t, after, cls = 'btn') {
  if (!canStart(t, t.assignee)) return null;
  const set = async on => { await call(store, { action: 'start', id: t.id, on }); const now = new Date().toISOString(); t.startedAt = on ? now : null; if (on) { t.seenAt ||= now; t.viewedAt ||= now; } after?.(); };
  return h('button', { type: 'button', class: cls + ' tk-start' + (t.startedAt ? ' on' : ''), 'aria-pressed': String(!!t.startedAt), title: t.startedAt ? 'دوس لو وقفت شغل فيها' : 'عرّف اللي نزّلها إنك بدأت فيها', onclick: async e => {
    const b = e.currentTarget, on = !t.startedAt; e.stopPropagation(); b.disabled = true;
    try { await set(on); undoToast(on ? `«${t.title}»: شغال عليها` : `«${t.title}»: وقفت شغل فيها`, () => set(!on)); } catch (x) { uiError(x.message); }
    b.disabled = false;
  } }, t.startedAt ? '✓ شغال عليها' : '▶️ شغال عليها');
}

const CLS = { new: 'orange', viewed: 'blue', got: 'purple', doing: 'purple', done: 'green', approved: 'green', cancelled: 'gray' };
// المهام المربوطة تحت الأصلية. edit: صاحب الأصلية يفك الربط
export function kidsList(store, t, { edit = false, after } = {}) {
  if (!t.kids?.length) return null;
  const set = async (kid, off) => { t.kids = (await call(store, { action: 'link', id: t.id, kid, off })).kids; after?.(); };
  return h('ul', { class: 'tk-kids', 'aria-label': 'اللي وزّعه منها' }, t.kids.map(k => { const over = !['done', 'approved', 'cancelled'].includes(k.key);
    return h('li', {}, h('div', {}, h('b', { dir: 'auto' }, k.title), h('small', { class: 'muted' }, ' · مع ', k.assigneeName, over && k.due ? ` · لحد ${dayText(k.due)}` : ''),
      over && k.due && t.due && k.due > t.due ? h('small', { class: 'tk-over' }, ' ⚠️ بعد ميعاد الأصلية') : null, h('div', {}, h('span', { class: 'pill ' + (CLS[k.key] || 'gray') }, k.label))),
      edit ? h('button', { type: 'button', class: 'td-del', title: 'فك الربط (المهمة نفسها بتفضل عند صاحبها)', 'aria-label': 'فك ربط ' + k.title, onclick: async e => {
        e.currentTarget.disabled = true;
        try { await set(k.id, true); undoToast(`«${k.title}» اتفكّت من المهمة`, () => set(k.id, false)); } catch (x) { uiError(x.message); after?.(); }
      } }, '✕') : null); }));
}

// «👥 وزّع منها»: يربط مهمة نزّلها قبل كده، أو ينزّل واحدة جديدة مربوطة. للقادة بس (هم اللي بينزّلوا مهام)
export function linkBtn(store, t, after, cls = 'btn') {
  if (!canHoldKids(t, t.assignee)) return null;
  return h('button', { type: 'button', class: cls, title: 'وزّع جزء منها على حد من فريقك، أو اربطها بمهمة نزّلتها له', onclick: async e => {
    const b = e.currentTarget; e.stopPropagation(); b.disabled = true;
    let list; try { list = (await call(store, { action: 'mine' })).filter(k => k.id !== t.id && k.id !== t.parentId && canBeKid(k, t.assignee)); } catch (x) { b.disabled = false; return uiError(x.message); }
    b.disabled = false;
    const pick = new Set(), fresh = () => { sessionStorage.setItem('mahal_task_prefill', JSON.stringify({ parent: { id: t.id, title: t.title }, due: t.due || '' })); };
    const add = h('a', { class: 'btn tk-more', href: '#/all/tasks', onclick: ev => { fresh(); ev.currentTarget.closest('dialog')?.close(); } }, '＋ نزّل مهمة جديدة مربوطة بيها');
    const field = h('div', { class: 'tk-pick', tabindex: '-1' }, add, list.length ? h('div', { class: 'muted small' }, 'أو اربط مهمة نزّلتها قبل كده:') : h('div', { class: 'muted small' }, 'مفيش مهام مفتوحة نزّلتها لحد عشان تتربط.'),
      list.slice(0, 50).map(k => h('label', {}, h('input', { type: 'checkbox', onchange: ev => { ev.target.checked ? pick.add(k.id) : pick.delete(k.id); } }), h('span', {}, h('b', { dir: 'auto' }, k.title), h('small', { class: 'muted' }, ` · مع ${k.assigneeName || k.assignee}`)))));
    const ok = await uiSheet(`اللي نزّلك «${t.title}» هيشوف الموزّع منها واقف فين.`, { title: 'وزّعت منها على حد؟', ok: 'اربط المختار', field, onOk: async o => {
      if (!pick.size) return { error: 'اختار مهمة، أو نزّل واحدة جديدة.' };
      o.disabled = true;
      try { for (const kid of [...pick]) { t.kids = (await call(store, { action: 'link', id: t.id, kid })).kids; pick.delete(kid); } t.seenAt ||= new Date().toISOString(); return { value: true }; } catch (x) { o.disabled = false; return { error: x.message }; }
    } });
    if (ok) after?.();
  } }, '👥 وزّع منها');
}

// قبل ما الأصلية تتقفل: لو لسه فيه موزّع مفتوح نسأل
export const closeOk = async t => { const l = openKids(t); return !l.length || uiConfirm(`لسه مفتوح: ${l.map(k => `«${k.title}» مع ${k.assigneeName}`).join('، ')}. مهمتك هتتقفل ومهامهم هتفضل عندهم.`, { title: 'تقفلها قبل ما هم يخلصوا؟', ok: 'اقفلها' }); };
