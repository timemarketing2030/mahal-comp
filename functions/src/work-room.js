// رسايل الشغل وبنود التعديل على قاعدة المنصة (القواعد في work-chat.js). بتستخدمها teamTask وstudio.
import { addEdits, markEdit, editsOf } from './work-chat.js';

export function workRoom({ db, WS }) {
  const chatRef = id => db.doc(`${WS}/chats/${id}`);
  // رسالة تلقائية في غرفة الشغل باسم اللي عمل الحركة. الإشعار نفسه بيتبعت من مكانه، فهنا من غير push
  async function say(id, me, text, work, { ping = null, edit = false } = {}) {
    const now = new Date(), name = me.name || me.email, ref = chatRef(id);
    await ref.collection('messages').add({ from: me.email, name, text, work, ...(edit ? { edit: true } : {}), at: now });
    await ref.set({ lastAt: now, lastText: text.replace(/\n/g, ' ').slice(0, 140), lastFrom: me.email, lastName: name, ...(ping ? { ping: ping.filter(e => e !== me.email) } : {}) }, { merge: true });
  }
  const change = (id, run) => db.runTransaction(async tx => {
    const ref = chatRef(id), c = (await tx.get(ref)).data(); if (!c) throw new Error('الشات مش موجود.');
    const up = run(c); tx.set(ref, up, { merge: true }); return { ...c, ...up };
  });
  // بنود جديدة. بيرجّع { fresh, chat }
  async function ask(id, list, me, opts) { let fresh = []; const chat = await change(id, c => { const r = addEdits(c, list, me, new Date().toISOString(), opts); fresh = r.fresh; return r.up; }); return { fresh, chat }; }
  const tick = async (id, item, on, me) => editsOf(await change(id, c => { if (c.closed) throw new Error('الشات اتقفل، فالتعديلات بقت للقراية.'); return { edits: markEdit(c, item, on, me, new Date().toISOString()) }; }));
  return { chatRef, say, ask, tick, change, read: async id => (id ? (await chatRef(id).get()).data() || null : null) };
}
