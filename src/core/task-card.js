// كارت المهمة الكامل: بيتفتح بالضغط على المهمة من أي شاشة. الخصائص والتفاصيل والشغل المرفوع وسجل اللي حصل، ومنه التعديل والتوجيه لحد تاني والإلغاء.
// القواعد في functions/src/task-edit.js، والبيانات من taskFile get (ومعاها can = اللي يقدر يعمله فيها).
import { h, safeHref } from './ui.js';
import { uiConfirm, uiError, uiForm } from './dialog.js';
import { moduleById } from '../modules/index.js';
import { chatAboutTask, editsOn, onChat, putEdits, taskOther } from './chat.js';
import { editList, editsHead, wrapEl } from './work-chat.js';
import { undoToast } from './undo.js';
import { canUnapprove, unapproveBtn } from './task-undo.js';
import { dayKey, dayText } from './todo-model.js';
import { canMoveDue, dueAskBox, moveDueBtn, movedText } from './task-due.js';
import { canJudge, judgeBtns, stagePill, when } from './task-stage.js';
import { handIn, pullBar, workView } from './task-files.js';
import { doesTask, onTeam } from '../shared/task-crew.js';
import { taskSteps } from './task-steps.js';
import { kidsList } from './task-link.js';
import { seenTasks } from './seen.js';
import { planHref, planLabel } from '../shared/task-link.js';
import { workDone } from './task-work.js';
import { relatedWork } from '../shared/task-work.js';
import { canNudge, roleIn } from './permissions.js';
import { landBox } from './task-land.js';
import { PLACES } from '../shared/task-land.js';
import { placeLink } from './task-place.js';
import { approveHint, crewStrip, execFlow, partBtn, takeBack, talkBox, teamFlow } from './task-crew.js';

const PRIO = { high: '🔥 مهمة', normal: 'عادية', low: 'على مهلها' };
const mod = id => { const m = id && moduleById(id); return m ? `${m.icon} ${m.name}` : 'عام'; };
const own = (text, tag = 'b') => h(tag, { class: 'no-dialect', dir: 'auto' }, text);
const day = d => d ? dayText(d) : 'من غير ميعاد';
// سطر السجل: [الأيقونة، الكلام، الكلام المكتوب]
const LINE = {
  new: () => ['📨', 'نزّل المهمة'], view: () => ['👁️', 'شافها'], got: () => ['✋', 'استلمها'], start: () => ['▶️', 'بدأ شغل فيها'], stop: () => ['⏸️', 'وقّف الشغل فيها'],
  step: () => ['☑️', 'خلّص مهمة فرعية'], unstep: () => ['☐', 'رجّع مهمة فرعية مفتوحة'], addstep: () => ['➕', 'ضاف مهمة فرعية'], dropstep: () => ['➖', 'شال مهمة فرعية'],
  file: () => ['📎', 'رفع'], unfile: () => ['🗑️', 'مسح'], done: () => ['✅', 'خلّصها'], reopen: () => ['↩️', 'رجّعها مفتوحة'], ok: () => ['👍', 'اعتمد الشغل'], okf: () => ['👁️', 'اعتمدها كمتابع'], exec: e => ['👥', 'ضاف ', e.b, ' ينفّذها، وبقى هو المتابع'], unexec: e => ['↩️', 'رجّعها عليه من ', e.a], follow: e => ['👁️', 'خلّى ', e.b, ' يتابعها'], unfollow: e => ['👁️', 'شال متابعة ', e.a], unok: () => ['↩️', 'لغى الاعتماد'], land: e => ['📍', `نزّل الشغل في ${PLACES[e.a]?.name || 'مكانه'}`], unland: e => ['↩️', `شال الشغل من ${PLACES[e.a]?.name || 'مكانه'}`], rework: () => ['↩️', 'طلب تعديل'],
  nudge: () => ['⏰', 'فكّره بيها'], ask: e => ['📅', `طلب وقت لحد ${day(e.b)}`], refuse: () => ['📅', 'ثبّت الميعاد'], due: e => ['📅', `غيّر الميعاد من ${day(e.a)} لـ ${day(e.b)}`],
  title: () => ['✏️', 'غيّر العنوان، وكان'], details: () => ['✏️', 'عدّل التفاصيل'], prio: e => ['✏️', `غيّر الأهمية من «${PRIO[e.a]}» لـ «${PRIO[e.b]}»`], where: e => ['✏️', `نقلها من قسم ${mod(e.a)} لـ ${mod(e.b)}`],
  team: e => ['👥', 'ضاف على المهمة ', e.b], unteam: e => ['👥', 'شال من المهمة ', e.a], part: () => ['✅', 'خلّص الجزء بتاعه'], unpart: () => ['↩️', 'رجّع الجزء بتاعه مفتوح'],
  assign: e => ['↪️', 'وجّهها من ', e.a, ' لـ ', e.b], cancel: () => ['🚫', 'المهمة اتلغت'], restore: () => ['↩️', 'رجّع المهمة بعد الإلغاء'],
};
const logRow = (e, t) => { const [icon, ...said] = LINE[e.k]?.(e) || ['•', e.k], who = e.name || (e.by && e.by === t.by ? t.byName : e.by === t.assignee ? t.assigneeName : e.by === t.follow ? t.followName : '') || (String(e.by || '').includes('@') ? e.by.split('@')[0] : ''), x = e.k === 'title' ? e.a : e.x;
  return h('li', {}, h('span', { class: 'tc-ic', 'aria-hidden': 'true' }, icon), h('div', {}, who ? [own(who), ' '] : null, said.map((s, i) => (i % 2 ? own(s) : s)), x ? h('div', { class: 'tc-x no-dialect', dir: 'auto' }, x) : null, h('small', { class: 'muted' }, when(e.at)))); };
