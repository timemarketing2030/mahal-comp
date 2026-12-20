// الشات الداخلي: قنوات حسب الصلاحية (كل الفريق، فريق البراند، فريق القسم) + رسايل خاصة + جروبات المديرين.
// كل رسالة بتوصل push لكل اللي يقدر يشوفها (ماعدا اللي كاتم المحادثة). شوف src/core/chat.js وfunctions/src/chat.js.
import { h, card, empty } from '../core/ui.js';
import { chatState, onChat, isUnread } from '../core/chat.js';
import { isLeader } from '../core/permissions.js';

const when = iso => {
  if (!iso) return '';
  const d = new Date(iso), today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString('ar-EG', today ? { timeStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' });
};
const dmName = (id, email, people) => { const other = id.split('~').slice(1).find(e => e !== email) || ''; return people[other] || other.split('@')[0]; };
const currentId = () => decodeURIComponent(location.hash.split('/')[3] || '');

export async function render({ store, member, user }) {
  const people = {};
  store.chatPeople().then(list => { list.forEach(p => { people[p.email] = p.name; }); paintList(); }).catch(() => {});
  let active = currentId(), offMsgs = null;

  const side = h('div', { class: 'chat-side' });
  const pane = h('div', { class: 'chat-pane' });
  const wrap = h('div', { class: 'chat' + (active ? ' open' : '') }, side, pane);

  const entries = () => {
    const s = chatState();
    const ch = s.channels.map(c => ({ ...c, doc: s.chats[c.id] }));
    const mine = s.mine.map(c => c.kind === 'dm'
      ? { id: c.id, name: dmName(c.id, s.email, people), icon: '👤', group: 'رسايل خاصة', doc: c }
      : { id: c.id, name: c.name || 'جروب', icon: '👥', group: 'جروبات', doc: c });
    return [...ch, ...mine];
  };
  const find = id => entries().find(e => e.id === id) || (id.startsWith('dm~') ? { id, name: dmName(id, chatState().email, people), icon: '👤', group: 'رسايل خاصة' } : null);

  function paintList() {
    if (!side.isConnected && side.childNodes.length) return;
    const s = chatState(), list = entries();
    const groups = ['القنوات', 'الأقسام', 'جروبات', 'رسايل خاصة'];
    const sortKey = e => e.doc?.lastAt || '';
    side.replaceChildren(
      h('div', { class: 'chips chat-actions' },
        h('button', { onclick: () => newDm() }, '+ رسالة خاصة'),
        isLeader(member) ? h('button', { onclick: () => groupForm() }, '+ جروب') : null),
      ...groups.map(g => {
        const items = list.filter(e => e.group === g).sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
        if (!items.length) return null;
        return h('div', { class: 'chat-group' }, h('small', { class: 'muted' }, g), items.map(e => h('a', {
          class: 'chat-item' + (e.id === active ? ' on' : '') + (isUnread(e.id, e.doc, s) ? ' unread' : ''),
          onclick: () => openChat(e.id),
        }, h('span', { class: 'ic' }, e.icon), h('span', { class: 'chat-name' }, h('b', {}, e.name),
          e.doc?.lastText ? h('small', { class: 'muted' }, (e.doc.lastName && e.doc.kind !== 'dm' ? e.doc.lastName.split(' ')[0] + ': ' : '') + e.doc.lastText) : null),
        (s.prefs.muted || []).includes(e.id) ? h('small', {}, '🔕') : null)));
      }).filter(Boolean));
  }

  function openChat(id) {
    active = id; offMsgs?.(); offMsgs = null;
    history.replaceState(null, '', '#/all/chat/' + encodeURIComponent(id));
    wrap.classList.toggle('open', !!id);
    paintList();
    if (!id) return pane.replaceChildren(empty('اختار محادثة من القايمة.'));
    const e = find(id);
    if (!e) return pane.replaceChildren(empty('المحادثة دي مش متاحة ليك.'));
    const s = chatState();
    const muted = (s.prefs.muted || []).includes(id);
    const msgs = h('div', { class: 'chat-msgs' }, h('p', { class: 'muted small' }, 'بيحمّل…'));
    const input = h('textarea', { rows: 1, placeholder: 'اكتب رسالة… (Enter يبعت، Shift+Enter سطر جديد)', maxlength: 4000 });
    const sendBtn = h('button', { class: 'primary' }, 'ابعت');
    const send = async () => {
      const text = input.value.trim(); if (!text) return;
      sendBtn.disabled = true; input.value = '';
      try { await store.chatSend(id, text, e.name); } catch (err) { input.value = text; alertBox.textContent = '⚠️ ' + err.message; }
      sendBtn.disabled = false; input.focus();
    };
    sendBtn.onclick = send;
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); send(); } });
    const alertBox = h('small', { class: 'muted' });
    const mute = h('button', { class: 'link', onclick: async () => {
      const cur = chatState().prefs.muted || [];
      await store.setChatPrefs(s.email, { muted: muted ? cur.filter(x => x !== id) : [...cur, id] });
      openChat(id);
    } }, muted ? '🔔 شغّل الإشعارات' : '🔕 اكتم');
    const edit = e.group === 'جروبات' && (e.doc?.createdBy === s.email || member.isOwner || member.isAdmin)
      ? h('button', { class: 'link', onclick: () => groupForm(e) }, '✏️ الأعضاء') : null;
    pane.replaceChildren(
      h('div', { class: 'chat-head' }, h('button', { class: 'link chat-back', onclick: () => openChat('') }, '→'),
        h('b', {}, e.icon, ' ', e.name), e.doc?.members && e.group === 'جروبات' ? h('small', { class: 'muted' }, ` · ${e.doc.members.length} عضو`) : null,
        h('span', { class: 'chips', style: 'margin-inline-start:auto' }, edit, mute)),
      msgs, h('div', { class: 'chat-input' }, input, sendBtn), alertBox);
    offMsgs = store.watchMessages(id, list => {
      if (!msgs.isConnected) return offMsgs?.();
      const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
      let lastDay = '';
      msgs.replaceChildren(...(list.length ? list.flatMap(m => {
        const day = m.at ? new Date(m.at).toLocaleDateString('ar-EG', { dateStyle: 'medium' }) : '';
        const sep = day && day !== lastDay ? h('div', { class: 'chat-day' }, (lastDay = day)) : null;
        const mine = m.from === s.email;
        return [sep, h('div', { class: 'msg' + (mine ? ' mine' : '') },
          !mine && e.group !== 'رسايل خاصة' ? h('small', { class: 'msg-from' }, m.name || m.from) : null,
          h('div', { class: 'msg-text' }, m.text), h('small', { class: 'muted' }, when(m.at)))].filter(Boolean);
      }) : [empty('مفيش رسايل لسه. ابدأ انت.')]));
      if (atBottom || list.at(-1)?.from === s.email) msgs.scrollTop = msgs.scrollHeight;
      store.setChatPrefs(s.email, { reads: { [id]: true } }).catch(() => {});
    });
    setTimeout(() => { msgs.scrollTop = msgs.scrollHeight; if (matchMedia('(min-width: 800px)').matches) input.focus(); }, 50);
  }

  async function newDm() {
    const list = await store.chatPeople().catch(() => []);
    const me = chatState().email;
    const q = h('input', { placeholder: 'دوّر بالاسم…' });
    const ul = h('ul', { class: 'list' });
    const draw = () => ul.replaceChildren(...list.filter(p => p.email !== me && (p.name + p.email).toLowerCase().includes(q.value.toLowerCase()))
      .map(p => h('li', { style: 'cursor:pointer', onclick: () => openChat('dm~' + [me, p.email].sort().join('~')) }, h('span', {}, '👤 ', h('b', {}, p.name), h('br'), h('small', { class: 'muted' }, p.email)))));
    q.addEventListener('input', draw); draw();
    active = ''; wrap.classList.add('open'); paintList();
    pane.replaceChildren(card('رسالة خاصة لمين؟', h('button', { class: 'link chat-back', onclick: () => openChat('') }, '→ رجوع'), q, ul));
  }

  async function groupForm(e = null) {
    const list = await store.chatPeople().catch(() => []);
    const me = chatState().email;
    const have = new Set(e?.doc?.members || [me]);
    const name = h('input', { placeholder: 'اسم الجروب (زي: الشحن والتجهيز)', value: e?.name || '', maxlength: 60 });
    const boxes = list.filter(p => p.email !== me).map(p => ({ p, el: h('input', { type: 'checkbox', checked: have.has(p.email) }) }));
    const msg = h('small', {});
    const save = h('button', { class: 'primary', onclick: async () => {
      save.disabled = true;
      try {
        const r = await store.chatGroup({ id: e?.id, name: name.value, members: boxes.filter(b => b.el.checked).map(b => b.p.email) });
        openChat(r.id);
      } catch (err) { msg.textContent = ' ⚠️ ' + err.message; save.disabled = false; }
    } }, e ? 'احفظ' : 'اعمل الجروب');
    active = ''; wrap.classList.add('open'); paintList();
    pane.replaceChildren(card(e ? 'تعديل الجروب' : 'جروب جديد', h('button', { class: 'link chat-back', onclick: () => openChat(e?.id || '') }, '→ رجوع'),
      h('div', { class: 'form' }, name, h('div', { class: 'chat-pick' }, boxes.map(({ p, el }) => h('label', { class: 'check' }, el, ' ', p.name))), h('div', {}, save, msg))));
  }

  const off = onChat(() => { if (!wrap.isConnected) { off(); offMsgs?.(); return; } paintList(); });
  paintList();
  openChat(active);
  return wrap;
}
