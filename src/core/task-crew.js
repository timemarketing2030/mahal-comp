// أدوار المهمة على الشاشة: شريط «الدور على مين»، «ضيف منفّذ»، شات المهمة المصغّر، وكارت «مهام بتتابعها». القواعد في functions/src/task-crew.js
import { h } from './ui.js';
import { uiError, uiForm, uiSheet } from './dialog.js';
import { undoToast } from './undo.js';
import { dayKey } from './todo-model.js';
import { isLeader } from './permissions.js';
import { ago, stageLine, when } from './task-stage.js';
import { taskCtx, taskTitle } from './task-card.js';
import { filesGrid, uploadBox } from './task-files.js';
import { MAX_TEAM, execBlock, onTeam, teamOf, turnOf } from '../shared/task-crew.js';
import { takesFiles } from '../shared/task-files.js';
import { PLACES, canLand, isMedia, isSite } from '../shared/task-land.js';
import { canJudge } from './task-stage.js';

const own = (text, tag = 'b') => h(tag, { class: 'no-dialect', dir: 'auto' }, text);
const WHAT = { do: 'ينفّذ ويبعت الشغل', check: 'يراجع ويعتمد الأول', final: 'يعتمد نهائي' };
// اللي نزّلها ← المنفّذ ← المتابع ← الاعتماد، والمكان اللي بينزل فيه، واللي عليه الدور منوّر
const landStep = t => {
  const l = t.landed, k = l?.kind || t.land?.kind || (isSite(t) ? 'site' : (t.files || []).some(isMedia) && t.module !== 'products' ? 'library' : ''), d = l?.drive?.state, ok = l?.state === 'done' && (!d || d === 'done');
  if (!t.brandId || k === 'none' || l?.state === 'none' || !(k || canLand(t))) return null;
  return h('li', { class: ok ? 'ok' : t.approvedAt && l ? 'on' : '' }, h('small', {}, ok ? '✓ ' : '', 'بينزل في'), h('b', {}, PLACES[k]?.name || 'مكانه', d || ((k === 'library' || k === 'site') && !l) ? ' والدرايف' : ''));
};
// زرار الاعتماد مش ظاهر ليه؟ للي هيعتمد لما الدور ييجي عليه
export function approveHint(t, member, me) {
  if (t.cancelled || !takesFiles(t)) return null;
  if (t.approvedAt) return h('p', { class: 'cr-now' }, '👍 الشغل اتعتمد ', h('small', { class: 'muted' }, '· ' + when(t.approvedAt)));
  if (t.done || t.assignee === me || !canJudge({ ...t, done: true }, member, me)) return null;
  return h('p', { class: 'cr-now' }, '👍 زرار «اعتمد» هيظهر لك هنا فوق أول ما ', own(t.assigneeName || t.assignee || ''), ' يبعت الشغل. بيرفعه من «📎 ارفع شغلك هنا» في الكارت ده عنده.');
}
export function crewStrip(t) {
  const turn = turnOf(t), team = teamOf(t), two = takesFiles(t) && !t.cancelled && String(t.by || '').includes('@') && t.by !== t.assignee, path = !!t.follow || two; if (!turn && !path && !team.length) return null;
  const at = turn?.what, done = !!t.approvedAt;
  const step = (k, label, name, ok) => h('li', { class: at === k ? 'on' : ok ? 'ok' : '', 'aria-current': at === k ? 'step' : null }, h('small', {}, ok && at !== k ? '✓ ' : '', label), own(name || ''));
  const real = String(t.by || '').includes('@') && t.by !== t.follow && t.by !== t.assignee;
  return h('div', { class: 'cr' }, path ? h('ol', { class: 'cr-l' }, step('do', 'المنفّذ', t.assigneeName || t.assignee, t.done), t.follow ? step('check', 'المتابع', t.followName || t.follow, !!t.followOkAt || done) : null, real ? step('final', 'الاعتماد النهائي', t.byName || t.by, done) : null, landStep(t)) : null,
    turn ? h('p', { class: 'cr-now', role: 'status' }, '👉 الدور على ', own(turn.name), ' ', WHAT[turn.what], turn.since ? h('small', { class: 'muted' }, ' · ' + ago(turn.since)) : null) : null,
    team.length ? h('div', { class: 'cr-team' }, h('small', { class: 'muted' }, 'شغالين معاه:'), team.map(p => h('span', { class: 'pill' + (p.done ? ' green' : ''), title: p.done ? 'خلّص الجزء بتاعه' : 'لسه شغال' }, p.done ? '✓ ' : '', own(p.name || p.email, 'span')))) : null);
}

