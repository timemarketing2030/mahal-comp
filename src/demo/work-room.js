// التجريبي: بنود التعديل ورسايل النسخ والملخص في شات الشغل، بنفس قواعد السيرفر (shared/work-chat.js)
import { addEdits, askOf, dropRound, editsLeft, editsOf, lightFile, markEdit, verText, verWork, wrapLine, wrapOf } from '../shared/work-chat.js';
import { doesTask } from '../shared/task-crew.js';

export function demoRoom(db, user) {
  const me = { email: user?.email, name: user?.name || user?.email }, now = () => new Date().toISOString();
  const say = (id, text, work, edit) => { const at = now(), l = ((db.chatMsgs ||= {})[id] ||= []); l.push({ id: 'm' + Date.now() + '-' + l.length, from: me.email, name: me.name, text, work, ...(edit ? { edit: true } : {}), at });
    Object.assign(((db.chats ||= {})[id] ||= {}), { lastAt: at, lastText: text.replace(/\n/g, ' ').slice(0, 140), lastFrom: me.email, lastName: me.name }); };
  const ask = (id, list, back, msg) => { const c = ((db.chats ||= {})[id] ||= {}), r = addEdits(c, list, me, now(), { back }), work = { k: 'edits', ids: r.fresh.map(x => x.id) }, m = msg && db.chatMsgs?.[id]?.find(x => x.id === msg); Object.assign(c, r.up);
    if (m) m.work = work; else say(id, '✏️ مطلوب تعديل:\n' + r.fresh.map(x => '• ' + x.text).join('\n'), work, true); };
  const tick = (id, item, on) => { const c = db.chats[id]; c.edits = markEdit(c, item, on, me, now()); return structuredClone(c.edits); };
  const ver = (id, n, files, old, what) => { const left = editsLeft(editsOf(db.chats[id])); say(id, verText(n, what), { ...verWork(n, files, old), ...(left ? { left } : {}) }); };
  const wrap = (id, rounds) => { const w = wrapOf(db.chats?.[id], rounds); if (id) say(id, '👍 ' + wrapLine(w), { k: 'ok', ...w }); return w; };
  return { ask, tick, ver, wrap, undo: id => Object.assign(db.chats[id], dropRound(db.chats[id])) };
}
// قبل الإجراء وبعده على المهمة. room = بيفتح غرفتها. بيرجّع رد لو الإجراء بتاع الشات نفسه
export async function demoTaskWork(db, user, data, t, room, run) {
  const R = demoRoom(db, user), a = data.action, ask = ['rework', 'editAdd'].includes(a) ? askOf(data, t?.files || []) : null;
  if (a === 'editTick') { if (!doesTask(t, user?.email) || t.done) throw new Error('التعديلات بيعلّم عليها اللي شغال على المهمة.'); return { ok: true, edits: R.tick(t.room, data.item, data.on !== false) }; }
  if (a === 'editAdd') { R.ask(await room(), ask.list, false); t.reworkNote = [t.reworkNote, ask.note].filter(Boolean).join('\n'); return { ok: true }; }
  const old = structuredClone(t?.files || []), was = !!t?.room, pins = (ask?.list || []).flatMap(x => (x.file ? [x.file] : []));
  const r = await run(ask ? { ...data, note: ask.note, files: [...(data.files || []), ...pins] } : data);
  if (a === 'rework') R.ask(await room(), ask.list, true);
  if (a === 'done' && t.files?.length && (t.reworks || was)) { const fresh = old.filter(f => f.fresh); R.ver(await room(), (t.reworks || 0) + 1, fresh.length ? fresh : t.files, old.filter(f => !t.files.some(x => x.id === f.id)).map(lightFile)); }
  if (a === 'approve' && t.approvedAt) { t.wrap = R.wrap(t.room, t.reworks || 0); if (t.room) db.chats[t.room].closed = 'المهمة اتعتمدت، والكلام اتقفل ومحفوظ هنا.'; }
  if (a === 'unapprove') { t.wrap = null; if (t.room) db.chats[t.room].closed = null; }
  return r;
}
