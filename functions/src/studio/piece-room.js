// شات القطعة ومهام التعديل على قاعدة المنصة (القواعد نفسها في ../piece-chat.js). بتتنادى من دالة studio.
import { createHash } from 'node:crypto';
import { STAGES, COLS, fsKey } from './engine.js';
import { askOf, dropRound, editsLeft, editsOf, lightFile, verText, verWork, wrapLine, wrapOf } from '../work-chat.js';
import { workRoom } from '../work-room.js';
import { kindOf, MAX_DIR } from './light.js';
import { pieceRoom, pieceClosed, studioTeam, withRole, editTurn, editTask, editTaskId, editDone, EDIT_TASK, EDIT_BACK, PLAN_ASK, planAsked, pieceHref, piecePing } from '../piece-chat.js';

const roleOf = s => STAGES[s]?.role || '', DOERS = [...new Set(Object.values(EDIT_BACK))];
export const pieceChatId = (brandId, id) => 'g~p-' + createHash('sha1').update(brandId + '/' + id).digest('hex').slice(0, 24);
const pieceOf = v => Object.fromEntries(COLS.map((c, i) => [c, v?.[i] ?? '']));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const parse = (v, d) => { if (v && typeof v === 'object') return v; try { return JSON.parse(v || '') || d; } catch { return d; } }, DRIVE = 'https://drive.google.com';
// ملفات القطعة اللي ظاهرة دلوقتي بشكل ملف الشات. raw = التصوير الخام. ملف الدرايف بيتعرض من معاينته
const fileOf = a => {
  const drive = !/^https:/.test(a.url || '') || /^https:\/\/drive\.google\.com\//.test(a.url), fid = drive && /^[\w-]{6,120}$/.test(a.id || '') ? a.id : '', img = /^image\//.test(a.mime || ''), pic = n => (fid ? `${DRIVE}/thumbnail?id=${fid}&sz=w${n}` : '');
  return lightFile({ id: String(a.id || a.url), name: String(a.name || 'ملف'), type: a.mime || '', url: drive ? '' : a.url, view: a.view || (img ? pic(1600) : ''), thumb: a.thumb || pic(400), at: a.at, link: fid ? `${DRIVE}/file/d/${fid}/view` : '' });
};
// dir = اللي جوه الفولدر لو الشغل متسلّم بلينك فولدر (readDir)
export function pieceFiles(p, raw = false, dir = []) {
  const up = parse(p.assets, []).filter(a => a && !a.old && (a.sub === 'raw') === raw && (a.id || a.url)), link = String(p.files_link || '').trim();
  if (dir.length && raw === isRaw(p.stage) && up.every(a => !a.id && a.url === link)) return dir.map(fileOf);
  const l = up.map(fileOf); if (l.length) return l;
  const id = raw === isRaw(p.stage) ? String(p.files_link || '').match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]{6,120})/)?.[1] : ''; // متسلّم بلينك ملف
  return id && !parse(p.assets, []).some(a => a?.sub === 'raw' && String(a.url || '').includes(id)) ? [fileOf({ id, name: raw ? 'التصوير الخام' : 'الملف النهائي' })] : [];
}
const isRaw = stage => ['shoot', 'raw_ok'].includes(stage);
// فولدر الدرايف اللي الشغل متسلّم بيه. فولدر القطعة نفسه لأ، وفولدر التصوير الخام مابيتحسبش شغل نهائي
export function pieceDir(p) {
  const u = String(p.files_link || '').trim(), id = u.match(/^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{6,120})/)?.[1] || '';
  return !id || u === String(p.folder || '').trim() || !isRaw(p.stage) && parse(p.assets, []).some(a => a?.sub === 'raw' && a.url === u) ? '' : id;
}
// ملفات الفولدر ده ومعاها نسخها الخفيفة. المنصة بتكون قرته قبل كده (light.js)؛ fresh = اقراه من الدرايف دلوقتي (لسه متسلّم)
export async function readDir({ db, WS, drive }, brandId, p, email, fresh = false) {
  const id = pieceDir(p); if (!id) return [];
  const media = db.collection(`${WS}/brands/${brandId}/m/studio/media`);
  try {
    let files = fresh ? null : (await media.doc(id).get()).data()?.files;
    if (!files) {
      const r = await drive?.(brandId, { action: 'driveList', id, for: email }, { timeoutMs: 45000 }); if (!r?.ok) return [];
      files = (r.files || []).map(f => ({ id: f.id, name: String(f.name || ''), mime: String(f.type || ''), size: Number(f.size) || 0 })).filter(f => /^[\w-]{6,120}$/.test(f.id || '') && f.size && kindOf(f.mime, f.name) !== 'file').slice(0, MAX_DIR);
      await media.doc(id).set({ id, files, at: new Date().toISOString(), err: null, errAt: null });
    }
    const light = await Promise.all(files.map(f => media.doc(f.id).get()));
    return files.map((f, i) => { const d = light[i].data() || {}; return { ...f, ...(d.view ? { view: d.view } : {}), ...(d.thumb ? { thumb: d.thumb } : {}) }; });
  } catch (e) { console.warn('piece dir', e.message); return []; }
}
// القطعة من قاعدة المنصة
export async function readPiece({ db, WS }, brandId, id) { const v = (await db.doc(`${WS}/brands/${brandId}/m/studio/rows/ideas__${fsKey(id)}`).get()).data()?.v; return v ? pieceOf(v) : null; }
// طلب التعديل من الشاشة ← بنود وكلام. العلامات لازم تكون على ملفات القطعة نفسها
export function pieceAsk(docs, payload, dir = []) {
  const d = docs.find(x => x.s === 'الأفكار' && +x.o > 1 && String(x.v?.[0]) === String(payload.id)), p = d ? pieceOf(d.v) : {};
  const { list, note } = askOf(payload, [...pieceFiles(p, false, dir), ...pieceFiles(p, true, dir)]);
  return { list, note: note.slice(0, 1500), was: pieceFiles(p, isRaw(p.stage), dir) };
}
// رجعت كام مرة (من سجلها، والتراجع مابيتحسبش)
const backs = p => { const l = parse(p.log, []).map(x => String(x?.text || '')); return Math.max(0, l.filter(t => /^رجّعها لـ/.test(t)).length - l.filter(t => /^اتراجع عن التعديل/.test(t)).length); };
export const pieceWrap = (chat, docs, id) => { const d = docs.find(x => x.s === 'الأفكار' && +x.o > 1 && String(x.v?.[0]) === String(id)); return wrapOf(chat, Math.max(chat?.rounds || 0, d ? backs(pieceOf(d.v)) : 0)); };

