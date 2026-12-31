// شريط الشغل فوق شات المهمة وشات القطعة: صورة الشغل الحالية، المرحلة، الميعاد، الدور على مين، وزرار الكارت.
// والمعتمد بيعتمد ويطلب التعديل من هنا، والبنود المطلوبة بيبان منها خلص كام. الشات بيناديه لما رسالة شغل أو قفل يحصل.
import { h } from './ui.js';
import { uiConfirm, uiError } from './dialog.js';
import { undoToast } from './undo.js';
import { dayKey, dayText } from './todo-model.js';
import { ago, canJudge, judgeBtns, stagePill } from './task-stage.js';
import { openTask } from './task-card.js';
import { loadLight } from './light-media.js';
import { editsOn, putEdits } from './chat.js';
import { askChanges, editList, editsHead, fileThumb, showFiles, workPic } from './work-chat.js';
import { doesTask, turnOf } from '../shared/task-crew.js';
import { pieceHref } from '../shared/piece-chat.js';

const own = (text, tag = 'b') => h(tag, { class: 'no-dialect', dir: 'auto' }, text);
const DO = { do: 'ينفّذ', check: 'يراجع', final: 'يعتمد' };
const btn = (label, run, cls = 'btn') => h('button', { type: 'button', class: cls, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await run(); } catch (x) { uiError(x.message); } b.disabled = false; } }, label);
const dueEl = (d, done) => d ? h('small', { class: !done && d < dayKey() ? 'tb-late' : 'muted' }, '📅 ', dayText(d), !done && d < dayKey() ? ' · متأخرة' : '') : null;

// بنود التعديل بعنوانها. مفتوحة لوحدها للي هيعلّم عليها. بتتقفل وتتفتح بضغطة وبتفضل زي ما سابها
export function editsFold(chat, work, { open = false } = {}) {
  const head = h('summary'), body = h('div'), el = h('details', { class: 'tb-edits', hidden: true }); el.append(head, body); let set = false, key = '';
  const paint = () => { const l = editsOn(chat) || [], k = JSON.stringify([l, work.can()]); if (k === key) return; key = k; el.hidden = !l.length; if (!l.length) return; if (!set && open) { set = true; el.open = true; } head.textContent = editsHead(l); body.replaceChildren(editList(l, { work, who: false })); };
  return { el, paint };
}