// ───────── المنفّذ ─────────
const leadsIn = (m, b) => isLeader(m) || !!m?.brands?.[b]?.follower;
export const canExec = (t, member, me) => !!t.brandId && !execBlock(t, me) && leadsIn(member, t.brandId);
// people من الكارت الكامل (can.exec)، ولو مش معانا بنجيبها
export async function execFlow(store, t, { people = null, me, after } = {}) {
  try { people ||= (await store.call('taskFile', { action: 'get', id: t.id })).can.exec; } catch (e) { return uiError(e.message); }
  if (!people.length) return uiError('مفيش حد تاني له دور في القسم ده في البراند ينفع ينفّذها.');
  const swap = t.assignee !== me, today = dayKey(), was = t.assignee, due = h('input', { type: 'date', min: today }); due.value = t.due || '';
  const v = await uiForm(swap ? `هتتشال من عند ${t.assigneeName || 'المنفّذ الحالي'} وتبدأ عند اللي تختاره، وإنت لسه المتابع.` : t.by === me ? 'المهمة هتروح له بملفاتها، ولما يخلص يبعتها لك تعتمد.' : `المهمة هتروح له بملفاتها وإنت المتابع: يبعت الشغل لك الأول، ولما تعتمده يروح لـ ${t.byName || 'اللي نزّلها'}.`,
    { to: ['مين هينفّذها؟', h('select', {}, h('option', { value: '' }, 'اختار…'), [...people].sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(p => h('option', { value: p.email }, p.name)))], note: ['المطلوب منه (اختياري)', h('textarea', { rows: 3, maxlength: 500, dir: 'auto' })], ...(t.dueFixed ? {} : { due: ['الميعاد', due] }) },
    { title: swap ? 'تغيّر المنفّذ؟' : 'تضيف منفّذ للمهمة؟', ok: swap ? 'غيّره' : 'ضيفه', check: x => !x.to ? 'اختار الشخص.' : x.due && x.due < today ? 'الميعاد ده فات. اختار ميعاد جديد للي هينفّذها.' : null });
  if (!v) return;
  try {
    await store.call('teamTask', { action: 'exec', id: t.id, to: v.to, note: v.note, ...(v.due && v.due !== t.due ? { due: v.due } : {}) }); await after?.();
    if (was === me) undoToast('👥 المهمة راحت للمنفّذ', () => takeBack(store, t, after));
  } catch (e) { uiError(e.message); }
}
export const takeBack = async (store, t, after) => { await store.call('teamTask', { action: 'exec', id: t.id, off: true }); await after?.(); };
// على سطر المهمة عند صاحبها
export const execBtn = (store, t, after, me = t.assignee, cls = 'btn') => !taskCtx().user?.realEmail && canExec(t, taskCtx().member, me) ? h('button', { type: 'button', class: cls, title: 'حد من الفريق ينفّذها، وإنت تتابع وتعتمد قبل اللي نزّلها', onclick: async e => { const b = e.currentTarget; e.stopPropagation(); b.disabled = true; await execFlow(store, t, { me, after }); b.disabled = false; } }, '👥 ضيف منفّذ') : null;

