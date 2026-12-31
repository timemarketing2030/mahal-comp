// أدوار المهمة على الشاشة: شريط «الدور على مين»، «ضيف منفّذ»، شات المهمة المصغّر، وكارت «مهام بتتابعها». القواعد في functions/src/task-crew.js
import { h } from './ui.js';
import { uiError, uiForm } from './dialog.js';
import { undoToast } from './undo.js';
import { dayKey } from './todo-model.js';
import { isLeader } from './permissions.js';
import { ago, stageLine, when } from './task-stage.js';
import { taskCtx, taskTitle } from './task-card.js';
import { filesGrid } from './task-files.js';
import { execBlock, turnOf } from '../shared/task-crew.js';

const own = (text, tag = 'b') => h(tag, { class: 'no-dialect', dir: 'auto' }, text);
const WHAT = { do: 'ينفّذ ويبعت الشغل', check: 'يراجع ويعتمد الأول', final: 'يعتمد نهائي' };
// اللي نزّلها ← المنفّذ ← المتابع ← الاعتماد، واللي عليه الدور منوّر. من غير متابع: سطر الدور بس
export function crewStrip(t) {
  const turn = turnOf(t); if (!turn && !t.follow) return null;
  const at = turn?.what, done = !!t.approvedAt;
  const step = (k, label, name, ok) => h('li', { class: at === k ? 'on' : ok ? 'ok' : '', 'aria-current': at === k ? 'step' : null }, h('small', {}, ok && at !== k ? '✓ ' : '', label), own(name || ''));
  const real = String(t.by || '').includes('@') && t.by !== t.follow && t.by !== t.assignee;
  return h('div', { class: 'cr' }, t.follow ? h('ol', { class: 'cr-l' }, step('do', 'المنفّذ', t.assigneeName || t.assignee, t.done), step('check', 'المتابع', t.followName || t.follow, !!t.followOkAt || done), real ? step('final', 'الاعتماد النهائي', t.byName || t.by, done) : null) : null,
    turn ? h('p', { class: 'cr-now', role: 'status' }, '👉 الدور على ', own(turn.name), ' ', WHAT[turn.what], turn.since ? h('small', { class: 'muted' }, ' · ' + ago(turn.since)) : null) : null);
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

// ───────── الشات المصغّر ─────────
// بيتحدّث لوحده والكارت مفتوح والشاشة ظاهرة. بيفضل نفس العنصر لما الكارت يترسم تاني عشان اللي بيتكتب مايضيعش
export function talkBox(store, id, { me, ro = false } = {}) {
  let list = null, closed = null, busy = false, timer = 0;
  const feed = h('ul', { class: 'cr-feed', 'aria-live': 'polite', tabindex: 0, 'aria-label': 'كلام المهمة' }), msg = h('small', { class: 'cr-err', role: 'status' });
  const input = h('textarea', { rows: 1, maxlength: 1000, dir: 'auto', placeholder: 'اكتب للي شغالين عليها', 'aria-label': 'رسالة في المهمة' }), send = h('button', { type: 'submit', class: 'primary' }, 'ابعت');
  const form = h('form', { class: 'cr-form', onsubmit: e => { e.preventDefault(); say(); } }, input, send), shut = h('p', { class: 'muted small' });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); say(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight + 2, 140) + 'px'; });
  const draw = () => {
    const low = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
    feed.replaceChildren(...(!list ? [h('li', { class: 'muted small cr-no' }, '⏳ بيحمّل…')] : list.length ? list.map(m => h('li', { class: m.by === me ? 'me' : '' }, h('small', {}, m.by === me ? 'إنت' : own(m.name), h('span', { class: 'muted' }, ' · ' + when(m.at))), h('div', { class: 'no-dialect', dir: 'auto' }, m.text)))
      : [h('li', { class: 'muted small cr-no' }, closed ? 'ماكانش فيه كلام على المهمة دي.' : 'لسه مفيش كلام. اللي هيتكتب هنا بيفضل مع المهمة.')]));
    form.hidden = ro || !!closed || !list; shut.hidden = !closed; shut.textContent = closed ? '🔒 ' + closed : '';
    if (low) feed.scrollTop = feed.scrollHeight;
  };
  const take = r => { const n = list?.length, last = list?.at(-1)?.id; list = r.list; if (n === list.length && last === list.at(-1)?.id && closed === r.closed) return; closed = r.closed; draw(); };
  const load = async () => { try { take(await store.call('taskFile', { action: 'talk', id })); } catch (e) { if (!list) feed.replaceChildren(h('li', { class: 'small cr-no' }, '⚠️ ' + e.message)); } };
  async function say() {
    const text = input.value.trim(); if (!text || busy) return;
    busy = send.disabled = true; msg.textContent = '';
    try { const r = await store.call('taskFile', { action: 'say', id, text }); input.value = ''; input.style.height = 'auto'; take(r); feed.scrollTop = feed.scrollHeight; } catch (e) { msg.textContent = '⚠️ ' + e.message; }
    busy = send.disabled = false; input.focus();
  }
  draw();
  const el = h('div', { class: 'cr-talk' }, feed, form, shut, msg);
  const tick = async () => { if (!el.isConnected) return; if (!document.hidden && !busy) await load(); timer = setTimeout(tick, closed ? 60000 : 8000); };
  return { el, start: () => { clearTimeout(timer); tick(); }, reload: load };
}

// ───────── «مهام بتتابعها» في صفحتي ─────────
// اللي مستني اعتماده بيبان في «شغل مستني اعتمادك»، فهنا اللي لسه عند المنفّذ أو راح للاعتماد النهائي
export function followBox({ store, user, brands }) {
  const box = h('section', { class: 'card tf-wait cr-box', hidden: true }), me = String(user.email || '').toLowerCase();
  const draw = (all, load) => { const l = all.filter(t => t.follow === me && !(t.done && !t.followOkAt)); box.hidden = !l.length;
    box.replaceChildren(h('h3', {}, `👁️ مهام بتتابعها · ${l.length}`), h('ul', { class: 'tf-list' }, l.map(t => h('li', { class: 'tf-review' }, taskTitle(t, { after: load }), h('small', { class: 'muted' }, own(t.assigneeName || t.assignee), [brands.find(b => b.id === t.brandId)?.name, t.due && !t.done ? `لحد ${t.due}` : '', t.talkN ? `💬 ${t.talkN}` : ''].filter(Boolean).map(x => ' · ' + x).join('')), stageLine(t), filesGrid(t))))); };
  return { el: box, draw };
}
