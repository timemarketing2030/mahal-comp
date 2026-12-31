// حالة الشات الداخلي على مستوى التطبيق: القنوات اللي الشخص يقدر يشوفها، محادثاته، وعدد اللي ماتقريش (لعلامة القايمة).
// السيرفر: functions/src/chat.js (نفس قواعد مين يشوف إيه).
import { store } from './store.js';
import { MODULES } from '../modules/index.js';
import { roleIn } from './permissions.js';
import { chime } from './sound.js';
import { h } from './ui.js';
import { incomingCall, ringOver, leaveCall, setCallUser, CALL_TEXT } from './call.js';

let state = { channels: [], chats: {}, mine: [], prefs: {}, email: '' };
let offs = [];
const listeners = new Set();
const seen = new Map(); // آخر رسالة شفناها في كل محادثة (عشان الصوت يرن للجديد بس)
const emit = () => {
  // صوت لرسالة جديدة من حد تاني، في محادثة مش مكتومة ومش مفتوحة قدامك دلوقتي
  const all = [...state.channels.map(c => [c.id, state.chats[c.id]]), ...state.mine.map(c => [c.id, c])];
  let ring = false, ment = false;
  for (const [id, c] of all) {
    if (!c?.lastAt) continue;
    const prev = seen.get(id); seen.set(id, c.lastAt);
    const mAt = c.mentionAt?.[state.email];
    const open = !!document.querySelector(`.chat-embed[data-chat="${CSS.escape(id)}"]`) && document.visibilityState === 'visible' || CHAT_HASH.test(location.hash) && decodeURIComponent(location.hash.split('/')[3] || '') === id && document.visibilityState === 'visible';
    // رسالة رنة جديدة من حد تاني = شريط «بيتصل» (حتى لو المحادثة مفتوحة قدامك)
    // (من غير شرط «كان فيه رسايل قبلها»: محادثة جديدة، أو فتحت المنصة من الإشعار في أول دقيقة)
    if (c.lastAt !== prev && c.lastFrom !== state.email && String(c.lastText || '').startsWith(CALL_TEXT) && Date.now() - new Date(c.lastAt) < 90e3) {
      const ch = state.channels.find(x => x.id === id), meet = /بدأت: (.+)\. دوس/.exec(c.lastText)?.[1];
      incomingCall({ chatId: id, from: c.lastName, title: id.startsWith('dm~') ? c.lastName : (c.name || ch?.full || ch?.name || 'الشات'), meet });
      continue;
    }
    if (prev && c.lastAt !== prev) ringOver(id);
    if (prev && c.lastAt > prev && c.lastFrom !== state.email && !open) { if (mAt && mAt >= c.lastAt) ment = true; else if (forMe(c, state.email) && !(state.prefs.muted || []).includes(id)) ring = true; }
  }
  if (ment) chime('mention'); else if (ring) chime('chat');
  listeners.forEach(f => f(state));
};
export const chatState = () => state;
// بنود التعديل على شات الشغل (work-chat.js). null = المستند لسه ماوصلش. putEdits: رد السيرفر بيبان قبل ما المستند يوصل
const docsOf = id => [state.chats[id], ...state.mine.filter(c => c.id === id)].filter(Boolean);
export const editsOn = id => { const l = docsOf(id); return l.length ? l.find(c => c.edits)?.edits || [] : null; };
export function putEdits(id, edits) { if (!edits) return; for (const c of docsOf(id)) c.edits = edits; listeners.forEach(f => f(state)); }
// ── شات كل براند لوحده ── #/<براند>/chat = غرف البراند ده وجروباته بس، و#/all/chat = الشات المجمّع
const CHAT_HASH = /^#\/[^/]+\/chat(\/|$)/;
export const inChat = () => CHAT_HASH.test(location.hash);
export const chatBrand = (id, doc) => /^bm?~/.test(id) ? id.split('~')[1] : id.startsWith('g~') ? doc?.brandId || null : null;
export const chatHash = (id, brandId = 'all') => `#/${brandId || 'all'}/chat` + (id ? '/' + encodeURIComponent(id) : '');
// 📰 الأخبار (all): المالك ومدير النظام بس اللي بينزّلوا فيها، والباقي بيقرا (نفس canPost في السيرفر)
export const canPost = (member, id, doc = null) => !doc?.closed && (id !== 'all' || !!(member?.isOwner || member?.isAdmin));
// شات المهمة: التنبيه للي شغالين عليها أو اللي الدور عليهم بس (ping من السيرفر)، والمدير اللي فتحها من بره بيقرا براحته
const forMe = (c, email) => !(c?.task || c?.piece) || (!c.closed && (!c.ping || c.ping.includes(email)));
let who = null; // العضو اللي داخل
// «💬» من المهمة: بيفتح الخاص مع الطرف التاني (صاحب المهمة أو اللي نزّلها) والرسالة فيها منشن له ومربوطة بالمهمة
export function chatAboutTask(t, ev = null) {
  const me = state.email, other = t.assignee === me ? t.by : t.assignee;
  if (!me || !other || other === 'system' || other === me) return false;
  const otherName = t.assignee === me ? (t.byName || other.split('@')[0]) : (t.assigneeName || other.split('@')[0]);
  return chatAbout({ to: [other], names: { [other]: otherName }, ...(t.brandId && t.module ? { room: `bm~${t.brandId}~${t.module}` } : t.brandId ? { room: `b~${t.brandId}` } : {}),
    task: { id: t.id, title: t.title, due: t.due || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '' } }, ev);
}
// مين الطرف التاني في مهمة (عشان نعرف نظهر زرار 💬 ولا لأ)
export const taskOther = t => { const me = state.email, o = t?.assignee === me ? t?.by : t?.assignee; return o && o !== 'system' && o !== me ? o : null; };
// «💬» عن أي شغل: واحد = الخاص معاه، أكتر = غرفة (room) بمنشن للكل. link = مكان الشغل (بيفتح من الرسالة)
// ev = الضغطة: لو موجودة بتظهر قايمة «تبعتها فين؟» (الخاص مع كل واحد، غرفة القسم، فريق البراند، جروباتك، والأخبار للي ينزّل فيها)
export function chatAbout({ to = [], names = {}, task = null, link = null, room = null, chat = null }, ev = null) {
  const me = state.email;
  const ppl = [...new Set(to.map(e => String(e || '').toLowerCase()))].filter(e => e && e !== 'system' && e !== me);
  if (!me || !ppl.length) return false;
  if (ev && !chat) return pickWhere(ev, { ppl, names, task, link, room });
  const dm = 'dm~' + [me, ppl[0]].sort().join('~');
  chat ||= ppl.length === 1 ? dm : (room || (task?.brandId || link?.brandId ? `b~${task?.brandId || link.brandId}` : state.channels.find(c => c.id.startsWith('b~'))?.id || dm));
  sessionStorage.setItem('mahal_chat_task', JSON.stringify({ chat, to: ppl, names, task, link }));
  location.hash = chatHash(chat, chatBrand(chat, state.mine.find(c => c.id === chat)));
  return true;
}
// قايمة «تبعتها فين؟»: بتظهر جنب الزرار، واللي مش من حقك تكتب فيه مابيظهرش
let pickEl = null;
const closePick = () => { pickEl?.remove(); pickEl = null; document.removeEventListener('pointerdown', outPick, true); };
const outPick = e => { if (!e.target.closest?.('.chat-where')) closePick(); };
function pickWhere(ev, { ppl, names, task, link, room }) {
  ev.stopPropagation?.(); ev.preventDefault?.(); closePick();
  const me = state.email, nm = e => names[e] || e.split('@')[0];
  const bid = room?.split('~')[1] || link?.brandId || '';
  const ch = id => state.channels.find(c => c.id === id);
  const go = chat => { closePick(); chatAbout({ to: ppl, names, task, link, chat }); };
  const opts = [
    ...ppl.slice(0, 5).map(e => ['👤', 'خاص مع ' + nm(e), 'dm~' + [me, e].sort().join('~')]),
    room && room !== `b~${bid}` && ch(room) ? [ch(room).icon || '🏷️', ch(room).full || ch(room).name, room] : null,
    bid && ch(`b~${bid}`) ? [ch(`b~${bid}`).icon || '🏢', ch(`b~${bid}`).name, `b~${bid}`] : null,
    ...state.mine.filter(c => c.kind === 'group' && !c.task && !c.piece).slice(0, 8).map(c => ['👥', c.name || 'جروب', c.id]),
    ch('all') && canPost(who, 'all') ? ['📰', 'الأخبار (كل الفريق)', 'all'] : null,
  ].filter(Boolean);
  pickEl = h('div', { class: 'msg-menu chat-where', role: 'menu' },
    h('small', { class: 'cw-t' }, '💬 تبعتها فين؟', ppl.length ? ' · منشن ' + ppl.map(e => nm(e).split(' ')[0]).join('، ') : ''),
    opts.map(([icon, label, id]) => h('button', { class: 'mm-row', role: 'menuitem', onclick: () => go(id) }, h('span', {}, icon), label)));
  document.body.append(pickEl);
  const b = (ev.currentTarget || ev.target)?.getBoundingClientRect?.() || { left: ev.clientX || 10, bottom: ev.clientY || 10, right: ev.clientX || 10 };
  const r = pickEl.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  pickEl.style.left = Math.max(6, Math.min(b.right - r.width, W - r.width - 6)) + 'px';
  pickEl.style.top = Math.max(6, Math.min(b.bottom + 4, H - r.height - 6)) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', outPick, true), 0);
  return true;
}
export function onChat(cb) { listeners.add(cb); return () => listeners.delete(cb); }

