// التجريبي: شات القطعة ومهام التعديل بنفس قواعد السيرفر (shared/piece-chat.js)، على صفوف الاستوديو التجريبية
import { pieceRoom, pieceClosed, studioTeam, withRole, editTurn, editTask, editTaskId, editDone, EDIT_BACK, EDIT_TASK } from '../shared/piece-chat.js';
import { STAGES } from '../modules/content/mine.js';

export function demoPiece(db, user, { brandId, action, payload }, save) {
  const rows = db.m?.[brandId]?.studio?.rows || {}, head = rows['ideas__#head']?.v || [], row = Object.values(rows).find(r => r.s === 'الأفكار' && +r.o > 1 && String(r.v[0]) === String(payload.id));
  if (!row) throw new Error('القطعة مش موجودة.');
  const get = k => row.v[head.indexOf(k)], set = (k, v) => { row.v[head.indexOf(k)] = v; }, piece = Object.fromEntries(head.map((k, i) => [k, row.v[i]]));
  const roleOf = s => STAGES[s]?.[1] || '', team = studioTeam(Object.values(rows)), me = team.find(t => t.email === user.email), can = r => !!me && (me.roles.includes('admin') || me.roles.includes(r));
  const id = 'g~p-' + (brandId + '-' + piece.id).replace(/[^\w-]/g, '-').padEnd(6, '0').slice(0, 36), now = new Date().toISOString(), turn = editTurn(piece.stage, can, roleOf);
  if (action === 'room') {
    const d = pieceRoom({ team, piece, brandId, me: user.email, old: db.chats?.[id], roleOf }); Object.assign(((db.chats ||= {})[id] ||= { createdBy: 'system' }), d); save();
    return structuredClone({ chat: id, closed: d.closed, members: d.members, edit: turn && !d.closed ? { ...turn, label: STAGES[turn.to][0], names: withRole(team, roleOf(turn.to)).map(t => t.name) } : null });
  }
  const move = s => { set('stage', s); set('stage_since', now); if (db.chats?.[id]) db.chats[id].closed = pieceClosed(s); }, dl = JSON.parse(get('deadlines') || '{}');
  if (action === 'editUndo') { const b = String(dl.back || '').split('|'); if (b[1] !== user.email || b[2] !== get('stage_since')) throw new Error('القطعة اتحركت بعد ما رجّعتها، فالتراجع مابقاش ينفع'); delete dl.back; set('deadlines', JSON.stringify(dl)); set('review_note', ''); move(b[0]);
    for (const t of db.tasks || []) if (t.ref?.kind === EDIT_TASK && t.ref.piece === piece.id && !t.done) Object.assign(t, editDone(now)); save(); return {}; }
  if (!turn) throw new Error('التعديل بينزل من اللي بيعتمد القطعة، وهي شغالة');
  if (turn.add) set('review_note', [get('review_note'), payload.note].filter(Boolean).join('\n')); else { move(EDIT_BACK[piece.stage]); set('review_note', payload.note); set('deadlines', JSON.stringify({ ...dl, back: [piece.stage, user.email, now].join('|') })); }
  for (const person of withRole(team, roleOf(turn.to))) { const tid = editTaskId(brandId, piece.id, person.email), have = (db.tasks ||= []).find(t => t.id === tid);
    const r = editTask({ have, brandId, piece: piece.id, title: String(piece.final_idea || piece.summary || ''), to: turn.to, note: payload.note, person, byName: me.name, today: now.slice(0, 10), now }); if (r.up) Object.assign(have, r.up); else if (have) { db.tasks[db.tasks.indexOf(have)] = { id: tid, ...r.set }; } else db.tasks.push({ id: tid, ...r.set }); }
  save(); return {};
}
