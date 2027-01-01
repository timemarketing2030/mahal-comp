// التجريبي: شات القطعة ومهام التعديل بنفس قواعد السيرفر (shared/piece-chat.js)، على صفوف الاستوديو التجريبية
import { pieceRoom, pieceClosed, studioTeam, withRole, editTurn, editTask, editTaskId, editDone, EDIT_BACK, EDIT_TASK, PLAN_ASK, planAsked } from '../shared/piece-chat.js';
import { askOf, lightFile } from '../shared/work-chat.js';
import { demoRoom } from './work-room.js';
import { STAGES } from '../modules/content/mine.js';

export function demoPiece(db, user, { brandId, action, payload }, save) {
  const rows = db.m?.[brandId]?.studio?.rows || {}, head = rows['ideas__#head']?.v || [], row = Object.values(rows).find(r => r.s === 'الأفكار' && +r.o > 1 && String(r.v[0]) === String(payload.id));
  if (!row) throw new Error('القطعة مش موجودة.');
  const get = k => row.v[head.indexOf(k)], set = (k, v) => { row.v[head.indexOf(k)] = v; }, piece = Object.fromEntries(head.map((k, i) => [k, row.v[i]]));
  const roleOf = s => STAGES[s]?.[1] || '', team = studioTeam(Object.values(rows)), me = team.find(t => t.email === user.email), can = r => !!me && (me.roles.includes('admin') || me.roles.includes(r));
  const id = 'g~p-' + (brandId + '-' + piece.id).replace(/[^\w-]/g, '-').padEnd(6, '0').slice(0, 36), now = new Date().toISOString(), asked = planAsked(piece), turn = editTurn(piece.stage, can, roleOf, asked);
  const R = demoRoom(db, user), DO = Object.values(EDIT_BACK), l = JSON.parse(piece.assets || '[]').filter(a => !a.old), files = l.map(a => lightFile({ ...a, type: a.mime, url: a.url, view: a.view || a.url })), here = STAGES[piece.stage] || [];
  if (action === 'room') {
    const d = pieceRoom({ team, piece, brandId, me: user.email, old: db.chats?.[id], roleOf }); Object.assign(((db.chats ||= {})[id] ||= { createdBy: 'system' }), d); save();
    return structuredClone({ chat: id, closed: d.closed, members: d.members, piece: { id: piece.id, title: String(piece.final_idea || piece.summary || ''), stage: piece.stage, label: here[0] || '', due: String(JSON.parse(piece.deadlines || '{}')[piece.stage] || '').slice(0, 10), names: withRole(team, here[1]).map(t => t.name), files }, can: { ok: !d.closed && !!EDIT_BACK[piece.stage] && can(here[1]), tick: !d.closed && (PLAN_ASK.includes(piece.stage) ? asked && !!me?.roles.includes('writer') : DO.includes(piece.stage) && can(here[1])) }, edit: turn && !d.closed ? { ...turn, label: STAGES[turn.to][0], names: withRole(team, roleOf(turn.to)).map(t => t.name) } : null });
  }
  const move = s => { set('stage', s); set('stage_since', now); if (db.chats?.[id]) db.chats[id].closed = pieceClosed(s); }, dl = JSON.parse(get('deadlines') || '{}');
  if (action === 'editTick') return { edits: R.tick(id, payload.item, payload.on !== false), ...(save() || {}) };
  if (action === 'advance') { // المراحل اللي ليها شات تعديل بس
    const back = Object.keys(EDIT_BACK).find(k => EDIT_BACK[k] === piece.stage && k !== 'review'), was = db.chats?.[id], had = new Set((was?.was || []).map(f => f.id)), to = back || { review: 'script_ok', script_ok: 'shoot', raw_ok: 'edit', final_ok: 'ready', camp_ok: 'camp_ready' }[piece.stage]; if (!can(here[1]) || !to) throw new Error('الدور مش عليك.');
    move(to); if (was && back && was.rounds) { const fresh = files.filter(f => !had.has(f.id)); R.ver(id, was.rounds + 1, fresh.length ? fresh : files, fresh.length ? was.was : []); } if (was && !back && pieceClosed(to)) R.wrap(id, was.rounds || 0); save(); return {};
  }
  // قطعة في الخطة: الطلب بيتفتح ويتقفل وهي مكانها
  const shutAsk = () => { delete dl.back; set('deadlines', JSON.stringify(dl)); set('review_note', ''); for (const t of db.tasks || []) if (t.ref?.kind === EDIT_TASK && t.ref.piece === piece.id && !t.done) Object.assign(t, editDone(now)); };
  if (action === 'planEdit') { const c = payload.changes[0]; if (!can(here[1]) && !(asked && me?.roles.includes('writer'))) throw new Error('التعديل على الخطة مش عندك دلوقتي'); for (const [k, v] of Object.entries(c.fields)) set(k, v);
    if (c.done && asked) { shutAsk(); const was = db.chats?.[id]; if (was?.rounds) R.ver(id, was.rounds + 1, [], []); } save(); return { changed: 1 }; }
  if (action === 'editUndo' && asked) { if (String(dl.back).split('|')[1] !== user.email) throw new Error('اللي طلب التعديل هو اللي يلغيه'); if (db.chats?.[id]) R.undo(id); shutAsk(); save(); return {}; }
  if (action === 'editUndo') { if (db.chats?.[id]) R.undo(id); const b = String(dl.back || '').split('|'); if (b[1] !== user.email || b[2] !== get('stage_since')) throw new Error('القطعة اتحركت بعد ما رجّعتها، فالتراجع مابقاش ينفع'); delete dl.back; set('deadlines', JSON.stringify(dl)); set('review_note', ''); move(b[0]);
    for (const t of db.tasks || []) if (t.ref?.kind === EDIT_TASK && t.ref.piece === piece.id && !t.done) Object.assign(t, editDone(now)); save(); return {}; }
  if (!turn) throw new Error('التعديل بينزل من اللي بيعتمد القطعة، وهي شغالة');
  const ask = askOf(payload, files); payload = { ...payload, note: ask.note };
  if (turn.add) set('review_note', [get('review_note'), payload.note].filter(Boolean).join('\n')); else if (PLAN_ASK.includes(piece.stage)) { set('review_note', payload.note); set('deadlines', JSON.stringify({ ...dl, back: [piece.stage, user.email, now].join('|') })); } else { move(EDIT_BACK[piece.stage]); set('review_note', payload.note); set('deadlines', JSON.stringify({ ...dl, back: [piece.stage, user.email, now].join('|') })); }
  for (const person of withRole(team, roleOf(turn.to))) { const tid = editTaskId(brandId, piece.id, person.email), have = (db.tasks ||= []).find(t => t.id === tid);
    const r = editTask({ have, brandId, piece: piece.id, title: String(piece.final_idea || piece.summary || ''), to: turn.to, note: payload.note, person, byName: me.name, today: now.slice(0, 10), now }); if (r.up) Object.assign(have, r.up); else if (have) { db.tasks[db.tasks.indexOf(have)] = { id: tid, ...r.set }; } else db.tasks.push({ id: tid, ...r.set }); }
  if (!db.chats?.[id]) (db.chats ||= {})[id] = { createdBy: 'system', ...pieceRoom({ team, piece, brandId, me: user.email, roleOf }) };
  if (!turn.add) db.chats[id].was = files; R.ask(id, ask.list, !turn.add, payload.msg);
  save(); return {};
}