// ───────── أكتر من شخص على المهمة ─────────
// نفس الشاشة بتضيف وبتشيل: اللي متعلّم عليه هو اللي معاها. people من الكارت (can.team)
export async function teamFlow(store, t, people, after) {
  const was = teamOf(t).map(p => p.email), names = Object.fromEntries([...teamOf(t), ...people].map(p => [p.email, p.name || p.email]));
  const l = [...people].sort((a, b) => was.includes(b.email) - was.includes(a.email) || !!b.near - !!a.near || a.name.localeCompare(b.name, 'ar'));
  const boxes = l.map(p => { const el = h('input', { type: 'checkbox' }); el.checked = was.includes(p.email); return { p, el }; }), note = h('textarea', { class: 'mdlg-in', rows: 2, maxlength: 500, dir: 'auto' });
  const picked = () => boxes.filter(b => b.el.checked).map(b => b.p.email), same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const v = await uiSheet(`كل واحد يرفع شغله على المهمة ويتكلم في الشات بتاعها، و${t.assigneeName || 'صاحبها'} هو اللي بيبعتها للاعتماد.`, { title: 'مين يشتغل على المهمة دي؟', ok: 'احفظ',
    field: h('div', { class: 'mdlg-form' }, h('div', { class: 'cr-pick' }, boxes.map(({ p, el }) => h('label', { class: 'check' }, el, ' ', own(p.name, 'span')))), h('label', {}, h('span', {}, 'المطلوب من اللي هتضيفهم (اختياري)'), note)),
    onOk: () => { const to = picked(); return same(to, was) ? { error: 'علّم على اللي تضيفه، أو شيل العلامة من اللي تشيله.' } : to.length > MAX_TEAM ? { error: `أقصى حاجة ${MAX_TEAM} أشخاص مع صاحب المهمة.` } : { value: { to, note: note.value.trim() } }; } });
  if (!v) return;
  const save = (to, note) => store.call('teamTask', { action: 'team', id: t.id, to, ...(note ? { note } : {}) }).then(() => after?.());
  try { await save(v.to, v.note); } catch (e) { return uiError(e.message); }
  const inn = v.to.filter(e => !was.includes(e)), out = was.filter(e => !v.to.includes(e)), say = x => x.map(e => names[e]).join('، ');
  undoToast([inn.length ? `👥 انضم للمهمة: ${say(inn)}` : '', out.length ? `اتشال منها: ${say(out)}` : ''].filter(Boolean).join(' · '), () => save(was));
}
// «خلصت الجزء بتاعي»، وبعدها نفس الزرار بيرجّعها
export function partBtn(store, t, me, after) {
  const p = teamOf(t).find(x => x.email === me); if (!p || t.done || t.cancelled) return null;
  const set = on => store.call('teamTask', { action: 'part', id: t.id, on }).then(() => after?.());
  return h('button', { type: 'button', class: p.done ? 'btn' : 'primary', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await set(!p.done); if (!p.done) undoToast('✅ خلصت الجزء بتاعك', () => set(false)); } catch (x) { uiError(x.message); } b.disabled = false; } }, p.done ? '↩️ لسه ماخلصتش' : '✅ خلصت الجزء بتاعي');
}

