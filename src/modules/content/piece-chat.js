// شات القطعة جوه كارتها: محادثة حقيقية (modules/chat.js) بين المعتمد والموظف. كلام المعتمد فيه بينزل تعديل، وبيتقفل مع الاعتماد. القواعد في shared/piece-chat.js
import { h } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { PLAN_ASK } from '../../shared/piece-chat.js';

// on = { edited(note, turn), undone(), failed() }
export function pieceChat(ctx, api, p, on = {}) {
  const box = h('section', { class: 'pc-chat' }), say = t => h('div', { class: 'cr-room' }, h('p', { class: 'muted small' }, t));
  const mount = async () => {
    const [{ onChat, putEdits }, { editsFold }, { askChanges, canPin, fileThumb, workPic }] = await Promise.all([import('../../core/chat.js'), import('../../core/talk-bar.js'), import('../../core/work-chat.js')]);
    const r = await api('room', { id: p.id }), who = r.edit?.names.length ? r.edit.names.slice(0, 2).join(' و') : r.edit?.label;
    // msg = الرسالة اللي اتكتبت في الشات: هي نفسها بتتحول لبنود يتعلّم عليها «اتعمل»
    const onEdit = async (note, msg = '', pins = []) => {
      try { await api('pieceEdit', { id: p.id, note, ...(msg ? { msg } : {}), ...(pins.length ? { pins } : {}) }); } catch (e) { return uiError(msg ? 'الرسالة اتبعتت في الشات، بس التعديل مانزلش للموظف: ' + e.message : e.message); }
      const first = !r.edit.add; on.edited?.(note, { ...r.edit });
      r.edit.add = true; // القطعة بقت عنده: اللي بعده بيتزاد على نفس التعديل، والتراجع من أول رسالة
      undoToast(`✏️ التعديل نزل لـ${who}`, first ? () => api('editUndo', { id: p.id }).then(() => { r.edit.add = false; on.undone?.(); }) : null);
    };
    const files = r.piece?.files || [], pin = r.edit && canPin(files) ? async () => { const v = await askChanges(files, { ok: 'ابعت التعديل' }); if (v) await onEdit(v.note, '', v.pins); } : null;
    const work = { can: () => !!r.can?.tick, tick: async (item, on) => putEdits(r.chat, (await api('editTick', { id: p.id, item, on })).edits) }, fold = editsFold(r.chat, work, { open: work.can() });
    const off = onChat(() => { if (box.isConnected) fold.paint(); else if (seen) off(); }); let seen = false; setTimeout(() => { seen = true; }, 5000);
    // الزرار الكبير: المعتمد يعلّم على صورة الشغل نفسها. ولسه مفيش شغل = سطر يقول ليه مش ظاهر
    const shot = pin ? h('button', { type: 'button', class: 'pc-pin', onclick: pin }, h('span', { class: 'pc-pin-t' }, fileThumb(workPic(files))), h('span', {}, h('b', {}, '📍 علّم على الصورة'), h('small', {}, 'دوس على المكان اللي عايزه يتعدّل واكتب عنده')))
      : r.edit && !files.length && !PLAN_ASK.includes(r.piece?.stage) ? h('p', { class: 'muted small pc-nopin' }, '📍 أول ما صورة الشغل تترفع هتقدر تعلّم عليها من هنا.') : '';
    const { render } = await import('../chat.js');
    box.replaceChildren(h('b', { class: 'pc-t' }, '💬 شات القطعة'), shot, fold.el, h('div', { class: 'cr-room' }, await render({ store: ctx.store, member: ctx.member, user: ctx.user, brands: ctx.brands || [ctx.brand], embed: r.chat, room: { name: p.id, closed: r.closed, members: r.members, work, edit: r.edit ? { who, onEdit, pin } : null } })));
    fold.paint(); on.ready?.(r);
  };
  box.append(say('⏳ بيحمّل الشات…'));
  mount().catch(e => { box.replaceChildren(say('⚠️ الشات مافتحش: ' + e.message)); on.failed?.(e); });
  return box;
}