// القنوات حسب الصلاحية: الأخبار، فريق كل براند، وفريق كل قسم ليه فيه دور (المدير ومدير البراند: كل الأقسام المتفعلة)
export function channelsFor(member, brands) {
  // outside = من بره الشركة (مالك براند وفريقه): غرف براندُه بس
  const out = member.outside === true && !member.isAdmin && !member.isOwner ? [] : [{ id: 'all', name: 'الأخبار', icon: '📰', group: 'القنوات' }];
  for (const b of brands) {
    out.push({ id: 'b~' + b.id, name: 'فريق ' + b.name, icon: '🏷️', group: 'القنوات', brandId: b.id });
    const lead = member.isOwner || member.isAdmin || member.brands?.[b.id]?.manager;
    for (const m of MODULES.filter(x => x.scope === 'brand' && x.status !== 'planned' && !x.parent && !x.always && !x.everyone && b.modules?.[x.id]?.enabled)) {
      // own = ليه دور فعلي في القسم؛ غير كده (مدير/مدير براند) بيشوفه كمتابع، فبيتلم تحت «باقي الأقسام» لحد ما ييجي فيه جديد
      if (lead || roleIn(member, b.id, m.id)) out.push({ id: `bm~${b.id}~${m.id}`, name: m.name, full: `${b.name} ← ${m.name}`, icon: m.icon, group: 'الأقسام', brandId: b.id, brandName: b.name, own: !!member.brands?.[b.id]?.modules?.[m.id] });
    }
  }
  return out;
}