// فتح شات القطعة: بيتعمل أول مرة، وبيتظبط (الناس، الاسم، مقفول ولا لأ) مع كل فتحة
export async function openRoom({ db, WS, drive }, brandId, id, email) {
  const rows = db.collection(`${WS}/brands/${brandId}/m/studio/rows`), [row, crew] = await Promise.all([rows.doc('ideas__' + fsKey(id)).get(), rows.where('s', '==', 'الفريق').get()]);
  if (!row.exists) throw new Error('القطعة مش موجودة.');
  const piece = pieceOf(row.data().v), team = studioTeam(crew.docs.map(d => d.data())), chat = pieceChatId(brandId, piece.id), ref = db.doc(`${WS}/chats/${chat}`), mine = team.find(t => t.email === email)?.roles || [];
  const doc = await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data() || null, d = pieceRoom({ team, piece, brandId, me: email, old, roleOf });
    if (!old) tx.set(ref, { ...d, createdBy: 'system', at: new Date() });
    else if (Object.keys(d).some(k => !same(d[k], old[k]))) tx.set(ref, d, { merge: true });
    return d;
  });
  const turn = editTurn(piece.stage, r => mine.includes('admin') || mine.includes(r), roleOf, planAsked(piece));
  const can = r => mine.includes('admin') || mine.includes(r), names = r => withRole(team, r).map(t => t.name), here = STAGES[piece.stage] || {}, files = pieceFiles(piece, isRaw(piece.stage), await readDir({ db, WS, drive }, brandId, piece, email));
  return { chat, closed: doc.closed, members: doc.members,
    // شريط القطعة فوق الشات: الصورة والمرحلة والميعاد والدور على مين، وcan = يعتمد أو يعلّم «اتعمل»
    piece: { id: piece.id, title: String(piece.final_idea || piece.summary || '').split('\n')[0].slice(0, 120), stage: piece.stage, label: here.label || '', due: String(parse(piece.deadlines, {})[piece.stage] || '').slice(0, 10), names: names(roleOf(piece.stage)), files: files.slice(0, 12) },
    can: { ok: !doc.closed && !!EDIT_BACK[piece.stage] && can(roleOf(piece.stage)), tick: !doc.closed && (PLAN_ASK.includes(piece.stage) ? planAsked(piece) && mine.includes('writer') : DOERS.includes(piece.stage) && can(roleOf(piece.stage))) },
    edit: turn && !doc.closed ? { ...turn, label: STAGES[turn.to].label, names: withRole(team, roleOf(turn.to)).map(t => t.name) } : null };
}

