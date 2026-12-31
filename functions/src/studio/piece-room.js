// شات القطعة ومهام التعديل على قاعدة المنصة (القواعد نفسها في ../piece-chat.js). بتتنادى من دالة studio.
import { createHash } from 'node:crypto';
import { STAGES, COLS, fsKey } from './engine.js';
import { pieceRoom, pieceClosed, studioTeam, withRole, editTurn, editTask, editTaskId, editDone, EDIT_TASK, EDIT_BACK, pieceHref } from '../piece-chat.js';

const roleOf = s => STAGES[s]?.role || '', DOERS = [...new Set(Object.values(EDIT_BACK))];
export const pieceChatId = (brandId, id) => 'g~p-' + createHash('sha1').update(brandId + '/' + id).digest('hex').slice(0, 24);
const pieceOf = v => Object.fromEntries(COLS.map((c, i) => [c, v?.[i] ?? '']));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// فتح شات القطعة: بيتعمل أول مرة، وبيتظبط (الناس، الاسم، مقفول ولا لأ) مع كل فتحة
export async function openRoom({ db, WS }, brandId, id, email) {
  const rows = db.collection(`${WS}/brands/${brandId}/m/studio/rows`), [row, crew] = await Promise.all([rows.doc('ideas__' + fsKey(id)).get(), rows.where('s', '==', 'الفريق').get()]);
  if (!row.exists) throw new Error('القطعة مش موجودة.');
  const piece = pieceOf(row.data().v), team = studioTeam(crew.docs.map(d => d.data())), chat = pieceChatId(brandId, piece.id), ref = db.doc(`${WS}/chats/${chat}`), mine = team.find(t => t.email === email)?.roles || [];
  const doc = await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data() || null, d = pieceRoom({ team, piece, brandId, me: email, old, roleOf });
    if (!old) tx.set(ref, { ...d, createdBy: 'system', at: new Date() });
    else if (Object.keys(d).some(k => !same(d[k], old[k]))) tx.set(ref, d, { merge: true });
    return d;
  });
  const turn = editTurn(piece.stage, r => mine.includes('admin') || mine.includes(r), roleOf);
  return { chat, closed: doc.closed, members: doc.members, edit: turn && !doc.closed ? { ...turn, label: STAGES[turn.to].label, names: withRole(team, roleOf(turn.to)).map(t => t.name) } : null };
}

// القطع اللي اتغيرت في الإجراء: before = الصفوف قبله. الشات بيتقفل أو بيفتح مع المرحلة، ومهام التعديل بتتعمل أو بتتقفل
export function pieceMoves(docs, changes) {
  const was = new Map(docs.map(d => [d.id, d]));
  return changes.filter(c => c.op === 'set' && c.s === 'الأفكار' && +c.o > 1).map(c => ({ piece: pieceOf(c.v), old: pieceOf(was.get(c.id)?.v).stage }));
}
export async function afterMoves({ db, WS, notifyUsers, clearNotices }, { brandId, action, payload, moves, rows, email, now = new Date() }) {
  const asked = ['sendBack', 'pieceEdit'].includes(action), today = new Date(+now + 3 * 36e5).toISOString().slice(0, 10), tasks = db.collection(`${WS}/tasks`), out = { told: false };
  for (const { piece, old } of moves) {
    if (piece.stage !== old) {
      const ref = db.doc(`${WS}/chats/${pieceChatId(brandId, piece.id)}`), closed = pieceClosed(piece.stage), c = (await ref.get()).data();
      if (c && c.closed !== closed) await ref.update({ closed });
      if (DOERS.includes(old)) for (const t of (await tasks.where('brandId', '==', brandId).where('ref.kind', '==', EDIT_TASK).where('ref.piece', '==', piece.id).get()).docs) if (!t.data().done && !t.data().cancelled) {
        await t.ref.update(editDone(now, action === 'editUndo' ? 'اتقفلت لوحدها: التعديل اتلغى' : undefined));
        for (const k of ['taskdue:', 'taskoverdue:']) await clearNotices(k + t.id);
      }
    }
    if (!asked || !DOERS.includes(piece.stage) || String(piece.id) !== String(payload.id)) continue;
    const team = studioTeam(rows), byName = team.find(t => t.email === email)?.name || email, title = String(piece.final_idea || piece.summary || '').split('\n')[0].slice(0, 80), who = withRole(team, roleOf(piece.stage)).filter(t => t.email !== email);
    for (const person of who) {
      const ref = tasks.doc(editTaskId(brandId, piece.id, person.email));
      await db.runTransaction(async tx => { const have = (await tx.get(ref)).data(), r = editTask({ have, brandId, piece: piece.id, title, to: piece.stage, note: payload.note, person, byName, today, now }); if (r.up) tx.update(ref, r.up); else tx.set(ref, r.set); });
    }
    if (who.length) { out.told = true; await notifyUsers(who.map(t => t.email), { type: 'content', title: `✏️ مطلوب تعديل: ${piece.id}`, body: `${byName}: ${String(payload.note).slice(0, 250)}`, brandId, link: pieceHref(brandId, piece.id), key: `studio:${brandId}:${piece.id}` }, email); }
  }
  return out;
}