// ───────── شات المهمة ─────────
// محادثة حقيقية بكل خصائص الشات (modules/chat.js) جوه الكارت: منشن ورد وصور وملفات وصوت. بيفضل نفس العنصر لما الكارت يترسم تاني، وبيتبني من جديد لو الناس أو الحالة اتغيّرت
// work = { can, tick } «اتعمل» على بنود التعديل، وself.chat = رقم المحادثة بعد ما تفتح
export function talkBox(store, id, { ro = false, work = null, ready = null } = {}) {
  if (ro) return readTalk(store, id);
  const el = h('div', { class: 'cr-room' }, h('p', { class: 'muted small' }, '⏳ بيحمّل الشات…')); let key = '', busy = null;
  const mount = async t => {
    const r = await store.call('taskFile', { action: 'room', id }), k = JSON.stringify([r.chat, r.closed, r.members]); self.chat = r.chat; ready?.(); if (k === key) return;
    if (key && el.querySelector('.chat-pill textarea')?.value.trim() && !r.closed) return; // بيكتب دلوقتي: ماتضيعش كلامه
    const { render } = await import('../modules/chat.js'); key = k;
    el.replaceChildren(await render({ store, ...taskCtx(), embed: r.chat, room: { name: t.title || 'المهمة', closed: r.closed, members: r.members, work } }));
  };
  const load = t => (busy = (busy || Promise.resolve()).then(() => mount(t)).catch(e => { if (!key) el.replaceChildren(h('p', { class: 'small' }, '⚠️ الشات مافتحش: ' + e.message)); }));
  const self = { el, load, chat: '' }; return self;
}
// القراية بس («شوف بعينه»)
function readTalk(store, id) {
  const el = h('ul', { class: 'cr-feed', tabindex: 0, 'aria-label': 'كلام المهمة' }, h('li', { class: 'muted small cr-no' }, '⏳ بيحمّل…'));
  const load = async () => { try { const { list } = await store.call('taskFile', { action: 'talk', id }), me = String(taskCtx().user?.email || '').toLowerCase();
    el.replaceChildren(...(list.length ? list.map(m => h('li', { class: m.by === me ? 'me' : '' }, h('small', {}, own(m.name), h('span', { class: 'muted' }, ' · ' + when(m.at))), h('div', { class: 'no-dialect', dir: 'auto' }, m.text))) : [h('li', { class: 'muted small cr-no' }, 'لسه مفيش كلام على المهمة دي.')])); el.scrollTop = el.scrollHeight;
  } catch (e) { el.replaceChildren(h('li', { class: 'small cr-no' }, '⚠️ ' + e.message)); } };
  return { el, load };
}

// ───────── «مهام بتتابعها» في صفحتي ─────────
// اللي مستني اعتماده بيبان في «شغل مستني اعتمادك»، فهنا اللي لسه عند المنفّذ أو راح للاعتماد النهائي
export function followBox({ store, user, brands }) {
  const box = h('section', { class: 'card tf-wait cr-box', hidden: true }), me = String(user.email || '').toLowerCase(), ro = !!user.realEmail;
  const facts = t => [brands.find(b => b.id === t.brandId)?.name, t.due && !t.done ? `لحد ${t.due}` : '', t.talkN ? `💬 ${t.talkN}` : ''].filter(Boolean).map(x => ' · ' + x).join('');
  const draw = (all, load) => { const l = all.filter(t => t.follow === me && !(t.done && !t.followOkAt)); box.hidden = !l.length;
    box.replaceChildren(h('h3', {}, `👁️ مهام بتتابعها · ${l.length}`), h('ul', { class: 'tf-list' }, l.map(t => h('li', { class: 'tf-review' }, taskTitle(t, { after: load }), h('small', { class: 'muted' }, own(t.assigneeName || t.assignee), facts(t)), stageLine(t), filesGrid(t)))));
    drawTeam(all.filter(t => onTeam(t, me) && !t.approvedAt && !t.cancelled), load); };
  // «مهام معاك مع حد تاني»: يرفع ويقول خلصت من هنا
  const mine = h('section', { class: 'card tf-wait cr-box', hidden: true });
  const drawTeam = (l, load) => { mine.hidden = !l.length;
    mine.replaceChildren(h('h3', {}, `👥 مهام إنت شغال فيها مع حد · ${l.length}`), h('ul', { class: 'tf-list' }, l.map(t => h('li', { class: 'tf-review' }, taskTitle(t, { after: load }), h('small', { class: 'muted' }, 'صاحبها ', own(t.assigneeName || t.assignee), facts(t)),
      t.reworkNote && !t.done ? h('div', { class: 'small' }, '↩️ المطلوب يتعدّل: ', own(t.reworkNote, 'span')) : null,
      ro || t.done ? filesGrid(t) : uploadBox(store, t, { me, onChange: load }), ro ? null : t.done ? h('small', { class: 'muted' }, 'اتبعتت، ومستنية الاعتماد.') : h('div', { class: 'chips' }, partBtn(store, t, me, load)))))); };
  return { el: [mine, box], draw };
}
