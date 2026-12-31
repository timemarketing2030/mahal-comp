// شات القطعة جوه كارتها: محادثة حقيقية (modules/chat.js) بين المعتمد والموظف. كلام المعتمد فيه بينزل تعديل، وبيتقفل مع الاعتماد. القواعد في shared/piece-chat.js
import { h } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';

// on = { edited(note, turn), undone(), failed() }
export function pieceChat(ctx, api, p, on = {}) {
  const box = h('section', { class: 'pc-chat' }), say = t => h('div', { class: 'cr-room' }, h('p', { class: 'muted small' }, t));
  const mount = async () => {
    const r = await api('room', { id: p.id }), who = r.edit?.names.length ? r.edit.names.slice(0, 2).join(' و') : r.edit?.label;
    const onEdit = async note => {
      try { await api('pieceEdit', { id: p.id, note }); } catch (e) { return uiError('الرسالة اتبعتت في الشات، بس التعديل مانزلش للموظف: ' + e.message); }
      const first = !r.edit.add; on.edited?.(note, { ...r.edit });
      r.edit.add = true; // القطعة بقت عنده: اللي بعده بيتزاد على نفس التعديل، والتراجع من أول رسالة
      undoToast(`✏️ التعديل نزل لـ${who}`, first ? () => api('editUndo', { id: p.id }).then(() => { r.edit.add = false; on.undone?.(); }) : null);
    };
    const { render } = await import('../chat.js');
    box.replaceChildren(h('b', { class: 'pc-t' }, '💬 شات القطعة'), h('div', { class: 'cr-room' }, await render({ store: ctx.store, member: ctx.member, user: ctx.user, brands: ctx.brands || [ctx.brand], embed: r.chat, room: { name: p.id, closed: r.closed, members: r.members, edit: r.edit ? { who, onEdit } : null } })));
    on.ready?.(r);
  };
  box.append(say('⏳ بيحمّل الشات…'));
  mount().catch(e => { box.replaceChildren(say('⚠️ الشات مافتحش: ' + e.message)); on.failed?.(e); });
  return box;
}
