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
// إيموجي سريعة + ستيكرات متحركة (Noto Animated Emoji من جوجل)
const EMOJIS = '😂 🤣 😍 🥰 😘 😊 😁 😅 😉 😎 🤩 🥳 😇 🙂 🙃 😏 🤔 🤭 🤫 😬 🙄 😴 🥱 😭 🥺 😢 😡 🤯 😱 😳 🤗 🫡 🤝 👍 👎 👏 🙏 💪 👌 ✌️ 🤞 👀 ❤️ 🧡 💛 💚 💙 💜 🖤 💯 🔥 ✨ ⭐ 🌟 🎉 🎊 🎁 🏆 🚀 💰 💸 📦 🚚 📞 ✅ ❌ ⚠️ ⏰ 📌 📊 🛍️ 🌹 🌙 ☕ 🕌 🤲 🌴 🐪'.split(' ');
const STICKERS = ['1f602', '1f923', '1f62d', '1f60d', '1f970', '1f618', '1f929', '1f973', '1f60e', '1f60a', '1f601', '1f605', '1f643', '1f60f', '1f914', '1f92d', '1f644', '1f97a', '1f631', '1f621', '1f92f', '1f971', '1f634', '1f480', '1f648', '1fae1', '1f917', '1f911', '1f4b8', '1f525', '2764_fe0f', '1f496', '1f44f', '1f44d', '1f64f', '1f4aa', '1f389', '1f38a', '1f381', '1f3c6', '1f680', '1f4af', '2728', '1f440', '1f4a5', '2615'];
const stickerUrl = c => `https://fonts.gstatic.com/s/e/notoemoji/latest/${c}/512.webp`;
const emojiOnly = t => t && t.length <= 12 && /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\s|\u200d|\ufe0f)+$/u.test(t);
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// النص مع إبراز المنشن (@اسم)
function msgBody(m, people) {
  const names = (m.mentions || []).map(e => people[e]).filter(Boolean);
  if (!names.length) return m.text;
  const re = new RegExp('(@(?:' + names.map(esc).join('|') + '))', 'g');
  return m.text.split(re).map((part, i) => i % 2 ? h('b', { class: 'mention' }, part) : part);
}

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
    const picked = new Map(); // اسم → إيميل (المنشن اللي اختارهم من القايمة)
    const errText = err => /internal|not-found|unavailable/i.test(err.code || err.message) ? 'السيرفر مش جاهز للشات لسه (بيتنشر). جرّب كمان شوية.' : err.message;
    const post = async (text, extra = {}) => {
      sendBtn.disabled = true; alertBox.textContent = '';
      try { await store.chatSend(id, text, e.name, extra); return true; }
      catch (err) { alertBox.textContent = '⚠️ ' + errText(err); return false; }
      finally { sendBtn.disabled = false; }
    };
    const send = async () => {
      const text = input.value.trim(); if (!text) return;
      const mentions = [...picked].filter(([n]) => text.includes('@' + n)).map(([, em]) => em);
      input.value = ''; panel.replaceChildren(); panel.hidden = true;
      if (!await post(text, mentions.length ? { mentions } : {})) input.value = text; else picked.clear();
      input.focus();
    };
    sendBtn.onclick = send;
    const alertBox = h('small', { class: 'muted' });
    // لوحة الإيموجي/الستيكرات/المنشن (تحت الرسايل)
    const panel = h('div', { class: 'chat-panel', hidden: true });
    const showPanel = (kind) => {
      if (!panel.hidden && panel.dataset.kind === kind) { panel.hidden = true; return; }
      panel.dataset.kind = kind; panel.hidden = false;
      if (kind === 'emoji') panel.replaceChildren(...EMOJIS.map(x => h('button', { class: 'emo', onclick: () => { insert(x); } }, x)));
      if (kind === 'sticker') panel.replaceChildren(...STICKERS.map(c => h('button', { class: 'stk', title: 'ابعت', onclick: async () => { panel.hidden = true; await post('', { sticker: c }); } },
        h('img', { src: stickerUrl(c), loading: 'lazy', alt: '' }))));
    };
    const insert = x => {
      const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
      input.value = input.value.slice(0, a) + x + input.value.slice(b);
      input.selectionStart = input.selectionEnd = a + x.length; input.focus();
    };
    // @: قايمة بالأسماء وانت بتكتب
    const mentionAt = () => {
      const pos = input.selectionStart ?? 0, before = input.value.slice(0, pos);
      const m = before.match(/(^|\s)@([^\s@]{0,20})$/);
      if (!m) { if (panel.dataset.kind === 'mention') panel.hidden = true; return; }
      const q = m[2].toLowerCase();
      const list = Object.entries(people).filter(([em, n]) => em !== s.email && (n + em).toLowerCase().includes(q)).slice(0, 8);
      if (!list.length) { panel.hidden = true; return; }
      panel.dataset.kind = 'mention'; panel.hidden = false;
      panel.replaceChildren(...list.map(([em, n]) => h('button', { class: 'men', onclick: () => {
        const start = pos - m[2].length - 1;
        input.value = input.value.slice(0, start) + '@' + n + ' ' + input.value.slice(pos);
        picked.set(n, em); panel.hidden = true;
        input.selectionStart = input.selectionEnd = start + n.length + 2; input.focus();
      } }, '@' + n)));
    };
    input.addEventListener('input', mentionAt);
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
        if (panel.dataset.kind === 'mention' && !panel.hidden) { ev.preventDefault(); panel.querySelector('button')?.click(); return; }
        ev.preventDefault(); send();
      }
    });
    const tools = h('span', { class: 'chat-tools' },
      h('button', { class: 'link', title: 'إيموجي', onclick: () => showPanel('emoji') }, '😊'),
      h('button', { class: 'link', title: 'ستيكرات', onclick: () => showPanel('sticker') }, '🎭'),
      h('button', { class: 'link', title: 'منشن', onclick: () => { insert(input.value && !/\s$/.test(input.value) ? ' @' : '@'); mentionAt(); } }, '@'));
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
      msgs, panel, h('div', { class: 'chat-input' }, tools, input, sendBtn), alertBox);
    offMsgs = store.watchMessages(id, list => {
      if (!msgs.isConnected) return offMsgs?.();
      const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
      let lastDay = '';
      msgs.replaceChildren(...(list.length ? list.flatMap(m => {
        const day = m.at ? new Date(m.at).toLocaleDateString('ar-EG', { dateStyle: 'medium' }) : '';
        const sep = day && day !== lastDay ? h('div', { class: 'chat-day' }, (lastDay = day)) : null;
        const mine = m.from === s.email;
        return [sep, h('div', { class: 'msg' + (mine ? ' mine' : '') + (m.sticker ? ' sticker' : '') },
          !mine && e.group !== 'رسايل خاصة' ? h('small', { class: 'msg-from' }, m.name || m.from) : null,
          m.sticker ? h('img', { class: 'msg-sticker', src: stickerUrl(m.sticker), alt: '🎭' })
            : h('div', { class: 'msg-text' + (emojiOnly(m.text) ? ' big' : '') + ((m.mentions || []).includes(s.email) ? ' me-mentioned' : '') }, msgBody(m, people)),
          h('small', { class: 'muted' }, when(m.at)))].filter(Boolean);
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
