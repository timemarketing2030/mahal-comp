// الشات الداخلي: الأخبار (قراية بس) + فريق كل براند وأقسامه + رسايل خاصة + جروبات المديرين.
// #/<براند>/chat = شات البراند ده بس، و#/all/chat = المجمّع. اللي عنده براند واحد بيشوف كل محادثاته من المكانين.
// كل رسالة بتوصل push لكل اللي يقدر يشوفها (ماعدا اللي كاتم المحادثة). شوف src/core/chat.js وfunctions/src/chat.js.
import { openTask } from '../core/task-card.js';
import { h, card, empty, face } from '../core/ui.js';
import { uiAlert, uiConfirm, uiPrompt, uiSheet, uiForm } from '../core/dialog.js';
import { chatState, onChat, editsOn, isUnread, isMentioned, chatAboutTask, chatBrand, chatHash, canPost, unreadChats } from '../core/chat.js';
import { joinCall, startCall, callNow, onCallChange, isCallMsg, callCard, callRoom, callName, isMeet, meetDate } from '../core/call.js';
import { isLeader, canNudge, isFollower, roleIn } from '../core/permissions.js';
import { studioNative } from '../core/remote.js';
import { approved } from '../core/task-land.js';
import { canUnapprove, doneToast, reopenBtn, unapproveBtn } from '../core/task-undo.js';
import { undoToast } from '../core/undo.js';
import { orderify, setOrderCtx } from './chat-order.js';
import { newTodo, todoCard } from './chat-todo.js';
import { viewFiles } from '../core/file-view.js';
import { talkBar } from '../core/talk-bar.js';
import { seenPlace } from '../core/seen.js';
import { askChanges, workEl } from '../core/work-chat.js';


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
// إيموجي بس = بيتكبّر. الأرقام و# و* «مكوّنات إيموجي» في يونيكود، فرقم طلب زي #308454241 كان بيتكبّر؛ بنقبلهم بس جوه إيموجي الأرقام (1️⃣)
const emojiOnly = t => t && t.length <= 12 && !/[#*0-9]/.test(t.replace(/[#*0-9]\ufe0f?\u20e3/g, '')) && /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\s|\u200d|\ufe0f)+$/u.test(t);
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '✅'];
// صورة الشخص: أول حرف من اسمه على لون ثابت ليه
const COLORS = ['#b45309', '#0f766e', '#7c3aed', '#be123c', '#1d4ed8', '#4d7c0f', '#c2410c', '#0e7490', '#a21caf', '#475569'];
const colorOf = k => { let n = 0; for (const c of String(k)) n = (n * 31 + c.codePointAt(0)) >>> 0; return COLORS[n % COLORS.length]; };
const photos = {}; // صورة كل واحد من «حسابي» (chatPeople)
const avatar = (name, key, icon) => !icon && photos[key] ? face(name, photos[key], { background: colorOf(key || name) }) : h('span', { class: 'av', style: icon ? null : { background: colorOf(key || name) } }, icon || ([...String(name || '?').trim()][0] || '?'));
// اللينكات تبقى قابلة للضغط
const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/g;
const linkify = t => String(t).split(URL_RE).flatMap((p, i) => i % 2 ? [h('a', { href: p, target: '_blank', rel: 'noopener' }, p)] : orderify(p));
// النص مع إبراز المنشن (@اسم) واللينكات
function msgBody(m, people) {
  const names = (m.mentions || []).map(e => people[e]).filter(Boolean);
  if (!names.length) return linkify(m.text);
  const re = new RegExp('(@(?:' + names.map(esc).join('|') + '))', 'g');
  return m.text.split(re).map((part, i) => i % 2 ? h('b', { class: 'mention' }, part) : linkify(part));
}
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' ميجا' : Math.max(1, Math.round(n / 1024)) + ' ك.ب';
const fileIcon = t => /pdf/.test(t) ? '📕' : /sheet|excel|csv/.test(t) ? '📊' : /word|document/.test(t) ? '📝' : /video/.test(t) ? '🎬' : /audio/.test(t) ? '🎵' : /zip|rar|7z/.test(t) ? '🗜️' : '📎';
const chatCloser = {}; let actId = null; // actId = الرسالة اللي أزرارها مفتوحة (عشان تفضل مفتوحة لو الرسايل اترسمت تاني) // الـ listener بتاع «اقفل لما تضغط بره» (واحد بس في المرة)
const shortTime = iso => iso ? new Date(iso).toLocaleTimeString('ar-EG', { timeStyle: 'short' }) : '';
const listTime = iso => {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return shortTime(iso);
  if ((now - d) < 6 * 86400000) return d.toLocaleDateString('ar-EG', { weekday: 'short' });
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
};

