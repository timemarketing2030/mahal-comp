// التراجع في المهام: «خلصت» اللي بالغلط (صاحب المهمة)، والاعتماد (اللي طلبها أو اللي اعتمدها، في أي وقت).
// السيرفر بيتأكد من نفس الشروط (reopenBlock / unapproveBlock في functions/src/chat.js).
import { h } from './ui.js';
import { uiConfirm, uiError } from './dialog.js';
import { undoToast } from './undo.js';

export const canUnapprove = (t, email, member = null) => !!t.approvedAt && !t.cancelled && (t.approvedBy === email || t.by === email || !!(member?.isAdmin || member?.isOwner));

// لو رجّعها من الزرار الثابت، شريط «تراجع» بتاعها بيختفي معاه
const bars = new Map();
const dropBar = t => { bars.get(t.id)?.(); bars.delete(t.id); };
export const reopen = (store, t) => store.call('teamTask', { action: 'reopen', id: t.id });
export const unapprove = (store, t) => store.call('teamTask', { action: 'unapprove', id: t.id });
// بعد «✓ خلصت» و«👍 اعتمد»: after بيرسم الشاشة من جديد
export const doneToast = (store, t, after) => bars.set(t.id, undoToast(`«${t.title}» خلصت`, async () => { await reopen(store, t); await after?.(); }, { secs: 20 }));
export const approveToast = (store, t, after) => bars.set(t.id, undoToast(`👍 اعتمدت «${t.title}»`, async () => { await unapprove(store, t); await after?.(); }, { secs: 20 }));

// الزرار الثابت: بيفضل موجود بعد ما الشريط يختفي
export function reopenBtn(store, t, after, cls = 'btn small') {
  const b = h('button', { type: 'button', class: cls, onclick: async e => {
    e.stopPropagation();
    if (!await uiConfirm(`«${t.title}» هترجع في مهامك${t.by && t.by !== 'system' ? `، و${t.byName || 'اللي نزّلها'} هيوصله إنها لسه ماخلصتش` : ''}.`, { title: 'ترجّعها مفتوحة؟', ok: 'رجّعها' })) return;
    b.disabled = true;
    try { await reopen(store, t); dropBar(t); await after?.(); } catch (x) { b.disabled = false; uiError(x.message); }
  } }, '↩️ رجّعها مفتوحة');
  return b;
}
export function unapproveBtn(store, t, after, cls = 'tk-chat') {
  const b = h('button', { type: 'button', class: cls, title: 'الشغل يرجع مستني الاعتماد، والشات يتفتح تاني', onclick: async e => {
    e.stopPropagation();
    if (!await uiConfirm(`«${t.title}» هترجع مستنية الاعتماد، وشاتها هيتفتح تاني. لو الشغل نزل في مكانه (زي المكتبة) هيتشال منه لحد ما تتعتمد من جديد.`, { title: 'ترجّعها للاعتماد؟', ok: 'رجّعها للاعتماد' })) return;
    b.disabled = true;
    try { await unapprove(store, t); dropBar(t); } catch (x) { uiError(x.message); }
    await after?.();
  } }, '↩️ رجّعها للاعتماد');
  return b;
}