// «✓ اتعمل» على بند: للي عليه الدور والقطعة عنده
export async function tickEdit(ctx, brandId, { id, item, on }, me) {
  const r = await openRoom(ctx, brandId, id, me.email); if (!r.can.tick) throw new Error(r.closed || 'التعديلات بيعلّم عليها اللي القطعة عنده دلوقتي.');
  return { edits: await workRoom(ctx).tick(r.chat, String(item || ''), on !== false, me) };
}

// القطع اللي اتغيرت في الإجراء: before = الصفوف قبله. الشات بيتقفل أو بيفتح مع المرحلة، ومهام التعديل بتتعمل أو بتتقفل
export function pieceMoves(docs, changes) {
  const was = new Map(docs.map(d => [d.id, d]));
  return changes.filter(c => c.op === 'set' && c.s === 'الأفكار' && +c.o > 1).map(c => ({ piece: pieceOf(c.v), old: pieceOf(was.get(c.id)?.v).stage, asked: planAsked(pieceOf(was.get(c.id)?.v)) }));
}
// مفاتيح الإشعارات اللي بقت قديمة بعد ما القطع اتحركت: إشعار كل قطعة، والإشعار المجمّع عند أصحاب المرحلة اللي فاتت لو أكتر من 5 اتحركوا مع بعض
export function staleNotices(brandId, moves, rows) {
  const went = moves.filter(m => m.old && m.piece.stage !== m.old), keys = went.map(m => `studio:${brandId}:${m.piece.id}`);
  if (went.length > 5) { const roles = new Set(went.map(m => STAGES[m.old]?.role).filter(Boolean)); studioTeam(rows).filter(p => p.roles.some(r => roles.has(r))).forEach(p => keys.push(`studio:bulk:${brandId}:${p.email}`)); }
  return [...new Set(keys)];
}
export async function afterMoves({ db, WS, notifyUsers, clearNotices, drive }, { brandId, action, payload, moves, rows, email, ask = null, wrap = null, now = new Date() }) {
  const asked = ['sendBack', 'pieceEdit'].includes(action), today = new Date(+now + 3 * 36e5).toISOString().slice(0, 10), tasks = db.collection(`${WS}/tasks`), out = { told: false }, W = workRoom({ db, WS }), crew = studioTeam(rows), me = { email, name: crew.find(t => t.email === email)?.name || email };
  for (const { piece, old, asked: had } of moves) {
    // قطعة في الخطة: المرحلة ثابتة، واللي بيتفتح ويتقفل هو طلب التعديل نفسه
    const open = planAsked(piece), shut = !!had && !open, mine = String(piece.id) === String(payload?.id || '');
    if (piece.stage !== old || shut) {
      const ref = db.doc(`${WS}/chats/${pieceChatId(brandId, piece.id)}`), closed = pieceClosed(piece.stage), c = (await ref.get()).data();
      if (c && c.closed !== closed) await ref.update({ closed });
      if (c) try {
        // الموظف سلّم بعد تعديل: النسخة الجديدة بتنزل رسالة بقبل وبعد
        if ((action === 'advance' && DOERS.includes(old) && EDIT_BACK[piece.stage] === old || action === 'planEdit' && shut) && c.rounds) {
          const talk = old === 'brief' || shut, all = talk ? [] : pieceFiles(piece, old === 'shoot', await readDir({ db, WS, drive }, brandId, piece, email, true)), had = new Set((c.was || []).map(f => f.id)), fresh = all.filter(f => !had.has(f.id)), n = c.rounds + 1, left = editsLeft(editsOf(c));
          await W.say(ref.id, me, verText(n, talk ? 'الكلام' : 'الشغل'), { ...verWork(n, fresh.length ? fresh : all, fresh.length ? c.was || [] : []), ...(left ? { left } : {}) }, { ping: piecePing(c, email) });
        }
        if (action === 'editUndo') await W.change(ref.id, dropRound);
        if (wrap && closed) { await ref.update({ wrap }); await W.say(ref.id, me, '👍 ' + wrapLine(wrap), { k: 'ok', ...wrap }); }
      } catch (e) { console.warn('piece work', e.message); }
      if (DOERS.includes(old) || shut) for (const t of (await tasks.where('brandId', '==', brandId).where('ref.kind', '==', EDIT_TASK).where('ref.piece', '==', piece.id).get()).docs) if (!t.data().done && !t.data().cancelled) {
        await t.ref.update(editDone(now, action === 'editUndo' ? 'اتقفلت لوحدها: التعديل اتلغى' : undefined));
        for (const k of ['taskdue:', 'taskoverdue:']) await clearNotices(k + t.id);
      }
    }
    // الكاتب سلّم التعديل: اللي طلبه يعرف
    if (shut && action === 'planEdit') { const to = withRole(crew, roleOf(piece.stage)).map(t => t.email).filter(e => e !== email);
      if (to.length) await notifyUsers(to, { type: 'content', title: `✅ التعديل اتعمل: ${piece.id}`, body: `${me.name} عدّل الكلام، راجعه`, brandId, link: pieceHref(brandId, piece.id), key: `studio:${brandId}:${piece.id}` }, email); }
    if (!asked || !(DOERS.includes(piece.stage) || open) || !mine) continue;
    const team = crew, byName = me.name, title = String(piece.final_idea || piece.summary || '').split('\n')[0].slice(0, 80), to = open ? 'plan_draft' : piece.stage, who = withRole(team, roleOf(to)).filter(t => t.email !== email);
    for (const person of who) {
      const ref = tasks.doc(editTaskId(brandId, piece.id, person.email));
      await db.runTransaction(async tx => { const have = (await tx.get(ref)).data(), r = editTask({ have, brandId, piece: piece.id, title, to, note: payload.note, person, byName, today, now }); if (r.up) tx.update(ref, r.up); else tx.set(ref, r.set); });
    }
    if (ask?.list.length) try { await askPiece({ db, WS }, W, { brandId, piece, team, me, ask, back: piece.stage !== old || open && !had, msg: payload.msg, now }); } catch (e) { console.warn('piece ask', e.message); }
    if (who.length) { out.told = true; await notifyUsers(who.map(t => t.email), { type: 'content', title: `✏️ مطلوب تعديل: ${piece.id}`, body: `${byName}: ${String(payload.note).slice(0, 250)}`, brandId, link: pieceHref(brandId, piece.id), key: `studio:${brandId}:${piece.id}` }, email); }
  }
  return out;
}
// بنود التعديل على شات القطعة. msg = رسالة المعتمد اللي اتكتبت في الشات: هي نفسها بتتحول لبنود، من غير رسالة تانية
async function askPiece({ db, WS }, W, { brandId, piece, team, me, ask, back, msg, now }) {
  const chat = pieceChatId(brandId, piece.id), ref = db.doc(`${WS}/chats/${chat}`);
  if (!(await ref.get()).exists) await ref.set({ ...pieceRoom({ team, piece, brandId, me: me.email, roleOf }), createdBy: 'system', at: now });
  const { fresh, chat: c } = await W.ask(chat, ask.list, me, { back }), work = { k: 'edits', ids: fresh.map(x => x.id) };
  if (back) await ref.update({ was: ask.was });
  const mref = /^[\w-]{1,40}$/.test(String(msg || '')) ? ref.collection('messages').doc(String(msg)) : null, m = mref && (await mref.get()).data();
  if (m && m.from === me.email && !m.work) return mref.update({ work });
  await W.say(chat, me, '✏️ مطلوب تعديل:\n' + fresh.map(x => '• ' + x.text).join('\n'), work, { edit: true, ping: piecePing(c, me.email) });
}
