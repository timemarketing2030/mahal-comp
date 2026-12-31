// وضع المهمة على الشاشة: واقفة فين ومن امتى وصاحبها شافها/استلمها ولا لأ. المنطق في functions/src/task-stage.js
import { h } from './ui.js';
import { uiError, uiPrompt } from './dialog.js';
import { approved } from './task-land.js';
import { taskStage, msOf } from '../shared/task-stage.js';
import { kidsList } from './task-link.js';
import { marked, pulledOk } from './task-files.js';
import { judgeStep } from '../shared/task-crew.js';

export { taskStage };
const CLS = { new: 'orange', viewed: 'blue', got: 'purple', doing: 'purple', done: 'green', approved: 'green', cancelled: 'gray' };
const unit = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
export const ago = ms => { if (!ms) return ''; const m = Math.floor((Date.now() - ms) / 6e4);
  return m < 1 ? 'دلوقتي' : 'من ' + (m < 60 ? unit(m, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة') : m < 1440 ? unit(Math.floor(m / 60), 'ساعة', 'ساعتين', 'ساعات', 'ساعة') : unit(Math.floor(m / 1440), 'يوم', 'يومين', 'أيام', 'يوم')); };
export const when = v => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(msOf(v)));

// علامة الوضع لوحدها (كارت المهمة)
export const stagePill = t => { const s = taskStage(t); return h('span', { class: 'pill ' + CLS[s.key] }, s.icon, ' ', s.label, s.since ? ' · ' + ago(s.since) : ''); };
// سطر الوضع، والضغط عليه بيفتح خط السير بالأوقات
export function stageLine(t) {
  const s = taskStage(t), row = (icon, text, v) => (msOf(v) ? h('li', {}, icon, ' ', text, ' ', h('small', { class: 'muted' }, when(v))) : null);
  return h('details', { class: 'tk-stage' },
    h('summary', {}, h('span', { class: 'pill ' + CLS[s.key] }, s.icon, ' ', s.label), h('small', { class: 'muted' }, [ago(s.since), s.at ? `واقف عند: ${s.at}` : ''].filter(Boolean).map(x => ' · ' + x).join(''))),
    h('ul', {}, row('📨', 'نزلت', t.at), t.viewedAt ? row('👁️', 'شافها', t.viewedAt) : h('li', { class: 'muted' }, '👁️ لسه ماشافهاش'), t.seenAt ? row('✋', 'استلمها', t.seenAt) : t.done ? null : h('li', { class: 'muted' }, '✋ لسه مااستلمهاش'),
      row('▶️', 'بدأ شغل فيها', t.startedAt),
      (t.steps || []).map(x => h('li', { class: x.done ? '' : 'muted' }, x.done ? '✓ ' : '☐ ', x.text, typeof x.done === 'string' ? h('small', { class: 'muted' }, ' ' + when(x.done)) : null)),
      row('⏰', 'اتفكّر بيها', t.nudgedAt), row('↩️', 'رجعتله للتعديل', t.reworkAt), row('✅', 'خلصت', t.done && t.doneAt), row('👁️', 'المتابع اعتمدها', t.done && t.followOkAt), row('👍', 'اتعتمدت', t.approvedAt)), kidsList(null, t));
}

// «✋ استلمت» لصاحب المهمة: بضغطة، وبتوصل للي بيتابع
export const canGet = t => !t.done && !t.cancelled && !t.seenAt && !!(t.ref || (t.by && t.by !== 'system'));
export const gotBtn = (store, t, after, cls = 'btn') => h('button', { type: 'button', class: cls, title: 'عرّف اللي نزّلها إنها وصلتك', onclick: async e => {
  const b = e.currentTarget; e.stopPropagation(); b.disabled = true;
  try { await store.call('teamTask', { action: 'seen', id: t.id }); t.seenAt = t.viewedAt = new Date().toISOString(); after?.(b); } catch (x) { b.disabled = false; uiError(x.message); }
} }, '✋ استلمت');

// المهام اللي ظهرت قدام صاحبها بتتسجل «شافها» لوحدها، مرة واحدة. «شوف بعينه» مابيتحسبش، ولا تاب مفتوح في الخلفية
const told = new Set();
export function markViewed(store, user, tasks) {
  if (user?.realEmail) return;
  const me = String(user?.email || '').toLowerCase(), ids = () => tasks.filter(t => t.id && !t.viewedAt && !t.done && !t.cancelled && String(t.assignee || '').toLowerCase() === me && !told.has(t.id)).map(t => t.id).slice(0, 50);
  const send = () => { const l = ids(); if (!l.length) return; l.forEach(i => told.add(i)); store.call('teamTask', { action: 'seen', view: true, ids: l }).catch(e => { l.forEach(i => told.delete(i)); console.warn('task view', e.message); }); };
  if (!document.hidden) return send();
  const on = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', on); send(); };
  document.addEventListener('visibilitychange', on);
}

// «👍 اعتمد» و«↩️ رجّعها للتعديل»: اللي نزّلها أو قائد فريقها (نفس seesAllNotes في السيرفر)
// لو ليها متابع: 'follow' = مرحلته، 'final' = الاعتماد النهائي (task-crew.js)
const boss = m => !!(m?.isOwner || m?.isAdmin);
const heads = (t, member) => !!(!!member?.brands?.[t.brandId]?.manager || (member?.brands?.[t.brandId]?.secretary === true && !(member.brands[t.brandId].secretaryOff || []).includes('judge') && t.module !== 'accounting') || member?.brands?.[t.brandId]?.modules?.[t.module] === 'manager');
export const canJudge = (t, member, me) => judgeStep(t, me, { judge: heads(t, member), boss: boss(member) });
// big: زرارين بالكلام (كارت «مستني اعتمادك») بدل العلامات
export function judgeBtns(store, t, after, big = false, step = '') {
  const first = step === 'follow'; // المتابع: بعد اعتماده بتروح للي نزّلها
  const run = action => async e => {
    const ids = action === 'rework' ? marked(t) : [], b = e.currentTarget; // بيفضى بعد أي await
    const note = action === 'rework' ? await uiPrompt(`محتاج يتعدّل إيه${ids.length ? ` في ${ids.length === 1 ? 'الملف اللي علّمت عليه' : `الـ ${ids.length} ملفات اللي علّمت عليهم`}` : ''}؟ هترجعله المهمة مفتوحة وهيوصله في الشات.`, '', { long: true, ok: 'رجّعها للتعديل', check: v => v ? null : 'اكتب المطلوب تعديله.' }) : '';
    if (note === null || (action === 'rework' && !note.trim())) return;
    b.disabled = true; if (action === 'approve' && !await pulledOk(store, t)) { b.disabled = false; return; }
    try { const r = await store.call('teamTask', { action, id: t.id, note, ...(ids.length ? { files: ids } : {}) }); await after(); if (action === 'approve') await approved(store, t, after, r); } catch (err) { uiError(err.message); b.disabled = false; }
  };
  return [h('button', { type: 'button', class: big ? 'primary' : 'tk-chat', title: first ? 'اعتمد، وتروح للي نزّلها يعتمد نهائي' : 'اعتمد الشغل', 'aria-label': 'اعتمد', onclick: run('approve') }, big ? (first ? '👍 اعتمد وابعتها' : '👍 اعتمد') : '👍'), h('button', { type: 'button', class: big ? 'btn' : 'tk-chat', title: 'رجّعها للتعديل', 'aria-label': 'رجّعها للتعديل', onclick: run('rework') }, big ? '↩️ محتاج تعديل' : '↩️')];
}
