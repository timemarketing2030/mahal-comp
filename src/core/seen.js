// «شفتها في مكان، ماتطلعليش في الباقي»: المهمة اللي شفتها أو القسم اللي فتحته بيعلّم إشعاره مقروء في الجرس،
// والجرس و«🤖 تذكيراتي» بيعلّموا بعض، وإشعار شاشة الجهاز بيتشال لما يتقري من أي جهاز تاني أو الموضوع يخلص.
import { store } from './store.js';
import { notesLoaded, notifications, onNotifications } from './presence.js';
import { chatState, isMentioned, isUnread, onChat } from './chat.js';
import { notesOfPlace, notesOfTasks, remindsOf, staleOs } from './seen-model.js';

let on = false, peek = false, place = '', timer = null;
const ready = () => on && !peek && !document.hidden;
const read = l => l.forEach(n => store.readNotification(n.id).catch(() => {}));
const meId = () => 'me~' + (chatState()?.email || '');
const readMe = ok => { const s = chatState(), id = meId(), c = s?.chats?.[id]; if (c && ok(c) && isUnread(id, c)) store.setChatPrefs(s.email, { reads: { [id]: true } }).catch(() => {}); };

// المهام اللي ظهرت قدامه في قايمة، أو كارت مهمة اتفتح (all)
export function seenTasks(tasks, all = false) {
  if (!ready()) return;
  read(notesOfTasks(notifications(), tasks.map(t => t.id), all)); readMe(c => remindsOf(c, tasks));
}
// قسم أو محادثة اتفتحوا. الجرس ممكن يكون لسه بيحمّل (المنصة اتفتحت من لينك): بيتراجع أول ما يوصل
export function seenPlace(hash) {
  if (!ready()) return;
  if (!notesLoaded()) { place = hash; return; }
  read(notesOfPlace(notifications(), hash));
}
// الجرس اتفتح: التذكير اللي فيه هو نفسه اللي في «تذكيراتي»
export const seenBell = () => { if (ready()) readMe(c => c.lastFrom === 'system'); };

async function sweep() {
  if (!on || peek || !notesLoaded()) return;
  const list = await (await navigator.serviceWorker?.getRegistration())?.getNotifications?.() || []; if (!list.length) return;
  const s = chatState(), chats = s?.email ? [...s.channels.map(c => [c.id, s.chats[c.id]]), ...s.mine.map(c => [c.id, c])].filter(([, c]) => c && s.prefs.reads).map(([id, c]) => [id, isUnread(id, c) || isMentioned(id, c)]) : [];
  const gone = new Set(staleOs(list.map((n, i) => ({ i, tag: n.tag, title: n.title, at: n.data?.at || n.timestamp || 0 })), notifications(), chats).map(x => x.i));
  list.forEach((n, i) => { if (gone.has(i)) n.close(); });
}
const later = () => { clearTimeout(timer); timer = setTimeout(() => sweep().catch(() => {}), 1500); };

export function startSeen({ viewAs = false } = {}) {
  peek = viewAs; if (on) return; on = true;
  onNotifications(() => { if (place) { const p = place; place = ''; seenPlace(p); } later(); });
  onChat(later);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(); });
}