const currentId = () => decodeURIComponent(location.hash.split('/')[3] || '');
// قايمة صغيرة جنب الضغطة (كليك يمين أو ضغطة مطوّلة على محادثة): rows = [[أيقونة، كلمة، دالة، خطر؟]]
let popEl = null;
// القوايم والمعاينة بتطلع جوه كارت المهمة لو الشات مفتوح فيه (الحوار بيغطّي اللي وراه)
const layer = () => [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
const popClose = () => { popEl?.remove(); popEl = null; document.removeEventListener('pointerdown', popOut, true); };
const popOut = e => { if (!e.target.closest?.('.chat-pop')) popClose(); };
function popMenu(x, y, rows, title) {
  popClose();
  popEl = h('div', { class: 'msg-menu chat-pop', role: 'menu' }, title ? h('small', { class: 'cw-t' }, title) : null,
    rows.filter(Boolean).map(([icon, label, run, danger]) => h('button', { class: 'mm-row' + (danger ? ' danger' : ''), role: 'menuitem', onclick: () => { popClose(); run(); } }, h('span', {}, icon), label)));
  layer().append(popEl);
  const r = popEl.getBoundingClientRect();
  popEl.style.left = Math.max(6, Math.min(x - (x > innerWidth / 2 ? r.width : 0), innerWidth - r.width - 6)) + 'px';
  popEl.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', popOut, true), 0);
}
// ضغطة مطوّلة (لمس) أو كليك يمين على عنصر = fn(x, y)، والضغطة العادية اللي بعدها ماتتحسبش
function onHold(el, fn) {
  let t = null, x = 0, y = 0, held = false;
  el.addEventListener('touchstart', e => { const p = e.touches[0]; x = p.clientX; y = p.clientY; held = false; t = setTimeout(() => { held = true; navigator.vibrate?.(15); fn(x, y); }, 450); }, { passive: true });
  el.addEventListener('touchmove', e => { const p = e.touches[0]; if (Math.abs(p.clientX - x) + Math.abs(p.clientY - y) > 10) clearTimeout(t); }, { passive: true });
  el.addEventListener('touchend', () => clearTimeout(t));
  el.addEventListener('click', e => { if (held) { e.preventDefault(); e.stopImmediatePropagation(); held = false; } }, true);
  el.addEventListener('contextmenu', e => { e.preventDefault(); if (matchMedia('(hover: hover)').matches) fn(e.clientX, e.clientY); });
}

// embed = رقم محادثة: المحادثة دي بس بكل خصائصها جوه مكان تاني (شات المكالمة)، من غير قايمة المحادثات ومن غير ما تغيّر عنوان الصفحة
export async function render({ store, member, user, brand = null, brands = [], embed = '', room = null }) { // room = { name, closed, members } غرفة مهمة جوه الكارت بتاعها
  const here0 = brand?.id || 'all', only = !embed && brand && brands.length > 1 ? brand.id : null; // only = شات البراند ده لوحده
  const people = {};
  setOrderCtx({ store, member, brands });
  // مين فاتح (زي واتساب): chatPeople بيرجّع مع كل واحد آخر ظهور ومتصل ولا لأ، وبيتحدث كل دقيقة والشاشة ظاهرة
  const pres = {}; let onPres = null;
  const loadPeople = () => store.chatPeople().then(list => { list.forEach(p => { people[p.email] = p.name; photos[p.email] = p.photo || null; pres[p.email] = { seen: p.seen || null, on: !!p.on }; }); paintList(); onPres?.(); }).catch(() => {});
  loadPeople();
  const presTimer = setInterval(() => { if (!wrap.isConnected) return clearInterval(presTimer); if (document.visibilityState === 'visible') loadPeople(); }, 60e3);
  const isOn = em => !!em && em !== chatState().email && !!pres[em]?.on;
  const lastSeenText = em => {
    const p = pres[em]; if (!p) return '';
    if (p.on) return '🟢 متصل دلوقتي';
    if (!p.seen) return '';
    const d = new Date(p.seen), now = new Date(), yest = new Date(now - 864e5);
    const day = d.toDateString() === now.toDateString() ? 'النهارده' : d.toDateString() === yest.toDateString() ? 'امبارح' : listTime(p.seen);
    return 'آخر ظهور ' + day + ' ' + shortTime(p.seen);
  };
  // صورة الشخص وعليها نقطة خضرا لو فاتح دلوقتي
  const pav = (name, em) => { const a = avatar(name, em); if (isOn(em)) a.classList.add('on'); return a; };
  let active = embed || currentId(), offMsgs = null, onDoc = null, offCall = null, offTyping = null, stopTyping = null;

  const side = h('div', { class: 'chat-side' });
  const listBox = h('div', { class: 'chat-list' });
  const q = h('input', { class: 'chat-search', type: 'search', placeholder: '🔍 دوّر على محادثة…', oninput: () => paintList() });
  const pane = h('div', { class: 'chat-pane' });
  const wrap = h('div', { class: 'chat' + (active ? ' open' : '') + (embed ? ' chat-embed' : ''), 'data-chat': embed || null }, side, pane);

  const allEntries = () => {
    const s = chatState();
    const ch = s.channels.map(c => ({ ...c, doc: s.chats[c.id] }));
    const mine = s.mine.map(c => c.kind === 'dm'
      ? { id: c.id, name: dmName(c.id, s.email, people), dm: c.id.split('~').slice(1).find(x => x !== s.email), group: 'رسايل خاصة', doc: c }
      : c.task ? { id: c.id, name: c.name || 'مهمة', icon: '📋', group: 'المهام', task: c.task, brandId: chatBrand(c.id, c), doc: c }
      : c.piece ? { id: c.id, name: c.name || 'قطعة', icon: '🎬', group: 'المهام', task: c.piece, piece: c.piece, brandId: chatBrand(c.id, c), doc: c } // شات قطعة استوديو (كارتها)
      : isMeet(c) ? { id: c.id, name: c.name.slice(2).trim() || 'اجتماع', icon: '📞', group: 'جروبات', meet: true, brandId: chatBrand(c.id, c), doc: c }
      : { id: c.id, name: c.name || 'جروب', icon: '👥', group: 'جروبات', brandId: chatBrand(c.id, c), doc: c });
    return [...ch, ...mine];
  };
  const entries = () => allEntries().filter(e => !only || e.brandId === only);
  const find = id => allEntries().find(e => e.id === id) || (id.startsWith('dm~') ? { id, name: dmName(id, chatState().email, people), dm: id.split('~').slice(1).find(x => x !== chatState().email), group: 'رسايل خاصة' } : room && id === embed ? { id, name: room.name, icon: '📋', group: 'المهام', task: true, doc: { members: room.members, closed: room.closed } } : null); // الغرفة لسه معمولة وماوصلتش من Firestore

  const openRest = new Set(); // براندات فاتح فيها «باقي الأقسام»
  // المجمّع: كل براند كتلة بتتطوي بالضغط على اسمه (بيتحفظ على الجهاز)
  const FOLD = 'mahal_chat_fold', folded = new Set((() => { try { return JSON.parse(localStorage.getItem(FOLD) || '[]'); } catch { return []; } })());
  const toggleFold = b => { folded.has(b) ? folded.delete(b) : folded.add(b); try { localStorage.setItem(FOLD, JSON.stringify([...folded])); } catch { } paintList(); };
  const brandName = b => brands.find(x => x.id === b)?.name || chatState().channels.find(c => c.brandId === b && c.brandName)?.brandName || b;
  // زي واتساب: فلاتر فوق القايمة، ومحادثات متثبتة، و«علّمها مش مقروءة»، والرسايل المميزة ⭐
  let lf = 'all', pendingJump = '';
  const prefs = () => chatState().prefs || {};
  const savePrefs = patch => store.setChatPrefs(chatState().email, patch).catch(() => {});
  const FILTERS = [['all', 'الكل'], ['unread', 'غير مقروءة'], ['dm', 'الخاص'], ['groups', 'الجروبات'], ['tasks', '📋 المهام'], ['meet', '📞 اجتماعات'], ['star', '⭐ المميزة']].filter(([k]) => !only || !['dm'].includes(k));
  const chipsRow = h('div', { class: 'chat-filters' });
  const togglePin = id => { const l = prefs().pinned || []; if (!l.includes(id) && l.length >= 5) return uiAlert('أقصى حاجة 5 محادثات متثبتة. شيل واحدة الأول.'); savePrefs({ pinned: l.includes(id) ? l.filter(x => x !== id) : [id, ...l] }); };
  const markUnread = (id, on) => { const l = prefs().unread || []; savePrefs({ unread: on ? [...new Set([id, ...l])] : l.filter(x => x !== id) }); };
  // 📦 أرشفة (زي واتساب): المحادثة تختفي من القايمة وتفضل تحت «الأرشيف»، والرجوع من هناك أو من «تراجع»
  const archived = () => prefs().archived || [];
  const toggleArchive = id => { const l = archived(), on = !l.includes(id); savePrefs({ archived: on ? [id, ...l] : l.filter(x => x !== id) });
    if (on) undoToast('📦 اتأرشفت. تلاقيها تحت «الأرشيف» فوق القايمة.', () => savePrefs({ archived: archived().filter(x => x !== id) })); };
  const toggleMute = id => { const l = prefs().muted || []; store.setChatPrefs(chatState().email, { muted: l.includes(id) ? l.filter(x => x !== id) : [...l, id] }).then(() => { if (id === active) openChat(id); }).catch(() => {}); };
  const itemMenu = (e, x, y) => { const s = chatState(), pinned = (prefs().pinned || []).includes(e.id), unread = isUnread(e.id, e.doc, s), muted = (prefs().muted || []).includes(e.id);
    popMenu(x, y, [[pinned ? '📍' : '📌', pinned ? 'شيل التثبيت' : 'ثبّتها فوق', () => togglePin(e.id)], [unread ? '✅' : '🔵', unread ? 'علّمها مقروءة' : 'علّمها مش مقروءة', () => unread ? (markUnread(e.id, false), store.setChatPrefs(s.email, { reads: { [e.id]: true } }).catch(() => {})) : markUnread(e.id, true)], [muted ? '🔔' : '🔕', muted ? 'شغّل الإشعارات' : 'اكتم الإشعارات', () => toggleMute(e.id)], [archived().includes(e.id) ? '📤' : '📦', archived().includes(e.id) ? 'طلّعها من الأرشيف' : 'أرشفها', () => toggleArchive(e.id)]], e.name); };
  // 🙈 إخفاء آخر ظهوري (للمديرين بس): الزرار نفسه بيبيّن الحالة ومنه ترجّعها
  const seenPill = h('button', { class: 'pill seen-pill', onclick: async () => {
    const hid = !!prefs().hideSeen;
    if (!await uiConfirm(hid ? 'تظهر «متصل» و«آخر ظهور» بتوعك تاني؟\nالفريق هيشوف إمتى كنت فاتح.' : 'تخفي «متصل» و«آخر ظهور» بتوعك؟\nمحدش في الفريق هيشوف إنك فاتح ولا آخر مرة فتحت إمتى. ترجّعها من نفس الزرار.', { ok: hid ? 'أظهره' : 'اخفيه' })) return;
    savePrefs({ hideSeen: !hid }); note2(hid ? '👁️ آخر ظهورك بقى ظاهر' : '🙈 آخر ظهورك بقى مخفي');
  } });
  const note2 = t => { const n = h('div', { class: 'chat-toast' }, t); layer().append(n); setTimeout(() => n.remove(), 2200); };
  function paintList() {
    seenPill.textContent = prefs().hideSeen ? '🙈' : '👁️'; seenPill.title = prefs().hideSeen ? 'آخر ظهورك مخفي عن الفريق (اضغط تظهره)' : 'آخر ظهورك ظاهر للفريق (اضغط تخفيه)';
    if (!side.isConnected && side.childNodes.length) return;
    const s = chatState(), term = q.value.trim().toLowerCase();
    const arch = new Set(archived());
    const all = entries().filter(e => !term || (e.full || e.name).toLowerCase().includes(term));
    // المؤرشفة برّه القايمة (إلا لو بتدوّر)، وليها صفحة لوحدها
    // الاجتماعات القديمة مكانها تاب «📞 اجتماعات»: في «الكل» بيظهر بتاع آخر يوم واللي فيه جديد بس
    const meetAt = e => { const t = e.doc?.meetAt; return t ? (t.toDate?.() || new Date(t)) : null; };
    const oldMeet = e => e.meet && !(meetAt(e) > Date.now()) && lf === 'all' && !term && e.id !== active && !isUnread(e.id, e.doc, s) && Date.now() - new Date(e.doc?.lastAt || 0) > 864e5;
    const list = lf === 'archived' ? all.filter(e => arch.has(e.id)) : all.filter(e => term || (!arch.has(e.id) && !oldMeet(e) && (!e.task || e.id === active || (e.doc?.lastAt && (lf === 'tasks' || !e.doc.closed)))));
    const sortKey = e => e.doc?.lastAt || '';
    if (!side.childNodes.length) side.append(
      h('div', { class: 'chat-side-head' }, h('b', {}, only ? `💬 شات ${brandName(only)}` : brands.length > 1 ? 'المجمّع' : '💬 الشات'),
        h('span', { class: 'chips' },
          only ? null : h('button', { class: 'pill', title: 'رسالة خاصة', onclick: () => newDm() }, '✉️ خاص'),
          isLeader(member) ? h('button', { class: 'pill', title: 'جروب جديد', onclick: () => groupForm() }, '👥 جروب') : null,
          isLeader(member) && !embed && !only ? seenPill : null)),
      q, chipsRow, listBox);
    chipsRow.replaceChildren(...FILTERS.map(([k, t]) => h('button', { class: 'chat-chip' + (lf === k ? ' on' : ''), onclick: () => { lf = k; paintList(); } }, t,
      k === 'unread' ? (n => n ? h('b', {}, n) : null)(entries().filter(x => isUnread(x.id, x.doc, s) || isMentioned(x.id, x.doc, s)).length) : null)));
    const itemEl = e => {
      const unread = isUnread(e.id, e.doc, s), ment = isMentioned(e.id, e.doc, s), mutedC = (s.prefs.muted || []).includes(e.id);
      const who = e.doc?.lastName && e.doc.kind !== 'dm' ? (e.doc.lastFrom === s.email ? 'انت' : e.doc.lastName.split(' ')[0]) + ': ' : (e.doc?.lastFrom === s.email ? 'انت: ' : '');
      const pinned = (prefs().pinned || []).includes(e.id);
      const el = h('a', { class: 'chat-item' + (e.id === active ? ' on' : '') + (unread || ment ? ' unread' : '') + (ment ? ' ment' : ''), title: e.full || e.name, onclick: () => openChat(e.id) },
        e.dm ? pav(e.name, e.dm) : avatar(e.name, e.id, e.icon),
        h('span', { class: 'chat-name' },
          h('span', { class: 'row1' }, h('b', {}, e.name), h('small', { class: 'tm' }, listTime(e.doc?.lastAt))),
          h('span', { class: 'row2' }, h('small', { class: 'muted' }, e.doc?.lastText ? who + e.doc.lastText : 'لسه مفيش رسايل'),
            mutedC ? h('small', {}, '🔕') : null, pinned ? h('small', { class: 'pin-ic', title: 'متثبتة فوق' }, '📌') : null, ment ? h('b', { class: 'ment-badge', title: 'حد عملك منشن هنا' }, '@ مطلوب') : unread ? h('i', { class: 'dot' }) : null)));
      onHold(el, (x, y) => itemMenu(e, x, y));
      return el;
    };
    // الجديد الأول، وبعدين الأحدث
    const order = items => items.sort((a, b) => (isMentioned(b.id, b.doc, s) - isMentioned(a.id, a.doc, s)) || (isUnread(b.id, b.doc, s) - isUnread(a.id, a.doc, s)) || sortKey(b).localeCompare(sortKey(a)));
    const head = (t, items) => { const n = items.filter(e => isUnread(e.id, e.doc, s)).length; return h('small', { class: 'chat-group-t' }, t, n ? h('span', { class: 'chat-new' }, `${n} جديد`) : null); };
    // ⭐ المميزة: الرسايل اللي علّمتها، تدوس عليها تفتح المحادثة عندها
    if (lf === 'star') {
      const st = [...(prefs().starred || [])].reverse().filter(x => (!only || find(x.chat)?.brandId === only) && (!term || (x.text + x.name + (find(x.chat)?.name || '')).toLowerCase().includes(term)));
      listBox.replaceChildren(...(st.length ? st.map(x => h('a', { class: 'chat-item star-item', onclick: () => { pendingJump = x.id; openChat(x.chat); } },
        h('span', { class: 'star-ic' }, '⭐'), h('span', { class: 'chat-name' }, h('span', { class: 'row1' }, h('b', {}, x.name + ' · ' + (find(x.chat)?.name || '')), h('small', { class: 'tm' }, listTime(x.at))), h('span', { class: 'row2' }, h('small', { class: 'muted' }, x.text || '📎'))))) :
        [h('p', { class: 'muted small', style: 'padding:14px' }, 'مفيش رسايل مميزة. اضغط مطوّل على أي رسالة (أو كليك يمين) واختار ⭐ تمييز.')]));
      return;
    }
    if (lf === 'archived') {
      listBox.replaceChildren(h('button', { class: 'chat-arch on', onclick: () => { lf = 'all'; paintList(); } }, '→ رجوع', h('b', {}, '📦 الأرشيف')),
        ...(list.length ? order(list).map(itemEl) : [h('p', { class: 'muted small', style: 'padding:14px' }, 'مفيش محادثات مؤرشفة. اضغط مطوّل على محادثة (أو كليك يمين) واختار 📦 أرشفها.')]));
      return;
    }
    // الفلاتر التانية: قايمة واحدة بالأحدث
    if (lf !== 'all') {
      const ok = e => lf === 'unread' ? isUnread(e.id, e.doc, s) || isMentioned(e.id, e.doc, s) : lf === 'dm' ? e.group === 'رسايل خاصة' : lf === 'meet' ? !!e.meet : lf === 'tasks' ? !!e.task : e.group === 'جروبات' && !e.meet;
      const l = order(list.filter(ok));
      listBox.replaceChildren(...(l.length ? l.map(itemEl) : [h('p', { class: 'muted small', style: 'padding:14px' }, lf === 'unread' ? 'كله مقري 👌' : lf === 'dm' ? 'مفيش رسايل خاصة لسه.' : lf === 'tasks' ? 'مفيش كلام على مهام لسه. افتح أي مهمة واكتب في الشات بتاعها.' : lf === 'meet' ? 'مفيش اجتماعات لسه. دوس 📞 في أي محادثة وابدأ واحد.' : 'مفيش جروبات لسه.')]));
      return;
    }
    // 📌 المتثبتة فوق كل حاجة (لحد 5)
    const pins = (prefs().pinned || []).map(pid => list.find(e => e.id === pid)).filter(Boolean);
    const pinBox = pins.length ? [h('div', { class: 'chat-group' }, h('small', { class: 'chat-group-t' }, '📌 متثبتة'), pins.map(itemEl))] : [];
    const archN = entries().filter(e => arch.has(e.id)), archNew = archN.filter(e => isUnread(e.id, e.doc, s) || isMentioned(e.id, e.doc, s)).length;
    const archRow = archN.length && !term ? [h('button', { class: 'chat-arch', onclick: () => { lf = 'archived'; paintList(); } }, h('span', {}, '📦'), h('b', {}, 'الأرشيف'), h('small', { class: 'muted' }, archNew ? `${archNew} جديد` : String(archN.length)))] : [];
    // برّه البراند ده: لينك للمجمّع وفيه عدد الجديد هناك
    const outN = only ? unreadChats(s) - unreadChats(s, only) : 0;
    const outRow = only && !term ? [h('a', { class: 'chat-arch', href: chatHash('') }, h('span', {}, '🗂️'), h('b', {}, 'الشات المجمّع'), h('small', { class: outN ? 'chat-new' : 'muted' }, outN ? `${outN} جديد` : 'الخاص وباقي البراندات'))] : [];
    const rest = list.filter(e => !pins.includes(e));
    const group = (t, items) => items.length ? [h('div', { class: 'chat-group' }, t ? head(t, items) : null, order(items).map(itemEl))] : [];
    // براند: الفريق الأول، وبعده أقسامك (واللي فيها جديد أو فاتحها)، وجروباته، والباقي مقفول تحت «باقي الأقسام»
    const block = bid => {
      const bi = rest.filter(e => e.brandId === bid), sec = bi.filter(e => e.group === 'الأقسام'), wrapIt = !only && brands.length > 1;
      const show = e => isUnread(e.id, e.doc, s) || isMentioned(e.id, e.doc, s) || e.id === active || term || (e.own && (!wrapIt || e.doc?.lastAt));
      const mine = sec.filter(show), more = sec.filter(e => !show(e)), open = openRest.has(bid), shut = wrapIt && folded.has(bid) && !term;
      const moreEls = more.length ? [h('button', { class: 'chat-more', onclick: () => { open ? openRest.delete(bid) : openRest.add(bid); paintList(); } }, open ? '▴ خبّي باقي الأقسام' : `▾ باقي الأقسام (${more.length})`), ...(open ? order(more).map(itemEl) : [])] : [];
      const n = bi.filter(e => isUnread(e.id, e.doc, s) || isMentioned(e.id, e.doc, s)).length;
      return h('div', { class: 'chat-group' + (wrapIt ? ' chat-brand' : '') },
        wrapIt ? h('button', { class: 'chat-brand-t', 'aria-expanded': String(!shut), onclick: () => toggleFold(bid) }, h('span', {}, shut ? '▸' : '▾'), h('b', { class: 'no-dialect' }, brandName(bid)), n ? h('span', { class: 'chat-new' }, `${n} جديد`) : null) : null,
        ...(shut ? [] : [...bi.filter(e => e.group === 'القنوات').map(itemEl), ...(mine.length ? [wrapIt ? null : head('الأقسام', mine), ...order(mine).map(itemEl)] : []), ...group(wrapIt ? '' : 'جروبات البراند', bi.filter(e => e.group === 'جروبات')), ...group('📋 شات المهام', bi.filter(e => e.task)), ...moreEls]));
    };
    const bids = [...new Set(rest.filter(e => e.brandId).map(e => e.brandId))];
    listBox.replaceChildren(...outRow, ...archRow, ...pinBox, ...group(only ? '' : 'القنوات', rest.filter(e => !e.brandId && e.group === 'القنوات')), ...bids.map(block),
      ...group('جروبات', rest.filter(e => !e.brandId && e.group === 'جروبات')), ...group('📋 شات المهام', rest.filter(e => !e.brandId && e.task)), ...group('رسايل خاصة', rest.filter(e => e.group === 'رسايل خاصة')));
    if (!listBox.childNodes.length) listBox.append(h('p', { class: 'muted small', style: 'padding:10px' }, 'مفيش محادثة بالاسم ده.'));
  }

  function openChat(id) {
    if (only && id && find(id)?.brandId !== only) { location.hash = chatHash(id); return; } // محادثة برّه البراند ده (زي «رد خاص») = المجمّع
    const hp = embed ? [] : location.hash.split('/'); let wantThr = decodeURIComponent(hp[3] || '') === id ? decodeURIComponent(hp[4] || '') : ''; // جاي من إشعار رد في موضوع
    stopTyping?.(); stopTyping = null; offTyping?.(); offTyping = null;
    active = id; setOrderCtx({ chat: id || '' }); offMsgs?.(); offMsgs = null; onDoc = null; pane.ondragenter = pane.ondragover = pane.ondragleave = pane.ondrop = null;
    if (!embed) history.replaceState(null, '', chatHash(id, here0));
    wrap.classList.toggle('open', !!id);
    if (id) seenPlace(chatHash(id) + (wantThr ? '/' + wantThr : '')); // إشعاراتها في الجرس اتشافت معاها
    paintList();
    if (!id) return pane.replaceChildren(h('div', { class: 'chat-blank' }, h('div', { class: 'big' }, '💬'), h('b', {}, 'اختار محادثة'), only ? null : h('small', { class: 'muted' }, 'أو ابدأ رسالة خاصة مع حد من الفريق.')));
    const e = find(id);
    if (!e) return pane.replaceChildren(empty('المحادثة دي مش متاحة ليك.'));
    // اللي يقدروا يشوفوا المحادثة دي بس (قايمة @ والأعضاء)؛ لحد ما ترجع بنستخدم كل الفريق
    let here = null; store.chatPeople(id).then(l => { if (active === id && Array.isArray(l)) { here = new Set(l.map(p => p.email)); onPres?.(); } }).catch(() => {});
    const s = chatState();
    const muted = (s.prefs.muted || []).includes(id);
    const isDm = e.group === 'رسايل خاصة', boss = member.isOwner || member.isAdmin;
    const closed = room ? room.closed : e.doc?.closed, write = canPost(member, id, { closed }); // «الأخبار»: قراية وتفاعل بس لغير المالك ومدير النظام
    let replyFrom = null; // 👤 رد خاص: { from: {chat,id,where}, q: {name,text} }
    let last = [], replyTo = null, editing = null, filter = '', aboutTask = null, aboutLink = null, aboutMulti = null; // aboutMulti = { links: [], tasks: [] } لما تختار أكتر من مهمة
    const msgs = h('div', { class: 'chat-msgs' }, h('p', { class: 'muted small' }, 'بيحمّل…'));
    const input = h('textarea', { rows: 1, placeholder: 'اكتب رسالة…', maxlength: 4000 });
    const sendBtn = h('button', { class: 'chat-send', title: 'ابعت (Enter)' }, '➤');
    // زي واتساب: الدايرة 🎤 لما مفيش كتابة، و➤ أول ما تكتب
    const syncSend = () => { const txt = !!input.value.trim() || !!editing; sendBtn.classList.toggle('mic', !txt); sendBtn.textContent = txt ? '➤' : '🎤'; sendBtn.title = txt ? 'ابعت (Enter)' : 'سجّل رسالة صوتية'; };
    const picked = new Map(); // اسم → إيميل (المنشن اللي اختارهم من القايمة)
    const alertBox = h('small', { class: 'chat-alert' });
    const noteBox = h('small', { class: 'chat-note', hidden: true });
    const selHead = h('div', { class: 'chat-head sel-head', hidden: true });
    const errText = err => /internal|not-found|unavailable/i.test(err.code || err.message) && !/الرسالة/.test(err.message) ? 'السيرفر مش جاهز للخاصية دي لسه (بيتنشر). جرّب كمان شوية.' : err.message;
    const fail = err => { alertBox.textContent = '⚠️ ' + errText(err); setTimeout(() => { alertBox.textContent = ''; }, 6000); };
    const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; syncSend(); };
    // شريط «بترد على…» / «بتعدّل…» فوق مكان الكتابة
    const ctxBar = h('div', { class: 'chat-ctx', hidden: true });
    const setCtx = () => {
      const m = editing || replyTo;
      ctxBar.hidden = !m && !aboutTask && !aboutLink && !aboutMulti && !replyFrom;
      if (!m && aboutMulti) { const n = aboutMulti.links.length + aboutMulti.tasks.length; return ctxBar.replaceChildren(h('span', { class: 'q' }, h('b', {}, `📋 رسالة عن ${n} حاجة`), h('small', {}, [...aboutMulti.links.map(l => l.label), ...aboutMulti.tasks.map(t => t.title)].join(' · '))), h('button', { class: 'link', title: 'إلغاء', onclick: () => { aboutMulti = null; setCtx(); } }, '✕')); }
      if (!m && aboutLink && !aboutTask) return ctxBar.replaceChildren(h('span', { class: 'q' }, h('b', {}, '🧭 رسالة عن'), h('small', {}, aboutLink.icon, ' ', aboutLink.label)), h('button', { class: 'link', title: 'إلغاء', onclick: () => { aboutLink = null; aboutMulti = null; setCtx(); } }, '✕'));
      if (!m && aboutTask) return ctxBar.replaceChildren(h('span', { class: 'q' }, h('b', {}, '📋 رسالة عن المهمة'), h('small', {}, aboutTask.title)), h('button', { class: 'link', title: 'إلغاء', onclick: () => { aboutTask = null; aboutMulti = null; setCtx(); } }, '✕'));
      if (!m && replyFrom) return ctxBar.replaceChildren(h('span', { class: 'q' }, h('b', {}, `👤 رد خاص على ${replyFrom.q.name} · في ${replyFrom.from.where}`), h('small', {}, replyFrom.q.text)), h('button', { class: 'link', title: 'إلغاء', onclick: () => { replyFrom = null; setCtx(); } }, '✕'));
      if (!m) return ctxBar.replaceChildren();
      ctxBar.replaceChildren(h('span', { class: 'q' }, h('b', {}, editing ? '✏️ بتعدّل رسالتك' : '↩️ بترد على ' + (m.from === s.email ? 'نفسك' : m.name)), h('small', {}, m.sticker ? '🎭 ستيكر' : m.text)),
        h('button', { class: 'link', title: 'إلغاء (Esc)', onclick: cancelCtx }, '✕'));
    };
    const cancelCtx = () => { if (editing) { input.value = ''; grow(); } editing = null; replyTo = null; replyFrom = null; setCtx(); syncSend(); };
    // كارت القطعة: المعتمد بيختار كلامه ينزل تعديل للموظف (الأساس) ولا كلام بس. room.edit = { who, onEdit(note) }
    let asEdit = !!room?.edit, sendingEdit = false;
    const editBar = room?.edit && write ? h('div', { class: 'chat-as', role: 'group', 'aria-label': 'نوع الرسالة' }) : null;
    const paintAs = () => editBar?.replaceChildren(...[[true, sendingEdit ? '⏳ التعديل بيتبعت…' : '✏️ تعديل ينزل لـ' + room.edit.who], [false, '💬 كلام بس']].map(([v, t]) => h('button', { type: 'button', class: asEdit === v ? 'on' : '', 'aria-pressed': String(asEdit === v), onclick: () => { asEdit = v; paintAs(); input.focus(); } }, t)), ...(room.edit.pin ? [h('button', { type: 'button', class: 'pin', title: 'علّم على المكان في الصورة نفسها', 'aria-label': 'علّم على الصورة', onclick: () => room.edit.pin() }, '📍', h('span', {}, ' على الصورة'))] : []));
    paintAs(); if (editBar) input.placeholder = 'اكتب التعديل…';
    const post = async (text, extra = {}) => {
      if (editBar && asEdit && !extra.sticker && !extra.poll) {
        // نفس التعديل واصل من شوية (الرد اتأخر أو قطع فاتبعت تاني): مايتكررش في الشات، والسيرفر مابيكررهوش على الموظف
        const twice = !!text && !extra.file && last.some(m => m.edit && !m.deleted && m.from === s.email && m.text === text && Date.now() - new Date(m.at) < 18e4);
        sendingEdit = true; paintAs();
        try { const sent = twice || await sayIt(text, { ...extra, edit: true }); if (!sent) return false; await room.edit.onEdit(text || (/^audio\//.test(extra.file?.type) ? '🎤 تعديل بالصوت، اسمعه في شات القطعة' : '📎 تعديل بملف، شوفه في شات القطعة'), sent.id); return true; } finally { sendingEdit = false; paintAs(); } }
      return sayIt(text, extra);
    };
    const sayIt = async (text, extra = {}) => {
      sendBtn.disabled = true; alertBox.textContent = '';
      try { stopTyping?.(); const res = await store.chatSend(id, text, e.name, { ...extra, ...(replyTo ? { replyTo: replyTo.id } : replyFrom && !extra.sticker ? { replyFrom: replyFrom.from } : {}), ...(aboutTask && !extra.sticker ? { taskId: aboutTask.id } : {}), ...(aboutLink && !extra.sticker ? { link: aboutLink } : {}), ...(aboutMulti && !extra.sticker ? { ...(aboutMulti.links.length ? { links: aboutMulti.links } : {}), ...(aboutMulti.tasks[0] ? { taskId: aboutMulti.tasks[0].id } : {}) } : {}) });
        if (aboutMulti && !extra.sticker) { const more = aboutMulti.tasks.slice(1); aboutMulti = null; for (const t of more) await store.chatSend(id, '📋 ' + t.title, e.name, { taskId: t.id }).catch(() => {}); } replyTo = null; if (!extra.sticker) { aboutTask = null; aboutLink = null; replyFrom = null; } setCtx(); return res || true; }
      catch (err) { fail(err); return false; }
      finally { sendBtn.disabled = false; }
    };
    // رسالة ← مهمة: بيفتح «مهمة مباشرة» والمطلوب متكتب
    const toTask = m => {
      const t = (m.text || m.file?.name || '').trim();
      sessionStorage.setItem('mahal_task_prefill', JSON.stringify({ title: t.split('\n')[0].slice(0, 140), details: `من الشات (${e.name}) · ${m.name}:\n${t}${m.file ? '\n' + m.file.url : ''}`.slice(0, 1500) }));
      location.hash = '#/all/tasks';
    };
    // 📝 تودو من الشات: لنفسك أو لحد في المحادثة (chat-todo.js)
    const makeTodo = async (text = '') => {
      here ||= new Set((await store.chatPeople(id).catch(() => [])).map(p => p.email));
      return newTodo({ store, member, user, brands, chatId: id, here, text, send: (t, extra) => store.chatSend(id, t, e.name, extra) });
    };
    const act = (m, a, data = {}) => store.chatAct(id, m.id, a, data).catch(fail);
    // 📊 استطلاع: سؤال و2–10 اختيارات، وصوت واحد أو أكتر
    const pollForm = async () => {
      const q = h('input', { class: 'mdlg-in', placeholder: 'السؤال (زي: نطلب أنهي ريحة الشهر ده؟)', maxlength: 200 });
      const mk = () => h('input', { class: 'mdlg-in poll-in', placeholder: 'اختيار', maxlength: 80 });
      const opts = h('div', { class: 'poll-ins' }, mk(), mk());
      const add = h('button', { type: 'button', class: 'link', onclick: () => { if (opts.children.length < 10) { const x = mk(); opts.append(x); x.focus(); } add.hidden = opts.children.length >= 10; } }, '➕ اختيار كمان');
      const multi = h('input', { type: 'checkbox' });
      const field = h('div', { class: 'mdlg-form poll-form' }, q, opts, add, h('label', { class: 'poll-multi' }, multi, h('span', {}, 'يقدروا يختاروا أكتر من واحد')));
      const poll = await uiSheet('📊 استطلاع جديد', { field, ok: 'ابعته', onOk: () => {
        const o = [...opts.querySelectorAll('input')].map(x => x.value.trim()).filter(Boolean);
        if (!q.value.trim()) return { error: 'اكتب السؤال.' };
        if (new Set(o).size < 2) return { error: 'محتاج اختيارين مختلفين على الأقل.' };
        return { value: { q: q.value.trim(), opts: [...new Set(o)], multi: multi.checked } };
      } });
      if (poll) await post('', { poll });
    };
    const vote = (m, i) => {
      const cur = Object.entries(m.poll.votes || {}).filter(([, l]) => l.includes(s.email)).map(([k]) => +k);
      act(m, 'vote', { picks: m.poll.multi ? (cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i]) : (cur.includes(i) ? [] : [i]) });
    };
    const nm = em => people[em] || em.split('@')[0];
    const pollEl = m => {
      const p = m.poll, votes = p.votes || {}, total = new Set(Object.values(votes).flat()).size;
      return h('div', { class: 'poll' }, h('b', { class: 'poll-q' }, '📊 ' + p.q), h('small', { class: 'muted' }, p.multi ? 'تقدر تختار أكتر من واحد' : 'اختار واحد'),
        p.opts.map((o, i) => { const l = votes[i] || [], pct = total ? Math.round(l.length * 100 / total) : 0, me = l.includes(s.email);
          return h('button', { class: 'poll-o' + (me ? ' on' : ''), onclick: ev => { ev.stopPropagation(); vote(m, i); } },
            h('span', { class: 'poll-ck' }, me ? '✔' : ''), h('span', { class: 'poll-t' }, o), h('small', { class: 'poll-n' }, l.length), h('i', { class: 'poll-bar', style: { width: pct + '%' } })); }),
        h('span', { class: 'poll-foot' }, h('small', { class: 'muted' }, total ? `${total} صوّتوا` : 'لسه محدش صوّت'),
          total ? h('button', { class: 'link', onclick: ev => { ev.stopPropagation(); uiAlert(p.opts.map((o, i) => `${o}: ${(votes[i] || []).map(nm).join('، ') || '—'}`).join('\n'), { title: '📊 ' + p.q }); } }, '👥 مين صوّت') : null));
    };
    // 🔗 معاينة اللينك (السيرفر بيجيبها بعد ما الرسالة توصل)
    const previewEl = p => h('a', { class: 'lp', href: p.url, target: '_blank', rel: 'noopener', onclick: ev => ev.stopPropagation() },
      p.img ? h('img', { src: p.img, loading: 'lazy', alt: '', referrerpolicy: 'no-referrer', onerror: ev => ev.target.remove() }) : null,
      h('span', { class: 'lp-t' }, p.site ? h('small', { class: 'lp-site' }, p.site) : null, p.title ? h('b', {}, p.title) : null, p.desc ? h('small', {}, p.desc) : null));
    // ⏰ فكّرني بيها: بتوصلك في «🤖 تذكيراتي» في الميعاد
    const remindPick = async m => {
      const now = new Date(), at9 = d => { const x = new Date(now); x.setDate(x.getDate() + d); x.setHours(9, 0, 0, 0); return x; };
      const opts = [['بعد ساعة', new Date(+now + 3600e3)], ['بعد 3 ساعات', new Date(+now + 3 * 3600e3)], ['بكرة 9 الصبح', at9(1)], ['بعد يومين 9 الصبح', at9(2)], ['الأسبوع الجاي 9 الصبح', at9(7)]];
      const sel = h('select', {}, opts.map(([t], i) => h('option', { value: String(i) }, t)));
      const r = await uiForm('⏰ أفكّرك بالرسالة دي إمتى؟\nهتوصلك في «🤖 تذكيراتي» ومعاها إشعار.', { when: ['الميعاد', sel] }, { ok: 'فكّرني' });
      if (!r) return;
      const [label, at] = opts[+r.when];
      const res = await store.chatAct(id, m.id, 'remind', { at: at.toISOString(), where: e.name }).catch(fail);
      if (res) note('⏰ هفكّرك بيها ' + label);
    };
    const send = async () => {
      const text = input.value.trim(); if (!text) return;
      if (editing) {
        const m = editing; editing = null; setCtx(); input.value = ''; grow();
        if (text !== m.text) await act(m, 'edit', { text });
        return;
      }
      const mentions = [...picked].filter(([n]) => text.includes('@' + n)).map(([, em]) => em);
      input.value = ''; grow(); panel.replaceChildren(); panel.hidden = true;
      if (!await post(text, mentions.length ? { mentions } : {})) { input.value = text; grow(); } else picked.clear();
      input.focus();
    };
    sendBtn.onclick = () => sendBtn.classList.contains('mic') ? startRec() : send();
    // لوحة الإيموجي/الستيكرات/المنشن (تحت الرسايل)
    const panel = h('div', { class: 'chat-panel', hidden: true });
    const thr = h('div', { class: 'chat-thread', hidden: true }); // لوحة خيط الرد
    // أي حاجة مفتوحة (قايمة إيموجي/منشن/مهام، أو أزرار رسالة) بتقفل لما تضغط في أي حتة تانية أو Esc
    const closeOpen = ev => {
      if (!pane.isConnected) return document.removeEventListener('pointerdown', closeOpen, true);
      const t = ev.target;
      if (menuEl && !t.closest?.('.msg-menu')) closeMenu();
      if (!panel.hidden && !t.closest?.('.chat-panel, .chat-pill button, .chat-input textarea')) panel.hidden = true;
    };
    document.removeEventListener('pointerdown', chatCloser.fn || (() => {}), true); chatCloser.fn = closeOpen;
    document.addEventListener('pointerdown', closeOpen, true);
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
      input.selectionStart = input.selectionEnd = a + x.length; input.focus(); grow();
    };
    // @: قايمة بالأسماء وانت بتكتب
    const mentionAt = () => {
      const pos = input.selectionStart ?? 0, before = input.value.slice(0, pos);
      const m = before.match(/(^|\s)@([^\s@]{0,20})$/);
      if (!m) { if (panel.dataset.kind === 'mention') panel.hidden = true; return; }
      const qq = m[2].toLowerCase();
      const list = Object.entries(people).filter(([em, n]) => em !== s.email && (!here || here.has(em)) && (n + em).toLowerCase().includes(qq)).sort((a, b) => a[1].localeCompare(b[1], 'ar'));
      if (!list.length) { panel.hidden = true; return; }
      panel.dataset.kind = 'mention'; panel.hidden = false;
      panel.replaceChildren(...list.map(([em, n]) => h('button', { class: 'men', onclick: () => {
        const start = pos - m[2].length - 1;
        input.value = input.value.slice(0, start) + '@' + n + ' ' + input.value.slice(pos);
        picked.set(n, em); panel.hidden = true;
        input.selectionStart = input.selectionEnd = start + n.length + 2; input.focus();
        if (canNudge(member)) tasksOf(em, n);
      } }, avatar(n, em), n)));
    };
    // بعد منشن موظف (للقادة): مهامه المفتوحة، تختار واحدة فالرسالة تبقى كارت المهمة ويدوس «افتح»
    // اختيار أكتر من مهمة: ☐ جنب كل سطر، والمختار بيتبعت مع بعض في رسالة واحدة (اللينكات) + كارت لكل مهمة فريق
    const sel = new Map();
    const selFoot = h('div', { class: 'mt-foot', hidden: true });
    const paintFoot = () => { selFoot.hidden = !sel.size; selFoot.replaceChildren(h('span', {}, `☑ ${sel.size} مختارين`), h('button', { class: 'link', onclick: () => { sel.clear(); panel.querySelectorAll('.mt-ck.on').forEach(x => { x.classList.remove('on'); x.textContent = '☐'; }); paintFoot(); } }, 'شيل الاختيار'),
      h('button', { class: 'primary small', onclick: () => useSel() }, 'تمام ✓')); };
    const ck = (key, item) => { const b = h('span', { class: 'mt-ck' + (sel.has(key) ? ' on' : ''), role: 'checkbox', title: 'اختار أكتر من واحدة', onclick: ev => {
      ev.stopPropagation(); ev.preventDefault(); if (sel.has(key)) sel.delete(key); else sel.set(key, item); b.classList.toggle('on', sel.has(key)); b.textContent = sel.has(key) ? '☑' : '☐'; paintFoot(); } }, sel.has(key) ? '☑' : '☐'); return b; };
    const useSel = () => {
      const items = [...sel.values()]; sel.clear(); paintFoot(); if (!items.length) return;
      const pos = input.selectionStart ?? input.value.length, m = input.value.slice(0, pos).match(/(^|\s)#([^\s#]{0,30})$/); if (m) { const st = pos - m[2].length - 1; input.value = input.value.slice(0, st) + input.value.slice(pos); }
      for (const it of items) for (const em of it.people || []) { const n = em !== s.email && people[em]; if (n) { picked.set(n, em); if (!input.value.includes('@' + n)) input.value = '@' + n + ' ' + input.value; } }
      const links = items.filter(x => x.link).map(x => x.link).slice(0, 10), tasks = items.filter(x => x.task).map(x => x.task).slice(0, 10);
      aboutTask = null; aboutLink = null; aboutMulti = null;
      if (links.length + tasks.length === 1) { if (links[0]) aboutLink = links[0]; else aboutTask = tasks[0]; } else aboutMulti = { links, tasks };
      setCtx(); grow(); panel.hidden = true; input.focus();
    };
    const openSel = kind => { if (panel.hidden || panel.dataset.kind !== kind) { sel.clear(); paintFoot(); } };
    const tasksOf = async (em, n) => {
      openSel('mtasks');
      panel.dataset.kind = 'mtasks'; panel.hidden = false;
      panel.replaceChildren(h('small', { class: 'muted' }, `⏳ مهام ${n}…`));
      // مهام الفريق + شغل رحلة المنتج اللي عليه (منتج واقف عند مرحلته)
      const [list, jw] = await Promise.all([store.call('teamTask', { action: 'of', email: em }).catch(() => []), journeyWork().then(l => l.filter(t => t.people.includes(em))).catch(() => [])]);
      if (panel.dataset.kind !== 'mtasks') return;
      if (!list.length && !jw.length) { panel.replaceChildren(h('small', { class: 'muted' }, `مفيش مهام مفتوحة لـ ${n} من عندك أو من فريقك.`)); setTimeout(() => { if (panel.dataset.kind === 'mtasks') panel.hidden = true; }, 2500); return; }
      const today = new Date().toISOString().slice(0, 10);
      const ago = iso => { const d = iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : 0; return d >= 1 ? `من ${d} يوم` : 'النهارده'; };
      panel.replaceChildren(h('div', { class: 'mt-head' }, h('b', {}, `📋 مهام ${n} المفتوحة`), h('button', { class: 'link', onclick: () => { panel.hidden = true; input.focus(); } }, 'من غير مهمة ✕')),
        // شغل الرحلة متجمع بالمرحلة: تختار المرحلة كلها (مجمع) أو تفتح وتختار منتج واحد (مفرد)
        ...(jw.length ? [h('small', { class: 'mt-brand' }, `🧭 رحلة المنتج (${jw.length})`), ...[...jw.reduce((m, t) => m.set(t.brandId + '|' + t.step.id, [...(m.get(t.brandId + '|' + t.step.id) || []), t]), new Map()).values()].flatMap(G => {
          const st = G[0].step, jl = t => ({ brandId: t.brandId, module: 'products', tab: 'journey:mine', step: st.id, item: t.item, label: t.title.slice(0, 80), icon: st.icon || '🏷️' }), one = t => h('button', { class: 'mt-row mt-sub', onclick: () => {
            aboutLink = jl(t); aboutTask = null; aboutMulti = null; setCtx(); panel.hidden = true; input.focus();
          } }, h('span', {}, ck('j:' + t.id, { link: jl(t), people: t.people }), t.ret ? '↩️ ' : '🏷️ ', t.name || t.sku, t.sku && t.name ? h('small', { class: 'muted', dir: 'ltr' }, ' ' + t.sku) : null), h('small', { class: 'pill ' + (t.ret ? 'red' : 'gray') }, t.ret ? 'راجعة بملاحظة' : ago(t.since)));
          if (G.length === 1) return [one(G[0])];
          const subs = G.map(one), box = h('div', { class: 'mt-subs', hidden: G.length > 3 }, ...subs), back = G.filter(t => t.ret).length;
          const tog = h('button', { class: 'link', onclick: ev => { ev.stopPropagation(); box.hidden = !box.hidden; tog.textContent = box.hidden ? `▾ اختار منتج (${G.length})` : '▴ اقفل'; } }, box.hidden ? `▾ اختار منتج (${G.length})` : '▴ اقفل');
          const gl = { brandId: G[0].brandId, module: 'products', tab: 'journey:mine', step: st.id, label: `${st.name} · ${G.length} منتج`, icon: st.icon || '🧭' };
          return [h('div', { class: 'mt-row mt-group' }, ck('g:' + G[0].brandId + st.id, { link: gl, people: G[0].people }), h('button', { class: 'link mt-all', onclick: () => {
            aboutLink = gl; aboutTask = null; aboutMulti = null; setCtx(); panel.hidden = true; input.focus();
          } }, h('span', {}, st.icon || '🧭', ' ', h('b', {}, st.name), ` · ${G.length} منتج`, back ? h('small', { style: 'color:#b3261e' }, ` (${back} راجعة)`) : null), h('small', { class: 'muted' }, ' كلهم مع بعض')), tog), box];
        })] : []),
        ...(list.length ? [jw.length ? h('small', { class: 'mt-brand' }, '✅ مهام الفريق') : null, ...list.map(t => h('button', { class: 'mt-row', onclick: () => { aboutTask = t; aboutLink = null; aboutMulti = null; setCtx(); panel.hidden = true; input.focus(); } },
          h('span', {}, ck('t:' + t.id, { task: t, people: [t.assignee] }), '📋 ', t.title), t.due ? h('small', { class: 'pill ' + (t.due < today ? 'red' : 'gray') }, t.due < today ? 'متأخرة' : String(t.due).slice(5, 10)) : null))] : []), selFoot);
    };
    // 🧭 مرحلة في رحلة المنتج (أو قسم): الرسالة فيها لينك بيودّي على الجزء ده، والناس اللي على المرحلة بيتعملهم منشن
    const stagesPick = async () => {
      if (!panel.hidden && panel.dataset.kind === 'stages') { panel.hidden = true; return; }
      panel.dataset.kind = 'stages'; panel.hidden = false; panel.replaceChildren(h('small', { class: 'muted' }, '⏳ بيحمّل المراحل…'));
      const bs = brands.filter(b => b.modules?.products?.enabled && roleIn(member, b.id, 'products'));
      const J = await import('./products/journey.js');
      const rows = [];
      for (const b of bs) {
        const cfg = J.normalize((await store.mdocs(b.id, 'products', 'config').catch(() => [])).find(x => x.id === 'journey') || {});
        rows.push(h('small', { class: 'mt-brand' }, '🧭 رحلة المنتج', bs.length > 1 ? ' · ' + b.name : ''));
        for (const st of cfg.steps) rows.push(h('button', { class: 'mt-row', onclick: () => {
          aboutLink = { brandId: b.id, module: 'products', tab: 'journey:mine', step: st.id, label: `رحلة المنتج ← ${st.name}`, icon: st.icon || '🧭' }; aboutTask = null;
          const who = J.peopleOf(cfg, st.id).filter(em => em !== s.email && people[em]);
          for (const em of who) { picked.set(people[em], em); if (!input.value.includes('@' + people[em])) input.value = ('@' + people[em] + ' ') + input.value; }
          setCtx(); grow(); panel.hidden = true; input.focus();
        } }, h('span', {}, st.icon || '•', ' ', st.name), h('small', { class: 'muted' }, J.peopleOf(cfg, st.id).map(em => people[em]?.split(' ')[0]).filter(Boolean).join('، '))));
      }
      if (panel.dataset.kind !== 'stages') return;
      panel.replaceChildren(...(rows.length ? rows : [h('small', { class: 'muted' }, 'مفيش رحلة منتج متاحة ليك.')]));
    };
    // 📁 أي مكان في مكتبة الميديا: قسم (فيديوهات، كامبينات، خام…)، شهر خطة، أو قسم متجر/منتج في صور المنتجات. اللينك بيفتح الفولدر ده في المكتبة
    const libBrands = brands.filter(b => b.modules?.content?.enabled && (studioNative(b) || b.modules.content.betaNative) && (roleIn(member, b.id, 'content') || roleIn(member, b.id, 'products')));
    const libPick = async (bid = null, sec = null, cat = null) => {
      if (bid == null && !panel.hidden && panel.dataset.kind === 'lib') { panel.hidden = true; return; }
      panel.dataset.kind = 'lib'; panel.hidden = false;
      const choose = (b, lib, label, icon) => { aboutLink = { brandId: b.id, module: 'content', tab: 'content:content-media', lib, label: label.slice(0, 80), icon }; aboutTask = null; aboutMulti = null; setCtx(); panel.hidden = true; input.focus(); };
      const row = (icon, text, hint, onclick) => h('button', { class: 'mt-row', onclick }, h('span', {}, icon, ' ', text), hint ? h('small', { class: 'muted' }, hint) : null);
      if (bid == null && libBrands.length !== 1) return panel.replaceChildren(h('small', { class: 'mt-brand' }, '📁 مكتبة الميديا'), ...libBrands.map(b => row('📚', b.name, '←', () => libPick(b.id))));
      const b = libBrands.find(x => x.id === (bid ?? libBrands[0]?.id)); if (!b) return panel.replaceChildren(h('small', { class: 'muted' }, 'مفيش مكتبة متاحة ليك.'));
      const L = await import('./content/library-model.js');
      const P = { pimgs: ['📸', 'صور المنتجات'], pnew: ['✨', String(b.modules?.content?.freshLabel || 'منتجات 2027')] };
      const secName = id => P[id]?.[1] || L.SECTIONS.find(x => x.id === id)?.name || id, secIcon = id => P[id]?.[0] || L.SECTIONS.find(x => x.id === id)?.icon || '📁';
      const head = (title, back) => h('div', { class: 'mt-head' }, h('b', {}, title), back ? h('button', { class: 'link', onclick: back }, '→ رجوع') : null);
      // الأقسام كلها
      if (!sec) {
        const infOk = b.modules?.influencers?.enabled && roleIn(member, b.id, 'influencers');
        return panel.replaceChildren(head(`📚 مكتبة الميديا${libBrands.length > 1 ? ' · ' + b.name : ''}`, libBrands.length > 1 ? () => { panel.hidden = true; libPick(); } : null),
          ...Object.keys(P).map(id => row(P[id][0], P[id][1], 'أقسام المتجر ←', () => libPick(b.id, id))),
          ...L.SECTIONS.filter(x => x.id !== 'bloggers' || infOk).map(x => row(x.icon, x.name, x.group === 'plan' || x.group === 'month' ? 'بالشهر ←' : 'ابعت لينك', () => x.group === 'plan' || x.group === 'month' ? libPick(b.id, x.id) : choose(b, { sec: x.id }, `المكتبة ← ${x.name}`, x.icon))));
      }
      // بالشهر (البلانات والملفات): آخر 6 شهور والشهر الجاي
      if (!P[sec]) {
        const d = new Date(Date.now() + 3 * 36e5), months = [];
        for (let i = 1; i >= -5; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1)); months.push(x.toISOString().slice(0, 7)); }
        const { monthName } = await import('./content/plan-model.js');
        return panel.replaceChildren(head(`${secIcon(sec)} ${secName(sec)}`, () => libPick(b.id)), row(secIcon(sec), 'القسم كله', 'ابعت لينك القسم', () => choose(b, { sec }, `المكتبة ← ${secName(sec)}`, secIcon(sec))),
          ...months.map(m => row('📁', monthName(m), '', () => choose(b, { sec, open: m }, `${secName(sec)} ← ${monthName(m)}`, '📁'))));
      }
      // صور المنتجات / الجديدة: أقسام المتجر ← المنتجات
      panel.replaceChildren(h('small', { class: 'muted' }, '⏳ بيحمّل صور المنتجات…'));
      let prods = [];
      try { prods = (await store.call('libraryProducts', { brandId: b.id })).products || []; } catch { prods = null; }
      if (panel.dataset.kind !== 'lib') return;
      if (prods && sec === 'pnew') prods = prods.filter(p => p.fresh);
      const top = head(cat ? `📁 ${cat}` : `${secIcon(sec)} ${secName(sec)}`, () => cat ? libPick(b.id, sec) : libPick(b.id));
      if (prods == null) return panel.replaceChildren(top, h('small', { class: 'muted' }, 'صور المنتجات مش متاحة دلوقتي.'));
      if (!cat) {
        const cats = [...prods.reduce((m, p) => m.set(p.category, (m.get(p.category) || 0) + 1), new Map())].sort((a, z) => z[1] - a[1]);
        return panel.replaceChildren(top, row(secIcon(sec), 'القسم كله', 'ابعت لينك القسم', () => choose(b, { sec }, `المكتبة ← ${secName(sec)}`, secIcon(sec))),
          ...(cats.length ? cats.map(([c, n]) => row('📁', c, `${n} منتج ←`, () => libPick(b.id, sec, c))) : [h('small', { class: 'muted' }, sec === 'pnew' ? 'لسه مفيش منتجات صورها اتجددت.' : 'لسه مفيش منتجات بصور.')]));
      }
      panel.replaceChildren(top, row('📁', 'القسم كله', 'ابعت لينك القسم', () => choose(b, { sec, open: cat }, `${secName(sec)} ← ${cat}`, '📁')),
        ...prods.filter(p => p.category === cat).map(p => row('🖼️', p.name || p.sku, `${p.images.length} صورة`, () => choose(b, { sec, open: cat, prod: p.id }, `${secName(sec)} ← ${p.name || p.sku}`, '🖼️'))));
    };
    // 📋 أو # في الكتابة: كل المهام المفتوحة اللي تخصّك (نزّلتها، أو عليك، أو في فريقك). تختار واحدة فصاحبها بيتعمله منشن والرسالة بتبقى كارت المهمة
    // شغل رحلة المنتج المفتوح (منتج واقف عند مرحلة): القادة ومدير المنتجات بيشوفوا الكل، والباقي اللي عليهم بس
    const journeyWork = async () => {
      const bs = brands.filter(b => b.modules?.products?.enabled && roleIn(member, b.id, 'products'));
      if (!bs.length) return [];
      const J = await import('./products/journey.js'), out = [];
      await Promise.all(bs.map(async b => {
        const [items, cfgs] = await Promise.all([store.mdocs(b.id, 'products', 'items').catch(() => []), store.mdocs(b.id, 'products', 'config').catch(() => [])]);
        const raw = cfgs.find(x => x.id === 'journey'); if (!raw) return;
        const cfg = J.normalize(raw), all = isLeader(member) || isFollower(member, b.id) || roleIn(member, b.id, 'products') === 'manager';
        for (const t of J.myTasks(cfg, { email: s.email }, [], items.filter(i => !i.deleted && !i.journey?.pending), { all })) {
          const ppl = J.peopleOf(cfg, t.step.id), ret = (t.doc.journey?.steps || {})[t.step.id]?.returned;
          out.push({ kind: 'journey', id: `${b.id}:${t.id}:${t.step.id}`, brandId: b.id, item: t.id, step: t.step, sku: t.doc.sku || '', name: t.doc.name || '', since: t.since, ret: !!ret, people: ppl,
            title: `${t.doc.name || t.doc.sku} ← ${t.step.name}`, who: ppl.map(e => people[e] || cfg.names?.[e] || e.split('@')[0]).join('، ') });
        }
      }));
      return out.sort((a, z) => (z.ret - a.ret) || String(a.since || '').localeCompare(String(z.since || '')));
    };
    // 📋 أو # في الكتابة: كل المهام المفتوحة اللي تخصّك (نزّلتها، أو عليك، أو في فريقك) + شغل رحلة المنتج. تختار واحدة فصاحبها بيتعمله منشن
    const taskPick = async (q = '') => {
      openSel('tpick');
      panel.dataset.kind = 'tpick'; panel.hidden = false;
      if (!taskPick.list) { panel.replaceChildren(h('small', { class: 'muted' }, '⏳ بيحمّل المهام…'));
        const [tt, jj] = await Promise.all([store.call('teamTask', { action: 'open' }).catch(() => []), journeyWork().catch(() => [])]);
        taskPick.list = { tasks: tt || [], journey: jj }; setTimeout(() => { taskPick.list = null; }, 60000); }
      if (panel.dataset.kind !== 'tpick') return;
      const today = new Date().toISOString().slice(0, 10), qq = q.toLowerCase(), hit = t => !qq || [t.title, t.assigneeName, t.assignee, t.who, t.sku].join(' ').toLowerCase().includes(qq);
      const tasks = taskPick.list.tasks.filter(hit).slice(0, 40), jw = taskPick.list.journey.filter(hit).slice(0, 60);
      const clearHash = () => { const pos = input.selectionStart ?? input.value.length, m = input.value.slice(0, pos).match(/(^|\s)#([^\s#]{0,30})$/); if (m) { const st = pos - m[2].length - 1; input.value = input.value.slice(0, st) + input.value.slice(pos); } };
      const mention = em => { const n = em !== s.email && people[em]; if (n) { picked.set(n, em); if (!input.value.includes('@' + n)) input.value = '@' + n + ' ' + input.value; } };
      const done = () => { setCtx(); grow(); panel.hidden = true; input.focus(); };
      const ago = iso => { const d = iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : 0; return d >= 1 ? `من ${d} يوم` : 'النهارده'; };
      panel.replaceChildren(h('div', { class: 'mt-head' }, h('b', {}, '📋 منشن مهمة'), h('button', { class: 'link', onclick: () => { panel.hidden = true; input.focus(); } }, '✕')),
        ...(jw.length ? [h('small', { class: 'mt-brand' }, '🧭 رحلة المنتج'), ...jw.map(t => { const jl = { brandId: t.brandId, module: 'products', tab: 'journey:mine', step: t.step.id, item: t.item, label: t.title.slice(0, 80), icon: t.step.icon || '🏷️' }; return h('button', { class: 'mt-row', onclick: () => {
          clearHash(); t.people.forEach(mention);
          aboutLink = jl; aboutTask = null; aboutMulti = null; done();
        } }, h('span', {}, ck('j:' + t.id, { link: jl, people: t.people }), t.ret ? '↩️ ' : (t.step.icon || '🏷️') + ' ', t.title, h('small', { class: 'muted' }, t.who ? ' · ' + t.who.split('، ').map(x => x.split(' ')[0]).join('، ') : '')),
          h('small', { class: 'pill ' + (t.ret ? 'red' : 'gray') }, t.ret ? 'راجعة بملاحظة' : ago(t.since))); })] : []),
        ...(tasks.length ? [jw.length ? h('small', { class: 'mt-brand' }, '✅ مهام الفريق') : null, ...tasks.map(t => h('button', { class: 'mt-row', onclick: () => {
          clearHash(); mention(t.assignee);
          aboutTask = t; aboutLink = null; aboutMulti = null; done();
        } }, h('span', {}, ck('t:' + t.id, { task: t, people: [t.assignee] }), '📋 ', t.title, h('small', { class: 'muted' }, ' · ', t.assignee === s.email ? 'عليك' : (people[t.assignee] || t.assigneeName || t.assignee).split(' ')[0])),
          t.due ? h('small', { class: 'pill ' + (t.due < today ? 'red' : 'gray') }, t.due < today ? 'متأخرة' : String(t.due).slice(5, 10)) : null))] : []),
        ...(!tasks.length && !jw.length ? [h('small', { class: 'muted' }, q ? 'مفيش مهمة بالاسم ده.' : 'مفيش مهام مفتوحة تخصّك.')] : []), selFoot);
    };
    const hashAt = () => { const pos = input.selectionStart ?? 0, m = input.value.slice(0, pos).match(/(^|\s)#([^\s#]{0,30})$/); if (m) taskPick(m[2]); else if (panel.dataset.kind === 'tpick' && !panel.hidden) panel.hidden = true; };
    input.addEventListener('input', () => { mentionAt(); hashAt(); grow(); });
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') { actId = null; msgs.querySelectorAll('.msg-row.act').forEach(x => x.classList.remove('act')); if (!panel.hidden) panel.hidden = true; else cancelCtx(); return; }
      if (ev.key === 'ArrowUp' && !input.value && !editing) { // سهم لفوق = عدّل آخر رسالة ليك
        const mine = [...last].reverse().find(m => m.from === s.email && !m.deleted && !m.sticker);
        if (mine) { ev.preventDefault(); startEdit(mine); } return;
      }
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
        if (panel.dataset.kind === 'mention' && !panel.hidden) { ev.preventDefault(); panel.querySelector('button')?.click(); return; }
        ev.preventDefault(); send();
      }
    });
    // مرفقات: زرار 📎، أو لزق صورة، أو سحبها على المحادثة
    const fileIn = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { sendFiles([...fileIn.files]); fileIn.value = ''; } });
    // سحب وإفلات: اسحب صور أو ملفات من الجهاز على المحادثة فتتبعت
    const hasFiles = ev => [...(ev.dataTransfer?.types || [])].includes('Files');
    let dragN = 0;
    pane.ondragenter = ev => { if (!hasFiles(ev)) return; ev.preventDefault(); dragN++; pane.classList.add('drop'); };
    pane.ondragover = ev => { if (hasFiles(ev)) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; } };
    pane.ondragleave = () => { if (--dragN <= 0) { dragN = 0; pane.classList.remove('drop'); } };
    pane.ondrop = ev => { if (!hasFiles(ev)) return; ev.preventDefault(); dragN = 0; pane.classList.remove('drop'); const fs = [...ev.dataTransfer.files]; if (fs.length) sendFiles(fs); };
    // الرفع نفسه: الكلام بيتبعت مع أول ملف
    const upload = async (files, caption = '') => {
      for (const [n, f] of files.slice(0, 10).entries()) {
        alertBox.textContent = `⏳ بيرفع ${f.name}…`;
        try {
          const file = await store.chatUpload(id, f);
          await post(n === 0 ? caption : '', { file });
          alertBox.textContent = '';
        } catch (err) { fail(err); break; }
      }
    };
    // 🖼️ قبل ما تتبعت (زي واتساب): معاينة كبيرة، تشيل اللي مش عايزه، وتكتب كلام معاها
    const sendFiles = files => {
      files = files.slice(0, 10); if (!files.length || !write) return;
      document.querySelector('.send-view')?.remove();
      const urls = files.map(f => /^image\//.test(f.type) ? URL.createObjectURL(f) : null);
      let i = 0;
      const stage = h('div', { class: 'iv-stage' }), strip = h('div', { class: 'sv-strip' });
      const cap = h('textarea', { class: 'sv-cap', rows: 1, maxlength: 4000, placeholder: 'اكتب كلام مع الصورة…', onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover:hover)').matches) { e.preventDefault(); go(); } } });
      cap.value = input.value.trim();
      const done = () => { urls.forEach(u => u && URL.revokeObjectURL(u)); view.remove(); document.removeEventListener('keydown', key); };
      const key = e => { if (e.key === 'Escape') done(); };
      const go = () => { const c = cap.value.trim(), fs = files.slice(); done(); if (c && c === input.value.trim()) { input.value = ''; grow(); } upload(fs, c); };
      const paint = () => {
        if (!files.length) return done();
        i = Math.min(i, files.length - 1); const f = files[i];
        stage.replaceChildren(urls[i] ? h('img', { class: 'iv-img', src: urls[i], alt: f.name })
          : h('div', { class: 'sv-file' }, h('div', { class: 'big' }, fileIcon(f.type)), h('b', {}, f.name), h('small', {}, fmtSize(f.size || 0))));
        strip.hidden = files.length < 2;
        strip.replaceChildren(...files.map((x, n) => h('div', { class: 'sv-th' + (n === i ? ' on' : ''), onclick: () => { i = n; paint(); } },
          urls[n] ? h('img', { src: urls[n], alt: '' }) : h('span', {}, fileIcon(x.type)),
          h('button', { class: 'sv-x', title: 'شيلها', onclick: ev => { ev.stopPropagation(); if (urls[n]) URL.revokeObjectURL(urls[n]); files.splice(n, 1); urls.splice(n, 1); paint(); } }, '✕'))));
        sendB.textContent = files.length > 1 ? `➤ ${files.length}` : '➤';
      };
      const sendB = h('button', { class: 'sv-send', title: 'ابعت', onclick: go }, '➤');
      const view = h('div', { class: 'img-view send-view', role: 'dialog', 'aria-label': 'ابعت' },
        h('div', { class: 'iv-head' }, h('button', { class: 'iv-btn', title: 'إلغاء', onclick: done }, '✕'), h('div', { class: 'iv-who' }, h('b', {}, 'ابعت لـ ' + (e.name || 'المحادثة')))),
        stage, strip, h('div', { class: 'sv-foot' }, cap, sendB));
      layer().append(view); document.addEventListener('keydown', key); paint();
      if (matchMedia('(hover:hover)').matches) cap.focus();
    };
    // 🎤 رسالة صوتية: دوسة تبدأ، وبعدين «ابعت» أو «إلغاء» (حد أقصى 5 دقايق)
    let rec = null;
    const recTime = h('b', {}, '0:00'), recBar = h('div', { class: 'chat-rec', hidden: true },
      h('span', { class: 'rec-dot' }), h('span', {}, 'بيسجّل '), recTime,
      h('button', { class: 'btn small', onclick: () => stopRec(false) }, '✕ إلغاء'),
      h('button', { class: 'btn small primary', onclick: () => stopRec(true) }, '➤ ابعت'));
    const fmtDur = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
    const startRec = async () => {
      if (rec) return;
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return fail(new Error('المتصفح ده مش بيدعم تسجيل الصوت.'));
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch { return fail(new Error('لازم تسمح للمتصفح يستخدم المايك (من علامة القفل جنب اللينك).')); }
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
      const mr = new MediaRecorder(stream, type ? { mimeType: type } : {}), chunks = [], t0 = Date.now();
      rec = { mr, stream, send: false, tick: setInterval(() => { const sec = (Date.now() - t0) / 1000; recTime.textContent = fmtDur(sec); if (sec >= 300) stopRec(true); }, 250) };
      mr.ondataavailable = ev => ev.data?.size && chunks.push(ev.data);
      mr.onstop = async () => {
        const r = rec; rec = null; clearInterval(r.tick); r.stream.getTracks().forEach(t => t.stop());
        recBar.hidden = true; inputRow.hidden = false;
        const dur = Math.round((Date.now() - t0) / 1000);
        if (!r.send || dur < 1 || !chunks.length) return;
        const mime = (mr.mimeType || type || 'audio/webm').split(';')[0], ext = /mp4/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm';
        alertBox.textContent = '⏳ بيبعت الرسالة الصوتية…';
        try {
          const file = await store.chatUpload(id, new File(chunks, `voice-${Date.now()}.${ext}`, { type: mime }));
          await post('', { file: { ...file, dur } }); alertBox.textContent = '';
        } catch (err) { fail(err); }
      };
      mr.start(1000); recTime.textContent = '0:00'; recBar.hidden = false; inputRow.hidden = true;
    };
    const stopRec = send => { if (!rec) return; rec.send = send; rec.mr.state !== 'inactive' ? rec.mr.stop() : rec.mr.onstop(); };
    input.addEventListener('paste', ev => { const fs = [...(ev.clipboardData?.files || [])]; if (fs.length) { ev.preventDefault(); sendFiles(fs); } });
    const startEdit = m => { replyTo = null; editing = m; input.value = m.text; setCtx(); grow(); input.focus(); };
    const startReply = m => { if (!write) return; editing = null; replyTo = m; setCtx(); input.focus(); };
    // 📎 زي واتساب: كل الإضافات في لوحة واحدة (ملف، كاميرا، ستيكر، مهمة، رحلة، مكتبة، منشن)
    const hasJourney = brands.some(b => b.modules?.products?.enabled && roleIn(member, b.id, 'products'));
    const camIn = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: () => { sendFiles([...camIn.files]); camIn.value = ''; } });
    const attItem = (icon, label, color, run) => h('button', { class: 'att', onclick: () => { panel.hidden = true; run(); } }, h('span', { class: 'att-ic', style: { background: color } }, icon), h('small', {}, label));
    const attachPanel = () => {
      if (!panel.hidden && panel.dataset.kind === 'attach') { panel.hidden = true; return; }
      panel.dataset.kind = 'attach'; panel.hidden = false;
      panel.replaceChildren(h('div', { class: 'att-grid' },
        attItem('📄', 'ملف أو صورة', '#7f66ff', () => fileIn.click()),
        attItem('📷', 'كاميرا', '#ff2e74', () => camIn.click()),
        attItem('🎭', 'ستيكر', '#ffbc38', () => showPanel('sticker')),
        attItem('📝', 'تودو', '#0f9d58', async () => { const typed = input.value; if (await makeTodo(typed) && typed && input.value === typed) { input.value = ''; grow(); } }),
        attItem('📋', 'مهمة', '#00a884', () => taskPick()),
        hasJourney ? attItem('🧭', 'رحلة المنتج', '#02a698', () => stagesPick()) : null,
        libBrands.length ? attItem('📁', 'المكتبة', '#5157ae', () => libPick()) : null,
        !isDm && !id.startsWith('me~') ? attItem('📊', 'استطلاع', '#ff7a00', () => pollForm()) : null,
        attItem('@', 'منشن', '#009de2', () => { insert(input.value && !/\s$/.test(input.value) ? ' @' : '@'); mentionAt(); })));
    };
    const pill = h('div', { class: 'chat-pill' },
      h('button', { class: 'link pill-ic', title: 'إيموجي', onclick: () => showPanel('emoji') }, '😊'),
      input,
      h('button', { class: 'link pill-ic', title: 'إرفاق: ملف، ستيكر، تودو، مهمة، منشن…', onclick: () => attachPanel() }, '📎'),
      h('button', { class: 'link pill-ic cam', title: 'صورة من الكاميرا', onclick: () => camIn.click() }, '📷'));
    const mute = h('button', { class: 'link', title: muted ? 'شغّل الإشعارات' : 'اكتم الإشعارات', onclick: async () => {
      const cur = chatState().prefs.muted || [];
      await store.setChatPrefs(s.email, { muted: muted ? cur.filter(x => x !== id) : [...cur, id] });
      openChat(id);
    } }, muted ? '🔕' : '🔔');
    const edit = e.group === 'جروبات' && (e.doc?.createdBy === s.email || boss)
      ? h('button', { class: 'link', title: 'الأعضاء', onclick: () => groupForm(e) }, '✏️') : null;
    // شات مهمة أو قطعة: شريط الشغل تحت الاسم (الصورة والمرحلة والميعاد والاعتماد)، وجوه الكارت البنود بس بتتعلّم من الرسايل
    const bar = embed || !(e.piece || e.task) ? null : talkBar({ store, member, user }, { ...e, id }); bar?.el.addEventListener('ready', () => { if (msgs.isConnected) paint(); });
    // بحث جوه المحادثة
    const findBox = h('input', { type: 'search', class: 'chat-find', placeholder: 'دوّر في الرسايل…', hidden: true, oninput: () => { filter = findBox.value.trim().toLowerCase(); paint(); } });
    const findBtn = h('button', { class: 'link', title: 'دوّر في الرسايل', onclick: () => { findBox.hidden = !findBox.hidden; if (findBox.hidden) { findBox.value = ''; filter = ''; paint(); } else findBox.focus(); } }, '🔍');
    const sub = id.startsWith('me~') ? 'تذكير مهامك وتصعيد المتأخر' : isDm ? 'رسالة خاصة' : e.group === 'جروبات' || e.task ? `${e.meet ? (e.doc?.meetAt ? '📅 ' + meetDate(e.doc.meetAt.toDate?.() || new Date(e.doc.meetAt)) + ' · ' : 'اجتماع · ') : ''}${e.doc?.members?.length || ''} عضو` : e.group === 'الأقسام' ? 'فريق القسم · ' + (e.brandName || '') : id === 'all' ? 'أخبار المنصة لكل الفريق' : 'كل فريق البراند';
    const toBottom = h('button', { class: 'chat-down', hidden: true, title: 'لآخر رسالة', onclick: () => { msgs.scrollTo({ top: msgs.scrollHeight, behavior: 'smooth' }); } }, '⌄');
    syncSend();
    // صورة حمّلت متأخر بتطوّل الشات: لو كان على آخر رسالة يفضل عليها
    let stick = true; msgs.addEventListener('load', () => { if (stick && !filter) msgs.scrollTop = msgs.scrollHeight; }, true);
    msgs.addEventListener('scroll', () => { stick = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80; closeMenu(); toBottom.hidden = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 200; });
    // 📋 في الخاص: المهام المفتوحة اللي نزّلتها للشخص ده، وزرار «⏰ فكّره» لكل واحدة
    const tasksPanel = async () => {
      if (!panel.hidden && panel.dataset.kind === 'tasks') { panel.hidden = true; return; }
      panel.dataset.kind = 'tasks'; panel.hidden = false; panel.replaceChildren(h('small', { class: 'muted' }, 'بيحمّل…'));
      try {
        const list = (await store.call('teamTask', { action: 'mine' })).filter(t => t.assignee === e.dm && !t.done && !t.cancelled);
        panel.replaceChildren(...(list.length ? list.map(t => { const b = h('button', { class: 'pill' }, '⏰ فكّره'), st = h('small', { class: 'muted' });
          b.onclick = async () => { b.disabled = true; try { await store.call('teamTask', { action: 'remind', id: t.id }); st.textContent = ' ✓ اتبعت'; } catch (err) { st.textContent = ' ⚠️ ' + errText(err); b.disabled = false; } };
          return h('div', { class: 'tk-row' }, h('span', {}, '📋 ', t.title, t.due ? h('small', { class: 'muted' }, ` · ${t.due}`) : null), b, st); })
          : [h('small', { class: 'muted' }, 'مفيش مهام مفتوحة نزّلتهاله.')]));
      } catch (err) { panel.replaceChildren(h('small', {}, '⚠️ ' + errText(err))); }
    };
    const canPinHere = isDm || e.group === 'جروبات' || !!e.task || isLeader(member);
    const pinBar = h('div', { class: 'chat-pin', hidden: true });
    const drawPin = () => {
      const p = find(id)?.doc?.pinned;
      pinBar.hidden = !p;
      if (!p) return pinBar.replaceChildren();
      pinBar.replaceChildren(h('a', { class: 'q', onclick: () => jump(p.id) }, h('b', {}, '📌 مثبّتة · ' + p.name), h('small', {}, p.text)),
        canPinHere ? h('button', { class: 'link', title: 'شيل التثبيت', onclick: () => store.chatAct(id, p.id, 'unpin').catch(fail) }, '✕') : null);
    };
    // ℹ️ معلومات المحادثة (زي واتساب): الوسائط، الملفات، اللينكات، المميزة، الأعضاء، والمخفية عندك
    const infoPanel = (tab = 'media') => {
      pane.querySelector('.chat-info')?.remove();
      const all = last.filter(m => !m.deleted);
      const imgs = all.filter(m => /^image\//.test(m.file?.type || '')), files = all.filter(m => m.file && !/^image\//.test(m.file.type || ''));
      const links = all.flatMap(m => (String(m.text || '').match(URL_RE) || []).map(u => ({ u, m })));
      const stars = all.filter(isStar), hid = hiddenHere(), hidMsgs = last.filter(m => hid.includes(m.id));
      const members = e.doc?.members || (isDm ? id.split('~').slice(1) : here ? [...here] : []);
      const tabs = [['media', `🖼️ الوسائط (${imgs.length})`], ['files', `📎 الملفات (${files.length})`], ['links', `🔗 اللينكات (${links.length})`], ['star', `⭐ المميزة (${stars.length})`], members.length ? ['people', `👥 الأعضاء (${members.length})`] : null, hid.length ? ['hidden', `🙈 مخفية عندك (${hid.length})`] : null].filter(Boolean);
      const go = mid => { box.remove(); jump(mid); };
      const row = (m, child) => h('button', { class: 'ci-row', onclick: () => go(m.id) }, child, h('small', { class: 'muted' }, (m.name || '') + ' · ' + listTime(m.at)));
      const body = tab === 'media' ? (imgs.length ? h('div', { class: 'ci-grid' }, imgs.map(m => h('a', { href: m.file.url, target: '_blank', rel: 'noopener' }, h('img', { src: m.file.url, loading: 'lazy', alt: '' })))) : h('p', { class: 'muted small' }, 'مفيش صور لسه.'))
        : tab === 'files' ? (files.length ? files.map(m => h('a', { class: 'ci-row', href: m.file.url, target: '_blank', rel: 'noopener' }, h('span', {}, /^audio\//.test(m.file.type) ? '🎤 رسالة صوتية' : fileIcon(m.file.type) + ' ' + m.file.name), h('small', { class: 'muted' }, (m.name || '') + ' · ' + listTime(m.at)))) : h('p', { class: 'muted small' }, 'مفيش ملفات لسه.'))
        : tab === 'links' ? (links.length ? links.map(({ u, m }) => h('a', { class: 'ci-row', href: u, target: '_blank', rel: 'noopener' }, h('span', { dir: 'ltr', class: 'ci-url' }, u), h('small', { class: 'muted' }, (m.name || '') + ' · ' + listTime(m.at)))) : h('p', { class: 'muted small' }, 'مفيش لينكات لسه.'))
        : tab === 'star' ? (stars.length ? stars.map(m => row(m, h('span', {}, '⭐ ', m.text || m.file?.name || '📎'))) : h('p', { class: 'muted small' }, 'مفيش رسايل مميزة هنا. اضغط مطوّل على رسالة واختار ⭐.'))
        : tab === 'people' ? [...members].sort((a, b) => isOn(b) - isOn(a) || String(pres[b]?.seen || '').localeCompare(String(pres[a]?.seen || ''))).map(em => h('div', { class: 'ci-row' }, h('span', { class: 'chat-person' }, pav(people[em] || em, em), h('span', {}, people[em] || em.split('@')[0], em !== s.email && lastSeenText(em) ? h('small', { class: 'muted seen-at' + (isOn(em) ? ' on' : '') }, lastSeenText(em)) : null)), em !== s.email && !isDm ? h('button', { class: 'pill', onclick: () => { box.remove(); openChat('dm~' + [s.email, em].sort().join('~')); } }, '✉️ خاص') : null))
        : h('div', {}, h('button', { class: 'btn small', onclick: () => { savePrefs({ hidden: { [id]: [] } }); box.remove(); note('↩️ رجعت كل الرسايل المخفية'); } }, '↩️ رجّع الكل'), hidMsgs.map(m => h('div', { class: 'ci-row' }, h('span', {}, m.text || m.file?.name || '📎'), h('button', { class: 'pill', onclick: () => { savePrefs({ hidden: { [id]: hid.filter(x => x !== m.id) } }); box.remove(); } }, 'رجّعها'))));
      const box = h('div', { class: 'chat-info' },
        h('div', { class: 'fwd-head' }, h('button', { class: 'link', title: 'اقفل', onclick: () => box.remove() }, '✕'), h('b', {}, 'ℹ️ ' + e.name)),
        h('div', { class: 'ci-tabs' }, tabs.map(([k, t]) => h('button', { class: 'chat-chip' + (k === tab ? ' on' : ''), onclick: () => infoPanel(k) }, t))),
        h('div', { class: 'ci-body' }, body));
      pane.append(box);
    };
    const jump = mid => { const t = msgs.querySelector(`[data-id="${CSS.escape(mid)}"]`); if (!t) return fail(new Error('الرسالة قديمة ومش ظاهرة هنا.')); t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1200); };
    // سحب ملفات على المحادثة
    pane.ondragover = ev => { if ([...(ev.dataTransfer?.types || [])].includes('Files')) { ev.preventDefault(); pane.classList.add('drop'); } };
    pane.ondragleave = ev => { if (!pane.contains(ev.relatedTarget)) pane.classList.remove('drop'); };
    const inputRow = h('div', { class: 'chat-input' }, pill, sendBtn, fileIn, camIn);
    pane.ondrop = ev => { ev.preventDefault(); pane.classList.remove('drop'); const fs = [...(ev.dataTransfer?.files || [])]; if (fs.length) sendFiles(fs); };
    // 📞 مكالمة المحادثة: لو فيه رنة من آخر ساعة بندخل عليها من غير رنة جديدة (ومن جوه تقدر ترن تاني لو لقيت نفسك لوحدك)
    const callTitle = () => { const x = find(id) || e; return x.full || x.name; }; // وقت الضغطة: أسماء الخاص بتتحمّل بعد فتح المحادثة
    const liveCall = () => isDm ? null : last.find(m => isCallMsg(m) && Date.now() - new Date(m.at) < 3600e3); // الخاص = اتصال عادي: كل ضغطة رنة
    const callBtn = embed || id === 'all' || id.startsWith('me~') ? null : h('button', { class: 'link chat-call', onclick: () => { const m = liveCall(); m ? joinCall(callRoom(m, id), callName(m, callTitle()), { pre: true }) : startCall(id, callTitle(), { meet: !!e.meet }); } });
    const paintCall = () => { if (!callBtn) return; const on = callNow() === id; callBtn.textContent = on ? '📞 في المكالمة' : '📞'; callBtn.title = on ? 'افتح المكالمة' : 'مكالمة صوت وصورة مع أعضاء المحادثة'; callBtn.classList.toggle('on', on); };
    paintCall(); offCall?.(); offCall = onCallChange(() => { if (active === id && callBtn?.isConnected) { paintCall(); paint(); } });
    // تحت الاسم: في الخاص «متصل دلوقتي / آخر ظهور»، وفي الجروب والغرفة عدد اللي فاتحين (ضغطة = الأعضاء)
    const headAv = e.dm ? pav(e.name, e.dm) : avatar(e.name, e.id, e.icon);
    const subEl = h('small', { class: 'muted' }, sub);
    const onlineHere = () => here ? [...here].filter(isOn) : [];
    // ✍️ «بيكتب…»: اللي علامته من أقل من 8 ثواني (العلامة بتتجدد كل 4 ثواني وهو بيكتب)
    let typers = [], lastTyped = 0;
    const typingNames = () => typers.filter(t => t.email !== s.email && Date.now() - t.at < 8000).map(t => (w => w.slice(0, /^(أبو|ابو|أم|ام|عبد)$/.test(w[0]) ? 2 : 1).join(' '))(String(people[t.email] || t.email.split('@')[0]).split(' ')));
    const paintSub = () => {
      const tn = id.startsWith('me~') ? [] : typingNames();
      subEl.classList.toggle('typing', !!tn.length);
      if (tn.length) { subEl.textContent = e.dm ? '✍️ بيكتب…' : `✍️ ${tn.slice(0, 2).join(' و')}${tn.length > 2 ? ' وغيرهم' : ''} ${tn.length > 1 ? 'بيكتبوا' : 'بيكتب'}…`; return; }
      if (e.dm) { const t = lastSeenText(e.dm); subEl.textContent = t || sub; subEl.classList.toggle('on', isOn(e.dm)); headAv.classList.toggle('on', isOn(e.dm)); return; }
      if (id.startsWith('me~')) return;
      const n = onlineHere().length; subEl.replaceChildren(sub, n ? h('span', { class: 'sub-on', title: 'مين فاتح دلوقتي', onclick: ev => { ev.stopPropagation(); infoPanel('people'); } }, ` · 🟢 ${n} فاتح`) : '');
    };
    onPres = () => { if (active === id) paintSub(); };
    if (!id.startsWith('me~') && !embed) offTyping = store.watchTyping(id, l => { if (active !== id) return; typers = l; paintSub(); clearTimeout(paintSub.t); paintSub.t = setTimeout(() => active === id && paintSub(), 8200); });
    const setTyping = on => {
      if (on) { if (Date.now() - lastTyped < 4000) return; lastTyped = Date.now(); } else { if (!lastTyped) return; lastTyped = 0; }
      store.chatTyping(id, s.email, on).catch(() => {});
    };
    stopTyping = () => setTyping(false);
    if (!id.startsWith('me~')) input.addEventListener('input', () => setTyping(!!input.value.trim() && !editing)); // من غير isConnected: الناس ممكن ترجع قبل ما الشاشة تتركّب
    const head = h('div', { class: 'chat-head' }, h('button', { class: 'link chat-back', onclick: () => openChat('') }, '→'),
        headAv,
        h('span', { class: 'chat-title', title: 'معلومات المحادثة: الوسائط والملفات واللينكات والأعضاء', onclick: () => infoPanel() }, h('b', {}, e.name), subEl),
        h('span', { class: 'chat-head-tools' }, callBtn, isDm && isLeader(member) ? h('button', { class: 'link', title: 'مهامه اللي نزّلتها (فكّره)', onclick: () => tasksPanel() }, '📋') : null, findBtn, edit, mute));
    paintSub();
    pane.replaceChildren(head, selHead,
      bar?.el || '', pinBar, findBox, h('div', { class: 'chat-body' }, msgs, toBottom), panel, ctxBar, editBar || '',
      recBar, write ? inputRow : h('div', { class: 'chat-ro' }, closed ? '🔒 ' + closed : '📰 الأخبار للقراية بس. لو عندك رد اكتبه في شات البراند.'), alertBox, noteBox, thr);

    // كارت مهمة (تذكير/تصعيد): صاحبها يقفلها، واللي نزّلها أو القائد يفكّره
    // حالة كل مهمة بآخر كارت ليها في المحادثة (الأحدث بيكسب) + اللي اتعمل من هنا
    const taskLive = new Map(), taskLast = new Map();
    const speedBtn = () => { const b = h('button', { class: 'aud-speed', title: 'سرعة التشغيل', onclick: ev => { ev.stopPropagation(); const a = b.parentNode.querySelector('audio'), r = { 1: 1.5, 1.5: 2, 2: 1 }[a.playbackRate] || 1; a.playbackRate = r; b.textContent = r + 'x'; } }, '1x'); return b; };
    const fileEl = f => /^audio\//.test(f.type) ? h('div', { class: 'msg-audio' }, h('span', {}, '🎤'), h('audio', { controls: true, preload: 'metadata', src: f.url }), speedBtn(), f.dur ? h('small', { class: 'muted' }, fmtDur(f.dur)) : null)
      : /^image\//.test(f.type) ? h('a', { class: 'msg-img', href: f.url, target: '_blank', rel: 'noopener', onclick: ev => { if (selIds.size || ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); viewImg(f.url); } }, h('img', { src: f.url, alt: f.name, loading: 'lazy', style: f.w ? { aspectRatio: `${f.w} / ${f.h}` } : null }))
      : h('a', { class: 'msg-file', href: f.url, target: '_blank', rel: 'noopener', download: f.name, onclick: ev => { if (selIds.size || ev.ctrlKey || ev.metaKey || ev.target.closest('.dl')) return; ev.preventDefault(); viewFile(f); } },
          h('span', { class: 'fi' }, fileIcon(f.type)), h('span', {}, h('b', {}, f.name), h('small', {}, fmtSize(f.size || 0))),
          h('span', { class: 'dl', title: 'نزّل' }, '⬇'));
    const taskCardEl = (m, fileEl) => {
      const t = m.task, mineT = t.assignee === s.email, msgEl = h('small', { class: 'muted' });
      const live = taskLive.get(t.id), last = taskLast.get(t.id) === m.id, st = (last && live?.mid === m.id && live.st) || t.state || 'open'; // كارت أجدد بيلغي اللي اتعمل من هنا
      const setLive = v => { taskLive.set(t.id, { mid: m.id, st: v }); paint(); };
      const run = async (btn, data, ok, next, bar) => { btn.disabled = true; try { const r = await store.call('teamTask', data); msgEl.textContent = ok; if (next && taskLast.get(t.id) === m.id) taskLive.set(t.id, { mid: m.id, st: next }); if (bar) { paint(); bar(store, t, data.action === 'done' ? () => setLive('open') : async () => { try { setLive((await store.call('taskFile', { action: 'get', id: t.id })).approvedAt ? 'approved' : 'done'); } catch { /* الكارت بيتحدّث لوحده */ } }, r); return; } btn.parentNode?.querySelectorAll('button').forEach(b => b.disabled = true); } catch (err) { msgEl.textContent = '⚠️ ' + errText(err); btn.disabled = false; } };
      const done = h('button', { class: 'pill', onclick: async ev => { ev.stopPropagation(); const note = await uiPrompt('تحب تكتب ملاحظة للي نزّلها؟ اختياري، والصور والملفات بتترفع على كارت المهمة في «صفحتي».', '', { long: true, ok: '✓ خلصت' }); if (note !== null) run(done, { action: 'done', id: t.id, note }, '✓ اتقفلت، وكارت «خلّصت» راحله.', 'done', doneToast); } }, '✓ خلصت');
      const nudge = h('button', { class: 'pill', onclick: ev => { ev.stopPropagation(); run(nudge, { action: 'remind', id: t.id }, '⏰ اتبعتله تذكير.'); } }, '⏰ فكّره');
      const ok = h('button', { class: 'pill ok', onclick: ev => { ev.stopPropagation(); run(ok, { action: 'approve', id: t.id }, '👍 اتعتمدت وهو اتبلّغ.', 'approved', approved); } }, '👍 اعتمد');
      const redo = h('button', { class: 'pill warn', onclick: async ev => { ev.stopPropagation(); redo.disabled = true; const files = t.files ? (await store.call('taskFile', { action: 'get', id: t.id }).catch(() => ({}))).files : []; redo.disabled = false; const ask = await askChanges(files || []); if (ask) run(redo, { action: 'rework', id: t.id, ...ask }, '↩️ رجعتله للتعديل.', 'open'); } }, '↩️ محتاج تعديل');
      const back = reopenBtn(store, t, () => setLive('open'), 'pill');
      const undoOk = st === 'approved' && canUnapprove({ approvedAt: m.at, approvedBy: m.from, by: t.by }, s.email) ? unapproveBtn(store, t, () => setLive('done'), 'pill') : null; // كارت الاعتماد نفسه فيه مين اعتمد وامتى
      const judge = !mineT && (t.by === s.email || isLeader(member));
      return h('div', { class: 'msg-task' },
        fileEl || null,
        m.text ? h('div', { class: 'msg-text' }, msgBody(m, people)) : null,
        h('div', { class: 'tcard st-' + st }, h('b', {}, '📋 ', t.title),
          h('small', { class: 'muted' }, [st === 'approved' ? '👍 اتعتمدت' : st === 'done' ? '✅ خلصت · مستنية اعتماد' : null, t.due && st === 'open' ? `آخر ميعاد ${t.due}` : null, !mineT && t.assigneeName ? `مع ${t.assigneeName}` : null, t.byName && t.by !== s.email ? `من ${t.byName}` : null].filter(Boolean).join(' · ')),
          h('span', { class: 'chips' },
            st !== 'open' && t.files ? h('button', { class: 'pill', onclick: ev => { ev.stopPropagation(); openTask(t); } }, `🖼️ شوف الشغل (${t.files})`) : null,
            mineT && st === 'open' && last ? done : null,
            mineT && st === 'done' && last ? back : null,
            judge && st === 'done' && last ? [ok, redo] : null,
            last ? undoOk : null,
            !mineT && st === 'open' && canNudge(member) && last ? nudge : null,
            st !== 'approved' && (mineT ? t.by && t.by !== 'system' : t.assignee) && !id.startsWith('dm~') ? h('button', { class: 'pill', onclick: ev => { ev.stopPropagation(); chatAboutTask(t, ev); } }, '💬 كلّمه') : null,
            h('button', { type: 'button', class: 'pill', onclick: ev => { ev.stopPropagation(); openTask(t); } }, 'افتح')),
          msgEl));
    };
    // لينك مكان الشغل: بيفتح القسم على التاب والمرحلة (رحلة المنتج ← «مطلوب مني» عند الجزء ده)
    const linkChip = l => h('a', { class: 'msg-link', href: `#/${l.brandId}/${l.module}`, onclick: () => { if (l.tab) sessionStorage.setItem('mahal_tab', l.tab); if (l.step) sessionStorage.setItem('mahal_jstep', l.step); if (l.item) sessionStorage.setItem('mahal_jitem', `${l.item}:${l.step || ''}`); if (l.lib) sessionStorage.setItem('mahal_lib', JSON.stringify(l.lib)); } },
      h('span', {}, l.icon || '🔗'), h('b', {}, l.label), h('small', {}, 'افتح ←'));
    // ── زي واتساب: ضغطة مطوّلة = تحديد الرسالة وشريط أوامر فوق، وكليك يمين (أو ⌄) = قايمة الرسالة ──
    const selIds = new Map(); // id → الرسالة
    const note = t => { noteBox.textContent = t; noteBox.hidden = false; clearTimeout(note.t); note.t = setTimeout(() => { noteBox.hidden = true; }, 2200); };
    const canDel = m => !m.deleted && (m.from === s.email || boss);
    const canEdit = m => m.from === s.email && !m.deleted && !m.sticker && !m.task && !m.tasks && !m.work && Date.now() - new Date(m.at) < 7 * 86400000;
    const canFwd = m => !m.deleted && (m.sticker || m.text || m.file || m.link || m.links?.length || m.task);
    const copyMsgs = list => { const l = list.filter(m => m.text); if (!l.length) return; navigator.clipboard?.writeText(l.map(m => l.length > 1 ? `${m.name}: ${m.text}` : m.text).join('\n')).then(() => note(l.length > 1 ? `📋 اتنسخت ${l.length} رسايل` : '📋 اتنسخت'), () => {}); };
    const delMsgs = async list => {
      if (!list.length || !(await uiConfirm(list.length > 1 ? `تمسح ${list.length} رسايل عند الكل؟` : 'تمسح الرسالة دي عند الكل؟', { ok: 'امسح عند الكل', danger: true }))) return;
      for (const m of list) await act(m, 'delete');
    };
    // ⭐ تمييز (بيتحفظ عندك بس، وتلاقيه في «⭐ المميزة» فوق قايمة المحادثات)
    const isStar = m => (prefs().starred || []).some(x => x.chat === id && x.id === m.id);
    const toggleStar = list => {
      const cur = prefs().starred || [], allOn = list.every(isStar);
      const rest = cur.filter(x => !(x.chat === id && list.some(m => m.id === x.id)));
      savePrefs({ starred: allOn ? rest : [...rest, ...list.map(m => ({ chat: id, id: m.id, name: m.name || '', text: (m.sticker ? '🎭 ستيكر' : m.text || m.file?.name || m.task?.title || '').slice(0, 140), at: m.at }))] });
      note(allOn ? '✩ اتشال التمييز' : '⭐ اتميّزت');
    };
    // 🙈 امسح عندي بس: بتختفي من عندك، وترجع من «معلومات المحادثة» أو «تراجع»
    const hiddenHere = () => prefs().hidden?.[id] || [];
    const hideMsgs = list => {
      const before = hiddenHere();
      savePrefs({ hidden: { [id]: [...new Set([...before, ...list.map(m => m.id)])] } });
      undoToast(list.length > 1 ? `🙈 اتمسحت ${list.length} رسايل عندك` : '🙈 اتمسحت عندك بس', () => store.setChatPrefs(s.email, { hidden: { [id]: before } }));
    };
    // 👤 رد خاص على رسالة في جروب/قناة: بيفتح الخاص مع صاحبها والاقتباس معاك
    const replyPrivately = m => {
      const dm = 'dm~' + [s.email, m.from].sort().join('~');
      sessionStorage.setItem('mahal_chat_reply', JSON.stringify({ chat: dm, from: { chat: id, id: m.id, where: e.name }, q: { name: m.name, text: m.sticker ? '🎭 ستيكر' : (m.text || m.file?.name || '').slice(0, 120) } }));
      openChat(dm);
    };
    const seenInfo = m => uiAlert(seenBy(m).length ? 'شافها: ' + seenBy(m).join('، ') : 'لسه محدش شافها.', { title: '👁 مين شاف رسالتك' });
    // كل اللي ينفع يتعمل في رسالة (القايمة وشريط التحديد بياخدوا منها)
    const actions = (m, inThr) => m.deleted ? [] : [
      write && !inThr && { k: 'reply', icon: '↩️', label: 'رد', run: () => startReply(m) },
      write && !inThr && !m.thread && { k: 'thread', icon: '🧵', label: 'رد في موضوع', run: () => openThread(m) },
      !inThr && !isDm && m.from !== s.email && m.from !== 'system' && { k: 'private', icon: '👤', label: 'رد خاص', run: () => replyPrivately(m) },
      canFwd(m) && { k: 'fwd', icon: '↪️', label: 'تحويل', run: () => forwardPick([m]) },
      { k: 'star', icon: isStar(m) ? '✩' : '⭐', label: isStar(m) ? 'شيل التمييز' : 'تمييز', run: () => toggleStar([m]) },
      !id.startsWith('me~') && { k: 'remind', icon: '⏰', label: 'فكّرني بيها', run: () => remindPick(m) },
      m.text && { k: 'copy', icon: '📋', label: 'نسخ', run: () => copyMsgs([m]) },
      canPinHere && !inThr && { k: 'pin', icon: '📌', label: 'تثبيت', run: () => act(m, 'pin') },
      write && canEdit(m) && { k: 'edit', icon: '✏️', label: 'تعديل', run: () => startEdit(m) },
      m.text && !m.tasks && { k: 'todo', icon: '📝', label: 'ضيفها للتودو', run: () => makeTodo(m.text) },
      isLeader(member) && !m.sticker && { k: 'task', icon: '✅', label: 'اعملها مهمة', run: () => toTask(m) },
      m.from === s.email && !isDm && !inThr && { k: 'info', icon: 'ℹ️', label: 'مين شافها', run: () => seenInfo(m) },
      !inThr && { k: 'select', icon: '☑️', label: 'تحديد', run: () => selToggle(m) },
      { k: 'hide', icon: '🙈', label: 'امسح عندي بس', run: () => hideMsgs([m]) },
      canDel(m) && { k: 'del', icon: '🗑️', label: 'مسح عند الكل', danger: true, run: () => delMsgs([m]) },
    ].filter(Boolean);
    // القايمة: تفاعلات فوق + الأوامر (زي واتساب ويب)
    let menuEl = null;
    const closeMenu = () => { menuEl?.remove(); menuEl = null; };
    const openMenu = (m, inThr, x, y, only = null) => {
      closeMenu(); if (m.deleted) return;
      const list = actions(m, inThr).filter(a => !only || only.includes(a.k));
      menuEl = h('div', { class: 'msg-menu', role: 'menu' },
        only ? null : h('div', { class: 'mm-reacts' }, REACTIONS.map(r => h('button', { class: (m.reactions?.[r] || []).includes(s.email) ? 'on' : '', title: 'تفاعل', onclick: () => { closeMenu(); act(m, 'react', { emoji: r }); } }, r))),
        list.map(a => h('button', { class: 'mm-row' + (a.danger ? ' danger' : ''), role: 'menuitem', onclick: () => { closeMenu(); a.run(); } }, h('span', {}, a.icon), a.label)));
      layer().append(menuEl);
      const r = menuEl.getBoundingClientRect(), W = innerWidth, H = innerHeight;
      menuEl.style.left = Math.max(6, Math.min(x - (x > W / 2 ? r.width : 0), W - r.width - 6)) + 'px';
      menuEl.style.top = Math.max(6, Math.min(y, H - r.height - 6)) + 'px';
      menuEl.querySelector('button')?.focus({ preventScroll: true });
    };
    // التحديد (ضغطة مطوّلة على الموبايل، أو «☑️ تحديد»): الرسايل المختارة بتتلوّن والهيدر بيبقى أوامر
    const selClear = () => { if (!selIds.size) return; selIds.clear(); paintSel(); };
    function selToggle(m) { if (m.deleted) return; selIds.has(m.id) ? selIds.delete(m.id) : selIds.set(m.id, m); navigator.vibrate?.(10); paintSel(); }
    const selBtn = (icon, title, run, danger) => h('button', { class: 'link' + (danger ? ' danger' : ''), title, onclick: run }, icon);
    function paintSel() {
      for (const [k, m] of selIds) { const cur = last.find(x => x.id === k); if (!cur || cur.deleted) selIds.delete(k); else selIds.set(k, cur); }
      const l = [...selIds.values()].sort((a, b) => String(a.at).localeCompare(String(b.at))), one = l.length === 1 ? l[0] : null;
      head.hidden = !!l.length; selHead.hidden = !l.length; pane.classList.toggle('selecting', !!l.length);
      selHead.replaceChildren(!l.length ? '' : h('button', { class: 'link sel-x', title: 'إلغاء التحديد (Esc)', onclick: selClear }, '✕'), l.length ? h('b', { class: 'sel-n' }, l.length) : null,
        h('span', { class: 'chat-head-tools' },
          one && write ? selBtn('↩️', 'رد', () => { selClear(); startReply(one); }) : null,
          l.length && l.every(canFwd) ? selBtn('↪️', 'تحويل', () => forwardPick(l)) : null,
          l.some(m => m.text) ? selBtn('📋', 'نسخ', () => { copyMsgs(l); selClear(); }) : null,
          l.length ? selBtn(l.every(isStar) ? '✩' : '⭐', l.every(isStar) ? 'شيل التمييز' : 'تمييز', () => { toggleStar(l); selClear(); }) : null,
          one && write && canEdit(one) ? selBtn('✏️', 'تعديل', () => { selClear(); startEdit(one); }) : null,
          l.length && l.every(canDel) ? selBtn('🗑️', 'مسح', async () => { await delMsgs(l); selClear(); }, true) : null,
          one ? h('button', { class: 'link', title: 'أكتر', onclick: ev => { const r = ev.currentTarget.getBoundingClientRect(); const m = one; selClear(); openMenu(m, false, r.left, r.bottom + 4, ['private', 'thread', 'remind', 'pin', 'task', 'info', 'hide']); } }, '⋮') : l.length > 1 ? selBtn('🙈', 'امسح عندي بس', () => { hideMsgs(l); selClear(); }) : null));
      paint();
    }
    const escSel = ev => { if (!pane.isConnected) return document.removeEventListener('keydown', escSel); if (ev.key === 'Escape') { if (menuEl) closeMenu(); else selClear(); } };
    document.addEventListener('keydown', escSel);
    // ↪️ تحويل لمحادثة أو أكتر (لحد 5): المحتوى بيتنقل من الرسالة الأصلية على السيرفر
    // 📄 الملف بيتفتح جوه الشات (PDF ووورد وإكسل وباوربوينت وفيديو ونص) من غير ما يطلّعك لصفحة تانية
    function viewFile(f) {
      if (/^video\//.test(f.type || '') && last.some(x => x.file?.url === f.url)) return viewImg(f.url);
      document.querySelector('.img-view')?.remove();
      const m = last.find(x => x.file?.url === f.url);
      const t = f.type || '', name = f.name || 'ملف', ext = (name.split('.').pop() || '').toLowerCase();
      const office = /word|excel|sheet|powerpoint|presentation|officedocument|msword|opendocument/.test(t) || ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods'].includes(ext);
      const pdf = /pdf/.test(t) || ext === 'pdf', text = /^text\//.test(t) || ['txt', 'csv', 'json'].includes(ext);
      // الكمبيوتر بيعرض الـ PDF بنفسه؛ الموبايل (أندرويد بالذات) لأ، فبنعرضه بقارئ جوجل. ملفات أوفيس بقارئ مايكروسوفت
      const gview = u => 'https://docs.google.com/viewer?embedded=true&url=' + encodeURIComponent(u);
      const body = pdf ? h('iframe', { class: 'fv-frame', title: name, src: matchMedia('(hover:hover) and (pointer:fine)').matches ? f.url : gview(f.url) })
        : office ? h('iframe', { class: 'fv-frame', title: name, src: 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(f.url) })
        : text ? h('iframe', { class: 'fv-frame fv-text', title: name, src: f.url })
        : h('div', { class: 'sv-file' }, h('div', { class: 'big' }, fileIcon(t)), h('b', {}, name), h('small', {}, fmtSize(f.size || 0)), h('small', { class: 'iv-n' }, 'الملف ده مايتفتحش هنا، نزّله وافتحه.'));
      let closed = false;
      const close = (fromBack = false) => { if (closed) return; closed = true; view.remove(); document.removeEventListener('keydown', key); window.removeEventListener('popstate', onBack); if (!fromBack && history.state?.imgView) history.back(); };
      const onBack = () => close(true), key = e => { if (e.key === 'Escape') close(); };
      const view = h('div', { class: 'img-view file-view', role: 'dialog', 'aria-label': name },
        h('div', { class: 'iv-head' },
          h('button', { class: 'iv-btn', title: 'رجوع', onclick: () => close() }, '✕'),
          h('div', { class: 'iv-who' }, h('b', {}, name), h('small', {}, [m ? (m.from === s.email ? 'إنت' : m.name || '') + ' · ' + when(m.at) : '', fmtSize(f.size || 0)].filter(Boolean).join(' · '))),
          m && canFwd(m) ? h('button', { class: 'iv-btn', title: 'حوّله', onclick: () => { close(); forwardPick([m]); } }, '↪️') : null,
          m ? h('button', { class: 'iv-btn', title: 'روح للرسالة', onclick: () => { close(); jump(m.id); } }, '💬') : null,
          h('a', { class: 'iv-btn', title: 'نزّل', href: f.url, download: name, target: '_blank', rel: 'noopener' }, '⬇️')),
        h('div', { class: 'iv-stage fv-stage' }, body));
      layer().append(view); document.addEventListener('keydown', key);
      history.pushState({ ...(history.state || {}), imgView: true }, ''); window.addEventListener('popstate', onBack);
    }
    // 🖼️ الصورة بتفتح كبيرة جوه الشات (زي واتساب): تقليب بين صور المحادثة بالسحب أو الأسهم، تنزيل، تحويل، ورجوع بزرار الرجوع أو ✕ أو Esc
    function viewImg(url) {
      const hid = hiddenHere(), imgs = last.filter(m => !m.deleted && !hid.includes(m.id) && /^(image|video)\//.test(m.file?.type || ''));
      const at = imgs.find(m => m.file.url === url); if (!at) return;
      const files = imgs.map(m => ({ id: m.id, m, url: m.file.url, type: m.file.type, name: m.from === s.email ? 'إنت' : (m.name || ''), sub: when(m.at), text: m.text || '' }));
      viewFiles(files, at.id, { actions: ({ m }) => [canFwd(m) ? ['↪️', 'حوّلها', () => forwardPick([m])] : null, ['💬', 'روح للرسالة', () => jump(m.id)]].filter(Boolean) });
    }
    const forwardPick = msgsToFwd => {
      closeMenu();
      const chosen = new Map(), fq = h('input', { type: 'search', class: 'chat-search', placeholder: '🔍 دوّر على محادثة…' });
      const listEl = h('div', { class: 'fwd-list' }), foot = h('div', { class: 'fwd-foot' });
      const pop = h('div', { class: 'fwd-pop' }, h('div', { class: 'fwd-box' },
        h('div', { class: 'fwd-head' }, h('button', { class: 'link', title: 'إلغاء', onclick: () => pop.remove() }, '✕'), h('b', {}, msgsToFwd.length > 1 ? `↪️ تحويل ${msgsToFwd.length} رسايل لـ…` : '↪️ تحويل لـ…')),
        fq, listEl, foot));
      const drawF = () => {
        const t = fq.value.trim().toLowerCase();
        listEl.replaceChildren(...allEntries().filter(x => canPost(member, x.id, x.doc) && (!x.task || x.doc?.lastAt)).filter(x => !t || (x.full || x.name).toLowerCase().includes(t)).sort((a, z) => String(z.doc?.lastAt || '').localeCompare(String(a.doc?.lastAt || ''))).slice(0, 80).map(x =>
          h('button', { class: 'fwd-row' + (chosen.has(x.id) ? ' on' : ''), onclick: () => { if (chosen.has(x.id)) chosen.delete(x.id); else if (chosen.size < 5) chosen.set(x.id, x); else note('أقصى حاجة 5 محادثات'); drawF(); } },
            x.dm ? avatar(x.name, x.dm) : avatar(x.name, x.id, x.icon), h('span', { class: 'fwd-name' }, h('b', {}, x.name), h('small', { class: 'muted' }, [x.group, x.brandId && brands.length > 1 ? brandName(x.brandId) : ''].filter(Boolean).join(' · '))), h('span', { class: 'fwd-ck' }, chosen.has(x.id) ? '✓' : ''))));
        foot.hidden = !chosen.size;
        foot.replaceChildren(h('small', {}, [...chosen.values()].map(x => x.name).join('، ')), h('button', { class: 'chat-send', title: 'ابعت', onclick: sendF }, '➤'));
      };
      const sendF = async () => {
        const to = [...chosen.values()], list = [...msgsToFwd].sort((a, b) => String(a.at).localeCompare(String(b.at)));
        foot.querySelector('button').disabled = true;
        try { for (const c of to) for (const m of list) await store.chatSend(c.id, '', c.name, { fwd: { chat: id, id: m.id } }); }
        catch (err) { pop.remove(); return fail(err); }
        pop.remove(); selClear(); note(`↪️ اتحوّلت لـ ${to.map(x => x.name).join('، ')}`);
        if (to.length === 1 && to[0].id !== id) openChat(to[0].id);
      };
      fq.addEventListener('input', drawF); drawF(); pane.append(pop);
      if (matchMedia('(min-width: 800px)').matches) fq.focus();
    };
    // لمس زي واتساب: ضغطة مطوّلة = تحديد الرسالة، وسحبها يمين أو شمال = رد بالاقتباس
    const SWIPE_GO = 56;
    let eatUntil = 0; // مشترك: الرسايل بتترسم من جديد بعد التحديد، فالـ click اللي بعد الضغطة المطوّلة بيقع على عنصر جديد
    const gestures = (el, row, m, inThr) => {
      if (m.deleted) return;
      let x0 = 0, y0 = 0, dx = 0, timer = null, swiping = false, down = false, longed = false;
      const stop = () => { clearTimeout(timer); timer = null; };
      const openActs = () => { if (inThr) { const r = el.getBoundingClientRect(); openMenu(m, true, r.left + r.width / 2, r.top); } else selToggle(m); };
      const start = (x, y, target) => {
        if (target.closest('a,button,audio,input,textarea')) return;
        x0 = x; y0 = y; dx = 0; down = true; longed = false; swiping = false; el.style.transition = '';
        timer = setTimeout(() => { timer = null; if (swiping || !down) return; longed = true; eatUntil = Date.now() + 1500; navigator.vibrate?.(15); openActs(); }, 420);
      };
      // بيرجع true لو السحبة بقت أفقية (عشان نمنع سكرول الصفحة)
      const move = (x, y, canSwipe) => {
        if (!down) return false;
        const mx = x - x0, my = y - y0;
        if (!swiping) {
          if (Math.abs(mx) > 8 || Math.abs(my) > 8) stop();
          if (!canSwipe || inThr || Math.abs(mx) < 14 || Math.abs(my) > Math.abs(mx)) return false;
          swiping = true; row.classList.add('swipe');
        }
        // يمين أو شمال الاتنين بيردّوا (الناس في العربي بتسحب في الاتجاهين)
        dx = Math.max(-90, Math.min(90, mx)); el.style.transform = `translateX(${dx}px)`;
        row.classList.toggle('swipe-l', dx < 0);
        const go = Math.abs(dx) > SWIPE_GO;
        if (go !== row.classList.contains('swipe-go')) { row.classList.toggle('swipe-go', go); if (go) navigator.vibrate?.(10); }
        return true;
      };
      const end = () => {
        if (!down) return; down = false; stop();
        const go = swiping && Math.abs(dx) > SWIPE_GO;
        if (swiping || longed) eatUntil = Date.now() + 400;
        if (swiping) { el.style.transition = 'transform .18s'; el.style.transform = ''; row.classList.remove('swipe', 'swipe-go', 'swipe-l'); }
        swiping = false; longed = false;
        if (go) startReply(m);
      };
      // اللمس بأحداث touch (أثبت على أندرويد من pointer اللي بيتلغي لما المتصفح يفكّر إنه سكرول)
      el.addEventListener('touchstart', ev => { if (ev.touches.length !== 1) return end(); const t = ev.touches[0]; start(t.clientX, t.clientY, ev.target); }, { passive: true });
      el.addEventListener('touchmove', ev => { const t = ev.touches[0]; if (t && move(t.clientX, t.clientY, true) && ev.cancelable) ev.preventDefault(); }, { passive: false });
      el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
      // الـ click اللي بييجي فورًا بعد ضغطة مطوّلة أو سحبة مايقفلش الأزرار. أندرويد ساعات مابيبعتوش،
      // فالبلع بوقت قصير بس ولا يلمس أي زرار جوه الرسالة (كان بيبلع ↩️ اللي بعدها)
      el.addEventListener('click', ev => { if (Date.now() < eatUntil && (!ev.target.closest('a,button') || ev.target.closest('.react-pop'))) { ev.stopImmediatePropagation(); ev.preventDefault(); } eatUntil = 0; }, true);
      // كليك يمين = قايمة الرسالة (على الموبايل الضغطة المطوّلة بتعمل التحديد بدلها)
      el.addEventListener('contextmenu', ev => { if (ev.target.closest('a[href]:not(.msg-quote), audio')) return; ev.preventDefault(); if (matchMedia('(hover: hover)').matches && !down) openMenu(m, inThr, ev.clientX, ev.clientY); });
      // تاب وانت بتحدد = ضيف/شيل الرسالة
      el.addEventListener('click', ev => { if (selIds.size && !inThr && !ev.target.closest('a,button,audio')) { ev.stopPropagation(); selToggle(m); } });
    };
    // رسالة واحدة: الفقاعة + الرد المقتبس + التفاعلات + أزرار (رد، تفاعل، تعديل، مسح، نسخ)
    const bubble = (m, first, lastOfRun, inThr = false) => {
      const mine = m.from === s.email;
      const reacts = Object.entries(m.reactions || {}).filter(([, l]) => l?.length);
      const sel = !inThr && selIds.has(m.id);
      // ⌄ على الكمبيوتر (بيظهر مع الماوس) بيفتح نفس قايمة الكليك يمين
      const more = m.deleted ? null : h('button', { class: 'msg-more', title: 'خيارات', onclick: ev => { ev.stopPropagation(); const r = ev.currentTarget.getBoundingClientRect(); openMenu(m, inThr, r.left, r.bottom + 2); } }, '⌄');
      // تفاعل سريع فوق الرسالة لما تكون هي بس المحددة (زي واتساب)
      const pop = sel && selIds.size === 1 ? h('div', { class: 'react-pop' }, REACTIONS.slice(0, 7).map(r => h('button', { class: (m.reactions?.[r] || []).includes(s.email) ? 'on' : '', onclick: ev => { ev.stopPropagation(); selClear(); act(m, 'react', { emoji: r }); } }, r))) : null;
      const body = m.deleted ? h('div', { class: 'msg-text gone' }, '🚫 الرسالة دي اتمسحت')
        : m.sticker ? h('img', { class: 'msg-sticker', src: stickerUrl(m.sticker), alt: '🎭' })
        : m.work ? [m.file ? fileEl(m.file) : null, workEl(m, { edits: editsOn(id), work: room?.work || bar?.work })]
        : m.tasks?.length ? todoCard({ store, m, me: s.email, ro: !!user.realEmail, judge: m.tasks[0].by === s.email || (m.tasks[0].assignee !== s.email && isLeader(member)), errText })
        : m.poll ? pollEl(m)
        : m.task ? taskCardEl(m, m.file ? fileEl(m.file) : null)
        : m.file ? [fileEl(m.file),
          m.text ? h('div', { class: 'msg-text' }, msgBody(m, people)) : null]
        : h('div', { class: 'msg-text' + (emojiOnly(m.text) ? ' big' : '') + ((m.mentions || []).includes(s.email) ? ' me-mentioned' : '') }, msgBody(m, people));
      const quote = m.reply && !m.deleted ? h('a', { class: 'msg-quote' + (m.reply.chat ? ' priv' : ''), onclick: ev => { ev.stopPropagation(); if (m.reply.chat) { pendingJump = m.reply.id; openChat(m.reply.chat); } else jump(m.reply.id); } },
        h('b', {}, m.reply.name, m.reply.chat ? h('small', { class: 'q-where' }, ` · 👤 رد خاص على رسالة في ${m.reply.where || 'جروب'}`) : null), h('small', {}, m.reply.text)) : null;
      const row = h('div', { class: 'msg-row' + (mine ? ' mine' : '') + (first ? ' first' : '') + (lastOfRun ? ' last' : '') + (sel ? ' sel' : ''), 'data-id': m.id },
        !mine && !isDm ? (first ? (m.from === 'system' ? avatar('', 'system', '🤖') : pav(m.name || m.from, m.from)) : h('span', { class: 'av ghost' })) : null,
        h('div', { class: 'msg' + (mine ? ' mine' : '') + (m.sticker && !m.deleted ? ' sticker' : '') + (first ? ' first' : '') },
          pop, more,
          m.edit && !m.deleted ? h('small', { class: 'msg-ed' }, '✏️ تعديل مطلوب') : null,
          m.fwd && !m.deleted ? h('small', { class: 'msg-fwd' }, '↪️ محوّلة') : null,
          !mine && !isDm && first ? h('small', { class: 'msg-from', style: { color: colorOf(m.from) } }, m.name || m.from) : null,
          !inThr && m.thread && m.echo ? h('a', { class: 'msg-inthr', onclick: ev => { ev.stopPropagation(); openThread({ id: m.thread }); } }, '🧵 رد في موضوع · افتحه') : null,
          quote, body, m.preview && !m.deleted ? previewEl(m.preview) : null, m.link && !m.deleted ? (isCallMsg(m) ? callCard(m, id, callTitle()) : linkChip(m.link)) : null, !m.deleted && Array.isArray(m.links) ? m.links.map(linkChip) : null,
          h('small', { class: 'msg-meta' }, !m.deleted && isStar(m) ? '⭐ ' : '', m.edited && !m.deleted ? 'اتعدلت · ' : '', shortTime(m.at),
            mine && !m.deleted ? ticks(m) : null),
          mine && !m.deleted && !isDm && !inThr ? seenLine(m) : null,
          !inThr && m.threadN ? threadChip(m) : null),
        );
      gestures(row.querySelector('.msg'), row, m, inThr);
      // ضغطتين جنب الرسالة (أو على الفقاعة برّه الكلام) = رد عليها. على الكلام نفسه بتفضل تحدد الكلمة زي العادي
      if (!m.deleted && !inThr) row.addEventListener('dblclick', ev => {
        if (selIds.size || ev.target.closest('a,button,audio,video,input,textarea,.msg-text,.react-pop')) return;
        window.getSelection?.()?.removeAllRanges(); startReply(m);
        row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 500);
      });
      return reacts.length ? [row, h('div', { class: 'msg-reacts' + (mine ? ' mine' : '') + (!mine && !isDm ? ' indent' : '') }, reacts.map(([r, l]) =>
        h('button', { class: 'react' + (l.includes(s.email) ? ' me' : ''), title: l.map(x => people[x] || x.split('@')[0]).join('، '), onclick: () => act(m, 'react', { emoji: r }) }, r, l.length > 1 ? h('small', {}, l.length) : null)))] : [row];
    };
    // ── خيط الرد: لوحة جنب الشات (شاشة كاملة على الموبايل) ──
    let thrId = null, offThr = null, thrList = [];
    const ago = t => { const d = (Date.now() - new Date(t)) / 60000; return d < 1 ? 'دلوقتي' : d < 60 ? `من ${Math.round(d)} د` : d < 1440 ? `من ${Math.round(d / 60)} س` : shortTime(t); };
    const nReplies = n => n === 1 ? 'رد' : n === 2 ? 'ردّين' : `${n} ${n <= 10 ? 'ردود' : 'رد'}`;
    const threadChip = m => h('button', { class: 'thr-chip', onclick: ev => { ev.stopPropagation(); openThread(m); } },
      h('span', { class: 'thr-avs' }, (m.threadPeople || []).slice(-3).map(em => avatar(people[em] || em, em))),
      h('b', {}, '💬 ' + nReplies(m.threadN)),
      m.threadAt ? h('small', {}, 'آخر رد ' + ago(m.threadAt?.toDate?.() || m.threadAt)) : null);
    const thrIn = h('textarea', { rows: 1, placeholder: 'رد في الموضوع…', maxlength: 4000 });
    const thrEcho = h('input', { type: 'checkbox' });
    const thrSend = h('button', { class: 'chat-send', title: 'ابعت (Enter)' }, '➤');
    const thrBody = h('div', { class: 'thr-msgs' });
    const thrMentions = t => Object.entries(people).filter(([em, nm]) => em !== s.email && (!here || here.has(em)) && nm && t.includes('@' + nm)).map(([em]) => em).slice(0, 30);
    const sendThr = async () => {
      const t = thrIn.value.trim(); if (!t || !thrId) return;
      thrSend.disabled = true;
      try { await store.chatSend(id, t, e.name, { thread: thrId, ...(thrEcho.checked ? { echo: true } : {}), mentions: thrMentions(t) }); thrIn.value = ''; thrIn.style.height = 'auto'; thrEcho.checked = false; }
      catch (err) { fail(err); }
      finally { thrSend.disabled = false; thrIn.focus(); }
    };
    thrSend.onclick = sendThr;
    thrIn.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && matchMedia('(min-width: 800px)').matches) { ev.preventDefault(); sendThr(); } if (ev.key === 'Escape') closeThread(); });
    thrIn.addEventListener('input', () => { thrIn.style.height = 'auto'; thrIn.style.height = Math.min(thrIn.scrollHeight, 120) + 'px'; });
    const paintThr = () => {
      if (!thrId) return;
      const root = last.find(x => x.id === thrId);
      const atBottom = thrBody.scrollHeight - thrBody.scrollTop - thrBody.clientHeight < 80;
      thrBody.replaceChildren(
        root ? h('div', { class: 'thr-root' }, ...bubble(root, true, true, true)) : h('small', { class: 'muted thr-old' }, 'الرسالة الأصلية قديمة ومش ظاهرة هنا.'),
        h('div', { class: 'thr-sep' }, thrList.length ? nReplies(thrList.length) : 'لسه مفيش ردود. ابدأ انت.'),
        ...thrList.flatMap((m, i) => { const p = thrList[i - 1], n = thrList[i + 1]; return bubble(m, !p || p.from !== m.from, !n || n.from !== m.from, true); }));
      if (atBottom || thrList.at(-1)?.from === s.email) thrBody.scrollTop = thrBody.scrollHeight;
    };
    const closeThread = () => {
      offThr?.(); offThr = null; thrId = null; thr.hidden = true; pane.classList.remove('thr');
      if (msgs.isConnected && !embed) history.replaceState(null, '', chatHash(id, here0));
    };
    function openThread(m) {
      offThr?.(); thrId = m.id; thrList = []; thr.hidden = false; pane.classList.add('thr');
      if (!embed) history.replaceState(null, '', chatHash(id, here0) + '/' + m.id);
      thr.replaceChildren(
        h('div', { class: 'thr-head' }, h('span', {}, h('b', {}, '🧵 الموضوع'), h('small', { class: 'muted' }, ' · ' + e.name)), h('button', { class: 'link', title: 'اقفل (Esc)', onclick: closeThread }, '✕')),
        thrBody,
        write && h('div', { class: 'thr-input' },
          !isDm ? h('label', { class: 'thr-echo' }, thrEcho, ' ابعته للمحادثة كمان') : null,
          h('div', { class: 'thr-row' }, thrIn, thrSend)));
      paintThr();
      offThr = store.watchThread(id, m.id, list => { if (!thr.isConnected) return offThr?.(); if (thrId !== m.id) return; thrList = list; paintThr(); });
      setTimeout(() => { thrBody.scrollTop = thrBody.scrollHeight; if (matchMedia('(min-width: 800px)').matches) thrIn.focus(); }, 60);
    }
    const other = e.dm, otherSeen = () => (other && find(id)?.doc?.seen?.[other]) || '';
    // مين شاف رسالتي: كل اللي وقت قرايته بعد الرسالة (غيري)
    const seenBy = m => Object.entries(find(id)?.doc?.seen || {}).filter(([em, t]) => em !== s.email && em !== m.from && t && t >= m.at).map(([em]) => people[em] || em.split('@')[0]);
    const ticks = m => {
      if (isDm) return otherSeen() >= m.at ? h('span', { class: 'tick seen', title: 'اتقرت' }, ' ✓✓') : h('span', { class: 'tick', title: 'وصلت' }, ' ✓');
      const n = seenBy(m).length;
      return n ? h('span', { class: 'tick seen', title: 'شافها ' + n }, ' ✓✓', h('small', { class: 'n' }, n)) : h('span', { class: 'tick', title: 'وصلت ولسه محدش شافها' }, ' ✓');
    };
    const seenLine = m => { const l = seenBy(m); return h('small', { class: 'msg-seenby' }, l.length ? '👁 شافها: ' + l.join('، ') : '👁 لسه محدش شافها'); };
    let lastSeenMark = '';
    const markSeen = () => { // ✓✓: لو فيه رسالة من الطرف التاني بعد آخر مرة علّمت إني قريت
      if (document.visibilityState !== 'visible') return;
      const lastOther = [...last].reverse().find(m => m.from !== s.email)?.at || '';
      const mine = find(id)?.doc?.seen?.[s.email] || '';
      if (lastOther && lastOther > mine && lastOther !== lastSeenMark) { lastSeenMark = lastOther; store.chatSeen(id, s.email).catch(() => {}); }
    };
    let seenKey = '', editKey = '', pinKey = '', mineKey = '';
    onDoc = () => { // مستند المحادثة اتغير (✓✓ أو التثبيت)
      if (!msgs.isConnected) return;
      if (bar && !!find(id)?.doc?.closed !== !!closed && !input.value.trim()) return openChat(id); // اتقفل أو اتفتح قدامه (اعتماد أو ترجيع): مكان الكتابة يتغير معاه
      const d = find(id)?.doc, k = JSON.stringify(d?.seen || {}), pk = JSON.stringify(d?.pinned || null);
      if (pk !== pinKey) { pinKey = pk; drawPin(); }
      const mk = JSON.stringify([hiddenHere(), (prefs().starred || []).filter(x => x.chat === id).map(x => x.id)]);
      if (mk !== mineKey) { mineKey = mk; paint(); }
      const ek = JSON.stringify(editsOn(id)); if (ek !== editKey) { editKey = ek; paint(); }
      bar?.sync(d, last);
      if (k !== seenKey) { seenKey = k; paint(); }
    };
    function paint() {
      const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
      const hid = hiddenHere();
      const main = last.filter(m => (!m.thread || m.echo) && !hid.includes(m.id)); // ردود الخيوط مابتظهرش في الشات الرئيسي، واللي مسحتها عندك
      const list = filter ? main.filter(m => !m.deleted && ((m.text || '').toLowerCase().includes(filter) || (m.name || '').toLowerCase().includes(filter))) : main;
      let lastDay = '', prev = null;
      taskLast.clear(); for (const m of last) if (m.task && !m.deleted) taskLast.set(m.task.id, m.id);
      const out = list.flatMap((m, i) => {
        const day = m.at ? new Date(m.at).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
        const sep = day && day !== lastDay ? h('div', { class: 'chat-day' }, (lastDay = day)) : null;
        const first = !prev || sep || prev.from !== m.from || (new Date(m.at) - new Date(prev.at)) > 5 * 60000;
        const nx = list[i + 1];
        const lastOfRun = !nx || nx.from !== m.from || (new Date(nx.at) - new Date(m.at)) > 5 * 60000 || (nx.at && new Date(nx.at).toDateString() !== new Date(m.at).toDateString());
        prev = m;
        return [sep, ...bubble(m, first, lastOfRun)].filter(Boolean);
      });
      msgs.replaceChildren(...(out.length ? out : [h('div', { class: 'chat-blank' }, h('div', { class: 'big' }, filter ? '🔍' : '👋'), h('small', { class: 'muted' }, filter ? 'مفيش رسايل فيها الكلام ده.' : 'مفيش رسايل لسه. ابدأ انت.'))]));
      if (!filter && (atBottom || list.at(-1)?.from === s.email)) msgs.scrollTop = msgs.scrollHeight;
    }
    offMsgs = store.watchMessages(id, list => {
      if (!msgs.isConnected) return offMsgs?.();
      last = list; paint(); paintThr(); markSeen(); bar?.sync(find(id)?.doc, last, true);
      if (pendingJump) { const j = pendingJump; pendingJump = ''; setTimeout(() => jump(j), 120); }
      if ((prefs().unread || []).includes(id)) markUnread(id, false);
      if (wantThr && !thrId && /^[\w-]{1,40}$/.test(wantThr)) { const w = wantThr; wantThr = ''; openThread(last.find(x => x.id === w) || { id: w }); }
      store.setChatPrefs(s.email, { reads: { [id]: true } }).catch(() => {});
    });
    // جاية من «👤 رد خاص» في جروب
    try { const rp = JSON.parse(sessionStorage.getItem('mahal_chat_reply') || 'null'); if (rp?.chat === id) { sessionStorage.removeItem('mahal_chat_reply'); replyFrom = rp; setCtx(); setTimeout(() => input.focus(), 80); } } catch { }
    // جاية من «💬» في مهمة: منشن للطرف التاني والرسالة مربوطة بالمهمة
    try {
      const pf = JSON.parse(sessionStorage.getItem('mahal_chat_task') || 'null');
      if (pf && (pf.chat === id || (isDm && e.dm === pf.to))) {
        sessionStorage.removeItem('mahal_chat_task');
        if (pf.task) aboutTask = pf.task; if (pf.link) aboutLink = pf.link;
        const to = [].concat(pf.to || []), tags = to.map(em => { const nm = people[em] || pf.names?.[em] || pf.toName || em.split('@')[0]; picked.set(nm, em); return '@' + nm; });
        input.value = tags.join(' ') + ' '; setCtx(); grow();
        setTimeout(() => { input.focus(); input.selectionStart = input.selectionEnd = input.value.length; }, 80);
      }
    } catch { }
    drawPin(); seenKey = JSON.stringify(find(id)?.doc?.seen || {});
    setTimeout(() => { msgs.scrollTop = msgs.scrollHeight; if (!embed && matchMedia('(min-width: 800px)').matches) input.focus(); }, 50); // جوه كارت المهمة التركيز بيسحب الكارت لتحت ويخبّي الشغل
  }

  async function newDm() {
    const list = await store.chatPeople().catch(() => []);
    const me = chatState().email;
    const q = h('input', { placeholder: 'دوّر بالاسم…' });
    const ul = h('ul', { class: 'list' });
    const draw = () => ul.replaceChildren(...list.filter(p => p.email !== me && (p.name + p.email).toLowerCase().includes(q.value.toLowerCase()))
      .sort((a, b) => isOn(b.email) - isOn(a.email))
      .map(p => h('li', { style: 'cursor:pointer', onclick: () => openChat('dm~' + [me, p.email].sort().join('~')) }, h('span', { class: 'chat-person' }, pav(p.name, p.email), h('span', {}, h('b', {}, p.name), h('br'), h('small', { class: 'muted seen-at' + (isOn(p.email) ? ' on' : '') }, lastSeenText(p.email) || p.email))))));
    q.addEventListener('input', draw); draw();
    active = ''; wrap.classList.add('open'); paintList();
    pane.replaceChildren(card('رسالة خاصة لمين؟', h('button', { class: 'link chat-back', onclick: () => openChat('') }, '→ رجوع'), q, ul));
  }

  async function groupForm(e = null) {
    const list = await store.chatPeople(only ? 'b~' + only : undefined).catch(() => []);
    const me = chatState().email;
    const have = new Set(e?.doc?.members || [me]);
    const name = h('input', { placeholder: 'اسم الجروب (زي: الشحن والتجهيز)', value: e?.name || '', maxlength: 60 });
    const boxes = list.filter(p => p.email !== me).map(p => ({ p, el: h('input', { type: 'checkbox', checked: have.has(p.email) }) }));
    const msg = h('small', {});
    const save = h('button', { class: 'primary', onclick: async () => {
      save.disabled = true;
      try {
        const r = await store.chatGroup({ id: e?.id, name: name.value, members: boxes.filter(b => b.el.checked).map(b => b.p.email), ...(only && !e ? { brandId: only } : {}) });
        for (let i = 0; i < 20 && !find(r.id); i++) await new Promise(ok => setTimeout(ok, 200)); // الجروب الجديد بيوصل من Firestore بعد لحظة
        openChat(r.id);
      } catch (err) { msg.textContent = ' ⚠️ ' + err.message; save.disabled = false; }
    } }, e ? 'احفظ' : 'اعمل الجروب');
    active = ''; wrap.classList.add('open'); paintList();
    pane.replaceChildren(card(e ? 'تعديل الجروب' : 'جروب جديد', h('button', { class: 'link chat-back', onclick: () => openChat(e?.id || '') }, '→ رجوع'),
      h('div', { class: 'form' }, name, h('div', { class: 'chat-pick' }, boxes.map(({ p, el }) => h('label', { class: 'check' }, el, ' ', p.name))), h('div', {}, save, msg))));
  }

  const off = onChat(() => { if (!wrap.isConnected) { off(); offMsgs?.(); return; } paintList(); onDoc?.(); });
  paintList();
  // شات البراند على الكمبيوتر بيفتح على «فريق البراند» على طول، وعلى الموبايل على قايمة البراند
  if (only && !active && matchMedia('(min-width: 800px)').matches) { active = 'b~' + only; wrap.classList.add('open'); }
  openChat(active);
  return wrap;
}