export function startChat({ user, member, brands }) {
  stopChat(); who = member;
  const email = (user.realEmail || user.email).toLowerCase();
  setCallUser(email, { user, member, brands });
  // «🤖 تذكيراتي»: محادثة الشخص مع المنصة (تذكير المهام والتصعيد) أول القايمة
  state = { channels: [{ id: 'me~' + email, name: 'تذكيراتي', icon: '🤖', group: 'القنوات' }, ...channelsFor(member, brands)], chats: {}, mine: [], prefs: {}, email }; seen.clear();
  for (const c of state.channels) offs.push(store.watchChat(c.id, d => { state.chats[c.id] = d; emit(); }));
  offs.push(store.watchMyChats(email, list => { state.mine = list; emit(); }));
  offs.push(store.watchChatPrefs(email, p => { state.prefs = p || {}; emit(); }));
}
export function stopChat() { leaveCall(); offs.forEach(f => { try { f?.(); } catch {} }); offs = []; }

export const isUnread = (id, c, s = state) => (s.prefs.unread || []).includes(id) || !!(c?.lastAt && c.lastFrom && c.lastFrom !== s.email && forMe(c, s.email) && !(s.prefs.muted || []).includes(id) && (!s.prefs.reads?.[id] || c.lastAt > s.prefs.reads[id]));
// حد عملك منشن في المحادثة دي ولسه مافتحتهاش (حتى لو كاتمها)
export const isMentioned = (id, c, s = state) => { const at = c?.mentionAt?.[s.email]; return !!at && !c.closed && (!s.prefs.reads?.[id] || at > s.prefs.reads[id]); };
// كل محادثاتي كأزواج [id, المستند]. brandId = محادثات البراند ده بس
const mineAll = (s, brandId) => [...s.channels.map(c => [c.id, s.chats[c.id]]), ...s.mine.map(c => [c.id, c])].filter(([id, c]) => !brandId || chatBrand(id, c) === brandId);
// عدد المحادثات اللي فيها منشن ليك لسه ماشفتوش (لزرار الشات العايم)
export const mentionedChats = (s = state, brandId = null) => mineAll(s, brandId).filter(([id, c]) => isMentioned(id, c, s)).length;
export const unreadChats = (s = state, brandId = null) => mineAll(s, brandId).filter(([id, c]) => isUnread(id, c, s) || isMentioned(id, c, s)).length;