// اللينكات اللي في التفاصيل بتتفتح
const linked = text => String(text).split(/(https?:\/\/[^\s<>"]+)/).map((s, i) => (i % 2 ? h('a', { href: safeHref(s), target: '_blank', rel: 'noopener', dir: 'ltr' }, s) : s));

// { store, member, user, brands } من app.js (بعين مين المنصة مفتوحة)
let ctx = {};
export const setTaskCtx = c => { ctx = c; };
export const taskCtx = () => ctx;
// after: لما حاجة في المهمة تتغيّر
export function openTask(task, { after = null } = {}) {
  const { store, member, user, brands = [] } = ctx, me = String(user?.realEmail ? '' : user?.email || '').toLowerCase(), ro = !!user?.realEmail;
  seenTasks([task], true);
  let t = { ...task }, full = false, changed = false, did = null, up = null, upBusy = false; // did = اللي صاحبها عمله في المنصة (بيتجاب مرة بعد الكارت)
  const body = h('div', { class: 'tc-body' }), acts = h('div', { class: 'tc-acts' }), gate = h('div', { class: 'tc-gate', hidden: true }), title = h('h3', { class: 'no-dialect', dir: 'auto', id: 'tc-title' }), pill = h('div', { class: 'tc-pill' });
  const d = h('dialog', { class: 'tc', 'aria-labelledby': 'tc-title' }, h('div', { class: 'tc-head' }, h('div', {}, title, pill), h('button', { type: 'button', class: 'tc-close', 'aria-label': 'إغلاق', onclick: () => d.close() }, '✕')), gate, body, acts);
  // الشات عنصر ثابت بين جزئين بيترسموا: الرسم من جديد مايرجّعوش لأوله ولا يضيّع اللي بيتكتب
  // بنود التعديل: نفسها اللي في الشات، وبتتحدث لحظي وهو بيعلّم عليها
  const work = { can: () => !ro && full && doesTask(t, me) && !t.done && !t.cancelled, tick: async (item, on) => { const r = await store.call('teamTask', { action: 'editTick', id: t.id, item, on }); t.edits = r.edits; putEdits(talk.chat, r.edits); paintFix(); } };
  const fix = h('div', { class: 'tc-note warn tc-fix', hidden: true }); let fixKey = '';
  const paintFix = () => { const live = talk.chat && editsOn(talk.chat); if (live?.length) t.edits = live; const l = t.edits || [], show = !!l.length && !t.approvedAt && !t.cancelled, k = JSON.stringify([l, show, work.can()]); if (k === fixKey) return; fixKey = k; fix.hidden = !show; fix.replaceChildren(...(show ? [h('b', {}, editsHead(l)), editList(l, { work })] : [])); };
  const talk = talkBox(store, task.id, { ro, work, ready: () => paintFix() }), offChat = onChat(() => { if (full) paintFix(); }), top = h('div'), low = h('div'); body.append(top, h('section', { class: 'cr-sec' }, h('h4', {}, '💬 شات المهمة'), talk.el), low);
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  // Esc جوه الشات بيقفل اللي مفتوح فيه (قايمة، صورة، رد) مش الكارت كله
  d.addEventListener('keydown', e => { if (e.key === 'Escape' && (d.querySelector('.img-view, .msg-menu') || e.target.closest?.('.chat-embed'))) e.preventDefault(); });
  d.addEventListener('close', () => { offChat(); d.remove(); if (changed) after?.(); });
  const load = async () => { try { t = { ...await store.call('taskFile', { action: 'get', id: t.id }) }; full = true; } catch (e) { if (full) return uiError(e.message); t.loadError = e.message; } if (!d.isConnected) return; draw(); if (full) talk.load(t);
    if (full && !did) { did = []; try { did = (await store.call('taskFile', { action: 'work', id: t.id })).rows; did.ready = true; } catch (e) { console.warn('task work', e.message); } if (d.isConnected) draw(); } };
  const touched = async () => { changed = true; await load(); };
  const act = async (data, undo) => { try { await store.call('teamTask', { id: t.id, ...data }); await touched(); undo?.(); } catch (e) { uiError(e.message); } };

  async function edit() {
    const inp = (v, more = {}) => { const e = h('input', { maxlength: 140, dir: 'auto', ...more }); e.value = v; return e; }, area = h('textarea', { rows: 4, maxlength: 1500, dir: 'auto' }); area.value = t.details || '';
    const sel = (l, v) => { const s = h('select', {}, l.map(([k, n]) => h('option', { value: k }, n))); s.value = v; return s; };
    const mods = t.can.mods, today = dayKey();
    const v = await uiForm('اللي هيتغيّر بس هو اللي هيوصل لصاحبها.', { title: ['العنوان', inp(t.title)], details: ['التفاصيل واللينكات', area], priority: ['الأهمية', sel(Object.entries(PRIO), t.priority || 'normal')],
      ...(t.dueFixed ? {} : { due: ['الميعاد', inp(t.due || '', { type: 'date', dir: 'ltr' })] }), ...(mods.length > 1 ? { module: ['القسم', sel(mods.map(m => [m, mod(m)]), t.module || '')] } : {}) },
    { title: 'تعديل المهمة', ok: 'احفظ', check: x => !x.title ? 'اكتب عنوان المهمة.' : x.due && x.due !== t.due && x.due < today ? 'الميعاد في يوم فات. اختار النهارده أو يوم جاي.' : null });
    if (!v) return;
    const up = Object.fromEntries(Object.entries({ title: v.title !== t.title && v.title, details: v.details !== String(t.details || '').trim() && v.details, priority: v.priority !== (t.priority || 'normal') && v.priority, due: v.due && v.due !== t.due && v.due, module: v.module != null && v.module !== (t.module || '') && v.module }).filter(([, x]) => x !== false && x != null));
    if (Object.keys(up).length) await act({ action: 'edit', ...up });
  }
  async function assign() {
    const l = [...t.can.people].sort((a, b) => a.name.localeCompare(b.name, 'ar')), today = dayKey(), due = h('input', { type: 'date', min: today }); due.value = t.due || '';
    const v = await uiForm(`هتتشال من عند ${t.assigneeName || 'صاحبها'} وتبدأ عند اللي تختاره، بنفس الملفات والمهام الفرعية. الاتنين هيوصلهم.`, { to: ['لمين؟', h('select', {}, h('option', { value: '' }, 'اختار…'), l.map(p => h('option', { value: p.email }, p.name)))], note: ['التوجيه: محتاج منه إيه؟ (اختياري)', h('textarea', { rows: 3, maxlength: 500, dir: 'auto' })], ...(t.dueFixed ? {} : { due: ['الميعاد', due] }) },
      { title: 'توجّه المهمة لحد تاني؟', ok: 'وجّهها', check: x => !x.to ? 'اختار الشخص.' : x.due && x.due < today ? 'الميعاد ده فات. اختار ميعاد جديد للي هيستلمها.' : null });
    if (v) await act({ action: 'assign', to: v.to, note: v.note, ...(v.due && v.due !== t.due ? { due: v.due } : {}) });
  }
  const follow = on => act({ action: 'follow', on }, () => undoToast(on ? '👁️ المدير بقى يتابعها' : 'المتابعة اتشالت', () => act({ action: 'follow', on: !on })));
  const restore = () => act({ action: 'cancel', off: true });
  const cancel = async () => { if (await uiConfirm(`هتتشال من عند ${t.assigneeName || 'صاحبها'} وهيوصله إنها اتلغت. تقدر ترجّعها من الكارت ده.`, { title: 'تلغي المهمة؟', ok: 'الغيها', danger: true })) await act({ action: 'cancel' }, () => undoToast('المهمة اتلغت', restore)); };
  const nudge = async e => { const b = e.currentTarget; b.disabled = true; try { await store.call('teamTask', { action: 'remind', id: t.id }); await touched(); undoNote('⏰ اتبعتله تذكير'); } catch (x) { b.disabled = false; uiError(x.message); } };
  const said = h('small', { class: 'tc-said', role: 'status' }), undoNote = s => { said.textContent = s; setTimeout(() => { said.textContent = ''; }, 4000); };

  function draw() {
    const can = t.can || { people: [], mods: [] }, brand = brands.find(b => b.id === t.brandId)?.name || (t.brandId || 'كل البراندات'), late = !t.done && t.due && t.due < dayKey(), isMine = me && t.assignee === me;
    const prop = (label, ...v) => h('div', {}, h('small', { class: 'muted' }, label), h('div', {}, ...v)), sec = (name, ...v) => h('section', {}, h('h4', {}, name), ...v);
    title.textContent = t.title; pill.replaceChildren(stagePill(t), t.reworks && !t.done ? h('small', { class: 'muted' }, ` ↩️ اتعدّلت ${t.reworks === 1 ? 'مرة' : t.reworks === 2 ? 'مرتين' : t.reworks + ' مرات'}`) : '');
    paintFix(); const canStep = !ro && can.edit, log = (t.log || []).slice().reverse();
    const judge = !ro && canJudge(t, member, me), work = workView(t, { pick: judge }), files = work && sec(judge ? '🖼️ الشغل اللي مستني اعتمادك' : '🖼️ الشغل المرفوع', t.done && t.note ? h('div', { class: 'tc-note no-dialect', dir: 'auto' }, '💬 ', t.note) : null, work);
    // «اتعمل إيه؟»: المعتمد يفتح الشغل نفسه. لو مفيش حركة ولا ملف بنقولها بدل ما يعتمد على العمياني
    const rel = did?.length ? relatedWork(t, did) : [], trace = rel.length ? sec('🔎 اللي اتعمل في المنصة للمهمة دي', workDone(rel, t, { brands, member, go: () => d.close() })) : did?.ready && t.done && !t.cancelled && !files && !t.note ? sec('🔎 اللي اتعمل في المنصة للمهمة دي', h('p', { class: 'small tc-none' }, 'مفيش ملف مرفوع، ومفيش شغل لـ ', own(t.assigneeName || 'صاحبها'), ' في المنصة ليه علاقة بالمهمة دي. لو الشغل بره المنصة، رجّعها واطلب صورة أو لينك.')) : null;
    // صاحبها أو اللي معاه: الرفع والتسليم من هنا على طول. والرفع شغال مابيتعادش رسمه
    if (!upBusy) up = !ro && full && (isMine || onTeam(t, me)) ? handIn(store, t, { me, after: touched, onBusy: v => { upBusy = v; } }) : null;
    const hand = up && sec('📎 ارفع شغلك هنا', up);
    top.replaceChildren(...[
      t.loadError ? h('p', { class: 'small' }, '⚠️ ' + t.loadError) : null,
      crewStrip(t), full && !ro ? approveHint(t, member, me) : null,
      full ? landBox(store, t, { me, ro, boss: !!(member?.isAdmin || member?.isOwner), after: touched, close: () => d.close(), sees: m => !!roleIn(member, t.brandId, m) }) : null,
      t.assignNote ? h('div', { class: 'tc-note' }, '↪️ ', own(t.assignNote.byName || 'المدير'), t.follow && t.assignNote.by === t.follow ? ' طالب' : [' وجّهها من ', own(t.assignNote.from || '')], t.assignNote.text ? [': ', own(t.assignNote.text, 'span')] : null) : null,
      t.wrap && t.approvedAt ? h('div', { class: 'tc-note tc-ok' }, wrapEl(t.wrap)) : null, fix,
      t.reworkNote && !t.done && !t.edits?.length ? h('div', { class: 'tc-note warn' }, '↩️ المطلوب يتعدّل: ', own(t.reworkNote, 'span')) : null,
      hand, ro || upBusy ? null : pullBar(store, t, { me, boss: !!(member?.isAdmin || member?.isOwner), after: touched }), t.done ? files : null, t.done ? trace : null,
      h('div', { class: 'tc-props' }, prop('على مين', own(t.assigneeName || t.assignee || '')), prop('نزّلها', own(t.byName || (t.by === 'system' ? 'المنصة' : t.by || ''))), prop('البراند', brand), prop('القسم', mod(t.module)),
        prop('الأهمية', PRIO[t.priority || 'normal']), prop('الميعاد', h('span', { class: late ? 'tc-late' : '' }, day(t.due), late ? ' · متأخرة' : ''), movedText(t) ? h('small', { class: 'muted' }, ' · ' + movedText(t)) : null), t.at ? prop('نزلت', when(t.at)) : null, t.ref?.label ? prop('مربوطة بـ', own(t.ref.label)) : null),
      ro ? null : dueAskBox(store, t, { judge: canMoveDue(t, member, me), after: touched }),
      sec('📝 التفاصيل', t.details ? h('div', { class: 'tc-det no-dialect', dir: 'auto' }, linked(t.details)) : h('p', { class: 'muted small' }, full ? 'مفيش تفاصيل مكتوبة.' : '⏳ بيحمّل…')),
      t.steps?.length || canStep ? sec('🪜 المهام الفرعية', taskSteps(store, t, { off: ro || t.done || !(isMine || canStep), tick: isMine, me: canStep && !isMine ? null : me, add: isMine || canStep, after: () => { changed = true; load(); } })) : null,
      t.kids?.length ? sec('👥 متوزّع منها', kidsList(null, t)) : null,
      ].filter(Boolean));
    low.replaceChildren(...[t.done || hand ? null : files, t.done ? null : trace,
      t.note && t.done && !files ? sec('💬 ملاحظة التسليم', h('div', { class: 'no-dialect', dir: 'auto' }, t.note)) : null,
      sec('🕘 سجل المهمة', log.length ? h('ul', { class: 'tc-log' }, log.map(e => logRow(e, t))) : h('p', { class: 'muted small' }, full ? 'لسه مفيش حركة.' : t.loadError ? 'السجل ماحمّلش.' : '⏳ بيحمّل…')),
    ].filter(Boolean));
    const btn = (label, onclick, cls = 'btn') => h('button', { type: 'button', class: cls, onclick }, label);
    // الاعتماد فوق وثابت: مايضيعش تحت الشغل ولا وسط باقي الزراير
    gate.hidden = !judge; gate.replaceChildren(...(judge ? [h('b', {}, judge === 'follow' ? '👇 الدور عليك: راجع الشغل قبل ما يروح للي نزّلها' : '👇 الدور عليك: الشغل مستني اعتمادك'), h('div', { class: 'tc-gb' }, judgeBtns(store, t, touched, true, judge))] : []));
    acts.replaceChildren(...(ro ? [] : [can.exec?.length ? btn(isMine ? '👥 ضيف منفّذ' : '👥 غيّر المنفّذ', () => execFlow(store, t, { people: can.exec, me, after: touched }), isMine ? 'primary' : 'btn') : null, full && t.follow === me && !t.done && !isMine ? btn('↩️ رجّعها عليّا', () => act({ action: 'exec', off: true })) : null,
      can.team?.length ? btn(t.team?.length ? '👥 الناس اللي على المهمة' : '➕ ضيف ناس', () => teamFlow(store, t, can.team, touched)) : null, ro ? null : partBtn(store, t, me, touched),
      can.edit && can.people.length && t.follow !== me ? btn('↪️ وجّهها لحد تاني', assign, 'primary') : null, can.edit ? btn('✏️ عدّل', edit) : null, !can.edit && canMoveDue(t, member, me) && !t.dueAsk ? moveDueBtn(store, t, touched, 'btn', '📅 الميعاد') : null,
      full && !t.done && !isMine && t.assignee && (t.by === me || t.follow === me || canNudge(member)) ? btn('⏰ فكّره', nudge) : null, full && canUnapprove(t, me, member) ? unapproveBtn(store, t, touched, 'btn') : null, !t.cancelled && !t.approvedAt && taskOther(t) ? btn('💬 رسالة', () => { d.close(); chatAboutTask(t); }) : null,
      full && !t.cancelled && !planHref(t) ? placeLink(t, { member, brands }, { onclick: () => d.close() }) : null,
      can.follow ? btn('👁️ خلّي مدير القسم يتابعها', () => follow(true)) : null, can.unfollow ? btn('👁️ شيل المتابعة', () => follow(false)) : null,
      can.restore ? btn('↩️ رجّع المهمة', restore, 'primary') : null, can.cancel ? btn('🚫 الغيها', cancel) : null, isMine && !t.done && !t.cancelled && planHref(t) ? h('a', { class: 'btn primary', href: planHref(t), onclick: e => e.currentTarget.closest('dialog')?.close() }, planLabel(t)) : isMine && full && !hand && !t.done && !t.cancelled ? h('a', { class: 'btn', href: '#/all/mytasks' }, '🛠️ ارفع الشغل أو قول خلصت من «صفحتي»') : null, !isMine && can.auto && !t.done ? h('small', { class: 'muted' }, 'المهمة دي بتتعمل لوحدها، وتعديلها من مكان الشغل نفسه.') : null, said]).flat().filter(Boolean));
    acts.hidden = !acts.children.length;
  }
  draw(); document.body.append(d); d.showModal(); d.querySelector('.tc-close').focus(); load();
  window.addEventListener('hashchange', () => d.open && d.close(), { once: true });
}
// عنوان المهمة: بيبان كله (سطرين) والضغط عليه بيفتح الكارت
export const taskTitle = (t, opts = {}, cls = 'tk-title') => h('button', { type: 'button', class: cls + ' tk-open', title: 'افتح المهمة', onclick: e => { e.stopPropagation(); openTask(t, opts); } }, t.priority === 'high' ? h('span', { class: 'tk-hot', title: 'مهمة مهمة' }, '🔥') : null, h('span', { class: 'no-dialect', dir: 'auto' }, t.title));
