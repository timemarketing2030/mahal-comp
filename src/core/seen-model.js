// اللي اتشاف في مكان مايطلعش تاني في الباقي: منطق صافي (من غير متصفح) وله اختبار. الاستخدام في core/seen.js
export const taskOfKey = key => { const k = String(key || ''), i = k.indexOf(':'); return k.startsWith('task') && i > 0 ? k.slice(i + 1) : ''; };
// شاف المهمة في القايمة = شاف إنها نزلت وميعادها. فتح كارتها = شاف كل اللي حصل فيها (all)
const IN_LIST = ['task', 'taskdue', 'taskoverdue', 'taskteam'];
export const notesOfTasks = (notes, ids, all = false) => { const S = new Set(ids); return notes.filter(n => !n.read && S.has(taskOfKey(n.key)) && (all || IN_LIST.includes(String(n.key).split(':')[0]))); };

// فتح المكان اللي الإشعار بيودّي عليه. «صفحتي» والشات من غير محادثة بيتفتحوا لأي سبب، فمش معناهم إنه شاف الإشعار
const dec = v => { try { return decodeURIComponent(v); } catch { return v; } };
const chatId = hash => dec(/^#\/[^/]+\/chat\/([^/]+)/.exec(hash || '')?.[1] || '');
const thrOf = hash => String(hash || '').split('/')[4] || ''; // رد في موضوع: بيتشاف لما الموضوع نفسه يتفتح
const VAGUE = ['#/all/mytasks', '#/all/chat', '#/all/notifications', '#/all/home'];
export function notesOfPlace(notes, hash) {
  const h = String(hash || '').split('?')[0], c = chatId(h);
  if (c) return notes.filter(n => !n.read && ((chatId(n.link) === c && (!thrOf(n.link) || thrOf(n.link) === thrOf(h))) || (c.startsWith('me~') && /^task(due|overdue):/.test(n.key || '')))); // «تذكيراتي» فيها نفس تذكيرات المواعيد
  return h.length < 3 || VAGUE.includes(h) ? [] : notes.filter(n => !n.read && n.link && !VAGUE.includes(n.link) && (h === n.link || h.startsWith(n.link + '/')));
}

// آخر تذكير من المنصة عن مهمة من دول؟ يبقى شاف نفس الكلام
export const remindsOf = (c, tasks) => c?.lastFrom === 'system' && tasks.some(t => t.title && String(c.lastText || '').endsWith(' · ' + String(t.title).slice(0, 60)));

// إشعارات شاشة الجهاز اللي خلصت. list = [{ tag, title, at }]، notes = الجرس، chats = [[id, لسه جديد؟]]
// اللي مفتاحه مش في الجرس = اتشال من السيرفر (اتعتمد/خلص)، بس بعد دقيقة عشان الجرس يلحق يوصل
export function staleOs(list, notes, chats, now = Date.now()) {
  const idle = !notes.some(n => !n.read), chat = new Map(chats.flatMap(([id, on]) => ['chat-', 'mention-'].map(p => [p + String(id).slice(0, 50), on])));
  return list.filter(o => {
    const tag = String(o.tag || ''), old = o.at > 0 && now - o.at > 6e4;
    if (String(o.title || '').startsWith('📞') || /^(call|remind|thread)-/.test(tag)) return false;
    if (/^(chat|mention)-/.test(tag)) return old && chat.get(tag) === false;
    const same = tag ? notes.filter(n => n.key && String(n.key).slice(0, 60) === tag) : [];
    if (same.length) return same.every(n => n.read);
    return old && (tag.includes(':') || idle);
  });
}