// e = المحادثة من الشات. بيرجّع { el, work, sync(آخر الرسايل) }
export function talkBar({ store, member, user }, e) {
  const ro = !!user?.realEmail, me = ro ? '' : String(user?.email || '').toLowerCase(), piece = e.piece || '', brandId = e.brandId || '';
  const open = piece ? h('a', { class: 'pill tb-open', href: pieceHref(brandId, piece) }, '🎬 افتح الكارت') : h('button', { type: 'button', class: 'pill tb-open', onclick: () => openTask({ id: e.task, title: e.name }, { after: () => load() }) }, '📋 افتح المهمة');
  const thumb = h('span', { class: 'tb-pic', hidden: true }), info = h('div', { class: 'tb-in' }), gate = h('div', { class: 'tb-gate', hidden: true });
  let t = null, r = null, turn = 0;
  const work = { can: () => piece ? !!r?.can.tick : !!me && !!t && doesTask(t, me) && !t.done && !t.cancelled,
    tick: async (item, on) => putEdits(e.id, (piece ? await studio('editTick', { id: piece, item, on }) : await store.call('teamTask', { action: 'editTick', id: e.task, item, on })).edits) };
  const fold = editsFold(e.id, work), el = h('div', { class: 'talk-bar' }, h('div', { class: 'tb-row' }, thumb, info, open), gate, fold.el);
  const studio = async (action, payload) => (await store.call('studio', { brandId, action, payload })).data;
  const pic = files => { const f = workPic(files); thumb.hidden = !f; if (f) thumb.replaceChildren(h('button', { type: 'button', title: 'شوف الشغل', 'aria-label': 'شوف الشغل', onclick: () => showFiles(files, f.id) }, fileThumb(f), files.length > 1 ? h('i', {}, files.length) : null)); };
  const acts = l => { gate.hidden = !l.length; gate.replaceChildren(...l); };

  const drawTask = () => {
    const w = turnOf(t), judge = !ro && canJudge(t, member, me), more = !ro && !t.done && !t.cancelled && t.reworks && !doesTask(t, me) && (t.by === me || canJudge({ ...t, done: true }, member, me));
    pic(t.files || []); info.replaceChildren(...[h('span', { class: 'tb-st' }, stagePill(t)), h('span', { class: 'tb-by' }, w ? h('small', {}, '👉 الدور على ', own(w.name), ' ', DO[w.what] || '', w.since ? h('span', { class: 'muted' }, ' · ' + ago(w.since)) : null) : null, dueEl(t.due, t.done))].filter(Boolean));
    acts(judge ? judgeBtns(store, t, load, true, judge) : more ? [btn('✏️ زوّد تعديل', async () => { const v = await askChanges(t.files || [], { title: 'تزوّد تعديل؟', ok: 'ابعته' }); if (!v) return; await store.call('teamTask', { action: 'editAdd', id: t.id, ...v }); undoToast(`✏️ التعديل نزل لـ${t.assigneeName || 'صاحب المهمة'}`); await load(); })] : []);
  };
  const drawPiece = () => {
    const p = r.piece, who = r.edit?.names.length ? r.edit.names.slice(0, 2).join(' و') : r.edit?.label;
    pic(p.files); info.replaceChildren(h('span', { class: 'tb-st' }, h('span', { class: 'pill blue' }, '🎬 ', p.label)), h('span', { class: 'tb-by' }, !r.closed && p.names.length ? h('small', {}, '👉 الدور على ', own(p.names.slice(0, 2).join(' و'))) : null, dueEl(p.due, !!r.closed)));
    const ask = async () => { const first = !r.edit.add, v = await askChanges(p.files, first ? {} : { title: 'تزوّد تعديل؟', ok: 'ابعته' }); if (!v) return;
      await studio('pieceEdit', { id: p.id, ...v }); undoToast(`✏️ التعديل نزل لـ${who}`, first ? () => studio('editUndo', { id: p.id }).then(load) : null); await load(); };
    acts(r.closed || ro ? [] : [r.can.ok ? btn('👍 اعتمد', async () => { if (!await uiConfirm('هتتنقل للمرحلة اللي بعدها وتوصل للي عليه الدور.', { title: `تعتمد «${p.title || p.id}»؟`, ok: 'اعتمد' })) return; await studio('advance', { id: p.id, fields: {} }); undoToast('👍 اتعتمدت'); await load(); }, 'primary') : null,
      r.edit ? btn(r.edit.add ? '✏️ زوّد تعديل' : '↩️ محتاج تعديل', ask) : null].filter(Boolean));
  };
  async function load() {
    const n = ++turn;
    try {
      if (piece) { if (ro) return; if (brandId) loadLight(store, brandId).then(() => { if (r && n === turn) pic(r.piece.files); }); const x = await studio('room', { id: piece }); if (n !== turn) return; r = x; if (!r?.piece) return; drawPiece(); }
      else { const x = await store.call('taskFile', { action: 'get', id: e.task }); if (n !== turn) return; t = { ...x, id: e.task }; drawTask(); }
      fold.paint(); el.dispatchEvent(new Event('ready'));
    } catch (x) { console.warn('talk bar', x.message); } // الزرار اللي بيفتح الكارت بيفضل شغال
  }
  // رسالة شغل جديدة أو قفل أو فتح = الحالة اتغيرت
  let key = null;
  const sync = (doc, msgs, first = false) => { fold.paint(); if (key === null && !first) return; const k = [doc?.closed || '', doc?.rounds || 0, [...msgs].reverse().find(m => m.work)?.id || ''].join('|'); if (k !== key) { key = k; load(); } };
  return { el, work, sync };
}
