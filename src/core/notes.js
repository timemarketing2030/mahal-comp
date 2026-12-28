// ملاحظة على شغل معيّن (منتج، قطعة محتوى، طلب…): مهمة عادية مربوطة بالشغل بـ ref، فبتوصل بنفس الإشعار
// وبتظهر في «صفحتي» وفي «مهمة مباشرة»، وصاحبها بيأكّد «استلمت». أي قسم يعرضها بسطر واحد:
//   workNotes({ store, member, brand, module: 'products', ref: { id, label }, suggest: [emails] })
import { h } from './ui.js';
import { uiError, uiPrompt } from './dialog.js';
import { isLeader } from './permissions.js';
import { dayKey } from './todo-model.js';
import { doneToast, reopenBtn } from './task-undo.js';
import { chatAboutTask, taskOther } from './chat.js';
import { markViewed } from './task-stage.js';

const fmt = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(iso)) : '';
export const noteState = t => t.done ? '✓ خلصت' : t.seenAt ? '✋ استلمها' : t.viewedAt ? '👁️ شافها' : '⏳ لسه ماشافهاش';

export function workNotes({ store, member, user, brand, module, ref, suggest = [] }) {
  const me = String(user?.email || member?.email || '').toLowerCase();
  const canWrite = isLeader(member) && !user?.realEmail;
  const sum = h('summary', {}, '📝 ملاحظات على الشغل ده');
  const list = h('ul', { class: 'wn-list' });
  const box = h('details', { class: 'small wn' }, sum, list);
  const load = async () => {
    let rows = [];
    try { rows = await store.call('teamTask', { action: 'ref', brandId: brand.id, module, id: ref.id }); } catch { rows = []; }
    sum.textContent = `📝 ملاحظات على الشغل ده${rows.length ? ` (${rows.length})` : ''}`;
    if (rows.some(t => !t.done && t.assignee === me)) { box.open = true; markViewed(store, user, rows); }
    list.replaceChildren(...rows.map(t => {
      const li = h('li', {}, h('b', {}, t.byName || t.by, ' ← ', t.assigneeName || t.assignee, ': '), t.title,
        t.details ? h('div', { style: { whiteSpace: 'pre-line' } }, t.details) : null,
        h('div', { class: 'muted' }, fmt(t.at), ' · ', noteState(t), t.note ? ' · 💬 ' + t.note : '',
          taskOther(t) && !user?.realEmail ? h('button', { type: 'button', class: 'link', title: 'كلّمه في الشات عن الملاحظة دي (بمنشن)', onclick: ev => chatAboutTask(t, ev) }, ' · 💬 كلّمه') : null));
      if (t.assignee === me && !t.done) li.append(h('div', { class: 'chips' },
        t.seenAt ? null : h('button', { class: 'btn', onclick: async e => { e.target.disabled = true; try { await store.call('teamTask', { action: 'seen', id: t.id }); load(); } catch (x) { uiError(x.message); e.target.disabled = false; } } }, '✋ استلمت'),
        h('button', { class: 'primary', onclick: async e => {
          const note = await uiPrompt('تحب ترد بكلمة؟ (اختياري)', '', { long: true, ok: '✓ خلصت' }); if (note === null) return;
          e.target.disabled = true; try { await store.call('teamTask', { action: 'done', id: t.id, note }); load(); doneToast(store, t, load); } catch (x) { uiError(x.message); e.target.disabled = false; }
        } }, '✓ خلصت')));
      if (t.assignee === me && t.done && !t.approved && !t.approvedAt && !t.cancelled && !user?.realEmail) li.append(h('div', { class: 'chips' }, reopenBtn(store, t, load)));
      return li;
    }));
  };
  load();
  if (canWrite) {
    const who = h('select', {}, h('option', { value: '' }, 'بيحمّل…'));
    const text = h('input', { placeholder: 'الملاحظة باختصار', maxlength: 140, style: 'flex:1;min-width:180px' });
    const more = h('textarea', { rows: 2, placeholder: 'تفاصيل (اختياري)', maxlength: 1500, style: 'width:100%' });
    const due = h('input', { type: 'date', min: dayKey(), 'aria-label': 'الميعاد' });
    const msg = h('span', { class: 'muted' });
    store.call('teamTask', { action: 'people' }).then(ms => {
      const want = suggest.map(e => String(e).toLowerCase());
      const ps = ms.filter(p => p.email !== me && !p.isOwner && p.brands?.[brand.id]?.modules?.[module])
        .sort((a, b) => (want.includes(b.email) - want.includes(a.email)) || (a.name || a.email).localeCompare(b.name || b.email, 'ar'));
      who.replaceChildren(...(ps.length ? ps.map(p => h('option', { value: p.email }, (p.name || p.email) + (want.includes(p.email) ? ' (صاحب المرحلة)' : ''))) : [h('option', { value: '' }, 'مفيش حد في القسم')]));
    }).catch(() => who.replaceChildren(h('option', { value: '' }, 'مش متاح')));
    const send = h('button', { class: 'primary', onclick: async () => {
      if (!who.value || !text.value.trim()) { msg.textContent = '⚠️ اختار الشخص واكتب الملاحظة'; return; }
      if (due.value && due.value < dayKey()) { msg.textContent = '⚠️ الميعاد في يوم فات'; return; }
      send.disabled = true; msg.textContent = 'بيبعت…';
      try {
        await store.call('teamTask', { action: 'create', notify: true, tasks: [{ assignee: who.value, title: text.value, details: more.value, brandId: brand.id, module, due: due.value || null, ref: { id: ref.id, label: ref.label } }] });
        text.value = more.value = due.value = ''; msg.textContent = '✓ وصلت'; load();
      } catch (e) { msg.textContent = '⚠️ ' + e.message; }
      send.disabled = false;
    } }, '📨 ابعت');
    box.append(h('div', { class: 'wn-form' }, h('div', { class: 'chips' }, who, text), more, h('div', { class: 'chips' }, h('label', { class: 'td-due' }, '📅 الميعاد', due), h('small', { class: 'muted' }, 'لو سبته فاضي بيتحدد لوحده.')), h('div', { class: 'chips' }, send, msg)));
  }
  return box;
}
